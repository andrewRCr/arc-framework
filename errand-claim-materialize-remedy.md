## Description

### `[ ]` **Name the right materialize command when a checkout's claim is missing**

- _Created:_ `2026-12-22`
- _Id:_ `a8b0f01c`

- _Kind:_ Fix
- _Area:_ Storage and sync
- _In the personal inbox since:_ `2026-12-15`

- _Observation:_ When a checkout has no active, bound claim, the projection's refusal says to "materialize the intended
  work item here with arc materialize" (`missingClaim` in `lib/store/projection/adoption-claim.ts`). `readLiveClaim`
  reaches that remedy for design units and Errands alike, but `arc materialize` takes only a design unit, and without
  `--here` it creates a separate worktree instead of binding this one. An Errand needs `arc errand materialize <slug>`.
  Someone recovering an Errand's checkout is sent to a command that cannot help.
- _Approach:_ Where the marker names its subject, give that subject's command: `arc materialize <slug> --here` for a
  design unit, `arc errand materialize <slug>` for an Errand. Where it names none, name both. Check whether an Errand can
  be bound in place at all before promising "here".
- _Captured during:_ `naming-conventions`' verification, 2026-12-10. The text is the same on `main`.
