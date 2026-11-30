# Binary 2048 conventions

## Stack
- TypeScript (strict), Next.js 15 app router, React 18, Jest with ts-jest (`*.test.ts` beside the source).
- Import alias `@/` maps to the repo root (`@/lib/binary2048/engine`).

## Layout
- `lib/binary2048/` holds the game engine, policies, stores and client helpers.
- `engine.ts`, `browser-engine.ts`, `client-prediction.ts`, `state-identity.ts` and `types.ts` are pure and
  browser-safe. Keep them free of Node APIs (`crypto`, `fs`), Mongo, AWS and `process.env`.
- `app/` is the Next.js app; `app/api/**/route.ts` are server route handlers.
- `free/` is the static, API-free edition. It may import only browser-safe `lib/binary2048` modules.

## Style
- Every source file starts with a one-line `//` comment saying what it does (after `"use client";`).
- Comments: at most two lines; only where the code is not self-explanatory.
- Tests cover the critical workflow only. No edge-case or speculative tests.
- Reuse existing engine functions (`createGame`, `applyMove`, `buildExport`, `runScenario`) instead of
  reimplementing rules.

## Local model pitfalls (seen in past PRs; check your output against these)
- Imports: use only paths that exist (see the code map). If a task lists import lines, copy them exactly.
- A failing test may be wrong. If the implementation matches the spec and the test does not, say so in your notes
  and fix the test (when it is yours to edit); never bend working code to match a bad expectation.
- `as const` only goes on literals (`[...] as const`, `{...} as const`), never on a `.map(...)` or other call.
- `as const` arrays are readonly: type them `readonly T[]` instead of casting.
- Config values declared `as const` are literal types: `let debt = CONFIG.startDebt` is typed `5500`. Annotate: `let debt: number`.
- Literal unions widen inside object literals: `{ ...x, outcome: "down" }` assigned to a `const` becomes `string`.
  Type the variable (`const next: State = ...`) or build it through a typed helper.
- No `any`, in code or tests; type fakes against the real interfaces. Import every symbol you use.
- React lint: no `setState` inside `useEffect`, no reading/writing `ref.current` during render. Do side effects in
  the event handler that causes them. JSX text with `'` needs `&apos;`.
- Text that tests match as one string (headers, summary lines) must be one template literal, not `{a} text {b}`.
- Test fixtures: build them in one step (`const base = make(); const s = { ...base, x: 1 }`), never reference a
  variable inside its own initializer; use real data from the project's data modules.
- No-op checks compare against the exact object passed in (`const input = {...}; expect(f(input)).toBe(input)`).

## Workflow
- Claude writes the PR spec under `.tasks/`, the local model writes code through `local_iterate`, Claude verifies
  `local_review` findings, then PR, CI, squash-merge.
- Update README.md in the same PR when user-facing behavior or commands change.
