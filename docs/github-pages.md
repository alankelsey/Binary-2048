# GitHub Pages Setup

This repo publishes a static Pages site: the intro page from `gh-pages/` at `/`, and the free, API-free game
(`free/`, built with `npm run free:build`) at `/play/`. The intro page links to both the free game and the live app
(`https://binary2048.com`).

## Enable once in GitHub

1. Open repo `Settings -> Pages`.
2. Under `Build and deployment`, set `Source` to `GitHub Actions`.
3. Save.

## Deploy flow

- Workflow: `.github/workflows/github-pages.yml`
- Triggered on:
  - pushes to `main` that change `gh-pages/**`, `free/**`, `lib/binary2048/**`, the shared board/overlay
    components, `app/globals.css`, or the lockfile
  - manual `workflow_dispatch`
- Builds `free/`, copies `gh-pages/` to `/` and `dist/free` to `/play/`, then runs
  `scripts/check-free-bundle.sh` (fails on secret names, Mongo URIs, or `/api/` calls) before deploying.

## Page content

- Entry file: `gh-pages/index.html`
- UX behavior:
  - shows branded landing page
  - runs a short non-playable animated board demo (JS loop)
  - `Play Free` CTA to `./play/` and `Open Full App` CTA to production app

## Notes

- This avoids iframe policy issues (`X-Frame-Options`, `CSP frame-ancestors`) by design.
- Keep this page lightweight and static so it remains reliable even when app/API incidents occur.
