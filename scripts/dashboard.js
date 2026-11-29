// ===== Dashboard page =====
// Lists every report (sample reports + reports sent from this browser), lets staff search, filter, sort,
// and change a status. Changes are saved in this browser's localStorage, so the Track page shows them too.

// ----- Status information (same names as track.js) -----
const STATUS_LABELS = {
  "submitted": "Submitted",
  "under-review": "Under review",
  "needs-info": "Needs more information",
  "in-progress": "In progress",
  "resolved": "Resolved",
  "rejected": "Rejected",
  "duplicate": "Duplicate"
};
// Position on the 4-step progress bar. Special statuses stop at step 2, like the Track page timeline.
const PROGRESS_STEP = { "submitted": 1, "under-review": 2, "needs-info": 2, "in-progress": 3, "resolved": 4, "rejected": 2, "duplicate": 2 };
// Which statuses need a message for the reporter.
const NOTE_REQUIRED = ["needs-info", "rejected", "duplicate"];
// Style class for each status. The class adds a symbol (✓ ! ✕), not only a color.
const TONES = { "resolved": "is-verdict", "needs-info": "is-warn", "duplicate": "is-warn", "rejected": "is-bad" };
// "Needs attention first" sort order.
const SORT_ORDER = ["submitted", "needs-info", "under-review", "in-progress", "duplicate", "rejected", "resolved"];

const reportsStorageKey = "homelinkReports";

// ----- Page elements -----
const rowsBody = document.querySelector("#report-rows");
const summaryList = document.querySelector("#summary-list");
const dashMessage = document.querySelector("#dash-message");
const resultCount = document.querySelector("#result-count");
const emptyMessage = document.querySelector("#empty-message");
const filterForm = document.querySelector("#filter-form");
const filterSearch = document.querySelector("#filter-search");
const filterStatus = document.querySelector("#filter-status");
const filterCategory = document.querySelector("#filter-category");
const sortBy = document.querySelector("#sort-by");
const dialog = document.querySelector("#review-dialog");
const statusForm = document.querySelector("#status-form");
const newStatus = document.querySelector("#new-status");
const statusNote = document.querySelector("#status-note");
const noteError = document.querySelector("#note-error");
const dialogMessage = document.querySelector("#dialog-message");
const previewBox = document.querySelector("#notification-preview");
const previewText = document.querySelector("#preview-text");

let reports = [];
let openReportNumber = "";

// ----- Small helpers -----
const formatDate = (value, withTime = false) => {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "Not provided";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", ...(withTime ? { timeStyle: "short" } : {}) }).format(date);
};

const readSaved = () => {
  try {
    return JSON.parse(localStorage.getItem(reportsStorageKey) || "{}");
  } catch {
    return {};
  }
};

const showMessage = (element, text, isError = false) => {
  element.textContent = text;
  element.classList.toggle("is-error", isError);
  element.hidden = false;
};

const statusPill = (status) => {
  const pill = document.createElement("span");
  pill.className = `pill ${TONES[status] || ""}`.trim();
  pill.textContent = STATUS_LABELS[status] || status;
  return pill;
};

// ----- Load: sample reports from data/reports.json, then reports saved in this browser on top -----
async function loadReports() {
  let samples = {};
  try {
    const response = await fetch("data/reports.json");
    if (!response.ok) throw new Error("not ok");
    samples = await response.json();
  } catch {
    showMessage(dashMessage, "The sample reports could not be loaded. Open this site through Live Server or GitHub Pages, not by double-clicking the file.", true);
  }
  // Saved reports win over samples with the same number. That is how a changed status is remembered.
  const merged = { ...samples, ...readSaved() };
  reports = Object.values(merged).filter((r) => r && r.reportNumber && STATUS_LABELS[r.status]);
}

// ----- Summary: one box per status -----
function renderSummary() {
  summaryList.replaceChildren();
  const boxes = [["Total", reports.length], ...Object.entries(STATUS_LABELS).map(([key, label]) => [label, reports.filter((r) => r.status === key).length])];
  boxes.forEach(([label, count]) => {
    const item = document.createElement("li");
    const number = document.createElement("strong");
    const name = document.createElement("span");
    number.textContent = count;
    name.textContent = label;
    item.append(number, name);
    summaryList.append(item);
  });
}

