import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  GRANTS_MIGRATION,
  asRole,
  asUser,
  createGrantsTestDb,
  createStubbedDb,
  readMigration,
} from './testing/grantsTestDb';

// Runs the real vault and grants migrations in an in-process Postgres and
// exercises row level security the way PostgREST does (SET ROLE + JWT claims).
// No Supabase stack or env vars are needed.

const DB_TIMEOUT_MS = 120_000;

const districtA = 'a0000000-0000-4000-8000-000000000001';
const districtB = 'b0000000-0000-4000-8000-000000000001';
const districtUnsigned = 'c0000000-0000-4000-8000-000000000001';

const facilityA = 'a0000000-0000-4000-8000-0000000000f1';
const facilityB = 'b0000000-0000-4000-8000-0000000000f1';
const facilityUnsigned = 'c0000000-0000-4000-8000-0000000000f1';

const buildingB = 'b0000000-0000-4000-8000-0000000000b1';

const projectA = 'a0000000-0000-4000-8000-0000000000a1';
const projectB = 'b0000000-0000-4000-8000-0000000000a1';
const projectUnsigned = 'c0000000-0000-4000-8000-0000000000a1';

const publicationA = 'a0000000-0000-4000-8000-0000000000c1';
const publicationB = 'b0000000-0000-4000-8000-0000000000c1';

const feedbackA = 'a0000000-0000-4000-8000-0000000000d1';
const feedbackB = 'b0000000-0000-4000-8000-0000000000d1';
const questionA = 'a0000000-0000-4000-8000-0000000000e1';
const questionB = 'b0000000-0000-4000-8000-0000000000e1';

const users = {
  adminA: '10000000-0000-4000-8000-000000000001',
  managerA: '10000000-0000-4000-8000-000000000002',
  viewerA: '10000000-0000-4000-8000-000000000003',
  maintenanceA: '10000000-0000-4000-8000-000000000004',
  inactiveA: '10000000-0000-4000-8000-000000000005',
  adminB: '20000000-0000-4000-8000-000000000001',
  adminUnsigned: '30000000-0000-4000-8000-000000000001',
  platformAdmin: '90000000-0000-4000-8000-000000000001',
  outsider: '90000000-0000-4000-8000-000000000002',
};

const grantTables = [
  'capital_projects',
  'capital_project_links',
  'grant_packets',
  'project_publications',
  'project_feedback',
  'project_questions',
] as const;

function tokenHash(seed: string) {
  return seed.repeat(64).slice(0, 64);
}

