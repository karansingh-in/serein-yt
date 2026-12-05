# Status

Update at the end of every session. Loaded automatically each session.

## Current phase
Phases 1–4C built. Daily 40-minute window, Home Screen shortcut, speed, pins and the
study-only gate added (2026-11-30).

## Done
- **Phase 1 — shell and look.** Vite + vanilla TS, one stylesheet with the SPEC §5.1 tokens,
  self-hosted Geist, pre-paint theme script, History API router (`/`, `/watch/:id`,
  `/search`, `/settings`), all four screens from fixtures, loading skeletons, empty, error,
  offline and opened-video states.
- **Phase 2 — live data.** One server function (`api/videos.ts`) for both endpoints, filters
  in `api/filters.ts` (duration parse, whole-word include/exclude, round-robin, dedupe),
  CDN caching, `localStorage` first paint, client-side refresh cooldown, scoped web search,
  fixtures as the no-key fallback.
- **Phase 3 — install and ship.** Manifest, 192/512/maskable icons, apple-touch icon, apple
  meta tags, `vercel.json` (SPA rewrite, CSP, referrer policy, nosniff, permissions policy,
  asset caching), `docs/SETUP.md`.
- Checks: `npm run typecheck` clean, `npm test` 20/20, `npm run lint:design` passes
  (all contrast pairs, no banned patterns), `npm run smoke` passes, `npm run shots` wrote
  24 screenshots to `docs/screens/`.
- Build: JS 5.83 kB gzip, CSS 2.94 kB gzip, Latin Geist 29.4 kB — inside budget.
- Built app served with the real `vercel.json` headers: no CSP violations on `/`,
  `/watch/:id`, `/search`, `/settings`.

## First live run (real key, 2026-11-20)

Verified against the real data API through the local function:

- 18 items per topic, `"source":"api"`, about 600–700 ms cold and cached afterwards.
- `Cache-Control: public, s-maxage=21600, stale-while-revalidate=86400` on reads,
  `no-store` on `refresh=1`.
- Scoped search (`?topic=…&q=…`) returns 18 filtered results.
- Filters hold on real data: no Shorts, nothing under 3 minutes, nothing unembeddable.

Three bugs found and fixed by the live run:

- **Wrong API paths.** The handler called `/youtube/v3/search.list`, which 404s. Now
  `/search` and `/videos`, with a test that pins the paths.
- **HTML entities in titles.** `Gil Strang&#39;s Final Lecture` was shown raw. Added
  `decodeEntities()` and a test.
- **Descriptions were always the truncated search snippet**, so the "More" control could
  never appear. `videos.list` now asks for `snippet` too and the full description is used.
  Also fixed "36 months ago" → "3 years ago".

Content quality is the one thing left that code cannot fix; see `docs/PROPOSALS.md`.
Screenshots stay on fixtures on purpose (`scripts/harness.mjs` sets `YT_KEY=''`), so
`npm run shots` never spends quota.

## Topics changed to study channels (2026-11-20)

Owner decision: the app is now NEET/JEE study material only.

- Tabs, in order: **All, Physics, Organic Chemistry, Physical Chemistry, Inorganic
  Chemistry, Zoology, Botany**. Linear algebra and statistics are gone.
- A hard channel allowlist lives in `config/app.json` → `channels`:
  Physics Wallah, PW, PW NEET, Unacademy, Competition Wallah. Anything else is dropped
  before the details call, so a wrong channel never reaches the page.
- `include` now matches the **title only**, not the channel name. Otherwise every video
  from "Physics Wallah" would have counted as a physics video.
- Queries are `neet <subject> one shot`; plain `"physics lecture"` returned 1 usable video
  out of 50, the one-shot wording returns 12–24.

Live yields per topic, all from allowed channels: physics 18, organic chemistry 14,
physical chemistry 18, inorganic chemistry 16, zoology 18, botany 18.

Two UI issues found and fixed while checking:

- Seven tabs overflow on a phone; the active tab is now scrolled into view on render
  (it was off-screen entirely on a 390 px screen).
- `npm run smoke` failed once because `scripts/harness.mjs` left the preview server alive
  after each run (killing the shell, not the tree). It now kills the tree on Windows.

`docs/screens/live/topics-*.png` are the real feed; `docs/screens/` stays on fixtures.

## Deployed, and the 500 it threw (2026-11-20)

Live at `serein-yt.vercel.app`. The first deploy showed "Couldn't load your topics" on every
page, because `/api/videos` returned 500 `FUNCTION_INVOCATION_FAILED` for **every** request,
including one that should have answered 400 without touching the network. That means the
module crashed while loading, not while running.

Cause: `package.json` has `"type": "module"`, so Vercel runs the function as ESM, and the
handler imported two JSON files and one extensionless module:

- `import appConfig from '../config/app.json'` → ESM needs `with { type: 'json' }`
- `import { … } from './filters'` → ESM needs the `.js` extension

Reproduced exactly by transpiling the handler to ESM and importing it in plain Node:
`ERR_IMPORT_ATTRIBUTE_MISSING`, then `ERR_MODULE_NOT_FOUND`. Local `vite preview` never
showed it because Vite bundles the imports away.

Fixed by adding the import attributes and the `.js` specifier, and by moving the two test
files out of `api/` (Vercel would otherwise deploy them as public functions). Verified the
same way: the handler now imports and answers in plain Node ESM.

