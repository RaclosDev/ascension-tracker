const CoachClientRegisterPage = lazyWithRetry(() => import('./pages/CoachClientRegisterPage'));
import React, { Component, useEffect, useRef, useState, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { authBackground } from './components/landing/authOverlay';
import { ConfirmationDialog } from './components/ui/ConfirmationDialog';
import AppToaster from './components/AppToaster';
import { useQueryClient } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import { isCoachTourFrame } from './components/coach/tour/frame';
const CoachTourRunPage = lazyWithRetry(() => import('./pages/CoachTourRunPage'));
const CoachTourBridge = lazyWithRetry(() => import('./components/coach/tour/CoachTourBridge'));
import api from './api/client';
import { appVersion, noteAppVersion } from './lib/appVersion';
import { reportClientError } from './lib/clientErrors';
import { readSessionExpired } from './auth/sessionExpired';
import { applyThemeColor, readThemeColor } from './utils/colorHelper';
import { applyColorMode, readColorMode, watchSystemColorMode } from './utils/colorMode';
import { claimChunkReload, lazyWithRetry, isChunkLoadError } from './utils/lazyWithRetry';
import { preloadAllRoutes, screens } from './utils/routePreload';

const DashboardPage = lazyWithRetry(screens['/dashboard']);
const NotFoundPage = lazyWithRetry(() => import('./pages/NotFoundPage'));
const TrackingPage = lazyWithRetry(screens['/tracking']);
const TrackingMetricPage = lazyWithRetry(() => import('./pages/TrackingMetricPage'));
const NutritionPage = lazyWithRetry(screens['/nutrition']);
const SettingsPage = lazyWithRetry(screens['/settings']);
const ResetPasswordPage = lazyWithRetry(() => import('./pages/ResetPasswordPage'));
const VerifyEmailPage = lazyWithRetry(() => import('./pages/VerifyEmailPage'));
const WorkoutPage = lazyWithRetry(screens['/workout']);
const UtilitiesPage = lazyWithRetry(screens['/utilities']);
const CoachPage = lazyWithRetry(screens['/entrenador']);
const CoachTourPage = lazyWithRetry(() => import('./pages/CoachTourPage'));
const CoachClientsPage = lazyWithRetry(screens['/entrenador/atletas']);
const CoachReviewsPage = lazyWithRetry(screens['/entrenador/revisiones']);
const CoachPlanningPage = lazyWithRetry(screens['/entrenador/planificacion']);
const CoachSettingsPage = lazyWithRetry(screens['/entrenador/ajustes']);
const CoachClientPage = lazyWithRetry(() => import('./pages/CoachClientPage'));
const CoachClientWeeklyWorkoutsPage = lazyWithRetry(
  () => import('./pages/CoachClientWeeklyWorkoutsPage'),
);
const CoachClientWeeklyRecordsPage = lazyWithRetry(
  () => import('./pages/CoachClientWeeklyRecordsPage'),
);
const CoachProgramEditorPage = lazyWithRetry(() => import('./pages/CoachProgramEditorPage'));
const CoachProgramAdaptPage = lazyWithRetry(() => import('./pages/CoachProgramAdaptPage'));
const CoachRecipesPage = lazyWithRetry(() => import('./pages/CoachRecipesPage'));
const CoachNutritionTemplateEditorPage = lazyWithRetry(
  () => import('./pages/CoachNutritionTemplateEditorPage'),
);
const CoachPlanPage = lazyWithRetry(() => import('./pages/CoachPlanPage'));
const LegalPage = lazyWithRetry(() => import('./pages/LegalPage'));
const AdminPlansPage = lazyWithRetry(() => import('./pages/AdminPlansPage'));
const CoachCheckinPage = lazyWithRetry(() => import('./pages/CoachCheckinPage'));
const InvitationPage = lazyWithRetry(() => import('./pages/InvitationPage'));
import { PRERENDERED } from './utils/prerendered';
// Signed-in people never see it: the landing is its own chunk. Its HTML (prerendered) stays on
// screen until the chunk arrives.
const LandingPage = lazyWithRetry(() => import('./pages/LandingPage'));
// The way in (and Google's button) is only for signed-out visitors: its own chunk too.
const loadLoginPage = () => import('./pages/LoginPage');
const LoginPage = lazyWithRetry(loadLoginPage);
import { DEMO } from './demo/mode';
import {
  CoachesRedirect,
  HomeRedirect,
  RememberInvitation,
} from './components/coach/InvitationRedirects';

import { PageLoader } from './components/PageLoader';
import { LEGAL_DOCS } from './lib/legal/docs';
import ErrorBoundary from './components/ErrorBoundary';
import { ConsentGate } from './components/consent/ConsentGate';
import { entryScreen, prefetchEntryData, preloadEntryChunk } from './lib/bootPrefetch';
import { hasSessionSignal } from './auth/sessionSignal';
import { useWorkoutStore } from './lib/workout/store';

let lastVersionCheck = 0;
/** Volver a la pestaña mira si hay versión nueva como mucho una vez cada 10 minutos. */
const VERSION_CHECK_INTERVAL_MS = 10 * 60 * 1000;
/** Lo más que el logo de arranque espera al código de la pantalla de entrada. */
const ENTRY_CHUNK_MAX_WAIT_MS = 6000;

/**
 * Hay versión nueva: que el service worker la baje. La recarga la hace lib/swReload.ts cuando la app
 * queda en segundo plano, no delante de quien acaba de volver a ella.
 */
async function applyNewVersion() {
  const registration = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  if (registration) await registration.update().catch(() => undefined);
  else window.location.reload();
}

function AppConfirmations() {
  const { token, user } = useAuth();
  const location = useLocation();
  return <ConfirmationDialog scope={`${location.key}:${user?.email ?? ''}:${!!token}`} />;
}

function LegacyCoachClientsRedirect() {
  const { pathname, search, hash } = useLocation();
  const athletePath = pathname.replace(/^\/entrenador\/alumnos(?=\/|$)/i, '/entrenador/atletas');
  return <Navigate to={{ pathname: athletePath, search, hash }} replace />;
}

/**
 * Signed out, the landing is the entry everywhere (website, installed app and the Google Play app).
 * /login and /registro are the same door; from the landing they open on top of it (authOverlay.ts),
 * opened directly they are a page of their own.
 */
function SignIn() {
  return (
    <Suspense fallback={<PageLoader />}>
      <LoginPage />
    </Suspense>
  );
}

function Landing() {
  // From the landing the next step is signing in: its chunk is fetched once the page is idle.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500));
    const cancel = window.cancelIdleCallback ?? window.clearTimeout;
    const id = idle(() => void loadLoginPage().catch(() => {}));
    return () => cancel(id);
  }, []);
  return (
    <Suspense
      fallback={
        PRERENDERED ? (
          <div style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: PRERENDERED }} />
        ) : (
          <PageLoader />
        )
      }
    >
      <LandingPage />
    </Suspense>
  );
}

