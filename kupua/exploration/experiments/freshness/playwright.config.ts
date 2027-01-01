import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: ["freshness.probe.ts", "tab-return.probe.ts", "expired-links.probe.ts", "detail-publication.probe.ts"],
  outputDir: "../../../test-results/freshness-probe",
  reporter: "list",
  timeout: 30_000,
  use: { ...devices["Desktop Chrome"], viewport: { width: 1400, height: 900 } },
});
