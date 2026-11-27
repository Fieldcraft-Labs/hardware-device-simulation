---
name: field-kit-challenge
description: Review a build packet against its request, owner decisions and the existing code, producing findings bound to the exact packet bytes. Use before approving a slice for implementation or after a material scope change.
---

# Challenge a build packet

Read `node_modules/@fieldcraft-labs/field-kit/docs/contracts.md` and `node_modules/@fieldcraft-labs/field-kit/schemas/review.schema.json`.

Read the request, the owner's decisions, the relevant code and the packet. Check that:

- each criterion actually tests its requirement, and quoted criteria still mean what the requester said;
- *written* criteria (no quote) and assumptions are justified, because that is where specifications drift;
- requirements serve the stated outcome, and nothing material is missing, contradictory or out of scope.

Write findings tied to requirement IDs: the issue, why it matters, severity (`blocker` or `advisory`) and what would resolve it. Do not invent findings to fill a quota or add speculative scope. Label self-review honestly; a separate context or model is not proof of independence.

Save `<delivery>/<slice>/review.json` pinned to the packet's ID, revision and `npx field-kit hash`. An empty findings list is legitimate after a real review. Mark a finding resolved only after checking the correction; accepting a risk needs an owner decision and rationale. Never weaken a criterion or drop contrary evidence to pass a gate.

Allow one targeted correction pass; a second must address a named remaining issue. Stop if new owner input is needed. Re-review changed bytes, then:
`npx field-kit ready <build.json> <review.json> --with <request.json> --with field-kit.config.json`

Report what you checked and what remains uncertain. A passing gate does not authenticate the approval or authorise merging or deployment.
