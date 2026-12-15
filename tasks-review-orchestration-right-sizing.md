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

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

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
            - given with fixes, only the fixes' head is taken, `newTarget.headSha` from a code fix's performed response
              or the head Task 3.2.a supplies for a criteria fix, and the diff base stays the ask's, never the fix
              authorization's (`consumeFixAuthorization`)
            - a stop is offered only at a head with one merge base that merges cleanly into the observed tip
            - every row of the accepted-stop acceptance table, its outcome as the design states it
            - a stop whose head is confirmed unrecoverable ends as a look whose reviewed commits are lost does: the
              ask offers a new look or a new stop; a retryable failure leaves the stop standing

### `[ ]` **1.4 A hosted read's four conditions and its histories — D1.6, D1.9, D1.10**

- _Goal:_ Given a hosted request's observations and its completion's, the CLI decides not admitted, a refused
  completion, or a starting point by the four conditions, and credits the fourth-limit histories as required
  outcomes.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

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

_Mode:_ `layer` through Phase 3 — closes on the head-bound records, closure and the comparison in force at
publication, the checkpoint and the merge, beside the Candidate checks Phase 4 removes.

### `[ ]` **2.1 Start from the landed removal and the registered launch kind**

- _Goal:_ Phases 2 to 7 are built on a base holding the frontline lane's removal and the launch kind's registration,
  and every task in them names the code it will change as that code stands after the removal.

- _Context:_ `frontline-lane-removal` rewrites files these phases change, among them
  `src/scripts/review-gate/core/conditional-retry-contract.ts`, `src/lib/store/kinds/review/outcome/set-rules.ts`, the
  lane policy config (`resolveConfiguredLanePolicy`) and the pre-publication request. The launch kind's name and path
  are the ones its registration chose.

    - `[ ]` **2.1.a Merge `main` holding both**
        - Merge `main` once it holds `frontline-lane-removal` and the launch kind's registration, never by rebase.
        - Run `arc check new-head --from <pre-merge head>` on the merged head.

    - `[ ]` **2.1.b Re-ground the remaining phases**
        - Record the commit holding Phase 1 and the comparison API it exports, and trace that API's callers on the
          merged head.
        - Run the `task-audit` method at full depth over each of Phases 2 to 7 against the merged code, and fold the
          corrections into their tasks, with the detail held in `notes-review-orchestration-right-sizing.md` § Held for
          the re-audit.
        - Check each proposed answer that notes' § Proposed answers maps to Phases 2 to 7 against the merged code.
        - Route a correction that changes the design through `amend-design`.

### `[ ]` **2.2 Admission from the observed remote tip, confirmation by the head — D1.4**

- _Goal:_ A local look's target takes its diff base from the remote base tip the admitting command observed, and
  confirming a read checks only the head's commit and tree, so a base move during a read never voids it.

- _Note:_ The callers this change reaches are listed in `notes-review-orchestration-right-sizing.md` § Held for the
  re-audit.

    - Build `test-first` (one behavior at a time):
        - admission takes the diff base as the head's merge base with the observed remote tip (`deriveFromCheckout`),
          and `assertLocalReviewTargetBase` no longer requires the local base branch
          (`src/scripts/review-gate/hosts/local/repository-target.ts`)
        - the tip is one fresh read of the configured remote's base ref, passed through the operation; a failed read is
          unavailable, never the local branch `refreshBase` falls back to
        - a new admission takes the observed tip; attestation and replay keep the target they were admitted on
        - `confirmLocalReviewTarget` compares `headSha` and `headTree` alone, and a base move during the read leaves it
          confirmed
        - a head that moved during the read is a stale target, as now, and the read runs again
        - the review commands refuse a clone holding a replacement ref, loose or packed, or a set
          `GIT_REPLACE_REF_BASE`, at entry before any coordinate derivation or replay returns, and run once it is
          removed or unset (Task 1.1.b)
        - the local base branch lagging the remote is decided on the observed tip through admission

### `[ ]` **2.3 The launch record — D1.1, D1.2, D1.16**

- _Goal:_ One create-only launch record binds the head, the design parts, the task list's version and each success
  criterion's identity and mark, and names every look it admits and every read it skips with the reason, so nothing
  afterwards reads `HEAD` and a resuming session tells an owed read from a skipped one.