**Quota is the other failure mode.** `search.list` costs 100 units, so the free tier allows
about 100 searches a day; a full home load is six searches. Testing today ran it dry, and a
dried-up key answers `429`, which the handler turns into a per-topic 502. That is not fatal:
topics that loaded still render, with "Couldn't refresh. Showing what was saved at …".
Quota resets at midnight Pacific.

## Search found nothing (2026-11-20)

Symptom: type anything on the search page and get "Nothing found in your topics" even
though the home feed has videos.

Cause: the search screen only read `state.store` and never loaded anything. On a cold
visit — a deep link, a reload after the cache was cleared, or typing before the home
feed finished — the store was empty or partial, so local search had nothing to look in.
The smoke test missed it because it visited the home page first and waited for
`networkidle`, which filled every topic.

Fixed by making the search screen load the missing topics itself (the same `loadTopic`
path as home) and repaint, plus a real loading state: "Searching your topics…" while it
works, instead of claiming there is nothing. The query also keeps the selected topic when
you refine it from the search page.

Also: an exhausted quota now answers `503 {"error":"quota_exceeded"}` instead of a
generic 502, and the client says "The daily search quota is used up. It resets at
midnight Pacific." rather than blaming the connection. Test pins the 503.

Regression cover: `npm run smoke` now opens `/search?q=photosynthesis` in a **fresh
browser context** and requires rows, so the cold path stays fixed.

## Redesign and real search (2026-11-22)

- Redesign shipped: 64px bar, 48px tabs with a sliding underline, 2/3-column grid with
  18px titles, 34px watch title, 16px description at 72ch, 300px search rows, 40px
  settings headings, tracked uppercase section labels. Maximize (theater) button on the
  watch screen: top bar, 16:9 stage below it, Escape/backdrop/button to leave; the player
  UI is untouched.
- Search now sends the typed text straight to YouTube and shows the results as they are,
  with no channel or topic filter and no topic tabs. Verified live: `?q=gravitation`
  returned 20 `"source":"api"` items, relevance order.
- Feed recency: `publishedAfter` = now − 2 years and newest-first sort. Verified live:
  physics 15, zoology 18, botany 18; oldest April 2025, newest November 2026.
- Settings sits at the far right of the bar at every width.
- Checks: `typecheck` clean, `npm test` 21/21, `lint:design` passes, `smoke` passes
  (incl. cold `/search` and maximize), `shots` 30 files.

## Channels, community, wider layout (2026-11-22)

- Channel names on the watch screen link to `/channel/:id`, an in-app page of that
  channel's newest uploads with no filters beyond "can it play". Verified live.
- Home has a Refresh button next to the tabs; it refreshes the current topic or all
  topics, with the 60-minute cooldown and an honest message when it is not time yet.
- Community tab lists r/neetug, r/jeeneetards, r/neetards and r/neetprep.
- Layout: wordmark left, search centred, settings right; page max 1600px, 40px side
  padding, 4 columns at 1400px+. Search, channel and community pages use the same shell.
- Fixed a boot crash: the cache loop called `remember()` before `known` was initialised,
  which broke every page load once localStorage had a cached topic.
- Checks: `typecheck` clean, `npm test` 22/22, `lint:design` passes, `smoke` passes
  (refresh, channel page, community), `shots` 42 files.

## Community list, search blocklist, less empty (2026-11-22)

- Community now lists NEETard, ASKNEET, Neet_India, MEDICOreTARDS, JEENEETards,
  NEETdroppers2toppers, MBBSindia and MBBS_INDIA.
- Search drops titles matching `config/app.json` → `blocked` (Bigg Boss / BB / Bhabhi Ji
  and the Hindi spellings), whole-word and unicode-aware; tests cover English and Hindi.
- Home has a page header now: title, count line, tabs, Refresh. Same header on Community.
  Empty states got a title and a sentence, the feed closes on a hairline rule, and card
  thumbnails ease up 3% on hover. No shadows or gradients.
- Checks: typecheck clean, tests 22/22, lint:design passes, smoke passes, shots 42 files.

## Exam timer, resources, history, bar toggle (2026-11-22)

- Settings link replaced by a sun/moon toggle in the bar; the `/settings` route still
  exists but is no longer linked.
- NEET UG countdown in the bar, computed from `config/app.json` → `exam` (`2027-05-03`,
  which is 162 days from today). Recalculated on every render, so it is correct daily.
- Tabs now read subjects | Community · Resources · History. Resources lists the four
  links; History lists opened videos from `localStorage` (60 max, newest first).
- Checks: typecheck clean, tests 22/22, lint:design passes, smoke passes (toggle,
  resources, history, countdown), shots 54 files.

## Leaf logo (2026-11-23)

- Red leaf with white slits and a stem, drawn as `public/logo.svg` (vector, transparent),
  shown left of the wordmark in the bar. Used as the favicon and redrawn into the four PWA
  icons on the app background.
- The owner's attached reference was not readable from disk, so the mark is a hand-built
  vector recreation of it. If the original file is dropped at `public/logo-source.png`, the
  icons can be regenerated from it in one step.
- Checks: typecheck clean, tests 22/22, lint:design passes, smoke passes, shots regenerated.

## Apple-shaped UI, resume, daily line, search sort (2026-11-23)

