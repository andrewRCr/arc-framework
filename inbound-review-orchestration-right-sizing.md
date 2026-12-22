# Inbound

## Inbound

### `[ ]` **Name each verification check by what the session did, not as the author's**

- _Shapes:_ `` `the verification workflow that replaces verify-design-unit, and the review methods' author-check wording ``
- _Created:_ `2026-12-21`
- _Id:_ `4cd02f36`

  the workflow cutover rewrites (the Phase 7 tasks that replace verify-design-unit, and the author check on the
  in-scope path)`
- _Observation:_ `verify-design-unit` calls itself the implementer's validation pass, and its checks are named an author
  check and an author criteria walk. Under delegated builds, the session that verifies a unit often did not build it:
  `local-review-default` was built by delegated runs and verified by a fresh session. To a reader outside the project
  the text then says something untrue about who did what. This text ships, and this unit is about to write its
  replacement.
- _Approach:_ in the text this unit writes, name each check by what the session did, using the runner labels
  `source-grounding` defines (author-run, separation failure, incidental exposure, independent). Keep "author" where
  it means the side accountable for the work, which keeps judgment under delegated builds, and never use
  "implementer" or "author" to imply that the verifying session wrote the change. Wording only: whether a non-builder's
  code check shrinks, and what the independent criteria read adds after a fresh session's walk, stay with
  `verification-falsification-contract` (`89c501a9`) and `workflow-eval-harness` (`faee005e`).
- _Captured during:_ `local-review-default`'s verification, 2026-12-21.