- _Note:_ The record holds a binding and no result. It is the one record kind the design adds, owned as the vehicle's
  other review records are, one per launch.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[ ]` **2.3.a A singleton's binding**
        - Build `test-first` (one behavior at a time):
            - `ReviewEvidenceBindingSchema` (`src/lib/store/kinds/review/evidence/schema.ts`) gains a binding of the
              design unit and the head beside `candidate`, `errand`, `delivery-member` and `candidate-member`
            - a reader tells the vehicles apart by the binding and never by a missing field
            - an Errand's launch binds the head alone, and a stack member's records are unchanged
            - the binding survives an approval round trip, from the launch through the producer, the evidence writer and
              its readers (`reviewEvidenceBindingForRecord` returns `null` for a binding it does not know)

    - `[ ]` **2.3.b The launch binds the head and the criteria**
        - Build `test-first` (one behavior at a time):
            - the sizing that precedes the criteria walk names the head, and the launch takes it from the last such
              result, never from the session
            - the walk's launch refuses where the checkout's head moved since that sizing, with re-marking as the
              remedy
            - it binds the design parts it hands out, both halves of a layered design included, and the task list's
              version
            - each criterion's identity is its locus, heading path and ordinal, and the SHA-256 of its text without
              the bullet and checkbox, computed here
            - each criterion's mark, evidence pointer and named deviation, or none, are recorded beside its identity,
              since the digest leaves out the checkbox and `[x]` marks a planned result and a deviation alike
            - a launch at a head holding a fix made after publication records whether that fix changes a shipped
              outcome or adds a deferral, as its ask answered
            - marks re-made at a new head with unchanged text leave a new launch
            - a later launch takes its head from a sizing at that head and holds the marks as they stand; a moved head
              refuses it with sizing again as the remedy, and re-marking is owed only where D1.13 calls for it; a
              criteria-only fix given with a stop is Task 3.2.a's case

    - `[ ]` **2.3.c Admitted, skipped and owed reads**
        - List every site that converts between a look's logical pass and the completed-pass count, about twenty in
          thirteen files today: `nextLogicalPass` (`src/lib/store/kinds/review/outcome/counts.ts`), the policy driver's
          admissions and next pass, hosted admission and discharge, the terminal policy, status
          (`readReviewStatusPassFailure`, `status-errand.ts`), the response request, lane-progress validation, the
          producer's pass check, the predecessor match and the additional-pass checks; record the list in the task's
          outcome.
        - Build `test-first` (one behavior at a time):
            - each admitted look is named by the request ID computed before admission, from content holding its
              logical pass, with the base tip observed for it
            - a criteria read, which has no lane request, has its base tip and that tip's merge base with the head
              recorded in its launch, with code review off too
            - a fresh look, a redo included, takes the next logical pass above every stored attempt of the owner,
              local and hosted, at retry generation zero, where `recordHostedRequestAdmission` counts completed passes
              today; a cancel's replacement and a retry keep their pass and take the next retry generation
              (`conditional-retry-contract.ts`, `set-rules.ts`); a replay keeps its identity, and an older failed or
              pending attempt holding a number leaves the new one a distinct ID
            - every site the inventory lists takes the allocator's number and the completed count apart
            - a local redo after an older failed pass 1 takes pass 2 and counts one completed pass, through
              `arc review local prepare` and `attest`
            - status, the response, the next policy action, the ceiling and the additional-pass grant each read it so;
              the hosted redo is Task 2.5.c's
            - one request holds the lane at a time across different request IDs; a redo and a retry at one head, run
              together, each reach their own outcome
            - each skipped read is recorded with its reason, the reads off or no reader able to run
            - a code pass that routing places on the pull request is recorded as owed there, with the sources routing
              chose; it runs on them after the source list is emptied, or an accepted stop ends it
            - the launch's request ID, the local evaluator's request ID (`createReviewRequest`) and the hosted
              admission ID (`hostedAdmissionId`) are named apart, and each lookup says which it compares
            - the launch runs on every path, and where no read can run it records the binding and reports none ran
            - an Errand on which no read runs and no code pass is owed on the pull request records no launch
            - every later read, a fix's read and a hosted pass included, is launched the same way and holds the marks
              as they stand; a bounded criteria read's launch names the criteria pass whose fixes it reads
            - the launch at a head holding approved criteria fixes names their criteria pass and the fix IDs it
              witnesses, whether their read runs or is skipped, and closure and an accepted stop take the fixes' head
              from it
            - it binds their transition as a code fix's response does (`consumeFixAuthorization`), from the head their
              criteria pass read and with the diff base that pass's launch recorded, never computed again at the fix,
              once per approval, so no later launch witnesses them again at another head
            - tested on seeded criteria-pass and fix records: an unrelated commit after the witnessing launch, base
              taking the read head before the fix, and a resume; the stop and closure across an interrupted fix are
              Task 3.2.a's
            - a request the launch names with no owner reservation, no pending attempt and no ended outcome was never
              admitted: the next command admits it under that launch, and closure does not wait on it; an ended local
              read is known by its durable outcome (`pruneEndedReviewExecution`), and each write is tested with an
              interruption after it, the outcome's included (`HostedRequestOwnerIndex.reserve`,
              `recordHostedRequestAdmission`)

### `[ ]` **2.4 Criteria pass records bound to their launch — D1.2, D1.16**

- _Goal:_ A criteria read's pass record takes its head, design parts, task-list version and criteria identities from
  the launch that bound them, names that launch, and is written at the first ask after the read returns, or after
  publication when it returns, so an edit or commit after the read is never recorded as read.

- _Note:_ What the recorder looks up today is in `notes-review-orchestration-right-sizing.md` § Held for the
  re-audit.

    - Build `test-first` (one behavior at a time):
        - `recordApprovedAdversarialPass` (`src/scripts/review-gate/runtime/adversarial-record-command.ts`) takes the
          head from the launch and no longer reads `HEAD`
        - a new artifacts shape in `review/adversarial-pass` holds each design part, a PRD and RFC pair included, told
          from today's single-spec `TaskArtifactsSchema` shape by content
        - the record names its launch, and two criteria launches at one head stay apart
        - it is written at the look's dispositions ask, a clean criteria read sharing that ask with the code pass's
          findings, or where nothing is left to decide at the publication ask; the ask that writes it is where the read
          ends, and the act the ask approves needs the record
        - a clean criteria read returning after publication is written when it returns, under the approval that called
          for it and before the archive, and the merge ask shows it
        - recording the same returned read again after an interrupted ask writes one record, and a retry between writing
          the pass, closing the verification task and publishing completes all three
        - a read that returned and is unrecorded is unfinished: a session resuming before the ask runs it again, and a
          commit before its ask does not retire it
        - a stack member's criteria read records as today

### `[ ]` **2.5 Hosted request and completion observations — D1.6, D1.16**

- _Goal:_ A hosted request is admitted only on fresh observations that meet the four conditions, its completion is a
  starting point only when observed again after the receipt and still meeting them, and a replayed request on a
  singleton or an Errand is matched by the request ID its launch names.

- _Note:_ The lookup and lock order and the sealed result's consumers are in
  `notes-review-orchestration-right-sizing.md` § Held for the re-audit.

    - `[ ]` **2.5.a The request's observation**
        - Build `test-first` (one behavior at a time):
            - the hosted admission's `reviewTarget` takes its diff base from the remote tip of the base the request is
              admitted on, observed as Task 2.2 observes it (`resolveHostedProgressContext` in
              `src/handlers/review.ts`, `deriveLocalReviewTarget`)
            - the request's observation is recorded with its launch
            - a request failing the fourth condition is not admitted, spends no pass, and names its exits
            - a hosted request refused because a local review holds the lane names that operation and how it ends

    - `[ ]` **2.5.b The completion's observation**
        - Build `test-first` (one behavior at a time):
            - the completion's observations are made after the receipt is observed, not by the head check that runs
              before polling (`observeHostedReview` in `src/scripts/review-gate/hosted/await.ts`)
            - they are sealed with the result as an optional member of `HostedSealedResultSchema`, part of the sealed
              result's identity, and a replay uses the sealed facts (`readHostedAwaitReplay`); a result of today's
              shape replays unchanged
            - a head move or a retarget between the check before polling and the receipt, a missing or ambiguous
              merge base at completion, and a base edit removing earlier coverage at completion each refuse the
              completion, with provider calls and pass accounting asserted
            - a refused completion is a completed look: it keeps its findings for disposal, consumes exactly one pass
              (`consumedPass` in `recordHostedAwaitAttempt`), and makes no new pair; the earlier pair and any held
              pass still stand
            - a completion not observed keeps its request, and a retry that only awaits requests nothing and takes
              what it finds then

    - `[ ]` **2.5.c The owner index keys on the launch's request ID**
        - Build `test-first` (one behavior at a time):
            - on a singleton and an Errand, `hosted-request-owner-index.ts` keys entries on the request ID the launch
              names, which holds the logical pass
            - a redo at the same head and terms after an ended request is admitted fresh, and a retry of the original
              still replays it (`readDurableHostedRequestReplay`)
            - a request from an older build has no launch and replays as a new request
            - a hosted redo after an older failed pass 1, at the same head and terms, takes pass 2 and counts one
              completed pass, through `arc review hosted request` and `await`
            - status, the response, the next policy action, the ceiling and the additional-pass grant each read it so
              (Task 2.3.c's inventory)

### `[ ]` **2.6 What witnesses verification at a head — D1.2**

- _Goal:_ The checkpoint, publication and an Errand's merge read verification from what already exists at the head — the
  merge gate's evidence for the head's tree, the pull request's own checks for the head, and the closed verification
  task — and refuse rather than cite an earlier run or treat an empty check rollup as none required.

- _Note:_ The detail of the gate's pass reuse is in `notes-review-orchestration-right-sizing.md` § Held for the
  re-audit.

    - `[ ]` **2.6.a The merge gate's evidence for the head's tree**
        - Build `test-first` (one behavior at a time):
            - the checkpoint and publication request the merge gate at the head, which reuses a pass for identical
              content (`checkContentKey`) or runs
            - a result counts only where the tree it names is the head's tree; otherwise both refuse, with committing
              or cleaning the checkout and running the gate again as the remedy, and pass after it
            - a gate with no checks declared is reported as such, apart from a failed or unrun gate

    - `[ ]` **2.6.b The host's checks at the published head**
        - Start from `createGhRequiredChecksPort` (`src/scripts/review-gate/hosts/github/checks-await.ts`), which
          already adds configured checks that have not reported as pending when its policy reads succeed; the
          fallback below applies where they yield nothing.
        - Build `test-first` (one behavior at a time):
            - where the required-check rollup names checks, the checkpoint reads them
            - where it is empty, the checkpoint reads the pull request's own run for the head
            - where it is empty and no run exists, one more read under the wait policy, then the ask says the head's
              checks have not reported, never that none are required
            - the witness carries the repository, the pull request, the head and the event; a run dispatched with a
              diagnostic input never counts, even at the head where the pull request's own run is missing
            - a clean base move keeps the earlier run, as `testMergeLagsOnlyTheBase` admits today
            - an Errand reads the checks the same way at its merge ask (`arc review status`, `status-composition.ts`),
              in its waiter (`arc review checks await`) and in `arc errand merge`, each of which today takes an empty
              set as `not-required` (`aggregateChecks`); tested in that order with no run, a diagnostic run alone and
              the head's own run
        - Settle which run the checkpoint accepts as the host's witness, the event, the pull request and the head it
          observes, and record it in the task's outcome.
        - Where `host-policy-evidence` has landed first, take the rollup and host-policy reads in its shape.

    - `[ ]` **2.6.c The closed verification task**
        - Build `test-first` (one behavior at a time):
            - publication and the checkpoint read a singleton's verification task from its task-list record: open,
              missing and closed
            - the publication ask projects the close it approves, and publication requires the task closed
            - a full Errand has no verification task, and nothing asks for one

## **Phase 3:** Closure, the accepted stop and the held pass

_Purpose:_ Put the comparison and closure in front of every act that publishes or lands, and give the Owner's two
standing decisions, an accepted stop and another complete pass, records that bind through movement.

_Exit criterion:_ Through the entry points of a singleton's publication, checkpoint and merge commands, and of a full
Errand's `arc review resolve` and `arc errand merge`: closure blocks an unfinished look and passes once it concludes;
the comparison carries a clean base move and orders a read of a base deletion at a fixed head, which reaches the
reviewer as the two-tree difference; an accepted stop given with fixes holds through those fixes and a clean base move
and ends on a difference; and an additional complete pass survives a fix commit and a new session. The Candidate checks
are still in place.

### `[ ]` **3.1 Comparison and closure before publication and the merge — D1.3, D1.7**

- _Goal:_ Just before publication, at its ask and when it runs, and before the merge, at the checkpoint and in the
  merge command, the CLI computes the comparison against the tip observed then and reads closure by one rule, so no
  act publishes or lands with a look unfinished or a difference unread, and a read it orders can run.

- _Note:_ The readers of the earlier-review proof are in `notes-review-orchestration-right-sizing.md` § Held for
  the re-audit.

    - `[ ]` **3.1.a Closure by one rule**
        - Build `test-first` (one behavior at a time):
            - closure, the bar and starting points read only looks a launch names; disclosure and pass numbering read
              every stored attempt of the owner
            - each look a launch names has its findings disposed and their approved responses performed, whether or
              not it counts as coverage, criteria reads and refused hosted completions included
            - each approved code fix has its read, or the comparison carries it, or a stop declines it
            - each approved criteria fix has the criteria reader's read where one can run, whatever the comparison
              finds, or a stop declines it
            - a code fix approved before code review was turned off owes no code read, and the ask says so
            - no look is pending at any head, and no additional-pass decision is unconsumed
            - a pending look whose head the change moved off is retired by the CLI and named in the next ask, and its
              read is owed again where the comparison calls for one
            - so is a local result recorded at a head that moved before its last head check: its findings are not
              taken in, as today (`reduceLocal` returns `prepare-current-target` before reading them), and closure
              does not wait on them
            - retiring ends a local dispatch, and a hosted request whether reserved, acknowledged or ambiguous in
              delivery, and refuses its late result; Tasks 4.2.b and 4.4 end looks the same way
            - a retained earlier attempt does not settle a lane by itself (`projectHostedReservationDischarge`)
            - closure at an act is what is owed before that act: a code pass on the pull request is owed at the merge
              and not at publication
            - a code pass the launch records as owed on the pull request stays owed at the merge, the source list
              emptied after the launch included
            - a routed code review that no reader can run keeps closure open until an accepted stop
            - a criteria fix approved with code review on, then the source list emptied and the session resumed: the
              driver does not return `no-op` past it (for a standard request on its own target, `resolveReviewPolicy`
              returns `no-op` on empty sources first today), and its bounded criteria read still runs
            - one command-level case holds an unfinished look at an old head while the source list is emptied, an
              approved criteria fix with code review off, and a refused hosted completion with findings not disposed,
              across an interruption, a stale attempt's retirement and a late return

    - `[ ]` **3.1.b The comparison at publication and the merge**
        - On the singleton and Errand paths the comparison replaces only the review's carry and closure decisions:
          the review proof (`projectGitReviewContributionApplicability`) and base overlap at an unchanged head
          (`analyzeBaseOverlap` in `src/lib/git/base-overlap.ts`). The movement planner (`classifyBaseMovement` in
          `base-distance.ts`), the integration's final plans and a stack member's proof keep `analyzeBaseOverlap`.
        - The Errand's carry is part of it (`readCarriedErrandReview` in `src/scripts/review-gate/status-errand.ts`,
          `readHostedErrandNextPassContext`).
        - Build `test-first` (one behavior at a time):
            - the Errand's carry gives the comparison's verdict in place of a whole new look: it carries, reads the
              difference or the conflicted paths, reconciles first, or retries; a head that only carried never becomes
              a starting point
            - a carried result, bound to its own head, serves as the preceding look for the driver and for hosted
              admission
            - with no starting point the comparison returns none; where nothing is owed before the act, the act
              proceeds and its ask says what is owed, and where a read is owed, closure is open on it
            - base moving ends a carry at an unmoved head, after a merge approval too, and the command stops with the
              read as its continuation
            - base's move alone does not undo a merge approval, which binds the head, the target, the merge method
              and its policy fingerprint, and is asked again where one of those changes
            - nor does a base move while a host refusal or currentness requirement is classified; both merge commands
              observe again there, where today they void it (`drift-reconcile`, `base-moved`)
            - base removing reviewed content after the merge was planned, at an unmoved head, is read at the merge

    - `[ ]` **3.1.c One order for both terminal paths**
        - Build `test-first` (one behavior at a time):
            - the work unit's checkpoint (`src/scripts/integration/checkpoint.ts`) and the Errand's merge
              (`errand-merge.ts`) run a blocked plan, then the reconcile, then the comparison for a direct merge
            - `mergeIntegration` and `mergeErrand` plan and compare again before they merge
            - an Errand's `arc review resolve` states closure and the comparison's verdict at its head: the gate before
              its push, until Task 6.2.a's verb runs them itself, and at its merge ask, before `mergeErrand` runs them
              again
            - the landing commands refuse a clone holding a replacement ref or a set `GIT_REPLACE_REF_BASE` at entry,
              before any replay or ready result returns, and run once it is removed or unset
        - What plans a base reconcile (`composeCheckpointMovementPlan`) does not change.

    - `[ ]` **3.1.d The read the comparison orders**
        - A refusal with a read owed names local prepare as its remedy, and the reader is given Task 1.2's input;
          which source runs it stays as today until Task 5.1.
        - Build `test-first` (one behavior at a time):
            - a read the comparison orders is given the two-tree difference with each conflicted path, and a complete
              pass the whole change and that difference
            - a base deletion at a fixed head reaches the reader as the whole two-tree difference
            - the read's conclusion leaves Task 1.3.a's pair, and the refused act then passes
            - a comparison that could not run gives a retry or the named repair, never a carry
            - a criteria read's conclusion never becomes the code lane's starting point
            - chunk sizing (`resolveReviewChunkingCommand`, `deriveNextPassFacts`) counts each conflicted path with
              the two-tree difference and lists it among the paths a chunk plan covers, where today it sizes from the
              diff base or the predecessor to the head: a threshold crossed by one conflicted path; the seam's
              coverage check is `review-chunking`'s procedure, changed in Task 7.3.a

### `[ ]` **3.2 The Owner-accepted stop — D1.5, D1.11**

- _Goal:_ The Owner's accepted stop is one typed command and one record on every head-bound vehicle; it holds through
  the fixes it was given with and any movement that leaves what would land unchanged, ends on a difference, and reads
  as accepted risk, never as a clean result.

- _Note:_ How stored native termination reaches and withdraws today is recorded in
  `notes-review-orchestration-right-sizing.md` § Held for the re-audit.

    - `[ ]` **3.2.a The command and its record**
        - Build `test-first` (one behavior at a time):
            - a new choice in `review/decision` holds the pair, the exact offer, the merge base observed for it, the
              approved fix IDs it was given with, any withdrawals, any held pass it names, the head and pass count it
              was given at, what it covers, and the Owner's reason as given
            - given with fixes after publication, it records whether they change a shipped outcome or add a deferral,
              as the ask answered
            - it needs no open pull request, and is offered only at a head with one merge base that merges cleanly
              into the observed tip
            - it can be given in the ask that approves fixes, on an Errand too
            - given with criteria fixes, it takes the head holding them from the launch that witnesses them (Task
              2.3.c), never from the session
            - a criteria-only fix approved with a stop and interrupted after its commit launches at the new head with
              the earlier marks, which the stop accepts unconfirmed; closure is read before and after that launch
            - it can be given at zero passes at any obligation level, `required` included; an Errand whose first
              source cannot run takes it through the driver's stop check, which `resolveReviewPolicy` reaches before
              source selection when no attempt exists, and no other route skips that review
            - an attested failed run still blocks it at that head, and an exempt or switched-off review is unchanged

    - `[ ]` **3.2.b What it survives and what ends it**
        - Build `test-first` (one behavior at a time):
            - it holds through its approved fixes and through a base move after which the head still lands what it
              accepted; the Candidate's advance no longer drops it (`consumeOwnerAcceptedTerminus`)
            - it holds through an edit and its revert that leave what would land unchanged
            - a difference ends it, a hand-resolved base merge included, and the session asks once
            - a stop that ended holds again wherever what would land is once more what it accepted, until a later
              starting point replaces it, since each comparison is fresh and runs from the latest starting point
            - at an unmoved head the same comparison decides, replacing the Errand's hold on `arc base drift`'s
              `movement: disjoint`
            - where no concluded read stands before it, its end owes a complete pass and not a read of the difference
            - a comparison that could not run is a retry
            - a finding an opted-in hosted reviewer posts on the pull request after the stop does not end it and is not
              taken in as a finding; the ended request's await is not reopened
            - a stop accepted while a look is pending at its head ends that look through Task 3.1.a's retirement, so
              closure no longer waits on it, `projectHostedReservationDischarge` no longer holds the lane on it, and the
              driver reads the stop before it returns `no-op` on an emptied source list; tested with the source list
              emptied and across a resume

    - `[ ]` **3.2.c What it covers**
        - Build `test-first` (one behavior at a time):
            - fixes given with it get no fresh read, and the criteria unconfirmed for them are accepted in the same
              record; no criterion is re-marked and the gates still run
            - fixes approved before or with it are still performed unless the Owner withdraws them in its ask
            - its ask and the merge ask under it say that a finding posted later on the pull request is not taken in as
              a finding, and that another complete pass can be taken (Task 3.3)
            - no result or report renders it as a clean review

### `[ ]` **3.3 An additional complete pass held by the change — D1.12**

- _Goal:_ The Owner's choice of another complete pass is stored at the ask that takes it and held by the change across
  heads, so publication and the merge refuse past it until a complete pass concludes at the head then current or a
  stop names it.

- _Note:_ Today's additional-pass readers are in `notes-review-orchestration-right-sizing.md` § Held for the
  re-audit.

    - Build `test-first` (one behavior at a time):
        - a new choice in `review/decision` held by the change survives a fix commit and a new session
        - closure reads it at publication and the merge; where the pass can run only on the pull request, the merge
          refuses and publication does not
        - a head moving while the pass runs makes its read stale and the pass runs again
        - a local result discharges the hold only once confirmed at its head after its receipt is written: the CLI
          records the confirmation, a new choice in `review/decision`, from the attest's last head check
          (`confirmTarget` after `publishAttestReceipt`) or from a replay at an unmoved head; a hosted completion is
          confirmed by its sealed observations (Task 2.5.b)
        - a stale result already recorded (`stale-target` with `receiptRecorded: true`) is retired as Task 3.1.a
          retires a look at an old head and discharges nothing; tested on both stale branches, a restart before the
          last check at an unmoved head and at a moved one, and a head moved after a confirmed result
        - the held decision is named in the launch that runs its pass; only a complete pass concluded at the head then
          current under that launch, or a stop naming it, discharges it, never a fix's read, a refused hosted
          completion, a stale attempt or a cancelled dispatch
        - a repeated decision for the same change, a retry and a reopen keep one hold
        - a stop given in an ask that names it ends the hold
        - it can be recorded after the lane has closed, by a stop too, and the merge then waits on its pass
        - after a stop that retired a pending hosted request, the pass's request is concluded by that request's review
          reported at or after it, or ends as a terminal failure, at that head and at a later head on the pull request
          (`earlierRequestGenerationsSettled`); both outcomes are tested, and a stop past the failure is Task 5.5's
        - under `incremental` routing a proved chain cannot close the lane past it; this replaces `reaches`
          (`native-extra-pass-reach.ts`) and `invalidAdditionalPassReason` (`review-additional-pass.ts`) on those paths

### `[ ]` **3.4 Criteria marks across a fix, a moved head and an amended design — D1.2, D1.13**

- _Goal:_ The author re-marks every criterion, each a mark, one evidence pointer and any named deviation, exactly where
  the design calls for it, each re-marking witnessed by a new launch, and an amended design part at a fixed head voids
  exactly the marks and criteria-read results that read its old text.

    - `[ ]` **3.4.a Re-marking at a moved head**
        - Build `test-first` (one behavior at a time):
            - the comparison carries and no fix's read runs: the marks carry, and the gates run at the new head
            - a criteria-only fix whose code-lane comparison carries still has its criteria read, and every criterion
              is re-marked at the new head, one unrelated to the finding included
            - a read of the difference runs, local or hosted: every criterion is re-marked at the new head
            - no read runs, the reads off or none able to run: every criterion is re-marked
            - the head moved between the marks and the first look: every criterion is re-marked
            - an accepted stop given with fixes: none is re-marked, and the ask says so
            - the launch witnessing a re-marking checks the marks and requests no gate run

    - `[ ]` **3.4.b An amended design part at a fixed head**
        - Build `test-first` (one behavior at a time):
            - the marks and criteria-read results of each criterion new, changed, moved to another locus or
              superseded are voided, a superseded criterion with unchanged text included, as derived from the artifact
              versions the two launches bound
            - a criteria read bounded to them runs at the same head under a new launch; where none can run, the
              author's marks are the only check, and the ask says so
            - the code pass stands, and the ask that follows the bounded read says it was given the earlier text

### `[ ]` **3.5 A hand-resolved base merge read before its push — D1.14**

- _Goal:_ A base conflict resolved by hand is committed, compared and read with its conflicted paths named before it
  is pushed, and its resolution and the alternatives set aside are disclosed at the stop that follows.

- _Note:_ The singleton's route for a hand-resolved merge is written into both workflows, before publication (Task
  7.1.a) and after it (Task 7.1.b). The readers that refuse a head ahead of the remote today are in
  `notes-review-orchestration-right-sizing.md` § Held for the re-audit.

    - `[ ]` **3.5.a A local read accepts a head ahead of the remote**
        - Build `test-first` (one behavior at a time):
            - `resolveReviewStatus` (`src/scripts/review-gate/status.ts`) accepts a head ahead of the observed
              remote one for a local read
            - an awaiting-merge Errand's `matchingOrdinaryErrand` no longer requires the recorded pull-request head
            - `resolveLocalPolicyTarget` (`runtime/local-correction-context.ts`) admits a head ahead of the open pull
              request's without a push remedy (`classifyCandidates`)
            - a host action still requires the exact remote head; a target accepted locally for a head proven ahead of
              the observed remote or the retained pull request head confers none
            - a diverged head, an unrelated one, or one with another claim, repository or base is refused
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

- _Goal:_ The exit criterion is shown on this phase's build through the commands it names.

    - Run scripted scenarios through a singleton's publication, checkpoint and merge commands and a full Errand's
      `arc review resolve` and `arc errand merge`: closure blocking an unfinished look and passing once it concludes;
      the comparison carrying a clean base move and ordering a read of a base deletion at a fixed head, given as Task
      3.1.d gives it; an accepted stop given with a fix through a clean base move and then a move that removes accepted
      content; and an additional complete pass across a fix commit and a new session.

    - Request `arc check segment` and record its result.

    - Record this phase's closing commit in the task's outcome as chunk 1A's build. Where chunk 2's review later splits
      the unit (Task 8.1), a singleton and a full Errand run the shipped sequence end to end on that commit, and chunk
      1A lands ahead only where both run.

## **Phase 4:** The Candidate leaves the singleton and Errand paths

_Purpose:_ Remove the Candidate record, its stored selections and its proof from the singleton and Errand paths,
make older records history, and end in-flight review state with its unit, leaving a stack member as it is.

_Mode:_ `layer` — closes on the head-bound model as the only model a singleton or an Errand uses, with a stack member
unchanged.

_Exit criterion:_ A scripted CLI landing of a singleton and of an Errand creates and reads no Candidate record and runs
no `arc attest`; a stack member's tests pass unmodified; the counting test passes on every vehicle; and teardown or an
Errand's close clears the unit's in-flight review state. The landing through the shipped workflows is Phase 7's exit.

### `[ ]` **4.1 Stored selections, Candidate refusals and the Candidate proof leave both paths — D1.15, D1.16**

- _Goal:_ A singleton's and an Errand's paths record no applicability selection, raise no refusal that exists only for
  the Candidate, run no `arc attest` or Candidate pre-publication composition, and use the comparison where the
  Candidate proof was, while a stack member keeps every one of them.

- _Rationale:_ Each behavior removed here takes the tests asserting it in the same commit, rewritten against the
  head-bound records or deleted with it, so the commit gate passes at every step.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[ ]` **4.1.a Inventory the Candidate-naming tests**
        - Classify each test case and shared fixture naming Candidate state as a singleton or Errand path, a stack
          member, or the record's own modules, then count the files that change; that count is the build's answer to
          the design's open question.
        - Only the first class changes.

    - `[ ]` **4.1.b The applicability selections**
        - Build `test-first` (one behavior at a time):
            - `arc candidate applicability resolve` refuses a singleton and an Errand at the request and the vehicle,
              and serves a stack member's selection
            - `resolveReviewApplicability`, `resolveReviewApplicabilityBatch` and `resolveCandidateApplicability` no
              longer record `covered`, `review-required`, `targeted-check` or `changed` for those vehicles
            - nobody is asked whether a review covers a moved head on a singleton or an Errand
            - both of the command's request families, a contribution offer and a Candidate-version selection, are
              refused for a singleton or an Errand before any Candidate read, write or staging; an exact stack member's
              request succeeds, and a member-shaped request for the wrong vehicle is refused

    - `[ ]` **4.1.c A singleton's publication boundary without a Candidate**
        - Build `test-first` (one behavior at a time):
            - a singleton's integration boundary takes a new version beside its two: one content-discriminated contract,
              built before the removals of Tasks 4.1.d to 4.1.g, naming the owner, head and readiness facts that replace
              Candidate authority, read by status, the publication claim and its replay, the checkpoint, reopen and
              recovery
            - publication (`inspectPublication` and `readPublicationCandidate` in
              `src/lib/work-unit/verbs/publish-store.ts`) and its claim (`integration-boundary/publication.ts`) take
              the new version and read no Candidate; the boundary's write guard and the publication replay writer
              accept it
            - `arc review pre-publication` writes the new version's readiness for a singleton where it writes the
              Candidate's today (`persistPrePublicationOutcome` in
              `src/handlers/review-pre-publication-persistence.ts`), and publication claims it with nothing seeded
            - publication's replay runs closure and the comparison again before it returns, never the earlier
              boundary alone
            - a head move or a racing evidence write still invalidates the publication claim
            - a Shipped singleton's refresh of a stale publication (`e107a84629`) runs on the new version, tested
              apart from a unit with a private delivery plan, which keeps its Candidate path

    - `[ ]` **4.1.d The checkpoint's refusals**
        - Build `test-first` (one behavior at a time):
            - `candidate-missing`, `candidate-record-moved`, `candidate-publication-stale` and
              `candidate-publication-boundary-staged` go with the record for those vehicles
            - `candidate-unexplained-delta` becomes the comparison, and `candidate-convergence-pending` the fix's
              read and its checks
            - the Errand merge's `bounded-review-residual` becomes the comparison, with no judgment asked
            - `hosted-reservation-pending` and `lifecycle-incomplete` stay, and the merge-time arms are unchanged
            - the private plan's refresh and the staged-boundary commit stay, tested apart from active publication,
              published resume and a Shipped singleton's refresh (Task 4.1.c)

    - `[ ]` **4.1.e A singleton's commands**
        - Build `test-first` (one behavior at a time):
            - a singleton's landing creates and reads no Candidate record: no `candidateId`, subject snapshot or
              digest, no `runAttest` (`src/lib/work-unit/verbs/attest.ts`) and no `refreshCandidateAuthorization`
            - `arc review pre-publication`'s Candidate composition and publish-ready mark do not apply to a singleton
            - a unit with a private delivery plan keeps both until the rebuild
        - The shipped workflows' `arc attest` and recovery's route through a Candidate (`src/lib/recover/audit.ts`)
          change in Tasks 6.4 and 7.1; until then the scripted landing of Task 4.1.g is the singleton's route.

    - `[ ]` **4.1.f The Candidate proof leaves both paths**
        - Build `test-first` (one behavior at a time):
            - singleton and Errand paths no longer call `projectGitCandidateApplicability`
              (`src/lib/work-unit/git-candidate-applicability.ts`); a stack member still does
        - Describe the Errand's carry proof (Task 3.1.b) in the outcome apart from the stored selections, since no
          Errand selection writer exists.

    - `[ ]` **4.1.g The scripted landing with no Candidate**
        - Build `test-first` (one behavior at a time):
            - with no Candidate present, a singleton runs local review, pre-publication, publish and resume, the
              checkpoint and the merge, and a full Errand runs local review, `arc review resolve` and
              `arc errand merge`, with no access to `review/candidate` and no Candidate-only remedy, the delivery
              tests serving as controls
            - two acceptance cases run through those commands: base adopts and reverts reviewed content at an
              unchanged head, and a hand-resolved conflict with a path absent from the difference's hunks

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
            - a redo after the upgrade takes logical pass numbers above every older stored attempt (Task 2.3.c), and
              the outcome set's rules hold (`review.outcome.local-generation-gap`)

    - `[ ]` **4.2.b A unit mid-review when this lands**
        - Build `test-first` (one behavior at a time):
            - a pending review is ended in place by the next review command and named in the next ask
            - that ask lists each older look with findings not disposed or an approved fix not made
            - its first ask shows the review terms before any fix read relies on them
            - an upgrade fixture with an older hosted thread still unanswered and an approved fix not yet made: the
              first ask names both, with the review terms

    - `[ ]` **4.2.c The changed shapes**
        - List every site that reads or writes `proposedVerification`, `approvedVerification` or a verified fix's
          applicability, and every remedy that asks for the approved scope in prose
          (`FIX_NOT_PERFORMED_INTERACTION_TEXT`, `recordedApprovalGuidance` in `respond-errand-context.ts`), eighteen
          files today across `src/scripts/review-gate`, `src/lib/delivery`, `src/lib/evidence-applicability`,
          `src/lib/work-unit/candidate-attestation.ts` and `src/handlers/delivery-execution.ts`, and class each as a
          singleton or Errand path, a stack member's or the Candidate's (Task 4.1); only the first class changes.
        - Build `test-first` (one behavior at a time):
            - every singleton and Errand site the inventory lists tolerates the fields absent while every writer still
              writes them, the interrupted-fix remedy (`FIX_NOT_PERFORMED_INTERACTION_TEXT`), the moved-head remedy for
              a resumed Errand (`staleErrandResponseEnvelope`) and a verified fix's applicability
              (`RespondVerifiedFixSchema`) included, and the report prints no scope
            - proposal, approval, and an interrupted Errand fix recovered through to settlement
              (`persistErrandResponse`), once directly and once through the moved-head refusal after its head moved, are
              tested through their normal command results; an older record's digest verifies as written, and both
              delivery-member bindings still require the fields
            - nothing is added to a design unit's or a full Errand's in-flight record: today's sweep
              (`createNativeLocalSourceSweepRecords`) reads a singleton's new in-flight record
            - a checkout holding only the launch kind's registration change (Errand `11c13ddb`) reads a launch this
              build wrote, and its projection succeeds, before any later boundary or decision shape is written
            - an older checkout holding the launch kind's registration change stops on a newer build's published
              integration or new decision choices, with updating its CLI among the remedies (Errand `11c13ddb`)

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
            - it runs from real command entry points, linked worktrees, both review lock helpers and source
              materialization included, and reads afresh after a direct store write and after a hosted receipt that
              arrives behind an earlier observation; two owners at one head stay apart

