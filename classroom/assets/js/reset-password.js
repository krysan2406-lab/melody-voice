import { supabase } from "./core/supabase-client.js";

const form = document.getElementById("resetPasswordForm");
const password = document.getElementById("newPassword");
const confirm = document.getElementById("confirmPassword");
const button = document.getElementById("resetSubmit");
const statusBox = document.getElementById("resetStatus");

function status(message) { statusBox.textContent = message; statusBox.hidden = false; }

// Supabase exchanges the recovery PKCE code from the URL on client initialization.
// Only an authenticated recovery session can update the password.
(async () => {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) {
    status("Lenken mangler, er utløpt eller er allerede brukt. Be om en ny lenke fra innloggingssiden.");
    form.hidden = true;
  }
})();

form.addEventListener("submit", async event => {
  event.preventDefault();
  statusBox.hidden = true;
  if (password.value.length < 8) { status("Passordet må inneholde minst 8 tegn."); return; }
  if (password.value !== confirm.value) { status("Passordene er ikke like. Kontroller og prøv igjen."); confirm.focus(); return; }
  button.disabled = true;
  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData.session) throw new Error("Lenken mangler eller er utløpt. Be om en ny tilbakestillingslenke.");
    const { error } = await supabase.auth.updateUser({ password: password.value });
    if (error) throw error;
    form.hidden = true;
    status("Passordet er oppdatert. Du kan nå logge inn med det nye passordet.");
  } catch (error) {
    status(error.message || "Kunne ikke oppdatere passordet. Be om en ny lenke og prøv igjen.");
  } finally { button.disabled = false; }
});
