-- Close live USING (true) policies and scope tenant tables to district membership.

CREATE OR REPLACE FUNCTION public.user_can_access_district(p_district_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.is_platform_admin()
    OR (
      p_district_id IS NOT NULL
      AND p_district_id IN (SELECT public.user_active_district_ids())
    );
$$;

CREATE OR REPLACE FUNCTION public.user_can_write_district(p_district_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT public.user_has_district_role(
    p_district_id,
    ARRAY['district_admin'::public.district_role, 'site_manager'::public.district_role]
  );
$$;

CREATE OR REPLACE FUNCTION public.user_can_access_facility(p_facility_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.facilities f
    WHERE f.id = p_facility_id
      AND (
        public.user_can_access_district(f.district_id)
        OR f.is_public = true
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.user_can_write_facility(p_facility_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.facilities f
    WHERE f.id = p_facility_id
      AND public.user_can_write_district(f.district_id)
  );
$$;

CREATE OR REPLACE FUNCTION public.user_can_access_building(p_building_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.buildings b
    JOIN public.facilities f ON f.id = b.facility_id
    WHERE b.id = p_building_id
      AND (
        public.user_can_access_district(COALESCE(b.district_id, f.district_id))
        OR f.is_public = true
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.user_can_write_building(p_building_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.buildings b
    JOIN public.facilities f ON f.id = b.facility_id
    WHERE b.id = p_building_id
      AND public.user_can_write_district(COALESCE(b.district_id, f.district_id))
  );
$$;

UPDATE public.buildings b
SET district_id = f.district_id
FROM public.facilities f
WHERE b.facility_id = f.id
  AND b.district_id IS NULL
  AND f.district_id IS NOT NULL;

-- Facilities
DROP POLICY IF EXISTS "Allow public to view facilities" ON public.facilities;
CREATE POLICY facilities_select ON public.facilities FOR SELECT
USING (public.user_can_access_district(district_id) OR is_public = true);
CREATE POLICY facilities_write ON public.facilities FOR ALL
USING (public.user_can_write_district(district_id))
WITH CHECK (public.user_can_write_district(district_id));

-- Buildings
DROP POLICY IF EXISTS "Allow public to view buildings" ON public.buildings;
CREATE POLICY buildings_select ON public.buildings FOR SELECT
USING (public.user_can_access_building(id));
CREATE POLICY buildings_write ON public.buildings FOR ALL
USING (public.user_can_write_building(id))
WITH CHECK (public.user_can_write_district(district_id));

-- Rooms
DROP POLICY IF EXISTS "Enable delete for authenticated users" ON public.rooms;
DROP POLICY IF EXISTS "Enable insert for authenticated users" ON public.rooms;
DROP POLICY IF EXISTS "Enable read access for authenticated users" ON public.rooms;
DROP POLICY IF EXISTS "Enable update for authenticated users" ON public.rooms;
CREATE POLICY rooms_select ON public.rooms FOR SELECT
USING (public.user_can_access_building(building_id));
CREATE POLICY rooms_write ON public.rooms FOR ALL
USING (public.user_can_write_building(building_id))
WITH CHECK (public.user_can_write_building(building_id));

-- Photos, systems, renovations, aerials
DROP POLICY IF EXISTS "Allow all operations on facility_photos" ON public.facility_photos;
CREATE POLICY facility_photos_select ON public.facility_photos FOR SELECT
USING (public.user_can_access_facility(facility_id));
CREATE POLICY facility_photos_write ON public.facility_photos FOR ALL
USING (public.user_can_write_facility(facility_id))
WITH CHECK (public.user_can_write_facility(facility_id));

DROP POLICY IF EXISTS "Building photos are viewable by everyone" ON public.building_photos;
DROP POLICY IF EXISTS "Building photos are deletable by authenticated users" ON public.building_photos;
DROP POLICY IF EXISTS "Building photos are insertable by authenticated users" ON public.building_photos;
DROP POLICY IF EXISTS "Building photos are updatable by authenticated users" ON public.building_photos;
CREATE POLICY building_photos_select ON public.building_photos FOR SELECT
USING (public.user_can_access_building(building_id));
CREATE POLICY building_photos_write ON public.building_photos FOR ALL
USING (public.user_can_write_building(building_id))
WITH CHECK (public.user_can_write_building(building_id));

DROP POLICY IF EXISTS "Users can view aerial images" ON public.aerial_images;
DROP POLICY IF EXISTS "Users can insert aerial images" ON public.aerial_images;
DROP POLICY IF EXISTS "Users can update aerial images" ON public.aerial_images;
DROP POLICY IF EXISTS "Users can delete aerial images" ON public.aerial_images;
CREATE POLICY aerial_images_select ON public.aerial_images FOR SELECT
USING (public.user_can_access_facility(facility_id));
CREATE POLICY aerial_images_write ON public.aerial_images FOR ALL
USING (public.user_can_write_facility(facility_id))
WITH CHECK (public.user_can_write_facility(facility_id));

DROP POLICY IF EXISTS "Allow all operations on building_systems" ON public.building_systems;
CREATE POLICY building_systems_select ON public.building_systems FOR SELECT
USING (public.user_can_access_building(building_id));
CREATE POLICY building_systems_write ON public.building_systems FOR ALL
USING (public.user_can_write_building(building_id))
WITH CHECK (public.user_can_write_building(building_id));

DROP POLICY IF EXISTS "Allow all operations on renovations" ON public.renovations;
CREATE POLICY renovations_select ON public.renovations FOR SELECT
USING (public.user_can_access_building(building_id));
CREATE POLICY renovations_write ON public.renovations FOR ALL
USING (public.user_can_write_building(building_id))
WITH CHECK (public.user_can_write_building(building_id));

-- Users, tasks, invitations
DROP POLICY IF EXISTS "Users can view all users" ON public.users;
CREATE POLICY users_select ON public.users FOR SELECT
USING (
  id = auth.uid()
  OR public.is_platform_admin()
  OR EXISTS (
    SELECT 1
    FROM public.district_memberships mine
    JOIN public.district_memberships theirs
      ON theirs.district_id = mine.district_id
    WHERE mine.user_id = auth.uid()
      AND mine.is_active = true
      AND theirs.user_id = users.id
      AND theirs.is_active = true
  )
);

DROP POLICY IF EXISTS "Allow anyone to view tasks" ON public.tasks;
DROP POLICY IF EXISTS "Allow anyone to create tasks" ON public.tasks;
CREATE POLICY tasks_select ON public.tasks FOR SELECT
USING (
  public.is_platform_admin()
  OR created_by = auth.uid()::text
  OR (
    facility_id IS NOT NULL
    AND facility_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.user_can_access_facility(facility_id::uuid)
  )
);
CREATE POLICY tasks_write ON public.tasks FOR ALL
USING (
  public.is_platform_admin()
  OR created_by = auth.uid()::text
  OR (
    facility_id IS NOT NULL
    AND facility_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.user_can_write_facility(facility_id::uuid)
  )
)
WITH CHECK (
  public.is_platform_admin()
  OR created_by = auth.uid()::text
  OR (
    facility_id IS NOT NULL
    AND facility_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.user_can_write_facility(facility_id::uuid)
  )
);

DROP POLICY IF EXISTS "Users can view their facility invitations" ON public.facility_invitations;
DROP POLICY IF EXISTS "Users can update their facility invitations" ON public.facility_invitations;
DROP POLICY IF EXISTS "Users can create facility invitations" ON public.facility_invitations;
CREATE POLICY facility_invitations_select ON public.facility_invitations FOR SELECT
USING (
  public.is_platform_admin()
  OR auth.uid() = inviter_id
  OR invitee_email = auth.email()
);
CREATE POLICY facility_invitations_write ON public.facility_invitations FOR ALL
USING (public.is_platform_admin() OR auth.uid() = inviter_id)
WITH CHECK (public.is_platform_admin() OR auth.uid() = inviter_id);

-- Fields and reservations had RLS disabled
ALTER TABLE public.fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_folders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS fields_select ON public.fields;
DROP POLICY IF EXISTS fields_write ON public.fields;
CREATE POLICY fields_select ON public.fields FOR SELECT
USING (is_public = true OR public.user_can_access_facility(facility_id));
CREATE POLICY fields_write ON public.fields FOR ALL
USING (public.user_can_write_facility(facility_id))
WITH CHECK (public.user_can_write_facility(facility_id));

DROP POLICY IF EXISTS reservations_select ON public.reservations;
DROP POLICY IF EXISTS reservations_write ON public.reservations;
CREATE POLICY reservations_select ON public.reservations FOR SELECT
USING (
  public.is_platform_admin()
  OR created_by_user_id = auth.uid()
  OR (facility_id IS NOT NULL AND public.user_can_access_facility(facility_id))
);
CREATE POLICY reservations_write ON public.reservations FOR ALL
USING (
  public.is_platform_admin()
  OR created_by_user_id = auth.uid()
  OR (facility_id IS NOT NULL AND public.user_can_write_facility(facility_id))
)
WITH CHECK (
  public.is_platform_admin()
  OR created_by_user_id = auth.uid()
  OR (facility_id IS NOT NULL AND public.user_can_write_facility(facility_id))
);

DROP POLICY IF EXISTS document_folders_select ON public.document_folders;
DROP POLICY IF EXISTS document_folders_write ON public.document_folders;
CREATE POLICY document_folders_select ON public.document_folders FOR SELECT
USING (
  (facility_id IS NOT NULL AND public.user_can_access_facility(facility_id))
  OR (building_id IS NOT NULL AND public.user_can_access_building(building_id))
);
CREATE POLICY document_folders_write ON public.document_folders FOR ALL
USING (
  (facility_id IS NOT NULL AND public.user_can_write_facility(facility_id))
  OR (building_id IS NOT NULL AND public.user_can_write_building(building_id))
)
WITH CHECK (
  (facility_id IS NOT NULL AND public.user_can_write_facility(facility_id))
  OR (building_id IS NOT NULL AND public.user_can_write_building(building_id))
);

-- Legacy plans have no district_id; stop treating any district membership as global read
DROP POLICY IF EXISTS plans_select ON public.plans;
CREATE POLICY plans_select ON public.plans FOR SELECT
USING (public.is_platform_admin() OR uploaded_by = auth.uid());

DROP POLICY IF EXISTS plans_folders_select ON public.plans_folders;
CREATE POLICY plans_folders_select ON public.plans_folders FOR SELECT
USING (public.is_platform_admin() OR created_by = auth.uid());

-- Storage: documents/plans buckets are private and path-scoped
DROP POLICY IF EXISTS documents_storage_read ON storage.objects;
CREATE POLICY documents_storage_read ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'documents'
  AND (
    public.is_platform_admin()
    OR (
      (storage.foldername(name))[1] = 'facilities'
      AND public.user_can_access_facility(((storage.foldername(name))[2])::uuid)
    )
    OR (
      (storage.foldername(name))[1] = 'buildings'
      AND public.user_can_access_building(((storage.foldername(name))[2])::uuid)
    )
  )
);

DROP POLICY IF EXISTS plans_storage_read ON storage.objects;
CREATE POLICY plans_storage_read ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id IN ('plans', 'thumbnails')
  AND public.is_platform_admin()
);
