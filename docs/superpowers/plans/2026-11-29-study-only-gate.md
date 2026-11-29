# Study-only content gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restrict every surface to study / NEET / PW / test-series videos outside the 40-minute window, and lift all gates inside it.

**Architecture:** One shared predicate in `api/filters.ts`, called by the Vercel handler and the client. Config owns the phrases. Free state travels as `free=1` in API and cache keys.

**Tech Stack:** Vite, vanilla TypeScript, Vitest, Playwright smoke.

**Spec:** `docs/superpowers/specs/2026-11-29-study-only-gate-design.md`

## Global Constraints
- No runtime dependency; `lint:design` unchanged; no new colour or control.
- Server and client must use the same predicate; no duplicate rule.
- `free=1` lifts channel, keyword and blocked-title gates, not embeddability or upload status.
- Smoke/shots serve `dist`: run `npm run build` after code edits before them.
- Before claiming done: typecheck, tests, lint:design, smoke, shots.

## Review Focus
1. **Blocked title from an allowed channel** — PW's own entertainment upload must still be hidden outside the window. Unit test: allowlisted channel plus blocked title returns false.
2. **Study title from an unknown channel** — a test-series video from any channel passes. Unit test: non-allowlisted channel plus "test series" title returns true.
3. **Cached rows from before the change** — an old saved search must not show a non-study row. Smoke: plant a row in the search cache and require it hidden.
4. **Free window on a different page** — starting the window must unlock a saved non-study deep link. Smoke: planted deep link is blocked, then playable after start.
5. **Channel cache mixing** — a window's channel answer must not serve normal browsing. Smoke: window-off and window-on channel cache keys differ.

---

### Task 1: Shared gate and server

**Files:** `config/app.json`, `api/filters.ts`, `tests/filters.test.ts`, `api/videos.ts`

**Interfaces:**
- Consumes: `hasPhrase`, `hasPrefix`, `channelAllowed`, `Video`.
- Produces: `studyAllowed(video, channels, study, blocked): boolean`.

- [ ] **Step 1: Write failing unit tests**

Require: allowlisted channel with a blocked title is false; unknown channel with "NEET test series" in the title is true; unknown channel with "Cricket highlights" is false; `studyAllowed` with an empty channels/terms/blocked list returns true.

- [ ] **Step 2: Run `npm test` and verify FAIL on the missing function**

- [ ] **Step 3: Add `study` phrases and implement the predicate**

Add a `study` array to `config/app.json` containing neet, jee, pw, physics wallah, test series, mock test, practice test, question paper, previous year and the subject names. Implement `studyAllowed` in `api/filters.ts` using the existing matchers.

- [ ] **Step 4: Apply it server-side**

In `api/videos.ts`, filter search, channel and single-video results with `studyAllowed` unless `free=1`; apply the blocked part to topic results; apply the same gate to fixture results so local tests match. Forward `free` into `fetchChannel`.

- [ ] **Step 5: Run `npm test` and commit**

Expected PASS. Commit: `git commit -m "feat: gate server results to study videos"`.

### Task 2: Client, docs and final checks

**Files:** `src/api.ts`, `src/main.ts`, `src/views.ts`, `docs/SPEC.md`, `scripts/smoke.mjs`, `docs/STATUS.md`, `docs/DECISIONS.md`

**Interfaces:**
- Consumes: `studyAllowed`, `app.study`.
- Produces: `isRestricted(video: Video): boolean`; `fetchChannel(id, free)`.

- [ ] **Step 1: Write the failing smoke case**

Plant a saved non-study video (`Cricket highlights`, channel `Sports TV`) at `serein:v1:saved:v:nonstudy`, open `/watch/nonstudy` with the window off, require "can't play here"; start the window, reload, require the title. Plant a non-study row in a saved search cache and require it hidden on `/search?q=...`.

- [ ] **Step 2: Run `npm run build && npm run smoke` and verify FAIL**

- [ ] **Step 3: Apply the gate on the client**

`src/api.ts`: type `study` and forward `free` from `fetchChannel`. `src/main.ts`: replace `isBlocked` with `isRestricted` using `studyAllowed`; apply `visible()` to home, search, channel and Saved; add the free state to channel cache keys. `src/views.ts` keeps the Saved note via the new predicate.

- [ ] **Step 4: Document and verify**

Add one line to SPEC §2 for the boundary. Update STATUS and DECISIONS. Run `npm run typecheck`, `npm test`, `npm run lint:design`, `npm run build && npm run smoke`, `npm run shots`.

- [ ] **Step 5: Commit**

`git commit -m "feat: apply the study gate across every screen"`.
