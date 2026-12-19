# Call the Line

*You think it's easy being a line judge?*

A tennis line-judge reflex game. You sit at the end of the sideline at real eye height, the ball comes at you in true perspective, and you call it In or Out after the bounce. Three overrules from the electronic review and the cameras take your chair. Five tournaments, from a clay club open to the Lawn Classic final on grass, the last of the Majors.

## How it's built

One HTML page, no framework, no backend. Canvas 2D with a pinhole-camera projection of a real-size court (ball 6.7 cm, sideline 5 cm, eye height 1.1 m).

```
src/game.html        the game (page body only; also what gets published as a Claude artifact)
src/brand/           final brand files: icon.svg (favicon), logo.svg (header lockup), wordmark.svg,
                     og.png/og.svg (link preview), PNG app icons, Anton font licence
scripts/build.mjs    wraps it into a complete document, adds icon and Open Graph tags, copies both SVGs
www/index.html       built output, deployed to GitHub Pages and packaged by Capacitor
capacitor.config.json
.github/workflows/pages.yml
```

## Run locally

```
npm run dev          # builds www/ and serves it on http://localhost:3000
```

Or just open `www/index.html` after `npm run build`.

## Check

```
npm run check        # game geometry/daily-seed check, the leaderboard Worker check, then the layout check in headless Chromium
npm run check:layout # just the layout check (needs: npx playwright install chromium)
```

`scripts/check.mjs` loads the script from `src/game.html` in Node with a stubbed page and canvas and a seeded `Math.random`, then generates 300 balls for every seat view, tournament, match type and condition with the game's own `newBall()`. The game has four seats (left and right sideline, baseline, service line); the baseline and service-line seats each take one of two views (either end), so the geometry is checked on all six views. It fails if in/out doesn't match the sign of the margin, if the bounce mark traced against the judged line disagrees with the call or the reported margin, if a landing spot or the judged line is off screen, or if the daily challenge gives different balls or a different seat for the same date. It also checks seat assignment, the ghost replay and practice mode, and compares the 2026-10-01 daily (level, seat, match type, condition, first 5 balls) with a frozen fixture, so any change to daily generation fails until the fixture is deliberately regenerated. Run it after changing seats, cameras, `TIERS` or the ball code. It needs the game script to stay one `(function(){ ... })();` block, since that is where it hooks in.

`scripts/check-layout.mjs` builds `www/`, opens it in headless Chromium at 800×450, 1280×720 and 1920×1080 (the CrazyGames iframe sizes, DPR 1) and plays through the screens a player meets: the first visit's tournament card, a ball in play, the review, promotion, game over, Rules, Stats, the menu, the practice card and the daily intro. On each it fails if the page scrolls, the card scrolls, or a visible element lies outside the viewport.

`scripts/check-worker.mjs` runs the leaderboard Worker's request handler against an in-memory KV: one score per player per day, the validation rules, name cleaning, ordering and rank, the rate limit and CORS. `scripts/check.mjs` also plays the game's own scoring to confirm the Worker's score bounds match it.

## Badminton prototype

Open the game with `?sport=badminton` for a practice-only badminton prototype: a back boundary or doubles sideline chair at random, four shots (clear, smash, drive, flick serve) or a mix, a ¼-speed replay and a close-up of the cork's contact patch after every call. It has no tiers, daily, leaderboard, ads or saved stats, and without the parameter none of it runs. It lives in one block near the end of the script in `src/game.html` (`const badminton`), with its own court, drag flight and hall; `SHOTS` there holds the contact heights, launch speeds and landing zones. The judge's view follows the shuttle and is exactly the fixed view along the line from first contact.

`scripts/check-badminton.mjs` (part of `npm run check`) makes 400 shuttles per chair and shot, re-flies each with its own integrator to confirm it clears the net between the posts and lands where intended, tests the verdict against the cork patch, checks the shuttle stays in the picture, and prints landing speed and descent angle ranges.

## Daily leaderboard

The daily has an optional public leaderboard, served by a Cloudflare Worker in `worker/` with one KV namespace. The game talks to it at `API_BASE` (top of the script in `src/game.html`, default `https://api.calltheline.site`) and stays fully playable when it can't be reached: every request times out after 6 s and falls back to a message.

```
POST /daily/score   {day, id, name, score, correct, avgMs}  ->  {accepted, rank, total, top}   (top: today's top 10)
GET  /daily/top?day=YYYY-MM-DD                              ->  {day, total, top}               (top 50)
GET  /daily/rank?day=YYYY-MM-DD&id=...                      ->  {day, rank, total, topScore}  (cached 5 min)
GET  /weekly/top?day=YYYY-MM-DD[&id=...]                    ->  {day, from, players, top, me} (rolling 7 days, cached 5 min)
```

Browsers may call it only from the origins in `ALLOWED_ORIGIN` in `worker/wrangler.toml` (a comma-separated list; the Worker echoes back the matching origin and sends no CORS headers to any other). Add an origin there and redeploy if the game is served from somewhere new.

