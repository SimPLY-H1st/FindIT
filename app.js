/* ============================================================
   FindIT front end
   ------------------------------------------------------------
   Plain JavaScript. No React, no build step.

   The browser:
     - shows the board and report form
     - computes a small photo signature
     - calls Supabase for data and Smart Match
     - keeps a saved copy of reports for offline use

   Private comparison happens inside Supabase. The browser never
   receives a Found report's location, date, photo or description.
   ============================================================ */

const CONFIG = window.FINDIT_CONFIG || {};

const CATEGORIES = [
  "Art and Craft",
  "Bags & Accessories",
  "Books",
  "Clothing",
  "Electronics",
  "Musical Instruments",
  "Personal Care",
  "Sports & Games",
  "Stationery",
  "Valuables",
];

const SUBCATEGORIES = {
  "Art and Craft": [
    "Acrylic Colours", "Colour Pencils", "Crayons", "Glitter", "Glue Stick",
    "Oil Pastels", "Paintbrush", "Poster Colours", "Scissors", "Sketch Pens",
    "Tape", "Watercolours",
  ],
  "Bags & Accessories": [
    "Bag", "Keychain", "Lunch Box, Bag", "Pencil Pouch/Box", "Umbrella",
    "Water Bottle",
  ],
  "Books": [
    "Diary/Notepad", "Graph Book", "Notebook", "Notes/Practical File",
    "Register", "Rough Notebook", "Textbook",
  ],
  "Clothing": [
    "Belt", "Blazer", "Cap", "Gloves", "Handkerchief", "Jacket", "Scarf",
    "Shirt", "Shoes", "Shorts", "Skirt", "Slippers/Sandals", "Socks",
    "Sweater", "T-Shirt", "Tie", "Tracksuit", "Trousers/Pant",
  ],
  "Electronics": [
    "BT Speaker", "Charger/Adapter", "Earphones, Headphones", "Laptop",
    "Mobile Phone", "Power Bank", "Smartwatch", "Tablet/iPad", "USB Cable",
    "USB/Pen Drive",
  ],
  "Musical Instruments": [
    "Dholak", "Drum/Drumsticks", "Flute", "Guitar", "Harmonium",
    "Piano/Keyboard", "Sitar", "Tabla", "Trumpet", "Violin",
  ],
  "Personal Care": [
    "Comb/Brush", "Hair Clips/Bands", "Hand Sanitizer", "Lip Balm",
    "Nail Cutter", "Skincare", "Small Mirror", "Tissue/Wipes",
  ],
  "Sports & Games": [
    "Ball", "Bat", "Board Games", "Kit/Equipment", "Rackets",
    "Skipping Rope", "Sports Gloves", "Sports Shoes", "Yoga Mat",
  ],
  "Stationery": [
    "Calculator", "Clipboard", "Correction tools", "Eraser", "File/Folder",
    "Geometry tools", "Marker/Highlighter", "Pen", "Pencil", "Ruler/Scale",
    "Sharpener",
  ],
  "Valuables": [
    "Credit/Debit Card", "House Keys", "Identity Card", "Important Documents",
    "Vehicle Keys", "Wallet/Purse", "Wristwatch",
  ],
};

const UNCATEGORISED = "Uncategorised";

const CATEGORY_COLORS = {
  "Art and Craft": "var(--cat-art)",
  "Bags & Accessories": "var(--cat-bags)",
  "Books": "var(--cat-books)",
  "Clothing": "var(--cat-clothing)",
  "Electronics": "var(--cat-electronics)",
  "Musical Instruments": "var(--cat-music)",
  "Personal Care": "var(--cat-personal)",
  "Sports & Games": "var(--cat-sports)",
  "Stationery": "var(--cat-stationery)",
  "Valuables": "var(--cat-valuables)",
  [UNCATEGORISED]: "var(--cat-uncategorised)",
};

/* One 2D icon and one short line per category. The icon names point at
   symbols inside the SVG sprite in index.html. */
const CATEGORY_META = {
  "Art and Craft": {
    icon: "i-art",
    hint: "Colours, brushes, craft supplies",
  },
  "Bags & Accessories": {
    icon: "i-bag",
    hint: "Bags, bottles, umbrellas",
  },
  "Books": {
    icon: "i-book",
    hint: "Textbooks, notebooks, registers",
  },
  "Clothing": {
    icon: "i-shirt",
    hint: "Uniform, shoes, jackets",
  },
  "Electronics": {
    icon: "i-phone",
    hint: "Phones, laptops, chargers",
  },
  "Musical Instruments": {
    icon: "i-music",
    hint: "Guitars, flutes, keyboards",
  },
  "Personal Care": {
    icon: "i-bottle",
    hint: "Sanitiser, mirrors, grooming",
  },
  "Sports & Games": {
    icon: "i-ball",
    hint: "Balls, bats, rackets",
  },
  "Stationery": {
    icon: "i-pencil",
    hint: "Pens, files, geometry tools",
  },
  "Valuables": {
    icon: "i-wallet",
    hint: "Wallets, keys, cards",
  },
};

const CATEGORY_FALLBACK = [
  "var(--cat-art)", "var(--cat-bags)", "var(--cat-books)",
  "var(--cat-clothing)", "var(--cat-electronics)", "var(--cat-music)",
  "var(--cat-personal)", "var(--cat-sports)", "var(--cat-stationery)",
  "var(--cat-valuables)", "var(--cat-uncategorised)",
];

/* Step 2 of the report wizard gives every category its own light tint.
   The tint/ink pair is derived from the shared category accent below, so
   the wizard tiles, the dashboard donut and the legend always agree. */

const PAGE_META = {
  dashboard: ["Dashboard", "A quick look at what's moving on the board."],
  reports: ["Reports", "Search, filter and manage every lost & found report."],
  new: ["New report", "Tell us what's missing — or what you've found."],
  match: ["Smart match", "Upload a photo and let the board find a likely match."],
  settings: ["Personalise", "Theme, motion and app access for this device."],
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const state = {
  client: null,
  reports: [],
  view: "dashboard",
  filters: { type: "", category: "", subcategory: "", q: "", sort: "newest" },
  wizard: null,
  matchType: "Lost",
  detail: null,
  admin: null,
  isAdmin: false,
  online: navigator.onLine,
  deferredInstall: null,
  refreshTimer: null,
};

const CACHE_KEY = "findit.reports.v1";
const MY_REPORTS_KEY = "findit.myReports.v1";
const MOTION_KEY = "findit.reduceMotion.v1";
const THEME_KEY = "findit.theme.v1";
const DB_NAME = "findit";
const DB_VERSION = 1;
const OUTBOX = "outbox";

/* ------------------------------------------------------------
   Small helpers
   ------------------------------------------------------------ */

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => {
    const map = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return map[character];
  });
}

function truncate(text, length) {
  const clean = String(text ?? "").trim();
  if (clean.length <= length) return clean;
  return `${clean.slice(0, length - 1).trimEnd()}…`;
}

function todayISO() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function dateISOFromDate(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

/* The date a report is filed. Offline this is the device date. Online
   it comes from the internet: Supabase's server_today() first, then
   the HTTP Date header of the page itself. */
async function internetTodayISO() {
  if (state.client) {
    try {
      const { data, error } = await state.client.rpc("server_today");
      if (!error && data) {
        const text = String(data).slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
      }
    } catch (_error) {
      // The RPC may not exist until supabase-database.sql is run.
    }
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    const response = await fetch(window.location.href, {
      method: "HEAD",
      cache: "no-store",
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    const header = response.headers.get("date");
    if (header) {
      const date = new Date(header);
      if (!Number.isNaN(date.getTime())) return dateISOFromDate(date);
    }
  } catch (_error) {
    // Offline or the network refused the request.
  }

  return "";
}

async function resolveReportedDate({ force = false } = {}) {
  const wizard = state.wizard;
  if (!wizard) return todayISO();

  if (!force && wizard.reportedDate) return wizard.reportedDate;

  const fallback = todayISO();
  if (!navigator.onLine) {
    wizard.reportedDate = fallback;
    return fallback;
  }

  const onlineDate = await internetTodayISO();
  wizard.reportedDate = onlineDate || fallback;
  return wizard.reportedDate;
}

async function prepareReportedDate() {
  const wizard = state.wizard;
  if (!wizard) return;

  wizard.reportedDate = todayISO();
  if (!navigator.onLine) return;

  await resolveReportedDate({ force: true });

  if (state.wizard === wizard && state.view === "new" && wizard.step === 4) {
    renderWizard();
  }
}


function formatDate(value) {
  if (!value) return "—";
  const text = String(value);
  const date = text.length === 10 ? new Date(`${text}T00:00:00`) : new Date(text);
  if (Number.isNaN(date.getTime())) return text;
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function relativeTime(value) {
  if (!value) return "just now";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "just now";
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(value);
}

function toast(message) {
  const element = $("#toast");
  if (!element) return;
  element.textContent = message;
  element.classList.remove("hidden");
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => element.classList.add("hidden"), 3400);
}

function publicAppUrl() {
  try {
    const url = new URL(window.location.href);
    url.search = "";
    url.hash = "";
    if (/\/index\.html$/i.test(url.pathname)) {
      url.pathname = url.pathname.replace(/index\.html$/i, "");
    }
    return url.href;
  } catch (error) {
    return window.location.origin + window.location.pathname;
  }
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    try {
      const field = document.createElement("textarea");
      field.value = text;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.appendChild(field);
      field.select();
      const copied = document.execCommand("copy");
      field.remove();
      return copied;
    } catch (fallbackError) {
      return false;
    }
  }
}

function reduceMotionEnabled() {
  return document.documentElement.classList.contains("reduce-motion");
}

function categoryColor(name) {
  if (CATEGORY_COLORS[name]) return CATEGORY_COLORS[name];
  const total = Array.from(String(name)).reduce(
    (sum, character) => sum + character.charCodeAt(0),
    0
  );
  return CATEGORY_FALLBACK[total % CATEGORY_FALLBACK.length];
}

/* Wizard category tiles borrow the exact accent used by the dashboard
   chart and legend, so a colour always means the same category. */
function categoryTint(name) {
  const base = categoryColor(name).replace(/^var\(/, "").replace(/\)$/, "");
  return { tint: `var(${base}-tint)`, ink: `var(${base}-ink)` };
}

function uniqueSubcategories() {
  const seen = new Set();
  const result = [];
  Object.values(SUBCATEGORIES).forEach((list) => {
    (list || []).forEach((item) => {
      if (!seen.has(item)) {
        seen.add(item);
        result.push(item);
      }
    });
  });
  return result;
}

/* The dropdowns are built from the published taxonomy only. Old reports
   that stored a custom "Others (Specify)" name are grouped as
   Uncategorised in the chart and never offered as a choice again. */
function categoryOptions() {
  return CATEGORIES.slice();
}

function subcategoryOptions(category) {
  if (!category) return uniqueSubcategories();
  return (SUBCATEGORIES[category] || []).slice();
}

function selectedCategory(wizard) {
  return wizard ? wizard.category : "";
}

function selectedSubcategory(wizard) {
  return wizard ? wizard.subcategory : "";
}

function newId() {
  if (window.crypto && window.crypto.randomUUID) {
    return window.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const random = (Math.random() * 16) | 0;
    const value = character === "x" ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

function configReady() {
  return Boolean(
    CONFIG.supabaseUrl &&
    CONFIG.supabaseAnonKey &&
    !String(CONFIG.supabaseUrl).includes("YOUR-PROJECT") &&
    !String(CONFIG.supabaseAnonKey).includes("YOUR-SUPABASE") &&
    window.supabase &&
    window.supabase.createClient
  );
}

const MAX_PHOTOS = 5;

function maxUploadMb() {
  return Number(CONFIG.maxUploadMb) || 8;
}

function maxUploadBytes() {
  return maxUploadMb() * 1024 * 1024;
}

function fileExtension(mime, name) {
  const map = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/bmp": "bmp",
  };
  if (mime && map[mime]) return map[mime];
  if (name && name.includes(".")) {
    const extension = name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "");
    if (extension) return extension;
  }
  return "jpg";
}

function lostPhotoUrl(path) {
  if (!path || !state.client) return "";
  const result = state.client.storage.from("lost-photos").getPublicUrl(path);
  return result && result.data ? result.data.publicUrl : "";
}

/* Every image extension the site accepts. Some browsers send an empty
   or generic MIME type for these files (notably .jfif, .heic and RAW
   camera formats), so the extension is used as a fallback. */
const IMAGE_EXTENSIONS = new Set(
  (
    "jpg jpeg jpe jfif pjpeg png apng webp gif bmp dib avif heic heif " +
    "tif tiff ico cur svg jxl jp2 j2k jpf jpx jpm psd tga raw cr2 cr3 " +
    "nef nrw arw srf sr2 dng orf rw2 raf pef srw erf kdc dcr x3f"
  ).split(" ")
);

const IMAGE_MIME_HINTS = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  jpe: "image/jpeg",
  jfif: "image/jpeg",
  pjpeg: "image/jpeg",
  png: "image/png",
  apng: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  dib: "image/bmp",
  avif: "image/avif",
  heic: "image/heic",
  heif: "image/heif",
  tif: "image/tiff",
  tiff: "image/tiff",
  ico: "image/x-icon",
  cur: "image/x-icon",
  svg: "image/svg+xml",
};

const IMAGE_ACCEPT =
  "image/*,.jpg,.jpeg,.jpe,.jfif,.pjpeg,.png,.apng,.webp,.gif,.bmp,.dib," +
  ".avif,.heic,.heif,.tif,.tiff,.ico,.cur,.svg,.jxl,.jp2,.j2k,.jpf,.jpx," +
  ".jpm,.psd,.tga,.raw,.cr2,.cr3,.nef,.nrw,.arw,.srf,.sr2,.dng,.orf,.rw2," +
  ".raf,.pef,.srw,.erf,.kdc,.dcr,.x3f";

function imageExtension(file) {
  const name = file && file.name ? file.name : "";
  return name.includes(".") ? name.split(".").pop().toLowerCase() : "";
}

function normaliseImageType(file) {
  const type = String(file && file.type ? file.type : "").toLowerCase();

  if (
    type === "image/jpg" ||
    type === "image/jfif" ||
    type === "image/pjpeg" ||
    type === "image/jpe"
  ) {
    return "image/jpeg";
  }
  if (type.startsWith("image/")) return type;

  const extension = imageExtension(file);
  if (IMAGE_MIME_HINTS[extension]) return IMAGE_MIME_HINTS[extension];
  if (IMAGE_EXTENSIONS.has(extension)) return `image/x-${extension}`;

  return "image/jpeg";
}

function isImageFile(file) {
  const type = String(file && file.type ? file.type : "").toLowerCase();
  return (
    type.startsWith("image/") || IMAGE_EXTENSIONS.has(imageExtension(file))
  );
}

/* Show an image, but keep the file reachable when the browser cannot
   draw it (HEIC, RAW, ...). Instead of a broken-image icon the visitor
   gets an "Open image" link. */
function photoMarkup(url, alt) {
  const safeUrl = escapeHtml(url || "");
  return `<span class="photo-frame">
      <img class="detail-photo" src="${safeUrl}" alt="${escapeHtml(alt || "Photo")}"
        onerror="this.style.display='none';this.parentNode.querySelector('a.photo-fallback').style.display='inline-flex';">
      <a class="link-button photo-fallback" href="${safeUrl}" target="_blank" rel="noopener"
        style="display:none">Open image in a new tab</a>
    </span>`;
}

function openModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.remove("hidden");
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.add("hidden");
  if (id === "camera-modal") resetCamera();
}

