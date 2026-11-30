# Search messages and quota care — short design

Owner request (2026-11-30): two exact Hinglish messages, plus three quota reductions —
cached topics first, longer caches with a Refresh action, and a softer Refresh all.
The six-in-one feed was explicitly not chosen.

## Intent and why
The app speaks in the owner's voice when a search cannot be served, and stops spending
quota on things that need no new network call. One search costs 100 units; a cold home
load costs 600. Answering from saved study topics, caching answers longer, and making
"Refresh all" a two-step action remove most accidental spend.

## Decisions
- **Quota message**, verbatim, when the API answers `quota_exceeded`:
  "raat 12 bje ke baad se aur search kr skti ho, sorry agar tum yeh message dekh rhi pr
  free plan me limited searches rehte h, raat tk wait karlo, please. agar nhi ho payega
  toh mujhe msg kro mai youtube allow kr dunga, cutu"
- **Non-study message**, verbatim, only when the study gate removed *every* result of a
  locked query:
  "Shram aati h? yeh pdhai ka time h na. enjoyment ke liye 40:00 ko on krlo"
- **Cached topics first**: any match in the six topic caches answers the query with no
  API call. There is no threshold: one local row is enough, since the owner can force an
  online search. A "Search online" button in the search header does exactly that. With no
  local match, including a cold visit, the app searches online as today.
- **Longer caches**: search answers live 24 hours at the CDN (7 days stale-while-revalidate)
  and 24 hours locally, with up to 20 saved searches (was 6 hours and 8). A "Refresh"
  button on the search screen sends `refresh=1`, which bypasses the CDN and writes a new
  saved answer.
- **Softer Refresh all**: on a subject tab the header button refreshes that one topic
  immediately. On All the first tap reveals an inline confirmation with Refresh all /
  Cancel; the second tap runs the six-topic refresh. No modal or overlay.

## Approach
- `api/videos.ts`: `searchVideos` returns `{ items, reason? }` with
  `reason: 'not_study'` when the list is empty and the gate rejected candidates. The text
  branch honours `refresh=1` with `no-store`; otherwise `s-maxage=86400`.
- `config/app.json`: `limits.searchCacheHours = 24`, `limits.savedSearches = 20`;
  `src/api.ts` types both. `readSaved` gains an optional TTL argument so saved searches
  can outlive topic caches without changing the topic path. Save-trim cap uses the new
  number.
- `src/api.ts`: `fetchSearch(text, sort, free, refresh)` adds `refresh=1` when asked.
  `TopicState` gains `reason?: 'not_study'`.
- `src/main.ts`: search first reads saved answers, then shows local matches; it calls the
  API only when local matches are fewer than five or the owner forces it. The reason is
  carried into the view. The home header renders a direct `refresh` button on a subject
  tab; on All, a first tap reveals `#refresh-confirm`, focuses its confirm button, and
  Cancel/Escape closes it.
- `src/views.ts`: exact message copy in the quota and non-study branches; search header
  gains "Refresh" (when a web answer is shown) and "Search online" (when local rows are
  shown without a web call); `home()` renders the hidden refresh confirmation.
- No change to the study gate, topic queries, or player. No dependency, colour or icon.

## Verification
Unit tests for the `not_study` reason, the new TTL and cap. Smoke for both exact strings;
local-first search spending no API call; Refresh forcing `refresh=1`; the two-step Refresh
all on All, one-step on a subject tab, and Cancel/Escape spending nothing. Full check set
and a few error-state screenshots. `lint:design` unchanged.
