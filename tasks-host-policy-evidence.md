# Task List: Host Policy Evidence

- **Design:** `spec-host-policy-evidence.md`

---

## **Phase 1:** The host's verdict and the branch's rules

_Purpose:_ Build the host reads and the one decision over them that every landing step will use, and settle each before
anything depends on it. Only `arc review merge-method resolve` changes for a person here. Source paths in this list are
under `packages/arc-framework/src/`, and "outside a delivery" is the design's limit on every change. In every phase, a
task that changes a result also changes what states that result today: its schema, its count, its text output and the
tests that expect it. A retry command that a changed result prints repeats the operation that failed, with its input and
options, wherever ARC builds that result, and a test runs every printed command as printed.

_Mode:_ `layer` — closes on a complete set of host reads, with one decision over them, that every landing step can use.

_Exit criterion:_ Through fakes of the ports, every verdict and finding in the design gives the decision it lists.
Through the GitHub adapters, two open pull requests on this repository, one blocked and one that can merge, give what
GitHub shows for them.

### `[ ]` **1.1 Pin what a delivery reads and returns — D1, D2, D6**

- _Goal:_ From here on, a change to what a stacked delivery reads, in what order, or what it returns fails a test.

- _Note:_ These tests are written against the code as it stands and stay as written. One that has to change later is a
  finding, not an update.

    - A runner that records every `gh` request covers a member's review status, a delivery's own review status, its
      checkpoint, `mergeIntegration` at stack position `top`, and the `resolveMergeMethod` call in
      `handlers/delivery-execution.ts`. Each case holds the requests in order and the result, with its
      `policyFingerprint` where it has one.
    - `checkpoint-delivery-composition.test.ts` and `delivery-member-checks.test.ts` have fixtures to start from.

### `[ ]` **1.2 The host's verdict and what it decides — D1, D2**

- _Goal:_ ARC can ask whether the host would accept one exact merge, gets the answer in its own words, and turns it into
  one decision that only a verdict the host gave can make permissive.

    - `[ ]` **1.2.a The port and its GitHub adapter**
        - `scripts/review-gate/host-merge-verdict.ts` holds `HostMergeVerdictPort` and its result: the verdict, whether
          the change request is a draft, whether the host can rebase it, the target branch it saw, and the host's own
          value for `unrecognized`. The adapter, `hosts/github/host-merge-verdict.ts`, is the only file that names
          GitHub's states. It reads through `runGhRead`.
        - It takes `MAX_PULL_READS` and `RECOMPUTATION_PAUSE_MS` from `hosts/github/merge-observation.ts`, which exports
          them and changes in nothing else.
        - Build `test-first` (one behavior at a time):
            - each of GitHub's states gives the verdict in D1's table, and any other gives `unrecognized` with its value
            - a failed read, or one with a field missing, gives `pending`
            - a state still being computed is read again up to the limit, then gives `pending`
            - an answer about another change request, head or branch is a result of its own that carries what was seen;
              with no branch given, the branch is reported and not compared
            - the draft state and the host's rebase answer (yes, no, not known) come with every verdict

    - `[ ]` **1.2.b `decideHostMerge`**
        - It sits in the same module. It takes the verdict, the draft state, the `merge.lock` setting, the merge method,
          and whether Git shows that the head contains the base.
        - Build `test-first` (one behavior at a time):
            - each row of D2's table gives its decision
            - a draft with the lock off stops with `pull-request-draft`, even on `allowed`
            - `rebase` on a head the host cannot rebase stops with `rebase-unavailable`, "not known" is a retry, and
              other methods ignore the answer
            - `behind` calls for the base merge, or for a retry where the head already contains the base

### `[ ]` **1.3 One reader of the branch's rules — D3, D6**

- _Goal:_ One read says what a branch's rules require, however they were set up and whatever the account can see, and
  says so where it cannot tell.

