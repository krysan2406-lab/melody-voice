-- The invitation details lookup is called only by the server-side Edge Function.
-- The unguessable one-time token is validated there and only non-sensitive course
-- details are returned to the unauthenticated invitation page.
revoke all on function public.get_student_invitation_details(text)
  from public, anon, authenticated;
grant execute on function public.get_student_invitation_details(text)
  to service_role;