### `[ ]` **4.4 In-flight review state ends with its unit — D1.18**

- _Goal:_ At `arc teardown` and an Errand's `arc errand close` or `abandon`, the unit's in-flight review state and its
  hosted-request owner entries leave the clone's Git common directory, as do archived owners' ended records, without
  taking another owner's pending look, a live or unreadable owner's records, or a source another live review holds.

- _Note:_ Each namespace and older shape a terminal act may remove is listed in
  `notes-review-orchestration-right-sizing.md` § Held for the re-audit.

    - Build `test-first` (one behavior at a time):
        - the terminal act ends its own pending looks first, through Task 3.1.a's retirement, then removes their records
        - a local preparation interrupted after it published its execution and materialized its source and before it
          recorded its pending attempt (`core/local-prepare.ts`, `runtime/local-prepare.ts`) was never admitted: the
          terminal act ends it under its exact owner and removes it, tested with no retry first and with a shared source
        - a physical record is removed only once its project, owner and operation are read and durable outcomes prove it
          ended; one whose ownership or evidence cannot be read stays, and pins are checked before an execution record a
          sweep needs goes
        - the terminal entry points with exact-owner authority are teardown, its replay after the branch is gone
          (`86e21c472a`), and an Errand's close and abandon, full and partial, each with what it may remove
        - a partial Errand's successful exit sweeps archived owners' ended records across the repository, which its
          path (`partial-settle-runtime.ts`) does not today, and a live owner of the same name keeps its records
        - an archived owner's ended in-flight records are removed; its pending look is kept, an archived unit awaiting
          its merge included
        - a live owner's and an unreadable owner's records are kept, and a record a pinned source depends on is left to
          the sweep
        - a review source another live owner's unfinished review holds stays (`createNativeLocalSourceSweepRecords`)
        - the hosted-request owner index (`HostedRequestOwnerIndex`) deletes an exact owner's entry under the lock that
          reserves it, a replacement entry stays, a cleanup that cleared one namespace finishes on retry, and a request
          replayed after teardown is a new request
        - stored review records stay and archive with the unit
        - a crash before removal, or a teardown in another clone, leaves the state where it was
        - a late local attestation or hosted result during cleanup, a crash after ending an attempt and before removing
          it, and an exact-owner retry after the branch or worktree is gone; a refused terminal act leaves review state
          alone, and another owner with the same operation ID keeps its source