- **Additional Context:** `notes-host-policy-evidence.md` § What GitHub reports about a branch and § What an account
  that may bypass the rules sees

    - A provider-neutral result and port in `scripts/review-gate/branch-rules.ts`, and `readGhBranchRules` in
      `hosts/github/branch-rules.ts`. It takes the required-check answer from `readGhRequiredStatusPolicy` and shares
      that function's ruleset request and parser. That function's requests and result stay as they are.
    - Build `test-first` (one behavior at a time):
        - whether a required status check is named: by a ruleset, by classic protection, by neither, or not known after
          a failed read
        - whether threads must be resolved, from either kind of rule
        - a merge queue on the branch, set up either way
        - the methods allowed: every `pull_request` rule's list applies, a rule without a list allows all, and linear
          history from either kind rules out a merge commit
        - the names of the branch's other rules
        - classic protection comes from `branchProtectionRule` where the account can see it, so an account that may
          bypass a rule still gets it, and from `refUpdateRule` otherwise

### `[ ]` **1.4 Why the host holds a merge — D3**

- _Goal:_ A held merge comes with everything ARC can find that holds it, and with an honest account of what it could not
  judge, and no finding ever permits a merge.

    - `explainHostHold` in `scripts/review-gate/host-hold.ts` works over the ports for checks, the host's review, the
      branch's rules and the open threads. The thread read shares its query with `GhHostedReviewPort.readThreads`, and
      runs only where the rules require threads to be resolved.
    - Build `test-first` (one behavior at a time):
        - each finding in D3's table is named with its effect
        - a stopping finding stops while another check still runs, and an unfinished check alone waits
        - a check that has not reported counts as unfinished
        - a read that fails is named as something ARC could not check, and gives a retry
        - with nothing found, the verdict is read once more after the pause; still held, the stop names the branch's
          other rules and says that a check ARC reads as passed may not satisfy the rule
        - an unfinished check on a draft, or after the lock was lifted, adds the way out of a check tied to the draft
          lock

### `[ ]` **1.5 One reading for every step — D2, D3**

- _Goal:_ The checkpoint, both merge commands, an Errand's merge act and the wait get the same decision from the same
  facts, because one function makes it.

    - `[ ]` **1.5.a `readHostMerge`**
        - `scripts/review-gate/host-merge-reading.ts` reads the verdict, decides, explains a hold, and settles when
          ARC's own check reading counts. It returns proceed, wait, stop, retry or reconcile, with the verdict, the
          findings and any note. The caller supplies the check reading, since a checkpoint already has one, and that
          reading counts only on `allowed`. The explanation of a hold reads the checks itself, when it runs.
        - It asks the branch's rules only where that reading would hold the step, so a green one costs no extra read.
        - `HEAD_CHECKS_UNREPORTED_NOTE` stops saying that ARC reads no other merge rule.
        - Build `test-first` (one behavior at a time):
            - on `allowed` where a required check is named, a pending, failed or unavailable reading decides nothing and
              becomes a note
            - on `allowed` where none is named, a run in progress waits, a failed one stops, an unavailable reading
              retries, and `unreported` proceeds with its note
            - rules that cannot be read give a retry
            - on any other verdict the check reading never permits anything

    - `[ ]` **1.5.b The adapters against GitHub**
        - A read-only run of `readHostMerge` through the production adapters, on two open pull requests of this
          repository: one blocked and one that can merge. Compare its verdict, findings and rules with GitHub's own
          page. Record the pull requests, heads and answers here.

### `[ ]` **1.6 The merge method follows the branch — D6**

- _Goal:_ A merge method the target branch forbids is refused before anyone is asked, and a merge queue is named with
  what to do about it.

    - `MergeMethodPolicyPort.readPolicy` and `resolveMergeMethod` take the target branch. The checkpoint and both merge
      commands pass it outside a delivery. A delivery passes none, and reads and digests what it does today.
    - `arc review merge-method resolve` gains `--base <branch>`, with its help text. Without it, the command reads only
      the repository's settings, as today, and a delivery's printed command stays that way. Outside a delivery, every
      such command that ARC prints gives it: the `merge-method-blocked` and `merge-method-moved` remedies, the
      `mergeMethod` hint in `errandMergeContinuation`, and, where the call had it, `mergeMethodRemedy` and
      `handlers/review.ts`. Both copies of `run-errand.md` give it from here on too, since the Errand's merge command
      compares the fingerprint until Task 5.1.b.
    - The helpers that script GitHub's answers for whole landings (`review-closure-e2e.ts`, `hosted-checkpoint-e2e.ts`)
      and the end-to-end tests that script their own answer the new reads from here on: the branch's rules, and the
      merge state that later tasks read. Their default is a host that allows the merge. No existing result changes in
      this task, but a case that counts the host's reads, as one in `integrate-base-movement.e2e.test.ts` does, counts
      the new ones.
    - The `merge-queue` stop says to add the pull request to the queue on GitHub, marked ready first where it is a
      draft, and what ARC closes afterwards.
    - Build `test-first` (one behavior at a time):
        - a forbidden method gives `method-disallowed`: by a ruleset's list, by a ruleset's linear history, and by
          classic linear history for an account that may bypass it and for one that may not
        - a merge queue gives `blocked / stop` with reason `merge-queue`
        - rules that cannot be read give `policy-unreadable`
        - without a branch, the requests, the result and the fingerprint are those Task 1.1 pinned

