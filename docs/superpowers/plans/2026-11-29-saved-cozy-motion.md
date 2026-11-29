# Saved lectures, cozy mood and motion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add always-available Saved lectures with the owner's exact copy, replace the daily line and maximize label, stack chapters vertically, and add a rose cozy mood with sparkles and restrained motion when the daily window starts.

**Architecture:** Existing vanilla-TS app. Saved lectures are full `Video` objects in a second `localStorage` key, rendered through the existing `rowList`. The cozy mood is a `data-mood` attribute on `<html>` driven by `paintFree()`, with rose values declared in `:root` and remapped through `var()` overrides. Sparkles are CSS shapes created only on a local window start. No new dependency.

**Tech Stack:** Vite, vanilla TypeScript, CSS custom properties, Vitest, Playwright smoke/shots.

**Spec:** `docs/superpowers/specs/2026-11-29-saved-cozy-motion-design.md`

## Global Constraints
- No runtime dependency, no script or font from another origin.
- `npm run lint:design` must pass unchanged: no `gradient(`, `box-shadow`, `text-shadow`, `drop-shadow`, `backdrop-filter`, `filter: blur`, `transition: all`, emoji, colour literal outside token blocks, or `!important` outside reduced motion.
- Exact copy: Save button **"areh kya mst video h, save kro isko"**; daily line **"13 ghante pdh kr dikhaungi, aaj tum dekh lena"**; maximize button **"bda kro video"**; blocked saved note **"Start the window to play it."**
- Saved videos are available in normal mode, never only during the 40-minute window; the blocklist is never bypassed.
- Motion: transform/opacity only, 120–320 ms, no bounce; reduced motion keeps opacity only.
- Smoke and shots serve `dist`, so run `npm run build` after every code edit before them.
- Before claiming done: `npm run typecheck`, `npm test`, `npm run lint:design`, `npm run smoke`, `npm run shots`; report results and screenshot paths.

## Review Focus
1. **Blocked saved video outside a window** — a video saved during a window stays listed with the note and cannot play while blocked. Test in Task 1: plant a saved video with a blocked title, load `/saved` with the window paused, require the row and note, and require its link not to navigate to a playable watch screen.
2. **Storage pressure and offline reload** — a full or blocked store must not crash the app, and saved rows must survive offline. Test in Task 1: toggle save, reload with `context.setOffline(true)`, require the same `/saved` row.
3. **Theme toggle under cozy mode** — cozy must override both light and dark and restore the chosen theme on pause. Test in Task 3: switch to dark, start the window, require `data-mood="cozy"`, pause, require the dark theme attribute unchanged and mood removed.
4. **Cross-tab timer state** — another tab must reflect a running or paused window without firing a second sparkle burst. Test in Task 3: start in one page, open a second page, require mood on both and `.sparkles` absent in the second.
5. **Reduced motion and design rules** — no movement for people who ask for less, and no banned CSS. Test in Task 2/3: `lint:design` passes; a Playwright context with `reducedMotion: 'reduce'` starts the window and requires no `.sparkles` animation; screenshots inspected at phone and iPad sizes.

---

### Task 1: Saved lectures

**Files:**
- Modify: `src/api.ts`, `src/views.ts`, `src/main.ts`, `src/styles.css`, `scripts/smoke.mjs`, `scripts/shots.mjs`

**Interfaces:**
- Consumes: `Video` from `../api/filters`; `app.blocked`, `hasPhrase`/`hasPrefix` from Task 0's existing code; `rowList`.
- Produces: `readWatchLater(): Video[]`, `isWatchLater(id: string): boolean`, `toggleWatchLater(video: Video): boolean`; `/saved` route; `views.saved(state, items, isBlocked)`.

- [ ] **Step 1: Write the failing smoke case**

In the main `withBrowser` run, on a watch screen, require a button with the exact name "areh kya mst video h, save kro isko"; click it, require `aria-pressed="true"` and a button labelled "Saved — tap to remove". Navigate to `/saved`, require a row whose title matches the watch title. Then plant a second entry in `serein:v1:watchlater` with a title matching a blocked phrase from `config/app.json`, reload `/saved`, and require its row plus the text "Start the window to play it.". Set the context offline, reload `/saved`, and require both rows still present. Click the watch screen's save button again and require `aria-pressed="false"`.

- [ ] **Step 2: Run the build and smoke to verify it fails**

Run: `npm run build && npm run smoke`
Expected: FAIL on the missing save button.

- [ ] **Step 3: Add storage helpers to `src/api.ts`**

Implement `readWatchLater()`, `isWatchLater(id)` and `toggleWatchLater(video)` under `serein:v1:watchlater`, newest-first `Video[]` capped at 60, with the same try/catch as `readHistory()`. `toggleWatchLater` returns true when the video is now saved.

- [ ] **Step 4: Add the Saved view and tab**

In `src/views.ts`, extend `tabs()`'s section union with `'saved'` and add `link('/saved', 'Saved', 'saved')` immediately before History. Implement `saved(state: State, items: Video[], isBlocked: (video: Video) => boolean)` using `rowList`, a quiet Remove control per row, an empty state, and the blocked note. Add the bookmark button to `watch()` with the exact copy, `aria-pressed`, and a thin-stroke bookmark SVG that switches to a filled class when saved.

- [ ] **Step 5: Wire the route and actions in `src/main.ts`**

Add `/saved` to `render()` using `readWatchLater()` and the existing `isBlocked()` helper. Pass a `saved` flag into `views.watch()` from `isWatchLater(id)`. Handle `data-action="save"` and `data-action="unsave"` in the existing `main` click handler, call `toggleWatchLater(video)` and repaint without navigating away. Ensure a blocked saved row's link is inert while the window is off.

