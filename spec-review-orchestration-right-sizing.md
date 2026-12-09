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

- **Owner stops.** A clean singleton landing has three marked always-stops: the verification report (`verify-work-unit`
  Step 3), publication (`prepare-work-unit` § 3) and merge (`integrate-work-unit` Step 10). Two timed landings had about
  33 asks, and about 17 from preparation to merge. By kind, most were finding dispositions, applicability after the head
  or base moved, the choice of the next look, scale and chunking choices, and machinery defects. Neither landing is
  representative: one used a review source since dropped, and the other was a 47,650-line chunked change.
- **Applicability stops.** On one landing four of 33 asks were applicability stops, which waited 69 minutes, 4 hours 3
  minutes, 1 minute and 10 minutes. The three long ones followed approved fixes, and both movement checks run after such
  fixes returned findings.
- **Dispositions.** A replay of one landing's three disposition sets covered 75 findings. No disposition or verified
  severity differed between proposal and approval. 41 were fixes that agreed with the reviewer's grade; 34 were of kinds
  that stay the Owner's: deferrals, rejections, new design and a regrade. Every look held at least one deferral, so
  approval by exception shortens an ask and lets fixes start sooner, and removes no ask.
- **Results name an action, not a command.** `arc review status` returns an action name and a payload, and only the
  workflow says which command takes it. The checkpoint's and the merge's remedies carry a runnable continuation, as do
  the retry refusals of `arc review status` (`reviewStatusRetryRemedy`). The gap is the other ordinary next actions.
  Sessions filtered or redirected 98% of 5,450 command runs, so a result's prose is seldom read.
- **Text.** The review guidance is 258 KB across 16 files: 65 KB repeats what a command or another passage states and is
  cut by another unit, 82 KB waits on CLI work that is this unit's, and 78 KB stays as judgment prose.
- **The Candidate record.** It is a third identity beside the work unit and the head: about 5,600 lines in its own
  modules, imported by about 100 source files. Both applicability stops are stored selections on it, and an
  Owner-accepted stop is dropped when it advances (`consumeOwnerAcceptedTerminus`).
- **The review copy moves the head.** On a clean singleton the only commit after review is the removal of the committed
  copy of the spec (`integrate-work-unit` Steps 7 and 9).

### Terms

- **Vehicle.** A _singleton_ is a work unit delivered as one pull request. A _full Errand_ has a branch and a pull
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

- **One review lane** (`frontline-lane-removal`). The frontline lane and its record shapes are removed. Until then this
  unit does not land.
- **A version boundary for stored review state** (`frontline-lane-removal`). A build never resumes review state written
  in another format, and an older record of a kind whose format moved reads as absent. Until then this unit does not
  land; it raises formats and designs no crossing of its own (D1.17).
- **Local review as the shipped default** (`local-review-default`), with `review.standard_sources: []` as code review's
  off value, where `arc review local prepare` refuses. Nothing here waits on it: a project with only hosted sources
  takes the hosted variant (D2.2).
- **A rendered disclosure line** (`review-evaluator-isolation`) on every command that returns one local review's result,
  read from that review's receipt. Until then the landing asks render "disclosure not recorded" (D2.9). That unit's
  refusal of a run whose evaluator received the author's reasoning writes nothing, so it is not a cancel (D2.8), and
  voiding a run that counted is the held additional pass (D1.12).
- **A setting that turns the independent criteria read off** (`review-activity-contracts`). Until then no such setting
  exists, and the read runs wherever a fresh reader can run.
- **A host-read shape for required checks and host policy** (`host-policy-evidence`). The checkpoint takes its host
  reads in that shape (D2.12). This unit does not wait on it: until it ships, the checkpoint keeps its present host
  reads.
- **A review request never requires a field its caller cannot produce** (`review-request-contracts`). Until then an
  Errand's entry request is composed as now, and every later step is carried by the CLI (D2.12).
- **The driver that runs a chunk series** (`chunk-scope-binding`). A chunked change's ask is grouped by chunk here;
  until then the series is driven as now.
- **The stack on the head-bound model, and the Candidate record's deletion** (`delivery-rebuild-continuity`). Until then
  a stack member keeps the Candidate and its applicability stop (Delivery boundary).

## Goals

1. A clean landing asks the Owner for two decisions, publication and merge. A partial Errand's clean landing asks for
   none beyond its project's push interlock.
2. A look that leaves something to decide ends in one ask, which carries its dispositions and everything that follows
   the fixes.
3. Review, verification and merge each bind to an exact head, with no third identity for an Errand or a singleton.
4. When a head or its base moves, nobody is asked to judge whether a review still covers it: the review carries by
   content, or what is unread is read.
5. An Owner-accepted stop binds through the movement it accepted, on every vehicle, and reads as accepted risk and never
   as a clean result.
6. One rule set serves work units and Errands, and review reaches a partial Errand before its push.
7. The CLI carries state and dispatch between steps, and the text that remains is judgment.
8. A planning review's history can be read back from its records.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- **Replacing the merge-safety core.**
- **Autonomy levels, the grant that releases stops, and executor assignment.** This unit decides which stops exist and
  what each asks; `autonomy-levels` decides which of the remaining stops a level releases. No per-stop skip setting and
  no override mechanism is added here.
- **Stack mechanics.** A stack member keeps today's Candidate machinery until the stack is rebuilt on this model
  (Delivery boundary). This unit sets no size bound on a work unit.
- **How slimmer workflow text is authored, and the CLI-wide output contract.** This spec states what the review
  commands' results must carry.
- **A new configuration axis.** How much review a change gets already follows its risk routing (`classify-review-risk`,
  `review.standard_max_passes`), and project routing may only raise it (`applyProjectPromotion`).
- **Removing the frontline lane and its stored shapes.** This unit removes neither and assumes both gone
  (Prerequisites).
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
  run's minutes. Reopen when overlapping reconciles prove common enough for that to matter; the same timings count them.
- **An owner-review obligation.** An opt-in, revision-bound record of "I read this diff" is not part of the stated
  problem. Until `autonomy-levels` plans it, the project has no record of the Owner's own read of a diff, as now.
- **A typed base reconcile between fix rounds.** No early base mutation is authorized today, and how often overlapping
  drift arrives between rounds is not measured. Until it returns, such drift is read after the fixes, at the next read
  or pass. Reopen when it proves common; the same timings count it.
- **Deleting stored review records at archive.** They belong to the work item and archive with it (D1.19).

## Proposed Design

### Boundary and build shape

This stays one work unit. The model (Part 1) and the sequence (Part 2) are one coupled design: taking the Candidate's
attestation and its pre-publication step away from a singleton means defining what replaces them, and that is the
sequence. Planning pass records (Part 3) are a phase of the same build.

It is built and reviewed in four chunks, in this order:

| Chunk | Content                                                                              | Decisions      |
| ----- | ------------------------------------------------------------------------------------ | -------------- |
| 1A    | The rule for a moved head, starting points, the accepted stop and their records      | D1.1 to D1.14  |
| 1B    | The Candidate's removal from the singleton and Errand paths, with its tests          | D1.15 to D1.20 |
| 2     | The landing sequence, the asks and what the CLI carries                              | D2.1 to D2.14  |
| 3     | Planning pass records                                                                | D3.1 to D3.5   |

Measured at `3803f2b580`, about 6,100 lines name Candidate state on the paths Part 1 changes, before any new code: 3,163
in 109 source files and 2,946 in 232 test files. 40 of those test files are named for the Candidate, applicability or
attest and hold 11,390 lines. The count cannot tell a line that changes from one that stays for a stack member. The
Candidate record's own modules are not deleted here.

Chunk 1A's Git comparison and its acceptance cases touch no file the frontline lane's removal changes, so they can be
built ahead of that removal. Everything else in Part 1 changes review-gate policy and runtime files the removal also
edits, and starts after it lands.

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

**The sequence for one change, work unit or Errand**

1. The gates and the author's own check at the finished head.
2. Two fresh reads of that head, locally and before publication: the criteria read, which runs by default and stays its
   own lens, and the code pass. Both read the same head. An Errand has no criteria, so its only read is the code pass. A
   project with only hosted sources gets its code pass after publication.
3. One ask for the findings of both, then the approved fixes, then a fresh read of each fix's range.
4. Publication. The pull request is for people and CI. For a partial Errand the push to base is the landing, and the
   sequence ends there.
5. Checks on the published head. Base movement is handled without the Owner unless it is costly.
6. The merge of the exact head, and the archive: before the merge with no stop between under `archive.cadence:
   with-integration`; after it, on its own invocation, under `manual`.

**Who decides**

| Decided by | What                                                                                                 |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| The CLI    | Which look comes next; what a recorded approval already covers; whether a review carries to a moved  |
|            | head, and what is read when it does not; the next command and the state it needs. It carries results |
|            | between steps.                                                                                       |
| The agent  | Verifying findings and proposing dispositions; authored text; resolving a base conflict that is not  |
|            | a design question, disclosed at the merge ask.                                                       |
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

- **Scope.** Verification, preparation, integration and archive for a work unit; the Errand's review and landing under
  both protection modes; the review methods they reach; and the CLI results those steps consume.
- **The stop test.** The Owner is asked when the answer would change something they approved or accept a risk on their
  behalf (`DEV-RULES.PROJECT` § Stop routing). Otherwise the CLI determines the step, or the agent settles it and
  reports it. A stop that carries no decision is removed.
- **The step test.** A step stays with the agent only when the agent adds a judgment, authored text, or the Owner's
  answer. Passing a result back unchanged, supplying again what the CLI holds, and reads the next command could make
  itself move into the CLI. The records stay; the carrying does not.
- **Vocabulary.** Every remaining stop is one of four kinds: progress, design, gate or break-out. A level of autonomy
  can then release a kind without redesign.
- **Publication stays a stop.** Opening the pull request puts the change before people and CI. Earlier pushes of the
  branch stay under the push interlock.
- **The CLI may grow.** Lighter for the person and the agent is the aim.

### What each decision covers

A case in neither table is not claimed by this design. "Here" is this spec. "Today" is shipped behavior, unchanged.
"Rebuild" is `delivery-rebuild-continuity`.

| Decision                             | Singleton | Full Errand | Partial Errand        | Stack member         |
| ------------------------------------ | --------- | ----------- | --------------------- | -------------------- |
| Review bound to a head, no Candidate | here      | here        | here                  | today, until rebuild |
| A moved head carried by content      | here      | here        | here                  | today, until rebuild |
| An accepted stop that binds          | here      | here        | here                  | today, until rebuild |
| One ask per look; the advance word   | here      | here        | here                  | here                 |
| Reads local, before publication      | here      | here        | here                  | rebuild              |
| A lane that ends by itself           | here      | here        | here                  | here                 |
| What witnesses verification          | here      | host checks | gates before the push | rebuild              |

