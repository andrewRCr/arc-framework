# Spec (`detailed` · `RFC`): host-policy-evidence

- **Origin:** `USER-INBOX § Work Unit`, housekeep drain (2026-08-20).

- **Purpose:** Let the host's own merge verdict decide whether ARC may ask for a merge and send it, and keep a person's
  approval until something it covers changes.

---

## Introduction / Context

A person's merge approval is the scarce thing in a landing. ARC spends it badly in two ways.

**It asks for merges the host will refuse, and sends merges the host's rules forbid.** ARC judges required checks for
itself, by name, and reads one of the rule kinds that can hold a merge. It names a missing required review and asks
anyway. It picks a merge method from three repository settings and never reads the branch's rules. GitHub already
computes one verdict from the branch's rules, its merge state, and ARC does not read it.

For most accounts the cost is a refused merge. For an account that may bypass the rules it is worse: GitHub accepts
ARC's merge request and lands the pull request past a missing review, a missing check or an open thread. A test with the
request `mergePinned` sends confirmed this under both classic protection and rulesets. In the same test the merge state
read `blocked` each time.

**It asks for an approval again when nothing approved has changed:** after a failed read or merge call, after a change
to a merge method nobody chose, or after a required check that failed and then passed on the same head.

**Prerequisite.** This builds on a change to review closure and merging that is not on `main` yet, and starts once it
is. It relies on that change for six things: `arc review resolve` answers an Errand's merge act with `act-ready` or
`closure-open`; a branch with no required check waits for the pull request's own runs and then reaches the ask with a
note (`unreported`); both merge commands read review closure live; both observe again when the base moves while a
refusal is being classified; the checkpoint makes its movement plan before it reads review closure; and no base merge,
nor the command supplied for one resolved by hand, needs the base's history explained. If any of these is missing or
different when it lands, this design is amended before the build.

## Goals

- Outside a stacked delivery, ARC never sends a merge that the host reports as blocked, whoever's account it runs under.
- ARC asks for a merge approval only when the merge can go through.
- When something holds a merge, ARC says what it is and what clears it.
- An approval lasts until something it covers changes.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- Working out which result satisfies a required check, by app, trigger, attempt or test merge.
- A way to ask for, or send, a merge while a required review is missing.
- Keeping an approval across a new head, a clean base merge included.
- Stack members and delivery landings, which keep today's reads, order and results. On an account that may bypass the
  rules, a delivery's last merge can therefore still land past an unmet one. That stays an open limit, met only by a
  stacked delivery on such an account.
- Driving a merge queue, or evaluating rule kinds that ARC only names.
- A review policy that the host does not encode.
- Predicting whether an optional check will ever appear. No host read can say.
- Closing a design unit that a person merged on GitHub without an ARC checkpoint. Its closing stops and keeps the
  checkout. That stays an open limit until it is built separately. It takes a merge made by hand, so it should be rare,
  except in two kinds of project that meet it with every design unit: one whose only merging account bypasses a required
  review, and one whose base branch uses a merge queue.
- An adapter for a second host. ARC has one for GitHub only. This design keeps GitHub's words and requests inside it.

## Proposed Design

### D1. One port for the host's merge verdict

A new port, `HostMergeVerdictPort`, gives the host's own verdict in ARC's words. It follows `HostReviewPort`: the port,
its result and the decision in D2 live in one provider-neutral module, `host-merge-verdict.ts`, and the adapter under
`hosts/github/` is the only part that knows GitHub's words and requests. Another host would need an adapter, and no
change to the steps below.

| Verdict        | Meaning                                                                 | GitHub's `mergeable_state`       |
| -------------- | ----------------------------------------------------------------------- | -------------------------------- |
| `allowed`      | the host would accept the merge                                         | `clean`, `unstable`, `has_hooks` |
| `held`         | a rule on the branch is not met                                         | `blocked`                        |
| `behind`       | the head must contain the base first                                    | `behind`                         |
| `conflicted`   | the host finds a conflict                                               | `dirty`                          |
| `pending`      | the host is still computing, or the read failed or came back incomplete | `unknown`                        |
| `unrecognized` | anything else, carrying the host's value; never permission              | any other value                  |

The result also says whether the change request is a draft, and whether the host can rebase it (`rebaseable`: yes, no,
or not known, which is a retry where the method is `rebase`). `unrecognized` covers GitHub's `draft`, which its list
still has, marked deprecated, though no draft tested returned it.