## **Phase 2:** A design unit up to its ask

_Purpose:_ Put the host's verdict in front of a design unit's merge ask, so the ask is raised only when the merge can go
through. The wait comes here too, since the checkpoint's own stop is the first thing to call for it.

_Mode:_ `slice` through Phase 3 — closes on a design unit that is asked for once, when the host allows its merge, and
that then lands under that approval or says what holds it.

### `[ ]` **2.1 Review status answers whether review is done — D2**

- _Goal:_ A finished review reads as settled whatever ARC makes of a required check, and a branch that names no required
  check still waits for its own runs.

    - Outside a delivery, and only where the check reading would hold the result, `readStatusHostChecks`
      (`scripts/review-gate/status-composition.ts`) also reads whether the branch names a required check. The reducer in
      `status.ts` uses that where it now returns `checks-pending` or `blocked` ahead of `settled`. It reads no verdict.
    - Beside that reducer, `blockedStatusRead` builds the answer for a status read that failed, and its retry keeps an
      extra review the caller chose (`carryReviewStatusRetry`). The retry for rules that cannot be read keeps the call's
      options the same way.
    - A delivery's own status reaches that same place, not only a selected member's, so it is told apart by its
      `conjunction`.
    - Build `test-first` (one behavior at a time):
        - with a required check named, a pending, failed or unavailable reading gives `settled` and is still reported
        - with none named, each gives today's result
        - rules that cannot be read give `status-unavailable`, with a retry that keeps an extra review the caller chose
        - a green reading makes no rules read

### `[ ]` **2.2 The wait for a merge — D4**

- _Goal:_ One command waits exactly as long as an unfinished check is all that holds a merge, and hands back anything
  else at once.

    - `arc review checks await` gains `--for-merge`, with its help text. With it, the wait polls `readHostMerge` inside
      `boundedWait`, under today's limits. `ChecksAwaitResultSchema` gains `settled / complete`, which carries the
      verdict and the findings, and its `failed` result can carry them too, with the command. The command
      `continueChecksAwait` prints keeps the option, and so does the one that `handlers/review.ts` builds when the wait
      itself fails.
    - It is given no branch, so it reads the rules for the branch the verdict names.
    - Build `test-first` (one behavior at a time):
        - it goes on while an unfinished check is alone, or while the host is computing or cannot be read
        - it ends as `settled` on every other verdict and finding
        - a failed check that holds the merge gives `failed / stop` with its logs, the verdict, every other finding and
          the command to wait again; a changed head gives today's result
        - at the limit it gives `pending / await` or `unavailable / retry`, as D4's table says
        - without the option, its requests and results are today's

### `[ ]` **2.3 The checkpoint asks the host last — D2, D4, D6**

