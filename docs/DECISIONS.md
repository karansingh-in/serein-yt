# Decisions

Record every dependency, deviation from SPEC.md, and adjusted design token, with one line of reasoning and the date.

## Decided before development
- Vite + vanilla TypeScript, no framework. Reason: speed and a hand-tuned calm interface.
- One font family (Geist). Reason: simpler, smaller, and a clean neutral look.
- Static app, API called from the browser with a restricted key and local cache. No server. Reason: simplicity for a single user; the owner accepts that the key is visible in the client.
- Search is `search.list` (100 units per call), so every topic result is cached and refreshes are rate limited. Reason: free quota.
- A service worker caches the shell only, never `/api/`. Reason: without it the app does not open at all without a connection, so a saved feed is unreachable; caching API answers would make Refresh look broken, and the player is cross-origin so it cannot be cached anyway. (Owner approved the SPEC change 2026-11-24; the earlier decision was no worker at all.)
- Search, channel and single-video answers persist under the same `localStorage` prefix as the topics, capped at eight entries. Reason: a search costs 100 quota units, so paying it again for the same words after a reload is waste; the cap keeps the store from starving the topic cache.
- Playback position is remembered by reading the embed's own `postMessage` progress reports and passing the saved second back as `start=`. Reason: the IFrame API is the only way to know where playback stopped, and it is the player talking to the page, not a script loaded from YouTube. Resume is skipped in the first 20 seconds and the last 30, so a finished video never reopens half-played. (Owner approved the SPEC change 2026-11-24.)
- Playback rate is stored once globally rather than per video: one student has one preferred pace, and a per-video map would add state for no benefit. Rate and moment pins use only the existing widget `postMessage` channel, so no script is loaded from YouTube and the player UI stays untouched.
- The Home Screen control shows the manual steps *and* tries `navigator.share()`. Reason: iOS has no install API, and it is not certain that a web-share sheet exposes "Add to Home Screen", so the written steps stay authoritative while the sheet is a fast path. It hides when `navigator.standalone` or standalone display mode is true, so an installed app never tells the owner to install it again. The clipboard fallback keeps the link usable if sharing is unavailable.
- Ads cannot be removed with the official player. Reason: YouTube policy; do not attempt workarounds.
- App name is configurable and must not contain "YouTube" or "YT". Reason: YouTube API Branding Guidelines.

## Deviations taken during the build
- **API calls moved to one server function** (`api/videos.ts`) instead of the browser. Reason: the key stays private, filters run once on the server, and the CDN caches the answer. Consequence: the key needs the API restriction only, not an HTTP-referrer restriction, and the CSP `connect-src` no longer needs `https://www.googleapis.com`. SPEC §7 still lists it; leaving it out is stricter and intentional.
- **No KV or database.** The CDN's `s-maxage` is the cache. Reason: one user, one cache, one expiry.
- **`config/app.json` is imported at build time**, not fetched at runtime. Reason: one file that changes monthly, and one less loading state.
- **`fixtures/videos.json` at the repo root**, not `web/fixtures/`. Reason: one handler reads it on the server; it is not part of the client bundle.
- **Icons are rendered with Segoe UI Bold, not Geist.** Reason: no headless font pipeline was installed. At 192 px and below the difference is invisible; revisit if the icon set is regenerated.
- **`vercel.json` headers instead of `_headers`.** Reason: Vercel ignores `_headers`.
- **Checks cut to `typecheck`, `test`, `lint:design`, `smoke`, `shots`.** Reason: `check:size` duplicates the build log, and axe plus WebKit need browser downloads that were not allowed. Accessibility is covered by the contrast check, labels and focus styles; it is listed as a gap, not as done.
- **`.zip` archives of the source material are git-ignored.** Reason: binary copies of files already in the repo.
- **`videos.list` also asks for `snippet`.** Reason: `search.list` truncates descriptions, so the watch screen could never offer "More". Same quota cost.
- **Screenshots and smoke tests pin `YT_KEY=''`** (`scripts/harness.mjs`). Reason: deterministic output and no quota spent on every visual check. Live runs use a separate preview with the real key.
- **Thumbnails stay on the API `high` size with `object-fit: cover`.** Reason: SPEC §7. It is 480×360 (4:3) and `cover` crops the letterbox bars; unverified here because this machine blocks `i.ytimg.com`.
- **Channels are an allowlist, not a query hint** (`config/app.json` → `channels`). Reason: the owner asked for study channels only; a search cannot express that, and a hard filter means a wrong channel can never reach the page. Trade-off: a topic is only as full as its channel coverage, so `maxResults` went from 25 to 50. Note: SPEC §3 still lists the original topics; `config/app.json` is now the source for topics and channels.
- **`include` matches the title only.** Reason: with a channel allowlist, matching the channel name would make every "Physics Wallah" video pass every subject filter.
- **Topic queries use the `neet … one shot` wording.** Reason: measured. `"physics lecture"` yielded 1 usable video of 50; `"neet physics one shot"` yielded 24.
- **The function must be valid ESM on its own** (`with { type: 'json' }`, `./filters.js`). Reason: `"type": "module"` makes Vercel run it as ESM, where JSON needs an import attribute and relative imports need an extension. Local Vite hid this by bundling. Cost of ignoring it: every request 500s.
- **Tests live in `tests/`, not `api/`.** Reason: Vercel turns every file in `api/` into a public function, including test files.
- **The search screen loads the topics it needs.** Reason: local search can only read cached topics, so a cold deep link had nothing to search and said "Nothing found". Cost: a cold `/search` can trigger the same six topic fetches as home; they are CDN-cached.
- **Quota exhaustion answers `503 quota_exceeded`, not `502`.** Reason: Google's 429 is a wait, not a fault; the client can say so instead of blaming the connection.

