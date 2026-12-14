import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [react(), VitePWA({
    registerType: "autoUpdate",
    includeAssets: ["waink-icon.svg"],
    manifest: {
      name: "WAiNK Vehicle Intelligence", short_name: "WAiNK",
      description: "Real-world vehicle scanner and spotted garage.",
      theme_color: "#1E1528", background_color: "#1E1528",
      display: "standalone", orientation: "portrait",
      start_url: "/", scope: "/",
      icons: [{ src: "/waink-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any maskable" }]
    },
    workbox: { navigateFallback: "/index.html", globPatterns: ["**/*.{js,css,html,svg}"] }
  })]
});