- _Goal:_ A checkpoint handle exists only for a merge the host would accept, and every stop before it says what holds
  the merge and which command goes on.

    - `[ ]` **2.3.a The host's place in the order**
        - Outside a delivery, `evaluateReadyCheckpoint` (`scripts/integration/checkpoint.ts`) loses its check gate and
          calls `readHostMerge` directly before `createHandle`. It passes the check reading that `composeReady` took,
          which already follows the closure read. The new code goes in a module of its own.
        - Build `test-first` (one behavior at a time):
            - each decision gives the result in D4's row for `checkpointIntegration`, and `createHandle` is reached only
              on proceed
            - an open review, an open verification task and an unusable merge method are each reported while a check
              runs
            - on a branch that names no required check, the check reading gives today's results
            - `behind` gives the reconcile that a plan gives when the branch must contain its base, with the
              observation's admission as `base-currentness-required`, since `runIntegrationCheckpoint` plans again from
              that observation

    - `[ ]` **2.3.b What each stop says**
        - Every stop carries its findings and the command that continues. A missing required review says who can still
          merge on GitHub and what ARC closes afterwards, and under the draft lock that the pull request must be marked
          ready first.
        - `merge-method-blocked` shows the resolver's own remedy, so a merge queue's instructions reach the reader.
        - Build `test-first` (one behavior at a time):
            - each finding, and each of D2's own reasons, reaches the text with its command
            - an unfinished check gives the checkpoint to run again

    - `[ ]` **2.3.c The ready evidence**
        - The check line in `renderReadyCheckpoint` shows the host's verdict, with ARC's reading as a note where it
          differs or is `unreported`. A line with no note stays in the count of clean checks, as every other clean line
          does.

## **Phase 3:** A design unit's merge and its approval

_Purpose:_ Make the merge command trust the host over ARC's own check reading, look once more just before it merges, and
keep an approval for as long as nothing it covers has changed.

_Exit criterion:_ On this branch's build against a scripted host, a design unit with a missing required review gets no
handle. Once the review is given it is asked for once, a required check that fails and then passes on the same head
needs no second approval, and the merge lands. With the verdict read live, the checkpoint reports what GitHub shows for
one blocked pull request on this repository and for one that can merge.

### `[ ]` **3.1 The merge command asks the host last — D2, D4, D5**

- _Goal:_ `arc integrate merge` never sends a merge the host reports as held, whoever's account it runs under, and never
  refuses one over a check the host counts as met.

    - `[ ]` **3.1.a The order**
        - Outside a delivery, `runIntegrationMerge` (`scripts/integration/merge.ts`) reads the final plan, then review
          closure, then `readHostMerge` with a fresh check reading, all before the lock is lifted. The new steps go in a
          module of their own, and a delivery keeps its order.
        - A failed check gives `blocked / retry` from here on: `host-rules-unmet` where it is required and
          `checks-failed` otherwise. The result names the check, and its run and attempt where the check reading carries
          them.
        - `IntegrationMergeResultSchema` ties each `blocked` reason to one next action. The reasons that now retry still
          stop on a delivery, so that rule has to allow both. A failed check is not one of them: on a delivery it stays
          `invalidated`.
        - Build `test-first` (one behavior at a time):
            - each decision gives the result in D4's row for `mergeIntegration`
            - on `held`, a `mergePinned` that would succeed is never called
            - a pending or failed reading of a check the host counts as met does not stop the merge
            - an open review is reported while a check runs
            - a check reading that finds another head or repository still gives `head-mismatch`
            - the end-to-end cases that expect a failed check to end the approval, in
              `singleton-review-closure.e2e.test.ts` and `integrate-base-movement.e2e.test.ts`, now expect the retry,
              and the first one merges on the same handle

    - `[ ]` **3.1.b The last read**
        - Build `test-first` (one behavior at a time):
            - after the lock is lifted, the verdict is read once more; where none was lifted, it is not
            - anything but `allowed` puts the lock back and gives D4's result, and a pull request still shown as a draft
              gives a retry
            - another head or target branch puts the lock back and ends the approval
            - a required check that was green before the lock was lifted, and that lifting it restarted, is named as
              unfinished with the way out; where the branch requires none, only the verdict is read again

    - `[ ]` **3.1.c After a refusal**
        - Build `test-first` (one behavior at a time):
            - with nothing moved, the verdict is read once to explain the refusal, and the result has the host's message
              and any findings
            - `mergePinned` is called once
            - a base that moved keeps today's path

### `[ ]` **3.2 What keeps a design unit's approval, and what ends it — D6, D7 (A2, A3)**

