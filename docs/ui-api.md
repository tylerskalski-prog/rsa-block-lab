# UI contract for milestones M2–M5

This contract is binding for every helper who builds a view or the app build. The specification is the plan doc "RSA Block Lab v3 Plan" (UI and visual design, 3D scene and renderer, Lessons and quiz, Security, Platform and delivery). The core API is in `docs/m1-api.md` and README Section 5. Where this file and the plan disagree, the plan wins; report the disagreement and do not guess.

## 1. Files and ownership

| Owner | Files (touch only these) |
|---|---|
| Coordinator (done) | `index.html`, `css/app.css`, `js/app.js`, `js/ui/dom.js`, `js/ui/store.js` |
| U1 3D machine | `js/ui/svg.js`, `js/ui/scene3d.js`, `js/ui/view-machine.js`, `tests/t11-scene3d.test.js` |
| U2 Keys | `js/ui/presets.js`, `js/ui/worker.js`, `js/ui/view-keys.js` |
| U3 Crypto and Text | `js/ui/view-crypto.js`, `js/ui/view-text.js` |
| U4 Learn and Quiz | `js/ui/lessons.js`, `js/ui/view-learn.js`, `js/ui/view-quiz.js` |
| U5 PWA and build | `manifest.webmanifest`, `sw.js`, `icons/*`, `tools/build.js`, `tests/t10-source-scan.test.js`, `tests/ui/ui-check.js` |

If you need a change to a coordinator file, say so in your final report; do not edit it.

## 2. Script rules (all files)

- Classic scripts with the IIFE pattern of `js/core/bigmath.js`; attach to `root.RBL.<name>` (views attach nothing; they call `RBL.ui.registerView`). No ES modules.
- `index.html` loads, with `defer`, in this order: core files, `dom.js`, `store.js`, `svg.js`, `scene3d.js`, `presets.js`, `worker.js`, the views, `app.js`. Read other modules at call time.
- **Prohibited:** `eval`, `new Function`, string `setTimeout`, `document.write`, `Math.random`, `fetch`, `XMLHttpRequest`, inline `<script>`, `style="…"` attributes in HTML strings, `on*=` attributes in HTML strings. Assigning `innerHTML` is allowed only through `RBL.dom.setHTML(node, RBL.dom.html\`…\`)`, which escapes every value. Setting `element.style.x` from JavaScript is allowed.
- **Exact values.** Every number shown to the user is computed with `BigInt` or exact helpers (`bigmath.ratio`, `ratioText`, `shorten`), or is a timing measured with `performance.now()` and shown with its n. No `toFixed` on computed results. Pixel coordinates may be floats.
- The Content Security Policy in `index.html` forbids inline scripts and inline style attributes; everything must work under it from `file:///`.

## 3. View interface

A view file calls, at load time:

```js
RBL.ui.registerView('keys', {
  mount(host, ctx) { /* build DOM inside host (a <div>); keep references */ },
  update(state, changed) { /* re-render the parts that depend on the changed state keys */ },
  unmount() { /* remove listeners on window/document, stop timers, cancel work */ },
});
```

Route names are fixed: `keys`, `machine`, `crypto`, `text`, `learn`, `quiz` (hash routes `#keys` and so on).

`ctx` provides:

| Member | Meaning |
|---|---|
| `ctx.state` | The live state object (read-only for views; change it with `setState`). |
| `ctx.setState(patch)` | Shallow-merges `patch`, recomputes the key when `inputs` or `mode` change, saves preferences, and calls every view's `update(state, changedKeys)`. |
| `ctx.subscribe(fn)` | Extra listener; returns an unsubscribe function. Remove it in `unmount`. |
| `ctx.go(route)` | Navigate to a view. |

State fields:

| Field | Type | Meaning |
|---|---|---|
| `inputs` | `{ p, q, e }` decimal strings | What the user typed or a preset loaded. Set the whole object: `setState({ inputs: { p, q, e } })`. |
| `mode` | `'phi'` or `'lambda'` | Machine modulus M. |
| `key` | object or `null` | `RBL.rsa.deriveKey(...)`'s `key` when valid (includes `machine`, the full `RBL.machine.run` trace). |
| `errors` | array | `deriveKey` errors when invalid (`{ field, code, message, fix, suggest }`). |
| `step` | Number | Current machine step index, 0-based (`0 … key.machine.K − 1`). Reset to 0 when the key changes. |
| `message` | decimal string | Crypto view message m. |
| `text`, `pad` | string, `'none' | 'toy' | 'oaep'` | Text view input and padding mode. |
| `camera` | `{ yaw, pitch, zoom }` | Shared 3D camera (degrees). Saved in preferences. |
| `theme` | `'system' | 'light' | 'dark'` | Managed by the shell. |
| `route` | string | Current view. |

## 4. DOM helpers (`RBL.dom`)

`el(tag, attrs, ...children)`, `append`, `clear`, `$`, `html` (escaping tagged template), `raw`, `setHTML`, `esc`, `bigNum(n, { label })` (shortened number chip with tap-to-expand and Copy), `copyText`, `toast(text)`, and `runChunked(generator, { sliceMs: 50, onProgress, signal })`, which drives a core generator (`primes.generateKeySteps`, `machine.distributionSteps`) in 50 ms slices and resolves with its return value.

## 5. Styling

Use the classes in `css/app.css`: `card`, `grid-2`, `row`, `field` (with `label`, `input`, `.error`), `btn`, `btn ghost`, `seg` (segmented buttons with `aria-pressed`), `big`, `kv` (definition list), `flag` / `flag bad` / `flag good`, `table-wrap`, `note`, `placeholder`, `scene`. Colours come only from the CSS custom properties; in SVG, read them with `getComputedStyle(document.documentElement).getPropertyValue('--tile-1')` and re-render when `theme` changes. Never hard-code a colour in a view. Tap targets are at least 44 × 44 px. The page body must never scroll sideways at 360 px; wide tables go inside `.table-wrap`.

## 6. Accessibility

Every control is reachable by keyboard and has a visible focus ring (provided). Every SVG drawing has `role="img"` and an `aria-label` that states what it shows in words. Step sentences live in an `aria-live="polite"` element. Respect `prefers-reduced-motion`.

## 7. Testing

- Node unit tests go in `tests/` and run under `node --test` (no directory argument). Keep each suite under 60 s.
- Browser checks use Playwright: `const { chromium } = require('playwright'); const b = await chromium.launch();` (installed; do not install anything). Load `file://<repo>/index.html#<route>` at 390 × 844 and 1280 × 800, in light and dark (`page.emulateMedia({ colorScheme: 'dark' })`). Required: no `pageerror`, no console error other than missing files owned by another helper, `document.documentElement.scrollWidth` equal to the viewport width.
- Do not commit, push or change branches. The coordinator integrates.
