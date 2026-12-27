// kenning.altan.fyi service worker, written by hand. No Workbox.
//
// WHAT IT IS FOR. The app opens and works with no network, and it opens fast with
// one. The app is ONE static document and its files, so this worker keeps exactly
// that: the document and the files of one build. It keeps NO answer of the
// server: no page that was written for a reader, no route data, nothing under
// `/api/`. What the reader has written lives in the device's own store.
//
// THE RULES.
//
//   1. An app screen comes from the cache, always. The network is not asked, so a
//      slow connection cannot slow down a start.
//   2. The kept document changes only when a new worker installs. A document from
//      one build with the files of another paints and then cannot start.
//   3. The install is all or nothing. A missing file, a redirect, or a document
//      that is not this build's fails it, and the worker of before keeps serving.
//      In a deploy this file can come from the new container and the document from
//      the old one. Then the browser tries again at the next start.
//   4. A server page needs the server. When it does not answer in four seconds,
//      the reader lands on the app's offline screen, which knows the way back.
//   5. A gate, the worker that talks to the reader's own model, and a door, its hidden
//      frame, get a policy that is written at each start from `?to=` in their address
//      (app/lib/ai/model/gate-rpc.ts). No policy, no answer. What goes to the model
//      goes to another origin, so this worker never sees it.
//   6. Language packs and models are the reader's own downloads, and the app keeps
//      them. This worker only reads that cache, because an engine loads its parts
//      itself and has to find them with no network. It never writes to it and never
//      deletes a cache named `packs-`.
//
// The value below is replaced by `scripts/after-build.ts`. It names this build and
// makes the file differ between builds, which is what makes the browser install it.
const BUILD = '__BUILD__';

// Hashed build files. Shared by all builds: a file name carries its content, so an
// entry can never be stale. What no recent build lists is dropped on activate.
const STATIC_CACHE = 'static-v4';
// The document. One cache per build.
const SHELL_CACHE = `shell-${BUILD.stamp}`;
// What the last install recorded. The app reads it to say whether the device is
// ready for offline use.
const META_CACHE = 'sw-meta';

const APP_PATHS = new RegExp(BUILD.appPaths);
const GATES = BUILD.gates;
const GATE_FILE = new RegExp(GATES.file);
const SHELL_PATH = '/';
const OFFLINE_PATH = '/offline';
const MANIFEST_PATH = '/precache.json';
const META_KEY = '/__sw-meta';
const CURRENT_MANIFEST_KEY = '/__sw-manifest-current';
const PREVIOUS_MANIFEST_KEY = '/__sw-manifest-previous';

// How long a server page may take before the reader gets the offline screen.
const NAVIGATION_TIMEOUT_MS = 4000;
// How many files install downloads at once.
const PRECACHE_CONCURRENCY = 6;

// Every fetch made by install skips the HTTP cache and sends no cookies. A cached
// copy could belong to the build before.
const FRESH_FETCH = { cache: 'reload', credentials: 'omit' };

