// Measures load and keypress-to-paint latency for a Binary 2048 page (free edition or hosted app)
import { chromium } from "@playwright/test";
import fs from "node:fs";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    url: { type: "string" },
    label: { type: "string" },
    moves: { type: "string", default: "100" },
    profile: { type: "string", default: "desktop" },
    out: { type: "string" },
  },
});

const url = values.url;
const label = values.label;
const maxMoves = parseInt(values.moves, 10);
const profile = values.profile;
const outFile = values.out;

if (!url || !label) {
  console.error("Usage: node scripts/play-benchmark.mjs --url <url> --label <name> [--moves 100] [--profile desktop|phone] [--out file.json]");
  process.exit(1);
}

const contextOptions =
  profile === "phone"
    ? { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2.625 }
    : { viewport: { width: 1280, height: 900 } };

function round1(v) {
  return Math.round(v * 10) / 10;
}

function percentile(sorted, p) {
  const n = sorted.length;
  if (n === 0) return 0;
  const idx = Math.max(0, Math.ceil(p * n) - 1);
  return sorted[idx];
}

let totalBytes = 0;
let boardReady = false;
const apiDurations = [];
let movePhaseActive = false;

async function main() {
  const browser = await chromium.launch();
  try {
    // binary2048.com serves guests the free app unless this header asks for the original one.
    const context = await browser.newContext({ ...contextOptions, extraHTTPHeaders: { "x-binary2048-full-app": "1" } });

    // Suppress tutorial on every navigation
    await context.addInitScript(() => {
      localStorage.setItem("binary2048.tutorial.v1", JSON.stringify({ version: 1, status: "dismissed" }));
      document.cookie = "binary2048_tutorial_suppress=1; Path=/; SameSite=Lax";
    });

    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);

    // Track loaded bytes until board is ready
    await cdp.send("Network.enable");
    cdp.on("Network.loadingFinished", (params) => {
      if (!boardReady && params.encodedDataLength > 0) totalBytes += params.encodedDataLength;
    });

    // Phone throttling via CDP
    if (profile === "phone") {
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 150,
        downloadThroughput: 1.6e6 / 8,
        uploadThroughput: 750e3 / 8,
      });
    }

    // Track API request durations during move phase
    page.on("requestfinished", (req) => {
      if (!movePhaseActive || !req.url().includes("/api/")) return;
      const t = req.timing();
      if (t && typeof t.responseEnd === "number") apiDurations.push(t.responseEnd);
    });

    // Navigate and wait for board ready
    const t0 = Date.now();
    await page.goto(url, { waitUntil: "domcontentloaded" });

    const boardCell = page.locator('[role="gridcell"][aria-label*="number"], [role="gridcell"][aria-label*="zero"]').first();
    let ready = false;
    const startBtn = page.locator("button", { hasText: /Start New Game/ }).first();
    // Hosted app shows a Start button instead of auto-starting; click it as soon as either appears.
    const first = await Promise.race([
      boardCell.waitFor({ state: "visible", timeout: 20000 }).then(() => "board"),
      startBtn.waitFor({ state: "visible", timeout: 20000 }).then(() => "start")
    ]).catch(() => null);
    if (first === "board") ready = true;

    if (!ready) {
      const btn = first === "start" ? startBtn : page.locator("button", { hasText: /New Game/ }).first();
      await btn.click({ timeout: 5000 });
      try {
        await boardCell.waitFor({ state: "visible", timeout: 20000 });
        ready = true;
      } catch {}
    }

    if (!ready) {
      console.error("ERROR: Board never became ready. No [role=gridcell] with aria-label containing 'number' or 'zero' was found.");
      process.exit(1);
    }

    boardReady = true;
    const loadMs = Date.now() - t0;

    // Move phase: measure keypress-to-paint latency
    movePhaseActive = true;
    const keys = ["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowDown"];
    let measuredMoves = 0;
    let noOps = 0;
    const latencies = [];
    let keyIdx = 0;

    while (measuredMoves < maxMoves) {
      // Handle game-over / win dialog
      const dialog = page.locator('[role="dialog"]', { hasText: /GAME OVER|YOU WIN/ });
      if (await dialog.isVisible().catch(() => false)) {
        await dialog.locator("button", { hasText: /New Game/ }).first().click({ timeout: 5000 });
        await boardCell.waitFor({ state: "visible", timeout: 10000 });
      }

      const key = keys[keyIdx % keys.length];
      keyIdx++;

      // Up to 4 attempts per move slot
      let result = null;
      for (let attempt = 0; attempt < 4 && result === null; attempt++) {
        result = await page.evaluate((k) => {
          return new Promise((resolve) => {
            const grid = document.querySelector('[role="grid"]');
            if (!grid) { resolve(null); return; }
            let done = false;
            const observer = new MutationObserver(() => {
              if (done) return;
              done = true;
              observer.disconnect();
              requestAnimationFrame(() => resolve(performance.now() - start));
            });
            observer.observe(grid, { subtree: true, childList: true, characterData: true, attributes: true });
            const start = performance.now();
            document.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true }));
            setTimeout(() => { if (!done) { done = true; observer.disconnect(); resolve(null); } }, 1500);
          });
        }, key);
      }

      if (result === null) {
        noOps++;
      } else {
        latencies.push(result);
        measuredMoves++;
      }

      // Human-pace gap so effect timers don't overlap next measurement
      await page.waitForTimeout(350);
    }

    movePhaseActive = false;

    // Compute stats
    const sorted = [...latencies].sort((a, b) => a - b);
    const n = sorted.length;
    const p50 = percentile(sorted, 0.50);
    const p95 = percentile(sorted, 0.95);
    const maxVal = n > 0 ? sorted[n - 1] : 0;
    const mean = n > 0 ? latencies.reduce((a, b) => a + b, 0) / n : 0;

    const apiSorted = [...apiDurations].sort((a, b) => a - b);
    const apiP50 = percentile(apiSorted, 0.50);

    const output = {
      label,
      url,
      profile,
      loadMs: round1(loadMs),
      loadKB: round1(totalBytes / 1024),
      moves: measuredMoves,
      inputToPaint: { p50: round1(p50), p95: round1(p95), max: round1(maxVal), mean: round1(mean) },
      apiRequests: apiDurations.length,
      apiP50Ms: round1(apiP50),
      noOps,
    };

    console.log(JSON.stringify(output, null, 2));
    if (outFile) fs.writeFileSync(outFile, JSON.stringify(output, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
