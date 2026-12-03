import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,svg,png,jpg,jpeg,webp,mp3}'],
        globIgnores: [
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
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (id.includes('node_modules')) {
            if (
              id.includes('react/') ||
              id.includes('react-dom/') ||
              id.includes('react-router-dom/')
            ) {
              return 'vendor-react';
            }
            if (id.includes('@tanstack/react-query')) {
              return 'vendor-query';
            }
            if (id.includes('lucide-react')) {
              return 'vendor-lucide';
            }
            if (id.includes('date-fns')) {
              return 'vendor-date';
            }
            if (id.includes('@radix-ui')) {
              return 'vendor-radix';
            }
          }
        },
      },
    },
  },
});
