# Hand-back: BUILD-001 (dot-matrix extraction)

Candidate: `a8de7db` (base) .. `dd8c754` (head), branch `slice/dot-matrix`
Build packet: BUILD-001 revision 4, sha256 `c5d1666ce5aaca4a25bb55ac3d5fc805b9d38a20274fe7b54919577c6603178d`. Owner approval D-006; the review REV-003 passes `field-kit ready`.
State: **verified locally.** Every planned verification ran through `field-kit verify` on the clean head. The reports are in `.field-kit-runs/`, which is git-ignored and not committed. No CI exists yet. Completion has not been assessed: someone else runs `field-kit-assess`.

| Acceptance ID | Test or observation that exercises it | Verify report | Result |
| --- | --- | --- | --- |
| AC-001 | `checks/pack.mjs`: packs, checks the tarball file list and manifest, installs the tarball into an empty project, then runs `tsc --strict` and an esbuild bundle | `pack.json` (V-001) | pass |
| AC-002 | `checks/e2e/api.spec.ts` "AC-002" | `e2e-api.json` (V-002) | pass |
| AC-003 | `checks/e2e/api.spec.ts` "AC-003" | `e2e-api.json` (V-002) | pass |
| AC-004 | `checks/api-docs.mjs`: 26 exports compared with the README; the quick start type-checks | `api-docs.json` (V-003) | pass |
| AC-005 | `checks/boundary.mjs` AC-005 section | `boundary.json` (V-004) | pass |
| AC-006 | `checks/e2e/bare.spec.ts` | `e2e-bare.json` (V-005) | pass |
| AC-007 | `checks/e2e/grid.spec.ts` "AC-007" | `e2e-grid.json` (V-006) | pass |
| AC-008 | `checks/e2e/grid.spec.ts` "AC-008" | `e2e-grid.json` (V-006) | pass |
| AC-009 | `checks/e2e/parity.spec.ts`, with `DATUM_WORKS` set. 360 frames per layout, worst difference 0/255 | `e2e-parity.json` (V-007) | pass (not skipped) |
| AC-010 | `checks/unit/content.test.ts` "AC-010" (Vitest, Chromium) | `unit.json` (V-008) | pass |
| AC-011 | `checks/unit/content.test.ts` "AC-011" | `unit.json` (V-008) | pass |
| AC-012 | `checks/unit/presets.test.ts` "AC-012" | `unit.json` (V-009) | pass |
| AC-013 | `checks/unit/presets.test.ts` "AC-013" | `unit.json` (V-009) | pass |
| AC-014 | `checks/unit/presets.test.ts` "AC-014" | `unit.json` (V-009) | pass |
| AC-015 | `checks/e2e/lifecycle.spec.ts` "AC-015" | `e2e-lifecycle.json` (V-010) | pass |
| AC-016 | `checks/e2e/lifecycle.spec.ts`, both "AC-016" tests | `e2e-lifecycle.json` (V-010) | pass |
| AC-017 | `checks/boundary.mjs` AC-017 section | `boundary.json` (V-011) | pass |
| AC-018 | `checks/e2e/perf.spec.ts`: 29.9 renders/s, 60.1fps and longest task 0ms, at both CPU x1 and x4 | `e2e-perf.json` (V-012) | pass |
| AC-019 | `checks/e2e/playground.spec.ts` "AC-019" | `e2e-playground.json` (V-013) | pass |
| AC-020 | `checks/e2e/playground.spec.ts` "AC-020" | `e2e-playground.json` (V-014) | pass |
| AC-021 | `checks/e2e/examples.spec.ts` | `e2e-examples.json` (V-015) | pass |
| AC-022 | `checks/boundary.mjs` AC-022 section | `boundary.json` (V-016) | pass |
| AC-023 | `field-kit doctor .` and `npm run check` | `doctor.json`, `check.json` (V-017) | pass |

Not verified, could not be verified, or understood differently:

- **AC-019, timing settings on the canvas.** "Each change shows … on the canvas within 100ms" is checked on the canvas only for the seven settings that change a held frame: colour, glow, brightness, flicker, fringe, glow strength and dot variation. Hold, transition, scramble step, frame cap and afterglow change nothing on a held frame. For those five, the check is that `getSettings()` changes within 100ms.
- **AC-019, messages.** Editing is live, so after an invalid keystroke the display keeps the last *valid* text, which can include partly typed words. The check expects exactly that.
- **AC-007, scramble timing.** The scramble gaps are measured across all glyph changes from a slot's first scrambled glyph to its last, because a scrambled glyph can briefly equal the slot's source or target letter. That matches the review's F-003 wording ("consecutive intermediate glyphs … at intervals of scrambleMs ±15ms") as I read it.
- **AC-018, throttled run.** The CPU x4 run gave the same numbers as x1. The display costs well under a frame, so that is plausible, but the check doesn't independently confirm that the throttling took effect.
- **Order of work.** Tests were not written red-first. The renderer was ported from Datum first, then the checks were written against the spec. Two real defects surfaced that way and were fixed in the code, not the tests:
  - `replay()` left afterglow from before the restart;
  - a repaint while paused used the loop's clock instead of the time on screen.
- **Planted violations.** The boundary check was run against planted violations (a Datum SVG, a "datum" string, a slogan, a `querySelector` call) and failed on all four, then was clean again. No equivalent planted-violation run was made for `pack.mjs` or `api-docs.mjs`.

Scope changes, new decisions or assumptions for the owner:

- Colour settings in the playground are hex text fields, each with a mouse-only colour swatch. A native colour picker can't be operated from the keyboard alone, and AC-019 requires keyboard operation.
- There is a third example (lift indicator) beyond the two required.
- `@types/node` was added as a dev dependency so the Node-side checks type-check.

Known limitations:

- The parity check needs a local Datum-Works checkout (`DATUM_WORKS`). Without one it skips.
- There is no CI workflow. Every run so far is local, on macOS with Playwright Chromium (headless shell build 1194).
- The canvas drawing buffer is fixed at 10 px per dot, as in Datum. It doesn't scale with device pixel ratio.

Next action: an independent assessment (`field-kit-assess`) against this head. Then a push and pull request, if the owner approves.