- **The read is its own request.** The admission observation gets the same pull request from GitHub and drops these
  fields, but deliveries share that observation. It stays exactly as it is, and no delivery makes the new read.
- **It refuses an answer about another change request, head or target branch.** The wait is given no branch, so it
  cannot check that one; it only waits.
- **While GitHub is still computing, the adapter reads again,** up to `MAX_PULL_READS` times, `RECOMPUTATION_PAUSE_MS`
  apart, as the admission observation does.

"The host" below is whichever one the adapter serves. GitHub is named where a fact was read or tested there.

### D2. What each verdict means

One function, `decideHostMerge`, turns the verdict into a decision:

| Verdict                                                               | Decision                                                                                                                                      |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `allowed`                                                             | proceed                                                                                                                                       |
| `held`                                                                | explain it (D3), then wait or stop                                                                                                            |
| `behind`                                                              | merge the base in, with the result a plan gives when the branch must contain its base; where Git shows that the head contains the base, retry |
| `conflicted`                                                          | retry, since the plan's own Git merge test ran first and found no conflict                                                                    |
| `pending`                                                             | retry                                                                                                                                         |
| `unrecognized`                                                        | stop, `host-state-unrecognized`, naming the value                                                                                             |
| any, for a draft while `merge.lock` is `none`                         | stop, `pull-request-draft`: GitHub can call a draft `clean` and still refuse it, and ARC will not mark it ready                               |
| any, where the method is `rebase` and the host cannot rebase the head | stop, `rebase-unavailable`, though the merge itself is clean                                                                                  |

**One order everywhere: the base, then review, then the host.** Outside a delivery, every step that asks for or sends a
merge reads in this order, which `mergeErrand` has today and the prerequisite gives the checkpoint:

1. the movement plan, from `composeCheckpointMovementPlan`, whose inputs and results do not change;
2. ARC's review closure, read at the base that plan used;
3. the host's verdict.

Whatever else stops a step today, such as an unfinished lifecycle, still comes before the verdict, so a running check
never hides something ARC could already name. In the checkpoint, today's check gate in `evaluateReadyCheckpoint` goes,
and the verdict comes directly before `createHandle`, after the merge method, the verification task and the head's merge
gate. In both merge commands it comes before the lock is lifted. An Errand's merge act makes the same three reads (D4).
The wait makes no plan, so `behind` and `conflicted` end it, and the next command decides.

**ARC's own check reading no longer holds a merge that the host allows.** Where the branch names a required status check
and the verdict is `allowed`, that reading decides nothing. This changes every place that holds one today, outside a
delivery:

- Both merge commands return on a pending or failed `observeChecks` before they read the host. They now read the final
  plan first.
- The checkpoint refuses any result but `green` or `unreported`.
- `arc review status` returns `checks-pending` or `blocked` ahead of `settled`, and only `settled` moves a hosted review
  forward. On such a branch it now answers one question, whether review is done, and only reports the checks. It does
  not read the verdict, because the next step does.
- The workflow that merges a design unit, `integrate-design-unit.md`, tells the session not to merge until the checks
  shown at the ask are green. That instruction goes, since the merge command decides.
- `run-errand.md` sends the merge after the approval only when its wait reports the checks as `green`, `not-required` or
  `unreported`. That condition goes too: the workflow follows the new wait's result (D4).

The ready checkpoint shows the host's verdict on its check line, with ARC's reading as a note where it differs or is
`unreported`. No other reader of checks holds a merge. `code-review.md` ends a hosted wait when a check fails or cannot
be read, so that it can be looked at, and keeps the review request.

**A branch that names no required check.** There the verdict says nothing about CI, so ARC's reading of the pull
request's own runs still counts, as the prerequisite has it: a run in progress waits, a failed one stops, and
`unreported` goes ahead with its note. That note (`HEAD_CHECKS_UNREPORTED_NOTE`) no longer says that ARC reads no other
merge rule, which this design makes untrue. It is read with the verdict, last in the order. This holds at each of these
places, in the wait and in an Errand's merge act. The one change is that a failed run no longer ends an approval (D7).

**Telling the two apart.** The same reading can come from either kind of branch. So a step whose reading would hold it
asks the branch's rules (D3) whether they name a required check. On yes, the reading decides nothing. On no, it counts,
and a reading that failed is a retry. If the rules cannot be read, the step gives a retry, which review status reports
as `status-unavailable`.