- Home shows a **Continue watching** row (up to 3, from history) above the feed, on All only.
- One quiet line a day under the page title, picked by date from a 10-line list in `views.ts`.
- Search has a **Relevance / Newest** segmented control (`?sort=newest` → YouTube `order=date`),
  and the in-memory search cache key includes the sort.
- UI restyled toward Apple: segmented pill tabs, pill buttons and search field, 40px page
  titles, grouped-list Community/Resources with chevrons, hairline blocks, 16px body text,
  wider spacing. No shadows or gradients, so `lint:design` still passes unchanged.
- Checks: typecheck clean, tests 22/22, lint:design passes, smoke passes (sort, continue
  watching, daily line), shots regenerated.

## Watch deep links fixed (2026-11-23)

- The watch screen asked for **every topic** (6 searches, 600 units) to resolve one id, then
  gave up, so a video opened from search, a channel page, or a reload showed
  "isn't in your topics" even when it was fine. It now asks for that one video
  (`/api/videos?v=<id>`, one `videos.list`, 1 unit) and only says "This video can't play
  here" when the API returns nothing: removed, private, unembeddable, or blocked.
- Smoke covers a deep link that is not in the topic cache.
- Motion polish: tabs cross-fade their pill, cards lift 2px on hover. No shadows or gradients.

## App shell offline (2026-11-24)

Owner approved amending SPEC §6, which used to say "No service worker".

- `public/sw.js` (3.0 kB, no dependency, no build step): precaches the shell by reading
  the hashed asset names out of `index.html`, then sweeps the built CSS for the font
  files. Navigations are network-first with the cached shell as the fallback; `/assets/`
  is cache-first because the names are hashed; everything else is revalidated and only
  falls back to the cache when the fetch fails. `/api/` is never intercepted, so Refresh
  always reaches the network.
- `src/main.ts` registers it on `load`, production only. `tsconfig.json` gained
  `vite/client` for `import.meta.env.PROD`.
- `vercel.json`: `/sw.js` gets `Cache-Control: no-cache` and `Service-Worker-Allowed: /`.
- `scripts/smoke.mjs`: after the normal run it waits for the worker to take control, goes
  offline and requires the home page to render saved cards with "You're offline. Showing
  what was saved." Console noise from the deliberate failed fetches is ignored.
- One real bug found while verifying: a `Request`-based `caches.match()` missed every
  hashed asset, because the host sends a `Vary` header the document's request never
  matches. Both matches now pass `ignoreVary: true`. Without it the offline page loaded
  as bare HTML with no styles and no app.
- Checks: typecheck clean, tests 22/22, `lint:design` passes, `smoke` passes (including
  the offline case), `shots` 58 files. Build: JS 8.65 kB gzip, CSS 3.96 kB, Latin Geist
  29.4 kB. Offline home screenshot: `docs/screens/offline-home.png`.

What it does not do: the player and thumbnails still need a connection, so offline shows
the feed with empty image boxes.

## Answers survive a reload (2026-11-24)

Phase 4B. Search, a channel page and a single video were memory-only, so every reload
spent quota again; one search costs 100 units.

- `src/api.ts`: `readSaved`/`writeSaved` reuse the topic cache helpers under
  `serein:v1:saved:` with the same TTL, and trim the store to the newest eight entries
  before each write. No new dependency and no second storage layer.
- `src/main.ts`: the search screen, the channel page and the watch screen seed from that
  store before fetching, and write what comes back. A video already known from a feed or
  a search is saved when it opens, so a reload costs nothing.
- `scripts/smoke.mjs`: searches "newton", requires a saved entry, reloads offline and
  requires the same rows with no failure note.
- Checks: typecheck clean, tests 22/22, `lint:design` passes, `smoke` passes, `shots` 58
  files. Build: JS 8.93 kB gzip, CSS 3.96 kB.

Verified by hand beyond smoke: a channel page reloads offline with its six rows; a deep
link to a video opened from search still shows its title offline with every topic cache
deleted; ten planted entries trim back to eight on the next write.

## Deployed (2026-11-24)

Pushed `4679746`, `61bfaaa`, `7af911c`. Checked from this machine, not the iPad:

- `https://serein-yt.vercel.app/` serves `assets/index-C9vmnWuR.js`, and that bundle
  contains the saved store and the `/sw.js` registration, so both phases are live.
- `/sw.js` answers 200 as `application/javascript` with `Cache-Control: no-cache` and
  `Service-Worker-Allowed: /`. The SPA rewrite does not swallow it.
- The Vercel bundle hash differs from the local build (Rollup platform binaries); the
  behaviour was checked by content, not by hash.

## Resume where you stopped (2026-11-24)

Phase 4C, with the SPEC §7 amendment the owner approved: the embed now carries
`enablejsapi=1&origin=…` and the app reads the player's own `postMessage` progress
reports. No script is loaded from YouTube; the player's UI and its ads are untouched.

- `src/progress.ts` (new, pure): `resumeAt` (skips the first 20 s and the last 30 s),
  `readProgress` (guards the payload), `isFinished`. Covered by `tests/progress.test.ts`.
- `src/api.ts`: history entries gained `position`/`duration`; `markProgress` and
  `clearProgress` update the existing entry, and `markWatched` now keeps the saved
  position when it moves an entry to the top. Without that, opening a video wiped it.
- `src/main.ts`: one `message` listener, checked for origin and source and throttled to
  one save every 5 s; `resumePoint` reads the entry; `attachPlayer` sends the
  `listening` handshake.
