# Tap feedback — short design

Owner request (2026-11-29): make every tap feel alive and expressive; chose option A,
"squish and tilt", over a bouncy pop on release.

## Intent
One person on an iPad should feel that every touch was received, without turning the
calm interface into a toy. The feedback is a brief physical acknowledgement, not a
decoration.

## Goals
- Every link and button responds to `:active`.
- Buttons, tabs and pills scale to 0.96 with a 1° tilt; cards and rows scale to 0.985 and
  drop their hover lift.
- 120 ms transform transition; `prefers-reduced-motion` removes the transform entirely.

## Non-goals
- No bounce or overshoot: SPEC §5.2 still bans it.
- No emoji, gradient, shadow, blur, new colour or dependency.
- No change to the player, the API, the router or the copy.
- No new icon or component.

## Constraints
- `lint:design` must pass unchanged.
- SPEC §5.6 forbids `transition: all`; name `transform` explicitly.
- Existing hover transforms on `.card` and button colour transitions must keep working.

## Approach
Append active-state rules after the existing hover rules so press beats hover:
`:is(a, button):active { transform: scale(0.985) }`,
`:is(button, .tab):active { transform: scale(0.96) rotate(-1deg) }`,
`.card:active, .row:active { transform: translateY(0) scale(0.985) }`.
Add `transform 120ms var(--ease)` to the controls that do not already transition it,
and add a `transform: none !important` rule inside the existing reduced-motion block.

## Verification
Smoke: press and hold a card, require a non-`none` computed transform, then release away
from the card so no navigation happens. Run the full check set and report screenshots.
