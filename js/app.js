import { fleetAuth, fleetDb, blazeFunctions } from "./firebase.js";
import {
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  setDoc,
  writeBatch,
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";
import { httpsCallable } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-functions.js";

const STORAGE_KEY = "tp-fuhrparkmanagement-v1.3";
const SETTINGS_KEY = "tp-fuhrparkmanagement-settings-v1.3";
const tabs = [
  ["stammdaten", "Fahrzeug-Stammdaten"],
  ["eigentum", "Eigentum & Nutzen"],
  ["finanzierung", "Anschaffung / Finanzierung"],
  ["laufleistung", "Laufleistung"],
  ["verbrauch", "Kraftstoff & Energie"],
  ["versicherung", "Versicherung"],
  ["steuern", "Steuern"],
  ["wartung", "Wartung / Reparatur / Pflege / Zubehör"],
  ["termine", "Terminübersicht"],
  ["dokumente", "Dokumente und Fotos"],
  ["schaden", "Schadenregulierung"],
  ["kosten", "Kostenübersicht & €/km"],
];
const monthlyTabs = new Set([
  "laufleistung",
  "verbrauch",
  "versicherung",
  "steuern",
  "wartung",
  "kosten",
]);
const dateCols = new Set([
  "C",
  "M",
  "O",
  "P",
  "R",
  "AK",
  "AU",
  "AY",
  "AZ",
  "BI",
  "BK",
  "BV",
]);
const textAreaCols = new Set(["D", "AJ", "AL", "CS", "CW", "DA", "DE"]);
const calculatedCols = new Set([
  "AP",
  "BL",
  "BM",
  "BP",
  "BQ",
  "BS",
  "CE",
  "CO",
  "DH",
  "DJ",
  "DK",
  "DL",
  "DM",
  "DN",
  "DO",
  "DP",
  "DQ",
  "DR",
  "DS",
  "DT",
  "DU",
  "DW",
]);
const moneyCols = new Set([
  "AD",
  "AV",
  "BA",
  "BB",
  "BC",
  "BD",
  "BE",
  "AP",
  "BQ",
  "BR",
  "BS",
  "BY",
  "BZ",
  "CA",
  "CB",
  "CC",
  "CD",
  "CE",
  "CN",
  "CO",
  "CQ",
  "CU",
  "CY",
  "DC",
  "DG",
  "DH",
  "DJ",
  "DK",
  "DL",
  "DM",
  "DN",
  "DO",
  "DP",
  "DQ",
  "DR",
  "DS",
  "DT",
  "DU",
  "DW",
  "LEASE_KM_RATE",
]);
const dropdowns = {
  K: [
    "PKW",
    "Transporter",
    "LKW",
    "Pritsche",
    "Anhänger",
    "Kasten offen",
    "Kasten Hochdach",
    "Kasten normal",
    "Kasten geschlossen",
    "LKW Plane + Sprigel",
    "Pritsche Plane",
    "Plane hoch + Ladebordwand",
    "Kasten Hochdach lang",
  ],
  N: ["Diesel", "Benzin", "Elektro", "Hybrid-Benzin", "Hybrid-Diesel", "LPG"],
  AN: ["TP Holding", "NDF", "TGA", "Retanol", "Vasil Laska"],
  AO: ["TP Holding", "NDF", "TGA"],
  AW: ["Kauf", "Leasing/Mietkauf", "Miete"],
  Y: ["nur Sommer", "nur Winter", "Sommer+Winter", "Ganzjahres"],
  AF: ["Tresor", "Bank", "Tresor Buchhaltung", "Mietkauf"],
  AG: [
    "Fahrzeug",
    "Tresor",
    "Tresor Ralf",
    "Einkaufsabt.",
    "Schlüsseltresor",
    "NDF",
  ],
  AH: ["Tresor", "nicht vorhanden", "Fahrer"],
  Q: ["ja", "nein"],
  T: ["ja", "nein"],
  W: ["ja", "nein"],
  AC: ["ja", "nein"],
  AI: ["ja", "nein"],
  CI: ["ja", "nein"],
  CJ: ["ja", "nein"],
  CK: ["ja", "nein"],
};
const costDefaults = {
  financing: true,
  shelf: true,
  insurance: true,
  tax: true,
  service: true,
  workshop: true,
  fuel: false,
};
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (m) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        m
      ],
  );
const n = (v) => {
  const x = Number(String(v ?? "").replace(",", "."));
  return Number.isFinite(x) ? x : 0;
};
const round2 = (v) => Math.round((n(v) + Number.EPSILON) * 100) / 100;
const money = (v) =>
  round2(v).toLocaleString("de-DE", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const num = (v) => {
  const x = Number(v);
  return Number.isFinite(x)
    ? x.toLocaleString("de-DE", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    : v || "–";
};
const isoToday = () => new Date().toISOString().slice(0, 10);
const standardInsuranceTaxRate = 19;
const defaultSettings = {
  insuranceTaxRates: [],
  remindFirstAid: true,
  firstAidDays: 30,
  remindHu: true,
  huDays: 60,
  remindUvv: true,
  uvvDays: 60,
  remindAppointments: true,
  appointmentDays: 30,
  remindLeasing: true,
  leasingDays: 120,
  ownerCompanies: ["TP Holding", "NDF", "TGA", "Retanol", "Vasil Laska"],
  userCompanies: ["TP Holding", "NDF", "TGA"],
};
let baseData,
  vehicles,
  headers,
  sections,
  selectedId = null,
  activeTab = "stammdaten",
  year = String(new Date().getFullYear()),
  editing = false,
  draft = null,
  financingEdit = null,
  currentUser = null,
  currentView = "all",
  settings = { ...defaultSettings };

let loadingVisible = false;
let savingVehicle = false;
let financingCorrection = null;

function showLoading(title = "Bitte warten …", message = "Daten werden verarbeitet.", progress = null) {
  const overlay = $("#loadingOverlay");
  if (!overlay) return;
  loadingVisible = true;
  overlay.classList.remove("hidden");
  $("#loadingTitle").textContent = title;
  updateLoading(message, progress);
}

function updateLoading(message = "", progress = null) {
  if (!loadingVisible) return;
  const text = $("#loadingMessage");
  const bar = $("#loadingProgress");
  const percent = $("#loadingPercent");
  if (text) text.textContent = message;
  if (!bar || !percent) return;
  if (Number.isFinite(progress)) {
    const value = Math.max(0, Math.min(100, Number(progress)));
    bar.classList.remove("indeterminate");
    bar.style.width = `${value}%`;
    percent.textContent = `${Math.round(value)} %`;
  } else {
    bar.classList.add("indeterminate");
    bar.style.width = "";
    percent.textContent = "";
  }
}

function hideLoading() {
  loadingVisible = false;
  const overlay = $("#loadingOverlay");
  if (overlay) overlay.classList.add("hidden");
}

function waitForLoadingPaint() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

async function withLoading(title, message, task) {
  showLoading(title, message);
  try {
    return await task();
  } finally {
    hideLoading();
  }
}

async function init() {
  baseData = await fetch("data/vehicles.json").then((r) => {
    if (!r.ok) throw new Error("Fahrzeugdaten konnten nicht geladen werden.");
    return r.json();
  });
  headers = baseData.headers;
  sections = baseData.sections;
  sections.dokumente = [];
  bindStatic();
  onAuthStateChanged(fleetAuth, async (user) => {
    if (!user) {
      currentUser = null;
      hideLoading();
      showLogin();
      return;
    }
    showLoading("Anmeldung wird geladen", "Benutzerprofil wird geprüft …");
    try {
      const profileSnap = await getDoc(doc(fleetDb, "users", user.uid));
      if (!profileSnap.exists())
        throw new Error(
          "Für diesen Benutzer fehlt das Firestore-Profil unter users/" +
            user.uid +
            ".",
        );
      const profile = profileSnap.data();
      if (profile.active === false)
        throw new Error("Dieser Benutzer ist deaktiviert.");
      if (!["admin", "user", "read"].includes(profile.role))
        throw new Error("Ungültige Benutzerrolle.");
      currentUser = {
        uid: user.uid,
        email: user.email || profile.email || "",
        name: profile.name || user.displayName || "",
        role: profile.role,
      };
      updateLoading("Fahrzeugdaten und Einstellungen werden geladen …");
      await loadCloudData();
      login(currentUser);
      hideLoading();
    } catch (err) {
      console.error(err);
      await signOut(fleetAuth).catch(() => {});
      hideLoading();
      showLogin();
      $("#loginMessage").textContent =
        err.message || "Anmeldung konnte nicht abgeschlossen werden.";
    }
  });
}
function normalizeVehicles(list = vehicles) {
  list.forEach((v) => {
    v.archived = Boolean(v.archived);
    v.active = v.archived ? false : v.active !== false;
    v.leasingReminderDismissed = Boolean(v.leasingReminderDismissed);
    v.costSettings = { ...costDefaults, ...(v.costSettings || {}) };
    v.documents = v.documents || [];
    v.damageFiles = v.damageFiles || [];
    v.appointments = v.appointments || [];
    v.history = v.history || [];
    v.annual = v.annual || {};
    v.master.LENGTH = v.master.LENGTH || "";
    v.master.WIDTH = v.master.WIDTH || "";
    v.master.HEIGHT = v.master.HEIGHT || "";
    v.master.LEASE_KM_MONTHLY = v.master.LEASE_KM_MONTHLY ?? "";
    v.master.LEASE_KM_ANNUAL = v.master.LEASE_KM_ANNUAL ?? "";
    v.master.LEASE_KM_TOTAL = v.master.LEASE_KM_TOTAL ?? "";
    v.master.LEASE_KM_RATE = v.master.LEASE_KM_RATE ?? "";
    v.master.LEASE_KM_SOURCE = v.master.LEASE_KM_SOURCE || "";
    for (const y of [2025, 2026, 2027, 2028, 2029, 2030]) {
      v.monthly[String(y)] = v.monthly[String(y)] || createMonths(y);
      const ys = String(y),
        rows = v.monthly[ys];
      rows.forEach((r) => {
        if (r.taxMonthly === undefined || r.taxMonthly === null) r.taxMonthly = "";
      });
      v.annual[ys] = v.annual[ys] || {
        insuranceAnnual: n((rows.find((r) => n(r.CD) > 0) || {}).CD),
        taxAnnual: n((rows.find((r) => n(r.CN) > 0) || {}).CN),
      };
    }
  });
}
function createMonths(y) {
  return [
    "Januar",
    "Februar",
    "März",
    "April",
    "Mai",
    "Juni",
    "Juli",
    "August",
    "September",
    "Oktober",
    "November",
    "Dezember",
  ].map((monthName, i) => ({ year: y, month: i + 1, monthName }));
}
function bindStatic() {
  $("#loginForm").onsubmit = async (e) => {
    e.preventDefault();
    $("#loginMessage").textContent = "";
    $("#loginMessage").classList.remove("success-text");
    $("#loginMessage").classList.add("error-text");
    const email = $("#loginEmail").value.trim(),
      pw = $("#loginPassword").value;
    try {
      showLoading("Anmeldung", "Zugangsdaten werden geprüft …");
      await signInWithEmailAndPassword(fleetAuth, email, pw);
      updateLoading("Anmeldung erfolgreich. Daten werden geladen …");
    } catch (err) {
      hideLoading();
      console.error(err);
      $("#loginMessage").textContent =
        "Anmeldung fehlgeschlagen. Bitte E-Mail und Passwort prüfen.";
    }
  };
  $("#forgotPasswordBtn").onclick = async () => {
    const email = $("#loginEmail").value.trim();
    $("#loginMessage").textContent = "";
    if (!email) {
      $("#loginMessage").textContent =
        "Bitte zuerst die E-Mail-Adresse eingeben, für die das Passwort zurückgesetzt werden soll.";
      $("#loginEmail").focus();
      return;
    }
    try {
      showLoading("Passwort zurücksetzen", "E-Mail zum Zurücksetzen des Passworts wird angefordert …");
      fleetAuth.languageCode = "de";
      await sendPasswordResetEmail(fleetAuth, email);
      $("#loginMessage").classList.remove("error-text");
      $("#loginMessage").classList.add("success-text");
      $("#loginMessage").textContent =
        "Die E-Mail zum Zurücksetzen des Passworts wurde versendet. Bitte auch den Spam-Ordner prüfen.";
    } catch (err) {
      console.error(err);
      $("#loginMessage").classList.remove("success-text");
      $("#loginMessage").classList.add("error-text");
      $("#loginMessage").textContent =
        "Die E-Mail zum Zurücksetzen des Passworts konnte nicht versendet werden. Bitte E-Mail-Adresse prüfen.";
    } finally {
      hideLoading();
    }
  };
  $("#logoutBtn").onclick = () => signOut(fleetAuth);
  $("#searchInput").oninput = renderList;
  $("#viewSwitch").onclick = (e) => {
    const b = e.target.closest("[data-view]");
    if (!b) return;
    currentView = b.dataset.view;
    $$("#viewSwitch button").forEach((x) =>
      x.classList.toggle("active", x === b),
    );
    renderList();
  };
  $("#dashboardBtn").onclick = showDashboard;
  $("#historyBtn").onclick = () => openHistory();
  $("#vehicleHistoryBtn").onclick = () => openHistory(selectedId);
  $("#addVehicleBtn").onclick = () => openModal("vehicleModal");
  $("#vehicleForm").onsubmit = addVehicle;
  $("#editBtn").onclick = () => {
    if (!canWrite()) return;
    editing = true;
    draft = structuredClone(current());
    financingEdit = { month: financingMonthKey(new Date()), adoptMaster: false };
    toggleEdit();
    renderHeader();
    renderContent();
  };
  $("#vehiclePhotoButton").onclick = () => {
    if (!editing || !canWrite()) return;
    $("#vehiclePhotoInput").click();
  };
  $("#vehiclePhotoInput").onchange = changeVehiclePhoto;
  $("#cancelBtn").onclick = () => {
    editing = false;
    draft = null;
    toggleEdit();
    renderHeader();
    renderContent();
  };
  $("#saveBtn").onclick = saveEdits;
  $("#financingCorrectionForm").onsubmit = submitFinancingCorrection;
  $("#archiveBtn").onclick = archiveVehicle;
  $("#deleteVehicleBtn").onclick = deleteVehicle;
  $("#backupBtn").onclick = downloadBackup;
  $("#restoreBtn").onclick = () => $("#restoreInput").click();
  $("#restoreInput").onchange = restoreBackup;
  $("#settingsBtn").onclick = openSettings;
  $("#settingsForm").onsubmit = saveSettings;
  $("#chargeExportForm").onsubmit = submitChargeExport;
  $("#csvBtn").onclick = (e) => {
    e.stopPropagation();
    $("#exportMenu").classList.toggle("hidden");
  };
  document.onclick = () => $("#exportMenu").classList.add("hidden");
  $("#exportMenu").onclick = (e) => {
    e.stopPropagation();
    const b = e.target.closest("[data-export]");
    if (!b) return;
    exportCsv(b.dataset.export);
    $("#exportMenu").classList.add("hidden");
  };
  $("#yearSelect").onchange = (e) => {
    year = e.target.value;
    renderContent();
  };
  $("#appointmentForm").onsubmit = addAppointment;
  $$("[data-close]").forEach(
    (b) => (b.onclick = () => closeModal(b.dataset.close)),
  );
}
function showLogin() {
  $("#loginView").classList.remove("hidden");
  $("#appView").classList.add("hidden");
}
function login(user) {
  $("#loginView").classList.add("hidden");
  $("#appView").classList.remove("hidden");
  const roleLabels = {
    admin: "Administrator",
    user: "Benutzer",
    read: "Lesemodus",
  };
  $("#roleBadge").textContent = roleLabels[user.role] || user.role;
  const readOnly = isReadOnly();
  $("#addVehicleBtn").classList.toggle("hidden", readOnly);
  $("#deleteVehicleBtn").classList.toggle("hidden", user.role !== "admin");
  $("#settingsBtn").classList.toggle("hidden", user.role !== "admin");
  $("#restoreBtn").classList.toggle("hidden", user.role !== "admin");
  renderTabs();
  renderList();
  showDashboard();
}
function isAdmin() {
  return currentUser?.role === "admin";
}
function isReadOnly() {
  return currentUser?.role === "read";
}
function canWrite() {
  return currentUser?.role === "admin" || currentUser?.role === "user";
}
async function loadCloudData() {
  updateLoading("Fahrzeuge werden aus Firestore geladen …");
  const snaps = await getDocs(collection(fleetDb, "vehicles"));
  vehicles = snaps.docs.map((d) => ({ id: d.id, ...d.data() }));
  if (!vehicles.length) {
    if (!isAdmin())
      throw new Error(
        "Noch keine Fahrzeuge vorhanden. Der erste Datenimport muss durch einen Administrator erfolgen.",
      );
    const localVehicles = await dbGetState("vehicles").catch(() => null);
    const source =
      Array.isArray(localVehicles) && localVehicles.length
        ? localVehicles
        : baseData.vehicles;
    const sourceText =
      source === localVehicles
        ? "dem bisherigen lokalen Teststand"
        : "der Excel-Migration";
    const ok = confirm(
      `In Firestore sind noch keine Fahrzeuge vorhanden. Sollen jetzt ${source.length} Fahrzeuge aus ${sourceText} importiert werden?`,
    );
    if (ok) {
      vehicles = structuredClone(source);
      normalizeVehicles();
      await importInitialVehicles();
    }
  }
  normalizeVehicles();
  updateLoading(`${vehicles.length} Fahrzeuge geladen. Einstellungen werden geprüft …`);
  const settingsSnap = await getDoc(doc(fleetDb, "settings", "general"));
  const localSettings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
  const cloudSettings = settingsSnap.exists() ? settingsSnap.data() : {};
  settings = { ...defaultSettings, ...localSettings, ...cloudSettings };
  try {
    settings.insuranceTaxRates = normalizeInsuranceTaxRates(cloudSettings.insuranceTaxRates);
  } catch (error) {
    console.warn("Ungültige Versicherungssteuer in den Einstellungen.", error);
    settings.insuranceTaxRates = [];
  }
  if (!settingsSnap.exists() && isAdmin())
    await setDoc(doc(fleetDb, "settings", "general"), settings, {
      merge: true,
    });
}
async function importInitialVehicles() {
  const chunks = [];
  for (let i = 0; i < vehicles.length; i += 400)
    chunks.push(vehicles.slice(i, i + 400));
  for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex++) {
    const chunk = chunks[chunkIndex];
    updateLoading(
      `Erstimport: Datenblock ${chunkIndex + 1} von ${chunks.length} wird gespeichert …`,
      ((chunkIndex + 1) / chunks.length) * 95,
    );
    const batch = writeBatch(fleetDb);
    for (const v of chunk) {
      batch.set(doc(fleetDb, "vehicles", v.id), cleanForFirestore(v));
    }
    await batch.commit();
  }
  await setDoc(doc(fleetDb, "settings", "general"), settings, { merge: true });
}
function cleanForFirestore(value) {
  if (Array.isArray(value)) return value.map(cleanForFirestore);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) out[k] = cleanForFirestore(v);
    }
    return out;
  }
  return value;
}
async function persistVehicle(v, creating = false) {
  const ref = doc(fleetDb, "vehicles", v.id);
  if (creating) return setDoc(ref, cleanForFirestore(v));
  const revision = financingRevision(v);
  await runTransaction(fleetDb, async (transaction) => {
    const latest = (await transaction.get(ref)).data();
    if (!latest || financingRevision(latest) !== revision)
      throw new Error("Die Finanzierung wurde seit dem Laden geändert. Bitte Fahrzeugdaten neu laden.");
    transaction.set(ref, cleanForFirestore(v));
  });
}
async function persist() {
  for (const v of vehicles) await persistVehicle(v);
}
function current() {
  return vehicles.find((v) => v.id === selectedId);
}
function working() {
  return editing ? draft : current();
}
function renderList() {
  const q = $("#searchInput").value.toLowerCase();
  const list = vehicles.filter((v) => {
    const hay = [v.displayName, ...Object.values(v.master)]
      .join(" ")
      .toLowerCase();
    const view =
      currentView === "all"
        ? !v.archived
        : currentView === "archive"
          ? v.archived
          : currentView === "active"
            ? !v.archived && v.active
            : !v.archived && !v.active;
    return hay.includes(q) && view;
  });
  $("#vehicleCount").textContent =
    `${list.length} von ${vehicles.length} Fahrzeugen`;
  $("#vehicleList").innerHTML =
    list
      .map(
        (v) =>
          `<button class="vehicle-item ${v.id === selectedId ? "active" : ""}" data-id="${v.id}"><span class="vehicle-item-copy"><strong><span class="dot ${v.archived ? "archive" : v.active ? "on" : ""}"></span>${esc(v.displayName || "Ohne Kennzeichen")}</strong><small>${esc(v.master.I || "")} ${esc(v.master.J || "")} · ${esc(v.master.AO || v.master.AN || "")}</small></span><span class="vehicle-list-photo">${v.vehiclePhoto ? `<img src="${esc(v.vehiclePhoto)}" alt="Fahrzeugfoto ${esc(v.displayName || "")}">` : '<span class="vehicle-photo-placeholder" aria-hidden="true">🚗</span>'}</span></button>`,
      )
      .join("") || '<p class="count">Keine Fahrzeuge in dieser Ansicht.</p>';
  $("#vehicleList").onclick = (e) => {
    const b = e.target.closest("[data-id]");
    if (b) selectVehicle(b.dataset.id);
  };
}
function selectVehicle(id) {
  selectedId = id;
  editing = false;
  draft = null;
  $("#dashboard").classList.add("hidden");
  $("#emptyState").classList.add("hidden");
  $("#vehicleCard").classList.remove("hidden");
  toggleEdit();
  renderList();
  renderHeader();
  renderContent();
}
function showDashboard() {
  selectedId = null;
  editing = false;
  $("#vehicleCard").classList.add("hidden");
  $("#emptyState").classList.add("hidden");
  $("#dashboard").classList.remove("hidden");
  renderList();
  renderDashboard();
}
function renderHeader() {
  const v = current(),
    m = v.master;
  $("#vehicleTitle").textContent = v.displayName;
  $("#vehicleSubtitle").textContent = [m.I, m.J, m.K, m.L]
    .filter(Boolean)
    .join(" · ");
  const status = v.archived ? "Archiv" : v.active ? "Aktiv" : "Inaktiv";
  $("#activeBadge").textContent = status;
  $("#activeBadge").className =
    "badge " + (v.archived ? "archived" : v.active ? "active" : "inactive");
  $("#archiveBtn").textContent = v.archived
    ? "Aus Archiv holen"
    : "Archivieren";
  renderVehiclePhoto(v);
}
function renderVehiclePhoto(v = working() || current()) {
  const button = $("#vehiclePhotoButton");
  const image = $("#vehiclePhotoImage");
  const placeholder = $("#vehiclePhotoPlaceholder");
  if (!button || !image || !placeholder || !v) return;
  const hasPhoto = Boolean(v.vehiclePhoto);
  image.src = hasPhoto ? v.vehiclePhoto : "";
  image.alt = hasPhoto ? `Fahrzeugfoto ${v.displayName || ""}` : "";
  image.classList.toggle("hidden", !hasPhoto);
  placeholder.classList.toggle("hidden", hasPhoto);
  button.classList.toggle("editable", editing && canWrite());
  button.disabled = !(editing && canWrite());
  button.title = editing && canWrite()
    ? hasPhoto
      ? "Fahrzeugfoto ändern"
      : "Fahrzeugfoto hochladen"
    : "Fahrzeugfoto";
}