- _Goal:_ A design unit's approval is asked for again only where something it covers changed, and the result and the
  count both say so correctly.

    - `[ ]` **3.2.a The rows that keep it**
        - Each row of D7's table that a design unit can meet gives `blocked / retry` or `awaiting-checks / retry` and
          prints the same handle. A final plan that cannot be read no longer reports `drift-reconcile`. That covers one
          that is `unavailable` and one that is blocked as `unsafe-reconcile`, which `composeCheckpointMovementPlan`
          gives only where a read failed or two reads disagree.
        - A failure before the checkpoint has been read keeps today's result, since only the checkpoint says whether it
          is a delivery's. The approval stands.
        - A lock that cannot be lifted ends the approval only where the refusal shows a change that does.
        - Build `test-first` (one behavior at a time):
            - one case for each row, which then clears its cause and merges on the same handle without a second approval

    - `[ ]` **3.2.b The merge method**
        - Outside a delivery the `policyFingerprint` comparison goes. The repository, target branch, stack position and
          method are still compared.
        - Build `test-first` (one behavior at a time):
            - a change to a method nobody chose leaves the approval valid
            - a method now forbidden, or a merge queue, ends it
            - rules that cannot be read give a retry

    - `[ ]` **3.2.c A change that is undone, and a changed meta**
        - Build `test-first` (one behavior at a time):
            - an approval refused because the meta changed goes through once the edit is taken back
            - a changed meta alone is `record-moved`; with the head, the pull request or a branch changed too, it stays
              `head-mismatch`

    - `[ ]` **3.2.d A lock left off**
        - `restoreIntegrationMergeLock` builds its lock request from the target last read where reading it again fails.
          The cases that put the lock back start from one that was lifted, so none passes without it.
        - Build `test-first` (one behavior at a time):
            - a lock that cannot be put back gives a retry that says the pull request may still be unlocked, with the
              command that locks it
            - a read that fails before the lock is put back says the same

    - `[ ]` **3.2.e The count**
        - `ApprovalBindingMemberSchema` gains members for the unit's record and its settlement.
          `integrationApprovalAskedAgain` follows the result's state, so `checks-failed` counts one only where it still
          ends the approval, as it does on a delivery. A lock that could not be put back counts none, since the next
          attempt compares again and counts then. The module's own description of what an approval binds changes with
          it.
        - Build `test-first` (one behavior at a time):
            - no result that keeps the approval counts one
            - a changed meta, lifecycle or settlement, and a method now forbidden, each count one

### `[ ]` **3.3 The design unit's integration workflow — D8**

- _Goal:_ A session that follows `integrate-design-unit.md` asks when the checkpoint is ready, merges when asked to, and
  knows what to do with each new stop and retry.

- _Note:_ Both copies, and the tests that quote the file. It has under 1,300 bytes left of its 39,000-byte read budget.
  The edits apply to a design unit delivered as one change, and one with a Delivery Plan keeps today's steps.

    - Say what follows each new checkpoint stop, and send an unfinished check to the `--for-merge` wait, here and in the
      step that waits for checks before the checkpoint.
    - Remove the instruction not to merge until the checks shown at the ask are green, and the interlock's sentence that
      repeats it.
    - Shorten what it says about `hostReview` at the ask. A ready checkpoint now means that no required review is
      missing, so only what clears a review that holds the merge is left to say, at the stop that names it.
    - Say that a merge result that retries keeps the approval, and runs the command it prints. The file already says this
      for `blocked / retry` with reason `review-closure-open`, which finishes the review first, so the other retries join
      that text. Where the command is the lock's, the merge command follows it, even if the lock was refused. The
      exception is `base-reconcile-required`: its command leads to a base merge, and the new head is asked for again, as
      the file says today.

### `[ ]` **3.4 A design unit's landing** — validate exit criterion at segment scope

- _Goal:_ The exit criterion is shown on this branch's build, with one run for each scenario it names.

    - Request `arc check segment`.
    - For the live reading, run the checkpoint with recorded local facts and the production adapters for the verdict and
      its findings, so nothing is written and no merge is sent.

## **Phase 4:** An Errand up to its ask

_Purpose:_ Make an Errand's ask the same decision its merge command will make, and move what would spend the approval, a
base merge or a failed check, ahead of it.

