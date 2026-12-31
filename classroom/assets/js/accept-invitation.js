import { supabase } from "./core/supabase-client.js";

const $ = (id) => document.getElementById(id);
const INVITATION_TOKEN_KEY = "melody_voice_pending_invitation_token";

function readInvitationToken() {
  const params = new URLSearchParams(location.search);
  // Keep the invitation token under its own parameter on the auth callback.
  // Supabase may add auth-related query parameters during email confirmation.
  const fromUrl = params.get("invite_token") || params.get("token") || "";
  let stored = "";
  try { stored = sessionStorage.getItem(INVITATION_TOKEN_KEY) || ""; } catch { /* storage may be unavailable */ }
  const candidate = /^[a-f0-9]{64}$/.test(fromUrl) ? fromUrl : stored;
  if (/^[a-f0-9]{64}$/.test(candidate)) {
    try { sessionStorage.setItem(INVITATION_TOKEN_KEY, candidate); } catch { /* URL remains the source of truth */ }
    return candidate;
  }
  return "";
}

const token = readInvitationToken();

function buildEmailConfirmationRedirect() {
  const redirect = new URL(location.href);
  redirect.searchParams.set("invite_token", token);
  // Avoid ambiguity with Supabase's own confirmation parameters.
  redirect.searchParams.delete("token");
  redirect.hash = "";
  return redirect.toString();
}

let mode = "login";
let busy = false;
let invitationValid = false;

function status(message) {
  $("inviteStatus").textContent = message;
  $("inviteStatus").hidden = false;
}

function setMode(next) {
  mode = next;
  const complete = mode === "complete";
  const passwordField = $("invitePasswordField");
  const password = $("invitePassword");
  const profileFields = ["inviteName", "invitePhone", "inviteParentContact"];
  const showProfileFields = mode === "signup" || complete;

  passwordField.hidden = complete;
  password.required = !complete;
  password.autocomplete = mode === "signup" ? "new-password" : "current-password";
  for (const fieldId of profileFields) {
    const field = $(fieldId);
    const wrapper = field.closest(".account-field");
    if (wrapper) wrapper.hidden = !showProfileFields;
    field.required = fieldId === "inviteName" && mode === "signup";
  }

  $("inviteSubmit").textContent = complete
    ? "Fullfør registreringen"
    : mode === "signup"
      ? "Opprett konto og fortsett"
      : "Logg inn og godta invitasjon";
  $("inviteStatus").hidden = true;
}

function showInvitationDetails(details) {
  const subjects = Array.isArray(details.subjects) ? details.subjects : [];
  const labels = ["voice", "piano"]
    .filter((subject) => subjects.includes(subject))
    .map((subject) => subject === "voice" ? "Vokal" : "Piano");

  $("inviteCourseSubjects").textContent = labels.length
    ? labels.join(" og ")
    : "Undervisningsfag ikke spesifisert";
  $("inviteCourseDuration").textContent = [30, 45, 60].includes(Number(details.lesson_duration_minutes))
    ? Number(details.lesson_duration_minutes) + " minutter per undervisningstime"
    : "Varighet avtales med læreren";
  $("inviteCourseStudio").textContent = details.studio_name ? "Studio: " + details.studio_name : "";
  $("inviteCourseDetails").hidden = false;
}

async function loadInvitationDetails() {
  if (!token) throw new Error("Invitasjonslenken mangler eller er ugyldig.");
  const { data, error } = await supabase.functions.invoke("get-student-invitation-details", {
    body: { token }
  });
  if (error) throw error;
  if (!data?.details) {
    throw new Error(data?.error || "Invitasjonen er utløpt, allerede brukt eller tilbakekalt. Be læreren sende en ny invitasjon.");
  }
  showInvitationDetails(data.details);
  invitationValid = true;
}

