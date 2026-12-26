# Spec (`detailed` · `RFC`): review-orchestration-right-sizing

- **Origin:** [internal]

- **Purpose:** Make the path from verification to merge lighter for the person and the agent while keeping a specific,
  repeatable structure. State the few approvals and checks that must hold and the decisions only the agent can make,
  move everything else into the CLI or into detail that arrives when it is needed, and cut what is left.

---

## Introduction / Context

ARC's process after implementation, from verification through integration, is heavier, more rigid and more verbose than
strong models need, and it adds a large amount of work that is not the domain work at hand. The structure underneath is
still wanted. This spec states that structure on one page (The throughline), keeps it, and removes or moves what
surrounds it.

One seam decides what survives:

- **The merge-safety core.** Request a review at an exact head, merge only that exact head on the person's approval, and
  record what the person approved. It needs exact-head identity and a reviewer who is not the author. It is not
  replaced.
- **The orchestration layer.** Requirement records, admission construction, attestation ceremony, and pass and ceiling
  bookkeeping. The design cuts here.

### Evidence

Read at `3803f2b580` unless a line says otherwise.

- **Owner stops.** A clean singleton landing has three marked always-stops: the verification report
  (`verify-design-unit` Step 3), publication (`prepare-design-unit` § 3) and merge (`integrate-design-unit` Step 10).
  Two timed landings had about 33 asks, and about 17 from preparation to merge. By kind, most were finding dispositions,
  applicability after the head or base moved, the choice of the next look, scale and chunking choices, and machinery
  defects. Neither landing is representative: one used a review source since dropped, and the other was a 47,650-line
  chunked change.
- **Applicability stops.** On one landing four of 33 asks were applicability stops, which waited 69 minutes, 4 hours 3
  minutes, 1 minute and 10 minutes. The three long ones followed approved fixes, and both movement checks run after such
  fixes returned findings.
- **Dispositions.** A replay of one landing's three disposition sets covered 75 findings. No disposition or verified
  severity differed between proposal and approval. 41 were fixes that agreed with the reviewer's grade; 34 were of kinds
  that stay the Owner's: deferrals, rejections, new design and a regrade. Every look held at least one deferral, so
  approval by exception shortens an ask and lets fixes start sooner, and removes no ask.
- **Results name an action, not a command.** Most review results name an action and leave the command that takes it to
  the workflow. Sessions filtered or redirected 98% of 5,450 command runs, so a result's prose is seldom read.
- **Text.** The review guidance is 258 KB across 16 files: 65 KB repeats what a command or another passage states and is
  cut by another unit, 82 KB waits on CLI work that is this unit's, and 78 KB stays as judgment prose.
- **The Candidate record.** It is a third identity beside the design unit and the head: about 5,600 lines in its own
  modules, imported by about 100 source files. Both applicability stops are stored selections on it, and an
  Owner-accepted stop is dropped when it advances (`consumeOwnerAcceptedTerminus`).
- **The review copy moves the head.** On a clean singleton the only commit after review is the removal of the committed
  copy of the spec (`integrate-design-unit` Steps 7 and 9).

### Terms

- **Vehicle.** A _singleton_ is a design unit delivered as one pull request. A _full Errand_ has a branch and a pull
  request (`branch.protection: full`). A _partial Errand_ commits on the base branch and lands by a push, with no pull
  request (`branch.protection: partial`, the shipped default). A _stack member_ is one deliverable of a delivery stack.
- **Look.** One review activity that returns a result: a _complete pass_ over the whole change, or a _read of a range_,
  which is a fix's read or a read of a difference. A look made by a fresh evaluator is a _read_. The first look has two:
  the _criteria read_ and the _code pass_.
- **Launch.** The lane's admission step, where the CLI binds a head and the design parts for the reads (D1.2). The
  session still starts each evaluator; no verb here runs one.
- **Lane.** The standard code-review lane. The design assumes it is the only lane (Prerequisites).
- **Starting point.** A pair, a diff base and a head, that a concluded read or an accepted stop leaves behind (D1.4 to
  D1.6).
- **Would land.** Local Git's merge of a head into the remote base branch's tip, as a command observes that tip. It is a
  composition used to compare review coverage and not a forecast of the host's merge (D1.9).
- **The Owner.** The person whose approval lands the change.

### Prerequisites

Each item is a contract another unit ships. This unit builds against the contract; the last sentence says what holds
until it ships.

- **One review lane** (`frontline-lane-removal`). The frontline lane is removed, and what older builds stored for it
  stays readable as history. Until then this unit does not land.
- **Older stored records stay readable** (`frontline-lane-removal`; the Owner, 2026-12-10; the rule is in the
  `state-storage` cohort's register). A change to a stored record keeps reading what older builds wrote and tells shapes
  apart by content, and what it cannot keep reading becomes a new kind. This unit follows that rule (D1.16) and waits
  for nothing beyond that unit's landing.
- **Local review as the shipped default** (`local-review-default`), with `review.standard_sources: []` as code review's
  off value, where `arc review local prepare` refuses. Nothing here waits on it: a project with only hosted sources
  takes the hosted variant (D2.2). Until it lands, an empty source list, the shipped default today, reads as the shipped
  policy reads it (`resolveReviewPolicy` returns `no-op`): no review is owed and none is launched, although local
  prepare would supply `delegated-agent` on an empty list today.
- **A rendered disclosure line** (`review-evaluator-isolation`) on every command that returns one local review's result,
  read from that review's receipt, and that unit's refusal of a run whose evaluator received the author's reasoning. A
  look's ask shows what its report shows of the disclosure and no more (D2.5), the landing asks show none of it (D2.9;
  A2), and a refused run comes to the Owner in the look's ask, to accept or rerun. What a report shows of a disclosure,
  and when a run is refused, are not this unit's. A refused run writes nothing, so it is not a cancel (D2.8), and
  voiding a run that counted is the held additional pass (D1.12).
- **A setting that turns the independent criteria read off** (`review-activity-contracts`). Until then no such setting
  exists, and the read runs wherever a fresh reader can run.
- **A host-read shape for required checks and host policy** (`host-policy-evidence`). Until it lands, the checkpoint
  reads the required-check rollup as today and fails closed where it is empty (D1.2); once it lands, the checkpoint and
  status take their required-check and host-policy reads in that shape (D1.2, D2.12), in this unit's build where it
  lands first. It is second in the next batch's admission order (the Owner, 2026-12-11, 12:01 pm CT).
- **A review request never requires a field its caller cannot produce** (`review-request-contracts`). Until then an
  Errand's entry request is composed as now, and every later step is carried by the CLI (D2.12).
- **The driver that runs a chunk series** (`chunk-scope-binding`). A chunked change's ask is grouped by chunk here;
  until then the series is driven as now.
- **The stack on the head-bound model, and the Candidate record's deletion** (`delivery-rebuild-continuity`). Until then
  a stack member keeps the Candidate and its applicability stop (Delivery boundary).

## Goals

1. A clean landing asks the Owner for two review decisions, publication and merge; a commit or push stop the project
   keeps under a `manual` interlock is its own.
2. A look that leaves something to decide ends in one ask, which carries its dispositions and everything that follows
   the fixes.
3. Review, verification and merge each bind to an exact head, with no third identity for an Errand or a singleton.
4. When a singleton's or an Errand's head or base moves, nobody is asked to judge whether a review still covers it: the
   review carries by content, or what is unread is read.
5. An Owner-accepted stop binds through the movement it accepted, on a singleton and on both kinds of Errand, and reads
   as accepted risk and never as a clean result.
6. One rule set serves design units and full Errands.
7. The CLI carries state and dispatch between steps, and the text that remains is judgment.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- **Replacing the merge-safety core.**
- **Autonomy levels, the grant that releases stops, and executor assignment.** This unit decides which stops exist and
  what each asks; `autonomy-levels` decides which of the remaining stops a level releases. No per-stop skip setting and
  no override mechanism is added here. Approving fixes in advance is that unit's to decide; here approval before a fix
  stays the rule.
- **Stack mechanics.** A stack member keeps today's review and landing, its Candidate machinery included, until the
  stack is rebuilt on this model (Delivery boundary). This unit sets no size bound on a design unit.
- **Planning pass records.** Recording a planning review's looks, rounds and loop close so a session can read its
  history back is `planning-review-records`' design. Until it lands, a planning review's history stays in the unit's
  notes and its pass records, as now.
- **How slimmer workflow text is authored, and the CLI-wide output contract.** This spec states what the review
  commands' results must carry.
- **A new configuration axis.** How much review a change gets already follows its risk routing (`classify-review-risk`,
  `review.standard_max_passes`), and project routing may only raise it (`applyProjectPromotion`).
- **Removing the frontline lane.** This unit does not remove it and assumes it gone (Prerequisites).
- **State kept on the branch.** The CLI refuses a checkout whose branch tracks ARC state and names the migration
  (`findTrackedStateRefusal`). The older arm is reached only through a test override (`ARC_IN_REPO_STORE`), and
  `cutover-in-repo-removal` removes it. It gets what it shares with the store's code and nothing more.
- **A stored verdict on each finding a fix's read re-examined** (cut by the Owner, 2026-12-10). A repair that did not
  hold shows as a new finding citing the original, from a local or a hosted reader, and a clean read of a fix is read as
  the fix holding, which the draft's capture `9d4c9076` notes is not validation; that capture's other half, a fix read
  reporting only on what it was given, stands (D2.6). It does not return.
- **A fix's reader naming the criteria to re-mark** (cut by the Owner, 2026-12-10). After every fix read the author
  re-marks every criterion, a mark and one evidence pointer each, where naming would have re-marked only the named ones
  (D1.13). It does not return.
- **Review in a clone that holds replacement refs** (cut by the Owner, 2026-12-11). The review and landing commands
  refuse while `refs/replace/` holds any ref or `GIT_REPLACE_REF_BASE` is set, with removing it as the remedy (D1.3),
  where carrying one object view through the comparison, the reviewer's checkout and the evaluator's own Git reads would
  have let such a clone be reviewed. It does not return.
- **Showing a hosted finding posted after an accepted stop** (cut by the Owner, 2026-12-15). A finding an opted-in
  hosted reviewer posts on the pull request after a stop is not taken in (D1.11). What the project goes without: ARC
  does not show it, so the Owner sees it only on the pull request; where the host requires conversations resolved before
  a merge, a finding in a review thread still blocks the merge, while one in a review's body has no thread
  (`parseCodexReviewBody`) and can land unread, as any finding can where the host does not require resolution. It stands
  because ARC cannot reliably tell when a post was made: a read of the pull request without a request carries no posting
  time (`observeHandle`), and without a request the CodeRabbit adapter keeps only its newest review. It returns with a
  provider read that carries posting times for reviews and threads.
- **Reviewing a partial-protection Errand** (split out by the Owner, 2026-12-11, to `partial-errand-review`). Under
  `branch.protection: partial`, the shipped default, an Errand keeps today's path: it pushes to base and closes with no
  review step (`run-errand` § Ship — partial protection). That unit reviews the commit before it lands, which needs
  declared checks run on a named commit's tree with that commit's own declaration, and the merge gate adopts them
  (D1.2). What the project goes without: from the prerelease until that unit lands, a new install's Errands reach base
  unreviewed, as `arc init` states; the prerelease keeps `partial` as its default (the Owner, 2026-12-11, 11:23 am CT).
  It returns when `partial-errand-review` lands, after this unit.
- **A merge approval that carries to a later head.** An approval binds the head and the target ref, and disjoint base
  movement needs no reconcile commit, so the carry would help only where a base update makes a new head. Its witness
  does not exist: an accepted contribution proof (`proveGitDeliveryContribution`) shows the change's own diff is
  unchanged and not that only a clean base move happened. A session commit resolved to base's side reports
  `mechanical-reapply`, and two clean base merges can report `contribution-diverged`. It would also amend
  `DEV-RULES.ARC` § Review-Increment Invariant. Until it returns, a merge approval already given is asked again after a
  base update that makes a new head. Reopen when a project's host requires a current base, which
  `host-policy-evidence`'s host read reports, or when such repeated approvals recur. The project's integration timings
  count them per landing from this unit's landing on, and the counts go to the Owner after the first five landings and
  whenever one reaches three.
- **Hosted CI standing in for the local new-head check.** After an overlapping reconcile the same tree is verified by
  host CI and by `arc check new-head --from <pre-merge head>`. No seam accepts host evidence: pass keys include runtime
  fingerprints, and host jobs are coarser than check IDs. Until it returns, an overlapping reconcile costs the second
  run's minutes. Reopen when overlapping reconciles prove common enough for that to matter.
- **An owner-review obligation.** An opt-in, revision-bound record of "I read this diff" is not part of the stated
  problem. Until `autonomy-levels` plans it, the project has no record of the Owner's own read of a diff, as now.
- **A typed base reconcile between fix rounds.** No early base mutation is authorized today, and how often overlapping
  drift arrives between rounds is not measured. Until it returns, such drift is read after the fixes, at the next read
  or pass. Reopen when it proves common.
- **Deleting stored review records at archive.** They belong to the work item and archive with it (D1.18).

## Proposed Design

### Boundary and build shape

