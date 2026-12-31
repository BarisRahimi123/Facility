import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asRole, asUser, createGrantsTestDb, readMigration } from './testing/grantsTestDb';

// Runs the real migrations in an in-process Postgres and calls
// submit_project_public_input the way the public API does (as service_role).
// No Supabase stack or env vars are needed.

const DB_TIMEOUT_MS = 120_000;
const INTAKE_MIGRATION = '20261231230000_public_feedback_intake.sql';

const district = 'a0000000-0000-4000-8000-000000000001';
const facility = 'a0000000-0000-4000-8000-0000000000f1';
const adminUser = '10000000-0000-4000-8000-000000000001';

const projects = {
  open: 'a0000000-0000-4000-8000-0000000000a1',
  other: 'a0000000-0000-4000-8000-0000000000a2',
  draft: 'a0000000-0000-4000-8000-0000000000a3',
  closed: 'a0000000-0000-4000-8000-0000000000a4',
  scheduled: 'a0000000-0000-4000-8000-0000000000a5',
  expired: 'a0000000-0000-4000-8000-0000000000a6',
};

const publications = {
  open: 'a0000000-0000-4000-8000-0000000000c1',
  other: 'a0000000-0000-4000-8000-0000000000c2',
  draft: 'a0000000-0000-4000-8000-0000000000c3',
  closed: 'a0000000-0000-4000-8000-0000000000c4',
  scheduled: 'a0000000-0000-4000-8000-0000000000c5',
  expired: 'a0000000-0000-4000-8000-0000000000c6',
};

function tokenHash(seed: string) {
  return seed.repeat(64).slice(0, 64);
}

async function seed(db: PGlite) {
  await db.exec(`
    INSERT INTO public.districts (id, name, slug, agreement_status) VALUES
      ('${district}', 'District A', 'district-a', 'signed');

    INSERT INTO auth.users (id, email) VALUES ('${adminUser}', 'admin-a@example.com');
    INSERT INTO public.users (id, email, role) VALUES ('${adminUser}', 'admin-a@example.com', 'staff');
    INSERT INTO public.district_memberships (district_id, user_id, role, is_active) VALUES
      ('${district}', '${adminUser}', 'district_admin', true);

    INSERT INTO public.facilities (id, name, district_id) VALUES
      ('${facility}', 'District A School', '${district}');

    INSERT INTO public.capital_projects (id, district_id, facility_id, name)
    SELECT id::uuid, '${district}', '${facility}', name
    FROM (VALUES
      ('${projects.open}', 'Open project'),
      ('${projects.other}', 'Other open project'),
      ('${projects.draft}', 'Draft project'),
      ('${projects.closed}', 'Closed project'),
      ('${projects.scheduled}', 'Scheduled project'),
      ('${projects.expired}', 'Expired project')
    ) AS seeded(id, name);

    INSERT INTO public.project_publications
      (id, district_id, project_id, token_hash, status, ed_code_7054_attested, ed_code_7054_attested_at, opens_at, closes_at)
    VALUES
      ('${publications.open}', '${district}', '${projects.open}', '${tokenHash('a')}', 'published', true, NOW(),
        NOW() - INTERVAL '1 day', NOW() + INTERVAL '30 days'),
      ('${publications.other}', '${district}', '${projects.other}', '${tokenHash('b')}', 'published', true, NOW(),
        NULL, NOW() + INTERVAL '30 days'),
      ('${publications.draft}', '${district}', '${projects.draft}', '${tokenHash('c')}', 'draft', false, NULL,
        NULL, NOW() + INTERVAL '30 days'),
      ('${publications.closed}', '${district}', '${projects.closed}', '${tokenHash('d')}', 'closed', true, NOW(),
        NULL, NOW() + INTERVAL '30 days'),
      ('${publications.scheduled}', '${district}', '${projects.scheduled}', '${tokenHash('e')}', 'published', true, NOW(),
        NOW() + INTERVAL '1 day', NOW() + INTERVAL '30 days'),
      ('${publications.expired}', '${district}', '${projects.expired}', '${tokenHash('f')}', 'published', true, NOW(),
        NOW() - INTERVAL '30 days', NOW() - INTERVAL '1 minute');
  `);
}

interface SubmitArgs {
  publication: string;
  ipHash: string;
  kind: string;
  text?: string | null;
  supportLevel?: string | null;
  surveyAnswers?: Record<string, string>;
}

