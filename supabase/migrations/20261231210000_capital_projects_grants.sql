-- Capital projects, grant packets, and public feedback (Phase 1 schema).
--
-- Adds the statutory inventory columns used by the California SFP readiness
-- hints (EC 17070.54(d), 17070.59, 17073.15) and six district-scoped tables.
-- Statutory references are product design only, not legal advice.
--
-- Depends on the plan vault foundation (20261230180000_facilitycore_plan_vault.sql).
-- This migration never creates a districts table and never scopes by
-- organization_id.

-- ---------------------------------------------------------------------------
-- Pre-flight: stop if the district foundation is missing
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_missing TEXT[] := '{}';
  v_function TEXT;
BEGIN
  IF to_regclass('public.districts') IS NULL THEN
    v_missing := array_append(v_missing, 'table public.districts'::text);
  END IF;
  IF to_regclass('public.district_memberships') IS NULL THEN
    v_missing := array_append(v_missing, 'table public.district_memberships'::text);
  END IF;

  FOREACH v_function IN ARRAY ARRAY['is_platform_admin', 'user_active_district_ids', 'user_has_district_role'] LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = v_function
    ) THEN
      v_missing := array_append(v_missing, format('function public.%s()', v_function));
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'facilities' AND column_name = 'district_id'
  ) THEN
    v_missing := array_append(v_missing, 'column public.facilities.district_id'::text);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'buildings' AND column_name = 'district_id'
  ) THEN
    v_missing := array_append(v_missing, 'column public.buildings.district_id'::text);
  END IF;

  IF array_length(v_missing, 1) > 0 THEN
    RAISE EXCEPTION
      'Capital projects migration stopped. Missing: %. Apply the plan vault migrations (20261230180000_facilitycore_plan_vault.sql and later) first. Do not fall back to organization_id or USING (true).',
      array_to_string(v_missing, ', ');
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Statutory columns on existing tables
-- ---------------------------------------------------------------------------

-- EC 17070.59 sliding-scale inputs (Prop 2 local match points).
ALTER TABLE public.districts
  ADD COLUMN IF NOT EXISTS assessed_value NUMERIC(16,2)
    CONSTRAINT districts_assessed_value_nonnegative CHECK (assessed_value >= 0),
  ADD COLUMN IF NOT EXISTS assessed_value_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS assessed_value_source TEXT,
  ADD COLUMN IF NOT EXISTS gross_bonding_capacity NUMERIC(16,2)
    CONSTRAINT districts_gross_bonding_capacity_nonnegative CHECK (gross_bonding_capacity >= 0),
  ADD COLUMN IF NOT EXISTS lcff_upp_pct NUMERIC(5,2)
    CONSTRAINT districts_lcff_upp_pct_range CHECK (lcff_upp_pct >= 0 AND lcff_upp_pct <= 100),
  ADD COLUMN IF NOT EXISTS total_enrollment INT
    CONSTRAINT districts_total_enrollment_nonnegative CHECK (total_enrollment >= 0),
  ADD COLUMN IF NOT EXISTS uses_pla_default BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.districts.gross_bonding_capacity IS 'District gross bonding capacity in dollars. Divided by total_enrollment for EC 17070.59(a) points.';
COMMENT ON COLUMN public.districts.lcff_upp_pct IS 'LCFF unduplicated pupil percentage, 0-100. EC 17070.59(b).';
COMMENT ON COLUMN public.districts.uses_pla_default IS 'Default for capital_projects.uses_pla when a project leaves it unset. EC 17070.59(d).';

-- EC 17070.54(d) master-plan inventory and FIT / LCAP evidence.
ALTER TABLE public.facilities
  ADD COLUMN IF NOT EXISTS pupil_capacity INT
    CONSTRAINT facilities_pupil_capacity_nonnegative CHECK (pupil_capacity >= 0),
  ADD COLUMN IF NOT EXISTS enrollment_5yr_projection INT
    CONSTRAINT facilities_enrollment_5yr_projection_nonnegative CHECK (enrollment_5yr_projection >= 0),
  ADD COLUMN IF NOT EXISTS has_cafeteria_mpr BOOLEAN,
  ADD COLUMN IF NOT EXISTS has_library BOOLEAN,
  ADD COLUMN IF NOT EXISTS has_gymnasium BOOLEAN,
  ADD COLUMN IF NOT EXISTS on_military_installation BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS fit_score NUMERIC(5,2)
    CONSTRAINT facilities_fit_score_range CHECK (fit_score >= 0 AND fit_score <= 100),
  ADD COLUMN IF NOT EXISTS fit_inspection_date DATE,
  ADD COLUMN IF NOT EXISTS fit_rating TEXT
    CONSTRAINT facilities_fit_rating_valid CHECK (fit_rating IN ('exemplary', 'good', 'fair', 'poor')),
  ADD COLUMN IF NOT EXISTS lcap_priority1_narrative TEXT,
  ADD COLUMN IF NOT EXISTS deferred_maintenance_certified_at TIMESTAMPTZ;

