<!-- cspell:words basePath -->

# Free static edition — feasibility plan

Status: exploration only; no code or infrastructure changes
Created: 2026-11-29
Parent: [Hosting cost reassessment](./binary2048v2.md#hosting-cost-reassessment)

## Idea

Serve a UI-only, API-free Binary 2048 to unauthenticated players from GitHub
Pages. Free players keep their progress in browser storage until they clear it,
and can export and import their saves as JSON files. The Next.js app, its API
routes, Atlas, and AWS workers remain for testing, research, and authenticated
paid players. After the Binary 2048 training datasets are complete, the Mongo
portion (and possibly Amplify) could be shut down or scaled down without
affecting free play.

This plan sizes that idea so it can be compared with the Amplify, Vercel,
Netlify, Lightsail, and VPS options in the parent review. It does not replace
the billing-evidence gate: whether this edition saves money depends on how much
of today's Amplify and Atlas usage comes from guest play.

## What guest play depends on today

Guest play currently runs entirely on the server. `app/page.tsx` calls:

| Call | Purpose | Free edition replacement |
| --- | --- | --- |
| `POST /api/games` | create session, seed, mode, economy policy | `createGame()` from `lib/binary2048/engine.ts` in the browser |
| `POST /api/games/:id/move` | authoritative move | `applyMove()` through `browser-engine.ts` (already used for prediction) |
| `GET /api/games/:id` | resume and conflict recovery | read the local save |
| `POST /api/games/:id/undo` | undo with a per-mode limit | local undo stack; `UNDO_MODES` must move out of `sessions.ts` |
| `GET /api/games/:id/export` | signed export download | `buildExport()` locally; **unsigned** |
| `POST /api/games/import` | server replay validation | `runScenario()` locally to replay, with a final-state hash check |
| `/api/replay/code`, `?hosted=1` | short and hosted replay codes | hosted codes not available; inline codes only if the encoder works without Node `crypto` (verify) |
| `POST /api/sim/run` | replay-code playback | local `runScenario()` |
| `POST /api/marketing/track` | referral and event tracking | drop, or use a static analytics beacon (needs a decision) |

Useful facts:

- The engine (`engine.ts`), seeded RNG, state hash (`state-identity.ts`, FNV-1a,
  no `crypto`), client prediction, compact recovery, and import parsing are pure
  TypeScript. They already run in the browser.
- The server-only pieces are HMAC recovery and replay signatures, auth bridge,
  entitlements, rate limits, the Mongo stores, and worker jobs. The free edition
  needs none of them.
- `app/layout.tsx` reads `authOptions` on the server, and `next.config.mjs` bakes
  auth, admin, and Mongo secrets into `env`. A static build must **not** reuse
  that config.
- `.github/workflows/github-pages.yml` already deploys `gh-pages/`, the intro
  page, to Pages. The free edition can sit next to it, for example at `/play/`.

## Feature scope

| Feature | Free (Pages) | Paid (app) |
| --- | --- | --- |
| Classic, Bitstorm, Numbers-only modes | yes | yes |
| Undo (per-mode limits) | yes, local | yes |
| Tutorial and help | yes | yes |
| Auto-save and resume | browser storage | cloud checkpoints, multi-device |
| Export and import JSON saves | yes (unsigned) | yes (signed) |
| Replay viewer for a loaded file | yes | yes |
| Hosted replay codes and share links | no, or inline codes only | yes |
| Leaderboard, ranked, ghost race, async PvP | no; links to the paid app | yes |
| Store, cosmetics, entitlements | no; base theme only | yes |
| Scenario builder | optional later (local drafts only) | yes |
| Bot APIs, tournaments, training | no | yes |
| Contribution to research data | none unless an opt-in upload is added | yes |

## Local persistence design

- Namespace the keys (for example `b2048.free.v1.*`): the active game, settings,
  tutorial state, best scores, and a capped list of recent finished games.
- Each save is a versioned envelope: `{ schema, engineVersion, rulesetId,
  savedAt, export: GameExport }`. Reuse the `GameExport` shape so a free save
  imports into the paid app with no conversion.
- Write after each move, using the compact recovery format and debouncing like
  `resume-write-queue.ts`, and flush on `pagehide` and `visibilitychange`.
- Handle full storage (`QuotaExceededError`) by pruning old history first. If a
  write still fails, show a non-blocking banner suggesting an export.
- Call `navigator.storage.persist()` where supported, and tell players clearly
  that clearing site data deletes saves.
- Validate imports with `toGameImportPayload` and a local `runScenario()` replay.
  Reject a save whose replayed state does not match its recorded final state.
  Flag unknown or newer schema versions instead of silently migrating them.
- Moving saves to the paid app: the paid app imports free saves as **unranked
  practice**, the same policy used for scenario practice launches, because a
  free save has no server signature.

## Build approaches compared

### A. Second Next.js build target with `output: "export"`

Use one codebase with a build flag that turns on static export, a `basePath` of
`/Binary-2048`, and no API routes.

- Pros: one UI, so the free and paid editions never drift apart.
- Cons: route handlers under `app/api`, server-side auth in `layout.tsx`, and
  the secret-baking `next.config.mjs` all fight static export. The usual ways
  around this (renaming files with `pageExtensions`, conditional layouts) are
  brittle. `page.tsx` is about 3,000 lines with `fetch` calls throughout, so the
  flag would spread `if (free)` branches across it. The biggest danger is a
  configuration mistake that puts secrets into a public bundle.
- Effort: M–L, with high ongoing maintenance.

### B. A separate small static app that shares `lib/binary2048` (recommended)

Build a Vite and React app (or a Next export app with its own minimal config)
under, for example, `free/`. It imports only the pure engine and client modules,
plus board and overlay components extracted from `app/page.tsx`.

- Pros: a hard boundary, so no server modules, secrets, or `fetch('/api')` can
  get in. A lint import-boundary rule and a CI check that scans the bundle for
  secret names enforce it. The bundle is small, base paths are simple, and the
  app suits Pages and a later PWA.
- Cons: someone has to extract shared board components from `page.tsx`, which
  also pays down debt in the paid app. Otherwise the free shell duplicates some
  UI and can drift.
- Effort: M.

### C. Local-only guest mode inside the existing app, still on Amplify

Keep the current host and run guest games through a local controller instead of
`/api/games`.

- Pros: smallest change and no second deployment. It cuts Mongo session writes
  and Lambda move invocations for guests.
- Cons: Amplify still serves every page load through SSR and WAF, so it does not
  remove the hosting bill or enable an Amplify shutdown.
- Effort: S–M. This is a good **first step** because the local game controller
  it requires is the same core B needs.

**Recommendation:** build the shared local game controller first (it is the core
of option C), run it in the existing app behind a flag to prove parity, then ship
it in the static shell (option B). Reject A unless a short spike shows static
export works without file-renaming tricks or secret-leak risk.

## GitHub Pages constraints

Recheck all of these against the official GitHub documentation when deciding,
following the parent plan's evidence rule:

- Static files only, with no custom response headers. Any CSP has to be set with
  a `<meta>` tag.
- Published size, monthly bandwidth, and builds per hour all have soft limits.
  Record the current figures.
- Terms: Pages is not meant to run a commercial business or SaaS. Confirm that a
  free game linking to a paid edition is acceptable. If it is not, use the same
  static build on Cloudflare Pages or Netlify's free static tier.
- A project site lives at `/<repo>/`, so the base path has to be configured. A
  custom domain (for example `play.binary2048.com`) avoids that and keeps the
  brand.
- The repo is already public and Apache-2.0, so publishing the client adds no
  new exposure. The engine source is already visible.

## Effect on the paid edition and on shutdown plans

- Free scores never reach a leaderboard. The paid app stays server-authoritative
  for ranked play, as it does today.
- **Research data:** once guests stop creating server runs, the guest-run
  contribution to training datasets stops. Before switching guest traffic,
  decide whether that is acceptable or whether free players get an opt-in "submit
  this run" upload. That upload would need some API, though it could be a single
  cheap endpoint.
- **Shutting down Mongo:** paid players still need sessions, inventory,
  entitlements, and leaderboard storage, so the free edition does not by itself
  allow a full Mongo shutdown. It does let the paid tier be sized for paying
  users only. Choosing a replacement store for the paid tier is a separate
  decision.
- **Amplify:** if the paid tier is small, the parent review's Lightsail or VPS
  options become cheaper to compare. Free play no longer counts toward web
  runtime cost.

## Phases and exit criteria

**F0. Decision gate.** Using 30 days of billing data and request logs, measure
what share of Amplify requests and Atlas operations comes from guest play.
Proceed only if moving guests off the server changes the total cost
meaningfully.

**F1. Local game controller.** Extract a pure `local-game-session` module for
create, move, undo (with `UNDO_MODES` moved out of `sessions.ts`), export,
import, and resume. Add tests proving it produces the same states, scores, and
exports as the server sessions for fixed seeds across all three modes.

**F2. Local persistence.** Add a versioned save envelope, debounced writes, quota
handling, `persist()`, and JSON import and export. Check that the paid app
accepts free saves as unranked practice.

**F3. Static shell.** Extract shared board and overlay components and build the
`free/` app. Add a Pages workflow that builds it next to the intro page, an
import-boundary lint rule, and a CI check that fails if any `BINARY2048_*`,
`AUTH_*`, or Mongo value appears in the bundle.

**F4. Acceptance.** Run Playwright against the built static site covering:
offline play after first load, resume after reload, export and import round
trips, quota pressure, Pixel Chrome and desktop, reduced motion, screen reader,
and tutorial. Measure bundle size and first paint against the Phase 0 baseline.

**F5. Traffic switch.** Point the guest "Play" action on the intro page and
`binary2048.com` at the free edition, and keep sign-in for the paid app. Run for
30 days and measure the change in Amplify and Atlas cost against the F0 numbers.

**Optional F6.** Add a service worker or PWA for installable offline play, and
let the scenario builder keep drafts locally.

## Delivery workflow: local LLM

Implementation uses the local-llm-kit workflow. Each PR goes through `ship-pr`:
spec, tests written first, a `local_iterate` fix loop, a verified
`local_review`, then PR, CI, and squash-merge.

**Prerequisite:** the repo has no `.claude/local-llm.json` yet. Run the
`setup-project` skill first. It checks Ollama, uv, and `llm`, then writes the
config for the TypeScript, Next.js, and Jest stack, the conventions file, and
gitignore entries. That setup is its own small PR, separate from feature work.

Work is split by how well each slice suits the local model. Pure modules with
tight specs and fixed-seed parity tests go to the local model. Large refactors
of the ~3,000-line `app/page.tsx`, CI and deploy wiring, and browser acceptance
stay Claude-led.

| PR | Phase | Slice | Lead |
| --- | --- | --- | --- |
| 0 | — | `setup-project`: local LLM config and conventions | Claude |
| 1 | F1 | Move `UNDO_MODES` and undo policy out of `sessions.ts` into a pure module | local |
| 2 | F1 | `local-game-session` controller (create, move, undo, export, resume) with fixed-seed parity tests against `sessions.ts` for all three modes | local |
| 3 | F2 | Save envelope, schema versioning, debounced writes, quota pruning | local |
| 4 | F2 | Local import validation via `runScenario()` and a final-state hash check | local |
| 5 | F1/C | Flagged local-only guest mode wired into `app/page.tsx` | Claude |
| 6+ | F3 | Extract board and overlay components from `app/page.tsx`, in several small PRs | Claude, with local help on tests |
| 7 | F3 | `free/` static shell that imports only shared modules | local, Claude review |
| 8 | F3 | Pages workflow, import-boundary lint rule, CI check for secrets in the bundle | Claude |
| 9 | F4 | Playwright acceptance suite against the static build | Claude |

F0 (billing evidence) is analysis, not code, and stays outside this workflow.
Run it before PR 5, because PRs 1–4 are useful refactors either way, while
PR 5 onward commits to the free-edition direction.

## Open questions

1. Is a small number of shareable replay codes needed in the free edition, or is
   file export enough?
2. Should free players get opt-in run submission for research data?
3. Free-edition analytics: none, or a privacy-respecting static beacon?
4. Should the domain be a Pages custom domain or the default `github.io` path?
5. Do cosmetic themes stay out of the free edition entirely, or does it ship one
   free theme as an upgrade preview?