async function submit(db: PGlite, args: SubmitArgs): Promise<string> {
  return asRole(db, 'service_role', null, async () => {
    const { rows } = await db.query<{ outcome: string }>(
      `SELECT public.submit_project_public_input($1, $2, $3, $4, $5, $6::jsonb) AS outcome`,
      [
        args.publication,
        args.ipHash,
        args.kind,
        args.text ?? null,
        args.supportLevel ?? null,
        JSON.stringify(args.surveyAnswers ?? {}),
      ]
    );
    return rows[0].outcome;
  });
}

async function countRows(db: PGlite, publication: string, ipHash?: string): Promise<number> {
  const { rows } = await db.query<{ total: number }>(
    `SELECT (
       (SELECT count(*) FROM public.project_feedback WHERE publication_id = $1 AND ($2::text IS NULL OR ip_hash = $2))
       + (SELECT count(*) FROM public.project_questions WHERE publication_id = $1 AND ($2::text IS NULL OR ip_hash = $2))
     )::int AS total`,
    [publication, ipHash ?? null]
  );
  return rows[0].total;
}

describe('submit_project_public_input', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createGrantsTestDb();
    await db.exec(await readMigration(INTAKE_MIGRATION));
    await seed(db);
  }, DB_TIMEOUT_MS);

  afterAll(async () => {
    await db?.close();
  });

  describe('who can call it', () => {
    it.each(['anon', 'authenticated'] as const)('refuses the %s role', async (role) => {
      await expect(
        asRole(db, role, role === 'authenticated' ? adminUser : null, () =>
          db.query(`SELECT public.submit_project_public_input($1, 'hash-role', 'feedback', 'Hello')`, [
            publications.open,
          ])
        )
      ).rejects.toThrow(/permission denied/);
      expect(await countRows(db, publications.open, 'hash-role')).toBe(0);
    });

    it('gives anon no way to read or write the feedback tables directly', async () => {
      for (const table of ['project_publications', 'project_feedback', 'project_questions']) {
        await expect(
          asRole(db, 'anon', null, () => db.query(`SELECT count(*) FROM public.${table}`))
        ).rejects.toThrow(/permission denied/);
      }
      await expect(
        asRole(db, 'anon', null, () =>
          db.query(
            `INSERT INTO public.project_feedback (district_id, project_id, publication_id, comment_original, ip_hash)
             VALUES ($1, $2, $3, 'Direct insert', 'hash-anon')`,
            [district, projects.open, publications.open]
          )
        )
      ).rejects.toThrow(/permission denied/);
    });

    it('adds no policy to any table', async () => {
      const { rows } = await db.query<{ total: number }>(
        `SELECT count(*)::int AS total FROM pg_policies
         WHERE schemaname = 'public'
           AND tablename IN ('project_publications', 'project_feedback', 'project_questions')
           AND 'anon' = ANY (roles)`
      );
      expect(rows[0].total).toBe(0);
    });
  });

  describe('what it stores', () => {
    it('stores a survey response under the publication, with the comment exactly as sent', async () => {
      const outcome = await submit(db, {
        publication: publications.open,
        ipHash: 'hash-store',
        kind: 'feedback',
        text: '  The roof leaks.\nPlease fix it.  ',
        supportLevel: 'support',
        surveyAnswers: { connection: 'parent_guardian', clarity: 'yes' },
      });
      expect(outcome).toBe('accepted');

      const { rows } = await db.query<Record<string, unknown>>(
        `SELECT district_id, project_id, support_level, survey_answers, comment_original, moderation_status
         FROM public.project_feedback WHERE ip_hash = 'hash-store'`
      );
      expect(rows).toEqual([
        {
          district_id: district,
          project_id: projects.open,
          support_level: 'support',
          survey_answers: { connection: 'parent_guardian', clarity: 'yes' },
          comment_original: '  The roof leaks.\nPlease fix it.  ',
          moderation_status: 'visible',
        },
      ]);
    });

    it('stores a question', async () => {
      const outcome = await submit(db, {
        publication: publications.open,
        ipHash: 'hash-question',
        kind: 'question',
        text: 'When does work start?',
      });
      expect(outcome).toBe('accepted');
      const { rows } = await db.query<{ question_original: string; answer: string | null }>(
        `SELECT question_original, answer FROM public.project_questions WHERE ip_hash = 'hash-question'`
      );
      expect(rows).toEqual([{ question_original: 'When does work start?', answer: null }]);
    });

    it('rejects an unknown kind and a missing address hash', async () => {
      await expect(
        submit(db, { publication: publications.open, ipHash: 'hash-bad', kind: 'review', text: 'x' })
      ).rejects.toThrow(/p_kind/);
      await expect(
        submit(db, { publication: publications.open, ipHash: '', kind: 'feedback', text: 'x' })
      ).rejects.toThrow(/p_ip_hash/);
    });

    it('keeps the original text fixed afterwards, even for the service role', async () => {
      await expect(
        asRole(db, 'service_role', null, () =>
          db.query(`UPDATE public.project_feedback SET comment_original = 'Rewritten' WHERE ip_hash = 'hash-store'`)
        )
      ).rejects.toThrow(/original public record/);
    });

    it('does not let a publication with feedback be deleted', async () => {
      await expect(
        asRole(db, 'service_role', null, () =>
          db.query(`DELETE FROM public.project_publications WHERE id = $1`, [publications.open])
        )
      ).rejects.toThrow();
      await expect(
        asUser(db, adminUser, () => db.query(`DELETE FROM public.capital_projects WHERE id = $1`, [projects.open]))
      ).rejects.toThrow();
    });
  });

  describe('rate limit: 5 per address hash, per page, per hour', () => {
    it('accepts five submissions and refuses the sixth', async () => {
      const outcomes: string[] = [];
      for (let index = 0; index < 6; index += 1) {
        outcomes.push(
          await submit(db, {
            publication: publications.open,
            ipHash: 'hash-limit',
            kind: 'feedback',
            text: `Comment ${index + 1}`,
            supportLevel: 'neutral',
          })
        );
      }
      expect(outcomes).toEqual(['accepted', 'accepted', 'accepted', 'accepted', 'accepted', 'rate_limited']);
      expect(await countRows(db, publications.open, 'hash-limit')).toBe(5);
    });

    it('keeps refusing, and stores nothing more', async () => {
      expect(
        await submit(db, { publication: publications.open, ipHash: 'hash-limit', kind: 'question', text: 'Again?' })
      ).toBe('rate_limited');
      expect(await countRows(db, publications.open, 'hash-limit')).toBe(5);
    });

    it('counts comments and questions together', async () => {
      const outcomes: string[] = [];
      for (let index = 0; index < 6; index += 1) {
        outcomes.push(
          await submit(db, {
            publication: publications.open,
            ipHash: 'hash-mixed',
            kind: index % 2 === 0 ? 'feedback' : 'question',
            text: `Mixed ${index + 1}`,
          })
        );
      }
      expect(outcomes.slice(0, 5)).toEqual(Array(5).fill('accepted'));
      expect(outcomes[5]).toBe('rate_limited');
    });

    it('does not limit a different address on the same page', async () => {
      expect(
        await submit(db, { publication: publications.open, ipHash: 'hash-neighbor', kind: 'feedback', text: 'Hi' })
      ).toBe('accepted');
    });

    it('does not limit the same address hash on a different page', async () => {
      expect(
        await submit(db, { publication: publications.other, ipHash: 'hash-limit', kind: 'feedback', text: 'Hi' })
      ).toBe('accepted');
    });

    it('forgets submissions older than one hour', async () => {
      await db.exec(`
        INSERT INTO public.project_feedback
          (district_id, project_id, publication_id, comment_original, ip_hash, created_at)
        SELECT '${district}', '${projects.open}', '${publications.open}', 'Old ' || n, 'hash-old',
               NOW() - INTERVAL '61 minutes'
        FROM generate_series(1, 5) AS n;
      `);
      expect(
        await submit(db, { publication: publications.open, ipHash: 'hash-old', kind: 'feedback', text: 'New' })
      ).toBe('accepted');
    });
  });

  describe('closed pages', () => {
    it.each([
      ['a draft', publications.draft],
      ['a page closed by staff', publications.closed],
      ['a page whose opening time has not arrived', publications.scheduled],
      ['a page past its closing time', publications.expired],
      ['an unknown publication', 'a0000000-0000-4000-8000-0000000000ff'],
    ])('stores nothing for %s', async (_label, publication) => {
      expect(await submit(db, { publication, ipHash: 'hash-closed', kind: 'feedback', text: 'Hello' })).toBe(
        'closed'
      );
      expect(await submit(db, { publication, ipHash: 'hash-closed', kind: 'question', text: 'Hello?' })).toBe(
        'closed'
      );
      expect(await countRows(db, publication)).toBe(0);
    });
  });
});
