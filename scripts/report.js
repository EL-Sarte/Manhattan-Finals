// ===== Report page =====
// Fills in the problem types, checks every field, blocks basic spam, and saves the report in this browser.

// ----- Page elements -----
const reportForm = document.querySelector("#report-form");
const nameInput = document.querySelector("#reporter-name");
const categorySelect = document.querySelector("#report-category");
const detailSelect = document.querySelector("#report-detail");
const descriptionInput = document.querySelector("#incident-description");
const wordCount = document.querySelector("#word-count");
const observedInput = document.querySelector("#date-observed");
const affectedInput = document.querySelector("#affected-count");
const locationInput = document.querySelector("#location-text");
const contactInput = document.querySelector("#contact-number");
const emailInput = document.querySelector("#email-address");
const methodSelect = document.querySelector("#contact-method");
const photoInput = document.querySelector("#report-photo");
const honeypotInput = document.querySelector("#website-url");
const reportFormStatus = document.querySelector("#report-form-status");

// ----- Rules (change numbers here) -----
const reportsStorageKey = "homelinkReports";
const lastSubmitKey = "homelinkLastSubmit";
const maxPhotoSize = 5 * 1024 * 1024; // 5 MB
const maxWords = 500;
const minDescriptionLength = 20; // characters
const cooldownSeconds = 30; // wait between two reports
const minSecondsOnPage = 3; // a person cannot fill this form in under 3 seconds
const pageOpenedAt = Date.now();

// Each category has its own list of problem types.
const problemTypes = {
  "Maintenance": ["Plumbing or water leak", "Electrical hazard", "Broken light", "Damaged door or gate", "Elevator", "Other maintenance"],
  "Pests": ["Rats", "Cockroaches", "Termites", "Stray animals", "Other pests"],
  "Documentation": ["Permit or clearance", "Access card or sticker", "Billing or records", "Other document"],
  "Community members": ["Noise", "Parking violation", "Disturbance", "Other concern"]
};

categorySelect.addEventListener("change", () => {
  const types = problemTypes[categorySelect.value] || [];
  detailSelect.replaceChildren();
  detailSelect.append(new Option(types.length ? "Choose one" : "Choose a category first", ""));
  types.forEach((type) => detailSelect.append(new Option(type, type)));
  detailSelect.disabled = types.length === 0;
});

// Count words by splitting on spaces; an empty box has zero words.
const countWords = (text) => (text.trim() ? text.trim().split(/\s+/).length : 0);

descriptionInput.addEventListener("input", () => {
  const characters = descriptionInput.value.trim().length;
  wordCount.textContent = `${characters} characters (minimum ${minDescriptionLength}), ${countWords(descriptionInput.value)} of ${maxWords} words. Do not include passwords or private ID numbers.`;
});

// "Now" in local time, in the format datetime-local needs (YYYY-MM-DDTHH:MM).
const now = new Date();
now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
const nowValue = now.toISOString().slice(0, 16);
observedInput.max = nowValue;

// If the home page sent us here with ?category=..., select it.
const presetCategory = new URLSearchParams(window.location.search).get("category");
if (presetCategory && problemTypes[presetCategory]) {
  categorySelect.value = presetCategory;
  categorySelect.dispatchEvent(new Event("change"));
}

// ----- Helpers -----
const readSavedReports = () => {
  try {
    return JSON.parse(localStorage.getItem(reportsStorageKey) || "{}");
  } catch {
    return {};
  }
};

// Shows a message under the Submit button. Each part is plain text or an element (for example a link).
const showStatus = (...parts) => {
  reportFormStatus.replaceChildren(...parts);
  reportFormStatus.hidden = false;
};

// Two reports with the same category, place, and text are treated as the same report.
const fingerprint = (r) => [r.category, r.area, r.location, r.description].join("|").toLowerCase().replace(/\s+/g, " ").trim();

// Sample reference numbers (from data/reports.json) are also "taken", so a new number never repeats one.
async function loadSampleNumbers() {
  try {
    const response = await fetch("data/reports.json");
    return response.ok ? Object.keys(await response.json()).map((key) => key.toUpperCase()) : [];
  } catch {
    return [];
  }
}

// Makes HL-YYYY-XXXX with random letters and numbers, and tries again if that number already exists.
function makeReferenceNumber(takenNumbers) {
  const letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  for (;;) {
    const random = crypto.getRandomValues(new Uint32Array(4));
    const code = Array.from(random, (value) => letters[value % letters.length]).join("");
    const number = `HL-${new Date().getFullYear()}-${code}`;
    if (!takenNumbers.includes(number)) {
      return number;
    }
  }
}

