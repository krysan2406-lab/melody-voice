import { escapeHtml as esc } from "./core/security.js";
import { readPages, readInBatches } from "./core/query-pages.js";
import { renderSharedOdometer } from "./shared-odometer.js?v=20261215-1";
import { supabase } from "./core/supabase-client.js";
import { calculatePackageTimeBalances, formatPackageTime } from "./core/package-time.js?v=20261219-package-time2";

const $ = (id) => document.getElementById(id);
const state = { studioId: null, userId: null, students: [], packages: [], balances: new Map(), reservations: new Map(), busy: false, editingPackageId: null };


const translatePackage = (source) => window.classroomTranslateText?.(source) || source;
const nameOf = (student) => student?.preferred_name?.trim() || student?.email?.split("@")[0] || translatePackage("Elev");
const remaining = (pkg) => state.balances.has(pkg.id) ? Number(state.balances.get(pkg.id)) : Number(pkg.total_ms || 0);
const subjectName = (subject) => translatePackage(subject === "piano" ? "Piano" : "Vokal");

function statusOf(pkg) {
  const left = remaining(pkg);
  if (pkg.status === "cancelled") return { label: translatePackage("AVSLUTTET"), tone: "complete" };
  if (left < 0) return { label: translatePackage("OVERTRUKKET TID"), tone: "warning" };
  if (pkg.status === "completed" || left === 0) return { label: translatePackage("FULLFØRT"), tone: "complete" };
  if (pkg.payment_status !== "paid") return { label: translatePackage("AVVENTER BETALING"), tone: "warning" };
  if (left <= Number(pkg.duration_minutes) * 60000) return { label: translatePackage("LITE TID IGJEN"), tone: "warning" };
  return { label: translatePackage("AKTIV · BETALT"), tone: pkg.subject === "piano" ? "piano" : "voice" };
}

function showFeedback(message, isError = false) {
  const node = $("packageFormFeedback");
  if (!node) return;
  node.textContent = message;
  node.dataset.error = isError ? "true" : "false";
}

function renderPackageOdometer(element, value) { renderSharedOdometer(element, value); }

const isActiveStudent = pkg => state.students.some(student => student.id === pkg.student_profile_id);
const isActivePaid = pkg => isActiveStudent(pkg) && pkg.status === "active" && pkg.payment_status === "paid" && remaining(pkg) !== 0;
const isCompleted = pkg => pkg.status === "completed" || (pkg.status !== "cancelled" && remaining(pkg) === 0);
let selectedPackageView = "all";
const packageViewTitles = {all:"Alle pakker",active:"Aktive pakker",remaining:"Pakker med gjenstående tid",ending:"Pakker med lite tid igjen",completed:"Fullførte pakker"};
function updateSummary() {
  const activePaid = state.packages.filter((pkg) =>
    isActivePaid(pkg)
  );
  renderPackageOdometer($("activePackageCount"), activePaid.length);
  renderPackageOdometer($("remainingLessonCount"), Math.floor(activePaid.reduce((sum, pkg) => sum + Math.max(0, remaining(pkg)), 0) / 60000));
  renderPackageOdometer($("renewalPackageCount"), activePaid.filter((pkg) => remaining(pkg) <= Number(pkg.duration_minutes) * 60000).length);
  renderPackageOdometer($("completedPackageCount"), state.packages.filter((pkg) =>
    isCompleted(pkg)
  ).length);
}

function renderFilters() {
  const studentFilter = $("packageStudentFilter");
  const currentStudent = studentFilter.value || "all";
  studentFilter.innerHTML = `<option value="all">${esc(translatePackage("Alle elever"))}</option>` + (state.historicalStudents || state.students).map((student) =>
    `<option value="${esc(student.id)}">${esc(nameOf(student))}</option>`
  ).join("");
  studentFilter.value = (state.historicalStudents || state.students).some((student) => student.id === currentStudent) ? currentStudent : "all";

  const modalStudent = $("packageStudentInput");
  const currentModalStudent = modalStudent.value;
  modalStudent.innerHTML = `<option value="">${esc(translatePackage("Velg elev…"))}</option>` + state.students.map((student) =>
    `<option value="${esc(student.id)}">${esc(nameOf(student))} · ${esc(student.email || "")}</option>`
  ).join("");
  if (state.students.some((student) => student.id === currentModalStudent)) {
    modalStudent.value = currentModalStudent;
  }
}

