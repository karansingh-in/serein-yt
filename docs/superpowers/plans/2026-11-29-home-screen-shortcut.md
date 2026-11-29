# Home Screen shortcut Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `+` in the bar that guides the owner through Safari's Add to Home Screen and opens the native share sheet when available.

**Architecture:** A static button and a static guide panel in `index.html`, inside the existing sticky header so the panel sits below the bar at any width. `src/main.ts` owns visibility, toggling, focus and the Web Share call with a clipboard fallback. No new module, no dependency.

**Tech Stack:** Vite + vanilla TypeScript, plain CSS with tokens, Playwright smoke test.

**Spec:** `docs/superpowers/specs/2026-11-29-home-screen-shortcut-design.md`

## Global Constraints
- No runtime dependency; no script from another origin.
- `npm run lint:design` must pass unchanged: no `gradient(`, `box-shadow`, `text-shadow`, `drop-shadow`, `backdrop-filter`, `filter: blur`, `transition: all`, emoji, colour literal or `font-family` outside tokens.
- No gradient, shadow, blur, emoji, avatar, carousel, badge or toast. Calm sentence-case copy, no exclamation marks.
- Touch targets at least 44x44; use `env(safe-area-inset-*)` and `dvh`, never `100vh`.
- The only hosts the client may contact stay the app origin, `www.googleapis.com`, `i.ytimg.com` and `www.youtube-nocookie.com`.
- Do not touch the API, the blocklist, the player or the iframe parameters.
- Before claiming done, run `npm run typecheck`, `npm test`, `npm run lint:design`, `npm run smoke`, `npm run shots`; report results and screenshot paths.

## Review Focus
1. **Already installed** — a user who launched from the Home Screen must not see a `+` that tells them to install again. Test: stub `navigator.standalone = true` in a fresh context and require `#install` to be hidden.
2. **Web Share missing or cancelled** — `navigator.share` may be absent or reject with `AbortError`; the panel must not show an error that blames the app. Test: load without `share`, click the Share button, require a copied URL and an explanatory `role="status"` line; require no status change on an `AbortError`.
3. **Closing the guide** — Escape and a second tap on `+` must hide it and return focus to `+`. Test: click `+`, press Escape, require the panel hidden and focus on `#install`.
4. **Narrow layout** — the bar wraps below 600px; the panel must sit below both rows, not cover the search field. Test: at 390px, click `+` and require the panel's top edge to be below the search input's bottom edge.
5. **Dark theme** — the panel uses tokens only and stays legible. Test: `lint:design` contrast pairs pass with the new CSS in place; take a dark screenshot of the open panel.

---

### Task 1: Bar control and visibility

**Files:**
- Modify: `index.html` (inside `.bar__end`, after `#countdown`)
- Modify: `src/main.ts` (after `paintThemeToggle`, before `const state`)
- Modify: `src/styles.css` (after `.icon-btn`)
- Test: `scripts/smoke.mjs`

**Interfaces:**
- Consumes: `app.appName` from `src/api.ts`; existing `.icon-btn` class.
- Produces: `#install` button, hidden by default; `#install-guide` panel, hidden by default. Later tasks use both ids.

- [ ] **Step 1: Write the failing smoke case**

In the existing `withBrowser` run, before the first navigation, require that the button exists but is hidden until `main.ts` shows it by checking the source markup with a direct `page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })` and an immediate `page.locator('#install').isVisible()`. After `networkidle`, require `page.locator('#install').isVisible()` to be true. Then open a fresh context with `addInitScript` defining `navigator.standalone = true`, load the page, and require `#install` to be hidden.

- [ ] **Step 2: Run the smoke to verify it fails**

Run: `npm run smoke`
Expected: FAIL on the missing `#install`.

- [ ] **Step 3: Add the button and visibility rule**

In `index.html`, add `<button class="icon-btn" id="install" type="button" hidden aria-label="Add Serein to your Home Screen" title="Add Serein to your Home Screen" aria-expanded="false" aria-controls="install-guide">` with a 20x20 thin-stroke plus SVG (`M10 4v12M4 10h12`, `stroke="currentColor"`, `stroke-width="1.5"`, `stroke-linecap="round"`, `aria-hidden="true"`). In `src/main.ts`, unhide it when neither `navigator.standalone` nor `window.matchMedia('(display-mode: standalone)').matches` is true. Reuse `.icon-btn`; no new CSS needed for the button.

- [ ] **Step 4: Run the smoke to verify it passes**

