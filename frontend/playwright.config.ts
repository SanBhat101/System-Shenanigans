import { defineConfig } from "@playwright/test";

// E2E_BASE_URL comes from the repo-root .env unless it's already set in the shell.
try {
  process.loadEnvFile(new URL("../.env", import.meta.url));
} catch {
  /* no .env: rely on the shell */
}
if (!process.env.E2E_BASE_URL) throw new Error("Set E2E_BASE_URL (see .env.example)");

export default defineConfig({
  testDir: "e2e",
  timeout: 45_000,
  use: {
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    baseURL: process.env.E2E_BASE_URL,
    launchOptions: {
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    },
  },
});