**A current base.** ARC keeps today's reading of the rule that requires one (`readGhRequiredStatusPolicy`). The verdict
covers what it misses: GitHub's branch answer left classic protection's `strict` setting out for every account tested,
an administrator included, so `classicStrictCurrentness` did not see that rule.

### D3. Explaining a blocked merge

`explainHostHold(target)` runs only when the verdict is `held`. It returns every finding it can make, each in ARC's
words, from the ports ARC already has for checks and the host's review and one new reader of the branch's rules:

| Finding            | Read with                                                       | Effect |
| ------------------ | --------------------------------------------------------------- | ------ |
| check not finished | `observeRequiredChecks`                                         | wait   |
| check failed       | `observeRequiredChecks`                                         | stop   |
| review required    | `HostReviewPort`                                                | stop   |
| changes requested  | `HostReviewPort`                                                | stop   |
| review thread open | the open threads, where the branch requires them to be resolved | stop   |

- **Any stopping finding stops,** even while a check is still running. Otherwise ARC waits.
- **"Not finished" covers a check that is running and one that has not reported,** since ARC's reading gives both as
  pending. A failed check whose Actions run ARC cannot identify can read this way too; the wait then ends at its limit
  and names it.
- **Nothing found.** ARC reads the verdict once more after `RECOMPUTATION_PAUSE_MS`. If it is still `held`, ARC stops
  and names what it could not judge: the branch's other rules as possible causes, and that a check it reads as passed
  may not satisfy the rule.
- **These readings never permit a merge.** A mistake in one costs a poor message, or a stop in place of a wait.
- **A failed read** is reported as something ARC could not check, and gives a retry.

**One reader of the branch's rules** answers in ARC's words: whether the branch names a required status check (yes, no,
or not known), whether threads must be resolved, the names of the other rules, and the merge methods the branch allows
(D6). For GitHub it is `readGhBranchRules(repository, branch)`, in the adapter. It takes the first answer from
`readGhRequiredStatusPolicy`, which already gathers the names from rulesets and classic protection. It reads rulesets
from `rules/branches/{branch}`, sharing that function's parser; a merge queue from the repository's `mergeQueue` for the
branch, which covers one set up either way; and classic protection from `branchProtectionRule` where the account can see
it, and `refUpdateRule` otherwise. The order matters: `refUpdateRule` leaves out rules the account may bypass. The
required-check reader stays separate, so polling it costs no more than today.

**Limit.** An account that may bypass classic protection but cannot see `branchProtectionRule`, such as one with a
custom organization role, gets only the shorter list. ARC could then make a merge commit on a branch whose classic rule
asks for linear history. It takes that role, that rule and the merge method together, so it should be rare. It closes
when GitHub shows such an account the full rule.

**A check tied to the draft lock.** With `merge.lock: draft`, two setups can stall a merge. A required check that runs
only on a ready pull request never starts. One that also runs when a pull request is marked ready starts again as ARC
lifts the lock, and ARC then puts the lock back, so a plain retry repeats it. ARC does not try to detect either setup.
Whenever it reports an unfinished check on a draft, or after it lifted the lock, it adds the way out: mark the pull
request ready on GitHub, let the check finish, and continue. Changing the trigger or turning the lock off avoids it next
time. An approval already given stands.

### D4. How each step reports it

Each cell gives the state and next action, then the reason where one applies.

| Step                      | Wait                                                      | Stop                                                                              | Retry                                                                              | Reconcile                                                                   |
| ------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `checkpointIntegration`   | `blocked / stop`, reason `host-rules-unmet`; run it again | `blocked / stop`, reason `host-rules-unmet` or D2's own                           | `blocked / stop`, reason `host-pending`, as today                                  | as today                                                                    |
| `resolveErrandActClosure` | `merge-not-ready / await`                                 | `merge-not-ready / stop`                                                          | `merge-not-ready / retry`                                                          | `merge-not-ready`, with the merge command's own next action and its command |
| `arc review checks await` | keeps polling; at its limit `pending / await`, as today   | `settled / complete`; a failed check `failed / stop`, as today                    | keeps polling; at its limit `unavailable / retry`; a conflict `settled / complete` | `settled / complete`                                                        |
| `mergeIntegration`        | `awaiting-checks / retry`, as today                       | `blocked`, with `retry` or `stop` as below, reason `host-rules-unmet` or D2's own | `blocked / retry`, reason `host-pending`, as today                                 | as today                                                                    |
| `mergeErrand`             | `awaiting-checks / retry`, as today                       | `host-rules-unmet`, with `retry` or `stop` as below, and D2's own reason if any   | `host-pending / retry`, as today                                                   | as today                                                                    |