- `src/views.ts`: `start=` plus a "Resuming at 34:12." line, hidden in the maximized
  stage.
- `online`/`offline` no longer repaint the watch screen, which used to tear the player
  down mid-video and lose the position.
- `scripts/smoke.mjs`: checks `enablejsapi` and `origin` on the embed, plants a position,
  reloads and requires `start=600` and the note, then feeds the page a synthetic
  `infoDelivery` message and requires it to be stored. The real handshake cannot be
  tested here: this machine blocks `youtube-nocookie.com`.
- Checks: typecheck clean, tests 29/29, `lint:design` passes, `smoke` passes, `shots` 58
  files. Build: JS 9.66 kB gzip, CSS 3.96 kB.

## 40-minute unrestricted window (2026-11-29)

Owner request: one button in the bar starts a daily 40-minute window in which the
blocklist is lifted (Bigg Boss / BB / bhabhi ji and every other entry in
`config/app.json` → `blocked`). Pause restores blocking at once.

- `src/timer.ts` (new, pure): `serein:free` holds the local day, the milliseconds
  left, and the timestamp the run started. Remaining time is derived from that
  anchor, so a reload, a new tab, or reopening hours later sees the same value.
  Pausing settles the elapsed time into `remaining`; a day change refills to 40
  minutes and stops the run. No new dependency.
- `index.html` / `src/styles.css`: a 36px pill beside the exam countdown, with
  play/pause SVGs and a live `mm:ss`. No gradient, shadow or emoji.
- `api/videos.ts`: `free=1` skips the blocklist in `search.list` results and in a
  single-video deep link; without it nothing changes. The flag is in the URL, so
  cached answers cannot be mixed. `src/api.ts` forwards it; saved search keys
  include the flag, so a window's answers never leak into normal browsing.
- `src/main.ts`: one click toggles the window and repaints; a 1s tick, `storage`
  and `visibilitychange` keep every tab honest. A paused window filters cached
  search rows locally with the same blocklist rule.
- Smoke covers 40:00 → start → 10 minutes spent → a second tab shows 30:00 →
  pause → reload still shows 30:00, and checks that search sends `free=1` only
  while running.

Checks: typecheck clean, tests 35/35 (4 new timer, 2 new API), `lint:design`
passes, `smoke` passes, `shots` 58 files. Build: JS 10.42 kB gzip, CSS 4.09 kB.

Behaviour to note: while the window is **running**, it counts wall-clock time, so
closing the browser without pausing lets it drain. Pause before leaving if you
want to keep the remainder for later.

## Chapter buttons on the watch screen (2026-11-29)

Owner asked for YouTube-style chapters that jump to a point in the video.

- `src/chapters.ts` (new, pure) reads timestamp lines from the description the API
  already returns (`12:34 Topic`, `1:02:03 Topic`). Anchored to line starts, so prose
  like "see 2:30" is ignored; needs at least two chapters, caps at 30, drops times
  past the video's end. No extra API call and no unofficial endpoint.
- `src/views.ts` renders a horizontal row of chapter pills below the player, outside
  the iframe. The current chapter is highlighted as the player reports progress,
  and the row is hidden in the maximized stage.
- `src/main.ts` sends the official IFrame `seekTo` command through the same
  postMessage channel as the existing `listening` handshake, with `id`/`channel`
  matching it. A tap before the player is ready is queued and sent on the first
  player message. The player's own controls, ads and branding are untouched.
- `fixtures/videos.json`: fixture-01's description now contains four timestamp
  lines, so screenshots and smoke have a real chapter list.
- Smoke checks four pills, a tap moving the active marker; 5 parser tests added.

Checks: typecheck clean, tests 40/40, `lint:design` passes, `smoke` passes, `shots`
58 files. Build: JS 10.96 kB gzip, CSS 4.21 kB.

## Home Screen shortcut (2026-11-29)

Owner asked for a `+` that adds Serein to the iPad Home Screen. iOS gives web pages no
install API, so the control guides the owner through Safari's Share → Add to Home Screen
and opens the native share sheet when the OS offers it.

- `index.html`: a plus icon button in the bar, hidden by default, and a plain guide panel
  in the sticky header with the two steps, a sketch of Safari's Share button, a primary
  "Open the Share sheet" action and a Close button.
- `src/main.ts`: shows the button unless `navigator.standalone` or
  `(display-mode: standalone)` says the app is already installed; toggles the panel,
  moves focus to the Share action and back on close; Escape closes it. The Share action
  calls `navigator.share({ title, url })`, ignores a cancelled sheet, and otherwise
  copies the URL with an explanation of the manual path.
- `src/styles.css`: hairline-bordered panel using tokens only, no backdrop, shadow or
  gradient. Added `.icon-btn[hidden]` — the author `display: grid` was overriding the
  browser's `hidden` rule, so an installed app still showed the button.
- `scripts/smoke.mjs`: covers visibility in and out of standalone mode, the share
  payload, a cancelled sheet, focus in/out, Escape, a second tap on the shortcut, the
  no-share clipboard fallback, a fresh panel after a fallback, and that the panel
  sits below the wrapped bar at 390px. Also relaxed a pre-existing paused-time check
  that demanded exactly 30:00 while a second can pass between planting the anchor and
  clicking pause.
- `scripts/shots.mjs`: captures the open panel at all three sizes in both themes.

