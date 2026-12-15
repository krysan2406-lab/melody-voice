import { supabase } from "./core/supabase-client.js?v=20261209-2";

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

    const { data: studentMemberships, error: studentsError } = await supabase
      .from("studio_members")
      .select("id")
      .eq("studio_id", studioId)
      .eq("role", "student")
      .eq("status", "active");
    if (studentsError) throw studentsError;

    const memberIds = (studentMemberships || []).map((member) => member.id);
    if (!memberIds.length) {
      renderCount(0);
      return;
    }

    const { data: profiles, error: profilesError } = await supabase
      .from("student_profiles")
      .select("id")
      .eq("studio_id", studioId)
      .in("studio_member_id", memberIds);
    if (profilesError) throw profilesError;

    renderCount(profiles?.length || 0);
  } catch (error) {
    console.error("Could not load active student navigation count", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
    renderCount(null);
  }
}

loadActiveStudentCount();
window.addEventListener("focus", loadActiveStudentCount);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") loadActiveStudentCount();
});
