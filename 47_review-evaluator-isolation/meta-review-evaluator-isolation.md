# Metadata: review-evaluator-isolation

| **State** | **Owner** | **Branch** | **Class** | **Priority** |
| --------- | --------- | ---------- | --------- | ------------ |
| `Shipped` | `andrew`  | [none]     | `Heavy`   | `P1`         |

- **Cohort:** `review-right-sizing`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-review-evaluator-isolation.md`
- **Task List:** `tasks-review-evaluator-isolation.md`
- **Review Rubric:** [none]

- **Current Workflow:** [none]
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** [none]


- **PR URL:** <https://github.com/andrewRCr/arc-framework/pull/1534>
- **Completed:** 2026-12-15

## Release Notes Entry

A local review's evaluator now states what it loaded beyond the reviewed source, and `arc review local attest` decides
from that statement whether the review counts. ARC commands no longer run inside a local review's checkout, so an
evaluator working there cannot be handed the author's session state.

### Added

- `arc review local prepare` asks the evaluator for a disclosure of five statements: author-side session files it
  loaded, other reviews it read, where it worked, what it was given beyond the printed instructions, and whether it
  worked on the change. Each statement is required and may be answered "cannot say".
- `arc review local attest` derives one label from the disclosure (independent, a separation failure or an author's
  run) and keeps both, with any acceptance, in the review's receipt. Attest, resume and reduce return a one-line
  account of it.
- `arc review local attest` stops without recording on `disclosure-missing`, `author-run` or `separation-failure`. A
  separation failure is recorded only when attest is given the Owner's acceptance of that exact result.
- In a chunked review every chunk and seam evaluator discloses, the worst label governs, and attest requires the
  disclosure of each report named as assigned from the pass.
- Every ARC command run in a local review's checkout, or in a directory, worktree or repository inside it, exits
  with a refusal that tells the evaluator how to continue its review. Help and version output still answer.

### Changed

- The instructions for a later review pass point to where earlier fixes landed, without the fixed findings' titles.
- Releasing a local review's checkout also removes repositories and worktrees an evaluator created inside it, with
  their registrations, so their branches can be deleted.
- The code-review, review-chunking, review-triage and adversarial-review methods and the session recovery workflow
  describe the disclosure, the stops and how an evaluator continues inside a review checkout.

### Breaking Changes

- A complete local review result must carry the evaluator's disclosure; attest stops with `disclosure-missing` on a
  result without one. Give the evaluator the instructions `arc review local prepare` prints, which ask for it.
- An evaluator that ran `arc` commands inside the review checkout now gets the refusal. Run the project's own
  commands directly there.

## Completion Notes

**Delivered.** A local review's result carries its evaluator's disclosure: five required statements, each answerable
"cannot say", from which ARC derives one label (an author's run, a separation failure, or independent).
`arc review local prepare` prints where the evaluator works, what it discloses, how each finding names its run and how
it continues after a compaction, and gives a successor fixed-finding pointers as locations only. `arc review local
attest` records the disclosure, label and any acceptance in the receipt's one new optional member. Otherwise it returns
`disclosure-missing`, `author-run` or `separation-failure` and writes nothing. A separation failure is recorded only
with the Owner's acceptance of that result's digest on that prepared review. In a chunked pass every contributor
discloses, the worst label governs, and attest checks each report named as assigned from the pass against its writer's
disclosure. Attest, resume and reduce return the disclosure line. One `preAction` hook refuses every command in a
review root, at its top level or in a directory, worktree or repository inside it, and starts a confirming Git call
only where the path has a root's shape. Releasing a root removes repositories and worktrees an evaluator left there,
with their registrations. Both copies of `code-review.md`, `code-review-standard.md`, `review-chunking.md`,
`review-triage.md`, `adversarial-review.md` and `session-recover.md` carry the method text, and ADR-045 (Accepted
2026-12-14) records the decision. About 4,350 added and 360 removed lines across 82 files.

**Deviations.** No amendment. Two criteria are met with a deviation. A path with two or more root shapes starts one
confirming Git process per shape, so a genuine root beneath or overlapping a lookalike place is still found. On hosted
Windows, releasing a root that holds a worktree is not shown, since Git refuses the test fixture's deep path (held
Errand `8840001d`, approved at Task 3.5). Pre-publication review deferred one finding to the Errand capture
`fabadbad`: `attestLocalReviewResult`, which no source calls, records a receipt without attest's disclosure checks.

**Evidence.** Verification at `eac803011c` met all 19 criteria, two with the deviations above. The forced merge gate
passed 23 checks, and CI run 49342583763 passed. The independent criteria pass, 1 of 2, and its two fix-check rounds
found no critical or major defect: pass 1 had 5 fixed, 1 accepted and 1 rejected, round 1 had 4 fixed and 1 accepted,
and round 2's two were fixed by cutting the text back. Pre-publication standard review ran on the delegated local
source, headless Codex `gpt-6.3-astra`, and both of its runs attested independent under this unit's own disclosure.
Pass 1 of 2, whole-target at `c0d78097a4`, found 8 minor defects: 5 were fixed in `f152f3c35a`, 1 was deferred as
above, and 2 were rejected as not defects. Its fix check found 1 minor defect in one of those fixes, a nested worktree
named with a backslash on POSIX, fixed in `a31a6f5456`. The Owner accepted the stop at that head instead of a second
complete pass. At `a31a6f5456` the forced merge gate passed 23 checks, and CI run 49545358517 passed. `main` was
then merged through `bf07a2263d` (`6069b0e109`), resolving one import conflict in `cli.ts`. The Owner selected
`targeted-check` for that movement, on the new-head check (12 passed, 7 reused) and the review-root tests at the merged
head (64 passed), and PR CI run 49555075826 passed there.

---