Checks: typecheck clean, tests 40/40, `lint:design` passes, `smoke` passes, `shots` 66
files. Build: JS 11.02 kB gzip, CSS 4.21 kB. Screenshot:
`docs/screens/install-guide-phone-dark.png`.

## Installability audit (2026-11-29)

Ran Lighthouse 11.7.1 with `--only-categories=pwa` against the built app on localhost
(Edge headless, fixtures via `YT_KEY=''`). Lighthouse 13 removed the PWA category, so
11 is the newest version that can produce this score.

PWA score **1/1**. Every binary audit passed: installable manifest and service worker,
custom splash screen, themed address bar, viewport sizing, viewport meta tag and a
maskable icon. Three manual audits (cross-browser, transitions, one URL per page) are
not scored by Lighthouse; the router already gives every screen a URL, and WebKit
remains unverified below.

Checked the deployed origin over HTTP as well: `/manifest.webmanifest` answers
`application/manifest+json`, `/sw.js` answers `application/javascript` with
`Cache-Control: no-cache` and `Service-Worker-Allowed: /`, and all five icons plus
`logo.svg` answer 200 with the right content type. No code changes were needed.

## Saved lectures, cozy mood and motion (2026-11-29)

Owner asked for six changes in one batch: a Saved section with the exact bookmark copy,
a fixed daily line, a relabelled maximise button, a rose cozy mood with sparkles while
the 40-minute window runs, more animation, and vertical chapters.

- `src/api.ts`: `readWatchLater`, `isWatchLater`, `toggleWatchLater` under
  `serein:v1:watchlater`, newest-first and capped at 60. Saved videos are full `Video`
  objects, so rows render offline without another API call.
- `src/views.ts`: Saved tab before History, `/saved` view, bookmark button with the
  exact copy and "Saved — tap to remove" when active, the fixed daily line, "bda kro
  video", and vertically stacked chapters with staggered arrival. A video saved during
  a window stays in Saved with "Start the window to play it." and is not playable
  while blocked — the blocklist is never bypassed.
- `src/main.ts`: `/saved` route and save handler update the button in place so the
  player is not torn down. `paintFree()` sets `html[data-mood='cozy']` while running;
  only a local start spawns 12 CSS sparkles. Cross-tab changes repaint mood without
  sparkles, and reduced motion skips them entirely.
- `src/styles.css`: cozy tokens and `var()` overrides for light and dark, CSS sparkle
  shapes, press feedback, and a 200 ms stagger on chapter and Saved rows. No gradient,
  shadow, blur, emoji or bounce; the linter is unchanged.
- `docs/SPEC.md` §4 and §5.6 record the Watch controls as an owner-approved exception.
- `scripts/smoke.mjs`: exact save/unsave flow, Saved offline reload, blocked note and
  inert row, fixed daily line, stacked chapter boxes, new label, cozy mood on start and
  off on pause, second-tab mood without sparkles, reduced-motion case.
- `scripts/shots.mjs`: Saved and cozy screenshots at every size and theme.

Checks: typecheck clean, tests 40/40, `lint:design` passes, `smoke` passes, `shots` 78
files. Cozy contrast measured by hand: text 7.0–15.4:1, accent 6.0:1 light and 9.4:1
dark. Screenshots: `docs/screens/cozy-ipad-landscape-light.png`,
`docs/screens/saved-phone-dark.png`, `docs/screens/watch-ipad-landscape-light.png`.

## Tap feedback (2026-11-29)

Every tap now acknowledges itself. Links and buttons scale to 0.985 on `:active`;
buttons, tabs and pills also tilt 1°, and cards and rows settle to 0.985 with their
hover lift removed. The transition is 120 ms of transform only; reduced motion removes
the transform entirely. No bounce, no new colour or dependency, and SPEC needed no
change. `scripts/smoke.mjs` presses a card and requires a non-`none` computed transform.

Checks: typecheck clean, tests 40/40, `lint:design` passes, `smoke` passes, `shots` 78
files. Short design: `docs/superpowers/specs/2026-11-29-tap-feedback-design.md`.

## Speed and moment pins (2026-11-29)

Owner asked for remembered playback speed and timestamp pins, built together.

- `src/progress.ts`: `speedCommand(rate)` and `normalizeRate(value)` are pure and covered
  by two new unit tests; only 1, 1.25 and 1.5 are accepted.
- `src/api.ts`: `readRate`/`setRate` under `serein:rate`; `readMoments`/`addMoment`/
  `removeMoment` under `serein:v1:moments:<id>`, capped at 20 and read-capped too so an
  overfilled store cannot break Watch.
- `src/views.ts`: a 1× / 1.25× / 1.5× control under the player, a "Pin this moment" action,
  and a pin list showing the time plus the chapter name when one covers it. Both are
  hidden in the maximised stage.
- `src/main.ts`: the rate is queued until the player answers the handshake, then sent on
  every video and on a tap. A pin uses the last reported position, falling back to the
  resume point or 0; seeking from a pin reuses `seekTo` and moves the chapter marker.
  Fixed `setMaximized()` resetting the label to "Maximize" on exit.
- SPEC §7 now records `setPlaybackRate` on the same widget channel. PROPOSALS marks
  speed and Saved as built.

Checks: typecheck clean, tests 42/42, `lint:design` passes, `smoke` passes, `shots` 84
files. Screenshot: `docs/screens/watch-pins-ipad-landscape-light.png`.

## Study-only gate (2026-11-30)

