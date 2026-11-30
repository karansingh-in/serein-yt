# Search messages and quota care Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the owner's two exact messages, answer searches from cached topics first, cache answers for 24 hours with a manual Refresh, and make Refresh all a two-step action.

**Architecture:** The API reports why an empty search was empty and honours `refresh=1`; the client reads saved answers with a longer TTL, prefers local topic matches, and wires the new controls. One shared `TopicState.reason` field carries the non-study signal from handler to screen.

**Tech Stack:** Vite, vanilla TypeScript, Vitest, Playwright smoke, plain CSS tokens.

**Spec:** `docs/superpowers/specs/2026-11-30-search-messages-and-quota-design.md`

## Global Constraints
- Both messages are verbatim, including Hinglish and punctuation; no rewording, no extra suffix inside the same element.
- No runtime dependency, new colour, gradient, shadow, overlay, emoji or icon; `lint:design` must pass unchanged.
- No change to the study gate, topic queries or player. The `gate=2` search parameter stays.
- `refresh=1` must be explicit (Search Refresh, Refresh all); ordinary loads must keep the 24-hour cache.
- Smoke/shots serve `dist`: run `npm run build` after code edits before them. Failures must be fixed or reported plainly.
- Before claiming done: typecheck, tests, lint:design, smoke, shots, commit, push, live check.

## Review Focus
1. **Empty because of the gate vs empty from YouTube** — `reason: 'not_study'` must be set only when the study gate rejected every candidate on a locked query, never for blocked titles or a genuinely empty search. Test: all-rejected and some-survive handler cases in Task 1.
2. **A 12-hour-old saved search** — must still load after the TTL change, while topic caches stay at 6 hours. Test: planted old saved answer in Task 5.
3. **Local-first with no threshold** — one local match must skip the API, and "Search online" must still force a call. Test: fresh context, planted topic match, no `q=` request until the online link is tapped (Task 5).
4. **Refresh all accidentally tapped** — first tap on All must reveal confirmation and spend nothing; Escape/Cancel must also spend nothing; the confirm must refresh all six. Test: Task 5.
5. **Subject tab Refresh must stay one-step** — no confirmation and only that topic refreshed. Test: Task 5.

---

### Task 1: Server reason, refresh and cache lifetime

**Files:** `api/videos.ts`, `tests/videos.test.ts`

**Interfaces:**
- Consumes: existing `searchVideos(text, limits, newest, free)` internals.
- Produces: `searchVideos(...): Promise<{ items: Video[]; reason?: 'not_study' }>`; handler JSON gains optional `reason`; text branch honours `refresh=1` with `no-store` and otherwise `public, s-maxage=86400, stale-while-revalidate=604800`.

- [ ] **Step 1: Write failing tests in `tests/videos.test.ts`**
  - All candidates rejected by the study gate on a locked query (`q: 'cricketprobe'`, non-study channel and text): expect `statusCode` 200, `items` empty, `body.reason === 'not_study'`.
  - Some candidates survive (`q: 'cricketprobe'` with the existing fixture set): expect `body.reason` undefined.
  - `q: 'x', refresh: '1'`: expect `res.headers['cache-control'] === 'no-store'`; without refresh, expect it to contain `s-maxage=86400`.

- [ ] **Step 2: Run `npm test` and verify the three new cases FAIL**

- [ ] **Step 3: Implement in `api/videos.ts`**
  Change `searchVideos` to return `{ items, reason? }`; count candidates dropped by `studyAllowed` only when `!free && !unlocked`; set `reason: 'not_study'` only when `kept.length === 0` and that count is > 0. Do not count blocked-title drops when `unlocked`. In the handler text branch, pass `reason` through and switch `refresh` to `no-store`.

- [ ] **Step 4: Run `npm test` and confirm all pass; commit** `feat: report an empty non-study search and refresh it`

### Task 2: Client cache types and TTL

**Files:** `config/app.json`, `src/api.ts`, `scripts/smoke.mjs` (planted-entry assertions later)

**Interfaces:**
- Consumes: `app.limits`.
- Produces: `Limits.searchCacheHours: number`, `Limits.savedSearches: number`; `TopicState.reason?: 'not_study'`; `isStale(state, hours = app.limits.cacheHours)`; `readSaved(key, hours = app.limits.cacheHours)`; `fetchSearch(text, sort, free, refresh = false)`; `writeSaved` prunes to `app.limits.savedSearches - 1`.

- [ ] **Step 1: Write the failing test in `scripts/smoke.mjs`**
  In a fresh context, plant a saved search entry under `serein:v1:saved:search:v2:relevance\ncacheprobe\nsafe` with `fetchedAt: Date.now() - 12 * 3600_000` and one row, open `/search?q=cacheprobe&web=1`, require the row and no `q=cacheprobe` API request.

