create or replace function public.create_student_invitation(
  p_studio_id uuid, p_invited_email text, p_token text, p_invited_by uuid, p_expires_at timestamptz
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_email text := lower(trim(p_invited_email)); v_id uuid; v_recent_count integer;
begin
  if p_studio_id is null or p_invited_by is null then
    raise exception 'Invalid invitation request' using errcode = '22023';
  end if;
  if v_email is null or char_length(v_email) not between 3 and 320
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Invalid email address' using errcode = '22023';
  end if;
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid invitation token' using errcode = '22023';
  end if;
  if p_expires_at <= now() or p_expires_at > now() + interval '7 days' then
    raise exception 'Invalid invitation expiry' using errcode = '22023';
  end if;
  if not private.is_studio_staff_for_user(p_studio_id, p_invited_by) then
    raise exception 'Not authorized to invite students' using errcode = '42501';
  end if;
  select count(*) into v_recent_count from private.studio_invitations
  where invited_by = p_invited_by and created_at > now() - interval '1 hour';
  if v_recent_count >= 10 then
    raise exception 'Invitation rate limit reached' using errcode = 'P0001';
  end if;
  update private.studio_invitations set revoked_at = now()
  where studio_id = p_studio_id and invited_email = v_email
    and accepted_at is null and revoked_at is null;
  insert into private.studio_invitations
    (studio_id, invited_email, role, token_hash, invited_by, expires_at)
  values (p_studio_id, v_email, 'student', extensions.digest(p_token, 'sha256'), p_invited_by, p_expires_at)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.create_student_invitation(uuid, text, text, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.create_student_invitation(uuid, text, text, uuid, timestamptz) to service_role;
