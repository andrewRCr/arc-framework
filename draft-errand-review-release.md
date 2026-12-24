# Draft: Errand Review Release

- **Origin:** extracted from `autonomy-levels` on 2026-12-23. `spec-autonomy-levels.md` holds the model this unit
  serves, and part 1, the grant this unit builds on.
- **Cohort:** `approval-flow-refinement`
- **Purpose:** Let a granted Errand's review rounds run without an ask. Fixes are made under the grant's policy, a
  finding the reviewer graded minor that the session would decline or defer rides to the merge ask for the person to
  decide, and what review may run unasked is bounded.

## Planning Continuity

- **Readiness:** maturing. The design in § Review rounds under an Errand's grant was decided in `autonomy-levels`'
  draft-design and is moved here as decided. Two questions are open, and five repairs have had no independent read (§
  Repaired in review, not read again).
- **Resolved:** the reviewer's grade decides what a grant releases; what review owes is always review's own answer, and
  a grant changes two things review reads; a riding finding is a marked decline or deferral in a set that stays whole;
  review spend is bounded by the project's pass ceiling as it stood, and fix reads, which nothing bounded, take two
  rounds after each complete pass; the person's word at the merge ask settles each riding finding, and nothing goes to
  the host for it sooner. Each is stated below with what it rests on and what was set aside, and this unit's planning
  reopens none of them without new evidence.
- **Open:**
    - How a riding finding's settlement on the host is admitted at the merge ask's head. On
      `review-orchestration-right-sizing`'s branch `arc review hosted settle` admits only the head a finding was raised
      on, or its own response's fix head (`withVerifiedFixHeadRetry`), and a later round's fix leaves neither current.
      Set aside: stopping a run whenever a fix would move the head past a riding decline, which gives up most of the
      release.
    - Where in the run the person's direction for a review that blocks the merge on the host is taken. Decided: the
      merge ask shows each such review with its own choice, to dismiss it or to ask for re-review, and the word on a
      riding finding never stands for it. Open: how that fits a granted run, since `run-errand` obtains the direction
      before its integration interlock today.
- **Next:** draft-design for this unit, once part 1's spec exists. Its build follows
  `review-orchestration-right-sizing`'s landing, since the arm and the mark are built on that unit's records.

## Problem / Motivation

Under part 1's grant an Errand still stops at every review round with findings. Each such stop also ends a merge given
ahead unless the person repeats it there. Part 1's rule is in `spec-autonomy-levels.md`, D3.7, and the merge given
ahead's in `draft-errand-merge-release.md`. In a sample of 53 Errand asks, 19 were review rounds, and in a two-day
sample of 19 such rounds the person approved every one as proposed (§ Review rounds under an Errand's grant, what the
policy rests on).

## Success Signal

- An approved queue's `determinate` Errand whose rounds hold only fixes goes through its merge with no ask, where the
  queue's approval gave the merge ahead and every condition holds.
- A granted Errand whose rounds hold only fixes, or declines of reviewer-minor findings, is asked nothing at a review
  round. Where something rides, its merge ask leads with it.
- A decline of a finding the reviewer graded major or critical stops at that look, whatever grade the session gave it.
- No run does more review unasked than the pass ceiling as it stood and two rounds of fix reads per pass.
- Nothing is replied, resolved or dismissed on the host for a riding finding before the person's word, and a merge given
  ahead never passes while one rides.

## Review rounds under an Errand's grant

What releases a granted Errand's review rounds. Part 1's grant leaves review's asks as they are
(`spec-autonomy-levels.md`, D3.7); this is what this unit builds on it.

- **What the grant then covers,** beside what part 1's does (`spec-autonomy-levels.md`, D3.2): the complete review
  passes the lane's policy owes, local or hosted as configured, inside the pass ceiling, with their fix reads inside the
  bound below; fixes for the dispositions the grant's policy permits, each verified, committed and pushed before review
  resumes on the new head; the replies and thread resolutions the review adapter produces for those dispositions. Review
  spend and replies on the host cannot be undone, which is why the grant names them.
- **The arm in the finding mutation guard.** A grant does not weaken the guard. Approval of the exact set stays the
  default, and a bounded arm is added whose authority is a witnessed grant, the complete set of findings bound to its
  source, and a disposition policy that permits them. The arm is added at both places that hold a finding-driven fix
  today, the finding mutation guard and the approval gate that closes a review round, and each takes that exact
  authorization or falls back to approval of the exact set. Verifying each finding against source stays the primary's
  own judgment, the complete disposition record stays mandatory, and anything outside the grant stops before anything is
  changed, a reply on the host included. The CLI checks coordinates and policy bounds; whether a fix stays inside the
  Errand's concern is the agent's classification under the break-out rules, never something a typed result implies. The
  next bullet states the policy.
