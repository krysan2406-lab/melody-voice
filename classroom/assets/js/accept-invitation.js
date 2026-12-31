import { studentInvitationSupabase as supabase } from "./core/student-invitation-client.js?v=20261231-student-auth1";
import { extractEmailConfirmationTokenHash } from "./core/email-confirmation-token.mjs?v=20261231-confirm-hash1";

const $ = (id) => document.getElementById(id);
const INVITATION_TOKEN_KEY = "melody_voice_pending_invitation_token";

let token = "";
let alternateToken = "";
let invitationDetails = null;
let invitationValid = false;
let invitationUsesEmailFallback = false;
let invitationAlreadyAccepted = false;
const confirmationTokenHash = extractEmailConfirmationTokenHash(location.search);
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
    ru: "Электронная почта ещё не подтверждена. Мы отправили новую ссылку. После её открытия приглашение будет принято автоматически.",
    en: "Your email is not confirmed yet. We have sent a new link. Opening it will automatically accept the invitation."
  },
  loginPrompt: {
    no: "Skriv inn passordet for {email} for å godta invitasjonen.",
    uk: "Введіть пароль від акаунта {email}, щоб прийняти запрошення.",
    ru: "Введите пароль от аккаунта {email}, чтобы принять приглашение.",
    en: "Enter the password for {email} to accept the invitation."
  },
  pendingExisting: {
    no: "En konto er allerede opprettet for denne adressen, men e-posten er ikke bekreftet. Send en ny lenke og åpne den fra e-posten.",
    uk: "Для цієї адреси вже створено акаунт, але пошту ще не підтверджено. Надішліть нове посилання та відкрийте його з листа.",
    ru: "Для этого адреса уже создан аккаунт, но почта ещё не подтверждена. Отправьте новую ссылку и откройте её из письма."
  },
  linkMissing: {
    no: "Invitasjonslenken mangler eller er ugyldig. Hvis du allerede har bekreftet e-posten, logg inn som elev.",
    uk: "Посилання-запрошення не відкрилося. Якщо пошту вже підтверджено, увійдіть до учнівського кабінету.",
    ru: "Ссылка-приглашение не открылась. Если почта уже подтверждена, войдите в ученический кабинет.",
    en: "The invitation link did not open correctly. If your email is already confirmed, sign in as a student."
  },
  studentLogin: {
    no: "Logg inn som elev",
    uk: "Увійти як учень",
    ru: "Войти как ученик",
    en: "Student sign in"
  },
  confirmEmail: {
    no: "Bekreft e-postadressen",
    uk: "Підтвердити електронну пошту",
    ru: "Подтвердить электронную почту",
    en: "Confirm email address"
  },
  confirmEmailPrompt: {
    no: "Trykk på knappen for å bekrefte e-postadressen og fullføre elevregistreringen.",
    uk: "Натисніть кнопку, щоб підтвердити пошту та завершити реєстрацію учня.",
    ru: "Нажмите кнопку, чтобы подтвердить почту и завершить регистрацию ученика.",
    en: "Press the button to confirm your email and finish student registration."
  },
  confirmingEmail: {
    no: "Bekrefter e-postadressen …",
    uk: "Підтверджуємо електронну пошту …",
    ru: "Подтверждаем электронную почту …",
    en: "Confirming your email …"
  },
  confirmationFailed: {
    no: "E-postbekreftelsen kunne ikke fullføres. Lenken kan være brukt eller utløpt. Be læreren sende en ny invitasjon.",
    uk: "Не вдалося підтвердити пошту. Посилання могло бути використане або прострочене. Попросіть викладача надіслати нове запрошення.",
    ru: "Не удалось подтвердить почту. Ссылка могла быть использована или просрочена. Попросите преподавателя отправить новое приглашение.",
    en: "Email confirmation failed. The link may be used or expired. Ask your teacher to send a new invitation."
  },
  accepted: {
    no: "Invitasjonen er godtatt. Elevprofilen din er opprettet, og kontoen er koblet til studioet.",
    uk: "Запрошення прийнято. Профіль учня створено, а акаунт підключено до студії.",
    ru: "Приглашение принято. Профиль ученика создан, а аккаунт подключён к студии.",
    en: "Your invitation has been accepted. Your student profile is ready and your account is connected to the studio."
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

function rememberInvitationToken(value) {
  if (!/^[a-f0-9]{64}$/.test(value)) return;
  try {
    localStorage.setItem(INVITATION_TOKEN_KEY, JSON.stringify({
      token: value,
      savedAt: Date.now()
    }));
  } catch {
    /* localStorage may be unavailable in private browsing */
  }
  try {
    sessionStorage.setItem(INVITATION_TOKEN_KEY, value);
  } catch {
    /* URL or localStorage remains the fallback */
  }
}

function readStoredInvitationToken() {
  try {
    const stored = localStorage.getItem(INVITATION_TOKEN_KEY);
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (
          parsed &&
          /^[a-f0-9]{64}$/.test(parsed.token || "") &&
          Number.isFinite(parsed.savedAt) &&
          Date.now() - parsed.savedAt <= 8 * 24 * 60 * 60 * 1000
        ) {
          return parsed.token;
        }
      } catch {
        // Support the plain token format used by an earlier preview build.
        if (/^[a-f0-9]{64}$/.test(stored)) return stored;
      }
      localStorage.removeItem(INVITATION_TOKEN_KEY);
    }
  } catch {
    /* localStorage may be unavailable */
  }

  try {
    const legacy = sessionStorage.getItem(INVITATION_TOKEN_KEY) || "";
    return /^[a-f0-9]{64}$/.test(legacy) ? legacy : "";
  } catch {
    return "";
  }
}

