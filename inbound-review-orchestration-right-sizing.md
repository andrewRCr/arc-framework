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

