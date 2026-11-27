---
name: field-kit-compile
description: Turn an agreed request into a versioned build packet with quoted acceptance criteria, labelled assumptions and a verification plan. Use before planning or implementing a concrete slice of work.
---

# Compile a build packet

Read `node_modules/@fieldcraft-labs/field-kit/docs/contracts.md`, `node_modules/@fieldcraft-labs/field-kit/schemas/build.schema.json` and the fictional worked example in `node_modules/@fieldcraft-labs/field-kit/docs/example/`. Copy the example's structure, never its decisions or approvals.

Inspect the project's instructions, code boundaries and `field-kit.config.json` (components and their paths). Specify only the scope the owner asked for. Write `<delivery>/<slice>/build.json`:

- **Outcome, scope, non-goals, constraints**, and the components the slice may change (names declared in the config).
- **One observable behaviour per requirement**, with stable IDs, including relevant failure and recovery behaviour.
- **A basis for every requirement:** `request` with the requester's words in `origin.quote`, an owner `decision`, or an `assumption`. Pin the request with `npx field-kit hash <request.json>`.
- **Given/when/then acceptance criteria.** When a criterion restates the request, copy the words verbatim into `quote`. Never present a paraphrase as a quote: a criterion you wrote has no quote, and the handoff says so.
- **A verification for every criterion**, at the right layer (`static`, `unit`, `integration`, `e2e`, `manual`). Describe what will exercise it; Field Kit never runs these descriptions.
- **Open questions, assumptions and real approval records.** A proposed decision is not an owner decision. Never invent approval to pass a gate; leave `approvalDecisionId` null for a draft.

Check with `npx field-kit validate <build.json> --with <request.json> --with field-kit.config.json`. That checks shape and references, not meaning; state semantic doubts separately.

When a material decision is still needed, combine it into one checkpoint with the owner; existing authorisation can satisfy it. Any byte change invalidates a review: increment `revision` for meaningful changes and review the final bytes.