COMMENT ON COLUMN public.facilities.has_cafeteria_mpr IS 'NULL means not yet recorded. EC 17070.54(d) master-plan inventory.';
COMMENT ON COLUMN public.facilities.on_military_installation IS 'EC 17073.15(b): 10-year modernization threshold when the site also has a federal facilities grant that requires a local match.';

-- EC 17073.15 modernization age inputs and DSA closeout.
ALTER TABLE public.buildings
  ADD COLUMN IF NOT EXISTS construction_type TEXT
    CONSTRAINT buildings_construction_type_valid CHECK (construction_type IN ('permanent', 'portable', 'modular')),
  ADD COLUMN IF NOT EXISTS is_instructional BOOLEAN,
  ADD COLUMN IF NOT EXISTS last_modernization_date DATE,
  ADD COLUMN IF NOT EXISTS last_modernization_opsc_app TEXT,
  ADD COLUMN IF NOT EXISTS dsa_closeout_status TEXT
    CONSTRAINT buildings_dsa_closeout_status_valid CHECK (
      dsa_closeout_status IN ('open', 'certified', 'closed_without_certification', 'not_applicable')
    ),
  ADD COLUMN IF NOT EXISTS dsa_certification_date DATE,
  ADD COLUMN IF NOT EXISTS loaded_classroom_count INT
    CONSTRAINT buildings_loaded_classroom_count_nonnegative CHECK (loaded_classroom_count >= 0),
  ADD COLUMN IF NOT EXISTS classroom_loading_breakdown JSONB
    CONSTRAINT buildings_classroom_loading_breakdown_object CHECK (
      classroom_loading_breakdown IS NULL OR jsonb_typeof(classroom_loading_breakdown) = 'object'
    );

COMMENT ON COLUMN public.buildings.construction_type IS 'permanent, portable, or modular. NULL means not yet recorded; eligibility hints report missing data instead of guessing.';
COMMENT ON COLUMN public.buildings.last_modernization_date IS 'Date of the previous SFP modernization apportionment. Resets the EC 17073.15 age clock.';
COMMENT ON COLUMN public.buildings.classroom_loading_breakdown IS 'Classroom counts by loading category, for example {"k_6": 10, "grades_7_8": 0, "grades_9_12": 0, "non_severe_sdc": 1, "severe_sdc": 0}.';

-- ---------------------------------------------------------------------------
-- Shared trigger functions
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.grants_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

-- A project always belongs to the district that owns its facility.
CREATE OR REPLACE FUNCTION public.capital_projects_enforce_facility_district()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_facility_district UUID;
BEGIN
  SELECT f.district_id INTO v_facility_district
  FROM public.facilities f
  WHERE f.id = NEW.facility_id;

  IF v_facility_district IS NULL THEN
    RAISE EXCEPTION 'Facility % is not assigned to a district', NEW.facility_id
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_facility_district <> NEW.district_id THEN
    RAISE EXCEPTION 'Capital project district must match the district of its facility'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

-- CPRA: the columns named in TG_ARGV can never change after insert, for any role.
CREATE OR REPLACE FUNCTION public.grants_protect_original_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_column TEXT;
  v_old JSONB := to_jsonb(OLD);
  v_new JSONB := to_jsonb(NEW);
