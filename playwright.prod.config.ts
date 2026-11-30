import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/prod",
  timeout: 60_000,
  retries: 1,
  use: {
    baseURL: process.env.PROD_BASE ?? "https://www.binary2048.com",
    headless: true,
    // Guests get the free app at /; these suites test the original app.
    extraHTTPHeaders: { "x-binary2048-full-app": "1" }
  },
  reporter: [["list"]]
});
