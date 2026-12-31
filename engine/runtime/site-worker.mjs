/* Keeps the site on the reader's device, so that opening it again does not wait for the network. Built by scripts/compact.cjs.
   Page, programs and catalogue belong together and are replaced as one when a new version has arrived in full.
   Sound and film stay with the browser's own cache, which handles parts of a file. */
import { precacheAndRoute, createHandlerBoundToURL, cleanupOutdatedCaches } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';

const files = 'pgr-files-' + SITE_ASSETS, data = 'pgr-data-' + SITE_VERSION, art = 'pgr-art';
// The address says which version is wanted, so that no cache on the way can answer with an older file of the same name.
const versioned = version => ({ requestWillFetch: async ({ request }) => {
  const url = new URL(request.url);
  url.searchParams.set('v', version);
  return new Request(url, { credentials: 'same-origin', signal: request.signal });
} });
const limit = maxEntries => new ExpirationPlugin({ maxEntries, purgeOnQuotaError: true });

precacheAndRoute(SITE_SHELL, { directoryIndex: null, ignoreURLParametersMatching: [] });
cleanupOutdatedCaches();

const page = createHandlerBoundToURL('/index.html');
registerRoute(new NavigationRoute(async options => {
  // A new version waits while another tab still uses the old one. With this tab alone it takes over, and the page is asked for again.
  if (registration.waiting && (await clients.matchAll({ type: 'window' })).length < 2) {
    registration.waiting.postMessage('take over');
    return new Response('', { headers: { Refresh: '0' } });
  }
  return page(options);
}, { allowlist: [/^\/(?:directory)?(?:\?|$)/, /^\/(?:movie|book)\/[\w-]+(?:\?|$)/] }));

const local = test => ({ url, sameOrigin, request }) => sameOrigin && request.method === 'GET' && !request.headers.has('range') && test(url.pathname, request);
registerRoute(local(name => /^\/(?:api\/v1\/(?:languages|rich-lines)|edge\/[a-f0-9]+)\//.test(name)),
  new CacheFirst({ cacheName: data, plugins: [versioned(SITE_VERSION), limit(600)] }));
registerRoute(local(name => /^\/api\/v1\/(?:lifetree|stage-map)-assets\//.test(name)),
  new StaleWhileRevalidate({ cacheName: art, plugins: [limit(300)] }));
// Skeletons take up to 26 MB each and stay out.
registerRoute(local((name, request) => !['audio', 'video'].includes(request.destination) && /\.(?:js|css|webp|png|jpg)$/.test(name) &&
  /^\/(?:art|pgr|library-search|app-)/.test(name) && !/^\/pgr\/(?:story-spine|map-spine-live)-art\//.test(name)),
  new CacheFirst({ cacheName: files, plugins: [versioned(SITE_ASSETS), limit(900)] }));

addEventListener('message', event => { if (event.data === 'take over') skipWaiting(); });
addEventListener('activate', event => event.waitUntil(caches.keys().then(names => Promise.all(names
  .filter(name => name.startsWith('pgr-') && ![files, data, art].includes(name)).map(name => caches.delete(name))))));
