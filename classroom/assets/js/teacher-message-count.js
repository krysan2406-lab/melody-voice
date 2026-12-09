import { supabase } from "./core/supabase-client.js";

const nodes = () => document.querySelectorAll("#teacherMessageNavCount");
let channel = null;
let currentUserId = null;
let studioId = null;
let loading = false;
let pending = false;

function renderCount(value) {
  nodes().forEach((node) => {
    node.textContent = String(value).padStart(2, "0");
    node.dataset.countReady = "true";
  });
}

async function refreshCount() {
  if (!studioId || !currentUserId) return;
  if (loading) {
    pending = true;
    return;
  }
  loading = true;
  try {
    do {
      pending = false;
      const { count, error } = await supabase
        .from("classroom_messages")
        .select("id", { count: "exact", head: true })
        .eq("studio_id", studioId)
        .neq("sender_user_id", currentUserId)
        .is("read_at", null);
      if (error) throw error;
      renderCount(count || 0);
    } while (pending);
  } catch (error) {
    console.error("Could not refresh teacher unread message count", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
  } finally {
    loading = false;
  }
}

async function init() {
  const { data: { session }, error: authError } = await supabase.auth.getSession();
  if (authError) throw authError;
  if (!session?.user) return;
  currentUserId = session.user.id;

  const { data, error } = await supabase
    .from("studio_members")
    .select("studio_id")
    .eq("user_id", currentUserId)
    .eq("status", "active")
    .in("role", ["owner", "teacher"]);
  if (error) throw error;
  if (!data?.length) return;
  studioId = data[0].studio_id;

  await refreshCount();
  channel = supabase
    .channel("teacher-unread-message-count:" + studioId)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "classroom_messages",
      filter: "studio_id=eq." + studioId
    }, refreshCount)
    .subscribe((status) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn("Teacher unread message count realtime connection interrupted");
      }
    });

  window.addEventListener("focus", refreshCount);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshCount();
  });
}

init().catch((error) => {
  console.error("Teacher unread message count initialization failed", {
    message: error?.message || "Unknown error",
    code: error?.code || null
  });
});
