create index if not exists lesson_workspace_strokes_material_idx
  on public.lesson_workspace_strokes (material_id);

create index if not exists lesson_workspace_strokes_user_idx
  on public.lesson_workspace_strokes (user_id);
