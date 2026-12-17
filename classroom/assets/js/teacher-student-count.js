import { createQueuedRefresh, bindRefreshLifecycle } from "./core/refresh-lifecycle.js";
import { supabase } from "./core/supabase-client.js";

const countNodes = () => document.querySelectorAll("#teacherActiveNavCount");

function renderCount(value) {
  countNodes().forEach((node) => {
    if (value === null) {
      node.textContent = "";
      node.removeAttribute("data-count-ready");
      return;
    }
    // Always render a plain integer: never show padded values such as "01".
    const numericValue = Number(value);
    node.textContent = Number.isFinite(numericValue)
      ? String(Math.max(0, Math.trunc(numericValue)))
      : "";
    node.dataset.countReady = "true";
  });
}

async function loadActiveStudentCount() {
  try {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!session?.user) {
      renderCount(null);
      return;
    }

    const { data: staffMemberships, error: staffError } = await supabase
      .from("studio_members")
      .select("studio_id")
      .eq("user_id", session.user.id)
      .eq("status", "active")
      .in("role", ["owner", "teacher"]);
    if (staffError) throw staffError;

    const studioId = staffMemberships?.[0]?.studio_id;
    if (!studioId) {
      renderCount(0);
      return;
    }

    // Count active student memberships only, never archived profiles.
    const { count, error: profilesError } = await supabase
      .from("studio_members").select("id", { count: "exact", head: true })
      .eq("studio_id", studioId).eq("role","student").eq("status","active");
    if (profilesError) throw profilesError;
    renderCount(count ?? 0);
  } catch (error) {
    console.error("Could not load active student navigation count", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
    renderCount(null);
  }
}

const refresh = createQueuedRefresh(loadActiveStudentCount);
refresh();
bindRefreshLifecycle(supabase, null, refresh);