async function seed(db: PGlite) {
  await db.exec(`
    INSERT INTO public.districts (id, name, slug, agreement_status) VALUES
      ('${districtA}', 'District A', 'district-a', 'signed'),
      ('${districtB}', 'District B', 'district-b', 'signed'),
      ('${districtUnsigned}', 'District Unsigned', 'district-unsigned', 'pending');

    INSERT INTO auth.users (id, email)
    SELECT id::uuid, name || '@example.com'
    FROM (VALUES
      ('${users.adminA}', 'admin-a'),
      ('${users.managerA}', 'manager-a'),
      ('${users.viewerA}', 'viewer-a'),
      ('${users.maintenanceA}', 'maintenance-a'),
      ('${users.inactiveA}', 'inactive-a'),
      ('${users.adminB}', 'admin-b'),
      ('${users.adminUnsigned}', 'admin-unsigned'),
      ('${users.platformAdmin}', 'platform-admin'),
      ('${users.outsider}', 'outsider')
    ) AS seeded(id, name);

    INSERT INTO public.users (id, email, role)
    SELECT id, email, CASE WHEN id = '${users.platformAdmin}' THEN 'master_admin' ELSE 'staff' END
    FROM auth.users;

    INSERT INTO public.district_memberships (district_id, user_id, role, is_active) VALUES
      ('${districtA}', '${users.adminA}', 'district_admin', true),
      ('${districtA}', '${users.managerA}', 'site_manager', true),
      ('${districtA}', '${users.viewerA}', 'read_only_viewer', true),
      ('${districtA}', '${users.maintenanceA}', 'maintenance_staff', true),
      ('${districtA}', '${users.inactiveA}', 'district_admin', false),
      ('${districtB}', '${users.adminB}', 'district_admin', true),
      ('${districtUnsigned}', '${users.adminUnsigned}', 'district_admin', true);

    INSERT INTO public.facilities (id, name, district_id) VALUES
      ('${facilityA}', 'District A School', '${districtA}'),
      ('${facilityB}', 'District B School', '${districtB}'),
      ('${facilityUnsigned}', 'Unsigned District School', '${districtUnsigned}');

    INSERT INTO public.buildings (id, facility_id, district_id, name) VALUES
      ('${buildingB}', '${facilityB}', '${districtB}', 'District B Building');

    INSERT INTO public.capital_projects (id, district_id, facility_id, name) VALUES
      ('${projectA}', '${districtA}', '${facilityA}', 'District A Modernization'),
      ('${projectB}', '${districtB}', '${facilityB}', 'District B Modernization'),
      ('${projectUnsigned}', '${districtUnsigned}', '${facilityUnsigned}', 'Unsigned District Project');

    INSERT INTO public.capital_project_links (district_id, project_id, link_type, linked_id, exhibit_role) VALUES
      ('${districtA}', '${projectA}', 'building', gen_random_uuid(), 'scope'),
      ('${districtB}', '${projectB}', 'building', '${buildingB}', 'scope');

    INSERT INTO public.grant_packets (district_id, project_id, template_key) VALUES
      ('${districtA}', '${projectA}', 'ca_sfp_readiness'),
      ('${districtB}', '${projectB}', 'ca_sfp_readiness');

    INSERT INTO public.project_publications
      (id, district_id, project_id, token_hash, status, ed_code_7054_attested, ed_code_7054_attested_at)
    VALUES
      ('${publicationA}', '${districtA}', '${projectA}', '${tokenHash('a')}', 'published', true, NOW()),
      ('${publicationB}', '${districtB}', '${projectB}', '${tokenHash('b')}', 'published', true, NOW());

    INSERT INTO public.project_feedback
      (id, district_id, project_id, publication_id, support_level, comment_original, ip_hash)
    VALUES
      ('${feedbackA}', '${districtA}', '${projectA}', '${publicationA}', 'support', 'District A original comment', 'hash-a'),
      ('${feedbackB}', '${districtB}', '${projectB}', '${publicationB}', 'oppose', 'District B original comment', 'hash-b');

    INSERT INTO public.project_questions
      (id, district_id, project_id, publication_id, question_original, ip_hash)
    VALUES
      ('${questionA}', '${districtA}', '${projectA}', '${publicationA}', 'District A original question?', 'hash-a'),
      ('${questionB}', '${districtB}', '${projectB}', '${publicationB}', 'District B original question?', 'hash-b');
  `);
}

async function visibleDistricts(db: PGlite, table: string) {
  const { rows } = await db.query<{ district_id: string }>(
    `SELECT DISTINCT district_id FROM public.${table} ORDER BY district_id`
  );
  return rows.map((row) => row.district_id);
}

