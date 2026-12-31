import { studentInvitationSupabase as supabase } from "./core/student-invitation-client.js?v=20261231-student-auth1";

const $ = (id) => document.getElementById(id);
const INVITATION_TOKEN_KEY = "melody_voice_pending_invitation_token";

let token = "";
let invitationDetails = null;
let invitationValid = false;
let mode = "signup";
let busy = false;

const INVITE_TEXT = {
  createPassword: { no: "Opprett passord", uk: "Створіть пароль", ru: "Создайте пароль" },
  password: { no: "Passord", uk: "Пароль", ru: "Пароль" },
  createAccount: { no: "Opprett konto og godta invitasjon", uk: "Створити акаунт і прийняти запрошення", ru: "Создать аккаунт и принять приглашение" },
  loginAccept: { no: "Logg inn og godta invitasjon", uk: "Увійти й прийняти запрошення", ru: "Войти и принять приглашение" },
  resend: { no: "Send ny bekreftelseslenke", uk: "Надіслати нове посилання для підтвердження", ru: "Отправить новую ссылку для подтверждения" },
  alreadyConfirmed: {
    no: "Denne e-postadressen er allerede bekreftet. Logg inn med passordet for å godta invitasjonen.",
    uk: "Цю електронну адресу вже підтверджено. Увійдіть із паролем, щоб прийняти запрошення.",
    ru: "Этот адрес электронной почты уже подтверждён. Войдите с паролем, чтобы принять приглашение."
  },
  pendingResent: {
    no: "En konto er allerede opprettet for denne adressen, men e-posten er ikke bekreftet. Vi har sendt en ny bekreftelseslenke. Åpne e-posten for å godta invitasjonen automatisk.",
    uk: "Для цієї адреси вже створено акаунт, але пошту не підтверджено. Ми надіслали нове посилання. Відкрийте лист — запрошення буде прийнято автоматично.",
    ru: "Для этого адреса уже создан аккаунт, но почта не подтверждена. Мы отправили новую ссылку. Откройте письмо — приглашение будет принято автоматически."
  },
  confirmationSent: {
    no: "Vi har sendt en bekreftelseslenke til {email}. Åpne lenken i e-posten, så godtas invitasjonen automatisk. Du trenger ikke å skrive inn passordet på nytt.",
    uk: "Ми надіслали посилання для підтвердження на {email}. Відкрийте його — запрошення буде прийнято автоматично. Повторно вводити пароль не потрібно.",
    ru: "Мы отправили ссылку для подтверждения на {email}. Откройте её — приглашение будет принято автоматически. Повторно вводить пароль не нужно."
  },
  emailNotConfirmed: {
    no: "E-postadressen er ikke bekreftet ennå. Vi har sendt en ny lenke. Når du åpner den, godtas invitasjonen automatisk.",
    uk: "Електронну пошту ще не підтверджено. Ми надіслали нове посилання. Після його відкриття запрошення буде прийнято автоматично.",
    ru: "Электронная почта ещё не подтверждена. Мы отправили новую ссылку. После её открытия приглашение будет принято автоматически."
  },
  loginPrompt: {
    no: "Skriv inn passordet for {email} for å godta invitasjonen.",
    uk: "Введіть пароль від акаунта {email}, щоб прийняти запрошення.",
    ru: "Введите пароль от аккаунта {email}, чтобы принять приглашение."
  },
  pendingExisting: {
    no: "En konto er allerede opprettet for denne adressen, men e-posten er ikke bekreftet. Send en ny lenke og åpne den fra e-posten.",
    uk: "Для цієї адреси вже створено акаунт, але пошту ще не підтверджено. Надішліть нове посилання та відкрийте його з листа.",
    ru: "Для этого адреса уже создан аккаунт, но почта ещё не подтверждена. Отправьте новую ссылку и откройте её из письма."
  },
  accepted: {
    no: "Invitasjonen er godtatt. Elevprofilen din er opprettet, og kontoen er koblet til studioet.",
    uk: "Запрошення прийнято. Профіль учня створено, а акаунт підключено до студії.",
    ru: "Приглашение принято. Профиль ученика создан, а аккаунт подключён к студии."
  }
};

function inviteText(key, values = {}) {
  const language = window.classroomCurrentLanguage?.()
    || localStorage.getItem("melodyVoiceLanguage")
    || "no";
  let value = INVITE_TEXT[key]?.[language] || INVITE_TEXT[key]?.no || key;
  for (const [name, replacement] of Object.entries(values)) {
    value = value.replaceAll("{" + name + "}", replacement);
  }
  return value;
}