/* ------------------------------------------------------------
   Saved copy of reports (works offline)
   ------------------------------------------------------------ */

function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_error) {
    return null;
  }
}

function writeCache(reports) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(reports));
  } catch (_error) {
    // The board still works when the browser refuses local storage.
  }
}

/* Reports are filed without an account. A small private token is kept
   in this browser so the person who filed a report can later mark it
   returned, while nobody (not even the filer) can delete it. */
function readMyReports() {
  try {
    const raw = localStorage.getItem(MY_REPORTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (_error) {
    return {};
  }
}

function rememberMyReport(id, token) {
  if (!id || !token) return;
  const map = readMyReports();
  map[id] = token;
  try {
    localStorage.setItem(MY_REPORTS_KEY, JSON.stringify(map));
  } catch (_error) {
    // Marking returned still works for this session through state.detail.
  }
}

function myReportToken(id) {
  if (!id) return null;
  return readMyReports()[id] || null;
}

/* ------------------------------------------------------------
   Load reports from Supabase, or from the saved copy
   ------------------------------------------------------------ */

async function loadReports({ silent = false } = {}) {
  if (!state.client || !state.online) {
    const cached = readCache();
    if (cached) state.reports = cached;
    populateCategoryControls();
    renderDashboard();
    renderReports();
    return;
  }

  try {
    const { data, error } = await state.client
      .from("public_reports")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    state.reports = data || [];
    writeCache(state.reports);
    populateCategoryControls();
    renderDashboard();
    renderReports();
  } catch (error) {
    const cached = readCache();
    if (cached && cached.length) {
      state.reports = cached;
      populateCategoryControls();
      renderDashboard();
      renderReports();
    }
    if (!silent) toast(`Could not load reports: ${error.message}`);
  }
}

/* ------------------------------------------------------------
   Offline outbox (IndexedDB)
   ------------------------------------------------------------ */

function openDb() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("This browser cannot store offline reports."));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(OUTBOX)) {
        db.createObjectStore(OUTBOX, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Offline storage failed."));
  });
}

async function addOutbox(record) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(OUTBOX, "readwrite");
    transaction.objectStore(OUTBOX).put(record);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  db.close();
}

async function getOutbox() {
  const db = await openDb();
  const rows = await new Promise((resolve, reject) => {
    const transaction = db.transaction(OUTBOX, "readonly");
    const request = transaction.objectStore(OUTBOX).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return rows;
}

async function deleteOutbox(id) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(OUTBOX, "readwrite");
    transaction.objectStore(OUTBOX).delete(id);
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
  });
  db.close();
}

async function countOutbox() {
  try {
    return (await getOutbox()).length;
  } catch (_error) {
    return 0;
  }
}

async function updateOnlineUi() {
  state.online = navigator.onLine;
  const pending = await countOutbox();
  const banner = $("#offline-banner");
  const matchOffline = $("#match-offline");
  const matchSubmit = $("#match-submit");

  if (!state.online) {
    banner.innerHTML =
      `Offline — showing saved reports. New reports will upload when you reconnect. ` +
      `<span>${pending ? `(${pending} waiting)` : ""}</span>`;
    banner.classList.remove("hidden");
    matchOffline.classList.remove("hidden");
    matchSubmit.disabled = true;
  } else if (pending) {
    banner.textContent =
      `${pending} saved report${pending === 1 ? "" : "s"} waiting to upload…`;
    banner.classList.remove("hidden");
    matchOffline.classList.add("hidden");
    matchSubmit.disabled = false;
  } else {
    banner.classList.add("hidden");
    matchOffline.classList.add("hidden");
    matchSubmit.disabled = false;
  }
}

async function syncOutbox() {
  if (!state.online || !state.client) return;

  let rows = [];
  try {
    rows = await getOutbox();
  } catch (_error) {
    return;
  }
  if (!rows.length) {
    await updateOnlineUi();
    return;
  }

  let uploaded = 0;
  for (const record of rows) {
    try {
      const uploadedId = await sendReport(record);
      rememberMyReport(uploadedId || record.id, record.ownerToken);
      await deleteOutbox(record.id);
      uploaded += 1;
    } catch (error) {
      console.warn("Could not upload saved report", error);
      break;
    }
  }

  if (uploaded) {
    toast(`${uploaded} saved report${uploaded === 1 ? "" : "s"} uploaded.`);
    await loadReports({ silent: true });
  }
  await updateOnlineUi();
}

/* ------------------------------------------------------------
   Dashboard
   ------------------------------------------------------------ */

function renderDashboard() {
  const reports = state.reports;
  const total = reports.length;
  const open = reports.filter((report) => report.status === "Open");
  const lost = open.filter((report) => report.report_type === "Lost").length;
  const found = open.filter((report) => report.report_type === "Found").length;
  const returned = reports.filter((report) => report.status === "Returned").length;

  $("#stat-open").textContent = String(open.length);
  $("#stat-total").textContent = `of ${total} report${total === 1 ? "" : "s"}`;
  $("#stat-lost").textContent = String(lost);
  $("#stat-found").textContent = String(found);

  const bell = $("#bell-count");
  if (bell) {
    bell.textContent = open.length > 99 ? "99+" : String(open.length);
    bell.classList.toggle("hidden", open.length === 0);
  }

  if (total) {
    const accuracy = Math.round((returned * 100) / total);
    $("#stat-accuracy").textContent = `${accuracy}%`;
    $("#stat-accuracy").style.color = "var(--green)";
    $("#stat-accuracy-note").textContent =
      `${returned} of ${total} report${total === 1 ? "" : "s"} reunited`;
  } else {
    $("#stat-accuracy").textContent = "—";
    $("#stat-accuracy").style.color = "var(--faint)";
    $("#stat-accuracy-note").textContent = "No reports yet";
  }

  drawCategoryChart();
  renderRecent();
}

function drawCategoryChart() {
  const donut = $("#category-donut");
  if (!donut) return;

  const counts = {};
  state.reports.forEach((report) => {
    const raw = String(report.category || "").trim();
    const name = CATEGORIES.includes(raw) ? raw : UNCATEGORISED;
    counts[name] = (counts[name] || 0) + 1;
  });

  const data = Object.entries(counts)
    .filter(([, count]) => count > 0)
    .sort((first, second) => second[1] - first[1]);

  const total = data.reduce((sum, [, count]) => sum + count, 0);
  const totalLabel = $("#donut-total");
  const legend = $("#category-legend");

  if (!total) {
    donut.style.background = "conic-gradient(var(--line-soft) 0deg 360deg)";
    if (totalLabel) totalLabel.textContent = "0";
    if (legend) {
      legend.innerHTML =
        '<p class="muted small">Add a report to see the breakdown.</p>';
    }
    return;
  }

  if (totalLabel) totalLabel.textContent = String(total);

  /* Build the donut from coloured slices with a thin gap in the card
     colour so the ring reads cleanly on the navy surface. */
  let start = 0;
  const stops = [];
  data.forEach(([name, count]) => {
    const sweep = (count / total) * 360;
    const gap = Math.min(0.8, sweep / 4);
    stops.push(`var(--card) ${start}deg ${start + gap}deg`);
    stops.push(
      `${categoryColor(name)} ${start + gap}deg ${start + sweep}deg`
    );
    start += sweep;
  });
  stops.push(`var(--card) ${start}deg 360deg`);
  donut.style.background = `conic-gradient(from -90deg, ${stops.join(", ")})`;

  if (legend) {
    legend.innerHTML = data
      .map(([name, count]) => `
        <div class="legend-row">
          <span class="legend-dot" style="background:${categoryColor(name)}"></span>
          <span class="legend-name">${escapeHtml(name)}</span>
          <span class="legend-value">${count} · ${Math.round((count * 100) / total)}%</span>
        </div>
      `)
      .join("");
  }
}

