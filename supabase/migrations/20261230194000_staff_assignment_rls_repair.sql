-- Staff assignment admin policies queried auth.users, which the authenticated
-- role cannot read. Use the platform-admin helper on public.users instead.

DROP POLICY IF EXISTS "Admins can manage all assignments" ON public.staff_facility_assignments;
DROP POLICY IF EXISTS "Admins can manage all field assignments" ON public.staff_field_assignments;
DROP POLICY IF EXISTS "Admins can manage all room assignments" ON public.staff_room_assignments;

CREATE POLICY "Admins can manage all assignments"
ON public.staff_facility_assignments
FOR ALL
USING (public.is_platform_admin())
WITH CHECK (public.is_platform_admin());

CREATE POLICY "Admins can manage all field assignments"
ON public.staff_field_assignments
FOR ALL
USING (public.is_platform_admin())
WITH CHECK (public.is_platform_admin());

CREATE POLICY "Admins can manage all room assignments"
ON public.staff_room_assignments
FOR ALL
USING (public.is_platform_admin())
WITH CHECK (public.is_platform_admin());
