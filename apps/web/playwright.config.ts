import { defineConfig, devices } from "@playwright/test";

// Starts the API (in-memory storage, straight-line distances) and the web app, then runs the browser tests.
export default defineConfig({
  testDir: "e2e",
  use: { baseURL: "http://localhost:5173", trace: "on-first-retry" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "npm run dev",
    cwd: "../..",
    url: "http://localhost:5173",
    reuseExistingServer: !process.env.CI,
    // Empty PayHere values keep Online payment simulated, even if a local .env has sandbox keys.
    env: { ROUTING: "estimate", DATABASE_URL: "", PAYHERE_MERCHANT_ID: "", PAYHERE_MERCHANT_SECRET: "", PUBLIC_API_URL: "" },
    timeout: 120_000,
  },
});
