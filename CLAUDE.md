# Call the Line

## What this is

A tennis line-judge reflex game: you sit at the end of the line at eye height, the ball comes at you in true perspective, and you call it in or out before Eagle-Eye overrules you. It is one HTML page with Canvas 2D and no framework, built for the web, CrazyGames and Capacitor (iOS and Android), plus a small Cloudflare Worker for the daily leaderboard.

## Commands

- Dev: `npm run dev` (builds `www/` and serves it on http://localhost:3000)
- Build: `npm run build` (writes `www/`)
- Check: `npm run check` (game, Worker, then layout; the layout check needs `npx playwright install chromium` once)
- CrazyGames zip: `npm run build:crazygames` (writes `dist/call-the-line-crazygames.zip`)
- Site deploy: push to `main`; Cloudflare Workers Builds serves it at https://calltheline.site
- Worker deploy: `cd worker && npx wrangler deploy` (needs `npx wrangler login` first)

## Layout

- `src/game.html`: the whole game (markup, styles and script); `SPORT` and `TIERS` near the top of the script hold the court data and difficulty
- `src/brand/`: logo, icons, link-preview image, Anton font licence, and the sprite sheets `players.png` (frames in `players.json`) and `hands.png`
- `src/privacy.html`: privacy and Impressum page, copied unchanged into `www/`
- `scripts/build.mjs`: wraps `src/game.html` in a full document with meta tags; writes `www/`, including the web app manifest
- `scripts/check.mjs`: ball geometry, seats, scoring and the frozen daily (`DAILY_FIXTURE`)
- `scripts/check-worker.mjs`: the Worker against an in-memory KV
- `scripts/check-layout.mjs`: plays through the screens in headless Chromium at 390×844, 800×450, 1280×720 and 1920×1080; also checks that the pill names the painted court
- `scripts/preview-video.mjs`: records the CrazyGames preview videos (needs ffmpeg)
- `scripts/serve-www.mjs`: local server shared by the Playwright scripts
- `worker/src/index.js`, `worker/wrangler.toml`: the leaderboard API at api.calltheline.site and its config
- `capacitor.config.json`: iOS and Android wrapper config
- `www/`, `dist/`, `ios/`, `android/`: generated and git-ignored; do not edit `www/` or `dist/` by hand
- `README.md`: details on the checks, leaderboard, ads and deployment

## Rules
1. Pull main before starting. Do only what the prompt asks. If you do anything beyond it, list it under "Changes you didn't ask for" in your report.
2. Keep it simple. No new dependencies, frameworks or abstractions unless the prompt asks for them. The game stays in src/game.html.
3. The interface uses a light theme. No handwritten or script fonts. Brand colours: navy #1F3A5F, ball #D6E23A, seam #A9B520, page #F3F5F0.
4. Never draw or redraw artwork (logo, players, hands, icons) from a description. Use the files supplied in src/brand/ exactly. If a file the prompt names is missing, stop and ask.
5. The daily challenge must not change by accident. If DAILY_FIXTURE fails, stop, unless the prompt says the change is deliberate. Then regenerate it and say so in the commit message.
6. No real federation, tournament, brand or player names and no real quotes anywhere in the game. The review system is called Eagle-Eye.
7. This repository is public. No secrets, and nothing from any private project except data files the prompt names as approved.
8. `npm run check` must pass before every commit. Add a check for new behaviour where it is cheap, and show that the new check can fail.
9. Commit with a clear message. Push when the prompt says push. If the Worker changed, deploy it before pushing game changes that depend on it.
10. Check layouts at 390×844 portrait and at 800×450 and 1280×720 landscape. Nothing may scroll during play.
11. Do not rewrite the text of src/privacy.html unless the prompt asks.
12. Report what changed, what differs from the prompt, what you tested and how, and what you could not verify. Put screenshots in ~/Desktop/ctl-shots/ and print the path.
