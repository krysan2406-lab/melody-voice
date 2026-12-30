import { supabase } from "./core/supabase-client.js";

const statusEl = document.querySelector("#status");
const overviewEl = document.querySelector("#overview");
const refreshButton = document.querySelector("#refresh");
const signOutButton = document.querySelector("#sign-out");
const directorySearch = document.querySelector("#directory-search");
const directorySearchButton = document.querySelector("#directory-search-button");
const directoryStatus = document.querySelector("#directory-status");
const directoryHead = document.querySelector("#directory-head");
const directoryBody = document.querySelector("#directory-body");
const directoryPrev = document.querySelector("#directory-prev");
const directoryNext = document.querySelector("#directory-next");
const directoryPageInfo = document.querySelector("#directory-page-info");

const PAGE_SIZE = 25;
let directorySection = "users";
let directoryPage = 1;
let directoryBusy = false;

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.classList.toggle("error", isError);
}
function setDirectoryStatus(message, isError = false) {
  directoryStatus.textContent = message;
  directoryStatus.classList.toggle("error", isError);
}
function setText(id, value) {
  const target = document.getElementById(id);
  if (target) target.textContent = Number(value ?? 0).toLocaleString();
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
function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short", hour12: false });
}
function makeCell(content, className = "") {
  const cell = document.createElement("td");
  if (className) cell.className = className;
  if (content instanceof Node) cell.append(content);
  else cell.textContent = content == null || content === "" ? "—" : String(content);
  return cell;
}
function makeStack(primary, secondary = "") {
  const wrapper = document.createElement("div");
  const main = document.createElement("span");
  main.className = "table-primary";
  main.textContent = primary || "—";
  wrapper.append(main);
  if (secondary) {
    const sub = document.createElement("span");
    sub.className = "table-secondary";
    sub.textContent = secondary;
    wrapper.append(sub);
  }
  return wrapper;
}
function makePill(value) {
  const pill = document.createElement("span");
  const safeClass = String(value ?? "unknown").toLowerCase().replace(/[^a-z0-9_-]/g, "_");
  pill.className = "status-pill " + safeClass;
  pill.textContent = value || "unknown";
  return pill;
}
function renderUserRows(rows) {
  directoryHead.innerHTML = "<tr><th>Account</th><th>Status</th><th>Language</th><th>Joined</th><th>Last active</th></tr>";
  directoryBody.replaceChildren();
  if (!rows.length) {
    const row = document.createElement("tr");
    const cell = makeCell("No users match this search.", "table-empty");
    cell.colSpan = 5;
    row.append(cell);
    directoryBody.append(row);
    return;
  }
  for (const user of rows) {
    const row = document.createElement("tr");
    row.append(
      makeCell(makeStack(user.display_name || user.email || "Unnamed account", user.email || user.id)),
      makeCell(makePill(user.status)),
      makeCell(user.locale),
      makeCell(formatDate(user.created_at)),
      makeCell(formatDate(user.last_sign_in_at)),
    );
    directoryBody.append(row);
  }
}
function renderStudioRows(rows) {
  directoryHead.innerHTML = "<tr><th>Studio</th><th>Owner / creator</th><th>Members</th><th>Teachers</th><th>Students</th><th>Subscription</th><th>Created</th></tr>";
  directoryBody.replaceChildren();
  if (!rows.length) {
    const row = document.createElement("tr");
    const cell = makeCell("No studios match this search.", "table-empty");
    cell.colSpan = 7;
    row.append(cell);
    directoryBody.append(row);
    return;
  }
  for (const studio of rows) {
    const subjects = Array.isArray(studio.teaching_subjects) ? studio.teaching_subjects.join(", ") : "";
    const row = document.createElement("tr");
    const subscription = studio.subscription;
    const subscriptionNode = subscription
      ? makeStack(
          [subscription.plan, subscription.status].filter(Boolean).join(" · "),
          [subscription.currency, subscription.current_period_end ? "Until " + formatDate(subscription.current_period_end) : ""].filter(Boolean).join(" · "),
        )
      : makeStack("No subscription");
    row.append(
      makeCell(makeStack(studio.name, [studio.timezone, subjects].filter(Boolean).join(" · "))),
      makeCell(studio.owner_name),
      makeCell(studio.active_members),
      makeCell(studio.teachers),
      makeCell(studio.students),
      makeCell(subscriptionNode),
      makeCell(formatDate(studio.created_at)),
    );
    directoryBody.append(row);
  }
}
function setDirectorySection(section) {
  directorySection = section;
  directoryPage = 1;
  const isUsers = section === "users";
  document.querySelector("#directory-title").textContent = isUsers ? "Users" : "Studios";
  document.querySelector("#directory-description").textContent = isUsers
    ? "Platform accounts, email verification and recent sign-in activity."
    : "Teacher workspaces, active members and subscription status.";
  directorySearch.placeholder = isUsers ? "Search name, email or account ID…" : "Search studio, owner or timezone…";
  for (const tab of document.querySelectorAll(".directory-tab")) {
    const selected = tab.dataset.section === section;
    tab.classList.toggle("active", selected);
    tab.setAttribute("aria-selected", String(selected));
  }
}
async function loadDirectory(section = directorySection, page = directoryPage) {
  if (directoryBusy) return;
  directorySection = section;
  directoryPage = page;
  directoryBusy = true;
  directorySearchButton.disabled = true;
  directorySearch.disabled = true;
  document.querySelectorAll(".directory-tab").forEach((tab) => { tab.disabled = true; });
  directoryPrev.disabled = true;
  directoryNext.disabled = true;
  setDirectoryStatus("Loading " + section + "…");
  const search = directorySearch.value.trim();
  try {
    const { data, error } = await supabase.functions.invoke("admin-directory", {
      body: { section, search, page, pageSize: PAGE_SIZE },
    });
    if (error) {
      const status = error.context?.status;
      if (status === 401) throw new Error("Your session has expired. Sign in again.");
      if (status === 403) throw new Error("Platform administrator access is required.");
      throw new Error("Could not load the directory. Please try again.");
    }
    if (!data || data.section !== section || !Array.isArray(data.items)) {
      throw new Error("The directory service returned an unexpected response.");
    }
    if (section === "users") renderUserRows(data.items);
    else renderStudioRows(data.items);

    const total = Number(data.total ?? 0);
    const from = total ? (page - 1) * PAGE_SIZE + 1 : 0;
    const to = Math.min(page * PAGE_SIZE, total);
    directoryPageInfo.textContent = total ? `Showing ${from}–${to} of ${total}` : "No results";
    directoryPrev.disabled = page <= 1;
    directoryNext.disabled = to >= total;
    const noun = section === "users" ? "account" : "studio";
    setDirectoryStatus(`${total.toLocaleString()} ${noun}${total === 1 ? "" : "s"} found.${data.capped ? " Search currently covers the first 1,000 Auth accounts." : ""}`);
  } catch (error) {
    directoryHead.replaceChildren();
    directoryBody.replaceChildren();
    const row = document.createElement("tr");
    const cell = makeCell("Directory data is unavailable.", "table-empty");
    cell.colSpan = section === "users" ? 5 : 7;
    row.append(cell);
    directoryBody.append(row);
    directoryPageInfo.textContent = "";
    setDirectoryStatus(error instanceof Error ? error.message : "Could not load directory data.", true);
  } finally {
    directoryBusy = false;
    directorySearchButton.disabled = false;
    directorySearch.disabled = false;
    document.querySelectorAll(".directory-tab").forEach((tab) => { tab.disabled = false; });
    directoryPrev.disabled = directoryPage <= 1;
    // The API response is the source of truth for whether a next page exists.
    if (!directoryStatus.classList.contains("error")) {
      const displayed = directoryPageInfo.textContent.match(/of ([0-9]+)/);
      const total = displayed ? Number(displayed[1]) : 0;
      directoryNext.disabled = directoryPage * PAGE_SIZE >= total;
    } else {
      directoryNext.disabled = true;
    }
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
    return true;
  } catch (error) {
    overviewEl.hidden = true;
    setStatus(error instanceof Error ? error.message : "Could not load admin data.", true);
    return false;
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
  if (await loadOverview()) {
    setDirectorySection("users");
    await loadDirectory("users", 1);
  }
}

refreshButton.addEventListener("click", async () => {
  if (await loadOverview()) await loadDirectory(directorySection, directoryPage);
});
document.querySelectorAll(".directory-tab").forEach((tab) => {
  tab.addEventListener("click", async () => {
    const section = tab.dataset.section;
    if (section !== "users" && section !== "studios") return;
    setDirectorySection(section);
    await loadDirectory(section, 1);
  });
});
directorySearchButton.addEventListener("click", () => loadDirectory(directorySection, 1));
directorySearch.addEventListener("keydown", (event) => {
  if (event.key === "Enter") loadDirectory(directorySection, 1);
});
directoryPrev.addEventListener("click", () => {
  if (directoryPage > 1) loadDirectory(directorySection, directoryPage - 1);
});
directoryNext.addEventListener("click", () => loadDirectory(directorySection, directoryPage + 1));

signOutButton.addEventListener("click", async () => {
  signOutButton.disabled = true;
  await supabase.auth.signOut();
  window.location.replace("./login.html");
});
start();
