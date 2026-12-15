create or replace function private.accept_student_invitation_impl(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_display_name text;
  v_invite private.studio_invitations%rowtype;
  v_member_id uuid;
  v_member_role text;
  v_member_status text;
  v_profile_id uuid;
begin
  if v_user_id is null then
    raise exception 'Sign in before accepting an invitation' using errcode = '28000';
  end if;
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid or expired invitation' using errcode = '22023';
  end if;
  select lower(u.email), coalesce(nullif(trim(p.display_name), ''), '')
    into v_email, v_display_name
  from auth.users u left join public.profiles p on p.user_id = u.id
  where u.id = v_user_id and u.email_confirmed_at is not null;
  if v_email is null then
    raise exception 'Confirm your email address before accepting' using errcode = '42501';
  end if;
  select * into v_invite from private.studio_invitations i
  where i.token_hash = extensions.digest(p_token, 'sha256') for update;
  if not found or v_invite.accepted_at is not null or v_invite.revoked_at is not null
     or v_invite.expires_at <= now() or v_invite.invited_email <> v_email then
    raise exception 'Invalid or expired invitation' using errcode = '22023';
  end if;
  insert into public.studio_members (studio_id, user_id, role, status, invited_by)
  values (v_invite.studio_id, v_user_id, 'student', 'active', v_invite.invited_by)
  on conflict (studio_id, user_id) do nothing;
  select id, role, status into v_member_id, v_member_role, v_member_status
  from public.studio_members where studio_id = v_invite.studio_id and user_id = v_user_id;
  if v_member_id is null then
    raise exception 'Could not create studio membership' using errcode = '23503';
  end if;
  if v_member_role <> 'student' or v_member_status <> 'active' then
    raise exception 'An incompatible membership already exists' using errcode = '23505';
  end if;
  insert into public.student_profiles (studio_id, studio_member_id, preferred_name)
  values (v_invite.studio_id, v_member_id, v_display_name)
  on conflict (studio_member_id) do nothing returning id into v_profile_id;
  if v_profile_id is null then
    select id into v_profile_id from public.student_profiles where studio_member_id = v_member_id;
  end if;
  update private.studio_invitations set accepted_at = now(), accepted_by = v_user_id
  where id = v_invite.id;
  return jsonb_build_object('studio_id', v_invite.studio_id,
    'membership_id', v_member_id, 'student_profile_id', v_profile_id, 'role', 'student');
end;
$$;
revoke all on function private.accept_student_invitation_impl(text) from public, anon;
grant execute on function private.accept_student_invitation_impl(text) to authenticated;

create or replace function public.accept_student_invitation(p_token text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.accept_student_invitation_impl(p_token);
$$;
revoke all on function public.accept_student_invitation(text) from public, anon;
grant execute on function public.accept_student_invitation(text) to authenticated;
