# Inbound

## Inbound

### `[ ]` **Clear the in-flight review records of units that closed before D1.19 lands**
- _Shapes:_ `D1.19, In-flight review state ends with the unit`
- _Created:_ `2026-12-10`
- _Id:_ `921a3d52`

- _Observation:_ D1.19 removes a unit's in-flight review state at `arc teardown`, or at an Errand's close or abandon,
  from its landing on. Nothing in the spec clears what units that closed earlier left behind. On 2026-12-10 one clone
  held 228 in-flight records (1.8 MB) from 88 owners, as `frontline-lane-removal`'s session counted them; how many of
  those owners are closed was not counted. The leftovers are small and pin no review source. The known harm is the one
  D1.19 cites: landed residue once blocked an unrelated unit.
- _Approach:_ Settle it inside D1.19 with the smallest step that works, such as the same removal also taking the records
  of owners the store shows as closed, which would cover a removal a crash skipped too. Saying the leftovers stay, and
  why that is harmless, is also an answer. Records of a live unit, or of an owner the store cannot read, are never taken.
- _Captured during:_ `frontline-lane-removal`'s design, after the Owner asked whether never deleting these records is a
  problem

### `[ ]` **Keep older review records readable in place of the version boundary**
- _Shapes:_ `Prerequisites, D1.17 and D1.20`
- _Created:_ `2026-12-10`
- _Id:_ `32ad6597`

- _Observation:_ On 2026-12-10, 8:13 am CT, the Owner changed `frontline-lane-removal`'s charter: no version boundary, no reset and no
  `store-format-boundary` unit. A change to a stored machine record keeps reading what older builds wrote and tells shapes
  apart by content. What it cannot keep reading becomes a new kind, on paths no existing kind matches, and the old kind
  stays registered with no readers. In-flight records never move or change kind. This spec's
  Prerequisites, D1.17 and D1.20 still rest on the boundary: raised formats, older records read as absent, and a landing
  that waits for the boundary in `main`. This unit still lands after `frontline-lane-removal`. It was not asked before the
  decision, since no session was running.
- _Approach:_ go through D1.17's table row by row: an added variant of the same kind, or a new kind. Two rows relied on
  absence and need their own answer. Approved records written with no Errand are recognized by content and skipped. A unit
  partway through its review redoes it with the old records still in place: show that an old pass, stop or approval never
  counts toward the new subject, and what happens to a pending one. A stack member's records stay readable, as D1.17
  already requires. If any row cannot be done this way, return it to the Owner with its cost.
- _Captured during:_ project-manager.ARC's follow-through on that decision

### `[ ]` **Read D2.5's recommendation rule with the Findings rule of 2026-12-10**
- _Shapes:_ `D2.5, What the session recommends, by artifact`
- _Created:_ `2026-12-10`
- _Id:_ `f030a74a`

- _Observation:_ D2.5 says that in code, minor findings are fixed in the unit, and that in a plan a fix is recommended only
  for a finding that changes the work. On 2026-12-10, 8:39 am CT, the Owner put a fuller rule in force, refining both: in
  code, minor findings worth fixing are fixed in the unit and not deferred, and a real finding not worth fixing is accepted
  openly; in a plan, a finding is settled now if it is hard to undo, builders would diverge, the approach fails if it is
  wrong, or the build would miss it, and is otherwise left to the build.
- _Approach:_ replace D2.5's paragraph with the rule, or point to the methods once personal § Errand entry "Give review
  triage a way to accept a real finding that is not worth fixing" lands there. Decide whether the disposition set needs
  its own value for an accepted finding or keeps it under `reject`. Who approves does not change.
- _Captured during:_ project-manager.ARC's findings audit with the Owner, 2026-12-10

### `[ ]` **Read a replaced review kind's records as history in D1.17**
- _Shapes:_ `D1.17`
- _Created:_ `2026-12-10`
- _Id:_ `b4362619`

- _Observation:_ This corrects `32ad6597`, which says a replaced kind "stays registered with no readers". The Owner
  settled the wording on 2026-12-10, 10:37 am CT: an old kind stays registered, nothing resumes work from it, and what
  reads or counts its records as history still does. The rule covers records that hold work in progress or history; what
  a build can regenerate is still cleared. The `state-storage` register's row on record formats across CLI builds holds
  the full rule, with the limits a new kind brings.
- _Approach:_ for each D1.17 row that becomes a new kind, say what still reads or counts the old records. An old pass,
  stop or approval still never counts toward the new subject. The rest of `32ad6597` stands.
- _Captured during:_ project-manager.ARC's follow-through on `frontline-lane-removal`'s fourth design review

### `[ ]` **Correct D1.3's account of the shipped review proof after #1505**
- _Shapes:_ `D1.3, § Alternatives, and the draft's After the head moves`
- _Created:_ `2026-12-10`
- _Id:_ `6583b79a`

- _Observation:_ #1505 (`5e2698accd`, 2026-12-10) removed `comparisonBase`. The review proof now measures from the base
  the review recorded, at a moved head too, so base absorbing part of a change and reverting it no longer reads accepted.
  D1.3 still lists that as the first shipped behavior it replaces, the alternatives call it "`comparisonBase` today", and
  the draft (After the head moves) says the spec will find the case the recompute served. That case is found: it appears
  to be copied from the Candidate classifier, which is given no recorded base. In the review proof it differed only for a
  review taken while the local base branch was behind: 6 of 1,602 recorded reviews, none of the 495 since 11-01, and no
  valid carry depended on it.
- _Approach:_ correct the three passages. The rule itself does not change. D1.3's second shipped behavior, base movement
  at an unchanged head settled by overlap, was not part of that fix; check it at source.
- _Captured during:_ project-manager.ARC's follow-through on #1505

### `[ ]` **Measure the Candidate contribution from a recorded base, not one derived from the current base**
- _Created:_ `2026-12-10`
- _Id:_ `664c2c44`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ `projectGitCandidateApplicability` in `lib/work-unit/git-candidate-applicability.ts` takes the Candidate
  baseline's starting point as the merge base of the baseline revision and the current base. If base takes in the first
  commits of the baseline and then reverts them, and the branch merges base, that merge base is one of the absorbed
  commits: the proof reads `mechanical-reapply` although part of the verified change is gone, so the Candidate's
  verification carries with no ask. Reproduced on 2026-12-10 in a scratch repository through `readMergeBases` and
  `proveContributionFacts`: accepted from the derived base; `contribution-diverged` on the reverted file from the
  original base. The review proof had the same defect, and its fix (from `5c13c191`) does not reach this one.

- _Approach:_ measure from the base the baseline was recorded on. The request carries only the baseline's revision and
  subject, so that base has to reach it: the attestation records `baseRevision`, but a baseline moved by a later
  transition needs its own. Settle where that comes from first; a stored field would be an addition. The review proof's
  test in `integration/review-contribution-applicability.test.ts` (base keeps the absorbed commit, then reverts it)
  gives both cases.

- _Files:_ `src/lib/work-unit/git-candidate-applicability.ts`, `candidate-applicability.ts` and the callers that compose
  its request.

- _Captured during:_ Errand `review-proof-reviewed-base` (the Owner approved the capture, 2026-12-10, 12:11 pm CT).

