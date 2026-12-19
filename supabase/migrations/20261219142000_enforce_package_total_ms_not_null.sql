-- This migration may run before total_ms is introduced on a clean database.
-- The constraint is applied by the follow-up migration after the column exists.
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'lesson_packages'
      and column_name = 'total_ms'
  ) then
    alter table public.lesson_packages
      alter column total_ms set not null;
  end if;
end;
$$;
