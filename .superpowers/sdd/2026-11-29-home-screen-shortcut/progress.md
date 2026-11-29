# SDD ledger — plan: docs/superpowers/plans/2026-11-29-home-screen-shortcut.md

Pre-flight: Task 2 consumes #install and #install-guide from Task 1; both are static ids in index.html, no signature conflict. Task 1 sets visibility in main.ts; Task 2 adds handlers to the same elements. No conflict.

Task 1: Ruling: the plan said no CSS was needed for the button, but `.icon-btn { display: grid }` overrides the browser's `[hidden]` rule, so the button stayed visible in standalone mode. Added `.icon-btn[hidden] { display: none }` — cost: none; without it the guide would be offered to an installed app.
Task 1: complete (tests: npm run smoke → smoke ok; npm run typecheck → clean)

