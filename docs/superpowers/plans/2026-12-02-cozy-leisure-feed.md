# Cozy Leisure Feed Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** While the 40-minute window runs, replace the study feed with one 18-video leisure search, five new tabs, "enjoyment time" copy, hidden exam countdown and `+`, and a soft rose celebration.

**Architecture:** `config/app.json` owns the leisure query and tab keywords. A pure `src/leisure.ts` filters the single cached answer per tab and holds the two copy strings. `src/views.ts` and `src/main.ts` branch on a `cozy` flag driven by `freeAllowed()`; `paintFree()` repaints when a window expires. CSS hides the bar controls under the cozy mood and adds the celebration pieces.

**Tech Stack:** Vite, vanilla TypeScript, Vitest, Playwright smoke, plain CSS tokens.

**Spec:** `docs/superpowers/specs/2026-12-02-cozy-leisure-feed-design.md`

## Global Constraints
- Only while `freeAllowed()` is true; the study app outside the window is byte-for-byte unchanged in behaviour.
- One `search.list` call of at most 18 videos per home load in cozy mode; tabs never fetch.
- Exact copy: "enjoyment time" and "Back to studies after this."
- No gradient, shadow, blur, emoji, avatar, overlay or bounce; `lint:design` unchanged; no dependency.
- Hard privacy/host rules and official embed rules stay in force. Smoke/shots run on `dist`: build after edits.
- Before claiming done: typecheck, tests, lint:design, smoke, shots, commit, push, live check.

## Review Focus
1. **Window expiry with the app left open** — tabs/copy must return to study without a reload, while `/watch/` is not repainted. Test: pause smoke checks study tabs and line return.
2. **Second tab / reload during a window** — the cached leisure answer must render without another search. Test: planted cache plus fresh context in smoke.
3. **Tab click must not spend quota** — filtering the 18 cached rows is local. Test: API request count before/after a tab click.
4. **Deep link to a study topic while the window runs** — `?topic=physics` must not fetch six study searches; it falls back to the leisure feed. Test: smoke with that URL while cozy.
5. **Reduced motion** — the celebration must not animate or show. Test: smoke with `prefers-reduced-motion: reduce`.

---

### Task 1: Leisure config and one server search

**Files:** `config/app.json`, `api/videos.ts`, `fixtures/videos.json`, `tests/videos.test.ts`

**Interfaces:**
- Consumes: existing `Topic`, `fetchTopic`, `searchVideos` behaviour.
- Produces: `config.leisure = { query: string; tabs: { id: string; label: string; match: string[] }[] }`; handler answers `topic=leisure-all` only with `free=1`, using `config.leisure.query`, returning at most `limits.perTopic` items.

- [ ] **Step 1: Write failing tests in `tests/videos.test.ts`**
  - `topic=leisure-all&free=1` with a mocked API: status 200, `items.length <= 18`, and the first search URL contains `q=` with the leisure query.
  - `topic=leisure-all` without `free=1`: status 400.
  - No key: `topic=leisure-all` returns fixture items (so screenshots have rows).

- [ ] **Step 2: Run `npm test` and verify FAIL**

- [ ] **Step 3: Implement**
  Add `leisure.query` and five `leisure.tabs` (all, big-boss, bhabhi, tmkoc, politics) with whole-word match phrases. Resolve `leisure-all` in the handler into a `Topic` with the leisure query, `order: 'relevance'`, `duration: 'any'`, no include/exclude; require `free=1`. Add `"leisure-all"` to every fixture item's `topicIds`.

- [ ] **Step 4: Run `npm test` and commit** `feat: add one-search leisure feed to the API`

### Task 2: Pure filtering and copy

**Files:** `src/leisure.ts` (new), `tests/leisure.test.ts` (new)

**Interfaces:**
- Consumes: `Video`, `hasPhrase` from `api/filters`.
- Produces: `LeisureTab` type; `leisureItems(items: Video[], tabId: string, tabs: LeisureTab[]): Video[]`; `COZY_LINE = 'enjoyment time'`; `COZY_ENDING = 'Back to studies after this.'`.