// ----- Table: built with textContent, so report text is never run as HTML -----
function visibleReports() {
  const search = filterSearch.value.trim().toLowerCase();
  const list = reports.filter((r) => {
    if (filterStatus.value && r.status !== filterStatus.value) return false;
    if (filterCategory.value && r.category !== filterCategory.value) return false;
    return !search || [r.reportNumber, r.category, r.detail, r.area, r.location, r.description].join(" ").toLowerCase().includes(search);
  });
  const byDate = (a, b) => Date.parse(b.submittedAt) - Date.parse(a.submittedAt);
  if (sortBy.value === "oldest") list.sort((a, b) => byDate(b, a));
  else if (sortBy.value === "status") list.sort((a, b) => SORT_ORDER.indexOf(a.status) - SORT_ORDER.indexOf(b.status) || byDate(a, b));
  else if (sortBy.value === "category") list.sort((a, b) => a.category.localeCompare(b.category) || byDate(a, b));
  else list.sort(byDate);
  return list;
}

function renderRows() {
  const list = visibleReports();
  rowsBody.replaceChildren();
  emptyMessage.hidden = list.length > 0;
  resultCount.textContent = `Showing ${list.length} of ${reports.length} reports.`;

  list.forEach((report) => {
    const row = document.createElement("tr");
    const cell = (label, className = "") => {
      const td = document.createElement("td");
      td.dataset.label = label;
      if (className) td.className = className;
      row.append(td);
      return td;
    };

    const reference = cell("Reference");
    reference.textContent = report.reportNumber;
    if (report.isDemo) {
      const tag = document.createElement("span");
      tag.className = "sample-tag";
      tag.textContent = "(sample)";
      reference.append(tag);
    }
    cell("Category").textContent = report.detail ? `${report.category}: ${report.detail}` : report.category;
    cell("Location").textContent = [report.area, report.location].filter(Boolean).join(", ");
    cell("Submitted").textContent = formatDate(report.submittedAt);
    cell("Status").append(statusPill(report.status));

    // Progress: a <progress> bar plus a text label ("Step 2 of 4").
    const progressCell = cell("Progress", "progress-cell");
    const step = PROGRESS_STEP[report.status];
    const bar = document.createElement("progress");
    bar.max = 4;
    bar.value = step;
    bar.setAttribute("aria-label", `Progress for ${report.reportNumber}: step ${step} of 4`);
    const label = document.createElement("small");
    label.textContent = `Step ${step} of 4`;
    progressCell.append(bar, label);

    // Actions: open the public tracking page, or update the status.
    const actions = cell("Actions", "actions-cell");
    const view = document.createElement("a");
    view.className = "btn btn-outline-dark btn-sm";
    view.href = `track.html?report=${encodeURIComponent(report.reportNumber)}`;
    view.textContent = "View";
    view.setAttribute("aria-label", `View ${report.reportNumber} on the tracking page`);
    const update = document.createElement("button");
    update.type = "button";
    update.className = "btn btn-forest btn-sm";
    update.textContent = "Update status";
    update.setAttribute("aria-label", `Update status of ${report.reportNumber}`);
    update.dataset.reference = report.reportNumber;
    update.addEventListener("click", () => openReport(report.reportNumber));
    actions.append(view, update);

    rowsBody.append(row);
  });
}

function refreshList() {
  renderSummary();
  renderRows();
}

// ----- Update dialog -----
function renderDetails(report) {
  const details = document.querySelector("#review-details");
  details.replaceChildren();
  // Reporter name and phone number are NOT shown here on purpose (see the privacy policy).
  const rows = [
    ["Status", null],
    ["Category", report.detail ? `${report.category}: ${report.detail}` : report.category],
    ["Location", [report.area, report.location].filter(Boolean).join(", ")],
    ["Date observed", formatDate(report.observedAt, true)],
    ["Submitted", formatDate(report.submittedAt, true)],
    ["Description", report.description],
    ["Affected", report.affected ? String(report.affected) : "Not given"],
    ["Updates by", (report.contactMethod || "Text message") + (report.needsInterpreter ? " (needs a sign language interpreter or written help for visits)" : "")]
  ];
  rows.forEach(([label, value]) => {
    const dt = document.createElement("dt");
    const dd = document.createElement("dd");
    dt.textContent = label;
    if (value === null) dd.append(statusPill(report.status));
    else dd.textContent = value;
    details.append(dt, dd);
  });
}

function renderHistory(report) {
  const list = document.querySelector("#history-list");
  list.replaceChildren();
  // Newest change first, then the original submission.
  const entries = [...(report.history || [])].reverse().map((h) => ({
    title: `${STATUS_LABELS[h.from] || h.from} to ${STATUS_LABELS[h.to] || h.to}`,
    detail: `${formatDate(h.at, true)}${h.note ? `: ${h.note}` : ""}`
  }));
  entries.push({ title: "Submitted", detail: formatDate(report.submittedAt, true) });
  entries.forEach((entry) => {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    const detail = document.createElement("small");
    title.textContent = entry.title;
    detail.textContent = entry.detail;
    item.append(title, detail);
    list.append(item);
  });
}