Every stop carries the findings and the command that continues once they are cleared, in its text output as in its JSON.
A supplied command keeps `--for-merge` and `--base` where the call had them, including the ones that
`continueChecksAwait` and `mergeMethodRemedy` build. A stopped checkpoint creates no handle.

**Retry or stop.** A merge command says `retry` where the same request can go through once the cause clears on the host,
such as a failed check that is run again or a review that is given. It says `stop` where sending it again cannot help: a
verdict ARC does not recognize, and a head the host cannot rebase. This holds for the read after a refusal too (D7). A
stop ends the attempt. Only D7's list ends the approval.

**The ask.** ARC asks for a merge only from a ready checkpoint or an `act-ready` result.

- **An Errand's ask makes its merge command's decision.** For a merge act, `resolveErrandActClosure` makes D2's three
  reads in order, using the final plan that `mergeErrand` reads. Today it reads closure alone, at a base it fetched
  itself. On a branch that names no required check it also reads the pull request's own runs (D2). `act-ready` now means
  that all of these passed. Lifting the draft lock has its own checks, which only the merge command makes, and failing
  one keeps the approval (D7). A conflict gives `merge-not-ready / stop`, with the explanation the merge command gives.
  `run-errand.md` asks for this once its review step is done.
- **A needed base merge comes before an Errand's ask.** Today the ask comes first, the merge command then answers with a
  reconcile, and the new head asks again. Now `run-errand.md` reconciles before asking. The result names the action and
  the base it saw, and prints the whole command that `mergeErrand` supplies for that action
  (`errandBaseReconcileRemedy`). As `act-ready` does, it leaves the merge method for the caller to fill in. That command
  checks the merge request it carries and does not need an approval. Where the plan calls for a clean base merge, the
  merge act reads closure before it names that merge. It answers `closure-open` if anything is open other than a step
  that waits for the merge, as the prerequisite has the checkpoint do before it merges the base (A1). That order is for
  the base merge before the ask. One that a merge command calls for after the approval still comes ahead of an open
  review, as it does for a design unit, because the merged head is reviewed before the new ask. A clean base merge
  before the ask runs on the terms `DEV-RULES.ARC.md` § Review-Increment Invariant gives a design unit, which D8 extends
  to Errands: only after review is settled, with the overlap named in the ask, and with the new head passing `arc check
  new-head --from <pre-merge head>` and going back through review applicability before the ask. The extension stops
  there. A conflict resolved by hand on an Errand, one in generated files alone included, still goes to the approver
  before its commit, as it does today.
- **An Errand's checks finish before its ask:** the required ones, or the pull request's own runs where none is
  required. Today `run-errand.md` asks first and waits afterwards. Now the merge act's read comes first. A base merge it
  asks for is done at once, so CI does not run twice. On `await` the workflow runs the wait and reads again, and on
  `act-ready` it asks. It waits once more before the merge, for whatever changed in between. This matches the
  checkpoint, and leaves little time for the base to move between the approval and the merge.
- **An open review thread stops the ask where the branch requires threads to be resolved,** for a design unit and an
  Errand. ARC's own review threads are settled before either ask, and settling any other needs direction first, as it
  does today. On other branches the host allows the merge, and nothing changes.
- **A missing required review** stops both. The stop says that a person whose account may bypass the rules can merge on
  GitHub, and what ARC closes afterwards: an Errand fully, a design unit only as far as the Non-Goals say. Under the
  draft lock it adds that the pull request has to be marked ready first. For an Errand it then also offers the
  release-only route that `run-errand.md` has today only at the ask: on the approver's direction, ARC lifts the lock so
  that a reviewer can be asked.

**The wait.** `arc review checks await` gains `--for-merge`. With it, the command polls the verdict within its existing
bounds. It goes on while an unfinished check, as D3 defines it, is the only thing left, or while the host cannot be read
or is still computing. A failed check that holds the merge gives `failed / stop` with its logs, as today, and adds the
verdict, the other findings and the command to wait again. A changed head or pull request gives today's result for that.
Everything else ends it as `settled / complete`, with the verdict and findings, and the next command decides.
`run-errand.md` passes the option both times, and `integrate-design-unit.md` passes it where it waits before the
checkpoint. After the approval, `settled` leads to the merge command. Any other result, `failed / stop` included, keeps
the approved request, unless it shows a change that ends the approval under D7, such as a new head. Without it the
command reports checks exactly as it does today, which is how `code-review.md` uses it.