Owner asked for everything except study / NEET / PW / test-series content to be blocked,
with the 40-minute window as the only exception.

- `config/app.json`: new `study` phrase list (neet, jee, ug, pw, physics wallah, test
  series, mock test, practice test, question paper, previous year, the six subjects).
- `api/filters.ts`: one predicate, `studyAllowed(video, channels, study, blocked)` — a
  blocked title always fails; otherwise an allowlisted channel or a study phrase in the
  title or description passes. Unit-tested (5 cases).
- `api/videos.ts`: applies it to search, channel pages and single-video deep links, and to
  the topic feed's blocked part; `free=1` lifts all three gates. `fetchChannel` takes the
  free flag.
- `src/main.ts`: `isRestricted` uses the same predicate; `visible()` now filters search,
  channel, home and Saved rows, so cached answers from before the change cannot leak.
  Channel cache keys (saved and in-memory) include the free state.
- `fixtures/videos.json`: descriptions now start with the subject (`NEET physics. …`) so
  the no-key fallback still passes the gate in smoke and screenshots.
- SPEC §2 records the boundary and its honest limit: this cannot block YouTube outside
  the app or the embed's own suggestion panel.
- Smoke plants a non-study deep link and a cached non-study search row: both hidden with
  the window off, the deep link playable once it starts.

Follow-up the same day: the owner searched "gravity" and got 3 rows, because the gate
judges the video, not the request. A typed query now unlocks the gate when it names a
study phrase or asks for a one-shot lecture (`one shot`, `oneshot`, `one-shot`); the
blocked list still drops titles. The study list also gained syllabus words (gravity,
kinematics, thermodynamics, optics, electrostatics, calculus, genetics…), and cached
search keys moved to `search:v2:` so answers fetched under the old rule are ignored.
Search requests also carry an ignored `gate=2` parameter, which keeps the CDN from
serving answers fetched under the old rule for an hour.

Verified live after deploy (`index-BqTDrGsJ.js`): `q=gravity&gate=2` returns 20 rows
instead of 3. YouTube's relevance mixes music and entertainment with "gravity" in the
title, so `gravity physics` or `gravity neet` gives a tighter list; the blocked list does
not catch those, and no rule can without judging the result again.

Checks: typecheck clean, tests 52/52, `lint:design` passes, `smoke` passes, `shots` 84
files. No new control, colour or dependency; `lint:design` unchanged.

## Search messages and quota care (2026-11-30)

Owner gave two exact Hinglish messages and chose three of the four proposed quota fixes.

- `api/videos.ts`: `searchVideos` returns `{ items, reason? }`; `reason: 'not_study'` only
  when the gate rejected every result of a locked search. Search answers cache for 24
  hours at the CDN; `refresh=1` answers `no-store`.
- `src/api.ts`: `Limits.searchCacheHours = 24`, `limits.savedSearches = 20`; `readSaved`
  defaults to the 24-hour TTL, `writeSaved` trims to 20, and `fetchSearch` takes a
  `refresh` argument. Topic caches still expire in 6 hours.
- Search now answers from any cached topic match without an API call; "Search online"
  (`?web=1`) forces one. A "Refresh" button on the search screen sends `refresh=1` with
  no cooldown.
- Both messages are verbatim constants in `src/views.ts`. The quota sentence replaces the
  old English notice; the Shram line appears only with the `not_study` reason.
- Home Refresh: one step on a subject tab; on All the first tap reveals an inline
  confirmation, and Refresh all / Cancel / Escape are explicit. No modal or overlay.
- Untaken ideas are in `docs/PROPOSALS.md`: six-in-one feed, a local-match threshold and a
  server-side search cache.
- Review fix: `web=1` now bypasses the saved-answer lookup as well as local topics, so
  "Search online" always sends a request. A smoke case plants both a matching topic and a
  saved answer under the same key to pin it.

Checks: typecheck clean, tests 55/55, `lint:design` passes, `smoke` passes (both exact
strings, local-first with no API call, Search Refresh, two-step Refresh all, one-step
subject Refresh, Escape and Cancel spending nothing), `shots` 86 files. Screenshots:
`docs/screens/search-quota-phone-dark.png`,
`docs/screens/search-not-study-phone-dark.png`.

## Watch smoothness and ten-second skips (2026-12-01)

Owner reported a clunky viewing experience and asked for double-tap back/forward seeking.

- Root cause of the clunk: `renderWatch` painted a known video, then repainted the whole
  screen, mounting the iframe twice. Counted with a `MutationObserver` on a card click:
  2 insertions before, 1 after. Cold deep links still paint loading then the video.
- `paintActiveChapter` now only changes classes when the active chapter actually moves;
  progress reports arrive several times a second.
- Ten-second skips: `-10 s` / `+10 s` buttons under the player and the left/right arrow
  keys call the shared `skipTen` helper, which uses the official `seekTo` command on the
  widget channel with the position from the player's own reports. A literal double-tap
  inside the embed is not possible without an overlay over YouTube's controls and ads, so
  it is proposed in `docs/PROPOSALS.md` instead of built.
- `src/progress.ts` gained pure `skipTo` (clamps at 0 and `duration - 1`), covered by 3
  unit tests. Smoke pins one iframe mount and checks the skip controls do not remount it.

Checks: typecheck clean, tests 58/58, `lint:design` passes, `smoke` passes, `shots` 86
files. Screenshot: `docs/screens/watch-phone-dark.png`.

