import { defineConfig, devices } from "@playwright/test";

// Runs against an already started frontend (default http://localhost:3100) that talks to a
// Laravel API seeded with LocalDemoSeeder. See e2e/README.md and the CI workflow.
export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3100",
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
});