### D5. The last read before the merge

When a merge command has lifted the draft lock, it reads the verdict once more before `mergePinned`. Where no lock was
lifted, the read after closure is the last one. If the last read does not allow the merge, ARC puts the lock back and
reports as D4 says. An answer that still shows a draft after the lock was lifted does not allow it either, and gives a
retry. If it shows another head or target branch, the approval no longer covers the pull request and ARC asks again.

**Limit.** The request is pinned to the exact head, and three things can still go unseen:

- **A change after the last read.** A rule that stops being met, a base that moves, or a retarget needs someone, or a
  check, to act in the moment before the merge.
- **GitHub's own delay.** For about a second after the base moved, the test still got the answer from before the move.
  ARC can sometimes see that an answer is this old, because GitHub's test merge names an earlier base. It accepts the
  verdict anyway, as it accepts that test merge today: GitHub may not compute either again until the pull request
  changes, so waiting could stall, and Git itself answers for conflicts. What can be missed is a classic rule that
  requires a current base.
- **A rule the verdict leaves out.** For an account that may bypass classic linear history the state read `clean`, which
  D6 covers. Signatures, required deployments and several other rule kinds were not tested for such an account.

For an account that cannot bypass the rules, GitHub refuses a merge they forbid, so the loss is a retry. For one that
can, the merge lands past the rule, as it does today. A base move, a retarget or a rule change that still allows the
merge can land unseen for either. Each should be rare, and CI on the base is the backstop. A check that restarts when
the lock lifts belongs here too: GitHub may accept the merge on the head's earlier pass before the new run appears. Only
a project whose checks restart this way meets that case, and changing the trigger closes it. On a branch that names no
required check, D2 reads the pull request's own runs with the verdict, but the last read leaves them out, so a run that
lifting the lock has already restarted does not stop the merge. Stopping would put the lock back, and lifting it on the
next try would start the run again. Closing the rest needs GitHub to take those facts as conditions of the merge.

### D6. The merge method follows the branch

`MergeMethodPolicyPort.readPolicy`, which already answers in ARC's words, takes the target branch. For GitHub, a method
is allowed only when all of these allow it:

- the repository's three settings;
- every `pull_request` rule's `allowed_merge_methods`, where a rule without that list allows every method;
- linear history, from a `required_linear_history` rule or classic protection, which rules out a merge commit. An
  account that may bypass the rule gets `allowed`, so the verdict alone does not catch this.

A merge queue on the branch gives `blocked / stop` with the new reason `merge-queue`. That stop says to add the pull
request to the queue on GitHub, marked ready first where it is a draft, and what ARC closes afterwards, as D4 does for a
missing review. Rules that cannot be read give `policy-unreadable`, as an unreadable repository does today. `arc review
merge-method resolve` gains `--base <branch>`. Without it, the command reads only the repository's settings, as today.
`run-errand.md` always gives it, and so does every such command that ARC prints outside a delivery, except one that
repeats a call made without it. A delivery's own calls and printed commands name no branch.

**The fingerprint no longer decides.** `policyFingerprint` digests every allowed method, so today a change to one nobody
chose ends an approval. Outside a delivery, both merge commands stop comparing it. They already compare the repository,
the target branch, the stack position and the method, and they resolve the method again, which blocks if it is now
forbidden. The field stays in the checkpoint and the Errand's request, unchanged, and a delivery keeps comparing it.

### D7. What an approval covers, and what ends it

A merge approval covers the pull request and its target branch, the exact head, and the merge method. For a design unit
it also covers the lifecycle version and the settlement its checkpoint saved. For an Errand it also covers the claim and
the lane. ARC asks again when one of these changes, when the chosen method is now forbidden, or when the saved
settlement no longer matches its target. Any new head asks again. A review response that finishes later on the same head
changes none of them. Each merge command compares these with what it reads when it runs. So an approval that one attempt
refused goes through again once the change is undone, such as an edit to the unit's meta that is taken back (A3).

Everything else keeps the approval, and the result carries the same checkpoint handle or merge request to send again:

| What happened                                                                                | Design unit today                                           | Errand today                                                   | From now on                                                                                        |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| a check failed: a required one, or the pull request's own run on a branch that requires none | `invalidated / checkpoint`                                  | `invalidated / request-approval`                               | retry, naming the check: reason `host-rules-unmet` for a required one, `checks-failed` otherwise   |
| the final plan could not be read                                                             | `invalidated / checkpoint`                                  | `operation-failed / retry`                                     | retry                                                                                              |
| the merge method's rules could not be read                                                   | `invalidated / checkpoint`                                  | `operation-failed / retry`                                     | retry                                                                                              |
| the lock could not be lifted                                                                 | `invalidated / checkpoint`                                  | `operation-failed`, retry or stop                              | retry, whatever the failure, unless it shows a change that ends the approval                       |
| the lock could not be put back                                                               | `blocked / stop`, reason `relock-failed`                    | `operation-failed / stop`                                      | retry; the result says the pull request may still be unlocked, with the command that locks it      |
| the Errand's records or claims could not be read                                             | does not arise                                              | `invalidated / request-approval`, as if the Errand had changed | retry                                                                                              |
| a read or the merge call failed                                                              | `blocked / stop`, reason `operation-failed`, new checkpoint | `operation-failed / retry`                                     | retry                                                                                              |
| the host refused with nothing moved                                                          | `blocked / stop`, reason `host-refused`, new checkpoint     | `host-refused / stop`                                          | retry, or stop as D4 says, with the host's message, and D3's findings if the verdict is now `held` |

- ARC still puts the draft lock back wherever it does today.
- After a refusal with nothing moved, ARC reads the verdict once more to explain it. ARC sends nothing further while it
  does this. A base that moved keeps the prerequisite's own path.
- A retry reads everything afresh, so a rerun check that passes lets it through. The result names the failed attempt
  where ARC's check reading carries it, as it does today for the pull request's own runs.
- A required review that goes missing after the approval stops the merge as D4 says, and the approval stands. So does a
  review of ARC's own that is still open, which the prerequisite already handles this way.
- `merge-outcome-unknown` keeps its own result, which confirms what happened before anything is sent again.
- **A failure before the checkpoint has been read keeps today's result.** Only the checkpoint says whether it is a
  delivery's. That stop does not end the approval, so the same handle works once the checkpoint can be read. Its printed
  step still makes a new checkpoint, which asks again, as today.
- **Limit: a change that ends the approval can come with another failure.** A push or a retarget in the middle of an
  attempt can show up as a refusal or a failed read, or be followed by a lock that could not be put back, and the result
  may then only say to retry. The next attempt compares what the approval covers before it merges, so it ends the
  approval and sends nothing. The loss is that one attempt, and it takes a change in the same moment. Closing it would
  mean comparing everything again after each failure.
- **The row for a lock that could not be put back also covers the read before it (A3).** For a design unit,
  `restoreIntegrationMergeLock` reads the pull request again first. If that read fails, it does not try the lock, and
  its `operation-failed` result does not mention it. The result now says what the row says, and its command names the
  target ARC last read.
- **After a lock that could not be put back, the next attempt decides.** The session runs the lock's command and then
  the merge command again, even where the lock's command refuses because the head moved. That attempt compares what the
  approval covers, and only it can count a new approval.
- **A changed meta has its own reason, `record-moved` (A3).** `runIntegrationMerge` reports it as `head-mismatch` today.
  That reason stays where the head, the pull request or a branch differs too. The next action is still a new checkpoint.
- **The count of approvals asked again follows the same rules (A2).** The prerequisite has each merge result carry that
  count (`approvalAskedAgain`). Today `integrationApprovalAskedAgain` counts one for a design unit's `checks-failed`
  whatever the result's state, and `reconcileMeasures` counts one for every base merge on an Errand. From now on no row
  above counts one. Neither does an Errand's base merge made before its ask, so the command printed there says that no
  approval was given yet. A base merge that a merge command calls for after the approval still counts one. So does an
  approval that ends because the unit's meta, its lifecycle or its saved settlement changed, which
  `integrationApprovalAskedAgain` counts as zero today (A3).

### D8. Documents and decisions

- **Workflows, methods and rules,** in both copies: `integrate-design-unit.md` (the checkpoint's new stops, the merge's
  retries that keep the approval, and the instruction D2 removes), `run-errand.md` (what the merge act's read before the
  ask can now answer, the base merge and the wait that it can call for, `merge-not-ready`, the release-only route for a
  missing review, what follows the wait after the approval, and retries that keep the approval), `code-review.md` (the
  wait without the option only reports), `strategy-integration.md` (host admission, and what a merge approval covers),
  `DEV-RULES.ARC.md` § Review-Increment Invariant (its terms for a clean base reconcile also cover an Errand before its
  ask; one resolved by hand keeps its approval first), and `strategy-concurrent-work.md` (ARC stops at a merge queue,
  and a person adds the pull request to it). In `integrate-design-unit.md` the edits apply to a design unit delivered as
  one change, and one with a Delivery Plan keeps today's steps.