BEGIN
  FOREACH v_column IN ARRAY TG_ARGV LOOP
    IF (v_new -> v_column) IS DISTINCT FROM (v_old -> v_column) THEN
      RAISE EXCEPTION '%.% is part of the original public record and cannot be changed', TG_TABLE_NAME, v_column
        USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- capital_projects
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.capital_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(btrim(name)) > 0),
  project_type TEXT NOT NULL DEFAULT 'modernization'
    CHECK (project_type IN ('modernization', 'new_construction', 'other')),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'submitted', 'archived')),
  funding_path TEXT NOT NULL DEFAULT 'grant'
    CHECK (funding_path IN ('grant', 'bond', 'both')),
  need_statement TEXT,
  scope_summary TEXT,
  estimated_total_cost NUMERIC(14,2) CHECK (estimated_total_cost >= 0),
  local_match_amount NUMERIC(14,2) CHECK (local_match_amount >= 0),
  local_match_source TEXT,
  financial_hardship BOOLEAN NOT NULL DEFAULT false,
  uses_pla BOOLEAN,
  target_application_date DATE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT capital_projects_id_district_key UNIQUE (id, district_id)
);

COMMENT ON COLUMN public.capital_projects.uses_pla IS 'NULL falls back to districts.uses_pla_default. EC 17070.59(d).';
COMMENT ON COLUMN public.capital_projects.target_application_date IS 'Planned Form SAB 50-04 submission date. Drives the SAB 50-MP banner (May 5, 2027 cutover).';

CREATE INDEX IF NOT EXISTS capital_projects_district_idx ON public.capital_projects (district_id);
CREATE INDEX IF NOT EXISTS capital_projects_facility_idx ON public.capital_projects (facility_id);

DROP TRIGGER IF EXISTS capital_projects_facility_district ON public.capital_projects;
CREATE TRIGGER capital_projects_facility_district
  BEFORE INSERT OR UPDATE OF district_id, facility_id ON public.capital_projects
  FOR EACH ROW EXECUTE FUNCTION public.capital_projects_enforce_facility_district();

DROP TRIGGER IF EXISTS capital_projects_updated_at ON public.capital_projects;
CREATE TRIGGER capital_projects_updated_at
  BEFORE UPDATE ON public.capital_projects
  FOR EACH ROW EXECUTE FUNCTION public.grants_set_updated_at();

-- ---------------------------------------------------------------------------
-- capital_project_links: scope items and packet exhibits
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.capital_project_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  project_id UUID NOT NULL,
  link_type TEXT NOT NULL
    CHECK (link_type IN (
      'building', 'building_system', 'facility_photo', 'building_photo',
      'document', 'maintenance_task', 'renovation'
    )),
  linked_id UUID NOT NULL,
  exhibit_role TEXT NOT NULL
    CHECK (exhibit_role IN (
      'scope', 'deficiency_photo', 'condition_evidence', 'work_order',
      'cost_estimate', 'site_diagram', 'board_resolution', 'match_letter', 'other'
    )),
  title TEXT,
  alt_text TEXT,
  notes TEXT,
  public_safe_attested BOOLEAN NOT NULL DEFAULT false,
  public_safe_attested_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  public_safe_attested_at TIMESTAMPTZ,
  sort_order INT NOT NULL DEFAULT 0,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT capital_project_links_project_fkey
    FOREIGN KEY (project_id, district_id)
    REFERENCES public.capital_projects (id, district_id) ON DELETE CASCADE,
  -- district_id leads every uniqueness rule on child tables so a caller in
  -- another district gets a foreign key error, never a duplicate-key hint that
  -- a row exists.
  CONSTRAINT capital_project_links_unique_role
    UNIQUE (district_id, project_id, link_type, linked_id, exhibit_role),
  CONSTRAINT capital_project_links_attestation_dated
    CHECK (NOT public_safe_attested OR public_safe_attested_at IS NOT NULL)
);

COMMENT ON COLUMN public.capital_project_links.linked_id IS 'Row id in the table named by link_type. Not a foreign key; readers must confirm the row belongs to the project facility.';
COMMENT ON COLUMN public.capital_project_links.public_safe_attested IS 'Staff attested this item is safe for the public page (FERPA: no identifiable pupils). Unattested items never leave the staff workspace.';

CREATE INDEX IF NOT EXISTS capital_project_links_project_idx ON public.capital_project_links (project_id);
CREATE INDEX IF NOT EXISTS capital_project_links_district_idx ON public.capital_project_links (district_id);
CREATE INDEX IF NOT EXISTS capital_project_links_target_idx ON public.capital_project_links (link_type, linked_id);

DROP TRIGGER IF EXISTS capital_project_links_updated_at ON public.capital_project_links;
CREATE TRIGGER capital_project_links_updated_at
  BEFORE UPDATE ON public.capital_project_links
  FOR EACH ROW EXECUTE FUNCTION public.grants_set_updated_at();