Rules: one score per player id per day (later submissions are ignored and the first stands); the score must be possible for that many correct calls out of 20 (between 100 per correct call and the full-speed, unbroken-streak maximum, 9,400 for 20); the day must be yesterday, today or tomorrow in UTC, to cover every timezone; names are cut to 16 characters with control and invisible characters removed; 30 requests per minute per IP, counted by Cloudflare's rate limiting binding (`[[ratelimits]]` in `wrangler.toml`), or per Worker isolate in memory if the binding is unavailable. Ties go to the faster average call, then the earlier submission.

Deploy (needs a Cloudflare account; commands are for Wrangler 4, run from the repository root):

```
cd worker
npx wrangler login
npx wrangler kv namespace create LEADERBOARD   # copy the printed id into wrangler.toml, replacing REPLACE_WITH_KV_NAMESPACE_ID
npx wrangler deploy
```

`wrangler.toml` routes the Worker to `api.calltheline.site` as a custom domain, which needs the `calltheline.site` zone in the same Cloudflare account. Without it, delete the `routes` block, deploy, and set `API_BASE` in `src/game.html` to the `*.workers.dev` URL that `wrangler deploy` prints. `npx wrangler tail` streams the Worker's logs. To remove one score: `npx wrangler kv key delete "s:YYYY-MM-DD:<player id>" --binding LEADERBOARD --remote`.

What it stores: per score, the player's random id (made on their device), the display name they chose, the score, correct calls, average call time and submission time. The rate limiter counts by a hash of the IP for a minute and never writes to KV; raw IPs are not stored. Players who choose "Play without" never send anything.

KV usage: the only write is one per accepted score (a repeat submission writes nothing). Each day's sorted board is kept in the Cache API for 30 s, so `/daily/top` and `/daily/rank` list KV only on a cache miss, and a new score updates the cached board where it was sent. The Cache API is per Cloudflare location, so other locations see a new score within 30 s, and it does nothing on `*.workers.dev`, only on the custom domain. `npm run check` counts KV operations against an in-memory KV and fails if that changes. Limits worth knowing: the rate limit is approximate (counted per location), and the bounds stop impossible scores but not a determined cheat sending plausible ones.

## Deploy the web version

Push to `main`. The workflow builds `www/` and deploys it to GitHub Pages at https://kwy8.github.io/call-the-line/. First time only: in the repo settings, under Pages, set the source to "GitHub Actions".

## iOS and Android

The apps wrap the same `www/` folder with [Capacitor](https://capacitorjs.com).

```
npm install
npm run cap:add      # once: creates ios/ and android/ (needs Xcode on a Mac, Android Studio)
npm run cap:ios      # build, sync, open in Xcode
npm run cap:android  # build, sync, open in Android Studio
```

Every change to `src/game.html` goes to all three targets: the web on the next push, the apps on the next `cap:sync` and store build.

## Ads

The game has one ad interface (`Ads` in `src/game.html`) with a provider per platform:

| Where | Provider | Rewarded ("one more overrule") | Interstitial (between tournaments) |
|---|---|---|---|
| iOS / Android apps | AdMob via `@capacitor-community/admob` | yes | yes |
| CrazyGames | CrazyGames HTML5 SDK v3, loaded by the game when it runs on a `crazygames.com` host | yes | yes (midgame) |
| Your own site / the artifact | none, ads are skipped | – | – |
| Testing | open the page with `#adsim` | simulated | simulated |

The AdMob unit IDs in `src/game.html` are Google's public **test** units. Before release, create an AdMob account, add both apps, create a rewarded and an interstitial unit per platform, and paste the IDs into `UNITS`. Add your AdMob app IDs to `Info.plist` (`GADApplicationIdentifier`) and `AndroidManifest.xml` (`com.google.android.gms.ads.APPLICATION_ID`) as the plugin's README describes. EU consent is requested through Google's UMP at first ad; keep a privacy policy URL ready for both stores.

### CrazyGames build

`npm run build:crazygames` builds `www/` and zips it to `dist/call-the-line-crazygames.zip` with `index.html` at the root; upload that zip. On a `crazygames.com` host (`PORTAL` in `src/game.html`) the game loads the SDK, reports `gameplayStart` when a ball is served and `gameplayStop` when a run or daily ends, on Menu and during an ad, calls `happytime` on promotion, champion and a new badge, and hides the Copy score/result buttons and the footer links. On a portal, as on anyone's first visit, the game opens on the first tournament's card, one click from play; returning players on the site get the menu. In landscape (the iframe, desktop) the court fills the height above a 56 px In/Out strip, at most 16:9 wide, with the HUD and buttons over its top corners; phones in portrait keep the column layout. The Worker's `ALLOWED_ORIGIN` includes `https://www.crazygames.com` and `https://*.game-files.crazygames.com` (the game frame) so the daily leaderboard works there.

## Tuning

Difficulty lives in the `TIERS` table at the top of the script in `src/game.html`: landing distance, speed range, minimum margin from the line, and the call window per tournament.
