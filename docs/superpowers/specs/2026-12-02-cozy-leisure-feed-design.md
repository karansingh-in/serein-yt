# Cozy leisure feed — short design

Owner request (2026-12-02): while the 40-minute window runs, replace the study feed with
a calm rose entertainment feed, change the daily line to "enjoyment time", show only five
new tabs, hide the NEET countdown and Home Screen `+`, and fetch at most 18 videos from
one search. Outside the window nothing changes.

## Decisions
- Scope: only while `freeAllowed()` is true; a window that expires repaints the study feed.
- Tabs in order: All, Big Boss, Bhabhi ji ghar par hai, TMKOC, Indian Politics. The
  Community / Resources / Saved / History links stay put — only subject tabs are replaced.
- One search of 18 videos feeds all tabs. The tab buttons filter those 18 locally by
  keyword. Some tabs can be sparse; that is the accepted cost of one 100-unit call.
- Daily line becomes "enjoyment time"; the feed ends with "Back to studies after this."
  instead of "You're all caught up." The timer itself is the break indication.
- The exam countdown and `+` are hidden by CSS under `html[data-mood='cozy']`; their DOM
  and behaviour are untouched, so the study mode is unchanged.
- Rose tokens, hairlines and the existing sparkle stay. No gradient, shadow, blur, emoji,
  avatar, overlay or bounce; `lint:design` unchanged.
- Added on approval: a short celebration when the window starts. The existing local-only
  sparkle burst gains a few heart-shaped CSS `clip-path` pieces and a quiet centre label
  "enjoyment time" that fades away; no modal, no full-screen takeover, and reduced motion
  skips it. Cross-tab starts still repaint mood without a burst.

## Approach
`config/app.json` gains `leisureQuery` and `leisureTopics` (one entry per tab plus an
`all` entry with the same query). `api/videos.ts` resolves those ids alongside study
topics, requires `free=1`, and keeps the existing 18-per-topic limit and CDN cache.
`src/main.ts`: `renderHome` picks the `all` leisure topic when a window is running and
never issues per-tab fetches; a local `leisureItems(items, tabId)` filter supplies each
tab. `src/views.ts`: `home()`, `tabs()` and `dailyLine()` take a `cozy` flag and render
the alternative tabs/copy. `src/styles.css` hides the two bar controls in cozy mood.
`src/main.ts` repaints when the window expires, not just when it starts or is paused.

## Verification
Unit tests for the local tab filter and both copy variants. Smoke: start the window on
home, require the five tabs, "enjoyment time", hidden countdown and `+`, 18 or fewer rows,
one `q=` API call, a tab narrowing rows without another call, the new ending, and a return
to study tabs/copy after pausing. Full check set; cozy screenshots at phone and iPad sizes.