// ----- Submit -----
reportForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  reportFormStatus.hidden = true;

  // 1. Field rules. Each one sets a custom error that Bootstrap shows next to the field.
  nameInput.setCustomValidity(nameInput.value.trim().length >= 2 ? "" : "Name too short");

  // Philippine mobile numbers: 09XXXXXXXXX or +639XXXXXXXXX.
  const cleanNumber = contactInput.value.replace(/[\s-]/g, "");
  contactInput.setCustomValidity(/^(\+63|0)9\d{9}$/.test(cleanNumber) ? "" : "Invalid number");

  // Cross-check: choosing email updates means the email field is required.
  emailInput.required = methodSelect.value === "Email";

  const words = countWords(descriptionInput.value);
  const characters = descriptionInput.value.trim().length;
  descriptionInput.setCustomValidity(characters >= minDescriptionLength && words <= maxWords ? "" : "Invalid description");

  observedInput.setCustomValidity(observedInput.value && observedInput.value > nowValue ? "Future date" : "");

  locationInput.setCustomValidity(locationInput.value.trim().length >= 3 ? "" : "Location too short");

  // The number field (min 1, max 50, whole numbers) is checked by the browser through its min, max, and step attributes.

  const photo = photoInput.files[0];
  const photoIsValid = !photo || (["image/png", "image/jpeg"].includes(photo.type) && photo.size <= maxPhotoSize);
  photoInput.setCustomValidity(photoIsValid ? "" : "Invalid photo");

  // Bootstrap shows the red messages once this class is added.
  reportForm.classList.add("was-validated");

  if (!reportForm.checkValidity()) {
    // Say in plain text how many fields need attention, then jump to the first one.
    const problemFields = reportForm.querySelectorAll("input:invalid, select:invalid, textarea:invalid");
    const problems = problemFields.length;
    showStatus(`Please fix ${problems} field${problems === 1 ? "" : "s"} marked with a warning before submitting.`);
    problemFields[0].focus();
    return;
  }

  const report = {
    status: "submitted",
    name: nameInput.value.trim(),
    contact: cleanNumber,
    email: emailInput.value.trim(),
    contactMethod: methodSelect.value,
    needsInterpreter: document.querySelector("#interpreter").checked,
    category: categorySelect.value,
    detail: detailSelect.value,
    description: descriptionInput.value.trim(),
    observedAt: observedInput.value,
    affected: affectedInput.value === "" ? "" : Number(affectedInput.value),
    area: document.querySelector("#residence-area").value,
    location: locationInput.value.trim(),
    photoName: photo ? photo.name : "",
    submittedAt: new Date().toISOString()
  };

  // 2. SPAM SAFEGUARDS (basic ones, done in the browser).
  // 2a. Honeypot: people cannot see this field, so only a bot fills it in. The message gives nothing away.
  if (honeypotInput.value.trim() !== "") {
    showStatus("We could not send this report. Please reload the page and try again.");
    return;
  }

  // 2b. Too fast: a real person needs more than a few seconds to fill in this form.
  if (Date.now() - pageOpenedAt < minSecondsOnPage * 1000) {
    showStatus("Please check your details for a moment, then press Submit report again.");
    return;
  }

  // 2c. Cooldown: one report every 30 seconds from this browser.
  const secondsSinceLast = (Date.now() - Number(localStorage.getItem(lastSubmitKey) || 0)) / 1000;
  if (secondsSinceLast < cooldownSeconds) {
    showStatus(`Please wait ${Math.ceil(cooldownSeconds - secondsSinceLast)} more seconds before sending another report.`);
    return;
  }

  // 2d. Duplicate: the same report sent in the last 24 hours is not saved twice.
  const saved = readSavedReports();
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  const duplicate = Object.values(saved).find((r) => !r.isDemo && Date.parse(r.submittedAt) > dayAgo && fingerprint(r) === fingerprint(report));
  if (duplicate) {
    const link = document.createElement("a");
    link.href = `track.html?report=${encodeURIComponent(duplicate.reportNumber)}`;
    link.textContent = duplicate.reportNumber;
    showStatus("This looks like a report you already sent (", link, "). Please track it instead of sending it again.");
    return;
  }

  // 3. Save. The reference number is unique: it is checked against saved reports AND the sample reports.
  const submitButton = reportForm.querySelector("button[type=submit]");
  submitButton.disabled = true;
  const sampleNumbers = await loadSampleNumbers();
  report.reportNumber = makeReferenceNumber([...Object.keys(saved).map((key) => key.toUpperCase()), ...sampleNumbers]);
  saved[report.reportNumber] = report;

  try {
    localStorage.setItem(reportsStorageKey, JSON.stringify(saved));
    localStorage.setItem(lastSubmitKey, String(Date.now()));
    window.location.href = `confirmation.html?report=${encodeURIComponent(report.reportNumber)}`;
  } catch {
    submitButton.disabled = false;
    showStatus("This browser could not save the report. Check your storage settings and try again.");
  }
});

// Clear a field's custom error as soon as the person edits it.
reportForm.addEventListener("input", (event) => {
  event.target.setCustomValidity("");
});