- [ ] **Step 2: Run `npm run build && npm run smoke` and verify FAIL**

- [ ] **Step 3: Implement**
  Add `searchCacheHours: 24` and `savedSearches: 20` to `config/app.json` limits and the `Limits` type. Add `reason?: 'not_study'` to `TopicState`. Parameterise `isStale` and `readSaved` with an optional hours argument defaulting to the topic TTL; use `app.limits.savedSearches` as the trim cap. Add the `refresh` argument to `fetchSearch`, sending `refresh: '1'` when true alongside the existing `gate: '2'`.

- [ ] **Step 4: Run typecheck, tests and smoke; commit** `feat: keep search answers for a day with a manual refresh`

### Task 3: Search screen copy, local-first and controls

**Files:** `src/views.ts`, `src/main.ts`

**Interfaces:**
- Consumes: `readSaved(key, app.limits.searchCacheHours)`, `fetchSearch(text, sort, free, refresh)`, `TopicState.reason`.
- Produces: `SearchView.local: Video[]`, `SearchView.localOnly: boolean`, `SearchView.web.reason?: 'not_study'`; URL flag `web=1`; action `search-refresh`; home actions `refresh-all-confirm` and `refresh-all-cancel`.

- [ ] **Step 1: Write failing smoke cases**
  - Quota: route `/api/videos` to 503 with `{"error":"quota_exceeded"}`, open `/search?q=quotaprobe&web=1`, require the exact quota sentence in the page text.
  - Non-study: plant a saved answer with `reason: 'not_study'` and no items for `nonstudyprobe`, open `/search?q=nonstudyprobe&web=1`, require the exact Shram sentence.
  - Local-first: plant a topic cache containing a video whose title matches `localprobe`, open `/search?q=localprobe`, require a row, a "Search online" link, and no `q=localprobe` API call; tap the link and require a `q=localprobe` call.

- [ ] **Step 2: Run `npm run build && npm run smoke` and verify FAIL**

- [ ] **Step 3: Implement `src/views.ts`**
  Add `localOnly` and `reason` to `SearchView`. Put the two exact strings in module constants. In the `web.failed === 'quota'` branch use the quota constant alone; where local rows exist, add a separate short note that saved videos are being shown. In the empty branch use the Shram constant when `web.reason === 'not_study'`, otherwise the existing copy. In the header add a "Refresh" button (`data-action="search-refresh"`) when a web answer is displayed, and a "Search online" link to `/search?q=…&web=1` when `localOnly`. Preserve `web=1` on sort links. Render a hidden `#refresh-confirm` block in `home()` with Refresh all / Cancel buttons and a short sentence; on a subject tab the header action is a direct `refresh` button with `data-topic`, on All it is labelled "Refresh all" with `data-action="refresh-all"`.

- [ ] **Step 4: Implement `src/main.ts`**
  In `renderSearch`, read `web=1`; compute local matches via `visibleSearch(localSearch(query), query)`; when they exist and `web` is not forced, paint `localOnly` with no API call. Otherwise read the saved answer with the 24-hour TTL, then fetch with `fetchSearch(query, sort, free, false)`. Carry `reason` into `webSearch`. Handle `search-refresh` by repainting loading, calling `fetchSearch(..., true)`, writing the saved answer and repainting. In the home click handler, make a subject-tab refresh direct; on All show `#refresh-confirm` and focus its confirm button first, and run the existing six-topic refresh only from the confirm action; Cancel and Escape hide it without fetching.

- [ ] **Step 5: Run typecheck, tests, smoke; commit** `feat: show custom search errors and answer from saved topics`

### Task 4: Final checks, docs and screenshots

**Files:** `scripts/shots.mjs`, `docs/SPEC.md`, `docs/DECISIONS.md`, `docs/STATUS.md`, `docs/PROPOSALS.md`

- [ ] **Step 1: Add two error-state screenshots to `scripts/shots.mjs`**
  `search-quota-phone-dark.png` by routing `/api/videos` to the quota error; `search-not-study-phone-dark.png` by planting a saved answer with `reason: 'not_study'`. Reuse the existing shot helper and fixture setup.

- [ ] **Step 2: Document**
  SPEC §2 gets the two messages and the local-first/cache rule. DECISIONS records the reversal of "search goes straight to YouTube" and why the other quota ideas were not taken. PROPOSALS lists cached-first threshold (not wanted), six-in-one feed and a server-side search cache. STATUS gets a session entry with check results and blockers/unverified unchanged.

- [ ] **Step 3: Run the full check set**
  `npm run typecheck`, `npm test`, `npm run lint:design`, `npm run build && npm run smoke`, `npm run shots`. Report exact counts and screenshot paths.

- [ ] **Step 4: Commit and push** `docs: record the search message and quota changes`