describe('capital project district isolation', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createGrantsTestDb();
    await seed(db);
  }, DB_TIMEOUT_MS);

  afterAll(async () => {
    await db?.close();
  });

  describe('reads', () => {
    it.each(grantTables)('shows district A only its own %s rows', async (table) => {
      const districts = await asUser(db, users.adminA, () => visibleDistricts(db, table));
      expect(districts).toEqual([districtA]);
    });

    it.each(grantTables)('shows district B only its own %s rows', async (table) => {
      const districts = await asUser(db, users.adminB, () => visibleDistricts(db, table));
      expect(districts).toEqual([districtB]);
    });

    it('returns nothing when district A asks for a district B project by id', async () => {
      const result = await asUser(db, users.adminA, () =>
        db.query(`SELECT id FROM public.capital_projects WHERE id = $1`, [projectB])
      );
      expect(result.rows).toEqual([]);
    });

    it('lets read-only and maintenance members read their district', async () => {
      for (const userId of [users.viewerA, users.maintenanceA]) {
        for (const table of grantTables) {
          const districts = await asUser(db, userId, () => visibleDistricts(db, table));
          expect(districts).toEqual([districtA]);
        }
      }
    });

    it('lets a platform admin read every district', async () => {
      const districts = await asUser(db, users.platformAdmin, () => visibleDistricts(db, 'capital_projects'));
      expect(districts).toEqual([districtA, districtB, districtUnsigned].sort());
    });

    it.each([
      ['a user with no membership', users.outsider],
      ['an inactive member', users.inactiveA],
      ['a member of a district without a signed agreement', users.adminUnsigned],
    ])('shows nothing to %s', async (_label, userId) => {
      for (const table of grantTables) {
        const districts = await asUser(db, userId, () => visibleDistricts(db, table));
        expect(districts).toEqual([]);
      }
    });

    it.each(grantTables)('denies the anon role any access to %s', async (table) => {
      await expect(
        asRole(db, 'anon', null, () => db.query(`SELECT id FROM public.${table}`))
      ).rejects.toThrow(/permission denied/);
    });

    it('defines no policy for anon or public on the grant tables', async () => {
      const { rows } = await db.query<{ tablename: string; policyname: string; roles: string[] }>(
        `SELECT tablename, policyname, roles::text[] AS roles FROM pg_policies
         WHERE schemaname = 'public' AND tablename = ANY($1)`,
        [[...grantTables]]
      );
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row.roles).toEqual(['authenticated']);
      }
    });

    it('has row level security enabled on every grant table', async () => {
      const { rows } = await db.query<{ relname: string; relrowsecurity: boolean }>(
        `SELECT relname, relrowsecurity FROM pg_class
         WHERE relnamespace = 'public'::regnamespace AND relname = ANY($1)`,
        [[...grantTables]]
      );
      expect(rows).toHaveLength(grantTables.length);
      expect(rows.every((row) => row.relrowsecurity)).toBe(true);
    });

    it('never uses USING (true) or organization_id in a grant policy', async () => {
      const { rows } = await db.query<{ qual: string | null; with_check: string | null }>(
        `SELECT qual, with_check FROM pg_policies
         WHERE schemaname = 'public' AND tablename = ANY($1)`,
        [[...grantTables]]
      );
      for (const row of rows) {
        for (const expression of [row.qual, row.with_check]) {
          if (expression === null) continue;
          expect(expression).not.toBe('true');
          expect(expression).not.toContain('organization_id');
          expect(expression).toContain('district_id');
        }
      }
    });
  });

  describe('writes across districts', () => {
    it('blocks district A from creating a project in district B', async () => {
      await expect(
        asUser(db, users.adminA, () =>
          db.query(
            `INSERT INTO public.capital_projects (district_id, facility_id, name) VALUES ($1, $2, 'Injected')`,
            [districtB, facilityB]
          )
        )
      ).rejects.toThrow(/row-level security/);
    });

    it('blocks a district A project that points at a district B facility', async () => {
      await expect(
        asUser(db, users.adminA, () =>
          db.query(
            `INSERT INTO public.capital_projects (district_id, facility_id, name) VALUES ($1, $2, 'Borrowed facility')`,
            [districtA, facilityB]
          )
        )
      ).rejects.toThrow(/must match the district of its facility/);
    });

    it('blocks district A rows that attach to a district B project', async () => {
      await expect(
        asUser(db, users.adminA, () =>
          db.query(
            `INSERT INTO public.capital_project_links (district_id, project_id, link_type, linked_id, exhibit_role)
             VALUES ($1, $2, 'building', $3, 'scope')`,
            [districtA, projectB, buildingB]
          )
        )
      ).rejects.toThrow(/foreign key/);

      await expect(
        asUser(db, users.adminA, () =>
          db.query(
            `INSERT INTO public.grant_packets (district_id, project_id, template_key)
             VALUES ($1, $2, 'generic_facilities')`,
            [districtA, projectB]
          )
        )
      ).rejects.toThrow(/foreign key/);
    });

    it.each(['capital_projects', 'capital_project_links', 'grant_packets', 'project_publications'])(
      'leaves district B %s rows untouched by district A updates and deletes',
      async (table) => {
        const updated = await asUser(db, users.adminA, () =>
          db.query(`UPDATE public.${table} SET updated_at = NOW() WHERE district_id = $1`, [districtB])
        );
        expect(updated.affectedRows).toBe(0);

        const deleted = await asUser(db, users.adminA, () =>
          db.query(`DELETE FROM public.${table} WHERE district_id = $1`, [districtB])
        );
        expect(deleted.affectedRows).toBe(0);

        const remaining = await db.query(`SELECT 1 FROM public.${table} WHERE district_id = $1`, [districtB]);
        expect(remaining.rows.length).toBeGreaterThan(0);
      }
    );

    it('blocks district A from moderating district B feedback or answering its questions', async () => {
      const feedback = await asUser(db, users.adminA, () =>
        db.query(
          `UPDATE public.project_feedback SET moderation_status = 'hidden', moderation_reason = 'spam' WHERE id = $1`,
          [feedbackB]
        )
      );
      expect(feedback.affectedRows).toBe(0);

      const question = await asUser(db, users.adminA, () =>
        db.query(`UPDATE public.project_questions SET answer = 'Injected', answered_at = NOW() WHERE id = $1`, [
          questionB,
        ])
      );
      expect(question.affectedRows).toBe(0);
    });

    it('blocks moving a district A project into district B', async () => {
      await expect(
        asUser(db, users.adminA, () =>
          db.query(`UPDATE public.capital_projects SET district_id = $1 WHERE id = $2`, [districtB, projectA])
        )
      ).rejects.toThrow(/must match the district of its facility|row-level security/);
    });
  });

  describe('write roles inside a district', () => {
    it('lets district_admin and site_manager create, update, and delete', async () => {
      for (const userId of [users.adminA, users.managerA]) {
        const created = await asUser(db, userId, () =>
          db.query<{ id: string }>(
            `INSERT INTO public.capital_projects (district_id, facility_id, name, created_by)
             VALUES ($1, $2, 'Roof replacement', $3) RETURNING id`,
            [districtA, facilityA, userId]
          )
        );
        const id = created.rows[0].id;

        const updated = await asUser(db, userId, () =>
          db.query(`UPDATE public.capital_projects SET funding_path = 'both' WHERE id = $1`, [id])
        );
        expect(updated.affectedRows).toBe(1);

        const deleted = await asUser(db, userId, () =>
          db.query(`DELETE FROM public.capital_projects WHERE id = $1`, [id])
        );
        expect(deleted.affectedRows).toBe(1);
      }
    });

    it('lets a platform admin write in any district', async () => {
      const created = await asUser(db, users.platformAdmin, () =>
        db.query<{ id: string }>(
          `INSERT INTO public.capital_projects (district_id, facility_id, name) VALUES ($1, $2, 'Platform created') RETURNING id`,
          [districtB, facilityB]
        )
      );
      await db.query(`DELETE FROM public.capital_projects WHERE id = $1`, [created.rows[0].id]);
      expect(created.rows).toHaveLength(1);
    });

    it.each([
      ['read_only_viewer', users.viewerA],
      ['maintenance_staff', users.maintenanceA],
    ])('keeps %s read-only', async (_role, userId) => {
      await expect(
        asUser(db, userId, () =>
          db.query(`INSERT INTO public.capital_projects (district_id, facility_id, name) VALUES ($1, $2, 'Nope')`, [
            districtA,
            facilityA,
          ])
        )
      ).rejects.toThrow(/row-level security/);

      const updated = await asUser(db, userId, () =>
        db.query(`UPDATE public.capital_projects SET name = 'Renamed' WHERE id = $1`, [projectA])
      );
      expect(updated.affectedRows).toBe(0);

      const deleted = await asUser(db, userId, () =>
        db.query(`DELETE FROM public.grant_packets WHERE project_id = $1`, [projectA])
      );
      expect(deleted.affectedRows).toBe(0);

      const moderated = await asUser(db, userId, () =>
        db.query(
          `UPDATE public.project_feedback SET moderation_status = 'hidden', moderation_reason = 'spam' WHERE id = $1`,
          [feedbackA]
        )
      );
      expect(moderated.affectedRows).toBe(0);
    });
  });

  describe('CPRA retention on feedback and questions', () => {
    it.each(['project_feedback', 'project_questions'])('never lets a signed-in user delete %s', async (table) => {
      for (const userId of [users.adminA, users.platformAdmin]) {
        await expect(
          asUser(db, userId, () => db.query(`DELETE FROM public.${table} WHERE district_id = $1`, [districtA]))
        ).rejects.toThrow(/permission denied/);
      }
    });

    it('never lets a signed-in user insert feedback or questions directly', async () => {
      await expect(
        asUser(db, users.adminA, () =>
          db.query(
            `INSERT INTO public.project_feedback (district_id, project_id, publication_id, comment_original, ip_hash)
             VALUES ($1, $2, $3, 'Staff written', 'hash')`,
            [districtA, projectA, publicationA]
          )
        )
      ).rejects.toThrow(/permission denied/);

      await expect(
        asUser(db, users.adminA, () =>
          db.query(
            `INSERT INTO public.project_questions (district_id, project_id, publication_id, question_original, ip_hash)
             VALUES ($1, $2, $3, 'Staff written?', 'hash')`,
            [districtA, projectA, publicationA]
          )
        )
      ).rejects.toThrow(/permission denied/);
    });

    it('lets staff hide feedback with a reason and keeps the original text', async () => {
      await expect(
        asUser(db, users.adminA, () =>
          db.query(`UPDATE public.project_feedback SET moderation_status = 'hidden' WHERE id = $1`, [feedbackA])
        )
      ).rejects.toThrow(/project_feedback_hidden_needs_reason/);

      const hidden = await asUser(db, users.managerA, () =>
        db.query(
          `UPDATE public.project_feedback
           SET moderation_status = 'hidden', moderation_reason = 'pii', moderated_by = $2, moderated_at = NOW()
           WHERE id = $1`,
          [feedbackA, users.managerA]
        )
      );
      expect(hidden.affectedRows).toBe(1);

      const { rows } = await db.query<{ comment_original: string; moderation_status: string }>(
        `SELECT comment_original, moderation_status FROM public.project_feedback WHERE id = $1`,
        [feedbackA]
      );
      expect(rows[0]).toEqual({ comment_original: 'District A original comment', moderation_status: 'hidden' });
    });

    it('lets staff answer a question', async () => {
      const answered = await asUser(db, users.adminA, () =>
        db.query(
          `UPDATE public.project_questions SET answer = 'Construction starts in June.', answered_by = $2, answered_at = NOW()
           WHERE id = $1`,
          [questionA, users.adminA]
        )
      );
      expect(answered.affectedRows).toBe(1);
    });

    it('rejects edits to the original text from staff and from the service role', async () => {
      await expect(
        asUser(db, users.adminA, () =>
          db.query(`UPDATE public.project_feedback SET comment_original = 'Rewritten' WHERE id = $1`, [feedbackA])
        )
      ).rejects.toThrow(/original public record/);

      await expect(
        asRole(db, 'service_role', null, () =>
          db.query(`UPDATE public.project_feedback SET comment_original = NULL WHERE id = $1`, [feedbackA])
        )
      ).rejects.toThrow(/original public record/);

      await expect(
        asRole(db, 'service_role', null, () =>
          db.query(`UPDATE public.project_questions SET question_original = 'Rewritten?' WHERE id = $1`, [questionA])
        )
      ).rejects.toThrow(/original public record/);

      await expect(
        asRole(db, 'service_role', null, () =>
          db.query(`UPDATE public.project_feedback SET support_level = 'oppose' WHERE id = $1`, [feedbackA])
        )
      ).rejects.toThrow(/original public record/);
    });

    it('refuses to delete a project or publication that has feedback, even for the service role', async () => {
      await expect(
        asRole(db, 'service_role', null, () =>
          db.query(`DELETE FROM public.capital_projects WHERE id = $1`, [projectA])
        )
      ).rejects.toThrow(/foreign key/);

      await expect(
        asRole(db, 'service_role', null, () =>
          db.query(`DELETE FROM public.project_publications WHERE id = $1`, [publicationA])
        )
      ).rejects.toThrow(/foreign key/);

      const { rows } = await db.query(`SELECT 1 FROM public.project_feedback WHERE id = $1`, [feedbackA]);
      expect(rows).toHaveLength(1);
    });
  });

  describe('publication guards', () => {
    it('cannot publish without the Ed Code 7054 attestation', async () => {
      await expect(
        asUser(db, users.adminA, () =>
          db.query(
            `UPDATE public.project_publications SET ed_code_7054_attested = false WHERE id = $1`,
            [publicationA]
          )
        )
      ).rejects.toThrow(/project_publications_attested_before_publish/);
    });

    it('stores only a SHA-256 hex token hash', async () => {
      await expect(
        db.query(`UPDATE public.project_publications SET token_hash = 'raw-token' WHERE id = $1`, [publicationA])
      ).rejects.toThrow(/token_hash/);
    });
  });

  describe('migration behavior', () => {
    it('can be applied twice without error', async () => {
      await expect(db.exec(await readMigration(GRANTS_MIGRATION))).resolves.toBeDefined();
      const districts = await asUser(db, users.adminA, () => visibleDistricts(db, 'capital_projects'));
      expect(districts).toEqual([districtA]);
    });

    it('cascades everything when a whole district is removed', async () => {
      await db.query(`DELETE FROM public.districts WHERE id = $1`, [districtB]);
      for (const table of grantTables) {
        const { rows } = await db.query(`SELECT 1 FROM public.${table} WHERE district_id = $1`, [districtB]);
        expect(rows).toEqual([]);
      }
    });

    it(
      'stops with a clear message when public.districts is missing',
      async () => {
        const bare = await createStubbedDb();
        try {
          await expect(bare.exec(await readMigration(GRANTS_MIGRATION))).rejects.toThrow(
            /Capital projects migration stopped\. Missing: table public\.districts/
          );
          const { rows } = await bare.query(`SELECT to_regclass('public.capital_projects') AS created`);
          expect(rows).toEqual([{ created: null }]);
        } finally {
          await bare.close();
        }
      },
      DB_TIMEOUT_MS
    );
  });

  it('limits every write policy to district_admin and site_manager', async () => {
    const { rows } = await db.query<{ policyname: string; expression: string }>(
      `SELECT policyname, COALESCE(with_check, qual) AS expression FROM pg_policies
       WHERE schemaname = 'public' AND tablename = ANY($1) AND cmd <> 'SELECT'`,
      [[...grantTables]]
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.expression).toContain('user_has_district_role');
      expect(row.expression).toContain('district_admin');
      expect(row.expression).toContain('site_manager');
      expect(row.expression).not.toContain('maintenance_staff');
      expect(row.expression).not.toContain('read_only_viewer');
    }
  });
});
