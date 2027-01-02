import { supabase } from "./core/supabase-client.js";

const root = document.getElementById("teacherLocationsManager");
if (root) {
  const list = root.querySelector("[data-location-list]");
  const nameInput = root.querySelector("[name=locationName]");
  const addressInput = root.querySelector("[name=locationAddress]");
  const addButton = root.querySelector("[data-location-add]");
  const status = root.querySelector("[data-location-status]");
  let studioId = null;
  let userId = null;
  let locations = [];

  const t = (value) => window.classroomTranslateText?.(value) || value;
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const say = (message, error = false) => {
    status.textContent = message;
    status.dataset.error = String(error);
  };

  function render() {
    list.innerHTML = locations.length
      ? locations.map((item) => `<li class="teacher-location-item">
          <span><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.address)}</small></span>
          <button type="button" data-remove-location="${escapeHtml(item.id)}" aria-label="Fjern ${escapeHtml(item.name)}">Fjern</button>
        </li>`).join("")
      : '<li class="teacher-location-empty">Ingen lagrede undervisningssteder ennå.</li>';
  }

  async function load() {
    const { data, error } = await supabase.from("teacher_locations")
      .select("id,name,address").eq("studio_id", studioId).order("name");
    if (error) throw error;
    locations = data || [];
    render();
  }

  async function initialize() {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    if (!session?.user) throw new Error("Logg inn på nytt for å administrere undervisningssteder.");
    userId = session.user.id;
    const { data: membership, error } = await supabase.from("studio_members")
      .select("studio_id").eq("user_id", userId).eq("status", "active")
      .in("role", ["owner", "teacher"]).order("created_at").limit(1).maybeSingle();
    if (error) throw error;
    if (!membership?.studio_id) throw new Error("Fant ikke et aktivt studio for lærerkontoen.");
    studioId = membership.studio_id;
    await load();
  }

  addButton.addEventListener("click", async () => {
    const name = nameInput.value.trim();
    const address = addressInput.value.trim();
    if (!name || !address) {
      say(t("Fyll inn både navn og adresse."), true);
      (!name ? nameInput : addressInput).focus();
      return;
    }
    if (name.length > 80 || address.length > 300) {
      say(t("Navnet kan være maks 80 tegn og adressen maks 300 tegn."), true);
      return;
    }
    addButton.disabled = true;
    try {
      const { error } = await supabase.from("teacher_locations").insert({
        studio_id: studioId, name, address, created_by: userId
      });
      if (error) throw error;
      nameInput.value = "";
      addressInput.value = "";
      await load();
      say(t("Undervisningsstedet er lagret."));
    } catch (error) {
      say(error?.code === "23505" ? t("Dette undervisningsstedet er allerede registrert.") : (error?.message || t("Kunne ikke lagre undervisningsstedet.")), true);
    } finally {
      addButton.disabled = false;
    }
  });

  list.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-remove-location]");
    if (!button) return;
    const id = button.dataset.removeLocation;
    button.disabled = true;
    try {
      const { error } = await supabase.from("teacher_locations").delete()
        .eq("id", id).eq("studio_id", studioId);
      if (error) throw error;
      await load();
      say(t("Undervisningsstedet er fjernet. Tidligere timer beholder lagret adresse."));
    } catch (error) {
      button.disabled = false;
      say(error?.message || t("Kunne ikke fjerne undervisningsstedet."), true);
    }
  });

  initialize().catch((error) => say(error?.message || t("Kunne ikke laste undervisningssteder."), true));
}
