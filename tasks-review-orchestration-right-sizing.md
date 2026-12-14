# Task List: Review Orchestration Right-Sizing

- **Design:** `spec-review-orchestration-right-sizing.md`

---

## **Phase 1:** The comparison and its starting points

_Purpose:_ Build the Git layer that decides whether a review carries to a moved head, and the pairs each kind of look
leaves behind, as functions over histories with every acceptance row as a test. It touches no file the frontline
lane's removal changes, so it is built first and does not wait for that removal. It proves the decisions and the
remedy each refusal carries; the commands that act on them are Tasks 2.2 and 2.5 (review entry, hosted settlement)
and 3.1 and 3.2 (the merge, accepted-stop routing).

_Mode:_ `layer` — closes on a settled comparison layer that decides every acceptance history as the design requires.

_Exit criterion:_ Every row of the design's acceptance tables (local reads, accepted stops, hosted reads) passes as a
test over a history built in a scratch repository, each row owned by one subtask, and the replacement-ref check
refuses a clone holding one and passes once it is removed.

### `[ ]` **1.1 The comparison and the local-read histories — D1.3, D1.9, D1.10**

- _Goal:_ Given a starting point (a diff base and a head), an observed remote base tip and the current head, the CLI
  returns exactly one verdict — carries, a difference to read, a conflicted re-application with its paths, reconcile
  first, or could not run — derived fresh each time, with no verdict persisted and no new pair made.

- _Approach:_ First confirm local history is complete (`readHistoryCompleteness` in
  `src/lib/git/history-completeness.ts`) and that the current head has one merge base with the tip
  (`resolveSoleMergeBase` in `src/lib/git/base-overlap.ts`, keeping its four outcomes), since a clean composition
  certifies no merge base by itself. Then two compositions over the same observed tip: the starting point's change
  re-applied with its recorded diff base exactly as stored (`git merge-tree --write-tree --merge-base <diff base>
  <tip> <head>`) and the current head merged into the tip (`git merge-tree --write-tree <tip> <current head>`). Equal
  clean trees carry. Compose on `readMergeTreeComposition` (`src/lib/git/merge-tree.ts`) in a new module of its own.

- _Shape:_ A verdict that calls for a read carries both tree IDs in order (re-applied, then would-land), each
  conflicted path apart from them even where the trees are equal, and the starting point's head and the current head
  as commit context. Tasks 1.2, 2.3, 3.1 and 5.3 consume it.