function packageCard(pkg, index) {
  const student = (state.historicalStudents || state.students).find((item) => item.id === pkg.student_profile_id);
  const name = nameOf(student);
  const left = remaining(pkg);
  const planned = state.reservations.get(pkg.id) || 0;
  const available = Math.max(0, left - planned);
  const used = Math.max(0, Number(pkg.total_ms) - left);
  const percent = Math.min(100, Math.round((used / Math.max(1, Number(pkg.total_ms))) * 100));
  const status = statusOf(pkg);
  const price = pkg.price_amount === null || pkg.price_amount === undefined
    ? translatePackage("Pris ikke registrert")
    : new Intl.NumberFormat(window.classroomLocale?.() || "nb-NO", { style: "currency", currency: pkg.currency || "NOK", maximumFractionDigits: 0 }).format(Number(pkg.price_amount));
  const purchasedDate = pkg.purchased_at
    ? new Intl.DateTimeFormat(window.classroomLocale?.() || "nb-NO", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Oslo" }).format(new Date(pkg.purchased_at))
    : translatePackage("Dato ikke registrert");
  const archived = !isActiveStudent(pkg);
  const canUse = !archived && status.tone !== "complete" && pkg.payment_status === "paid" && available >= 300000 && pkg.status === "active";
  return `<article class="package-card package-${esc(status.tone)}" style="--card-index:${index}">
    <div class="package-card-top">
      <span class="package-subject">${subjectName(pkg.subject)}</span>
      <span class="package-status ${esc(status.tone)}">${esc(status.label)}</span>
    </div>
    <div class="package-card-student">
      <span class="package-avatar">${esc(name.slice(0, 1).toLocaleUpperCase("no"))}</span>
      <div><h3>${esc(name)}</h3><p>${pkg.total_lessons} × ${pkg.duration_minutes} ${esc(translatePackage("min"))} · ${formatPackageTime(pkg.total_ms)} ${esc(translatePackage("totalt"))}</p><small>${archived ? esc(translatePackage("Arkivert")) : esc(student?.email || "")}</small></div>
    </div>
    <div class="package-progress-copy"><span>${esc(translatePackage("PAKKEFREMGANG"))}</span><strong>${formatPackageTime(used)} <i>/</i> ${formatPackageTime(pkg.total_ms)}</strong></div>
    <div class="package-progress-track"><i style="width:${percent}%"></i></div>
    <div class="package-balance"><span><strong>${esc(left < 0 ? `${translatePackage("Overtrukket")} ${formatPackageTime(-left)}` : `${formatPackageTime(left)} ${translatePackage("igjen")}`)}</strong>${planned ? ` · ${formatPackageTime(planned)} ${translatePackage("reservert")}` : ""}<small>${formatPackageTime(available)} ${esc(translatePackage("tilgjengelig for planlegging"))}</small></span><span>${esc(price)}</span></div>
    <div class="package-card-meta"><span>${esc(translatePackage("Kjøpt"))} ${esc(purchasedDate)}</span><span>${esc(translatePackage(pkg.payment_status === "paid" ? "Betalt" : "Ikke betalt"))}</span></div>
    <div class="package-card-actions">
      ${canUse
        ? `<a class="package-action-primary" href="./teacher-calendar.html?package=${encodeURIComponent(pkg.id)}">${esc(translatePackage("Planlegg undervisning"))} ↗</a>`
        : archived
          ? `<span class="package-action-complete">${esc(translatePackage("Arkivert"))}</span>`
          : pkg.status === "cancelled"
          ? `<span class="package-action-complete">${esc(translatePackage("Pakken er avsluttet"))}</span>`
          : status.tone === "complete"
            ? `<span class="package-action-complete">${esc(translatePackage("Pakken er fullført"))}</span>`
            : pkg.payment_status !== "paid"
              ? `<span class="package-action-complete">${esc(translatePackage("Registrer betaling før planlegging"))}</span>`
              : available === 0 && left > 0
                ? `<span class="package-action-complete">${esc(translatePackage("Alle gjenstående timer er planlagt"))}</span>`
                : `<span class="package-action-complete">${esc(translatePackage("Ingen timer tilgjengelig"))}</span>`}
      ${pkg.payment_status !== "paid" && pkg.status === "active"
        ? `<button type="button" class="package-action-secondary" data-mark-paid="${esc(pkg.id)}">${esc(translatePackage("Registrer betaling"))}</button>`
        : ""}
      ${pkg.status === "active"
        ? `<button type="button" class="package-action-secondary" data-edit-package="${esc(pkg.id)}">${esc(translatePackage("Rediger plan"))}</button>`
        : ""}
    </div>
  </article>`;
}

function render() {
  renderFilters();
  updateSummary();

  const viewTitle = $("packageViewTitle") || document.querySelector(".packages-toolbar h2");
  if (viewTitle) viewTitle.textContent = translatePackage(packageViewTitles[selectedPackageView]);
  document.querySelectorAll("[data-package-view]").forEach(card => card.setAttribute("aria-pressed", String(card.dataset.packageView === selectedPackageView)));
  const studentId = $("packageStudentFilter").value;
  const subject = $("packageSubjectFilter").value;
  const statusFilter = selectedPackageView === "remaining" ? "active" : selectedPackageView;
  const query = $("packageSearch").value.trim().toLocaleLowerCase("no");

  const filtered = state.packages.filter((pkg) => {
    const left = remaining(pkg);
    const stateInfo = statusOf(pkg);
    const student = (state.historicalStudents || state.students).find((item) => item.id === pkg.student_profile_id);
    const text = `${nameOf(student)} ${student?.email || ""} ${subjectName(pkg.subject)}`.toLocaleLowerCase("no");
    const statusMatches = statusFilter === "all" ||
      (statusFilter === "active" && isActivePaid(pkg)) ||
      (statusFilter === "ending" && isActivePaid(pkg) && left <= Number(pkg.duration_minutes) * 60000) ||
      (statusFilter === "completed" && isCompleted(pkg)) ||
      (statusFilter === "unpaid" && pkg.payment_status !== "paid");
    return (studentId === "all" || pkg.student_profile_id === studentId) &&
      (subject === "all" || pkg.subject === subject) && statusMatches && text.includes(query);
  }).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

  $("packagesGrid").innerHTML = filtered.map(packageCard).join("");
  $("packagesEmpty").hidden = filtered.length > 0;
  if (!filtered.length) {
    $("packagesEmpty").querySelector("h2").textContent = state.packages.length
      ? translatePackage("Ingen pakker funnet")
      : translatePackage("Ingen undervisningspakker ennå");
    $("packagesEmpty").querySelector("p").textContent = state.packages.length
      ? translatePackage("Prøv å endre filtrene.")
      : translatePackage("Opprett en pakke til en aktiv elev for å registrere timer og følge gjenstående saldo.");
  }

  const navCount = document.getElementById("teacherActiveNavCount");
  if (navCount) navCount.textContent = String(state.students.length);
}

function updateStudentPreview() {
  const student = state.students.find((item) => item.id === $("packageStudentInput").value);
  const host = $("packageSelectedStudent");
  if (!student) {
    host.innerHTML = `<span class="package-student-avatar">?</span><span><strong>${esc(translatePackage("Velg elev"))}</strong><small>${esc(translatePackage("Fag og varighet vises her"))}</small></span>`;
    return;
  }
  const name = nameOf(student);
  host.innerHTML = `<span class="package-student-avatar">${esc(name.slice(0,1).toLocaleUpperCase("no"))}</span><span><strong>${esc(name)}</strong><small>${esc(student.email || translatePackage("Aktiv elev"))}</small></span>`;
}

function openModal(studentId = "") {
  state.editingPackageId = null;
  $("packageForm").reset();
  $("packageModalTitle").textContent = "Opprett undervisningspakke";
  $("packageModalIntro").textContent = "Velg elev, fag, varighet og avtalt pakke. Gjenstående timer beregnes fra den faktiske timehistorikken.";
  $("packageEditNote").hidden = true;
  $("packagePaidInput").closest(".package-paid-toggle").hidden = false;
  $("packageStudentInput").disabled = false;
  $("packageDateInput").disabled = false;
  $("packageDateInput").required = true;
  $("savePackageButton").textContent = "Lagre pakke ↗";
  $("packagePaidInput").checked = true;
  $("packageTotalInput").value = "4";  $("packageDateInput").value = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Oslo" });
  renderFilters();
  $("packageStudentInput").value = studentId;
  updateStudentPreview();
  showFeedback("");
  $("packageModal").hidden = false;
  document.body.classList.add("modal-open");
  $("packageStudentInput").focus();
}

function editPackage(packageId) {
  const pkg = state.packages.find((item) => item.id === packageId);
  if (!pkg || pkg.status !== "active") return;
  openModal(pkg.student_profile_id);
  state.editingPackageId = pkg.id;
  $("packageModalTitle").textContent = "Rediger undervisningsplan";
  $("packageModalIntro").textContent = "Korriger fag, varighet eller antall timer. Endringene lagres i databasen og synkroniseres med elevens planlagte timer.";
  $("packageEditNote").hidden = false;
  $("packagePaidInput").closest(".package-paid-toggle").hidden = true;
  $("packageStudentInput").disabled = true;
  $("packageSubjectInput").value = pkg.subject;
  $("packageDurationInput").value = String(pkg.duration_minutes);
  $("packageTotalInput").value = String(pkg.total_lessons);
  $("packagePriceInput").value = pkg.price_amount ?? "";
  $("packageDateInput").value = pkg.purchased_at
    ? new Date(pkg.purchased_at).toLocaleDateString("en-CA", { timeZone: "Europe/Oslo" })
    : "";
  $("packageDateInput").disabled = pkg.payment_status !== "paid";
  $("packageDateInput").required = pkg.payment_status === "paid";
  $("savePackageButton").textContent = "Lagre endringer ↗";
  $("packageSubjectInput").focus();
}

function closeModal() {
  $("packageModal").hidden = true;
  document.body.classList.remove("modal-open");
}

function setBusy(value) {
  state.busy = value;
  $("savePackageButton").disabled = value;
}

async function loadData() {
  const { data: { session }, error: authError } = await supabase.auth.getSession();
  if (authError) throw authError;
  if (!session?.user) {
    location.replace("./account.html");
    return false;
  }
  state.userId = session.user.id;

  const { data: membership, error: membershipError } = await supabase
    .from("studio_members")
    .select("studio_id, role, status")
    .eq("user_id", session.user.id)
    .eq("status", "active")
    .in("role", ["owner", "teacher"]);
  if (membershipError) throw membershipError;
  if (!membership?.length) {
    location.replace("./account.html");
    return false;
  }
  state.studioId = membership[0].studio_id;

  const { data: studentMembers, error: studentsError } = await supabase
    .from("studio_members")
    .select("id")
    .eq("studio_id", state.studioId)
    .eq("role", "student")
    .eq("status", "active");
  if (studentsError) throw studentsError;
  const ids = (studentMembers || []).map((member) => member.id);

  if (ids.length) {
    const { data: students, error } = await supabase
      .from("student_profiles")
      .select("id, studio_member_id, preferred_name, email")
      .eq("studio_id", state.studioId)
      .in("studio_member_id", ids)
      .order("preferred_name", { ascending: true });
    if (error) throw error;
    state.students = students || [];
  } else {
    state.students = [];
  }

  state.historicalStudents = await readPages(() => supabase.from("student_profiles").select("id,preferred_name,email").eq("studio_id",state.studioId).order("id"));
  const packages = await readPages(() => supabase
    .from("lesson_packages")
    .select("id, student_profile_id, subject, duration_minutes, total_lessons, total_ms, payment_status, status, price_amount, currency, purchased_at, created_at")
    .eq("studio_id", state.studioId)
    .order("created_at", { ascending: false }).order("id"));
  state.packages = packages;

  const packageIds = state.packages.map((pkg) => pkg.id);
  const [ledger, plannedLessons] = await Promise.all([
    packageIds.length ? readInBatches(packageIds, batch => supabase
      .from("lesson_package_ledger")
      .select("package_id, entry_type, quantity_ms")
      .eq("studio_id", state.studioId).in("package_id", batch).order("id")) : [],
    packageIds.length ? readPages(() => supabase.from("lessons")
      .select("package_id, duration_minutes, status").eq("studio_id", state.studioId)
      .eq("status", "scheduled").in("package_id", packageIds).order("id")) : []
  ]);
  const packageTime = calculatePackageTimeBalances(packages, ledger, plannedLessons);
  state.balances = packageTime.balances;
  state.reservations = packageTime.reservations;

  const badge = document.querySelector(".preview-pill");
  if (badge) badge.innerHTML = "<i></i> LIVE-STUDIO";
  const footerLabel = document.querySelector(".sidebar-footer span:last-child");
  if (footerLabel) footerLabel.innerHTML = "TEACHER <b>·</b> LIVE";
  const footer = document.querySelector(".main-footer span:last-child");
  if (footer) footer.innerHTML = "TEACHER STUDIO <b>·</b> LIVE";
  document.body.dataset.packagesReady = "true";
  return true;
}

async function savePackage(event) {
  event.preventDefault();
  if (state.busy) return;
  const studentId = $("packageStudentInput").value;
  const subject = $("packageSubjectInput").value;
  const duration = Number($("packageDurationInput").value);
  const total = Number($("packageTotalInput").value);
  const purchaseDate = $("packageDateInput").value;
  const paid = $("packagePaidInput").checked;
  const priceText = $("packagePriceInput").value.trim();
  const price = priceText === "" ? null : Number(priceText);

  if (!state.students.some((student) => student.id === studentId)) {
    showFeedback("Velg en aktiv elev fra listen.", true);
    return;
  }
  if (!["voice", "piano"].includes(subject) || ![30,45,60].includes(duration) || !Number.isInteger(total) || total < 1 || total > 100) {
    showFeedback("Kontroller fag, varighet og antall timer (1–100).", true);
    return;
  }
  if ((!purchaseDate && !state.editingPackageId) || (price !== null && (!Number.isFinite(price) || price < 0))) {
    showFeedback("Kontroller kjøpsdato og avtalt pris.", true);
    return;
  }

  setBusy(true);
  try {
    const purchasedAt = purchaseDate ? new Date(`${purchaseDate}T12:00:00Z`).toISOString() : null;
    if (state.editingPackageId) {
      const { error } = await supabase.rpc("update_teacher_lesson_package", {
        p_package_id: state.editingPackageId,
        p_subject: subject,
        p_duration_minutes: duration,
        p_total_lessons: total,
        p_price_amount: price,
        p_purchased_at: purchasedAt
      });
      if (error) throw error;
    } else {
      const { error } = await supabase.from("lesson_packages").insert({
        studio_id: state.studioId,
        student_profile_id: studentId,
        subject,
        duration_minutes: duration,
        total_lessons: total,
        payment_status: paid ? "paid" : "unpaid",
        status: "active",
        price_amount: price,
        currency: "NOK",
        purchased_at: paid ? purchasedAt : null,
        created_by: state.userId
      });
      if (error) throw error;
    }
    closeModal();
    await loadData();
    render();
  } catch (error) {
    const message = String(error?.message || "");
    const friendly = message.includes("PACKAGE_TOTAL_BELOW_USED_AND_RESERVED_BALANCE")
      ? "Antall timer kan ikke være lavere enn allerede gjennomførte og planlagte timer."
      : error?.code === "23P01" || message.includes("exclusion constraint")
        ? "Den nye varigheten overlapper med en annen time. Flytt eller juster timene først."
        : message.includes("PACKAGE_HAS_LESSONS_OWNED_BY_ANOTHER_TEACHER")
          ? "Noen planlagte timer tilhører en annen lærer og kan ikke endres her."
          : error.message || "Kunne ikke lagre pakken.";
    showFeedback(friendly, true);
  } finally {
    setBusy(false);
  }
}

async function markPaid(packageId, button) {
  if (button) button.disabled = true;
  try {
    const { error } = await supabase.from("lesson_packages")
      .update({ payment_status: "paid", purchased_at: new Date().toISOString() })
      .eq("id", packageId)
      .eq("studio_id", state.studioId)
      .eq("status", "active");
    if (error) throw error;
    await loadData();
    render();
  } catch (error) {
    alert(error.message || "Kunne ikke registrere betalingen.");
    if (button) button.disabled = false;
  }
}

function bind() {
  document.querySelectorAll("[data-package-view]").forEach(card => card.addEventListener("click", () => {
    const mode = card.dataset.packageView;
    selectedPackageView = selectedPackageView === mode ? "all" : mode;
    const search = $("packageSearch");
    if (search) search.value = "";
    render();
    ($("packageViewTitle") || $("packagesGrid"))?.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",block:"nearest"});
  }));
  $("openPackageCreate").addEventListener("click", () => openModal());
  $("packageModal").querySelectorAll("[data-close-package]").forEach((button) => button.addEventListener("click", closeModal));
  $("packageForm").addEventListener("submit", savePackage);
  $("packageStudentInput").addEventListener("change", updateStudentPreview);
  ["packageStudentFilter","packageSubjectFilter","packageStatusFilter"].forEach((id) => $(id).addEventListener("change", render));
  $("packageSearch").addEventListener("input", render);
  $("packagesGrid").addEventListener("click", (event) => {
    const edit = event.target.closest("[data-edit-package]");
    if (edit) {
      editPackage(edit.dataset.editPackage);
      return;
    }
    const payment = event.target.closest("[data-mark-paid]");
    if (payment) markPaid(payment.dataset.markPaid, payment);
  });
  const sidebar = document.getElementById("teacherSidebar");
  const menu = document.getElementById("teacherMobileMenu");
  menu?.addEventListener("click", () => {
    const open = sidebar.classList.toggle("is-open");
    menu.setAttribute("aria-expanded", String(open));
  });
  document.querySelectorAll("[data-teacher-nav]").forEach((link) => link.addEventListener("click", () => {
    sidebar.classList.remove("is-open");
    menu?.setAttribute("aria-expanded", "false");
  }));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !$("packageModal").hidden) closeModal();
  });
}

async function init() {
  try {
    const ready = await loadData();
    if (!ready) return;
    bind();
  } catch (error) {
    console.error("Teacher package data could not load", { message: error?.message || "Unknown error" });
    $("packagesGrid").innerHTML = '<p class="packages-error">Kunne ikke hente pakker fra Supabase. Oppdater siden eller prøv igjen.</p>';
    document.body.dataset.packagesReady = "true";
    return;
  }
  window.addEventListener("classroom-language-change",render);
  try { render(); } catch (error) {
    console.error("Package rendering failed", error);
    $("packagesGrid").innerHTML = '<p class="packages-error">Kunne ikke vise pakker. Oppdater siden og prøv igjen.</p>';
  }
}

init();