- [ ] **Step 6: Style the new controls**

In `src/styles.css`, add token-only rules for `.watch__save`, `.saved__note`, `.saved__remove` and the filled bookmark state. Touch target at least 44px, no shadow or gradient.

- [ ] **Step 7: Add Saved screenshots and commit**

Add `['saved', '/saved']` to `screens` in `scripts/shots.mjs`. Run `npm run build && npm run smoke`; expected PASS. Commit with `git commit -m "feat: save lectures for later"`.

### Task 2: Copy, vertical chapters and restrained motion

**Files:**
- Modify: `src/views.ts`, `src/styles.css`, `scripts/smoke.mjs`, `scripts/shots.mjs`

**Interfaces:**
- Consumes: nothing from Task 1 except the shared styles file.
- Produces: fixed `dailyLine()` and watch button label; vertical `.chapters`; new `rise` usage on Saved rows and chapter items.

- [ ] **Step 1: Write the failing smoke case**

Require `.feed-line` innerText to equal "13 ghante pdh kr dikhaungi, aaj tum dekh lena". On a watch screen with four chapters, require each `.chapter` bounding box to be below the previous one and at least 80% of the `.chapters` container width. Require a button named "bda kro video" and no button named "Maximize".

- [ ] **Step 2: Run the build and smoke to verify it fails**

Run: `npm run build && npm run smoke`
Expected: FAIL on the daily line.

- [ ] **Step 3: Replace the copy**

In `src/views.ts`, replace the `DAILY` array and selector with one constant holding the owner's exact line. Rename the watch action button text and `aria-label` to "bda kro video". Update the `getByRole` selectors in `scripts/smoke.mjs` and `scripts/shots.mjs`.

- [ ] **Step 4: Stack chapters vertically**

In `src/styles.css`, change `.chapters` to a column with no horizontal scroll, make `.chapter` full-width with wrapping labels, and keep `.is-active` styling.

- [ ] **Step 5: Add restrained motion**

Reuse the existing `rise` keyframe for `.saved .row` and `.chapter` with staggered `animation-delay` under 600 ms total. Add 120 ms transform press feedback to `.watch__save` and `#free`. Keep all new motion transform/opacity only; verify the reduced-motion block still enforces opacity-only fades.

- [ ] **Step 6: Run checks and commit**

Run `npm run build && npm run smoke && npm run lint:design`; expected PASS. Commit with `git commit -m "feat: owner copy, stacked chapters and restrained motion"`.

### Task 3: Cozy mood, sparkles and docs

**Files:**
- Modify: `src/main.ts`, `src/styles.css`, `docs/SPEC.md`, `docs/STATUS.md`, `scripts/smoke.mjs`, `scripts/shots.mjs`

**Interfaces:**
- Consumes: `paintFree()`, `freeAllowed()`, `toggleFree()` from `src/timer.ts`.
- Produces: `html[data-mood='cozy']` token overrides; `.sparkles` element on local window start only.

- [ ] **Step 1: Write the failing smoke case**

With the window paused, require `document.documentElement.dataset.mood` to be undefined. Click `#free`, require mood "cozy" and a `.sparkles` element with at least 8 children. Open a second page in the same context, require mood "cozy" there and no `.sparkles`. Click pause in the first page, require mood cleared in both and the page's `data-theme` unchanged. In a `reducedMotion: 'reduce'` context, start the window and require `.sparkles` to have no running animation.

- [ ] **Step 2: Run the build and smoke to verify it fails**

Run: `npm run build && npm run smoke`
Expected: FAIL on the missing mood.

- [ ] **Step 3: Declare cozy tokens**

In `src/styles.css`, add the locked `--cozy-*` values inside the existing `:root` and dark token blocks: light bg `#fdf4f6`, surface `#fff9fb`, ink `#3a1f2d`, ink-2 `#6b4a5b`, accent `#a4316b`, accent-ink `#fff9fb`; dark bg `#1e1419`, surface `#2a1d24`, ink `#f8eaf0`, ink-2 `#d2adbe`, accent `#f0a6c6`, accent-ink `#1e1419`. Add `html[data-mood='cozy']` and `html[data-theme='dark'][data-mood='cozy']` blocks remapping live tokens with `var()` only. Define `.sparkles` and its four-point `clip-path` shapes with transform/opacity keyframes.

- [ ] **Step 4: Wire mood and sparkles in `src/main.ts`**

In `paintFree()`, set or remove `document.documentElement.dataset.mood` from `freeAllowed()`. Track the previous running state; only a local false→true transition creates `.sparkles` with 12 deterministic shapes and removes it after the animation. The `storage` listener repaints mood without firing sparkles. Skip sparkle animation entirely when `matchMedia('(prefers-reduced-motion: reduce)').matches`.

- [ ] **Step 5: Document the exception**

Amend `docs/SPEC.md` §4 and §5.6 with one line each allowing Watch's Save bookmark and maximise actions as an owner-approved exception to the one-icon rule. Update `docs/STATUS.md` with the six changes, measured cozy contrast pairs, screenshot paths and the unverified note that real iOS rendering was not tested.

- [ ] **Step 6: Run the full check set and commit**

Add a cozy-mode home shot to `scripts/shots.mjs`. Run `npm run typecheck`, `npm test`, `npm run lint:design`, `npm run build && npm run smoke`, `npm run shots`. Expected: typecheck clean, tests unchanged, design rules ok, smoke ok, shots written. Inspect a cozy screenshot and a phone screenshot. Commit with `git commit -m "feat: cozy window mood, sparkles and SPEC exception"`.