| Case                               | What applies                                        | Where                    |
| ---------------------------------- | --------------------------------------------------- | ------------------------ |
| A local review source              | the whole sequence                                  | here                     |
| Hosted sources only                | code pass on the pull request, with its own ask     | here (D2.2)              |
| Code review off                    | no code pass, and the ask says so                   | `local-review-default`   |
| No reader can run                  | criteria read skipped with a note; a zero-pass stop | here (D1.11, D2.2)       |
| Commit stop `manual`               | each commit keeps its stop; no advance word         | today                    |
| Push stop `manual`                 | each push is the Owner's word                       | today                    |
| Archive with the merge, or by hand | the sixth step                                      | here (D2.11); today      |
| Reopened with no task              | resumes at the reads; publication asked again       | here (D2.10)             |
| Reopened with a task               | execution and verification, then the sequence       | today                    |
| A design amended after the reads   | which marks and reads it voids                      | here (D1.2)              |
| A change reviewed in chunks        | the ask groups by chunk; the series driver          | `chunk-scope-binding`    |
| A unit mid-review when this lands  | redoes its review                                   | here (D1.17)             |
| An older checkout, a newer record  | the version boundary                                | `frontline-lane-removal` |
| State kept on the branch           | the archive's commit                                | here (D1.20)             |
| A rebase landing; a local driver   | not modeled: the third limit                        | here (D1.9)              |
| Base takes a change's own commits  | each starting point's base; the fourth limit        | here (D1.5, D1.6, D1.9)  |
| Pull request retargeted mid-pass   | a hosted read refused; the fourth limit             | here (D1.6, D1.9)        |
| The stack as a whole               | its own continuation and stops                      | rebuild                  |

### Part 1 — The head-bound model

Chunk 1A is D1.1 to D1.14: what binds to a head, the rule for a moved head, and the accepted stop. Chunk 1B is D1.15 to
D1.20: the Candidate's removal from the singleton and Errand paths, and what changes with it.

#### D1.1 — Review binds to a head, with no Candidate for an Errand or a singleton

For an Errand and a singleton, review progress, the accepted stop and the merge bind to the head alone. The Candidate
record is neither created nor read on those paths. A stack member keeps it until the stack is rebuilt on this model, so
two models exist between those two landings (Delivery boundary).

What goes for an Errand and a singleton:

- the `candidateId` identity beside the work unit and the head;
- the per-path subject snapshot and its digest;
- the first attestation and the convergence attestation (`runAttest`, with `--new-root` and `supersedes`);
- the stored applicability selections (D1.15);
- publication's Candidate refresh (`refreshCandidateAuthorization`);
- the checkpoint refusals that exist only for the record (D1.15).

What stays, because it is not the record: Git's merge composition (`readMergeTreeComposition`), the planner for a base
reconcile (`composeCheckpointMovementPlan`), path treatment (`classifyPathTreatment`), review progress bound to a head
(lineage `head-bound`), and the approved disposition record of each response, which is what explains a head's movement.

A singleton's review evidence takes a binding of its own, the work unit and the head, beside `candidate`, `errand`,
`delivery-member` and `candidate-member` (`ReviewEvidenceBindingSchema`).

#### D1.2 — What witnesses verification at a head

**No record of a verification result is added.** At the checkpoint the CLI reads what already exists at the head:

- **The merge gate's evidence for that tree.** `arc check`'s pass records are local, disposable and keyed by the content
  a check reads (`checkContentKey`), so the checkpoint asks for the merge gate at the head, which reuses a pass for
  identical content or runs. It never cites an earlier run.
- **The host's required checks at the published head**, where the vehicle has a pull request. The run that counts is the
  pull request's own run, read as required checks are read today. A base move that Git merges cleanly starts no other
  run and the earlier run still counts, as the checkpoint already admits a host test merge that lags only the base
  (`testMergeLagsOnlyTheBase`). A project that wants a run on the current base uses the host's rule requiring one.
- **The closed verification task.**

An approved fix is carried by its fresh read and the gates at its head (D2.6), and a base merge by `arc check new-head`,
as now. A partial Errand has no published head, so the gates before its push are its only witness.

**The head is bound once, at the launch.** The command that launches the reads binds the head, the design parts it hands
out, and the digest and mark of each success criterion. Each read's record takes all three from the launch, and nothing
reads `HEAD` afterwards. The session never types a head.

- The launch runs on every path. Where no read can run, or the reads are off, it records the same binding and reports
  that no read ran.
- That record is the witness for the author's criteria marks at a head. Marks made again at a new head with unchanged
  text leave a new launch. The store's record history cannot serve: a save that leaves a record's version unchanged
  writes nothing (`lib/store/ref/history.ts`).
- A criterion is identified by the SHA-256 of its text without the bullet and checkbox. `validate-criteria` specifies
  that digest and no code computes it today; the launch computes it.
- An Errand has no criteria, so its launch binds the head alone.
- The launch's record is the one record this decision adds. It holds a binding and no result. It is a stored review
  record, owned as the vehicle's other review records are; there is one per launch, and it is create-only.

**A design part changed after the reads, at a fixed head.** An amendment can add or supersede a criterion with no code
change. The launch record shows which parts each read was given, so the change voids exactly what read the old text: the
mark of each criterion whose digest is new or changed, and the criteria read's result for those criteria. The author
marks them, and a criteria read bounded to them runs at the same head under a new launch. The code pass stands, since it
reads the change and takes the design as context; the ask that follows the bounded read says the code pass was given the
earlier text.

**The hand dispatch of hosted CI goes.** `DEV-RULES.PROJECT` § Hosted CI before verification attests has the session
dispatch CI at the pushed head before verification attests, and `code-review` § Findings round repeats the instruction.
Both change: the pull request's run witnesses verification before the merge. The condition that a run with a diagnostic
input attests nothing stays for any dispatched run. Integration and E2E results then arrive after publication, so a
failure there is fixed on an open pull request; a project may run those tiers locally first where a late failure would
cost more.

#### D1.3 — One comparison decides whether a review carries

The comparison asks whether the last starting point still describes the change. A starting point is a pair: a diff base
and a head (D1.4 to D1.6).

The CLI re-applies the pair's change onto the remote base branch's tip, as the command observes it, and compares that
tree with the current head merged into the same tip:

```text
reapplied = git merge-tree --write-tree --merge-base <diff base> <tip> <head>
would-land = git merge-tree --write-tree <tip> <current head>
```

Both are local Git's merge, whatever merge method the project configures.

| Result                                           | What follows                                                       |
| ------------------------------------------------ | ------------------------------------------------------------------ |
| Clean and equal                                  | The review carries. Nothing is asked and nothing is stored.        |
| Clean and different                              | A fresh read of exactly what differs (D1.8).                       |
| The re-application conflicts                     | A fresh read, with the conflicted paths named.                     |
| The current head does not merge cleanly          | Nothing to compare. Base is reconciled first (D1.14).              |
| It could not run                                 | Neither a carry nor a difference. The command stops with a retry   |
|                                                  | or a repair, and the normal path stays reachable.                  |

- A conflict always gets a read, since a conflict resolved to what Git kept shows no difference.
- "Could not run" covers unverified endpoints, a missing or ambiguous merge base, a Git failure, and a Git without
  `merge-tree --write-tree`. Where the reviewed commits cannot be recovered, the look no longer describes the head, and
  the ask offers a new look or an accepted stop.
- Who moved the head does not matter, and the comparison is the same at a moved head and an unmoved one.
- Nobody, session or Owner, judges a head covered. The verdict is derived each time it is needed and is never stored.
- A head that only passed the comparison never becomes a starting point. Taken hop by hop, the comparison accepts what
  it refuses end to end: where base adopts a reviewed edit and then reverts it, each hop carries and the whole does not.

This replaces two shipped behaviors. `comparisonBase` uses the recorded base only at an unchanged head and otherwise
takes the merge base of the reviewed head and the current base, so a base that absorbs part of the change and reverts it
reads accepted today, on an Errand and on a work unit. And at an unchanged head, base movement alone is settled by
overlap measured from the current merge base (`analyzeBaseOverlap`), which reads that same history as disjoint.

#### D1.4 — A concluded local read is a starting point

Each concluded local read, a complete pass or a read of a range, becomes the next starting point. Its head is the head
it was admitted on. Its diff base is that head's merge base with the remote base tip the admitting command observed, the
same tip the comparison uses.

A look's target already stores the pair (`diffBaseSha` and `headSha` in `ReviewTargetSchema`). Two things change:

- **Admission takes the diff base from the observed remote tip.** Today `deriveFromCheckout` resolves the local base
  branch and `assertLocalReviewTargetBase` requires it. The local branch is never the base: where it lags the remote, a
  hand-resolved merge that was read clean conflicts again on the next comparison.
- **Confirming a read checks the head only.** Today `confirmLocalReviewTarget` derives the whole target again, so a move
  of the local base branch during a read that changes the merge base makes the read stale. A base move during a read no
  longer voids it and is measured afterwards like any other. A head that moved during the read is a stale target, as
  now.

Nothing else is kept: no record of what earlier reads covered, and no verdict.

#### D1.5 — An accepted stop is a starting point

A stop's pair is the head it is accepted at and that head's merge base with the remote base tip observed by the command
that composes the ask. The ask states that base. The rule is the same for a stop given after a read, after a refused
hosted completion, and before any pass. No read lends its base.

- **A stop holds at the moment it is given.** Re-applied from that merge base onto that tip, the head is what would
  land. A stop needs a head with one merge base that merges cleanly into the observed tip; otherwise base is reconciled
  first and no stop is offered.
- **Given with fixes, its head moves and its base stays.** The head becomes the one the approved fixes were made at, as
  the performed response records it (`newTarget`). Nothing observes base again when the response is confirmed, so a base
  move made after the Owner's approval is measured like any other and never becomes part of what the stop accepted.
- **Content base already holds at the ask is base's**, as at a read (the first limit, D1.9). Where base took one of the
  change's commits before the ask and removes its path afterwards, the stop carries. Where base takes it after the ask
  and removes it, the stop ends.
- **It is the one starting point that is not a read.** Only the session's response record says the head holds just the
  approved fixes, and the ask names that as part of the risk accepted.

The stop's record holds a lane, who accepted and a pass count today (`OwnerAcceptedReviewTerminusSchema`). It gains the
pair and what the stop covers (D1.11).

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

A concluded hosted read is a starting point only where all three hold, against the base its request was admitted on (the
configured base, for a singleton and a full Errand):

1. The head's merge base with that base's remote tip is the same commit when the request is admitted and when its
   completion is accepted.
2. The tip observed at completion descends from the tip observed at the request.
3. The pull request still targets that base at completion.

Its pair is then that merge base and the head the request named and the completion confirmed.

**The observations are new.** Today a request is admitted where the pull request is open and targets an admissible base
(`resolveHostedProgressContext`), and accepting a completion checks the head only (`observeHostedReview` returns
`stale-target` for a moved head). That head check runs before the provider is polled, so it cannot serve unchanged: the
completion's observations are made after the receipt is observed. The request's observation is recorded with the
admission, and the completion's is sealed with the result (`HostedSealedResultSchema`); a replayed result uses the
sealed facts, since a replay observes nothing (`readHostedAwaitReplay`).

**There are two stops.**

