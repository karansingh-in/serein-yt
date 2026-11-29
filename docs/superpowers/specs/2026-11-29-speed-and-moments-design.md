# Playback speed and moment pins — short design

Owner request (2026-11-29), approved the same day: remembered playback speed and
timestamp pins inside a lecture, built together.

## Intent and why
A one-shot is long; 1.25× gets through it, 1× is for derivations. Hard moments need to be
findable again without writing notes, which the app deliberately does not have.

## Goals
- A 1× / 1.25× / 1.5× control on Watch, remembered globally in `localStorage`.
- The chosen rate is sent to the embed when it becomes ready and on every video.
- A pin button saves the current second for the open video, capped at 20 pins.
- Pins appear under the player with the time and chapter name where available; tap to
  seek, with a quiet remove control each.

## Non-goals / anti-goals
- No note text, labels typed by the user, new screen, account or API call.
- No script loaded from YouTube; the player UI, ads and branding stay untouched.
- No changes to resume, progress throttle, history or the blocklist.
- No bump to the design linter; no gradient, shadow, blur, emoji or bounce.

## Constraints
- The only command channel available is the existing `postMessage` handshake with
  `{ event: 'command', id: 1, channel: 'widget', func, args }`.
- 1×, 1.25× and 1.5× are the only accepted rates.
- A pin before the player has reported progress must fall back to the resume point or 0.
- `setMaximized()` currently resets the button to "Maximize" on exit; fix to "bda kro video".

## Approach
`speedCommand(rate)` is a pure function in `src/progress.ts`, unit-tested for exact shape.
`readRate()/setRate()` and `readMoments()/addMoment()/removeMoment()` live in `src/api.ts`
with the existing try/catch pattern. `src/views.ts` renders the control and pin list;
`src/main.ts` tracks the last reported position, queues the rate until the player is
ready, and handles the new actions through the existing `data-action` click handler.

## Verification
Unit tests for the command message and rate validation; smoke for rate persistence
across reload, pinning at a synthetic progress point, seeking from a pin, and removing
one; watch screenshots in both themes and sizes.
