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
    // Every browser test calls the API from the same address, so the 60-a-minute limit is raised here.
    env: { ROUTING: "estimate", DATABASE_URL: "", RATE_LIMIT_PER_MINUTE: "1000" },
    timeout: 120_000,
  },
});
