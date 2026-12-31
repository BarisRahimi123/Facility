-- Local schema repair: the earlier buildings migration failed because the table
-- already existed without these columns, and no migration creates public.documents.

ALTER TABLE public.buildings
  ADD COLUMN IF NOT EXISTS building_number text,
  ADD COLUMN IF NOT EXISTS building_type text,
  ADD COLUMN IF NOT EXISTS square_footage numeric,
  ADD COLUMN IF NOT EXISTS construction_date date,
  ADD COLUMN IF NOT EXISTS number_of_rooms integer,
  ADD COLUMN IF NOT EXISTS year_built integer,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS created_by uuid,
  ADD COLUMN IF NOT EXISTS status text DEFAULT 'active';

ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS name text;

CREATE TABLE IF NOT EXISTS public.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  facility_id uuid REFERENCES public.facilities(id) ON DELETE CASCADE,
  building_id uuid REFERENCES public.buildings(id) ON DELETE CASCADE,
  folder_id uuid REFERENCES public.document_folders(id) ON DELETE SET NULL,
  name text NOT NULL,
  file_name text,
  file_size bigint,
  file_type text,
  file_url text,
  description text,
  category text DEFAULT 'General',
  version text,
  tags text[] DEFAULT '{}',
  uploaded_by uuid,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS documents_all ON public.documents;
CREATE POLICY documents_all ON public.documents FOR ALL USING (true) WITH CHECK (true);

INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS documents_storage_all ON storage.objects;
CREATE POLICY documents_storage_all ON storage.objects
  FOR ALL
  USING (bucket_id = 'documents')
  WITH CHECK (bucket_id = 'documents');
