import { defineConfig, devices } from "@playwright/test";

// The pages against the dev relay and tiffin's fake Dabao (scripts/relay.ts)
export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  workers: 1,
  use: { baseURL: "http://localhost:5199", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] }, dependencies: ["desktop"] },
  ],
  webServer: {
    command: "rm -rf .dev-state && npx vite --configLoader bundle --port 5199 --strictPort",
    url: "http://localhost:5199",
    reuseExistingServer: false,
    // board: e2e/ethpq.spec.ts on a real Dabao
    env: { TIFFIN_RELAY: process.env.TIFFIN_RELAY ?? "fake" },
  },
});
