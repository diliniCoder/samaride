import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Playwright runs the e2e specs, not Vitest.
  test: { exclude: [...configDefaults.exclude, "e2e/**"] },
  server: {
    port: 5173,
    // In development, send /api calls to the API server.
    proxy: { "/api": "http://localhost:4000" },
  },
});
