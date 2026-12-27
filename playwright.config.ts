import { defineConfig, devices } from "@playwright/test";

const pnpmCmd = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const baseURL = "http://127.0.0.1:4321";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL,
    trace: "on-first-retry",
    serviceWorkers: "allow",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `${pnpmCmd} --filter @64places/web preview --host 127.0.0.1 --port 4321`,
    url: `${baseURL}/en/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    ...(process.env.DATABASE_URL
      ? {}
      : {
          env: {
            ...process.env,
            PLAYWRIGHT_TEST_STORE: "1",
            SESSION_SECRET:
              process.env.SESSION_SECRET || "playwright-e2e-local-secret-32-chars-min",
          },
        }),
  },
});
