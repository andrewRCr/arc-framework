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
  read from that review's receipt. Until then the landing asks render "disclosure not recorded" (D2.9).
- **A setting that turns the independent criteria read off** (`review-activity-contracts`). Until then no such setting
  exists, and the read runs wherever a fresh reader can run.
- **A host-read shape for required checks and host policy** (`host-policy-evidence`). Until then the checkpoint keeps
  its present host reads.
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
- **Stack mechanics.** A stack member keeps today's Candidate machinery until `delivery-rebuild-continuity` rebuilds the
  stack on this model (Delivery boundary). The size bound on a work unit is `decomposition-doctrine`'s.
- **How slimmer workflow text is authored, and the CLI-wide output contract.** This spec states what the review
  commands' results must carry.
- **A new configuration axis.** How much review a change gets already follows its risk routing (`classify-review-risk`,
  `review.standard_max_passes`), and project routing may only raise it (`applyProjectPromotion`).
- **Removing the frontline lane and its stored shapes.** That is `frontline-lane-removal`'s, behind its version
  boundary.
- **A merge approval that carries to a later head.** An approval binds the head and the target ref, and disjoint base
  movement needs no reconcile commit, so the carry would help only where a base update makes a new head. Its witness
  does not exist: an accepted contribution proof (`proveGitDeliveryContribution`) shows the change's own diff is
  unchanged and not that only a clean base move happened. A session commit resolved to base's side reports
  `mechanical-reapply`, and two clean base merges can report `contribution-diverged`. It would also amend
  `DEV-RULES.ARC` § Review-Increment Invariant. Until it returns, a merge approval already given is asked again after a
  base update that makes a new head. Reopen when a project's host requires a current base, or when such repeated
  approvals recur; the project's integration timings count them per landing from this unit's landing on.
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

**No verification record is added.** At the checkpoint the CLI reads what already exists at the head:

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

Each row is a Git history built in a scratch repository, with its required outcome under D1.3 to D1.6. Each becomes a
test. "Read `X`" names what the fresh read is given. `required`, `gate` and `correction` are files in the histories.

**Local reads**

These are the histories built to test earlier wordings of the rule, with those its reviews added. Their scripts are
named in `notes-review-orchestration-right-sizing.md`.

| History                                                                           | Outcome                         |
| --------------------------------------------------------------------------------- | ------------------------------- |
| Base held content at the last read and later removes it                           | Carries (first limit)           |
| A read concluded between an earlier loss and the last fix                         | Read of the last fix only       |
| Base takes a commit of the change and removes its path, with no read between      | Read of the loss                |
| Base fast-forwards to a mid-branch commit that deleted a file the head restores   | Read                            |
| Git merges two edits wrongly but cleanly (five histories)                         | Carries (second limit)          |
| A hand-resolved conflict is read clean, then compared again                       | Carries on the second look      |
| An accepted fix restores a path to its first-base value                           | Carries on the second look      |
| The local base branch lags the remote                                             | Decided on the observed tip     |
| Base moves during a read and deletes a path                                       | Read of the deletion            |
| A rebased change with nothing else changed                                        | Carries                         |
| A history unchanged since its read                                                | Carries                         |
| The same history with one fix added                                               | Read `A fix`                    |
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
| A refused completion with an earlier read standing                                | Read from that read             |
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

#### D1.11 — The Owner-accepted stop

An accepted stop is the Owner's standing decision that a unit's review ends short of the lane's bar. It is recorded as
accepted risk and never reads as a clean result.

**What it survives.** The fixes approved in the ask it was given with, and a base move after which the head would still
land what the stop accepted. The session reports the movement at the merge ask and never asks again, revokes the stop or
routes another metered pass on movement alone.

**What ends it.** A commit the ask did not cover, or a difference in the comparison, a base merge resolved by hand
included. The session then reports and asks once. A comparison that could not run is a retry.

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
Its record holds the pair (D1.5), the fixes it was given with, and the head and pass count it was given at. The pass
count is provenance of the judgment and not authority over a later head. Today the stop is dropped when a Candidate
advances, so the fix it authorized destroys it, and an Errand's stop is per head and cannot be given in the ask that
approves a fix. Both go.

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
defensible resolution, differing in something a user, a test or another unit would see. That rule is shipped
(`DEV-RULES.ARC` § Review-Increment Invariant; `integrate-work-unit` Step 10). The session names each alternative it set
aside and why it is strictly worse; where it cannot, that is the design question.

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

**The disposition set holds no verification scope for an Errand or a singleton.** `proposedVerification` is required
today, and `createFixAuthorization` copies it into the approval. It stays required for a stack member. A reader tells
the two apart by the record's vehicle binding and never by a missing field. The readers that branch on the scope for a
head-bound vehicle change with it: the response's comparison of performed against proposed scope (`respond-command.ts`),
`projectFixConsequence`, and `incrementalBasis`, which reads a `full` scope as a behavioral fix.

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
it moves the head (`runArchive` takes its store path only where `stateOffBranch` holds).

- That commit changes only the work unit's own records, which `classifyPathTreatment` classes as never reviewed when
  told the owning work unit. The comparison carries it under D1.8.
- The gates and the host's checks run at the new head, and the merge approval is asked at that head, in the order the
  workflow already has: archive, push, checkpoint, merge.
- This unit's record changes are format raises of the same kinds on both store arms. How an on-branch store refuses
  another format is the version boundary's design.

Planning pass records need state off the branch, as now (Part 3).
