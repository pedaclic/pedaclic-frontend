import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'path';

export default defineConfig({
  plugins: [
    react(),

    // ============================================
    // PLUGIN PWA — Service Worker avec Workbox
    // ============================================
    VitePWA({
      strategies: 'generateSW',
      injectRegister: 'auto',
      registerType: 'autoUpdate',

      // --- Assets à inclure dans le précache ---
      includeAssets: [
        'icons/*.png',
        'manifest.json',
        'offline.html'
      ],

      // --- Notre propre manifest.json ---
      manifest: false,

      // --- Configuration Workbox ---
      workbox: {
        mode: 'development',

        // ★ 06/12/2026 — Notifications push : affichage + clic (public/push-sw.js).
        // N'ajoute que des écouteurs « push » et « notificationclick » ;
        // le cache et le mode hors-ligne restent inchangés.
        importScripts: ['push-sw.js'],

        // Limite de taille des fichiers précachés (défaut Workbox : 2 MiB)
        // Augmentée à 3 MiB pour couvrir le bundle principal de PedaClic
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,

        // Types de fichiers à précacher
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        globPatterns: [
          '**/*.{js,css,html,ico,png,svg,woff,woff2,ttf,eot}'
        ],
        // index.html doit être précaché : sinon Workbox lève
        // "createHandlerBoundToURL('/index.html') … not precached" (navigateFallback).
        globIgnores: ['**/node_modules/**/*'],

        // --- Page de secours hors-ligne ---
        // Si une page n'est pas en cache ET pas de réseau → offline.html
        navigateFallback: '/index.html',

        // --- Exclure les routes API du fallback navigation ---
        navigateFallbackDenylist: [
          /^\/api\//,
          /^\/__(.*)/
        ],

        // --- Stratégies de cache runtime ---
        runtimeCaching: [
          // 1. Google Fonts — Cache First
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'gstatic-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },

          // 2. Firebase/Firestore — NE PAS intercepter
          // Firestore utilise sa propre persistance IndexedDB (persistentLocalCache).
          // Intercepter les requêtes Firestore via le SW :
          //   - corrompt les headers App Check (token non transmis)
          //   - casse le long-polling (erreurs 400)
          //   - crée un double cache redondant
          // → On laisse le SDK Firebase gérer seul ses requêtes.

          // 3. Firebase Auth — NE PAS intercepter
          // Les requêtes Auth (identitytoolkit, securetoken) transportent
          // des tokens sensibles que le SW ne doit pas mettre en cache.

          // 4. API Railway (IA Generator) — Network First
          {
            urlPattern: /^https:\/\/.*\.railway\.app\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'railway-api-cache',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 60 * 60 * 24,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
              networkTimeoutSeconds: 10,
            },
          },

          // 4b. API publique PedaClic — jamais de cache (POST /api/generate, etc.)
          {
            urlPattern: /^https:\/\/api\.pedaclic\.sn\/.*/i,
            handler: 'NetworkOnly',
          },

          // 5. Firebase Storage — NE PAS intercepter
          // Même en NetworkOnly, le SW intercepte la requête et peut
          // altérer les headers App Check sur les requêtes cross-origin.
          // Sans règle → le navigateur fait la requête directement,
          // tous les headers (App Check, Range, Auth) sont préservés.

          // 6. Images — Stale While Revalidate
          {
            urlPattern: /\.(?:png|jpg|jpeg|svg|gif|webp)$/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'images-cache',
              expiration: {
                maxEntries: 60,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
            },
          },
        ],
      },

      devOptions: {
        enabled: false,
      },
    }),
  ],

  base: '/',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    host: true,

    // ============================================
    // PROXY DE DÉVELOPPEMENT — API Railway (11/12/2026)
    // ============================================
    // Le backend api.pedaclic.sn n'autorise (CORS) que l'origine
    // https://pedaclic.sn : depuis http://localhost:5173, toutes les
    // requêtes (/api/health, /api/generate, /api/ia/extraire-texte-pdf…)
    // étaient refusées (403, « Load failed »).
    //
    // En local uniquement, .env.development.local fixe
    //   VITE_API_BASE_URL=/pedaclic-api
    // → le navigateur appelle /pedaclic-api/... sur le serveur Vite (même
    //   origine, donc pas de CORS), et Vite relaie vers api.pedaclic.sn.
    //
    // Ce bloc `server` n'existe qu'avec `npm run dev` : le build de
    // production (npm run build / deploy) n'est PAS concerné.
    proxy: {
      '/pedaclic-api': {
        target: 'https://api.pedaclic.sn',
        changeOrigin: true, // en-tête Host = api.pedaclic.sn
        secure: true,       // vérifie le certificat HTTPS du backend
        // Retire le préfixe : /pedaclic-api/api/generate → /api/generate
        rewrite: (p) => p.replace(/^\/pedaclic-api/, ''),
        // Présente l'origine autorisée du site au lieu de localhost:5173
        headers: { origin: 'https://pedaclic.sn' },
        // Génération IA longue : même délai que le front (240 s)
        timeout: 240_000,
        proxyTimeout: 240_000,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    // --- Code splitting pour réduire la taille du bundle ---
    rollupOptions: {
      output: {
        manualChunks: {
          // Séparer React et ses dépendances
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          // Séparer Firebase (lourd) — app-check inclus (Phase 28)
          'vendor-firebase': ['firebase/app', 'firebase/auth', 'firebase/firestore', 'firebase/storage', 'firebase/app-check'],
          // Séparer les icônes Lucide
          'vendor-icons': ['lucide-react'],
        },
      },
    },
  },
});