import { DEMO, EMBED } from './demo/mode';
import React, { StrictMode } from 'react';
import ReactDOM from 'react-dom';
import { createRoot } from 'react-dom/client';
import App from './App';
import { isCoachTourFrame } from './components/coach/tour/frame';
import './index.css';
import './paper.css';
import './dark.css';
import { applyColorMode, readColorMode } from './utils/colorMode';
import { loadAppStyles } from './utils/appStyles';
import { rememberAndroidApp } from './lib/android/app';
import { initAndroidGoogleSignIn } from './lib/android/googleSignIn';
import { captureNativePushLaunch, installNativePushRecheck } from './lib/android/nativePush';

import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { preventIOSFocusZoom } from './lib/iosNoFocusZoom';
import { createAppQueryClient } from './lib/queryClient';
import { watchLastSeen } from './lib/lastSeen';
import { isAppBusy, watchTypedForms } from './lib/appBusy';
import { watchClientErrors } from './lib/clientErrors';
import { sampleRate, shouldSample } from './lib/vitals/sampling';
import { watchCoachWorkspace } from './utils/coachWorkspaceMark';

// Al tocar un campo en el iPhone sale el teclado y ya está: sin el zoom de Safari.
preventIOSFocusZoom();

// mac-athlete.css tells the coach's pages apart by this mark (see coachWorkspaceMark.ts).
watchCoachWorkspace();

if (import.meta.env.DEV) {
  import('@axe-core/react').then((axe) => {
    axe.default(React, ReactDOM, 1000);
  });
}

// App de Android de Google Play: lo que la app cuenta en la URL se guarda y se quita antes de que
// el router la lea. El orden importa: rememberAndroidApp borra las marcas que leen los otros dos.
if (!EMBED) {
  initAndroidGoogleSignIn();
  captureNativePushLaunch();
  rememberAndroidApp();
  installNativePushRecheck();
}

// Initialize theme before rendering to avoid FOUC
const savedTheme = (() => {
  try {
    return localStorage.getItem('ascension_theme') || 'brutal';
  } catch {
    return 'brutal'; // Un navegador con el almacenamiento bloqueado también tiene que abrir la app.
  }
})();
document.documentElement.setAttribute('data-theme', savedTheme);
applyColorMode(readColorMode());

// TanStack da por hecho que hay red al arrancar: abierta ya sin cobertura, el aviso de vuelta de la red
// no le cambiaba nada y las pantallas no se rellenaban solas.
if (DEMO) {
  // The demo answers itself: without a network it works just the same.
  onlineManager.setEventListener(() => undefined);
  onlineManager.setOnline(true);
} else onlineManager.setOnline(navigator.onLine !== false);

const queryClient = createAppQueryClient();
if (!EMBED && !isCoachTourFrame()) watchLastSeen(queryClient);

window.addEventListener('workout-migration-complete', () => {
  queryClient.invalidateQueries({ queryKey: ['workoutHistory'] });
  queryClient.invalidateQueries({ queryKey: ['recentWorkouts'] });
});

import { isChunkLoadError } from './utils/lazyWithRetry';
import { serverReachable } from './utils/chunkRecovery';

// Keep this guard separate from lazyWithRetry's lock: the two code paths used
// incompatible values ("true" vs a timestamp) for the same key, preventing recovery.
const handleChunkError = async (error: unknown) => {
  if (!isChunkLoadError(error)) return;
  // Without a server there is nothing new to load, and the reload would lose what is on screen.
  if (!(await serverReachable()) || (await isAppBusy())) return;
  const reloadKey = 'ascension_global_chunk_reload_at';
  const now = Date.now();
  let lastReload: number;
  try {
    lastReload = Number(sessionStorage.getItem(reloadKey) || 0);
    if (lastReload && now - lastReload <= 60_000) return;
    sessionStorage.setItem(reloadKey, String(now));
  } catch {
    return; // Sin poder recordarlo, recargar podría repetirse sin fin.
  }
  if (!Number.isFinite(lastReload) || now - lastReload > 60_000) {
    // Do not delete Workbox's precache: it is the offline application shell.
    window.location.reload();
  }
};

// Without a listener for `vite:preloadError`: cancelling it made a failed import look like a good one
// that brought nothing, and what loads by itself later (the «Hoy» card) never tried again.
window.addEventListener('unhandledrejection', (event) => {
  if (isChunkLoadError(event.reason)) {
    event.preventDefault();
    void handleChunkError(event.reason);
  }
});

window.addEventListener('error', (event) => {
  if (isChunkLoadError(event.error || event.message)) {
    void handleChunkError(event.error || event.message);
  }
});

const renderApp = () => {
  // public/pwa-recovery.js only steps in when the app could not even start.
  document.documentElement.setAttribute('data-app-started', '');
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  );
};

// The look's own sheets arrive before the first paint, so the app never flashes the bare base.
const styled = loadAppStyles();
if (isCoachTourFrame()) {
  void Promise.all([import('./components/coach/tour/CoachTourPreview'), styled]).then(
    ([{ installCoachTourPreview }]) => {
      installCoachTourPreview();
      renderApp();
    },
  );
} else void styled.then(renderApp);

// Web Vitals de visitas reales (src/lib/vitals): build de producción, una muestra de visitas y fuera
// del visor de la demo y del recorrido guiado. La librería va en su propio trozo y solo la baja quien
// entra en la muestra.
if (
  import.meta.env.PROD &&
  !EMBED &&
  !isCoachTourFrame() &&
  shouldSample(sampleRate(import.meta.env.VITE_VITALS_SAMPLE_RATE))
) {
  void import('./lib/vitals/vitals').then(({ startVitals }) => startVitals());
}

import { registerSW } from 'virtual:pwa-register';
import { createDeferredReload } from './lib/swReload';
watchTypedForms();
if (!EMBED) watchClientErrors();
if (
  !EMBED &&
  'serviceWorker' in navigator &&
  (window.location.protocol === 'https:' || window.location.hostname === 'localhost')
) {
  // autoUpdate activates the new worker; the reload waits until the app is in the background
  // and no workout is running (see lib/swReload). A second manual reload would race it.
  registerSW({
    immediate: true,
    onNeedReload: createDeferredReload({
      isBusy: isAppBusy,
    }),
  });
}