- **Reference:** `TECHNICAL-OVERVIEW.md` § Self-Hosting Review Gate, and the help of the two commands that gain an
  option.
- **ADR-054,** new, records four decisions and one reason: the host's merge verdict decides and ARC's readings only
  explain; what an approval covers and what ends it; a missing required review holds the ask; an Errand is asked for
  after its base merge and its checks, so a clean base merge needs no approval of its own; and why a reconcile no longer
  needs the base's history explained. That rule is already gone. It dated from before ARC tested the merge itself, which
  `observeGitMergeFeasibility` now does for the exact pair. The history evidence counts every squashed, rebased or
  directly pushed commit outside an archived design unit as unexplained, so the rule refused sound merges and caught
  nothing the test does not.
- **ADR-051** says that a merge approval also binds the host's merge policy, which D6 ends. A dated amendment there says
  what an approval binds now.
- **No ADR:** the merge method follows the branch's rules, which is a fuller read behind an existing check and is plain
  from the code. The new port, module, option and reason names are tactical choices. The closure read before an Errand's
  base merge follows the checkpoint's existing rule, and the count follows D7.

## Alternatives & Rationale

- **Keep judging required checks, more precisely.** Rejected. It means copying GitHub's rules on apps, triggers,
  attempts and test merges, and each new rule kind would leave the copy further behind.
- **Let the merge request find out.** Rejected. An account that may bypass the rules gets no refusal.
- **Let the approver say to ask without a missing review.** Rejected. `held` does not say how many rules are unmet, and
  the request cannot limit a bypass to the review. A person can still do it knowingly on GitHub.
- **Ask while a review thread is open, if the approval will close it.** Rejected. ARC settles its threads before the
  ask, so the case has no use, and `held` cannot show that the thread is the only thing left.
- **Leave an Errand's base merge until after its approval.** Rejected. The base merge makes a new head, so the approval
  is spent and ARC asks twice.
- **Ask for an Errand's merge while its checks still run.** Rejected. A failed check usually means a new head and a
  second approval, and the longer an approval waits, the likelier the base moves under it. The cost is that the ask
  comes after CI finishes.
- **Read the state through GraphQL.** Rejected for now. The REST answer ARC already gets carries the same value, which
  matched in every comparison made. GitHub documents the list of values only for GraphQL, so an unrecognized value stops
  and is never permission. GitHub Enterprise Server is untested, and the same rule covers it.
- **Carry the verdict on the shared admission observation.** Rejected. Deliveries read that observation too, so their
  reads and results would change. It also answers a different question: whether Git can merge the head.
- **Use GitHub's words in the shared code.** Rejected. ADR-005 keeps one host's words out of it, and other hosts give
  the same answer in other words. GitLab's `detailed_merge_status` has `mergeable`, `conflict`, `need_rebase` and
  `checking`, and separate values for the rules that hold a merge.
- **Change what the fingerprint digests.** Rejected. It would hold only what both commands already compare one by one,
  and every approval waiting at the upgrade would be asked for again.
- **Wait with the draft lock off while a restarted check runs.** Rejected. A wait that stops early would leave the pull
  request unlocked with nothing to restore it.
- **Split the merge state from the approval's lifetime.** Rejected. Both change the same results in the same two merge
  commands, and D7's first and last rows need D1 and D3. This stays one design unit, well below the size marks that
  would prompt a split.

## Cross-cutting Considerations

- **Security.** Outside a delivery, ARC no longer depends on the host to refuse a merge that it reports as blocked. No
  reading of ARC's can turn `held` into permission.
- **Behavior changes people will notice.** An account that may bypass the rules can no longer land through ARC past an
  unmet one, so a project where one person works under a required review they bypass has to merge on GitHub or drop the
  rule. An Errand's ask comes after its checks, and after any base merge it needs.
- **Performance.** Nothing is added to session start, `arc status`, `agenda`, `locus`, `inbox`, `save`, `sync` or a
  projection refresh. The ask and the merge each read the verdict once, which is up to three requests while the host is
  computing. Resolving the merge method adds the reads of the branch's rules. Lifting the lock, a refusal, a `held`
  verdict and a check reading that would hold a step each add their own. One read grows with the number of finished
  units: making the plan reads them when the base has moved. The merge command does that today, and an Errand's merge
  act now does it too.
