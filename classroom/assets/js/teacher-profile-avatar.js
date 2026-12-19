import { supabase } from "./core/supabase-client.js";

const BUCKET = "teacher-avatars";

function initials(name) {
  return String(name || "Teacher").trim().split(/\\s+/).filter(Boolean).slice(0, 2)
    .map(part => part.charAt(0)).join("").toLocaleUpperCase("no") || "T";
}

export function renderTeacherAvatar(path, displayName = "") {
  const url = path
    ? supabase.storage.from(BUCKET).getPublicUrl(path).data?.publicUrl
    : "";
  document.querySelectorAll("[data-teacher-avatar]").forEach(node => {
    node.replaceChildren();
    if (!url) {
      node.textContent = initials(displayName);
      return;
    }
    const img = document.createElement("img");
    img.src = url;
    img.alt = "";
    img.decoding = "async";
    img.loading = "lazy";
    img.addEventListener("error", () => {
      img.remove();
      node.textContent = initials(displayName);
    }, { once: true });
    node.append(img);
  });
}

export async function loadTeacherAvatar(userId, fallbackName = "") {
  if (!userId) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("display_name, avatar_path")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  const name = data?.display_name || fallbackName;
  renderTeacherAvatar(data?.avatar_path || null, name);
  return data || null;
}

(async () => {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data?.session?.user) return;
    const user = data.session.user;
    const fallback = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || "";
    await loadTeacherAvatar(user.id, fallback);
  } catch (error) {
    console.warn("Could not load teacher profile photo", error?.message || error);
  }
})();
