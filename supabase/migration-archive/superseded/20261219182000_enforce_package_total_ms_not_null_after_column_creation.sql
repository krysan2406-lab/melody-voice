-- total_ms is introduced by the minute-based package migration.
-- Enforce the invariant only after that column is guaranteed to exist.
do $$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'lesson_packages'
      and column_name = 'total_ms'
  ) then
    raise exception 'lesson_packages.total_ms must exist before enforcing NOT NULL';
  end if;
end;
$$;

alter table public.lesson_packages
  alter column total_ms set not null;
