import { supabase } from "./core/supabase-client.js";
import { readPages } from "./core/query-pages.js";
import { escapeHtml as esc } from "./core/security.js";

const TERMS_VERSION = "draft-2026-12-18-v1";
const $ = id => document.getElementById(id);
const state = {
  studioId: null, userId: null, students: [], records: [],
  period: "month", student: "all", query: "", busy: false, accepted: false
};

const METHODS = Object.freeze({
  unspecified: "Ikke spesifisert",
  bank_transfer: "Bankoverføring",
  vipps: "Vipps",
  cash: "Kontant",
  card_other: "Kort / annen betalingstjeneste",
  other: "Annet"
});

const nameOf = student =>
  student?.preferred_name?.trim() || student?.email?.split("@")[0] || "Elev";

function osloDate() {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Oslo", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function startDate(period = state.period) {
  if (period === "all") return null;
  const today = osloDate();
  const date = new Date(`${today}T12:00:00`);
  if (period === "month") date.setMonth(date.getMonth() - 1);
  else if (period === "quarter") date.setMonth(date.getMonth() - 3);
  else if (period === "year") date.setMonth(date.getMonth() - 12);
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Oslo", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function money(value, currency) {
  try {
    return new Intl.NumberFormat(window.classroomLocale?.() || "nb-NO", {
      style: "currency", currency, maximumFractionDigits: 2
    }).format(Number(value) || 0);
  } catch {
    return `${Number(value).toFixed(2)} ${currency}`;
  }
}

function dateLabel(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(window.classroomLocale?.() || "nb-NO", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Oslo"
  }).format(new Date(`${value}T12:00:00`));
}

function showError(message = "") {
  const element = $("paymentLogError");
  element.hidden = !message;
  element.textContent = message;
}

function showFeedback(message = "", error = false) {
  const element = $("paymentRecordFeedback");
  element.hidden = !message;
  element.textContent = message;
  element.dataset.error = String(error);
}

function closeRecordModal() {
  $("paymentRecordModal").hidden = true;
  document.body.classList.remove("modal-open");
  showFeedback();
}

function openRecordModal(record = null) {
  $("paymentRecordForm").reset();
  $("paymentRecordId").value = record?.id || "";
  $("paymentRecordModalTitle").textContent = record ? "Rediger registrering" : "Registrer mottatt betaling";
  $("paymentRecordStudent").disabled = Boolean(record);
  $("paymentRecordStudent").value = record?.student_profile_id || "";
  $("paymentRecordAmount").value = record?.amount ?? "";
  $("paymentRecordCurrency").value = record?.currency || "NOK";
  $("paymentRecordDate").value = record?.received_on || osloDate();
  $("paymentRecordMethod").value = record?.payment_method || "unspecified";
  $("paymentRecordNote").value = record?.note || "";
  $("savePaymentRecord").textContent = record ? "Lagre endringer" : "Lagre registrering";
  $("paymentRecordModal").hidden = false;
  document.body.classList.add("modal-open");
  $("paymentRecordStudent").focus();
}

function visibleRecords() {
  const from = startDate();
  const query = state.query.trim().toLocaleLowerCase("no");
  return state.records.filter(record => {
    if (state.student !== "all" && record.student_profile_id !== state.student) return false;
    if (from && record.received_on < from) return false;
    const student = state.students.find(item => item.id === record.student_profile_id);
    const text = `${nameOf(student)} ${student?.email || ""} ${record.note || ""}`.toLocaleLowerCase("no");
    return !query || text.includes(query);
  }).sort((a, b) =>
    String(b.received_on).localeCompare(String(a.received_on)) ||
    String(b.created_at).localeCompare(String(a.created_at))
  );
}

function renderSummary(records) {
  const active = records.filter(record => !record.voided_at);
  const totals = new Map();
  for (const record of active) {
    totals.set(record.currency, (totals.get(record.currency) || 0) + Number(record.amount));
  }
  const amountMarkup = totals.size
    ? [...totals.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, total]) =>
        `<span class="payment-summary-total">${esc(money(total, currency))}</span>`
      ).join("")
    : '<strong class="payment-summary-zero">0</strong>';

  $("paymentLogSummary").innerHTML = `
    <article class="payment-summary-card">
      <span>REGISTRERTE BELØP</span>
      <div class="payment-summary-totals">${amountMarkup}</div>
      <small>Kun aktive registreringer, gruppert per valuta</small>
    </article>
    <article class="payment-summary-card">
      <span>ANTALL REGISTRERINGER</span>
      <strong>${active.length}</strong>
      <small>Registrert av deg · ikke verifisert av Melody Voice</small>
    </article>`;
}

