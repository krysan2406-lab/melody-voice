import { supabase } from "./core/supabase-client.js";
import { readMembershipWithRetry } from "./core/membership-verification.js";

let contextPromise = null;
let errorPanel = null;
let membershipVerificationPromise = null;
let membershipVerificationPending = false;
let membershipVerificationReloading = false;

const $ = (selector, root = document) => root.querySelector(selector);

function setAvatar(node, name, avatarPath) {
  if (!node) return;
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2)
    .map((part) => part[0]).join("").toLocaleUpperCase() || "E";
  node.replaceChildren(document.createTextNode(initials));
  node.setAttribute("aria-label", name);

  if (!avatarPath || !/^https:\/\//i.test(avatarPath)) return;

  const image = document.createElement("img");
  image.src = avatarPath;
  image.alt = "";
  image.loading = "lazy";
  image.referrerPolicy = "no-referrer";
  image.addEventListener("error", () => {
    image.remove();
    node.textContent = initials;
  }, { once: true });
  node.replaceChildren(image);
}

export function applyStudentIdentity(context) {
  if (!context || !document.body) return;

  const { name, email, studioName, avatarPath } = context;
  document.querySelectorAll(
    ".sidebar-user-copy strong, .top-profile-copy strong, .dropdown-user strong, .account-profile-copy strong, #studentAccountDisplayName"
  ).forEach((node) => { node.textContent = name; });

  // Keep the account summary resilient if a page variant renders its details
  // without the stable display-name ID. This is a no-op on the standard page.
  let accountDisplayName = $("#studentAccountDisplayName");
  if (!accountDisplayName) {
    const displayNameRow = $(".account-details > div:first-child");
    if (displayNameRow) {
      accountDisplayName = displayNameRow.querySelector("strong") || document.createElement("strong");
      accountDisplayName.id = "studentAccountDisplayName";
      if (!accountDisplayName.isConnected) displayNameRow.append(accountDisplayName);
      accountDisplayName.textContent = name;
    }
  }

  const accountEmail = $(".account-profile-copy span");
  if (accountEmail) accountEmail.textContent = email || "E-postadresse ikke tilgjengelig";
  const accountEmailValue = $("#studentAccountEmail");
  if (accountEmailValue) accountEmailValue.textContent = email || "Ikke tilgjengelig";
  const accountType = $("#studentAccountType");
  if (accountType) accountType.textContent = "Elevkonto";
  const accountStatus = $("#studentAccountStatus");
  if (accountStatus) accountStatus.textContent = "AKTIV KONTO";

  document.querySelectorAll(".avatar").forEach((node) => {
    setAvatar(node, name, avatarPath);
  });

  const sidebarRole = $(".sidebar-user-copy span");
  if (sidebarRole) sidebarRole.textContent = "Elev · " + studioName;

  const topRole = $(".top-profile-copy span");
  if (topRole) topRole.textContent = "Elev";

  const dropdownEmail = $(".dropdown-user small");
  if (dropdownEmail) dropdownEmail.textContent = email || "Elevkonto";

  document.querySelectorAll(".student-studio-name").forEach((node) => {
    node.textContent = studioName;
  });

  document.querySelectorAll("[data-student-email]:not(body)").forEach((node) => {
    node.textContent = email;
  });

  const welcome = $(".welcome-row h1");
  if (welcome) {
    welcome.replaceChildren(document.createTextNode("Hei, " + name + " "));
    const heart = document.createElement("em");
    heart.textContent = "♡";
    welcome.append(heart);
  }

  document.body.dataset.studentAuth = "authenticated";
  document.body.dataset.studentAuthReady = "true";
  document.body.dataset.studentStudio = studioName;
  document.body.dataset.studentEmail = email;
  document.body.dataset.studentUserId = context.userId;
  document.body.dataset.studentProfileId = context.studentId;
  document.body.dataset.studentName = name;
  document.dispatchEvent(new CustomEvent("student:context-ready", {
    detail: {
      userId: context.userId,
      studentId: context.studentId,
      studioId: context.studioId,
      name,
      email,
      studioName
    }
  }));
}