-- ---------------------------------------------------------------------------
-- grant_packets
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.grant_packets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  project_id UUID NOT NULL,
  template_key TEXT NOT NULL
    CHECK (template_key IN ('ca_sfp_readiness', 'generic_facilities')),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'ready', 'exported')),
  facts_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  facts_snapshot_at TIMESTAMPTZ,
  answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  readiness_score INT NOT NULL DEFAULT 0 CHECK (readiness_score BETWEEN 0 AND 100),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT grant_packets_project_fkey
    FOREIGN KEY (project_id, district_id)
    REFERENCES public.capital_projects (id, district_id) ON DELETE CASCADE,
  CONSTRAINT grant_packets_project_template_key UNIQUE (district_id, project_id, template_key)
);

CREATE INDEX IF NOT EXISTS grant_packets_project_idx ON public.grant_packets (project_id);
CREATE INDEX IF NOT EXISTS grant_packets_district_idx ON public.grant_packets (district_id);

DROP TRIGGER IF EXISTS grant_packets_updated_at ON public.grant_packets;
CREATE TRIGGER grant_packets_updated_at
  BEFORE UPDATE ON public.grant_packets
  FOR EACH ROW EXECUTE FUNCTION public.grants_set_updated_at();

-- ---------------------------------------------------------------------------
-- project_publications: one public page per project
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.project_publications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  project_id UUID NOT NULL,
  token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'closed')),
  headline TEXT,
  summary TEXT,
  body TEXT,
  tax_impact_note TEXT,
  opens_at TIMESTAMPTZ,
  closes_at TIMESTAMPTZ,
  ed_code_7054_attested BOOLEAN NOT NULL DEFAULT false,
  ed_code_7054_attested_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ed_code_7054_attested_at TIMESTAMPTZ,
  what_we_heard TEXT,
  what_we_heard_published_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  published_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT project_publications_project_fkey
    FOREIGN KEY (project_id, district_id)
    REFERENCES public.capital_projects (id, district_id) ON DELETE CASCADE,
  CONSTRAINT project_publications_project_key UNIQUE (district_id, project_id),
  CONSTRAINT project_publications_scope_key UNIQUE (id, project_id, district_id),
  CONSTRAINT project_publications_window_ordered
    CHECK (opens_at IS NULL OR closes_at IS NULL OR closes_at > opens_at),
  -- Ed Code 7054: a page cannot leave draft without the factual-content attestation.
  CONSTRAINT project_publications_attested_before_publish
    CHECK (status = 'draft' OR (ed_code_7054_attested AND ed_code_7054_attested_at IS NOT NULL))
);

COMMENT ON COLUMN public.project_publications.token_hash IS 'SHA-256 hex digest of the public token. The raw token is never stored.';
COMMENT ON COLUMN public.project_publications.tax_impact_note IS 'District-entered text only. The product never computes a tax figure.';

CREATE INDEX IF NOT EXISTS project_publications_district_idx ON public.project_publications (district_id);

DROP TRIGGER IF EXISTS project_publications_updated_at ON public.project_publications;
CREATE TRIGGER project_publications_updated_at
  BEFORE UPDATE ON public.project_publications
  FOR EACH ROW EXECUTE FUNCTION public.grants_set_updated_at();

-- ---------------------------------------------------------------------------
-- project_feedback: public survey responses and comments
-- ---------------------------------------------------------------------------
-- The publication foreign key is NO ACTION on purpose: deleting a project or
-- its publication fails while feedback exists, so CPRA originals remain. Only
-- removing the whole district cascades.
CREATE TABLE IF NOT EXISTS public.project_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  project_id UUID NOT NULL,
  publication_id UUID NOT NULL,
  support_level TEXT CHECK (support_level IN ('support', 'neutral', 'oppose')),
  survey_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  comment_original TEXT,
  moderation_status TEXT NOT NULL DEFAULT 'visible'
    CHECK (moderation_status IN ('visible', 'hidden')),
  moderation_reason TEXT CHECK (moderation_reason IN ('spam', 'pii', 'safety')),
  moderation_note TEXT,
  moderated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  moderated_at TIMESTAMPTZ,
  ip_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT project_feedback_publication_fkey
    FOREIGN KEY (publication_id, project_id, district_id)
    REFERENCES public.project_publications (id, project_id, district_id),
  CONSTRAINT project_feedback_hidden_needs_reason
    CHECK (moderation_status <> 'hidden' OR moderation_reason IS NOT NULL)
);