- _Note:_ Where a row's history is underdetermined, fix its commits, refs and pinned pair as its test is written.
  The histories run during planning are described in `notes-review-orchestration-right-sizing.md` § Spec stage.

    - `[ ]` **1.1.a The five verdicts**
        - Build `test-first` (one behavior at a time):
            - clean and equal carries, and nothing is persisted
            - clean and different is a difference to read
            - a conflicting re-application is a read with each conflicted path named, even where the two trees agree
            - a current head that does not merge cleanly into the tip is reconcile-first, with no comparison
            - could not run, for unverified endpoints, a missing or ambiguous merge base, a Git failure, and a Git
              without `merge-tree --write-tree`: a retry or the named repair, and the normal path reachable after it
            - incomplete local history, as in a shallow clone, is could not run with fetching or deepening as the
              remedy, never an unrelated history
            - a transient failure of the merge-tree capability probe (`merge-tree-capability.ts`) reports a retry,
              not an unsupported Git
            - where the reviewed commits are confirmed lost, the look no longer describes the head; a retryable
              failure leaves the starting point in place
            - the same verdict at a moved and an unmoved head; who moved the head never enters

    - `[ ]` **1.1.b The replacement-ref check**
        - The check reads the command's own environment, since ARC strips `GIT_REPLACE_REF_BASE` from the Git
          processes it starts (`environmentForGitCwd` in `src/lib/git/process-executor.ts`), and lists
          `refs/replace/` through Git, so packed refs count.
        - Build `test-first` (one behavior at a time):
            - a clone holding any ref under `refs/replace/`, loose or packed, is refused, with removing it as the
              remedy
            - a set `GIT_REPLACE_REF_BASE` in the command's environment is refused, with unsetting it as the remedy
            - a failed listing is could not run, never a pass
            - the comparison runs once the ref is removed or the variable unset
        - The check is a function the review and landing commands call at entry; Tasks 2.2 and 3.1 wire it there and
          test both refusals and the recovery through command entry.

    - `[ ]` **1.1.c The local-read verdicts**
        - Each row of the local-read acceptance table is owned here for its verdict, with the pair given explicitly
          as the test's input. A row whose outcome names a read asserts here only that a read is owed; Task 1.2.a
          asserts what it is given, and Task 1.3.a owns the lagging-branch and base-moves-during-read rows.
        - Build `test-first` (one behavior at a time):
            - the first-limit rows carry: a read concluded after base took a change's commit that base then
              reverts; and the three fix-with-other-edits rows (adds a file base holds, deletes a file base also
              deleted, removes a reviewed file base also added), with base then undoing its side
            - the second-limit rows carry: a line the review deleted moved elsewhere by base, a `merge=union` path, a
              configured merge driver, base absorbing a reviewed edit on the same path
            - the third-limit row carries: a merge driver configured only locally
            - the remaining verdict rows: a rebased change, an unchanged history, and a squash, rename, duplicated or
              adopted commits and an equivalent rebuilt base carry; a head that no longer merges cleanly is
              reconcile-first; a head with two merge bases could not run (the replacement-ref row is Task 1.1.b's)
            - a head that only passed the comparison never becomes a starting point: base adopts a reviewed edit and
              reverts it, each hop carries and the whole calls for a read

### `[ ]` **1.2 What a fresh read is given — D1.8**

- _Goal:_ A read the comparison calls for is given exactly the difference between the two would-land trees, with the
  commits since the last starting point as context and every conflicted path named, and a difference made only of
  never-reviewed paths carries.

    - `[ ]` **1.2.a The read's input**
        - Build `test-first` (one behavior at a time):
            - each row of the local-read and accepted-stop tables whose outcome names a read is given exactly the
              content its outcome names
            - reviewed content that base has removed, and unread content that would now land, both show in the
              difference
            - with base unmoved since the last starting point, a fix that adds a file base had already added before
              the last read, and changes a second file, is given only the second file (the first limit)
            - a conflicted path with no hunk in the difference is still part of what the read covers
            - the input is a difference between two trees, with no path list and no path bound
            - a local complete pass is given the whole change and, where there is one, that difference

    - `[ ]` **1.2.b Never-reviewed paths carry**
        - Read `classifyPathTreatment` (`src/lib/evidence-applicability/path-treatment.ts`) with a
          `PathTreatmentContext` naming the owning design unit and its projected paths, as
          `workUnitPathTreatmentContext` (`src/lib/base-drift/current-adapters.ts`) supplies it for status. List both
          sides of a move (`--no-renames`, as `proveGitDeliveryContribution` lists them).
        - Build `test-first` (one behavior at a time):
            - a difference whose every path is exempt carries: the regenerated roadmap, and the committed spec copy
              where a project tracks one
            - one reviewable path among exempt ones makes the whole difference a read
            - a rename from a reviewable path to an exempt one makes the difference a read
            - a failed or malformed path listing is unavailable evidence, never a carry
            - a conflict's paths are never filtered
            - without the context a projected record's path reads `reviewable`; the roadmap is exempt either way

### `[ ]` **1.3 The starting points a local read and an accepted stop leave — D1.4, D1.5, D1.10**

- _Goal:_ Each concluded local read and each accepted stop yields one pair whose diff base is the head's merge base
  with the observed remote tip, so the comparison from the latest pair decides the lagging-branch, hand-resolved and
  accepted-stop histories as required.

    - `[ ]` **1.3.a A concluded local read's pair**
        - The pair is derived from the facts captured at the read's admission, and is credited only when an eligible
          code read concludes having been given the input Task 1.2 defines.
        - Build `test-first` (one behavior at a time):
            - the head is the head the read was admitted on, and the diff base its merge base with the remote tip the
              admitting command observed, never the local base branch
            - the local base branch lagging the remote is decided on the observed tip
            - a hand-resolved conflict read clean carries on the second look
            - an accepted fix restoring a path to its first-base value carries on the second look
            - base moving during a read and deleting a path is read as the deletion afterwards
            - a criteria read, a bounded reread at a fixed head included, never becomes the code lane's pair

    - `[ ]` **1.3.b An accepted stop's pair**
        - Build `test-first` (one behavior at a time):
            - the head is the one accepted and the diff base its merge base with the tip observed by the command that
              composes the ask; no read lends its base
            - given with fixes, only `newTarget.headSha` is taken from the performed response, and the diff base stays
              the ask's, never the fix authorization's (`consumeFixAuthorization`)
            - a stop is offered only at a head with one merge base that merges cleanly into the observed tip
            - every row of the accepted-stop acceptance table, its outcome as the design states it
            - a stop whose head is confirmed unrecoverable ends as a look whose reviewed commits are lost does: the
              ask offers a new look or a new stop; a retryable failure leaves the stop standing

### `[ ]` **1.4 A hosted read's four conditions and its histories — D1.6, D1.9, D1.10**

- _Goal:_ Given a hosted request's observations and its completion's, the CLI decides not admitted, a refused
  completion, or a starting point by the four conditions, and credits the fourth-limit histories as required
  outcomes.

    - `[ ]` **1.4.a The four conditions over two observations**
        - The caller supplies the earlier standing read explicitly, or none, and the completion is bound to the
          request's exact head and admitted base. The history-completeness check of Task 1.1 precedes every
          graph-based verdict.
        - Build `test-first` (one behavior at a time):
            - the head's merge base with the base's remote tip is the same commit at request and completion
            - the completion's tip is the request's or descends from it
            - the pull request still targets the admitted base at completion
            - where an earlier pair stands, base's move since it changed nothing it covered, at request and at
              completion: its change re-applied onto the tip then observed, with that pair's own head on both sides,
              gives the same tree as merging its head, both cleanly
            - the fourth condition exempts the never-reviewed paths of Task 1.2.b, listed as that task lists them,
              the roadmap included, and never a conflict's paths
            - the pair, where all four hold, is the request's merge base and the head the request named

    - `[ ]` **1.4.b The three stops and their remedies**
        - Build `test-first` (one behavior at a time):
            - not admitted, with no pass spent and nothing recorded, where an observation cannot be made, the head has
              no single merge base with the tip, or the fourth condition fails
            - each not-admitted remedy: a retry; a base merge for two merge bases (`ambiguous-merge-base`); confirming
              the branch's base for none (`base-unrelated`, `checkpointUnrelatedBaseRemedy`); for the fourth
              condition, a local read or an accepted stop
            - a refused completion only for an observed difference: a changed merge base, none or several included,
              a tip that does not descend from the request's, or another pull-request base; or the fourth condition
              failing at completion
            - a completion whose observation failed refuses nothing: the same request stays open, counts no pass,
              and a retry can settle it
            - an accepted stop that has since ended is no earlier pair; a read standing before it still is, and where
              none does the owed complete pass is admitted as a first pass is

    - `[ ]` **1.4.c The hosted-read histories**
        - Build `test-first` (one behavior at a time):
            - every row of the hosted-read acceptance table, its outcome as the design states it
            - the fourth-limit rows assert the read is credited, so a change that closes the limit shows as a
              changed row
            - the four stack-member rows run with the admitted base as a parameter
            - a plain forward base edit to a line an earlier read covered, while a later head restored it, refuses
              the completion and does not admit the next request; its exits are a local read or an accepted stop

## **Phase 2:** The launch and head-bound review records

_Purpose:_ Bind review to the head through the launch, and take every look's diff base from the observed remote tip.
This phase opens the work that edits review-gate policy and runtime files the frontline lane's removal also edits, so
it starts from a base holding that removal and the launch kind's registration.

_Mode:_ `slice` through Phase 3 — closes on the shipped sequence still running end to end with review bound to heads
and the moved-head rule in force.

### `[ ]` **2.1 Start from the landed removal and the registered launch kind**

- _Goal:_ Phases 2 to 7 are built on a base holding the frontline lane's removal and the launch kind's registration,
  and every task in them names the code it will change as that code stands after the removal.

- _Context:_ `frontline-lane-removal` rewrites files these phases change, among them
  `src/scripts/review-gate/runtime/conditional-retry-contract.ts`, `outcome/set-rules.ts`, the lane policy config
  (`resolveConfiguredLanePolicy`) and the pre-publication request. The launch kind's name and path are the ones its
  registration chose.

    - `[ ]` **2.1.a Merge `main` holding both**
        - Merge `main` once it holds `frontline-lane-removal` and the launch kind's registration, never by rebase.
        - Run `arc check new-head --from <pre-merge head>` on the merged head.

    - `[ ]` **2.1.b Re-ground the remaining phases**
        - Run the `task-audit` method at full depth over each of Phases 2 to 7 against the merged code, and fold the
          corrections into their tasks.
        - Route a correction that changes the design through `amend-design`.

### `[ ]` **2.2 Admission from the observed remote tip, confirmation by the head — D1.4**

- _Goal:_ A local look's target takes its diff base from the remote base tip the admitting command observed, and
  confirming a read checks only the head's commit and tree, so a base move during a read never voids it.

- Build `test-first` (one behavior at a time):
    - admission takes the diff base as the head's merge base with the observed remote tip (`deriveFromCheckout`), and
      `assertLocalReviewTargetBase` no longer requires the local base branch
      (`src/scripts/review-gate/hosts/local/repository-target.ts`)
    - `confirmLocalReviewTarget` compares `headSha` and `headTree` alone, and a base move during the read leaves it
      confirmed
    - a head that moved during the read is a stale target, as now, and the read runs again
    - the review commands refuse a clone holding a replacement ref, and run once it is removed (Task 1.1.b)
    - the local base branch lagging the remote is decided on the observed tip through admission

### `[ ]` **2.3 The launch record — D1.1, D1.2, D1.16**

- _Goal:_ One create-only launch record binds the head, the design parts, the task list's version and each success
  criterion's identity and mark, and names every look it admits and every read it skips with the reason, so nothing
  afterwards reads `HEAD` and a resuming session tells an owed read from a skipped one.

- _Note:_ The record holds a binding and no result. It is the one record kind the design adds, owned as the vehicle's
  other review records are, one per launch.

    - `[ ]` **2.3.a A singleton's binding**
        - Build `test-first` (one behavior at a time):
            - `ReviewEvidenceBindingSchema` (`src/lib/store/kinds/review/evidence/schema.ts`) gains a binding of the
              design unit and the head beside `candidate`, `errand`, `delivery-member` and `candidate-member`
            - a reader tells the vehicles apart by the binding and never by a missing field
            - an Errand's launch binds the head alone, and a stack member's records are unchanged

    - `[ ]` **2.3.b The launch binds the head and the criteria**
        - Build `test-first` (one behavior at a time):
            - the sizing that precedes the criteria walk names the head, and the launch takes it from the last such
              result, never from the session
            - the launch refuses where the checkout's head moved since that sizing, with re-marking as the remedy
            - it binds the design parts it hands out, both halves of a layered design included, and the task list's
              version
            - each criterion's identity is its locus, heading path and ordinal, and the SHA-256 of its text without
              the bullet and checkbox, computed here
            - marks re-made at a new head with unchanged text leave a new launch

    - `[ ]` **2.3.c Admitted and skipped reads**
        - Build `test-first` (one behavior at a time):
            - each admitted look is named by the request ID computed before admission, with the base tip observed for
              it
            - each skipped read is recorded with its reason, the reads off or no reader able to run
            - the launch runs on every path, and where no read can run it records the binding and reports none ran
            - an Errand on which no read runs records no launch
            - every later read, a fix's read and a hosted pass included, is launched the same way and holds the marks
              as they stand; a bounded criteria read's launch names the criteria pass whose fixes it reads
            - a request the launch names that has no attempt was never admitted: the next command admits it under that
              launch, and closure does not wait on it

### `[ ]` **2.4 Criteria pass records bound to their launch — D1.2, D1.16**

- _Goal:_ A criteria read's pass record takes its head, design parts, task-list version and criteria identities from
  the launch that bound them, names that launch, and is written at the first ask after the read returns, so an edit or
  commit after the read is never recorded as read.

- Build `test-first` (one behavior at a time):
    - `recordApprovedAdversarialPass` (`src/scripts/review-gate/runtime/adversarial-record-command.ts`) takes the
      head from the launch and no longer reads `HEAD`
    - a new artifacts shape in `review/adversarial-pass` holds each design part, a PRD and RFC pair included, told
      from today's single-spec `TaskArtifactsSchema` shape by content
    - the record names its launch, and two criteria launches at one head stay apart
    - it is written at the look's dispositions ask, a clean criteria read sharing that ask with the code pass's
      findings, or where nothing is left to decide at the publication ask
    - a read that returned and is unrecorded is unfinished: a session resuming before the ask runs it again, and a
      commit before its ask does not retire it
    - a stack member's criteria read records as today

### `[ ]` **2.5 Hosted request and completion observations — D1.6, D1.16**

- _Goal:_ A hosted request is admitted only on fresh observations that meet the four conditions, its completion is a
  starting point only when observed again after the receipt and still meeting them, and a replayed request on a
  singleton or an Errand is matched by the request ID its launch names.

    - `[ ]` **2.5.a The request's observation**
        - Build `test-first` (one behavior at a time):
            - the hosted admission's `reviewTarget` takes its diff base from the observed remote tip of the base the
              request is admitted on (`resolveHostedProgressContext` in `src/handlers/review.ts`,
              `deriveLocalReviewTarget`)
            - the request's observation is recorded with its launch
            - a request failing the fourth condition is not admitted, spends no pass, and names its exits
            - a hosted request refused because a local review holds the lane names that operation and how it ends

    - `[ ]` **2.5.b The completion's observation**
        - Build `test-first` (one behavior at a time):
            - the completion's observations are made after the receipt is observed, not by the head check that runs
              before polling (`observeHostedReview` in `src/scripts/review-gate/hosted/await.ts`)
            - they are sealed with the result as an optional member of `HostedSealedResultSchema`, and a replay uses
              the sealed facts (`readHostedAwaitReplay`)
            - a refused completion is a completed look: it keeps its findings for disposal, consumes exactly one pass
              (`consumedPass` in `recordHostedAwaitAttempt`), and makes no new pair; the earlier pair and any held
              pass still stand
            - a completion not observed keeps its request, and a retry requests nothing and takes what it finds then

    - `[ ]` **2.5.c The owner index keys on the launch's request ID**
        - Build `test-first` (one behavior at a time):
            - on a singleton and an Errand, `hosted-request-owner-index.ts` keys entries on the request ID the launch
              names, which holds the logical pass
            - a redo at the same head and terms after an ended request is admitted fresh, and a retry of the original
              still replays it (`readDurableHostedRequestReplay`)
            - a request from an older build has no launch and replays as a new request

### `[ ]` **2.6 What witnesses verification at a head — D1.2**

- _Goal:_ The checkpoint and publication read verification from what already exists at the head — the merge gate's
  evidence for the head's tree, the pull request's own checks for the head, and the closed verification task — and
  refuse rather than cite an earlier run or treat an empty check rollup as none required.

    - `[ ]` **2.6.a The merge gate's evidence for the head's tree**
        - Build `test-first` (one behavior at a time):
            - the checkpoint and publication request the merge gate at the head, which reuses a pass for identical
              content (`checkContentKey`) or runs
            - a result counts only where the tree it names is the head's tree; otherwise both refuse, with committing
              or cleaning the checkout and running the gate again as the remedy, and pass after it

    - `[ ]` **2.6.b The host's checks at the published head**
        - Build `test-first` (one behavior at a time):
            - where the required-check rollup names checks, the checkpoint reads them
            - where it is empty, the checkpoint reads the pull request's own run for the head
            - where it is empty and no run exists, one more read under the wait policy, then the ask says the head's
              checks have not reported, never that none are required
            - a run dispatched with a diagnostic input never counts
            - a clean base move keeps the earlier run, as `testMergeLagsOnlyTheBase` admits today
        - Settle which run the checkpoint accepts as the host's witness, the event, the pull request and the head it
          observes, and record it in the task's outcome.
        - Where `host-policy-evidence` has landed first, take the rollup and host-policy reads in its shape.

## **Phase 3:** Closure, the accepted stop and the held pass

_Purpose:_ Put the comparison and closure in front of every act that publishes or lands, and give the Owner's two
standing decisions, an accepted stop and another complete pass, records that bind through movement.

_Exit criterion:_ On this phase's build, a singleton and a full Errand each run the shipped sequence end to end; an
accepted stop given with fixes holds through those fixes and a clean base move and ends on a difference; and an
additional complete pass survives a fix commit and a new session.

### `[ ]` **3.1 Comparison and closure before publication and the merge — D1.3, D1.7**

- _Goal:_ Just before publication, at its ask and when it runs, and before the merge, at the checkpoint and in the
  merge command, the CLI computes the comparison against the tip observed then and reads closure by one rule, so no
  act publishes or lands with a look unfinished or a difference unread.

    - `[ ]` **3.1.a Closure by one rule**
        - Build `test-first` (one behavior at a time):
            - each look a launch names has its findings disposed and their approved responses performed, whether or
              not it counts as coverage, criteria reads and refused hosted completions included
            - each approved code fix has its read, or the comparison carries it, or a stop declines it
            - each approved criteria fix has the criteria reader's read where one can run, whatever the comparison
              finds, or a stop declines it
            - a code fix approved before code review was turned off owes no code read, and the ask says so
            - no look is pending at any head, and no additional-pass decision is unconsumed
            - a pending look whose head the change moved off is retired by the CLI and named in the next ask, and its
              read is owed again where the comparison calls for one
            - a retained earlier attempt does not settle a lane by itself (`projectHostedReservationDischarge`)
            - closure at an act is what is owed before that act: a code pass on the pull request is owed at the merge
              and not at publication

    - `[ ]` **3.1.b The comparison at publication and the merge**
        - The comparison replaces the review proof (`projectGitReviewContributionApplicability`) and base overlap at
          an unchanged head (`analyzeBaseOverlap` in `src/lib/git/base-overlap.ts`) on the singleton and Errand
          paths.
        - Build `test-first` (one behavior at a time):
            - with no starting point the comparison returns none; where nothing is owed before the act, the act
              proceeds and its ask says what is owed, and where a read is owed, closure is open on it
            - base moving ends a carry at an unmoved head, after a merge approval too, and the command stops with the
              read as its continuation
            - base's move alone does not undo a merge approval, which binds the head, the target, the merge method
              and its policy fingerprint, and is asked again where one of those changes
            - base removing reviewed content after the merge was planned, at an unmoved head, is read at the merge

    - `[ ]` **3.1.c One order for both terminal paths**
        - Build `test-first` (one behavior at a time):
            - the work unit's checkpoint (`src/scripts/integration/checkpoint.ts`) and the Errand's merge
              (`errand-merge.ts`) run a blocked plan, then the reconcile, then the comparison for a direct merge
            - `mergeIntegration` and `mergeErrand` plan and compare again before they merge
            - the landing commands refuse a clone holding a replacement ref, and run once it is removed
        - What plans a base reconcile (`composeCheckpointMovementPlan`) does not change.

### `[ ]` **3.2 The Owner-accepted stop — D1.5, D1.11**

- _Goal:_ The Owner's accepted stop is one typed command and one record on every head-bound vehicle; it holds through
  the fixes it was given with and any movement that leaves what would land unchanged, ends on a difference, and reads
  as accepted risk, never as a clean result.

    - `[ ]` **3.2.a The command and its record**
        - Build `test-first` (one behavior at a time):
            - a new choice in `review/decision` holds the pair, the fixes it was given with, the head and pass count
              it was given at, what it covers, and the Owner's reason as given
            - it needs no open pull request, and is offered only at a head with one merge base that merges cleanly
              into the observed tip
            - it can be given in the ask that approves fixes, on an Errand too
            - it can be given at zero passes at any obligation level, `required` included; an Errand whose first
              source cannot run can take it, and no other route skips that review (`resolveReviewPolicy`)

    - `[ ]` **3.2.b What it survives and what ends it**
        - Build `test-first` (one behavior at a time):
            - it holds through its approved fixes and through a base move after which the head still lands what it
              accepted; the Candidate's advance no longer drops it (`consumeOwnerAcceptedTerminus`)
            - it holds through an edit and its revert that leave what would land unchanged
            - a difference ends it, a hand-resolved base merge included, and the session asks once
            - at an unmoved head the same comparison decides, replacing the Errand's hold on `arc base drift`'s
              `movement: disjoint`
            - where no concluded read stands before it, its end owes a complete pass and not a read of the difference
            - a comparison that could not run is a retry
            - a finding that arrives later from an opted-in hosted reviewer does not end it and comes as its own
              dispositions ask

    - `[ ]` **3.2.c What it covers**
        - Build `test-first` (one behavior at a time):
            - fixes given with it get no fresh read, and the criteria unconfirmed for them are accepted in the same
              record; no criterion is re-marked and the gates still run
            - fixes approved before or with it are still performed unless the Owner withdraws them in its ask
            - no result or report renders it as a clean review

### `[ ]` **3.3 An additional complete pass held by the change — D1.12**

- _Goal:_ The Owner's choice of another complete pass is stored at the ask that takes it and held by the change across
  heads, so publication and the merge refuse past it until a complete pass concludes at the head then current or a
  stop names it.

- Build `test-first` (one behavior at a time):
    - a new choice in `review/decision` held by the change survives a fix commit and a new session
    - closure reads it at publication and the merge; where the pass can run only on the pull request, the merge
      refuses and publication does not
    - a head moving while the pass runs makes its read stale and the pass runs again
    - a refused hosted completion does not conclude it, and cancelling a dispatch of it does not release it
    - a stop given in an ask that names it ends the hold
    - it can be recorded after the lane has closed
    - under `incremental` routing a proved chain cannot close the lane past it; this replaces `reaches`
      (`native-extra-pass-reach.ts`) and `invalidAdditionalPassReason` (`review-additional-pass.ts`) on those paths

### `[ ]` **3.4 Criteria marks across a fix, a moved head and an amended design — D1.2, D1.13**

- _Goal:_ The author re-marks every criterion, each a mark and one evidence pointer, exactly where the design calls for
  it, each re-marking witnessed by a new launch, and an amended design part at a fixed head voids exactly the marks
  and criteria-read results that read its old text.

    - `[ ]` **3.4.a Re-marking at a moved head**
        - Build `test-first` (one behavior at a time):
            - the comparison carries and no fix's read runs: the marks carry, and the gates run at the new head
            - a read of the difference runs, local or hosted: every criterion is re-marked at the new head
            - no read runs, the reads off or none able to run: every criterion is re-marked
            - the head moved between the marks and the first look: every criterion is re-marked
            - an accepted stop given with fixes: none is re-marked, and the ask says so
            - the launch witnessing a re-marking checks the marks and requests no gate run

    - `[ ]` **3.4.b An amended design part at a fixed head**
        - Build `test-first` (one behavior at a time):
            - the marks and criteria-read results of each criterion new, changed, moved to another locus or
              superseded are voided, a superseded criterion with unchanged text included
            - a criteria read bounded to them runs at the same head under a new launch; where none can run, the
              author's marks are the only check, and the ask says so
            - the code pass stands, and the ask that follows the bounded read says it was given the earlier text

### `[ ]` **3.5 A hand-resolved base merge read before its push — D1.14**

- _Goal:_ A base conflict resolved by hand is committed, compared and read with its conflicted paths named before it
  is pushed, and its resolution and the alternatives set aside are disclosed at the stop that follows.

    - `[ ]` **3.5.a A local read accepts a head ahead of the remote**
        - Build `test-first` (one behavior at a time):
            - `resolveReviewStatus` (`src/scripts/review-gate/status.ts`) accepts a head ahead of the observed
              remote one for a local read
            - an awaiting-merge Errand's `matchingOrdinaryErrand` no longer requires the recorded pull-request head
            - `resolveLocalPolicyTarget` (`runtime/local-correction-context.ts`) admits a head ahead of the open pull
              request's without a push remedy (`classifyCandidates`)
            - a host action still requires the exact remote head
            - where the comparison is clean and equal, no read is owed before the push

    - `[ ]` **3.5.b The Errand's conflict continuation**
        - `run-errand` stops on a conflict before it has a merged head; add the continuation there so an Errand's
          resolution reaches the Owner before its commit and is read before its push.
        - Build `test-first` (one behavior at a time):
            - an Errand's conflict yields a continuation that resumes at the resolution's commit after the Owner's
              answer
            - where no local source can run, the merged head is pushed under the push interlock and gets a complete
              hosted pass where its request is admitted, or else the disclosure ask offers an accepted stop

### `[ ]` **3.6 The head-bound model on the shipped sequence** — validate exit criterion at segment scope

- _Goal:_ The exit criterion is shown on this phase's build by scripted end-to-end runs, so chunk 1A could land ahead
  on its own evidence if the unit is later split.

- Run a singleton and a full Errand through the shipped sequence end to end on this build, with an accepted stop
  given with a fix followed by a clean base move and then a base move that removes accepted content, and an
  additional complete pass carried across a fix commit and a new session.

- Request `arc check segment` and record its result.

## **Phase 4:** The Candidate leaves the singleton and Errand paths

_Purpose:_ Remove the Candidate record, its stored selections and its proof from the singleton and Errand paths,
make older records history, and end in-flight review state with its unit, leaving a stack member as it is.

_Mode:_ `layer` — closes on the head-bound model as the only model a singleton or an Errand uses, with a stack member
unchanged.

_Exit criterion:_ A singleton's and an Errand's landing create and read no Candidate record and `arc attest` is not
part of either; a stack member's tests pass unmodified; the counting test passes on every vehicle; and teardown or an
Errand's close clears the unit's in-flight review state.

### `[ ]` **4.1 Stored selections, Candidate refusals and the Candidate proof leave both paths — D1.15**

- _Goal:_ A singleton's and an Errand's paths record no applicability selection, raise no refusal that exists only for
  the Candidate, run no `arc attest` or Candidate pre-publication composition, and use the comparison where the
  Candidate proof was, while a stack member keeps every one of them.

- _Rationale:_ Each behavior removed here takes the tests asserting it in the same commit, rewritten against the
  head-bound records or deleted with it, so the commit gate passes at every step.

    - `[ ]` **4.1.a Inventory the Candidate-naming tests**
        - Classify each test file naming Candidate state as a singleton or Errand path, a stack member, or the
          record's own modules, and count the files that change; that count is the build's answer to the design's
          open question.
        - Only the first class changes.

    - `[ ]` **4.1.b The applicability selections**
        - Build `test-first` (one behavior at a time):
            - `arc candidate applicability resolve` refuses a singleton and an Errand at the request and the vehicle,
              and serves a stack member's selection
            - `resolveReviewApplicability`, `resolveReviewApplicabilityBatch` and `resolveCandidateApplicability` no
              longer record `covered`, `review-required`, `targeted-check` or `changed` for those vehicles
            - nobody is asked whether a review covers a moved head on a singleton or an Errand

    - `[ ]` **4.1.c The checkpoint's refusals**
        - Build `test-first` (one behavior at a time):
            - `candidate-missing`, `candidate-record-moved`, `candidate-publication-stale` and
              `candidate-publication-boundary-staged` go with the record for those vehicles
            - `candidate-unexplained-delta` becomes the comparison, and `candidate-convergence-pending` the fix's
              read and its checks
            - the Errand merge's `bounded-review-residual` becomes the comparison, with no judgment asked
            - `hosted-reservation-pending` and `lifecycle-incomplete` stay, and the merge-time arms are unchanged

    - `[ ]` **4.1.d A singleton's commands**
        - Build `test-first` (one behavior at a time):
            - a singleton's landing creates and reads no Candidate record: no `candidateId`, subject snapshot or
              digest, no `runAttest` (`src/lib/work-unit/verbs/attest.ts`) and no `refreshCandidateAuthorization`
            - `arc review pre-publication`'s Candidate composition and publish-ready mark do not apply to a singleton
            - a unit with a private delivery plan keeps both until the rebuild

    - `[ ]` **4.1.e The Errand's carry and the Candidate proof**
        - Build `test-first` (one behavior at a time):
            - `readCarriedErrandReview` (`src/scripts/review-gate/status-errand.ts`) proves by the comparison, and its
              refusal becomes a read of the difference in place of a whole new look
            - a carried result, bound to its own head, serves as the preceding look for the driver and for hosted
              admission
            - singleton and Errand paths no longer call `projectGitCandidateApplicability`
              (`src/lib/work-unit/git-candidate-applicability.ts`); a stack member still does
        - Describe the Errand's carry proof in the outcome apart from the stored selections, since no Errand
          selection writer exists.

### `[ ]` **4.2 Older records read as history — D1.16**

- _Goal:_ On a singleton and an Errand only looks a launch names count, older passes, stops, approvals and
  additional-pass decisions bind nothing, a unit mid-review redoes its review with nothing it was shown dropped
  unseen, and a stack member reads and writes every shape it does today.

    - `[ ]` **4.2.a A look counts only where a launch names it**
        - Build `test-first` (one behavior at a time):
            - an older look is history on those vehicles: no starting point, no part of the bar, not read by closure
            - an older stop and an older additional-pass decision do not bind, and an older approval belongs to its
              older look
            - an approved record written with no Errand (its binding null) needs no repair
            - a redo's passes take logical pass numbers after every stored one, local and hosted, each at retry
              generation zero, and the outcome set's rules hold (`review.outcome.local-generation-gap`)

    - `[ ]` **4.2.b A unit mid-review when this lands**
        - Build `test-first` (one behavior at a time):
            - a pending review is ended in place by the next review command and named in the next ask
            - that ask lists each older look with findings not disposed or an approved fix not made
            - its first ask shows the review terms before any fix read relies on them

    - `[ ]` **4.2.c The changed shapes**
        - Build `test-first` (one behavior at a time):
            - a singleton's integration boundary takes a new version beside its two
            - `proposedVerification` becomes optional; `createFixAuthorization` and the integrity check
              (`validateFixAuthority`) read the scope as written; a stack member's set without one is refused
            - nothing is added to a design unit's or a full Errand's in-flight record: today's sweep
              (`createNativeLocalSourceSweepRecords`) reads a singleton's new in-flight record
            - an older checkout holding only the launch kind's registration stops on a newer build's published
              integration or new decision choices, with updating its CLI as the remedy

    - `[ ]` **4.2.d A stack member across the upgrade**
        - Build `test-first` (one behavior at a time):
            - a stack member in the middle of settling a finding finishes as it would today, its disposition sets
              with a scope included

### `[ ]` **4.3 Readers that read each fact once — D1.17**

- _Goal:_ Every command on every vehicle resolves the Git common directory once and reads each exact-head fact once
  within a lock scope and between fetches, and reads afresh the base tip, the head and the hosted observations the
  design depends on.

    - `[ ]` **4.3.a List the common-directory sites**
        - List from the code, as the removal left it, every site that resolves the Git common directory on the
          review and landing paths, and every review-record listing the model keeps.

    - `[ ]` **4.3.b One read per fact**
        - One publisher per checkout where the command starts, passed down; answers keyed on full object IDs and the
          exact argument list; nothing read before a review lock served under it, and nothing read under it kept
          after.
        - Never served from an earlier command, and read again after the command's own fetch: the remote base tip at
          each comparison, the head when a read is confirmed, and a hosted request's and completion's base tip,
          merge base and pull-request base.
        - Listings written straight to the store are covered by the same rule, not by port invalidation alone.
        - Build `test-first` (one behavior at a time):
            - the counting test over every vehicle: one common-directory resolution per command, one read of each
              exact-head fact within a lock scope and between fetches, and a new read across a lock or a fetch

### `[ ]` **4.4 In-flight review state ends with its unit — D1.18**

- _Goal:_ At `arc teardown` and an Errand's `arc errand close` or `abandon`, the unit's in-flight review state and its
  hosted-request owner entries leave the clone's Git common directory, as do archived owners' ended records, without
  taking another owner's pending look, a live or unreadable owner's records, or a source another live review holds.

- Build `test-first` (one behavior at a time):
    - the terminal act ends its own pending looks first, as a cancel ends a local one, then removes their records
    - an archived owner's ended in-flight records are removed; its pending look is kept, an archived unit awaiting
      its merge included
    - a live owner's and an unreadable owner's records are kept, and a record a pinned source depends on is left to
      the sweep
    - a review source another live owner's unfinished review holds stays (`createNativeLocalSourceSweepRecords`)
    - the hosted-request owner index (`HostedRequestOwnerIndex`) gains a delete, and a request replayed after
      teardown is a new request
    - stored review records stay and archive with the unit
    - a crash before removal, or a teardown in another clone, leaves the state where it was

## **Phase 5:** One ask per look and a lane that ends by itself

_Purpose:_ Give the review lane its new behavior: both reads by default, the read-source rule for every read, one ask
per look carrying everything after the fixes, a fresh read per fix, and a lane that ends on its bar.

_Mode:_ `slice` through Phase 7 — closes on a landing that runs end to end on each vehicle through the two workflows,
with the CLI carrying every step between asks.

### `[ ]` **5.1 The reads and the read-source rule — D2.2**

- _Goal:_ After the launch, the criteria read and the code pass read the same head and share one ask; each later
  read goes to a local source that can run, else a complete hosted pass where the vehicle has a pull request and its
  request is admitted, else only an accepted stop; and a review under way when the source list is emptied holds.

    - `[ ]` **5.1.a Where the code pass runs**
        - Build `test-first` (one behavior at a time):
            - the criteria read runs by default and is not an offer; it is skipped only where the project turns it
              off or no fresh reader can run, and the ask then says the walk was the only verification
            - code review off: no code pass, and the ask says so
            - only hosted sources, a hosted source selected first, or a local source that cannot run beside a hosted
              one: the code pass runs on the pull request after publication with its own ask
            - a routed review that cannot run at all has an accepted stop at zero passes as its only exit
            - a hosted reader is given the pull request alone, and the ask says whether its diff held the design
              copy, read from the diff
            - a chunked pass does not fall to a hosted source by itself
        - Until `review-activity-contracts` ships its setting, the criteria read runs wherever a reader can.

    - `[ ]` **5.1.b Which reader performs each read**
        - Build `test-first` (one behavior at a time):
            - a criteria finding's fix is read by the criteria reader bounded to it, whatever the comparison finds,
              with code review off too
            - a code fix's read and a read of a difference go to a local source that can run, whatever ran the first
              pass
            - otherwise, where the vehicle has a pull request, a complete hosted pass counted against the ceiling
              (`selectDeltaReviewSources`, `hosted-incremental-unsupported`), where its request is admitted
            - otherwise the only exit is an accepted stop

    - `[ ]` **5.1.c A review under way when the source list is emptied**
        - Build `test-first` (one behavior at a time):
            - closure reads the looks recorded at the head and not the list as it stands
            - a pending look, or one whose findings have no performed response, keeps an Errand's publication and
              merge closed as it keeps a design unit's
            - an Errand's status tells a look open at the exact head from review merely owed, and its route stops on
              the first where `run-errand` completed the lane on a `no-op` resolution

### `[ ]` **5.2 One ask per look — D2.5**

- _Goal:_ Each look that leaves something to decide ends in one ask carrying its dispositions, what follows the fixes,
  any stop's base and cost, each cancel and each read's disclosure line, and a later ask arises only on the reasons
  the design names.

    - `[ ]` **5.2.a What the ask carries**
        - Build `test-first` (one behavior at a time):
            - the dispositions, with the two reads' counts shown apart
            - each fix's read, the next look, and at the last allowed pass the choice at the ceiling
            - where it offers an accepted stop, the base that stop takes and what the fixes would otherwise trigger
            - each local review cancelled before a result
            - each read's disclosure line, and any run refused because its evaluator received the author's reasoning,
              to accept or rerun; "disclosure not recorded" until `review-evaluator-isolation` ships the line
            - after an amendment at a fixed head, what the code pass was actually given, never that a hosted reviewer
              received design text

    - `[ ]` **5.2.b Identities and grouping**
        - Build `test-first` (one behavior at a time):
            - each finding is shown by its stable identity or a label the result maps back to it, in place of
              position numbers (`reportEntries` in `src/scripts/review-gate/core/disposition-report.ts`)
            - a reference to an earlier look's finding names that look
            - a large set is grouped by chunk or by fix area and can be answered per group in one reply, and no fix
              starts until every group is answered
            - one disposition can be changed without proposing the set again

    - `[ ]` **5.2.c When an ask is raised again**
        - Build `test-first` (one behavior at a time):
            - a fix lands outside the findings' scope or grows past what was approved
            - a fix's read finds its finding unresolved, and the finding comes back to be disposed again
            - a new finding appears, or hosted delivery is ambiguous during a fix's read
            - the reader a fix's read was approved with can no longer run, and its replacement would be a complete
              hosted pass or a stop
            - nothing else raises one through the fixes' reads

    - `[ ]` **5.2.d The review terms shown once**
        - The terms come from project policy and are shown at the last task approval for a design unit and at the
          change gate for an Errand; the Owner is asked again only when review would leave them.

### `[ ]` **5.3 Fixes and their reads — D2.6**

- _Goal:_ Every approved fix gets the read the comparison calls for under the review terms, with no verification
  scope per fix, a performed fix keeps its approved target's diff base, and a fix that grows stops with the Owner's
  four choices.

    - `[ ]` **5.3.a The fix's read**
        - Build `test-first` (one behavior at a time):
            - the read is the comparison's difference (Task 1.1's contract): with base unmoved since the last
              starting point, the fix's own change less any edit base already holds, and where base moved, the whole
              difference; it is authorized by the review terms with no new approval
            - it reports on what it was given and carries forward no finding outside it
            - a repair that did not hold shows as a new finding citing the original; a hosted finding that repeats a
              local one gets the citation when the session verifies it
            - `incrementalBasis` (`review-next-pass.ts`) no longer returns `null` under `full-final` for a converged
              nonbehavioral fix, and `buildIncrementalCorrectionScope` no longer unions inherited findings where
              `resolveCoverageChain` refuses a scope that omits one
            - an accepted stop given with the fix approval declines it

    - `[ ]` **5.3.b Scope and base of a performed fix**
        - Build `test-first` (one behavior at a time):
            - no verification scope is approved per fix; `arc check` selects what a fix needs, and the merge gate is
              requested only where a head is published and at the checkpoint, never per fix or forced
            - the second request reuses the first's pass only where the checks are cacheable and the key matches
            - the performed response's new target keeps the approved target's diff base (`consumeFixAuthorization`)

    - `[ ]` **5.3.c A fix that grows**
        - Build `test-first` (one behavior at a time):
            - the stop offers approving the wider fix, rejecting the growth, deferring it to a design unit, or
              promoting the Errand
            - promoting a full Errand ends its review: its looks become history, the promotion's ask lists any
              approved fix not yet made, and the unit's review starts over under its own binding
            - the promoted unit opens its own pull request, and the change-request lookup requires the head branch,
              not the head's SHA alone