function readInvitationToken() {
  const params = new URLSearchParams(location.search);
  const hashParams = new URLSearchParams(location.hash.replace(/^#/, ""));
  const candidates = [
    params.get("invite_token"),
    params.get("token"),
    hashParams.get("invite_token"),
    hashParams.get("token")
  ];
  const fromUrl = candidates.find((value) => /^[a-f0-9]{64}$/.test(value || "")) || "";
  const storedToken = readStoredInvitationToken();
  alternateToken = fromUrl && storedToken && fromUrl !== storedToken ? storedToken : "";
  const candidate = fromUrl || storedToken;
  if (!/^[a-f0-9]{64}$/.test(candidate)) return "";

  // URL tokens take precedence, but retain the previously saved token as a
  // recovery candidate in case the opened email contains an already-revoked link.
  rememberInvitationToken(candidate);
  return candidate;
}

function clearInvitationToken() {
  try { localStorage.removeItem(INVITATION_TOKEN_KEY); } catch { /* ignore */ }
  try { sessionStorage.removeItem(INVITATION_TOKEN_KEY); } catch { /* ignore */ }
}

function buildEmailConfirmationRedirect() {
  if (token) rememberInvitationToken(token);
  const redirect = new URL(location.href);
  if (token) redirect.searchParams.set("invite_token", token);
  else redirect.searchParams.delete("invite_token");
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

async function loadInvitationDetails(session) {
  let tokenLookupError = null;
  let details = null;

  if (token) {
    const { data, error } = await supabase.functions.invoke("get-student-invitation-details", {
      body: { token }
    });
    if (error) {
      tokenLookupError = error;
    } else if (data?.details) {
      details = data.details;
    }

    if (!details && alternateToken) {
      const recovered = await supabase.functions.invoke("get-student-invitation-details", {
        body: { token: alternateToken }
      });
      if (!recovered.error && recovered.data?.details) {
        token = alternateToken;
        rememberInvitationToken(token);
        alternateToken = "";
        details = recovered.data.details;
        tokenLookupError = null;
      } else if (recovered.error) {
        tokenLookupError = recovered.error;
      }
    }
  }

  // A verified account can recover its one pending invitation by its own
  // confirmed email if an email app or browser tab dropped the URL token.
  if (!details && session?.user?.email_confirmed_at) {
    const { data, error } = await supabase.rpc("get_my_pending_student_invitation_details");
    if (error) throw error;
    if (data?.already_accepted) {
      invitationAlreadyAccepted = true;
      return;
    }
    if (data?.multiple_pending_invitations) {
      throw new Error("There is more than one active invitation for this email. Open the exact invitation email from your teacher.");
    }
    if (data) {
      details = data;
      invitationUsesEmailFallback = true;
    }
  }

  if (!details) {
    if (tokenLookupError) throw tokenLookupError;
    throw new Error(inviteText("linkMissing"));
  }

  const invitedEmail = String(details.invited_email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invitedEmail)) {
    throw new Error("The invitation does not contain a valid recipient email. Ask the teacher to send a new invitation.");
  }
  if (!["new", "unconfirmed", "confirmed"].includes(details.account_status)) {
    throw new Error("Could not verify the account status for this invitation. Please try again.");
  }

  invitationDetails = { ...details, invited_email: invitedEmail };
  $("inviteEmail").value = invitedEmail;
  showInvitationDetails(details);
  invitationValid = true;
  $("inviteAuthForm").hidden = false;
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

  const { error } = invitationUsesEmailFallback
    ? await supabase.rpc("accept_my_student_invitation")
    : await supabase.rpc("accept_student_invitation", { p_token: token });
  if (error) throw error;
  clearInvitationToken();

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
        if (!token) {
          const loginFallback = $("inviteStudentLoginLink");
          if (loginFallback) {
            loginFallback.hidden = false;
            loginFallback.textContent = inviteText("studentLogin");
          }
        }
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

function showAcceptedAndRedirect() {
  clearInvitationToken();
  $("inviteAuthForm").hidden = true;
  $("inviteResendConfirmation").hidden = true;
  $("inviteConfirmEmail").hidden = true;
  status(inviteText("accepted"));
  setTimeout(() => location.replace("./dashboard.html"), 700);
}

async function confirmEmailFromInvitation() {
  if (!confirmationTokenHash) return;

  const confirmButton = $("inviteConfirmEmail");
  confirmButton.disabled = true;
  confirmButton.textContent = inviteText("confirmingEmail");
  status(inviteText("confirmingEmail"));

  try {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: confirmationTokenHash,
      type: "email"
    });
    if (error) throw error;

    let session = data?.session || null;
    if (!session?.user) {
      const current = await supabase.auth.getSession();
      if (current.error) throw current.error;
      session = current.data.session;
    }

    if (!session?.user?.email_confirmed_at) {
      throw new Error("Supabase did not return a confirmed student session.");
    }

    // The actual Supabase confirmation link contains token_hash, but the
    // existing Auth email template appends it after an already-query-bearing
    // redirect URL. We verify it explicitly here, then continue by confirmed
    // email; the database trigger has already accepted the invitation.
    if (window.history?.replaceState) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    await loadInvitationDetails(session);
    if (invitationAlreadyAccepted) {
      showAcceptedAndRedirect();
      return;
    }

    if (!invitationDetails || !sessionMatchesInvitation(session.user)) {
      throw new Error("The confirmed account does not match an active student invitation.");
    }

    fillStudentDetails(session.user);
    await acceptInvitation(session);
  } catch (error) {
    // A link may already have been consumed in this browser. Recover through
    // the signed-in, confirmed account rather than asking the user to retry it.
    try {
      const current = await supabase.auth.getSession();
      const session = current.data?.session;
      if (!current.error && session?.user?.email_confirmed_at) {
        invitationAlreadyAccepted = false;
        invitationDetails = null;
        invitationUsesEmailFallback = false;
        await loadInvitationDetails(session);
        if (invitationAlreadyAccepted) {
          showAcceptedAndRedirect();
          return;
        }
        if (invitationDetails && sessionMatchesInvitation(session.user)) {
          fillStudentDetails(session.user);
          await acceptInvitation(session);
          return;
        }
      }
    } catch (recoveryError) {
      console.error("Student confirmation recovery failed", {
        code: recoveryError?.code || null,
        message: recoveryError?.message || "Unknown error"
      });
    }

    console.error("Student email confirmation failed", {
      code: error?.code || null,
      message: error?.message || "Unknown error"
    });
    confirmButton.disabled = false;
    confirmButton.textContent = inviteText("confirmEmail");
    status(inviteText("confirmationFailed"));
  }
}

$("inviteConfirmEmail").addEventListener("click", confirmEmailFromInvitation);

async function initialize() {
  token = readInvitationToken();
  let session = null;

  try {
    // Process Auth callbacks before checking the invitation. Email confirmation
    // now provisions the student on the server, so the callback may arrive
    // without the original invitation query string.
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    session = sessionData.session;

    // Our current hosted Auth email template can append token_hash after an
    // invitation URL that already contains ?invite_token=.... Detect that raw
    // token even when URLSearchParams cannot see a separate token_hash field,
    // then verify it only after an explicit user click (email scanners must
    // not consume the one-time confirmation token).
    if (confirmationTokenHash) {
      $("inviteAuthForm").hidden = true;
      $("inviteResendConfirmation").hidden = true;
      $("inviteConfirmEmail").hidden = false;
      $("inviteConfirmEmail").textContent = inviteText("confirmEmail");
      status(inviteText("confirmEmailPrompt"));
      return;
    }

    if (!token && session?.user && !session.user.email_confirmed_at) {
      // A pending account can still request its confirmation email even if
      // the email app stripped the original invitation token.
      invitationDetails = {
        invited_email: String(session.user.email || "").trim().toLowerCase()
      };
      if (!invitationDetails.invited_email) throw new Error(inviteText("linkMissing"));
      $("inviteAuthForm").hidden = true;
      $("inviteEmail").value = invitationDetails.invited_email;
      setMode("pending");
      status(inviteText("emailNotConfirmed"));
      return;
    }

    await loadInvitationDetails(session);

    if (invitationAlreadyAccepted) {
      showAcceptedAndRedirect();
      return;
    }

    if (session && !sessionMatchesInvitation(session.user)) {
      // The browser may still contain the teacher's session. Never accept a
      // student invitation while another account is signed in.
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
    $("inviteAuthForm").hidden = true;
    $("inviteResendConfirmation").hidden = true;
    const loginFallback = $("inviteStudentLoginLink");
    if (loginFallback) {
      // Email may have been confirmed in a different browser context. The
      // server-side Auth trigger has already accepted the invitation; allow
      // the student to sign in here even when this tab has neither token nor session.
      loginFallback.hidden = false;
      loginFallback.textContent = inviteText("studentLogin");
    }
    status(error?.message || "Could not load the invitation.");
    $("inviteSubmit").disabled = true;
  }
}

initialize();