function fillStudentDetails(user) {
  const metadata = user?.user_metadata || {};
  if (user?.email) $("inviteEmail").value = user.email;
  if (metadata.display_name && !$("inviteName").value) $("inviteName").value = metadata.display_name;
  if (metadata.phone && !$("invitePhone").value) $("invitePhone").value = metadata.phone;
  if (metadata.parent_contact && !$("inviteParentContact").value) {
    $("inviteParentContact").value = metadata.parent_contact;
  }
}

async function saveStudentDetailsToAccount() {
  const displayName = $("inviteName").value.trim();
  const phone = $("invitePhone").value.trim();
  const parentContact = $("inviteParentContact").value.trim();

  if (!displayName) throw new Error("Skriv inn navnet ditt før du fortsetter.");
  if (displayName.length > 120 || phone.length > 40 || parentContact.length > 160) {
    throw new Error("Kontroller lengden på profilfeltene og prøv igjen.");
  }

  const { error } = await supabase.auth.updateUser({
    data: {
      display_name: displayName,
      phone: phone || null,
      parent_contact: parentContact || null
    }
  });
  if (error) throw error;
}

async function acceptInvitation() {
  const { data, error } = await supabase.rpc("accept_student_invitation", {
    p_token: token
  });
  if (error) throw error;
  status("Invitasjonen er godtatt. Elevprofilen din er opprettet, og kontoen er koblet til studioet.");
  setTimeout(() => location.href = "./dashboard.html", 1000);
  return data;
}

async function submitInvitation(event) {
  event.preventDefault();
  if (busy) return;
  if (!invitationValid) {
    status("Invitasjonen kunne ikke verifiseres. Be læreren sende en ny invitasjon.");
    return;
  }

  const email = $("inviteEmail").value.trim().toLowerCase();
  const password = $("invitePassword").value;

  if (!email) return;
  busy = true;
  $("inviteSubmit").disabled = true;
  $("inviteStatus").hidden = true;

  try {
    if (mode === "signup") {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            display_name: $("inviteName").value.trim(),
            phone: $("invitePhone").value.trim() || null,
            parent_contact: $("inviteParentContact").value.trim() || null
          },
          emailRedirectTo: buildEmailConfirmationRedirect()
        }
      });
      if (error) throw error;
      if (!data.session) {
        status("Vi har sendt en bekreftelseslenke til e-posten din. Åpne den for å bekrefte kontoen, og kom deretter tilbake hit for å fullføre registreringen.");
        return;
      }
    } else if (mode === "login") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }

    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData.session) {
      status("Kontoen er opprettet. Bekreft e-postadressen din, og åpne lenken på nytt for å fullføre registreringen.");
      return;
    }
    if (sessionData.session.user.email?.toLowerCase() !== email) {
      throw new Error("Bruk den samme e-postadressen som mottok invitasjonen.");
    }

    // Existing students only authenticate and accept the invitation.
    // Their saved profile must not be requested or overwritten during login.
    if (mode === "signup" || mode === "complete") {
      await saveStudentDetailsToAccount();
    }
    await acceptInvitation();
  } catch (error) {
    status(error?.message || "Kunne ikke fullføre invitasjonen. Kontroller opplysningene og prøv igjen.");
  } finally {
    busy = false;
    $("inviteSubmit").disabled = false;
  }
}

$("inviteShowSignup").addEventListener("click", () => setMode("signup"));
$("inviteShowLogin").addEventListener("click", () => setMode("login"));
$("inviteAuthForm").addEventListener("submit", submitInvitation);

async function initialize() {
  try {
    // Let supabase-js process the email-confirmation callback and exchange its
    // PKCE code before continuing with the invitation flow.
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    await loadInvitationDetails();
    if (data.session) {
      fillStudentDetails(data.session.user);
      setMode("complete");
    } else {
      setMode("login");
    }
  } catch (error) {
    status(error?.message || "Kunne ikke laste invitasjonen.");
    $("inviteSubmit").disabled = true;
  }
}

initialize();
