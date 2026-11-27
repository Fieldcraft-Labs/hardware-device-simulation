# Hardware Device Simulation

Two browser display renderers that simulate physical hardware, each to be published as its own npm package:

| Package | What it simulates |
| --- | --- |
| `@fieldcraft-labs/dot-matrix` | A fixed grid of on/off emitters: 5×7 bitmap characters, scramble transitions and stationary afterglow. Canvas 2D. |
| `@fieldcraft-labs/phosphor` | A continuous phosphor screen: image/SVG layers with spring motion, RGB persistence, distortion and glow. WebGL2. |

The two engines stay separate because their physical models differ. They share only small utilities for timing, visibility and reduced motion. Neither package includes a casing, logo or site styling; casings belong in the playground as examples.

## Status

Pre-release. Nothing is published yet.

`packages/*/src` currently holds the renderers exactly as they were in the Datum Works site (commit `9dcf5eb`), as the starting point for extraction. They are not yet buildable packages. The first slice, Dot Matrix, is specified in [`delivery/extraction/build.json`](delivery/extraction/build.json); Phosphor follows.

## Licence

MIT. See [LICENSE](LICENSE). This repository includes no Datum Works or other brand artwork.

## Process

Work is scoped and checked with [Field Kit](https://github.com/Fieldcraft-Labs/field-kit). See `delivery/`.