### `[ ]` **5.4 What ends a review lane — D2.7**

- _Goal:_ A lane ends by itself when a complete pass has no critical or major code finding and its fixes' reads are
  clean; at the last allowed pass the ask offers only what can run and count; the Owner sees one counter; and one
  cause drawing findings in three consecutive looks stops.

    - `[ ]` **5.4.a The bar and the ceiling**
        - Build `test-first` (one behavior at a time):
            - the bar counts the code pass's critical and major findings only; a criteria read's findings make no
              lane progress, so a clean code pass beside a major criteria gap, fixed and read clean, meets it
            - a lane meeting the bar ends wherever the ceiling stands, with no ceiling ask
            - at the last allowed pass with a critical or major finding, the ask offers another complete pass or an
              accepted stop, and under `incremental` routing also closing on the fixes' local reads
            - a hosted pass whose request would not be admitted is not offered
            - where a fix's read would be a complete hosted pass past the ceiling, the findings ask carries the ceiling
              choice whatever the findings' grade
            - a refused hosted completion does not meet the bar
            - under `incremental` routing the lane closes once fix reads converge, and the ask shows the pass's
              critical and major count with the session's recommendation
            - under `full-final` routing a met bar lets the earlier complete pass stand for the moved head by rule,
              derived from the concluded reads since (`deriveVerifiedTerminalSignal`,
              `projectHostedReservationDischarge`)

    - `[ ]` **5.4.b One counter and the recurrence stop**
        - Build `test-first` (one behavior at a time):
            - one counter: complete passes a launch names against the ceiling, never the logical pass number; fix
              reads listed under their pass, uncounted, and a fix read that is a complete hosted pass counted as one
            - one cause drawing findings in three consecutive looks stops, minor findings included and with approved
              fixes between, counted by the `cause` key of the approved disposition record
            - only the Owner's explicit decision on the cause restarts the count
            - the shipped trend rule still fires as today