function renderRecent() {
  const list = $("#recent-list");
  if (!list) return;

  const rows = state.reports
    .slice()
    .sort((first, second) => new Date(second.created_at || 0) - new Date(first.created_at || 0))
    .slice(0, 6);

  if (!rows.length) {
    list.innerHTML =
      '<p class="muted small" style="padding:18px 2px;">Nothing here yet. Your newest reports will appear here.</p>';
    return;
  }

  list.innerHTML = rows
    .map((report) => {
      const found = report.report_type === "Found";
      const returned = report.status === "Returned";
      const name = found
        ? `Found item · ${report.category}`
        : report.subcategory || "Report";
      const avatarClass = returned ? "returned" : found ? "found" : "lost";
      const pill = returned
        ? '<span class="pill returned">Returned</span>'
        : `<span class="pill ${found ? "found" : "lost"}">${found ? "Found" : "Lost"}</span>`;

      return `
        <button class="recent-row" type="button" data-report-id="${escapeHtml(report.id)}">
          <span class="recent-avatar ${avatarClass}">${found ? "F" : "L"}</span>
          <span class="recent-body">
            <span class="recent-name">${escapeHtml(name)}</span>
            <span class="recent-caption"><span class="recent-type ${found ? "found" : "lost"}">${found ? "Found" : "Lost"} report</span> · ${escapeHtml(relativeTime(report.created_at))}</span>
          </span>
          ${pill}
        </button>
      `;
    })
    .join("");
}

/* ------------------------------------------------------------
   Reports table
   ------------------------------------------------------------ */

function filteredReports() {
  const filters = state.filters;
  let rows = state.reports.slice();

  if (filters.type) {
    rows = rows.filter((report) => report.report_type === filters.type);
  }
  if (filters.category) {
    rows = rows.filter((report) => report.category === filters.category);
  }
  if (filters.subcategory) {
    rows = rows.filter((report) => report.subcategory === filters.subcategory);
  }

  const query = filters.q.trim().toLowerCase();
  if (query) {
    rows = rows.filter((report) =>
      [
        report.subcategory,
        report.category,
        report.description,
        report.location,
        report.contact,
        report.report_type,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query)
    );
  }

  if (filters.sort === "oldest") {
    rows.sort((first, second) => new Date(first.created_at || 0) - new Date(second.created_at || 0));
  } else if (filters.sort === "category") {
    rows.sort((first, second) => String(first.category).localeCompare(String(second.category)));
  } else {
    rows.sort((first, second) => new Date(second.created_at || 0) - new Date(first.created_at || 0));
  }

  return rows;
}

