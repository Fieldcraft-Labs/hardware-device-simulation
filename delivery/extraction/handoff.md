# Implementation handoff: BUILD-001 revision 4

**Status: ready for implementation.** The packet passed Field Kit readiness against its current review. That checks recorded decisions, not who made them.

| Pinned artifact | ID | Revision | SHA-256 |
| --- | --- | --- | --- |
| Build packet | BUILD-001 | 4 | `c5d1666ce5aaca4a25bb55ac3d5fc805b9d38a20274fe7b54919577c6603178d` |
| Feature request (Owner chat message 2026-11-25 (Claude Code session in Datum-Works); target repo https://github.com/Fieldcraft-Labs/hardware-device-simulation) | REQ-001 | 1 | `5c9d9573190b06ada575b21e6436358ffb236c6c38dd42423b32271fff331faf` |

The build packet is the source of truth. If this handoff and the packet disagree, the packet wins; report the mismatch.

## Outcome

A front-end developer can install @fieldcraft-labs/dot-matrix, put the dot-matrix display into their own design on a plain canvas, set its messages and look through a small documented API, and save and reload that look as a versioned preset. A playground shows it working with live controls, preset export and examples that aren't Datum's.

## Scope

- Set up the npm workspace with LICENSE (MIT), README, ARTWORK.md, Field Kit and component paths.
- Create packages/shared: frame-cap timing, visibility (offscreen and hidden tab) and reduced-motion utilities. It is private and bundled into each published package.
- Create packages/dot-matrix (@fieldcraft-labs/dot-matrix 0.1.0): the Datum-Works v3 dot-matrix renderer extracted and generalised behind createDotMatrix(canvas, options) with load, update, play, pause, destroy, replay and render. It has a 5x7 glyph set that callers can extend, versioned presets, typed errors, ESM output with type declarations, and is ready to publish.
- Create playground/ (Vite): live controls for every setting, message editing, preset save, export and import, and at least two examples with content that isn't Datum's. One example sits inside a neutral casing authored in this repo.
- Create checks/: Vitest unit tests and Playwright (Chromium) checks for the API, presets, fixed-grid behaviour, lifecycle, performance, the package contents and the artwork boundary.
- Phosphor: only remove the Datum reference from the doc comment in packages/phosphor/src/index.ts (D-007). Its extraction is the next slice.

## Not in scope

- The Phosphor package or any change to the Datum-Works signal-display engine (next slice).
- React or other framework wrappers, 21st.dev listings, a shadcn registry, or a React Bits submission.
- Publishing to npm. The owner publishes.
- Switching Datum-Works to the package (a later, separate slice).
- Glyph cells other than 5x7, proportional fonts, or a WebGL renderer for the dot matrix.
- Any Datum artwork, wordmark, housing image or site styling in this repository.

## Constraints

- @fieldcraft-labs/dot-matrix has no runtime dependencies and no peer dependencies. Shared utilities are bundled into it at build time.
- The package makes no network requests and touches no DOM outside the canvas it is given, apart from document visibility, IntersectionObserver on that canvas, and the prefers-reduced-motion media query.
- Rendering stays on cached Canvas 2D sprite layers, as in the Datum-Works v3 renderer: no blur filters and no pixel readback during playback.
- No Datum brand artwork files (anything under Datum-Works public/brand/ or design/) are committed. At the head after this slice, nothing under packages/ or playground/ contains 'datum' (any case) or a Datum slogan, and the copied Datum dot-matrix renderer has been replaced by the package source (D-007). The parity check reads the Datum renderer from a local Datum-Works checkout at run time.
- Work happens on a branch and lands by pull request. Nothing is published to npm.

Components in scope: `repo`, `shared`, `dot-matrix`, `playground`, `checks`, `phosphor`. Work outside them is a scope change.

## Open questions and assumptions

- Q-003 (non-blocking): How should Phosphor generalise beyond Datum (working sizes, light patch, cross-origin and arbitrary SVG)?
- Assumption A-001 (accepted, D-005): Tooling: npm workspaces (packages/dot-matrix, packages/phosphor later, packages/shared private and bundled, playground/), TypeScript, ESM build with .d.ts, Vite playground, Vitest unit tests, Playwright (Chromium) checks, Field Kit installed in this repo.
- Assumption A-002 (accepted, D-005): Core API: createDotMatrix(canvas, options) returns a handle with load(content), update(settings), play(), pause(), destroy(), plus replay(), paused, elapsed and render(ms). The core owns no buttons and no breakpoints; callers pass the lines to show. Reduced-motion, offscreen and hidden-tab pausing are on by default and can be overridden through options.
- Assumption A-003 (accepted, D-005): Glyphs: ship the existing 5x7 set. Lowercase input renders as uppercase. Callers can extend or replace the glyph map with their own 5x7 bitmaps. An unsupported character throws a typed error naming it.
- Assumption A-004 (accepted, D-005): Limits are configurable with bounded defaults: 1-4 lines per message, up to 64 characters per line, up to 16 messages.
- Assumption A-005 (accepted, D-005): Presets are versioned JSON { kind: "dot-matrix", version: 1, settings }. Built-in presets have neutral names (mint, amber, red, white); mint keeps the current Datum values without the Datum name. An unknown kind or version is rejected with a clear error. Out-of-range numbers are clamped.
- Assumption A-006 (accepted, D-005): Performance bar: Datum-Works AC-407 (BUILD-006) thresholds apply to the playground's default example: 25-31 renders/s at the 30fps cap, page at least 55fps at CPU x1 and 50fps at x4, longest task at most 50ms.
- Assumption A-007 (accepted, D-005): The playground is a neutral developer tool, not a Datum site. It follows the playbook's general process and accessibility rules but uses no Datum palette, type or assets.
- Assumption A-008 (accepted, D-006): The extraction keeps Datum's treatment: with the mint preset and Datum's three messages, the package draws the same frames as Datum-Works src/components/dot-matrix.ts at commit 9dcf5eb. This makes the later Datum-Works switch (D-003) a drop-in. The Datum renderer and messages are used only inside the parity check, read from a local Datum-Works checkout, and not committed here beyond import commit 77dc3d7, which D-007 keeps in history.
- Assumption A-009 (accepted, D-008): Clarifications from review REV-001 (F-001, F-003 to F-009). Settings are exactly color, glow, brightness, flicker, aberration, glowStrength, pixelVariation, holdMs, transitionMs, scrambleMs, trail and maxFps. A preset is { kind: 'dot-matrix', version: 1, settings, messages? }; built-in presets carry no messages, and loadPreset applies messages only when present. load(messages) scrambles from the characters on screen to the new first message using the normal transition, then cycles the new messages; a single message holds; under reduced motion it switches straight to the settled message. After destroy() every method is a silent no-op, destroyed reads true, and getters return their last values. Checks that drive render(ms) pause the display's own loop first. Unit-layer checks run in Vitest browser mode on Chromium.

Do not resolve these yourself. If you must choose, record the choice as a proposed decision for the owner.

## Requirements and acceptance criteria

### FR-001 (must, `dot-matrix`)

@fieldcraft-labs/dot-matrix builds as its own installable ESM package with type declarations, no runtime dependencies, and a tarball holding only its build output, README, LICENSE and package.json.

Basis: requester's words (REQ-001): "For now, one home with two installable packages gives them independence without duplicating the supporting work.".

- **AC-001**: given a clean checkout after npm ci and npm run build; when packages/dot-matrix is packed with npm pack and the tarball is installed into an empty temporary project that imports createDotMatrix and a preset in a TypeScript file; then the tarball contains only package.json, README.md, LICENSE and files under dist/. package.json has name @fieldcraft-labs/dot-matrix, version 0.1.0, no dependencies or peerDependencies, and is not private. The consumer file type-checks with tsc --strict and bundles with esbuild without resolving any @fieldcraft-labs/shared import
  - Written for this packet, not quoted from the request.
  - Verify with V-001 (integration): checks/pack.mjs runs npm pack, lists the tarball, reads package.json, installs the tarball into a temp directory with a consumer.ts fixture, then runs tsc --noEmit --strict and esbuild --bundle on it.

### FR-002 (must, `dot-matrix`)

A caller drives the display with load, update, play, pause and destroy on a handle returned by createDotMatrix(canvas, options).

Basis: requester's words (REQ-001): "A small, documented API: load content, update settings, play, pause and destroy.".

- **AC-002**: given a display created on a bare canvas in Chromium with the messages ['HELLO'] and the mint preset, in view, and its loop paused for stepping; when load is called with ['GOODBYE'] and the display is stepped past the transition, then update is called with the amber preset's settings and render(ms) is called; then the held characters spell GOODBYE. Lit cell centres match a separate display created with the amber preset and the same messages rendered at the same ms (within 8/255 per channel), and differ from a mint render at that ms by more than 16/255 in at least one channel at most lit centres. The canvas element is the same element throughout
  - Requester's words: "A small, documented API: load content, update settings, play, pause and destroy."
  - Verify with V-002 (e2e): checks/e2e/api.spec.ts loads a fixture page containing only a canvas, counts requestAnimationFrame callbacks named dotMatrixTick, wraps addEventListener and removeEventListener and IntersectionObserver, reads charactersAt(ms), and samples getImageData at cell centres.
- **AC-003**: given a running display; when pause is called, then play, then destroy; then after pause no dotMatrixTick frames are scheduled and the canvas pixels are unchanged over 1s. After play, elapsed resumes from the paused value (within one frame). After destroy no frames are scheduled, the IntersectionObserver is disconnected, every listener it added is removed, destroyed is true, and every later method call is a silent no-op: none throws, schedules frames or changes the canvas
  - Written for this packet, not quoted from the request.
  - Verify with V-002 (e2e): checks/e2e/api.spec.ts loads a fixture page containing only a canvas, counts requestAnimationFrame callbacks named dotMatrixTick, wraps addEventListener and removeEventListener and IntersectionObserver, reads charactersAt(ms), and samples getImageData at cell centres.

### FR-003 (must, `dot-matrix`)

Every public export of @fieldcraft-labs/dot-matrix is documented in its README with a usage example.

Basis: requester's words (REQ-001): "A small, documented API: load content, update settings, play, pause and destroy.".

- **AC-004**: given the built package's type declarations; when its exported names are compared with packages/dot-matrix/README.md; then every exported name appears in the README's API section. The README's quick-start code block type-checks against the package when extracted to a file
  - Written for this packet, not quoted from the request.
  - Verify with V-003 (static): checks/api-docs.mjs lists exports from dist/index.d.ts using the TypeScript compiler API, checks each against the README's API section, extracts the first ts code block and runs tsc --noEmit on it.

### FR-004 (must, `dot-matrix`)

The dot-matrix core is framework-independent and draws only on the canvas it is given, with no casing, CSS, images or Datum content.

Basis: requester's words (REQ-001): "Someone should be able to use the dot display inside their own design without importing Datum’s glass housing, logo or site styling. Keep those as showcase examples.".

- **AC-005**: given the package source and its packed tarball; when they are inspected; then the tarball contains no .css, .png, .webp, .jpg or .svg files. The source imports no framework and calls no querySelector, querySelectorAll, getElementById or createElement other than for offscreen canvases. The strings 'datum', 'WHAT ARE YOU MAKING' and 'IDEAS INTO MATTER' (case-insensitive) do not appear in dist/
  - Written for this packet, not quoted from the request.
  - Verify with V-004 (static): checks/boundary.mjs lists the npm pack tarball, scans packages/dot-matrix/src for import specifiers and DOM query calls, and greps dist/ for the Datum strings.
- **AC-006**: given a page whose body holds only one canvas element styled by the page itself; when a display is created on it with default options; then it renders lit dots on the canvas, adds no elements, classes or styles to the document, and the canvas's CSS size is whatever the page set
  - Written for this packet, not quoted from the request.
  - Verify with V-005 (e2e): checks/e2e/bare.spec.ts snapshots document.documentElement.outerHTML and the canvas's computed width and height before and after createDotMatrix, and samples lit cell centres.

### FR-005 (must, `dot-matrix`)

The display keeps fixed emitters: dot centres never move, each dot is strictly on or off, characters scramble through discrete glyphs then settle left to right, and only newly extinguished dots leave a short stationary afterglow.

Basis: requester's words (REQ-001): "Dot Matrix	Fixed pixel grid, bitmap characters, scramble transitions and stationary afterglow".

- **AC-007**: given a display with the mint preset's timing and three messages of different lengths, its loop paused, driven by render(ms) at 1000/30ms steps through a hold and a change; when its grid, mask and characters are read at hold midpoints and every 5ms through the change; then grid dot coordinates are identical across all messages and through the change. Every mask entry is 0 or 1. Each slot whose character changes shows at least two intermediate glyphs that are neither source nor target. Consecutive intermediate glyphs in a slot change at intervals of scrambleMs ±15ms. The time each changing slot settles on its target never decreases from left to right
  - Written for this packet, not quoted from the request.
  - Verify with V-006 (e2e): checks/e2e/grid.spec.ts drives a display's render(ms) in Chromium and reads its exposed diagnostic state (grid, mask, history, charactersAt), as Datum-Works BUILD-006 checks/pages.mjs did.
- **AC-008**: given the same display, its loop paused, driven through the change; when its residual history is read after each render(ms); then when each residual entry is created, it marks only addresses lit in the signal just replaced and unlit in the new signal. No residual address is lit in the current signal at any later step. Entries older than 420ms are gone. At most five entries exist. With trail set to 0, no entries are created
  - Written for this packet, not quoted from the request.
  - Verify with V-006 (e2e): checks/e2e/grid.spec.ts drives a display's render(ms) in Chromium and reads its exposed diagnostic state (grid, mask, history, charactersAt), as Datum-Works BUILD-006 checks/pages.mjs did.

### FR-006 (should, `checks`)

With the mint preset and Datum's messages, the package draws the same frames as the Datum-Works v3 renderer.

Basis: **assumption** A-008 (accepted).

- **AC-009**: given the package display and Datum-Works src/components/dot-matrix.ts at commit 9dcf5eb (read from a local Datum-Works checkout and mounted in a wrapper element with a canvas, as Datum requires), each on its own canvas with the same messages, both loops paused, in one Chromium page per layout: 1440x900 for the one-line layout and 390x844 for the two-line layout; when both are driven by render(ms) from 0 to 12s at 1000/30ms steps; then every frame's premultiplied mean pixel difference is at most 1/255 and the maximum per-pixel difference at most 8/255
  - Written for this packet, not quoted from the request.
  - Verify with V-007 (e2e): checks/e2e/parity.spec.ts takes the Datum-Works path from the DATUM_WORKS env var, extracts 9dcf5eb's dot-matrix.ts with git show into a temp directory, bundles it with esbuild into the test page, pauses both displays, and diffs the canvases frame by frame at each viewport. Skips with a clear message when DATUM_WORKS is unset; the assessment must cite a run with it set.

### FR-007 (must, `dot-matrix`)

Messages accept lowercase and caller-supplied 5x7 glyphs within configurable limits. Invalid content is rejected with a typed error and leaves the current display unchanged.

Basis: **assumption** A-003 (accepted).

- **AC-010**: given a display showing ['HELLO']; when load is called with ['hello'], then with ['A→B'] after a glyph for '→' has been supplied through options.glyphs; then 'hello' displays the same mask as 'HELLO', and '→' displays the supplied bitmap
  - Written for this packet, not quoted from the request.
  - Verify with V-008 (unit): checks/unit/content.test.ts runs in Vitest browser mode on Chromium (Playwright provider) and compares masks, error types and messages, and pixel buffers before and after.
- **AC-011**: given a display showing ['HELLO'] and a recorded canvas frame; when load is called with an unsupported character ('€'), with five lines, with a 65-character line, or with seventeen messages, and update is called with a non-finite number; then each call throws a DotMatrixError whose message names the problem (for '€' it names the character). The display's characters and canvas pixels are unchanged and it keeps running
  - Written for this packet, not quoted from the request.
  - Verify with V-008 (unit): checks/unit/content.test.ts runs in Vitest browser mode on Chromium (Playwright provider) and compares masks, error types and messages, and pixel buffers before and after.

### FR-008 (must, `dot-matrix`)

Presets are versioned JSON that the playground can export and the engine reloads to the same settings and the same frame. Wrong kinds or versions are rejected without changing the display.

Basis: requester's words (REQ-001): "Versioned presets that the playground can export and either engine can reliably reload.".

- **AC-012**: given a display whose settings and messages were changed from a built-in preset; when toPreset() is serialised with JSON.stringify, parsed, and passed to loadPreset() on a new display, and both loops are paused; then the result has kind 'dot-matrix', version 1, settings with exactly the twelve setting keys, and the messages. getSettings() and the messages on both displays are deep-equal. render(ms) at 0, 2000 and 6000ms gives identical pixels on both canvases
  - Written for this packet, not quoted from the request.
  - Verify with V-009 (unit): checks/unit/presets.test.ts does the round-trip, rejection and clamping cases and compares mint against values copied into the test from Datum-Works 9dcf5eb, with the source line cited in a comment. Runs in Vitest browser mode on Chromium (Playwright provider).
- **AC-013**: given a running display; when loadPreset() receives kind 'phosphor', version 2, a non-object, a setting of the wrong type, or a settings value outside its range; then the first four throw a DotMatrixError naming the field and leave settings and messages unchanged. The out-of-range value is clamped to its bound and reported in the returned warnings
  - Written for this packet, not quoted from the request.
  - Verify with V-009 (unit): checks/unit/presets.test.ts does the round-trip, rejection and clamping cases and compares mint against values copied into the test from Datum-Works 9dcf5eb, with the source line cited in a comment. Runs in Vitest browser mode on Chromium (Playwright provider).
- **AC-014**: given the built-in presets mint, amber, red and white; when each is loaded; then each produces a visibly different core colour at lit cell centres. Mint's settings equal Datum-Works dot-matrix.ts defaults at 9dcf5eb (colour, glow, brightness, flicker, aberration, glowStrength, pixelVariation, holdMs, transitionMs, scrambleMs, trail, maxFps)
  - Written for this packet, not quoted from the request.
  - Verify with V-009 (unit): checks/unit/presets.test.ts does the round-trip, rejection and clamping cases and compares mint against values copied into the test from Datum-Works 9dcf5eb, with the source line cited in a comment. Runs in Vitest browser mode on Chromium (Playwright provider).

### FR-009 (must, `shared`)

The display stops when unseen, hidden or paused, resumes without jumping, and shows a settled still with no frames under reduced motion, through utilities shared from packages/shared.

Basis: requester's words (REQ-001): "Share small utilities for timing, visibility and reduced motion where useful, without forcing a common rendering engine.".

- **AC-015**: given the playground's default example at 1440x900 with dotMatrixTick frames counted; when the display is scrolled out of view, the tab is hidden, and it is explicitly paused, each followed by a return; then no frames are scheduled while offscreen, hidden or paused. Frames stop within 100ms of each. The explicit pause survives scrolling back into view. On each return, elapsed resumes from its stopped value within one frame
  - Written for this packet, not quoted from the request.
  - Verify with V-010 (e2e): checks/e2e/lifecycle.spec.ts uses Playwright scrolling, page.emulateMedia for reduced motion, and a visibilityState override with a dispatched visibilitychange event. It counts dotMatrixTick frames and reads elapsed.
- **AC-016**: given prefers-reduced-motion: reduce emulated before load, then toggled off and on; when the example is shown; then with reduced motion no frames are scheduled and the canvas shows the first message fully settled (cell test). Turning reduced motion off starts playback. Passing respectReducedMotion: false animates regardless
  - Written for this packet, not quoted from the request.
  - Verify with V-010 (e2e): checks/e2e/lifecycle.spec.ts uses Playwright scrolling, page.emulateMedia for reduced motion, and a visibilityState override with a dispatched visibilitychange event. It counts dotMatrixTick frames and reads elapsed.
- **AC-017**: given packages/shared and packages/dot-matrix sources; when they are inspected; then the frame cap, visibility gating and reduced-motion watching are implemented once in packages/shared and imported by dot-matrix. packages/shared has no rendering code (no canvas or WebGL calls)
  - Written for this packet, not quoted from the request.
  - Verify with V-011 (static): checks/boundary.mjs greps packages/shared/src for getContext, CanvasRenderingContext2D and WebGL, and confirms dot-matrix imports the shared modules instead of defining matchMedia, IntersectionObserver or visibilitychange handling itself.

### FR-010 (must, `checks`)

The playground's default example meets the Datum-Works dot-matrix performance bar.

Basis: **assumption** A-006 (accepted).

- **AC-018**: given the built playground's default example in view in Chromium, measured over 5s spanning a hold and a change, at CPU throttling x1 and x4; when renders per second, page frames per second and long tasks are recorded; then renders are 25-31 per second, the page runs at least 55fps at x1 and 50fps at x4, and no long task exceeds 50ms
  - Written for this packet, not quoted from the request.
  - Verify with V-012 (e2e): checks/e2e/perf.spec.ts uses a CDP Emulation.setCPUThrottlingRate, a PerformanceObserver for longtask, a requestAnimationFrame counter, and the display's render counter, as Datum-Works BUILD-006 checks/perf.mjs did.

### FR-011 (must, `playground`)

The playground has a labelled live control for every setting and message, and changes apply to the running display without a reload.

Basis: requester's words (REQ-001): "Playground	Live controls, examples, preset saving and configuration export".

- **AC-019**: given the playground; when each setting control and the message editor are changed by keyboard only; then every key returned by getSettings() has exactly one control with an accessible name. Each change shows in getSettings() and on the canvas within 100ms without a page navigation. An invalid message shows the DotMatrixError text next to the editor, and the display keeps its previous content
  - Written for this packet, not quoted from the request.
  - Verify with V-013 (e2e): checks/e2e/playground.spec.ts enumerates getSettings() keys, finds controls with getByRole and labels, drives them with keyboard input, and checks getSettings(), canvas pixels, navigation events and the error region.

### FR-012 (must, `playground`)

The playground saves named presets, exports the current configuration as a preset JSON file or text, and imports one back.

Basis: requester's words (REQ-001): "Versioned presets that the playground can export and either engine can reliably reload.".

- **AC-020**: given the playground with settings and messages changed from the default; when the configuration is saved under a name, the page is reloaded, the saved preset is selected, then exported to a file, the playground is reset, and the file is imported; then after the reload the saved preset restores the same getSettings() and messages. The exported file parses as { kind: 'dot-matrix', version: 1, ... } and loads in the package's loadPreset() outside the playground. Importing it restores the same settings and messages. Importing a malformed file shows an error and changes nothing
  - Written for this packet, not quoted from the request.
  - Verify with V-014 (e2e): checks/e2e/playground.spec.ts uses Playwright download and setInputFiles, reloads the page, compares getSettings(), and passes the downloaded JSON to loadPreset() on a bare fixture page.

### FR-013 (must, `playground`)

The playground includes at least two examples with content that isn't Datum's, one of them inside a neutral casing authored in this repository.

Basis: requester's words (REQ-001): "Examples using content beyond Datum, plus lifecycle and performance checks.".

- **AC-021**: given the built playground; when its examples are listed and opened; then at least two examples render with messages that contain no Datum wordmark or slogan. At least one sits inside a casing drawn with CSS or inline SVG authored in playground/, with no raster images. Each example's source is shown as copyable code that uses only the public package API
  - Written for this packet, not quoted from the request.
  - Verify with V-015 (e2e): checks/e2e/examples.spec.ts opens each example, reads its messages, checks the casing for img and background-image raster URLs, and confirms the shown source imports only from @fieldcraft-labs/dot-matrix.

### FR-014 (must, `repo`)

The repository has a clear MIT licence and an explicit artwork boundary, and contains no Datum artwork.

Basis: requester's words (REQ-001): "A clear licence and explicit boundaries around included artwork.".

- **AC-022**: given the repository at the candidate head; when LICENSE, packages/dot-matrix/LICENSE, ARTWORK.md and the tracked files are inspected; then both LICENSE files are the MIT text naming Fieldcraft Labs. ARTWORK.md states that the repository includes no Datum or third-party brand artwork, that example casings are original to the repository under the same licence, and that the packages ship no artwork. No tracked file has the same SHA-256 as any file under Datum-Works public/brand/ or design/ at 9dcf5eb. No tracked file under packages/ or playground/ contains 'datum' (case-insensitive), and no tracked file outside delivery/ and checks/ contains 'WHAT ARE YOU MAKING', 'IDEAS INTO MATTER' or "LET'S MAKE IT REAL"
  - Written for this packet, not quoted from the request.
  - Verify with V-016 (static): checks/boundary.mjs compares LICENSE files with the SPDX MIT template, checks ARTWORK.md for the three statements, and hashes git ls-files against hashes of Datum-Works public/brand/ and design/ (from DATUM_WORKS, or a committed list of hashes only). It also greps tracked files under packages/ and playground/ for 'datum', and tracked files outside delivery/ and checks/ for the three slogans.

### FR-015 (should, `repo`)

Field Kit is installed and healthy in this repository, and one command runs all checks.

Basis: **assumption** A-001 (accepted).

- **AC-023**: given a clean checkout; when npm ci, npx field-kit doctor and npm run check are run; then doctor reports no problems. npm run check runs type checking, the unit tests, the static checks and the Playwright checks, and exits 0
  - Written for this packet, not quoted from the request.
  - Verify with V-017 (integration): Run npx field-kit doctor and npm run check through field-kit verify on the clean candidate head.

## What to hand back

Completion is judged per acceptance criterion from evidence, not from a summary. When you finish, provide:

1. The candidate commit and the base it was built on.
2. For each acceptance ID: the test or observation that exercises it (file and test name, or the observation record), and whether it passed.
3. Raw output of the verification runs, executed against the committed candidate with a clean working tree.
4. Every criterion you did not verify, could not verify, or changed your understanding of, stated plainly.
5. Any scope change, new decision or assumption, recorded for the owner rather than applied silently.

A reviewer will assess each criterion independently as proven, partially supported, unverified or failed. A green test run that does not exercise a criterion does not prove it.
