import { supabase } from "./core/supabase-client.js";

const statusEl = document.querySelector("#status");
const overviewEl = document.querySelector("#overview");
const refreshButton = document.querySelector("#refresh");
const signOutButton = document.querySelector("#sign-out");

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.classList.toggle("error", isError);
}
function setText(id, value) {
  document.getElementById(id).textContent = Number(value ?? 0).toLocaleString();
}
function renderSummary(id, summary, emptyText) {
  const target = document.getElementById(id);
  target.replaceChildren();
  const entries = Object.entries(summary ?? {}).sort(([a], [b]) => a.localeCompare(b));
  if (!entries.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = emptyText;
    target.append(empty);
    return;
  }
  for (const [label, count] of entries) {
    const row = document.createElement("div");
    row.className = "summary-row";
    const name = document.createElement("span");
    name.textContent = label.replaceAll(":", " · ");
    const value = document.createElement("strong");
    value.textContent = Number(count).toLocaleString();
    row.append(name, value);
    target.append(row);
  }
}
async function loadOverview() {
  refreshButton.disabled = true;
  setStatus("Loading platform data…");
  try {
    const { data, error } = await supabase.functions.invoke("admin-dashboard-overview", { body: {} });
    if (error) {
      const status = error.context?.status;
      if (status === 401) throw new Error("Please sign in again to continue.");
      if (status === 403) throw new Error("This account does not have platform administrator access.");
      throw new Error("Could not load the admin overview. Please try again.");
    }
    if (!data?.totals) throw new Error("The admin service returned an unexpected response.");
    setText("total-users", data.totals.users);
    setText("total-studios", data.totals.studios);
    setText("total-members", data.totals.memberships);
    setText("total-subscriptions", data.totals.subscriptions);
    setText("total-webhooks", data.totals.webhook_events);
    renderSummary("subscription-summary", data.subscriptions, "No subscription data.");
    renderSummary("webhook-summary", data.webhooks, "No webhook data.");
    document.getElementById("updated-at").textContent =
      "Updated " + new Date(data.generated_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short", hour12: false });
    overviewEl.hidden = false;
    setStatus("Administrator access verified.");
  } catch (error) {
    overviewEl.hidden = true;
    setStatus(error instanceof Error ? error.message : "Could not load admin data.", true);
  } finally {
    refreshButton.disabled = false;
  }
}

async function start() {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session) {
    setStatus("Please sign in to your Melody Voice account.", true);
    window.location.replace("./login.html?next=admin-dashboard.html");
    return;
  }
  document.getElementById("admin-email").textContent = session.user.email ?? "";
  await loadOverview();
}
refreshButton.addEventListener("click", loadOverview);
signOutButton.addEventListener("click", async () => {
  signOutButton.disabled = true;
  await supabase.auth.signOut();
  window.location.replace("./login.html");
});
start();