async function changeVehiclePhoto(event) {
  const input = event.target;
  const file = input.files?.[0];
  input.value = "";
  if (!file || !editing || !draft || !canWrite()) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    alert("Bitte ein Foto im Format JPG, PNG oder WEBP auswählen.");
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    alert("Das Ausgangsfoto darf maximal 10 MB groß sein.");
    return;
  }
  try {
    showLoading("Fahrzeugfoto", "Foto wird verkleinert und vorbereitet …");
    await waitForLoadingPaint();
    draft.vehiclePhoto = await createVehicleThumbnail(file);
    addHistory(draft, "Fahrzeugfoto geändert", file.name);
    renderVehiclePhoto(draft);
  } catch (error) {
    console.error(error);
    alert(error.message || "Das Fahrzeugfoto konnte nicht verarbeitet werden.");
  } finally {
    hideLoading();
  }
}

function createVehicleThumbnail(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Das Foto konnte nicht gelesen werden."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("Das Fotoformat konnte nicht verarbeitet werden."));
      image.onload = () => {
        const maxWidth = 640;
        const maxHeight = 400;
        const scale = Math.min(1, maxWidth / image.width, maxHeight / image.height);
        const width = Math.max(1, Math.round(image.width * scale));
        const height = Math.max(1, Math.round(image.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, width, height);
        context.drawImage(image, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      image.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

function toggleEdit() {
  const writable = canWrite();
  $("#vehicleHistoryBtn").classList.toggle("hidden", !selectedId);
  $("#editBtn").classList.toggle("hidden", editing || !writable);
  $("#saveBtn").classList.toggle("hidden", !editing || !writable);
  $("#cancelBtn").classList.toggle("hidden", !editing || !writable);
  $("#archiveBtn").classList.toggle("hidden", !editing || !writable);
  $("#deleteVehicleBtn").classList.toggle("hidden", !editing || !isAdmin());
  renderVehiclePhoto();
}
function renderTabs() {
  $("#tabs").innerHTML = tabs
    .map(
      ([id, label]) =>
        `<button class="tab-btn ${id === activeTab ? "active" : ""}" data-tab="${id}">${label}</button>`,
    )
    .join("");
  $("#tabs").onclick = (e) => {
    const b = e.target.closest("[data-tab]");
    if (!b) return;
    activeTab = b.dataset.tab;
    renderTabs();
    renderContent();
  };
  $("#yearSelect").innerHTML = [2025, 2026, 2027, 2028, 2029, 2030]
    .map((y) => `<option ${String(y) === year ? "selected" : ""}>${y}</option>`)
    .join("");
}
function renderContent() {
  if (!selectedId) return;
  $("#yearTools").classList.toggle("hidden", !monthlyTabs.has(activeTab));
  if (activeTab === "termine") renderAppointments();
  else if (activeTab === "dokumente") renderDocuments();
  else if (activeTab === "schaden") renderDamageRegulation();
  else if (activeTab === "versicherung" || activeTab === "steuern")
    renderAnnualMonthly();
  else if (monthlyTabs.has(activeTab)) renderMonthly();
  else renderMaster();
}
function companyOptions(col, currentValue = "") {
  const configured = col === "AN" ? settings.ownerCompanies : settings.userCompanies;
  const fallback = dropdowns[col] || [];
  const list = [...new Set((Array.isArray(configured) ? configured : fallback).map((x) => String(x || "").trim()).filter(Boolean))];
  const current = String(currentValue || "").trim();
  // Ein bereits am Fahrzeug gespeicherter Wert bleibt auswählbar, auch wenn
  // die Firma später aus den allgemeinen Einstellungen entfernt wurde.
  if (current && !list.includes(current)) list.unshift(current);
  return list;
}
function inputFor(col, val, path, disabled = false) {
  if (dropdowns[col]) {
    const options = ["AN", "AO"].includes(col) ? companyOptions(col, val) : dropdowns[col];
    return `<select data-path="${path}" ${disabled ? "disabled" : ""}><option value=""></option>${options.map((x) => `<option ${String(val) === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>`;
  }
  if (textAreaCols.has(col))
    return `<textarea data-path="${path}" rows="3" ${disabled ? "disabled" : ""}>${esc(val)}</textarea>`;
  const type = dateCols.has(col)
    ? "date"
    : moneyCols.has(col) || ["S", "U", "V", "X", "AA", "AE", "BF", "LEASE_KM_MONTHLY", "LEASE_KM_ANNUAL", "LEASE_KM_TOTAL"].includes(col)
      ? "number"
      : "text";
  const shown =
    type === "number" && val !== "" && val !== null && val !== undefined
      ? round2(val)
      : val;
  return `<input data-path="${path}" type="${type}" ${type === "number" ? 'step="0.01"' : ""} value="${esc(shown)}" ${disabled ? "disabled" : ""}>`;
}
function renderMaster() {
  const v = working(),
    cols = [...(sections[activeTab] || [])];
  if (activeTab === "stammdaten")
    cols.splice(cols.indexOf("X") + 1, 0, "LENGTH", "WIDTH", "HEIGHT");
  if (activeTab === "finanzierung")
    cols.push("LEASE_KM_MONTHLY", "LEASE_KM_ANNUAL", "LEASE_KM_TOTAL", "LEASE_KM_RATE");
  if (activeTab === "eigentum") {
    const now = new Date(),
      cy = String(now.getFullYear()),
      cm = now.getMonth();
    if (v.monthly[cy]) {
      recalc(v, cy);
      v.master.AP = v.monthly[cy][cm]?.DW || 0;
    }
  }
  let html = '<div class="content-panel"><div class="field-grid">';
  if (editing && activeTab === "stammdaten")
    html += `<div class="status-editor"><strong>Fahrzeugstatus:</strong><label><input type="radio" name="vehicleStatus" value="active" ${v.active && !v.archived ? "checked" : ""}> Aktiv</label><label><input type="radio" name="vehicleStatus" value="inactive" ${!v.active && !v.archived ? "checked" : ""}> Inaktiv</label></div>`;
  for (const col of cols) {
    if (col === "H") continue;
    const val = v.master[col],
      calc = calculatedCols.has(col);
    const label =
      {
        LENGTH: "Länge (mm)",
        WIDTH: "Breite (mm)",
        HEIGHT: "Höhe (mm)",
        AP: "Interner Verrechnungsbetrag (€/Monat) für aktuellen Monat/Jahr",
        LEASE_KM_MONTHLY: "Kilometerlimit pro Monat (km)",
        LEASE_KM_ANNUAL: "Kilometerlimit pro Jahr (km)",
        LEASE_KM_TOTAL: "Kilometerlimit gesamte Leasingzeit (km)",
        LEASE_KM_RATE: "Mehrkilometerkosten (€/km)",
      }[col] ||
      headers[col] ||
      col;
    html += `<div class="field ${["AL", "D"].includes(col) ? "wide" : ""} ${calc ? "calculated" : ""}"><label>${esc(label)}${calc ? " · berechnet" : ""}</label>${editing ? inputFor(col, val, `master.${col}`, calc) : `<div class="value">${formatValue(col, val)}</div>`}</div>`;
  }
  if (activeTab === "eigentum") html += chargeBreakdown(v);
  html += "</div>";
  if (activeTab === "finanzierung") html += renderFinancingHistory(current());
  html += "</div>";
  $("#tabContent").innerHTML = html;
  bindInputs();
  $$("[data-financing-action]").forEach((button) => {
    button.onclick = () => openFinancingCorrection(button.dataset.financingAction, Number(button.dataset.index));
  });
  const effectiveMonth = $("#financingEffectiveMonth");
  if (effectiveMonth) effectiveMonth.oninput = () => { financingEdit.month = effectiveMonth.value; };
  const adoptMaster = $("#financingAdoptMaster");
  if (adoptMaster) adoptMaster.onchange = () => { financingEdit.adoptMaster = adoptMaster.checked; };
  $$("[name=vehicleStatus]").forEach(
    (r) =>
      (r.onchange = () => {
        draft.active = r.value === "active";
        draft.archived = false;
      }),
  );
}

function chargeBreakdown(v) {
  const now = new Date(),
    y = String(now.getFullYear()),
    r = v.monthly[y]?.[now.getMonth()];
  if (!r) return "";
  recalc(v, y);
  if ((v.master.AN || "") === (v.master.AO || ""))
    return `<div class="charge-breakdown"><h3>Zusammensetzung aktueller Verrechnungsbetrag</h3><p>Eigentümer und Nutzer sind identisch; es erfolgt keine interne Verrechnung.</p></div>`;
  const s = v.costSettings || costDefaults,
    items = [];
  if (s.financing) {
    const currentFinancing = financingForMonth(v === draft ? current() : v, y, now.getMonth());
    const currentAmount = financingAmount(currentFinancing);
    const finance = currentAmount !== 0 ? [
      isLeaseFinancing(currentFinancing.kind) ? "Leasingrate" : "Interne Miete", currentAmount
    ] : null;
    if (finance) items.push(finance);
  }
  if (
    s.shelf &&
    String(v.master.AC).toLowerCase() === "ja" &&
    n(v.master.AE) > 0
  )
    items.push([
      "Regalsystem (Wert ÷ Abschreibungsdauer)",
      n(v.master.AD) / n(v.master.AE),
    ]);
  if (s.insurance) items.push(["Versicherung", n(r.CE)]);
  if (s.tax) items.push(["Steuer", n(r.CO)]);
  if (s.service) items.push(["Wartungs-/Servicevertrag", n(r.CQ)]);
  if (s.workshop)
    items.push(["Werkstattbesuche", n(r.CU) + n(r.CY) + n(r.DC) + n(r.DG)]);
  if (s.fuel) items.push(["Kraftstoff/Energie", n(r.BR)]);
  const subtotal = items.reduce((a, x) => a + n(x[1]), 0),
    surcharge = n(r.DV);
  return `<div class="charge-breakdown wide"><h3>Zusammensetzung aktueller Verrechnungsbetrag (${r.monthName} ${y})</h3>${items.map(([l, v]) => `<div><span>${esc(l)}</span><strong>${money(v)}</strong></div>`).join("")}<div><span>Zwischensumme</span><strong>${money(subtotal)}</strong></div>${surcharge ? `<div><span>Aufschlag (${num(surcharge)} %)</span><strong>${money((subtotal * surcharge) / 100)}</strong></div>` : ""}<div class="charge-total"><span>Interner Verrechnungsbetrag</span><strong>${money(r.DW)}</strong></div></div>`;
}
const insurancePremiumCols = ["BY", "BZ", "CB"];
function insuranceTaxRateForYear(selectedYear, rates = settings.insuranceTaxRates) {
  let rate = standardInsuranceTaxRate;
  for (const entry of rates) {
    if (entry.year > Number(selectedYear)) break;
    rate = entry.rate;
  }
  return rate;
}

function insuranceTaxFactorForYear(selectedYear) {
  return 1 + insuranceTaxRateForYear(selectedYear) / 100;
}

const hasMonthlyInsurance = (rows) =>
  rows.some((r) => insurancePremiumCols.reduce((sum, col) => sum + n(r[col]), 0) > 0);

function insurancePair(value, label, inputData = "", disabled = false) {
  const net = recordedNumber(value);
  const gross = net === null ? null : round2(net * insuranceTaxFactorForYear(year));
  return `<div class="insurance-pair">${[["net", "Netto", net], ["gross", "Brutto", gross]].map(
    ([side, caption, amount]) => inputData
      ? `<input type="text" inputmode="decimal" size="8" ${inputData} data-insurance-side="${side}"
          aria-label="${esc(label)} ${caption}" value="${amount === null ? "" : num(round2(amount))}" ${disabled ? "disabled" : ""}>`
      : `<span aria-label="${esc(label)} ${caption}">${amount === null ? "–" : num(round2(amount))}</span>`,
  ).join("")}</div>`;
}

function bindInsuranceInputs(v, annual, rows) {
  if (!editing || !canWrite()) return;
  const factor = insuranceTaxFactorForYear(year);
  $$("[data-insurance-side]").forEach((input) => {
    input.onblur = () => {
      if (input.disabled || input.value === input.defaultValue) return;
      const text = input.value.trim();
      // Accept German decimal and grouping separators as well as a decimal point.
      const normalized = /^-?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(text)
        ? text.replaceAll(".", "").replace(",", ".")
        : text.replace(",", ".");
      const parsed = Number(normalized);
      if (text && (!/^-?(?:\d+|\d*\.\d+)$/.test(normalized) || !Number.isFinite(parsed))) {
        input.value = input.defaultValue;
        return;
      }
      const entered = text ? round2(parsed) : "";
      const fromGross = input.dataset.insuranceSide === "gross";
      const net = fromGross && text ? round2(entered / factor) : entered;
      const gross = fromGross || !text ? entered : round2(net * factor);
      const { insuranceMonth, insuranceCol } = input.dataset;
      if (insuranceMonth === undefined) annual.insuranceAnnual = net;
      else rows[Number(insuranceMonth)][insuranceCol] = net;
      input.parentElement.querySelectorAll("input").forEach((field) => {
        const amount = field.dataset.insuranceSide === "gross" ? gross : net;
        field.defaultValue = field.value = amount === "" ? "" : num(amount);
      });
      recalc(v, year);
      $$("[data-insurance-total]").forEach((cell, index) => {
        cell.innerHTML = insurancePair(rows[index].CE, cell.dataset.insuranceTotal);
      });
      refreshAnnualDisplay(v);
      applyMutualLocks();
    };
  });
}

function insuranceHint(hasMonthly, hasAnnual) {
  if (hasMonthly) return "Jahresbeitrag gesperrt, da monatliche Werte vorhanden sind.";
  if (hasAnnual) return "Die monatlichen Beitragsfelder dieses Jahres sind gesperrt.";
  return "Alternativ kann der Betrag monatlich erfasst werden.";
}

function renderAnnualMonthly() {
  const v = working();
  recalc(v, year);
  const rows = v.monthly[year],
    isInsurance = activeTab === "versicherung",
    annual =
      v.annual[year] || (v.annual[year] = { insuranceAnnual: 0, taxAnnual: 0 });
  const annualKey = isInsurance ? "insuranceAnnual" : "taxAnnual",
    annualLabel = isInsurance
      ? "Versicherungsbeitrag pro Jahr"
      : "Steuer pro Jahr (€)",
    monthlyCols = isInsurance
      ? sections.versicherung.filter((c) => c !== "CD")
      : ["taxMonthly"];
  const hasMonthly = isInsurance
      ? hasMonthlyInsurance(rows)
      : rows.some((r) => n(r.taxMonthly) > 0),
    hasAnnual = n(annual[annualKey]) > 0;

  const hint = isInsurance ? insuranceHint(hasMonthly, hasAnnual) : hasMonthly
    ? "Jahressteuer gesperrt, da monatliche Werte vorhanden sind."
    : hasAnnual
      ? "Alle monatlichen Steuerfelder dieses Jahres sind gesperrt."
      : "Alternativ kann der Betrag monatlich erfasst werden.";

  const insuranceHeader = '<div class="insurance-pair insurance-captions"><span>Netto</span><span>Brutto</span></div>';
  const insuranceEditing = editing && canWrite();
  const annualFields = isInsurance
    ? `<div class="insurance-pair"><label>Versicherungsbeitrag pro Jahr netto (€)</label><label>Versicherungsbeitrag pro Jahr brutto (€)</label></div>
        ${insurancePair(annual.insuranceAnnual, annualLabel, insuranceEditing ? "data-insurance-annual" : "", hasMonthly)}`
    : `<label>${annualLabel}</label>${editing ? `<input id="annualValue" type="number" step="0.01" value="${round2(annual[annualKey])}" ${hasMonthly ? "disabled" : ""}>` : `<strong>${money(annual[annualKey])}</strong>`}`;
  const insuranceTaxNotice = isInsurance
    ? `<small class="insurance-tax-notice">Versicherungssteuer für ${year}: ${num(insuranceTaxRateForYear(year))} %</small>`
    : "";
  let html = `<div class="content-panel"><div class="annual-entry ${isInsurance ? "insurance-annual " : ""}${hasMonthly ? "locked" : ""}">${annualFields}<small ${isInsurance ? "data-insurance-hint" : ""}>${hint}</small>${insuranceTaxNotice}</div><div class="monthly-wrap"><table class="monthly-table${isInsurance ? " insurance-table" : ""}"><thead><tr><th>Feld</th>${rows.map((r) => `<th>${r.monthName}${isInsurance ? insuranceHeader : ""}</th>`).join("")}<th>Jahr${isInsurance ? insuranceHeader : ""}</th></tr></thead><tbody>`;

  for (const col of monthlyCols) {
    const isTaxMonthly = col === "taxMonthly";
    const calc = !isTaxMonthly && calculatedCols.has(col);
    const label = isTaxMonthly ? "Steuer pro Monat (€)" : (headers[col] || col);
    html += `<tr class="${calc ? "calculated-row" : ""}"><td>${esc(label)}${calc ? " · berechnet" : ""}</td>`;
    rows.forEach((r, i) => {
      const value = isTaxMonthly ? r.taxMonthly : r[col];
      const lock = calc || (hasAnnual && (isTaxMonthly || insurancePremiumCols.includes(col)));
      if (isTaxMonthly) {
        html += `<td>${editing ? `<input type="number" step="0.01" data-tax-month="${i}" value="${value === "" || value === null || value === undefined ? "" : esc(round2(value))}" ${lock ? "disabled" : ""}>` : money(r.CO)}</td>`;
      } else if (col === "CE") {
        html += `<td data-insurance-total="${esc(label)}">${insurancePair(value, label)}</td>`;
      } else if (insurancePremiumCols.includes(col)) {
        const inputData = insuranceEditing ? `data-insurance-month="${i}" data-insurance-col="${col}"` : "";
        html += `<td>${insurancePair(value, `${label} ${r.monthName}`, inputData, lock)}</td>`;
      } else {
        html += `<td>${editing ? monthlyInput(col, value, i, lock) : displayMonthly(col, value)}</td>`;
      }
    });
    const paired = isInsurance && (col === "CE" || insurancePremiumCols.includes(col));
    html += (paired
      ? `<td data-insurance-year="${col}">${insurancePair(annualValue(col, v, rows), label)}</td>`
      : annualCell(col, v, rows)) + "</tr>";
  }
  html += "</tbody></table></div></div>";
  $("#tabContent").innerHTML = html;
  bindInputs();
  if (isInsurance) bindInsuranceInputs(v, annual, rows);

  $$('[data-tax-month]').forEach((el) => {
    const handler = () => {
      const row = v.monthly?.[year]?.[Number(el.dataset.taxMonth)];
      if (!row) return;
      row.taxMonthly = el.value === "" ? "" : round2(el.value);
      recalc(v, year);
      refreshAnnualDisplay(v);
    };
    el.oninput = handler;
    el.onchange = () => {
      handler();
      renderAnnualMonthly();
    };
  });

  const inp = $("#annualValue");
  if (inp) {
    const updateAnnual = () => {
      annual[annualKey] = inp.value === "" ? 0 : round2(inp.value);
      recalc(v, year);
      renderAnnualMonthly();
    };
    inp.oninput = () => {
      annual[annualKey] = inp.value === "" ? 0 : round2(inp.value);
      recalc(v, year);
      refreshAnnualDisplay(v);
    };
    inp.onchange = updateAnnual;
  }
  applyMutualLocks();
}

function bindInputs() {
  if (!editing || !draft) return;
  $$("[data-path]").forEach((el) => {
    const handler = (event) => {
      const parts = el.dataset.path.split(".");
      if (parts[0] !== "master" || !parts[1]) return;
      const col = parts[1];
      draft.master[col] = el.value;
      if (["LEASE_KM_MONTHLY", "LEASE_KM_ANNUAL", "LEASE_KM_TOTAL"].includes(col)) {
        draft.master.LEASE_KM_SOURCE = el.value === "" ? "" : col;
        syncLeasingKmLimits(draft, col);
      }
      if (["AY", "AZ"].includes(col)) syncLeasingKmLimits(draft, draft.master.LEASE_KM_SOURCE || "LEASE_KM_ANNUAL");
      // Leasingrate und interne Miete dürfen für unterschiedliche Zeiträume nebeneinander bestehen.
      for (const y of [2025, 2026, 2027, 2028, 2029, 2030])
        recalc(draft, String(y));
      if (event?.type === "change" && ["AW", "BA", "BB", "AY", "AZ", "LEASE_KM_MONTHLY", "LEASE_KM_ANNUAL", "LEASE_KM_TOTAL"].includes(col)) renderContent();
    };
    el.oninput = handler;
    el.onchange = handler;
  });
  $$("[data-month]").forEach((el) => {
    const handler = () => {
      const rows = draft.monthly?.[year];
      if (!rows) return;
      const row = rows[Number(el.dataset.month)],
        col = el.dataset.col;
      if (!row || !col) return;
      row[col] = el.value;
      recalc(draft, year);
      refreshAnnualDisplay(draft);
    };
    el.oninput = handler;
    el.onchange = handler;
  });
  applyMutualLocks();
}
function leasingDurationMonths(v) {
  const start = String(v?.master?.AY || ""), end = String(v?.master?.AZ || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) return 0;
  const a = new Date(start + "T00:00:00"), b = new Date(end + "T00:00:00");
  if (!Number.isFinite(a.getTime()) || !Number.isFinite(b.getTime()) || b <= a) return 0;
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) months -= 1;
  return Math.max(0, months);
}
function syncLeasingKmLimits(v, source) {
  if (!v?.master) return;
  const m = v.master, duration = leasingDurationMonths(v);
  const monthly = n(m.LEASE_KM_MONTHLY), annual = n(m.LEASE_KM_ANNUAL), total = n(m.LEASE_KM_TOTAL);
  if (source === "LEASE_KM_MONTHLY" && monthly > 0) {
    m.LEASE_KM_ANNUAL = round2(monthly * 12);
    m.LEASE_KM_TOTAL = duration > 0 ? round2(monthly * duration) : "";
  } else if (source === "LEASE_KM_ANNUAL" && annual > 0) {
    m.LEASE_KM_MONTHLY = round2(annual / 12);
    m.LEASE_KM_TOTAL = duration > 0 ? round2((annual / 12) * duration) : "";
  } else if (source === "LEASE_KM_TOTAL" && total > 0) {
    if (duration > 0) {
      m.LEASE_KM_MONTHLY = round2(total / duration);
      m.LEASE_KM_ANNUAL = round2((total / duration) * 12);
    } else {
      m.LEASE_KM_MONTHLY = "";
      m.LEASE_KM_ANNUAL = "";
    }
  } else if (duration > 0) {
    if (annual > 0) {
      m.LEASE_KM_MONTHLY = round2(annual / 12);
      m.LEASE_KM_TOTAL = round2((annual / 12) * duration);
    } else if (monthly > 0) {
      m.LEASE_KM_ANNUAL = round2(monthly * 12);
      m.LEASE_KM_TOTAL = round2(monthly * duration);
    }
  }
}
function applyMutualLocks() {
  if (!editing || !draft) return;
  if (activeTab === "finanzierung") {
    const leasing = $('[data-path="master.BA"]'),
      rent = $('[data-path="master.BB"]');
    if (leasing && rent) {
      leasing.disabled = false;
      rent.disabled = false;
    }
  }
  if (activeTab === "versicherung") {
    const annual = n(draft.annual?.[year]?.insuranceAnnual);
    const hasMonthly = hasMonthlyInsurance(draft.monthly[year]);
    $$("[data-insurance-annual]").forEach((el) => { el.disabled = hasMonthly; });
    $$("[data-insurance-month]").forEach((el) => { el.disabled = annual > 0; });
    const hint = $("[data-insurance-hint]");
    if (hint) {
      hint.closest(".annual-entry").classList.toggle("locked", hasMonthly);
      hint.textContent = insuranceHint(hasMonthly, annual > 0);
    }
  }
  if (activeTab === "steuern") {
    const annual = n(draft.annual?.[year]?.taxAnnual);
    const hasMonthly = (draft.monthly?.[year] || []).some((r) => n(r.taxMonthly) > 0);
    const annualInput = $("#annualValue");
    if (annualInput) annualInput.disabled = hasMonthly;
    $$("[data-tax-month]").forEach((el) => {
      el.disabled = annual > 0;
    });
  }
}

function formatValue(col, v) {
  if (v === "" || v === null || v === undefined) return "–";
  if (dateCols.has(col) && /^\d{4}-\d{2}-\d{2}$/.test(String(v)))
    return new Date(v + "T00:00:00").toLocaleDateString("de-DE");
  if (moneyCols.has(col)) return money(v);
  if (["LEASE_KM_MONTHLY", "LEASE_KM_ANNUAL", "LEASE_KM_TOTAL"].includes(col)) return `${num(v)} km`;
  if (typeof v === "boolean") return v ? "Ja" : "Nein";
  return esc(v);
}
const financingBaseline = "0000-01";
const financingMonthPattern = /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/;
const isLeaseFinancing = (kind) => /leasing|mietkauf/i.test(kind);
const isRentFinancing = (kind) => /kauf|miete/i.test(kind) && !isLeaseFinancing(kind);
const unknownFinancing = { kind: "", lease: null, rent: null };

function financingMonthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
function financingChangeMonth(dateValue) {
  if (typeof dateValue !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) return "";
  const date = new Date(dateValue + "T00:00:00.000Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dateValue) return "";
  date.setUTCMonth(date.getUTCMonth() + (date.getUTCDate() > 15 ? 1 : 0), 1);
  const month = date.toISOString().slice(0, 7);
  return financingMonthPattern.test(month) ? month : "";
}
function optionalFinancingAmount(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim().replace(",", ".");
  return text && Number.isFinite(Number(text)) ? Number(text) : null;
}
function financingSnapshot(master) {
  return {
    kind: String(master.AW || "").trim(),
    lease: optionalFinancingAmount(master.BA),
    rent: optionalFinancingAmount(master.BB),
  };
}
function financingHistoryInfo(v) {
  const raw = v.financingHistory;
  const periods = new Map();
  let issues = false;
  if (Array.isArray(raw)) {
    for (const period of raw) {
      const from = period?.from;
      if (typeof from !== "string" || (from !== financingBaseline && !financingMonthPattern.test(from))) {
        issues = true;
        continue;
      }
      const values = {
        kind: typeof period.values?.kind === "string" ? period.values.kind.trim() : "",
        lease: optionalFinancingAmount(period.values?.lease),
        rent: optionalFinancingAmount(period.values?.rent),
      };
      // Bei identischem Monat gilt wie bisher der letzte gespeicherte Eintrag.
      if (
        periods.has(from) || !period.values ||
        (isLeaseFinancing(values.kind) && values.lease === null) ||
        (isRentFinancing(values.kind) && values.rent === null) ||
        (!isLeaseFinancing(values.kind) && !isRentFinancing(values.kind) &&
          (values.kind || values.lease || values.rent))
      ) issues = true;
      // Normale Fortschreibungen dürfen einen bereits belegten Monat auch über die API nicht ersetzen.
      if (!periods.has(from) || period.appendOnly !== true) periods.set(from, values);
    }
  } else if (raw != null) {
    issues = true;
  }
  return {
    periods: [...periods].sort(([a], [b]) => a.localeCompare(b)),
    hasHistory: Array.isArray(raw) ? raw.length > 0 : raw != null,
    issues,
  };
}
function financingForMonth(v, year, index, history = financingHistoryInfo(v)) {
  const key = `${year}-${String(index + 1).padStart(2, "0")}`;
  if (!history.hasHistory) return financingSnapshot(v.master);
  let selected = unknownFinancing;
  for (const [from, values] of history.periods) {
    if (from > key) break;
    selected = values;
  }
  return selected;
}
function financingAmount(f) {
  if (isLeaseFinancing(f.kind)) return n(f.lease);
  if (isRentFinancing(f.kind)) return n(f.rent);
  return n(f.lease) || n(f.rent);
}
function takeoverMonth(previous, updated) {
  if (!isLeaseFinancing(previous.master.AW) || updated.master.AW !== "Kauf") return "";
  return financingChangeMonth(updated.master.AZ || previous.master.AZ);
}
function ensureFinancingHistory(previous, updated, selection) {
  const before = financingSnapshot(previous.master);
  const after = financingSnapshot(updated.master);
  if (JSON.stringify(before) === JSON.stringify(after) && !selection?.adoptMaster) return;

  const change = takeoverMonth(previous, updated) || selection?.month;
  if (!financingMonthPattern.test(change || ""))
    throw new Error("Bitte im Reiter Anschaffung / Finanzierung einen gültigen Monat auswählen.");
  const oldPeriods = previous.financingHistory;
  if (oldPeriods != null && !Array.isArray(oldPeriods))
    throw new Error("Die gespeicherte Finanzierungshistorie hat ein ungültiges Format und muss geprüft werden.");
  if (oldPeriods?.some((period) => period?.from === change))
    throw new Error("Für diesen Monat ist bereits eine Finanzierung gespeichert. Bitte einen anderen Gültigkeitsmonat wählen oder den vorhandenen Eintrag gezielt prüfen lassen.");

  // Die bisherigen Stammdaten bilden nur ohne gespeicherte Historie den Altbestand.
  const baseline = { from: financingBaseline, values: before };
  updated.financingHistory = [
    ...(oldPeriods?.length ? oldPeriods : [baseline]),
    { from: change, values: after, appendOnly: true },
  ];
}
function renderFinancingHistory(v) {
  const { periods, issues } = financingHistoryInfo(v);
  const latest = periods.at(-1)?.[1];
  const mismatch = latest && JSON.stringify(latest) !== JSON.stringify(financingSnapshot(v.master));
  const warnings = [
    issues ? "Die Finanzierungshistorie enthält fehlende, ungültige oder doppelte Angaben. Bitte prüfen Sie die gespeicherten Werte." : "",
    mismatch ? "Die Stammdaten weichen vom letzten gespeicherten Zeitraum ab. Für die Abrechnung gilt die Finanzierungshistorie." : "",
  ].filter(Boolean);
  const actions = isAdmin() && !editing;
  const rows = actions && Array.isArray(v.financingHistory)
    ? v.financingHistory.map((entry, index) => ({ from: entry?.from, values: entry?.values, index }))
        .sort((a, b) => String(a.from ?? "").localeCompare(String(b.from ?? "")))
    : periods.map(([from, values]) => ({from, values}));
  const now = new Date();
  const effective = financingForMonth(v, now.getFullYear(), now.getMonth());
  let html = '<section class="cost-settings"><h3>Finanzierungshistorie</h3>';
  html += `<p><strong>Finanzierung im ${esc(dashboardPeriodLabel(now))}</strong> · ${esc(financingValueLabel(effective))}</p>`;
  if (warnings.length) html += warnings.map((text) => `<p class="notice">${text}</p>`).join("");
  if (rows.length) {
    html += `<div class="monthly-wrap"><table class="monthly-table"><thead><tr><th>Gültig ab</th><th>Finanzierungsart</th><th>Leasingrate/Monat netto</th><th>Interne Miete/Monat netto</th>${actions ? "<th>Aktionen</th>" : ""}</tr></thead><tbody>${rows.map(({from, values, index}) =>
      `<tr><td>${esc(financingDateLabel(from))}</td><td>${esc(values?.kind || "–")}</td><td>${esc(financingAmountLabel(values?.lease))}</td><td>${esc(financingAmountLabel(values?.rent))}</td>${actions ? `<td><button type="button" class="link-btn" data-financing-action="edit" data-index="${index}">Bearbeiten</button> <button type="button" class="link-btn" data-financing-action="delete" data-index="${index}">Löschen</button></td>` : ""}</tr>`,
    ).join("")}</tbody></table></div>`;
  } else {
    html += `<p>${issues ? "Es ist kein datierbarer Finanzierungseintrag vorhanden." : "Die Finanzierungswerte stammen aus den Fahrzeug-Stammdaten."}</p>`;
  }
  if (editing && canWrite()) {
    const takeover = takeoverMonth(v, draft);
    html += `<div class="field"><label for="financingEffectiveMonth">Änderung gültig ab</label><input id="financingEffectiveMonth" type="month" value="${esc(takeover || financingEdit.month)}" ${takeover ? "disabled" : ""}><small>${takeover ? "Der Monat ergibt sich aus dem Leasingende." : "Dieser Monat gilt beim Speichern einer Änderung der Finanzierungsart oder der Beträge."}</small></div>`;
    if (mismatch || issues) {
      html += `<label><input type="checkbox" id="financingAdoptMaster" ${financingEdit.adoptMaster ? "checked" : ""}> Finanzierungswerte aus den Stammdaten ab dem gewählten Monat übernehmen</label>`;
    }
  }
  return html + "</section>";
}
function financingDateLabel(from) {
  if (from === financingBaseline) return "Altbestand";
  if (typeof from === "string" && financingMonthPattern.test(from))
    return dashboardPeriodLabel(new Date(from + "-01T00:00:00"));
  return `Ungültiger Monat (${from ?? "fehlt"})`;
}
function financingAmountLabel(value) {
  const amount = optionalFinancingAmount(value);
  return amount === null ? "–" : money(amount);
}
function financingValueLabel(values) {
  return `${values?.kind || "Keine Finanzierungsart"} · Leasingrate ${financingAmountLabel(values?.lease)} · Interne Miete ${financingAmountLabel(values?.rent)}`;
}
function financingEntryLabel(entry) {
  return `${financingDateLabel(entry?.from)} · ${financingValueLabel(entry?.values)}`;
}
function openFinancingCorrection(action, index) {
  const vehicle = current();
  if (!isAdmin() || editing || savingVehicle || !["edit", "delete"].includes(action)) return;
  if (!Array.isArray(vehicle?.financingHistory) || !Object.hasOwn(vehicle.financingHistory, index)) return;
  const entry = vehicle.financingHistory[index];
  const baseline = entry?.from === financingBaseline;
  const deleting = action === "delete";
  const values = entry?.values;
  const kindOptions = [...new Set([...dropdowns.AW, "Mietkauf", "Leasing", values?.kind].filter(Boolean))];
  financingCorrection = {
    action, index, vehicleId: vehicle.id, revision: financingRevision(vehicle),
    uid: currentUser.uid,
  };
  $("#financingCorrectionTitle").textContent = deleting ? "Finanzierungseintrag löschen" : "Finanzierungseintrag bearbeiten";
  $("#financingCorrectionSummary").textContent = `${vehicle.displayName} · ${financingEntryLabel(entry)}`;
  $("#financingCorrectionFallback").textContent = deleting && vehicle.financingHistory.length === 1
    ? `Anschließend gelten die Fahrzeug-Stammdaten: ${financingValueLabel(financingSnapshot(vehicle.master))}.`
    : deleting ? "Anschließend gilt in den betroffenen Monaten der vorhergehende gültige Eintrag. Liegt keiner vor, wird für diese Monate kein Finanzierungsbetrag angesetzt." : "";
  $("#financingCorrectionFields").innerHTML = deleting ? "" : `
    ${baseline ? '<p>Der Altbestand gilt vor dem ersten datierten Eintrag. Hier können seine Werte korrigiert werden.</p>' : `<label>Gültig ab<input name="from" type="month" value="${esc(typeof entry?.from === "string" && financingMonthPattern.test(entry.from) ? entry.from : "")}" required></label>`}
    <label>Finanzierungsart<select name="kind"><option value="">Keine Finanzierungsart</option>${kindOptions.map((kind) =>
      `<option value="${esc(kind)}" ${kind === values?.kind ? "selected" : ""}>${esc(kind)}</option>`,
    ).join("")}</select></label>
    <label>Leasingrate netto pro Monat<input name="lease" type="number" step="0.01" value="${esc(optionalFinancingAmount(values?.lease) ?? "")}"></label>
    <label>Interne Miete netto pro Monat<input name="rent" type="number" step="0.01" value="${esc(optionalFinancingAmount(values?.rent) ?? "")}"></label>`;
  $("#financingCorrectionReason").value = "";
  $("#financingCorrectionError").textContent = "";
  $("#financingCorrectionSubmit").textContent = deleting ? "Eintrag endgültig löschen" : "Korrektur speichern";
  openModal("financingCorrectionModal");
}
function correctedFinancingHistory(history, correction, fields) {
  const { action, index } = correction;
  const before = history[index];
  const reason = String(fields.get("reason") ?? "").trim();
  if (!reason || reason.length > 300) throw new Error("Bitte eine Begründung mit höchstens 300 Zeichen eingeben.");
  const periods = history.slice();
  if (action === "delete") {
    periods.splice(index, 1);
    return {periods, before, after: null, reason};
  }
  const from = before?.from === financingBaseline ? financingBaseline : String(fields.get("from") ?? "");
  if (from !== financingBaseline && !financingMonthPattern.test(from))
    throw new Error("Bitte einen gültigen Monat und ein gültiges Jahr eingeben.");
  if (history.some((entry, i) => i !== index && entry?.from === from))
    throw new Error("Für diesen Gültigkeitsmonat ist bereits ein anderer Eintrag gespeichert.");
  const kind = String(fields.get("kind") ?? "").trim();
  if (![...dropdowns.AW, "Mietkauf", "Leasing", "", before?.values?.kind].includes(kind))
    throw new Error("Bitte eine gültige Finanzierungsart auswählen.");
  const amounts = Object.fromEntries(["lease", "rent"].map((key) => {
    const raw = String(fields.get(key) ?? "").trim();
    const amount = optionalFinancingAmount(raw);
    if (raw && (amount === null || !/^[+-]?\d+(?:[.,]\d{1,2})?$/.test(raw)))
      throw new Error("Bitte gültige Monatsbeträge mit höchstens zwei Nachkommastellen eingeben.");
    return [key, amount];
  }));
  if (!kind && (amounts.lease || amounts.rent))
    throw new Error("Bitte zu den erfassten Beträgen eine Finanzierungsart auswählen.");
  const after = {...before, from, values: {...before?.values, kind, ...amounts}};
  if (financingRevision({master:{},financingHistory:[before]}) === financingRevision({master:{},financingHistory:[after]}))
    throw new Error("Es wurden keine Finanzierungswerte geändert.");
  periods[index] = after;
  return {periods, before, after, reason};
}
async function applyFinancingCorrection(correction, fields) {
  if (!isAdmin() || currentUser.uid !== correction.uid || editing ||
      selectedId !== correction.vehicleId || !["edit", "delete"].includes(correction.action))
    throw new Error("Diese Aktion ist nur für Administratoren in der geöffneten Fahrzeugkartei verfügbar.");
  const ref = doc(fleetDb, "vehicles", correction.vehicleId);
  const profileRef = doc(fleetDb, "users", correction.uid);
  return runTransaction(fleetDb, async (transaction) => {
    const profile = (await transaction.get(profileRef)).data();
    if (profile?.role !== "admin" || profile.active !== true)
      throw new Error("Für diese Korrektur ist eine aktive Administratorrolle erforderlich.");
    const latest = (await transaction.get(ref)).data();
    if (!latest || financingRevision(latest) !== correction.revision)
      throw new Error("Die Finanzierung wurde seit dem Öffnen geändert. Bitte Fahrzeugdaten neu laden und den Eintrag erneut prüfen.");
    if (!Array.isArray(latest.financingHistory) || !Object.hasOwn(latest.financingHistory, correction.index))
      throw new Error("Der ausgewählte Eintrag ist nicht mehr vorhanden.");
    const { periods, before, after, reason } = correctedFinancingHistory(latest.financingHistory, correction, fields);
    const deleting = correction.action === "delete";
    const audit = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      user: currentUser.email || correction.uid,
      action: deleting ? "Finanzierungseintrag gelöscht" : "Finanzierungseintrag korrigiert",
      details: `Vorher: ${financingEntryLabel(before)}. Nachher: ${deleting ? "Eintrag gelöscht" : financingEntryLabel(after)}. Begründung: ${reason}. Ursprungsdaten: ${JSON.stringify(before)}. Neue Daten: ${JSON.stringify(after)}.`,
    };
    const updated = {...latest, id: correction.vehicleId, financingHistory: periods, history: [audit, ...(latest.history || [])]};
    // Die Transaktion berechnet aus dem neuesten Fahrzeugstand, auch nach einer Wiederholung.
    normalizeVehicles([updated]);
    for (const year of Object.keys(updated.monthly)) recalc(updated, year);
    const changes = { financingHistory: periods, history: updated.history, monthly: updated.monthly };
    if (updated.master.AP !== undefined) changes["master.AP"] = updated.master.AP;
    transaction.update(ref, cleanForFirestore(changes));
    return updated;
  });
}
async function submitFinancingCorrection(event) {
  event.preventDefault();
  if (!financingCorrection || savingVehicle) return;
  const correction = financingCorrection;
  const fields = new FormData(event.currentTarget);
  const error = $("#financingCorrectionError");
  const submit = $("#financingCorrectionSubmit");
  savingVehicle = true;
  submit.disabled = true;
  error.textContent = "";
  try {
    const updated = await applyFinancingCorrection(correction, fields);
    const index = vehicles.findIndex((vehicle) => vehicle.id === correction.vehicleId);
    if (index >= 0) vehicles[index] = updated;
    financingCorrection = null;
    closeModal("financingCorrectionModal");
    renderList();
    if (selectedId === correction.vehicleId) {
      renderHeader();
      renderContent();
    }
  } catch (err) {
    error.textContent = err.message;
  } finally {
    savingVehicle = false;
    submit.disabled = false;
  }
}
function previousYearKm(v, y) {
  const rows = v.monthly[String(Number(y) - 1)] || [];
  return n([...rows].reverse().find((r) => n(r.BJ) > 0)?.BJ);
}
function recalc(v, y) {
  const rows = v.monthly[y] || [],
    annual = v.annual?.[y] || { insuranceAnnual: 0, taxAnnual: 0 };
  let lastKnown = previousYearKm(v, y) || n(v.master.BH);
  const financingVehicle = v === draft ? current() : v;
  const history = financingHistoryInfo(financingVehicle);
  rows.forEach((r, i) => {
    const financing = financingForMonth(financingVehicle, y, i, history);
    const leased = isLeaseFinancing(financing.kind);
    const rented = isRentFinancing(financing.kind);
    const km = n(r.BJ);
    r.BL = round2(km > 0 ? Math.max(0, km - lastKnown) : 0);
    if (km > 0) lastKnown = km;
    r.BP = round2(r.BL > 0 ? (n(r.BO) / r.BL) * 100 : 0);
    r.BQ = round2(r.BL > 0 ? n(r.BR) / r.BL : 0);
    const annualInsurance = n(annual.insuranceAnnual);
    r.CD = annualInsurance;
    r.CE = round2(
      annualInsurance > 0 ? annualInsurance / 12 : n(r.BY) + n(r.BZ) + n(r.CB),
    );
    const annualTax = n(annual.taxAnnual);
    r.CN = annualTax;
    r.CO = round2(annualTax > 0 ? annualTax / 12 : n(r.taxMonthly));
    r.DH = round2(n(r.CU) + n(r.CY) + n(r.DC) + n(r.DG));
    const ownerSame = (v.master.AN || "") === (v.master.AO || "");
    const shelf =
      String(v.master.AC).toLowerCase() === "ja" && n(v.master.AE) > 0
        ? n(v.master.AD) / n(v.master.AE)
        : 0;
    const buy = n(v.master.BF) > 0 ? n(v.master.AV) / n(v.master.BF) : 0;
    const fixedBuy = buy + shelf + r.CE + r.CO + n(r.CQ),
      fixedLease = n(financing.lease) + shelf + r.CE + r.CO + n(r.CQ),
      fixedRent = n(financing.rent) + shelf + r.CE + r.CO + n(r.CQ);
    r.DS = round2(fixedBuy);
    r.DT = round2(fixedLease);
    r.DU = round2(fixedRent);
    const workshop = n(r.CU) + n(r.CY) + n(r.DC) + n(r.DG),
      fuel = n(r.BR);
    r.DJ = round2(ownerSame && buy > 0 ? fixedBuy + workshop + fuel : 0);
    r.DK = round2(
      ownerSame && leased ? fixedLease + workshop + fuel : 0,
    );
    r.DL = round2(
      ownerSame && rented ? fixedRent + workshop + fuel : 0,
    );
    const baseCharge = calcCharge(v, r, y, i, financing);
    r.DW = round2(baseCharge);
    r.DM = round2(!ownerSame ? baseCharge : 0);
    r.DN = round2(
      !ownerSame && buy > 0 ? Math.max(0, fixedBuy - baseCharge) : 0,
    );
    r.DO = round2(
      !ownerSame && leased
        ? Math.max(0, fixedLease - baseCharge)
        : 0,
    );
    r.DP = round2(
      !ownerSame && rented
        ? Math.max(0, fixedRent - baseCharge)
        : 0,
    );
    const ownerCost = leased ? r.DK : rented ? r.DL : r.DJ;
    r.DQ = round2(r.BL > 0 ? ownerCost / r.BL : 0);
    r.DR = round2(r.BL > 0 ? r.DM / r.BL : 0);
  });
  const annualKm = round2(rows.reduce((a, r) => a + n(r.BL), 0)),
    annualFuel = round2(rows.reduce((a, x) => a + n(x.BR), 0));
  rows.forEach((r) => {
    r.BM = annualKm;
    r.BS = annualFuel;
  });
  const now = new Date();
  if (String(now.getFullYear()) === String(y))
    v.master.AP = rows[now.getMonth()]?.DW || 0;
}
function calcCharge(v, r, year, monthIndex, financing = financingForMonth(v, year, monthIndex)) {
  if ((v.master.AN || "") === (v.master.AO || "")) return 0;
  const s = v.costSettings || costDefaults;
  let base = 0;
  if (s.financing) base += financingAmount(financing);
  if (
    s.shelf &&
    String(v.master.AC).toLowerCase() === "ja" &&
    n(v.master.AE) > 0
  )
    base += n(v.master.AD) / n(v.master.AE);
  if (s.insurance) base += n(r.CE);
  if (s.tax) base += n(r.CO);
  if (s.service) base += n(r.CQ);
  if (s.workshop) base += n(r.CU) + n(r.CY) + n(r.DC) + n(r.DG);
  if (s.fuel) base += n(r.BR);
  return round2(base * (1 + n(r.DV) / 100));
}
const annualSumCols = new Set([
  "BO", "BR", "BY", "BZ", "CB", "CQ", "CU", "CY", "DC", "DG",
  "DJ", "DK", "DL", "DM", "DN", "DO", "DP", "DS", "DT", "DU", "DW",
]);

function recordedNumber(value) {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (String(value).trim() === "") return null;
  const amount = Number(String(value).replace(",", "."));
  return Number.isFinite(amount) ? amount : null;
}

function sumRecorded(rows, col) {
  const values = rows.map((row) => recordedNumber(row[col])).filter((value) => value !== null);
  return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
}

function lastRecorded(rows, col) {
  return [...rows].reverse().find((row) => recordedNumber(row[col]) !== null);
}

function hasMileageBaseline(v, y) {
  const takeoverKm = recordedNumber(v.master.BH);
  const takeoverDate = String(v.master.BI ?? "");
  return previousYearKm(v, y) > 0 ||
    (takeoverKm !== null && takeoverKm >= 0 &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(takeoverDate) || takeoverDate.slice(0, 4) <= y));
}

function mileageNotice(v) {
  return hasMileageBaseline(v, year) ? "" :
    '<div class="notice"><strong>Hinweis zur Jahreslaufleistung</strong><br>Für das ausgewählte Jahr liegt kein Anfangskilometerstand vor. Die berechnete Jahreslaufleistung kann daher vom tatsächlich gefahrenen Kilometerumfang abweichen. Dies kann sich auch auf laufleistungsabhängige Auswertungen, insbesondere die Kosten pro Kilometer und Verbrauchswerte, auswirken.</div>';
}

function annualFuelRatio(rows, col, factor) {
  let total = 0;
  let km = 0;
  let intervalStart = 0;
  rows.forEach((row, index) => {
    if (n(row.BJ) <= 0) return;
    // Eine Ablesung kann mehrere Monate seit der letzten Ablesung abdecken.
    const values = rows.slice(intervalStart, index + 1).map((month) => recordedNumber(month[col]));
    if (values.every((value) => value !== null)) {
      total += values.reduce((sum, value) => sum + value, 0);
      km += n(row.BL);
    }
    intervalStart = index + 1;
  });
  return km > 0 ? total / km * factor : null;
}

function annualMileage(rows) {
  return lastRecorded(rows, "BJ") ? sumRecorded(rows, "BL") : null;
}

function ownerCosts(rows, includeDifferentUser = true) {
  return rows.reduce((sum, row) => sum + n(row.DJ) + n(row.DK) + n(row.DL) +
    (includeDifferentUser ? n(row.DN) + n(row.DO) + n(row.DP) : 0), 0);
}

function annualValue(col, v, rows) {
  switch (col) {
    case "BH":
    case "BI": {
      const takeover = recordedNumber(v.master.BH) !== null ? v.master : lastRecorded(rows, "BH");
      return col === "BH" ? recordedNumber(takeover?.BH) : takeover?.BI;
    }
    case "BJ": return recordedNumber(lastRecorded(rows, "BJ")?.BJ);
    case "BK": return lastRecorded(rows, "BJ")?.BK;
    case "BL": return annualMileage(rows);
    case "BP": return annualFuelRatio(rows, "BO", 100);
    case "BQ": return annualFuelRatio(rows, "BR", 1);
    case "BV": return [...rows].reverse().find((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.BV))?.BV;
    case "CA":
    case "CC": return recordedNumber(lastRecorded(rows, col)?.[col]);
    case "CE": {
      const amount = n(v.annual?.[year]?.insuranceAnnual);
      return amount > 0 ? amount : sumRecorded(rows.filter((row) =>
        ["BY", "BZ", "CB"].some((key) => recordedNumber(row[key]) !== null)), "CE");
    }
    case "taxMonthly": {
      const amount = n(v.annual?.[year]?.taxAnnual);
      return amount > 0 ? amount : sumRecorded(rows, col);
    }
    case "DH": return sumRecorded(rows.filter((row) =>
      ["CU", "CY", "DC", "DG"].some((key) => recordedNumber(row[key]) !== null)), col);
    case "DQ":
    case "DR": {
      const km = annualMileage(rows);
      return km > 0 ? (col === "DQ" ? ownerCosts(rows, false) : sumRecorded(rows, "DM")) / km : null;
    }
    default: return annualSumCols.has(col) ? sumRecorded(rows, col) : null;
  }
}

function displayAnnual(col, v, rows) {
  const value = annualValue(col, v, rows);
  if (dateCols.has(col)) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatValue(col, value) : "–";
  }
  if (!Number.isFinite(value)) return "–";
  return moneyCols.has(col) || col === "taxMonthly" ? money(value) : num(value);
}

function annualCell(col, v, rows) {
  return `<td data-annual-col="${col}">${displayAnnual(col, v, rows)}</td>`;
}

function refreshAnnualDisplay(v) {
  const rows = v.monthly[year];
  $$("[data-annual-col]").forEach((cell) => {
    cell.textContent = displayAnnual(cell.dataset.annualCol, v, rows);
  });
  $$("[data-insurance-year]").forEach((cell) => {
    const col = cell.dataset.insuranceYear;
    cell.innerHTML = insurancePair(annualValue(col, v, rows), headers[col] || col);
  });
  const notice = $("#mileageNotice");
  if (notice) notice.innerHTML = mileageNotice(v);
  const summary = $("#annualCostSummary");
  if (summary) summary.innerHTML = costSummary(rows);
}

function renderMonthly() {
  const v = working();
  recalc(v, year);
  const rows = v.monthly[year];
  if (activeTab === "wartung") return renderWorkshopMonthly(v, rows);
  const cols = sections[activeTab].filter((col) => col !== "BM" && col !== "BS");
  let html = '<div class="content-panel">';
  if (activeTab === "laufleistung") html += `<div id="mileageNotice">${mileageNotice(v)}</div>`;
  if (activeTab === "kosten") {
    html += costSettings(v);
    const diff = (v.master.AN || "") !== (v.master.AO || "");
    html += `<div class="notice ${diff ? "" : "ok"}">${diff ? "Eigentümer und Nutzer sind unterschiedlich. Monatliche Verrechnungsbeträge werden berechnet." : "Eigentümer und Nutzer sind identisch. Ein interner Verrechnungsbetrag ist nicht erforderlich."}</div>`;
  }
  html +=
    '<div class="monthly-wrap"><table class="monthly-table"><thead><tr><th>Feld</th>' +
    rows.map((r) => `<th>${r.monthName}</th>`).join("") +
    "<th>Jahr</th></tr></thead><tbody>";
  for (const col of cols) {
    const calc = calculatedCols.has(col);
    html += `<tr class="${calc ? "calculated-row" : ""}"><td>${esc(headers[col] || col)}${calc ? " · berechnet" : ""}</td>`;
    rows.forEach((r, i) => {
      html += `<td>${editing ? monthlyInput(col, r[col], i, calc) : displayMonthly(col, r[col])}</td>`;
    });
    html += annualCell(col, v, rows) + "</tr>";
  }
  html += "</tbody></table></div>";
  if (activeTab === "kosten") html += `<div id="annualCostSummary">${costSummary(rows)}</div>`;
  html += "</div>";
  $("#tabContent").innerHTML = html;
  bindInputs();
  bindCostSettings();
  applyMutualLocks();
}
function renderWorkshopMonthly(v, rows) {
  const groups = [
    ["CR", "CS", "CU"],
    ["CV", "CW", "CY"],
    ["CZ", "DA", "DC"],
    ["DD", "DE", "DG"],
  ];
  let html =
    '<div class="content-panel"><div class="monthly-wrap"><table class="monthly-table workshop-table"><thead><tr><th>Werkstattbesuch / Feld</th>' +
    rows.map((r) => `<th>${r.monthName}</th>`).join("") +
    "<th>Jahr</th></tr></thead><tbody>";
  html += workshopRow(v, "CQ", "Wartungs-/Servicevertrag €/Monat", rows, false);
  groups.forEach((g, idx) => {
    html += `<tr class="workshop-divider"><td colspan="14">Werkstattbesuch ${idx + 1}</td></tr>`;
    html += workshopRow(v, g[0], "Name der Werkstatt", rows, false);
    html += workshopRow(v, g[1], "Kurzbeschreibung", rows, false);
    html += workshopRow(v, g[2], "Kosten netto (€)", rows, false);
  });
  html += workshopRow(v, "DH", "Werkstattkosten gesamt (€)", rows, true);
  html += "</tbody></table></div></div>";
  $("#tabContent").innerHTML = html;
  bindInputs();
}
function workshopRow(v, col, label, rows, calc) {
  let html = `<tr class="${calc ? "calculated-row" : ""}"><td>${esc(label)}${calc ? " · berechnet" : ""}</td>`;
  rows.forEach((r, i) => {
    html += `<td>${editing ? monthlyInput(col, r[col], i, calc) : displayMonthly(col, r[col])}</td>`;
  });
  return html + annualCell(col, v, rows) + "</tr>";
}
function monthlyInput(col, val, i, disabled) {
  if (dropdowns[col])
    return `<select data-month="${i}" data-col="${col}" ${disabled ? "disabled" : ""}><option value=""></option>${dropdowns[col].map((x) => `<option ${String(val) === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>`;
  const type = dateCols.has(col)
    ? "date"
    : moneyCols.has(col) || ["BH", "BJ", "BL", "BM", "BO", "BP"].includes(col)
      ? "number"
      : "text";
  const shown =
    type === "number" && val !== "" && val !== null && val !== undefined
      ? round2(val)
      : val;
  return `<input data-month="${i}" data-col="${col}" type="${type}" ${type === "number" ? 'step="0.01"' : ""} value="${esc(shown)}" ${disabled ? "disabled" : ""}>`;
}
function displayMonthly(col, v) {
  if (v === "" || v === null || v === undefined) return "–";
  return moneyCols.has(col) ? money(v) : num(v);
}
function costSettings(v) {
  const s = v.costSettings || costDefaults;
  return `<div class="cost-settings"><h3>Zu verrechnende Kosten auswählen</h3><div class="cost-options">${[
    ["financing", "Anschaffung / Finanzierung"],
    ["shelf", "Regalsystem"],
    ["insurance", "Versicherung"],
    ["tax", "Steuern"],
    ["service", "Wartungs-/Servicevertrag"],
    ["workshop", "Werkstattkosten"],
    ["fuel", "Kraftstoff & Energie"],
  ]
    .map(
      ([k, l]) =>
        `<label><input type="checkbox" data-cost="${k}" ${s[k] ? "checked" : ""} ${editing ? "" : "disabled"}>${l}</label>`,
    )
    .join("")}</div></div>`;
}
function costSummary(rows) {
  const km = annualMileage(rows);
  const owner = ownerCosts(rows);
  const user = sumRecorded(rows, "DM") ?? 0;
  const perKm = (amount) => km > 0 ? money(amount / km) : "–";
  return `<div class="summary-box">
    <div>Interne Verrechnung ${year}<strong>${money(sumRecorded(rows, "DW") ?? 0)}</strong></div>
    <div>Gesamtlaufleistung<strong>${km === null ? "–" : `${num(km)} km`}</strong></div>
    <div>Gesamtkosten Eigentümer<strong>${money(owner)}</strong></div>
    <div>Gesamtkosten Nutzer<strong>${money(user)}</strong></div>
    <div>Kosten Eigentümer / km<strong>${perKm(owner)}</strong></div>
    <div>Kosten Nutzer / km<strong>${perKm(user)}</strong></div>
    <div>Durchschnittliche Gesamtkosten / Jahr / km<strong>${perKm(owner + user)}</strong></div>
  </div>`;
}
function bindCostSettings() {
  $$("[data-cost]").forEach(
    (el) =>
      (el.onchange = () => {
        draft.costSettings = {
          ...(draft.costSettings || costDefaults),
          [el.dataset.cost]: el.checked,
        };
        recalc(draft, year);
        renderContent();
      }),
  );
}
function financingRevision(v) {
  // Firestore liefert die Schlüssel von Maps nicht zwingend in derselben Reihenfolge.
  return JSON.stringify(
    [financingSnapshot(v.master), v.master.AZ || "", v.financingHistory ?? null],
    (_, value) => value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
      : value,
  );
}
async function saveEdits() {
  if (savingVehicle) return;
  savingVehicle = true;
  showLoading("Fahrzeug speichern", "Änderungen werden geprüft und gespeichert …");
  await waitForLoadingPaint();
  try {
    if (!canWrite())
      throw new Error("Für diese Aktion fehlt die Berechtigung.");
    if (!editing || !draft)
      throw new Error("Es ist kein Bearbeitungsdatensatz vorhanden.");
    const index = vehicles.findIndex((v) => v.id === selectedId);
    if (index < 0) throw new Error("Das Fahrzeug wurde nicht gefunden.");
    const previous = vehicles[index];
    const updated = structuredClone(draft);
    ensureFinancingHistory(previous, updated, financingEdit);
    for (const y of [2025, 2026, 2027, 2028, 2029, 2030])
      recalc(updated, String(y));
    updated.displayName =
      [updated.master.F, updated.master.G].filter(Boolean).join("-") ||
      updated.master.G ||
      updated.master.L ||
      "Neues Fahrzeug";
    updated.ownerDiffers = Boolean(
      updated.master.AN && updated.master.AO && updated.master.AN !== updated.master.AO,
    );
    addHistory(
      updated,
      "Fahrzeugdaten gespeichert",
      `Änderungen im Reiter ${tabs.find((t) => t[0] === activeTab)?.[1] || activeTab}`,
    );
    const vehicleRef = doc(fleetDb, "vehicles", updated.id);
    const previousFinancing = financingRevision(previous);
    await runTransaction(fleetDb, async (transaction) => {
      const latest = await transaction.get(vehicleRef);
      if (!latest.exists() || financingRevision(latest.data()) !== previousFinancing)
        throw new Error("Die Finanzierung wurde seit dem Laden geändert. Bitte Fahrzeugdaten neu laden und die Änderung erneut prüfen.");
      transaction.set(vehicleRef, cleanForFirestore(updated));
    });
    vehicles[index] = updated;
    editing = false;
    draft = null;
    toggleEdit();
    renderHeader();
    renderList();
    renderContent();
  } catch (err) {
    console.error(err);
    alert("Die Änderungen konnten nicht gespeichert werden: " + err.message);
  } finally {
    savingVehicle = false;
    hideLoading();
  }
}
function archiveVehicle() {
  if (!canWrite()) return alert("Für diese Aktion fehlt die Berechtigung.");
  const v = draft;
  v.archived = !v.archived;
  if (v.archived) v.active = false;
  addHistory(
    v,
    v.archived ? "Fahrzeug archiviert" : "Fahrzeug aus Archiv geholt",
    "Statusänderung",
  );
  saveEdits();
  currentView = v.archived ? "archive" : "all";
  $$("#viewSwitch button").forEach((x) =>
    x.classList.toggle("active", x.dataset.view === currentView),
  );
  renderList();
}
async function deleteVehicle() {
  if (!isAdmin()) return alert("Nur Administratoren dürfen Fahrzeuge löschen.");
  if (
    !confirm(
      "Fahrzeug endgültig löschen? Dieser Vorgang kann nicht rückgängig gemacht werden.",
    )
  )
    return;
  showLoading("Fahrzeug löschen", "Fahrzeug wird aus Firestore entfernt …");
  try {
    await deleteDoc(doc(fleetDb, "vehicles", selectedId));
    vehicles = vehicles.filter((v) => v.id !== selectedId);
    showDashboard();
  } finally {
    hideLoading();
  }
}
async function addVehicle(e) {
  e.preventDefault();
  if (!canWrite()) return alert("Für diese Aktion fehlt die Berechtigung.");
  const f = new FormData(e.target),
    master = {
      F: f.get("prefix"),
      G: f.get("plate"),
      I: f.get("brand"),
      J: f.get("model"),
      K: f.get("type"),
      L: f.get("vin"),
      AN: "TP Holding",
      AO: "TP Holding",
    };
  const v = {
    id: crypto.randomUUID(),
    position: vehicles.length + 1,
    active: true,
    archived: false,
    displayName: [master.F, master.G].filter(Boolean).join("-") || master.G,
    master,
    monthly: {},
    appointments: [],
    documents: [],
    history: [],
    annual: {},
    costSettings: { ...costDefaults },
  };
  for (const y of [2025, 2026, 2027, 2028, 2029, 2030]) {
    v.monthly[String(y)] = createMonths(y);
    v.annual[String(y)] = { insuranceAnnual: 0, taxAnnual: 0 };
  }
  addHistory(v, "Fahrzeug angelegt", "Neuer Fahrzeugdatensatz");
  showLoading("Fahrzeug anlegen", "Neuer Fahrzeugdatensatz wird gespeichert …");
  try {
    vehicles.unshift(v);
    await persistVehicle(v, true);
    closeModal("vehicleModal");
    e.target.reset();
    selectVehicle(v.id);
    editing = true;
    draft = structuredClone(v);
    financingEdit = { month: financingMonthKey(new Date()), adoptMaster: false };
    toggleEdit();
    renderContent();
  } finally {
    hideLoading();
  }
}
function renderAppointments() {
  const v = working(),
    list = [...(v.appointments || [])].sort((a, b) =>
      String(a.date).localeCompare(String(b.date)),
    ),
    today = isoToday();
  const writable = canWrite();
  $("#tabContent").innerHTML =
    `<div class="content-panel"><div class="appointments-head"><div><h3>Termine</h3><small>${list.filter((x) => !x.done).length} offen · ${list.filter((x) => x.done).length} erledigt</small></div>${writable ? '<button id="addAppointment">+ Termin</button>' : ""}</div><div class="appointment-list">${list.length ? list.map((a) => `<div class="appointment ${a.done ? "done" : ""} ${!a.done && a.date < today ? "overdue" : ""}"><div><strong>${formatDate(a.date)}</strong><small>${esc(a.type || "Termin")}</small></div><div class="desc"><strong>${esc(a.description || "Ohne Beschreibung")}</strong><small>${esc(a.workshop || "Keine Werkstatt")}</small></div><div>${a.mileage ? num(a.mileage) + " km" : "–"}</div>${writable ? `<div class="appointment-actions"><button class="success" data-done="${a.id}">${a.done ? "Öffnen" : "Erledigt"}</button><button class="danger" data-delete="${a.id}">Löschen</button></div>` : "<div></div>"}</div>`).join("") : "<p>Noch keine Termine vorhanden.</p>"}</div></div>`;
  if (writable)
    $("#addAppointment").onclick = () => openModal("appointmentModal");
  $$("[data-done]").forEach(
    (b) =>
      (b.onclick = async () => {
        const target = working();
        const a = target.appointments.find((x) => x.id === b.dataset.done);
        if (!a) return;
        a.done = !a.done;
        addHistory(
          target,
          a.done ? "Termin erledigt" : "Termin wieder geöffnet",
          `${a.type} am ${formatDate(a.date)}`,
        );
        if (!editing) {
          showLoading("Termin aktualisieren", "Terminstatus wird gespeichert …");
          try {
            await persistVehicle(target);
          } finally {
            hideLoading();
          }
        }
        renderAppointments();
      }),
  );
  $$("[data-delete]").forEach(
    (b) =>
      (b.onclick = async () => {
        if (!confirm("Termin wirklich löschen?")) return;
        const target = working(),
          a = target.appointments.find((x) => x.id === b.dataset.delete);
        target.appointments = target.appointments.filter(
          (x) => x.id !== b.dataset.delete,
        );
        addHistory(
          target,
          "Termin gelöscht",
          a ? `${a.type} am ${formatDate(a.date)}` : "",
        );
        if (!editing) {
          showLoading("Termin löschen", "Termin wird gespeichert …");
          try {
            await persistVehicle(target);
          } finally {
            hideLoading();
          }
        }
        renderAppointments();
      }),
  );
}
async function addAppointment(e) {
  e.preventDefault();
  if (!canWrite()) return alert("Für diese Aktion fehlt die Berechtigung.");
  const f = new FormData(e.target),
    v = working();
  if (!v) return alert("Bitte zuerst ein Fahrzeug auswählen.");
  const date = String(f.get("date") || "");
  if (!date) return alert("Bitte ein Termindatum eingeben.");
  const a = {
    id: crypto.randomUUID(),
    type: String(f.get("type") || "Termin"),
    date,
    workshop: String(f.get("workshop") || ""),
    mileage: round2(f.get("mileage")),
    description: String(f.get("description") || ""),
    done: false,
  };
  v.appointments = v.appointments || [];
  v.appointments.push(a);
  addHistory(v, "Termin angelegt", `${a.type} am ${formatDate(a.date)}`);
  showLoading("Termin speichern", "Termin wird übernommen …");
  try {
    if (!editing) await persistVehicle(v);
    e.target.reset();
    closeModal("appointmentModal");
    renderAppointments();
  } finally {
    hideLoading();
  }
}
function formatDate(v) {
  return v
    ? new Date(v + "T00:00:00").toLocaleDateString("de-DE")
    : "Ohne Datum";
}
async function renderDamageRegulation() {
  const v = current(),
    files = v.damageFiles || [];
  const writable = canWrite();
  $("#tabContent").innerHTML =
    `<div class="content-panel"><div class="documents-head"><div><h3>Schadenregulierung</h3><small>${files.length} Datei(en) zum Schadenfall, gespeichert im zentralen KalkPro-Storage</small></div></div>${writable ? '<div class="upload-box"><strong>Dokumente und Fotos zur Schadenregulierung hinzufügen</strong><p>Fotos bis 5 MB sowie PDF-, Word-, Excel-, PowerPoint- und Textdateien bis 10 MB.</p><input id="damageFileUpload" type="file" multiple accept="image/jpeg,image/png,image/webp,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf,.odt,.ods,.odp"></div>' : ""}<div class="document-list">${files.length ? files.map((f) => `<div class="document-row"><div class="${String(f.contentType || "").startsWith("image/") ? "" : "doc-icon"}">${String(f.contentType || "").startsWith("image/") ? "🖼️" : "📄"}</div><div><strong>${esc(f.name)}</strong><small>${new Date(f.uploadedAt).toLocaleString("de-DE")} · ${Math.round(n(f.size) / 1024)} KB</small></div><div>${esc(f.category || "Schadendokument")}</div><div class="document-actions"><button data-open-damage-file="${f.id}">Öffnen</button>${writable ? `<button class="danger" data-delete-damage-file="${f.id}">Löschen</button>` : ""}</div></div>`).join("") : "<p>Noch keine Dokumente oder Fotos zur Schadenregulierung vorhanden.</p>"}</div></div>`;

  if (writable) $("#damageFileUpload").onchange = uploadDamageFiles;
  $$('[data-open-damage-file]').forEach((b) =>
    (b.onclick = async () => {
      try {
        const file = v.damageFiles.find((x) => x.id === b.dataset.openDamageFile);
        if (!file) return;
        showLoading("Datei öffnen", `${file.name} wird vorbereitet …`);
        const getUrls = httpsCallable(blazeFunctions, "getFleetVehicleFileUrls");
        const result = await getUrls({
          idToken: await fleetAuth.currentUser.getIdToken(),
          vehicleId: v.id,
          paths: [file.path],
        });
        const url = result.data?.files?.[0]?.url;
        if (!url) throw new Error("Datei konnte nicht geöffnet werden.");
        window.open(url, "_blank");
      } catch (err) {
        console.error(err);
        alert(err.message || "Datei konnte nicht geöffnet werden.");
      } finally {
        hideLoading();
      }
    }),
  );
  $$('[data-delete-damage-file]').forEach((b) =>
    (b.onclick = async () => {
      if (!confirm("Datei zur Schadenregulierung wirklich löschen?")) return;
      try {
        const file = v.damageFiles.find((x) => x.id === b.dataset.deleteDamageFile);
        if (!file) return;
        showLoading("Datei löschen", `${file.name} wird gelöscht …`);
        const del = httpsCallable(blazeFunctions, "deleteFleetVehicleFile");
        await del({
          idToken: await fleetAuth.currentUser.getIdToken(),
          vehicleId: v.id,
          path: file.path,
        });
        v.damageFiles = v.damageFiles.filter((x) => x.id !== file.id);
        addHistory(v, "Schadendatei gelöscht", file.name);
        await persistVehicle(v);
        renderDamageRegulation();
      } catch (err) {
        console.error(err);
        alert(err.message || "Datei konnte nicht gelöscht werden.");
      } finally {
        hideLoading();
      }
    }),
  );
}

async function uploadDamageFiles(e) {
  if (!canWrite()) return alert("Für diese Aktion fehlt die Berechtigung.");
  const input = e.target;
  input.disabled = true;
  const filesToUpload = Array.from(input.files || []);
  showLoading("Schadendateien hochladen", `${filesToUpload.length} Datei(en) werden vorbereitet …`, 0);
  await waitForLoadingPaint();
  try {
    const v = current();
    for (let i = 0; i < filesToUpload.length; i++) {
      const file = filesToUpload[i];
      updateLoading(`Datei ${i + 1} von ${filesToUpload.length}: ${file.name}`, (i / Math.max(1, filesToUpload.length)) * 90);
      const base64Data = await fileToBase64(file);
      const upload = httpsCallable(blazeFunctions, "uploadFleetVehicleFile");
      const result = await upload({
        idToken: await fleetAuth.currentUser.getIdToken(),
        vehicleId: v.id,
        fileName: file.name,
        contentType: file.type || "application/octet-stream",
        base64Data,
      });
      const meta = result.data?.file;
      if (!meta) throw new Error(`Upload von ${file.name} ohne Rückmeldung.`);
      meta.category = String(meta.contentType || "").startsWith("image/") ? "Schadenfoto" : "Schadendokument";
      v.damageFiles = v.damageFiles || [];
      v.damageFiles.push(meta);
      addHistory(v, "Schadendatei hochgeladen", file.name);
    }
    updateLoading("Dateimetadaten werden gespeichert …", 95);
    await persistVehicle(v);
    updateLoading("Upload abgeschlossen.", 100);
    await renderDamageRegulation();
  } catch (err) {
    console.error(err);
    alert(err.message || "Upload fehlgeschlagen.");
  } finally {
    input.disabled = false;
    input.value = "";
    hideLoading();
  }
}

async function renderDocuments() {
  const v = current(),
    files = v.documents || [];
  const writable = canWrite();
  $("#tabContent").innerHTML =
    `<div class="content-panel"><div class="documents-head"><div><h3>Dokumente und Fotos</h3><small>${files.length} Datei(en), gespeichert im zentralen KalkPro-Storage</small></div></div>${writable ? '<div class="upload-box"><strong>Dateien hinzufügen</strong><p>Fotos bis 5 MB sowie PDF-, Word-, Excel-, PowerPoint- und Textdateien bis 10 MB.</p><input id="fileUpload" type="file" multiple accept="image/jpeg,image/png,image/webp,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.rtf,.odt,.ods,.odp"></div>' : ""}<div class="document-list">${files.length ? files.map((f) => `<div class="document-row"><div class="${String(f.contentType || "").startsWith("image/") ? "" : "doc-icon"}">${String(f.contentType || "").startsWith("image/") ? "🖼️" : "📄"}</div><div><strong>${esc(f.name)}</strong><small>${new Date(f.uploadedAt).toLocaleString("de-DE")} · ${Math.round(n(f.size) / 1024)} KB</small></div><div>${esc(f.category || "Dokument")}</div><div class="document-actions"><button data-open-file="${f.id}">Öffnen</button>${writable ? `<button class="danger" data-delete-file="${f.id}">Löschen</button>` : ""}</div></div>`).join("") : "<p>Noch keine Dokumente oder Fotos vorhanden.</p>"}</div></div>`;
  if (writable) $("#fileUpload").onchange = uploadFiles;
  $$("[data-open-file]").forEach(
    (b) =>
      (b.onclick = async () => {
        try {
          const file = v.documents.find((x) => x.id === b.dataset.openFile);
          if (!file) return;
          showLoading("Datei öffnen", `${file.name} wird vorbereitet …`);
          const getUrls = httpsCallable(
            blazeFunctions,
            "getFleetVehicleFileUrls",
          );
          const result = await getUrls({
            idToken: await fleetAuth.currentUser.getIdToken(),
            vehicleId: v.id,
            paths: [file.path],
          });
          const url = result.data?.files?.[0]?.url;
          if (!url) throw new Error("Datei konnte nicht geöffnet werden.");
          window.open(url, "_blank");
        } catch (err) {
          console.error(err);
          alert(err.message || "Datei konnte nicht geöffnet werden.");
        } finally {
          hideLoading();
        }
      }),
  );
  $$("[data-delete-file]").forEach(
    (b) =>
      (b.onclick = async () => {
        if (!confirm("Datei wirklich löschen?")) return;
        try {
          const file = v.documents.find((x) => x.id === b.dataset.deleteFile);
          if (!file) return;
          showLoading("Datei löschen", `${file.name} wird gelöscht …`);
          const del = httpsCallable(blazeFunctions, "deleteFleetVehicleFile");
          await del({
            idToken: await fleetAuth.currentUser.getIdToken(),
            vehicleId: v.id,
            path: file.path,
          });
          v.documents = v.documents.filter((x) => x.id !== file.id);
          addHistory(v, "Datei gelöscht", file.name);
          await persistVehicle(v);
          renderDocuments();
        } catch (err) {
          console.error(err);
          alert(err.message || "Datei konnte nicht gelöscht werden.");
        } finally {
          hideLoading();
        }
      }),
  );
}
async function uploadFiles(e) {
  if (!canWrite()) return alert("Für diese Aktion fehlt die Berechtigung.");
  const input = e.target;
  input.disabled = true;
  const filesToUpload = Array.from(input.files || []);
  showLoading("Dateien hochladen", `${filesToUpload.length} Datei(en) werden vorbereitet …`, 0);
  await waitForLoadingPaint();
  try {
    const v = current();
    for (let i = 0; i < filesToUpload.length; i++) {
      const file = filesToUpload[i];
      updateLoading(`Datei ${i + 1} von ${filesToUpload.length}: ${file.name}`, (i / Math.max(1, filesToUpload.length)) * 90);
      const base64Data = await fileToBase64(file);
      const upload = httpsCallable(blazeFunctions, "uploadFleetVehicleFile");
      const result = await upload({
        idToken: await fleetAuth.currentUser.getIdToken(),
        vehicleId: v.id,
        fileName: file.name,
        contentType: file.type || "application/octet-stream",
        base64Data,
      });
      const meta = result.data?.file;
      if (!meta) throw new Error(`Upload von ${file.name} ohne Rückmeldung.`);
      v.documents = v.documents || [];
      v.documents.push(meta);
      addHistory(v, "Datei hochgeladen", file.name);
    }
    updateLoading("Dateimetadaten werden gespeichert …", 95);
    await persistVehicle(v);
    updateLoading("Upload abgeschlossen.", 100);
    await renderDocuments();
  } catch (err) {
    console.error(err);
    alert(err.message || "Upload fehlgeschlagen.");
  } finally {
    input.disabled = false;
    input.value = "";
    hideLoading();
  }
}
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(String(reader.result || "").split(",")[1] || "");
    reader.onerror = () =>
      reject(reader.error || new Error("Datei konnte nicht gelesen werden."));
    reader.readAsDataURL(file);
  });
}

function addHistory(v, action, details = "") {
  v.history = v.history || [];
  v.history.unshift({
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    user: currentUser?.email || "System",
    action,
    details,
  });
  if (v.history.length > 500) v.history.length = 500;
}
function openHistory(vehicleId = null) {
  const list = (
    vehicleId
      ? vehicles.find((v) => v.id === vehicleId)?.history || []
      : vehicles.flatMap((v) =>
          (v.history || []).map((h) => ({
            ...h,
            vehicle: v.displayName,
            vehicleId: v.id,
          })),
        )
  ).sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
  $("#historyTitle").textContent = vehicleId
    ? `Historie – ${vehicles.find((v) => v.id === vehicleId)?.displayName || ""}`
    : "Gesamte Historie";
  $("#historyList").innerHTML = list.length
    ? list
        .map(
          (h) =>
            `<div class="history-row"><div><strong>${esc(h.action)}</strong><small>${new Date(h.timestamp).toLocaleString("de-DE")} · ${esc(h.user || "")}</small></div><div>${vehicleId ? "" : `<button class="link-btn" data-history-vehicle="${h.vehicleId}">${esc(h.vehicle || "")}</button>`}<p>${esc(h.details || "")}</p></div></div>`,
        )
        .join("")
    : "<p>Noch keine Historieneinträge vorhanden.</p>";
  openModal("historyModal");
  $$("[data-history-vehicle]").forEach(
    (b) =>
      (b.onclick = () => {
        closeModal("historyModal");
        selectVehicle(b.dataset.historyVehicle);
      }),
  );
}
function dashboardPeriodLabel(date) {
  return date.toLocaleDateString("de-DE", { month: "long", year: "numeric" });
}
function dashboardMonthData(date) {
  const y = String(date.getFullYear()),
    m = date.getMonth();
  let charge = 0,
    workshop = 0;
  for (const v of vehicles.filter((x) => !x.archived)) {
    if (!v.monthly?.[y]) continue;
    recalc(v, y);
    const r = v.monthly[y][m];
    if (!r) continue;
    charge += n(r.DW);
    workshop += n(r.CU) + n(r.CY) + n(r.DC) + n(r.DG);
  }
  return { charge: round2(charge), workshop: round2(workshop) };
}
function dashboardLastTwelveMonths() {
  const out = [],
    now = new Date();
  for (let offset = 11; offset >= 0; offset--) {
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1),
      data = dashboardMonthData(d);
    out.push({
      date: d,
      label: d.toLocaleDateString("de-DE", { month: "short" }),
      ...data,
    });
  }
  return out;
}
function dashboardLatestChanges() {
  return vehicles
    .flatMap((v) =>
      (v.history || []).map((h) => ({
        ...h,
        vehicleId: v.id,
        vehicle: v.displayName,
      })),
    )
    .sort((a, b) =>
      String(b.timestamp || "").localeCompare(String(a.timestamp || "")),
    )
    .slice(0, 8);
}
function dashboardLatestFiles(limit = 8) {
  const list = vehicles
    .flatMap((v) =>
      (v.documents || []).map((f) => ({
        ...f,
        vehicleId: v.id,
        vehicle: v.displayName,
      })),
    )
    .sort((a, b) =>
      String(b.uploadedAt || "").localeCompare(String(a.uploadedAt || "")),
    );
  return Number.isFinite(limit) ? list.slice(0, limit) : list;
}
function dashboardAlerts() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const alerts = [];
  const addAlert = (v, type, date, days, enabled, source = "master") => {
    if (!enabled || !date) return;
    const d = new Date(date + "T00:00:00");
    if (Number.isNaN(d.getTime())) return;
    const limit = new Date(today);
    limit.setDate(limit.getDate() + Number(days || 0));
    if (d <= limit) {
      const diff = Math.round((d - today) / 86400000);
      alerts.push({
        vehicle: v,
        type,
        date,
        status: d < today ? "overdue" : "soon",
        source,
        daysDifference: diff,
      });
    }
  };
  for (const v of vehicles.filter((x) => !x.archived)) {
    addAlert(v, "HU / TÜV", v.master.P, settings.huDays, settings.remindHu);
    addAlert(v, "UVV", v.master.R, settings.uvvDays, settings.remindUvv);
    addAlert(
      v,
      "Verbandkasten",
      v.master.AK,
      settings.firstAidDays,
      settings.remindFirstAid,
    );
    for (const a of v.appointments || []) {
      if (a.done) continue;
      addAlert(
        v,
        a.type || "Termin",
        a.date,
        settings.appointmentDays,
        settings.remindAppointments,
        "appointment",
      );
    }
  }
  return alerts.sort((a, b) => a.date.localeCompare(b.date));
}

function parseIsoDateLocal(value) {
  if (!value) return null;
  const parts = String(value).slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some((x) => !Number.isFinite(x))) return null;
  const [y, m, d] = parts;
  const date = new Date(y, m - 1, d);
  return Number.isNaN(date.getTime()) ? null : date;
}
function addMonthsClamped(date, months) {
  const result = new Date(date.getFullYear(), date.getMonth(), 1);
  const targetMonth = result.getMonth() + months;
  result.setMonth(targetMonth);
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(date.getDate(), lastDay));
  result.setHours(23, 59, 59, 999);
  return result;
}
function dashboardLeasingContracts() {
  if (!settings.remindLeasing) return [];
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const horizon = new Date(today);
  horizon.setDate(horizon.getDate() + Math.max(0, Number(settings.leasingDays) || 0));
  horizon.setHours(23, 59, 59, 999);
  return vehicles
    .filter((v) => {
      if (v.archived) return false;
      const financing = String(v.master?.AW || "").toLowerCase();
      if (!financing.includes("leasing")) return false;
      const endDate = parseIsoDateLocal(v.master?.AZ);
      return endDate && endDate <= horizon;
    })
    .map((v) => {
      const endDate = parseIsoDateLocal(v.master.AZ);
      const diffMs = endDate.getTime() - today.getTime();
      const daysDifference = Math.ceil(diffMs / 86400000);
      return {
        vehicle: v,
        endDate,
        daysDifference,
        status: daysDifference < 0 ? "overdue" : "soon",
        dismissed: Boolean(v.leasingReminderDismissed),
      };
    })
    .sort((a, b) => a.endDate - b.endDate);
}
async function setLeasingReminderDismissed(vehicleId, dismissed) {
  if (!canWrite()) return;
  const v = vehicles.find((x) => x.id === vehicleId);
  if (!v) return;
  v.leasingReminderDismissed = Boolean(dismissed);
  addHistory(
    v,
    dismissed ? "Leasing-Erinnerung ausgeblendet" : "Leasing-Erinnerung aktiviert",
    v.master.AZ ? `Leasingende: ${formatDate(v.master.AZ)}` : "",
  );
  showLoading(
    dismissed ? "Erinnerung ausblenden" : "Erinnerung aktivieren",
    "Einstellung wird gespeichert …",
  );
  await waitForLoadingPaint();
  try {
    await persistVehicle(v);
    renderDashboardLeasingDetail();
    renderDashboard();
  } catch (err) {
    v.leasingReminderDismissed = !dismissed;
    console.error(err);
    alert("Die Einstellung konnte nicht gespeichert werden: " + (err.message || err));
    renderDashboardLeasingDetail();
  } finally {
    hideLoading();
  }
}
function renderDashboardLeasingDetail() {
  const rows = dashboardLeasingContracts();
  const activeRows = rows.filter((x) => !x.dismissed);
  const hiddenRows = rows.filter((x) => x.dismissed);
  dashboardDetailBase(
    "Auslaufende/ausgelaufene Leasingverträge",
    `${activeRows.length} aktive Erinnerung(en) · ${hiddenRows.length} ausgeblendet`,
  );
  $("#dashboardDetailContent").innerHTML = rows.length
    ? `<div class="dashboard-detail-table leasing-detail-table">
        <div class="dashboard-detail-head leasing-detail-head">
          <span>Fahrzeug</span><span>Leasingende</span><span>Status</span><span>Nicht mehr erinnern</span><span></span>
        </div>
        ${rows.map((x) => {
          const statusText = x.daysDifference < 0
            ? `${Math.abs(x.daysDifference)} Tag(e) ausgelaufen`
            : x.daysDifference === 0
              ? "läuft heute aus"
              : `läuft in ${x.daysDifference} Tag(en) aus`;
          return `<div class="dashboard-detail-row leasing-detail-row ${x.dismissed ? "dismissed" : x.status}">
            <span><strong>${esc(x.vehicle.displayName || "Fahrzeug")}</strong><small>${esc(x.vehicle.master.I || "")} ${esc(x.vehicle.master.J || "")}</small></span>
            <span>${formatDate(x.vehicle.master.AZ)}</span>
            <span><strong>${esc(statusText)}</strong>${x.dismissed ? "<small>Erinnerung ausgeblendet</small>" : ""}</span>
            <span class="leasing-dismiss-cell"><label><input type="checkbox" data-leasing-dismiss="${x.vehicle.id}" ${x.dismissed ? "checked" : ""} ${canWrite() ? "" : "disabled"}> nicht mehr erinnern</label></span>
            <span><button data-dashboard-open="${x.vehicle.id}" data-dashboard-tab="finanzierung">Öffnen</button></span>
          </div>`;
        }).join("")}
      </div>`
    : `<p class="empty-dashboard">${settings.remindLeasing
      ? `Keine ausgelaufenen oder innerhalb der nächsten ${Number(settings.leasingDays) || 0} Tage auslaufenden Leasingverträge vorhanden.`
      : "Die Erinnerung an Leasingenden ist in den allgemeinen Einstellungen deaktiviert."}</p>`;
  $$("[data-dashboard-open]").forEach(
    (b) => (b.onclick = () => openDashboardVehicle(b.dataset.dashboardOpen, b.dataset.dashboardTab)),
  );
  $$("[data-leasing-dismiss]").forEach(
    (el) => (el.onchange = () => setLeasingReminderDismissed(el.dataset.leasingDismiss, el.checked)),
  );
}

function dashboardSeverity(count) {
  return count === 0
    ? "status-good"
    : count <= 5
      ? "status-warning"
      : "status-danger";
}
function setVehicleView(view) {
  currentView = view;
  $$("#viewSwitch button").forEach((x) =>
    x.classList.toggle("active", x.dataset.view === view),
  );
  renderList();
}
function openDashboardVehicle(vehicleId, tab = "stammdaten") {
  selectVehicle(vehicleId);
  activeTab = tab;
  renderTabs();
  renderContent();
  closeModal("dashboardDetailModal");
}
function dashboardDetailBase(title, subtitle = "") {
  $("#dashboardDetailTitle").textContent = title;
  $("#dashboardDetailSubtitle").textContent = subtitle;
  $("#dashboardDetailFilters").classList.add("hidden");
  $("#dashboardDetailFilters").innerHTML = "";
  $("#dashboardDetailContent").innerHTML = "";
  openModal("dashboardDetailModal");
}
function alertTypeKey(type) {
  return type === "HU / TÜV"
    ? "hu"
    : type === "UVV"
      ? "uvv"
      : type === "Verbandkasten"
        ? "firstaid"
        : "other";
}
function alertTargetTab(alert) {
  return alert.type === "Verbandkasten" ? "stammdaten" : "termine";
}
function renderDashboardAlertDetail(status = "all", typeFilter = "all") {
  const all = dashboardAlerts();
  let rows = all.filter((a) => status === "all" || a.status === status);
  if (typeFilter !== "all")
    rows = rows.filter((a) => alertTypeKey(a.type) === typeFilter);
  const title =
    status === "overdue"
      ? "Überfällige Hinweise"
      : status === "soon"
        ? "Demnächst fällige Hinweise"
        : "Hinweise und Fälligkeiten";
  dashboardDetailBase(title, `${rows.length} Eintrag/Einträge`);
  const filters = [
    ["all", "Alle"],
    ["hu", "HU / TÜV"],
    ["uvv", "UVV"],
    ["firstaid", "Verbandkasten"],
    ["other", "Sonstige Termine"],
  ];
  const box = $("#dashboardDetailFilters");
  box.classList.remove("hidden");
  box.innerHTML = filters
    .map(
      ([key, label]) =>
        `<button class="dashboard-filter ${key === typeFilter ? "active" : ""}" data-alert-filter="${key}">${label}</button>`,
    )
    .join("");
  $("#dashboardDetailContent").innerHTML = rows.length
    ? `<div class="dashboard-detail-table"><div class="dashboard-detail-head"><span>Fahrzeug</span><span>Hinweis</span><span>Fälligkeit</span><span>Status</span><span></span></div>${rows.map((a) => `<div class="dashboard-detail-row ${a.status}"><span><strong>${esc(a.vehicle.displayName || "Fahrzeug")}</strong><small>${esc(a.vehicle.master.I || "")} ${esc(a.vehicle.master.J || "")}</small></span><span>${esc(a.type)}</span><span>${formatDate(a.date)}</span><span><strong>${a.status === "overdue" ? `${Math.abs(a.daysDifference)} Tag(e) überfällig` : `in ${a.daysDifference} Tag(en)`}</strong></span><span><button data-dashboard-open="${a.vehicle.id}" data-dashboard-tab="${alertTargetTab(a)}">Öffnen</button></span></div>`).join("")}</div>`
    : '<p class="empty-dashboard">Keine passenden Hinweise vorhanden.</p>';
  $$("[data-alert-filter]").forEach(
    (b) =>
      (b.onclick = () =>
        renderDashboardAlertDetail(status, b.dataset.alertFilter)),
  );
  $$("[data-dashboard-open]").forEach(
    (b) =>
      (b.onclick = () =>
        openDashboardVehicle(b.dataset.dashboardOpen, b.dataset.dashboardTab)),
  );
}
function renderDashboardMoneyDetail(kind) {
  const now = new Date(),
    y = String(now.getFullYear()),
    m = now.getMonth(),
    label = dashboardPeriodLabel(now);
  const rows = [];
  for (const v of vehicles.filter((x) => !x.archived)) {
    if (!v.monthly?.[y]) continue;
    recalc(v, y);
    const r = v.monthly[y][m];
    if (!r) continue;
    const value =
      kind === "charge" ? n(r.DW) : n(r.CU) + n(r.CY) + n(r.DC) + n(r.DG);
    if (value !== 0) rows.push({ v, value });
  }
  rows.sort((a, b) => b.value - a.value);
  dashboardDetailBase(
    kind === "charge" ? "Interne Verrechnung" : "Werkstattkosten",
    `${label} · ${rows.length} Fahrzeug(e)`,
  );
  $("#dashboardDetailContent").innerHTML = rows.length
    ? `<div class="dashboard-detail-table compact"><div class="dashboard-detail-head"><span>Fahrzeug</span><span>Eigentümer</span><span>Nutzer</span><span>Betrag</span><span></span></div>${rows.map((x) => `<div class="dashboard-detail-row"><span><strong>${esc(x.v.displayName)}</strong><small>${esc(x.v.master.I || "")} ${esc(x.v.master.J || "")}</small></span><span>${esc(x.v.master.AN || "–")}</span><span>${esc(x.v.master.AO || "–")}</span><span><strong>${money(x.value)}</strong></span><span><button data-dashboard-open="${x.v.id}" data-dashboard-tab="${kind === "charge" ? "kosten" : "wartung"}">Öffnen</button></span></div>`).join("")}</div>`
    : '<p class="empty-dashboard">Für diesen Monat sind keine Beträge vorhanden.</p>';
  $$("[data-dashboard-open]").forEach(
    (b) =>
      (b.onclick = () =>
        openDashboardVehicle(b.dataset.dashboardOpen, b.dataset.dashboardTab)),
  );
}
function renderDashboardFilesDetail() {
  const files = dashboardLatestFiles(Infinity);
  dashboardDetailBase(
    "Dokumente und Fotos",
    `${files.length} Datei(en) in allen Fahrzeugkarten`,
  );
  $("#dashboardDetailContent").innerHTML = files.length
    ? `<div class="dashboard-file-grid">${files.map((f) => `<button class="dashboard-file-card" data-dashboard-open="${f.vehicleId}" data-dashboard-tab="dokumente"><span class="recent-file-icon">${String(f.contentType || "").startsWith("image/") ? "🖼️" : "📄"}</span><span><strong>${esc(f.name || "Datei")}</strong><small>${esc(f.vehicle || "")} · ${f.uploadedAt ? new Date(f.uploadedAt).toLocaleString("de-DE") : "–"}</small></span></button>`).join("")}</div>`
    : '<p class="empty-dashboard">Noch keine Dateien hochgeladen.</p>';
  $$("[data-dashboard-open]").forEach(
    (b) =>
      (b.onclick = () =>
        openDashboardVehicle(b.dataset.dashboardOpen, b.dataset.dashboardTab)),
  );
}
function renderDashboard() {
  const alerts = dashboardAlerts();
  const leasingContracts = dashboardLeasingContracts();
  const leasingReminders = leasingContracts.filter((x) => !x.dismissed);
  const expiredLeasing = leasingReminders.filter((x) => x.status === "overdue").length;
  const upcomingLeasing = leasingReminders.filter((x) => x.status === "soon").length;
  const currentDate = new Date(),
    currentData = dashboardMonthData(currentDate),
    series = dashboardLastTwelveMonths(),
    maxSeries = Math.max(1, ...series.flatMap((x) => [x.charge, x.workshop]));
  const active = vehicles.filter((v) => !v.archived && v.active).length,
    inactive = vehicles.filter((v) => !v.archived && !v.active).length,
    archived = vehicles.filter((v) => v.archived).length,
    total = vehicles.length;
  const overdue = alerts.filter((a) => a.status === "overdue").length,
    soon = alerts.filter((a) => a.status === "soon").length;
  const huCount = alerts.filter((a) => a.type === "HU / TÜV").length,
    uvvCount = alerts.filter((a) => a.type === "UVV").length,
    firstAidCount = alerts.filter((a) => a.type === "Verbandkasten").length,
    otherCount = alerts.filter(
      (a) => !["HU / TÜV", "UVV", "Verbandkasten"].includes(a.type),
    ).length;
  const allDocs = vehicles.reduce(
      (sum, v) => sum + (v.documents || []).length,
      0,
    ),
    photoCount = vehicles.reduce(
      (sum, v) =>
        sum +
        (v.documents || []).filter((f) =>
          String(f.contentType || "").startsWith("image/"),
        ).length,
      0,
    );
  const nextAppointments = alerts.slice(0, 10),
    latestChanges = dashboardLatestChanges(),
    latestFiles = dashboardLatestFiles();
  $("#dashboard").innerHTML = `
 <div class="dashboard-title"><div><h2>Dashboard</h2><p>Übersicht für ${dashboardPeriodLabel(currentDate)}</p></div><button id="refreshDashboardBtn" class="secondary">Aktualisieren</button></div>
 <div class="kpi-grid dashboard-kpis">
  <button class="kpi kpi-main kpi-clickable" data-dashboard-action="vehicles-all"><span>Fahrzeuge gesamt</span><strong>${total}</strong><small>${active} aktiv · ${inactive} inaktiv · ${archived} archiviert</small></button>
  <button class="kpi kpi-clickable" data-dashboard-action="charges"><span>Interne Verrechnung</span><strong>${money(currentData.charge)}</strong><small>${dashboardPeriodLabel(currentDate)}</small></button>
  <button class="kpi kpi-clickable" data-dashboard-action="workshop"><span>Werkstattkosten</span><strong>${money(currentData.workshop)}</strong><small>${dashboardPeriodLabel(currentDate)}</small></button>
  <button class="kpi kpi-clickable ${dashboardSeverity(overdue)}" data-dashboard-action="overdue"><span>Überfällige Hinweise</span><strong>${overdue}</strong><small>${soon} weitere demnächst fällig</small></button>
  <button class="kpi kpi-clickable ${leasingReminders.length === 0 ? "status-good" : expiredLeasing > 0 ? "status-danger" : "status-warning"}" data-dashboard-action="leasing"><span>Auslaufende/ausgelaufene Leasingverträge</span><strong>${leasingReminders.length}</strong><small>${settings.remindLeasing ? `${expiredLeasing} ausgelaufen · ${upcomingLeasing} in den nächsten ${Number(settings.leasingDays) || 0} Tagen` : "Erinnerung deaktiviert"}</small></button>
  <button class="kpi kpi-clickable" data-dashboard-action="files"><span>Dokumente und Fotos</span><strong>${allDocs}</strong><small>${photoCount} Foto(s)</small></button>
 </div>
 <div class="dashboard-status-grid">
  <button class="${dashboardSeverity(huCount)}" data-dashboard-alert-type="hu"><span>HU / TÜV</span><strong>${huCount}</strong></button><button class="${dashboardSeverity(uvvCount)}" data-dashboard-alert-type="uvv"><span>UVV</span><strong>${uvvCount}</strong></button><button class="${dashboardSeverity(firstAidCount)}" data-dashboard-alert-type="firstaid"><span>Verbandkasten</span><strong>${firstAidCount}</strong></button><button class="${dashboardSeverity(otherCount)}" data-dashboard-alert-type="other"><span>Sonstige Termine</span><strong>${otherCount}</strong></button>
 </div>
 <div class="dashboard-vehicle-shortcuts"><button data-vehicle-view="active"><span>Aktive Fahrzeuge</span><strong>${active}</strong></button><button data-vehicle-view="inactive"><span>Inaktive Fahrzeuge</span><strong>${inactive}</strong></button><button data-vehicle-view="archive"><span>Archiv</span><strong>${archived}</strong></button><button data-dashboard-action="soon"><span>Demnächst fällig</span><strong>${soon}</strong></button></div>
 <div class="dashboard-grid">
  <section class="dashboard-panel dashboard-wide"><div class="panel-head"><div><h3>Kostenentwicklung der letzten 12 Monate</h3><small>Interne Verrechnung und Werkstattkosten</small></div></div><div class="cost-chart">${series.map((x) => `<div class="chart-month"><div class="chart-bars"><span class="chart-bar charge" style="height:${Math.max(2, (x.charge / maxSeries) * 120)}px" title="Verrechnung: ${money(x.charge)}"></span><span class="chart-bar workshop" style="height:${Math.max(2, (x.workshop / maxSeries) * 120)}px" title="Werkstatt: ${money(x.workshop)}"></span></div><small>${esc(x.label)}</small></div>`).join("")}</div><div class="chart-legend"><span><i class="legend-charge"></i>Interne Verrechnung</span><span><i class="legend-workshop"></i>Werkstattkosten</span></div></section>
  <section class="dashboard-panel"><div class="panel-head"><div><h3>Nächste Termine und Fälligkeiten</h3><small>Die nächsten 10 von ${alerts.length} Einträgen</small></div><button class="panel-link" data-dashboard-action="alerts-all">Alle anzeigen</button></div><div class="dashboard-list">${nextAppointments.length ? nextAppointments.map((a) => `<button class="dashboard-list-row ${a.status}" data-open-vehicle="${a.vehicle.id}" data-open-tab="${alertTargetTab(a)}"><span><strong>${esc(a.type)}</strong><small>${esc(a.vehicle.displayName)} · ${esc(a.vehicle.master.I || "")} ${esc(a.vehicle.master.J || "")}</small></span><time>${formatDate(a.date)}</time></button>`).join("") : '<p class="empty-dashboard">Keine fälligen Hinweise.</p>'}</div></section>
  <section class="dashboard-panel"><div class="panel-head"><div><h3>Zuletzt geänderte Fahrzeuge</h3><small>Aus der Fahrzeughistorie</small></div></div><div class="dashboard-list">${latestChanges.length ? latestChanges.map((h) => `<button class="dashboard-list-row" data-open-vehicle="${h.vehicleId}"><span><strong>${esc(h.vehicle || "Fahrzeug")}</strong><small>${esc(h.action || "Änderung")} · ${esc(h.user || "")}</small></span><time>${h.timestamp ? new Date(h.timestamp).toLocaleDateString("de-DE") : "–"}</time></button>`).join("") : '<p class="empty-dashboard">Noch keine Änderungen protokolliert.</p>'}</div></section>
  <section class="dashboard-panel dashboard-wide"><div class="panel-head"><div><h3>Zuletzt hochgeladene Dokumente und Fotos</h3><small>Dateimetadaten aus den Fahrzeugkarten</small></div><button class="panel-link" data-dashboard-action="files">Alle anzeigen</button></div><div class="recent-files">${latestFiles.length ? latestFiles.map((f) => `<button class="recent-file" data-open-file-vehicle="${f.vehicleId}"><span class="recent-file-icon">${String(f.contentType || "").startsWith("image/") ? "🖼️" : "📄"}</span><span><strong>${esc(f.name || "Datei")}</strong><small>${esc(f.vehicle || "")} · ${f.uploadedAt ? new Date(f.uploadedAt).toLocaleString("de-DE") : "–"}</small></span></button>`).join("") : '<p class="empty-dashboard">Noch keine Dateien hochgeladen.</p>'}</div></section>
 </div>`;
  $$("[data-open-vehicle]").forEach(
    (b) =>
      (b.onclick = () =>
        openDashboardVehicle(
          b.dataset.openVehicle,
          b.dataset.openTab || "stammdaten",
        )),
  );
  $$("[data-open-file-vehicle]").forEach(
    (b) =>
      (b.onclick = () =>
        openDashboardVehicle(b.dataset.openFileVehicle, "dokumente")),
  );
  $$("[data-vehicle-view]").forEach(
    (b) => (b.onclick = () => setVehicleView(b.dataset.vehicleView)),
  );
  $$("[data-dashboard-alert-type]").forEach(
    (b) =>
      (b.onclick = () =>
        renderDashboardAlertDetail("all", b.dataset.dashboardAlertType)),
  );
  $$("[data-dashboard-action]").forEach(
    (b) =>
      (b.onclick = () => {
        const a = b.dataset.dashboardAction;
        if (a === "vehicles-all") setVehicleView("all");
        else if (a === "overdue") renderDashboardAlertDetail("overdue");
        else if (a === "soon") renderDashboardAlertDetail("soon");
        else if (a === "alerts-all") renderDashboardAlertDetail("all");
        else if (a === "charges") renderDashboardMoneyDetail("charge");
        else if (a === "workshop") renderDashboardMoneyDetail("workshop");
        else if (a === "leasing") renderDashboardLeasingDetail();
        else if (a === "files") renderDashboardFilesDetail();
      }),
  );
  $("#refreshDashboardBtn").onclick = renderDashboard;
}
function exportCsv(type) {
  if (type === "vehicles")
    downloadCsv("TP-Fuhrparkmanagement_Fahrzeuge.csv", vehicleCsv());
  else {
    const f = $("#chargeExportForm");
    f.elements.mode.value = type;
    f.elements.year.innerHTML = [2025, 2026, 2027, 2028, 2029, 2030]
      .map(
        (y) =>
          `<option ${y === new Date().getFullYear() ? "selected" : ""}>${y}</option>`,
      )
      .join("");
    f.elements.month.value = String(new Date().getMonth() + 1);
    openModal("chargeExportModal");
  }
}
function submitChargeExport(e) {
  e.preventDefault();
  const f = new FormData(e.target),
    y = String(f.get("year")),
    m = Number(f.get("month")),
    mode = f.get("mode");
  if (mode === "both")
    downloadCsv("TP-Fuhrparkmanagement_Fahrzeuge.csv", vehicleCsv());
  setTimeout(
    () =>
      downloadCsv(
        `TP-Fuhrparkmanagement_Verrechnungsbetraege_${y}-${String(m).padStart(2, "0")}.csv`,
        chargeCsv(y, m),
      ),
    mode === "both" ? 250 : 0,
  );
  closeModal("chargeExportModal");
}
function currentVehicleKm(v) {
  const years = Object.keys(v.monthly || {}).sort((a, b) => Number(b) - Number(a));
  for (const y of years) {
    const rows = v.monthly?.[y] || [];
    for (let i = rows.length - 1; i >= 0; i--) {
      if (n(rows[i]?.BJ) > 0) return round2(rows[i].BJ);
    }
  }
  return round2(v.master?.BJ || v.master?.BH || 0);
}
function vehicleCsv() {
  const cols = [
    "Status",
    "F",
    "G",
    "I",
    "J",
    "K",
    "L",
    "M",
    "N",
    "P",
    "R",
    "AK",
    "AN",
    "AO",
    "AQ",
    "AR",
    "AS",
    "AW",
    "AX",
    "AY",
    "AZ",
    "BA",
    "BB",
    "LEASE_KM_TOTAL",
    "BJ",
  ];
  const labels = {
    Status: "Status",
    ...headers,
    LEASE_KM_TOTAL: "Kilometerlimit gesamte Leasingzeit (km)",
    BJ: "Aktueller km-Stand",
  };
  return [
    cols.map((c) => labels[c] || c),
    ...vehicles.map((v) =>
      cols.map((c) =>
        c === "Status"
          ? v.archived
            ? "Archiv"
            : v.active
              ? "Aktiv"
              : "Inaktiv"
          : c === "BJ"
            ? currentVehicleKm(v)
            : (v.master[c] ?? ""),
      ),
    ),
  ];
}
function chargeCsv(y, m) {
  const out = [
    [
      "Fahrzeug",
      "Eigentümer",
      "Nutzer",
      "Jahr",
      "Monat",
      "Verrechnungsbetrag",
      "Kosten Nutzer €/km",
      "Kosten Eigentümer €/km",
    ],
  ];
  for (const v of vehicles) {
    recalc(v, y);
    const r = v.monthly[y]?.[m - 1];
    if (r)
      out.push([
        v.displayName,
        v.master.AN || "",
        v.master.AO || "",
        y,
        r.monthName,
        round2(r.DW),
        round2(r.DR),
        round2(r.DQ),
      ]);
  }
  return out;
}
function downloadCsv(name, rows) {
  const csv =
    "\uFEFF" +
    rows
      .map((r) =>
        r.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(";"),
      )
      .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function downloadBackup() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify(
          {
            version: "1.6",
            exportedAt: new Date().toISOString(),
            settings,
            vehicles,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    ),
  );
  a.download = `TP-Fuhrparkmanagement_Backup_${isoToday()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function restoreBackup(e) {
  if (!isAdmin())
    return alert("Nur Administratoren dürfen Backups einspielen.");
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.vehicles))
      throw new Error("Die Datei enthält keine gültigen Fahrzeugdaten.");
    const insuranceTaxRates = normalizeInsuranceTaxRates(data.settings?.insuranceTaxRates);
    if (
      !confirm(
        `Backup vom ${data.exportedAt ? new Date(data.exportedAt).toLocaleString("de-DE") : "unbekannten Zeitpunkt"} mit ${data.vehicles.length} Fahrzeugen einspielen? Die aktuellen Firestore-Daten werden ersetzt.`,
      )
    )
      return;
    showLoading("Backup einspielen", "Vorhandene Fahrzeugdaten werden ersetzt …", 5);
    await waitForLoadingPaint();
    vehicles = data.vehicles;
    settings = { ...defaultSettings, ...(data.settings || {}), insuranceTaxRates };
    normalizeVehicles();
    await replaceAllCloudData();
    await setDoc(doc(fleetDb, "settings", "general"), settings, {
      merge: true,
    });
    selectedId = null;
    showDashboard();
    renderList();
    updateLoading("Backup wurde vollständig eingespielt.", 100);
    alert("Backup wurde erfolgreich in Firestore eingespielt.");
  } catch (err) {
    alert("Backup konnte nicht eingespielt werden: " + err.message);
  } finally {
    hideLoading();
  }
}
async function replaceAllCloudData() {
  const current = await getDocs(collection(fleetDb, "vehicles"));
  const groups = [];
  current.docs.forEach((d, i) => {
    const idx = Math.floor(i / 400);
    groups[idx] = groups[idx] || [];
    groups[idx].push(d);
  });
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
    const group = groups[groupIndex];
    updateLoading(`Alte Daten werden entfernt: Block ${groupIndex + 1} von ${groups.length} …`, 5 + ((groupIndex + 1) / Math.max(1, groups.length)) * 30);
    const batch = writeBatch(fleetDb);
    group.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  updateLoading("Neue Fahrzeugdaten werden geschrieben …", 40);
  await importInitialVehicles();
}
function normalizeCompanyList(values) {
  return [...new Set((values || []).map((x) => String(x || "").trim()).filter(Boolean))];
}
function renderCompanySettings() {
  const renderList = (id, values, type) => {
    const box = $(id);
    if (!box) return;
    const list = Array.isArray(values) ? values : [];
    box.innerHTML = list.length
      ? list.map((name, i) => `<div class="company-setting-row"><input type="text" value="${esc(name)}" data-company-type="${type}" data-company-index="${i}" aria-label="Firma"><button type="button" class="danger subtle" data-remove-company="${type}" data-company-index="${i}">Entfernen</button></div>`).join("")
      : '<div class="company-empty">Noch keine Firma hinterlegt.</div>';
  };
  renderList("#ownerCompanyList", settings.ownerCompanies, "owner");
  renderList("#userCompanyList", settings.userCompanies, "user");

  $$("[data-remove-company]").forEach((btn) => {
    btn.onclick = () => {
      syncCompanySettingsFromUi();
      const key = btn.dataset.removeCompany === "owner" ? "ownerCompanies" : "userCompanies";
      settings[key].splice(Number(btn.dataset.companyIndex), 1);
      renderCompanySettings();
    };
  });
}
function syncCompanySettingsFromUi() {
  const owners = $$('[data-company-type="owner"]').map((el) => el.value);
  const users = $$('[data-company-type="user"]').map((el) => el.value);
  if ($("#ownerCompanyList")) settings.ownerCompanies = normalizeCompanyList(owners);
  if ($("#userCompanyList")) settings.userCompanies = normalizeCompanyList(users);
}
function addCompanySetting(type) {
  syncCompanySettingsFromUi();
  const key = type === "owner" ? "ownerCompanies" : "userCompanies";
  settings[key] = normalizeCompanyList(settings[key]);
  settings[key].push("");
  renderCompanySettings();
  const inputs = $$(`[data-company-type="${type}"]`);
  inputs[inputs.length - 1]?.focus();
}
function normalizeInsuranceTaxRates(entries = []) {
  if (!Array.isArray(entries)) throw new Error("Die Versicherungssteuersätze müssen als Liste vorliegen.");
  const years = new Set();
  return entries.map((entry) => {
    const yearText = String(entry?.year ?? "").trim();
    const rateText = String(entry?.rate ?? "").trim();
    if (!/^[1-9]\d{3}$/.test(yearText))
      throw new Error("Bitte für jeden Versicherungssteuersatz ein vierstelliges Gültigkeitsjahr eingeben.");
    const effectiveYear = Number(yearText);
    if (years.has(effectiveYear))
      throw new Error(`Für ${effectiveYear} ist bereits ein Versicherungssteuersatz eingetragen.`);
    const rate = Number(rateText.replace(",", "."));
    if (!/^\d+(?:[,.]\d{1,2})?$/.test(rateText) || !Number.isFinite(rate))
      throw new Error(`Bitte für ${effectiveYear} einen Versicherungssteuersatz ab 0 mit höchstens zwei Nachkommastellen eingeben.`);
    years.add(effectiveYear);
    return { year: effectiveYear, rate };
  }).sort((a, b) => a.year - b.year);
}

function addInsuranceTaxRateRow(entry) {
  const box = $("#insuranceTaxRateList");
  box.insertAdjacentHTML("beforeend", `<div class="insurance-tax-setting-row" data-insurance-tax-row>
    <label>Gültig ab Jahr<input type="text" inputmode="numeric" data-tax-effective-year value="${entry?.year ?? ""}"></label>
    <label>Steuersatz (%)<input type="text" inputmode="decimal" data-tax-rate value="${entry ? num(entry.rate).replaceAll(".", "") : ""}"></label>
    <button type="button" class="danger subtle">Entfernen</button>
  </div>`);
  const row = box.lastElementChild;
  row.querySelector("button").onclick = () => row.remove();
  return row.querySelector("[data-tax-effective-year]");
}

function changedInsuranceTaxYears(previous, next) {
  const years = [...new Set([...previous, ...next].map((entry) => entry.year))].sort((a, b) => a - b);
  return years.flatMap((start, index) => {
    if (insuranceTaxRateForYear(start, previous) === insuranceTaxRateForYear(start, next)) return [];
    const end = years[index + 1] - 1;
    return [Number.isNaN(end) ? `ab ${start}` : start === end ? String(start) : `${start}–${end}`];
  });
}

function openSettings() {
  if (!isAdmin()) return;
  const f = $("#settingsForm");
  for (const [k, v] of Object.entries(settings)) {
    if (!f.elements[k]) continue;
    if (f.elements[k].type === "checkbox") f.elements[k].checked = Boolean(v);
    else f.elements[k].value = v;
  }
  renderCompanySettings();
  $("#insuranceTaxStandard").textContent = `${num(standardInsuranceTaxRate)} %`;
  $("#insuranceTaxRateList").replaceChildren();
  settings.insuranceTaxRates.forEach(addInsuranceTaxRateRow);
  $("#insuranceTaxError").textContent = "";
  $("#addInsuranceTaxRate").onclick = () => addInsuranceTaxRateRow().focus();
  $("#addOwnerCompany").onclick = () => addCompanySetting("owner");
  $("#addUserCompany").onclick = () => addCompanySetting("user");
  openModal("settingsModal");
}
async function saveSettings(e) {
  if (!isAdmin()) return;
  e.preventDefault();
  const f = e.target;
  const error = $("#insuranceTaxError");
  const submit = f.querySelector('[type="submit"]');
  if (submit.disabled) return;
  error.textContent = "";
  let insuranceTaxRates;
  try {
    insuranceTaxRates = normalizeInsuranceTaxRates($$("[data-insurance-tax-row]").map((row) => ({
      year: row.querySelector("[data-tax-effective-year]").value,
      rate: row.querySelector("[data-tax-rate]").value,
    })));
  } catch (validationError) {
    error.textContent = validationError.message;
    return;
  }
  const previousRates = settings.insuranceTaxRates;
  const correctsExistingRate = previousRates.some((previous) =>
    !insuranceTaxRates.some((next) => next.year === previous.year && next.rate === previous.rate));
  if (correctsExistingRate) {
    const changedYears = changedInsuranceTaxYears(previousRates, insuranceTaxRates);
    if (changedYears.length && !confirm(
      `Die Bruttodarstellung ändert sich für folgende Jahre: ${changedYears.join(", ")}. Änderungen speichern?`,
    )) return;
  }
  syncCompanySettingsFromUi();
  const ownerCompanies = normalizeCompanyList(settings.ownerCompanies);
  const userCompanies = normalizeCompanyList(settings.userCompanies);
  const updatedSettings = {
    insuranceTaxRates,
    remindFirstAid: f.remindFirstAid.checked,
    firstAidDays: Number(f.firstAidDays.value || 0),
    remindHu: f.remindHu.checked,
    huDays: Number(f.huDays.value || 0),
    remindUvv: f.remindUvv.checked,
    uvvDays: Number(f.uvvDays.value || 0),
    remindAppointments: f.remindAppointments.checked,
    appointmentDays: Number(f.appointmentDays.value || 0),
    remindLeasing: f.remindLeasing.checked,
    leasingDays: Number(f.leasingDays.value || 0),
    ownerCompanies,
    userCompanies,
  };
  submit.disabled = true;
  showLoading("Einstellungen speichern", "Allgemeine Einstellungen werden gespeichert …");
  try {
    await setDoc(doc(fleetDb, "settings", "general"), updatedSettings, { merge: true });
    settings = updatedSettings;
    closeModal("settingsModal");
    if (!$("#dashboard").classList.contains("hidden")) renderDashboard();
    else if (activeTab === "versicherung" && insuranceTaxRateForYear(year, previousRates) !== insuranceTaxRateForYear(year)) renderContent();
  } catch (saveError) {
    error.textContent = `Die Einstellungen konnten nicht gespeichert werden. ${saveError.message}`;
  } finally {
    submit.disabled = false;
    hideLoading();
  }
}
function openModal(id) {
  $("#" + id).classList.remove("hidden");
}
function closeModal(id) {
  if (id === "financingCorrectionModal") {
    if (financingCorrection && savingVehicle) return;
    financingCorrection = null;
  }
  $("#" + id).classList.add("hidden");
}

function openDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open("tp-fuhrpark-files", 2);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains("files"))
        db.createObjectStore("files", { keyPath: "id" });
      if (!db.objectStoreNames.contains("state"))
        db.createObjectStore("state", { keyPath: "key" });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function dbPutState(key, value) {
  const db = await openDb();
  return new Promise((res, rej) => {
    const t = db.transaction("state", "readwrite");
    t.objectStore("state").put({
      key,
      value,
      updatedAt: new Date().toISOString(),
    });
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
}
async function dbGetState(key) {
  const db = await openDb();
  return new Promise((res, rej) => {
    const r = db.transaction("state").objectStore("state").get(key);
    r.onsuccess = () => res(r.result?.value ?? null);
    r.onerror = () => rej(r.error);
  });
}
async function dbPut(o) {
  const db = await openDb();
  return new Promise((res, rej) => {
    const t = db.transaction("files", "readwrite");
    t.objectStore("files").put(o);
    t.oncomplete = res;
    t.onerror = () => rej(t.error);
  });
}
async function dbGet(id) {
  const db = await openDb();
  return new Promise((res, rej) => {
    const r = db.transaction("files").objectStore("files").get(id);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function dbGetByVehicle(vehicleId) {
  const db = await openDb();
  return new Promise((res, rej) => {
    const r = db.transaction("files").objectStore("files").getAll();
    r.onsuccess = () => res(r.result.filter((x) => x.vehicleId === vehicleId));
    r.onerror = () => rej(r.error);
  });
}
async function dbDelete(id) {
  const db = await openDb();
  return new Promise((res, rej) => {
    const t = db.transaction("files", "readwrite");
    t.objectStore("files").delete(id);
    t.oncomplete = res;
    t.onerror = () => rej(t.error);
  });
}

showLoading("TP-Fuhrparkmanagement", "Anwendung wird gestartet …");
init().catch((err) => {
  hideLoading();
  document.body.innerHTML = `<div class="empty-state"><h2>Fehler beim Laden</h2><p>${esc(err.message)}</p><p>Bitte über einen lokalen Webserver oder GitHub Pages öffnen.</p></div>`;
});