function renderRows() {
  const records = visibleRecords();
  renderSummary(records);
  $("paymentLogRows").innerHTML = records.map(record => {
    const student = state.students.find(item => item.id === record.student_profile_id);
    const voided = Boolean(record.voided_at);
    const actions = voided
      ? '<span class="payment-log-action-muted">Ingen handlinger</span>'
      : `<button type="button" class="payment-log-row-action" data-edit-payment="${esc(record.id)}">Rediger</button>
         <button type="button" class="payment-log-row-action is-danger" data-void-payment="${esc(record.id)}">Annuller</button>`;
    return `<tr class="${voided ? "is-voided" : ""}">
      <td>${esc(dateLabel(record.received_on))}</td>
      <td><strong>${esc(nameOf(student))}</strong></td>
      <td>${esc(METHODS[record.payment_method] || METHODS.unspecified)}</td>
      <td class="payment-log-note">${esc(record.note || "—")}</td>
      <td class="payment-log-amount">${esc(money(record.amount, record.currency))}</td>
      <td><span class="payment-log-state ${voided ? "is-voided" : ""}">${voided ? "Annullert" : "Registrert av deg"}</span></td>
      <td class="payment-log-actions">${actions}</td>
    </tr>`;
  }).join("");
  $("paymentLogEmpty").hidden = records.length > 0;
  $("paymentLogTableTitle").textContent = "Betalingshistorikk";
}

function renderStudentOptions() {
  const options = state.students.map(student =>
    `<option value="${esc(student.id)}">${esc(nameOf(student))}${student.archived ? " · Arkivert" : ""}</option>`
  ).join("");
  const filter = $("paymentLogStudentFilter");
  const filterValue = filter.value || "all";
  filter.innerHTML = '<option value="all">Alle elever</option>' + options;
  filter.value = state.students.some(student => student.id === filterValue) ? filterValue : "all";
  const modal = $("paymentRecordStudent");
  const modalValue = modal.value;
  modal.innerHTML = '<option value="">Velg elev</option>' + options;
  modal.value = state.students.some(student => student.id === modalValue) ? modalValue : "";
}

async function loadContext() {
  const { data: { session }, error: authError } = await supabase.auth.getSession();
  if (authError) throw authError;
  if (!session?.user) {
    location.replace("./account.html");
    return false;
  }
  state.userId = session.user.id;

  const { data: memberships, error: membershipError } = await supabase
    .from("studio_members")
    .select("studio_id, role, status")
    .eq("user_id", state.userId)
    .eq("status", "active")
    .in("role", ["owner", "teacher"]);
  if (membershipError) throw membershipError;
  if (!memberships?.length) {
    location.replace("./account.html");
    return false;
  }
  state.studioId = memberships[0].studio_id;

  return true;
}

async function loadStudents() {
  const [members, profiles] = await Promise.all([
    readPages(() => supabase.from("studio_members")
      .select("id, status, archived_at")
      .eq("studio_id", state.studioId)
      .eq("role", "student")
      .order("id")),
    readPages(() => supabase.from("student_profiles")
      .select("id, studio_member_id, preferred_name, email")
      .eq("studio_id", state.studioId)
      .order("id"))
  ]);
  const memberMap = new Map(members.map(member => [member.id, member]));
  state.students = profiles.map(profile => ({
    ...profile,
    archived: memberMap.get(profile.studio_member_id)?.status !== "active"
  })).sort((a, b) => nameOf(a).localeCompare(nameOf(b), "nb-NO"));
  renderStudentOptions();
}

async function checkTermsAcceptance() {
  const { data, error } = await supabase
    .from("teacher_payment_log_acceptances")
    .select("id")
    .eq("studio_id", state.studioId)
    .eq("user_id", state.userId)
    .eq("feature_key", "teacher_payment_log")
    .eq("terms_version", TERMS_VERSION)
    .limit(1);
  if (error) throw error;
  state.accepted = Boolean(data?.length);
  if (!state.accepted) {
    $("paymentTermsModal").hidden = false;
    document.body.classList.add("modal-open");
  }
}

async function loadRecords() {
  state.records = await readPages(() => supabase
    .from("teacher_payment_records")
    .select("id, student_profile_id, amount, currency, received_on, payment_method, note, recorded_by, created_at, updated_at, voided_at, void_reason")
    .eq("studio_id", state.studioId)
    .order("received_on", { ascending: false })
    .order("created_at", { ascending: false }));
  renderRows();
  document.body.dataset.paymentLogReady = "true";
  showError();
}

async function acceptTerms() {
  if (!$("paymentTermsCheck").checked || state.busy) return;
  state.busy = true;
  $("acceptPaymentTerms").disabled = true;
  $("paymentTermsFeedback").hidden = true;
  try {
    const { error } = await supabase.from("teacher_payment_log_acceptances").insert({
      studio_id: state.studioId,
      user_id: state.userId,
      feature_key: "teacher_payment_log",
      terms_version: TERMS_VERSION
    });
    if (error && error.code !== "23505") throw error;
    state.accepted = true;
    $("paymentTermsModal").hidden = true;
    document.body.classList.remove("modal-open");
    await loadStudents();
    await loadRecords();
  } catch (error) {
    $("paymentTermsFeedback").textContent = error?.message || "Kunne ikke lagre bekreftelsen. Prøv igjen.";
    $("paymentTermsFeedback").hidden = false;
    $("acceptPaymentTerms").disabled = !$("paymentTermsCheck").checked;
  } finally {
    state.busy = false;
  }
}