## Cozy leisure feed (2026-12-02)

While the 40-minute window runs, Home shows "enjoyment time", five entertainment tabs,
at most 18 videos from one search, and hides the NEET countdown, the `+`, Community and
Resources. Saved and History remain. The feed ends with "Back to studies after this."
Starting locally shows a one-second rose celebration with heart sparkles; reduced motion
and second tabs skip the burst. Pausing, expiry or a reload returns the study feed.

- `config/app.json`: `leisure.query` and five `leisure.tabs` with whole-word match phrases.
- `api/videos.ts`: `topic=leisure-all` only with `free=1`, one search, 18-item cap.
- `src/leisure.ts` (new): pure local filter plus the two exact copy constants (5 tests).
- `src/views.ts` / `src/main.ts`: a `cozy` flag drives tabs, copy, feed source and expiry
  repaint; the boot cache loop also seeds `leisure-all`.
- `src/styles.css`: hides the two bar controls in cozy mood; heart clip-path and label
  animation for the celebration. SPEC §4/§5.6 and DECISIONS record the exceptions.
- A fresh review found two real defects, both fixed with tests: `fetchTopic` still applied
  the study-channel and blocked-title gates, so a live cozy feed would have been empty;
  and pausing on a leisure tab URL left a dead study page. Pausing now falls back to All.

Checks: typecheck clean, tests 67/67, `lint:design` passes, `smoke` passes (tabs, copy,
hidden controls, one search, local tab filtering, expiry, pause on a leisure tab,
celebration, reduced motion),
`shots` 87 files. Screenshots: `docs/screens/cozy-phone-dark.png`,
`docs/screens/cozy-celebration-phone-dark.png`.

## Empty window feed fixed (2026-12-06)

Owner reported an empty feed on starting the 40-minute window. Reproduced against the
deployed app: the earlier build answered `topic=leisure-all&free=1` with an empty list
because the study gate was still applied, and the client kept that answer for six hours
under `serein:v1:leisure-all`. The boot loop seeded it, `isStale` said it was fresh, and
no request was made — so the feed showed "Nothing new yet" until the cache expired.
The CDN had cached the same URL under the old rule.

- A cached `leisure-all` with zero rows is ignored on boot; an empty answer is never
  written. The topic request carries an ignored `gate=2` so the old CDN entry is skipped
  (same trick the search request already uses — `v` cannot be used, it is a video id).
- The Bhabhi tab now matches "Bhabi" as well as "Bhabhi": the And TV full episodes that
  make up most of the feed use the one-h spelling, so that tab looked empty.
- "Continue watching" no longer renders anywhere in the window; it stays on study All.

Checks: typecheck clean, tests 68/68, `lint:design` passes, smoke passes (poisoned empty
cache is refetched with `gate=2`, no Continue watching inside the window, Bhabi Ji rows
on the Bhabhi tab, no quota spent on tab clicks), `shots` 87 files.

## Next
1. Owner opens a lecture on the iPad, watches a few minutes, leaves, and reopens it:
   it should continue at that point with "Resuming at …" above the title.
2. If a topic shows "Couldn't refresh" during the day, the daily search quota is spent;
   it resets at midnight Pacific.

## Blockers
- None.

## Unverified (needs the real iPad or real API; do not claim these work)
- Playback in the official embed on the iPad, under the final CSP and with the service
  blocked in NextDNS. The embed loads and is correctly configured here, but this machine
  blocks `youtube-nocookie.com`, so the player itself was never seen playing.
- Real thumbnails: this machine also blocks `i.ytimg.com` (`ERR_NETWORK_ACCESS_DENIED`), so
  no live thumbnail has rendered. The 4:3 → 16:9 crop is therefore still unverified, and
  the live screenshots in `docs/screens/live/` show empty image boxes for that reason.
- Standalone (Home Screen) behaviour: storage, fullscreen video, status bar, safe areas.
  This now includes the service worker: offline opening was only proven in Chromium, not
  in a Home Screen app on the iPad.
- Real WebKit/Safari rendering. Screenshots, smoke and the Lighthouse audit run in
  system Edge; the browser here cannot load `vercel.app`, so the deployed origin was
  only checked over HTTP, not in a browser.
- The player handshake itself: `listening` → `infoDelivery` → `start=`. The storage side
  is proven with a synthetic message, but this machine blocks `youtube-nocookie.com`, so
  the real player has never answered here.
- Accessibility beyond contrast: no axe pass was run (see `docs/DECISIONS.md`).
- The native share sheet: the payload and the clipboard fallback are proven in Chromium,
  but whether iOS includes "Add to Home Screen" in a web-share sheet cannot be checked
  here. The written steps work regardless.
- The `free=1` bypass was proven against mocked API responses, not a live YouTube
  search for a blocked title (that would spend real quota). The storage, reset and
  cross-tab behaviour was proven in Chromium, not on the iPad.
- The study gate is proven on fixtures, planted rows and unit tests, not against a live
  search: a real query would spend quota and the result depends on YouTube's index. The
  phrase list is a heuristic; a study video whose title and description avoid every
  phrase and whose channel is not allowlisted is still hidden until the window opens.
- The quota message and the `not_study` reason are proven with a mocked 503 and a planted
  saved answer, not by exhausting a real key. Local-first search is proven with planted
  topic caches in Chromium; the 24-hour TTL is proven with a 12-hour-old entry, not by
  waiting a day. Search Refresh sends `refresh=1`, but the CDN's real behaviour under
  that header was only checked over HTTP on the earlier deploy.
