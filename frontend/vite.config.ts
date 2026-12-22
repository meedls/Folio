import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      injectRegister: false,
      includeManifestIcons: false,
      manifest: {
        id: "/",
        name: "Folio — Английский язык",
        short_name: "Folio",
        description:
          "Читайте рассказы на английском и повторяйте слова по карточкам.",
        lang: "ru",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#fafaf7",
        theme_color: "#185945",
        icons: [
          { src: "/folio-192.png", sizes: "192x192", type: "image/png" },
          { src: "/folio-512.png", sizes: "512x512", type: "image/png" },
          {
            src: "/folio-maskable.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        // Only the app shell. API requests, Swagger and recordings stay on the network.
        globPatterns: [
          "index.html",
          "assets/*.{js,css,woff2}",
          "folio.svg",
          "folio-*.png",
          "apple-touch-icon.png",
        ],
        navigateFallbackAllowlist: [/^\/(?:index\.html)?(?:\?.*)?$/],
        clientsClaim: true,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  server: {
    proxy: {
      "/api": "http://127.0.0.1:8000",
      "/docs": "http://127.0.0.1:8000",
      "/openapi.json": "http://127.0.0.1:8000",
    },
  },
});