## **Phase 5:** One ask per look and a lane that ends by itself

_Purpose:_ Give the review lane its new behavior: both reads by default, the read-source rule for every read, one ask
per look carrying everything after the fixes, a fresh read per fix, and a lane that ends on its bar. Each change to
code a stack member shares states the singleton's and the full Errand's behavior and keeps the stack's branch.

_Mode:_ `slice` through Phase 7 — closes on a landing that runs end to end on each vehicle through the two workflows,
with the CLI carrying every step between asks.

### `[ ]` **5.1 The reads and the read-source rule — D2.2**

- _Goal:_ After the launch, the criteria read and the code pass read the same head and share one ask; each later
  read goes to a local source that can run, else a complete hosted pass where the vehicle has a pull request and its
  request is admitted, else only an accepted stop; and a review under way when the source list is emptied holds.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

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
            - a host that cannot be reached once the repository is known blocks a local review; a failure while the
              repository is being found gives a local-only target with no pull request, as today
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
            - the first source reservation and a later read's source are chosen apart: where a local range read
              cannot run, the read is an explicit complete hosted pass admitted through Task 2.5, never a chunked pass
              turned whole by itself, and a source safely unavailable is told from a recorded attempt that needs action
            - a hosted request refused at admission and one refused at completion are tested apart
            - a criteria fix whose reader can no longer run after its approval: the launch at the head holding the fix
              witnesses that it was made, and the ask says it had no read

    - `[ ]` **5.1.c A review under way when the source list is emptied**
        - Build `test-first` (one behavior at a time):
            - closure reads every look the launches name for the change (Task 3.1.a), not the list as it stands,
              before publication and the merge
            - a pending look, or one whose findings have no performed response, keeps an Errand's publication and
              merge closed as it keeps a design unit's
            - an Errand's status tells a look open at the exact head from review merely owed, and its route stops on
              the first where `run-errand` completed the lane on a `no-op` resolution