- Chapter parsing and the active marker are proven in Chromium, but an actual
  `seekTo` landing at the right frame cannot be checked here: the player domain
  is blocked on this machine. Only videos whose description contains timestamp
  lines get chapter pills, and creators do not always write them.
- The ten-second skip commands and their clamping are unit-tested, and the one-mount
  opening is measured in Chromium, but the real embed answering `seekTo` at the right
  frame needs the iPad. A literal double-tap on the video was not built: it would need an
  overlay over YouTube's own controls and ads, which the hard rules forbid.
- The leisure feed is proven with fixtures and planted rows; the celebration was only
  seen in Chromium. One live broad search was issued while diagnosing the empty feed:
  it answered five rows, all Bhabi Ji episodes. A direct probe of the same query found
  16 rows after the three-minute floor, mostly Bhabi Ji and TMKOC; Big Boss and politics
  hits are Shorts and are dropped by that floor, so those tabs can still be thin. Whether
  that is good enough on the iPad has not been judged.

## Session log
- 2026-12-06 — Fixed the empty window feed: the client had cached the empty answer from
  the old study gate and never refetched; an empty answer is no longer kept and the topic
  request carries `gate=2` to skip the old CDN entry. Added the one-h "Bhabi" tab phrase,
  hid Continue watching in the window, and pinned all three with tests. Reproduced the
  bug against the deployed app before fixing it.
- 2026-12-02 — Built the window-only cosy feed: five entertainment tabs from one 18-video
  search, "enjoyment time", hidden countdown/plus/Community/Resources, a new ending and a
  one-second rose celebration with heart sparkles; 5 new unit tests and two screenshots.
- 2026-12-01 — Fixed the double iframe mount that made opening a lecture feel clunky,
  throttled chapter repaints, and added official `-10 s` / `+10 s` controls plus arrow
  keys; 3 new unit tests and a one-mount smoke assertion.
- 2026-11-30 — Added the two verbatim search messages, local-first search with no
  threshold, 24-hour search caches with an explicit Refresh, and a two-step Refresh all;
  3 new unit tests, smoke cases and two error-state screenshots. A fresh branch review
  found "Search online" still honouring a saved answer; fixed with a regression smoke case.
- 2026-11-30 — Added the study-only gate: one shared `studyAllowed` predicate, applied to
  search, channel pages, deep links, cached rows and Saved; `free=1` lifts it; 5 new unit
  tests, a smoke case and fixture subject prefixes.
- 2026-11-30 — Study queries and one-shot requests now unlock search (`searchUnlocked`),
  the syllabus word list grew, search cache moved to `search:v2:`; 5 more unit tests and
  a smoke case.
- 2026-11-29 — Added remembered playback speed and timestamp pins inside lectures, plus
  the maximize-label fix; 2 new unit tests and watch screenshots.
- 2026-11-29 — Added a short squish-and-tilt press state to every control and card,
  with reduced-motion opt-out and a smoke assertion.
- 2026-11-29 — Built Saved lectures, the fixed daily line, "bda kro video", the cozy
  window mood with sparkles, restrained motion and vertical chapters; SPEC §4/§5.6
  amended, 78 screenshots.
- 2026-11-29 — Ran a Lighthouse PWA audit (score 1/1) and verified the deployed manifest,
  worker and icons over HTTP; no code changes were needed.
- 2026-11-29 — Added a Home Screen shortcut: bar plus button, guide panel, native share
  sheet with a clipboard fallback, hidden once installed.
- 2026-11-29 — Added chapter pills on the watch screen, parsed from description
  timestamps and driven by the official embed's seekTo command; 5 new tests.
- 2026-11-29 — Added the daily 40-minute unrestricted window: bar toggle, persisted
  wall-clock state with midnight reset, `free=1` blocklist bypass on search and deep
  links, 6 new tests, smoke and regenerated shots.
- 2026-11-24 — Phase 4C: resume at the saved position via the embed's own progress
  reports, SPEC §7 amended, 6 new unit tests, synthetic-message smoke case.
- 2026-11-24 — Pushed phases 4A and 4B. Verified from here: the live bundle carries both
  changes and `/sw.js` is served correctly by Vercel.
- 2026-11-24 — Phase 4B: search, channel and single-video answers persist across reloads,
  capped at eight entries; smoke proves a repeat search needs no network.
- 2026-11-24 — Phase 4A: shell-only service worker, SPEC §6 amended, offline smoke case,
  `ignoreVary` bug found and fixed.
- 2026-11-24 — Wrote Phase 4 in `docs/PLAN.md` (offline shell, quota persistence,
  resume deferred). Owner approved amending SPEC §6 for a shell-only service worker and
  deferred 4C, which would need `enablejsapi=1`. Nothing built yet.
- 2026-11-20 — Built phases 1–3 end to end, wrote `docs/PLAN.md`, `docs/SETUP.md`,
  fixed the settings column alignment and the shots script's lazy-image wait, verified the
  build under the real CSP, initialised the repo.
- 2026-11-20 — First live run with a real key. Fixed the wrong API paths (`search.list`
  404), HTML entities in titles, truncated descriptions, and the months/years label.
  Screenshots and smoke now pin `YT_KEY=''` so they stay deterministic and quota-free.
