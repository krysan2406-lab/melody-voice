do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='lessons') then
    alter publication supabase_realtime add table public.lessons;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='lesson_packages') then
    alter publication supabase_realtime add table public.lesson_packages;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='lesson_package_ledger') then
    alter publication supabase_realtime add table public.lesson_package_ledger;
  end if;
end $$;
