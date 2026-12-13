import { supabase } from "./core/supabase-client.js?v=20261209-2";
import { getStudentContext } from "./student-auth-context.js?v=20261209-2";

const input = document.getElementById("studentEmailMessagesEnabled");
const status = document.getElementById("studentEmailNotificationStatus");
let userId = null;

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
    const context = await getStudentContext();
    if (!context?.userId) throw new Error("NO_ACTIVE_STUDENT_CONTEXT");
    userId = context.userId;

    const { data: preference, error } = await supabase
      .from("notification_preferences")
      .select("email_messages_enabled")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;

    input.checked = preference?.email_messages_enabled ?? true;
    input.disabled = false;
    show(input.checked
      ? "E-postvarsler er aktivert. Hele meldingen sendes til kontoen din."
      : "E-postvarsler er slått av. Meldinger er fortsatt tilgjengelige i Classroom.");
  } catch (error) {
    console.error("Could not load student notification preferences", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
    input.disabled = true;
    show("Kunne ikke hente varslingsvalg. Oppdater siden og prøv igjen.", true);
  }
}

input?.addEventListener("change", async () => {
  if (input.disabled || !userId) return;
  const requested = input.checked;
  input.disabled = true;
  show("Lagrer varslingsvalg…");
  try {
    const { error } = await supabase
      .from("notification_preferences")
      .upsert({
        user_id: userId,
        email_messages_enabled: requested
      }, { onConflict: "user_id" });
    if (error) throw error;
    show(requested
      ? "E-postvarsler er aktivert."
      : "E-postvarsler er slått av. Meldinger ligger fortsatt i Classroom.");
  } catch (error) {
    console.error("Could not save student notification preference", {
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
