# Notes: Autonomy Levels

## Planning review history

### Draft, pass 1 of 3 (2026-12-23)

- **Reviewed:** `draft-autonomy-levels.md` at `66140d68261e517dc23a49ca8253660b686e945b8789d897e44356ea0be53e1e`, by an
  independent reviewer in a disposable clone. Verdict: not formalization-ready.
- **Rubric:** draft readiness, proportionality, design audit and source grounding, with this repository's grading bar
  for design reviews.
- **Result:** 28 findings, graded by the reviewer as 8 critical, 16 major and 4 minor, and verified against source as 14
  major and 14 minor. None was refuted. All 28 fixed. Every finding originates in the original draft.
- **Shared causes:**
    - `grant-reads-review` (F1, F5, F6, F7, F9): the draft restated review's rules in its own words. Settled as one
      rule: what review owes is review's own answer, a finding counts at the reviewer's grade, and a riding finding is
      read as a decline the person approved, except that the merge waits and nothing is sent to the host.
    - `confirmed-tier` (F13, F14, F15): the confirmation follows what is handed over. The confirmed tier is
      `merge-ready` and above and an Errand's grant; the ceiling and a personal default treat it as one;
      `implementation` is outside it and shows review's terms.
    - `spend-at-launch` (F2, F8): replay safety covers ARC's own records in one store; two windows ARC cannot witness
      are stated as limits.
- **Tags:** new design for F1, F5, F6, F7, F9, F13, F14 and F15; local correction for the other twenty.
- **Decisions taken with the set:**
    - Part 1's review work (the fix-authorization arm, the reviewer's-grade policy, the riding mark and its readers, the
      limits on passes and fix reads) becomes a design unit of its own, built right after part 1, on size: with the arm
      named, part 1 was forecast at 20 to 26 hours. Until that unit lands, a granted Errand still asks at each review
      round that has findings.
    - ADR-018 is superseded together with ADR-017 by the record written with `interlock-release-refinement`'s build,
      and ADR-030 takes a cross-reference.
    - No return to shaping was offered: both rules state what the draft already implied.
- **Folds outside this unit's draft:** `draft-errand-merge-release.md` (the review condition reads a recorded look at
  the exact head; all 43 replayed merges have one), `cohort-approval-flow-refinement.md` (who builds the arm; the ADR
  anchors), and entry `e965717d` on `unit-scoped-review`'s inbound list (three additions for part 2's spec).
- **Corrections while folding:** the report named `runLocalPrepare`, which does not exist; the fold names
  `prepareLocalReview`. A pointer in § Errands was updated for the inserted bullet, "upper tier" reads "confirmed tier"
  in two more bullets, and § Grooming Status gained one sentence.
- **Folded version:** `3b43582021d5662cbffa408f39e3332c85b9bdc0f593fdafd16ab9841e03d876`.
- **Fix check, round 1:** 11 findings by an independent reader, graded by the reader as 3 critical, 7 major and 1 minor,
  and verified as 2 critical, 4 major and 5 minor. None was refuted. All 11 fixed:
    - F1 and F2 (`cross-clone-authority`, sixth look): a general command could discard a sync conflict and revive an
      ended grant, and stop numbers could repeat across two clones. The log now merges entry by entry by ID, as an
      Errand's description does, and decides what stands. This replaces the rule that a conflict ends the grant.
    - F5 and F6 (`owed-answers`, second look): a command told of no grant skipped the log. Every acting command now
      reads the log and the grant itself, and a result that names an act carries the generation it read.
    - F10 (`storage-cost`, sixth look): growth with finished work was both forbidden and approvable. The spec now states
      the project's rule as it is, and the prerequisite names the full rebuild.
    - F3: a merge given ahead needs an act in the log on the exact head, since an older build leaves no trace of a stop.
    - F4, F7, F8, F9 and F11: one or two lines each.
- **Tags, round 1:** new design for F1, F2, F5 and F6; local correction for the rest.
- **Set aside, round 1:** a return to drafting for the grant's rules. Both replacements remove more than they add and
  rest on shipped code. A second critical or major finding in D2.3 to D2.5 or D3.11 reopens the question.
- **Kept, round 1:** a start with a grant opens the Errand before it reads for overlap, and a person who asks for a run
  the session did not recommend is brought a plan first.
- **Folds outside the spec, round 1:** `errand-merge-release`'s inbound list has the same gap in its first step (F3),
  and `6b9c5287` names the full rebuild (F10).