### `[ ]` **5.5 A local review cancelled before a result — D2.8**

- _Goal:_ A cancel marks its attempt with a decision written before the ended outcome, so the attempt blocks neither
  another source nor an accepted stop, its approval stays good for one replacement on unchanged terms, and any
  attestation after the mark is refused, while an attested `failed` run still blocks.

- Build `test-first` (one behavior at a time):
    - a new choice in `review/decision` marks the attempt before the ended outcome, which keeps its shape
      (`terminal-failure`, `consumedPass: false`)
    - the policy driver reads the mark from the unit's decisions on every vehicle, an Errand's supplied attempts
      included (`bindReviewPolicyEvidence`)
    - attestation refuses a marked attempt, and a failed attestation arriving between the cancel's writes is refused
    - a cancel interrupted between its writes finishes when run again; releasing the source and its retry are named
      apart from writing the outcome
    - an older build's sweep reads a cancelled look's outcome as it reads a failed run's
    - the approval stays good for one replacement that keeps every term `conditional-retry-contract.ts` compares;
      changing any is a new ask
    - an attested `failed` run still blocks another source and a stop at that head

## **Phase 6:** The landing carried by the CLI

_Purpose:_ Move dispatch, publication and the landing's bookkeeping into the CLI, so every result names its
continuation, session start follows the split, and the asks read what they show from records.

