# Notes: local-review-default

## Design review (draft-design)

Each look is an independent Codex run on a disposable clone, given the artifacts and none of the session's reasoning.
Prompts and reports are kept by content hash in the identity's scratch folder for this unit, under
`adversarial-review/`; reviewed draft versions are kept by content hash under the identity's reviewed versions.

### Loop 1 — ended as re-entered (2026-12-08)

Recorded as the `draft-readiness` pass 1 record, which carries every finding's action and account.

- **Pass 1** (cap 2). 14 findings, graded after verification 2 critical, 10 major, 2 minor. Approved at 1:23 pm CT:
  13 fix, 1 defer (the two `docs/` pages, staged for `docs-content-sweep` as personal inbox capture `8bff136c`).
  Prompt `7f6f0939…`, report `dd16e02f…`, reviewed draft `a1c9bbbf…`.
- **Fix check round 1.** 10 findings, all verified: 2 critical, 5 major, 3 minor, all in pass 1's fixes. Eight fell on
  four decisions that had drawn material findings in both looks: the landing rule, the cancel mark, explicit prepare
  with review off, and this repository's source-list switch. Prompt `bae8b495…`, report `be945f70…`, draft read
  `f3e16b73…`.
- **Decision** (the Owner, 1:43 pm CT): fix all ten by reshaping those four decisions. That is a return to shaping, so
  the loop ended as re-entered with one of its two passes used, and the approval given for pass 2 does not carry.
    - The landing rule became a quiet cutover.
    - The cancel rule left the unit: `2b684c4c` moved to `review-orchestration-right-sizing`'s inbound list, the home
      confirmed by the project manager.
    - `arc review local prepare` refuses on an empty source list.
    - This repository's source-list switch is timed by hand until `review-source-authority`'s `a5a53f8e` lands.
- **For the fresh loop:** its first pass takes this loop's findings as context, labeled as the ended loop's, and not
  its fixes.

### Loop 2 — ended as re-entered (2026-12-08)

Recorded as the `draft-readiness` pass 2 record (the fresh loop's pass 1 of 2). Its `pass` field reads 2 of 2 where 1
of 2 was meant; its report text is right, and the record cannot be rewritten.

- **Pass 1.** 14 findings; 4 critical, 6 major, 4 minor after the author's read. Verification was partial: the record's
  accounts say which findings were read at source. Prompt `f7458c61…`, report `39c606b9…`, reviewed draft `7e43853f…`.
- **Recurrence.** The third consecutive look with material findings on four causes: the landing, the delivery member,
  the off value's exits, and this repository's source-list switch. Material findings by look: 12, 7, 10.
- **Decision** (the Owner, 2:28 pm CT): cut back, not repair.
    - No stored review schema changes in this unit, so there is no cutover. The frontline shapes' removal is open in
      `review-orchestration-right-sizing` (`dc02b5e4`), which puts its timing to the Owner.
    - The removal's rule: the CLI behaves as today's does with no frontline source configured.
    - The default's reach is a work unit delivered as one change and a full-protection Errand. Local review of a
      delivery plan's members is `delivery-rebuild-continuity`'s (`7e76ab20`).
    - This repository's source-list switch is the project manager's to time.
- **Withdrawn:** the landing rule and the quiet cutover; the project manager has dropped both from its notes.

### Loop 3 — ended as re-entered (2026-12-08)

Recorded as the `draft-readiness` pass 3 record (the third loop's pass 1 of 2).

- **Pass 1.** 12 findings: 4 critical, 5 major, 3 minor. Verification was partial; the record's accounts say which
  findings were read at source. Prompt `a592e5e8…`, report `f4f5dca7…`, reviewed draft `3cb9202a…`.
- **Recurrence.** The fourth consecutive look with material findings on the lane's removal: 12, 7, 10, 9.
- **Decision** (the Owner, 3:13 pm CT): split. This unit keeps the default; the removal was extracted to
  `frontline-lane-removal`, which starts with a version boundary for stored review state. The cut landed at 3:23 pm
  CT through the decomposition workflow.
- **Carried forward:** the removal's findings from all three loops are evidence in that unit's draft. This unit took
  two fixes of its own: the delivery-plan block with its remedy, and the narrowed off-value claim.

### Probes kept from the review

- With `review.standard_sources: []` on a throwaway full-protection Errand: `arc review local prepare`, `attest` and
  `reduce` succeeded, and `arc review resolve` naming that attempt failed with "attempts must be an ordered unique
  subsequence of configured sources".
- Surviving files import 63 exports from 27 lane-named modules at `a6cb1bece0`, counted from every import of a
  lane-named module by a file that is not lane-named.

---
