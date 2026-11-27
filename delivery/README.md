# Delivery contracts

This folder holds this project's Field Kit contracts: what was asked for, what was agreed, and the evidence that it was built. One folder per slice of work:

```text
<slice>/
  request.json     the request, captured verbatim (field-kit intake)
  build.json       the agreed specification: requirements, acceptance criteria, verification plan
  review.json      a review of the exact build bytes
  handoff.md       the implementation handoff (field-kit handoff)
```

Execution reports and assessments are evidence about a specific commit. Keep them out of the committed tree (for example in an ignored `.field-kit-runs/` folder) or in CI artifacts.

Run `npx field-kit --help` for commands, and see the Field Kit skills installed alongside this project for the procedures.
