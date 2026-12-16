import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./web/e2e",
  fullyParallel: false,
  // Admin and resource specs share the seeded settings database.
  workers: 1,
  retries: 1,
  timeout: 30000,
  webServer: {
    command: "yarn dev",
    port: 3000,
    reuseExistingServer: false,
    timeout: 30000,
    env: {
      RATE_LIMIT_ENABLED: "false",
    },
  },
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
  },
});