function readInvitationToken() {
  const params = new URLSearchParams(location.search);
  const fromUrl = params.get("invite_token") || params.get("token") || "";
  let stored = "";
  try {
    stored = sessionStorage.getItem(INVITATION_TOKEN_KEY) || "";
  } catch {
    /* storage may be unavailable */
  }

  const candidate = /^[a-f0-9]{64}$/.test(fromUrl) ? fromUrl : stored;
  if (!/^[a-f0-9]{64}$/.test(candidate)) return "";

  try {
    sessionStorage.setItem(INVITATION_TOKEN_KEY, candidate);
  } catch {
    /* The query parameter remains available as a fallback. */
  }
  return candidate;
}

function buildEmailConfirmationRedirect() {
  const redirect = new URL(location.href);
  redirect.searchParams.set("invite_token", token);
  redirect.searchParams.delete("token");
  redirect.hash = "";
  return redirect.toString();
}

function status(message) {
  $("inviteStatus").textContent = message;
  $("inviteStatus").hidden = false;
}

function setMode(next) {
  mode = next;
  const isSignup = mode === "signup";
  const isLogin = mode === "login";
  const isPending = mode === "pending";

  $("inviteEmailField").hidden = false;
  $("inviteEmail").readOnly = true;
  $("invitePasswordField").hidden = !isSignup && !isLogin;
  $("invitePassword").required = isSignup || isLogin;
  $("invitePassword").autocomplete = isSignup ? "new-password" : "current-password";
  $("invitePasswordLabel").textContent = isSignup ? inviteText("createPassword") : inviteText("password");

  for (const fieldId of ["inviteName", "invitePhone", "inviteParentContact"]) {
    const field = $(fieldId);
    const wrapper = field.closest(".account-field");
    if (wrapper) wrapper.hidden = !isSignup;
    field.required = fieldId === "inviteName" && isSignup;
  }

  $("inviteSubmit").hidden = isPending;
  $("inviteSubmit").textContent = isSignup ? inviteText("createAccount") : inviteText("loginAccept");
  $("inviteResendConfirmation").textContent = inviteText("resend");
  $("inviteResendConfirmation").hidden = !isPending;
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

  const details = data.details;
  const invitedEmail = String(details.invited_email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invitedEmail)) {
    throw new Error("Invitasjonen mangler en gyldig mottakeradresse. Be læreren sende invitasjonen på nytt.");
  }
  if (!["new", "unconfirmed", "confirmed"].includes(details.account_status)) {
    throw new Error("Kunne ikke fastslå kontostatus for invitasjonen. Prøv igjen senere.");
  }

  invitationDetails = { ...details, invited_email: invitedEmail };
  $("inviteEmail").value = invitedEmail;
  showInvitationDetails(details);
  invitationValid = true;
}

function fillStudentDetails(user) {
  const metadata = user?.user_metadata || {};
  if (metadata.display_name) $("inviteName").value = metadata.display_name;
  if (metadata.phone) $("invitePhone").value = metadata.phone;
  if (metadata.parent_contact) $("inviteParentContact").value = metadata.parent_contact;
}

function sessionMatchesInvitation(user) {
  return String(user?.email || "").trim().toLowerCase() === invitationDetails?.invited_email;
}

async function acceptInvitation(session) {
  if (!session?.user) throw new Error("Du må bekrefte e-postadressen før invitasjonen kan godtas.");
  if (!sessionMatchesInvitation(session.user)) {
    throw new Error("Denne kontoen bruker ikke e-postadressen invitasjonen ble sendt til. Logg inn med den viste invitasjonsadressen.");
  }
  if (!session.user.email_confirmed_at) {
    throw new Error("E-postadressen er ennå ikke bekreftet. Bruk lenken i bekreftelsesmeldingen.");
  }

  const { error } = await supabase.rpc("accept_student_invitation", { p_token: token });
  if (error) throw error;
  try { sessionStorage.removeItem(INVITATION_TOKEN_KEY); } catch { /* ignore unavailable storage */ }

  $("inviteAuthForm").hidden = true;
  $("inviteResendConfirmation").hidden = true;
  status(inviteText("accepted"));
  setTimeout(() => location.replace("./dashboard.html"), 900);
}