_Mode:_ `slice` through Phase 5 — closes on an Errand that is asked for once, after its base merge and its checks, and
that then lands under that approval or says what holds it.

### `[ ]` **4.1 The merge act makes the merge command's decision — D2, D4**

- _Goal:_ `arc review resolve` answers an Errand's merge act with `act-ready` only where `arc errand merge` would send
  the merge, and otherwise with what to do first.

    - `[ ]` **4.1.a The three reads**
        - `resolveErrandActClosure` (`scripts/review-gate/runtime/errand-act-closure.ts`) reads the final plan that
          `mergeErrand` reads, then closure at that plan's base, then `readHostMerge`. `handlers/review.ts` passes the
          reads in, because `errand-merge-composition.ts` already imports from the review gate. The push act keeps its
          own reads.
        - It takes the method from `merge.strategy`, which the `rebase` decision needs.
        - Build `test-first` (one behavior at a time):
            - each decision gives the result in D4's row, and `act-ready` needs all three reads to pass
            - `act-ready` carries the verdict and any note, for the ask to show
            - a final plan that cannot be read, in either form Task 3.2.a names, gives a retry, and one that stops gives
              the merge command's explanation
            - on a branch that names no required check, a run in progress waits and a failed one stops
            - an unresolved thread stops the act where the branch requires threads to be resolved, and not elsewhere

    - `[ ]` **4.1.b `merge-not-ready`**
        - The command's result schema in `review-resolve-envelope.ts` gains it, with `await`, `stop`, `retry` and the
          two reconcile actions. Each carries the findings and a continuation, which the continuation inventory checks.
          A plan can answer before closure is read, so closure is optional there.
        - Build `test-first` (one behavior at a time):
            - `await` prints the `--for-merge` wait
            - a missing review says who can merge on GitHub and what ARC closes, and offers the release-only route
            - a conflict stops with the command that starts its merge by hand

### `[ ]` **4.2 The base merge before the ask — D4, D7 (A1, A2)**

- _Goal:_ An Errand that needs its base merged in gets the exact command for it before anyone is asked, after its open
  reviews, and without counting an approval that was never given.

    - `[ ]` **4.2.a Review first**
        - `waitsForBase` in `checkpoint-reconcile.ts` decides which open steps wait for the merge. The merge act uses
          the same function.
        - Build `test-first` (one behavior at a time):
            - a clean base merge with a review open gives `closure-open` naming the review, and the base merge once it
              is settled
            - a step that waits for the base merge does not hold it
            - a conflict, one in generated files alone included, gives the base merge's result whatever is open

    - `[ ]` **4.2.b The printed command**
        - The result prints what `errandBaseReconcileRemedy` builds, with the base it saw, and names `mergeMethod` as
          the caller's to supply, as `errandMergeContinuation` does.
        - Build `test-first` (one behavior at a time):
            - the printed input, with the method filled in, is one `ErrandBaseReconcileInputSchema` accepts, and the
              merge runs
            - a failure before the base merge starts, one from `handlers/errand-merge.ts` or in a conflict's
              continuation included, prints that same input again, and never a request to merge the Errand

    - `[ ]` **4.2.c The count before an approval**
        - The input's shared fields gain an optional member that says no approval was given yet. `conflictResume` and
          the checkout's conflict record carry it too, since a continuation has to match that record exactly.
        - Build `test-first` (one behavior at a time):
            - with it, a base merge counts no approval asked again, whether clean or finished by hand
            - without it, the merge command's own base merge counts one

## **Phase 5:** An Errand's merge, the shared text and the decision record

_Purpose:_ Give the Errand's merge command the same last reads and approval rules, then bring the workflows, rules and
reference in line with both landings and record the decisions.

_Exit criterion:_ On this branch's build against a scripted host, an Errand with overlapping base changes and a check
still running merges its base first, waits, is asked once and lands. One with a missing required review gets no
`act-ready`. With the host read live, the merge act reports what GitHub shows for one blocked pull request on this
repository and for one that can merge.

### `[ ]` **5.1 The Errand's merge command — D2, D4, D5, D6, D7 (A3)**