### `[ ]` **6.1 Every result names its continuation — D2.12**

- _Goal:_ Every review result on a singleton's or an Errand's path names its continuation as a command line with its
  input, in one vocabulary for both vehicles, and the CLI carries a fix round from fixing to re-entry with the caller
  supplying judgments only.

    - `[ ]` **6.1.a One vocabulary for the head-bound vehicles**
        - Build `test-first` (one behavior at a time):
            - `arc review resolve` for an Errand, `arc review pre-publication` for a singleton and the boundary's next
              action answer in one vocabulary; the vehicle's facts are carried and real policy differences stay
            - a stack member keeps `arc review status --target` and its vocabulary
            - every ordinary next action names a command line with its input

    - `[ ]` **6.1.b The launch sizes its own target**
        - Build `test-first` (one behavior at a time):
            - the launch sizes its target with no command before it, and the same sizing is available before the
              author's check
            - the launch checks a pending capture and an unmet or changed criterion, and requests no gate run

    - `[ ]` **6.1.c The fix round carried by one reference**
        - Build `test-first` (one behavior at a time):
            - one operation reference carries a fix round through fixing, verifying, recording and re-entering
            - the response command prints the fix's commit message and returns the lane's earlier rejections
            - a concluded hosted pass on an older head stays readable, its findings disposed against its own target

    - `[ ]` **6.1.d Waits, pauses and readings**
        - Build `test-first` (one behavior at a time):
            - a status that says review is owed states the obligation level
            - a hosted wait returns the check state, and a machine wait a handle with a deadline and progress
            - an Owner decision is a typed pause answered by reference, not by echoing the offer
            - each review result gives a short reading first, with JSON behind a flag
        - An Errand's entry request is composed as now until `review-request-contracts` lands; the dispatch carries
          every request after it.