function showStudentPageError(error) {
  if (errorPanel?.isConnected) return;

  const panel = document.createElement("section");
  panel.className = "student-auth-error-panel";
  panel.setAttribute("role", "alert");

  const eyebrow = document.createElement("p");
  eyebrow.className = "student-auth-error-eyebrow";
  eyebrow.textContent = "MELODY VOICE · CLASSROOM";

  const title = document.createElement("h1");
  title.textContent = "Kunne ikke åpne elevkontoen.";

  const copy = document.createElement("p");
  copy.textContent = error?.message ||
    "Vi kunne ikke hente elevprofilen. Kontroller tilkoblingen og prøv igjen.";

  const actions = document.createElement("div");
  actions.className = "student-auth-error-actions";

  const retry = document.createElement("button");
  retry.type = "button";
  retry.textContent = "Prøv igjen";
  retry.addEventListener("click", () => window.location.reload());

  const login = document.createElement("a");
  login.href = "./student-login.html";
  login.textContent = "Til elevinnlogging";

  actions.append(retry, login);
  panel.append(eyebrow, title, copy, actions);
  document.body.append(panel);
  document.body.dataset.studentAuthError = "true";
  errorPanel = panel;
}

function showMembershipVerificationPending(error, retryVerification) {
  membershipVerificationPending = true;
  contextPromise = null;
  document.body.dataset.studentAuth = "revalidating";
  document.body.dataset.studentAuthReady = "false";

  if (!errorPanel?.isConnected) {
    showStudentPageError(new Error("Vi kan ikke bekrefte elevtilgangen akkurat nå."));
  }

  const title = errorPanel.querySelector("h1");
  const copy = errorPanel.querySelector("p:not(.student-auth-error-eyebrow)");
  const oldRetry = errorPanel.querySelector("button");
  const login = errorPanel.querySelector("a");

  if (title) title.textContent = "Kontrollerer elevtilgangen";
  if (copy) {
    copy.textContent = typeof navigator !== "undefined" && navigator.onLine === false
      ? "Internettforbindelsen er brutt. Elevinnholdet skjules til tilgangen kan bekreftes. Vi prøver automatisk igjen når forbindelsen er tilbake."
      : "En midlertidig tilkoblingsfeil hindrer oss i å bekrefte medlemskapet. Elevinnholdet skjules mens vi prøver igjen.";
  }
  if (oldRetry && !oldRetry.dataset.membershipRetry) {
    const retry = oldRetry.cloneNode(false);
    retry.dataset.membershipRetry = "true";
    retry.textContent = "Kontroller på nytt";
    retry.addEventListener("click", () => { void retryVerification(); });
    oldRetry.replaceWith(retry);
  }
  if (login) login.hidden = true;

  console.warn("Student membership verification is temporarily unavailable", {
    message: error?.message || "Unknown error",
    code: error?.code || null
  });
}