| Stop                 | When                                                             | Cost                          |
| -------------------- | ---------------------------------------------------------------- | ----------------------------- |
| Not admitted         | An observation cannot be made, at the request or at completion;  | Its remedy. No pass is spent  |
|                      | or at the request the head has no single merge base with the tip | and nothing is recorded.      |
| A refused completion | Anything observed at completion differs: the merge base (none or | The pass it spent, and one    |
|                      | several included), a tip that does not descend, or the pull      | more read once a request can  |
|                      | request's base                                                   | be admitted.                  |

- **Not admitted.** The remedy is the existing one for the condition observed: a retry; a base merge for two merge
  bases; and for none, confirming the branch is on the base it belongs to before any join.
  `composeCheckpointMovementPlan` already splits these (`ambiguous-merge-base`; `base-unrelated`, with
  `checkpointUnrelatedBaseRemedy`).
- **A refused completion is still a completed look.** Its findings are verified and disposed like any look's, and it
  counts against the ceiling, as a clean or findings result does today (`consumedPass` in `recordHostedAwaitAttempt`).
- **It gives no coverage.** Closure reads it neither as the latest complete pass nor as a concluded read. It does not
  meet the lane's bar whatever it found, and it does not conclude a held additional pass (D1.12). An earlier starting
  point stands if there is one.
- **A fresh read follows.** Where a local source can read a difference (`selectDeltaReviewSources` requires
  `delegated-agent`), it reads the difference from the last starting point, with no ask unless it finds something. Where
  only hosted sources exist, or no earlier starting point stands, it is a complete pass at the current head under the
  lane's own rule: below the ceiling it runs, and at the ceiling the look's ask offers another complete pass or an
  accepted stop.
- **After a retarget that stays,** the next request waits until the pull request targets a base admission accepts, and
  admission stops with that remedy (`classifyCandidates` returns `blocked / base-mismatch`).

**How often.** Both stops are expected near never for a singleton or an Errand. One cause has an ordinary route: base
takes a commit the change also holds during the pass, as when a branch cut from an unlanded branch is under review while
that branch lands by merge. A lower-bound count found none in about 700 pull-request landings on this repository's
`main` over ten weeks, counting landings whose merge base lay off the first-parent line or that had more than one merge
base; the count misses a branch that later merged base. Every other cause needs the base branch rewritten, replaced or
unreachable, or the pull request retargeted, during one pass, and none has been seen here.

On a stack these observations are of whichever base the member's request was admitted against, and what the two stops
cost there is the rebuild's to price (Delivery boundary).

#### D1.7 — When the comparison runs, and closure

The comparison is computed, and closure is read, just before every act that publishes or lands, against the base tip
observed then:

- publication, at its ask and when it runs, a resumed publication included;
- the merge, at its checkpoint and again in the merge command, since both terminal commands plan again before they merge
  (`mergeIntegration`, `mergeErrand`);
- a partial Errand's push, every time.

**Closure is a separate question.** The comparison says whether the last starting point still describes what would land.
Closure says whether every look is finished. It reads one chain: the latest complete pass, then every concluded read
from its head to the current head, each with all findings disposed and their responses performed. It also reads any look
still pending at the head (D2.2) and any unconsumed decision for an additional complete pass (D1.12). A retained earlier
attempt does not settle a lane by itself, as `projectHostedReservationDischarge` allows today. Closure at an act means
what the unit owes before that act: with only hosted sources the code pass is owed at the merge and not at publication.

**Base moving can end a carry at an unmoved head,** after a merge approval included. The command then stops with the
read as its continuation. The merge approval binds the head and is asked again only if the head moves.

**One order for both terminal paths.** A blocked plan, then the reconcile, then the comparison for a direct merge. The
work unit's checkpoint and the Errand's merge sequence these separately today (`checkpoint.ts`, `errand-merge.ts`). What
plans a base reconcile does not change.

**Two windows stay open, and are stated as residual races.** Between the last observation and the host's own merge,
`mergePinned` sends the head and the merge method and no base, so a base that moves inside that window is not seen. And
between the last observation and a partial Errand's push, the push of the exact commit still fast-forwards where the
remote tip has moved to an ancestor of it. What the project goes without: a base push in those seconds is not compared.
A push conditioned on the observed tip would close the second window; it needs `--force-with-lease`, which the release
wrapper refuses by design, and it is not taken. Nothing planned closes either.

#### D1.8 — What a fresh read is given

A read that the comparison calls for is given exactly the difference between the two would-land trees, with the commits
since the last starting point as context. The reader has the whole head.

- Reviewed content that base has removed, and content no read covered that would now land, both show in that difference.
  The reader raises a loss as a finding if the change no longer stands. No further look is owed for it.
- The reader is given a difference between two trees, so no path list is needed and no path bound applies.
- **A difference made only of paths that are never reviewed carries.** The source is `classifyPathTreatment`, read with
  a context that names the owning work unit and the projected paths (`PathTreatmentContext`); without that context the
  same path reads `reviewable`. The vehicle supplies the context, as `workUnitPathTreatmentContext` does for status
  today. It carries this way only when every differing path is exempt, and a conflict's paths are never filtered. Such
  differences still occur with records stored off the branch: the regenerated roadmap, and the committed spec copy where
  a project tracks one.
- An edit after the gates and before the first look moves the finished head. The look reads the current head and nothing
  stops.
- A commit that fixes something no look recorded is the same case as any other commit: content no read covered, shown in
  the difference.
- A material fix that a base merge follows before its read gets one read that covers both. The look that drew the fix
  did not meet the bar, so the lane's rule already asks for another complete pass or an accepted stop (D2.7).

#### D1.9 — The four limits

Each is a case the comparison does not decide rightly, with what guards it and what the project goes without.

**The first limit: content base already held at the last starting point is base's.** If base later removes it, nothing
unread lands and nothing is read. Base's own change may have had no review, where code review is off or a stop was
accepted before any pass. The edge: where base takes one of the change's own commits and later reverts it, the loss is
read if no starting point was made in between, and carried if one was, a stop included. The guard is the second limit's.

**The second limit: where Git's own clean merge combines two edits wrongly, both sides of the comparison agree and the
review carries.** Examples are a line the review deleted that base moved elsewhere in the file, a `merge=union`
attribute, and a configured merge driver. The guard is tests on the merged tree, and before the merge nothing need have
run them: the guard is the base branch's own run after the landing, where the project runs one. What the project goes
without: such a loss can reach the base branch and be caught there and not before. A host rule requiring a current base
brings a run on the merged tree before the merge; nothing else planned does. A partial Errand has only the gates before
its push.

**The third limit: the host may land a tree local Git did not compose.** Under `merge.strategy: rebase` the host replays
the commits, and a replay can conflict where the merge is clean or produce other files. A merge driver configured only
in the local repository shapes the local composition and not the host's. The comparison sees neither. The guard is the
base branch's run after the landing. What the project goes without: a project that lands by merge with no local driver
loses nothing; one that lands by rebase or relies on a local driver can land a tree that no read and no run before the
merge saw. No unit is planned to close that and nobody measures it. It returns to the Owner if such a project reports
one.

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
  where the three conditions hold, since a second read by the same provider has the same window, and giving a hosted
  receipt no coverage would end review for a project with only hosted sources.
- **What would close it.** The range a provider says it reviewed, bound to the result credited on every result path. One
  provider's summary names a range, of which `summaryCompletesHead` reads only the right end, and its findings and
  approval paths extract none; the other names none. No unit builds this. The host's timeline events for a rewound or
  changed pull-request base would close only the histories that fall inside the pass, and are not taken. The limit
  returns to the Owner if a project reports a read credited across it.

#### D1.10 — Acceptance cases

Each row is a Git history built in a scratch repository, with its required outcome under D1.3 to D1.6. "Read `X`" names
what the fresh read is given; `required` and `correction` are files in the histories. The rows are the acceptance
conditions, and each becomes a test. Every row was run under this wording of the rule before it was listed; the scripts
that built those histories are named in the unit's notes as a starting point for the tests.

**Local reads**

| History                                                                           | Outcome                         |
| --------------------------------------------------------------------------------- | ------------------------------- |
| A read concluded after base took a commit of the change; base then reverts it     | Carries (first limit)           |
| The same, with a later fix after two more concluded reads                         | Read of the last fix only       |
| The head stays at its read; base takes the change's first commit and reverts it   | Read of the loss                |
| Base takes a mid-branch commit that deleted a file the reviewed head had restored | Read of the restored file       |
| Base rewinds behind a file that the read's diff base held                         | Read of that file               |
| The change's own later commit reverts a reviewed addition                         | Read of the deletion            |
| Git merges two edits wrongly but cleanly (five histories)                         | Carries (second limit)          |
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
| Base moves between the last observation and a partial Errand's push               | Lands (stated race)             |

**Accepted stops**

| History                                                                           | Outcome                         |
| --------------------------------------------------------------------------------- | ------------------------------- |
| A stop given with a fix, where the local base branch lags the remote              | Carries                         |
| Base takes a commit of the change and removes its path, after the ask             | Read `D required`; stop ends    |
| The same, for a stop given before any pass                                        | Read `D required`; stop ends    |
| Base took that commit before the ask, and removes its path afterwards             | Carries (first limit)           |
| A stop after a refused hosted pass, at a head holding a hand-resolved base merge  | Holds at the ask                |
| A stop at the head of an earlier read, where base took the change's first commit  | Holds at the ask                |
| and then revised its path                                                         |                                 |
| A base merge resolved by hand after the ask                                       | Read of the conflict; stop ends |
| A head with two merge bases at the ask                                            | No stop is offered              |
| A head with no merge base at the ask                                              | No stop is offered              |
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
| The pull request is retargeted and left so, at an identical tip                   | Refused completion              |
| The same, after the head is confirmed and before the receipt is observed          | Refused completion              |
| A refused completion with an earlier read standing                                | Read `A correction`             |
| Two merge bases at the request                                                    | Not admitted                    |
| Base takes a commit, the provider reads, base is rewound to where it was          | A starting point (fourth limit) |
| Base is rewound and then advanced                                                 | A starting point (fourth limit) |
| The pull request is retargeted, read, and returned                                | A starting point (fourth limit) |
| The provider began before the request; base took a commit in between              | A starting point (fourth limit) |
| The provider began on another base; the pull request was retargeted, then asked   | A starting point (fourth limit) |
| A stack member admitted on its predecessor's branch, which does not move, while   | A starting point                |
| the configured base takes the predecessor's commits                               |                                 |
| A stack member admitted on the configured base, during the same landing           | Refused completion              |
| A stack member whose predecessor's branch advances                                | Refused completion              |

The fourth-limit rows are required outcomes: the test asserts the read is credited, so a later change that closes the
limit shows as a changed row.

The three stack-member rows test the rule with the admitted base as a parameter. They change nothing a stack member does
before the rebuild (Delivery boundary).

#### D1.11 — The Owner-accepted stop

An accepted stop is the Owner's standing decision that a unit's review ends short of the lane's bar. It is recorded as
accepted risk and never reads as a clean result.

