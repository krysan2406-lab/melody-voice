import { supabase } from "./core/supabase-client.js";

const form = document.getElementById("studentLoginForm");
const emailInput = document.getElementById("studentEmail");
const passwordInput = document.getElementById("studentPassword");
const submitButton = document.getElementById("studentLoginSubmit");
const statusBox = document.getElementById("studentLoginStatus");
const forgotButton = document.getElementById("studentForgotPassword");

function showStatus(message) {
  statusBox.textContent = message;
  statusBox.hidden = false;
}

async function routeByStudentMembership(user) {
  const { data: memberships, error } = await supabase
    .from("studio_members")
    .select("id, role, status")
    .eq("user_id", user.id)
    .eq("status", "active");

  if (error) throw error;
  if ((memberships || []).some((membership) => membership.role === "student")) {
    const id=new URLSearchParams(location.search).get("lesson_id");
    const valid=id&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
    location.replace(valid?"./student-lesson-room.html?lesson_id="+encodeURIComponent(id):"./dashboard.html");
    return;
  }
  if ((memberships || []).some((membership) => ["owner", "teacher"].includes(membership.role))) {
    await supabase.auth.signOut();
    throw new Error("Denne kontoen er registrert som lærer. Bruk «Jeg er lærer» for å logge inn.");
  }
  await supabase.auth.signOut();
  throw new Error("Kontoen har ikke et aktivt elevmedlemskap. Åpne invitasjonslenken fra læreren din eller kontakt læreren.");
}

forgotButton.addEventListener("click", async () => {
  const email = emailInput.value.trim().toLowerCase();
  if (!email || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
    showStatus("Skriv inn e-postadressen til elevkontoen din først.");
    emailInput.focus();
    return;
  }
  forgotButton.disabled = true;
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: new URL("./reset-password.html", window.location.href).toString()
    });
    if (error) throw error;
    showStatus("Hvis det finnes en konto med denne e-postadressen, sender vi en lenke for å tilbakestille passordet. Sjekk også søppelpost.");
  } catch (error) {
    showStatus(error.message || "Kunne ikke sende lenken. Prøv igjen.");
  } finally { forgotButton.disabled = false; }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  submitButton.disabled = true;
  statusBox.hidden = true;
  try {
    // Clear any previous local role session before switching to the student account.
    const { data: existingSession, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (existingSession.session) {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) throw signOutError;
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: emailInput.value.trim().toLowerCase(),
      password: passwordInput.value
    });
    if (error) throw error;
    if (!data.user?.email_confirmed_at) {
      await supabase.auth.signOut({ scope: "local" });
      throw new Error("Bekreft e-postadressen din før du logger inn.");
    }

    // Confirm the new student's session is the one persisted in this browser
    // before redirecting away from the login form.
    const { data: verifiedSession, error: verifyError } = await supabase.auth.getSession();
    if (verifyError) throw verifyError;
    if (!verifiedSession.session?.user || verifiedSession.session.user.id !== data.user.id) {
      throw new Error("Elevkontoen kunne ikke aktiveres i denne nettleseren. Prøv å logge inn på nytt.");
    }

    await routeByStudentMembership(data.user);
  } catch (error) {
    showStatus(error.message || "Kunne ikke logge inn. Kontroller e-postadresse og passord.");
  } finally {
    submitButton.disabled = false;
  }
});

// Do not silently reuse an existing browser session on the student entry page.
// The student must submit their email and password each time they choose this route.