### `[ ]` **6.2 Publication, the change request and the landing asks — D1.2, D2.4, D2.9, D2.12**

- _Goal:_ One verb opens the change request, the design reaches both fresh reads through the brief with no committed
  copy by default, and the publication ask and an Errand's merge ask show the last local review's disclosure line from
  its receipt in each of its three renderings.

    - `[ ]` **6.2.a The change request and the design**
        - Build `test-first` (one behavior at a time):
            - one verb opens the change request from a title file and a body file, where results answer
              `create-change-request` today
            - both fresh reads are given the stored design, both halves of a layered design included
            - `storage.track_design_docs` defaults to `none`, and `specs` stays an opt-in
            - under `specs`, publication exports and commits the copy before the push, a layered design included
              (`exportWorkUnitSpec` in `src/lib/work-unit/design-export.ts`), and its removal after review needs no
              read and no new proof

    - `[ ]` **6.2.b The publication ask and the landing asks**
        - Build `test-first` (one behavior at a time):
            - on a clean landing the criteria marks and both reads' results arrive in the publication ask; where the
              code pass runs on the pull request, it reports the criteria result and the code pass still owed
            - each ask reads the disclosure line from the receipt of the last local look in the head-bound progress,
              with the head it reviewed: the line, "disclosure not recorded", or that the history could not be read
            - none of the four failing paths is used: `deriveFromCheckout` on a staged spec copy,
              `readAdvancedPrePublicationReentry`, `readLaneProgressAcrossLineage` and `inheritedCandidateOwner`
            - a clean criteria read returned after publication has its record written when it returns, under the
              approval that called for it and before the archive, and the merge ask shows it
        - That last behavior changes the design's statement that such a record is written at the merge ask: carry the
          change through `amend-design` before building it.