This stays one design unit (`assess-boundary-fit`, at this spec's review). The model (Part 1) and the sequence (Part 2)
share decisions: taking the Candidate's attestation and its pre-publication step away from a singleton means defining
what replaces them, and that is the sequence. Its size is answered by review and not by a split: it is built and
reviewed in three chunks, each with its own tests, and a seam read across them. If chunk 2's build review again finds
many plan-level problems in new places, chunks 1B and 2 become their own unit then, since 1B removes a singleton's
Candidate route to publication (D1.15) and chunk 2 holds the route that replaces it. Chunk 1A then lands ahead only
where a singleton and a full Errand still run the shipped sequence end to end on that build, which an end-to-end run of
each checks; otherwise the unit stays whole. Planning pass records share no decision with Parts 1 and 2 and are
`planning-review-records`, cut from this unit at that review (the Owner, 2026-12-09).

The chunks, in build order:

| Chunk | Content                                                                              | Decisions      |
| ----- | ------------------------------------------------------------------------------------ | -------------- |
| 1A    | The rule for a moved head, starting points, the accepted stop and their records      | D1.1 to D1.14  |
| 1B    | The Candidate's removal from the singleton and Errand paths, with its tests          | D1.15 to D1.18 |
| 2     | The landing sequence, the asks and what the CLI carries                              | D2.1 to D2.14  |

Measured at `3803f2b580`, about 6,100 lines name Candidate state on the paths Part 1 changes, before any new code: 3,163
in 109 source files and 2,946 in 232 test files. 40 of those test files are named for the Candidate, applicability or
attest and hold 11,390 lines. The count cannot tell a line that changes from one that stays for a stack member. The
Candidate record's own modules are not deleted here.

Chunk 1A's Git comparison and its acceptance cases touch no file the frontline lane's removal changes, so they can be
built ahead of that removal. Everything else in Part 1 changes review-gate policy and runtime files the removal also
edits, and starts after it lands. The ADR files this unit delivers are listed under Architecture decision records and
are part of the build.

### The throughline

One page, stated without mechanism, so it reads the same whichever records carry it. It is the contract this unit shares
with the other units that change review and landing.

**What must hold**

1. Review, verification and merge each bind to an exact head.
2. A reviewer is never the author, and the session verifies every finding against source.
3. Declining, deferring or regrading a finding, and stopping short of convergence, are the Owner's.
4. Landing needs the Owner's approval: a merge, of that exact head; a partial Errand's push, under the project's push
   interlock.
5. A red gate is never reported green.
6. The session never judges whether a check applies to its own commits.

**The sequence for one change, design unit or Errand**

1. The gates and the author's own check at the finished head.
2. Two fresh reads of that head, locally and before publication: the criteria read, which runs by default and stays its
   own lens, and the code pass. Both read the same head, except where the code pass is hosted, because no local source
   can run or a hosted one is selected: it then reads the published head, which the criteria read reaches through its
   fixes' reads. An Errand has no criteria, so its only read is the code pass.
3. One ask for the findings of both, then the approved fixes, then the read the comparison calls for on each fix.
4. Publication. The pull request is for people and CI. A partial Errand, which has none, keeps today's path until
   `partial-errand-review` lands: it pushes to base with no review step (Non-Goals).
5. Checks on the published head. Base movement is handled without the Owner unless it is costly.
6. The merge of the exact head, then the archive, which adds no approval of its own: once the merge is confirmed under
   `archive.cadence: with-integration`, and on its own invocation under `manual` (A7).

**Who decides**

| Decided by | What                                                                                                 |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| The CLI    | Which look comes next; what a recorded approval already covers; whether a review carries to a moved  |
|            | head, and what is read when it does not; the next command and the state it needs. It carries results |
|            | between steps.                                                                                       |
| The agent  | Verifying findings and proposing dispositions; authored text; resolving a base conflict that is not  |
|            | a design question, after a design unit's review obligation is settled, disclosed at the merge ask.   |
|            | An Errand's resolution, and one made before that settlement, goes to the Owner before its commit     |
|            | (D1.14).                                                                                             |
| The Owner  | The review terms, once; each look's dispositions; leaving the terms by another pass or an accepted   |
|            | stop; publication; merge.                                                                            |

Stops that occur whenever their condition does, at any level of autonomy: an unmet criterion, a design question, a red
gate with no in-scope fix, a fix that grows past what was approved, and one cause drawing findings in three consecutive
looks.

**The Owner's decisions on a singleton landing**

| Landing                 | Today                                                               | With this design   |
| ----------------------- | ------------------------------------------------------------------- | ------------------ |
| Clean                   | Verification report, criteria-read offer, publication, merge        | Publication, merge |
| With findings in a look | Dispositions; then applicability after the fixes, the next look and | One ask per look   |
|                         | the ceiling as separate asks                                        |                    |

The review terms are shown at a gate that already exists (D2.5), so they add no stop.

### Ground rules

- **Scope.** Verification, preparation, integration and archive for a design unit; the Errand's review and landing under
  both protection modes; the review methods they reach; and the CLI results those steps consume.
- **The stop test.** The Owner is asked when the answer would change something they approved or accept a risk on their
  behalf (`DEV-RULES.PROJECT` § Stop routing). Otherwise the CLI determines the step, or the agent settles it and
  reports it. A stop that carries no decision is removed.
- **The step test.** A step stays with the agent only when the agent adds a judgment, authored text, or the Owner's
  answer. Passing a result back unchanged, supplying again what the CLI holds, and reads the next command could make
  itself move into the CLI. The records stay; the carrying does not.
- **Vocabulary.** Every remaining stop is one of four kinds, so a level of autonomy can release a kind without redesign:

| Kind      | Stops                                                                                         |
| --------- | --------------------------------------------------------------------------------------------- |
| Progress  | A look's dispositions ask, the choice at the ceiling, publication                             |
| Design    | A design question, a fix that needs new design, a hand-resolved merge with more than one      |
|           | defensible resolution, the recurrence stop                                                    |
| Gate      | A red gate with no in-scope fix, an unmet criterion                                           |
| Break-out | A fix that grows past what was approved                                                       |

- **What no level releases.** The merge approval is the merge-safety core and is of no kind a level can release. The
  design, gate and break-out stops occur whenever their condition does (The throughline). Inside a progress stop,
  declining, deferring or regrading a finding and accepting a stop are the Owner's own word at every level, so a level
  releases such an ask only where it holds none of them. Which progress stops a level releases is `autonomy-levels`'.
- **Publication stays a stop.** Opening the pull request puts the change before people and CI. Earlier pushes of the
  branch stay under the push interlock.
- **The CLI may grow.** Lighter for the person and the agent is the aim.

### What each decision covers

A case in neither table is not claimed by this design. "Here" is this spec. "Today" is shipped behavior, unchanged.
"Rebuild" is `delivery-rebuild-continuity`.

| Decision                             | Singleton | Full Errand | Partial Errand        | Stack member         |
| ------------------------------------ | --------- | ----------- | --------------------- | -------------------- |
| Review bound to a head, no Candidate | here      | here        | today (Non-Goals)     | today, until rebuild |
| A moved head carried by content      | here      | here        | today (Non-Goals)     | today, until rebuild |
| An accepted stop that binds          | here      | here        | today (Non-Goals)     | today, until rebuild |
| One ask per look                     | here      | here        | today (Non-Goals)     | today, until rebuild |
| Reads local, before publication      | here      | here        | today (Non-Goals)     | today, until rebuild |
| A lane that ends by itself           | here      | here        | today (Non-Goals)     | today, until rebuild |
| What witnesses verification          | here      | host checks | today (Non-Goals)     | today, until rebuild |

| Case                               | What applies                                        | Where                    |
| ---------------------------------- | --------------------------------------------------- | ------------------------ |
| A local review source              | the whole sequence                                  | here                     |
| Hosted sources only, or one        | code pass on the pull request, with its own ask     | here (D2.2)              |
| selected first                     |                                                     |                          |
| A local source that cannot run     | a hosted complete pass, where a hosted source is    | here (D2.2)              |
|                                    | configured, the vehicle has a pull request and D1.6 |                          |
|                                    | admits it; otherwise an accepted stop               |                          |
| Code review off                    | no code pass, and the ask says so                   | `local-review-default`   |
| No reader can run                  | criteria read skipped with a note; a zero-pass stop | here (D1.11, D2.2)       |
| Commit stop `manual`               | each commit keeps its stop                          | today                    |
| Push stop `manual`                 | each push is the Owner's word                       | today                    |
| Archive with the merge, or by hand | the sixth step                                      | here (D2.11); today      |
| Reopened with no task              | resumes at the reads; publication asked again       | here (D2.10)             |
| Reopened with a task               | execution and verification, then the sequence       | today                    |
| A design amended after the reads   | which marks and reads it voids                      | here (D1.2)              |
| A change reviewed in chunks        | the ask groups by chunk; the series driver          | `chunk-scope-binding`    |
| A unit mid-review when this lands  | redoes its review                                   | here (D1.16)             |
| A full Errand promoted mid-review  | its looks become history; its review starts over    | here (D2.6)              |
| A stack member mid-settlement      | its records stay readable                           | here (D1.16)             |
| An older checkout, a newer record  | it stops or goes stale until its CLI registers the  | here (D1.16)             |
|                                    | kind                                                |                          |
| A rebase landing; a local driver   | not modeled: the third limit                        | here (D1.9)              |
| Base takes a change's own commits  | each starting point's base; the fourth limit        | here (D1.5, D1.6, D1.9)  |
| Pull request retargeted mid-pass   | a hosted read refused; the fourth limit             | here (D1.6, D1.9)        |
| The stack as a whole               | its own continuation and stops                      | rebuild                  |

### Part 1 — The head-bound model

Chunk 1A is D1.1 to D1.14: what binds to a head, the rule for a moved head, and the accepted stop. Chunk 1B is D1.15 to
D1.18: the Candidate's removal from the singleton and Errand paths, and what changes with it.

#### D1.1 — Review binds to a head, with no Candidate for an Errand or a singleton

For an Errand and a singleton, review progress, the accepted stop and the merge bind to the head alone. The Candidate
record is neither created nor read on those paths. A stack member keeps it until the stack is rebuilt on this model, so
two models exist between those two landings (Delivery boundary).

What goes for an Errand and a singleton:

- the `candidateId` identity beside the design unit and the head;
- the per-path subject snapshot and its digest;
- the first attestation and the convergence attestation (`runAttest`, with `--new-root` and `supersedes`);
- the stored applicability selections (D1.15);
- publication's Candidate refresh (`refreshCandidateAuthorization`);
- the checkpoint refusals that exist only for the record (D1.15).

What stays, because it is not the record: Git's merge composition (`readMergeTreeComposition`), the planner for a base
reconcile (`composeCheckpointMovementPlan`), path treatment (`classifyPathTreatment`), review progress bound to a head
(lineage `head-bound`), and the approved disposition record of each response, which is what explains a head's movement.

A singleton's review evidence takes a binding of its own, the design unit and the head, beside `candidate`, `errand`,
`delivery-member` and `candidate-member` (`ReviewEvidenceBindingSchema`).

#### D1.2 — What witnesses verification at a head

**No record of a verification result is added.** At the checkpoint the CLI reads what already exists at the head:

- **The merge gate's evidence for that tree.** `arc check`'s pass records are local, disposable and keyed by the content
  a check reads (`checkContentKey`), so the checkpoint asks for the merge gate at the head, which reuses a pass for
  identical content or runs. It never cites an earlier run. The gate checks the checkout's files and not the commit
  (`checkedContent` snapshots the worktree for a named gate), so its result counts only where it names a tree (`tree`,
  in `arc check`'s result) and that tree is the head's; otherwise the checkpoint refuses, with committing or cleaning
  the checkout and running the gate again as the remedy. Publication reads the gate the same way. That catches a change
  left uncommitted and no more: the gate does not see an edit made while it runs, or one an index flag hides
  (`assume-unchanged`), and its result then names the head's tree for content the head does not hold. What the project
  goes without: such a checkpoint passes on content that fails at the head. The guard is the pull request's own checks
  and base's run after the landing; where a project requires no pull-request checks, base's run is the only one, so the
  failure is found after the merge. Local checks are never merge safety. How often it happens is not measured; it needs
  an edit during the gate or an index flag someone set. `partial-errand-review` closes it: declared checks run on a
  named commit's tree, read with that commit's own declaration, and the merge gate adopts them.
- **The host's checks at the published head**, where the vehicle has a pull request. Where the required-check rollup
  names checks, the checkpoint reads every row the host lists for each, whatever started its run, less any row a newer
  run or attempt of the same workflow and trigger replaced (A10); where it is empty, the checkpoint reads the pull
  request's own run for that head itself. Until `host-policy-evidence` lands (Prerequisites), an empty rollup cannot
  tell checks not yet created from none configured, and with the hand dispatch gone (below) an empty rollup just after a
  push is the ordinary case at a first checkpoint. So where the rollup is empty and no run exists for the head, the
  checkpoint reads once more under its wait policy (D2.12), and then its ask says this head's checks have not reported.
  It never reads that as none required, or as a final absence of a hosted witness. An Errand's merge ask, its waiter and
  its merge command read the checks the same way; today the status the ask shows (`arc review status`) and the waiter
  (`arc review checks await`) take an empty set as none required (`aggregateChecks` returns `not-required`), and
  `errand-merge.ts` proceeds on it, so with the hand dispatch gone an Errand could merge just after its push with no
  run. What the project goes without: a wait, and on a project that runs no CI on pull requests, or starts it only once
  a draft pull request is marked ready, an ask saying the checks have not reported where none will. It happens at every
  checkpoint taken before the head's checks exist, and the host's own required checks still hold the merge.
  `host-policy-evidence` closes it where the branch requires a check; where it requires none, the ask with its note (A9)
  stays. A run dispatched with a diagnostic input is never the one that counts. A base move that Git merges cleanly
  starts no other run and the earlier run still counts, as the checkpoint already admits a host test merge that lags
  only the base (`testMergeLagsOnlyTheBase`). A project that wants a run on the current base uses the host's rule
  requiring one.
- **The closed verification task.**

An approved fix is carried by its fresh read and the gates at its head (D2.6), and a base merge by `arc check new-head`,
as now.

**The head is bound once, at the launch.** The command that launches the reads binds the head, the design parts and the
task list's version it hands out, and the identity and mark of each success criterion. Each read's record takes them
from the launch, and nothing reads `HEAD` afterwards. The session never types a head.

- The criteria walk is made against the head the launch will bind: the sizing that precedes the walk names the head
  (D2.12), the launch takes it from that result and not from the session, and it refuses where the checkout's head has
  moved since, with re-marking as the remedy. The sizing that counts is the last one before the walk, so a fix from the
  author's check is followed by sizing again, at no cost; only a commit made during the walk costs a re-marking. How
  often that happens is not measured.

- The launch runs on every path. Where no read can run, or the reads are off, it records the same binding and reports
  that no read ran. It records which reads it admits, which it skips, with the reason for each skip (the reads are off,
  or no reader can run), and a code pass that routing places on the pull request (D2.2) as owed there, so a session that
  resumes tells an owed read from a skipped one. The entry names the sources routing chose, as a design unit's stored
  hosted reservation keeps its sources today (`reservation.sources` in `hosted-reservation-discharge.ts`), so the pass
  stays owed at the merge and runs on them, the source list emptied after the launch included, as a review under way
  holds (D2.2), or ends by an accepted stop. Its own launch after publication names the request it admits.
- That record is the witness for the author's criteria marks at a head. Marks made again at a new head with unchanged
  text leave a new launch.
- A criterion is identified as `validate-criteria` identifies it: its locus, the heading path and ordinal, and the
  SHA-256 of its text without the bullet and checkbox. That method specifies the digest and no code computes it today;
  the launch computes it.
- An Errand has no criteria, so its launch binds the head alone, and an Errand on which no read runs records no launch.
  A code pass it takes on the pull request is held from its request, whose launch names it, and not from the opening of
  the pull request (A15): where the source list is emptied before that request, review is off and nothing is owed. A
  launch that did record the pass as owed keeps the merge closed after the list is emptied, until the list is restored
  and the pass runs, or a stop ends it.
- The launch's record is the one record this decision adds. It holds a binding and no result. It is a stored review
  record, owned as the vehicle's other review records are; there is one per launch, and it is create-only.
- **The launch names each look it admits,** by the request ID computed before admission, with the base tip observed for
  it (D1.6). A criteria read has no lane request, so its launch records the base tip observed for it and that tip's
  merge base with the head, with code review off too. Every later read, a fix's read and a hosted pass included, is
  launched by the same command and recorded the same way. Its launch holds the marks as they stand and asks for none
  again; D1.13 says when they are made again. A later launch takes its head from a sizing run at that head, and where
  the head has moved since, it refuses with sizing again as the remedy; re-marking is owed only where D1.13 calls for
  it, so under a stop given with fixes the earlier marks stand, accepted unconfirmed (D1.11). A bounded criteria read's
  launch also names the criteria pass whose approved fixes it reads, so its conclusion is what closure takes as those
  fixes read (D1.7). A launch at a head holding approved criteria fixes names their criteria pass and the fixes it
  witnesses there, whether their read runs or is skipped: a criteria fix has no lane response, so that launch is the
  record that ties it to its head, and closure and a stop given with it take that head from it (D1.5). It binds the
  fixes' transition as a code fix's response does (`consumeFixAuthorization`), from the head their criteria pass read
  and with the diff base that pass's launch recorded, never one computed again at the fix, since base can take the read
  head in between, once per approval, so no later launch witnesses them again at another head.
- A criteria read's pass record takes its head, its design parts, the task list's version and the criteria identities
  from the launch that bound them, so an edit to the task list after the read is not recorded as read. Its design parts
  are each part the launch handed out, both halves of a layered design included (D1.16). Today
  `recordApprovedAdversarialPass` reads the checkout's `HEAD` when it records, so a commit made between the read and the
  approval is recorded as the head read. The record is written at the first ask after the read returns: the look's
  dispositions ask, which a clean criteria read shares with the code pass's findings (D2.2), and where no look leaves
  anything to decide, the publication ask (D2.9). A clean criteria read that returns after publication has its record
  written when it returns, under the approval that called for it, and the merge ask shows it: the record's writer needs
  the unit active (`recordApprovedAdversarialPass` resolves the checkout's unit among active ones,
  `resolveCurrentWorkUnit`), and the unit stays active until its merge is confirmed (D2.11, A7). The record
  names the launch it came from, since a criteria read has no lane request for a launch to name and several criteria
  launches can share a head (D1.16). Until that record is written the read is unfinished. A read that has returned is
  not a pending look (D1.7): a commit before its ask does not retire it, since the read's head is its launch's. The ask
  that writes it is where it ends, so closure at that ask reads it as ending there, and the act the ask approves needs
  the record. A session that resumes before the ask runs the read again, at the cost of one more criteria read. A stack
  member's criteria read records as today until the rebuild.

**A design part changed after the reads, at a fixed head.** An amendment can add or supersede a criterion with no code
change. The launch record shows which parts each read was given, so the change voids exactly what read the old text: the
mark of each criterion that is new, changed, moved to another locus or superseded (`amend-design` never edits a
criterion and dispositions a superseded one `[~]` at verification, so its digest does not change), and the criteria
read's result for those criteria. The author marks them, and a criteria read bounded to them runs at the same head under
a new launch; where the criteria read is off or cannot run, the author's marks are the only check of them, and the ask
says so. The code pass stands, since it reads the change and takes the design as context; the ask that follows the
bounded read says the code pass was given the earlier text.

**The hand dispatch of hosted CI goes for a singleton and an Errand.** `DEV-RULES.PROJECT` § Hosted CI before
verification attests has the session dispatch CI at the pushed head before verification attests, and `code-review` §
Findings round repeats the instruction. Both change: the pull request's run witnesses verification before the merge. The
condition that a run with a diagnostic input attests nothing stays for any dispatched run. Integration and E2E results
then arrive after publication, where the pull request's run selects those tiers, so a failure there is fixed on an open
pull request; a project may run those tiers locally first where a late failure would cost more. A unit with a private
delivery plan keeps the dispatch until the rebuild, since its retained attestation and private preparation start from
that run (`prepare-design-unit`; Delivery boundary).

#### D1.3 — One comparison decides whether a review carries

The comparison asks whether the last starting point still describes the change. A starting point is a pair: a diff base
and a head (D1.4 to D1.6).

The CLI re-applies the pair's change onto the remote base branch's tip, as the command observes it, and compares that
tree with the current head merged into the same tip:

```text
reapplied = git merge-tree --write-tree --merge-base <diff base> <tip> <head>
would-land = git merge-tree --write-tree <tip> <current head>
```

Both are local Git's merge, whatever merge method the project configures. The review and landing commands refuse while
the clone holds any replacement ref (`refs/replace/`) or the command's environment sets `GIT_REPLACE_REF_BASE`, with
removing the ref or unsetting the variable as the remedy, so a commit ID names one tree for the comparison, a read's
confirmation, a hosted request's observations and the reviewer's own checkout alike. A clone holding one is expected
near never; how often is not measured.

| Result                                           | What follows                                                       |
| ------------------------------------------------ | ------------------------------------------------------------------ |
| Clean and equal                                  | The review carries. Nothing is asked and nothing is stored.        |
| Clean and different                              | A fresh read of exactly what differs (D1.8).                       |
| The re-application conflicts                     | A fresh read, with the conflicted paths named.                     |
| The current head does not merge cleanly          | Nothing to compare. Base is reconciled first (D1.14).              |
| It could not run                                 | Neither a carry nor a difference. The command stops with a retry   |
|                                                  | or a repair, and the normal path stays reachable.                  |

- A conflict always gets a read, since a conflict resolved to what Git kept shows no difference. Each conflicted path
  the comparison names is part of what that read covers, whether or not it shows in the difference, a chunked read's
  coverage check included (D1.8).
- "Could not run" covers unverified endpoints, a missing or ambiguous merge base, a Git failure, and a Git without
  `merge-tree --write-tree`. Where the reviewed commits cannot be recovered, the look no longer describes the head, and
  the ask offers a new look or an accepted stop.
- Who moved the head does not matter, and the comparison is the same at a moved head and an unmoved one.
- Nobody, session or Owner, judges a head covered. The verdict is derived each time it is needed and is never stored.
- A head that only passed the comparison never becomes a starting point. Taken hop by hop, the comparison accepts what
  it refuses end to end: where base adopts a reviewed edit and then reverts it, each hop carries and the whole does not.

This replaces two shipped behaviors. The review proof (`projectGitReviewContributionApplicability`) compares the
change's own diff, measured from the base the review recorded since `5e2698accd`, and so shows what the change
contributes and not what would land. And at an unchanged head, base movement alone is settled by overlap measured from
the current merge base (`analyzeBaseOverlap`), which reads as disjoint a base that takes one of the change's commits and
reverts it.

#### D1.4 — A concluded local read is a starting point

Each concluded local read, a complete pass or a read of a range, becomes the next starting point. Its head is the head
it was admitted on. Its diff base is that head's merge base with the remote base tip the admitting command observed, the
same tip the comparison uses.

**A read is a starting point only for what it was given.** Where the comparison from the last starting point shows a
difference, every local read, a complete pass included, is given that whole difference (D1.8): the fix together with
what base's move changed, and not the fix's commits or the change's own diff alone. A read given less would take a new
pair and drop the loss from every later comparison. A hosted reader cannot be given it, so D1.6 decides when a hosted
read counts. A criteria read, a bounded reread at a fixed head included (D1.2), is given no code difference and never
becomes the code lane's starting point.

A look's target already stores the pair (`diffBaseSha` and `headSha` in `ReviewTargetSchema`). Two things change:

- **Admission takes the diff base from the observed remote tip.** Today `deriveFromCheckout` resolves the local base
  branch and `assertLocalReviewTargetBase` requires it. The local branch is never the base: where it lags the remote, a
  hand-resolved merge that was read clean conflicts again on the next comparison.
- **Confirming a read checks the head only: its commit ID and the tree recorded for it (`headTree`).** Today
  `confirmLocalReviewTarget` derives the whole target again, so a move of the local base branch during a read that
  changes the merge base makes the read stale. A base move during a read no longer voids it and is measured afterwards
  like any other. A head that moved during the read is a stale target, as now, and the read runs again: one more read,
  or for a held complete pass on a hosted source one more metered pass. How often a head moves under its own running
  read is not measured; it needs a commit to the change during that read.

Nothing else is kept: no record of what earlier reads covered, and no verdict.

#### D1.5 — An accepted stop is a starting point

A stop's pair is the head it is accepted at and that head's merge base with the remote base tip observed by the command
that composes the ask. The ask states that base. The rule is the same for a stop given after a read, after a refused
hosted completion, and before any pass. No read lends its base.

- **A stop holds at the moment it is given.** Re-applied from that merge base onto that tip, the head is what would
  land. A stop needs a head with one merge base that merges cleanly into the observed tip; otherwise base is reconciled
  first and no stop is offered.
- **Given with fixes, its head moves and its base stays.** The head becomes the one the approved fixes were made at, as
  the performed response records it for a code fix (`newTarget`) and the launch witnessing it records it for a criteria
  fix, which has no lane response (D1.2). Nothing observes base again when the response is confirmed, so a base move
  made after the Owner's approval is measured like any other and never becomes part of what the stop accepted.
- **What the stop's diff base already holds is base's**, as at a read (the first limit, D1.9). Where base took one of
  the change's commits before the ask, so that the stop's diff base holds it, and removes its path afterwards, the stop
  carries. Where base takes it after the ask and removes it, the stop ends.
- **It is the one starting point that is not a read.** Only the session's records say the head holds just the approved
  fixes, a code fix's response record and a criteria fix's witnessing launch, and the ask names that as part of the risk
  accepted.

The stop's record holds a lane, who accepted and a pass count today (`OwnerAcceptedReviewTerminusSchema`). It gains the
pair, what the stop covers and the Owner's reason (D1.11).

#### D1.6 — A hosted read is a starting point only where nothing was seen to move under it

A hosted request and its receipt name a head and no diff base (`HostedTargetSchema`), and which diff a provider reads is
not known. The rule assumes a provider read the pull request's own diff, the head against its merge base with the pull
request's base, at some moment between two observations. Where that cannot be shown, the design stops and reads again;
it does not try to say what the read covered.

**The admission's own target takes its diff base from the request's observation.** A hosted admission already records a
review target with a diff base (`reviewTarget` in `HostedAdmissionPreimageSchema`). `resolveHostedProgressContext`
derives it from the checkout through `deriveLocalReviewTarget`, and so from the local base branch. As for a local read
(D1.4), that diff base becomes the head's merge base with the observed remote tip of the base the request is admitted
on.

A concluded hosted read is a starting point only where all four hold, against the base its request was admitted on (the
configured base, for a singleton and a full Errand):

1. The head's merge base with that base's remote tip is the same commit when the request is admitted and when its
   completion is accepted.
2. The tip observed at completion descends from the tip observed at the request.
3. The pull request still targets that base at completion.
4. Where an earlier starting point stands, base's move since then changed nothing it covered, both at the request and at
   completion: re-applied onto the tip observed then, its change gives the same tree as merging its head does, both
   cleanly (D1.3).

Its pair is then that merge base and the head the request named and the completion confirmed.

**The observations are new.** Today a request is admitted where the pull request is open and targets an admissible base
(`resolveHostedProgressContext`), and accepting a completion checks the head only (`observeHostedReview` returns
`stale-target` for a moved head). That head check runs before the provider is polled, so it cannot serve unchanged: the
completion's observations are made after the receipt is observed. The request's observation is recorded with the launch
(D1.2), and the completion's is sealed with the result (`HostedSealedResultSchema`); a replayed result uses the sealed
facts, since a replay observes nothing (`readHostedAwaitReplay`).

**Where the fourth fails at the request, the request is not admitted** and no pass is spent: the pull request would not
show what base changed. The exit is a local read, which is given the difference (D1.4), or an accepted stop. The same
holds for an additional complete pass (D1.12). Base taking one of the change's commits and removing it is expected near
never. A base conflict resolved by hand on content an earlier read covered fails it where that pair no longer re-applies
cleanly, as it usually does; where base made the read's own edit, it can re-apply cleanly and pass. On a project with
only hosted sources each conflict that fails it ends in an accepted stop, and how often that happens is not measured. A
conflict only on content no read has covered, such as a later fix's, does not fail it: the pull request's diff shows
that resolution against the current base. An accepted stop that has since ended is no earlier starting point here; an
earlier read that stands before it still is. Where none does, as for a stop given before any pass or after only refused
completions, the complete pass the stop's end leaves owed (D1.11) is admitted as a first pass is, and the passes already
spent still count against the ceiling.

**There are three stops.**

| Stop                 | When                                                             | Cost                          |
| -------------------- | ---------------------------------------------------------------- | ----------------------------- |
| Not admitted         | An observation cannot be made at the request, or at the request  | Its remedy. No pass is spent  |
|                      | the head has no single merge base with the tip, or the fourth    | and nothing is recorded.      |
|                      | condition fails                                                  |                               |
| Completion not       | The completion's observation cannot be made                      | The provider's run is spent.  |
| observed             |                                                                  | No pass counts until it is    |
|                      |                                                                  | observed again.               |
| A refused completion | Anything observed at completion differs: the merge base (none or | The pass it spent, and one    |
|                      | several included), a tip that does not descend, or the pull      | more read once a request can  |
|                      | request's base, or the fourth condition fails at completion      | be admitted.                  |

- **Not admitted.** The remedy is the existing one for the condition observed: a retry; a base merge for two merge
  bases; and for none, confirming the branch is on the base it belongs to before any join. For the fourth condition it
  is the exit above. `composeCheckpointMovementPlan` already splits the two merge-base cases (`ambiguous-merge-base`;
  `base-unrelated`, with `checkpointUnrelatedBaseRemedy`).
- **A completion not observed keeps its request.** The provider has already run and the request is recorded, so a retry
  observes that request's completion again and requests nothing. It takes the result it finds then, which can hold more
  than an earlier poll saw; the ask names the provider's run as spent.
- **A refused completion is still a completed look.** Its findings are verified and disposed like any look's, and it
  counts against the ceiling, as a clean or findings result does today (`consumedPass` in `recordHostedAwaitAttempt`).
- **It gives no coverage.** Closure reads it neither as the latest complete pass nor as a concluded read. It does not
  meet the lane's bar whatever it found, and it does not conclude a held additional pass (D1.12). An earlier starting
  point stands if there is one.
- **A fresh read follows,** by the read-source rule (D2.2). A local source reads the difference from the last starting
  point, with no ask unless it finds something. Where the refused pass was a held additional pass (D1.12), that pass run
  again is the one fresh read, and no read of the difference is added to it. Where no local source can run, or no
  earlier starting point stands, it is a complete pass at the current head, where its request is admitted, under the
  lane's own rule: below the ceiling it runs, and at the ceiling the look's ask offers another complete pass or an
  accepted stop.
- **After a retarget that stays,** the next request waits until the pull request targets a base admission accepts, and
  admission stops with that remedy (`classifyCandidates` returns `blocked / base-mismatch`).

**How often.** The refusals are expected near never for a singleton or an Errand. One cause has an ordinary route: base
takes a commit the change also holds during the pass, as when a branch cut from an unlanded branch is under review while
that branch lands by merge. A lower-bound count found none in about 700 pull-request landings on this repository's
`main` over ten weeks, counting landings whose merge base lay off the first-parent line or that had more than one merge
base; the count misses a branch that later merged base. A second needs no rewrite or retarget: base edits a line an
earlier read changed where the later head no longer differs from base, as when the head restored the line or base made
the head's own edit, so the earlier read's composition conflicts while the head merges cleanly (Open Questions); how
often is not measured. Every other cause needs the base branch rewritten, replaced or unreachable, or the pull request
retargeted, during one pass, and none has been seen here. Two merge bases already present when a request is made are
history and not movement: admission refuses them with the base-merge remedy, and how often a request meets them is not
measured; the landing count above does not speak to it.

On a stack these observations are of whichever base the member's request was admitted against, and what the stops cost
there is the rebuild's to price (Delivery boundary).

#### D1.7 — When the comparison runs, and closure

The comparison is computed, and closure is read, just before every act that publishes or lands, against the base tip
observed then:

- publication, at its ask and when it runs, a resumed publication included;
- the merge, at its checkpoint (for an Errand, its merge ask) and again in the merge command, since both terminal
  commands plan again before they merge (`mergeIntegration`, `mergeErrand`).

**Closure is a separate question.** The comparison says whether the last starting point still describes what would land.
Closure says whether every look is finished, by one rule. Each look that a launch names for the change (D1.16) has its
findings disposed and their approved responses performed, whether or not it counts as coverage. Each approved code fix
has had its read, or the comparison carries it (D1.8), or a stop declines it (D1.11). Each approved criteria fix has had
the criteria reader's read where one can run, whatever the comparison finds, or a stop declines it (D2.2). A code fix
approved before code review was turned off owes no code read, and the ask says it had none. No look is pending, at
whatever head it was admitted on (D2.2), and no decision for an additional complete pass is unconsumed (D1.12). The rule
takes in a criteria read, which makes no lane progress, and a hosted completion refused as a starting point (D1.6).
Whether the lane's bar is met is a question of its own, read from the latest complete pass and the reads concluded since
(D2.7). A pending look whose head the change has moved off cannot conclude, since its target is stale (D1.4): the CLI
retires it, the next ask names it, and its read is owed again where the comparison calls for one. It retires the same
way a local result recorded at a head that moved before its last head check (D1.4); that result's findings are not taken
in, as today (`reduceLocal` returns `prepare-current-target` before reading them), and closure does not wait on them. A
retained earlier attempt does not settle a lane by itself, as `projectHostedReservationDischarge` allows today. Closure
at an act means what the unit owes before that act: a code pass that runs on the pull request (D2.2) is owed at the
merge and not at publication.

**With no starting point the comparison returns none,** which is neither a carry nor a difference. Where nothing is owed
before the act, because review is off or the code pass is owed later, the act proceeds and its ask says what is owed.
Where a read is owed before the act, closure is open on it.

**Base moving can end a carry at an unmoved head,** after a merge approval included. The command then stops with the
read as its continuation. Base's move alone does not undo a merge approval, which binds the head, the target, the merge
method and its policy fingerprint (`merge-method.ts`), and is asked again where one of those changes. Today both merge
commands also void it when base moves while a host refusal or a currentness requirement is being classified
(`drift-reconcile` in `mergeIntegration`, `base-moved` in `mergeErrand`); that goes, and they observe again, with the
comparison deciding as at any other base move.

**One order for both terminal paths.** A blocked plan, then the reconcile, then the comparison for a direct merge. The
design unit's checkpoint and the Errand's merge sequence these separately today (`checkpoint.ts`, `errand-merge.ts`).
What plans a base reconcile does not change.

**One window stays open, and is stated as a residual race.** Between the last observation and the host's own merge,
`mergePinned` sends the head and the merge method and no base, so a base that moves inside that window is not seen, and
a pull request retargeted inside it merges the approved head into another branch: `confirmPinned` sees the mismatch only
after the merge. What the project goes without: a base push or a retarget in those seconds is not compared. How often it
is hit is not measured; it needs a base push or a retarget within seconds of the merge. Nothing planned closes it.

#### D1.8 — What a fresh read is given

A read that the comparison calls for is given exactly the difference between the two would-land trees, with the commits
since the last starting point as context. An edit of the change's that base already holds on its own does not show in
that difference (the first limit). The reader has the whole head. A local complete pass is given the whole change, and
that difference where there is one (D1.4).

- Reviewed content that base has removed, and content no read covered that would now land, both show in that difference.
  The reader raises a loss as a finding if the change no longer stands. No further look is owed for it.
- The reader is given a difference between two trees, so no path list is needed and no path bound applies.
- **A difference made only of paths that are never reviewed carries.** The source is `classifyPathTreatment`, read with
  a context that names the owning design unit and the projected paths (`PathTreatmentContext`); without that context a
  projected record's path reads `reviewable`, and the roadmap is exempt either way (`PROJECT_DOCUMENTS`). The vehicle
  supplies the context, as `workUnitPathTreatmentContext` does for status today. It carries this way only when every
  differing path is exempt, and a conflict's paths are never filtered. Such differences still occur with records stored
  off the branch: the regenerated roadmap, and the committed spec copy where a project tracks one.
- An edit after the gates and before the criteria walk takes its head moves the finished head. The look reads the
  current head and nothing stops. After the walk, the launch refuses and the criteria are marked again (D1.2).
- A commit that fixes something no look recorded is the same case as any other commit: content no read covered, shown in
  the difference.
- A fix's read where base has moved since the last starting point is this read: the comparison's whole difference, fix
  and base move together (D1.4).
- A code fix the comparison carries owes no code read: what would land is what the last starting point describes, and
  the ask reports its finding as settled by the comparison. A fix carried whole is read by no one, so it makes no
  starting point, and where base later undoes its side the comparison shows the fix as a difference. A criteria
  finding's fix is not discharged by a carry: it gets the criteria reader's bounded read wherever one can run (D2.2).
- A chunked read of a difference is sized and bound by that difference and each conflicted path the comparison names,
  and the seam's coverage check takes the same paths, a conflicted path that does not show in the difference included
  (`code-review` § Chunk gate, `review-chunking` § Completeness and the seam).
- A material fix that a base merge follows before its read gets one read that covers both. The look that drew the fix
  did not meet the bar, so the lane's rule already asks for another complete pass or an accepted stop (D2.7).

#### D1.9 — The four limits

Each is a case the comparison does not decide rightly, with what guards it and what the project goes without.

**The first limit: what the last starting point's diff base already holds is base's.** If base later removes it, nothing
unread lands and nothing is read. Base's own change may have had no review, where code review is off or a stop was
accepted before any pass. The edge: where base takes one of the change's own commits and later reverts it, the loss is
carried if a starting point made in between has a diff base holding that commit, a stop included, and read otherwise.
One more case falls here, accepted by the Owner (2026-12-11): where base on its own already holds an edit a fix makes, a
whole path or one hunk, the fix's read is not shown that edit, since nothing that would land changes there. The fix adds
what base holds, deletes what base deleted, or removes the change's own copy of what base also added. The read's
starting point then counts the edit as read, and if base later undoes its side, the change lands the edit unread while
its record says it was read. That needs base to make the fix's identical edit on its own and then undo it; it is
expected near never, and how often is not measured. It is worse than today, whose pass reads the whole change from its
merge base and so shows the edit. The guard is the second limit's, the base branch's run after the landing, which tests
what landed and not whether it was read. How often base removes what a starting point's diff base held is not measured.

**The second limit: where Git's own clean merge combines two edits wrongly, both sides of the comparison agree and the
review carries.** Examples are a line the review deleted that base moved elsewhere in the file, a `merge=union`
attribute, and a configured merge driver. The guard is tests on the merged tree, and before the merge nothing need have
run them: the guard is the base branch's own run after the landing, where the project runs one. What the project goes
without: such a loss can reach the base branch and be caught there and not before. A host rule requiring a current base
has the project's required checks run on the merged tree before the merge, which catches such a loss only where one of
them tests for it; nothing else planned does. How often Git combines two edits wrongly and cleanly is not measured.

**The third limit: the host may land a tree local Git did not compose.** Under `merge.strategy: rebase` the host replays
the commits, and a replay can conflict where the merge is clean or produce other files. And local Git composes from its
own objects, ancestry and merge settings, so where the host's differ the two can compose different trees. The comparison
sees none of this. The guard is the base branch's run after the landing. What the project goes without: a project that
lands by merge, and whose local Git composes as its host does, loses nothing; any other can land a tree that no read and
no run before the merge saw. No unit is planned to close that and nobody measures it. It returns to the Owner if such a
project reports one.

**The fourth limit: a hosted read made against a base neither observation saw.** The limit is that property and not a
list of histories. Among them:

- base takes one of the change's commits, the provider reads, and base is rewound to where it was;
- the pull request is retargeted to another base, read there, and returned;
- the provider began reading before the request, as one set to review each push by itself would, and base took one of
  the change's commits, or the pull request was retargeted, between that start and the request.

In each the three observations agree, and the read is a starting point whose pair credits a diff its provider was not
shown. Nothing ARC observes sees it: a completion is accepted by when it was reported and not by when its read began
(`observeSince` in each adapter). A retarget needs no push, and a host's branch protection may allow a force push or a
bypass, so no host setting is claimed to prevent it.

- **How often.** Each history needs the base branch rewritten or the pull request retargeted around one read, or a
  provider that reads before it is asked while base takes one of the change's commits. None has been seen here. For a
  singleton or an Errand each is expected near never; how often a stack's retargets fall around a read is the rebuild's
  to price.
- **What the project goes without.** Where one happens, content can land counted as read that no reviewer saw. The guard
  is the base branch's own run after the landing.
- **Why it stands.** The design stops and reads again wherever a rule would have to hold across something it can
  observe; what no observation can witness is stated as a limit. A hosted receipt is trusted for the pull request's diff
  where D1.6's conditions hold, since a second read by the same provider has the same window, and giving a hosted
  receipt no coverage would end review for a project with only hosted sources.
- **What would close it.** The range a provider says it reviewed, bound to the result credited on every result path. One
  provider's summary names a range, of which `summaryCompletesHead` reads only the right end, and its findings and
  approval paths extract none; the other names none. No unit builds this. The host's timeline events for a rewound or
  changed pull-request base would close only the histories that fall inside the pass, and are not taken. The limit
  returns to the Owner if a project reports a read credited across it.

#### D1.10 — Acceptance cases

Each row is a Git history built in a scratch repository, with its required outcome under D1.3 to D1.6. "Read `X`" names
what the fresh read is given; `required` and `correction` are files in the histories. The rows are the acceptance
conditions, and each becomes a test. Each row names its history well enough to rebuild it. The histories that ran under
this rule are kept with the unit's notes as a starting point for the tests; a read in them is given the comparison's
whole difference (D1.4).

**Local reads**

| History                                                                           | Outcome                         |
| --------------------------------------------------------------------------------- | ------------------------------- |
| A read concluded after base took a commit of the change; base then reverts it     | Carries (first limit)           |
| The same, with a later fix after two more concluded reads                         | Read of the last fix only       |
| The head stays at its read; base takes the change's first commit and reverts it   | Read of the loss                |
| The same base history, then an approved fix and its read                          | Read the fix and `D required`   |
| The same at a fixed head after the code pass; a criteria read follows             | Read `D required`               |
| Base takes a mid-branch commit that deleted a file the reviewed head had restored | Read of the restored file       |
| Base rewinds behind a file that the read's diff base held                         | Read of that file               |
| The change's own later commit reverts a reviewed addition                         | Read of the deletion            |
| A line the review deleted is moved elsewhere in its file by base                  | Carries (second limit)          |
| Both sides edit a path with a `merge=union` attribute                             | Carries (second limit)          |
| A configured merge driver combines the two sides' edits                           | Carries (second limit)          |
| Base absorbs a reviewed edit on the same path                                     | Carries (second limit)          |
| A hand-resolved conflict is read clean, then compared again                       | Carries on the second look      |
| An accepted fix restores a path to its first-base value                           | Carries on the second look      |
| The local base branch lags the remote                                             | Decided on the observed tip     |
| Base moves during a read and deletes a path                                       | Read of the deletion            |
| Base removes reviewed content after the merge was planned, at an unmoved head     | Read, at the merge              |
| A rebased change with nothing else changed                                        | Carries                         |
| A history unchanged since its read                                                | Carries                         |
| The same history with one fix added                                               | Read `A fix`                    |
| A squash, a rename, duplicated or adopted commits, an equivalent rebuilt base     | Carries                         |
| The current head no longer merges cleanly into base                               | Reconcile first                 |
| A head with two merge bases                                                       | Could not run                   |
| A merge driver configured only locally shapes the composition                     | Carries (third limit)           |
| A fix with other edits adds a file base already holds; base then removes it       | Carries (first limit)           |
| A fix with other edits deletes a file base also deleted; base then restores it    | Carries (first limit)           |
| A fix with other edits removes a reviewed file base also added; base removes it   | Carries (first limit)           |
| An approved fix makes a change base has already made on its own                   | Carries; no read owed           |
| The same fix, carried unread; base then undoes its side                           | Read of the fix                 |
| A fix with one hunk base already made; base then undoes that hunk                 | Carries (first limit)           |
| A replacement ref is present at a review or landing command                       | Refused; remove it              |

**Accepted stops**

| History                                                                           | Outcome                         |
| --------------------------------------------------------------------------------- | ------------------------------- |
| A stop given with a fix, where the local base branch lags the remote              | Carries                         |
| Base takes a commit of the change and removes its path, after the ask             | Read `D required`; stop ends    |
| The same, for a stop given before any pass                                        | Stop ends; complete pass owed   |
| Base took that commit before the ask, and removes its path afterwards             | Carries (first limit)           |
| A stop after a refused hosted pass, at a head holding a hand-resolved base merge  | Holds at the ask                |
| A stop at the head of an earlier read, where base took the change's first commit  | Holds at the ask                |
| and then revised its path                                                         |                                 |
| A base merge resolved by hand after the ask                                       | Read of the conflict; stop ends |
| A head with two merge bases at the ask                                            | No stop is offered              |
| A head with no merge base at the ask                                              | No stop is offered              |
| A stop after a refused first hosted pass, later ended by base                     | Complete pass owed, as a first  |
| The same head after base is merged in                                             | Holds at the ask                |

**Hosted reads**

| History, between request and completion unless it says otherwise                  | Outcome                         |
| --------------------------------------------------------------------------------- | ------------------------------- |
| Base advances by a commit unrelated to the change                                 | A starting point                |
| Base takes a commit of the change                                                 | Refused completion              |
| Base takes a commit of the change and then removes its path                       | Refused completion              |
| The head adds a path and removes it; base takes the adding commit                 | Refused completion              |
| Base is rewound, whether or not the change's commits are involved                 | Refused completion              |
| The base branch is deleted and recreated behind its tip, with no force push       | Refused completion              |
| The base is replaced by one with no common ancestor                               | Refused completion              |
| Two merge bases first appear at completion                                        | Refused completion              |
| Base advances and removes content an earlier read covered                         | Refused completion              |
| The pull request is retargeted and left so, at an identical tip                   | Refused completion              |
| The same, after the head is confirmed and before the receipt is observed          | Refused completion              |
| A refused completion with an earlier read standing                                | Read `A correction`             |
| Two merge bases at the request                                                    | Not admitted                    |
| After a read, base took a commit of the change and deleted its file, before a     | Not admitted                    |
| fix's request                                                                     |                                 |
| After a read, base advanced by unrelated work, before a fix's request             | A starting point                |
| After a read, a conflict on a file the read covered was resolved by hand          | Not admitted                    |
| A fix conflicted with base on a file no read covered, resolved by hand            | A starting point                |
| After a read, a hand-resolved conflict on a line it changed that base also made   | A starting point                |
| The same, after a stop given before any pass, which the conflict ended            | A starting point                |
| Base takes a commit, the provider reads, base is rewound to where it was          | A starting point (fourth limit) |
| Base is rewound and then advanced                                                 | A starting point (fourth limit) |
| The pull request is retargeted, read, and returned                                | A starting point (fourth limit) |
| The provider began before the request; base took a commit in between              | A starting point (fourth limit) |
| The provider began on another base; the pull request was retargeted, then asked   | A starting point (fourth limit) |
| A stack member admitted on its predecessor's branch, which does not move, while   | A starting point                |
| the configured base takes the predecessor's commits                               |                                 |
| A stack member admitted on the configured base, during the same landing           | Refused completion              |
| A stack member whose predecessor's branch advances by an unrelated commit         | A starting point                |
| A stack member whose predecessor's branch takes a commit of the member            | Refused completion              |

The fourth-limit rows are required outcomes: the test asserts the read is credited, so a later change that closes the
limit shows as a changed row.

The four stack-member rows test the rule with the admitted base as a parameter. They change nothing a stack member does
before the rebuild (Delivery boundary).

#### D1.11 — The Owner-accepted stop

An accepted stop is the Owner's standing decision that a unit's review ends short of the lane's bar. It is recorded as
accepted risk and never reads as a clean result.

**What it survives.** The fixes approved in the ask it was given with, and a base move after which the head would still
land what the stop accepted. The session reports the movement at the merge ask and never asks again, revokes the stop or
routes another metered pass on movement alone.

**What ends it.** A difference in the comparison, a base merge resolved by hand included: the stop ends where what would
land differs from what it accepted, and not on a commit that leaves that unchanged, such as an edit and its revert. The
session then reports and asks once. Where no concluded read stands before the stop, given before any pass or after only
refused completions, its end leaves the change with no complete pass, so a complete pass is owed and not a read of the
difference alone. A comparison that could not run is a retry. At an unmoved head the same comparison decides, since base
can remove accepted content there; `run-errand` holds an Errand's stop today on `arc base drift`'s `movement: disjoint`
at the accepted head, with the accepted base an ancestor of the new one.

**What it covers.**

- Given in the ask that approves fixes, those fixes get no fresh read. That is the Owner accepting less, and the ask
  shows what the fixes would otherwise trigger.
- Given with fixes, it also accepts the criteria unconfirmed for those fixes, in one stop with one record. No criterion
  is re-marked under it, and the gates still run (D1.13).
- A finding posted later on the pull request, by a hosted reviewer the project opted into, does not end the stop, and
  ARC does not take it in as a finding: the look it would answer has ended (D2.2). The stop's ask and the merge ask say
  so. The Owner, who sees the finding on the pull request, may take another complete pass at the merge ask (D1.12), a
  complete pass at the head then current whose findings are disposed as any look's. Where the stop retired a pending
  hosted request, ARC cannot witness which review answers a later request on that pull request, since no provider names
  the request in its review: the retired request's review, reported at or after the new request, can conclude the pass
  (`observeSince`), or the CodeRabbit adapter can end the new request as a terminal failure, and later ones on that pull
  request at any head, while an earlier request there has no reply, created before the next request, that reports it
  finished or refused (`earlierRequestGenerationsSettled`). So ARC promises a new request and not a second evaluation. A
  hosted terminal failure does not block an accepted stop (D2.8), so the Owner can end the held pass with one. What the
  project goes without is a read begun after the ask; where the adapter fails the request, a later hosted pass on that
  pull request can fail too, and the held pass ends by a local read or a stop. It needs a stop while a hosted request is
  pending and a pass requested before that request's review is posted, and is expected near never. Closing it needs a
  provider that names the request in its review; the adapter's failure of later requests predates this unit, since a
  push during an unanswered request meets it today. A review that reviewer leaves blocking the merge on the host is the
  host's own verdict: it is shown before the merge (D2.12) and the stop does not clear it, so dismissing it, which `arc
  review hosted dismiss` refuses while that reviewer has an unresolved thread (`dismissHostedReview`), or asking for
  re-review is the Owner's direction.
- It ends what review owes and not what was approved: fixes approved before or with the stop are still performed, unless
  the Owner withdraws them in the stop's ask.

**Before any pass.** A stop may be given at zero passes, whatever the obligation level, a `required` review included. It
is always the Owner's explicit word at that head, recorded as accepted risk with no review run. The session never skips
a review by itself: this is the only exit for a routed review that cannot run. It differs from project routing, which
may only raise an obligation: a setting lowers the floor for every change, and this accepts a risk for one head. A
design unit's stop is honored at zero passes today (`resolveReviewPolicy` checks a bound stop before it selects a
source); the Errand whose first source cannot run has no stop today, and gains this one.

**One command and one record, for every vehicle.** The stop is a typed command and never a hand-composed lane judgment.
It needs no open pull request. Its record holds the pair (D1.5), the fixes it was given with, and for a design unit's
fixes made after publication whether they change a shipped outcome or add a deferral (D2.11; A13), the head and pass
count it was given at, and the Owner's reason for accepting the risk, as the Owner gave it. The pass count is provenance
of the judgment and not authority over a later head. Today the stop is dropped when a Candidate advances, so the fix it
authorized destroys it, and an Errand's stop is per head and cannot be given in the ask that approves a fix. Both go.

For an Errand and a singleton the stop is the only acceptance. The stored applicability selections go (D1.15), and the
pending re-verification state goes with the Candidate, so a re-verification needs no stop of its own.

#### D1.12 — An additional complete pass is held across heads

The Owner's choice of another complete pass is stored at the ask that takes it, where a resumed session reads it too. It
belongs to the change and not to a head.

- It holds through any head movement, the approved fixes' and any other, until a complete pass concludes at the head
  then current. A head that moves while that pass runs makes its read a stale target, so the pass runs again, at the
  cost of another complete pass (D1.4). A local result concludes it only once confirmed at its head after its receipt is
  written, since the receipt is written before the last head check (`publishAttestReceipt`, then `confirmTarget`): the
  CLI records that confirmation, from the check or from a replay at an unmoved head, and a resume that finds none
  confirms at an unmoved head and otherwise takes the result as stale. A hosted completion is confirmed by the
  observations sealed with it (D1.6).
- Closure reads it wherever closure is read (D1.7), so the unit cannot publish or land past it.
- A hosted completion refused as a starting point does not conclude it (D1.6).
- A stop the Owner gives in an ask that names the held pass ends the hold. Cancelling a dispatch of the pass (D2.8) does
  not: only that pass concluding, or that stop, releases it.
- It can be recorded after a lane has closed.

Where the pass can run only on the pull request, the hold sits at the merge and publication does not wait on it. A
reopened unit whose pull request was closed could otherwise neither publish nor run the pass.

Today the decision stops applying once a fix moves the head or the pass count: `reaches` in `native-extra-pass-reach.ts`
selects a decision only at its own head and count, and `invalidAdditionalPassReason` requires the exact target. A
session that resumes after the response is recorded cannot tell the pass was asked for, and under `incremental` routing
a proved chain can close the lane without it.

#### D1.13 — Verification across a fix and a moved head

**After a fix's read, every criterion is re-marked.** A code fix's read is given what the comparison calls for (D1.8)
and no criteria, local or hosted alike, and a criteria finding's fix is read by the criteria reader (D2.2). No reader
names which criteria a fix could affect, and the session does not say, since that would be judging a check on its own
commits. Each re-marking is a mark, one evidence pointer and any named deviation per criterion. `arc check` covers the
automated checks. An Errand has no criteria, so nothing changes there.

**The marks when the head moves.**

| Case                                                 | Marks                                             |
| ---------------------------------------------------- | ------------------------------------------------- |
| The comparison carries, and no fix's read runs       | Carry; the gates run at the new head, as now      |
| A read of the difference runs, local or hosted       | Every criterion is re-marked at the new head      |
| No read runs: reads are off, or none can run         | Every criterion is re-marked at the new head      |
| The head moved between the marks and the first look  | Every criterion is re-marked at the new head      |
| An accepted stop given with fixes                    | None is re-marked; the ask says so (D1.11)        |

The session may not choose which criteria a difference touches, so it is every criterion or none. Each re-marking is
witnessed by a new launch (D1.2), which checks the marks and not the merge gate (D2.12).

#### D1.14 — A base merge resolved by hand is read before its push

A base conflict resolved by hand commits without the Owner unless the resolution is a design question: more than one
defensible resolution, differing in something a user, a test or another unit would see. That rule shipped at
`2de9a195fd` as a bounded exception (`DEV-RULES.ARC` § Review-Increment Invariant; `integrate-design-unit` Step 10): it
holds for a design unit's base reconcile after its review obligation is settled, on complete host-admission evidence.
This unit uses it where it holds and does not widen it. Elsewhere, before that settlement or on an Errand, the
resolution goes to the Owner before its commit, at a stop that shows it and the alternatives set aside. The session
names each alternative it set aside and why it is strictly worse; where it cannot, that is the design question.

This unit moves the read. The session commits the merge, the comparison runs, the read it calls for is made with the
conflicted paths named, and then the session pushes. Where the comparison is clean and equal, no read is owed. An
unpushed merge is still reversible, and a head-bound read does not need the pull request to name that head. The
resolution and the alternatives set aside are disclosed at the stop that follows.

Four shipped behaviors change with it: `run-errand` and `integrate-design-unit` Step 10 push the merged head before
review re-enters; `resolveReviewStatus` rejects a head that differs from the observed remote one; an awaiting-merge
Errand's `matchingOrdinaryErrand` requires the recorded pull-request head; and `resolveLocalPolicyTarget` refuses a head
ahead of the open pull request's, with a push as its remedy (`classifyCandidates`). A local read accepts such a head, so
a hand-resolved merge, or a reopened unit that kept its pull request, is read before its push. A host action still
requires the exact remote head.

**Where no local source can run,** no reader can read a difference before the push, and the read-source rule applies
(D2.2): the merged head is pushed under the push interlock and gets a complete pass on the pull request under the lane's
own rule where D1.6 admits it, and otherwise an accepted stop. Where the fourth condition fails (D1.6), as it usually
does for a conflict on content an earlier read covered, the ask that discloses the merge offers the stop.

#### D1.15 — The Candidate's removal from the singleton and Errand paths

**The stored selections go.** `covered`, `review-required`, `targeted-check` and `changed` are no longer recorded for an
Errand or a singleton, and the functions that record them go for those vehicles (`resolveReviewApplicability`,
`resolveReviewApplicabilityBatch`, `resolveCandidateApplicability`). All three sit behind one command, `arc candidate
applicability resolve`, which also takes a stack member's selection: the cut is made at the request and the vehicle, and
the command stays for a stack member. The Owner's remaining choices, another complete pass or an accepted stop, are made
in a look's ask and have a route on every vehicle, a published singleton included.

**The checkpoint's refusals.**

| Refusal today                                                              | For an Errand and a singleton                  |
| -------------------------------------------------------------------------- | ---------------------------------------------- |
| `candidate-missing`, `candidate-record-moved`,                             | Goes with the record                           |
| `candidate-publication-stale`, `candidate-publication-boundary-staged`     |                                                |
| `candidate-unexplained-delta`                                              | Head movement since the last look: D1.3        |
| `candidate-convergence-pending`                                            | The fix's fresh read and its checks            |
| `bounded-review-residual`, on the Errand's merge                           | D1.3; no judgment is asked                     |
| `hosted-reservation-pending`                                               | Stays, for a project with a hosted source      |
| `lifecycle-incomplete`                                                     | Stays                                          |

The arms at merge time are unchanged: checks pending, checks failed, check evidence unavailable (`checks-unavailable`),
the head moved, the merge method moved.

**A singleton's commands.** `arc attest` is not run for a singleton, and `arc review pre-publication`'s Candidate
composition and its publish-ready mark do not apply to one. Both stay for a unit with a private delivery plan until the
rebuild.

**The Errand's carry.** `readCarriedErrandReview` already carries only on an accepted proof and otherwise returns
`null`. Its refusal becomes a read of the difference in place of a whole new look, and its proof becomes the comparison.
A carried result, bound to its own head, serves as the preceding look for the driver and for hosted admission, which see
only current-head attempts today.

**The Candidate's own proof goes with it.** `projectGitCandidateApplicability` carries where the verified and current
subject digests are equal, and otherwise measures from the merge base of the verified revision and the current base, so
where base takes part of the change and reverts it, verification carries over the loss with no ask. A singleton and an
Errand no longer use it.

**Tests.** The measured surface is in Boundary and build shape. A test that asserts Candidate state on a singleton or
Errand path is rewritten against the head-bound records or deleted with the behavior it covers; a test of a stack member
or of the record's own modules does not change.

#### D1.16 — Stored shapes change, and older records stay readable

No format number is raised, and a reader tells shapes apart by content (Prerequisites). One record is a new kind. Every
other change adds a shape to a kind that exists.

| What changes                                             | How                                             | Decision     |
| -------------------------------------------------------- | ----------------------------------------------- | ------------ |
| The launch, with the reads it admits, skips or leaves    | A new kind, on a path no existing kind matches  | D1.2, D1.6   |
| owed, the criteria fixes it witnesses, the task list's   |                                                 |              |
| version it binds, each criterion's mark and named        |                                                 |              |
| deviation, and a fix's answer after publication          |                                                 |              |
| A binding for a singleton without a Candidate            | A new `kind` in `ReviewEvidenceBindingSchema`   | D1.1         |
| A singleton's integration boundary without a Candidate   | A new version beside the two it has             | D1.15, D2.10 |
| A hosted completion's observations                       | An optional member of the sealed result         | D1.6         |
| The accepted stop's pair, what it covers, its fixes'     | A new choice in `review/decision`               | D1.5, D1.11  |
| answers after publication and the Owner's reason         |                                                 |              |
| The additional-pass decision, held by the change         | A new choice in `review/decision`               | D1.12        |
| A local result's confirmation at its head, after its     | A new choice in `review/decision`, written by   | D1.12        |
| receipt                                                  | the command that confirms it                    |              |
| A disposition set with no verification scope             | The scope becomes optional                      | below        |
| The Owner's decision on a recurring cause                | An optional member of the approved disposition  | D2.7         |
|                                                          | record                                          |              |
| A cancelled dispatch's mark                              | A new choice in `review/decision`, written      | D2.8         |
|                                                          | before the outcome; attestation refuses a       |              |
|                                                          | marked attempt                                  |              |
| The launch a criteria pass record came from, and its     | An optional member, and an artifacts shape      | D1.2, D1.16  |
| design parts, a layered pair included                    | beside the single-spec one, in                  |              |
|                                                          | `review/adversarial-pass`                       |              |
| The hosted-request owner index's key, on a singleton and | Keys on the request ID the launch names         | D1.16        |
| an Errand                                                |                                                 |              |

Each row is added to the register when the unit opens. The criteria pass's artifacts shape holds each design part the
launch handed out, a single spec or a PRD and RFC pair, and a reader tells it from today's single-spec shape
(`TaskArtifactsSchema`) by content.

**A look counts only where a launch names it.** An older look has none, so on a singleton or an Errand it is history: no
starting point, no part of the bar, and not read by closure. An older stop holds no pair and an older additional-pass
decision is not held by the change, so neither binds, and an older approval belongs to an older look. A launch never
names a request a stored attempt already has. A request's ID is derived from its content, the logical pass included, for
a local and a hosted request alike (`HostedAdmissionPreimageSchema`), so a review redone at an unchanged head would
reproduce an older one. A redo's passes therefore take logical pass numbers after every stored one, and each starts at
retry generation zero, as the outcome set's rules require (`review.outcome.local-generation-gap`). The hosted-request
owner index answers a replayed request before admission (`readDurableHostedRequestReplay`) and keys its entries without
the pass (`hosted-request-owner-index.ts`), so a redo would be handed an older request's ended result. On a singleton
and an Errand the index keys on the request ID the launch names, which is computed before admission and holds the
logical pass, so a redo is admitted fresh and a retry of the same request still finds its own entry. A request from an
older build has no launch and matches no new key, so replayed it is a new one, as after teardown (D1.18).

**Nothing is added to a design unit's or a full Errand's in-flight record.** An older build in another checkout parses
that record for every pinned review in the clone (`createNativeLocalSourceSweepRecords`) and stops on a field it does
not know. A singleton's look bound to its head is a shape that build already reads, so this unit's own reviews stop no
other checkout before it lands. A cancel's mark is a decision of its own, written before the ended outcome, and the
outcome keeps today's shape, so an older build's sweep reads it as it reads a failed run's; a cancel interrupted between
its writes leaves the look pending and marked, attestation refuses it from then on, and running the cancel again
finishes it (D2.8). One window is left, and the cancel's mark decides it (A1).

- A cancel interrupted between its mark and its outcome while an evaluator on an older build is still running in that
  clone. The older attester reads no decision (`attestLocalReviewWithinLocalReviewLock`), so it writes its own outcome.
  A failure it writes with no receipt is the same record a cancel writes (`terminal-failure`, `consumedPass: false`, no
  receipt), so the mark decides it and the look ends as cancelled, whichever build wrote it; an outcome with a recorded
  receipt (`readLocalReviewReceipts`) ends as that build attested it. A failed run in that window therefore blocks
  neither another source nor a stop at that head: the cancel was the decision made first, and a failed run says nothing
  about the change. It needs two builds in one clone, an older-build evaluator still running, and a cancel interrupted
  between two writes; it is expected near never, and how often is not measured.

**The launch's kind is registered in `main` first,** as a small change of its own, before any build writes a launch. A
stored path that no kind admits keeps an older checkout's projected files at their old state for every unit, until its
CLI admits the path. With the registration in `main`, a CLI that registers the kind is always the way back, also if this
unit is abandoned: in this repository, merging `main`; in another project, installing a release that carries it. A
checkout whose CLI lacks the kind at the first launch has stale files until it has one. The same change makes a review
record its schema rejects name updating the CLI, where a newer ARC may have written it, beside restoring it; today the
refusal names only restoring a valid version (`decodeStoredReviewRecord`). An older checkout holding that change stops
on a newer build's integration boundary with updating its CLI as the remedy; one without it reads the restore remedy
alone. On a new decision choice or a singleton's evidence it also stops, but the listing that reads them says to repair
the stored entry and names no update. That stays (A4): only a design unit's own review commands reach it, on a checkout
put back on an older build. The window is stated and not measured.

**A unit in the middle of its review starts it over** (A3), with its older records in place and readable. ARC does not
end an older pending look by itself, and no ask lists what the older review left open or shows its unit the review terms
again: before the public release the project adds no migration aid. A pending older look stops a new one until a command
that exists today ends it: a local one is cancelled, and a hosted one is awaited, which ends it once the reviewer
answers or the pull request's head moves. A review an older build cancelled carries no mark (D2.8), and it blocks
neither a new look nor an accepted stop at its head, since no launch names it.

The holders are the design units and Errands of this repository in review when this lands. They lose ARC's reminder of
findings shown and not disposed, approved fixes not made and replies owed on hosted threads, and, past the gate that
shows them, the review terms (D2.5). The notice that goes out at this unit's merge (ADR-047) replaces both: it asks each
session to settle those things before it merges `main`, and it carries the terms.

**A stack member changes nothing.** Every shape it reads and writes today stays, its disposition sets with a scope
included, so a member in the middle of settling a finding finishes as it would today. That is tested across the upgrade.

**The disposition set's scope.** `proposedVerification` is required today, and `createFixAuthorization` copies it into
the approval. Once fixes carry no scope (D2.6), no reader on an Errand's or a singleton's path decides anything from
one, an older set that holds one included; today `projectFixConsequence` routes an Errand's next pass on a `full` scope,
and that goes with D2.6. Checking an older record's integrity still reads the scope as written, since the
authorization's identity includes it (`validateFixAuthority`). A stack member's set without one is refused. A reader
tells the vehicles apart by the record's binding and never by a missing field.

**An approved record written with no Errand** (its binding is null) needs no repair verb: it belongs to an older look,
which does not count.

**The attempt number stays in the records and leaves what the Owner sees.** `logicalPass` binds approvals to attempts.
The Owner is shown one counter, complete passes against the ceiling (D2.7).

#### D1.17 — The new readers read each fact once

The readers this design replaces repeat their reads: one fix to a movement check accounted for 906 of 916 repeats in one
suite, and the response path lists review records on every call. The readers built here follow four rules.

- Each exact-head fact is read once per command and passed down.
- An answer is keyed on full object IDs and the exact argument list.
- Nothing read before a review lock was taken is served under it, and nothing read under it is kept afterwards. Reuse
  across a lock once returned `applicable` where a fresh read caught a moved base. A read is reused only within one lock
  scope and between fetches.
- One Git-common-directory publisher is created per checkout where the command starts, and passed down. The common
  directory locates the review lock, so the freshness rule exempts it.

**The reads whose freshness the design depends on** are never served from an earlier command, and are read again after
the command's own fetch:

- the remote base branch's tip at each comparison (D1.3, D1.7);
- the head when a read is confirmed (D1.4);
- the base tip, the merge base and the pull request's base at a hosted request and at its completion (D1.6).

**The common-directory sites** are listed from the code when chunk 1B is built, since the lane's removal changes them.

The same holds for whichever review-record listings the model keeps. Invalidating on writes through the ports is not
enough, since some records are written straight to the store.

A counting test over every vehicle is the check: one common-directory resolution per command; one read of each
exact-head fact within a lock scope and between fetches; and a new read of it across a lock or after a fetch.

#### D1.18 — In-flight review state ends with the unit

Stored review records stay as they are. Outcomes, evidence and decisions belong to the work item and archive with it,
and the store refuses to remove a planning pass. They cost nothing there and block no other unit.

The in-flight state in the Git common directory gets a terminal owner. A unit's in-flight records, and the review
sources only they name, are removed at `arc teardown` for a design unit and at `arc errand close` or `abandon` for an
Errand. Nothing removes them today, and landed residue once blocked an unrelated unit because integration parsed the
whole directory before scoping by lineage. A review source that another live owner's unfinished review still holds
stays, as the sweep decides today (`createNativeLocalSourceSweepRecords`). The same step removes the in-flight records
of every owner the store shows as archived, so what units left behind before this lands goes at the first teardown or
close after it, and so does what a crash skipped. Archived is not always landed: a unit archived by hand ahead of its
merge (`arc archive --yes`), or by an older build, can still be merged, and the merge can still call for a read (D1.7,
A7). So a record of another owner's look still pending is never taken, nor a record of a live unit or of an owner the
store cannot read, and a record that a pinned source still depends on is left to the sweep. A terminal act first ends
its own unit's pending looks, as a cancel ends a local one (D2.8), and any local operation it published and never
admitted (D1.2), then removes their records. On 2026-12-10 one clone held 243 in-flight records from 96 owners, 94 of
them archived. Removal is best effort: a crash before it, or a teardown in another clone, leaves the state where it was.
Records in the formats unused since the store cutover name no exact owner, so no terminal act removes them (A5). Keeping
retained records out of another unit's read is `review-operation-state-isolation`'s.

**The hosted-request owner index goes at the same point.** It is machine-local and has no delete today
(`HostedRequestOwnerIndex`). Replay protection lasts while the unit is live on that machine. After teardown a replayed
request finds no entry and is a new request, admitted or refused by stored progress like any other. Left in place, an
admitted entry whose operation is gone answers a replayed request as ambiguous until the lane advances past it
(`readDurableHostedRequestReplay`).

### Part 2 — The landing sequence

Chunk 2. What stops exist between the finished head and the merge, what each ask carries, and what the CLI carries
between them.

#### D2.1 — Two workflows, split at publication

One workflow runs to the publication ask: the gates, the author's check, the criteria walk, the launch and both reads,
the look's ask, and the fixes with their reads. One runs after it: the push and the pull request, the checks on the
published head, then the merge, and the archive after it (A7).

- `verify-design-unit` and the singleton's part of `prepare-design-unit` become the first; `integrate-design-unit`
  becomes the second. `prepare-design-unit` goes for a singleton and stays for a unit with a private delivery plan until
  the rebuild, since its first step dispatches that plan's private preparation.
- **Session start and recovery follow the split.** For a singleton they select the first workflow until publication is
  approved, as the integration boundary records it, and the second after that, so a session interrupted between the
  approval and the push resumes at the push. A reopened unit with no task returns to the first, whether or not it kept
  its pull request. Neither asks for a Candidate. Today `sessionTypeAcceptsWorkflow` admits prepublication only with
  `prepare-design-unit` (stored as `prepare-work-unit`), and recovery proves a Candidate to reach it
  (`candidatePrepublicationProjection`). A unit with a private delivery plan keeps today's route until the rebuild.
- **The verification report is not a stop.** It is not a decision unless a criterion is unmet or findings need
  disposing, and those stop anyway. The verification task widens to include the two reads and the reads of the fixes
  they draw, criteria fixes included, and closes at the publication ask. A fix committed before then is covered by its
  look's disposition approval (`DEV-RULES.ARC` § Review-Increment Invariant), and the task still closes at a structured
  approval, so § Task interlock is not amended.
- **One case keeps today's stop.** When verification itself changed tracked files, that commit needs its approval before
  the reads can see a head. How often that happens is not measured; if it proves common, verification's cleanup moves
  into the last implementation task so that verification only reads.
- Release notes and completion content are composed before publication, so on a clean landing nothing is authored after
  review. The one exception is a cohort's closeout where the archive finds this unit the cohort's last member: it is
  written to the store at the archive and moves no head.

**The Errand.** `run-errand` keeps only what differs for an Errand: it has no criteria, and its gate is the change gate.
A full Errand's push moves behind its review. The code pass reads the Errand's local head, and the policy target already
names a head with no pull request. Admission still asks the host whether a pull request exists and accepts none
(`resolveLocalPolicyTarget`). As today, a host that cannot be reached once the repository is known blocks a local
review, and a failure while the repository is being found gives a local-only target with no pull request
(`resolveChangeRequest`); publication needs the host anyway. The push and the pull request come at publication. The
change gate releases a clean publication, since a clean look leaves the change it approved as it was, so a clean full
Errand asks twice, at its change gate and its merge, as today; a look with findings carries publication in its one ask.
Today `run-errand` § Ship — full protection pushes the branch before it resolves review. A checkpoint pushed when a
session leaves an Errand early stays under the push interlock.

#### D2.2 — The reads

The launch (D1.2) is followed by two reads of the same head, the criteria read and the code pass, which share one ask
and one fix round. Where the code pass runs on the pull request instead, it follows publication and has its own ask.
Real rework that would waste the code pass is uncommon, so they are not run in series.

**The criteria read runs by default and is not an offer.** It stays its own lens and does not fold into the code pass.
Across many design units it has nearly always found a gap, mostly of the kind "met, but not under this condition or on
this arm". It does not run where a project turns it off (Prerequisites) or where no fresh reader can run; the author's
criteria walk is then the only verification, and the ask says so.

**Where the code pass does not run before publication.**

| Case                                    | What happens                                                                    |
| --------------------------------------- | ------------------------------------------------------------------------------- |
| Code review is off                      | No code pass, and the ask says review is off                                    |
| Only hosted sources                     | The code pass runs on the pull request after publication, with its own ask      |
| A hosted source selected first, by the  | The same, on the pull request after publication                                 |
| list's order or an explicit choice      |                                                                                 |
| A local source that cannot run, beside  | The same, on the pull request after publication                                 |
| a hosted one                            |                                                                                 |
| A routed review that cannot run at all  | Never skipped by the session: its exit is an accepted stop at zero passes       |

- A hosted source needs a pull request (`sourceDiagnostic` returns `source-awaits-change-request` without one). The
  criteria read still runs locally first, so with only hosted sources each read that leaves something to decide has its
  own ask, the code pass's after publication; a clean landing still has two decisions, publication and merge (SC5).
- **A hosted reader is given the pull request and nothing else**: its diff, and its description, whose reviewer notes
  carry the decisions (D2.4). ARC attaches no design. Where the pull request's diff holds the committed spec copy at
  that look (`storage.track_design_docs: specs`, D2.4), the diff carries the design. The look's ask says whether it did,
  read from the diff and not from the setting, and claims nothing about what the provider read.
- The policy already reserves a hosted source ranked above an available local one (`resolveReviewPolicy`), and this unit
  keeps the project's order.
- **A chunked pass does not fall to a hosted source by itself.** Both pull-request sources take a whole target only, so
  where its local reader cannot run, the choice is the one `code-review` § Chunk gate has: an explicit whole-target pass
  by a source that can take it, a recovered local reader, or an accepted stop.

**Which reader performs each read.**

- A criteria finding's fix is read by the criteria reader, bounded to that fix, and the reader checks the criteria its
  findings concern. That read is owed whatever the comparison finds, a fix base already holds included (D1.8). A project
  with code review off still reads its criteria fixes this way. Where code review runs, the fix also moves the head, and
  the code lane reads it where the comparison calls for a read (D1.3), by the next two rules.
- A code fix's read, and a read of a difference the comparison calls for, go to a local source where one is configured
  and can run.
- Otherwise, where the vehicle has a pull request, the read is a complete hosted pass on it, where D1.6 admits it,
  counted against the lane's ceiling. ARC requests every hosted review at complete coverage
  (`hosted-incremental-unsupported`), and a range read needs `delegated-agent` (`selectDeltaReviewSources`).
- Otherwise the only exit is an accepted stop.

A project with only hosted sources therefore pays a metered complete pass, or takes a stop, for each fix and each
difference. Where the criteria read's fixes move the head before publication, the hosted code pass reads the published
head, and the criteria read reaches it through those fixes' bounded reads.

**A review under way when the source list is emptied holds.** Closure reads the looks the launches name for the change
and not the list as it stands (D1.7). A look that is pending, or whose findings have no performed response, keeps an
Errand's publication and its merge closed, as it keeps a design unit's. It ends by finishing, by a cancel before a
result was recorded (D2.8), or by an accepted stop. A held additional pass ends only by concluding or by a stop that
names it (D1.12). After that no further look is owed, review being off; fixes already approved are still performed
unless the Owner withdraws them in that stop's ask (D1.11). An Errand's status therefore tells a look open at the exact
head from review merely owed, and its route stops on the first; `run-errand` completes the lane on a `no-op` resolution
today.

#### D2.3 — The author's check and the criteria walk

**In a design unit, the author check's findings take no approval round.** With the verification task open until the ask,
the author check is the session's own review of unfinished work and takes the in-scope path of `DEV-RULES.ARC` § Review
finding mutation guard. Two shipped passages change: the guard names the author check among the formal passes that need
complete-set approval, and `verify-design-unit` has its approved fixes land before verification's evidence is gathered.
A finding the session would not fix goes to the ask. An Errand's author check runs after its change gate and its commit
(`run-errand`), so its findings keep their approval round, as now.

**The criteria walk stays, slimmer.** It is a mark, one evidence pointer and any named deviation per criterion, made
before the reads, and an unmet criterion still stops there. Its prose report goes: the ask after the reads shows the
marks beside what the reads found. It rests on those two jobs, the marks and the early stop; what the walk alone catches
is not measured.

**What the shipped text calls each check (A8).** Under a delegated build the session that verifies a unit often did not
write it, so the text the two workflows and the review methods ship names each check by what the session did, with
`source-grounding`'s runner labels: author-run, separation failure, incidental exposure, independent. "Author" names the
side accountable for the work, as in the author check, and never says that the verifying session wrote the change; no
text calls verification the implementer's pass. This is wording only: whether a non-builder's code check shrinks, and
what the independent criteria read adds after a fresh session's walk, stay with `verification-falsification-contract`
and `workflow-eval-harness`.

#### D2.4 — A design reaches its reviewers through the brief

No copy of the spec is committed by default. The CLI gives both fresh reads the stored design, both halves of a layered
design included, so on a clean landing only a base reconcile can move the head between review and merge. For people, the
pull request's reviewer notes carry the decisions, as `pull-request-format` already rules when no design is in the diff.

`storage.track_design_docs` changes its shipped default from `specs` to `none`. `specs` stays as an opt-in. For a
project that keeps it, publication exports and commits the copy before the push, and its removal commit after review
needs no read and no new proof when it touches nothing else, since the export path is never reviewed (D1.8). Today
`exportWorkUnitSpec` writes the copy only inside attestation and after a performed response, neither of which a clean
singleton runs here, and writes nothing for a layered design.

#### D2.5 — One ask per look, and the review terms shown once

Each look that leaves something to decide ends in one ask. It carries:

- the look's dispositions, with the two reads' counts shown apart (D2.7);
- what follows the fixes: the read each fix gets, the next look, and at the last allowed pass the choice at the ceiling;
- where it offers an accepted stop, the base that stop takes (D1.5) and what the fixes would otherwise trigger (D1.11);
- each local review cancelled before a result (D2.8);
- what `arc review respond`'s report shows of each local code read's disclosure, with nothing added (A2), and any run
  refused because its evaluator received the author's reasoning, to accept or rerun (Prerequisites); a criteria read and
  a hosted read have nothing to show.

After it, a stop is raised again only when a fix lands outside the findings' scope or grows past what was approved, when
a fix's read finds its finding unresolved, when a new finding appears, when the reader a fix's read was approved with
can no longer run and the read that replaces it would be a complete hosted pass or a stop, when a hosted fix read's
delivery is ambiguous, since a round returns to the approver on ambiguous host state (`DEV-RULES.ARC` § Review-Increment
Invariant), when a hosted fix read's completion is refused and the read that replaces it would pass the ceiling, since
the ceiling choice is the Owner's (D1.6, D2.7), or when a fix's local read is refused because its evaluator received the
author's reasoning, since only the Owner accepts that result or has it run again (`checkLocalAttestDisclosure`,
Prerequisites). An approval covers one fix, so an unresolved finding comes back to be disposed again.

**Large sets are shown grouped**, by chunk for a chunked change and otherwise by fix area. The Owner may answer per
chunk or fix area in one reply, and the set stays bound whole: no fix starts until every group is answered. One
disposition can be changed without proposing the set again.

**Each finding is shown by its stable identity**, or by a label the result maps back to it, and a reference to an
earlier look's finding names that look. Today `reportEntries` in `disposition-report.ts` numbers each look's findings
`F1` to `Fn` by position.

**The review terms are shown once.** They come from project policy and are shown at a gate that already exists before
review: the last task approval for a design unit, the change gate for an Errand. The Owner is asked again only when
review would leave them.

**What the session recommends** for a finding confirmed at source. This changes what is recommended and never who
approves.

- **In code,** it weighs how likely the case is in real use, how bad it would be, whether it is worse than before the
  change, and what the fix adds. It recommends a fix; a smaller fix, which removes what makes the case possible or stops
  with a clear error; accepting it, as real and not worth fixing; or deferring it to a named home. Severe harm (lost
  work, wrong authority, a silently wrong result) is never accepted for being rare. A finding worth doing is never
  rejected for being outside the change, and a minor one worth fixing is fixed in the unit.
- **In a plan,** a finding is settled now where it is hard to undo once built, two competent builders would make
  materially different things, the approach fails if it is wrong, or the build would miss it. Otherwise it is left to
  the build.
- An accepted finding, or one left to the build, is recorded as `reject`, and its account says which, with the case, its
  likelihood and the loss. No new disposition value is added.

Where the review methods already carry this rule when the unit is built, their text stands.

#### D2.6 — Fixes

**Every approved fix gets a fresh read by default where the comparison calls for one,** a minor-only fix included; a
code fix the comparison carries owes none (D1.8), and a criteria fix always gets the criteria reader's read where one
can run (D2.2). It is the read the comparison calls for (D1.8): where base has not moved since the last starting point,
the fix's own change less any edit base already holds, and where it has, the comparison's whole difference (D1.4). Its
reader follows the read-source rule (D2.2), so where no local source can run it is a complete hosted pass or a stop. The
read is authorized by the review terms shown once, and otherwise reopens no complete pass. An accepted stop given with
the fix approval declines it (D1.11). The read reports on what it was given: it does not carry forward or report again
findings outside it. No verdict on each finding it re-examined is stored: a repair that did not hold shows as a finding
citing the original, from a local or a hosted reader, and a clean read of a fix is read as the fix holding (Non-Goals).
The fix-check rules of `review-model` § Convergence and permission and `review-triage` change with it, as do
`incrementalBasis`, which returns `null` under `full-final` for a converged, nonbehavioral fix, and
`buildIncrementalCorrectionScope`, which unions inherited findings with new ones where `resolveCoverageChain` refuses a
scope that omits one. Planning review's rounds are not changed.

**No verification scope is approved per fix.** `arc check` selects what a fix's content needs, and the merge gate is
requested where a head is published and at the checkpoint, never per fix and never forced, so a pass for identical
content counts there (D1.2).

**A performed fix keeps its approved target's diff base.** The fix authorization binds the old and new targets to one
diff base (`consumeFixAuthorization`), so the performed response's new target takes the head the fix was made at and
keeps that base, as a stop's does (D1.5). The read that follows takes its own (D1.4).

**Approval before a fix stays the rule.** Whether fixes may be approved in advance is `autonomy-levels`' to decide
(Non-Goals). Under a `manual` commit interlock each fix commit keeps its own stop, as now: a release stop, counted apart
from the look's ask (SC3).

**A fix that grows past what was approved stops.** The Owner's choices are to approve the wider fix (`review-response` §
Correct an approved disposition before response performance, with `amend-design` where the unit's design has to change),
reject the growth as outside the change, defer it to a design unit, or promote the Errand. Promoting a full Errand ends
its review there: its looks become history, as an older look does (D1.16), the promotion's ask lists any approved fix
not yet made for the Owner to keep as the unit's work or withdraw, and the unit's review starts over under its own
binding. Promotion accepts a full Errand awaiting its merge as well as an open one, since a hosted pass after
publication can draw a fix that grows; its pull request is closed and the promoted unit opens its own. Today promotion
accepts only an open Errand (`promoteOrdinaryErrand`). It is not a line-count threshold.

#### D2.7 — What ends a review lane

**The bar.** A complete pass with no critical or major finding, and clean reads of its fixes.

- **A lane ends by itself when the bar is met,** wherever the ceiling stands, with no ceiling ask.
- **At the last allowed pass,** a pass that found a critical or major finding offers another complete pass or an
  accepted stop in its own ask; under `incremental` routing, where the fixes' reads are local, it also offers closing
  the lane on them, as that routing's converged chain does (`review-model` § Successor passes). An ask offers only what
  can run and count, so a hosted pass D1.6 would not admit is not offered. Where a fix's read would itself be a complete
  hosted pass past the ceiling, the findings ask carries the ceiling choice whatever the findings' grade, since an
  override is the human's (ADR-029).
- **A hosted completion refused as a starting point does not meet the bar,** whatever it found (D1.6).
- **Under `incremental` routing** policy still closes the lane once the fix reads converge. The ask states that and
  shows the pass's critical and major count, and the session recommends another complete pass when the count warrants
  one. No threshold is added.
- **Under `full-final` routing,** when the bar is met the earlier complete pass stands for the moved head by rule,
  derived from the concluded reads since, and nothing is asked or stored. When it is not met, the look's ask offers
  another complete pass or an accepted stop. Today `deriveVerifiedTerminalSignal` accepts only complete coverage at the
  current head and `projectHostedReservationDischarge` discharges through a retained clean attempt; both change, and the
  covering test is D1.3.

**Each read counts its own findings.** The bar counts the code pass's critical and major findings only. A criteria
read's findings make no lane progress. Each fix they draw gets the criteria reader's bounded read and, where code review
runs, the code lane's read of it where the comparison calls for one (D2.2). So a clean code pass beside a major criteria
gap, fixed and read clean, meets the bar.

**One counter is shown:** complete passes against the ceiling, counting only passes a launch names and never the logical
pass number (D1.16). Fix reads are listed under their pass, uncounted and uncapped, and bounded by the recurrence stop;
a fix read that the read-source rule makes a complete hosted pass is counted as one.

**The recurrence stop.** One cause drawing a finding in three consecutive looks stops, whatever its grade and whatever
was approved in between. A cause's looks are counted across approved fixes: only the Owner's explicit decision on the
cause restarts the count, and approving a repair does not. That decision is stored with the dispositions approved at the
ask that takes it, as an optional member of the approved disposition record beside the `cause` key (D1.16), so a later
session reads the restart. It sits beside `review-model` § Trend and does not replace it: the trend rule still counts
every look with a material instance of a cause since the Owner's decision on it, consecutive or not. For a code review
the cause is the `cause` key that findings sharing one carry in the approved disposition record (shipped at
`096b01f456`), and the CLI counts it. Where a cause is recognized late, the session counts its earlier instances. A
review whose findings carry no key, a planning review or a criteria read, is counted by the session. At the stop the
session recommends cutting over-specified text back to what the code does, or putting the underlying design question to
the Owner, and not another repair.

#### D2.8 — A local review cancelled before a result was recorded

On a singleton and an Errand it blocks neither another source nor an accepted stop. An attested `failed` run still
blocks, as now. A hosted request ended as a terminal failure no longer blocks an accepted stop there either: the failure
is the provider's and says nothing about the change, and where the adapter keeps failing later requests on the pull
request and no local source can run, the stop is the only exit (D1.11). Otherwise it still blocks at that head, as now
(`resolveReviewPolicy`).

- Its record says the dispatch was cancelled before a result was recorded, and claims nothing about whether an evaluator
  ran: the session launches the evaluator between prepare and attest, so the CLI cannot know.
- A cancel is told from a failed run by a decision of its own, written before the ended outcome (D1.16). Both write the
  same outcome today (`terminal-failure` with `consumedPass: false`), and it keeps that shape; the policy driver blocks
  on it before it reaches the stop check unless the decision marks it cancelled. Once the decision exists the attempt is
  cancelled: attestation refuses an attempt it marks, so a result returning after the mark is not recorded, and the
  cancel writes the ended outcome, run again where it was interrupted. An older build's attester reads no mark and may
  write that outcome first; the mark still decides a look that ended with no receipt, and one with a recorded receipt
  ends as attested (D1.16, A1).
- Its approval is not spent. It stays good for one replacement that keeps every term a pending retry must keep
  (`conditional-retry-contract.ts` compares the source, vehicle, scope, coverage, correction scope and rubric, and the
  request's actors, policy binding and attestation mechanism). Changing any of them is a new ask.
- The ended outcome is how an execution ends: it prunes the in-flight record and releases a shared source. A cancel
  keeps that ended record unchanged; its mark is the decision.
- The policy driver reads the mark from the unit's decisions on a singleton and an Errand; a stack member keeps today's
  cancel until the rebuild (Delivery boundary). An Errand's request supplies its own attempts today
  (`bindReviewPolicyEvidence` returns the supplied attempt), so a mark carried on an attempt would not reach it.
- A hosted request refused because a local review holds the lane names that operation and how it ends.
- The look's ask names each cancel.

#### D2.9 — The publication ask and the landing asks

On a clean landing the criteria marks and both reads' results arrive in the publication ask; where the code pass runs on
the pull request, the ask reports the criteria result and the code pass still owed. A clean criteria read's pass record
is written at the first ask after it returns, and after publication when it returns (D1.2). With findings they arrive
with the dispositions.

**No disclosure line (A2).** Neither a design unit's publication ask nor an Errand's merge ask shows a reviewer's
disclosure. A run whose evaluator was passed the author's reasoning has already stopped for the Owner's acceptance
(`checkLocalAttestDisclosure`, Prerequisites), and the receipt keeps every other disclosure in full. One case is left to
the receipt alone: a clean look whose evaluator found the author's notes by itself, which ARC does not stop for and
which has no ask of its own (D2.5).

#### D2.10 — Reopening

A reopened singleton with no task resumes at the reads of the first workflow. Review progress is bound to heads, so
nothing is reset, and the comparison runs at the resumed publication as at any other (D1.7): at an unchanged head too,
since base may have moved. Reopening withdrew the pull request from review, so putting it back before people is a
publication and is asked like any other; no stop is added. Reopened with a task, the unit goes through execution and
verification as now, and then the same sequence.

Today a no-task reopen returns to `prepare-design-unit` (stored as `prepare-work-unit`) in a Candidate-bearing state and
resets the integration boundary to `candidate-review-pending` (`reopen-store.ts`). Both change for a singleton.

#### D2.11 — Merge and after

**Alignment checks and completion notes run only when the landing differs from its plan:** when the criteria walk
recorded a deviation, a supersession or a deferral, or a fix made after publication changed a shipped outcome or added a
deferral. A `[x]` mark is given both for a criterion met as planned and for one met through a named deviation
(`validate-criteria`), so the walk's entry names its deviation, or none, and the launch records it beside the mark
(D1.2). A design unit's fix made after publication says at its ask whether it changes a shipped outcome or adds a
deferral, which need not touch any criterion, so the answer is the launch's and not a criterion's: the next launch at a
head holding the fix records it, as each such head gets one for its read or its re-marking (D1.13), and where a stop
given with the fix leaves no launch there, the stop's record holds it (D1.11). Readiness reads the last launch's marks
and deviations and every such answer recorded since publication, and not whether the section is present. Otherwise the
archive is composed from the criteria marks and the pull request's description. Release notes are unchanged. Code
requires the section today (`readiness-artifact-facts.ts` reports `missing-completion-notes`), and that fact changes
with the text. An Errand's fix is asked neither, since an Errand composes no completion notes and nothing would read the
answers (A13).

**A fix made after publication**, whatever drew it (a hosted reviewer, a failed CI run, a local read), refreshes the
release notes and the pull request's description where it changes a shipped outcome or adds a deferral, and counts as a
deviation. The unit stays active until its merge is confirmed, under either cadence, so such a fix comes before the
archive; a fix after the merge is a Shipped unit's, under `archive-design-unit` § Post-`Shipped` errata convention as
today (A7).

**The archive's place (A7).** The archive follows the merge under both cadences and adds no approval of its own. Under
`archive.cadence: with-integration`, the default, it runs once the merge is confirmed, which the merge's approval
covers; under `manual` it runs on its own invocation. The checkpoint requires an Integrating unit with its completion
content, or under `with-integration` one already archived ahead of its merge; `lifecycle-incomplete` means neither, and
its remedy composes what is missing and never archives. Archiving writes to the store and does not move the head.

#### D2.12 — One dispatch, carried by the CLI

**A review result names its continuation, a command line with its input, wherever one command carries the step (A14).**
The workflows carry no dispatch tables. This covers the ordinary next actions, which name only an action today; the
checkpoint's and the merge's remedies already carry a continuation. A result names no command where the session supplies
a judgment, where the result already hands over the whole request, or where the next step is the caller's own. One test
lists every such result with its reason, so a new one cannot appear unnoticed, and `code-review` or the vehicle's own
workflow states the step. Among them:

- a hosted request or wait, which `arc review status` returns whole as its `action`;
- a reviewer that is unavailable for now, after which the caller's own route resolves the lane again;
- the settlement of each pull-request thread, whose reply the session writes;
- an answer to pull-request findings that needs no fix, after which the caller's own status or resolve names what is next.

Two results name a command that is not the whole step, and the same text completes it. A refused pull-request review
names the launch to give while an additional pass is held. An Errand's push or merge that waits for a read names that
read, and its command is the recheck.

**A workflow restates no check its command makes.** A recheck the verb performs before it acts, such as closure, the
comparison and the bound head, is the verb's, and the workflow follows its result. The host's own blockers, a required
check or a blocking host review, stay the host's, and a decision reserved to the Owner stays the Owner's.

**One vocabulary for the head-bound vehicles.** Four site commands answer in four vocabularies today: `arc review
resolve` for an Errand, `arc review pre-publication` for a singleton, the boundary's next action, and `arc review status
--target` for a stack member. Their differences sort into facts about the vehicle, which the CLI carries, and real
policy differences, which stay. An Errand and a singleton share one vocabulary; a stack member keeps its own until the
rebuild.

**What moves into the CLI.**

- One verb opens the change request, from a title file and a body file. Today a result answers `create-change-request`
  and no verb performs it.
- The launch sizes its own target, and no command is needed before it to learn the target. The same sizing is available
  before the author's check, which reads the whole target first today, and the launch takes its head from that sizing's
  result (D1.2).
- The launch checks a pending capture and an unmet or changed criterion. The merge gate's evidence is read where a head
  is published, at publication and at the checkpoint (D1.2), and never per launch, so a launch that witnesses re-marking
  (D1.13) asks for no gate run.
- One operation reference carries a fix round through fixing, verifying, recording and re-entering, and the caller
  supplies judgments only.
- A concluded hosted pass on an older head stays readable, and its findings are disposed against its own target.
- The checkpoint runs the reconcile it plans and shows the host's review. Its result states the review facts that prose
  remembers today: closure, the comparison's verdict and any held pass. Its host reads are shared with status and under
  one wait policy, and come in `host-policy-evidence`'s shape once that unit lands (Prerequisites, D1.2).
- A status that says review is owed states the obligation level.
- The merge calls closeout, and under `with-integration` its result names the archive as its continuation,
  `arc archive <unit> --pr-url <url>`, which asks nothing once the merge is recorded; a session that stops before it
  resumes there (`merged-needs-archival`). The checkpoint's `lifecycle-incomplete` remedy composes what is missing and
  runs no archive (A7).
- The response command prints the fix's commit message and returns the lane's earlier rejections.
- A hosted wait returns the check state, and a machine wait returns a handle with a deadline and progress.
- An Owner decision is a typed pause answered by reference and not by echoing the offer.
- Each result gives a short reading first, with JSON behind a flag.

**One request stays composed by hand.** An Errand's entry request to `arc review resolve` needs a `standardReview`
projection that no command emits, and the review-exempt route has the same gap. Deriving it from the caller's five
routing judgments is `review-request-contracts`' contract (Prerequisites). This unit's dispatch starts from that
request's result and carries every later request itself, so the seam is built once.

**The text that remains is one text,** a little fuller than the strongest models need, with no per-model setting: a
model's own judgment of whether it needs detail is unreliable. Detail that applies only in some cases arrives from the
CLI at the step or refusal that needs it. Whether a stripped text still suffices on more than one model tier is
`workflow-eval-harness`' to judge, and is not a gate of this unit.

**A size bound.** The commit check `lint:arc:read-budget` (shipped at `978eb9c0cc`) holds each file to 39,000 bytes, or
to its recorded size where it is already over. Each of the two workflows in D2.1 lands under 39,000 bytes.
`integrate-design-unit`, `run-errand` and `adversarial-review` land no larger than their recorded sizes. Raising a
record needs the Owner's yes.

#### D2.13 — Reading a planning review's counts

Four changes to text, in `review-model` § Successor passes and beside it, and in `adversarial-review` § Fold
verification. Each changes what the session recommends; `planning-review`'s rounds and approvals do not change.

- **A cut-back cuts specification text, never capability.** Where the recurrence stop or the disposition rule recommends
  cutting back in place of another pass, it means removing over-specified text. Reworking a design is not narrowing it.
  Dropping behavior the unit's purpose names is a separate scope decision for the Owner, put as one, and naming where
  the behavior goes.
- **The bar does not scale with an artifact's size.** A planning stage closes when the design holds, and not only when a
  complete pass comes back clean.
- **A series of counts is read by origin** before it is read as defects that come from the change itself. Each look's
  material findings are sorted into four kinds: a wrong decision or missing case in text an earlier look also read; a
  defect in new design written since the last look; a defect in a local correction written since; and detail the next
  stage pins. The first kind staying high says the design is unsettled. The second is read under `adversarial-review`'s
  rule for sustained non-convergence. Where a look's findings are mostly the third or fourth kind, the recommendation is
  to consolidate the text, never to shrink scope.

- **A finding that only adds one more member to a list a stated rule governs is fixed by pointing at the rule.** Where a
  fix check finds the next missing member of a hand-written list or procedure whose members follow from a rule the text
  states, the fix names that rule as what decides membership, or completes the list from a search for everything the
  rule covers, and the recommendation is to stop the rounds rather than run another. Today `adversarial-review`
  recommends another round whenever the last round's approved fixes include a verified material finding, so each missing
  member found costs a round.

A draft is held to its decisions: evidence and history go in the unit's notes, and detail in the spec.

#### D2.14 — Measures

Each landing reports these measures, as the draft defines them. From the session's transcript: machine wait, commands
and repeats, output size, head changes after review, complete against partial passes, Owner asks by kind, attended time,
and an ask presented twice. From command results, which already know them, so they are copied and not reconstructed: a
merge approval asked again, an overlapping reconcile, the minutes of a local new-head check on a tree the host's CI also
ran, and the overlapping base merges that fell between two fix rounds. These feed the reopen conditions in Non-Goals.

### Delivery boundary

What `delivery-rebuild-continuity` starts from when it moves the stack onto this model.

- **A stack member keeps today's review until the rebuild.** Its reads, its asks, how its lane ends, its verification
  witness and its applicability stop are as now, a moved member recording its selection through `arc candidate
  applicability resolve`. The rebuild moves it onto the rules here: a fresh read bound to its head, one ask per look, a
  lane that ends by itself, and the rule for a moved head.
- **A unit with a private delivery plan keeps the hosted CI dispatch** of `DEV-RULES.PROJECT` § Hosted CI before
  verification attests and `code-review` § Findings round until the rebuild, since its retained attestation and private
  preparation start from that run (`prepare-design-unit`). When its member checks move after publication is the
  rebuild's.
- **The rebuild inherits the rule and not a reading of the stack.** A hosted read's conditions (D1.6) apply to whichever
  base the member's request was admitted against, and admission accepts the configured base or the member's own
  (`resolveHostedProgressContext`). A stop keeps the merge base its ask observed (D1.5). Which base a member is admitted
  on, when a landing moves or retargets it, and how often the refusals fall on a stack and what they cost there are the
  rebuild's. The shipped `teardown-member`, where the member torn down is the one before the terminal request and that
  request does not already target the protected base, retargets it there before deleting the member branch, as
  `deliver-stack` describes it.
- **The stack keeps the Candidate record until then,** and the rebuild deletes it as the stored-records rule allows: the
  kind stays registered, nothing resumes work from it, and its records are read as history (Prerequisites). Until then a
  member also keeps the Candidate's own proof, with the gap D1.15 names. Delivery is paused and the first stack runs
  after the rebuild's move, so no member meets it before then. What the rebuild must replace is narrow: an identity
  threaded through publication and the terminal claim, the recognized head, and the acknowledgement a member's review
  fix appends. A member's fix propagation needs no more: neither `review-fix-continuation.ts` nor
  `suffix-rematerialization.ts` reads the record.
- **Two models coexist between the two landings.** Code both vehicles share, the driver and the asks, branches on the
  vehicle binding. A stack member's review held open on an additional pass is the rebuild's to design; D1.12 covers an
  Errand and a singleton.
- **A design reaches a stack member's local reviewers through the brief** (D2.4), with no review copy on any member. A
  hosted reviewer is given the pull request, as on a singleton (D2.2).

## Alternatives & Rationale

### The shape of the unit

- **One design unit with a delivery plan for the whole of review and landing.** Turned down: no single review can hold
  the change. Three parts that land independently were cut out as their own units (the guidance cut, local review by
  default, and the frontline lane's removal), and the throughline is the contract they share.
- **Cutting the model from the sequence.** Turned down. Both rewrite the same four workflows, so two units would edit
  them one after the other, and a model-only unit needs interim sequence text that the next unit deletes. The measured
  surface (Boundary and build shape) is larger than first forecast, and the answer to that is splitting Part 1 into two
  review chunks and not a second unit.
- **Keeping the planning pass records in.** Turned down at this spec's first review (the Owner, 2026-12-09): they share
  no decision with Parts 1 and 2, and as their own unit (`planning-review-records`) the rest can land without them.

### The head-bound model

- **A lighter Candidate kept for the singleton.** Turned down. The record is a third identity whose advance drops an
  accepted stop and whose stored selections are both applicability stops. What a singleton needs from it, review
  progress bound to a head and an account of each fix, already exists outside it.
- **A verification record at a head.** Turned down for reading what exists: the merge gate's evidence for the tree, the
  host's checks at the published head, and the closed task. A record the session writes about its own verification
  attests nothing.
- **No witness for the criteria marks where no criteria read ran,** with the report saying the marks are the author's
  alone. Turned down: it puts an exception into "verification binds to an exact head". The launch runs on every path.
- **Keeping the hand dispatch of hosted CI before the ask.** Turned down: it keeps the step this unit removes, and the
  pull request's run reads the same head.
- **Raising each changed kind's format, with older records read as absent.** Turned down (the Owner, 2026-12-10): older
  records stay readable across the project, and a stack member needs its own.
- **New members on the in-flight record.** Turned down for the launch's record: an older build in another checkout stops
  its own local review on a field it does not know.
- **Deleting stored review records at archive.** Turned down: it needs new delete paths and reverses a store rule, and
  the records block nothing. Only the in-flight state in the Git common directory blocked another unit.

### The rule for a moved head

- **The merge base of the reviewed head and the current base.** Turned down: where base absorbs part of the change and
  then reverts it, that base moves past the loss and the review reads as covering it. It was the review proof's rule
  until `5e2698accd` and is the Candidate proof's still (`projectGitCandidateApplicability`). In the review proof it
  differed only for a review taken while the local base branch was behind, 6 of 1,602 recorded reviews, and no valid
  carry depended on it.
- **Overlap measured from the current merge base** (`analyzeBaseOverlap`). Turned down for the same history, which it
  reads as disjoint.
- **An accepted contribution proof as the witness of a carry** (`proveGitDeliveryContribution`). Turned down: it shows
  the change's own diff is unchanged and not what would land. A session commit resolved to base's side still reports
  `mechanical-reapply`, and two clean base merges report `contribution-diverged`.
- **Sorting by who moved the head, or walking the moved range's commits to classify each.** Turned down: no proof shows
  who moved a head, and the rule does not need it. Content is what a review covers.
- **A head that passes the comparison becoming a starting point.** Turned down: hop by hop the comparison accepts what
  it refuses end to end.
- **One reviewed change kept on the first read's diff base, with each read's accepted difference added.** Turned down
  after three failures: a hand-resolved conflict that was read clean is asked again without end; an accepted change that
  restores a path to its first-base value cannot be recorded; and a base move during a read credits the reader with a
  deletion it never saw. Each concluded read as its own starting point has none of the three.
- **Removing the applicability ask on today's stored selections first.** Turned down: a larger build on selections this
  unit deletes.
- **Sorting hand resolutions by combining against choosing.** Turned down for the design-question test: it misfires both
  ways.
- **Reading the change's own commits beside the difference.** Turned down (the Owner, 2026-12-11): it would show a read
  an edit base already holds, but it still credited a base merge's own resolution unread, and after a rebase it forced a
  complete pass the lane did not count. The case stays in the first limit.

**An accepted stop's base.** Three other bases were tried and failed.

- **The diff base of the read whose ask the stop is given in, or of any other read.** A stop given after a refused
  hosted completion, or before any pass, has no such read, and a read's base says nothing of the head the stop is
  accepted at. One rule for every stop replaced it.
- **The base the response's target derives from the local base branch** (`confirmLocalReviewTarget`). A stop given with
  a fix to a head holding a hand-resolved merge would end on its own fix wherever the local branch lags.
- **The remote tip's merge base observed when the response is confirmed.** It takes in a base move made after the
  Owner's approval, so the stop would accept content the Owner was never shown.

**A hosted read's base.**

- **The merge base at completion.** Turned down: a commit range that shrinks can leave a net diff that grows. Where the
  head adds a path and later removes it, and base takes the adding commit during the pass, the landing gains a deletion
  no reader was shown, and that rule carried it.
- **The merge base at the request.** Turned down: it credits a read with commits that base had taken before the provider
  read, which the provider was then not shown.
- **No hosted pass counting once base has moved since the last read.** Turned down (the Owner, 2026-12-10): another
  complete pass would almost never be a real choice on a project with only hosted sources. The fourth condition refuses
  only where base's move changed something already covered.
- **No coverage for any hosted receipt.** Turned down: it ends review for a project with only hosted sources, and a
  second read by the same provider has the same window.
- **Saying what a hosted read covered where base moved under it.** Turned down for refusing it. ARC cannot see which
  diff a provider read, so wherever an observation differs the design reads again.
- **The host's timeline events for a rewound or retargeted base.** Not taken: they would close only the histories that
  fall inside the pass, and the fourth limit's other histories would remain.

### The accepted stop and the lane

- **No zero-pass stop at a `required` obligation.** Turned down: it leaves "make a reviewer available" as the only exit,
  and the session may never skip a review by itself. The stop is the Owner accepting a risk for one head.
- **The author re-marking every criterion under a stop given with fixes.** Turned down: the stop accepts those fixes
  unread, and marks made with no read behind them would claim more than was checked.
- **One combined count for both reads.** Turned down: nearly every landing would miss the bar on its first look, since
  the criteria read nearly always finds a gap.
- **A threshold under `incremental` routing.** Not added: the ask shows the count and the session recommends.
- **A line-count threshold for a fix that grows.** Turned down for the choices at the stop (D2.6); size is not what
  makes growth a decision.
- **Leaving a cancelled review's approval spent.** Turned down, with the workaround it forces: moving to a new head to
  change source or take a stop.
- **Ending a stop on any commit its ask did not cover.** Turned down (the Owner, 2026-12-09): an edit and its revert
  leave the same content, and the comparison is the one rule for what a review covers.
- **A hosted-only project's fix read taken as an accepted stop by default.** Turned down for the read-source rule
  (D2.2): a complete hosted pass is a read, and a stop is the Owner's to give.

### The sequence

- **The verification report as a stop.** Turned down by the stop test: it is not a decision unless a criterion is unmet
  or findings need disposing, and those stop anyway.
- **The two reads in series.** Turned down: real rework that would waste the code pass is uncommon, and series makes
  every landing wait for the second read to start, with an added ask wherever the first read's fixes come before the
  second read.
- **The criteria read folded into the code pass, or offered and not run by default.** Turned down: it has nearly always
  found a gap of a kind the code pass does not look for, and an offer was a stop that carried no decision.
- **A committed copy of the spec for reviewers.** Turned down as the default: its removal is the only commit after
  review on a clean landing, and it moves the head.
- **Approval by exception as a way to remove asks.** The replay (Evidence) shows it removes none, since every look held
  a deferral; it only starts fixes sooner, and whether that is worth a grant is `autonomy-levels`'.
- **No second publication ask on a reopen,** with the pull request going back to ready under the look's ask. Turned
  down: putting a withdrawn change back before people is a publication.
- **A per-model setting for how much text a workflow carries.** Turned down: a model's own judgment of whether it needs
  detail is unreliable. One text, with case detail arriving from the CLI.
- **A per-stop skip setting.** Not added here: which stops a level releases is `autonomy-levels`' design, and this unit
  shapes each stop so a level can release a kind.

## Cross-cutting Considerations

### Authority and trust

- **No decision moves away from the Owner.** The one ask per look and a lane that ends by itself change how the Owner's
  authority over findings and review depth is exercised. Each is the Owner's standing word or a rule the Owner set, and
  none lets the session decline, defer or regrade a finding.
- **One decision moves from the agent to the CLI:** whether a review carries to a moved head, and what is read when it
  does not. Today the agent selects among targeted verification, focused supplementation and complete review, and the
  Owner confirms.
- **The session attests nothing about its own work but one thing, which the Owner accepts.** It never types a head
  (D1.2). It never says which criteria a fix touches (D1.13). A cancel's record claims nothing about whether an
  evaluator ran (D2.8). A stop is the Owner's word recorded by a typed command (D1.11). The one assertion: under a stop
  given with fixes, only the session's records say the head holds just the approved fixes, a code fix's response record
  and a criteria fix's witnessing launch (D1.2), and the stop's ask names that as part of the risk accepted (D1.5).
- **At the host seam, ARC claims what it observes.** Each observation is made fresh, a mismatch is refused, and what no
  observation can witness is stated: the two residual races (D1.7) and the four limits (D1.9). No host setting is
  claimed to prevent them.
- **The merge-safety core is unchanged.** A merge still needs the Owner's approval of the exact head, and host-side
  merge controls stay distinct from anything a session does.

### Refusals and recovery

Every stop this design adds names what was observed and a remedy, and leaves the normal path reachable after the repair.
Each gets a test of the refusal and a test of the continuation after it.

| Stop                                                         | Remedy                                                   |
| ------------------------------------------------------------ | -------------------------------------------------------- |
| The comparison could not run (D1.3)                          | A retry, or the repair the cause names                   |
| A hosted request not admitted (D1.6)                         | A retry, a base merge, or confirming the branch's base   |
| The same, because base changed what was covered (D1.6)       | A local read, or an accepted stop                        |
| A hosted completion refused as a starting point (D1.6)       | The fresh read that follows it                           |
| No stop offered at a head that does not merge cleanly (D1.5) | The base reconcile                                       |
| Closure open on a pending look (D1.7)                        | Finish it, cancel it (D2.8), or an accepted stop         |
| Closure open on a held additional pass (D1.12)               | That pass concluding, or a stop naming it                |
| A launch refused: the head moved after the walk (D1.2)       | Re-mark at the current head                              |
| A hosted completion not observed (D1.6)                      | Observe the request's completion again                   |
| The head's checks have not reported (D1.2)                   | Wait for them, then run the checkpoint again             |
| A replacement ref in the clone, or `GIT_REPLACE_REF_BASE`    | Remove it, or unset the variable                         |
| set (D1.3)                                                   |                                                          |
| The merge gate's result names a tree other than the head's   | Commit or clean the checkout, then run the gate again    |
| (D1.2)                                                       |                                                          |
| An attestation after a cancel's mark (D2.8)                  | Run the cancel again where it was interrupted            |

### Performance

- The new readers read each exact-head fact once per command within a lock scope and between fetches (D1.17), checked by
  a counting test.
- The merge gate is requested at publication and at the checkpoint, at the same head on a clean landing, and never per
  fix or forced. The second request reuses the first's pass in the same checkout; in another checkout it runs again
  (D2.6).
- Where a local source can run and is selected first, the reads run before publication, so a clean landing waits on no
  hosted reviewer. Where the code pass runs on the pull request, with only hosted sources, a hosted source selected
  first, or a local one that cannot run, it is a provider's wait between publication and merge, and each fix read a
  complete hosted pass (D2.2).
- Each landing reports its own waits and repeats (D2.14).

### Testing

- **The moved-head rule.** Every row of D1.10 is a test over a Git history built in a scratch repository.
- **Landings, end to end, on each vehicle.** Six cases, each with its required outcome:

| Case                                                         | Outcome                                                  |
| ------------------------------------------------------------ | -------------------------------------------------------- |
| A settled singleton                                          | Publication, then one approval of the exact head         |
| Only completion content changes after the reads              | Carries by path treatment; nothing is asked              |
| A stored record is written after the reads                   | The head does not move; nothing is asked                 |
| Base advances without touching the change                    | Carries; nothing is asked                                |
| Something reviewable changes after the reads                 | A read of the difference                                 |
| A session is interrupted between two steps                   | The next session continues from the result's command     |

- **The vehicle matrix.** A singleton and a full Errand, each with a local source, with hosted sources only, with a
  local source that cannot run beside a hosted one, with code review off, and with no reader able to run. Each covers a
  fix's read by the read-source rule, a criteria fix's read with code review off, and an outstanding additional pass. A
  clean singleton with a tracked spec copy under `manual` interlocks is the control for counting release stops apart
  from review asks. A partial Errand's landing is unchanged: it pushes and closes with no review step (SC2).
- **A stack member does not change.** Its tests pass unmodified, its applicability stop and `arc candidate applicability
  resolve` included. A member mid-settlement keeps its records across the upgrade (D1.16).
- **Records from an older build.** On a singleton and an Errand, an older pass, stop, approval and additional-pass
  decision each count for nothing. A review an older build cancelled blocks neither a new look, from the same source or
  another, nor an accepted stop at its head, and an older look still pending, local or hosted, is ended by the command
  its refusal names, after which a new look is admitted (A3). Today's in-flight parser reads a singleton's new in-flight
  record. A checkout with the launch's kind registered admits a launch it did not write. A teardown clears an archived
  owner's ended in-flight records and leaves a pending look's, an archived unit's awaiting its merge included, and a
  live and an unreadable owner's. An Errand's abandon ends its own pending look and clears it. A cancel interrupted
  between its writes finishes when run again, a failed attestation arriving in that gap is refused, an older build's
  attestation there reads as cancelled where it records no receipt and as attested where it does (A1), and an older
  build's sweep reads a cancelled look's outcome. A redo's passes take logical pass numbers after the stored ones, local
  and hosted, and the outcome set's rules hold; a hosted redo at the same head and terms after an ended request is
  admitted fresh, and a retry of the original still replays it; a request from an older build replays as a new one. A
  criteria read interrupted before its ask runs again, and two criteria launches at one head stay apart.
- **Cases the design names.** A design amended at a fixed head: which marks are voided, a superseded criterion with
  unchanged text included, and that the code pass's result stands with the ask saying what text it was given. A
  disposition set with no verification scope read through the ordinary reader, beside a stack member's with one. A
  hosted request replayed after teardown, read as a new request. A look pending at a head the change moved off, between
  emptying the source list and the landing command. An approved criteria fix not yet made, with code review off, and a
  refused hosted completion with findings not yet disposed: each holds the next act, after an interruption too. A repair
  whose read finds its finding unresolved. Three minor findings of one cause in three looks. A teardown while another
  unit still reads the same source. A merge gate run while a checkout file differs from the head's: publication and the
  checkpoint refuse its result, with no hosted CI. A criteria fix that base already holds: the comparison carries it for
  the code lane and the criteria reader still reads it. A clone holding a replacement ref: the review and landing
  commands refuse, and run once it is removed. A conflicted path with no hunk in the difference is read, and a chunked
  read's sizing and coverage count it. An empty required-check rollup with no run at the head: one more read, then the
  ask says the head's checks have not reported, never that none are required.
- **Four named cases, each a test in its chunk.** A hosted pass during which base moves forward and removes content an
  earlier read covered is refused at completion (chunk 1A). A criteria fix approved before code review is turned off
  still gets the criteria reader's read (chunk 2). A clean criteria reread after publication has its record written when
  it returns, before the archive, and the merge ask shows it (chunk 2). A criteria read of a layered design records both
  parts (chunk 2).
- **Time limits of the suites this unit rewrites.** Where the build rewrites or adds a review or candidate suite, it
  re-derives that suite's time limits with `test-suite-contention-hardening`'s derivation tool and rule, and leaves no
  case near its limit. If that unit has not landed by then, the build states the limits it set and why.

### Rollout and compatibility

- **Order.** This unit lands after `frontline-lane-removal`. Chunk 1A's Git comparison may be built ahead of it
  (Boundary and build shape).
- **Stored records.** Older records stay readable, with no migration and no raised format. The launch's kind is
  registered in `main` before anything writes one (D1.16). A unit in the middle of its code review when this lands
  starts that review over (A3).
- **Two models until the stack is rebuilt** (Delivery boundary).
- **A changed default.** `storage.track_design_docs` ships as `none`. A project that set `specs` keeps it. This
  repository sets `specs` explicitly today and changes to `none` in this unit's change.
- **Both copies of shipped text.** Workflows, methods and framework rules change in the package source and reach this
  repository's copy by the sync. `DEV-RULES.PROJECT` § Hosted CI before verification attests is this repository's own
  rule and changes in its copy only; the package carries no such passage.
- **The rule files.** `DEV-RULES.ARC` and `DEV-RULES.PROJECT` have an owner outside this unit while their rewrite is in
  flight; this unit's edits to them are made through that owner and land with this unit.
- **Interim hand rules retire.** Seven rules the Owner set while this design was pending are replaced by it: composing
  an accepted stop by hand; the ceiling choice in a pass's own ask; the applicability choice in a findings ask; the
  recurrence count across approved fixes; the disposition rule for a plan; not cancelling a prepared local review; and
  no forced merge gate per fix. At landing the session proposes removing each from working memory.

### Shipped text that changes

| Text                                                           | What changes                                              | Decision          |
| -------------------------------------------------------------- | --------------------------------------------------------- | ----------------- |
| `verify-design-unit`, `prepare-design-unit`,                   | Two workflows split at publication                        | D2.1              |
| `integrate-design-unit`                                        |                                                           |                   |
| `run-errand`                                                   | Review before publication; § Ship — partial protection    | D2.1              |
|                                                                | unchanged                                                 |                   |
| `DEV-RULES.ARC` § Review finding mutation guard                | The author check's path                                   | D2.3              |
| `DEV-RULES.ARC` § Review-Increment Invariant                   | A hand-resolved merge read before its push                | D1.14             |
| `DEV-RULES.PROJECT` § Hosted CI before verification attests    | The hand dispatch goes, but not for a private delivery    | D1.2              |
|                                                                | plan (this repository only)                               |                   |
| `code-review`                                                  | The findings round's ask; the dispatch instruction        | D1.2, D2.5        |
| `code-review` § Author check, `code-review-author`             | The author check takes the in-scope path                  | D2.3              |
| `code-review` § Chunk gate, `review-chunking`                  | A chunked read is sized and bound by the comparison's     | D1.8              |
|                                                                | difference and each conflicted path it names, and its     |                   |
|                                                                | coverage takes the same paths                             |                   |
| `pull-request-format`                                          | Local gates, not CI, precede publication                  | D1.2              |
| `process-task-loop`                                            | The route after the last task, with the review terms at   | D2.1, D2.5        |
|                                                                | its approval                                              |                   |
| `disposition-report`                                           | The ask names the next look and the ceiling choice        | D2.5              |
| `review-model`                                                 | Fix reads, the lane's end, the recurrence count, counts   | D2.6, D2.7, D2.13 |
| `review-triage`                                                | One ask; fix reads under the review terms                 | D2.5, D2.6        |
| `review-response`                                              | No verification scope per fix; a fix that grows           | D1.16, D2.6       |
| `verification-review`, `validate-criteria`                     | The criteria read by default; the digest computed         | D1.2, D2.2        |
| `adversarial-review` § Pass record                             | When a criteria record is written; its head               | D1.2              |
| `archive-design-unit`                                          | Completion notes only on a deviation                      | D2.11             |
| `reopen-design-unit`                                           | A no-task reopen resumes at the reads                     | D2.10             |
| `session-init`, `session-recover`,                             | The route to the two workflows, with no Candidate         | D2.1              |
| `strategy-session-operations`                                  |                                                           |                   |
| `strategy-integration`                                         | The throughline, the rule for a moved head and its limits | below             |
| `arc-config.yml`                                               | `storage.track_design_docs`                               | D2.4              |
| `strategy-state-storage`                                       | `storage.track_design_docs` defaults to `none`            | D2.4              |

The four limits and the two residual races are stated in the shipped text, since a project needs them to choose its host
rules.

Two statements planned in `review-activity-contracts` are delivered here: that head movement does not by itself void
prior coverage, and the stop discipline stated where integration runs. Each comes with its regression case.

### Architecture decision records

Each ADR file is written with the build and delivered in the change that completes the unit.

- **A new ADR: the throughline.** What must hold, the sequence for one change, and who decides, with the alternatives
  turned down. It records: review, verification and merge bound to a head, with no Candidate record for an Errand or a
  singleton and no verification record; the head bound by the CLI at the launch, with the criteria marks; the
  verification report arriving in the publication ask; the criteria read running by default; one ask per look, with the
  review terms shown once; a fresh read for every approved fix; what ends a review lane, with each read counting its own
  findings; what an accepted stop survives and covers, zero passes included; the rule for a moved head with its limits;
  and this unit's use of the rule that older stored records stay readable: a look counts only where a launch names it,
  and the launch's kind is registered in `main` before its first write.
- **The throughline's shipped home is `strategy-integration`,** where integration doctrine already lives. The ADR is
  this repository's internal rationale and is not installed, so the shipped text stands alone.
- **An amendment to ADR-029** (the division among CLI, agent and human). Its third item keeps finding-driven fixes and
  pass-ceiling overrides with the human. Two decisions change how that authority is exercised without moving it: the
  author check's path and a lane that ends by itself. The amendment also records the hand-resolved merge's terms. Its
  second item gives the agent the bounded applicability judgment; at a moved head the new ADR displaces it for an Errand
  and a singleton, and the amendment notes the displacement. It also records why the delivery design held an unproved
  residual for the Owner's explicit `covered` selection (D8.6 of `delivery-native-stack-composition`'s spec: no agent is
  asked to claim that arbitrary changes are equivalent), and that a mandatory read of an unproved difference meets the
  same concern. The item still governs a stack member until the rebuild.
- **An amendment to ADR-034.** Its 2026-09-10 amendment has the disposition approval authorize a verification scope per
  fix, bound by a lineage attestation. No scope is approved per fix and the attestation goes with the Candidate for an
  Errand and a singleton; the amendment notes that the new ADR displaces it there.
- **Covered as they stand.** ADR-029's first item already assigns the stop test, the step test and one dispatch carried
  by the CLI. ADR-036 already covers who disposes of a planning review's findings; what D2.5 has the session recommend
  is review guidance.

- **No ADR, tactical.** Two workflows split at publication; the slimmer criteria walk; the design reaching reviewers
  through the brief and the `storage.track_design_docs` default; alignment checks and completion notes only on a
  deviation; one counter shown; counting a cause's looks across approved fixes; the one text; a cancelled review
  blocking nothing and keeping its approval; where the code pass runs with only hosted sources; the pull request's run
  as the hosted witness; the archive's place under each cadence; what the disposition set holds with no verification
  scope; the launch's record; and the owner index ending at teardown.
- **No ADR, meets no criterion.** The scope, the aim, the vocabulary, no new configuration axis, publication staying a
  stop, the composition with autonomy levels, the boundary decisions, and the non-goals.
- **Decided in another unit, which carries the disposition.** The review posture and local review by default; and the
  rule that older stored records stay readable.

### User-facing impact

- **The Owner** sees fewer asks, each carrying more: the table under The throughline. Each result gives a short reading
  first.
- **A project with only hosted sources** has an ask for each read that leaves something to decide, the code pass's after
  publication; each fix read is a complete hosted pass where D1.6 admits it, or a stop, a stop included after a base
  conflict resolved by hand that fails D1.6's fourth condition; and its reviewer is given the pull request only (D2.2).
- **A project that lands by rebase, or whose local Git may compose a merge differently from its host,** is told the
  third limit.
- **A project that kept a committed copy of its specs** keeps it by setting `storage.track_design_docs: specs`.

## Success Criteria

Each is checked at the unit's completion, by the test or the run it names.

**The Owner's decisions**

1. A clean singleton landing with a local review source, where verification changed no tracked file, reaches its merge
   with two review decisions, publication and merge; under a `manual` commit or push interlock each release keeps its
   own stop, counted apart. Checked on an end-to-end run; this repository's first landings under the design are D2.14's
   field record and not a completion check.
2. A partial Errand lands as it does today, pushing and closing with no review step and no ask beyond its project's push
   interlock (Non-Goals). Checked on an end-to-end run.
3. A look with findings ends in one disposition ask. After it, no further review ask is raised through the fixes' reads
   unless a fix lands outside the findings' scope or grows past what was approved, a fix's read finds its finding
   unresolved, a new finding appears, the reader a fix's read was approved with can no longer run and its replacement
   would be a complete hosted pass or a stop, a hosted fix read's delivery is ambiguous, a hosted fix read's completion
   is refused and its replacement would pass the ceiling, or a fix's local read is refused because its evaluator
   received the author's reasoning; a commit or push stop under a `manual` interlock is a release stop, counted apart.
4. A lane whose last allowed pass met the bar ends with no ceiling ask; at the last allowed pass under `incremental`
   routing, the ask also offers closing on the fixes' reads where those are local.
5. With hosted sources only, a singleton landing on which neither read finds anything asks twice, publication and merge,
   beyond any release stop under a `manual` interlock. Each read that leaves something to decide adds one ask of its
   own: the criteria read's before publication, and the code pass's after it.

**The model**

6. A singleton's or an Errand's landing creates and reads no Candidate record, and `arc attest` is not part of it.
7. Every row of D1.10 passes as a test.
8. Nobody is asked whether a review still covers a moved head on a singleton or an Errand: `arc candidate applicability
   resolve` refuses those vehicles and serves a stack member.
9. An accepted stop given with fixes holds through those fixes and through a base move that would land the same content,
   on a singleton and a full Errand; it holds through an edit and its revert that leave what would land unchanged, and
   ends where the comparison finds a difference; and no result or report renders it as a clean review.
10. An Errand whose first source cannot run can be given an accepted stop at zero passes, and the session cannot skip
    that review any other way.
11. An additional complete pass that the Owner chose survives a fix commit and a new session. Publication and merge
    refuse past it until that pass concludes or a stop naming it is given; where the pass can run only on the pull
    request, the merge refuses and publication does not. Cancelling a dispatch of it does not release it.
12. With `storage.track_design_docs: none`, the head a singleton's reads covered is the head that merges on a clean
    landing, or one the comparison carries after a clean base reconcile.
13. On a singleton and an Errand, a local review cancelled before a result blocks neither another source nor an accepted
    stop at that head; an attested `failed` run still blocks, and an attestation after a cancel's mark is refused.
14. A review under way when the source list is emptied keeps an Errand's publication and merge closed until it finishes,
    is cancelled, or is stopped; a look pending at a head the change has moved off is retired and named, not lost.
15. At teardown or an Errand's close in the clone that ran the review, the unit's in-flight review state and its
    hosted-request owner entries are gone from that clone's Git common directory, except a review source that another
    live review still holds, and so are the in-flight records of every owner the store shows as archived, except another
    owner's pending look.
16. A stack member's tests pass unmodified.

**The CLI and the text**

17. Every review result on a singleton's or an Errand's path names its continuation as a command line with its input,
    and the two workflows carry no dispatch table.
18. One verb opens the change request; the checkpoint runs the reconcile it plans; the merge calls closeout.
19. The publication ask and each Errand landing ask show the disclosure line in each of its three renderings.
20. One cause drawing findings in three consecutive looks stops, minor findings included and with approved fixes in
    between; the shipped trend rule still fires as it does today.
21. Each of the two workflows is under 39,000 bytes, and `integrate-design-unit`, `run-errand` and `adversarial-review`
    are no larger than their recorded sizes.
22. The counting test passes on every vehicle: one common-directory resolution per command, one read of each exact-head
    fact within a lock scope and between fetches, and a new read across either.
23. Each landing reports the measures of D2.14, each from the source D2.14 assigns it.

**The records of the design**

24. The throughline is in `strategy-integration` and stands without the ADR. The new ADR and the two amendments are
    delivered with the change.
25. Each shipped text in Cross-cutting Considerations says what this design says, in both copies where the package ships
    it.

**The landing's weight**

26. A clean full Errand landing asks twice, at its change gate and its merge, beyond any release stop under a `manual`
    interlock: its change gate releases its publication, and a look with findings carries publication in its one ask.
    Checked on an end-to-end run.
27. No step of the two workflows, of `run-errand` § Ship — full protection, or of `code-review` § Stop line and § Errand
    stop rechecks what a command checks before it acts; each recheck their inventories list is dropped, kept as the
    host's, or kept as the Owner's (D2.12).
28. No landing forces a run of a check whose inputs already passed: the gates run through `arc check`, which counts a
    pass for identical content (D2.6).
29. A cancel's mark decides a look that ended with no receipt, whichever build wrote its outcome, and a look with a
    recorded receipt ends as attested (A1).
30. The verification text the two workflows and the review methods ship names each check by what the session did, with
    `source-grounding`'s runner labels, and says "author" only of the side accountable for the work (A8).
31. After publication, an Errand's ask for a fix puts no question about a shipped outcome or a deferral, and a design
    unit's puts both (A13).
32. Every review result on a singleton's or an Errand's path names its continuation as a command line with its input, or
    a test lists it, with its reason, among those that name none; `code-review` or the vehicle's workflow states the
    step wherever the printed command is missing or is not the whole step; and the two workflows carry no dispatch
    table (A14).

## Open Questions

No design question is open. What remains is implementation detail, and two measurements that belong to the build:

- **Names.** The commands for the launch, the accepted stop and the change request; the two workflows' file names; and
  the field names of each changed record.
- **How many Candidate-naming tests change.** The measured surface cannot tell a line that changes from one that stays
  for a stack member. It is counted as chunk 1B is built.
- **How often verification changes tracked files** (D2.1). It is counted on this unit's first landings. If it proves
  common, moving verification's cleanup into the last implementation task is a later change with its own decision.

**Left to the build** by the Owner's decision at this spec's review (2026-12-10). Each is real, each answer follows from
rules stated here, and task generation assigns each to its chunk.

- **Which run the checkpoint accepts as the host's witness** where checks are required (D1.2): the event, the pull
  request and the head it observes. Chunk 1A.
- **The exact history of each underdetermined row** in D1.10: its commits, refs and pinned pair, fixed as the rows
  become tests. Chunk 1A.
- **The Errand's conflict route** (D1.14): `run-errand` stops on a conflict before it has a merged head, so the build
  adds a continuation there. Chunk 1A.
- **The vehicle matrix's cases that a vehicle cannot have** (Testing): the criteria cases on an Errand are asserted
  absent. Chunk 2.

**Carried to the build with a proposed answer** by the Owner's decision at this spec's review (2026-12-11). Each is a
finding the review raised, with an answer no reviewer has checked. An answer is a starting point and not a settled
decision: the build checks it against the code before relying on it, and a correction that changes this spec goes
through its amendment route.

- **A plain forward base edit that spends a hosted pass** (D1.6): base edits a line an earlier read covered while a
  later head restored it, with no rewrite or retarget; the completion is refused and the next request is not admitted.
  Its exits are a local read or an accepted stop, and how often it happens is not measured. Chunk 1A.
- **A stop whose head can no longer be recovered** (D1.3, D1.11) ends as a look whose reviewed commits are lost does:
  the ask offers a new look or a new stop. Chunk 1A.
- **The fourth condition's exempt paths** (D1.6): it exempts the never-reviewed paths the comparison exempts (D1.8), the
  regenerated roadmap included, and never a conflict's paths. Chunk 1A.
- **A launch interrupted before its local attempt exists** (D1.2): a request the launch names with no owner reservation,
  no pending attempt and no ended outcome was never admitted, so the next command admits it under that launch, and
  closure does not wait on it; an ended local read is known by its durable outcome. Pending state stays in the clone
  that admitted it (`hosts/local/in-flight-state-store.ts`), so another clone of the same unit finds no pending attempt
  for a look pending in the first and may run it again or publish past it. That needs two clones of one unit at work at
  once, which one owner working from one clone never meets; closing it needs pending state the store syncs, a storage
  decision outside this design. Chunk 1A.
- **The Errand in D1.15's inventory:** no Errand selection writer exists, so the build describes the Errand's carry
  proof apart from the stored selections. Chunk 1B.
- **A private delivery plan and the changed default of D2.4** (Delivery boundary): delivery is paused until the rebuild,
  so no private plan meets the changed default before it; the Delivery boundary says so. Chunk 1B.
- **A criteria fix where no criteria reader can run after its approval** (D1.2, D1.7): the launch at the head holding
  the fix witnesses that the fix was made, and the ask says it had no read. Chunk 2.
- **Which reader reads a fix on a hosted-first project** (D1.13, D2.2, Performance): a fix's read goes to a local source
  that can run, whatever ran the first pass; a hosted reader is given the pull request, never a range; Performance
  prices a hosted fix read only where no local source can run. Chunk 2.
- **Reuse of the merge gate's pass** (Performance): the second request reuses the first only where the checks are
  cacheable and the key matches. Chunk 2.
- **The throughline's fix read** (Throughline step 3, the new ADR): each fix gets the read the comparison calls for,
  worded as D2.6 words it. Chunk 2.
- **ADR-029's item 5** (Architecture decision records): the amendment notes that the new ADR displaces item 5's
  exclusion of a fix-carry proof, for an Errand and a singleton. Chunk 2.
- **A promoted full Errand's pull request** (D2.6, D2.12): the promoted unit opens its own pull request, and the
  change-request lookup requires the head branch, not the head's SHA alone. Chunk 2.
- **A fix after publication beyond an erratum** (D2.11): superseded by A7. The unit is archived only after its merge, so
  the case arises only for a Shipped unit, under the errata convention as today.
- **The minutes of a duplicate new-head check** (D2.14): the invocation's elapsed time, which its result gains, matched
  to the host's run by tree. Chunk 2.
- **SC5's fixture:** it takes SC1's condition that verification changed no tracked file. Chunk 2.
- **A hosted finding that repeats a local one** (D2.6): the session verifying it adds the citation of the original.
  Chunk 2.
- **`strategy-session-operations` § Disposition-Approval Release** (Shipped text): it changes too, scoped to the
  vehicle, and a stack member keeps today's rule. Chunk 2.
- **What the verification task holds** (D2.1, D2.2): only the reads owed before publication; a hosted code pass and its
  fixes belong to the workflow after publication. Chunk 2.
- **How often an approved reader is lost** (D2.5): not measured; it needs the local reader to fail between the approval
  and the dispatch. Chunk 2.
- **The lifecycle references** (Shipped text): `strategy-work-organization`'s state table and the QUICK-REFERENCE
  template's lifecycle lines change, pointing a singleton to its publication workflow. Chunk 2.
- **A cancel's two steps** (D2.8): the build names releasing the source, and its retry, apart from writing the outcome.
  Chunk 2.
- **The ask after an amendment at a fixed head** (D1.2, D2.2): it states what the code pass was actually given, as
  D2.2's disclosure does, and never that a hosted reviewer received design text. Chunk 2.
- **`code-review` § Stop line and § Errand stop** (Shipped text): both change with the accepted stop. Chunk 2.

## Amendments

- **A1** — 2026-12-17 — design: a cancel's mark decides a receiptless failure beside it, whichever build wrote it.
  _Supersedes:_ D1.16, the one-window bullet. _Trigger:_ 2.1.b door. _Work:_ 5.R. _Revalidated:_ 7.6.
- **A2** — 2026-12-18 — design: the landing asks show no disclosure line; a look's ask shows only what its report does.
  _Supersedes:_ D2.9, The disclosure line; criterion 19. _Trigger:_ door. _Work:_ none. _Revalidated:_ 7.6.
- **A3** — 2026-12-18 — design: CUT, ARC no longer lists what a review begun on an older build left open.
  _Supersedes:_ D1.16, a unit mid-review; Rollout. _Trigger:_ 4.2.b door. _Work:_ none. _Revalidated:_ 7.6.
- **A4** — 2026-12-18 — design: an older build names the CLI update for a new boundary, not a new decision or evidence.
  _Supersedes:_ D1.16, the older checkout's remedy. _Trigger:_ 4.2.c door. _Work:_ none. _Revalidated:_ 7.6.
- **A5** — 2026-12-18 — design: a terminal act removes in-flight state only, not formats unused since the store cutover.
  _Supersedes:_ D1.18, the kinds it removes. _Trigger:_ 4.4 door. _Work:_ none. _Revalidated:_ 7.6.
- **A6** — 2026-12-22 — task: a fix's read that does not draw a cause leaves its streak standing. _Supersedes:_ none.
  _Trigger:_ 5.5 must-stop. _Work:_ 5.R2. _Revalidated:_ 7.6.
- **A7** — 2026-12-22 — design: the archive follows the confirmed merge under `with-integration`, as `main` now has it.
  _Supersedes:_ D2.11, The archive's place; D2.12. _Trigger:_ door. _Work:_ none. _Revalidated:_ 7.6.
- **A8** — 2026-12-22 — spec-depth: the shipped verification text names each check by what the session did.
  _Supersedes:_ none. _Trigger:_ door. _Work:_ 7.R. _Revalidated:_ 7.6.
- **A9** — 2026-12-22 — task: an empty rollup with no required status check reaches the ask with its note, not a refusal.
  _Supersedes:_ none. _Trigger:_ door. _Work:_ 2.R. _Revalidated:_ 7.6.
- **A10** — 2026-12-22 — design: a required check counts each row the host lists for it, less any a newer run replaced.
  _Supersedes:_ D1.2, The host's checks. _Trigger:_ door. _Work:_ 2.R2. _Revalidated:_ 7.6.
- **A11** — 2026-12-24 — task: a landing's printed steps run on every vehicle and source setting, after a fix included.
  _Supersedes:_ none. _Trigger:_ 6.6.b must-stop. _Work:_ 6.6.R. _Revalidated:_ 7.6.
- **A12** — 2026-12-26 — task: publication compares with the base the remote holds now, and its printed steps say so.
  _Supersedes:_ none. _Trigger:_ 7.6 segment. _Work:_ 7.R2. _Revalidated:_ 7.6.
- **A13** — 2026-12-26 — design: after publication only a design unit's fix is asked its two questions, not an Errand's.
  _Supersedes:_ D1.11, One command and one record. _Trigger:_ door. _Work:_ 7.R3. _Revalidated:_ pending → 8.1.
- **A14** — 2026-12-26 — design: a result prints its next command where one carries the step, and the text covers the rest.
  _Supersedes:_ D2.12; `Success Criteria > 17`. _Trigger:_ C19 review. _Work:_ none. _Revalidated:_ pending → 8.1.
- **A15** — 2026-12-26 — design: an Errand's pull-request review is held from its request, not from the opening.
  _Supersedes:_ D1.2, The head is bound once. _Trigger:_ C4 review. _Work:_ none. _Revalidated:_ pending → 8.1.

---
