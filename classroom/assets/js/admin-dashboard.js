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
  directoryHead.innerHTML = "<tr><th>Account</th><th>Classroom access</th><th>Account status</th><th>Language</th><th>Joined</th><th>Last active</th><th>Action</th></tr>";
  directoryBody.replaceChildren();
  if (!rows.length) {
    const row = document.createElement("tr");
    const cell = makeCell("No users match this search.", "table-empty");
    cell.colSpan = 7;
    row.append(cell);
    directoryBody.append(row);
    return;
  }
  for (const user of rows) {
    const memberships = Array.isArray(user.memberships) ? user.memberships : [];
    const membershipSummary = memberships.length
      ? memberships.map((member) => {
          const role = String(member.role ?? "member");
          const studio = String(member.studio_name ?? "Studio");
          const status = String(member.status ?? "unknown");
          return `${role} · ${studio} (${status})`;
        }).join(" / ")
      : "No studio membership";
    const activeMemberships = memberships.filter((member) =>
      ["active", "invited"].includes(String(member.status))
      && ["student", "teacher"].includes(String(member.role))
    ).length;
    const suspendedMemberships = memberships.filter((member) =>
      String(member.status) === "suspended"
    ).length;
    const classroomStatus = user.is_platform_admin
      ? "Platform admin"
      : user.has_owner_membership
        ? "Owner protected"
        : user.has_offboarded_teacher_membership && !activeMemberships
          ? "Teacher offboarded"
          : activeMemberships
            ? `${activeMemberships} active / invited`
            : suspendedMemberships
              ? "Access suspended"
              : "No active access";

    const row = document.createElement("tr");
    const accessCell = makeCell(makeStack(classroomStatus, membershipSummary));
    const actionCell = document.createElement("td");

    if (user.can_offboard_teacher || user.can_retry_teacher_cleanup) {
      const actionButton = document.createElement("button");
      actionButton.type = "button";
      actionButton.className = "button button-danger-small";
      actionButton.textContent = user.can_retry_teacher_cleanup ? "Retry file cleanup" : "Offboard teacher";
      actionButton.addEventListener("click", () => offboardTeacher(user, actionButton));
      actionCell.append(actionButton);
    } else if (user.can_remove_access && !memberships.some((member) =>
      member.role === "teacher" && ["active", "invited"].includes(String(member.status))
    )) {
      const actionButton = document.createElement("button");
      actionButton.type = "button";
      actionButton.className = "button button-danger-small";
      actionButton.textContent = "Remove student access";
      actionButton.addEventListener("click", () => removeClassroomAccess(user, actionButton));
      actionCell.append(actionButton);
    } else {
      const note = document.createElement("span");
      note.className = "table-secondary action-note";
      note.textContent = user.is_platform_admin
        ? "Protected admin"
        : user.has_owner_membership
          ? "Transfer ownership first"
          : user.is_studio_creator
            ? "Creator history retained"
          : user.has_offboarded_teacher_membership
            ? "Already offboarded"
            : suspendedMemberships
              ? "Already removed"
              : "—";
      actionCell.append(note);
    }

    row.append(
      makeCell(makeStack(user.display_name || user.email || "Unnamed account", user.email || user.id)),
      accessCell,
      makeCell(makePill(user.status)),
      makeCell(user.locale),
      makeCell(formatDate(user.created_at)),
      makeCell(formatDate(user.last_sign_in_at)),
      actionCell,
    );
    directoryBody.append(row);
  }
}

async function getFunctionErrorMessage(error, fallback) {
  try {
    const response = error?.context;
    if (response && typeof response.json === "function") {
      const payload = await response.clone().json();
      if (typeof payload?.error === "string" && payload.error.trim()) return payload.error;
    }
  } catch {
    // Use the safe fallback below.
  }
  return fallback;
}

