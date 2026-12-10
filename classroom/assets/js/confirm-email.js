import { supabase } from "./core/supabase-client.js";

const $ = (id) => document.getElementById(id);
const translate = (value) => window.classroomTranslateText?.(value) || value;

const params = new URLSearchParams(window.location.search);
const tokenHash = params.get("token_hash") || "";
const tokenType = params.get("type") || "";
const hasAuthCallback = params.has("code") ||
  window.location.hash.includes("access_token") ||
  window.location.hash.includes("error");

const confirmButton = $("emailConfirmButton");
const statusBox = $("emailConfirmStatus");

function setStatus(message, isError = false) {
  statusBox.textContent = translate(message);
  statusBox.dataset.state = isError ? "error" : "success";
}

function cleanAuthUrl() {
  if (window.history?.replaceState) {
    window.history.replaceState({}, document.title, window.location.pathname);
  }
}

// New confirmation links use token_hash and wait for a deliberate button click.
// This prevents Gmail or other mail-security link scanners from consuming the
// one-time token simply by opening the destination page.
if (tokenHash) {
  cleanAuthUrl();

  if (tokenType !== "email") {
    confirmButton.disabled = true;
    setStatus(
      "Denne bekreftelseslenken har feil type. Be om en ny bekreftelseslenke eller kontakt support.",
      true
    );
  }
} else {
  // Backward compatibility: older Supabase templates use ConfirmationURL.
  // Supabase verifies that link first and redirects here with a PKCE code or
  // session tokens. Let supabase-js finish processing the callback before
  // removing anything from the URL.
  confirmButton.disabled = true;
  confirmButton.textContent = translate("Kontrollerer e-postadressen …");
  setStatus("Kontrollerer bekreftelsen …");

  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;

    const user = data?.session?.user;
    if (user?.email_confirmed_at) {
      cleanAuthUrl();
      setStatus("E-postadressen er bekreftet. Åpner læreroppsettet …");
      confirmButton.textContent = translate("E-postadressen er bekreftet.");
      window.location.replace("./account.html?email_confirmed=1");
    } else {
      cleanAuthUrl();
      setStatus(
        hasAuthCallback
          ? "Bekreftelsen kunne ikke fullføres. Lenken kan være utløpt eller allerede brukt. Be om en ny e-post."
          : "Åpne bekreftelseslenken fra e-posten din. Hvis adressen allerede er bekreftet, kan du logge inn.",
        true
      );
      confirmButton.textContent = translate("Bekreft og fortsett");
    }
  } catch (error) {
    cleanAuthUrl();
    console.error("Teacher email callback failed", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
    setStatus(
      "Bekreftelsen kunne ikke fullføres. Lenken kan være utløpt eller allerede brukt. Be om en ny e-post.",
      true
    );
    confirmButton.textContent = translate("Bekreft og fortsett");
  }
}

confirmButton.addEventListener("click", async () => {
  if (!tokenHash || tokenType !== "email" || confirmButton.disabled) return;

  confirmButton.disabled = true;
  confirmButton.textContent = translate("Kontrollerer e-postadressen …");
  setStatus("Kontrollerer e-postadressen …");

  try {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: "email"
    });

    if (error) throw error;
    if (!data?.session?.user?.email_confirmed_at) {
      throw new Error("Bekreftelsen ble fullført, men e-postadressen er ikke bekreftet.");
    }

    setStatus("E-postadressen er bekreftet. Åpner læreroppsettet …");
    confirmButton.textContent = translate("E-postadressen er bekreftet.");
    window.location.replace("./account.html?email_confirmed=1");
  } catch (error) {
    console.error("Teacher email confirmation failed", {
      message: error?.message || "Unknown error",
      code: error?.code || null
    });
    setStatus(
      "Lenken er brukt eller utløpt. Be om en ny bekreftelseslenke, eller gå til innlogging hvis adressen allerede er bekreftet.",
      true
    );
    confirmButton.textContent = translate("Bekreft og fortsett");
    confirmButton.disabled = true;
  }
});