**What it survives.** The fixes approved in the ask it was given with, and a base move after which the head would still
land what the stop accepted. The session reports the movement at the merge ask and never asks again, revokes the stop or
routes another metered pass on movement alone.

**What ends it.** A commit the ask did not cover, or a difference in the comparison, a base merge resolved by hand
included. The session then reports and asks once. A comparison that could not run is a retry. At an unmoved head the
same comparison decides, since base can remove accepted content there; `run-errand` holds an Errand's stop today on `arc
base drift`'s `movement: disjoint` alone.

**What it covers.**

- Given in the ask that approves fixes, those fixes get no fresh read. That is the Owner accepting less, and the ask
  shows what the fixes would otherwise trigger.
- Given with fixes, it also accepts the criteria unconfirmed for those fixes, in one stop with one record. No criterion
  is re-marked under it, and the gates still run (D1.13).
- A finding that arrives later, from a hosted reviewer the project opted into, does not end the stop. It is verified and
  brought as its own dispositions ask.

**Before any pass.** A stop may be given at zero passes, whatever the obligation level, a `required` review included. It
is always the Owner's explicit word at that head, recorded as accepted risk with no review run. The session never skips
a review by itself: this is the only exit for a routed review that cannot run. It differs from project routing, which
may only raise an obligation: a setting lowers the floor for every change, and this accepts a risk for one head. A work
unit's stop is honored at zero passes today (`resolveReviewPolicy` checks a bound stop before it selects a source); the
Errand whose first source cannot run has no stop today, and gains this one.

**One command and one record, for every vehicle.** The stop is a typed command and never a hand-composed lane judgment.
It needs no open pull request. Its record holds the pair (D1.5), the fixes it was given with, and the head and pass
count it was given at. The pass count is provenance of the judgment and not authority over a later head. Today the stop
is dropped when a Candidate advances, so the fix it authorized destroys it, and an Errand's stop is per head and cannot
be given in the ask that approves a fix. Both go.

For an Errand and a singleton the stop is the only acceptance. The stored applicability selections go (D1.15), and the
pending re-verification state goes with the Candidate, so a re-verification needs no stop of its own.

#### D1.12 — An additional complete pass is held across heads

The Owner's choice of another complete pass is stored at the ask that takes it, where a resumed session reads it too. It
belongs to the change and not to a head.

- It holds through any head movement, the approved fixes' and any other, until a complete pass concludes at the head
  then current. A head that moves while that pass runs makes its read a stale target, so the pass runs again.
- Closure reads it wherever closure is read (D1.7), so the unit cannot publish or land past it.
- A hosted completion refused as a starting point does not conclude it (D1.6).
- A stop the Owner gives in an ask that names the held pass ends the hold.
- It can be recorded after a lane has closed.

With only hosted sources the pass runs on the pull request, so the hold sits at the merge and publication does not wait
on it. A reopened unit whose pull request was closed could otherwise neither publish nor run the pass.

Today the decision stops applying once a fix moves the head or the pass count: `reaches` in `native-extra-pass-reach.ts`
selects a decision only at its own head and count, and `invalidAdditionalPassReason` requires the exact target. A
session that resumes after the response is recorded cannot tell the pass was asked for, and under `incremental` routing
a proved chain can close the lane without it.

#### D1.13 — Verification across a fix and a moved head

**A fix's fresh read names the criteria the fix could affect.** The read is given the success criteria with the fix's
range. It checks each criterion it names and reports what it found, and the author re-marks those criteria after it. The
session does not say which criteria a fix touches, since that would be judging a check on its own commits. `arc check`
covers the automated checks. An Errand has no criteria, so nothing changes there.

**The marks when the head moves.**

| Case                                                 | Marks                                             |
| ---------------------------------------------------- | ------------------------------------------------- |
| The comparison carries                               | Carry; the gates run at the new head, as now      |
| A read of the difference runs                        | The read names the criteria; the author re-marks  |
| No read runs: reads are off, or none can run         | Every criterion is re-marked at the new head      |
| The head moved between the marks and the first look  | Every criterion is re-marked at the new head      |
| An accepted stop given with fixes                    | None is re-marked; the ask says so (D1.11)        |

Where no read runs, the session may not choose which criteria a difference touches, so it is every criterion or none.
Each re-marking is witnessed by a new launch (D1.2).

#### D1.14 — A base merge resolved by hand is read before its push

A base conflict resolved by hand commits without the Owner unless the resolution is a design question: more than one
defensible resolution, differing in something a user, a test or another unit would see. That rule shipped at
`2de9a195fd` (`DEV-RULES.ARC` § Review-Increment Invariant; `integrate-work-unit` Step 10). The session names each
alternative it set aside and why it is strictly worse; where it cannot, that is the design question.

This unit moves the read. The session commits the merge, a fresh read covers only where the resolution departs from
Git's automatic merge, which is the comparison's difference with the conflicted paths named, and then it pushes. An
unpushed merge is still reversible, and a head-bound read does not need the pull request to name that head. The
resolution and the alternatives set aside are disclosed at the stop that follows.

Three shipped behaviors change with it: `run-errand` and `integrate-work-unit` Step 10 push the merged head before
review re-enters; `resolveReviewStatus` rejects a head that differs from the observed remote one; and an awaiting-merge
Errand's `matchingOrdinaryErrand` requires the recorded pull-request head.

**With only hosted sources** no reader can read a difference before the push. The merged head is pushed under the push
interlock and gets a complete pass on the pull request under the lane's own rule; the ask that discloses the merge can
take an accepted stop in its place.

#### D1.15 — The Candidate's removal from the singleton and Errand paths

**The stored selections go.** `covered`, `review-required`, `targeted-check` and `changed` are no longer recorded for an
Errand or a singleton, and neither are the two functions that record them (`resolveReviewApplicability`,
`resolveCandidateApplicability`). Both sit behind one command, `arc candidate applicability resolve`, which also takes a
stack member's selection: the cut is made at the request and the vehicle, and the command stays for a stack member. The
Owner's remaining choices, another complete pass or an accepted stop, are made in a look's ask and have a route on every
vehicle, a published singleton included.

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

The arms at merge time are unchanged: checks pending, checks failed, the head moved, the merge method moved.

**A singleton's commands.** `arc attest` is not run for a singleton, and `arc review pre-publication`'s Candidate
composition and its publish-ready mark do not apply to one. Both stay for a unit with a private delivery plan until the
rebuild.

**The Errand's carry.** `readCarriedErrandReview` already carries only on an accepted proof and otherwise returns
`null`. Its refusal becomes a read of the difference in place of a whole new look, and its proof becomes the comparison.
A carried result, bound to its own head, serves as the preceding look for the driver and for hosted admission, which see
only current-head attempts today.

**Tests.** The measured surface is in Boundary and build shape. A test that asserts Candidate state on a singleton or
Errand path is rewritten against the head-bound records or deleted with the behavior it covers; a test of a stack member
or of the record's own modules does not change.

#### D1.16 — A partial Errand is reviewed before its push

A partial Errand's fresh read runs locally on the unpushed commit, and the push to base is the landing. Routing sets the
obligation as for any Errand. No branch and no pull request are added.

Two terms bind the read to what lands:

- **The read's range starts at the head's merge base with the remote base's tip**, as `pinRemoteBaseHead` fetches it. It
  never starts at that tip itself, which can hold commits the Errand lacks and would show them as deletions. It never
  starts at the local base branch, which is the branch being worked on.
- **The push sends the reviewed commit itself.** `arc release push` sends the branch today, so a commit made after the
  read could land with it. A head that moved after the read re-enters D1.3. The close path keeps the term: where the
  local head and the remote base differ, the remedy returns to the read and the exact-commit push, and no continuation
  pushes the branch.

**What approves the landing.** No stop is added: the push keeps the project's push interlock. Where the interlock
releases at the change gate (`arc.pushInterlock: on-workflow`), a clean read lands under the gate already given. Where
it is `manual`, the shipped default, the push is the Owner's explicit word, as now. On a read with findings, that look's
ask also covers landing the fixed head once its fixes' reads conclude clean, under the same interlock.

**Where the push is refused because base moved,** the session rebases the unpushed commit and D1.3 decides: where the
rebased commit would land what the reviewed one would, it pushes, and a difference gets a read and an ask.

**Its records.** They are owned by the checkout's Errand marker and discarded at close. A partial Errand still has no
stored work-item record.

Today a partial Errand pushes and closes with no review step (`run-errand` § Ship — partial protection), and
`resolveLocalReviewVehicle` refuses there because it finds an Errand only through a stored record with a branch.

#### D1.17 — Stored shapes change behind the version boundary

This unit changes a stored review shape where the design needs it, and raises the format of each kind it changes. It
designs no crossing of its own (Prerequisites).

| What changes                                                          | Decision    |
| --------------------------------------------------------------------- | ----------- |
| A binding for a singleton without a Candidate                         | D1.1        |
| The launch: the head, the design parts, each criterion's digest, mark | D1.2        |
| A hosted admission's observed base tip, and the completion's sealed   | D1.6        |
| observations                                                          |             |
| The accepted stop's pair and what it covers                           | D1.5, D1.11 |
| The additional-pass decision, held by the change                      | D1.12       |
| A disposition set with no verification scope                          | below       |
| A cancelled dispatch's own record                                     | D2.8        |
| A planning look's key and typed content, and the loop's close         | D3.2, D3.3  |

**The disposition set holds no verification scope for an Errand or a singleton.** `proposedVerification` is required
today, and `createFixAuthorization` copies it into the approval. It stays required for a stack member. A reader tells
the two apart by the record's vehicle binding and never by a missing field. The readers that branch on the scope for a
head-bound vehicle change with it: the response's comparison of performed against proposed scope (`respond-command.ts`),
`projectFixConsequence`, and `incrementalBasis`, which reads a `full` scope as a behavioral fix.

**No repair verb for an approved record written with no Errand.** The response path refuses a detached head before
anything is written (`requireResponseErrand`), so only records from before that refusal are affected. Their kind's
format is raised here, and they read as absent.

**The attempt number stays in the records and leaves what the Owner sees.** `logicalPass` binds approvals to attempts.
The Owner is shown one counter, complete passes against the ceiling (D2.7).

**The cost of the boundary.** A unit in the middle of its review when this lands redoes that review on the new model: a
pass or a stop bound to a Candidate does not match a head-bound subject.

#### D1.18 — The new readers read each fact once

The readers this design replaces repeat their reads: one fix to a movement check accounted for 906 of 916 repeats in one
suite, and the response path lists review records on every call. The readers built here follow four rules.

- Each exact-head fact is read once per command and passed down.
- An answer is keyed on full object IDs and the exact argument list.
- Nothing read before a review lock was taken is served under it, and nothing read under it is kept afterwards. Reuse
  across a lock once returned `applicable` where a fresh read caught a moved base.
- One Git-common-directory publisher is created per checkout where the command starts, and passed down. The common
  directory locates the review lock, so the freshness rule exempts it.

**The reads whose freshness the design depends on** are never served from an earlier command, and are read again after
the command's own fetch, which can change what a commit's tree resolves to through `refs/replace/`:

- the remote base branch's tip at each comparison (D1.3, D1.7);
- the head when a read is confirmed (D1.4);
- the base tip, the merge base and the pull request's base at a hosted request and at its completion (D1.6).

**The common-directory sites today** are the constructions of `RepositoryGitCommonStatePublisher` in the review, status
and delivery handlers and in the review-gate compositions, and three direct resolvers:
`withRepositoryReviewOperationLock`, `withRepositoryLocalReviewLock` and `createLocalReviewSourceDescriptor`. The list
is taken again from the constructors when chunk 1B is built, since the lane's removal changes it.

The same holds for whichever review-record listings the model keeps. Invalidating on writes through the ports is not
enough, since some records are written straight to the store.

A counting test over every vehicle is the check: one common-directory resolution per command, and one read of each
exact-head fact.

#### D1.19 — In-flight review state ends with the unit

Stored review records stay as they are. Outcomes, evidence and decisions belong to the work item and archive with it,
and the store refuses to remove a planning pass. They cost nothing there and block no other unit.

The in-flight state in the Git common directory gets a terminal owner. Its operation, evidence, outcome, source and
in-flight records for a unit are removed at `arc teardown` for a work unit and at `arc errand close` or `abandon` for an
Errand. Nothing removes them today, and landed residue once blocked an unrelated unit because integration parsed the
whole directory before scoping by lineage.

**The hosted-request owner index goes at the same point.** It is machine-local, keyed by the request's target, provider
and coverage, and has no delete today (`HostedRequestOwnerIndex`). Replay protection lasts while the unit is live on
that machine. After teardown a replayed request finds no entry and is a new request, admitted or refused by stored
progress like any other. Leaving the entry would return `ambiguous-delivery` for it indefinitely
(`readDurableHostedRequestReplay`).

#### D1.20 — State kept on the branch

The design is written for state kept off the branch. A project that keeps it on the branch is in scope, and one thing
differs: under `archive.cadence: with-integration` the archive is a commit in the pull request, made after the reads, so
it moves the head (`runArchive` takes its store path, `runStoreArchive`, only for a store whose state is off the
branch).

- That commit changes only the work unit's own records, which `classifyPathTreatment` classes as never reviewed when
  told the owning work unit. The comparison carries it under D1.8.
- The gates and the host's checks run at the new head, and the merge approval is asked at that head, in the order the
  workflow already has: archive, push, checkpoint, merge.
- This unit's record changes are format raises of the same kinds on both store arms. How an on-branch store refuses
  another format is the version boundary's design.

Planning pass records need state off the branch, as now (Part 3).

### Part 2 — The landing sequence

Chunk 2. What stops exist between the finished head and the merge, what each ask carries, and what the CLI carries
between them.

#### D2.1 — Two workflows, split at publication

One workflow runs to the publication ask: the gates, the author's check, the criteria walk, the launch and both reads,
the look's ask, and the fixes with their reads. One runs after it: the push and the pull request, the checks on the
published head, then the archive and the merge in the cadence's order.

- `verify-work-unit` and the singleton's part of `prepare-work-unit` become the first; `integrate-work-unit` becomes the
  second. `prepare-work-unit` goes for a singleton and stays for a unit with a private delivery plan until the rebuild,
  since its first step dispatches that plan's private preparation.
- **The verification report is not a stop.** It is not a decision unless a criterion is unmet or findings need
  disposing, and those stop anyway. The verification task widens to include the two reads and closes at the ask that
  ends the first look, or at the publication ask on a clean landing. The task still closes at a structured approval
  before any commit, so `DEV-RULES.ARC` § Task interlock is not amended.
- **One case keeps today's stop.** When verification itself changed tracked files, that commit needs its approval before
  the reads can see a head. How often that happens is not measured; if it proves common, verification's cleanup moves
  into the last implementation task so that verification only reads.
- Release notes and completion content are composed before publication, so on a clean landing nothing is authored after
  review.

**The Errand.** `run-errand` keeps only what differs for an Errand: it has no criteria, and its gate is the change gate.
A full Errand's push moves behind its review. The code pass reads the Errand's local head, and the policy target already
names a head with no pull request. Admission still asks the host whether a pull request exists and accepts none
(`resolveLocalPolicyTarget`), so an unreachable host blocks a local review, as now. The push and the pull request come
at publication, after the look's ask. Today `run-errand` § Ship — full protection pushes the branch before it resolves
review. A checkpoint pushed when a session leaves an Errand early stays under the push interlock.

#### D2.2 — The reads

The launch (D1.2) is followed by two reads of the same head, the criteria read and the code pass, with one ask and one
fix round between them. Real rework that would waste the code pass is uncommon, so they are not run in series.

**The criteria read runs by default and is not an offer.** It stays its own lens and does not fold into the code pass.
Across many work units it has nearly always found a gap, mostly of the kind "met, but not under this condition or on
this arm". It does not run where a project turns it off (Prerequisites) or where no fresh reader can run; the author's
criteria walk is then the only verification, and the ask says so.

**Where the code pass cannot run before publication.**

| Case                                    | What happens                                                                    |
| --------------------------------------- | ------------------------------------------------------------------------------- |
| Code review is off                      | No code pass, and the ask says review is off                                    |
| Only hosted sources                     | The code pass runs on the pull request after publication, with its own ask      |
| A routed review that cannot run at all  | Never skipped by the session: its exit is an accepted stop at zero passes       |

- A hosted source needs a pull request (`sourceDiagnostic` returns `source-awaits-change-request` without one). The
  criteria read still runs locally first, so a project with only hosted sources has two asks where a local source has
  one.
- **A hosted reader is given the pull request and nothing else**: its diff, and its description, whose reviewer notes
  carry the decisions (D2.4). It is given no design, and that look's ask says so.
- A review cannot run at all on a partial Errand with only hosted sources, or where no local reviewer can run.

**A review under way when the source list is emptied holds.** Closure reads the looks recorded at the head and not the
list as it stands (D1.7). A look that is pending, or whose findings have no performed response, keeps an Errand's
publication, its merge and a partial Errand's push closed, as it keeps a work unit's. It ends by finishing, by a cancel
before a result was recorded (D2.8), or by an accepted stop, and after that nothing more is owed, review being off. An
Errand's status therefore tells a look open at the exact head from review merely owed, and its route stops on the first;
`run-errand` completes the lane on a `no-op` resolution today.

#### D2.3 — The author's check and the criteria walk

**The author check's findings take no approval round.** With the verification task open until the ask, the author check
is the session's own review of unfinished work and takes the in-scope path of `DEV-RULES.ARC` § Review finding mutation
guard. Two shipped passages change: the guard names the author check among the formal passes that need complete-set
approval, and `verify-work-unit` has its approved fixes land before verification's evidence is gathered. A finding the
session would not fix goes to the ask.

**The criteria walk stays, slimmer.** It is a mark and one evidence pointer per criterion, made before the reads, and an
unmet criterion still stops there. Its prose report goes: the ask after the reads shows the marks beside what the reads
found. It rests on those two jobs, the marks and the early stop; what the walk alone catches is not measured.

#### D2.4 — A design reaches its reviewers through the brief

No copy of the spec is committed by default. The CLI gives both fresh reads the stored design, both halves of a layered
design included, so the head does not move between review and merge on a clean landing. For people, the pull request's
reviewer notes carry the decisions, as `pull-request-format` already rules when no design is in the diff.

`storage.track_design_docs` changes its shipped default from `specs` to `none`. `specs` stays as an opt-in, and its
removal commit needs no read and no new proof when it touches nothing else, since the export path is never reviewed
(D1.8). Today a local pass reviews a detached worktree with no projection of the design, and `exportWorkUnitSpec` writes
the copy at attest and after a performed response and writes nothing for a layered design.

#### D2.5 — One ask per look, and the review terms shown once

Each look that leaves something to decide ends in one ask. It carries:

- the look's dispositions, with the two reads' counts shown apart (D2.7);
- what follows the fixes: the read each fix gets, the next look, and at the last allowed pass the choice at the ceiling;
- where it offers an accepted stop, the base that stop takes (D1.5) and what the fixes would otherwise trigger (D1.11);
- each local review cancelled before a result (D2.8), and what was fixed under the advance word (D2.6).

After it, a stop is raised again only when a fix lands outside the findings' scope, grows past what was approved, or a
new finding appears.

**Large sets are shown grouped**, by chunk for a chunked change and otherwise by fix area. One disposition can be
changed without proposing the set again, and the bound set stays whole.

**Each finding is shown by its stable identity**, or by a label the result maps back to it, and a reference to an
earlier look's finding names that look (inbound entry `86f00399`). Today `reportEntries` in `disposition-report.ts`
numbers each look's findings `F1` to `Fn` by position.

**The review terms are shown once.** They come from project policy and are shown at a gate that already exists before
review: the last task approval for a work unit, the change gate for an Errand. The Owner is asked again only when review
would leave them.

**What the session recommends, by artifact.** In a plan, a fix is recommended only for a finding that changes the work,
and trivia is cut. In code, minor findings are fixed in the unit: deferring them reads as the change dodging its own
responsibility. This changes what is recommended and never who approves.

#### D2.6 — Fixes

**Every approved fix gets a fresh read of its range by default,** a minor-only fix included. The read is authorized by
the review terms shown once, is bound to the fix's range, and reopens no complete pass. An accepted stop given with the
fix approval declines it (D1.11). The read reports on its range: it does not carry forward or report again findings
outside it, and it records a verdict on each finding it re-examined. Four shipped behaviors change: `review-model` §
Convergence and permission has every fix-check round run only with approval and has minor-only fixes end fix checking;
`review-triage` separates authorizing the next activity from approving dispositions; `incrementalBasis` returns `null`
under `full-final` for a converged, nonbehavioral fix; and `buildIncrementalCorrectionScope` unions inherited findings
with new ones, where `resolveCoverageChain` refuses a scope that omits one. Planning review's rounds are not changed.

**No verification scope is approved per fix.** `arc check` selects what a fix's content needs, and the merge gate runs
once, at the head that is published.

**Fixes may be approved in advance, once per unit: the advance word.** Approval before a fix stays the rule, and the
word is off unless the Owner gives it, at the gate where the review terms are shown.

- It covers fixes that agree with the reviewer's grade and stay inside the design.
- A decline, a deferral, a regrade, a new design or growth in scope always reaches the Owner.
- It releases, for those fixes and ahead of the look's ask, what a disposition approval releases there: applying them
  and committing them. A push and any hosted settlement wait for the ask.
- It is offered only where `arc.commitInterlock` already releases at an approval. Where the commit stop is `manual`,
  each commit keeps its own stop.
- It is recorded with the ask that gave it, per unit, and is never inherited. No record kind and no setting is added for
  it.
- The recurrence stop (D2.7) and the scope-growth stop apply to fixes made under it.

Three shipped passages change with it: `DEV-RULES.ARC` § Review finding mutation guard, which requires the complete
disposition set before any fix; § Review-Increment Invariant, which makes the complete-set approval the commit gate for
a finding-driven fix; and `review-triage`, where no path may apply an individual fix early. The new arm in the guard
names what authorizes it and is written once: the Owner's word for the unit now, and a level's grant when
`autonomy-levels` defines one.

**A look that leaves nothing to decide does not stop.** Before publication, where every finding of a look was fixed
under the advance word and the lane's bar is met, that look has no ask: the fixes get their reads, and the publication
ask lists what was fixed. A pass that found a critical or major finding still stops, as do the kinds the word never
covers and the recurrence stop. After publication the look's ask stays, since it releases the push and any hosted
settlement.

**A fix that grows past what was approved stops.** The choice there is to reject the growth as outside the change, defer
it to a work unit, or promote the Errand. It is not a line-count threshold.

#### D2.7 — What ends a review lane

**The bar.** A complete pass with no critical or major finding, and clean reads of its fixes.

- **A lane ends by itself when the bar is met,** wherever the ceiling stands, with no ceiling ask. Today the driver
  returns `approval-required / obtain-ceiling-override` at the ceiling even when the last pass met the bar, and
  `projectFixConsequence` returns `decided-at-fixed-head` for a singleton whose approved fixes are all minor.
- **At the last allowed pass,** a pass that found a critical or major finding offers another complete pass or an
  accepted stop in its own ask.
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
read's findings make no lane progress, and each fix they draw gets its read like any fix. So a clean code pass beside a
major criteria gap, fixed and read clean, meets the bar.

**One counter is shown:** complete passes against the ceiling. Fix reads are listed under their pass, uncounted and
uncapped, and bounded by the recurrence stop.

**The recurrence stop.** One cause drawing a finding in three consecutive looks stops, whatever was approved in between.
A cause's looks are counted across approved fixes: only the Owner's explicit decision on the cause restarts the count,
and approving a repair does not. `review-model` § Trend restarts it at each Owner decision today, which let one cause
draw findings in six consecutive looks. For a code review the cause is the `cause` key that findings sharing one carry
in the approved disposition record (shipped at `096b01f456`), and the CLI counts it; a planning review records no key,
and the session counts. At the stop the session recommends cutting over-specified text back to what the code does, or
putting the underlying design question to the Owner, and not another repair.

#### D2.8 — A local review cancelled before a result was recorded

It blocks neither another source nor an accepted stop. An attested `failed` run still blocks, as now.

- Its record says the dispatch was cancelled before a result was recorded, and claims nothing about whether an evaluator
  ran: the session launches the evaluator between prepare and attest, so the CLI cannot know.
- A cancel is told from a failed run by its own record. Both write the same one today (`terminal-failure` with
  `consumedPass: false`), and the policy driver blocks on it before it reaches the stop check, so only a new head clears
  it.
- Its approval is not spent. It stays good for one replacement that keeps every term a pending retry must keep
  (`conditional-retry-contract.ts` compares the source, vehicle, scope, coverage, correction scope and rubric, and the
  request's actors, policy binding and attestation mechanism). Changing any of them is a new ask.
- On the native store the ended outcome is how an execution ends: it prunes the in-flight record and releases a shared
  source. A cancel keeps that ended record and adds its mark.
- The mark is on both store arms, and the policy driver reads it from the stored attempt for every vehicle. An Errand's
  request supplies its own attempts today (`bindReviewPolicyEvidence` returns the supplied attempt), so a mark on the
  stored one would not reach it.
- A hosted request refused because a local review holds the lane names that operation and how it ends.
- The look's ask names each cancel.

#### D2.9 — The publication ask and the landing asks

On a clean landing the criteria marks and both reads' results arrive in the publication ask. With findings they arrive
with the dispositions.

**The disclosure line.** A work unit's publication ask and an Errand's landing ask, its merge ask or a partial Errand's
push ask, show the disclosure line of the change's last local review, with the head it reviewed. Each ask reads the line
itself, from the receipt of the last local look in the change's head-bound review progress, since no command result
carries it to those stops. It is shown and stored nowhere.

| What the ask found                                         | What it shows                         |
| ---------------------------------------------------------- | ------------------------------------- |
| A last local look, with a disclosure on its receipt        | The line, and the head it reviewed    |
| A last local look whose receipt predates the disclosure    | "disclosure not recorded"             |
| A history it read, holding no local look                   | "no local review"                     |
| A history it could not read                                | That the history could not be read    |

The read rests on the head-bound progress and on none of five paths that fail at those stops today. Commands that derive
their target from the checkout refuse a checkout holding a staged spec copy (`deriveFromCheckout`). `arc review
pre-publication` answers an unchanged ready Candidate from a saved boundary without composing
(`readAdvancedPrePublicationReentry`). `readLaneProgressAcrossLineage` returns only the current head's attempts. With
state off the branch, `inheritedCandidateOwner` drops a superseded Candidate's attempts whose outcome is `findings`,
`partial` or `ambiguous-delivery`. And a clone with no repository identity record reads empty progress
(`readRepositoryIdentity`), so an Errand resumed on another machine would read as having no local review; that case is
the fourth row.

#### D2.10 — Reopening

A reopened singleton with no task resumes at the reads of the first workflow. Review progress is bound to heads, so
nothing is reset: an unchanged head keeps its reads and its accepted stop, and a moved head follows D1.3. Reopening
withdrew the pull request from review, so putting it back before people is a publication and is asked like any other; no
stop is added. Reopened with a task, the unit goes through execution and verification as now, and then the same
sequence.

Today a no-task reopen returns to `prepare-work-unit` in a Candidate-bearing state and resets the integration boundary
to `candidate-review-pending` (`reopen-store.ts`). Both change for a singleton.

#### D2.11 — Merge and after

**Alignment checks and completion notes run only when the landing differs from its plan:** when the criteria walk
recorded a deviation, a supersession or a deferral, or a fix made after publication changed a shipped outcome or added a
deferral. Otherwise the archive is composed from the criteria marks and the pull request's description. Release notes
are unchanged. Code requires the section today (`readiness-artifact-facts.ts` reports `missing-completion-notes`), and
that fact changes with the text.

**A fix made after publication** to a finding from a hosted reviewer, where it changes a shipped outcome or adds a
deferral, refreshes the release notes and the pull request's description with it, and counts as a deviation.

**The archive's place.** Under `archive.cadence: with-integration`, the default, the unit is archived before the merge
and the checkpoint requires it, with no stop between the two. Under `manual` the archive follows the merge on its own
invocation. Both stand, and `lifecycle-incomplete` keeps its meaning under each. With state off the branch, archiving
writes to the store and does not move the head; D1.20 covers the other case.

#### D2.12 — One dispatch, carried by the CLI

**Every review result names its continuation: a command line with its input.** The workflows carry no dispatch tables.
This covers the ordinary next actions, which name only an action today; the checkpoint's and the merge's remedies
already carry a continuation.

**One vocabulary for the head-bound vehicles.** Four site commands answer in four vocabularies today: `arc review
resolve` for an Errand, `arc review pre-publication` for a singleton, the boundary's next action, and `arc review status
--target` for a stack member. Their differences sort into facts about the vehicle, which the CLI carries, and real
policy differences, which stay. An Errand and a singleton share one vocabulary; a stack member keeps its own until the
rebuild.

**What moves into the CLI.**

- One verb opens the change request, from a title file and a body file. Today a result answers `create-change-request`
  and no verb performs it.
- The launch sizes its own target, and no command is needed before it to learn the target. The same sizing is available
  before the author's check, which reads the whole target first today.
- The launch makes the checks that `arc attest` makes for a singleton today: a pending capture, no merge gate at the
  head, and an unmet or changed criterion.
- One operation reference carries a fix round through fixing, verifying, recording and re-entering, and the caller
  supplies judgments only.
- A concluded hosted pass on an older head stays readable, and its findings are disposed against its own target.
- The checkpoint runs the reconcile it plans and shows the host's review. Its result states the review facts that prose
  remembers today: closure, the comparison's verdict and any held pass. Its host reads come in `host-policy-evidence`'s
  shape once that ships, shared with status and under one wait policy.
- A status that says review is owed states the obligation level.
- The merge calls closeout, and the archive under `with-integration`.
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

**A size bound.** The commit check `lint:arc:read-budget` holds each file to 39,000 bytes, or to its recorded size where
it is already over. Each of the two workflows in D2.1 lands under 39,000 bytes. `integrate-work-unit` (51,601 bytes
recorded), `run-errand` (44,860) and `adversarial-review` (49,041, changed by D3.1) land no larger than recorded.
Raising a record needs the Owner's yes.

#### D2.13 — Reading a planning review's counts

Three changes to text, in `review-model` § Successor passes and beside it. `planning-review`'s rounds and approvals do
not change.

- **A cut-back cuts specification text, never capability.** Where the recurrence stop or the disposition rule recommends
  cutting back in place of another pass, it means removing over-specified text. Reworking a design is not narrowing it.
  Dropping behavior the unit's purpose names is a separate scope decision for the Owner, put as one, and naming where
  the behavior goes.
- **The bar does not scale with an artifact's size.** A planning stage closes when the design holds, and not only when a
  complete pass comes back clean.
- **A series of counts is read by origin** before it is read as defects that come from the change itself. Each look's
  material findings are sorted into four kinds: a wrong decision or missing case in text an earlier look also read; a
  defect in new design written since the last look; a defect in a local correction written since; and detail the next
  stage pins. The first kind staying high says the design is unsettled. The second, where its fixes are new design
  again, is the existing signal of sustained non-convergence, and its offer to return to shaping is made. Where a look's
  findings are mostly the third or fourth kind, the recommendation is to consolidate the text, never to shrink scope.

A draft is held to its decisions: evidence and history go in the unit's notes, and detail in the spec.

#### D2.14 — Measures

Each landing reports, from its command results: Owner asks by kind, machine wait apart from attended time, commands and
repeats, output size, head changes after review, and complete against partial passes. Where a landing's results already
know a merge approval asked again or an overlapping reconcile, they report it, so the count is copied and not
reconstructed. These feed the reopen conditions in Non-Goals.

### Part 3 — Planning pass records

Chunk 3. A planning review's looks, and the criteria read's, are recorded so that a session can take a review's history
from its records. The activities are the six the record kind has today: `draft-readiness`, `spec-finalization`,
`task-generation`, `design-amendment`, `verification` and `criteria`. Planning review's rounds and approvals do not
change.

#### D3.1 — One record per look

Each look, a complete pass or a fix-check round, is one `review/adversarial-pass` record, written by `arc review
adversarial record` in one call at that look's disposition approval. A round's record names the pass whose fixes it
checks.

- The kind stays create-only (`lib/store/registry.ts`). A record holds only what is known when it is written (D3.3).
- Recording still creates no lane progress, no review-gate operation and no receipt, as now.

Today one record is written per pass, and `adversarial-review` § Pass record attaches every round's set to the record of
the pass whose fixes it checks. A create-only record written at the pass's approval cannot take a later round, so stored
passes hold rounds inconsistently, as prose in the `report` string, and `planning-review` keeps the rest in the unit's
notes.

#### D3.2 — What identifies a look

A look is identified by its activity, its loop, and its place in the loop: a pass by its number, and a round by the pass
it checks and its own number.

- **The caller states the identity and the CLI checks it** against the stored records. A loop's first look is pass 1. A
  pass's number is one more than the loop's last pass. A round's number is one more than the last round of its pass. A
  new loop's number is one more than the last loop's, and it opens only once that loop has its close record (D3.3).
  Anything else is refused with what the records hold.
- **The stored key is that identity,** so the store's create-only write is what makes a repeated call safe. Where a
  record with the identity exists and its content equals the request, the command returns that record. Where the content
  differs, it refuses and names the stored record.
- **The cap belongs to the loop.** A record states its loop's cap, and a later record of the same loop that states
  another cap needs the over-cap approval, as now.

Today the request's `pass: { number, cap }` is the caller's count within its loop and is not checked; the stored key
counts every pass of the activity (`nextPassNumber`); and nothing in the request or the record names the loop. One
record was written as pass 2 of 2 where pass 1 of a fresh loop was meant, and a create-only record cannot be corrected.
A repeated call after a lost reply creates a second record under the next number.

Records of the earlier format are outside the new reader, as the version boundary has it. A planning loop under way when
this lands records its remaining looks as a new loop, and that loop's first record names the earlier looks in its
report.

#### D3.3 — What a look's record holds, and the loop's close

**A look's record** holds what its disposition approval knows:

- the versions of the design parts reviewed, and the name, content hash and role of each kept look file;
- the rubric, the loop's cap, the approval and any over-cap approval;
- the complete source-verified finding set: for each finding its account, its action, its origin (the original artifact,
  a previous pass's fix, a fix-check repair, or another change approved between reviews), and for a fix made in place
  its fold tag (`local correction` or `new design`);
- the author's grounding corrections made before the approval;
- what the approval decided comes next: a fix check, a successor pass, or neither.

These are typed fields. The `report` string keeps the evaluator's prose and nothing a reader has to parse.

**Two facts are read from the next record and stored nowhere else.** That a look's approved fixes were performed shows
in the next look's reviewed versions, and that an approval for a next look was used shows in that look's record
existing.

**The loop's close is its own record,** one per loop, written when the loop ends. It is a third content shape of the
same kind, keyed by its loop. It holds what is known only after the last look:

- the stop reason: `converged`, `cap-exhausted`, `suspended`, `re-entered` or `owner-accepted`;
- that the last look's approved fixes were performed, with the design parts' versions after them;
- an approval for a next look that was left unused or withdrawn;
- grounding corrections made after the last look's record.

Today `stopReason` is a nullable field on every pass's record, written at that pass's approval. A loop that ends
Owner-accepted after its last record exists has no place to say so.

#### D3.4 — The head and the design parts come from the launch

A `verification` or `criteria` record takes its head, its design parts and the criteria digests from the launch that
bound them (D1.2). The other activities take the stored version of every design part when they record, both halves of a
layered design included.

Today `recordApprovedAdversarialPass` reads the checkout's `HEAD` when it records, so a commit made between the read and
the approval is recorded as the head read. `readArtifactVersions` requires one `work-item/spec` record, which a layered
design lacks.

#### D3.5 — Reading and rendering

**A reader lists a work unit's looks by activity and loop, and shows one record.** A resuming session takes its review
history from it. Nothing lists or shows a stored pass today: the only listing reader is `nextPassNumber`, which assigns
keys.

**A render verb takes typed finding judgments and returns the report and the evidence texts.** It shares code review's
report composition and none of its records. `renderDispositionReport` requires a code-review disposition set and its
producer findings today (`DispositionReportInput`), so the text composition is separated from that input and both
callers use it.

`adversarial-review` § Pass record and `planning-review`'s notes rule change with this part: the unit's notes keep the
kept look files and nothing a record holds.

### Delivery boundary

What `delivery-rebuild-continuity` starts from when it moves the stack onto this model.

- **Review is not specific to a stack.** A stack member is reviewed under the same rules as any change: a fresh read
  bound to its head, one ask per look, and the rule for a moved head. Until the rebuild, a moved member keeps its
  applicability stop and records its selection through `arc candidate applicability resolve`.
- **The rebuild inherits the rule and not a reading of the stack.** A hosted read's three conditions (D1.6) apply to
  whichever base the member's request was admitted against, and admission accepts the configured base or the member's
  own (`resolveHostedProgressContext`). A stop keeps the merge base its ask observed (D1.5). Which base a member is
  admitted on, when a landing moves or retargets it, and how often the two stops fall on a stack and what they cost
  there are the rebuild's. The shipped `teardown-member` retargets an open terminal request to the protected base and
  then deletes the member branch, as `deliver-stack` describes it.
- **The stack keeps the Candidate record until then,** and the record is deleted in the rebuild, behind the same version
  boundary this unit uses. What the rebuild must replace is narrow: an identity threaded through publication and the
  terminal claim, the recognized head, and the acknowledgement a member's review fix appends. Whether a member's fix
  propagation needs more has not been read (`review-fix-continuation.ts`, `suffix-rematerialization.ts`).
- **Two models coexist between the two landings.** Code both vehicles share, the driver and the asks, branches on the
  vehicle binding. A stack member's review held open on an additional pass is the rebuild's to design; D1.12 covers an
  Errand and a singleton.
- **A design reaches a stack member's reviewers through the brief** (D2.4), with no review copy on any member.

## Alternatives & Rationale

### The shape of the unit

- **One work unit with a delivery plan for the whole of review and landing.** Turned down: no single review can hold the
  change. Three parts that land independently were cut out as their own units (the guidance cut, local review by
  default, and the frontline lane's removal), and the throughline is the contract they share.
- **Cutting the model from the sequence.** Turned down. Both rewrite the same four workflows, so two units would edit
  them one after the other, and a model-only unit needs interim sequence text that the next unit deletes. The measured
  surface (Boundary and build shape) is larger than first forecast, and the answer to that is a fourth review chunk and
  not a second unit.
- **Cutting the pass records out.** They are the one clean cut available. Kept, since they are a small phase with no
  coupling cost, and a separate unit costs its own planning and landing.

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
- **This unit designing its own crossing for stored records.** Turned down: two boundary designs for one store.
- **Deleting stored review records at archive.** Turned down: it needs new delete paths and reverses a store rule, and
  the records block nothing. Only the in-flight state in the Git common directory blocked another unit.
- **A stored work-item record for a partial Errand.** Turned down: it reverses the rule that a partial Errand has none,
  for a side effect. Its review's records are the checkout marker's.
- **Shipping `branch.protection: full` as the default.** Turned down as a route to reviewing every Errand: it is a
  decision about protection modes, and it would leave `partial` unreviewed.
- **An exact-head ask before every partial push.** Turned down: it adds a stop no partial Errand has today. The push
  interlock already decides who approves a push.

### The rule for a moved head

- **The merge base of the reviewed head and the current base** (`comparisonBase` today). Turned down: where base absorbs
  part of the change and then reverts it, that base moves past the loss and the review reads as covering it.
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
- **No coverage for any hosted receipt.** Turned down: it ends review for a project with only hosted sources, and a
  second read by the same provider has the same window.
- **Saying what a hosted read covered where base moved under it.** Turned down for refusing it. ARC cannot see which
  diff a provider read, so wherever an observation differs the design reads again.
- **The host's timeline events for a rewound or retargeted base.** Not taken: they would close only the histories that
  fall inside the pass, and the fourth limit's other histories would remain.
- **A push conditioned on the observed tip.** Not taken: it needs `--force-with-lease`, which the release wrapper
  refuses by design. The window is stated as a residual race.

### The accepted stop and the lane

- **No zero-pass stop at a `required` obligation.** Turned down: it leaves "make a reviewer available" as the only exit,
  and the session may never skip a review by itself. The stop is the Owner accepting a risk for one head.
- **The author re-marking every criterion under a stop given with fixes.** Turned down: the stop accepts those fixes
  unread, and marks made with no read behind them would claim more than was checked.
- **One combined count for both reads.** Turned down: nearly every landing would miss the bar on its first look, since
  the criteria read nearly always finds a gap.
- **A threshold under `incremental` routing.** Not added: the ask shows the count and the session recommends.
- **A line-count threshold for a fix that grows.** Turned down for the three choices at the stop; size is not what makes
  growth a decision.
- **Leaving a cancelled review's approval spent.** Turned down, with the workaround it forces: moving to a new head to
  change source or take a stop.

### The sequence

- **The verification report as a stop.** Turned down by the stop test: it is not a decision unless a criterion is unmet
  or findings need disposing, and those stop anyway.
- **The two reads in series.** Turned down: real rework that would waste the code pass is uncommon, and series costs a
  second ask on every landing.
- **The criteria read folded into the code pass, or offered and not run by default.** Turned down: it has nearly always
  found a gap of a kind the code pass does not look for, and an offer was a stop that carried no decision.
- **A committed copy of the spec for reviewers.** Turned down as the default: its removal is the only commit after
  review on a clean landing, and it moves the head. No code reads the copy.
- **Approval by exception as a way to remove asks.** The replay (Evidence) shows it removes none, since every look held
  a deferral. The advance word is therefore opt-in and only starts fixes sooner.
- **Keeping a stop where every finding was fixed under the advance word,** so each look's fixes are seen as they land.
  Turned down by the stop test: that ask would change nothing the Owner approved. The publication ask lists them.
- **No second publication ask on a reopen,** with the pull request going back to ready under the look's ask. Turned
  down: putting a withdrawn change back before people is a publication.
- **A per-model setting for how much text a workflow carries.** Turned down: a model's own judgment of whether it needs
  detail is unreliable. One text, with case detail arriving from the CLI.
- **A per-stop skip setting.** Not added here: which stops a level releases is `autonomy-levels`' design, and this unit
  shapes each stop so a level can release a kind.

### Pass records

- **One record per pass, with later rounds in the unit's notes.** Turned down: a resuming session cannot take its
  history from the records.
- **Delaying a pass's record to the launch of its successor.** Turned down: the last pass is never written.
- **A loop's stop reason in the unit's notes.** Turned down for the close record: the stop reason is the fact a reader
  of the records most needs, and notes are not read by the CLI.
- **A request identity separate from the look's identity.** Turned down for keying the record by the look: the store's
  create-only write then serves a repeated call with no second mechanism.

## Cross-cutting Considerations

### Authority and trust

- **No decision moves away from the Owner.** The advance word, the one ask per look and a lane that ends by itself
  change how the Owner's authority over findings and review depth is exercised. Each is the Owner's standing word or a
  rule the Owner set, and none lets the session decline, defer or regrade a finding.
- **One decision moves from the agent to the CLI:** whether a review carries to a moved head, and what is read when it
  does not. Today the agent selects among targeted verification, focused supplementation and complete review, and the
  Owner confirms.
- **The session attests nothing about its own work.** It never types a head (D1.2). It never says which criteria a fix
  touches (D1.13). A cancel's record claims nothing about whether an evaluator ran (D2.8). A stop is the Owner's word
  recorded by a typed command (D1.11). The disclosure line is read from a receipt (D2.9).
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
| A hosted completion refused as a starting point (D1.6)       | The fresh read that follows it                           |
| No stop offered at a head that does not merge cleanly (D1.5) | The base reconcile                                       |
| Closure open on a pending look or a held pass (D1.7, D1.12)  | Finish the look, cancel it, or an accepted stop          |
| A partial Errand's push refused because base moved (D1.16)   | Rebase, then the comparison                              |
| A look's identity refused (D3.2)                             | The stored records' state, which the refusal names       |

### Performance

- The new readers read each exact-head fact once per command (D1.18), checked by a counting test.
- The merge gate runs once, at the published head, and no gate is forced per fix (D2.6).
- The reads run locally before publication, so a clean landing waits on no hosted reviewer.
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

- **The vehicle matrix.** A singleton, a full Errand and a partial Errand, each with a local source, with hosted sources
  only, with code review off, and with no reader able to run.
- **A stack member does not change.** Its tests pass unmodified, its applicability stop and `arc candidate applicability
  resolve` included.
- **Both store arms.** State kept on the branch gets the archive case of D1.20.
- **Pass records.** A repeated call, a wrong place in a loop, a round naming its pass, a loop's close, and a layered
  design.
- **Time limits of the suites this unit rewrites.** Where the build rewrites or adds a review or candidate suite, it
  re-derives that suite's time limits with `test-suite-contention-hardening`'s derivation tool and rule, and leaves no
  case near its limit. If that unit has not landed by then, the build states the limits it set and why (inbound entry
  `83f64a26`).

### Rollout and compatibility

- **Order.** This unit lands after `frontline-lane-removal`. Chunk 1A's Git comparison may be built ahead of it
  (Boundary and build shape).
- **Stored records.** Each changed kind's format is raised behind the version boundary, with no migration reader and no
  alias. A unit in the middle of its code review when this lands redoes that review (D1.17); a planning loop under way
  records its remaining looks as a new loop (D3.2).
- **Two models until the stack is rebuilt** (Delivery boundary).
- **A changed default.** `storage.track_design_docs` ships as `none`. A project that set `specs` keeps it. This
  repository sets `specs` explicitly today and changes to `none` in this unit's change.
- **Both copies of shipped text.** Workflows, methods and rules change in the package source and reach this repository's
  copy by the sync.
- **The rule files.** `DEV-RULES.ARC` and `DEV-RULES.PROJECT` have an owner outside this unit while their rewrite is in
  flight; this unit's edits to them are made through that owner and land with this unit.
- **Interim hand rules retire.** Seven rules the Owner set while this design was pending are replaced by it: composing
  an accepted stop by hand; the ceiling choice in a pass's own ask; the applicability choice in a findings ask; the
  recurrence count across approved fixes; the disposition rule for a plan; not cancelling a prepared local review; and
  no forced merge gate per fix. At landing the session proposes removing each from working memory.

### Shipped text that changes

| Text                                                           | What changes                                              | Decision          |
| -------------------------------------------------------------- | --------------------------------------------------------- | ----------------- |
| `verify-work-unit`, `prepare-work-unit`, `integrate-work-unit` | Two workflows split at publication                        | D2.1              |
| `run-errand`                                                   | Review before the push, under both protection modes       | D1.16, D2.1       |
| `DEV-RULES.ARC` § Review finding mutation guard                | The author check's path; the advance word's arm           | D2.3, D2.6        |
| `DEV-RULES.ARC` § Review-Increment Invariant                   | The advance word's commit; a hand merge read before push  | D1.14, D2.6       |
| `DEV-RULES.PROJECT` § Hosted CI before verification attests    | The hand dispatch goes                                    | D1.2              |
| `code-review`                                                  | The findings round's ask; the dispatch instruction        | D1.2, D2.5        |
| `review-model`                                                 | Fix reads, the lane's end, the recurrence count, counts   | D2.6, D2.7, D2.13 |
| `review-triage`                                                | One ask; the advance word                                 | D2.5, D2.6        |
| `verification-review`, `validate-criteria`                     | The criteria read by default; the digest computed         | D1.2, D2.2        |
| `adversarial-review` § Pass record, `planning-review`          | One record per look; what the notes keep                  | D3.1, D3.5        |
| `strategy-integration`                                         | The throughline, the rule for a moved head and its limits | below             |
| `arc-config.yml`                                               | `storage.track_design_docs`                               | D2.4              |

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
  findings; what an accepted stop survives and covers, zero passes included; a partial Errand's push landing under the
  push interlock; the rule for a moved head with its limits; and this unit's use of the version boundary.
- **The throughline's shipped home is `strategy-integration`,** where integration doctrine already lives. The ADR is
  this repository's internal rationale and is not installed, so the shipped text stands alone.
- **An amendment to ADR-029** (the division among CLI, agent and human). Its third item keeps finding-driven fixes and
  pass-ceiling overrides with the human. Three decisions change how that authority is exercised without moving it: the
  advance word, the author check's path, and a lane that ends by itself. The amendment also records the hand-resolved
  merge's terms. Its second item gives the agent the bounded applicability judgment; at a moved head the new ADR
  displaces it for an Errand and a singleton, and the amendment notes the displacement. The item still governs a stack
  member until the rebuild.
- **An amendment to ADR-034.** Its 2026-09-10 amendment has the disposition approval authorize a verification scope per
  fix, bound by a lineage attestation. No scope is approved per fix and the attestation goes with the Candidate for an
  Errand and a singleton; the amendment notes that the new ADR displaces it there.
- **Covered as they stand.** ADR-029's first item already assigns the stop test, the step test and one dispatch carried
  by the CLI. ADR-042's sixth item already has a partial Errand's review records owned by the checkout marker. ADR-036
  already has a pass record carry each finding's origin.

- **No ADR, tactical.** Two workflows split at publication; the slimmer criteria walk; the design reaching reviewers
  through the brief and the `storage.track_design_docs` default; alignment checks and completion notes only on a
  deviation; one counter shown; counting a cause's looks across approved fixes; the one text; one planning record per
  look, its identity and the loop's close; a cancelled review blocking nothing and keeping its approval; where the code
  pass runs with only hosted sources; the pull request's run as the hosted witness; the archive's place under each
  cadence and with state on the branch; what the disposition set holds with no verification scope; the launch's record;
  and the owner index ending at teardown.
- **No ADR, meets no criterion.** The scope, the aim, the vocabulary, no new configuration axis, publication staying a
  stop, the composition with autonomy levels, the boundary decisions, and the non-goals.
- **Decided in another unit, which carries the disposition.** The review posture and local review by default; and the
  version boundary for stored review state.

### User-facing impact

- **The Owner** sees fewer asks, each carrying more: the table under The throughline. Each result gives a short reading
  first.
- **A project with only hosted sources** has two asks where a project with a local source has one, and its reviewer is
  given the pull request only (D2.2).
- **A project that lands by rebase, or relies on a local merge driver,** is told the third limit.
- **A project that kept a committed copy of its specs** keeps it by setting `storage.track_design_docs: specs`.

## Success Criteria

Each is checked at the unit's completion, by the test or the run it names.

**The Owner's decisions**

1. A clean singleton landing with a local review source, where verification changed no tracked file, reaches its merge
   with two Owner decisions, publication and merge. Checked on an end-to-end run and on this repository's first landings
   under the design.
2. A clean partial Errand lands with no ask beyond its project's push interlock: none under `on-workflow`, and the push
   word under `manual`.
3. A look with findings ends in one ask. After it, no further ask is raised through the fixes' reads unless a fix lands
   outside the findings' scope, grows past what was approved, or a new finding appears.
4. A lane whose last allowed pass met the bar ends with no ceiling ask.
5. With hosted sources only, a singleton landing on which neither read finds anything asks twice, publication and merge.
   Each read that leaves something to decide adds one ask of its own: the criteria read's before publication, and the
   code pass's after it.

**The model**

6. A singleton's or an Errand's landing creates and reads no Candidate record, and `arc attest` is not part of it.
7. Every row of D1.10 passes as a test.
8. Nobody is asked whether a review still covers a moved head on a singleton or an Errand: `arc candidate applicability
   resolve` refuses those vehicles and serves a stack member.
9. An accepted stop given with fixes holds through those fixes and through a base move that would land the same content,
   on a singleton, a full Errand and a partial Errand; it ends on any other commit; and no result or report renders it
   as a clean review.
10. An Errand whose first source cannot run can be given an accepted stop at zero passes, and the session cannot skip
    that review any other way.
11. An additional complete pass that the Owner chose survives a fix commit and a new session, and publication and merge
    refuse past it until that pass concludes or a stop naming it is given.
12. A commit made on a partial Errand after its read does not land with the reviewed commit.
13. With state off the branch and `storage.track_design_docs: none`, the head a singleton's reads covered is the head
    that merges on a clean landing.
14. A local review cancelled before a result blocks neither another source nor an accepted stop at that head; an
    attested `failed` run still blocks.
15. A review under way when the source list is emptied keeps an Errand's publication, merge and partial push closed
    until it finishes, is cancelled, or is stopped.
16. At teardown or an Errand's close, the unit's in-flight review state and its hosted-request owner entries are gone
    from the Git common directory, and a landed unit's leftover state does not stop another unit's integration.
17. A stack member's tests pass unmodified.

**The CLI and the text**

18. Every review result on a singleton's or an Errand's path names its continuation as a command line with its input,
    and the two workflows carry no dispatch table.
19. One verb opens the change request; the checkpoint runs the reconcile it plans; the merge calls closeout.
20. The publication ask and each Errand landing ask show the disclosure line in each of its four renderings.
21. One cause drawing findings in three consecutive looks stops, with approved fixes in between.
22. Each of the two workflows is under 39,000 bytes, and `integrate-work-unit`, `run-errand` and `adversarial-review`
    are no larger than their recorded sizes.
23. The counting test passes on every vehicle: one common-directory resolution and one read of each exact-head fact per
    command.
24. Each landing reports the measures of D2.14 from its command results.

**Pass records**

25. Recording a look is one call. Its calls and time are measured against appending the same entry to a file, and
    reported.
26. A repeated call returns the stored record; a look stated at the wrong place in its loop is refused; a fresh loop's
    first look is pass 1 of that loop.
27. A new session lists a loop's looks, rounds and close from the records and needs no notes to say where the review
    stands.
28. A layered design's looks record every part.

**The records of the design**

29. The throughline is in `strategy-integration` and stands without the ADR. The new ADR and the two amendments are
    delivered with the change.
30. Each shipped text in Cross-cutting Considerations says what this design says, in both copies.

## Open Questions

No design question is open. What remains is implementation detail, and two measurements that belong to the build:

- **Names.** The commands for the launch, the accepted stop, the change request, and the pass records' reader and render
  verb; the two workflows' file names; and the field names of each changed record.
- **How many Candidate-naming tests change.** The measured surface cannot tell a line that changes from one that stays
  for a stack member. It is counted as chunk 1B is built.
- **How often verification changes tracked files** (D2.1). It is counted on this unit's first landings. If it proves
  common, moving verification's cleanup into the last implementation task is a later change with its own decision.

## Amendments

None.

---
