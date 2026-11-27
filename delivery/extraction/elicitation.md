# Elicitation record

Request: REQ-001, [request.md](request.md) / [request.json](request.json). Owner chat message, 2026-11-25, Claude Code session in Datum-Works. Includes the pasted planning conversation the owner pointed to ("conversation for contect below").

Outcome and intended user: one public repository holding two separately installable, framework-independent display packages (Phosphor and Dot Matrix), plus a playground. The users are front-end developers who want either display in their own designs, without Datum's housing, logo or site styling.

Existing decisions and code inspected (Datum-Works @ 9dcf5eb):

- `src/components/dot-matrix.ts` is the Dot Matrix renderer (v3, BUILD-006). It is already a framework-independent class with play/pause/replay/destroy, IntersectionObserver and visibility gating, reduced motion, a 30fps cap and pooled residual history. Datum coupling: it queries `[data-dot-pause]` and `[data-dot-replay]` inside its root, hard-codes `matchMedia('(max-width: 600px)')` for the two-line layout, defaults to Datum's messages and mint palette, has 5×7 uppercase glyphs only (A–Z, 0–9, `' ? ! . -` and space), and caps messages at 1–2 lines of 32 characters with at most seven additional messages.
- `src/signal-display/` is the Phosphor engine (WebGL2, BUILD-005/007). The Datum composition is already split out into `datum.ts`. Remaining coupling: a fixed 960×600 reference space with a hard-coded moving light patch, same-origin-only SVG loading, and `fitImage` as the only generic scene. Arbitrary-SVG support has not been tested.
- Datum-Works delivery checks: `delivery/signal-identity/03b-contact-display-v3/checks/` (fidelity, pages, perf) and `04-display-engine/checks/`. The approved Dot Matrix performance bar is AC-407 in `03b-contact-display-v3/build.json`: 25–31 renders/s, page ≥55fps at CPU ×1 and ≥50fps at ×4, longest task ≤50ms.
- The playbook in Datum-Works' CLAUDE.md applies to Datum sites. Whether it applies to this repo's playground is not established (see Q-6).

Known constraints and non-goals:

- The engines stay distinct. Only small utilities are shared (timing, visibility, reduced motion). There is no common rendering engine (request L14).
- Renderer and casing are separate. Casings are showcase examples only (request L16).
- Don't advertise "any SVG" for Phosphor until it works and is tested (request L24).
- Not in this work: React Bits submission, 21st.dev publishing, a shadcn registry, and a separate-repo split (request L26, L30–41).

| Question ID | Material question | Why the answer changes delivery | Answer and source | Blocking? |
| --- | --- | --- | --- | --- |
| Q-1 | Licence, and may Datum artwork be in this public repo? | Sets which files may be committed and what the showcase casing is made from | **MIT. Datum art excluded.** The showcase uses neutral, generated casings and non-Datum content. No Datum brand files in the repo. Owner, 2026-11-25 (AskUserQuestion) | Resolved |
| Q-2 | Package names; publish now? | Sets package manifests, and whether an npm publish (outward-facing) is part of acceptance | **`@fieldcraft-labs/dot-matrix` and `@fieldcraft-labs/phosphor`. Make them publish-ready; the owner publishes.** Owner, 2026-11-25 | Resolved |
| Q-3 | Does Datum-Works switch to the packages? | Pixel parity with Datum would become a hard constraint, and the site would be in scope | **Later, as a separate slice.** Extract and harden first. Owner, 2026-11-25 | Resolved |
| Q-4 | First slice scope | Sets what ships first | **Repo scaffold + Dot Matrix core + playground.** Licence, shared utilities, dot-matrix core (load/update/play/pause/destroy, versioned presets), playground with live controls and preset export, non-Datum examples, lifecycle/performance checks. Phosphor comes next. No React wrapper yet. Owner, 2026-11-25 | Resolved |
| Q-5 | How far should Dot Matrix's text model generalise (lowercase, more glyphs, more lines, custom fonts)? | Sets the glyph data, layout limits and validation errors | Not asked. See A-3, A-4 | No (assumption) |
| Q-6 | Does the Fieldcraft studio playbook govern the playground's look? | Sets the playground's visual and copy decisions | Not asked. See A-7 | No (assumption) |

Proposed assumptions (not facts):

- A-1 Tooling: npm workspaces (`packages/dot-matrix`, `packages/phosphor` later, `packages/shared` as a private workspace package bundled into each published package, `playground/`). TypeScript. ESM build with `.d.ts`. Vite for the playground. Vitest for unit tests. Playwright (Chromium) for lifecycle and performance checks. Field Kit installed in this repo, so `delivery/` follows the same process.
- A-2 Core API shape: `createDotMatrix(canvas, options)` returns a handle with `load(content)`, `update(settings)`, `play()`, `pause()`, `destroy()`, plus `replay()`, `paused` and `render(ms)` for stills and tests. The core owns no buttons and no media-query breakpoints. Callers pass the lines to show; the playground and examples demonstrate responsive line breaks. Reduced motion, offscreen and hidden-tab pausing stay on by default and can be overridden through options.
- A-3 Glyphs: ship the existing 5×7 set. Lowercase input renders as uppercase. Callers can extend or replace the glyph map with their own 5×7 bitmaps. An unsupported character throws a typed error naming the character, as the current code does.
- A-4 Limits: rows, characters per line and message count become configurable, with bounded defaults (lines 1–4, ≤64 characters per line, ≤16 messages) so canvas and history memory stay bounded.
- A-5 Presets: versioned JSON `{ kind: "dot-matrix", version: 1, settings }`. Built-in presets carry neutral names (for example `mint`, `amber`, `red`, `white`). The current Datum values are kept as the `mint` look but not named after Datum. Loading an unknown version or kind rejects with a clear error. Out-of-range numbers are clamped, as the current code does.
- A-6 Performance bar: AC-407's thresholds from Datum-Works (above) are reused for the playground's default example.
- A-7 The playground is a neutral developer tool, not a Datum site. It follows the playbook's general process and accessibility rules but uses no Datum palette, type or assets.

Smallest useful slice: **SLICE-1 dot-matrix**. Workspace scaffold, MIT licence and artwork boundary note, `@fieldcraft-labs/dot-matrix` core with the A-2 API and A-5 presets, a playground (live controls, preset save/export/reload, at least two non-Datum examples, one with a neutral generated casing), and Vitest + Playwright checks for API, presets, lifecycle and performance. Package publish-ready; not published.

Next unresolved decision: Phosphor's generalisation (working sizes, light patch, cross-origin and arbitrary SVG). This is for SLICE-2 and doesn't block SLICE-1.