### `[ ]` **6.3 Reopen, the archive and the merge's closeout — D2.10, D2.11, D2.12**

- _Goal:_ A singleton reopened with no task resumes at the reads with nothing reset and asks publication again,
  completion notes are required only on a deviation, the checkpoint runs the reconcile it plans and states the review
  facts, and the merge calls closeout.

    - `[ ]` **6.3.a Reopen**
        - Build `test-first` (one behavior at a time):
            - a no-task reopen of a singleton returns to the first workflow and no longer resets the integration
              boundary to `candidate-review-pending` (`src/lib/work-unit/verbs/reopen-store.ts`)
            - the comparison runs at the resumed publication, at an unchanged head too
            - putting the pull request back before people is a publication, asked like any other
            - reopened with a task, the unit goes through execution and verification as now

    - `[ ]` **6.3.b Completion content on a deviation only**
        - Build `test-first` (one behavior at a time):
            - `missing-completion-notes` (`readiness-artifact-facts.ts`) is reported only when the criteria walk
              recorded a deviation, a supersession or a deferral, or a fix after publication changed a shipped outcome
              or added a deferral
            - otherwise the archive composes from the criteria marks and the pull request's description

    - `[ ]` **6.3.c The checkpoint and the merge**
        - Build `test-first` (one behavior at a time):
            - the checkpoint runs the reconcile it plans and shows the host's review
            - its result states closure, the comparison's verdict and any held pass
            - its host reads are shared with status under one wait policy
            - the merge calls closeout; under `with-integration` the archive comes before the checkpoint, whose
              `lifecycle-incomplete` remedy runs it, and `manual` is unchanged
            - a fix after publication beyond an erratum is named at the merge ask

### `[ ]` **6.4 Session start and recovery follow the split — D2.1**

- _Goal:_ For a singleton, session start and recovery select the first workflow until publication is approved, as the
  integration boundary records it, and the second after, so an interruption between the approval and the push
  resumes at the push; neither asks for a Candidate, and a unit with a private delivery plan keeps today's route.

- _Note:_ The two workflows' file names and their stored workflow values are the build's to choose; stored values
  already written keep their spelling.

- Build `test-first` (one behavior at a time):
    - `sessionTypeAcceptsWorkflow` (`src/commands/status/schema.ts`) admits each new workflow for its session type
    - recovery reaches the first workflow without proving a Candidate (`candidatePrepublicationProjection` in
      `src/lib/recover/audit.ts`)
    - a session interrupted between the publication approval and the push resumes at the push
    - a reopened unit with no task returns to the first workflow, whether or not it kept its pull request
    - a unit with a private delivery plan keeps today's route

### `[ ]` **6.5 Measures from command results — D2.14**

- _Goal:_ The command results that already know them carry D2.14's counts — a merge approval asked again, an
  overlapping reconcile, the elapsed time of a local new-head check on a tree the host's CI also ran, and the
  overlapping base merges between two fix rounds — so a landing report copies them instead of reconstructing them.

- Build `test-first` (one behavior at a time):
    - each count appears in the result of the command that observes it
    - `arc check new-head`'s result gains the invocation's elapsed time, matched to the host's run by tree

### `[ ]` **6.6 Landings end to end on each vehicle**

- _Goal:_ Scripted landings show the sequence end to end on each vehicle and source configuration, and the
  review suites this unit rewrote or added hold time limits derived from their measured durations.

    - `[ ]` **6.6.a The six landing cases**
        - Build `test-first` (one behavior at a time):
            - a settled singleton: publication, then one approval of the exact head
            - only completion content changes after the reads: carries by path treatment, nothing asked
            - a stored record written after the reads: the head does not move, nothing asked
            - base advances without touching the change: carries, nothing asked
            - something reviewable changes after the reads: a read of the difference
            - a session interrupted between two steps continues from the result's command

    - `[ ]` **6.6.b The vehicle matrix**
        - Build `test-first` (one behavior at a time):
            - a singleton and a full Errand, each with a local source, hosted sources only, a local source that cannot
              run beside a hosted one, code review off, and no reader able to run
            - each covers a fix's read by the read-source rule, a criteria fix's read with code review off, and an
              outstanding additional pass; the criteria cases on an Errand are asserted absent
            - a clean singleton with a tracked spec copy under `manual` interlocks counts release stops apart from
              review asks, its verification having changed no tracked file
            - a hosted-only singleton on which neither read finds anything asks twice, publication and merge
            - a partial Errand pushes and closes with no review step

    - `[ ]` **6.6.c Suite time limits**
        - Re-derive the time limits of each review or candidate suite this unit rewrote or added with
          `test-suite-contention-hardening`'s derivation tool and rule, leaving no case near its limit; if that unit
          has not landed, state the limits set and why.

## **Phase 7:** The two workflows and the shipped text

_Purpose:_ Rewrite the workflows and methods around the CLI's carried sequence, state the throughline and its limits
where integration doctrine lives, and deliver the ADR changes.

_Exit criterion:_ The landing cases and vehicle matrix pass on the unit's build, a clean singleton reaches its merge
through the two workflows with two review decisions, a partial Errand lands as today, and each of the two workflows is
under 39,000 bytes.

### `[ ]` **7.1 Two workflows split at publication — D2.1, D2.3, D2.14**

- _Goal:_ A singleton runs one workflow to the publication ask and one after it, each under 39,000 bytes with no
  dispatch table, while `prepare-design-unit` keeps only the private-delivery-plan route until the rebuild.

    - `[ ]` **7.1.a The workflow to the publication ask**
        - The gates, the author's check on the in-scope path, the criteria walk as a mark and one evidence pointer per
          criterion with an unmet criterion stopping there, the launch and both reads, the look's ask, and the fixes
          with their reads.
        - The verification task widens to the two reads and their fixes' reads and closes at the publication ask; the
          verification report is not a stop; verification that changed tracked files keeps its approval before the
          reads.
        - Release notes and completion content are composed before publication.
        - Replaces `verify-design-unit` and the singleton's part of `prepare-design-unit`.

    - `[ ]` **7.1.b The workflow after publication**
        - The push and the pull request, the checks on the published head, the archive and the merge in the
          cadence's order, a hand-resolved base merge read before its push, and the landing's measures reported from
          the transcript and from command results.
        - Replaces `integrate-design-unit` for a singleton; `integrate-design-unit` lands no larger than its recorded
          size.

    - `[ ]` **7.1.c The routes into them**
        - `process-task-loop`'s route after the last task, with the review terms at its approval.
        - `session-init`, `session-recover` and `strategy-session-operations`: the route to the two workflows with no
          Candidate, and § Disposition-Approval Release scoped to the vehicle, a stack member keeping today's rule.
        - `strategy-work-organization`'s state table and the QUICK-REFERENCE template's lifecycle lines point a
          singleton to its publication workflow.
        - `lint:arc:read-budget` passes for each file.

### `[ ]` **7.2 The Errand's review before publication — D2.1**

- _Goal:_ A full Errand's push moves behind its review, with the code pass reading its local head and the push and
  pull request coming at publication after the look's ask, while § Ship — partial protection is unchanged.

- `run-errand` § Ship — full protection, and `code-review` § Errand stop; `run-errand` lands no larger than its
  recorded size.

### `[ ]` **7.3 The review methods — D1.2, D1.8, D2.2, D2.3, D2.5, D2.6, D2.7, D2.13**