// The page shown when the browser has thrown the kept document away and there is
// no network. It needs nothing from either, and its button only reloads, so it
// cannot loop.
const LAST_RESORT_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Offline</title>
<style>
body { font-family: system-ui, sans-serif; margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #fff; color: #111; }
main { max-width: 28rem; padding: 1.5rem; }
h1 { font-size: 1.125rem; margin: 0 0 0.5rem; }
p { margin: 0 0 1rem; line-height: 1.5; }
button { font: inherit; padding: 0.5rem 1rem; }
</style>
</head>
<body>
<main>
<h1>No internet connection</h1>
<p>This page could not load. Check your connection, then try again.</p>
<button type="button" onclick="location.reload()">Try again</button>
</main>
</body>
</html>`;

// ---------------------------------------------------------------------------
// Install, all or nothing
// ---------------------------------------------------------------------------
self.addEventListener('install', (event) => {
  event.waitUntil(installThenActivate());
});

// `skipWaiting` comes last on purpose. Calling it before everything is there would
// hand the page to a worker that cannot serve it yet.
async function installThenActivate() {
  const manifest = await fetchManifest();
  const shell = await fetchShell();
  await precacheMissingAssets(await caches.open(STATIC_CACHE), manifest.assets);
  await (await caches.open(SHELL_CACHE)).put(SHELL_PATH, shell);
  await recordInstall(manifest);
  await self.skipWaiting();
}

/** Downloads the file list and refuses one that is not this worker's build. */
async function fetchManifest() {
  const response = await fetch(MANIFEST_PATH, FRESH_FETCH);
  assertPlainOk(response, MANIFEST_PATH);
  const manifest = await response.json();
  if (manifest.version !== 1 || !Array.isArray(manifest.assets)) throw new Error('install: unknown file list');
  if (manifest.stamp !== BUILD.stamp) {
    throw new Error(`install: file list ${manifest.stamp} is not of build ${BUILD.stamp}`);
  }
  return manifest;
}

/** Downloads the document and refuses one that is not byte for byte this build's. */
async function fetchShell() {
  const response = await fetch(SHELL_PATH, FRESH_FETCH);
  assertPlainOk(response, SHELL_PATH);
  const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  if (hex !== BUILD.sha256) throw new Error(`install: the document is not of build ${BUILD.stamp}`);
  return response;
}

/** Throws unless the response is a 200 that did not pass through a redirect. */
function assertPlainOk(response, url) {
  if (response.status !== 200) throw new Error(`install: ${url} answered ${response.status}`);
  if (response.redirected) throw new Error(`install: ${url} redirected to ${response.url}`);
}

/** Fetches every listed file the cache does not already hold. Any failure rejects. */
async function precacheMissingAssets(cache, urls) {
  const held = new Set((await cache.keys()).map((request) => new URL(request.url).pathname));
  const queue = urls.filter((url) => !held.has(url));
  const workerCount = Math.min(PRECACHE_CONCURRENCY, queue.length);
  await Promise.all(Array.from({ length: workerCount }, () => drainQueue(queue, cache)));
}

async function drainQueue(queue, cache) {
  for (let url = queue.shift(); url !== undefined; url = queue.shift()) {
    try {
      const response = await fetch(url, FRESH_FETCH);
      assertPlainOk(response, url);
      await cache.put(url, response);
    } catch (cause) {
      // Stop the other downloads of an install that has already failed.
      queue.length = 0;
      throw cause;
    }
  }
}

function jsonResponse(value) {
  return new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });
}

async function readJson(cache, key) {
  const response = await cache.match(key);
  if (response === undefined) return null;
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/**
 * Writes the install record, last of all. The app reads `/__sw-meta` to decide
 * the device is ready, so it must not exist before everything above succeeded.
 * The file list of the build before is kept for one generation, so a tab that is
 * still open on that build can load its parts after this worker has taken over.
 */
async function recordInstall(manifest) {
  const meta = await caches.open(META_CACHE);
  const previous = await readJson(meta, META_KEY);
  if (previous !== null && previous.stamp !== manifest.stamp) {
    const current = await meta.match(CURRENT_MANIFEST_KEY);
    if (current !== undefined) await meta.put(PREVIOUS_MANIFEST_KEY, current);
  }
  await meta.put(CURRENT_MANIFEST_KEY, jsonResponse(manifest.assets));
  await meta.put(
    META_KEY,
    jsonResponse({ stamp: manifest.stamp, installedAt: Date.now(), count: manifest.assets.length }),
  );
}

// ---------------------------------------------------------------------------
// Activate, drop what older workers left, then take over open pages
// ---------------------------------------------------------------------------
self.addEventListener('activate', (event) => {
  event.waitUntil(activateAndClaim());
});

async function activateAndClaim() {
  const names = await caches.keys();
  await Promise.all(names.filter(isObsoleteCache).map((name) => caches.delete(name)));
  await pruneStaticCache();
  await self.clients.claim();
}

/** Only the caches of a service worker of this app, by their prefixes. Every other name is somebody else's. */
function isObsoleteCache(name) {
  // `pages-*` held signed-in HTML in the first versions. It is never read again.
  if (name.startsWith('pages-')) return true;
  if (name.startsWith('static-')) return name !== STATIC_CACHE;
  if (name.startsWith('shell-')) return name !== SHELL_CACHE;
  return false;
}

/** Drops hashed files that neither this build nor the one before it lists. */
async function pruneStaticCache() {
  const meta = await caches.open(META_CACHE);
  const current = await readJson(meta, CURRENT_MANIFEST_KEY);
  // No record means no basis for deleting anything.
  if (!Array.isArray(current)) return;
  const previous = await readJson(meta, PREVIOUS_MANIFEST_KEY);
  const keep = new Set([...current, ...(Array.isArray(previous) ? previous : [])]);

  const cache = await caches.open(STATIC_CACHE);
  const stale = (await cache.keys()).filter((request) => !keep.has(new URL(request.url).pathname));
  await Promise.all(stale.map((request) => cache.delete(request)));
}

// ---------------------------------------------------------------------------
// Fetch. What is not answered here goes to the network as if there were no worker.
// ---------------------------------------------------------------------------
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname === GATES.doorPath) {
    event.respondWith(answerDoor(url));
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(APP_PATHS.test(url.pathname) ? answerAppScreen(request) : answerServerPage(url, request));
    return;
  }
  // Without a target it is a file like any other, and the server gave it a policy that reaches nothing.
  if (GATE_FILE.test(url.pathname) && url.search !== '') {
    event.respondWith(answerGate(url));
    return;
  }
  if (isBuildFile(url)) {
    event.respondWith(answerBuildFile(request));
    return;
  }
  if (isPackFile(url, request)) event.respondWith(answerPackFile(url, request));
});

/**
 * Whether a URL names a file of the build. A LIST OF WHAT IS KEPT, not of what is
 * not: route data, `/api/`, `/packs/` and anything added later stay outside
 * without a rule of their own. A query string names an answer and never a file.
 */
function isBuildFile(url) {
  if (url.search !== '') return false;
  return (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/fonts/') ||
    url.pathname === '/favicon.svg' ||
    url.pathname === '/favicon.ico' ||
    url.pathname === '/manifest.webmanifest'
  );
}

/**
 * Whether a request is for a whole pack file. The list of packs is not one: only
 * the server knows today's. A range belongs to a download that is under way, and
 * a cache cannot answer a part of a file.
 */
function isPackFile(url, request) {
  if (!url.pathname.startsWith(BUILD.packs.path)) return false;
  return url.pathname !== BUILD.packs.manifest && !request.headers.has('range');
}

// ---------------------------------------------------------------------------
// Answers
// ---------------------------------------------------------------------------

/**
 * The same response with the isolation header.
 *
 * The server puts it on every response, and a kept copy still carries it. Files
 * that a worker of before the header stored do not, and neither does a page that
 * is written here. Without it the browser gives neither the page nor its workers
 * any threads.
 */
function withIsolation(response) {
  const { name, value } = BUILD.isolationHeader;
  if (response.headers.has(name)) return response;
  const headers = new Headers(response.headers);
  headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** An app screen: the kept document, whatever the address. The network only when the browser has thrown the copy away. */
async function answerAppScreen(request) {
  const shell = await caches.open(SHELL_CACHE);
  const kept = await shell.match(SHELL_PATH);
  if (kept !== undefined) return withIsolation(kept);
  try {
    return await fetch(request);
  } catch {
    return answerLastResort();
  }
}

function answerLastResort() {
  return withIsolation(
    new Response(LAST_RESORT_HTML, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    }),
  );
}

/**
 * A page that the server writes. Its answer is returned whatever its status: a
 * server 500 is a real answer, and a page that blames the connection would hide a
 * bug. Only no answer means "offline". Nothing from here is ever kept.
 */
async function answerServerPage(url, request) {
  try {
    return await fetchWithin(request, NAVIGATION_TIMEOUT_MS);
  } catch {
    // The offline screen reads `next` and brings the reader back.
    const target = `${OFFLINE_PATH}?next=${encodeURIComponent(url.pathname + url.search)}`;
    return Response.redirect(new URL(target, self.location.origin).href, 302);
  }
}

/** Resolves with the response, or rejects when `ms` pass first. A late answer is dropped. */
async function fetchWithin(request, ms) {
  let timer;
  const timeout = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer within ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([fetch(request), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** @param request A request, or the path of a file. */
async function answerBuildFile(request) {
  const cache = await caches.open(STATIC_CACHE);
  const kept = await cache.match(request, { ignoreVary: true });
  return kept === undefined ? fetch(request) : withIsolation(kept);
}

/** The whole policy for what stands behind `?to=`, or null when nothing may start with it. */
function policyFor({ rules, policy }, url) {
  const target = url.searchParams.get(GATES.param) ?? '';
  const rule = rules.find(([pattern]) => new RegExp(pattern).test(target));
  if (rule === undefined) return null;
  return policy.replace(GATES.slot, target.replace(new RegExp(rule[0]), rule[1]));
}

function answerUnderPolicy({ body, type, policy }) {
  if (policy === null) return withIsolation(new Response(null, { status: 400 }));
  const headers = { 'Content-Type': type, 'Cache-Control': 'no-store', [GATES.policyHeader]: policy };
  return withIsolation(new Response(body, { headers }));
}

async function answerDoor(url) {
  return answerUnderPolicy({ body: GATES.doorDocument, type: 'text/html; charset=utf-8', policy: policyFor(GATES.door, url) });
}

/** The kept file is found by its path. Its own headers are left behind: they were written for no target. */
async function answerGate(url) {
  const file = await answerBuildFile(url.pathname);
  if (!file.ok) return file;
  return answerUnderPolicy({ body: file.body, type: 'text/javascript; charset=utf-8', policy: policyFor(GATES.gate, url) });
}

/** The reader's own copy of a pack file, else the network. Never stored here: the app decides what stays. */
async function answerPackFile(url, request) {
  const kept = await caches.match(url.pathname, { cacheName: BUILD.packs.cache, ignoreVary: true });
  return kept === undefined ? fetch(request) : withIsolation(kept);
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------
self.addEventListener('message', (event) => {
  const type = event.data?.type;
  if (type === 'SKIP_WAITING') self.skipWaiting();
  // A page that still runs old sign-out code asks for this. No reader's HTML is
  // kept any more, so only the leftovers of the first versions can go.
  if (type === 'CLEAR_CACHE') event.waitUntil(deleteLegacyPageCaches());
});

async function deleteLegacyPageCaches() {
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith('pages-')).map((name) => caches.delete(name)));
}