### `[ ]` **5.2 One ask per look — D2.5**

- _Goal:_ Each look that leaves something to decide ends in one ask carrying its dispositions, what follows the fixes,
  any stop's base and cost, each cancel and each local code read's disclosure line, and a later ask arises only on the
  reasons the design names.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[ ]` **5.2.a What the ask carries**
        - Build `test-first` (one behavior at a time):
            - the dispositions, with the two reads' counts shown apart
            - each fix's read, the next look, and at the last allowed pass the choice at the ceiling where Task 5.4.a
              calls for one
            - where it offers an accepted stop, the base that stop takes and what the fixes would otherwise trigger
            - each local review cancelled before a result
            - after publication, whether each fix changes a shipped outcome or adds a deferral
            - the disclosure line of each local code read in the look, and any run refused because its evaluator
              received the author's reasoning, to accept or rerun; a criteria read and a hosted read show none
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
            - an ask has a reference and a revision; each group and finding maps back to its read and the finding's
              stable identity, and a reply to an earlier revision after a one-finding change is refused

    - `[ ]` **5.2.c When an ask is raised again**
        - Build `test-first` (one behavior at a time):
            - a fix lands outside the findings' scope or grows past what was approved
            - a fix's read finds its finding unresolved, and the finding comes back to be disposed again
            - a new finding appears, or hosted delivery is ambiguous during a fix's read
            - the reader a fix's read was approved with can no longer run, and its replacement would be a complete
              hosted pass or a stop
            - a hosted fix read's completion is refused and its replacement would pass the ceiling: the ask carries
              the ceiling choice (Task 5.4.a), tested across a resume
            - a fix's local read is refused because its evaluator received the author's reasoning: the ask offers
              accepting that result or a rerun (`checkLocalAttestDisclosure`), each tested in a fix round
            - nothing else raises one through the fixes' reads
            - a replacement local source within the approved terms raises no ask

    - `[ ]` **5.2.d The review terms shown once**
        - The terms come from project policy and are shown at the last task approval for a design unit and at the
          change gate for an Errand; the Owner is asked again only when review would leave them.

### `[ ]` **5.3 Fixes and their reads — D2.6**

- _Goal:_ Every approved fix gets the read the comparison calls for under the review terms, with no verification
  scope per fix, a performed fix keeps its approved target's diff base, and a fix that grows stops with the Owner's
  four choices.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[ ]` **5.3.a The fix's read**
        - Build `test-first` (one behavior at a time):
            - the fix's read is the read Task 3.1.d gives: with base unmoved since the last starting point, the
              fix's own change less any edit base already holds, and where base moved, the whole difference; it is
              authorized by the review terms with no new approval
            - it reports on what it was given and carries forward no finding outside it
            - a repair that did not hold shows as a new finding citing the original; a hosted finding that repeats a
              local one gets the citation when the session verifies it
            - `incrementalBasis` (`review-next-pass.ts`) no longer returns `null` under `full-final` for a converged
              nonbehavioral fix, and `buildIncrementalCorrectionScope` no longer unions inherited findings where
              `resolveCoverageChain` refuses a scope that omits one
            - an accepted stop given with the fix approval declines it
            - a second bounded read with findings apart from the first's closes on the original complete pass
            - a minor-only fix under `full-final`; a code fix base already holds carries, and a criteria fix base
              already holds still gets its criteria read

    - `[ ]` **5.3.b Scope and base of a performed fix**
        - Build `test-first` (one behavior at a time):
            - no verification scope is approved per fix; `arc check` selects what a fix needs, and the merge gate is
              requested only where a head is published and at the checkpoint, never per fix or forced
            - the second request reuses the first's pass only where the checks are cacheable and the key matches
            - the performed response's new target keeps the approved target's diff base (`consumeFixAuthorization`)
            - in one change on these vehicles, the writer stops proposing `proposedVerification`, a new approval's
              digest omits `approvedVerification`, the interrupted-fix and moved-head remedies ask for no scope, a
              verified fix carries the `arc check` result as its evidence and no applicability, and every site Task
              4.2.c lists stops using them as live policy, while the integrity checks of records written with them keep
              reading them (`validateFixAuthority` rebuilds the digest through `createFixAuthorization`, and both
              delivery-member bindings); a stack member's sets keep them

    - `[ ]` **5.3.c A fix that grows**
        - Build `test-first` (one behavior at a time):
            - the stop offers approving the wider fix, rejecting the growth, deferring it to a design unit, or
              promoting the Errand
            - promoting a full Errand ends its review: its looks become history, the promotion's ask lists any
              approved fix not yet made, and the unit's review starts over under its own binding
            - a full Errand awaiting its merge can be promoted (`promoteOrdinaryErrand` accepts only an open one
              today): its pull request is closed, and the promoted unit's own is opened in Task 6.2.a
            - kept work transfers and the old lane retires

