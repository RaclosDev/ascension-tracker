const CoachClientRegisterPage = lazyWithRetry(() => import('./pages/CoachClientRegisterPage'));
import React, { Component, useEffect, useRef, useState, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { authBackground } from './components/landing/authOverlay';
import { ConfirmationDialog } from './components/ui/ConfirmationDialog';
import AppToaster from './components/AppToaster';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { useQueryClient } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import { isCoachTourFrame } from './components/coach/tour/frame';
const CoachTourRunPage = lazyWithRetry(() => import('./pages/CoachTourRunPage'));
const CoachTourBridge = lazyWithRetry(() => import('./components/coach/tour/CoachTourBridge'));
import api from './api/client';
import { applyThemeColor, readThemeColor } from './utils/colorHelper';
import { applyColorMode, readColorMode, watchSystemColorMode } from './utils/colorMode';
import { lazyWithRetry, isChunkLoadError } from './utils/lazyWithRetry';

const DashboardPage = lazyWithRetry(() => import('./pages/DashboardPage'));
const NotFoundPage = lazyWithRetry(() => import('./pages/NotFoundPage'));
const TrackingPage = lazyWithRetry(() => import('./pages/TrackingPage'));
const TrackingMetricPage = lazyWithRetry(() => import('./pages/TrackingMetricPage'));
const NutritionPage = lazyWithRetry(() => import('./pages/NutritionPage'));
const SettingsPage = lazyWithRetry(() => import('./pages/SettingsPage'));
const ResetPasswordPage = lazyWithRetry(() => import('./pages/ResetPasswordPage'));
const VerifyEmailPage = lazyWithRetry(() => import('./pages/VerifyEmailPage'));
const WorkoutPage = lazyWithRetry(() => import('./pages/WorkoutPage'));
const UtilitiesPage = lazyWithRetry(() => import('./pages/UtilitiesPage'));
const CoachPage = lazyWithRetry(() => import('./pages/CoachPage'));
const CoachTourPage = lazyWithRetry(() => import('./pages/CoachTourPage'));
const CoachClientsPage = lazyWithRetry(() => import('./pages/CoachClientsPage'));
const CoachReviewsPage = lazyWithRetry(() => import('./pages/CoachReviewsPage'));
const CoachPlanningPage = lazyWithRetry(() => import('./pages/CoachPlanningPage'));
const CoachSettingsPage = lazyWithRetry(() => import('./pages/CoachSettingsPage'));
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
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import { DEMO } from './demo/mode';
import { HomeRedirect, RememberInvitation } from './components/coach/InvitationRedirects';

import { PageLoader } from './components/PageLoader';
import { LEGAL_DOCS } from './lib/legal/docs';
import ErrorBoundary from './components/ErrorBoundary';
import { ConsentGate } from './components/consent/ConsentGate';
import { preloadAllRoutes } from './utils/routePreload';
import { prefetchEntryData, preloadEntryChunk } from './lib/bootPrefetch';
import { hasSessionSignal, isPublicEntry } from './auth/sessionSignal';
import { useWorkoutStore } from './lib/workout/store';

let currentAppVersion: string | null = null;
let lastVersionCheck = 0;
/** Volver a la pestaña mira si hay versión nueva como mucho una vez cada 10 minutos. */
const VERSION_CHECK_INTERVAL_MS = 10 * 60 * 1000;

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
function SignedOutRoutes({ legalRoutes }: { legalRoutes: React.ReactNode }) {
  const location = useLocation();
  const background = authBackground(location);
  return (
    <ErrorBoundary>
      <Routes location={background ?? location}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/entrenadores" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/registro" element={<LoginPage />} />
        <Route path="/invitacion/:token" element={<RememberInvitation />} />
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
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {background && <LoginPage overlay />}
    </ErrorBoundary>
  );
}

function AppContent() {
  const { token, isReady, user } = useAuth();
  const queryClient = useQueryClient();
  const { pathname } = useLocation();

  // Arranque en paralelo (lib/bootPrefetch.ts): el JS de la pantalla de entrada sale ya, mientras
  // se recupera la sesión; los datos, en cuanto hay token, a la vez que los consentimientos.
  const entryPath = useRef(pathname);
  useEffect(() => {
    if (hasSessionSignal() && !isPublicEntry(entryPath.current))
      preloadEntryChunk(entryPath.current);
  }, []);
  const prefetchedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!isReady || !token || token === 'offline-session' || !user?.email) return;
    if (prefetchedFor.current === user.email) return;
    prefetchedFor.current = user.email;
    prefetchEntryData(queryClient, pathname);
    // Solo al entrar con esta cuenta: cambiar de pantalla no vuelve a pasar por aquí.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, token, user?.email, queryClient]);

  useEffect(() => {
    if (token) {
      preloadAllRoutes();
      lastVersionCheck = Date.now();
      api
        .get('/version')
        .then((res) => {
          currentAppVersion = res.data.version;
        })
        .catch((err: unknown) =>
          console.error(
            'Error fetching app version:',
            err instanceof Error ? err.message : String(err),
          ),
        );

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
              if (currentAppVersion && res.data.version !== currentAppVersion) {
                window.location.reload();
              }
            })
            .catch(() => {
              // Ignore background version check errors silently without logging out
            });
        }
      };

      document.addEventListener('visibilitychange', handleVisibilityChange);
      return () => {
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
          <LegalPage doc={doc} />
        </Suspense>
      }
    />
  ));

  // Wait for auth to finish (proactive refresh if JWT was expired); the legal pages need no session.
  // Inside the app the logo shows meanwhile, the same one ConsentGate shows next: no blank screen.
  if (!isReady) {
    return (
      <ErrorBoundary>
        <Routes>
          {legalRoutes}
          <Route path="*" element={isPublicEntry(pathname) ? null : <PageLoader />} />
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
              <Route path="invitacion/:token" element={<InvitationPage />} />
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
    if (isChunkLoadError(error)) {
      const alreadyReloaded = sessionStorage.getItem('ascension_eb_reload_lock');
      if (!alreadyReloaded) {
        sessionStorage.setItem('ascension_eb_reload_lock', 'true');
        window.location.reload();
      }
    }
  }

  render() {
    if (this.state.hasError) {
      // Only a stale chunk means a new version; any other failure must say what it is.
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
            {stale ? 'Nueva versión disponible' : 'Algo salió mal'}
          </h2>
          <p style={{ color: '#94a3b8', marginBottom: '20px' }}>
            {stale
              ? 'Estamos actualizando la app. Por favor, recarga.'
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

  const [googleClientId, setGoogleClientId] = useState(
    DEMO ? 'demo' : import.meta.env.VITE_GOOGLE_CLIENT_ID || null,
  );
  const [authError, setAuthError] = useState(false);
  useEffect(() => {
    if (!googleClientId) {
      const baseUrl = import.meta.env.VITE_API_URL || '';
      const controller = new AbortController();
      let disposed = false;
      const timeoutId = setTimeout(() => {
        controller.abort();
      }, 5000);

      fetch(baseUrl + '/api/auth/config', { signal: controller.signal })
        .then((res) => {
          if (!res.ok) throw new Error('Failed config fetch');
          return res.json();
        })
        .then((data: { googleClientId?: string }) => {
          clearTimeout(timeoutId);
          if (disposed) return;
          if (data.googleClientId && data.googleClientId !== 'CHANGE_ME') {
            setGoogleClientId(data.googleClientId);
          } else {
            setAuthError(true);
          }
        })
        .catch((err: Error) => {
          clearTimeout(timeoutId);
          if (disposed) return;
          console.error('Error al cargar la config de auth:', err);
          setAuthError(true);
        });
      return () => {
        disposed = true;
        controller.abort();
        clearTimeout(timeoutId);
      };
    }
  }, [googleClientId]);

  if (authError && !googleClientId) {
    return (
      <main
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
        <h1 style={{ marginBottom: '10px', fontSize: '1.5rem' }}>Error de conexión</h1>
        <p style={{ color: '#3f4652', marginBottom: '20px' }}>
          No se pudo cargar la configuración segura. Comprueba tu conexión y que el servidor está
          online.
        </p>
        <button className="btn btn-primary" onClick={() => window.location.reload()}>
          Reintentar
        </button>
      </main>
    );
  }

  if (!googleClientId) {
    // Until the config arrives, the prerendered landing (if this page has one) stays on screen.
    return PRERENDERED ? (
      <div style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: PRERENDERED }} />
    ) : null;
  }

  return (
    <GlobalErrorBoundary>
      <BrowserRouter basename={DEMO ? '/demo' : undefined}>
        <GoogleOAuthProvider clientId={googleClientId}>
          <AuthProvider>
            <AppToaster />
            <AppContent />
            <AppConfirmations />
          </AuthProvider>
        </GoogleOAuthProvider>
      </BrowserRouter>
    </GlobalErrorBoundary>
  );
}
