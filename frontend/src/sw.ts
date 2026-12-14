/// <reference lib="webworker" />
import {
  cleanupOutdatedCaches,
  precacheAndRoute,
  matchPrecache,
  PrecacheEntry,
} from 'workbox-precaching';
declare let self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (PrecacheEntry | string)[] };

import { NavigationRoute, registerRoute } from 'workbox-routing';
import { NetworkOnly, StaleWhileRevalidate } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { showRestPush } from './lib/workout/pushPayload';
import {
  focusOrOpen,
  notificationTargetUrl,
  type ClientsApi,
} from './lib/workout/notificationClick';

// Precache the app shell (app.html) with the JS and CSS it loads. Workbox swaps the whole set at
// once when a new worker activates, so the shell and its chunks always come from the same build.
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// The app shell every address falls back to (scripts/prerender-landing.mjs writes it).
const APP_SHELL = '/app.html';
// A gym with one bar of signal: past this, open what is saved instead of waiting for the browser.
const NAVIGATION_TIMEOUT_SECONDS = 3;

// Navigations go to the network first, so an online visit always gets the latest HTML. The only
// fallback is the precached shell: never a runtime copy of the HTML, which could point at chunks
// a later deploy deleted ("Module script failed").
const navigationStrategy = new NetworkOnly({
  networkTimeoutSeconds: NAVIGATION_TIMEOUT_SECONDS,
  plugins: [
    {
      handlerDidError: async () => (await matchPrecache(APP_SHELL)) || Response.error(),
    },
  ],
});
const navigationRoute = new NavigationRoute(navigationStrategy, {
  denylist: [/^\/api/],
});
registerRoute(navigationRoute);

// Cache public external food search results only (non-sensitive)
registerRoute(
  ({ url }) => url.pathname.startsWith('/api/food-external/search'),
  new StaleWhileRevalidate({
    cacheName: 'food-search-cache',
    plugins: [new ExpirationPlugin({ maxEntries: 100 })],
  }),
);

// Cache exercises catalog at runtime (offline-ready without bloating the installation precache)
registerRoute(
  ({ url }) =>
    url.pathname.endsWith('exercises.json') || url.pathname.endsWith('exercises-base.json'),
  new StaleWhileRevalidate({
    cacheName: 'exercises-catalog-cache',
    plugins: [new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 30 })],
  }),
);

self.addEventListener('push', (event: PushEvent) => {
  let data: unknown = null;

  try {
    if (event.data) {
      data = event.data.json();
    }
  } catch {
    // fallback to defaults
  }

  event.waitUntil(showRestPush(self.registration, data));
});

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close();

  if (event.action === 'dismiss') return;

  const url = notificationTargetUrl(event.notification.data);
  event.waitUntil(focusOrOpen(self.clients as unknown as ClientsApi, url, self.location.origin));
});

self.addEventListener('activate', (event: ExtendableEvent) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('install', () => {
  self.skipWaiting();
});
