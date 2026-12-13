import { supabase } from "./core/supabase-client.js?v=20261209-2";

const input = document.getElementById("teacherEmailMessagesEnabled");
const status = document.getElementById("teacherEmailNotificationStatus");

function show(message, error = false) {
  if (!status) return;
  status.textContent = window.classroomTranslateText
    ? window.classroomTranslateText(message)
    : message;
  status.dataset.error = error ? "true" : "false";
}

async function init() {
  if (!input || !status) return;
  try {
    const { data: { session }, error: authError } = await supabase.auth.getSession();
    if (authError) throw authError;
    if (!session?.user) throw new Error("NO_ACTIVE_SESSION");

    const { data: membership, error: membershipError } = await supabase
      .from("studio_members")
      .select("studio_id")
      .eq("user_id", session.user.id)
      .eq("status", "active")
      .in("role", ["owner", "teacher"])
      .limit(1)
      .maybeSingle();
    if (membershipError) throw membershipError;
    if (!membership) throw new Error("NO_ACTIVE_TEACHER_MEMBERSHIP");

    const { data: preference, error } = await supabase
      .from("notification_preferences")
      .select("email_messages_enabled")
      .eq("user_id", session.user.id)
      .maybeSingle();
    if (error) throw error;

    input.checked = preference?.email_messages_enabled ?? true;
    input.disabled = false;
    show(input.checked
      ? "E-postvarsler er aktivert. Hele meldingen sendes til kontoen din."
      : "E-postvarsler er slått av. Meldinger er fortsatt tilgjengelige i Classroom.");
  } catch (error) {
    console.error("Could not load teacher notification preferences", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
    input.disabled = true;
    show("Kunne ikke hente varslingsvalg. Oppdater siden og prøv igjen.", true);
  }
}

input?.addEventListener("change", async () => {
  if (input.disabled) return;
  const requested = input.checked;
  input.disabled = true;
  show("Lagrer varslingsvalg…");
  try {
    const { data: { session }, error: authError } = await supabase.auth.getSession();
    if (authError) throw authError;
    if (!session?.user) throw new Error("NO_ACTIVE_SESSION");

    const { error } = await supabase
      .from("notification_preferences")
      .upsert({
        user_id: session.user.id,
        email_messages_enabled: requested
      }, { onConflict: "user_id" });
    if (error) throw error;
    show(requested
      ? "E-postvarsler er aktivert."
      : "E-postvarsler er slått av. Meldinger ligger fortsatt i Classroom.");
  } catch (error) {
    console.error("Could not save teacher notification preference", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
    input.checked = !requested;
    show("Kunne ikke lagre valget. Prøv igjen.", true);
  } finally {
    input.disabled = false;
  }
});

init();