- **The policy: the reviewer's grade decides.** The session verifies each finding against source and proposes its
  disposition, as now. What the grant then permits follows the grade the reviewer gave, never the session's own:
    - **A fix** is made under the arm at any grade, where it stays inside the Errand's concern and needs no new design.
      A finding the session regrades and then fixes does not stop.
    - **A finding the reviewer graded minor, which the session would decline or defer,** rides. It is recorded as a
      proposal with its reason, the run continues, and the merge ask leads with it for the person to decide (below).
      Until they do it counts as open, and nothing is replied or resolved on the host for it.
    - **A finding the reviewer graded major or critical, which the session would decline or defer,** stops at that look,
      as today, whatever grade the session gives it. Declining a major is the author clearing its own work.
    - **A regrade alone clears nothing.** The reviewer's grade decides what review is still owed until the person says
      otherwise, and the session's grade is shown beside it and counted nowhere until the person accepts it. Under a
      grant the readers that decide it take the reviewer's grade: the count of critical and major findings
      (`materialCount`, which reads the session's verified grade today) and the lane's bar.
    - **Repeats.** A later pass that raises the cause of a riding proposal joins it as one decision, with the count of
      passes that raised it. Findings that share a cause carry one `cause` key in the disposition record, so the cause
      is on record, while matching a new finding to it is the session's reading and is shown as that. The stop for one
      cause found in three consecutive looks still holds.
    - **A run with anything riding never passes the merge ask,** whatever a grant may release. Part 1 has the rule for a
      provisional decision (`spec-autonomy-levels.md`, D2.5 and D3.11), and this unit extends it to a finding.
- **What the policy rests on, and what it changes.** In a two-day sample of 19 Errand review rounds, 7 approved fixes
  only. The other 12 left 19 findings unfixed, 18 declined and 1 deferred. In 6 of them every unfixed finding was one
  the reviewer graded minor; in the other 6 the session declined or deferred a reviewer's major, in 5 after lowering the
  grade itself. Four of the 12 held a repeat of a finding already declined, each in a later round of the same session
  within the hour. The person approved all 19 rounds as proposed, each with a short yes, so the sample shows no reversal
  and cannot show how closely each was read. The policy releases 13 of the 19, where a grant covering fixes alone
  releases 7. Letting everything ride (19) was set aside because a major cleared by its author's own grading would reach
  publication and the merge ask undecided, and letting nothing ride (7) because most review rounds would then still stop
  under a grant. The six rounds with a declined major still stop; the autonomy log records whether each such stop
  carried a decision, which is the evidence for widening the line later. What changes is a rule of
  `review-orchestration-right-sizing`: declining, deferring or regrading a finding is the person's own word at every
  level, so a level releases a dispositions ask only where it holds none of them. The decision stays the person's, and
  when a reviewer-minor one is asked moves to the merge ask. This unit amends that rule where that unit ships it, in its
  throughline ADR and `strategy-integration`'s statement of the throughline, once it has landed. The dispositions ask's
  mechanics are in `review-triage`, `disposition-report` and `review-response`. With it goes the guard's rule that the
  complete proposed set is approved before any fix (`DEV-RULES.ARC` § Review finding mutation guard). The guard's rule
  that declining or dismissing a finding is never the session's to decide stands unchanged: a riding finding is
  proposed, and the person decides it. The next two bullets say how a grant reads review and how a riding finding is
  recorded.
- **What review owes is always review's own answer.** A granted run asks the review protocol what the lane owes next, a
  complete pass, a fix read or nothing, and runs it inside the grant's two bounds: the pass ceiling as it stood and two
  rounds of fix reads (below). The grant restates none of review's rules, since the lane's routing decides them and not
  the change's risk class alone (`resolveReviewRouting`). It changes two things review reads, and nothing else. A
  finding counts at the reviewer's grade, never the session's. And a riding finding is read everywhere as a decline the
  person approved, at review's closure and at the lane's bar alike, with two exceptions: the merge waits for the
  person's word, and nothing is sent to the host for it. At the merge ask that word settles each riding finding (below).
- **How a riding finding is recorded.** A look's findings are disposed as one set, approved in one act. The values are
  `fix`, `defer` and `reject`, the fixes' authorization binds the set's identity (`createFixAuthorization`), and a set
  that no longer matches its target and findings is blocked (`findingsMatch`). Nothing marks a finding as undecided
  beside authorized fixes, and on `review-orchestration-right-sizing`'s branch a look with no approved set stops
  publication and the merge (`responseBlockers`). So the set stays whole under a grant: the arm authorizes it in one
  act, and a riding finding is a `defer` or `reject` in it that carries a mark saying it is proposed and the person
  decides it at the merge ask. Every reader of review state reads the mark by the rule above: closure counts a marked
  finding as owed to the merge ask and not as undisposed, and the lane's bar reads a fix read whose only findings are
  marked as the fix holding. The merge ask shows it and records the person's word. Where the person turns one into a
  fix, that word is the approval of the fix at the current head, and the fixes already made stand. The route that
  corrects an approved set does not serve here: `arc review respond` refuses a successor once a fix is committed or the
  head has moved (`review-response`, § Correct an approved disposition before response performance). The mark, its
  readings and its record at the merge ask are this unit's to build, on `review-orchestration-right-sizing`'s records
  once it has landed, and this unit's spec defines the record; that unit's session confirmed the present state and named
  what a mark would need.
- **Review spend under a grant.** Today every look ends in an ask, which is where a loop would be noticed, and a grant
  takes those asks away. So the grant's envelope bounds what review may run without one:
    - **The pass ceiling is the project's,** as it stood when the grant was given (`review.standard_max_passes`, 2
      here), and a later change of the setting never widens it. The count of passes against it is review's own
      (`review-orchestration-right-sizing`, D2.7). No tier has a lower one: a `determinate` ceiling of one would change
      nothing where the lane owes one pass, and where it owes a second it would ask whether to run a pass review already
      owes. So a `determinate` Errand's review spend is capped as other work's is: the project's ceiling of complete
      passes, and two rounds of fix reads after each.
    - **The grant runs the passes the lane owes, and no others.** What the lane owes is review's own answer, from its
      routing, its sources and what its looks found (above; `review-orchestration-right-sizing`, D2.7), and the grant
      runs it without asking, inside the ceiling. Where the last allowed pass still finds something critical or major,
      the run stops with the choices review offers there, which stay the person's (`spec-autonomy-levels.md`, §
      Non-Goals).
    - **Fix reads take two rounds after each complete pass.** The fixes are read, then the fixes for what those reads
      found are read. After the second round nothing more is fixed: a finding the reviewer graded critical or major
      stops the run, with what each round found, and a minor one rides to the merge ask under the policy above, as a
      marked decline or deferral, which the lane's bar reads as the fix holding (above), so the chain of reads ends
      there and the lane can close with it riding. A fix read that has to be a complete hosted pass counts against the
      ceiling and not against the rounds. The stop for one cause found in three consecutive looks still holds. The CLI
      counts the rounds from review's own records, and the bound is one number in the grant's envelope, with no project
      setting added.
    - **More review is asked for only on a signal.** A complete pass the policy does not owe, which the session would
      recommend from the last pass's critical and major count or from fixes that reach past their own place, takes one
      exact approval, inside the ceiling as beyond it (`spec-autonomy-levels.md`, D3.7). There is no allowance of extra
      passes.
    - **What the bound rests on.** The project manager's count of the store's recorded review outcomes, on 2026-12-23:
      176 Errands held 67 chains of fix reads. Of 67 first reads after a complete pass, 12 were clean and 47 found
      something critical or major; of 25 second reads, none was clean and 19 did; of 10 third reads, none was clean and
      8 did. So a third round bought nothing. 23 of the 176 Errands (13%) had a second read, and at most 36 (20%) would
      have reached one under a grant, since their first read found something. Those rounds ran under today's rules, so
      they do not show how many would come back clean under a grant; the autonomy log will show how often the bound is
      reached. Set aside: three rounds; no bound beyond the three-looks stop, which leaves a chain on different causes
      unbounded; and a lower ceiling for a tier.