### `[ ]` **5.4 What ends a review lane — D2.7**

- _Goal:_ A lane ends by itself when a complete pass has no critical or major code finding and its fixes' reads are
  clean; at the last allowed pass the ask offers only what can run and count; the Owner sees one counter; and one
  cause drawing findings in three consecutive looks stops.

    - `[ ]` **5.4.a The bar and the ceiling**
        - Build `test-first` (one behavior at a time):
            - the bar counts the code pass's critical and major findings only; a criteria read's findings make no
              lane progress, so a clean code pass beside a major criteria gap, fixed and read clean, meets it
            - a lane meeting the bar ends wherever the ceiling stands, with no ceiling ask
            - at the last allowed pass, minor findings get a disposition ask, with the ceiling choice only where a
              required complete hosted read would pass the ceiling; tested at the ask, not only at closure
            - at the last allowed pass with a critical or major finding, the ask offers another complete pass or an
              accepted stop, and under `incremental` routing also closing on the fixes' local reads
            - a hosted pass whose request would not be admitted is not offered
            - where a fix's read would be a complete hosted pass past the ceiling, the findings ask carries the ceiling
              choice whatever the findings' grade
            - a refused hosted completion does not meet the bar, and consumes a pass with no coverage
            - after a refused hosted completion the next read follows D1.6: with an earlier starting point and a local
              source that can run, a local read of the difference, at the last allowed pass too; a refused held pass
              runs once more as the one fresh read; otherwise a complete pass, run below the ceiling, and at it the
              ceiling ask, not `select-coverage`, which `resolveReviewPolicy` returns before its ceiling decision today
            - after one retarget that stays, the next admission stops with the repair named, and restoring an accepted
              base lets it admit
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
            - only the Owner's explicit decision on the cause restarts the count; it is stored with the dispositions
              approved at that ask, as an optional member of the approved disposition record beside the `cause` key,
              and a later session reads it
            - the current look's proposed dispositions count at its own ask (`materialTrend` takes the proposal), so the
              third look's ask names the stop before any fix is released
            - consecutive minor findings, a clean look between, and an approved fix that leaves the streak standing
            - the shipped trend rule still fires as today

### `[ ]` **5.5 A local review cancelled before a result — D2.8**

- _Goal:_ A cancel marks its attempt with a decision written before the ended outcome, so the attempt blocks neither
  another source nor an accepted stop, its approval stays good for one replacement on unchanged terms, and any
  attestation after the mark is refused, while an attested `failed` run still blocks and a hosted terminal failure
  no longer blocks a stop.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - Build `test-first` (one behavior at a time):
        - a new choice in `review/decision` marks the attempt before the ended outcome, which keeps its shape
          (`terminal-failure`, `consumedPass: false`)
        - the policy driver reads the mark from the unit's decisions on a singleton and an Errand, an Errand's supplied
          attempts included (`bindReviewPolicyEvidence`); a stack member keeps today's cancel
        - attestation refuses a marked attempt, and a failed attestation arriving between the cancel's writes is refused
        - a cancel interrupted between its writes finishes when run again; releasing the source and its retry are named
          apart from writing the outcome
        - mark, outcome and release are separately recoverable steps under the local review lock: a failure after the
          outcome write finishes through the public cancel command without releasing another owner's source
        - one replacement is enforced at admission, a cancelled dispatch is no complete pass, and a cancel releases no
          held additional pass
        - an attestation and a cancel racing in either order, and a replacement cancelled twice that cannot reuse the
          original approval
        - an older build's sweep reads a cancelled look's outcome as it reads a failed run's
        - the approval stays good for one replacement that keeps every term `conditional-retry-contract.ts` compares;
          changing any is a new ask
        - an attested `failed` run still blocks another source and a stop at that head
        - a hosted request ended as a terminal failure blocks no accepted stop on a singleton and an Errand, and a stop
          naming a held pass ends it there, the adapter failing later requests on the pull request included; otherwise
          the failure blocks at that head as today (`resolveReviewPolicy`)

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
            - an inventory pairs each result (the launch, local and hosted request and await, reduce, respond, wait,
              the checkpoint and the merge, with their terminal and refusal arms) with the command line and input, or
              the opaque reference and its lifetime, that it names

    - `[ ]` **6.1.b The launch sizes its own target**
        - Build `test-first` (one behavior at a time):
            - the launch sizes its target with no command before it, and the same sizing is available before the
              author's check
            - the launch checks a pending capture and an unmet or changed criterion, and requests no gate run
            - the sizing result gives the launch its expected head, and sizing again after an author's fix is exercised

    - `[ ]` **6.1.c The fix round carried by one reference**
        - Build `test-first` (one behavior at a time):
            - one operation reference carries a fix round through fixing, verifying, recording and re-entering
            - the response command prints the fix's commit message and returns the lane's earlier rejections
            - a concluded hosted pass on an older head stays readable, its findings disposed against its own target,
              and they go through response and re-entry with the current head's fix or next read computed

    - `[ ]` **6.1.d Waits, pauses and readings**
        - Build `test-first` (one behavior at a time):
            - a status that says review is owed states the obligation level
            - a hosted wait returns the check state, and a machine wait a handle with a deadline and progress
            - an Owner decision is a typed pause answered by reference, Task 5.2.b's ask reference, not by echoing
              the offer
            - each review result gives a short reading first, with JSON behind a flag
        - An Errand's entry request is composed as now until `review-request-contracts` lands; the dispatch carries
          every request after it.

### `[ ]` **6.2 Publication, the change request and the landing asks — D1.2, D2.4, D2.9, D2.12**

