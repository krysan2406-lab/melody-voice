import { supabase } from "./core/supabase-client.js";

const nodes = () => document.querySelectorAll("#studentMessageNavCount");
let userId = null;
let studioId = null;
let studentProfileId = null;
let channel = null;
let loading = false;
let pending = false;

function renderCount(value) {
  nodes().forEach((node) => {
    node.textContent = String(value).padStart(2, "0");
    node.dataset.countReady = "true";
  });
}

function updateDashboardPreview(message) {
  const title = document.getElementById("studentLatestMessageTitle");
  const copy = document.getElementById("studentLatestMessageText");
  if (!title || !copy) return;

  if (!message) {
    title.textContent = "Ingen meldinger ennå";
    copy.textContent = "Når læreren din sender deg en melding, finner du den her.";
    return;
  }

  title.textContent = message.sender_user_id === userId
    ? "Du sendte den siste meldingen"
    : "Du har fått en melding fra læreren";
  const stamp = new Intl.DateTimeFormat("nb-NO", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"
  }).format(new Date(message.created_at));
  const excerpt = String(message.body || "").trim();
  copy.textContent = (excerpt.length > 100 ? excerpt.slice(0, 97) + "…" : excerpt) + " · " + stamp;
}

async function refreshCount() {
  if (!userId || !studioId || !studentProfileId) return;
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
        .eq("student_profile_id", studentProfileId)
        .neq("sender_user_id", userId)
        .is("read_at", null);
      if (error) throw error;
      renderCount(count || 0);
      const unreadLabel = document.getElementById("studentMessageUnreadLabel");
      if (unreadLabel) unreadLabel.textContent = String(count || 0).padStart(2, "0") + " NYE";

      if (document.getElementById("studentLatestMessageTitle")) {
        const { data: latest, error: latestError } = await supabase
          .from("classroom_messages")
          .select("sender_user_id, body, created_at")
          .eq("studio_id", studioId)
          .eq("student_profile_id", studentProfileId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (latestError) throw latestError;
        updateDashboardPreview(latest || null);
      }
    } while (pending);
  } catch (error) {
    console.error("Could not refresh student unread message count", {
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
  userId = session.user.id;

  const { data: membership, error: membershipError } = await supabase
    .from("studio_members")
    .select("id, studio_id")
    .eq("user_id", userId)
    .eq("role", "student")
    .eq("status", "active")
    .maybeSingle();
  if (membershipError) throw membershipError;
  if (!membership) return;
  studioId = membership.studio_id;

  const { data: profile, error: profileError } = await supabase
    .from("student_profiles")
    .select("id")
    .eq("studio_member_id", membership.id)
    .eq("studio_id", studioId)
    .maybeSingle();
  if (profileError) throw profileError;
  if (!profile) return;
  studentProfileId = profile.id;

  await refreshCount();
  channel = supabase
    .channel("student-unread-message-count:" + studentProfileId)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "classroom_messages",
      filter: "student_profile_id=eq." + studentProfileId
    }, refreshCount)
    .subscribe((status) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn("Student unread message count realtime connection interrupted");
      }
    });

  window.addEventListener("focus", refreshCount);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshCount();
  });
}

init().catch((error) => {
  console.error("Student unread message count initialization failed", {
    message: error?.message || "Unknown error",
    code: error?.code || null
  });
});