- **Fix check, round 2,** over the spec at `aabf4b0a98baba53fb109d42245d8acc7262d5895a1e5e3ce8f8da478535ffb9`: 8
  findings by an independent reader, graded by the reader as 3 critical and 5 major, and verified as 2 critical, 3 major
  and 3 minor. None was refuted. F1, F2, F3, F6 and F8 are answered in the rewrite below; F4, F5 and F7 are not fixed.
    - F1 and F2 (`cross-clone-authority`, seventh look): entry IDs could repeat across clones, and two differing answers
      could never be settled. One clone runs a granted Errand at a time, named in the grant by its machine ID
      (`getOrCreateMachineId`), and a run moves by leaving and resuming or on the person's word.
    - F3 and F8 (`head-evidence`, second look): the condition that the log holds an act on the exact head is met by the
      newer build's own review, and contradicts a merge given at a change gate, which has no log. Take it out and state
      the limit.
    - F6: the prerequisite on the change request says only the outcome this design needs.
    - F4, F5 and F7: not fixed. F4 equals a change made just after a start. F5, an old confirmation replayed after a
      withdrawal, falls under the limit D2.8 states. F7 is the two file names D2.10 already states, 164 bytes for each
      finished Errand.
- **The loop ended as re-entered** and is recorded as the unit's `spec-finalization` pass 1, with both rounds in its
  report. The grant's rules (D2.1 to D2.6, D3.11) were rewritten around one rule: one clone runs a granted Errand at a
  time. These findings stay here until a fresh loop's first pass has taken them as context, or that loop is declined.
- **Why a run can move by leaving and resuming with no further rule:** an Errand's record, grant and log share one ref,
  so a clone that sees the Errand left has its whole log. Not moving the merge given with a queue's approval to
  `errand-merge-release` was decided with this set, since nothing serious is left open in it.
- **Older builds:** the check for a stop that an older build made was taken out because it did not work, and the limit
  is stated instead (§ Rollout and compatibility). Here a checkout runs the build of its own branch (the package is
  linked into `node_modules`), so an Errand's checkout never runs an older one by itself. The rule that leaving an
  Errand ends a merge given ahead rested on this case alone, so it was dropped and the merge survives leaving and
  resuming.
- **The rounds' files,** with the look files below: round 1's report
  `653f2d0a7d814cf3ed0eb3e7a31ac351d73cebfc307c72417a6f491e18b69b82.md`; round 2's prompt
  `97ca6ebdb04734a01e1f4f036607fefa06f35dcc5627ef5ba421d76edd272b05.md` and report
  `993f6fc966ab8aaf4b14fcaec154b720d1a4a31e999f3f6fb5397dca8ffaacfb.md`.
- **Kept look files,** in this unit's `adversarial-review/` scratch folder: the pass's prompt
  `6588faae995f99a2c32d70a55b121bd17e63c8b6b66b423a049494c04fabec8a.md` and report
  `736bc64caed56879e5d7a5f77d1bb6f5561364f8150a917d17f87738d6fcc25d.md`; round 1's prompt
  `5943017f2ae74685954b060e8a6961628176d43ce6f3f3826d7e74ae20176c07.md`.

### Spec, fresh loop, pass 1 of 3 (2026-12-24)

- **Reviewed:** the spec at `dc8d12546eed3b65fc31f36f817e09133521de4edfa7bdf7dd43b5ac7d6fbb2e`, with `main` at
  `f8579a057f`, by one independent reader. 22 findings, graded by the reader as 5 critical, 16 major and 1 minor, and
  verified as 3 critical, 13 major and 6 minor. None was refuted. Critical and major findings with a shared cause
  counted once: 11. Nothing from it is in the spec yet.
- **Proposed as one rule (F4, F12, F13; `no-grant-path`):** with no grant in force, an act goes ahead only on an
  approval the person gave for that act. A suspended, conflicted or unreadable grant holds every act until it is
  resumed, replaced or ended, and ending it always works.
- **Proposed as one rule (F5, F8, F17; `owed-answers`, third look):** a reversed decision stays owed until its
  correction is logged. An answered question takes no second answer, and a promotion's ask settles what is owed first.
- **Proposed as stated limits (F6, F7; `cross-clone-authority`, eighth look):** one left Errand resumed in two clones,
  and a review still running when an Errand is left.
- **Proposed as single corrections:** F2, F9, F10, F11, F14, F15, F16, F18, F19, F21 and F22. F19 (`storage-cost`,
  eighth look) states the two file names as an accepted exception.
- **Proposed as not fixed:** F1, already decided in the last loop; F3, a chance of about 1 in 86 million at 50 unsynced
  entries, and entry IDs are fixed at eight characters by the list format; F20, since `errand-<uid>.json` is named the
  same way and no work or archive ref holds either name.
- **Look files:** prompt `d4459d1f897a4dde26e67485664e2670186b34f2b963aacb709b327e64d2b982.md`, report
  `54dc6d7d48041bd2969640e3b8dcfc074adc170414655f3057c2305dd8592847.md`.
