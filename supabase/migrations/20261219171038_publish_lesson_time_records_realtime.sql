do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname='supabase_realtime'
      and schemaname='public'
      and tablename='lesson_time_records'
  ) then
    alter publication supabase_realtime add table public.lesson_time_records;
  end if;
end $$;