function SignedOutRoutes({ legalRoutes }: { legalRoutes: React.ReactNode }) {
  const location = useLocation();
  const background = authBackground(location);
  return (
    <ErrorBoundary>
      <Routes location={background ?? location}>
        <Route path="/" element={<Landing />} />
        <Route path="/entrenadores" element={<Landing />} />
        <Route path="/login" element={<SignIn />} />
        <Route path="/registro" element={<SignIn />} />
        <Route path="/invitacion/:token?" element={<RememberInvitation />} />
        <Route
          path="/restablecer-contrasena"
          element={
            <Suspense fallback={<PageLoader />}>
              <ResetPasswordPage />
            </Suspense>
          }
        />
        <Route
          path="/verificar-email"
          element={
            <Suspense fallback={<PageLoader />}>
              <VerifyEmailPage />
            </Suspense>
          }
        />
        {legalRoutes}
        {/* The session ended on its own: to the door, which says so, and not to the cover. */}
        <Route path="*" element={<Navigate to={readSessionExpired() ? '/login' : '/'} replace />} />
      </Routes>
      {background && (
        <Suspense fallback={null}>
          <LoginPage overlay />
        </Suspense>
      )}
    </ErrorBoundary>
  );
}

function AppContent() {
  const { token, isReady, user } = useAuth();
  const queryClient = useQueryClient();
  const { pathname } = useLocation();

  // Arranque en paralelo (lib/bootPrefetch.ts): el JS de la pantalla de entrada sale ya, mientras
  // se recupera la sesión; los datos, en cuanto hay token, a la vez que los consentimientos.
  // El logo de arranque se queda hasta que ese JS está: se pasa de él a la pantalla, sin los bloques
  // grises de en medio. Con un tope, por si la red se atasca.
  const entryPath = useRef(entryScreen(pathname));
  const [entryLoaded, setEntryLoaded] = useState(() => !hasSessionSignal());
  useEffect(() => {
    if (entryLoaded) return;
    const done = () => setEntryLoaded(true);
    const timer = window.setTimeout(done, ENTRY_CHUNK_MAX_WAIT_MS);
    void preloadEntryChunk(entryPath.current).then(done);
    return () => window.clearTimeout(timer);
  }, [entryLoaded]);
  const prefetchedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!isReady || !token || token === 'offline-session' || !user?.email) return;
    if (prefetchedFor.current === user.email) return;
    prefetchedFor.current = user.email;
    prefetchEntryData(queryClient, entryScreen(pathname));
    // Solo al entrar con esta cuenta: cambiar de pantalla no vuelve a pasar por aquí.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, token, user?.email, queryClient]);

  useEffect(() => {
    if (token) {
      preloadAllRoutes();
      lastVersionCheck = Date.now();
      // Nothing on screen depends on it: it leaves the network to what the screen is waiting for.
      const firstCheck = window.setTimeout(() => {
        api
          .get('/version')
          .then((res) => {
            // Solo la primera: el token se renueva cada poco y no puede tapar una versión publicada.
            noteAppVersion(res.data.version);
          })
          .catch((err: unknown) =>
            console.error(
              'Error fetching app version:',
              err instanceof Error ? err.message : String(err),
            ),
          );
      }, 3_000);

      const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          if (Date.now() - lastVersionCheck < VERSION_CHECK_INTERVAL_MS) return;
          lastVersionCheck = Date.now();
          // Do not interrupt an active workout with a version reload
          try {
            const active = useWorkoutStore.getState().active;
            if (active != null) return;
          } catch {
            // ignore
          }

          api
            .get('/version')
            .then((res) => {
              if (appVersion() && res.data.version !== appVersion()) {
                void applyNewVersion();
              }
            })
            .catch(() => {
              // Ignore background version check errors silently without logging out
            });
        }
      };

      document.addEventListener('visibilitychange', handleVisibilityChange);
      return () => {
        window.clearTimeout(firstCheck);
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      };
    }
  }, [token]);

  const legalRoutes = LEGAL_DOCS.map((doc) => (
    <Route
      key={doc}
      path={`/${doc}`}
      element={
        <Suspense fallback={<PageLoader />}>
          <LegalPage doc={doc} framed />
        </Suspense>
      }
    />
  ));

  // Wait for auth to finish (proactive refresh if JWT was expired); the legal pages need no session.
  // Inside the app the logo shows meanwhile, the same one ConsentGate shows next: no blank screen.
  // The landing without a session draws itself at once instead.
  const landing = pathname === '/' || pathname === '/entrenadores';
  if (!isReady || (token && !entryLoaded)) {
    return (
      <ErrorBoundary>
        <Routes>
          {legalRoutes}
          <Route path="*" element={landing && !hasSessionSignal() ? null : <PageLoader />} />
        </Routes>
      </ErrorBoundary>
    );
  }

  if (!token) {
    return <SignedOutRoutes legalRoutes={legalRoutes} />;
  }

  return (
    <ErrorBoundary>
      <ConsentGate>
        <Suspense fallback={<PageLoader />}>
          {isCoachTourFrame() && <CoachTourBridge />}
          <Routes>
            <Route path="/entrenador/guia/recorrido" element={<CoachTourRunPage />} />
            <Route path="/" element={<Layout />}>
              <Route index element={<HomeRedirect />} />
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="tracking" element={<TrackingPage />} />
              <Route
                path="tracking/pasos"
                element={<TrackingMetricPage key="steps" metric="steps" />}
              />
              <Route
                path="tracking/peso"
                element={<TrackingMetricPage key="weight" metric="weight" />}
              />
              <Route path="nutrition" element={<NutritionPage />} />
              <Route path="workout" element={<WorkoutPage />} />
              <Route path="utilities" element={<UtilitiesPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="entrenador" element={<CoachPage />} />
              <Route path="entrenador/guia" element={<CoachTourPage />} />
              <Route path="entrenador/atletas" element={<CoachClientsPage />} />
              <Route path="entrenador/alumnos/*" element={<LegacyCoachClientsRedirect />} />
              <Route path="entrenador/revisiones" element={<CoachReviewsPage />} />
              <Route path="entrenador/planificacion" element={<CoachPlanningPage />} />
              <Route path="entrenador/ajustes" element={<CoachSettingsPage />} />
              <Route path="entrenador/atletas/:linkId" element={<CoachClientPage />} />
              <Route
                path="entrenador/atletas/:linkId/registro"
                element={<CoachClientRegisterPage />}
              />
              <Route
                path="entrenador/atletas/:linkId/entrenos/:workoutId?"
                element={<CoachClientWeeklyWorkoutsPage />}
              />
              <Route
                path="entrenador/atletas/:linkId/comidas/:date?"
                element={<CoachClientWeeklyRecordsPage metric="meals" />}
              />
              <Route
                path="entrenador/atletas/:linkId/pasos"
                element={<CoachClientWeeklyRecordsPage metric="steps" />}
              />
              <Route
                path="entrenador/atletas/:linkId/peso"
                element={<CoachClientWeeklyRecordsPage metric="weight" />}
              />
              <Route
                path="entrenador/atletas/:linkId/programas/:assignmentId/adaptar"
                element={<CoachProgramAdaptPage />}
              />
              <Route
                path="entrenador/programas"
                element={<Navigate to="/entrenador/planificacion?pestana=programas" replace />}
              />
              <Route path="entrenador/programas/:programId" element={<CoachProgramEditorPage />} />
              <Route path="entrenador/recetas" element={<CoachRecipesPage />} />
              <Route
                path="entrenador/pautas"
                element={<Navigate to="/entrenador/planificacion?pestana=nutricion" replace />}
              />
              <Route
                path="entrenador/pautas/:templateId"
                element={<CoachNutritionTemplateEditorPage />}
              />
              <Route path="entrenador/plan" element={<CoachPlanPage />} />
              {LEGAL_DOCS.map((doc) => (
                <Route key={doc} path={doc} element={<LegalPage doc={doc} />} />
              ))}
              <Route path="admin/planes" element={<AdminPlansPage />} />
              <Route path="checkin/:linkId" element={<CoachCheckinPage />} />
              <Route path="invitacion/:token?" element={<InvitationPage />} />
              <Route path="entrenadores" element={<CoachesRedirect />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
            <Route path="/restablecer-contrasena" element={<ResetPasswordPage />} />
            <Route path="/verificar-email" element={<VerifyEmailPage />} />
            <Route path="/login" element={<HomeRedirect />} />
            <Route path="/registro" element={<HomeRedirect />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </ConsentGate>
    </ErrorBoundary>
  );
}

class GlobalErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; error?: Error }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error) {
    if (!isChunkLoadError(error)) reportClientError('render', error);
    else if (navigator.onLine !== false && claimChunkReload('ascension_eb_reload_lock'))
      window.location.reload();
  }

  render() {
    if (this.state.hasError) {
      const stale = isChunkLoadError(this.state.error);
      return (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            height: '100vh',
            justifyContent: 'center',
            alignItems: 'center',
            color: 'var(--ink)',
            background: 'var(--paper)',
            padding: '20px',
            textAlign: 'center',
          }}
        >
          <h2 style={{ marginBottom: '10px' }}>
            {stale ? 'No se ha podido abrir la app' : 'Algo salió mal'}
          </h2>
          <p style={{ color: '#94a3b8', marginBottom: '20px' }}>
            {stale
              ? 'Falta una parte por descargar. Comprueba tu conexión y recarga.'
              : this.state.error?.message || 'Ha ocurrido un error en la aplicación.'}
          </p>
          <button className="btn btn-primary" onClick={() => window.location.reload()}>
            Recargar
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  useEffect(() => {
    const savedTheme = readThemeColor();
    applyThemeColor(savedTheme);
  }, []);

  useEffect(() => {
    applyColorMode(readColorMode());
    return watchSystemColorMode();
  }, []);

  useEffect(() => {
    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        document.body.classList.add('keyboard-open');
      }
    };

    const handleFocusOut = (e: FocusEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        document.body.classList.remove('keyboard-open');
      }
    };

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);

    return () => {
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
    };
  }, []);

  return (
    <GlobalErrorBoundary>
      <BrowserRouter basename={DEMO ? '/demo' : undefined}>
        <AuthProvider>
          <AppToaster />
          <AppContent />
          <AppConfirmations />
        </AuthProvider>
      </BrowserRouter>
    </GlobalErrorBoundary>
  );
}