function setNoteError(message) {
  noteError.textContent = message;
  noteError.style.display = message ? "block" : "";
  statusNote.setAttribute("aria-invalid", message ? "true" : "false");
  statusNote.classList.toggle("is-invalid", Boolean(message));
}

function fillDialog(report) {
  openReportNumber = report.reportNumber;
  document.querySelector("#review-title").textContent = `Update ${report.reportNumber}`;
  renderDetails(report);
  renderHistory(report);
  newStatus.value = report.status;
  statusNote.value = report.note || "";
  setNoteError("");
  dialogMessage.hidden = true;
  previewBox.hidden = true;
}

function openReport(number) {
  dashMessage.hidden = true;
  const report = reports.find((r) => r.reportNumber === number);
  if (!report) return;
  fillDialog(report);
  dialog.showModal();
  // When the dialog closes, put focus back on that report's button. The table may have been redrawn
  // after saving, so the button is looked up again instead of remembering the old one.
  dialog.addEventListener("close", () => {
    const button = [...rowsBody.querySelectorAll("button[data-reference]")].find((b) => b.dataset.reference === number);
    (button || filterSearch).focus();
  }, { once: true });
}

document.querySelector("#close-dialog").addEventListener("click", () => dialog.close());
statusNote.addEventListener("input", () => setNoteError(""));
newStatus.addEventListener("change", () => setNoteError(""));

// The message a real system would send to the reporter.
function notificationFor(report) {
  const label = STATUS_LABELS[report.status];
  const extra = report.note && NOTE_REQUIRED.concat("resolved").includes(report.status) ? ` ${report.note}` : "";
  const text = `HomeLink: your report ${report.reportNumber} is now "${label}".${extra}`;
  const method = report.contactMethod || "Text message";
  if (method === "Visit the HOA office") return `${text} (The reporter asked for in-person updates, so staff would leave a written note at the HOA office.)`;
  return `${text} (Would be sent by ${method.toLowerCase()}.)`;
}

statusForm.addEventListener("submit", (event) => {
  event.preventDefault();
  dialogMessage.hidden = true;

  // Same rule as the form on the Track and Report pages: a visible message next to the field, and focus on it.
  if (NOTE_REQUIRED.includes(newStatus.value) && statusNote.value.trim().length < 5) {
    setNoteError("Write a short message for the reporter (at least 5 characters).");
    statusNote.focus();
    return;
  }
  setNoteError("");

  const current = reports.find((r) => r.reportNumber === openReportNumber);
  const status = newStatus.value;
  const note = statusNote.value.trim();
  if (status === current.status && note === (current.note || "")) {
    showMessage(dialogMessage, "Nothing was changed.", true);
    return;
  }

  // Save the whole report in localStorage. track.js looks there first, so the Track page shows the change.
  const updated = {
    ...current,
    status,
    note,
    updatedAt: new Date().toISOString(),
    history: [...(current.history || []), { from: current.status, to: status, note, at: new Date().toISOString() }]
  };
  try {
    const saved = readSaved();
    saved[updated.reportNumber] = updated;
    localStorage.setItem(reportsStorageKey, JSON.stringify(saved));
  } catch {
    showMessage(dialogMessage, "This browser could not save the change.", true);
    return;
  }

  reports = reports.map((r) => (r.reportNumber === updated.reportNumber ? updated : r));
  refreshList();
  fillDialog(updated);
  showMessage(dialogMessage, `Saved. The Track page now shows "${STATUS_LABELS[status]}".`);
  previewText.textContent = notificationFor(updated);
  previewBox.hidden = false;
});

// ----- Filters: update the table as soon as anything changes -----
[filterSearch, filterStatus, filterCategory, sortBy].forEach((control) => control.addEventListener("input", renderRows));
filterForm.addEventListener("submit", (event) => event.preventDefault());
// "Clear filters" resets the controls first, then the table is redrawn.
filterForm.addEventListener("reset", () => setTimeout(renderRows, 0));

// ----- Reset demo: remove saved copies of SAMPLE reports only (reports you submitted are kept) -----
document.querySelector("#reset-demo").addEventListener("click", async () => {
  const saved = readSaved();
  Object.keys(saved).forEach((key) => {
    if (saved[key] && saved[key].isDemo) delete saved[key];
  });
  try {
    localStorage.setItem(reportsStorageKey, JSON.stringify(saved));
  } catch {
    showMessage(dashMessage, "This browser could not save the reset.", true);
    return;
  }
  await loadReports();
  refreshList();
  showMessage(dashMessage, "Sample reports are back to their original statuses.");
});

// ----- Start -----
(async () => {
  await loadReports();
  refreshList();
})();
