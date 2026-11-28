import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 45_000,
  use: {
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:5174",
    launchOptions: {
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    },
  },
});
