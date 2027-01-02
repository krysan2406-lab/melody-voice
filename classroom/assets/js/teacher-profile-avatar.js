import { supabase } from "./core/supabase-client.js";

const BUCKET = "teacher-avatars";
let renderRevision = 0;
let activeUserId = null;
const CACHE_PREFIX = "melodyVoiceTeacherAvatarV1:";

function saveAvatarCache(path, name = "") {
  if (!activeUserId) return;
  try {
    if (!path) {
      localStorage.removeItem(CACHE_PREFIX + activeUserId);
      document.documentElement.style.removeProperty("--teacher-avatar-preload");
      return;
    }
    const url = supabase.storage.from(BUCKET).getPublicUrl(path).data?.publicUrl;
    if (!url) return;
    localStorage.setItem(CACHE_PREFIX + activeUserId, JSON.stringify({ path, url, name, savedAt: Date.now() }));
    document.documentElement.style.setProperty("--teacher-avatar-preload", `url("${url.replace(/["\\]/g, "\\let renderRevision = 0;")}")`);
  } catch (error) {
    console.warn("Could not cache teacher avatar", error?.message || error);
  }
}

function initials(name) {
  return String(name || "Teacher").trim().split(/\s+/).filter(Boolean).slice(0, 2)
    .map(part => part.charAt(0)).join("").toLocaleUpperCase("no") || "T";
}

function paintFallback(node, name) {
  node.dataset.avatarState = "fallback";
  node.replaceChildren(document.createTextNode(initials(name)));
}

export function renderTeacherAvatar(path, displayName = "", options = {}) {
  const revision = ++renderRevision;
  const nodes = [...document.querySelectorAll("[data-teacher-avatar]")];
  if (options.clearCache) saveAvatarCache(null, displayName);
  if (path) saveAvatarCache(path, displayName);
  if (!path) {
    nodes.forEach(node => paintFallback(node, displayName));
    return;
  }

  const url = supabase.storage.from(BUCKET).getPublicUrl(path).data?.publicUrl;
  if (!url) {
    nodes.forEach(node => paintFallback(node, displayName));
    return;
  }

  nodes.forEach(node => {
    // Keep an already-rendered image visible while a replacement is loading.
    if (node.dataset.avatarUrl === url && node.querySelector("img")) return;
    if (!node.querySelector("img")) paintFallback(node, displayName);

    const img = new Image();
    img.alt = "";
    img.decoding = "async";
    img.loading = "eager";
    img.fetchPriority = "high";
    img.addEventListener("load", () => {
      if (revision !== renderRevision || !node.isConnected) return;
      img.className = "teacher-avatar-image";
      node.replaceChildren(img);
      node.dataset.avatarUrl = url;
      node.dataset.avatarState = "loaded";
    }, { once: true });
    img.addEventListener("error", () => {
      if (revision !== renderRevision || !node.isConnected) return;
      // Keep the last good photo visible if a refresh of the same profile fails.
      if (node.querySelector("img")) {
        node.dataset.avatarState = "stale";
        return;
      }
      node.dataset.avatarUrl = "";
      paintFallback(node, displayName);
    }, { once: true });
    img.src = url;
  });
}

export async function loadTeacherAvatar(userId, fallbackName = "") {
  if (!userId) {
    try {
    const cached = JSON.parse(localStorage.getItem(CACHE_PREFIX + userId) || "null");
    if (cached?.url && cached?.path) renderTeacherAvatar(cached.path, cached.name || fallbackName);
    else renderTeacherAvatar(null, fallbackName);
  } catch {
    renderTeacherAvatar(null, fallbackName);
  }
    return null;
  }

  activeUserId = userId;
  // Reuse the last successful photo immediately; refresh it in the background.
  renderTeacherAvatar(null, fallbackName);
  document.querySelectorAll("[data-teacher-name]").forEach(node => {
    node.textContent = fallbackName || "—";
  });

  const { data, error } = await supabase
    .from("profiles")
    .select("display_name, avatar_path")
    .eq("user_id", userId)
    .maybeSingle();

  const name = data?.display_name || fallbackName;
  document.querySelectorAll("[data-teacher-name]").forEach(node => {
    node.textContent = name || "—";
  });

  // A temporary profile-query failure must not erase the authenticated user's
  // fallback identity or prevent the rest of the teacher page from rendering.
  if (error) {
    console.warn("Could not load teacher profile details", error.message || error);
    return null;
  }

  renderTeacherAvatar(data?.avatar_path || null, name, { clearCache: !data?.avatar_path });
  return data || null;
}

(async () => {
  try {
    const { data, error } = await supabase.auth.getSession();
    const user = data?.session?.user;
    if (error || !user) return;
    const fallback = user.user_metadata?.full_name
      || user.user_metadata?.name
      || user.email?.split("@")[0]
      || "";
    await loadTeacherAvatar(user.id, fallback);
  } catch (error) {
    console.warn("Could not load teacher profile photo", error?.message || error);
    document.querySelectorAll("[data-teacher-avatar]").forEach(node => {
      if (!node.textContent.trim() && !node.querySelector("img")) paintFallback(node, "Teacher");
    });
  }
})();
