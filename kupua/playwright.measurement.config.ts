import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e/measurement",
  outputDir: "./test-results/measurement",
  retries: 0,
  workers: 1,
  reporter: "list",
  timeout: 120_000,
  use: {
    ...devices["Desktop Chrome"],
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
    trace: "retain-on-failure",
  },
});