- _Goal:_ One verb opens the change request, the design reaches both fresh reads through the brief with no committed
  copy by default, and the publication ask and an Errand's merge ask show the last local review's disclosure line from
  its receipt in each of its three renderings.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[ ]` **6.2.a The change request and the design**
        - Build `test-first` (one behavior at a time):
            - one verb opens the change request from a title file and a body file, where results answer
              `create-change-request` today
            - both fresh reads are given the stored design, both halves of a layered design included
            - `storage.track_design_docs` defaults to `none`, and `specs` stays an opt-in
            - no unit with a private delivery plan meets the new default before the rebuild, since delivery is paused
              until then
            - the publication step reads each design part, commits the optional export and checks the exact tree it
              pushes
            - the verb finds a change request by its head branch, not by the head's SHA alone
            - before it opens the change request, the verb runs closure and the comparison against the tip observed
              then, and refuses as publication does; an Errand pushes only once they pass, and its change request
              opens at the pushed exact head
            - a promoted Errand's unit opens its own change request at the closed one's SHA, which is neither reopened
              nor taken (Task 5.3.c)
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
            - an interruption before and after that write, and a checkpoint after the archive that calls for another
              read

### `[ ]` **6.3 Reopen, the archive and the merge's closeout — D2.10, D2.11, D2.12**

- _Goal:_ A singleton reopened with no task resumes at the reads with nothing reset and asks publication again,
  completion notes are required only on a deviation, the checkpoint runs the reconcile it plans and states the review
  facts, and the merge calls closeout.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[ ]` **6.3.a Reopen**
        - Build `test-first` (one behavior at a time):
            - a no-task reopen of a singleton returns to the first workflow and no longer resets the integration
              boundary to `candidate-review-pending` (`src/lib/work-unit/verbs/reopen-store.ts`)
            - the comparison runs at the resumed publication, at an unchanged head too
            - putting the pull request back before people is a publication, asked like any other
            - reopened with a task, the unit goes through execution and verification as now
            - a publication approval given before a reopen is unusable after it, even with a kept pull request at the
              same head

    - `[ ]` **6.3.b Completion content on a deviation only**
        - Build `test-first` (one behavior at a time):
            - `missing-completion-notes` (`readiness-artifact-facts.ts`) is reported only when the unit's last launch
              records a deviation, a supersession or a deferral, or a launch or stop since publication records a fix
              that changes a shipped outcome or adds a deferral
            - tested with the section missing for a walk naming a deviation, one met as planned, a fix after
              publication with every criterion met as planned, and one given with a stop, each read again on resume
            - otherwise the archive composes from the criteria marks and the pull request's description
            - the rule applies at both readiness callers (`lifecycleArtifactFacts`), and malformed content still
              refuses
            - a fix after publication that changes a shipped outcome or adds a deferral before the archive runs the
              alignment check and refreshes the release notes and the pull request's description, tested apart from a
              Shipped unit's erratum

    - `[ ]` **6.3.c The checkpoint and the merge**
        - It consumes Task 2.6's gate evidence, Task 3.1's order and Task 3.5's push barrier, and names which
          reconciles run by themselves, where they stop for a conflict or a release, and how they re-enter after a
          moved head.
        - Build `test-first` (one behavior at a time):
            - the checkpoint runs the reconcile it plans and shows the host's review
            - its result states closure, the comparison's verdict and any held pass
            - its host reads are shared with status under one wait policy
            - the merge calls each vehicle's closeout, retried after the host already merged; under
              `with-integration` the archive comes before the checkpoint, whose `lifecycle-incomplete` remedy runs it,
              and `manual` is unchanged
            - a fix after publication beyond an erratum is named at the merge ask

### `[ ]` **6.4 Session start and recovery follow the split — D2.1**

- _Goal:_ For a singleton, session start and recovery select the first workflow until publication is approved, as the
  integration boundary records it, and the second after, so an interruption between the approval and the push
  resumes at the push; neither asks for a Candidate, and a unit with a private delivery plan keeps today's route.

- _Note:_ The two workflows' file names and their stored workflow values are the build's to choose; stored values
  already written keep their spelling.

    - Build `test-first` (one behavior at a time):
        - one mapping from the boundary's and the task list's state to the workflow value, the installed file and its
          first step, which Tasks 7.1.c and 7.3.d use; a unit with a private delivery plan keeps verification,
          attestation, preparation and terminal integration through `verify-design-unit`
        - the singleton boundary's states and transitions, approval before the push and withdrawal after approval
          included, select each workflow on Task 4.1.c's version; the task guard, subject resolution and the status and
          recovery readers change together (`runStoreReopen`)
        - `sessionTypeAcceptsWorkflow` (`src/commands/status/schema.ts`) admits each new workflow for its session type
        - recovery reaches the first workflow without proving a Candidate (`candidatePrepublicationProjection` in
          `src/lib/recover/audit.ts`)
        - a session interrupted between the publication approval and the push resumes at the push, which runs closure
          and the comparison against the tip observed then before it pushes, routes a difference to its read, and
          routes a conflict to the reconcile before publication (Task 7.1.a), with publication asked again
        - a reopened unit with no task returns to the first workflow, whether or not it kept its pull request
        - a unit with a private delivery plan keeps today's route

### `[ ]` **6.5 Measures from command results — D2.14**

- _Goal:_ The command results that already know them carry D2.14's counts — a merge approval asked again, an
  overlapping reconcile, the elapsed time of a local new-head check on a tree the host's CI also ran, and the
  overlapping base merges between two fix rounds — so a landing report copies them instead of reconstructing them.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - Build `test-first` (one behavior at a time):
        - each count appears in the result of the command that observes it, with its producer, the event it is taken
          at, its units and its dedup identity
        - a local elapsed time is matched to the host run's tree, or the tree's absence is reported
        - reused checks, a retried merge approval, and one base merge between two fix rounds
        - `arc check new-head`'s result gains the invocation's elapsed time, matched to the host's run by tree

### `[ ]` **6.6 Landings end to end on each vehicle**

- _Goal:_ Scripted landings show the sequence end to end on each vehicle and source configuration, and the
  review suites this unit rewrote or added hold time limits derived from their measured durations.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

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
            - a criteria fix approved with code review on, then code review turned off, still gets its criteria read,
              and a layered design's criteria read records both parts, each through the assembled landing
            - a clean singleton with a tracked spec copy under `manual` interlocks counts release stops apart from
              review asks, its verification having changed no tracked file
            - a hosted-only singleton on which neither read finds anything asks twice, publication and merge
            - a partial Errand pushes and closes with no review step and never reaches review dispatch
            - each scenario asserts the count and the kind of the asks, and runs through scripted CLI entry points,
              independent of Phase 7's text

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

### `[ ]` **7.1 Two workflows split at publication — D2.1, D2.3, D2.12, D2.14**

- _Goal:_ A singleton runs one workflow to the publication ask and one after it, each under 39,000 bytes with no
  dispatch table, while `prepare-design-unit` keeps only the private-delivery-plan route until the rebuild.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[ ]` **7.1.a The workflow to the publication ask**
        - First list the prose rechecks and stops in the texts it replaces, each classed as CLI-enforced (dropped; the
          verb's result governs), host-enforced (kept as the host's) or the Owner's authority (kept) (D2.12).
        - The gates, the author's check on the in-scope path, the criteria walk as a mark, one evidence pointer and any
          named deviation per criterion with an unmet criterion stopping there, the launch and both reads, the look's
          ask, and the fixes with their reads.
        - The verification task holds the reads owed before publication and their fixes' reads, and closes at the
          publication ask; a hosted code pass and its fixes belong to the workflow after publication. The verification
          report is not a stop; verification that changed tracked files keeps its approval before the reads.
        - Sizing, then the marks, then the launch: the unmet-criterion stop comes before admission, and a head moved
          after the marks takes the launch's re-marking remedy.
        - Release notes and completion content are composed before publication. Where the criteria walk recorded a
          deviation, a supersession or a deferral, the alignment check runs first and completion notes are required
          (D2.11), tested apart from a fix after publication (Task 7.1.b) and a Shipped unit's erratum.
        - The gates run through `arc check` with no forced run, so a pass for identical content counts (D2.6);
          `verify-design-unit`'s `arc check gate merge --force` is not carried over.
        - A base conflict before the first publication ask: the resolution and the alternatives set aside go to the
          Owner before its commit, then the comparison, the read it calls for, and the publication ask again (Task
          3.5).
        - Replaces `verify-design-unit` and the singleton's part of `prepare-design-unit`.

    - `[ ]` **7.1.b The workflow after publication**
        - First list the prose rechecks and stops in `integrate-design-unit`, classed as in Task 7.1.a.
        - The push and the pull request, the checks on the published head, the archive and the merge in the
          cadence's order, a hand-resolved base merge read before its push, and the landing's measures reported from
          the transcript and from command results.
        - A resumed push starts from the publication command, which runs closure and the comparison again, never
          from a bare push. A conflict it finds before the first push takes Task 7.1.a's route: the resolution and
          the alternatives set aside go to the Owner before its commit, then any owed read, and the publication ask
          again.
        - A fix after publication that changes a shipped outcome or adds a deferral runs the alignment check and
          refreshes the release notes and the pull request's description (D2.11).
        - Replaces `integrate-design-unit` for a singleton; `integrate-design-unit` lands no larger than its recorded
          size.

    - `[ ]` **7.1.c The routes into them**
        - `process-task-loop`'s route after the last task, with the review terms at its approval.
        - `session-init`, `session-recover` and `strategy-session-operations`: the route to the two workflows with no
          Candidate, and § Disposition-Approval Release scoped to the vehicle, a stack member keeping today's rule.
        - `strategy-work-organization`'s state table and the QUICK-REFERENCE template's lifecycle lines point a
          singleton to its publication workflow.
        - Every reference to the workflows they replace and their step anchors, in templates, stage generation,
          lifecycle workflows, methods and handoff, resolves after staging. The task template's verification task and
          this list's Phase 8 point to the singleton's first workflow, since a singleton has no `arc attest` after
          Phase 4.
        - The read budget is checked from the staged tree: each new workflow is under 39,000 bytes, asserted on its
          own, and the budget record's entries are reconciled for files that move.

### `[ ]` **7.2 The Errand's review before publication — D2.1, D2.12**

- _Goal:_ A full Errand's push moves behind its review, with the code pass reading its local head and the push and
  pull request coming at publication, which the change gate releases after a clean look and a look's ask carries
  after findings, while § Ship — partial protection is unchanged.

    - `run-errand` § Ship — full protection, and `code-review` § Errand stop; `run-errand` lands no larger than its
      recorded size.

    - A full Errand's routes: a local read before the push, a hosted pass after the pull request opens, review off, and
      a zero-pass accepted stop, with a pending review and a held pass owed at the acts that owe them. The review terms
      come at the change gate.

    - A hand-resolved base merge follows Task 3.5.b; the early-exit checkpoint push stays under the push interlock; the
      landing report gives the landing's measures.

    - First list the prose rechecks and stops in § Ship — full protection, classed as in Task 7.1.a.

    - Step 5's recheck under an accepted stop is the closure and comparison `arc review resolve` states at the merge
      ask (Task 3.1.c), and Step 6's is the merge verb's (`mergeErrand`, D1.7); host blockers stay.

    - A clean full Errand publishes on its change gate's approval with no ask of its own; a look with findings carries
      publication in its one ask. Its gates run through `arc check` with no forced run, as in Task 7.1.a.

### `[ ]` **7.3 The review methods — D1.2, D1.8, D2.2, D2.3, D2.5, D2.6, D2.7, D2.12, D2.13**

- _Goal:_ Each review method says what the design says and leaves to the CLI what it carries, so the text that
  remains is judgment.

- _Approach:_ Scope each change to the vehicle or activity it governs; a stack member's instructions and planning
  review's rounds and approvals stay.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[ ]` **7.3.a The code-review family**
        - `code-review`: the findings round's one ask and the hand dispatch removed (a private delivery plan keeping
          it); § Author check on the in-scope path; § Chunk gate sized and bound by the comparison's difference and
          each conflicted path.
        - `code-review` § Stop line and § Errand stop: their prose rechecks and stops listed and classed as in Task
          7.1.a; the accepted stop replaces them, and a finding posted later on the pull request no longer voids it.
        - `code-review-author`, `review-chunking` § Completeness and the seam, and `pull-request-format`: local gates,
          not CI, precede publication.
        - `code-review-standard`: the fix read for these vehicles in place of the predecessor range.

    - `[ ]` **7.3.b The review model and its rounds**
        - `review-model`: fix reads, the lane's end, the recurrence count beside § Trend, and § Successor passes on
          reading a planning review's counts (cut-back, a bar that does not scale, counts read by origin).
        - `adversarial-review`'s recommendation for fix-check rounds: a finding that only adds a member to a list a
          stated rule and a census govern is fixed by pointing at the rule, and the recommendation is to stop.
        - `review-triage` (one ask, fix reads under the review terms), `review-response` (no verification scope per
          fix, a fix that grows) and `disposition-report` (the next look and the ceiling choice).
        - `review-triage` and `planning-review` already carry the findings rule and how an accepted or
          left-to-the-build finding is recorded; their text stands.

    - `[ ]` **7.3.c The criteria read**
        - `verification-review` and `validate-criteria`: the criteria read by default, the identity digest the
          launch computes, and each entry's named deviation, or none.
        - `adversarial-review` § Pass record: a criteria record is written at the first ask after its read returns,
          or after publication when it returns, before the archive, with its launch as its identity; it lands no
          larger than its recorded size.

    - `[ ]` **7.3.d The lifecycle methods**
        - `archive-design-unit`: completion notes only on a deviation, and a fix after publication beyond an erratum
          under § Post-`Shipped` errata convention.
        - `reopen-design-unit`: a no-task reopen resumes at the reads.

