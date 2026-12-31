-- Facilitycore plan vault: districts, sheet sets, sheets, revisions, private storage.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

DO $$ BEGIN
  CREATE TYPE public.plan_tier AS ENUM ('free_pilot', 'pro', 'enterprise');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.agreement_status AS ENUM ('pending', 'signed', 'revoked');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.district_role AS ENUM (
    'district_admin',
    'site_manager',
    'maintenance_staff',
    'read_only_viewer'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.provenance_source AS ENUM (
    'district_provided',
    'cpra_public',
    'dsa_archive',
    'project_nda_restricted',
    'plansrow_scan'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.legal_clearance_status AS ENUM (
    'quarantined',
    'pending_review',
    'cleared'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.sheet_discipline AS ENUM (
    'G', 'C', 'L', 'A', 'S', 'M', 'E', 'P', 'FP', 'T', 'K', 'O'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.districts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  cds_district_code TEXT UNIQUE,
  county TEXT,
  state TEXT NOT NULL DEFAULT 'CA',
  plan_tier public.plan_tier NOT NULL DEFAULT 'free_pilot',
  agreement_status public.agreement_status NOT NULL DEFAULT 'pending',
  agreement_signed_at TIMESTAMPTZ,
  max_schools INT NOT NULL DEFAULT 5,
  feature_flags JSONB NOT NULL DEFAULT '{"compare":false,"measurements":false,"share_links":false,"fit_checklists":false,"sso":false}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.district_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.district_role NOT NULL DEFAULT 'read_only_viewer',
  assigned_facility_ids UUID[] DEFAULT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (district_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.district_data_agreements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  agreement_version TEXT NOT NULL,
  signer_name TEXT NOT NULL,
  signer_title TEXT NOT NULL,
  signer_email TEXT NOT NULL,
  signed_pdf_path TEXT,
  signed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ip_address INET,
  notes TEXT
);

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = auth.uid() AND u.role::text = 'master_admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.user_active_district_ids()
RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT dm.district_id
  FROM public.district_memberships dm
  JOIN public.districts d ON d.id = dm.district_id
  WHERE dm.user_id = auth.uid()
    AND dm.is_active = true
    AND d.agreement_status = 'signed';
$$;

CREATE OR REPLACE FUNCTION public.user_has_district_role(p_district_id UUID, p_roles public.district_role[])
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.is_platform_admin() OR EXISTS (
    SELECT 1
    FROM public.district_memberships dm
    JOIN public.districts d ON d.id = dm.district_id
    WHERE dm.district_id = p_district_id
      AND dm.user_id = auth.uid()
      AND dm.is_active = true
      AND d.agreement_status = 'signed'
      AND dm.role = ANY(p_roles)
  );
$$;

ALTER TABLE public.facilities
  ADD COLUMN IF NOT EXISTS district_id UUID REFERENCES public.districts(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS cds_school_code TEXT,
  ADD COLUMN IF NOT EXISTS grade_span TEXT,
  ADD COLUMN IF NOT EXISTS enrollment INT;

ALTER TABLE public.buildings
  ADD COLUMN IF NOT EXISTS district_id UUID REFERENCES public.districts(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS building_code TEXT,
  ADD COLUMN IF NOT EXISTS gross_sq_ft NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS floors INT DEFAULT 1,
  ADD COLUMN IF NOT EXISTS dsa_application_numbers TEXT[] DEFAULT '{}';

CREATE TABLE IF NOT EXISTS public.sheet_sets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
  building_id UUID REFERENCES public.buildings(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  collection_type TEXT NOT NULL DEFAULT 'as_built' CHECK (collection_type IN ('as_built', 'permit_set', 'modernization', 'bid_set', 'record_set')),
  dsa_application_number TEXT,
  architect_firm TEXT,
  issue_date DATE,
  provenance_source public.provenance_source NOT NULL,
  legal_clearance_status public.legal_clearance_status NOT NULL DEFAULT 'pending_review',
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sheets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  facility_id UUID NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
  building_id UUID REFERENCES public.buildings(id) ON DELETE SET NULL,
  discipline public.sheet_discipline NOT NULL DEFAULT 'O',
  sheet_number TEXT NOT NULL,
  sheet_number_sort TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  tags TEXT[] NOT NULL DEFAULT '{}',
  current_revision_id UUID,
  active_pin_count INT NOT NULL DEFAULT 0,
  search_tsv tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(sheet_number, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(title, '')), 'B')
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS sheets_scope_number_uidx
  ON public.sheets (district_id, facility_id, COALESCE(building_id, '00000000-0000-0000-0000-000000000000'::uuid), sheet_number);

CREATE TABLE IF NOT EXISTS public.sheet_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  sheet_id UUID NOT NULL REFERENCES public.sheets(id) ON DELETE CASCADE,
  sheet_set_id UUID REFERENCES public.sheet_sets(id) ON DELETE SET NULL,
  revision_number INT NOT NULL DEFAULT 1,
  revision_label TEXT NOT NULL DEFAULT 'Rev 1',
  issue_date DATE,
  is_current BOOLEAN NOT NULL DEFAULT true,
  pdf_storage_path TEXT NOT NULL,
  thumbnail_storage_path TEXT,
  tile_base_path TEXT,
  tile_width_px INT,
  tile_height_px INT,
  tile_max_zoom INT,
  render_dpi INT DEFAULT 200,
  file_size_bytes BIGINT,
  sha256_hash TEXT NOT NULL,
  detected_scale_text TEXT,
  pixels_per_foot NUMERIC(12,4),
  ocr_full_text TEXT,
  ocr_confidence NUMERIC(4,3),
  needs_ocr_review BOOLEAN NOT NULL DEFAULT false,
  dsa_application_number TEXT,
  provenance_source public.provenance_source NOT NULL,
  legal_clearance_status public.legal_clearance_status NOT NULL DEFAULT 'pending_review',
  uploaded_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$ BEGIN
  ALTER TABLE public.sheets
    ADD CONSTRAINT fk_sheets_current_revision
    FOREIGN KEY (current_revision_id) REFERENCES public.sheet_revisions(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id BIGSERIAL PRIMARY KEY,
  district_id UUID REFERENCES public.districts(id) ON DELETE SET NULL,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_email TEXT,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id UUID,
  ip_address INET,
  user_agent TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ingestion_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  facility_id UUID REFERENCES public.facilities(id) ON DELETE SET NULL,
  source_filename TEXT NOT NULL,
  provenance_source public.provenance_source NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','splitting','rasterizing','tiling','ocr','hyperlinking','completed','needs_review','failed')),
  total_pages INT,
  processed_pages INT DEFAULT 0,
  error_message TEXT,
  stats JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.districts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.district_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.district_data_agreements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sheet_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sheet_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingestion_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS districts_select ON public.districts;
CREATE POLICY districts_select ON public.districts FOR SELECT
  USING (
    public.is_platform_admin()
    OR id IN (
      SELECT dm.district_id FROM public.district_memberships dm
      WHERE dm.user_id = auth.uid() AND dm.is_active = true
    )
  );

DROP POLICY IF EXISTS district_memberships_select ON public.district_memberships;
CREATE POLICY district_memberships_select ON public.district_memberships FOR SELECT
  USING (public.is_platform_admin() OR user_id = auth.uid());

DROP POLICY IF EXISTS sheet_sets_select ON public.sheet_sets;
CREATE POLICY sheet_sets_select ON public.sheet_sets FOR SELECT
  USING (public.is_platform_admin() OR district_id IN (SELECT public.user_active_district_ids()));

DROP POLICY IF EXISTS sheet_sets_write ON public.sheet_sets;
CREATE POLICY sheet_sets_write ON public.sheet_sets FOR ALL
  USING (public.user_has_district_role(district_id, ARRAY['district_admin','site_manager']::public.district_role[]))
  WITH CHECK (public.user_has_district_role(district_id, ARRAY['district_admin','site_manager']::public.district_role[]));

DROP POLICY IF EXISTS sheets_select ON public.sheets;
CREATE POLICY sheets_select ON public.sheets FOR SELECT
  USING (public.is_platform_admin() OR district_id IN (SELECT public.user_active_district_ids()));

DROP POLICY IF EXISTS sheets_write ON public.sheets;
CREATE POLICY sheets_write ON public.sheets FOR ALL
  USING (public.user_has_district_role(district_id, ARRAY['district_admin','site_manager']::public.district_role[]))
  WITH CHECK (public.user_has_district_role(district_id, ARRAY['district_admin','site_manager']::public.district_role[]));

DROP POLICY IF EXISTS sheet_revisions_select ON public.sheet_revisions;
CREATE POLICY sheet_revisions_select ON public.sheet_revisions FOR SELECT
  USING (
    public.is_platform_admin()
    OR (
      district_id IN (SELECT public.user_active_district_ids())
      AND legal_clearance_status = 'cleared'
    )
  );

DROP POLICY IF EXISTS sheet_revisions_write ON public.sheet_revisions;
CREATE POLICY sheet_revisions_write ON public.sheet_revisions FOR ALL
  USING (public.user_has_district_role(district_id, ARRAY['district_admin','site_manager']::public.district_role[]))
  WITH CHECK (public.user_has_district_role(district_id, ARRAY['district_admin','site_manager']::public.district_role[]));

DROP POLICY IF EXISTS audit_logs_select ON public.audit_logs;
CREATE POLICY audit_logs_select ON public.audit_logs FOR SELECT
  USING (
    public.is_platform_admin()
    OR public.user_has_district_role(district_id, ARRAY['district_admin']::public.district_role[])
  );

DROP POLICY IF EXISTS ingestion_jobs_select ON public.ingestion_jobs;
CREATE POLICY ingestion_jobs_select ON public.ingestion_jobs FOR SELECT
  USING (public.is_platform_admin() OR district_id IN (SELECT public.user_active_district_ids()));

INSERT INTO storage.buckets (id, name, public)
VALUES
  ('district-plans', 'district-plans', false),
  ('district-tiles', 'district-tiles', false),
  ('district-documents', 'district-documents', false)
ON CONFLICT (id) DO UPDATE SET public = false;

DROP POLICY IF EXISTS tenant_read_private_objects ON storage.objects;
CREATE POLICY tenant_read_private_objects
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id IN ('district-plans', 'district-tiles', 'district-documents')
  AND (
    public.is_platform_admin()
    OR ((storage.foldername(name))[1])::uuid IN (SELECT public.user_active_district_ids())
  )
);