- **Break-outs these rounds add,** beside those on every granted Errand's run (`spec-autonomy-levels.md`, D3.9): a
  finding that cannot be verified, is ambiguous, conflicts with the intended design or needs work outside the Errand;
  and a finding the reviewer graded critical or major in a second round of fix reads.
- **A riding finding leads the merge ask.** Among what rides, each riding finding comes first, with the reviewer's
  grade, the session's grade beside it, the proposed disposition and its reason; each provisional decision follows.
  Where the ask puts what rides is part 1's (`spec-autonomy-levels.md`, D3.10). The word on what rides settles each
  riding finding, and where a decline stands its reply and its thread's resolution on the host follow that word, before
  the merge runs. Settling at the merge ask's head is an admission review's settlement lacks: on
  `review-orchestration-right-sizing`'s branch `arc review hosted settle` settles a declined thread only at the head it
  was raised on, or at its own response's fix head, and a later fix leaves neither current. This unit adds that
  admission, and how it is admitted is open (§ Planning Continuity). A review that blocks the merge on the host is a
  separate matter: the ask shows each with its own choice, to dismiss it or to ask for re-review, as `run-errand` has it
  today, and the word on a riding finding never stands for that choice. A reversal is direction, and the approval of
  that fix at the current head: a fix, a new head, a read of the fix, and the merge ask again.