- _Goal:_ `arc errand merge` sends only a merge the host allows, and an approval survives everything but a change to
  what it covers.

    - `[ ]` **5.1.a The order and the last read**
        - `runErrandMerge` (`scripts/integration/errand-merge.ts`) moves its check reading behind the plan and closure,
          into `readHostMerge`, and reads the verdict again after it lifts the lock. `mergeErrand` still records
          `hostRuns` from that check reading. `ErrandMergeResultSchema` gains `host-rules-unmet`, with `retry` or
          `stop`, and names a failed check as Task 3.1.a does. A plan that calls for a base merge still answers before
          closure (D4).
        - Build `test-first` (one behavior at a time):
            - each decision gives the result in D4's row for `mergeErrand`
            - the end-to-end cases that expect a failed check to end the approval, in
              `errand-review-closure.e2e.test.ts` and `errand-review-comparison.e2e.test.ts`, now expect the retry; in
              the first, the `--for-merge` wait fails after the approval too, and the same request then merges
            - on `held`, a `mergePinned` that would succeed is never called, before or after the lock is lifted
            - the last read gives what Task 3.1.b lists: for no lock lifted, a pull request still shown as a draft,
              another head or target branch, and a required check that restarted
            - after a refusal with nothing moved, the verdict is read once and `mergePinned` is not called again

    - `[ ]` **5.1.b The approval**
        - Records or claims that cannot be read no longer count as a changed Errand. A final plan blocked as
          `unsafe-reconcile` counts as one that could not be read, as in Task 3.2.a. The `policyFingerprint` comparison
          goes. A method now forbidden ends the approval, and rules that cannot be read give a retry.
        - Build `test-first` (one behavior at a time):
            - one case for each row of D7's table that an Errand can meet, which then clears its cause and merges on the
              same request without a second approval
            - a lock that cannot be put back gives a retry with the command that locks the pull request
            - an approval refused because something it covers changed goes through once that change is undone
            - no row counts an approval asked again, and a method now forbidden counts one

### `[ ]` **5.2 The Errand's workflow — D4, D8 (A1)**

- _Goal:_ A session that follows `run-errand.md` settles the base and the checks before it asks, asks once, and keeps
  the approved request through every result that keeps it.

- _Note:_ Both copies, and the tests that quote the file. It has under 200 bytes left of its 39,000-byte read budget,
  and the budget takes no new exception. So the text this replaces comes out first: the status read and `hostReview`
  guidance that the merge act now covers, and the wait's separate results after the approval.

    - Step 5 resolves the merge method first, since the base merge's request and the merge request both carry it. Its
      stop, a merge queue's instructions included, comes before the merge act.
    - Step 5 then follows each `merge-not-ready` action: the base merge and its result, the `--for-merge` wait, the stop
      with its release-only route, and the retry. It asks only on `act-ready`.
    - A clean base merge before the ask needs no approval of its own. Its overlap is named in the ask. One resolved by
      hand stays with the approver before its commit.
    - Step 6 waits with `--for-merge`. `settled` leads to the merge, and any other result keeps the approved request
      unless it shows a change that ends the approval.
    - Each merge result that retries runs the printed command under the same approval. Where that is the lock's command,
      the merge command follows it, even if the lock was refused. A base merge that the merge command calls for after
      the approval still returns to Step 5 for a new one.
    - Dismissing a review that requested changes, and settling a thread that is not ARC's own, still need direction
      first.

### `[ ]` **5.3 The shared rules and reference — D8**

- _Goal:_ Every shipped text that describes who decides a merge, and when an approval is needed, says what the commands
  now do.

    - Both copies of each shipped file. `code-review.md` has one byte left of its 39,000-byte read budget, so a cut there
      comes before its new sentence.
    - `code-review.md`: the wait without the option only reports.
    - `strategy-integration.md`: the host's verdict decides, and ARC's readings only explain it. Its statement that a
      merge approval also binds the host's merge policy goes.
    - `DEV-RULES.ARC.md` § Review-Increment Invariant: its terms for a clean base merge also cover an Errand before its
      ask. One resolved by hand on an Errand keeps its approval first.
    - `strategy-concurrent-work.md`: ARC stops at a merge queue, and a person adds the pull request to it.
    - `TECHNICAL-OVERVIEW.md` § Self-Hosting Review Gate.

