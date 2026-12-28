// Keeps the files of the app, so that it opens without a connection. vite.config.ts fills in the list.
// The figures are kept by the app itself (src/data/base.ts), and Eurostat's answers in the workspace.
const CACHE = `app-${'%VERSION%'}`;
const FILES = ['%FILES%'];
// The files are the same for everyone, also when the server says that they vary by the asking page.
const ANY = { ignoreSearch: true, ignoreVary: true };
const find = (request) =>
  // This version first. The cache of the version before is for the files of open tabs only.
  caches
    .open(CACHE)
    .then((cache) => cache.match(request, ANY))
    .then((kept) => kept ?? caches.match(request, ANY));
const EXTENSION = '/duckdb-extensions/v1.4.3/wasm_eh/parquet.duckdb_extension.wasm';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(['/', EXTENSION, ...FILES]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith('app-') && name !== CACHE)
            // Tabs that are still open need the files of the version before this one.
            .slice(0, -1)
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  if (request.mode === 'navigate') {
    // The newest version when there is a connection.
    event.respondWith(fetch(request).catch(() => find('/')));
  } else {
    // The names of these files change with their content.
    event.respondWith(find(request).then((kept) => kept ?? fetch(request)));
  }
});
