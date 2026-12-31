import { readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

const testingDir = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(testingDir, '../../../../supabase/migrations');

export const VAULT_MIGRATION = '20261230180000_facilitycore_plan_vault.sql';
export const GRANTS_MIGRATION = '20261231210000_capital_projects_grants.sql';

export type TestRole = 'authenticated' | 'anon' | 'service_role';

export function readMigration(fileName: string) {
  return readFile(path.join(migrationsDir, fileName), 'utf8');
}

/** In-process Postgres with the Supabase stand-ins loaded and no migrations applied. */
export async function createStubbedDb() {
  const db = new PGlite({ extensions: { pg_trgm } });
  await db.exec(await readFile(path.join(testingDir, 'supabase-local-stubs.sql'), 'utf8'));
  return db;
}

/** Stubs, then the real plan vault migration, then the real grants migration. */
export async function createGrantsTestDb() {
  const db = await createStubbedDb();
  await db.exec(await readMigration(VAULT_MIGRATION));
  await db.exec(await readMigration(GRANTS_MIGRATION));
  return db;
}

/**
 * Runs `run` the way PostgREST would for a signed-in (or anonymous) caller:
 * the session role is switched and `auth.uid()` resolves to `userId`.
 */
export async function asRole<T>(
  db: PGlite,
  role: TestRole,
  userId: string | null,
  run: () => Promise<T>
): Promise<T> {
  const claims = userId ? JSON.stringify({ sub: userId, role }) : '';
  await db.query(`SELECT set_config('request.jwt.claims', $1, false)`, [claims]);
  await db.exec(`SET ROLE ${role}`);
  try {
    return await run();
  } finally {
    await db.exec('RESET ROLE');
    await db.query(`SELECT set_config('request.jwt.claims', '', false)`);
  }
}

export function asUser<T>(db: PGlite, userId: string, run: () => Promise<T>) {
  return asRole(db, 'authenticated', userId, run);
}
