# Saved lectures, cozy mood and motion — design

Owner request (2026-11-29): six changes in one batch.

## Intent and why
The app is calm and installable, but it has no way to park a lecture for later and the
daily unrestricted window has no reward. The owner wants one person's study time to feel
warmer and more personal, with exact Hinglish copy and a rose/cozy mood that comes on
only while the window runs.

## Goals
1. A bookmark action on the watch screen, labelled exactly **"areh kya mst video h, save kro isko"**, with a thin-stroke bookmark icon.
2. A **Saved** tab beside History listing saved videos, persisted locally and usable offline.
3. The daily line is always **"13 ghante pdh kr dikhaungi, aaj tum dekh lena"**.
4. The watch action button reads **"bda kro video"** instead of "Maximize".
5. Starting the 40-minute window fires a short sparkle burst and switches the app to a rose/cozy palette; pausing, expiry or a new day restores the normal palette in every tab.
6. A small set of restrained animations, and chapters stacked vertically on the watch screen.

## Non-goals / anti-goals
- No changes to the embed URL, the player handshake, the API, the blocklist or the timer maths.
- No notes, flashcards, recommendations, counters, badges, streaks or downloads.
- No emoji, gradients, shadows, blur, bounce or layout-property animation.
- No new dependency, no font from another origin, no new colour literal outside `:root`.
- Do not weaken `scripts/lint.mjs`; all existing contrast pairs must still pass.

## Constraints
- `lint:design` bans `gradient(`, `box-shadow`, `text-shadow`, `drop-shadow`, `backdrop-filter`, `filter: blur`, `transition: all`, emoji, colour literals outside token blocks and `!important` outside reduced motion.
- SPEC §5.2 allows only transform/opacity motion, no bounce, and requires `prefers-reduced-motion`.
- `serein:v1:saved:` already holds API answers; saved videos need a separate key.
- `paintFree()` runs every second and is the single place that knows if the window is running.
- Smoke and shots match the word "Maximize" and must be updated with the label.
- Saved videos are full `Video` objects, so rows render offline without another API call.

## Approaches considered
- **A — Token-only cozy (chosen).** Rose palette from new `--cozy-*` values inside `:root`, remapped with `var()` under `html[data-mood='cozy']`; CSS sparkle shapes; transform/opacity motion. Keeps every design rule and the linter unchanged.
- **B — Loosen the rules.** Emoji confetti and a gradient wash would read as more literally "girly", but break the app's restrictions and its visual identity. Rejected.
- **C — Always pink.** Simpler, but removes the reward tied to the daily window. Rejected.

Motion level: **restrained** was chosen — 120–320 ms, one signature moment (the window start), functional feedback elsewhere, reduced-motion keeps opacity only.

## Design

### Storage
`src/api.ts` gains `readWatchLater()`, `isWatchLater(id)` and `toggleWatchLater(video)` under
`serein:v1:watchlater`, storing newest-first `Video[]` capped at 60, using the same
try/catch discipline as history. No second storage abstraction.

### Screens and copy
- `src/views.ts`: `tabs()` gains a `saved` section and links `/saved` beside History.
- `src/views.ts`: `watch()` gets the bookmark button with the exact owner copy when the video is not saved; when saved, the same button reads "Saved — tap to remove" and gains `aria-pressed="true"`. The bookmark icon switches from outline to filled via a CSS class, not a second glyph.
- Save is an always-available feature, not part of the 40-minute window. A video saved during a window that is later blocked stays in Saved with the note "Start the window to play it." Its row is not playable until the window runs; the blocklist is never bypassed.
- `src/views.ts`: `saved()` renders `rowList` of stored videos, grouped-list styling like History, with a quiet Remove control per row and an empty state. Blocked entries keep their row and note rather than disappearing.
- `src/views.ts`: the ten-line `DAILY` array becomes one constant with the owner's line.
- `src/views.ts`: the maximize button label becomes "bda kro video"; `aria-label` matches.
- `src/styles.css`: `.chapters` becomes a vertical list, full-width buttons, wrapping labels, no horizontal scroll.

### Cozy mood and sparkles
- `src/main.ts`: `paintFree()` sets `document.documentElement.dataset.mood = 'cozy'` while running and removes it when paused, expired or reset. A separate `wasFree` flag detects the local start transition; only that transition creates a short-lived `.sparkles` element with 12 deterministic four-point shapes. The element removes itself after the animation. A cross-tab `storage` event updates the mood but does not fire sparkles.
- `src/styles.css`: `--cozy-bg`, `--cozy-surface`, `--cozy-ink`, `--cozy-ink-2`, `--cozy-line`, `--cozy-accent`, `--cozy-accent-ink`, plus dark counterparts, declared inside the existing `:root` and dark token blocks. `html[data-mood='cozy']` and `html[data-theme='dark'][data-mood='cozy']` remap the live tokens using `var()` only. Sparkles use `clip-path` and transform/opacity keyframes.
- Locked palette (contrast measured, light / dark): bg `#fdf4f6` / `#1e1419`, surface `#fff9fb` / `#2a1d24`, ink `#3a1f2d` / `#f8eaf0`, ink-2 `#6b4a5b` / `#d2adbe`, accent `#a4316b` / `#f0a6c6`, accent-ink `#fff9fb` / `#1e1419`. Text pairs are 7.0–15.4:1; accent pairs 6.0:1 and 9.4:1.
- Contrast of every cozy text pair against its cozy background is checked by hand and recorded in STATUS; the linter's existing pairs stay untouched.

### Motion (restrained)
- Card entrance stagger already exists; extend the same `rise` keyframe to Saved rows and chapter items with small stagger delays.
- Bookmark toggle: one short scale/opacity pop on the icon.
- Maximize button and free-window button: 120 ms press feedback via transform.
- Cozy change: the sparkle burst is the only celebratory motion; no continuous ambient animation.
- `prefers-reduced-motion` keeps opacity fades and removes translation/scale; sparkles do not animate.

### Verification
- `scripts/smoke.mjs`: save from watch, Saved tab shows the video, reload offline keeps it, remove works; fixed daily line; "bda kro video" label; start window sets `data-mood="cozy"` and spawns sparkles; pause removes both; chapter buttons stack vertically (bounding boxes ordered by y).
- `scripts/shots.mjs`: add Saved page shots and a cozy-mode home shot.
- `npm run typecheck`, `npm test`, `npm run lint:design`, `npm run smoke`, `npm run shots` all pass; inspect the new screenshots at phone and iPad sizes.

## SPEC amendment (owner approved)
`docs/SPEC.md` §4 and §5.6 gain one line each: Watch may carry a Save action with a
thin-stroke bookmark icon and a maximise action, and the one-icon restriction does not
apply to Watch. This is a deliberate, recorded exception, not a silent override.

## Left to the builder
- Exact sparkle angles and count within the 12-shape budget.
- Saved rows include a Remove control, matching the watch toggle.