- [ ] **Step 1: Write failing tests**
  - `all` returns every item unchanged; `big-boss` returns only titles containing "big boss"; `tmkoc` matches "Taarak Mehta"; unknown tab id returns `[]`.

- [ ] **Step 2: Run `npm test` and verify FAIL**

- [ ] **Step 3: Implement `src/leisure.ts`**
  Use `hasPhrase` on the title for each configured match phrase; short-circuit for `all`; cap no further (the API already capped at 18).

- [ ] **Step 4: Run `npm test` and commit** `feat: add pure leisure tab filtering`

### Task 3: Cozy screens, hidden controls and expiry

**Files:** `src/views.ts`, `src/main.ts`, `src/styles.css`, `scripts/smoke.mjs`

**Interfaces:**
- Consumes: `leisureItems`, `COZY_LINE`, `COZY_ENDING`, `app.leisure`.
- Produces: `views.home(state, activeId, history, cozy = false)`; `tabs(..., cozy = false)`; `dailyLine(cozy = false)`; `renderHome` chooses `leisure-all` when cozy.

- [ ] **Step 1: Write failing smoke case**
  Fresh context: plant a fresh `serein:v1:leisure-all` answer with 18 rows whose titles cover all five tabs, start the window from `/`, require the five tab labels, "enjoyment time", hidden countdown and install button, 18 or fewer rows, one `q=` request, the new ending, tab click narrowing rows with no second request, then pause and require study tabs and the original daily line back. Also check `?topic=physics` while cozy still shows leisure tabs.

- [ ] **Step 2: Run `npm run build && npm run smoke` and verify FAIL**

- [ ] **Step 3: Implement views and CSS**
  `tabs()` builds items from `app.leisure.tabs` when cozy and renders only Saved / History as secondary links (Community and Resources hidden). `dailyLine(cozy)` returns `COZY_LINE` when true. `home()` uses the single leisure store entry, filters by active tab with `leisureItems`, uses `COZY_ENDING`, and passes `cozy` to `tabs()` and `dailyLine()`. CSS: `html[data-mood='cozy'] #countdown, html[data-mood='cozy'] #install { display: none; }`.

- [ ] **Step 4: Implement `src/main.ts`**
  `renderHome`: when cozy, ids = `['leisure-all']` and an unknown `activeId` is treated as null; pass `freeAllowed()` into `views.home`. In `paintFree`, detect `running !== moodWasRunning`, update it, and repaint when not on `/watch/`; remove the explicit `render()` calls from the window click and `storage` handlers so transition repaint happens once.

- [ ] **Step 5: Run typecheck, tests, smoke; commit** `feat: switch the home feed to the cozy leisure set`

### Task 4: Celebration and final checks

**Files:** `src/main.ts`, `src/styles.css`, `scripts/shots.mjs`, `scripts/smoke.mjs`, `docs/SPEC.md`, `docs/DECISIONS.md`, `docs/STATUS.md`

- [ ] **Step 1: Write the failing smoke case**
  Start the window locally, require `.sparkles__label` with "enjoyment time" and at least one `.is-heart` piece; with reduced motion emulated, require neither. Start in a second tab and require no burst.

- [ ] **Step 2: Run `npm run build && npm run smoke` and verify FAIL**

- [ ] **Step 3: Implement the celebration**
  `sparkle()` adds a centre label and marks every third piece with `is-heart`; CSS gives those a heart `clip-path` and fades the label over 1.3 s using existing tokens and `var(--ease)`. No modal, overlay, bounce or new dependency. Reduced motion still returns before creating anything.

- [ ] **Step 4: Document and verify**
  SPEC §4/§5.6 record the window-only feed and celebration; DECISIONS records why tabs filter locally and why Community/Resources hide; STATUS gets the session entry and screenshots. Run typecheck, tests, lint:design, build+smoke, shots.

- [ ] **Step 5: Commit and push** `feat: celebrate the start of the cozy window`
