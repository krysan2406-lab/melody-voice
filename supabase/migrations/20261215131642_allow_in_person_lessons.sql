-- Previously applied to the development database; preserve it for fresh deployments.
alter table public.lessons
  drop constraint lessons_delivery_mode_check,
  add constraint lessons_delivery_mode_check check (delivery_mode in ('online','in_person')),
  add column if not exists location text;
