# Playback speed and moment pins Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add remembered 1×/1.25×/1.5× playback and timestamp pins on the Watch screen.

**Architecture:** One extra command over the existing `postMessage` widget channel; two small `localStorage` stores alongside the current ones; the Watch view renders the control and pin list, and the existing `data-action` handler drives both. No dependency, no new route, no API call.

**Tech Stack:** Vite, vanilla TypeScript, CSS tokens, Vitest, Playwright smoke/shots.

**Spec:** `docs/superpowers/specs/2026-11-29-speed-and-moments-design.md`

## Global Constraints
- No runtime dependency, no script from another origin, no new colour literal or font.
- `lint:design` must pass unchanged; no gradient, shadow, blur, emoji or bounce.
- Accepted rates are exactly 1, 1.25 and 1.5; anything else falls back to 1.
- Commands use `{ event: 'command', id: 1, channel: 'widget', func, args }`; player UI and ads untouched.
- Pins hold `{ videoId, seconds, at }`, max 20 per video, no user-written text.
- Smoke and shots serve `dist`: run `npm run build` after code edits before them.
- Before claiming done: typecheck, tests, lint:design, smoke, shots; report screenshot paths.

## Review Focus
1. **Rate applied before the player is ready** — a tap before the handshake must still take effect. Unit test the exact `speedCommand`; smoke plants a rate and reloads.
2. **Pin without progress** — before any `infoDelivery`, the pin must use the resume point or 0, never NaN. Smoke pins on a fresh watch screen.
3. **Corrupt or stale storage** — bad JSON or an unknown rate must not break Watch. Unit test `normalizeRate`; smoke clears storage.
4. **Maximize exit label** — leaving theater mode must restore "bda kro video". Smoke checks the button text after Escape.
5. **Pin cap and removal** — the 21st pin drops the oldest; remove restores the list. Smoke plants 21 and checks count, then removes one.

---

### Task 1: Playback speed

**Files:** `src/progress.ts`, `tests/progress.test.ts`, `src/api.ts`, `src/views.ts`, `src/main.ts`, `src/styles.css`, `scripts/smoke.mjs`, `docs/SPEC.md`

**Interfaces:**
- Consumes: existing `postPlayer`, `player.ready`, `player.pendingSeek`.
- Produces: `speedCommand(rate: number)`, `normalizeRate(value: unknown): number`, `readRate(): number`, `setRate(rate: number): void`.

- [ ] **Step 1: Write failing unit tests**

In `tests/progress.test.ts`, require `speedCommand(1.25)` to equal
`{ event: 'command', id: 1, channel: 'widget', func: 'setPlaybackRate', args: [1.25] }`
and `normalizeRate('1.5') === 1.5`, `normalizeRate(2) === 1`, `normalizeRate(null) === 1`.

- [ ] **Step 2: Run `npm test` and verify FAIL on the missing functions**

- [ ] **Step 3: Implement the pure helpers**

Add `speedCommand` and `normalizeRate` to `src/progress.ts`. Add `readRate`/`setRate` to
`src/api.ts` under `serein:rate` with the existing try/catch.

- [ ] **Step 4: Render and wire the control**

`views.watch()` gains a `.speed` segmented control with 1×/1.25×/1.5× buttons carrying
`data-action="rate"` and `aria-pressed`. `main.ts` reads the rate, queues it until ready,
sends it on the first player message and on a tap, and stores the choice. Fix
`setMaximized()` to restore "bda kro video". Add token-only styles; hide the control in
the maximised stage.

- [ ] **Step 5: Smoke and commit**

Smoke: click 1.25×, require `localStorage` rate and `aria-pressed`, reload, require the
same active control; press maximize, Escape, require the original label. Run
`npm run build && npm run smoke && npm run lint:design`. Amend SPEC §7 with one line for
`setPlaybackRate` over the existing channel. Commit: `git commit -m "feat: remember playback speed"`.

### Task 2: Moment pins and final checks

**Files:** `src/api.ts`, `src/views.ts`, `src/main.ts`, `src/styles.css`, `scripts/smoke.mjs`, `scripts/shots.mjs`, `docs/STATUS.md`, `docs/DECISIONS.md`

**Interfaces:**
- Consumes: `clock`, `parseChapters`, `seekPlayer`, `readProgress`.
- Produces: `readMoments(id)`, `addMoment(id, seconds)`, `removeMoment(id, at)`.

- [ ] **Step 1: Write the failing smoke case**

On Watch, feed a synthetic `infoDelivery` at 600 s, click the pin button, require a
`.moment` with "10:00"; click it and require the active chapter marker to move; remove it
and require zero rows. Plant 21 pins in `localStorage`, reload, require 20.

- [ ] **Step 2: Run `npm run build && npm run smoke` and verify FAIL on the missing pin button**

- [ ] **Step 3: Implement storage and view**

Add the three helpers under `serein:v1:moments:<id>`, capped at 20, newest first.
`views.watch()` gains a pin button beside Save and a `.moments` list below chapters, each
row showing `clock(seconds)` plus the chapter label when one covers that time, with a
quiet remove button. Hide the list in the maximised stage.

- [ ] **Step 4: Implement actions in `src/main.ts`**

Track the last reported position on `player`; on pin use it, falling back to
`resumePoint(id) ?? 0`. Handle `pin`, `seek-moment` and `unpin` in the existing click
handler; seeking reuses `seekPlayer`. Style with tokens only.

- [ ] **Step 5: Full checks and commit**

Add a watch-with-pins shot to `scripts/shots.mjs`. Run `npm run typecheck`, `npm test`,
`npm run lint:design`, `npm run build && npm run smoke`, `npm run shots`. Update
`docs/STATUS.md` and `docs/DECISIONS.md`. Commit: `git commit -m "feat: pin moments inside a lecture"`.
