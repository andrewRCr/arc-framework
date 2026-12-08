# Inbound

## Inbound

### `[ ]` **Read the review response port's listings once a command**
- _Shapes:_ `§ The head-bound model — each exact-head fact is read once per command and passed down, where 30b7936f is folded`
- _Created:_ `2026-12-08`
- _Id:_ `86c2932a`

- _Observation:_ the review response port (`createReviewResponsePort`) lists review records on each call: 582
  listings plus 1,164 identity `config` reads in `review-status-base-movement`, 5.6% of that suite's starts with
  about 4.9% saveable, and none in `pre-publication-delta` (measured 2026-12-07 at `00c64171` with
  `git-read-reuse`'s counter). `git-read-reuse` dropped a held-outcomes listing from its design because invalidating
  on writes through the ports misses review records committed straight to the store: `native-review-successor` and
  `native-terminus-persistence` commit through `store.batch` and `store.write`.

- _Approach:_ whichever review listings the head-bound model keeps, read each once a command and pass it down,
  fresh under a review lock. `store-cross-call-sharing` rejected the alternative, a per-repository write epoch
  (2026-12-08): a counter kept across calls outlives a command.

- _Captured during:_ `store-cross-call-sharing`'s planning pass, from its inbound entry `65f7ae1d`.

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

- _Captured during:_ `local-review-default` draft-design, design review (fresh loop, pass 1), 2026-12-08; the home
  confirmed by the project manager.

