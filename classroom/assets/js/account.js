import { supabase } from "./core/supabase-client.js";

const $ = (id) => document.getElementById(id);
const translate = (value) => window.classroomTranslateText?.(value) || value;

function currentLocale() {
  let locale = window.classroomCurrentLanguage?.() || "";
  if (!locale) {
    try { locale = localStorage.getItem("melodyVoiceLanguage") || ""; } catch { /* use default */ }
  }
  return ["no", "uk", "ru"].includes(locale) ? locale : "no";
}
let mode = "signup";
let setupCheckInProgress = false;

function status(message, { focus = false } = {}) {
  const box = $("accountStatus");
  box.textContent = translate(message);
  box.hidden = false;
  if (focus) box.focus();
}

function setMode(next) {
  mode = next === "login" ? "login" : "signup";
  const signup = mode === "signup";

  $("accountTitle").textContent = signup ? "Opprett lærerkonto." : "Velkommen tilbake.";
  $("accountIntro").textContent = signup
    ? "Opprett en personlig konto og sett opp ditt eget lærerstudio."
    : "Logg inn med kontoen din for å åpne lærerstudioet.";
  $("accountSubmit").textContent = signup ? "Opprett konto" : "Logg inn";
  $("accountPassword").autocomplete = signup ? "new-password" : "current-password";
  $("accountSignupExtra").hidden = !signup;
  $("accountName").required = signup;
  $("showSignup").classList.toggle("is-active", signup);
  $("showSignup").setAttribute("aria-pressed", String(signup));
  $("showLogin").classList.toggle("is-active", !signup);
  $("showLogin").setAttribute("aria-pressed", String(!signup));
  $("accountStatus").hidden = true;
}

function ensureSwitchAccountButton() {
  let button = $("switchAccountButton");
  if (button) return button;

  button = document.createElement("button");
  button.id = "switchAccountButton";
  button.type = "button";
  button.className = "account-submit account-switch-session-button";
  button.textContent = "Logg ut og gå til elevinngangen";
  $("accountStatus").appendChild(button);

  button.addEventListener("click", async () => {
    button.disabled = true;
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      status("Kunne ikke logge ut. Prøv igjen.");
      button.disabled = false;
      return;
    }
    location.replace("./student-login.html");
  });

  return button;
}

async function continueSetup() {
  if (setupCheckInProgress) return;
  setupCheckInProgress = true;

  try {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError) throw userError;
    const user = userData?.user;
    if (!user) return;

    const { data: members, error: memberError } = await supabase
      .from("studio_members")
      .select("studio_id,role,status")
      .eq("user_id", user.id)
      .eq("status", "active");

    if (memberError) throw memberError;

    const activeMembers = members || [];
    const staff = activeMembers.find((member) => ["owner", "teacher"].includes(member.role));

    if (staff) {
      location.replace("./teacher-dashboard.html");
      return;
    }

    if (activeMembers.some((member) => member.role === "student")) {
      $("studioSetup").hidden = true;
      status("Denne kontoen er registrert som elev. Elever logger inn via sin personlige invitasjon.");
      ensureSwitchAccountButton().hidden = false;
      return;
    }

    // A new teacher chooses only the settings needed to prepare the workspace.
    // The workspace itself is created automatically by the secured database RPC.
    $("accountTitle").textContent = translate("Tilpass arbeidsområdet.");
    $("accountIntro").textContent = translate("Velg fagene du underviser i og standard varigheten for nye timer.");
    ["teacherGoogleButton", "teacherGoogleCaption", "teacherAccountDivider", "accountForm", "accountSwitch"]
      .forEach((id) => { const element = $(id); if (element) element.hidden = true; });
    $("studioSetup").hidden = false;
    syncTeachingSubjectCards();
  } catch (error) {
    status(error.message || "Kunne ikke hente kontotilgangen. Prøv igjen.");
  } finally {
    setupCheckInProgress = false;
  }
}

async function beginGoogleTeacherAuth() {
  const button = $("teacherGoogleButton");
  button.disabled = true;
  $("accountStatus").hidden = true;

  try {
    // Avoid reusing a student session when switching to the teacher sign-in route.
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (sessionData.session) {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) throw signOutError;
    }

    const redirectTo = new URL("./account.html", window.location.href).toString();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
        queryParams: { prompt: "select_account" }
      }
    });

    if (error) throw error;
  } catch (error) {
    const message = /provider is not enabled|unsupported provider|provider.*disabled/i.test(error.message || "")
      ? "Google-innlogging er ennå ikke aktivert i Supabase. Aktiver Google under Authentication → Sign In / Providers, og legg inn Client ID og Client Secret fra Google Cloud."
      : (error.message || "Kunne ikke starte Google-innlogging. Prøv igjen.");
    status(message, { focus: true });
    button.disabled = false;
  }
}

