import react from "@vitejs/plugin-react";
import browserslist from "browserslist";
import { browserslistToTargets } from "lightningcss";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

// Dev-server settings come from the repo-root .env (or the process env, which wins; docker compose sets it).
const env = loadEnv(process.env.NODE_ENV ?? "development", fileURLToPath(new URL("..", import.meta.url)), "");
const target = env.VITE_PROXY_TARGET;

// Roughly four years of browsers on Windows, macOS, Linux, iOS and Android.
// Safari 15.4 is the floor: it brought dvh units, :focus-visible and dialog.
const BROWSERS = ["chrome >= 100", "edge >= 100", "firefox >= 100", "safari >= 15.4", "ios_saf >= 15.4", "samsung >= 18"];

export default defineConfig({
  plugins: [react()],
  css: {
    // Adds -webkit- prefixes (backdrop-filter, user-select…) and lowers newer syntax for the targets.
    transformer: "lightningcss",
    lightningcss: { targets: browserslistToTargets(browserslist(BROWSERS)) },
  },
  build: {
    target: ["es2021", "chrome100", "edge100", "firefox100", "safari15"],
    cssMinify: "lightningcss",
    chunkSizeWarningLimit: 1200,
  },
  server: {
    port: 5174,
    // Without VITE_PROXY_TARGET the dev server starts but /api calls fail; set it in .env.
    proxy: target ? { "/api": target } : undefined,
  },
  test: { environment: "jsdom", include: ["src/**/*.test.ts"], globals: true },
});
