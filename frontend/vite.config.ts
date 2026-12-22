import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import { existsSync, readFileSync, rmSync, statSync } from 'fs';
import { execFileSync } from 'child_process';
import { VitePWA } from 'vite-plugin-pwa';

// The build's output folder (dist unless --outDir says otherwise), read by the steps below.
let outDir = path.resolve(import.meta.dirname, 'dist');

// Like Vercel and nginx: "/" is the prerendered landing (index.html), /entrenadores its own page and
// every other address the app shell (app.html). Vite preview would answer with index.html instead.
function previewRewrites(): Plugin {
  return {
    name: 'ascension-preview-rewrites',
    configurePreviewServer(server) {
      const dist = path.resolve(server.config.root, server.config.build.outDir);
      server.middlewares.use((req, _res, next) => {
        const pathname = (req.url ?? '/').split('?')[0];
        const isPage = req.headers.accept?.includes('text/html') && !path.extname(pathname);
        if (!isPage || pathname === '/' || pathname.startsWith('/api/')) return next();
        const page = pathname === '/entrenadores' ? '/entrenadores.html' : '/app.html';
        if (existsSync(path.join(dist, page)))
          req.url = page + (req.url ?? '').slice(pathname.length);
        next();
      });
    },
  };
}

// The landings and the app shell are written before the service worker is generated, so its
// precache lists app.html (scripts/prerender-landing.mjs).
function prerenderLandings(): Plugin {
  return {
    name: 'ascension-prerender-landings',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle: {
      order: 'pre',
      sequential: true,
      handler(error) {
        if (error) return;
        const script = path.resolve(import.meta.dirname, 'scripts/prerender-landing.mjs');
        execFileSync(process.execPath, [script, outDir], { stdio: 'inherit' });
      },
    },
  };
}

type ManifestChunk = { file: string; imports?: string[]; css?: string[] };
type PrecacheEntry = { url: string; revision: string | null; size: number };

// globIgnores leaves out what only works online, but a precached chunk may import one of those
// (or its CSS): without it, that screen breaks offline. Add what precached chunks need.
async function withImportedChunks(entries: PrecacheEntry[]) {
  const dist = outDir;
  const manifest: Record<string, ManifestChunk> = JSON.parse(
    readFileSync(path.join(dist, '.vite/manifest.json'), 'utf8'),
  );
  const byFile = new Map(Object.values(manifest).map((chunk) => [chunk.file, chunk]));
  const urls = new Set(entries.map((entry) => entry.url));
  const added: PrecacheEntry[] = [];
  const visited = new Set<ManifestChunk>();
  const add = (file: string) => {
    if (urls.has(file)) return;
    urls.add(file);
    // Hashed file names: the URL is the revision.
    added.push({ url: file, revision: null, size: statSync(path.join(dist, file)).size });
  };
  const visit = (chunk: ManifestChunk) => {
    if (visited.has(chunk)) return;
    visited.add(chunk);
    chunk.css?.forEach(add);
    for (const key of chunk.imports ?? []) {
      add(manifest[key].file);
      visit(manifest[key]);
    }
  };
  for (const entry of entries) {
    const chunk = byFile.get(entry.url);
    if (chunk) visit(chunk);
  }
  return { manifest: [...entries, ...added], warnings: [] };
}

// Vite's manifest is only for the steps above (prerender and precache); it is not published.
function dropViteManifest(): Plugin {
  return {
    name: 'ascension-drop-vite-manifest',
    apply: 'build',
    closeBundle: {
      order: 'post',
      sequential: true,
      handler() {
        rmSync(path.join(outDir, '.vite'), { recursive: true, force: true });
      },
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    previewRewrites(),
    prerenderLandings(),
    dropViteManifest(),
    VitePWA({
      strategies: 'injectManifest',
      // The app ships its own public/manifest.json (linked in index.html); without this the plugin
      // adds a default manifest.webmanifest and a second <link rel="manifest">.
      manifest: false,
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectManifest: {
        // The offline shell is app.html plus the JS and CSS it loads (scripts/check-build-budgets.mjs
        // fails the build otherwise). The landings (index.html, entrenadores.html) only matter online.
        globPatterns: ['**/*.{js,css,html,ico,svg,png,jpg,jpeg,webp,mp3,woff2}'],
        manifestTransforms: [withImportedChunks],
        globIgnores: [
          'index.html',
          'entrenadores.html',
          '404.html',
          'privacidad.html',
          'terminos*.html',
          'google*.html',
          'propuesta*.html',
          'prerender-guard.js',
          'og.jpg',
          // A new account's first steps save to the server: online only.
          '**/OnboardingScreen-*',
          '**/BarcodeScanner*',
          '**/CategoricalChart*',
          // Coach pages need the network anyway and most users never open them.
          '**/Coach*Page*',
          '**/CoachWorkspace-*',
          '**/CoachTour*',
          '**/coach-tour-*',
          '**/ClientTraining-*',
          '**/ClientWeek-*',
          '**/DayEditor-*',
          '**/ExerciseSearch-*',
          '**/WorkoutReview-*',
          '**/ProgramSessions-*',
          '**/ClientPowerlifting-*',
          '**/ClientProgress-*',
          '**/ClientPrograms-*',
          '**/ClientNutrition-*',
          '**/ClientSection-*',
          '**/Admin*Page*',
          '**/LegalPage*',
          '**/checkins-*',
          '**/CheckinCard-*',
          '**/PushToggle-*',
          '**/coachPrograms-*',
          '**/coachRecipes-*',
          '**/TodayProgramCard-*',
          '**/today-*',
          '**/CoachNutritionGate-*',
          '**/CoachWeekCalendar-*',
          '**/CoachSetupFields-*',
          '**/CoachFoodSummary-*',
          '**/coach-athlete-*',
          '**/coach-student-*',
          '**/CheckinTemplateEditor-*',
          '**/RegisterWeek-*',
          '**/NutritionPlanSummary-*',
          // Drag-and-drop only appears in online editors (meals, programs).
          '**/MealConfigurator-*',
          '**/dnd.esm-*',
          // Progress photos only work online.
          '**/ProgressPhotosSection-*',
          '**/PhotoGallery-*',
          '**/progressPhotos-*',
          '**/nutritionPlan-*',
          '**/PlannedMealsCard-*',
          '**/InvitationPage-*',
          '**/exercises*.json',
          '**/ascension-title.png',
          '**/pwa-logo.png',
          '**/icon-512.png',
          '**/icon-maskable-512.png',
          '**/apple-touch-icon.png',
          '**/landing/*',
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  optimizeDeps: {
    exclude: [],
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET ?? 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    // Read by scripts/prerender-landing.mjs to link the landing's CSS and JS; deleted afterwards.
    manifest: true,
    rollupOptions: {
      output: {
        // Long-lived chunks for what every screen needs: React with the router, TanStack Query and
        // the icons (one file; split per icon, a screen waited on dozens of tiny requests: dashboard
        // LCP 3.3 s → 2.7 s on a slow phone). Dates and dialogs stay with the screens that use them.
        manualChunks: (id) => {
          const pkg = /[\\/]node_modules[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/.exec(id)?.[1];
          if (!pkg) return;
          if (/^(react|react-dom|scheduler|react-router|react-router-dom)$/.test(pkg)) {
            return 'vendor-react';
          }
          if (/^@tanstack[\\/](react-query|query-core)$/.test(pkg)) return 'vendor-query';
          if (pkg === 'lucide-react') return 'vendor-lucide';
        },
      },
    },
  },
});
