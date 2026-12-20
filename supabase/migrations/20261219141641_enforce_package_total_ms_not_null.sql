-- The generated package total is derived from non-null source columns and
-- must itself be guaranteed non-null for all balance calculations.
alter table public.lesson_packages
  alter column total_ms set not null;