## Search and feed changes (2026-11-22)

- **Search is a raw YouTube search** (`?q=`), not a local or topic-scoped one. Reason: the owner searched "gravitation" and got nothing, because search only looked inside the cached NEET topics. Now `api/videos.ts` calls `search.list` with the typed text, no channel/topic rules and `safeSearch=none`, then only drops videos that cannot play in the embed. Trade-off: search can return anything, including non-study videos; that was the owner's explicit call. Cost: one `search.list` per new query, cached for an hour at the CDN.
- **The search screen no longer has topic tabs or a web-search link.** Reason: those only made sense when search was limited to a topic.
- **The feed is capped to the last two years and sorted newest first.** Reason: every card was 4-7 years old. `publishedAfter` is computed as `now - 730 days`, and the kept list is sorted by `publishedAt` before `perTopic` is applied. Relevance order is kept in the request so the pool stays full; the sort then puts the newest of that pool first. Measured after the change: physics 15, zoology 18, botany 18, oldest April 2025.
- **Settings moved to the far right of the bar** (`margin-left: auto`). Reason: the search well is capped at 540px, so the link used to sit mid-bar.

## Channels, community and a wider feed (2026-11-22)

- **Channel names are links** (`/channel/:id`). The page reads the channel's uploads playlist (`channels.list` + `playlistItems.list` + `videos.list`, 3 units), newest first, with no channel allowlist, topic rules or duration filter; only unplayable videos are dropped. Verified live after deploy.
- **Every fetched video is kept in a memory map** (`known`), so a video opened from search or a channel page always plays instead of "isn't in your topics".
- **Feed refresh button** in the tab row. It refreshes the visible topic, or all topics on All, and respects the existing 60-minute cooldown per topic; when everything is on cooldown it says so instead of pretending. A full refresh is six `search.list` calls (600 units).
- **Community tab** next to the subjects, linking r/neetug, r/jeeneetards, r/neetards and r/neetprep in a new tab. Links live in `config/app.json` → `community`.
- **Layout widened to YouTube's shape**: bar is a 3-column grid (wordmark left, search centred at up to 620px, settings right), page max width 1600px with 40px side padding, grid gaps tightened to 44/24, and a fourth column at 1400px+. No shadows or gradients were added.

## Study-only gate (2026-11-30)

- **One shared predicate, `studyAllowed` in `api/filters.ts`.** Outside the 40-minute window a video needs an allowlisted study channel or a study phrase in its title or description, and never a blocked title. Reason: the feed was already channel-scoped, but search, channel pages and deep links only dropped the blocked list, so a search could surface anything embeddable. Server and client call the same function so the rule cannot drift.
- **`free=1` lifts the channel, keyword and blocked gates; it does not lift embeddability.** Reason: the window is the owner's stated exception, and a video that cannot play still cannot play.
- **Cached answers carry the free state** in the search and channel saved-cache keys, and the channel memory map is keyed the same way. Reason: a window's answer must never serve normal browsing.
- **Fixture descriptions gained a subject prefix** (`NEET physics. …`). Reason: the client gate also runs over the no-key fallback, so without a study phrase every fixture row vanished from smoke and screenshots. The fixtures stay clearly labelled sample data.
- **No new control or dependency.** The gate is invisible; the existing 40-minute button is the only switch.
- **A typed query can unlock the gate** (`searchUnlocked`). Reason: the gate judges the video, not the request, so a legitimate search like "gravity" returned 3 rows because most results came from non-allowlisted channels and did not repeat a study word. Now a query naming a study phrase, or asking for a one-shot lecture (`one shot`, `oneshot`, `one-shot`), shows its results as YouTube returned them. The blocked list still applies, so this cannot surface reality-show noise. Cached search keys moved to `search:v2:` so answers fetched under the old rule are not reused.
- **The study list gained syllabus words** (gravity, gravitation, kinematics, mechanics, thermodynamics, optics, waves, electrostatics, magnetism, electricity, modern physics, organic/inorganic chemistry, calculus, algebra, trigonometry, genetics, evolution, ecology, physiology). Reason: the owner searched "gravity" and the gate hid it. The list is a heuristic and lives in `config/app.json`; add words there rather than touching code.

