# Home Screen shortcut — short design

Owner request (2026-11-29): a `+` control that helps put Serein on the iPad Home Screen.

## Intent and why
The app is already installable as a web app on iOS (`apple-mobile-web-app-capable`,
`apple-touch-icon` and a manifest are present). What is missing is a discoverable
affordance. iOS deliberately gives web pages no install API: the only path is Safari's
Share → Add to Home Screen. The control therefore guides, it does not install.

## Goals
- A `+` in the bar, visible whenever the app is not already installed.
- One tap shows the exact two steps, with a small sketch of Safari's Share button.
- An "Open the Share sheet" button calls `navigator.share()` with the app's URL, so
  Add to Home Screen is one tap away when iOS offers it.
- A plain fallback when the Web Share API is missing or fails: copy the URL and say what
  to do with it.

## Non-goals / anti-goals
- No claim that the button adds the icon itself.
- No runtime dependency, no script from another origin.
- No gradient, shadow, blur, emoji, avatar, carousel or toast. The guide is a plain
  hairline-bordered panel in the header, not a modal with a backdrop.
- Do not touch the iframe, the player handshake, the blocklist or the API.

## Constraints
- `lint:design` must pass unchanged; tokens only, no colour literals.
- Bar already holds the free-window pill, countdown and theme toggle; below 600px they
  wrap onto a second row.
- `navigator.standalone` is set by iOS Safari when launched from the Home Screen;
  `(display-mode: standalone)` covers other engines. The `+` is hidden in both cases.
- The Web Share API needs a user gesture and a secure context; both hold in production.

## Approach chosen
Option 3 from the conversation: instructions **and** the native share sheet.
A card alone (option 1) always works but costs two taps. The share sheet alone
(option 2) might not expose "Add to Home Screen" in a web-share sheet, which cannot be
verified from this Windows machine. Doing both keeps the instructions authoritative
and makes the fast path available when the OS offers it.

## Design
- `index.html`: an `icon-btn` with a thin-stroke plus SVG in `.bar__end`, `hidden` by
  default; a `install-guide` panel after `.bar__inner` inside the same sticky header,
  also hidden. Panel: a title, two numbered steps, the Share-button sketch, a primary
  "Open the Share sheet" button, a quiet Close button, and a `role="status"` line.
- `src/main.ts`: unhide the `+` unless installed; toggle the panel, move focus to the
  Share button on open and back to the `+` on close; Escape and a second `+` tap close
  it. Share handler: call `navigator.share({ title, url })`, ignore `AbortError`, and on
  failure copy `location.origin + '/'` to the clipboard with a sentence explaining
  the manual path.
- `src/styles.css`: hairline border, token colours, 16px body, no modal backdrop.
- `scripts/smoke.mjs`: stub `navigator.share`, check the panel, the Share payload and
  that Close/Escape hide it. No real share sheet is opened by the test.

## Size
Small: about 40 lines of code plus a smoke case. No new dependency.
