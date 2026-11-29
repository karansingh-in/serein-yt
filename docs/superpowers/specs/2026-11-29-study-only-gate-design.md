# Study-only content gate — short design

Owner request (2026-11-29), approved the same day: outside the 40-minute window the app
should allow only study / NEET / PW / test-series videos; inside it, allow everything.

## Intent and why
The feed was already scoped to allowlisted study channels, but search, channel pages and
deep links only rejected the small blocked-title list. One search could still surface
anything embeddable. The owner wants one boundary across every surface.

## Goals
- Outside the window: a video passes only if its channel is allowlisted OR its title or
  description contains a study phrase, and its title never matches the blocked list.
- Inside the window: no channel, keyword or blocked-title gate; anything embeddable works.
- Same rule on the server and on cached client rows, so old answers cannot leak through.

## Non-goals
- Cannot block anything outside this app: Safari, the YouTube site or the embed's own
  suggestion panel stay outside our control.
- No new endpoint, account, dependency or UI control; no change to quota handling.
- No change to the topic queries, which already apply stricter channel and title rules.

## Constraints
- `config/app.json` owns the allowlist, blocked list and new study phrase list.
- `api/filters.ts` is shared by the Vercel handler and the client; `hasPhrase` and
  `hasPrefix` are the existing whole-word and prefix matchers.
- Search and channel saved-cache keys must include the free state so a window's answers
  never serve normal browsing.
- `lint:design` must pass unchanged.

## Approach
`studyAllowed(video, channels, study, blocked)` in `api/filters.ts` is single source of
truth. `api/videos.ts` applies it to search, channel and single-video results, and to
fixtures so local tests exercise the same path, unless `free=1`. `src/main.ts` replaces
`isBlocked` with `isRestricted` using the same function, applies `visible()` to search,
channel, home and Saved, forwards `free` to `fetchChannel`, and includes the free state
in channel cache keys. SPEC §2 gains one line for the broader boundary.

## Verification
Unit tests for allowlisted channel, study keyword, blocked title and free bypass; smoke
plants a non-study video deep link, requires "can't play here" with the window off and
the title with the window on; full check set and screenshots unchanged elsewhere.
