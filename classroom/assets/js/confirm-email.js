import { supabase } from "./core/supabase-client.js";

const $ = (id) => document.getElementById(id);
const translate = (value) => window.classroomTranslateText?.(value) || value;

const params = new URLSearchParams(window.location.search);
const tokenHash = params.get("token_hash") || "";
const tokenType = params.get("type") || "";

// Keep the one-time token in memory only. The page intentionally does not
// redeem it during load, so mail-security scanners cannot consume it.
if (window.history?.replaceState) {
  window.history.replaceState({}, document.title, window.location.pathname);
}

const confirmButton = $("emailConfirmButton");
const statusBox = $("emailConfirmStatus");

function setStatus(message, isError = false) {
  statusBox.textContent = translate(message);
  statusBox.dataset.state = isError ? "error" : "success";
}

if (!tokenHash || tokenType !== "email") {
  confirmButton.disabled = true;
  setStatus(
    "Denne bekreftelseslenken mangler eller er ugyldig. Gå til innlogging og logg inn hvis e-postadressen allerede er bekreftet.",
    true
  );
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
    if (!data?.session) {
      throw new Error("Bekreftelsen ble fullført, men ingen innloggingsøkt ble opprettet.");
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
      "Lenken er brukt eller utløpt. Gå til innlogging og velg «Jeg har allerede konto».",
      true
    );
    confirmButton.textContent = translate("Bekreft og fortsett");
    confirmButton.disabled = true;
  }
});
