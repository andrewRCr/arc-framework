## Description

### `[ ]` **Let a Shipped singleton's publication refresh settle from the archived work unit**
- _Created:_ `2026-12-03`
- _Id:_ `29dfec4d`

- _Observation:_ for an archived (Shipped) singleton whose publication boundary binds an older subject, review status
  and the integration checkpoint name `arc attest <wu> --new-root`. On a clean index it reports `unchanged` but writes
  a `candidate-review-pending` boundary (singleton boundary recovery preserves publication only for an Integrating
  unit). Status then names `arc review pre-publication <wu>`, which refuses "No active meta record exists" because its
  meta reader (`readAssuranceMeta` in `pre-publication-composition.ts`) looks only for an active record on the
  in-repository backend. The Shipped refresh has no route that reaches settled publication.
- _Reproduced:_ 2026-12-07, in `adopter-install-authority`'s integration (#1466). The checkpoint's typed base merge
  of overlapping `main` movement left publication `candidate-publication-stale` after the archive. `arc attest
  --new-root` returned `unchanged` and re-exported the review copy, and `arc review pre-publication` now composes
  `candidate-publish-ready`. `arc publish` then refuses "Publication requires an Active work unit", and
  `readCandidatePublication` (`checkpoint-composition.ts`) passes only a `publication-pending`,
  `hosted-review-pending` or `delivery-status-required` boundary, which only `arc publish` writes. Only a delivery
  has a shipped arm (`refresh-shipped-delivery`). Any `with-integration` singleton whose base moves with overlap after
  its archive stops here.

- _Approach:_ give the Shipped refresh a continuation that settles publication from the archived state, alongside the
  Candidate-keeping refresh mode in `0c987290`; verify both from a fixture archived singleton through to settled
  status.

- _Captured during:_ the `review-status-continuations` Errand's second complete review pass (deferred finding).