### `[ ]` **5.4 ADR-054 — D8**

- _Goal:_ The four decisions and the one reason the design lists are recorded where a later reader will look for them,
  and nothing in an accepted record still says otherwise.

- **Additional Context:** `strategy-adr-methodology.md`; `notes-host-policy-evidence.md` § The reconcile gate and base
  history

    - The record stands on its own, without the design unit's documents. It says how the change delivers it, as ADR-051
      does.
    - ADR-051 § When the head or the base moves says that a merge approval binds the host's merge policy. A dated
      amendment there says what it binds now and points to ADR-054.

### `[ ]` **5.5 An Errand's landing** — validate exit criterion at segment scope

- _Goal:_ The exit criterion is shown on this branch's build, with one run for each scenario it names.

    - Request `arc check segment`.
    - The live reading uses the production adapters with recorded local facts, as Task 3.4's does.

## **Phase 6:** Verification

### `[ ]` **6.1 Complete verification** — load and follow `verify-design-unit.md`

---

## Success Criteria

- `[ ]` Outside a delivery, tests show the result D4 lists for each verdict in D2 at the checkpoint, an Errand's merge
  act, the wait and both merge commands. On `held`, none of them reaches the merge call, including where `mergePinned`
  would succeed.

- `[ ]` A required check that the host counts as met, and that ARC reads as pending, holds nothing: not review status,
  the checkpoint, an Errand's ask or either merge command. Neither workflow holds it between the approval and the merge
  command.

- `[ ]` Outside a delivery, where the branch requires an approving review, no checkpoint handle is created and no
  `act-ready` is returned until the review is given.

- `[ ]` Each finding in D3 is named in the stop it causes. With nothing found, the stop names the branch's other rules.

- `[ ]` With a check still running, a checkpoint with an open review reports the review, and one with an open
  verification task reports the task.

- `[ ]` An Errand whose base has overlapping changes merges the base first and is then asked once. One that conflicts
  gets the base merge's result, not `closure-open`, and a resolution by hand reaches the approver before its commit.
  Where the branch requires threads to be resolved, an Errand with an open one gets no `act-ready` until it is closed.

- `[ ]` A method the branch forbids is blocked before the ask: for a ruleset, for a merge queue, and for classic linear
  history read by an account that may bypass it and by one that may not. The merge queue's stop says how to merge.

- `[ ]` Every row of D7's table, and an Errand's wait that fails after the approval, keeps the same handle or request,
  and sending that again after the cause clears merges without a second approval. After a refusal, no second merge call
  is sent.

- `[ ]` A change to whether the repository allows a method nobody chose leaves an open approval valid.

- `[ ]` The tests Task 1.1 wrote for a delivery's status, checkpoint, merge and fingerprint pass unchanged at the end.

- `[ ]` Read against live pull requests on this repository, the checkpoint and an Errand's merge act report the verdict
  that GitHub's state maps to, on a blocked one and on one that can merge.

- `[ ]` Only the GitHub adapter and its tests name GitHub's merge states. The checkpoint, both merge commands, an
  Errand's merge act and the wait are tested through a fake of the port.

- `[ ]` On a branch that names no required check, a run in progress holds review status, the checkpoint, an Errand's ask
  and both merge commands, a failed run stops them, and an `unreported` head goes ahead with its note. On a branch that
  names one, the same readings hold none of them once the host allows the merge. Where the rules cannot be read, each
  gives a retry.

- `[ ]` Before its ask, an Errand whose base has overlapping changes while a review is open gets `closure-open` naming
  that review, and no base merge. Once the review is settled, it gets the base merge.

- `[ ]` No row of D7's table, and no base merge on an Errand before its ask, gives a result that counts an approval
  asked again. A base merge that a merge command calls for after the approval counts one.

- `[ ]` A design unit's approval and an Errand's, each refused once because something it covers changed, go through once
  that change is undone.

- `[ ]` Where the read before the lock is put back fails, the result says that the pull request may still be unlocked,
  and gives the command that locks it. A changed meta is reported as `record-moved`. That result, one for a changed
  lifecycle and one for a changed settlement each count one approval asked again.

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
