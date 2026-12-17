
alter table public.notification_preferences
 add column email_lesson_reminders_enabled boolean not null default true,
 add column lesson_reminder_minutes integer not null default 15 check (lesson_reminder_minutes in (15,30,60)),
 add column lesson_reminder_locale text check (lesson_reminder_locale in ('no','uk','ru'));

create table private.lesson_reminder_outbox (
 id uuid primary key default gen_random_uuid(),
 lesson_id uuid not null references public.lessons(id) on delete restrict,
 starts_at timestamptz not null,
 status text not null default 'retry' check(status in ('retry','processing','sent','failed','suppressed','expired')),
 attempts integer not null default 0,
 next_attempt_at timestamptz not null default now(),
 lease_id uuid,
 lease_until timestamptz,
 payload jsonb,
 provider_message_id text,
 last_error text,
 created_at timestamptz not null default now(),
 sent_at timestamptz,
 unique (lesson_id,starts_at)
);
alter table private.lesson_reminder_outbox enable row level security;
revoke all on private.lesson_reminder_outbox from public,anon,authenticated;
create index lesson_reminder_outbox_due_idx on private.lesson_reminder_outbox(status,next_attempt_at);
create index lesson_reminders_upcoming_idx on public.lessons(starts_at) where status='scheduled';

-- Use only the confirmed sign-in email, never the teacher-editable contact field.
create function private.lesson_reminder_candidates(p_now timestamptz)
returns table(lesson_id uuid,starts_at timestamptz,payload jsonb)
language sql stable set search_path='' as $$
 select l.id,l.starts_at,jsonb_build_object(
  'lesson_id',l.id,'starts_at',l.starts_at,'duration_minutes',l.duration_minutes,
  'recipient_user_id',m.user_id,'recipient_email',u.email,
  'locale',coalesce(n.lesson_reminder_locale,p.locale,'no'),'teacher_name',coalesce(nullif(t.display_name,''),'Melody Voice'),
  'subject',l.subject,'delivery_mode',l.delivery_mode,'location',l.location,'timezone',s.timezone)
 from public.lessons l
 join public.student_profiles sp on sp.id=l.student_profile_id and sp.studio_id=l.studio_id
 join public.studio_members m on m.id=sp.studio_member_id and m.studio_id=l.studio_id and m.role='student' and m.status='active' and m.archived_at is null
 join auth.users u on u.id=m.user_id and u.email_confirmed_at is not null and u.email is not null and u.email<>''
 join public.studios s on s.id=l.studio_id
 left join public.profiles p on p.user_id=m.user_id
 left join public.profiles t on t.user_id=l.teacher_user_id
 left join public.notification_preferences n on n.user_id=m.user_id
 where l.status='scheduled' and l.starts_at>p_now+interval '30 seconds'
 and l.starts_at<=p_now+make_interval(mins=>coalesce(n.lesson_reminder_minutes,15))
 and coalesce(n.email_lesson_reminders_enabled,true)
 and exists(select 1 from public.studio_members tm where tm.studio_id=l.studio_id and tm.user_id=l.teacher_user_id and tm.role in ('owner','teacher') and tm.status='active')
$$;
revoke all on function private.lesson_reminder_candidates(timestamptz) from public,anon,authenticated;

create function public.claim_lesson_reminders(p_limit integer default 10)
returns table(outbox_id uuid,lease_id uuid,payload jsonb)
language plpgsql security definer set search_path='' as $$
declare stamp timestamptz:=clock_timestamp();
begin
 -- Serialize short claims, not email delivery. Expired leases are retried.
 if not pg_try_advisory_xact_lock(706914523) then return; end if;
 update private.lesson_reminder_outbox o set status='expired',payload=null,lease_id=null,lease_until=null
 where o.status in ('retry','processing') and o.starts_at<=stamp+interval '30 seconds';
 return query
 with due as (
 select c.lesson_id,c.starts_at,c.payload from private.lesson_reminder_candidates(stamp) c
 left join private.lesson_reminder_outbox o on o.lesson_id=c.lesson_id and o.starts_at=c.starts_at
 where o.id is null or (o.attempts<4 and ((o.status='retry' and o.next_attempt_at<=stamp) or (o.status='processing' and o.lease_until<=stamp)))
 order by c.starts_at,c.lesson_id limit greatest(1,least(coalesce(p_limit,10),10))
 ), grabbed as (
 insert into private.lesson_reminder_outbox as o(lesson_id,starts_at,status,attempts,lease_id,lease_until,payload)
 select d.lesson_id,d.starts_at,'processing',1,gen_random_uuid(),stamp+interval '2 minutes',d.payload from due d
 on conflict(lesson_id,starts_at) do update set status='processing',attempts=o.attempts+1,lease_id=gen_random_uuid(),lease_until=stamp+interval '2 minutes'
 returning o.id,o.lease_id,o.payload
 )
 select g.id,g.lease_id,g.payload from grabbed g;