async function resendConfirmation({ quiet = false } = {}) {
  const email = invitationDetails?.invited_email;
  if (!email) throw new Error("Invitasjonsadressen mangler.");

  $("inviteResendConfirmation").disabled = true;
  try {
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: buildEmailConfirmationRedirect() }
    });
    if (error) {
      const message = String(error.message || "").toLowerCase();
      if (message.includes("already confirmed") || message.includes("confirmed")) {
        setMode("login");
        if (!quiet) status(inviteText("alreadyConfirmed"));
        return { alreadyConfirmed: true };
      }
      throw error;
    }

    if (!quiet) status(inviteText("confirmationSent", { email }));
    return { sent: true };
  } finally {
    $("inviteResendConfirmation").disabled = false;
  }
}

async function submitInvitation(event) {
  event.preventDefault();
  if (busy) return;
  if (!invitationValid || !invitationDetails) {
    status("Invitasjonen kunne ikke verifiseres. Be læreren sende en ny invitasjon.");
    return;
  }

  const email = invitationDetails.invited_email;
  const password = $("invitePassword").value;
  if (!email) return;

  busy = true;
  $("inviteSubmit").disabled = true;
  $("inviteStatus").hidden = true;

  try {
    if (mode === "signup") {
      const displayName = $("inviteName").value.trim();
      const phone = $("invitePhone").value.trim();
      const parentContact = $("inviteParentContact").value.trim();
      if (!displayName) throw new Error("Skriv inn navnet ditt før du fortsetter.");
      if (displayName.length > 120 || phone.length > 40 || parentContact.length > 160) {
        throw new Error("Kontroller lengden på profilfeltene og prøv igjen.");
      }

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            display_name: displayName,
            phone: phone || null,
            parent_contact: parentContact || null
          },
          emailRedirectTo: buildEmailConfirmationRedirect()
        }
      });
      if (error) throw error;

      if (data.session) {
        await acceptInvitation(data.session);
        return;
      }

      // Supabase intentionally hides whether an email already exists. An
      // empty identities array means this address already has an account;
      // resend its confirmation instead of trapping the student in signup.
      if (Array.isArray(data.user?.identities) && data.user.identities.length === 0) {
        setMode("pending");
        try {
          const resendResult = await resendConfirmation({ quiet: true });
          status(resendResult?.alreadyConfirmed
            ? inviteText("alreadyConfirmed")
            : inviteText("pendingResent"));
        } catch (resendError) {
          status(resendError?.message || "Не вдалося повторно надіслати підтвердження. Спробуйте ще раз.");
        }
        return;
      }

      setMode("pending");
      status(inviteText("confirmationSent", { email }));
      return;
    }

    if (mode === "login") {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        const message = String(error.message || "").toLowerCase();
        if (message.includes("email not confirmed") || message.includes("not confirmed")) {
          setMode("pending");
          const resendResult = await resendConfirmation({ quiet: true });
          status(resendResult?.alreadyConfirmed
            ? inviteText("alreadyConfirmed")
            : inviteText("emailNotConfirmed"));
          return;
        }
        throw error;
      }
      await acceptInvitation(data.session);
    }
  } catch (error) {
    status(error?.message || "Kunne ikke fullføre invitasjonen. Kontroller opplysningene og prøv igjen.");
  } finally {
    busy = false;
    $("inviteSubmit").disabled = false;
  }
}

$("inviteAuthForm").addEventListener("submit", submitInvitation);
$("inviteResendConfirmation").addEventListener("click", async () => {
  try {
    await resendConfirmation();
  } catch (error) {
    status(error?.message || "Kunne ikke sende en ny bekreftelseslenke.");
  }
});

async function initialize() {
  token = readInvitationToken();

  try {
    // This page uses Supabase's implicit browser callback so email links also
    // create a session when opened from a separate email-app browser context.
    // getSession waits for Supabase to process the callback hash first.
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;

    await loadInvitationDetails();

    let session = sessionData.session;
    if (session && !sessionMatchesInvitation(session.user)) {
      // The browser may still contain the teacher's session. Do not attempt
      // to accept a student invitation with a different account.
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      session = null;
    }

    if (session && sessionMatchesInvitation(session.user) && session.user.email_confirmed_at) {
      fillStudentDetails(session.user);
      await acceptInvitation(session);
      return;
    }

    if (invitationDetails.account_status === "confirmed") {
      setMode("login");
      status(inviteText("loginPrompt", { email: invitationDetails.invited_email }));
    } else if (invitationDetails.account_status === "unconfirmed") {
      setMode("pending");
      status(inviteText("pendingExisting"));
    } else {
      setMode("signup");
    }
  } catch (error) {
    status(error?.message || "Kunne ikke laste invitasjonen.");
    $("inviteSubmit").disabled = true;
    $("inviteResendConfirmation").disabled = true;
  }
}

initialize();