COMMENT ON COLUMN public.project_feedback.comment_original IS 'Comment exactly as submitted. Immutable; moderation hides, it never edits or deletes.';
COMMENT ON COLUMN public.project_feedback.ip_hash IS 'Salted hash of the submitter IP, used only for rate limiting. Never store the raw IP.';

CREATE INDEX IF NOT EXISTS project_feedback_publication_created_idx
  ON public.project_feedback (publication_id, created_at DESC);
CREATE INDEX IF NOT EXISTS project_feedback_rate_limit_idx
  ON public.project_feedback (publication_id, ip_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS project_feedback_district_idx ON public.project_feedback (district_id);

DROP TRIGGER IF EXISTS project_feedback_protect_original ON public.project_feedback;
CREATE TRIGGER project_feedback_protect_original
  BEFORE UPDATE ON public.project_feedback
  FOR EACH ROW EXECUTE FUNCTION public.grants_protect_original_columns(
    'id', 'district_id', 'project_id', 'publication_id',
    'support_level', 'survey_answers', 'comment_original', 'ip_hash', 'created_at'
  );

-- ---------------------------------------------------------------------------
-- project_questions: public questions, answered by district staff only
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.project_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  project_id UUID NOT NULL,
  publication_id UUID NOT NULL,
  question_original TEXT NOT NULL CHECK (length(btrim(question_original)) > 0),
  answer TEXT,
  answered_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  answered_at TIMESTAMPTZ,
  moderation_status TEXT NOT NULL DEFAULT 'visible'
    CHECK (moderation_status IN ('visible', 'hidden')),
  moderation_reason TEXT CHECK (moderation_reason IN ('spam', 'pii', 'safety')),
  moderation_note TEXT,
  moderated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  moderated_at TIMESTAMPTZ,
  ip_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT project_questions_publication_fkey
    FOREIGN KEY (publication_id, project_id, district_id)
    REFERENCES public.project_publications (id, project_id, district_id),
  CONSTRAINT project_questions_hidden_needs_reason
    CHECK (moderation_status <> 'hidden' OR moderation_reason IS NOT NULL),
  CONSTRAINT project_questions_answer_dated
    CHECK (answer IS NULL OR answered_at IS NOT NULL)
);

COMMENT ON COLUMN public.project_questions.question_original IS 'Question exactly as submitted. Immutable; moderation hides, it never edits or deletes.';

CREATE INDEX IF NOT EXISTS project_questions_publication_created_idx
  ON public.project_questions (publication_id, created_at DESC);
CREATE INDEX IF NOT EXISTS project_questions_rate_limit_idx
  ON public.project_questions (publication_id, ip_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS project_questions_district_idx ON public.project_questions (district_id);

DROP TRIGGER IF EXISTS project_questions_protect_original ON public.project_questions;
CREATE TRIGGER project_questions_protect_original
  BEFORE UPDATE ON public.project_questions
  FOR EACH ROW EXECUTE FUNCTION public.grants_protect_original_columns(
    'id', 'district_id', 'project_id', 'publication_id',
    'question_original', 'ip_hash', 'created_at'
  );

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
-- No anon access at all: public routes go through a token API that uses the
-- service role after the token check.
REVOKE ALL ON TABLE
  public.capital_projects,
  public.capital_project_links,
  public.grant_packets,
  public.project_publications,
  public.project_feedback,
  public.project_questions
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.capital_projects,
  public.capital_project_links,
  public.grant_packets,
  public.project_publications
TO authenticated;

-- Staff moderate and answer. Rows arrive through the public token API and are
-- never deleted by a signed-in user.
GRANT SELECT, UPDATE ON TABLE
  public.project_feedback,
  public.project_questions
TO authenticated;

GRANT ALL ON TABLE
  public.capital_projects,
  public.capital_project_links,
  public.grant_packets,
  public.project_publications,
  public.project_feedback,
  public.project_questions
TO service_role;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
ALTER TABLE public.capital_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.capital_project_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grant_packets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_questions ENABLE ROW LEVEL SECURITY;

-- Read: active members of a signed district, plus platform admins.
-- Write: district_admin and site_manager, plus platform admins
-- (user_has_district_role already includes is_platform_admin()).

DROP POLICY IF EXISTS capital_projects_select ON public.capital_projects;
CREATE POLICY capital_projects_select ON public.capital_projects
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR district_id IN (SELECT public.user_active_district_ids()));

