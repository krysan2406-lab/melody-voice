-- Track connected lesson participants and authorize Presence on the same private lesson channel.
-- Broadcast remains the transport for high-frequency piano keys and drawing previews.

drop policy if exists lesson_workspace_broadcast_receive on realtime.messages;
create policy lesson_workspace_broadcast_receive
on realtime.messages
for select to authenticated
using (
  extension in ('broadcast', 'presence')
  and (select realtime.topic()) like 'lesson-workspace:%'
  and private.can_access_lesson_workspace(split_part((select realtime.topic()), ':', 2))
);

drop policy if exists lesson_workspace_broadcast_send on realtime.messages;
create policy lesson_workspace_broadcast_send
on realtime.messages
for insert to authenticated
with check (
  extension in ('broadcast', 'presence')
  and (select realtime.topic()) like 'lesson-workspace:%'
  and private.can_access_lesson_workspace(split_part((select realtime.topic()), ':', 2))
);
