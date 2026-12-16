/// <reference lib="webworker" />

/**
 * Makes the app start without a network. It keeps a copy of the page and its scripts, and serves them from that copy.
 * The models and the ONNX runtime are not kept here, because Transformers.js keeps them in its own cache.
 */

/** The files to keep, as the build lists them. The build replaces the placeholder (see vite.config.ts). */
interface Precache {
  /** Changes when any listed file changes, so that a new build gets a new cache. */
  version: string;
  /** URLs relative to this script. "./" is the page. */
  urls: string[];
}

const precache: Precache = JSON.parse("__PRECACHE__");
const CACHE_PREFIX = "listen-app-";
const CACHE_NAME = `${CACHE_PREFIX}${precache.version}`;

const worker = self as unknown as ServiceWorkerGlobalScope;

async function install(): Promise<void> {
  const cache = await caches.open(CACHE_NAME);
  // "reload" skips the HTTP cache, so the copy is the file the server has now.
  await cache.addAll(precache.urls.map((url) => new Request(url, { cache: "reload" })));
}

/** Deletes the copies that older builds kept. */
async function activate(): Promise<void> {
  const names = await caches.keys();
  const oldNames = names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME);
  await Promise.all(oldNames.map((name) => caches.delete(name)));
}

/** The page comes from the network when there is one, so that a reload shows a new build. */
async function respondWithPage(request: Request): Promise<Response> {
  try {
    return await fetch(request);
  } catch {
    const cache = await caches.open(CACHE_NAME);
    return (await cache.match("./")) ?? Response.error();
  }
}

/** The names of the scripts change with their contents, so a kept copy is never out of date. */
async function respondWithFile(request: Request): Promise<Response> {
  const cache = await caches.open(CACHE_NAME);
  return (await cache.match(request)) ?? fetch(request);
}

worker.addEventListener("install", (event) => {
  // A new build takes over at once. Without this it waits until every window of the old build has closed.
  void worker.skipWaiting();
  event.waitUntil(install());
});
worker.addEventListener("activate", (event) => event.waitUntil(activate()));
worker.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  event.respondWith(request.mode === "navigate" ? respondWithPage(request) : respondWithFile(request));
});
