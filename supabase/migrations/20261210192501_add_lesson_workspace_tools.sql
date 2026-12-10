-- Shared piano and collaborative PDF annotation workspace for scheduled JaaS lessons.

create or replace function private.can_access_lesson_workspace(p_lesson_id text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.lessons l
      where l.id::text = p_lesson_id
        and l.status = 'scheduled'
        and (
          l.teacher_user_id = (select auth.uid())
          or exists (
            select 1
            from public.student_profiles sp
            join public.studio_members sm
              on sm.id = sp.studio_member_id
             and sm.studio_id = sp.studio_id
            where sp.id = l.student_profile_id
              and sp.studio_id = l.studio_id
              and sm.user_id = (select auth.uid())
              and sm.role = 'student'
              and sm.status = 'active'
          )
        )
    );
$function$;

revoke all on function private.can_access_lesson_workspace(text) from public, anon;
grant execute on function private.can_access_lesson_workspace(text) to authenticated;

create table if not exists public.lesson_workspace_strokes (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  material_id uuid not null references public.classroom_materials(id) on delete cascade,
  page_number integer not null check (page_number > 0),
  user_id uuid not null references auth.users(id) on delete cascade,
  tool text not null check (tool in ('pen', 'highlighter')),
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  size real not null check (size between 0.001 and 0.04),
  points jsonb not null check (
    jsonb_typeof(points) = 'array'
    and jsonb_array_length(points) between 1 and 2000
  ),
  created_at timestamptz not null default now()
);

create index if not exists lesson_workspace_strokes_page_idx
  on public.lesson_workspace_strokes (lesson_id, material_id, page_number, created_at);

alter table public.lesson_workspace_strokes enable row level security;

grant select, insert, delete on public.lesson_workspace_strokes to authenticated;
revoke all on public.lesson_workspace_strokes from anon;

drop policy if exists lesson_workspace_strokes_select_participants on public.lesson_workspace_strokes;
create policy lesson_workspace_strokes_select_participants
on public.lesson_workspace_strokes
for select to authenticated
using (
  private.can_access_lesson_workspace(lesson_id::text)
  and exists (
    select 1
    from public.classroom_materials cm
    join public.lessons l on l.id = lesson_workspace_strokes.lesson_id
    where cm.id = lesson_workspace_strokes.material_id
      and cm.studio_id = l.studio_id
      and cm.mime_type = 'application/pdf'
      and cm.storage_path is not null
  )
);

drop policy if exists lesson_workspace_strokes_insert_participants on public.lesson_workspace_strokes;
create policy lesson_workspace_strokes_insert_participants
on public.lesson_workspace_strokes
for insert to authenticated
with check (
  user_id = (select auth.uid())
  and private.can_access_lesson_workspace(lesson_id::text)
  and exists (
    select 1
    from public.classroom_materials cm
    join public.lessons l on l.id = lesson_workspace_strokes.lesson_id
    where cm.id = lesson_workspace_strokes.material_id
      and cm.studio_id = l.studio_id
      and cm.mime_type = 'application/pdf'
      and cm.storage_path is not null
  )
);

drop policy if exists lesson_workspace_strokes_delete_owner_or_teacher on public.lesson_workspace_strokes;
create policy lesson_workspace_strokes_delete_owner_or_teacher
on public.lesson_workspace_strokes
for delete to authenticated
using (
  private.can_access_lesson_workspace(lesson_id::text)
  and (
    user_id = (select auth.uid())
    or exists (
      select 1
      from public.lessons l
      where l.id = lesson_workspace_strokes.lesson_id
        and l.teacher_user_id = (select auth.uid())
    )
  )
);

drop policy if exists lesson_workspace_broadcast_receive on realtime.messages;
create policy lesson_workspace_broadcast_receive
on realtime.messages
for select to authenticated
using (
  extension = 'broadcast'
  and (select realtime.topic()) like 'lesson-workspace:%'
  and private.can_access_lesson_workspace(split_part((select realtime.topic()), ':', 2))
);

drop policy if exists lesson_workspace_broadcast_send on realtime.messages;
create policy lesson_workspace_broadcast_send
on realtime.messages
for insert to authenticated
with check (
  extension = 'broadcast'
  and (select realtime.topic()) like 'lesson-workspace:%'
  and private.can_access_lesson_workspace(split_part((select realtime.topic()), ':', 2))
);
