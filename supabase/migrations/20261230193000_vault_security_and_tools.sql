-- Private plan/document storage, district RLS, and Fieldwire tool tables.

UPDATE storage.buckets
SET public = false
WHERE id IN ('documents', 'plans', 'thumbnails');

DROP POLICY IF EXISTS documents_all ON public.documents;
DROP POLICY IF EXISTS "Anyone can view plans" ON public.plans;
DROP POLICY IF EXISTS "Anyone can view folders" ON public.plans_folders;
DROP POLICY IF EXISTS documents_storage_all ON storage.objects;
DROP POLICY IF EXISTS "Anyone can view plan files" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can view thumbnails" ON storage.objects;

CREATE POLICY documents_select ON public.documents FOR SELECT
USING (
  public.is_platform_admin()
  OR EXISTS (
    SELECT 1 FROM public.facilities f
    WHERE f.id = documents.facility_id
      AND f.district_id IN (SELECT public.user_active_district_ids())
  )
  OR EXISTS (
    SELECT 1
    FROM public.buildings b
    JOIN public.facilities f ON f.id = b.facility_id
    WHERE b.id = documents.building_id
      AND f.district_id IN (SELECT public.user_active_district_ids())
  )
);

CREATE POLICY documents_write ON public.documents FOR ALL
USING (public.is_platform_admin())
WITH CHECK (public.is_platform_admin());

CREATE POLICY plans_select ON public.plans FOR SELECT
USING (
  public.is_platform_admin()
  OR EXISTS (SELECT 1 FROM public.user_active_district_ids())
);

CREATE POLICY plans_folders_select ON public.plans_folders FOR SELECT
USING (
  public.is_platform_admin()
  OR EXISTS (SELECT 1 FROM public.user_active_district_ids())
);

CREATE POLICY documents_storage_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'documents');

CREATE POLICY plans_storage_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id IN ('plans', 'thumbnails'));

ALTER TABLE public.district_data_agreements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS agreements_select ON public.district_data_agreements;
CREATE POLICY agreements_select ON public.district_data_agreements FOR SELECT
USING (
  public.is_platform_admin()
  OR district_id IN (
    SELECT dm.district_id FROM public.district_memberships dm
    WHERE dm.user_id = auth.uid() AND dm.is_active = true
  )
);

CREATE TABLE IF NOT EXISTS public.sheet_markups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  sheet_id UUID NOT NULL REFERENCES public.sheets(id) ON DELETE CASCADE,
  created_on_revision_id UUID REFERENCES public.sheet_revisions(id) ON DELETE SET NULL,
  markup_type TEXT NOT NULL CHECK (markup_type IN ('pen','highlighter','cloud','arrow','line','rect','ellipse','text','distance','area')),
  geometry JSONB NOT NULL,
  style JSONB NOT NULL DEFAULT '{"color":"#ef4444","strokeWidth":2,"opacity":1}'::jsonb,
  label TEXT,
  measured_value NUMERIC(12,3),
  measured_unit TEXT,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sheet_pins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  sheet_id UUID NOT NULL REFERENCES public.sheets(id) ON DELETE CASCADE,
  pin_type TEXT NOT NULL CHECK (pin_type IN ('maintenance_task', 'asset', 'photo', 'note', 'fit_deficiency', 'plansrow_scan_needed')),
  x_norm NUMERIC(8,6) NOT NULL CHECK (x_norm >= 0 AND x_norm <= 1),
  y_norm NUMERIC(8,6) NOT NULL CHECK (y_norm >= 0 AND y_norm <= 1),
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  priority TEXT DEFAULT 'normal',
  linked_maintenance_id UUID,
  linked_asset_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sheet_hyperlinks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  source_revision_id UUID NOT NULL REFERENCES public.sheet_revisions(id) ON DELETE CASCADE,
  target_sheet_id UUID REFERENCES public.sheets(id) ON DELETE CASCADE,
  target_document_id UUID,
  callout_text TEXT NOT NULL,
  bbox_norm JSONB NOT NULL,
  is_auto_generated BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.share_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('sheet', 'sheet_set', 'building', 'document')),
  scope_ids UUID[] NOT NULL,
  recipient_name TEXT,
  recipient_email TEXT,
  recipient_company TEXT,
  allow_download BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.plansrow_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id UUID NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  facility_id UUID REFERENCES public.facilities(id) ON DELETE SET NULL,
  building_id UUID REFERENCES public.buildings(id) ON DELETE SET NULL,
  service_type TEXT NOT NULL CHECK (service_type IN ('lidar_scan', 'bim_modeling', 'as_built_drafting', 'structural_assessment', 'bulk_digitization')),
  trigger_context TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'quoted', 'won', 'closed')),
  requested_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.sheet_markups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sheet_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sheet_hyperlinks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.share_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plansrow_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY sheet_markups_select ON public.sheet_markups FOR SELECT
USING (
  public.is_platform_admin()
  OR (
    district_id IN (SELECT public.user_active_district_ids())
    AND (visibility = 'public' OR created_by = auth.uid())
  )
);

CREATE POLICY sheet_markups_write ON public.sheet_markups FOR ALL
USING (public.is_platform_admin() OR created_by = auth.uid())
WITH CHECK (public.is_platform_admin() OR created_by = auth.uid());

CREATE POLICY sheet_pins_select ON public.sheet_pins FOR SELECT
USING (public.is_platform_admin() OR district_id IN (SELECT public.user_active_district_ids()));

CREATE POLICY sheet_pins_write ON public.sheet_pins FOR ALL
USING (public.is_platform_admin() OR created_by = auth.uid())
WITH CHECK (public.is_platform_admin() OR created_by = auth.uid());

CREATE POLICY sheet_hyperlinks_select ON public.sheet_hyperlinks FOR SELECT
USING (public.is_platform_admin() OR district_id IN (SELECT public.user_active_district_ids()));

CREATE POLICY share_links_select ON public.share_links FOR SELECT
USING (public.is_platform_admin() OR public.user_has_district_role(district_id, ARRAY['district_admin','site_manager']::public.district_role[]));

CREATE POLICY plansrow_requests_select ON public.plansrow_requests FOR SELECT
USING (public.is_platform_admin() OR district_id IN (SELECT public.user_active_district_ids()));