async function loadStudentContext() {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;

  if (!session?.user) {
    const lessonId=location.pathname.endsWith("/student-lesson-room.html")?new URLSearchParams(location.search).get("lesson_id"):null;
    const safeId=lessonId&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(lessonId);
    window.location.replace("./student-login.html"+(safeId?"?lesson_id="+encodeURIComponent(lessonId):""));
    return null;
  }

  const user = session.user;
  const membership = await readMembershipWithRetry(() => supabase
    .from("studio_members")
    .select("id, studio_id, role, status")
    .eq("user_id", user.id)
    .eq("role", "student")
    .eq("status", "active")
    .limit(1)
    .maybeSingle());
  if (!membership) {
    const error = new Error(
      "Denne kontoen har ikke et aktivt elevmedlemskap. Logg inn med riktig elevkonto eller kontakt læreren din."
    );
    error.code = "STUDENT_MEMBERSHIP_NOT_FOUND";
    throw error;
  }

  const [
    { data: profile, error: profileError },
    { data: student, error: studentError },
    { data: studio, error: studioError }
  ] = await Promise.all([
    supabase.from("profiles")
      .select("display_name, avatar_path, locale")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase.from("student_profiles")
      .select("id, studio_id, studio_member_id, preferred_name, email")
      .eq("studio_member_id", membership.id)
      .eq("studio_id", membership.studio_id)
      .maybeSingle(),
    supabase.from("studios")
      .select("id, name, timezone")
      .eq("id", membership.studio_id)
      .maybeSingle()
  ]);

  if (profileError) throw profileError;
  if (studentError) throw studentError;
  if (studioError) throw studioError;
  if (!student) {
    const error = new Error("Elevprofilen er ikke koblet til denne kontoen.");
    error.code = "STUDENT_PROFILE_NOT_FOUND";
    throw error;
  }

  const context = {
    user,
    userId: user.id,
    membership,
    student,
    studentId: student.id,
    studio,
    studioId: membership.studio_id,
    name: student.preferred_name?.trim() ||
      profile?.display_name?.trim() ||
      user.email?.split("@")[0] || "Elev",
    email: student.email?.trim() || user.email || "",
    studioName: studio?.name?.trim() || "Melody Voice",
    timezone: studio?.timezone || "Europe/Oslo",
    locale: profile?.locale || "no",
    avatarPath: profile?.avatar_path || null
  };

  applyStudentIdentity(context);
  // Email reminders follow the student's explicit language choice across pages.
  window.addEventListener("classroom-language-change",event=>{
    const locale=event.detail?.language;
    if(!["no","uk","ru"].includes(locale))return;
    void supabase.from("notification_preferences").upsert({user_id:user.id,lesson_reminder_locale:locale},{onConflict:"user_id"}).then(({error})=>{if(error)console.warn("Could not synchronize reminder language",error.code);});
  });
  // Re-check membership after tab restore and on a schedule. Transport failures
  // are retried immediately; they never get mistaken for a revoked membership.
  const verifyMembership = () => {
    if (membershipVerificationPromise) return membershipVerificationPromise;
    membershipVerificationPromise = (async () => {
      try {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          throw new Error("The browser is offline.");
        }
        const currentMembership = await readMembershipWithRetry(() => supabase
          .from("studio_members")
          .select("id,status")
          .eq("id", membership.id)
          .eq("user_id", user.id)
          .maybeSingle());

        if (!currentMembership || currentMembership.status !== "active") {
          contextPromise = null;
          membershipVerificationPending = false;
          window.location.replace("./student-login.html");
          return false;
        }

        // Reload after recovery so page modules cannot retain old in-memory
        // student/profile data from before verification became unavailable.
        if (membershipVerificationPending && !membershipVerificationReloading) {
          membershipVerificationReloading = true;
          window.location.reload();
          return false;
        }
        return true;
      } catch (error) {
        showMembershipVerificationPending(error, verifyMembership);
        return false;
      }
    })().finally(() => { membershipVerificationPromise = null; });
    return membershipVerificationPromise;
  };

  window.addEventListener("offline", () => {
    showMembershipVerificationPending(new Error("The browser is offline."), verifyMembership);
  });
  window.addEventListener("online", () => { void verifyMembership(); });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void verifyMembership();
  });
  window.addEventListener("focus", () => { void verifyMembership(); });
  window.setInterval(() => {
    if (!document.hidden) void verifyMembership();
  }, 30000);
  return context;
}

export function getStudentContext() {
  if (!contextPromise) {
    contextPromise = loadStudentContext().catch((error) => {
      if (error?.code !== "STUDENT_MEMBERSHIP_NOT_FOUND" &&
          error?.code !== "STUDENT_PROFILE_NOT_FOUND") {
        console.error("Student page authentication failed", {
          message: error?.message || "Unknown error",
          code: error?.code || null
        });
      }
      showStudentPageError(error);
      throw error;
    });
  }
  return contextPromise;
}

export async function initializeStudentPage() {
  if (!document.body) return null;
  document.body.dataset.studentPageProtected = "true";
  try {
    return await getStudentContext();
  } catch {
    return null;
  }
}
