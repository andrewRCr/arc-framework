# Inbound

## Inbound

### `[ ]` **Drop the frontline shapes from stored review schemas when review records are reshaped**
- _Shapes:_ `§ Design, The head-bound model (the stored record shapes and their cutover)`
- _Created:_ `2026-12-08`
- _Id:_ `dc02b5e4`

- _Observation:_ `local-review-default` removes the frontline lane's behavior and leaves every stored review schema
  as it is, so old and new CLIs read each other's records and the removal needs no cutover (the Owner, 2026-12-08,
  2:28 pm CT). Three design-review looks showed that narrowing those schemas there has no closed set of readers and
  writers: the removal branch's own review runs the new parsers before landing, `prepareLocalReview`'s source sweep
  parses other owners' pending records, lifecycle verbs write and read the same records, and an archived unit with an
  open pull request still reads its own.

- _Observation:_ what is left behind, at `a6cb1bece0`. Following schema imports from the stored review kinds and the
  in-flight record reaches seven lane-named modules, 943 lines: `kinds/review/outcome/frontline.ts`,
  `core/frontline-admission.ts`, `core/portable-frontline-admission.ts`, `core/frontline-response-binding.ts`,
  `policy/frontline-outcome.ts`, `policy/frontline-semantic.ts` and `policy/frontline-source.ts`. The integration
  boundary also stores two optional `FrontlineResolveRequestSchema` values (`policy/frontline-command-schema.ts`).
  In shared schemas: the `lane` enum's `frontline` value, the policy request's `frontlineActive`, the routing reason
  `frontline-inactive`, and the decision's `lane-skip` choice. After that unit lands nothing writes a frontline-lane
  record; standard-lane records still carry `frontlineActive: false` and the reason.

- _Approach:_ remove these in the same change that moves review records onto the head-bound model, under that
  change's cutover, so the records are reshaped once. It cannot run before `local-review-default` lands.

- _Observation:_ `review-orchestration-right-sizing` does not take this (the Owner, 2026-12-08, 2:45 pm CT). Its rule
  is that stored review shapes only gain, so it has no cutover to ride: a removal breaks a newer CLI on older records
  in the places `local-review-default`'s reviews named, and every standard-lane record still carries `frontlineActive:
  false`. The natural home is the one reset of development state before the first public release, when no older record
  remains to read.

- _Captured during:_ `local-review-default` draft-design, design review (fresh loop, pass 1), 2026-12-08; the home
  confirmed by the project manager.

