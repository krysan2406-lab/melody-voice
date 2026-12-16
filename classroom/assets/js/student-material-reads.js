import { supabase } from "./core/supabase-client.js";
import { readPages } from "./core/query-pages.js";

export const isTeacherMaterial = item => Boolean(item?.id && item.uploader_role === "teacher" && item.is_published);
export async function getMaterialReadIds(context) {
  const rows = await readPages(() => supabase.from("student_material_reads")
    .select("material_id").eq("student_profile_id", context.studentId).order("material_id"));
  return new Set(rows.map(row => row.material_id));
}
export async function markMaterialRead(context, item) {
  if (!isTeacherMaterial(item)) return;
  const { error } = await supabase.from("student_material_reads").insert({
    student_profile_id: context.studentId, material_id: item.id
  });
  // A second open (including another device) must not change the first read date.
  if (error && error.code !== "23505") throw error;
}
export function unreadTeacherMaterials(items, readIds) {
  return items.filter(item => isTeacherMaterial(item) && !readIds.has(item.id));
}