- _Goal:_ Each review method says what the design says and leaves to the CLI what it carries, so the text that
  remains is judgment.

    - `[ ]` **7.3.a The code-review family**
        - `code-review`: the findings round's one ask and the hand dispatch removed (a private delivery plan keeping
          it); § Author check on the in-scope path; § Chunk gate sized and bound by the comparison's difference and
          each conflicted path; § Stop line and § Errand stop with the accepted stop.
        - `code-review-author`, `review-chunking` § Completeness and the seam, and `pull-request-format`: local gates,
          not CI, precede publication.

    - `[ ]` **7.3.b The review model and its rounds**
        - `review-model`: fix reads, the lane's end, the recurrence count beside § Trend, and § Successor passes on
          reading a planning review's counts (cut-back, a bar that does not scale, counts read by origin).
        - `review-triage` (one ask, fix reads under the review terms), `review-response` (no verification scope per
          fix, a fix that grows) and `disposition-report` (the next look and the ceiling choice).
        - The recommendation rule for a finding confirmed at source, in code and in a plan, where the methods do not
          already carry it.

    - `[ ]` **7.3.c The criteria read**
        - `verification-review` and `validate-criteria`: the criteria read by default, and the identity digest the
          launch computes.
        - `adversarial-review` § Pass record: when a criteria record is written and its head; it lands no larger than
          its recorded size.

    - `[ ]` **7.3.d The lifecycle methods**
        - `archive-design-unit`: completion notes only on a deviation, and a fix after publication beyond an erratum
          under § Post-`Shipped` errata convention.
        - `reopen-design-unit`: a no-task reopen resumes at the reads.

### `[ ]` **7.4 Rules, strategies and the throughline's shipped home — D1.2, D1.7, D1.9, D1.14, D2.3, D2.4**

- _Goal:_ The rules and strategies state what the design says in both copies where the package ships them, and
  `strategy-integration` carries the throughline, the rule for a moved head, its four limits and the two residual races
  without depending on the ADR.

- _Note:_ Workflows, methods and framework rules change in the package source and reach this repository's copy by the
  sync; `DEV-RULES.PROJECT` changes in this repository's copy only.

    - `[ ]` **7.4.a The rule files**
        - `DEV-RULES.ARC` § Review finding mutation guard (the author check takes the in-scope path) and
          § Review-Increment Invariant (a hand-resolved merge read before its push).
        - `DEV-RULES.PROJECT` § Hosted CI before verification attests: the hand dispatch goes, except for a unit with
          a private delivery plan.

    - `[ ]` **7.4.b The strategies and the configuration**
        - `strategy-integration`: the throughline; the rule for a moved head with its four limits and the two
          residual races; the statement that head movement does not by itself void prior coverage and the stop
          discipline where integration runs, each with its regression case.
        - `strategy-state-storage` and `arc-config.yml`: `storage.track_design_docs` defaults to `none`; this
          repository's setting changes from `specs` to `none`.

### `[ ]` **7.5 The throughline ADR and the ADR-029 and ADR-034 amendments**

- _Goal:_ The new ADR records the throughline and the decisions the design lists for it, and the two amendments record
  how the agent's and the human's authority is exercised under it, each delivered with the change that completes the
  unit.

- **Additional Context:** `strategy-adr-methodology.md`

    - `[ ]` **7.5.a The throughline ADR**
        - What must hold, the sequence for one change, and who decides, with the alternatives turned down, and each
          decision the design lists for it.

    - `[ ]` **7.5.b The amendments**
        - ADR-029: the author check's path and a lane that ends by itself under its third item; the hand-resolved
          merge's terms; the displacement of its second item's bounded applicability judgment, and of item 5's
          exclusion of a fix-carry proof, for an Errand and a singleton; why the delivery design held an unproved
          residual for the Owner's `covered` selection, and that a mandatory read of an unproved difference meets
          the same concern.
        - ADR-034: its 2026-09-10 amendment's per-fix verification scope, displaced for an Errand and a singleton.

### `[ ]` **7.6 A landing through the two workflows** — validate exit criterion at segment scope

- _Goal:_ The exit criterion is shown on the unit's build through the two workflows, not only by scripted CLI runs.

- Run a clean singleton through the two workflows to its merge on a scratch project, and a partial Errand through
  `run-errand`; record the asks raised and each workflow's size.

- Request `arc check segment` and record its result.

## **Phase 8:** Verification

### `[ ]` **8.1 Complete verification** — load and follow `verify-design-unit.md`

---

## Success Criteria

- `[ ]` A clean singleton landing with a local review source, where verification changed no tracked file, reaches its
  merge on an end-to-end run with two review decisions, publication and merge; under a `manual` commit or push
  interlock each release keeps its own stop, counted apart.

- `[ ]` A partial Errand lands as today on an end-to-end run, pushing and closing with no review step and no ask
  beyond its project's push interlock.

- `[ ]` A look with findings ends in one disposition ask, and no further review ask is raised through the fixes'
  reads except for a fix outside the findings' scope or grown past approval, a fix's read finding its finding
  unresolved, a new finding, or a lost approved reader whose replacement is a complete hosted pass or a stop.

- `[ ]` A lane whose last allowed pass met the bar ends with no ceiling ask, and under `incremental` routing the last
  allowed pass's ask also offers closing on the fixes' local reads.

- `[ ]` With hosted sources only, a singleton landing on which neither read finds anything asks twice, publication and
  merge, and each read that leaves something to decide adds one ask of its own.

- `[ ]` A singleton's and an Errand's landing create and read no Candidate record, and `arc attest` is not part of
  either.

- `[ ]` Every row of the design's acceptance tables passes as a test.

- `[ ]` `arc candidate applicability resolve` refuses a singleton and an Errand and serves a stack member, and nobody
  is asked whether a review still covers a moved head on those vehicles.

- `[ ]` An accepted stop given with fixes holds through them and through a base move that lands the same content, on a
  singleton and a full Errand, holds through an edit and its revert, ends where the comparison finds a difference, and
  no result or report renders it as a clean review.

- `[ ]` An Errand whose first source cannot run can be given an accepted stop at zero passes, and the session cannot
  skip that review any other way.

- `[ ]` An additional complete pass the Owner chose survives a fix commit and a new session; publication and merge
  refuse past it until it concludes or a stop names it, only the merge where it can run only on the pull request; and
  cancelling a dispatch of it does not release it.

- `[ ]` With `storage.track_design_docs: none`, the head a singleton's reads covered is the head that merges on a clean
  landing, or one the comparison carries after a clean base reconcile.

- `[ ]` A local review cancelled before a result blocks neither another source nor an accepted stop at that head, an
  attested `failed` run still blocks, and an attestation after a cancel's mark is refused.

- `[ ]` A review under way when the source list is emptied keeps an Errand's publication and merge closed until it
  finishes, is cancelled or is stopped, and a look pending at a head the change moved off is retired and named.

- `[ ]` After teardown or an Errand's close in the clone that ran the review, the unit's in-flight review state and
  hosted-request owner entries are gone from that clone's Git common directory, except a source another live review
  holds, and so are the in-flight records of every archived owner, except another owner's pending look.

- `[ ]` A stack member's tests pass unmodified.

- `[ ]` Every review result on a singleton's or an Errand's path names its continuation as a command line with its
  input, and neither of the two workflows carries a dispatch table.

- `[ ]` One verb opens the change request, the checkpoint runs the reconcile it plans, and the merge calls closeout.

- `[ ]` The publication ask and each Errand landing ask show the disclosure line in each of its three renderings.

- `[ ]` One cause drawing findings in three consecutive looks stops, minor findings included and with approved fixes
  between, and the shipped trend rule still fires as today.

- `[ ]` Each of the two workflows is under 39,000 bytes, and `integrate-design-unit`, `run-errand` and
  `adversarial-review` are no larger than their recorded sizes.

- `[ ]` The counting test passes on every vehicle.

- `[ ]` Each landing reports the design's landing measures, each from the source the design assigns it.

- `[ ]` The throughline stands in `strategy-integration` without the ADR, and the new ADR and the ADR-029 and ADR-034
  amendments are delivered with the change.

- `[ ]` Each shipped text the design lists as changing says what the design says, in both copies where the package
  ships it.

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