end $$;
revoke all on function public.claim_lesson_reminders(integer) from public,anon,authenticated;
grant execute on function public.claim_lesson_reminders(integer) to service_role;

-- Recheck immediately before the external request; stale or opted-out records are not sent.
create function public.validate_lesson_reminder(p_id uuid,p_lease uuid)
returns boolean language sql security definer set search_path='' as $$
 select exists(select 1 from private.lesson_reminder_outbox o join private.lesson_reminder_candidates(clock_timestamp()) c
 on c.lesson_id=o.lesson_id and c.starts_at=o.starts_at and c.payload=o.payload
 where o.id=p_id and o.lease_id=p_lease and o.status='processing' and o.lease_until>clock_timestamp())
$$;
revoke all on function public.validate_lesson_reminder(uuid,uuid) from public,anon,authenticated;
grant execute on function public.validate_lesson_reminder(uuid,uuid) to service_role;

create function public.finish_lesson_reminder(p_id uuid,p_lease uuid,p_status text,p_provider_id text default null,p_error text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare changed integer;
begin
 if p_status not in ('sent','retry','failed','suppressed') then raise exception 'INVALID_REMINDER_STATUS'; end if;
 update private.lesson_reminder_outbox o
 set status=case when p_status='retry' and o.attempts>=4 then 'failed' else p_status end,
 next_attempt_at=clock_timestamp()+make_interval(mins=>least(4,o.attempts)),
 lease_id=null,lease_until=null,
 provider_message_id=case when p_status='sent' then left(p_provider_id,200) else null end,
 sent_at=case when p_status='sent' then clock_timestamp() else null end,
 last_error=left(p_error,200),
 payload=case when p_status='retry' and o.attempts<4 then o.payload else null end
 where o.id=p_id and o.lease_id=p_lease and o.status='processing';
 get diagnostics changed=row_count; return changed=1;
end $$;
revoke all on function public.finish_lesson_reminder(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.finish_lesson_reminder(uuid,uuid,text,text,text) to service_role;

-- The existing verified server hook secret remains in Vault. Never embed secrets in migrations.
create function private.dispatch_lesson_reminders()
returns bigint language plpgsql security definer set search_path='' as $$
declare stamp timestamptz:=clock_timestamp(); project_url text; hook_secret text; request_id bigint;
begin
 update private.lesson_reminder_outbox o set status='expired',payload=null,lease_id=null,lease_until=null
 where o.status in ('retry','processing') and (o.starts_at<=stamp+interval '30 seconds' or (o.attempts>=4 and o.lease_until<=stamp));
 if not exists(select 1 from private.lesson_reminder_candidates(stamp) c left join private.lesson_reminder_outbox o on o.lesson_id=c.lesson_id and o.starts_at=c.starts_at
 where o.id is null or (o.attempts<4 and ((o.status='retry' and o.next_attempt_at<=stamp) or (o.status='processing' and o.lease_until<=stamp)))) then return null; end if;
 select decrypted_secret into project_url from vault.decrypted_secrets where name='classroom_message_email_project_url';
 select decrypted_secret into hook_secret from vault.decrypted_secrets where name='classroom_message_email_hook_secret';
 if project_url is null or hook_secret is null then raise exception 'REMINDER_DISPATCH_NOT_CONFIGURED'; end if;
 select net.http_post(url:=rtrim(project_url,'/')||'/functions/v1/send-lesson-reminders',
 headers:=jsonb_build_object('Content-Type','application/json','x-classroom-email-hook-secret',hook_secret),body:='{}'::jsonb,timeout_milliseconds:=120000) into request_id;
 return request_id;
end $$;
revoke all on function private.dispatch_lesson_reminders() from public,anon,authenticated;
