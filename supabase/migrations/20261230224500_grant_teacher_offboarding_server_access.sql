-- Minimum database privileges for the server-only teacher offboarding function.
-- Browser roles are deliberately not granted these permissions.
grant select, delete on table public.classroom_materials to service_role;
grant select on table public.classroom_material_assignments to service_role;
grant update on table public.profiles to service_role;
