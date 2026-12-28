const LEGACY_CACHE_PREFIX = "64places-";
const CACHE_PREFIX = "cholobangla-";
const CACHE_NAME = `${CACHE_PREFIX}v3`;
const PRECACHE_URLS = ["/en/offline/", "/bn/offline/", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith(LEGACY_CACHE_PREFIX) ||
                (key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME),
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isNavigationRequest(request) {
  if (request.mode === "navigate") {
    return true;
  }
  const accept = request.headers.get("accept") || "";
  return accept.includes("text/html");
}

function isStaticAssetPath(pathname) {
  return (
    pathname.startsWith("/_astro/") ||
    pathname.startsWith("/images/") ||
    pathname.startsWith("/icons/")
  );
}

function isBypassedPath(pathname) {
  return (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname.startsWith("/api/") ||
    /^\/(?:en|bn)\/partner\/status(?:\/|$)/.test(pathname)
  );
}

function isCacheableResponse(response) {
  if (response.status !== 200) {
    return false;
  }
  const cacheControl = (response.headers.get("cache-control") || "").toLowerCase();
  return !cacheControl.includes("no-store") && !cacheControl.includes("private");
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (isBypassedPath(url.pathname)) {
    return;
  }

  if (isNavigationRequest(request)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (isCacheableResponse(response)) {
            const copy = response.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(request, copy))
              .catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) {
            return cached;
          }
          if (url.pathname !== "/") {
            const altPathname = url.pathname.endsWith("/")
              ? url.pathname.slice(0, -1)
              : `${url.pathname}/`;
            const altUrl = new URL(request.url);
            altUrl.pathname = altPathname;
            const cachedAlt = await caches.match(altUrl.href);
            if (cachedAlt) {
              return cachedAlt;
            }
          }
          const isBangla = url.pathname === "/bn" || url.pathname.startsWith("/bn/");
          const fallbackUrl = isBangla ? "/bn/offline/" : "/en/offline/";
          const offlineResponse = await caches.match(fallbackUrl);
          return offlineResponse || new Response("Offline", { status: 503, statusText: "Offline" });
        }),
    );
    return;
  }

  if (isStaticAssetPath(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (isCacheableResponse(response)) {
              cache.put(request, response.clone()).catch(() => {});
            }
            return response;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }

        const fresh = await networkPromise;
        if (fresh) {
          return fresh;
        }
        if (/\.(webp|svg|png|jpe?g|avif)$/i.test(url.pathname)) {
          return new Response('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>', {
            status: 200,
            headers: { "Content-Type": "image/svg+xml" },
          });
        }
        return Response.error();
      }),
    );
  }
});
