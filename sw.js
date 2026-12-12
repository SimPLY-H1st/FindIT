/* ============================================================
   FindIT service worker
   ------------------------------------------------------------
   Keeps a copy of the app files so the site opens offline,
   then shows the saved reports from the browser.

   All paths are relative, so this also works when GitHub Pages
   hosts the site at /FindIT-Website/.
   ============================================================ */

const CACHE_NAME = "findit-shell-v33";

const APP_FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./config.js",
  "./photo.js",
  "./app.js",
  "./manifest.webmanifest",
  "./favicon.ico",
  "./favicon.svg",
  "./supabase.js",
  "./findit-logo.png",
  "./findit-logo-mark.png",
  "./findit-logo-mark-light.png",
  "./findit-logo-mark-dark.png",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png",
  "./apple-touch-icon.png",
];

/* Save the app files when the service worker is installed. Requests use
   cache: "reload" so a newly bumped cache name never picks up a stale
   app.js from the browser's HTTP cache. */
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          APP_FILES.map((file) =>
            fetch(new Request(file, { cache: "reload" })).then((response) => {
              if (!response || !response.ok) {
                throw new Error(`Could not cache ${file}`);
              }
              return cache.put(file, response);
            })
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

/* Remove old versions of the cache. */
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name !== CACHE_NAME)
            .map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  );
});

/* Do not touch Supabase requests. Live data and private photos
   must never be stored in the offline cache. */
function isSupabaseRequest(url) {
  return (
    url.hostname.endsWith(".supabase.co") ||
    url.hostname.endsWith(".supabase.in")
  );
}

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (isSupabaseRequest(url)) return;
  if (url.origin !== self.location.origin) return;

  /* Opening the page: try the network, fall back to the saved
     app shell when offline. */
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("./index.html", copy));
          return response;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  /* Keep config.js fresh: the Supabase keys are edited by hand. */
  if (url.pathname.endsWith("/config.js") || url.pathname === "/config.js") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  /* Other app files: answer from the cache first, then refresh
     the saved copy in the background. */
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached || Response.error());

      return cached || network;
    })
  );
});

