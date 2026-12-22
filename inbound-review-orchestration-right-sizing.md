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

### Amend the plan for the archive that now follows the merge

- _Shapes:_ `§ Throughline item 6, D1.2, D2.11, D2.12`
- _Created:_ `2026-12-22`
- _Id:_ `c42399ca`

- _Observation:_ Since `399a47394b` (#1571), `archive.cadence: with-integration` archives a unit after its merge is confirmed, not before the checkpoint. The spec states the old order as a decision in § Throughline item 6, D1.2 (a late criteria read's record), the paragraph on removing in-flight records ("Archived is not landed"), D2.11 (a fix after publication; "The archive's place") and D2.12 ("The merge calls closeout"). Open tasks 6.2.b, 6.3.b, 6.3.c, 7.3.c, 7.3.d and 7.4 build on it.
- _What the checkpoint requires now:_ under either cadence, a unit that is `Integrating` in active placement with its completion notes written. Under `with-integration` it still accepts a unit already `Shipped` in completed placement, so work archived ahead of its merge can land. The readiness check follows the same rule. `lifecycle-incomplete` now means that the unit is neither of those, or that its completion notes are missing or malformed. It no longer means that the archive is owed: its remedy says to compose the missing artifacts, or publish a unit that is not `Integrating` yet, and must not run the archive.
- _What archives, and how it is retried:_ the integration workflow runs `arc archive <unit> --pr-url <url>` once `arc integrate merge` returns `merged / complete`, or on a resume that finds the head already merged. A merge counts only on the project's `branch.base`: `arc integrate merge` reads an existing merge as done only on the approved branch, and the workflow checks `candidate.baseRefName` on a `merged-at-head` result. The merge verb itself does not archive; it records the landing commit on the unit's record, and the archive then asks nothing. If the archive fails or the session ends first, the unit stays `Integrating`, session start reports `merged-needs-archival`, and rerunning `arc archive` finishes it. Once the archive has run, the unit has no branch in `arc locus`, so integration resumes from the pull request saved in the archived meta. The merge approval covers the archive.
- _`arc archive` can now stop:_ with no landing commit on the record it changes nothing, names the units it would release, and asks for `--yes`. The workflow passes `--yes` only for a merge it confirmed on the host, an unwritten landing link, or a unit with no pull request.
- _A late read or a late fix:_ the unit is active and `Integrating` until its merge is confirmed. So the reason given in D1.2 for writing the record before the archive goes, and a fix after publication lands on an active unit: D2.11's errata case arises only after the merge. "Archived is not landed" no longer holds for a unit archived by the workflow, but does for one archived by hand with `--yes`.
- _Dependents:_ a `Depends On` entry is dropped only when the unit it names has shipped, so a dependent stays blocked until the merge.
- _Files both branches change:_ `src/scripts/integration/checkpoint.ts` and `merge-composition.ts`, `src/handlers/lifecycle.ts`, `src/handlers/abandon-store.ts`, `src/cli.ts`, and the tests `integrate-base-movement.e2e`, `command-surface-documentation`, `review-readiness-store-binding`, `checkpoint`, `errand-merge-composition` and `change-request`.
