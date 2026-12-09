import { supabase } from "./core/supabase-client.js";

const $ = (selector) => document.querySelector(selector);

function showAccessError(message) {
  document.body.dataset.studentAccessDenied = "true";
  document.body.dataset.studentAuthReady = "true";
  const main = $(".content-wrap");
  if (!main) return;
  main.innerHTML = `<section class="panel" style="margin:48px auto;max-width:680px;padding:32px">
    <p class="eyebrow">MELODY VOICE · CLASSROOM</p>
    <h1 style="font-family:var(--font-display, Georgia, serif)">Elevtilgang</h1>
    <p>${message}</p>
    <a class="text-link" href="./student-login.html">Logg inn som elev ↗</a>
  </section>`;
}

function setText(selector, value) {
  document.querySelectorAll(selector).forEach((node) => { node.textContent = value; });
}

function setAvatar(node, name, avatarPath) {
  if (!node) return;
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "E";
  node.textContent = initials;
  node.removeAttribute("aria-label");
  if (avatarPath && /^https:\/\//i.test(avatarPath)) {
    const image = document.createElement("img");
    image.src = avatarPath;
    image.alt = "";
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    image.addEventListener("error", () => { image.remove(); node.textContent = initials; }, { once: true });
    node.replaceChildren(image);
  }
}

async function loadStudentIdentity() {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session?.user) {
    location.replace("./student-login.html");
    return;
  }

  const user = session.user;
  const { data: membership, error: membershipError } = await supabase
    .from("studio_members")
    .select("id, studio_id, role, status")
    .eq("user_id", user.id)
    .eq("status", "active")
    .eq("role", "student")
    .maybeSingle();

  if (membershipError) throw membershipError;
  if (!membership) {
    showAccessError("Denne kontoen har ikke et aktivt elevmedlemskap. Logg inn med riktig elevkonto eller kontakt læreren din.");
    return;
  }

  // Reveal the classroom once the active student membership is confirmed.
  // Optional profile details must not keep the whole dashboard hidden.
  document.body.dataset.studentAuth = "authenticated";
  document.body.dataset.studentAuthReady = "true";

  const [{ data: profile, error: profileError }, { data: student, error: studentError }, { data: studio, error: studioError }] = await Promise.all([
    supabase.from("profiles").select("display_name, avatar_path, locale").eq("user_id", user.id).maybeSingle(),
    supabase.from("student_profiles").select("preferred_name, email").eq("studio_member_id", membership.id).eq("studio_id", membership.studio_id).maybeSingle(),
    supabase.from("studios").select("name").eq("id", membership.studio_id).maybeSingle()
  ]);

  if (profileError) throw profileError;
  if (studentError) throw studentError;
  if (studioError) throw studioError;

  const name = student?.preferred_name?.trim() || profile?.display_name?.trim() || user.email?.split("@")[0] || "Elev";
  const email = student?.email?.trim() || user.email || "";
  const studioName = studio?.name?.trim() || "Din læringsstudio";

  setText(".sidebar-user-copy strong, .top-profile-copy strong, .dropdown-user strong", name);
  document.querySelectorAll(".avatar").forEach((node) => setAvatar(node, name, profile?.avatar_path));

  const welcome = $(".welcome-row h1");
  if (welcome) {
    welcome.replaceChildren(document.createTextNode(`Hei, ${name} `));
    const heart = document.createElement("em");
    heart.textContent = "♡";
    welcome.append(heart);
  }

  const sidebarRole = $(".sidebar-user-copy span");
  if (sidebarRole) sidebarRole.textContent = `Elev · ${studioName}`;
  const topRole = $(".top-profile-copy span");
  if (topRole) topRole.textContent = "Elev";
  const dropdownLabel = $(".dropdown-user small");
  if (dropdownLabel) dropdownLabel.textContent = email || "Elevkonto";
  const studioLabel = $(".student-studio-name");
  if (studioLabel) studioLabel.textContent = studioName;

  const emailLabel = document.querySelector("[data-student-email]");
  if (emailLabel) emailLabel.textContent = email;

  document.body.dataset.studentAuth = "authenticated";
  document.body.dataset.studentAuthReady = "true";
  document.body.dataset.studentStudio = studioName;
  document.body.dataset.studentEmail = email;
}

loadStudentIdentity().catch((error) => {
  console.error("Could not load student dashboard identity", {
    message: error?.message || "Unknown error"
  });
  showAccessError("Vi kunne ikke laste elevprofilen din akkurat nå. Oppdater siden eller prøv å logge inn på nytt.");
});
