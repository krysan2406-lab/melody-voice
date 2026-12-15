create or replace function public.revoke_student_invitation(
  p_invitation_id uuid,
  p_invited_by uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
begin
  update private.studio_invitations
     set revoked_at = now()
   where id = p_invitation_id
     and invited_by = p_invited_by
     and accepted_at is null
     and revoked_at is null;
  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;
revoke all on function public.revoke_student_invitation(uuid, uuid) from public, anon, authenticated;
grant execute on function public.revoke_student_invitation(uuid, uuid) to service_role;