DROP POLICY IF EXISTS capital_projects_insert ON public.capital_projects;
CREATE POLICY capital_projects_insert ON public.capital_projects
  FOR INSERT TO authenticated
  WITH CHECK (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]));

DROP POLICY IF EXISTS capital_projects_update ON public.capital_projects;
CREATE POLICY capital_projects_update ON public.capital_projects
  FOR UPDATE TO authenticated
  USING (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]))
  WITH CHECK (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]));

DROP POLICY IF EXISTS capital_projects_delete ON public.capital_projects;
CREATE POLICY capital_projects_delete ON public.capital_projects
  FOR DELETE TO authenticated
  USING (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]));

DROP POLICY IF EXISTS capital_project_links_select ON public.capital_project_links;
CREATE POLICY capital_project_links_select ON public.capital_project_links
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR district_id IN (SELECT public.user_active_district_ids()));

DROP POLICY IF EXISTS capital_project_links_insert ON public.capital_project_links;
CREATE POLICY capital_project_links_insert ON public.capital_project_links
  FOR INSERT TO authenticated
  WITH CHECK (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]));

DROP POLICY IF EXISTS capital_project_links_update ON public.capital_project_links;
CREATE POLICY capital_project_links_update ON public.capital_project_links
  FOR UPDATE TO authenticated
  USING (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]))
  WITH CHECK (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]));

DROP POLICY IF EXISTS capital_project_links_delete ON public.capital_project_links;
CREATE POLICY capital_project_links_delete ON public.capital_project_links
  FOR DELETE TO authenticated
  USING (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]));

DROP POLICY IF EXISTS grant_packets_select ON public.grant_packets;
CREATE POLICY grant_packets_select ON public.grant_packets
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR district_id IN (SELECT public.user_active_district_ids()));

DROP POLICY IF EXISTS grant_packets_insert ON public.grant_packets;
CREATE POLICY grant_packets_insert ON public.grant_packets
  FOR INSERT TO authenticated
  WITH CHECK (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]));

DROP POLICY IF EXISTS grant_packets_update ON public.grant_packets;
CREATE POLICY grant_packets_update ON public.grant_packets
  FOR UPDATE TO authenticated
  USING (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]))
  WITH CHECK (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]));

DROP POLICY IF EXISTS grant_packets_delete ON public.grant_packets;
CREATE POLICY grant_packets_delete ON public.grant_packets
  FOR DELETE TO authenticated
  USING (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]));

DROP POLICY IF EXISTS project_publications_select ON public.project_publications;
CREATE POLICY project_publications_select ON public.project_publications
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR district_id IN (SELECT public.user_active_district_ids()));

DROP POLICY IF EXISTS project_publications_insert ON public.project_publications;
CREATE POLICY project_publications_insert ON public.project_publications
  FOR INSERT TO authenticated
  WITH CHECK (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]));

DROP POLICY IF EXISTS project_publications_update ON public.project_publications;
CREATE POLICY project_publications_update ON public.project_publications
  FOR UPDATE TO authenticated
  USING (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]))
  WITH CHECK (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]));

DROP POLICY IF EXISTS project_publications_delete ON public.project_publications;
CREATE POLICY project_publications_delete ON public.project_publications
  FOR DELETE TO authenticated
  USING (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]));

-- Feedback and questions: read and moderate only. No INSERT or DELETE policy.
DROP POLICY IF EXISTS project_feedback_select ON public.project_feedback;
CREATE POLICY project_feedback_select ON public.project_feedback
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR district_id IN (SELECT public.user_active_district_ids()));

DROP POLICY IF EXISTS project_feedback_update ON public.project_feedback;
CREATE POLICY project_feedback_update ON public.project_feedback
  FOR UPDATE TO authenticated
  USING (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]))
  WITH CHECK (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]));

DROP POLICY IF EXISTS project_questions_select ON public.project_questions;
CREATE POLICY project_questions_select ON public.project_questions
  FOR SELECT TO authenticated
  USING (public.is_platform_admin() OR district_id IN (SELECT public.user_active_district_ids()));

DROP POLICY IF EXISTS project_questions_update ON public.project_questions;
CREATE POLICY project_questions_update ON public.project_questions
  FOR UPDATE TO authenticated
  USING (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]))
  WITH CHECK (public.user_has_district_role(district_id, ARRAY['district_admin', 'site_manager']::public.district_role[]));