Run: `npm run smoke`
Expected: PASS.

- [ ] **Step 5: Commit**

`git commit -m "feat: show a Home Screen shortcut button when not installed"`

### Task 2: Guide panel and share sheet

**Files:**
- Modify: `index.html` (after `.bar__inner`, inside `<header class="bar">`)
- Modify: `src/main.ts` (alongside the button visibility code, and the existing `keydown` handler near line 595)
- Modify: `src/styles.css` (after `.bar__end`)
- Modify: `scripts/smoke.mjs`
- Modify: `docs/STATUS.md`, `docs/DECISIONS.md`

**Interfaces:**
- Consumes: `#install`, `#install-guide` from Task 1; `app.appName`.
- Produces: `#install-share`, `#install-close`, `#install-status`; no exported functions.

- [ ] **Step 1: Write the failing smoke case**

Stub `navigator.share` with `Object.defineProperty(navigator, 'share', { configurable: true, value: async (data) => { window.__shared = data; } })`. Click `#install` and require `#install-guide` visible, its text to include `Add to Home Screen`, and focus on `#install-share`. Click `#install-share`; require `window.__shared.url === location.origin + '/'` and `window.__shared.title === 'Serein'`. Press Escape; require the panel hidden and focus back on `#install`. Repeat without the stub: click `#install`, click `#install-share`, require `#install-status` to include a copied link and the manual instruction.

- [ ] **Step 2: Run the smoke to verify it fails**

Run: `npm run smoke`
Expected: FAIL on the missing `#install-guide`.

- [ ] **Step 3: Add the panel markup**

In `index.html`, after `.bar__inner` and inside `<header class="bar">`, add `<div class="install-guide" id="install-guide" hidden>` with: a `<p class="install-guide__title">Add Serein to your Home Screen</p>`; an ordered list with two steps — "Tap the Share button in Safari (a square with an arrow pointing up)." and "Tap Add to Home Screen, then Add."; a small inline SVG of a square with an up arrow beside the first step; `<button class="install-guide__share" id="install-share" type="button">Open the Share sheet</button>`; `<button class="install-guide__close" id="install-close" type="button">Close</button>`; `<p class="install-guide__status" id="install-status" role="status" hidden></p>`. Avoid emoji and exclamation marks.

- [ ] **Step 4: Wire toggling, focus and sharing**

In `src/main.ts`: `setGuide(open: boolean)` shows/hides the panel, sets `aria-expanded` on `#install`, focuses `#install-share` on open and `#install` on close. Toggle on `#install` click and on `#install-close` click. Extend the existing `keydown` handler: Escape closes when the panel is open (before the maximized-stage check). `#install-share` handler: if `navigator.share` exists, call it with `{ title: app.appName, url: location.origin + '/' }`, ignore `AbortError`, otherwise fall through; on absent/failed share, try `navigator.clipboard.writeText(url)` and set `#install-status` to a sentence telling the owner the link is copied and to use Safari's Share → Add to Home Screen, or, if the clipboard is unavailable, to use the Share button on this page.

- [ ] **Step 5: Style the panel**

In `src/styles.css`, style `.install-guide` as a normal-flow block inside the sticky header: `border-top: 1px solid var(--hairline)`, `background: var(--bg)`; an inner wrapper with `max-width: var(--max)`, `margin-inline: auto`, `padding: 16px var(--pad)`; title in 16px weight 600; steps in 14px `--text-2` with 8px gaps; the Share button with `var(--accent)` background and `var(--accent-ink)` text, 44px tall; the Close button plain `--text-2`; status 13px `--text-2`. Use `[hidden] { display: none; }` for the panel and status. No new colour tokens, no shadow, no backdrop.

- [ ] **Step 6: Run the smoke and verify it passes**

Run: `npm run smoke`
Expected: PASS including the stubbed share, the fallback, Escape focus and the 390px layout check.

- [ ] **Step 7: Run the full check set and commit**

Run: `npm run typecheck`, `npm test`, `npm run lint:design`, `npm run shots`.
Expected: typecheck clean, tests unchanged, design rules ok, screenshots written. Read `docs/screens/install-guide-phone-dark.png` and fix any layout issue. Update `docs/STATUS.md` (what changed, checks, screenshot path, unverified: the real iOS share sheet) and `docs/DECISIONS.md` (why instructions and share sheet are both present, and why the button hides in standalone mode).
Commit: `git commit -m "feat: guide the owner through adding Serein to the Home Screen"`