- **What the policy asks of right-sizing's contract,** three things, which this unit makes after that unit lands. A
  dispositions ask may be released while a decline or deferral of a finding the reviewer graded minor waits, proposed
  and undecided, for the merge ask, and every reader of review state reads that finding as a decline the person
  approved. Under a grant those readers take the reviewer's grade. And a riding finding's settlement on the host is
  admitted at the merge ask's head (above).
- **The mark on an older build.** The mark a riding finding carries is a new shape on a review record: an older build
  stops on it, with updating its CLI as the remedy, and this unit says so in the storage register, beside the grant
  kind's row that part 1 writes (`spec-autonomy-levels.md`, D4.5).
- **Who builds the arm, and on what.** The release of review rounds needs a policy-authorized arm in the finding
  mutation guard, whose policy is the reviewer's grade (above). `autonomy-levels` produces the witnessed grant; the
  review protocol derives the exact authorization for a disposition set from it, the complete source-bound set and its
  policy, and no other unit builds that arm: `review-orchestration-right-sizing`'s spec leaves approving fixes in
  advance to the autonomy-levels model (its Non-Goals), so it is built by this unit, on that unit's landed code, where a
  set's approver must differ from its proposer today (`approveDispositionSet`). Deriving the authorization for each
  complete set answers the first defect found in that unit's advance word, an approved subset with no binding to the
  whole set (S4, `796c4af3`). This unit also adds the mark a riding finding carries in its disposition set, and its
  reading at review's closure and at the merge ask (above), which changes records the review protocol owns.

## Repaired in review, not read again

`autonomy-levels`' draft review repaired these passages after its last independent read of them, so this unit's
readiness review is the first to read the repairs. The most serious comes first.

- **Settlement at a moved head** (critical). The text claimed that today's commands settle a riding decline on the host
  once the person upholds it. After a later fix they cannot. The rule stays, the claim is deleted, and how the
  settlement is admitted is open (§ Planning Continuity).
- **A blocking review's dismissal** (major). The person's word on a riding finding was read as direction to dismiss a
  review that blocks the merge. It is not: each blocking review keeps its own choice in the merge ask, and how that
  direction fits a granted run is open.
- **The count of passes** (major). The envelope counted passes in its own way. The count is review's own, against the
  ceiling, and sentences that restated what review does were cut to pointers.
- **The choices at the ceiling** (major). Where the last allowed pass still finds something critical or major, the run
  stops with the choices review offers there, which can be more than another pass or an accepted stop.
- **The session's grade** (major). Under a grant it is shown and counted nowhere until the person accepts it.

## Scope Boundary (Won't Do)

- The grant and its record, the Errand level, the commit boundary, the `judgment` plan ask, the autonomy log and a
  queue's word are part 1's (`spec-autonomy-levels.md`). This unit adds what a grant covers in review, and writes the
  bound on fix-read rounds into the envelope part 1's record holds.
- Part 1 keeps the merge ask's separate answers for an undecided point and for a head with neither a settled code review
  nor an accepted stop, and the two review break-outs that need no policy: a review source that is unavailable or
  ambiguous where the choice changes cost or coverage, and a complete pass the lane's policy does not owe, or any pass
  once the ceiling is reached.
- A grant answers the text it was shown. One given before this unit lands covers no disposition and no reply on the
  host, and does not widen when this unit lands.
- The decision on a finding left unfixed stays the person's. Nothing here lets a session decline, defer or regrade one
  for them.
- Errands only. A design unit's use of the policy at `merge-ready` is part 3's
  (`draft-merge-ready-and-design-delegation.md`), which builds on this unit.
- No decision record of its own: the policy amends `review-orchestration-right-sizing`'s throughline ADR, and the
  guard's rule text changes with this unit's build.

## Left to the Spec

- the record of the mark, of its readings and of the person's word at the merge ask;
- how the merge given ahead's check reads the mark (`draft-errand-merge-release.md`);
- the wording of the storage-register row for an older build that meets the mark.

---