async function saveRecord(event) {
  event.preventDefault();
  if (state.busy || !state.accepted) return;
  const recordId = $("paymentRecordId").value;
  const studentId = $("paymentRecordStudent").value;
  const amount = Number($("paymentRecordAmount").value);
  const currency = $("paymentRecordCurrency").value;
  const receivedOn = $("paymentRecordDate").value;
  const method = $("paymentRecordMethod").value;
  const note = $("paymentRecordNote").value.trim();

  if (!state.students.some(student => student.id === studentId)) {
    showFeedback("Velg en elev fra studioet ditt.", true);
    return;
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 999999999) {
    showFeedback("Beløpet må være større enn null.", true);
    return;
  }
  if (!/^[A-Z]{3}$/.test(currency) || !receivedOn ||
      !Object.prototype.hasOwnProperty.call(METHODS, method) || note.length > 500) {
    showFeedback("Kontroller valuta, dato, betalingsmåte og notat.", true);
    return;
  }

  state.busy = true;
  $("savePaymentRecord").disabled = true;
  try {
    const values = {
      student_profile_id: studentId,
      amount,
      currency,
      received_on: receivedOn,
      payment_method: method,
      note: note || null,
      updated_by: state.userId
    };
    const request = recordId
      ? supabase.from("teacher_payment_records").update(values)
          .eq("id", recordId).eq("studio_id", state.studioId).is("voided_at", null)
      : supabase.from("teacher_payment_records").insert({
          ...values, studio_id: state.studioId, recorded_by: state.userId
        });
    const { error } = await request;
    if (error) throw error;
    closeRecordModal();
    await loadRecords();
  } catch (error) {
    showFeedback(error?.message || "Kunne ikke lagre registreringen.", true);
  } finally {
    state.busy = false;
    $("savePaymentRecord").disabled = false;
  }
}

async function voidRecord(id) {
  const record = state.records.find(item => item.id === id);
  if (!record || record.voided_at) return;
  const promptText = window.classroomTranslateText?.("Hvorfor skal registreringen annulleres? Skriv en kort begrunnelse.") || "Hvorfor skal registreringen annulleres? Skriv en kort begrunnelse.";
  const reason = window.prompt(promptText);
  if (reason === null) return;
  if (!reason.trim() || reason.trim().length > 500) {
    window.alert(window.classroomTranslateText?.("Skriv en kort begrunnelse på opptil 500 tegn.") || "Skriv en kort begrunnelse på opptil 500 tegn.");
    return;
  }
  try {
    const { error } = await supabase.from("teacher_payment_records")
      .update({
        voided_at: new Date().toISOString(),
        void_reason: reason.trim(),
        updated_by: state.userId
      })
      .eq("id", id).eq("studio_id", state.studioId).is("voided_at", null);
    if (error) throw error;
    await loadRecords();
  } catch (error) {
    window.alert(error?.message || window.classroomTranslateText?.("Kunne ikke annullere registreringen.") || "Kunne ikke annullere registreringen.");
  }
}

function bind() {
  $("openPaymentRecord").addEventListener("click", () => openRecordModal());
  $("paymentRecordForm").addEventListener("submit", saveRecord);
  $("paymentRecordModal").querySelectorAll("[data-close-payment-record]")
    .forEach(button => button.addEventListener("click", closeRecordModal));
  $("paymentLogRows").addEventListener("click", event => {
    const edit = event.target.closest("[data-edit-payment]");
    if (edit) {
      const record = state.records.find(item => item.id === edit.dataset.editPayment);
      if (record && !record.voided_at) openRecordModal(record);
      return;
    }
    const voidButton = event.target.closest("[data-void-payment]");
    if (voidButton) voidRecord(voidButton.dataset.voidPayment);
  });
  $("paymentLogSearch").addEventListener("input", event => {
    state.query = event.target.value;
    renderRows();
  });
  $("paymentLogStudentFilter").addEventListener("change", event => {
    state.student = event.target.value;
    renderRows();
  });
  $("paymentLogPeriodFilter").addEventListener("change", event => {
    state.period = event.target.value;
    renderRows();
  });
  $("paymentTermsCheck").addEventListener("change", event => {
    $("acceptPaymentTerms").disabled = !event.target.checked;
  });
  $("acceptPaymentTerms").addEventListener("click", acceptTerms);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !$("paymentRecordModal").hidden) closeRecordModal();
  });
  window.addEventListener("classroom-language-change", () => {
    if (state.accepted) {
      renderStudentOptions();
      renderRows();
    }
  });
}

async function init() {
  try {
    const ready = await loadContext();
    if (!ready) return;
    bind();
    await checkTermsAcceptance();
    if (state.accepted) {
      await loadStudents();
      await loadRecords();
    } else {
      document.body.dataset.paymentLogReady = "true";
    }
  } catch (error) {
    console.error("Teacher payment log could not load", {
      message: error?.message || "Unknown error"
    });
    document.body.dataset.paymentLogReady = "true";
    showError("Kunne ikke laste betalingsoversikten. Kontroller tilgangen din og prøv igjen.");
  }
}

init();