function renderReports() {
  const rows = filteredReports();
  const body = $("#reports-body");
  const empty = $("#reports-empty");
  const count = $("#result-count");
  if (!body) return;

  count.textContent = `${rows.length} report${rows.length === 1 ? "" : "s"} shown`;
  empty.classList.toggle("hidden", rows.length !== 0);

  body.innerHTML = rows
    .map((report) => {
      const found = report.report_type === "Found";
      const returned = report.status === "Returned";
      const location = found ? "Private" : report.location || "—";
      const date = found ? "Private" : formatDate(report.report_date);

      return `
        <tr data-report-id="${escapeHtml(report.id)}">
          <td>
            <div class="item-name">${escapeHtml(report.subcategory || "Report")}</div>
            <div class="item-sub">${escapeHtml(truncate(report.description || "", 70))}</div>
          </td>
          <td><span class="pill ${found ? "found" : "lost"}">${found ? "Found" : "Lost"}</span></td>
          <td>${escapeHtml(report.category || "")}</td>
          <td>${escapeHtml(location)}</td>
          <td>${escapeHtml(date)}</td>
          <td>${escapeHtml(report.contact || "")}</td>
          <td>${returned ? '<span class="pill returned">Returned</span>' : "Open"}</td>
        </tr>
      `;
    })
    .join("");
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function exportCsv() {
  if (!state.isAdmin) {
    toast("Only an admin can export reports.");
    return;
  }

  const rows = filteredReports();
  const lines = [
    ["Type", "Category", "Subcategory", "Description", "Location", "Date", "Contact", "Status", "Created"],
  ];

  rows.forEach((report) => {
    lines.push([
      report.report_type,
      report.category,
      report.subcategory,
      report.description || "",
      report.location || "",
      report.report_date || "",
      report.contact || "",
      report.status || "",
      report.created_at || "",
    ]);
  });

  const csv = lines.map((line) => line.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "findit-reports.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/* ------------------------------------------------------------
   Category and subcategory controls
   ------------------------------------------------------------ */

function populateCategoryControls() {
  const categoryFilter = $("#category-filter");
  if (categoryFilter) {
    categoryFilter.innerHTML =
      '<option value="">All categories</option>' +
      categoryOptions().map(
        (category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`
      ).join("");
    categoryFilter.value = state.filters.category;
  }

  const matchCategory = $("#match-category");
  if (matchCategory) {
    const previous = matchCategory.value;
    matchCategory.innerHTML =
      '<option value="">Choose a category</option>' +
      categoryOptions().map(
        (category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`
      ).join("");
    if (previous && categoryOptions().includes(previous)) {
      matchCategory.value = previous;
    }
  }

  syncSubcategoryFilter();
  syncMatchSubcategories();
}

function syncSubcategoryFilter() {
  const select = $("#subcategory-filter");
  if (!select) return;

  const options = subcategoryOptions(state.filters.category);

  select.innerHTML =
    '<option value="">All subcategories</option>' +
    options
      .map((item) => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`)
      .join("");
  select.value = state.filters.subcategory;
}

function syncMatchSubcategories() {
  const category = $("#match-category");
  const select = $("#match-subcategory");
  if (!category || !select) return;

  const previous = select.value;
  const options = subcategoryOptions(category.value);
  select.innerHTML =
    `<option value="">${category.value ? "Choose a subcategory" : "Choose a category first"}</option>` +
    options
      .map((item) => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`)
      .join("");
  select.disabled = !category.value;
  if (previous && options.includes(previous)) select.value = previous;
}

/* ------------------------------------------------------------
   New report wizard
   ------------------------------------------------------------ */

function makeWizard() {
  return {
    step: 0,
    type: "Lost",
    category: "",
    subcategory: "",
    description: "",
    location: "",
    date: todayISO(),
    reportedDate: todayISO(),
    contact: "",
    photos: [],
  };
}

function clearWizardPhotos(wizard) {
  if (!wizard) return;
  (wizard.photos || []).forEach((photo) => {
    if (photo.preview) URL.revokeObjectURL(photo.preview);
  });
  wizard.photos = [];
}

function resetWizard() {
  clearWizardPhotos(state.wizard);
  state.wizard = makeWizard();
  prepareReportedDate();
  renderWizard();
}

function renderWizard() {
  if (!state.wizard) state.wizard = makeWizard();

  const wizard = state.wizard;
  const steps = ["Type", "Category", "Subcategory", "Description", "Details"];

  $("#wizard-progress").innerHTML = steps
    .map((label, index) => `
      <div class="progress-segment ${index < wizard.step ? "done" : ""} ${index === wizard.step ? "current" : ""}">
        <div class="progress-bar"></div>
        <span class="progress-label">${label}</span>
      </div>
    `)
    .join("");

  $("#wizard-body").innerHTML = wizardBody(wizard);
  $("#wizard-error").textContent = "";
  $("#wizard-back").disabled = wizard.step === 0;
  $("#wizard-step-count").textContent =
    `Step ${wizard.step + 1} of ${steps.length}`;
  $("#wizard-next").innerHTML =
    wizard.step === steps.length - 1
      ? "Submit report"
      : `Next <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-arrow-right"></use></svg>`;
  $("#wizard-hint").textContent = wizardHint(wizard);
}

function optionIcon(icon, color, small) {
  return `<span class="choice-icon${small ? " choice-icon-sm" : ""}"
    style="background:color-mix(in srgb, ${color} 14%, transparent);color:${color}" aria-hidden="true">
    <svg class="icon" viewBox="0 0 24 24"><use href="#${icon}"></use></svg>
  </span>`;
}

function tintedOptionIcon(icon) {
  return `<span class="choice-icon choice-icon-tint" aria-hidden="true">
    <svg class="icon" viewBox="0 0 24 24"><use href="#${icon}"></use></svg>
  </span>`;
}

function categoryChoice(category, selected) {
  const meta = CATEGORY_META[category] || { icon: "i-package", hint: "" };
  const tint = categoryTint(category);
  return `
    <button class="choice option choice-tint ${selected ? "selected" : ""}" type="button"
      style="--tint:${tint.tint};--tint-ink:${tint.ink}" data-wizard-category="${escapeHtml(category)}">
      ${tintedOptionIcon(meta.icon)}
      <span class="choice-copy">
        <span class="choice-name">${escapeHtml(category)}</span>
        ${meta.hint ? `<span class="choice-hint">${escapeHtml(meta.hint)}</span>` : ""}
      </span>
      <span class="choice-tick" aria-hidden="true">
        <svg class="icon" viewBox="0 0 24 24"><use href="#i-check"></use></svg>
      </span>
    </button>`;
}

function subcategoryChoice(subcategory, category, selected) {
  const meta = CATEGORY_META[category] || { icon: "i-package" };
  return `
    <button class="choice option option-slim ${selected ? "selected" : ""}" type="button"
      data-wizard-subcategory="${escapeHtml(subcategory)}">
      ${optionIcon(meta.icon, categoryColor(category), true)}
      <span class="choice-copy">
        <span class="choice-name">${escapeHtml(subcategory)}</span>
      </span>
      <span class="choice-tick" aria-hidden="true">
        <svg class="icon" viewBox="0 0 24 24"><use href="#i-check"></use></svg>
      </span>
    </button>`;
}

function wizardBody(wizard) {
  if (wizard.step === 0) {
    return `
      <h3>What happened?</h3>
      <p class="help">Choose whether you lost an item or found one.</p>
      <div class="choice-grid">
        <button class="choice big lost ${wizard.type === "Lost" ? "selected" : ""}"
          type="button" data-wizard-type="Lost">
          LOST
          <small>I cannot find my item</small>
        </button>
        <button class="choice big found ${wizard.type === "Found" ? "selected" : ""}"
          type="button" data-wizard-type="Found">
          FOUND
          <small>I found someone else's item</small>
        </button>
      </div>
    `;
  }

  if (wizard.step === 1) {
    return `
      <h3>Choose a category</h3>
      <p class="help">Start with the broad type of item.</p>
      <div class="choice-grid">
        ${CATEGORIES.map((category) => categoryChoice(category, wizard.category === category)).join("")}
      </div>
    `;
  }

  if (wizard.step === 2) {
    const options = subcategoryOptions(wizard.category);
    return `
      <h3>Choose a subcategory</h3>
      <p class="help">Narrow it down so reports are easier to match.</p>
      <div class="choice-grid">
        ${options.map((subcategory) =>
          subcategoryChoice(subcategory, wizard.category, wizard.subcategory === subcategory)
        ).join("")}
      </div>
    `;
  }

  if (wizard.step === 3) {
    const note =
      wizard.type === "Found"
        ? "For Found reports this description is stored privately and used only for Smart Match."
        : "This description will be public on the board.";

    return `
      <h3>Describe the item</h3>
      <p class="help">Add colour, brand, size, marks or anything distinctive.</p>
      <label class="field">
        <span>Description</span>
        <textarea id="wizard-description" rows="6" maxlength="2000"
          placeholder="For example: dark blue backpack with a white logo and a broken zip">${escapeHtml(wizard.description)}</textarea>
        <span class="hint" id="description-count">${wizard.description.length} / 2000</span>
      </label>
      <p class="private-note">${escapeHtml(note)}</p>
    `;
  }

  const required = wizard.type === "Found";
  const photos = wizard.photos || [];

  const photoTiles = photos
    .map((photo, index) => `
      <figure class="photo-tile">
        <img src="${escapeHtml(photo.preview)}" alt="Selected photo ${index + 1}">
        <button class="photo-tile-remove" type="button" data-wizard-remove-photo="${index}"
          aria-label="Remove photo ${index + 1}">×</button>
        ${index === 0 ? '<span class="photo-tile-badge">Main</span>' : ""}
      </figure>
    `)
    .join("");

  const photoBlock = `
    <div class="field">
      <span>Item photos ${required ? "* — at least one required for Found" : "— optional"}</span>
      <div class="photo-add-row">
        <div class="photo-add">
          <button class="button secondary photo-add-button" type="button"
            data-photo-menu aria-haspopup="true" aria-expanded="false">
            Add image <span aria-hidden="true">▾</span>
          </button>
          <div class="photo-add-menu hidden" role="menu">
            <button type="button" role="menuitem" data-photo-source="camera">
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-camera"></use></svg>
              Camera
            </button>
            <button type="button" role="menuitem" data-photo-source="upload">
              <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-image"></use></svg>
              Upload image
            </button>
          </div>
        </div>
        <span class="photo-count" id="photo-count">${photos.length} / ${MAX_PHOTOS} photos</span>
      </div>
      <input id="wizard-photo" type="file" class="file-input-hidden"
        accept="${IMAGE_ACCEPT}" multiple>
      <span class="hint">Any image format · up to ${maxUploadMb()} MB each · maximum ${MAX_PHOTOS} photos</span>
    </div>
    ${photos.length ? `<div class="photo-grid">${photoTiles}</div>` : ""}
  `;

  return `
    <h3>When and Where?</h3>
    <p class="help">Add the remaining report details and submit.</p>

    <label class="field">
      <span>Place where Lost/Found? *</span>
      <input id="wizard-location" type="text" maxlength="200"
        value="${escapeHtml(wizard.location)}" placeholder="For example: Library, second floor">
    </label>

    <label class="field">
      <span>Date lost/found *</span>
      <input id="wizard-date" type="date" value="${escapeHtml(wizard.date)}">
      <span class="hint">You can change this if the item was lost or found earlier.</span>
    </label>

    <label class="field">
      <span>Date reported</span>
      <input id="wizard-reported-date" type="date" readonly
        value="${escapeHtml(wizard.reportedDate || "")}"
        aria-readonly="true" tabindex="-1">
      <span class="hint" id="reported-date-hint">${
        wizard.reportedDate
          ? navigator.onLine
            ? "Taken automatically from the internet date."
            : "Taken automatically from this device's date (offline)."
          : "Checking the date…"
      }</span>
    </label>

    <label class="field">
      <span>Contact information *</span>
      <input id="wizard-contact" type="tel" inputmode="numeric" maxlength="10"
        value="${escapeHtml(wizard.contact)}" placeholder="10 digits, no spaces">
      <span class="hint">This number is public so the owner can contact you.</span>
    </label>

    ${photoBlock}

    <p class="private-note">${
      required
        ? "Found photos are stored privately and are never shown to visitors."
        : "Lost photos may be shown with the public report."
    }</p>
  `;
}

function wizardHint(wizard) {
  if (wizard.step === 4) {
    const base = wizard.type === "Found"
      ? "A photo is required for Found reports."
      : "A photo is optional for Lost reports.";
    return `${base} Add up to ${MAX_PHOTOS} photos (${maxUploadMb()} MB each).`;
  }
  return "";
}

function validateWizardStep() {
  const wizard = state.wizard;
  if (!wizard) return "The form is not ready.";

  if (wizard.step === 0 && !wizard.type) return "Choose Lost or Found.";
  if (wizard.step === 1 && !wizard.category) return "Choose a category.";
  if (wizard.step === 2 && !wizard.subcategory) return "Choose a subcategory.";

  if (wizard.step === 3) {
    if (!wizard.description.trim()) return "Please describe the item.";
    if (wizard.description.length > 2000) return "The description is too long.";
  }

  if (wizard.step === 4) {
    if (!wizard.location.trim()) return "Add the location.";
    if (wizard.location.length > 200) return "The location is too long.";
    if (!wizard.date) return "Choose the date lost or found.";
    const latest = wizard.reportedDate || todayISO();
    if (wizard.date > latest) return "The date lost or found cannot be in the future.";
    if (!/^\d{1,10}$/.test(wizard.contact)) {
      return "Enter a contact number using 1 to 10 digits.";
    }
    if (wizard.type === "Found" && !(wizard.photos || []).length) {
      return "At least one photo is required for a Found report.";
    }
  }

  return "";
}

function saveDetailFields() {
  const wizard = state.wizard;
  if (!wizard) return;

  const location = $("#wizard-location");
  if (location) wizard.location = location.value;

  const date = $("#wizard-date");
  if (date) wizard.date = date.value;

  const contact = $("#wizard-contact");
  if (contact) {
    const cleaned = contact.value.replace(/\D/g, "").slice(0, 10);
    contact.value = cleaned;
    wizard.contact = cleaned;
  }
}

async function wizardNext() {
  const wizard = state.wizard;
  if (!wizard) return;

  if (wizard.step === 3) {
    wizard.description = $("#wizard-description").value;
  } else if (wizard.step === 4) {
    saveDetailFields();
  }

  const problem = validateWizardStep();
  if (problem) {
    $("#wizard-error").textContent = problem;
    return;
  }

  if (wizard.step < 4) {
    wizard.step += 1;

    if (wizard.step === 4) {
      const needsDate = !wizard.reportedDate || wizard.reportedDate === todayISO();
      if (needsDate && navigator.onLine) {
        wizard.reportedDate = "";
        renderWizard();
        await resolveReportedDate({ force: true });
        if (state.wizard !== wizard || wizard.step !== 4) return;
      }
    }

    renderWizard();
    scrollWizardToTop();
    return;
  }

  submitReport();
}

function wizardBack() {
  const wizard = state.wizard;
  if (!wizard) return;

  if (wizard.step === 4) saveDetailFields();
  if (wizard.step === 3) wizard.description = $("#wizard-description").value;

  wizard.step = Math.max(0, wizard.step - 1);
  renderWizard();
  scrollWizardToTop();
}

/* Back and Next should always show the start of the wizard, above the
   category/option area and the following questions. */
function scrollWizardToTop() {
  requestAnimationFrame(() => {
    try {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (_error) {
      window.scrollTo(0, 0);
    }
  });
}

async function addWizardPhotos(files) {
  const wizard = state.wizard;
  if (!wizard) return;

  const list = Array.from(files || []).filter(Boolean);
  if (!list.length) return;

  saveDetailFields();

  let problem = "";
  let added = 0;

  for (const file of list) {
    if ((wizard.photos || []).length >= MAX_PHOTOS) {
      problem = `You can add up to ${MAX_PHOTOS} photos per report.`;
      break;
    }
    if (!isImageFile(file)) {
      problem = "Please choose an image file.";
      continue;
    }
    if (file.size > maxUploadBytes()) {
      problem = `${file.name || "That image"} is too large (maximum ${maxUploadMb()} MB per photo).`;
      continue;
    }

    let signature = null;
    try {
      signature = await computePhotoSignature(file);
    } catch (_error) {
      /* Some image formats (HEIC, AVIF, RAW, ...) cannot be decoded by
         the browser. Keep the file anyway; it simply will not have a
         Smart Match signature. */
    }

    if (!wizard.photos) wizard.photos = [];
    wizard.photos.push({
      file,
      name: file.name || `photo-${wizard.photos.length + 1}.jpg`,
      type: normaliseImageType(file),
      signature,
      preview: URL.createObjectURL(file),
    });
    added += 1;
  }

  if (added) {
    renderWizard();
  }

  if (problem) {
    const error = $("#wizard-error");
    if (error) error.textContent = problem;
  }
}

async function handleWizardPhoto(input) {
  const files = input.files ? Array.from(input.files) : [];
  input.value = "";
  await addWizardPhotos(files);
}

function removeWizardPhoto(index) {
  const wizard = state.wizard;
  if (!wizard) return;

  saveDetailFields();
  const photos = wizard.photos || [];
  const at = Number(index);
  const photo = photos[Number.isInteger(at) && at >= 0 ? at : photos.length - 1];
  if (!photo) return;

  if (photo.preview) URL.revokeObjectURL(photo.preview);
  wizard.photos = photos.filter((item) => item !== photo);
  renderWizard();
}

/* ------------------------------------------------------------
   Live camera
   ------------------------------------------------------------ */

const cameraState = {
  stream: null,
  blob: null,
  preview: null,
};

function cameraErrorText(error) {
  const name = error && error.name ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Camera permission was denied. Allow camera access in the browser settings, or use Upload image instead.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No camera was found. Connect a webcam, or use Upload image instead.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "The camera is being used by another app. Close it and try again, or use Upload image instead.";
  }
  if (name === "OverconstrainedError") {
    return "This device has no suitable camera. Use Upload image instead.";
  }
  return error && error.message
    ? error.message
    : "The camera could not be started. Use Upload image instead.";
}

function stopCameraStream() {
  if (cameraState.stream) {
    cameraState.stream.getTracks().forEach((track) => track.stop());
    cameraState.stream = null;
  }
  const video = $("#camera-video");
  if (video) video.srcObject = null;
}

function resetCamera() {
  stopCameraStream();
  if (cameraState.preview) URL.revokeObjectURL(cameraState.preview);
  cameraState.preview = null;
  cameraState.blob = null;

  const shot = $("#camera-shot");
  if (shot) {
    shot.removeAttribute("src");
    shot.classList.add("hidden");
  }

  const liveActions = $("#camera-actions-live");
  const shotActions = $("#camera-actions-shot");
  if (liveActions) liveActions.classList.remove("hidden");
  if (shotActions) shotActions.classList.add("hidden");
}

/* Prefer the rear camera. If the device cannot provide it (most
   laptops only have one webcam), fall back to that webcam. A denied
   permission is not retried. */
async function openRearCamera() {
  const attempts = [
    { video: { facingMode: { exact: "environment" } }, audio: false },
    {
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
      audio: false,
    },
    { video: true, audio: false },
  ];

  let lastError = null;

  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (error) {
      lastError = error;
      if (error && (error.name === "NotAllowedError" || error.name === "SecurityError")) {
        throw error;
      }
    }
  }

  throw lastError || new Error("No camera is available.");
}

async function startCamera() {
  const wizard = state.wizard;
  if (!wizard) return;

  if ((wizard.photos || []).length >= MAX_PHOTOS) {
    toast(`You can add up to ${MAX_PHOTOS} photos per report.`);
    return;
  }

  resetCamera();

  const video = $("#camera-video");
  const shot = $("#camera-shot");
  const placeholder = $("#camera-placeholder");
  const capture = $("#camera-capture");
  const error = $("#camera-error");
  const hint = $("#camera-hint");

  if (error) error.textContent = "";
  if (hint) {
    hint.textContent =
      "Allow camera access when your browser asks. Nothing is saved until you press Use photo.";
  }
  if (placeholder) {
    placeholder.textContent = "Starting camera…";
    placeholder.classList.remove("hidden");
  }
  if (video) video.classList.remove("hidden");
  if (shot) shot.classList.add("hidden");
  if (capture) capture.disabled = true;

  openModal("camera-modal");

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    if (placeholder) placeholder.textContent = "Camera is not available in this browser.";
    if (error) {
      error.textContent =
        "This browser cannot open a live camera. Use Upload image instead.";
    }
    return;
  }

  try {
    const stream = await openRearCamera();

    /* The visitor may have closed the dialog while the permission
       prompt was open. Do not keep the camera running. */
    if ($("#camera-modal").classList.contains("hidden")) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    cameraState.stream = stream;
    video.srcObject = cameraState.stream;
    try {
      await video.play();
    } catch (_error) {
      // Some browsers autoplay without a visible play() promise.
    }
    if (placeholder) placeholder.classList.add("hidden");
    if (capture) {
      capture.disabled = false;
      capture.focus();
    }
  } catch (problem) {
    stopCameraStream();
    if (placeholder) placeholder.textContent = "Camera not available";
    if (error) error.textContent = cameraErrorText(problem);
  }
}

function captureCameraPhoto() {
  const video = $("#camera-video");
  const error = $("#camera-error");
  if (!cameraState.stream || !video || !video.videoWidth) {
    if (error) error.textContent = "The camera is not ready yet. Try again in a moment.";
    return;
  }

  const canvas = $("#camera-canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;

  const context = canvas.getContext("2d");
  context.drawImage(video, 0, 0, canvas.width, canvas.height);

  canvas.toBlob((blob) => {
    if (!blob) {
      if (error) error.textContent = "The photo could not be captured. Try again.";
      return;
    }
    if ($("#camera-modal").classList.contains("hidden")) return;

    cameraState.blob = blob;
    if (cameraState.preview) URL.revokeObjectURL(cameraState.preview);
    cameraState.preview = URL.createObjectURL(blob);

    const shot = $("#camera-shot");
    shot.src = cameraState.preview;
    shot.classList.remove("hidden");
    video.classList.add("hidden");

    $("#camera-actions-live").classList.add("hidden");
    $("#camera-actions-shot").classList.remove("hidden");

    /* Stop the live feed after capture to save battery. Retake starts
       a fresh stream. */
    stopCameraStream();

    const hint = $("#camera-hint");
    if (hint) hint.textContent = "Happy with this photo? Choose Use photo, or Retake to try again.";
    $("#camera-use").focus();
  }, "image/jpeg", 0.92);
}

async function retryCameraPhoto() {
  if (cameraState.preview) URL.revokeObjectURL(cameraState.preview);
  cameraState.preview = null;
  cameraState.blob = null;

  const hint = $("#camera-hint");
  if (hint) {
    hint.textContent =
      "Allow camera access when your browser asks. Nothing is saved until you press Use photo.";
  }
  await startCamera();
}

async function useCameraPhoto() {
  if (!cameraState.blob) return;

  const file = new File(
    [cameraState.blob],
    `camera-${Date.now()}.jpg`,
    { type: "image/jpeg", lastModified: Date.now() }
  );

  closeModal("camera-modal");
  await addWizardPhotos([file]);
}

async function submitReport() {
  const wizard = state.wizard;
  if (!wizard) return;

  saveDetailFields();
  const problem = validateWizardStep();
  if (problem) {
    $("#wizard-error").textContent = problem;
    return;
  }

  const photoRecords = (wizard.photos || []).map((photo) => ({
    blob: photo.file,
    name: photo.name || (photo.file ? photo.file.name : null),
    type: photo.type || (photo.file ? normaliseImageType(photo.file) : "image/jpeg"),
    phash: photo.signature ? photo.signature.phash : null,
    features: photo.signature ? photo.signature.features : null,
  }));

  const firstPhoto = photoRecords[0] || null;

  const record = {
    id: newId(),
    ownerToken: newId(),
    report_type: wizard.type,
    category: selectedCategory(wizard),
    subcategory: selectedSubcategory(wizard),
    description: wizard.description.trim(),
    location: wizard.location.trim(),
    report_date: wizard.date,
    contact: wizard.contact,
    photoBlob: firstPhoto ? firstPhoto.blob : null,
    photoName: firstPhoto ? firstPhoto.name : null,
    photoType: firstPhoto ? firstPhoto.type : null,
    phash: firstPhoto ? firstPhoto.phash : null,
    features: firstPhoto ? firstPhoto.features : null,
    photos: photoRecords,
    created_at: new Date().toISOString(),
  };

  const button = $("#wizard-next");
  button.disabled = true;
  button.textContent = "Saving…";

  if (!state.online) {
    try {
      await addOutbox(record);
      rememberMyReport(record.id, record.ownerToken);
      toast("Saved on this device. It will upload when you reconnect.");
      resetWizard();
      setView("dashboard");
      await updateOnlineUi();
    } catch (error) {
      $("#wizard-error").textContent = `Could not save offline: ${error.message}`;
    } finally {
      button.disabled = false;
      button.textContent = "Submit report";
    }
    return;
  }

  if (!state.client) {
    $("#wizard-error").textContent = "Supabase is not configured. Add your keys in config.js.";
    button.disabled = false;
    button.textContent = "Submit report";
    return;
  }

  try {
    const id = await sendReport(record);
    rememberMyReport(id || record.id, record.ownerToken);
    toast("Report added to the board.");
    resetWizard();
    await loadReports({ silent: true });
    const report = state.reports.find((item) => item.id === id);
    setView("dashboard");
    if (report) openDetail(report);
  } catch (error) {
    $("#wizard-error").textContent = error.message;
  } finally {
    button.disabled = false;
    button.textContent = "Submit report";
  }
}

async function sendReport(record) {
  if (!state.client) throw new Error("Supabase is not configured.");

  const bucket = record.report_type === "Found" ? "found-photos" : "lost-photos";

  const photoList = Array.isArray(record.photos) && record.photos.length
    ? record.photos
    : record.photoBlob
      ? [{
          blob: record.photoBlob,
          name: record.photoName,
          type: record.photoType,
          phash: record.phash,
          features: record.features,
        }]
      : [];

  const uploadedPaths = [];
  let firstPath = null;
  let firstMime = null;

  for (let index = 0; index < photoList.length; index += 1) {
    const photo = photoList[index];
    if (!photo || !photo.blob) continue;

    const type = photo.type || normaliseImageType(photo.blob);
    const extension = fileExtension(type, photo.name);
    const path = `${record.id}-${index + 1}.${extension}`;

    const { error: uploadError } = await state.client.storage
      .from(bucket)
      .upload(path, photo.blob, {
        upsert: false,
        contentType: type || "image/jpeg",
      });

    /* If a previous try already uploaded the photo, keep going.
       create_report() will return the same report id. */
    if (
      uploadError &&
      !/already exists|duplicate/i.test(uploadError.message || "")
    ) {
      if (uploadedPaths.length) {
        await state.client.storage.from(bucket).remove(uploadedPaths).catch(() => {});
      }
      if (/row-level security/i.test(uploadError.message || "")) {
        console.error("Storage upload blocked by RLS:", uploadError);
        throw new Error(
          "The photo could not be uploaded because the storage rules are not set up. " +
            "Run supabase-camera.sql in Supabase, then try again."
        );
      }
      throw new Error(`The photo could not be uploaded: ${uploadError.message}`);
    }

    uploadedPaths.push(path);
    if (!firstPath) {
      firstPath = path;
      firstMime = type || "image/jpeg";
    }
  }

  const firstPhoto = photoList[0] || {};
  const params = {
    p_report_type: record.report_type,
    p_category: record.category,
    p_subcategory: record.subcategory,
    p_description: record.description,
    p_location: record.location,
    p_report_date: record.report_date,
    p_contact: record.contact,
    p_photo_path: firstPath,
    p_photo_mime: firstMime,
    p_phash: firstPhoto.phash || record.phash || null,
    p_features: firstPhoto.features || record.features || null,
    p_id: record.id,
  };

  /* Try the newest signature first, then fall back to older signatures
     on a live database that has not run supabase-database.sql yet. */
  const attempts = [
    {
      ...params,
      p_photo_paths: uploadedPaths.length ? uploadedPaths : null,
      p_owner_token: record.ownerToken || null,
    },
    { ...params, p_photo_paths: uploadedPaths.length ? uploadedPaths : null },
    { ...params },
    {
      p_report_type: params.p_report_type,
      p_category: params.p_category,
      p_subcategory: params.p_subcategory,
      p_description: params.p_description,
      p_location: params.p_location,
      p_report_date: params.p_report_date,
      p_contact: params.p_contact,
      p_photo_path: params.p_photo_path,
      p_photo_mime: params.p_photo_mime,
      p_phash: params.p_phash,
      p_features: params.p_features,
    },
  ];

  let data = null;
  let error = null;

  for (const attempt of attempts) {
    ({ data, error } = await state.client.rpc("create_report", attempt));
    if (!error) break;
    if (!/could not find the function|schema cache|does not exist|no function matches/i.test(error.message || "")) {
      break;
    }
  }

  if (error) {
    if (uploadedPaths.length) {
      await state.client.storage.from(bucket).remove(uploadedPaths).catch(() => {});
    }
    throw new Error(error.message);
  }

  return data;
}

/* ------------------------------------------------------------
   Smart Match
   ------------------------------------------------------------ */

let matchPhotoPreviewUrl = null;

function handleMatchPhoto(input) {
  const file = input.files && input.files[0];
  const box = $("#match-photo-preview");
  const error = $("#match-error");
  if (!box) return;

  if (error) error.textContent = "";

  if (!file) {
    clearMatchPhoto();
    return;
  }
  if (!isImageFile(file)) {
    if (error) error.textContent = "Please choose an image file.";
    input.value = "";
    clearMatchPhoto();
    return;
  }
  if (file.size > maxUploadBytes()) {
    if (error) {
      error.textContent =
        `That image is too large (maximum ${maxUploadMb()} MB).`;
    }
    input.value = "";
    clearMatchPhoto();
    return;
  }

  if (matchPhotoPreviewUrl) URL.revokeObjectURL(matchPhotoPreviewUrl);
  matchPhotoPreviewUrl = URL.createObjectURL(file);
  box.classList.remove("hidden");
  box.innerHTML = `
    <img src="${matchPhotoPreviewUrl}" alt="Selected match photo preview">
    <div>
      <p>${escapeHtml(file.name)}</p>
      <button class="link-button" type="button" data-match-remove-photo>Remove photo</button>
    </div>
  `;
}

function clearMatchPhoto() {
  const input = $("#match-photo");
  const box = $("#match-photo-preview");
  if (matchPhotoPreviewUrl) URL.revokeObjectURL(matchPhotoPreviewUrl);
  matchPhotoPreviewUrl = null;
  if (input) input.value = "";
  if (box) {
    box.classList.add("hidden");
    box.innerHTML = "";
  }
}

async function runMatch(event) {
  event.preventDefault();

  const error = $("#match-error");
  error.textContent = "";

  if (!state.online) {
    error.textContent = "Smart Match needs internet.";
    return;
  }
  if (!state.client) {
    error.textContent = "Supabase is not configured.";
    return;
  }

  const type = state.matchType;
  const category = $("#match-category").value;
  const subcategory = $("#match-subcategory").value;
  const description = $("#match-description").value.trim();
  const photoInput = $("#match-photo");
  const file = photoInput.files && photoInput.files[0];

  if (!description && !file && !category && !subcategory) {
    error.textContent = "Add a photo, a description, or choose a category.";
    return;
  }

  const button = $("#match-submit");
  const original = button.textContent;
  button.disabled = true;
  button.textContent = "Looking…";
  $("#match-results").innerHTML = '<p class="empty-copy">Comparing reports…</p>';

  try {
    let phash = null;
    let features = null;

    if (file) {
      const signature = await computePhotoSignature(file);
      phash = signature.phash;
      features = signature.features;
    }

    const { data, error: rpcError } = await state.client.rpc("match_reports", {
      p_report_type: type,
      p_category: category,
      p_subcategory: subcategory,
      p_description: description,
      p_phash: phash,
      p_features: features,
      p_limit: 12,
    });

    if (rpcError) throw rpcError;

    const matches = data || [];
    $("#match-summary").textContent =
      `${matches.length} possible match${matches.length === 1 ? "" : "es"}`;
    $("#match-results").innerHTML = renderMatchCards(
      matches,
      "No close matches right now. Try a clearer photo or more detail."
    );
  } catch (problem) {
    error.textContent = problem.message || "Smart Match failed.";
    $("#match-results").innerHTML =
      `<p class="empty-copy">${escapeHtml(problem.message || "Smart Match failed.")}</p>`;
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
}

function renderMatchCards(matches, emptyText) {
  if (!matches.length) {
    return `<p class="empty-copy">${escapeHtml(emptyText)}</p>`;
  }

  return matches
    .map((match) => {
      const found = match.report_type === "Found";
      const reasons = (match.reasons || [])
        .map((reason) => `<li>${escapeHtml(reason)}</li>`)
        .join("");
      const description = match.description
        ? `<p class="muted small">${escapeHtml(truncate(match.description, 140))}</p>`
        : found
          ? '<p class="private-note">Private details are hidden.</p>'
          : "";
      const photo = match.photo_path && !found
        ? photoMarkup(lostPhotoUrl(match.photo_path), "Match photo")
        : "";

      return `
        <article class="match-card">
          <div class="match-head">
            <span class="pill ${found ? "found" : "lost"}">${found ? "Found" : "Lost"}</span>
            <span class="match-score">${match.score}% · ${escapeHtml(match.match_label || "")}</span>
          </div>
          ${photo}
          <h3>${escapeHtml(match.subcategory || "Report")}</h3>
          <p class="muted small">${escapeHtml(match.category || "")}</p>
          ${description}
          ${reasons ? `<ul class="reasons">${reasons}</ul>` : ""}
          <div class="match-foot">
            <a href="tel:${escapeHtml(match.contact || "")}">${escapeHtml(match.contact || "")}</a>
            <button class="link-button" type="button" data-report-id="${escapeHtml(match.id)}">View details</button>
          </div>
        </article>
      `;
    })
    .join("");
}

async function findSimilarForDetail() {
  const report = state.detail;
  if (!report || !state.client) return;

  const wrap = $("#detail-matches-wrap");
  const list = $("#detail-matches-list");
  if (!wrap || !list) return;

  wrap.classList.remove("hidden");
  list.innerHTML = '<p class="empty-copy">Looking for matches…</p>';

  try {
    const { data, error } = await state.client.rpc("match_reports", {
      p_report_type: report.report_type,
      p_category: report.category || "",
      p_subcategory: report.subcategory || "",
      p_description: report.description || "",
      p_phash: report.phash || null,
      p_features: report.features || null,
      p_limit: 6,
    });

    if (error) throw error;

    list.innerHTML = renderMatchCards(data || [], "No close matches right now.");
  } catch (problem) {
    list.innerHTML = `<p class="empty-copy">${escapeHtml(
      problem.message || "Smart Match needs internet."
    )}</p>`;
  }
}

/* ------------------------------------------------------------
   Report details
   ------------------------------------------------------------ */

async function openDetail(reportOrId) {
  let report =
    typeof reportOrId === "string"
      ? state.reports.find((item) => item.id === reportOrId)
      : reportOrId;

  if (!report && state.client && state.online) {
    try {
      const { data, error } = await state.client
        .from("public_reports")
        .select("*")
        .eq("id", reportOrId)
        .single();

      if (error) throw error;
      report = data;
    } catch (error) {
      toast(error.message);
      return;
    }
  }

  if (!report) {
    toast("That report is not available offline.");
    return;
  }

  if (state.isAdmin && state.client && state.online) {
    try {
      const { data } = await state.client
        .from("reports")
        .select("*")
        .eq("id", report.id)
        .single();
      if (data) report = { ...report, ...data, adminView: true };
    } catch (_error) {
      // Keep showing the public part of the report.
    }
  }

  state.detail = report;
  renderDetail(report);
  openModal("detail-modal");
}

function renderDetail(report) {
  const found = report.report_type === "Found";
  const adminView = Boolean(report.adminView);

  $("#detail-eyebrow").textContent = `${report.report_type} report`;
  $("#detail-eyebrow").classList.toggle("is-found", found);
  $("#detail-eyebrow").classList.toggle("is-lost", !found);
  $("#detail-title").textContent = report.subcategory || "Report details";

  let photo = "";
  if (!found) {
    const paths = Array.isArray(report.photo_paths) && report.photo_paths.length
      ? report.photo_paths
      : report.photo_path
        ? [report.photo_path]
        : [];

    if (paths.length) {
      const photos = paths
        .map((path, index) =>
          photoMarkup(
            lostPhotoUrl(path),
            `Photo ${index + 1} of ${report.subcategory || "report"}`
          )
        )
        .join("");
      photo = paths.length > 1
        ? `<div class="detail-photos">${photos}</div>`
        : photos;
    }
  }

  let description = "";
  if (report.description) {
    description = `<p class="detail-description">${escapeHtml(report.description)}</p>`;
  } else if (found) {
    description = '<p class="private-note">The description is private for this Found report.</p>';
  }

  const privacy =
    found && !adminView
      ? '<p class="private-note">Location, date and photo are private for this Found report.</p>'
      : "";

  const details = [];
  details.push([
    "Contact",
    `<a href="tel:${escapeHtml(report.contact || "")}">${escapeHtml(report.contact || "")}</a>`,
  ]);
  details.push(["Category", escapeHtml(report.category || "")]);
  details.push(["Subcategory", escapeHtml(report.subcategory || "")]);

  if (!found || adminView) {
    if (report.location) details.push(["Location", escapeHtml(report.location)]);
    if (report.report_date) {
      details.push(["Date", escapeHtml(formatDate(report.report_date))]);
    }
  }

  details.push(["Status", escapeHtml(report.status || "Open")]);
  if (report.created_at) {
    details.push(["Added", escapeHtml(formatDate(report.created_at))]);
  }
  if (found) {
    details.push([
      "Visibility",
      adminView ? "Private (admin view)" : "Private details hidden",
    ]);
  }

  let actions = "";
  if (!found) {
    actions +=
      '<button class="button secondary" type="button" data-action="matches">Find similar items</button>';
  }
  if (state.isAdmin) {
    actions +=
      '<button class="button secondary" type="button" data-action="status" data-status="Returned">Mark returned</button>';
    actions +=
      '<button class="button secondary" type="button" data-action="status" data-status="Open">Reopen</button>';
    if (found && report.photo_path) {
      actions +=
        '<button class="button secondary" type="button" data-action="private-photo">View private photo</button>';
    }
    actions +=
      '<button class="button danger" type="button" data-action="delete">Delete report</button>';
  } else if (report.status !== "Returned") {
    if (myReportToken(report.id)) {
      actions +=
        '<button class="button secondary" type="button" data-action="owner-return">Mark as returned</button>';
    } else {
      actions +=
        '<p class="muted small">Only the device that filed this report can mark it returned.</p>';
    }
  }

  $("#detail-body").innerHTML = `
    <div style="margin-bottom:12px;">
      <span class="pill ${found ? "found" : "lost"}">${found ? "Found" : "Lost"}</span>
    </div>
    ${photo}
    ${description}
    ${privacy}
    <dl class="detail-grid">
      ${details
        .map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`)
        .join("")}
    </dl>
    <div class="detail-actions">${actions}</div>
    <section id="detail-matches-wrap" class="hidden" style="margin-top:16px;">
      <h3 style="font-size:14px;">Possible matches</h3>
      <div id="detail-matches-list"></div>
    </section>
  `;
}

function handleDetailAction(event) {
  const button = event.target.closest("[data-action]");
  if (!button) return;

  const action = button.dataset.action;
  if (action === "matches") findSimilarForDetail();
  if (action === "status") setReportStatus(button.dataset.status);
  if (action === "delete") deleteReport();
  if (action === "private-photo") viewPrivatePhoto();
  if (action === "owner-return") openReturnModal();
}

async function viewPrivatePhoto() {
  if (!state.isAdmin || !state.detail || !state.client) return;

  let { data, error } = await state.client
    .from("reports")
    .select("photo_path, photo_paths")
    .eq("id", state.detail.id)
    .single();

  /* The live database may not have photo_paths yet. */
  if (error && /photo_paths|schema cache/i.test(error.message || "")) {
    ({ data, error } = await state.client
      .from("reports")
      .select("photo_path")
      .eq("id", state.detail.id)
      .single());
  }

  const paths = data
    ? Array.isArray(data.photo_paths) && data.photo_paths.length
      ? data.photo_paths
      : data.photo_path
        ? [data.photo_path]
        : []
    : [];

  if (error || !paths.length) {
    toast("No private photo found.");
    return;
  }

  const signedUrls = [];
  for (const path of paths) {
    const { data: signed, error: signError } = await state.client.storage
      .from("found-photos")
      .createSignedUrl(path, 60);

    if (!signError && signed) signedUrls.push(signed.signedUrl);
  }

  if (!signedUrls.length) {
    toast("The private photos could not be opened.");
    return;
  }

  const list = $("#private-photo-list");
  if (!list) return;

  list.innerHTML = signedUrls
    .map(
      (url, index) => `
        <div class="private-photo">
          <img class="detail-photo" src="${escapeHtml(url)}"
            alt="Private report photo ${index + 1}"
            onerror="this.style.display='none';this.parentNode.querySelector('a.photo-fallback').style.display='inline-flex';">
          <a class="link-button photo-fallback" href="${escapeHtml(url)}"
            target="_blank" rel="noopener" style="display:none">
            Open photo ${index + 1} in a new tab
          </a>
        </div>
      `
    )
    .join("");

  openModal("photo-modal");
}

async function setReportStatus(status) {
  if (!state.isAdmin || !state.detail || !state.client) return;

  const { data, error } = await state.client
    .from("reports")
    .update({ status })
    .eq("id", state.detail.id)
    .select("*")
    .single();

  if (error) {
    toast(error.message);
    return;
  }

  toast(status === "Returned" ? "Report marked as returned." : "Report reopened.");
  state.detail = { ...state.detail, ...data, adminView: true };
  renderDetail(state.detail);
  await loadReports({ silent: true });
}

async function deleteReport() {
  if (!state.isAdmin || !state.detail || !state.client) return;
  if (!window.confirm("Delete this report permanently? This cannot be undone.")) return;

  const { error } = await state.client.from("reports").delete().eq("id", state.detail.id);

  if (error) {
    toast(error.message);
    return;
  }

  closeModal("detail-modal");
  state.detail = null;
  toast("Report deleted.");
  await loadReports({ silent: true });
}

/* The person who filed a report can close it as returned. They can
   never delete it; only an admin can do that. The browser keeps a
   private owner token for reports filed on this device, so a report
   can only be closed from the device that created it. */
function openReturnModal() {
  const report = state.detail;
  if (!report || state.isAdmin) return;

  if (!myReportToken(report.id)) {
    toast("Only the device that filed this report can mark it returned.");
    return;
  }

  const error = $("#return-error");
  if (error) error.textContent = "";

  openModal("return-modal");
}

async function confirmReturn() {
  const report = state.detail;
  if (!report || state.isAdmin) return;

  const error = $("#return-error");
  if (error) error.textContent = "";

  if (!state.client) {
    if (error) error.textContent = "Supabase is not configured.";
    return;
  }

  const token = myReportToken(report.id);
  if (!token) {
    if (error) {
      error.textContent =
        "This report was filed on another device, so only an admin can mark it returned.";
    }
    return;
  }

  const button = $("#return-confirm");
  const original = button ? button.textContent : "Mark returned";
  if (button) {
    button.disabled = true;
    button.textContent = "Saving…";
  }

  try {
    const { data, error: rpcError } = await state.client.rpc("resolve_report", {
      p_id: report.id,
      p_token: token,
    });

    if (rpcError) throw rpcError;

    if (data !== true) {
      throw new Error(
        "This report can only be marked returned from the device that filed it."
      );
    }

    closeModal("return-modal");
    state.detail = { ...report, status: "Returned" };
    renderDetail(state.detail);
    toast("Marked as returned. It now counts towards reuniting accuracy.");
    await loadReports({ silent: true });
  } catch (problem) {
    const message = String(problem && problem.message ? problem.message : "Could not mark returned.");
    if (error) {
      error.textContent = /could not find the function|schema cache|does not exist|no function matches/i.test(message)
        ? "Run supabase-database.sql once in Supabase to enable this feature."
        : message;
    }
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = original;
    }
  }
}

/* ------------------------------------------------------------
   Admin sign in
   ------------------------------------------------------------ */

async function setupAuth() {
  if (!state.client) return;

  const { data } = await state.client.auth.getSession();
  state.admin = data.session ? data.session.user : null;
  await checkAdmin();

  state.client.auth.onAuthStateChange(async (_event, session) => {
    state.admin = session ? session.user : null;
    await checkAdmin();
  });
}

async function checkAdmin() {
  if (!state.admin) {
    state.isAdmin = false;

    if (state.detail && state.detail.adminView) {
      state.detail = null;
      closeModal("detail-modal");
      closeModal("photo-modal");
    }

    updateAdminUi();
    return;
  }

  const { data, error } = await state.client.rpc("is_admin");
  state.isAdmin = !error && data === true;

  if (!state.isAdmin && state.detail && state.detail.adminView) {
    state.detail = null;
    closeModal("detail-modal");
    closeModal("photo-modal");
  }

  updateAdminUi();
}

function updateAdminUi() {
  const signedIn = Boolean(state.admin);

  $("#admin-form").classList.toggle("hidden", signedIn);
  $("#admin-logout").classList.toggle("hidden", !signedIn);

  /* Exporting the full report list is an admin-only action. */
  const exportButton = $("#export-csv");
  if (exportButton) exportButton.classList.toggle("hidden", !state.isAdmin);

  if (!signedIn) {
    $("#admin-help").textContent =
      "Sign in with the admin account to mark reports returned or delete them.";
  } else if (state.isAdmin) {
    $("#admin-help").textContent = `Signed in as ${state.admin.email}. Admin actions are unlocked.`;
  } else {
    $("#admin-help").textContent =
      `Signed in as ${state.admin.email}, but this account is not in admin_users.`;
  }

  if (state.detail && !$("#detail-modal").classList.contains("hidden")) {
    renderDetail(state.detail);
  }
}

async function adminLogin(event) {
  event.preventDefault();

  const error = $("#admin-error");
  error.textContent = "";

  if (!state.client) {
    error.textContent = "Supabase is not configured.";
    return;
  }

  const email = $("#admin-email").value.trim();
  const password = $("#admin-password").value;

  if (!email || !password) {
    error.textContent = "Enter your email and password.";
    return;
  }

  const button = $("#admin-login");
  button.disabled = true;
  button.textContent = "Signing in…";

  try {
    const { error: signInError } = await state.client.auth.signInWithPassword({
      email,
      password,
    });
    if (signInError) throw signInError;

    $("#admin-password").value = "";
    closeModal("admin-modal");
    toast("Signed in.");
  } catch (problem) {
    error.textContent = problem.message;
  } finally {
    button.disabled = false;
    button.textContent = "Sign in";
  }
}

async function adminLogout() {
  if (!state.client) return;
  await state.client.auth.signOut();
  closeModal("admin-modal");
  toast("Signed out.");
}

/* ------------------------------------------------------------
   Realtime, polling and the installable app
   ------------------------------------------------------------ */

function setupRealtime() {
  if (!state.client) return;

  state.client
    .channel("findit-events")
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "report_events" },
      () => loadReports({ silent: true })
    )
    .subscribe();
}

function startPolling() {
  window.clearInterval(state.refreshTimer);
  state.refreshTimer = window.setInterval(() => {
    if (state.online && !document.hidden) loadReports({ silent: true });
  }, 30000);
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  /* updateViaCache: "none" makes the browser re-check sw.js on every
     visit, so a new version of the app is picked up immediately
     instead of after the HTTP cache expires. */
  navigator.serviceWorker
    .register("sw.js", { updateViaCache: "none" })
    .catch(() => {
      // The site still works normally when a service worker cannot start.
    });
}

function setupInstallButton() {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;

  if (standalone) return;

  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
    $("#install-button").hidden = false;
  }
}

function installApp() {
  if (state.deferredInstall) {
    state.deferredInstall.prompt();
    state.deferredInstall.userChoice.then((choice) => {
      if (choice.outcome === "accepted") toast("Installing FindIT…");
      state.deferredInstall = null;
      $("#install-button").hidden = true;
    });
    return;
  }

  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
    toast("On iPhone or iPad: tap Share, then Add to Home Screen.");
    return;
  }

  toast("Open your browser menu and choose Install app or Add to Home screen.");
}

/* ------------------------------------------------------------
   Appearance
   ------------------------------------------------------------ */

const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");

function applyTheme(choice, persist = true) {
  const safe = ["light", "dark", "system"].includes(choice) ? choice : "system";
  if (persist) localStorage.setItem(THEME_KEY, safe);

  const dark = safe === "dark" || (safe === "system" && systemTheme.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";

  const meta = $("#theme-color");
  if (meta) meta.setAttribute("content", dark ? "#000D21" : "#F4FBFF");

  $$(".theme-input").forEach((input) => {
    input.checked = input.value === safe;
  });
}

function setupPreferences() {
  const saved = localStorage.getItem(THEME_KEY);
  applyTheme(["light", "dark", "system"].includes(saved) ? saved : "system", false);

  $$(".theme-input").forEach((input) => {
    input.addEventListener("change", () => {
      if (!input.checked) return;
      applyTheme(input.value);
      toast(
        input.value === "system"
          ? "Theme follows your device."
          : `${input.value === "dark" ? "Dark" : "Light"} theme applied.`
      );
    });
  });

  const followSystem = () => {
    if ((localStorage.getItem(THEME_KEY) || "system") === "system") {
      applyTheme("system", false);
    }
  };
  if (systemTheme.addEventListener) {
    systemTheme.addEventListener("change", followSystem);
  } else if (systemTheme.addListener) {
    systemTheme.addListener(followSystem);
  }

  const motion = $("#settings-motion");
  if (!motion) return;
  const storedMotion = localStorage.getItem(MOTION_KEY) === "1";
  motion.checked = storedMotion;
  document.documentElement.classList.toggle("reduce-motion", storedMotion);
  motion.addEventListener("change", (event) => {
    const reduce = event.target.checked;
    localStorage.setItem(MOTION_KEY, reduce ? "1" : "0");
    document.documentElement.classList.toggle("reduce-motion", reduce);
    toast(reduce ? "Motion reduced." : "Motion restored.");
  });
}

/* ------------------------------------------------------------
   QR code
   A small byte-mode encoder (versions 1-6, error level L, mask 0)
   so the code works offline without a library or network request.
   ------------------------------------------------------------ */

const QR_BLOCKS = [
  null,
  [1, 26, 19],
  [1, 44, 34],
  [1, 70, 55],
  [1, 100, 80],
  [1, 134, 108],
  [2, 86, 68],
];

const QR_ALIGN = [
  [],
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
];

function qrMultiply(x, y) {
  let product = 0;
  for (let i = 7; i >= 0; i -= 1) {
    product = (product << 1) ^ ((product >>> 7) * 0x11D);
    product ^= ((y >>> i) & 1) * x;
  }
  return product & 0xFF;
}

function qrDivisor(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    for (let j = 0; j < degree; j += 1) {
      result[j] = qrMultiply(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = qrMultiply(root, 0x02);
  }
  return result;
}

function qrRemainder(data, divisor) {
  const result = new Array(divisor.length).fill(0);
  data.forEach((byte) => {
    const factor = byte ^ result.shift();
    result.push(0);
    for (let i = 0; i < divisor.length; i += 1) {
      result[i] ^= qrMultiply(divisor[i], factor);
    }
  });
  return result;
}

function qrVersion(byteLength) {
  for (let version = 1; version < QR_BLOCKS.length; version += 1) {
    const [blocks, , dataPerBlock] = QR_BLOCKS[version];
    const capacity = blocks * dataPerBlock * 8;
    if (4 + 8 + byteLength * 8 <= capacity) return version;
  }
  return 0;
}

function makeQrMatrix(text) {
  const bytes = Array.from(new TextEncoder().encode(text));
  const version = qrVersion(bytes.length);
  if (!version) return null;

  const [blockCount, totalPerBlock, dataPerBlock] = QR_BLOCKS[version];
  const ecPerBlock = totalPerBlock - dataPerBlock;
  const dataCodewords = blockCount * dataPerBlock;
  const size = version * 4 + 17;

  const bits = [];
  const push = (value, length) => {
    for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1);
  };
  push(4, 4);
  push(bytes.length, 8);
  bytes.forEach((byte) => push(byte, 8));

  const capacityBits = dataCodewords * 8;
  for (let i = 0; i < 4 && bits.length < capacityBits; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j];
    data.push(byte);
  }
  let pad = 0xEC;
  while (data.length < dataCodewords) {
    data.push(pad);
    pad = pad === 0xEC ? 0x11 : 0xEC;
  }

  const divisor = qrDivisor(ecPerBlock);
  const blocks = [];
  let offset = 0;
  for (let i = 0; i < blockCount; i += 1) {
    const chunk = data.slice(offset, offset + dataPerBlock);
    offset += dataPerBlock;
    blocks.push({ data: chunk, ec: qrRemainder(chunk, divisor) });
  }

  const codewords = [];
  for (let i = 0; i < dataPerBlock; i += 1) {
    blocks.forEach((block) => codewords.push(block.data[i]));
  }
  for (let i = 0; i < ecPerBlock; i += 1) {
    blocks.forEach((block) => codewords.push(block.ec[i]));
  }

  const matrix = Array.from({ length: size }, () => new Array(size).fill(false));
  const reserved = Array.from({ length: size }, () => new Array(size).fill(false));

  const put = (col, row, value) => {
    if (row < 0 || row >= size || col < 0 || col >= size) return;
    matrix[row][col] = value;
    reserved[row][col] = true;
  };

  const drawFinder = (originX, originY) => {
    for (let y = -1; y <= 7; y += 1) {
      for (let x = -1; x <= 7; x += 1) {
        const row = originY + y;
        const col = originX + x;
        if (row < 0 || row >= size || col < 0 || col >= size) continue;
        const inside = x >= 0 && x <= 6 && y >= 0 && y <= 6;
        const dark =
          inside &&
          (x === 0 || x === 6 || y === 0 || y === 6 ||
            (x >= 2 && x <= 4 && y >= 2 && y <= 4));
        put(col, row, dark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(size - 7, 0);
  drawFinder(0, size - 7);

  for (let i = 8; i < size - 8; i += 1) {
    put(i, 6, i % 2 === 0);
    put(6, i, i % 2 === 0);
  }

  const align = QR_ALIGN[version];
  align.forEach((centerY) => {
    align.forEach((centerX) => {
      if (
        (centerX === 6 && centerY === 6) ||
        (centerX === 6 && centerY === size - 7) ||
        (centerX === size - 7 && centerY === 6)
      ) return;
      for (let y = -2; y <= 2; y += 1) {
        for (let x = -2; x <= 2; x += 1) {
          put(centerX + x, centerY + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
        }
      }
    });
  });

  const reserve = (col, row) => {
    reserved[row][col] = true;
  };
  for (let i = 0; i <= 5; i += 1) reserve(8, i);
  reserve(8, 7);
  reserve(8, 8);
  reserve(7, 8);
  for (let i = 9; i < 15; i += 1) reserve(14 - i, 8);
  for (let i = 0; i < 8; i += 1) reserve(size - 1 - i, 8);
  for (let i = 8; i < 15; i += 1) reserve(8, size - 15 + i);
  reserve(8, size - 8);

  const stream = [];
  codewords.forEach((byte) => {
    for (let i = 7; i >= 0; i -= 1) stream.push((byte >>> i) & 1);
  });

  let bitIndex = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const col = right - j;
        const upward = ((right + 1) & 2) === 0;
        const row = upward ? size - 1 - vert : vert;
        if (reserved[row][col]) continue;
        let bit = bitIndex < stream.length ? stream[bitIndex] : 0;
        bitIndex += 1;
        if ((row + col) % 2 === 0) bit ^= 1;
        matrix[row][col] = bit === 1;
      }
    }
  }

  const formatData = 8;
  let remainder = formatData;
  for (let i = 0; i < 10; i += 1) {
    remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
  }
  const formatBits = ((formatData << 10) | remainder) ^ 0x5412;
  const formatBit = (index) => ((formatBits >>> index) & 1) === 1;

  for (let i = 0; i <= 5; i += 1) matrix[i][8] = formatBit(i);
  matrix[7][8] = formatBit(6);
  matrix[8][8] = formatBit(7);
  matrix[8][7] = formatBit(8);
  for (let i = 9; i < 15; i += 1) matrix[8][14 - i] = formatBit(i);
  for (let i = 0; i < 8; i += 1) matrix[8][size - 1 - i] = formatBit(i);
  for (let i = 8; i < 15; i += 1) matrix[size - 15 + i][8] = formatBit(i);
  matrix[size - 8][8] = true;

  return matrix;
}

function drawQrCode(text) {
  const canvas = $("#qr-canvas");
  const matrix = makeQrMatrix(text);
  if (!canvas || !matrix) return false;

  const size = matrix.length;
  const quiet = 4;
  const total = size + quiet * 2;
  const scale = Math.max(3, Math.floor(480 / total));
  const pixels = total * scale;

  canvas.width = pixels;
  canvas.height = pixels;
  const context = canvas.getContext("2d");
  context.fillStyle = "#FFFFFF";
  context.fillRect(0, 0, pixels, pixels);
  context.fillStyle = "#000D21";
  matrix.forEach((row, rowIndex) => {
    row.forEach((dark, colIndex) => {
      if (!dark) return;
      context.fillRect(
        (colIndex + quiet) * scale,
        (rowIndex + quiet) * scale,
        scale,
        scale
      );
    });
  });
  return true;
}

function openQrCode() {
  const url = publicAppUrl();
  if (!drawQrCode(url)) {
    toast("This link is too long to fit in a QR code.");
    return;
  }
  const field = $("#qr-url");
  if (field) field.textContent = url;
  openModal("qr-modal");
}

async function copyAppLink() {
  const copied = await copyText(publicAppUrl());
  toast(copied ? "App link copied." : "Could not copy the link. Try the QR code instead.");
}

function downloadQrCode() {
  const canvas = $("#qr-canvas");
  if (!canvas || !canvas.width) return;
  const link = document.createElement("a");
  link.download = "findit-qr.png";
  link.href = canvas.toDataURL("image/png");
  document.body.appendChild(link);
  link.click();
  link.remove();
  toast("QR code downloaded.");
}

/* ------------------------------------------------------------
   Views and events
   ------------------------------------------------------------ */

function setView(view) {
  if (!PAGE_META[view]) return;

  state.view = view;
  $$(".view").forEach((section) => {
    section.classList.toggle("hidden", section.id !== `view-${view}`);
  });
  $$(".nav-item").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === view);
  });

  const meta = PAGE_META[view];
  $("#page-title").textContent = meta[0];
  $("#page-subtitle").textContent = meta[1];
  window.scrollTo({ top: 0, behavior: reduceMotionEnabled() ? "auto" : "smooth" });

  if (view === "dashboard") renderDashboard();
  if (view === "reports") renderReports();
  if (view === "new") {
    if (!state.wizard) state.wizard = makeWizard();
    prepareReportedDate();
    renderWizard();
  }
  if (view === "match") updateOnlineUi();
}

function bindEvents() {
  $$("[data-view]").forEach((element) => {
    element.addEventListener("click", (event) => {
      setView(element.dataset.view);
      /* A mouse click should not leave the desktop tab rail expanded
         after the pointer leaves. Keyboard activation keeps focus so
         the rail stays open, which is what keyboard users need. */
      if (event.detail > 0) element.blur();
    });
  });

  $("#search-input").addEventListener("input", (event) => {
    state.filters.q = event.target.value;
    renderReports();
  });

  $("#sort-select").addEventListener("change", (event) => {
    state.filters.sort = event.target.value;
    renderReports();
  });

  $$("#type-filter .segment").forEach((button) => {
    button.addEventListener("click", () => {
      state.filters.type = button.dataset.type;
      $$("#type-filter .segment").forEach((item) => {
        item.classList.toggle("active", item === button);
      });
      renderReports();
    });
  });

  $("#category-filter").addEventListener("change", (event) => {
    state.filters.category = event.target.value;
    state.filters.subcategory = "";
    syncSubcategoryFilter();
    renderReports();
  });

  $("#subcategory-filter").addEventListener("change", (event) => {
    state.filters.subcategory = event.target.value;
    renderReports();
  });

  $("#export-csv").addEventListener("click", exportCsv);

  $("#reports-body").addEventListener("click", (event) => {
    const row = event.target.closest("tr[data-report-id]");
    if (row) openDetail(row.dataset.reportId);
  });

  $("#recent-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-report-id]");
    if (button) openDetail(button.dataset.reportId);
  });

  $("#wizard-body").addEventListener("click", (event) => {
    const wizard = state.wizard;
    if (!wizard) return;

    const typeButton = event.target.closest("[data-wizard-type]");
    if (typeButton) {
      wizard.type = typeButton.dataset.wizardType;
      renderWizard();
      return;
    }

    const categoryButton = event.target.closest("[data-wizard-category]");
    if (categoryButton) {
      wizard.category = categoryButton.dataset.wizardCategory;
      wizard.subcategory = "";
      renderWizard();
      return;
    }

    const subcategoryButton = event.target.closest("[data-wizard-subcategory]");
    if (subcategoryButton) {
      wizard.subcategory = subcategoryButton.dataset.wizardSubcategory;
      renderWizard();
      return;
    }

    const menuButton = event.target.closest("[data-photo-menu]");
    if (menuButton) {
      const menu = menuButton.parentElement.querySelector(".photo-add-menu");
      const open = menu && menu.classList.toggle("hidden") === false;
      menuButton.setAttribute("aria-expanded", open ? "true" : "false");
      return;
    }

    const sourceButton = event.target.closest("[data-photo-source]");
    if (sourceButton) {
      const source = sourceButton.dataset.photoSource;
      const menu = sourceButton.closest(".photo-add-menu");
      if (menu) menu.classList.add("hidden");
      const menuButton = $("#wizard-body [data-photo-menu]");
      if (menuButton) menuButton.setAttribute("aria-expanded", "false");

      if (source === "camera") {
        startCamera();
      } else {
        const input = $("#wizard-photo");
        if (input) input.click();
      }
      return;
    }

    const removeButton = event.target.closest("[data-wizard-remove-photo]");
    if (removeButton) {
      removeWizardPhoto(removeButton.dataset.wizardRemovePhoto);
      return;
    }
  });

  document.addEventListener("click", (event) => {
    const add = event.target.closest && event.target.closest(".photo-add");
    if (add) return;
    $$("#wizard-body .photo-add-menu").forEach((menu) => menu.classList.add("hidden"));
    $$("#wizard-body [data-photo-menu]").forEach((button) => {
      button.setAttribute("aria-expanded", "false");
    });
  });

  $("#wizard-body").addEventListener("input", (event) => {
    const wizard = state.wizard;
    if (!wizard) return;

    $("#wizard-error").textContent = "";

    if (event.target.id === "wizard-description") {
      wizard.description = event.target.value;
      const count = $("#description-count");
      if (count) count.textContent = `${wizard.description.length} / 2000`;
    } else if (event.target.id === "wizard-location") {
      wizard.location = event.target.value;
    } else if (event.target.id === "wizard-date") {
      wizard.date = event.target.value;
    } else if (event.target.id === "wizard-contact") {
      const cleaned = event.target.value.replace(/\D/g, "").slice(0, 10);
      event.target.value = cleaned;
      wizard.contact = cleaned;
    }
  });

  $("#wizard-body").addEventListener("change", (event) => {
    if (event.target.id === "wizard-photo") handleWizardPhoto(event.target);
  });

  $("#wizard-back").addEventListener("click", wizardBack);
  $("#wizard-next").addEventListener("click", wizardNext);

  $$("#match-type .segment").forEach((button) => {
    button.addEventListener("click", () => {
      state.matchType = button.dataset.type;
      $$("#match-type .segment").forEach((item) => {
        item.classList.toggle("active", item === button);
      });
    });
  });

  $("#match-category").addEventListener("change", syncMatchSubcategories);
  $("#match-form").addEventListener("submit", runMatch);

  $("#match-photo-source").addEventListener("change", (event) => {
    const mode = event.target.value;
    if (!mode) return;
    const input = $("#match-photo");
    /* "camera" asks phones to open the camera; desktop browsers fall
       back to the normal file picker. */
    if (mode === "camera") input.setAttribute("capture", "environment");
    else input.removeAttribute("capture");
    event.target.value = "";
    input.click();
  });

  $("#match-photo").addEventListener("change", (event) => {
    handleMatchPhoto(event.target);
  });

  $("#match-photo-preview").addEventListener("click", (event) => {
    if (event.target.closest("[data-match-remove-photo]")) clearMatchPhoto();
  });

  $("#match-results").addEventListener("click", (event) => {
    const button = event.target.closest("[data-report-id]");
    if (button) openDetail(button.dataset.reportId);
  });

  $("#close-detail").addEventListener("click", () => closeModal("detail-modal"));
  $("#detail-body").addEventListener("click", handleDetailAction);

  const openAdminDialog = () => {
    $("#admin-error").textContent = "";
    const password = $("#admin-password");
    const toggle = $("#admin-password-toggle");
    password.type = "password";
    toggle.textContent = "Show";
    toggle.setAttribute("aria-label", "Show password");
    toggle.setAttribute("aria-pressed", "false");
    openModal("admin-modal");
    $("#admin-email").focus();
  };

  $("#admin-open").addEventListener("click", openAdminDialog);
  $("#admin-close").addEventListener("click", () => closeModal("admin-modal"));
  $("#admin-form").addEventListener("submit", adminLogin);
  $("#admin-logout").addEventListener("click", adminLogout);

  $("#admin-password-toggle").addEventListener("click", () => {
    const input = $("#admin-password");
    const button = $("#admin-password-toggle");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    button.textContent = show ? "Hide" : "Show";
    button.setAttribute("aria-label", show ? "Hide password" : "Show password");
    button.setAttribute("aria-pressed", show ? "true" : "false");
    input.focus();
  });

  $("#return-close").addEventListener("click", () => closeModal("return-modal"));
  $("#return-cancel").addEventListener("click", () => closeModal("return-modal"));
  $("#return-confirm").addEventListener("click", confirmReturn);

  $("#close-photo").addEventListener("click", () => closeModal("photo-modal"));

  $("#camera-close").addEventListener("click", () => closeModal("camera-modal"));
  $("#camera-upload").addEventListener("click", () => {
    closeModal("camera-modal");
    const input = $("#wizard-photo");
    if (input) input.click();
  });
  $("#camera-capture").addEventListener("click", captureCameraPhoto);
  $("#camera-retry").addEventListener("click", retryCameraPhoto);
  $("#camera-use").addEventListener("click", useCameraPhoto);

  $$(".modal").forEach((modal) => {
    modal.addEventListener("click", (event) => {
      if (event.target === modal) closeModal(modal.id);
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const open = $$(".modal:not(.hidden)");
    if (open.length) closeModal(open[open.length - 1].id);
  });

  window.addEventListener("online", async () => {
    await updateOnlineUi();
    await loadReports({ silent: true });
    await syncOutbox();
  });
  window.addEventListener("offline", updateOnlineUi);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && state.online) loadReports({ silent: true });
  });

  let resizeTimer = null;
  window.addEventListener("resize", () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (state.view === "dashboard") drawCategoryChart();
    }, 150);
  });

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.deferredInstall = event;
    $("#install-button").hidden = false;
  });

  window.addEventListener("appinstalled", () => {
    state.deferredInstall = null;
    $("#install-button").hidden = true;
    toast("FindIT was installed.");
  });

  $("#install-button").addEventListener("click", installApp);
  $("#settings-install").addEventListener("click", installApp);

  $("#settings-qr").addEventListener("click", openQrCode);
  $("#settings-copy-link").addEventListener("click", copyAppLink);

  $("#qr-close").addEventListener("click", () => closeModal("qr-modal"));
  $("#qr-copy").addEventListener("click", copyAppLink);
  $("#qr-download").addEventListener("click", downloadQrCode);

  setupPreferences();
}

/* ------------------------------------------------------------
   Start
   ------------------------------------------------------------ */

async function init() {
  state.online = navigator.onLine;
  state.wizard = makeWizard();
  prepareReportedDate();

  populateCategoryControls();
  bindEvents();
  renderWizard();
  renderDashboard();
  renderReports();
  await updateOnlineUi();

  if (!configReady()) {
    $("#setup-banner").classList.remove("hidden");
    return;
  }

  try {
    state.client = window.supabase.createClient(
      CONFIG.supabaseUrl,
      CONFIG.supabaseAnonKey
    );
  } catch (error) {
    const banner = $("#setup-banner");
    banner.textContent =
      `The Supabase settings in config.js could not be used: ${error.message}`;
    banner.classList.remove("hidden");
    return;
  }

  setupAuth();
  await prepareReportedDate();
  await loadReports();
  setupRealtime();
  startPolling();
  await syncOutbox();
  registerServiceWorker();
  setupInstallButton();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