- **Compatibility.** No stored record changes shape, and an approval waiting at the upgrade stays valid.
- **Testing.** The adapter and the rules reader are unit-tested through the existing fake runners, with recorded GitHub
  answers as fixtures. The decision, the explanation and every step are tested through a fake of the port. Both merge
  commands get a test for each row of D7's table, and one each showing that a last read that is `held`, or that still
  shows a draft, sends no merge. The two kinds of branch in D2 are tested in pairs, with the same check reading. A
  supplied command is tested by running it as printed.
- **Order of work.** D1 and D2 come first, since the rest uses them. D6 and D7 do not depend on each other.

## Success Criteria

1. Outside a delivery, for each verdict in D2, each step in D4 gives the listed result. With `held`, no test reaches the
   merge call, including one whose `mergePinned` would succeed.
2. A required check that the host counts as met holds nothing where ARC's own reading disagrees, such as a passed check
   whose Actions run ARC cannot identify, which it reads as pending. That is shown for review status, the checkpoint, an
   Errand's ask and both merge commands, and no workflow step between the approval and the merge command holds it
   either.
3. Outside a delivery, on a branch that requires an approving review, no checkpoint handle is created and no `act-ready`
   is returned until the review is given.
4. Each finding in D3 is named in the stop it causes. With nothing found, the stop names the branch's other rules.
5. A checkpoint with a check still running and an open review reports the review. One with an open verification task
   reports that.
6. An Errand whose base has overlapping changes merges the base in first and is then asked once. An Errand that
   conflicts with its base gets the base merge's result, not `closure-open`, and a resolution made by hand reaches the
   approver before its commit. Where the branch requires threads to be resolved, an Errand with an open one gets no
   `act-ready` until it is closed.
7. A method that the branch forbids is blocked before the ask: for a ruleset, for a merge queue, and for classic linear
   history read by an account that may bypass it and by one that may not. The stop for a merge queue says how to merge.
8. Every row of D7's table, and an Errand's wait that fails after the approval, keeps the same handle or request, and
   sending that again after the cause clears merges without a second approval. After a refusal, no second merge call is
   sent.
9. Changing whether the repository allows a method nobody chose leaves an open approval valid.
10. A delivery's review status, checkpoint, merge and fingerprint make the same reads and give the same results before
    and after.
11. Read against live pull requests on this repository, the checkpoint and an Errand's merge act report the verdict that
    GitHub's state maps to, on a blocked one and on one that can merge.
12. Only the GitHub adapter and its tests name GitHub's merge states. The checkpoint, both merge commands, an Errand's
    merge act and the wait are tested through a fake of the port.
13. On a branch that names no required check, a run in progress holds review status, the checkpoint, an Errand's ask and
    both merge commands, a failed run stops them, and an `unreported` head goes ahead with its note. On a branch that
    names one, the same readings hold none of them once the host allows the merge. Where the rules cannot be read, each
    gives a retry.
14. Before its ask, an Errand whose base has overlapping changes while a review is open gets `closure-open` naming that
    review, and no base merge. Once the review is settled, it gets the base merge (A1).
15. No row of D7's table, and no base merge on an Errand before its ask, gives a result that counts an approval asked
    again. A base merge that a merge command calls for after the approval counts one (A2).
16. A design unit's approval and an Errand's, each refused once because something it covers changed, go through once
    that change is undone. Where the read before the lock is put back fails, the result says that the pull request may
    still be unlocked, and gives the command that locks it. A changed meta is reported as `record-moved`, and that
    result, one for a changed lifecycle and one for a changed settlement each count one approval asked again (A3).

## Open Questions

None that block the build. One is settled by use: how often GitHub takes longer than three reads to compute the state.
In the test it took about two seconds after a base move. If retries prove common, the bound is raised.

## Amendments

- **A1** — 2026-12-28 — spec-depth: an Errand's open review is named before a clean base merge. _Supersedes:_ none.
  _Trigger:_ door. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A2** — 2026-12-28 — spec-depth: a merge result counts a new approval only where D7 ends one. _Supersedes:_ none.
  _Trigger:_ door. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A3** — 2026-12-28 — spec-depth: an undone change keeps an approval; a lock left off is reported. _Supersedes:_ none.
  _Trigger:_ door. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.

---
