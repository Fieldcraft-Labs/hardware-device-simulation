# Agent instructions

This project uses [Field Kit](https://github.com/Fieldcraft-Labs/field-kit) so that what gets built is what was asked for. Follow the Field Kit skills (in `.agents/skills/` and `.claude/skills/`) when scoping, handing off or checking work: capture the request verbatim, specify it in `delivery/<slice>/`, get the owner's approval, and assess each acceptance criterion against evidence. Components and the paths they own are in `field-kit.config.json`. Don't edit the installed skills.

Boundaries:

- Keep the dot-matrix and phosphor engines separate. Share only small utilities (timing, visibility, reduced motion) through `packages/shared/`.
- Packages contain renderers only: no casings, logos, site styling or artwork.
- Never commit Datum Works or other brand artwork (MIT licence, owner decision D-001 in `delivery/extraction/build.json`).
- Don't publish to npm; the owner publishes.