$("showSignup").addEventListener("click", () => setMode("signup"));
$("showLogin").addEventListener("click", () => setMode("login"));
$("teacherGoogleButton").addEventListener("click", beginGoogleTeacherAuth);

$("accountForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = $("accountSubmit");
  submit.disabled = true;
  $("accountStatus").hidden = true;

  const email = $("accountEmail").value.trim().toLowerCase();
  const password = $("accountPassword").value;

  try {
    // Start from a clean local auth state so a student account cannot be
    // accidentally reused while creating or opening a teacher studio.
    const { data: existing, error: existingError } = await supabase.auth.getSession();
    if (existingError) throw existingError;
    if (existing.session) {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) throw signOutError;
    }

    if (mode === "signup") {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { display_name: $("accountName").value.trim() },
          emailRedirectTo: new URL("./confirm-email.html", window.location.href).toString()
        }
      });

      if (error) {
        if (error.code === "email_address_not_authorized") {
          throw new Error("Supabase sin standard e-posttjeneste tillater foreløpig bare utsending til prosjektets teammedlemmer. Kontoen ble ikke opprettet. Vi må konfigurere egen SMTP før du kan registrere deg med Gmail.");
        }
        throw error;
      }

      if (!data.user) {
        throw new Error("Vi kunne ikke bekrefte at kontoen ble opprettet. Prøv igjen.");
      }

      if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new Error("Det finnes allerede en konto med denne e-postadressen. Velg «Jeg har allerede konto» og logg inn.");
      }

      if (!data.session) {
        status("Registreringen er mottatt. Sjekk e-posten din etter en bekreftelseslenke. Etter bekreftelse kan du fortsette og opprette studioet ditt.");
        return;
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }

    await continueSetup();
  } catch (error) {
    status(error.message || "Kunne ikke logge inn. Kontroller opplysningene.");
  } finally {
    submit.disabled = false;
  }
});

function syncTeachingSubjectCards() {
  document.querySelectorAll(".teacher-onboarding-choice").forEach((card) => {
    const checkbox = card.querySelector('input[name="teachingSubjects"]');
    card.classList.toggle("is-selected", Boolean(checkbox?.checked));
  });
}

document.querySelectorAll('input[name="teachingSubjects"]').forEach((checkbox) => {
  checkbox.addEventListener("change", syncTeachingSubjectCards);
});

$("studioForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const subjects = [...document.querySelectorAll('input[name="teachingSubjects"]:checked')]
    .map((input) => input.value);
  if (!subjects.length) {
    status("Velg minst ett undervisningsfag.");
    $("studioForm").querySelector('input[name="teachingSubjects"]')?.focus();
    return;
  }

  const duration = Number($("studioForm").querySelector('input[name="defaultLessonDuration"]:checked')?.value);
  if (![30, 45, 60].includes(duration)) {
    status("Velg standard varighet for nye timer.");
    return;
  }

  const button = event.submitter || $("teacherSetupSubmit");
  button.disabled = true;
  button.textContent = translate("Lagrer oppsett …");

  try {
    const { data, error } = await supabase.rpc("complete_classroom_teacher_setup", {
      p_teaching_subjects: subjects,
      p_default_lesson_duration_minutes: duration,
      p_locale: currentLocale()
    });

    if (error) throw error;
    if (!data) throw new Error("Kunne ikke opprette arbeidsområdet. Prøv igjen.");

    location.replace("./teacher-dashboard.html");
  } catch (error) {
    console.error("Teacher workspace onboarding failed", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
    status(error?.message || "Kunne ikke opprette arbeidsområdet. Prøv igjen.");
    button.disabled = false;
    button.textContent = translate("Fullfør oppsett");
  }
});

// Initialize the default registration state before the user interacts.
setMode("signup");

// Supabase's PKCE client detects the OAuth callback in the URL. Once its
// session is restored, route existing teachers or show the studio setup step.
supabase.auth.getSession().then(({ data, error }) => {
  if (error) {
    status(error.message || "Kunne ikke kontrollere innloggingen.");
    return;
  }
  if (data.session) continueSetup();
});
