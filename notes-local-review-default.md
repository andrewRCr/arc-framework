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

### Probes kept from the review

- With `review.standard_sources: []` on a throwaway full-protection Errand: `arc review local prepare`, `attest` and
  `reduce` succeeded, and `arc review resolve` naming that attempt failed with "attempts must be an ordered unique
  subsequence of configured sources".
- Surviving files import 63 exports from 27 lane-named modules at `a6cb1bece0`, counted from every import of a
  lane-named module by a file that is not lane-named.

---