function formatBytes(value) {
  const bytes = Math.max(0, Number(value ?? 0));
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

async function offboardTeacher(user, button) {
  const email = String(user.email ?? "").trim();
  const retryOnly = Boolean(user.can_retry_teacher_cleanup && !user.can_offboard_teacher);
  if ((!user.can_offboard_teacher && !retryOnly) || !email) return;

  const teacherMemberships = (user.memberships ?? [])
    .filter((member) => member.role === "teacher" && ["active", "invited"].includes(String(member.status)));
  const summary = retryOnly
    ? "Teacher access is already suspended. This retry only completes any remaining Storage cleanup."
    : teacherMemberships.map((member) => `• ${member.studio_name}`).join("\n");
  const accepted = window.confirm(
    `Offboard this teacher and clean up unused files?\n\n${email}\n${summary}\n\nThis will suspend the teacher's memberships. Their personal avatar and unpublished, unassigned teaching files will be removed from Storage. Published or assigned student materials, lessons, messages, packages and payment history will be preserved.\n\nIf this account has no active student access elsewhere, sign-in will also be disabled. The Auth record itself is retained to preserve historical references.`
  );
  if (!accepted) return;

  const typedEmail = window.prompt(`Type this account's email to confirm: ${email}`, "");
  if (typedEmail === null || typedEmail.trim().toLocaleLowerCase() !== email.toLocaleLowerCase()) {
    setDirectoryStatus("Offboarding cancelled. Nothing was changed.");
    return;
  }

  button.disabled = true;
  button.textContent = retryOnly ? "Cleaning…" : "Offboarding…";
  setDirectoryStatus("Offboarding teacher and cleaning unused files…");
  try {
    const { data, error } = await supabase.functions.invoke("admin-offboard-teacher", {
      body: { user_id: user.id, confirm_email: typedEmail.trim() },
    });
    if (error) {
      const status = error.context?.status;
      const fallback = status === 403
        ? "This account is protected and cannot be offboarded."
        : status === 409
          ? "Offboarding is blocked. Transfer studio ownership or cancel an active subscription first."
          : "Could not offboard this teacher. Please try again.";
      throw new Error(await getFunctionErrorMessage(error, fallback));
    }
    if (!data?.success) throw new Error("The offboarding service returned an unexpected response.");

    await loadOverview();
    await loadDirectory(directorySection, directoryPage);

    const storage = data.storage ?? {};
    const freed = Number(storage.avatar_bytes_freed ?? 0) + Number(storage.unused_draft_bytes_freed ?? 0);
    const warningText = Array.isArray(data.warnings) && data.warnings.length
      ? ` Warnings: ${data.warnings.join(" ")}`
      : "";
    const studentText = data.student_access_retained
      ? " Student access in other studios remains enabled."
      : data.login_disabled
        ? " Sign-in has been disabled."
        : " Teacher access was removed; sign-in disablement needs review.";
    setDirectoryStatus(
      `Teacher offboarded. ${Number(data.teacher_memberships_suspended ?? 0)} teacher membership(s) suspended; ${Number(storage.avatar_files_removed ?? 0) + Number(storage.unused_draft_files_removed ?? 0)} file(s) removed; ${formatBytes(freed)} freed.${studentText}${warningText}`
    );
  } catch (error) {
    setDirectoryStatus(error instanceof Error ? error.message : "Could not offboard this teacher.", true);
    button.disabled = false;
    button.textContent = retryOnly ? "Retry file cleanup" : "Offboard teacher";
  }
}

async function removeClassroomAccess(user, button) {
  const email = String(user.email ?? "").trim();
  if (!user.can_remove_access || !email) return;

  const membershipLines = (user.memberships ?? [])
    .filter((member) => ["active", "invited"].includes(String(member.status))
      && ["student", "teacher"].includes(String(member.role)))
    .map((member) => `• ${member.role} — ${member.studio_name}`);
  const summary = membershipLines.join("\n") || "Student/teacher memberships";
  const accepted = window.confirm(
    `Remove this account's Classroom access?\n\n${email}\n${summary}\n\nAll active/invited student and teacher memberships across studios will be suspended. Lessons, messages, packages and payment history will be preserved. The sign-in account itself will not be permanently deleted.`
  );
  if (!accepted) return;

  const typedEmail = window.prompt(
    `Type this account's email to confirm: ${email}`,
    ""
  );
  if (typedEmail === null || typedEmail.trim().toLocaleLowerCase() !== email.toLocaleLowerCase()) {
    setDirectoryStatus("Removal cancelled. Nothing was changed.");
    return;
  }

  button.disabled = true;
  button.textContent = "Removing…";
  setDirectoryStatus("Removing Classroom access…");
  try {
    const { data, error } = await supabase.functions.invoke("admin-remove-classroom-access", {
      body: { user_id: user.id, confirm_email: typedEmail.trim() },
    });
    if (error) {
      const status = error.context?.status;
      const fallback = status === 403
        ? "This account is protected and cannot be removed."
        : status === 409
          ? "Access could not be removed. Check ownership or current membership status."
          : "Could not remove Classroom access. Please try again.";
      throw new Error(await getFunctionErrorMessage(error, fallback));
    }
    if (!data?.success) throw new Error("The removal service returned an unexpected response.");
    setDirectoryStatus(
      `Access removed. ${Number(data.removed_memberships ?? 0)} membership(s) suspended; learning and payment history preserved.`
    );
    await loadOverview();
    await loadDirectory(directorySection, directoryPage);
  } catch (error) {
    setDirectoryStatus(error instanceof Error ? error.message : "Could not remove Classroom access.", true);
    button.disabled = false;
    button.textContent = "Remove access";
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
    cell.colSpan = section === "users" ? 7 : 7;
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
