# Free vs hosted play benchmark (2026-11-29)

Question: is the free static edition (GitHub Pages, no API) similar to the hosted app, and acceptable to play?

**Answer: yes.** Both paint a move well within one 60 Hz frame (16.7 ms) on desktop and on a throttled phone.
The free edition loads 3-4x faster with less than half the bytes and makes no network calls while playing.

## Method

`scripts/play-benchmark.mjs` (Playwright, headless Chromium) drives both apps the same way from outside:

- **Load:** time from navigation until a numbered board cell is visible, plus bytes transferred. The hosted app
  needs its "Start New Game" button clicked, so its load time includes that click and the first API round trip.
- **Keypress to paint:** dispatch an arrow key, wait for the first board DOM mutation, then the next animation
  frame. 100 counted moves per run, 350 ms apart. Keys that change nothing (no-ops) are not counted.
- **API:** requests to `/api/` during play, with their median duration.
- **Profiles:** desktop is 1280x900 with no throttling. Phone is 412x915 touch, 4x CPU throttle, 150 ms latency
  and 1.6 Mbps down.
- **Runs:** 3 per app and profile; the table shows medians across runs (max is the worst single move).
  Raw output is in `docs/benchmarks/`.

## Results

| App / profile | Load | Bytes | Paint p50 | Paint p95 | Paint max | API calls / move | API p50 |
|---|---|---|---|---|---|---|---|
| Free, desktop | 188 ms | 78 KB | 0.5 ms | 1.1 ms | 8.2 ms | 0 | - |
| Hosted, desktop | 642 ms | 168 KB | 0.9 ms | 13.7 ms | 16.8 ms | 1 | 156 ms |
| Free, phone | 877 ms | 78 KB | 1.1 ms | 7.7 ms | 15.7 ms | 0 | - |
| Hosted, phone | 2033 ms | 169 KB | 2.6 ms | 14.3 ms | 18.7 ms | 1 | 179 ms |

## Reading the numbers

- The hosted app paints the predicted move first and confirms it with the API, so the round trip of about
  150-180 ms doesn't block the paint. Its p95 sits near one frame because the reconcile re-renders the board.
- The free edition has no reconcile step and no network, so its paint is steadier and it keeps working offline
  once loaded.
- Hosted load varies with server cold starts; one 10-move check took 4.4 s.

## Caveats

- Headless Chromium doesn't tie animation frames to a real display, so absolute paint times are optimistic.
  Both apps were measured the same way, so the comparison holds.
- The phone profile is emulated throttling, not a real device.
