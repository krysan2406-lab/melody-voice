import { supabase } from "./core/supabase-client.js";

(() => {
  const modal = document.getElementById("studentInviteModal");
  const open = document.getElementById("openStudentInvite");
  const form = document.getElementById("studentInviteForm");
  const email = document.getElementById("studentInviteEmail");
  const feedback = document.getElementById("studentInviteFeedback");
  const submit = document.getElementById("sendStudentInvite");
  const durationInput = document.getElementById("studentInviteDuration");
  const subjectInputs = [...form?.querySelectorAll('input[name="subjects"]') || []];

  if (!modal || !open || !form || !subjectInputs.length) return;

  let studioId = null;
  let availableSubjects = [];
  let closeTimer = null;
  let lastFocusTarget = null;

  const finishClose = () => {
    if (closeTimer !== null) window.clearTimeout(closeTimer);
    closeTimer = null;
    modal.hidden = true;
    modal.classList.remove("is-closing");
    document.body.classList.remove("modal-open");
    if (lastFocusTarget?.isConnected) lastFocusTarget.focus();
    lastFocusTarget = null;
  };

  const close = () => {
    if (modal.hidden || modal.classList.contains("is-closing")) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      finishClose();
      return;
    }
    modal.classList.add("is-closing");
    closeTimer = window.setTimeout(finishClose, 300);
  };

  async function invitationErrorMessage(error) {
    const context = error?.context;
    if (context && typeof context.clone === "function") {
      try {
        const payload = await context.clone().json();
        if (payload?.error) return payload.error;
      } catch { /* fall back to the SDK error */ }
    }
    return error?.message || "Kunne ikke sende invitasjonen. Prøv igjen.";
  }

  async function loadInvitationContext() {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!session) throw new Error("Logg inn med lærerkontoen din før du inviterer elever.");

    const { data: members, error: memberError } = await supabase.from("studio_members")
      .select("studio_id, role, status")
      .eq("user_id", session.user.id)
      .eq("status", "active");
    if (memberError) throw memberError;

    const membership = (members || []).find((item) => ["owner", "teacher"].includes(item.role));
    if (!membership) {
      throw new Error("Kontoen din er ikke koblet til et lærerstudio ennå. Opprett studioet først.");
    }

    const { data: studio, error: studioError } = await supabase.from("studios")
      .select("teaching_subjects, default_lesson_duration_minutes")
      .eq("id", membership.studio_id)
      .single();
    if (studioError) throw studioError;

    const enabled = Array.isArray(studio?.teaching_subjects)
      ? ["voice", "piano"].filter((subject) => studio.teaching_subjects.includes(subject))
      : [];
    if (!enabled.length) {
      throw new Error("Dette studioet har ennå ikke registrert undervisningsfag.");
    }

    studioId = membership.studio_id;
    availableSubjects = enabled;
    if (durationInput && [30, 45, 60].includes(Number(studio?.default_lesson_duration_minutes))) {
      durationInput.value = String(studio.default_lesson_duration_minutes);
    }

    subjectInputs.forEach((input) => {
      const option = input.closest("[data-subject-option]");
      const isEnabled = availableSubjects.includes(input.value);
      if (option) option.hidden = !isEnabled;
      input.disabled = !isEnabled;
      input.checked = false;
    });
  }

  open.addEventListener("click", async () => {
    if (closeTimer !== null) window.clearTimeout(closeTimer);
    closeTimer = null;
    lastFocusTarget = open;
    modal.classList.remove("is-closing");
    modal.hidden = false;
    document.body.classList.add("modal-open");
    form.reset();
    feedback.textContent = "Henter fagene som er aktivert i studioet …";
    submit.disabled = true;
    studioId = null;
    availableSubjects = [];

    try {
      await loadInvitationContext();
      feedback.textContent = "";
    } catch (error) {
      feedback.textContent = error?.message || "Kunne ikke hente studioets undervisningsfag.";
    } finally {
      submit.disabled = false;
      if (!modal.hidden && !modal.classList.contains("is-closing")) email.focus();
    }
  });

  modal.querySelectorAll("[data-close-invite]").forEach((button) => button.addEventListener("click", close));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modal.hidden) close();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const address = email.value.trim().toLowerCase();
    const subjects = ["voice", "piano"].filter((subject) =>
      subjectInputs.some((input) => input.value === subject && input.checked && !input.disabled)
    );
    const lessonDurationMinutes = Number(durationInput?.value);

    if (!address) return;
    if (!studioId || !availableSubjects.length) {
      feedback.textContent = "Studioets undervisningsfag er ikke lastet. Lukk vinduet og åpne invitasjonen på nytt.";
      return;
    }
    if (!subjects.length) {
      feedback.textContent = "Velg Vokal, Piano eller begge fag før du sender invitasjonen.";
      return;
    }
    if (![30, 45, 60].includes(lessonDurationMinutes)) {
      feedback.textContent = "Velg en undervisningsvarighet på 30, 45 eller 60 minutter.";
      return;
    }

    submit.disabled = true;
    feedback.textContent = "Sender invitasjonen …";
    try {
      const { data, error } = await supabase.functions.invoke("create-student-invitation", {
        body: { studio_id: studioId, email: address, subjects, lesson_duration_minutes: lessonDurationMinutes }
      });
      if (data?.error) throw new Error(data.error);
      if (error) throw new Error(await invitationErrorMessage(error));

      feedback.textContent = "Invitasjonen er sendt. Undervisningsfag og varighet lagres på elevprofilen når eleven aktiverer kontoen.";
      form.reset();
    } catch (error) {
      feedback.textContent = error?.message || "Kunne ikke sende invitasjonen. Prøv igjen.";
    } finally {
      submit.disabled = false;
    }
  });
})();