## Search messages and quota care (2026-11-30)

- **Two exact messages, no rewording.** The quota sentence and the Shram line are constants in `views.ts`. Reason: the owner wrote the copy and wants it verbatim. The Shram line appears only when the handler reports `reason: 'not_study'` — the gate rejected every result of a locked search; a genuinely empty search keeps its old copy.
- **Search answers from cached topics first, with no threshold.** One local match is enough. Reason: the owner rejected a minimum. "Search online" (a `web=1` URL flag) is always available to force the network. This reverses the earlier "search goes straight to YouTube" decision, deliberately: quota is now the binding constraint.
- **Search TTL is 24 hours at both layers** and the trim cap is 20. Reason: repeated study queries cost nothing if the answer survives a day. `readSaved` now defaults to that TTL, so channel and deep-link answers also live a day; topic caches still use the 6-hour `isStale`.
- **Search Refresh has no cooldown; Refresh all is two-step on All.** Reason: an explicit tap is consent to spend 100 units; the 600-unit all-topic refresh needs a confirmation, while a subject tab still has a one-tap 100-unit refresh.
- **The six-in-one feed was not built.** Reason: the owner chose the softer options. It stays in `docs/PROPOSALS.md` with the other untaken ideas.

## Watch smoothness and ten-second skips (2026-12-01)

- **Skips use the official `seekTo` command, not an overlay.** Reason: events fired inside a cross-origin embed never reach the parent page, and a transparent tap layer would steal taps from YouTube's own play/pause, scrubber and ads, which the hard rules forbid. Two small buttons under the player and the left/right arrow keys call the same command the chapter pills already use. The position comes from the player's own progress reports, clamped to 0 and one second before the end.
- **The clunky open was a double iframe mount.** `renderWatch` painted the player once from the cached video and then repainted the whole screen immediately, throwing the first iframe away. A known video is now painted once; only cold deep links paint twice (loading, then the fetched video). Proven by counting iframe insertions on a card click: 2 before, 1 after.
- **Chapter highlighting only touches the DOM when the active chapter changes.** The player reports progress several times a second; toggling classes on every report was needless style work.
- **A literal double-tap inside the embed was not added.** It needs an overlay over the player, which conflicts with the repo's hard rule. Left as an owner decision; see `docs/PROPOSALS.md`.

## Cozy leisure feed (2026-12-02)

- **Everything is scoped to the running window.** Study tabs, the exam countdown, the `+`, the study daily line and Community / Resources return as soon as the window pauses, expires or ends. Reason: the owner said "in this timed section". Saved and History stay because they were not named.
- **One search answers all five tabs.** Reason: the owner chose the cheapest option. A tab click filters the same 18 cached rows locally with whole-word matching; some tabs may be thin. `leisure-all` is only accepted with `free=1`, so the study gate is never bypassed outside the window.
- **The countdown and `+` are hidden with CSS, not removed.** Reason: their behaviour and DOM stay intact for study mode, and `lint:design` is unchanged.
- **The celebration is local-only and one second long.** Reason: a second tab changing storage should not burst sparkles again. Reduced motion skips it entirely. Heart pieces and the label are CSS/clip-path, not emoji or images.
- **Post-review fixes:** `fetchTopic` skips both the study-channel filter and the blocked-title gate when `free=1`, while keeping embeddability, duration, dedupe and the 18 cap. A leisure tab URL is discarded with `replaceState` when the window ends. Reason: a fresh reviewer found both would otherwise break the feature for a real key.
- **Empty window answers are never kept.** The old build cached `200 {items: []}` for six hours, and the client showed "Nothing new yet" long after the server was fixed. An empty `leisure-all` cache is ignored on boot and an empty answer is not written. Reason: an empty result costs one search to get and has nothing to save.
- **The leisure topic request carries an ignored `gate=2`.** The CDN keys on the URL, so without a new parameter it could keep serving the empty answer fetched under the old study gate. `v` cannot be used here because the handler reads it as a single-video id; the search request already uses `gate=2` for the same reason.
- **Continue watching is hidden in the window.** Reason: the owner asked for it, and study history has no place in a leisure feed. The section is unchanged in study mode.
- **The Bhabhi tab matches "Bhabi" too.** Reason: the real feed's And TV episodes use the one-h spelling in their titles; whole-word "bhabhi" hid them from their own tab.
