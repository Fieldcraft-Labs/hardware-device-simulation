# Hardware Device Simulation

Two browser display renderers that simulate physical hardware, each to be published as its own npm package:

| Package | What it simulates |
| --- | --- |
| `@fieldcraft-labs/dot-matrix` | A fixed grid of on/off emitters: 5×7 bitmap characters, scramble transitions and stationary afterglow. Canvas 2D. |
| `@fieldcraft-labs/phosphor` | A continuous phosphor screen: image/SVG layers with spring motion, RGB persistence, distortion and glow. WebGL2. |

The two engines stay separate because their physical models differ. They share only small utilities for timing, visibility and reduced motion. Neither package includes a casing, logo or site styling; casings belong in the playground as examples.

## Status

Pre-release. Nothing is published yet.

- `packages/dot-matrix`: `@fieldcraft-labs/dot-matrix` 0.1.0, ready to publish. See its [README](packages/dot-matrix/README.md).
- `packages/shared`: internal timing, visibility and reduced-motion utilities, bundled into each package.
- `packages/phosphor`: the phosphor renderer as it was in the Datum Works site, waiting to be extracted (next slice).
- `playground`: live controls, preset save/export/import, and examples.

## Develop

```sh
npm install
npm run dev        # playground at http://localhost:5173
npm run check      # type-check, build, unit, static and browser checks
```

The browser checks need Playwright's Chromium (`npx playwright install chromium`). The Datum parity check runs only when `DATUM_WORKS` points to a Datum Works checkout; otherwise it is skipped.

## Licence

MIT. See [LICENSE](LICENSE). This repository includes no Datum Works or other brand artwork.

## Process

Work is scoped and checked with [Field Kit](https://github.com/Fieldcraft-Labs/field-kit). See `delivery/`.