### `[ ]` **7.4 Rules, strategies and the throughline's shipped home — D1.2, D1.7, D1.9, D1.14, D2.3, D2.4**

- _Goal:_ The rules and strategies state what the design says in both copies where the package ships them, and
  `strategy-integration` carries the throughline, the rule for a moved head, its four limits and the two residual races
  without depending on the ADR.

- _Note:_ Workflows, methods and framework rules change in the package source and reach this repository's copy by the
  sync, covering the source or template, its rendered copy and the manifest, with project overrides kept;
  `DEV-RULES.PROJECT` changes in this repository's copy only.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[ ]` **7.4.a The rule files**
        - `DEV-RULES.ARC` § Review finding mutation guard (the author check takes the in-scope path) and
          § Review-Increment Invariant (a hand-resolved merge read before its push).
        - `DEV-RULES.PROJECT` § Hosted CI before verification attests: the hand dispatch goes, except for a unit with
          a private delivery plan.
        - They land with the workflow cutover, before the first run of the new workflows; the Errand's author check
          keeps its disposition approval, and the settled-design-unit exception and the Owner's gate for a design
          question stay.

    - `[ ]` **7.4.b The strategies and the configuration**
        - `strategy-integration`: the throughline, each fix getting the read the comparison calls for; the rule for a
          moved head with its four limits and the two residual races; the statement that head movement does not by
          itself void prior coverage and the stop discipline where integration runs, each with its regression case.
        - `strategy-state-storage` and `arc-config.yml`: `storage.track_design_docs` defaults to `none`; this
          repository's setting changes from `specs` to `none`. The runtime default comes from Task 6.2.a's schema
          change, checked three ways: an absent key resolves to `none`, an explicit `specs` stays, and this repository
          sets `none`.
        - The coverage statement's regression case is a carried moved head, and the stop discipline's a late
          reviewable difference at the same head whose continuation refuses the merge.

### `[ ]` **7.5 The throughline ADR and the ADR-029 and ADR-034 amendments**

- _Goal:_ The new ADR records the throughline and the decisions the design lists for it, and the two amendments record
  how the agent's and the human's authority is exercised under it, each delivered with the change that completes the
  unit.

- **Additional Context:** `strategy-adr-methodology.md`

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[ ]` **7.5.a The throughline ADR**
        - What must hold, the sequence for one change, and who decides, with the alternatives turned down, and each
          decision the design lists for it; a fix's read is the read the comparison calls for.

    - `[ ]` **7.5.b The amendments**
        - ADR-029: the author check's path and a lane that ends by itself under its third item; the hand-resolved
          merge's terms; the displacement of its second item's bounded applicability judgment, and of item 5's
          exclusion of a fix-carry proof, for an Errand and a singleton; why the delivery design held an unproved
          residual for the Owner's `covered` selection, and that a mandatory read of an unproved difference meets
          the same concern.
        - ADR-034: its 2026-09-10 amendment's per-fix verification scope, displaced for an Errand and a singleton.

### `[ ]` **7.6 A landing through the two workflows** — validate exit criterion at segment scope

- _Goal:_ The exit criterion is shown on the unit's build through the two workflows, not only by scripted CLI runs.

    - Cite or rerun Task 6.6's scenarios and vehicle matrix on the exact build, and record that build.

    - Run a clean singleton through the two workflows to its merge on a scratch project, resuming a session between the
      publication approval and the push, and a partial Errand through `run-errand`; record the asks raised, the two
      clean review decisions, release stops counted apart, the landing measures and each workflow's size.

    - Run a clean full Errand through `run-errand` to its merge and record its two asks, the change gate and the merge.

    - Run a full Errand under an accepted stop with a non-blocking post on its pull request before the merge approval
      and another after it; neither returns it for a new offer.

    - Resume a singleton between the publication approval and the push after base removed content its reads covered:
      the resumed push routes the difference to its read before it pushes.

    - Request `arc check segment` from the unit's checkout on its intended range, and record its result.

## **Phase 8:** Verification

### `[ ]` **8.1 Complete verification** — load and follow `verify-design-unit.md`

- _Note:_ The build's review follows `spec-review-orchestration-right-sizing.md` § Boundary and build shape: chunks 1A,
  1B and 2 by design decision, a seam read across them, and where chunk 2's review again finds many plan-level problems
  in new places, the split check on Task 3.6's recorded commit.

---

## Success Criteria

- `[ ]` A clean singleton landing with a local review source, where verification changed no tracked file, reaches its
  merge on an end-to-end run with two review decisions, publication and merge; under a `manual` commit or push
  interlock each release keeps its own stop, counted apart.

- `[ ]` A partial Errand lands as today on an end-to-end run, pushing and closing with no review step and no ask
  beyond its project's push interlock.

- `[ ]` A look with findings ends in one disposition ask, and no further review ask is raised through the fixes'
  reads except for a fix outside the findings' scope or grown past approval, a fix's read finding its finding
  unresolved, a new finding, a lost approved reader whose replacement is a complete hosted pass or a stop, a hosted
  fix read whose delivery is ambiguous, a refused hosted fix read whose replacement would pass the ceiling, or a fix's
  local read refused because its evaluator received the author's reasoning.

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

- `[ ]` On a singleton and an Errand, a local review cancelled before a result blocks neither another source nor an
  accepted stop at that head, an attested `failed` run still blocks, and an attestation after a cancel's mark is
  refused.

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

- `[ ]` A clean full Errand landing asks twice, at its change gate and its merge, beyond any release stop under a
  `manual` interlock, and a look with findings carries its publication in one ask.

- `[ ]` No step of the two workflows, `run-errand` § Ship — full protection, or `code-review` § Stop line and § Errand
  stop rechecks what a command checks before it acts; each listed recheck is dropped, or kept as the host's or Owner's.

- `[ ]` No landing forces a run of a check whose inputs already passed.

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
