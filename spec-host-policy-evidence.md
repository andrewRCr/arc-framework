# Spec (`detailed` · `RFC`): host-policy-evidence

- **Origin:** [internal]

- **Purpose:** Let GitHub's own merge state decide whether ARC may ask for a merge and send it, and keep a person's
  approval until something it covers changes.

---

## Introduction / Context

A person's merge approval is the scarce thing in a landing. ARC spends it badly in two ways.

**It asks for merges the host will refuse, and sends merges the host's rules forbid.** ARC judges required checks for
itself, by name, and reads one of the rule kinds that can hold a merge. It names a missing required review and asks
anyway. It picks a merge method from three repository settings and never reads the branch's rules. GitHub already
computes one verdict from every rule on the branch, its merge state, and ARC does not read it.

For most accounts the cost is a refused merge. For an account that may bypass the rules it is worse: GitHub accepts
ARC's merge request and lands the pull request past a missing review, a missing check or an open thread. A test with the
request `mergePinned` sends confirmed this under both classic protection and rulesets. In the same test the merge state
read `blocked` each time.

**It asks for an approval again when nothing approved has changed:** after a failed read or merge call, after a change
to a merge method nobody chose, or after a required check that failed and then passed on the same head.

**Prerequisite.** This builds on a change to review closure and merging that is not on `main` yet, and starts once it
is. It relies on that change for four things: `arc review resolve` answers an Errand's merge act with `act-ready` or
`closure-open`; a branch with no required check waits for the pull request's own runs and then reaches the ask with a
note (`unreported`); both merge commands read review closure live; and both observe again when the base moves while a
refusal is being classified. If any of these is missing when it lands, this design is amended before the build.

## Goals

- ARC never sends a merge that GitHub reports as blocked, whoever's account it runs under.
- ARC asks for a merge approval only when the merge can go through, or when the approval itself clears what holds it.
- When something holds a merge, ARC says what it is and what clears it.
- An approval lasts until something it covers changes.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- Working out which result satisfies a required check, by app, trigger, attempt or test merge.
- A way to ask for, or send, a merge while a required review is missing.
- Keeping an approval across a new head, a clean base merge included.
- Stack members and delivery landings, which keep today's reads, order and results.
- Driving a merge queue, or evaluating rule kinds that ARC only names.
- A review policy that the host does not encode.
- Predicting whether an optional check will ever appear. No host read can say.
- Closing a design unit that a person merged on GitHub without an ARC checkpoint. It is archived, but its closing stops
  and keeps the checkout. That stays an open limit until it is built separately. This repository cannot meet it, since
  its rules let no one bypass them.
- Removing the rule that a reconcile needs the base's history explained. That ships on its own beforehand; if it has
  not, it is added here by amendment before the build.

## Proposed Design

### D1. One read of the host's merge state

`createGhChangeRequestMergeObservationPort` already gets the pull request from the REST API and keeps only `mergeable`.
The same answer carries `mergeable_state`, `rebaseable` and `draft`. One parser, `parseHostMergeState`, reads all three.
It lives in a new provider-neutral module, `host-merge-state.ts`, with the decision in D2. Two reads use it:

- **The admission observation.** `ChangeRequestMergeObservation` gains an optional `hostMerge` field: `{ state,
  rebaseable, draft }`. It sits beside today's `state` and is not a new value of it, because review applicability reads
  that `state` too (`normalizeHostAdmission`), and a missing review says nothing about whether earlier evidence still
  applies.
- **A light read,** `readHostMergeState(target)`, for the steps that need only the verdict: an Errand's ask, the wait
  before a merge, and the last read before a merge. It refuses an answer about any other head.

`state` is one of `clean`, `unstable`, `has_hooks`, `blocked`, `behind`, `dirty` and `unknown`. A value ARC does not
recognize, or an answer without one, counts as unavailable and never as permission. While GitHub is still computing, the
read repeats as it does for a null `mergeable` today: up to `MAX_PULL_READS`, `RECOMPUTATION_PAUSE_MS` apart.

### D2. What each state means

One function, `decideHostMerge`, turns the answer into a decision, and every step uses it:

| Host answer                                        | Decision                                                                                                        |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `clean`, `unstable`, `has_hooks`                   | proceed                                                                                                         |
| `blocked`                                          | explain it (D3), then wait or stop                                                                              |
| `behind`                                           | reconcile; where Git shows that the head contains the base, retry                                               |
| `dirty`                                            | Git's own merge test decides, as today; where it finds no conflict, retry                                       |
| `unknown` or unavailable                           | retry                                                                                                           |
| a draft while `merge.lock` is `none`, in any state | stop, `pull-request-draft`: GitHub can call a draft `clean` and still refuse it, and ARC will not mark it ready |
| `rebaseable` is `false` and the method is `rebase` | stop, `rebase-unavailable`: GitHub cannot replay the commits, though the merge itself is clean                  |

**Where it applies.** `composeCheckpointMovementPlan` applies it for the checkpoint and both merge commands. A needed
reconcile comes before a `blocked` state, since it makes a new head whose checks and reviews are read afresh. Only a
plan that would otherwise be `proceed` becomes `blocked`, with the new reason `host-rules-unmet`. For a delivery the
plan ignores the field.

**The verdict comes before ARC's own check reading.** Today both merge commands return on a pending or failed
`observeChecks` before they read the host, and the checkpoint refuses any result but `green` or `unreported`. Now the
final plan is read first. Where the branch names a required status check and the state allows the merge, ARC does not
consult its own reading. Where the branch names none, the state says nothing about CI, so the prerequisite's handling
runs as it stands, in the wait too. Every other reader of checks, such as review status, keeps reporting them and
decides nothing about a merge.

**A current base.** ARC keeps today's reading of the rule that requires one (`readGhRequiredStatusPolicy`). The state
covers what it misses: GitHub leaves classic protection's `strict` setting out of the branch answer that
`classicStrictCurrentness` reads, so that rule is never seen today.

### D3. Explaining a blocked merge

`explainHostBlock(target)` runs only when the state is `blocked`. It returns every finding it can make:

| Finding            | Read with                                                    | Effect                                   |
| ------------------ | ------------------------------------------------------------ | ---------------------------------------- |
| check running      | `observeRequiredChecks`                                      | wait                                     |
| check not reported | `observeRequiredChecks`                                      | wait                                     |
| check failed       | `observeRequiredChecks`                                      | stop                                     |
| review required    | `createGhHostReviewPort`                                     | stop                                     |
| changes requested  | `createGhHostReviewPort`                                     | stop                                     |
| review thread open | `readThreads`, where the branch requires threads be resolved | stop, unless the approval closes it (D4) |

- **Any stopping finding stops.** Otherwise ARC waits.
- **Nothing found.** ARC reads the state once more after `RECOMPUTATION_PAUSE_MS`. If it is still `blocked`, ARC stops
  and names what it could not judge: each rule kind on the branch that it does not read, and that a check it reads as
  passed may not satisfy the rule, such as one from another app. It leaves out kinds that never hold a merge:
  `creation`, `deletion` and `non_fast_forward`.
- **These readings never permit a merge.** A mistake in one costs a poor message, or a stop in place of a wait.
- **A failed read** is reported as something ARC could not check, and gives a retry.

**One reader of the branch's rules,** `readGhBranchRules(repository, branch)`, supplies the thread rule, the unread
kinds and the merge method's rules (D6). It reads rulesets from `rules/branches/{branch}`, sharing its parser with
`readGhRequiredStatusPolicy`. For classic protection it reads `branchProtectionRule` where the account can see it, and
`refUpdateRule` otherwise. The order matters: `refUpdateRule` leaves out rules the account may bypass. The
required-check reader stays separate, so polling it costs no more than today.

**A check tied to the draft lock.** With `merge.lock: draft`, two setups can stall a merge. A required check that runs
only on a ready pull request never starts. One that also runs when a pull request is marked ready starts again as ARC
lifts the lock, and ARC then puts the lock back, so a plain retry repeats it. ARC does not try to detect either setup.
When it reports a required check that has not reported on a draft, or that is running after ARC lifted the lock, it adds
the way out: mark the pull request ready on GitHub, let the check finish, and continue. Changing the trigger or turning
the lock off avoids it next time. An approval already given stands.

### D4. How each step reports it

| Step                      | Wait                                               | Stop                                        | Retry                            | Reconcile                         |
| ------------------------- | -------------------------------------------------- | ------------------------------------------- | -------------------------------- | --------------------------------- |
| `checkpointIntegration`   | `blocked / stop`, `host-rules-unmet`; run it again | `blocked / stop`, with the reason           | `host-pending`, as today         | as today                          |
| `resolveErrandActClosure` | `host-not-ready / await`                           | `host-not-ready / stop`                     | `host-not-ready / retry`         | `host-not-ready / reconcile-base` |
| `arc review checks await` | keeps polling                                      | ends; the next command decides              | keeps polling                    | ends; the next command decides    |
| `mergeIntegration`        | `awaiting-checks / retry`, as today                | `blocked / retry`, with the reason          | `host-pending / retry`, as today | as today                          |
| `mergeErrand`             | `awaiting-checks / retry`, as today                | `host-rules-unmet / retry`, with the reason | `host-pending / retry`, as today | as today                          |

Every stop carries the findings and the command that continues once they are cleared. A stopped checkpoint creates no
handle.

**The ask.** ARC asks for a merge only from a ready checkpoint or an `act-ready` result.

- **An Errand's required checks finish before its ask.** Today `run-errand.md` asks first and waits afterwards. Now it
  runs the wait, then asks, then waits again before the merge for whatever the settlements changed. This matches the
  checkpoint, and leaves little time for the base to move between the approval and the merge.
- **A thread the approval closes.** An Errand's final settlements run after its approval, so an open thread can be the
  only thing holding the merge. `resolveErrandActClosure` then returns `act-ready` with the open threads listed.
  `run-errand.md` asks only when each one is among the settlements the ask names, and otherwise stops for it. A design
  unit's responses are finished before its checkpoint, so an open thread always stops it.
- **A missing required review** stops both. The stop says that a person whose account may bypass the rules can merge on
  GitHub, and what ARC closes afterwards: an Errand fully, a design unit up to its archive.

**The wait.** `arc review checks await` gains `--for-merge`. With it, the command polls `readHostMergeState` within its
existing bounds until nothing is left that waiting can clear, then returns `settled / complete` with the state and
findings. A failed required check keeps today's `failed / stop` with its logs. `run-errand.md` passes the option.
Without it the command reports checks exactly as it does today, which is how `code-review.md` uses it.

### D5. The last read before the merge

When a merge command has lifted the draft lock, it calls `readHostMergeState` once more before `mergePinned`. Where no
lock was lifted, the final plan's read is the last one; it already follows the settlement. If the last read does not
allow the merge, ARC puts the lock back and reports as D4 says.

**Limit.** A change after the last read goes unseen. The request is pinned to the exact head. For an account that cannot
bypass the rules, GitHub refuses a merge they forbid. For one that can, a rule that stops being met in that moment is
passed over. A base that moves, a retarget or a rule change that still allows the merge can also land unseen. Each needs
someone, or a check, to act in the moment before the merge, so it should be rare; CI on the base is the backstop. A
check that restarts when the lock lifts belongs here too: GitHub may accept the merge on the head's earlier pass before
the new run appears. Only a project whose checks restart this way meets that case, and changing the trigger closes it.
Closing the rest needs GitHub to take those facts as conditions of the merge.

### D6. The merge method follows the branch

`readPolicy` takes the target branch, and a method is allowed only when all of these allow it:

- the repository's three settings;
- every `pull_request` rule's `allowed_merge_methods`;
- linear history, from a `required_linear_history` rule or classic protection, which rules out a merge commit. An
  account that may bypass the rule sees a `clean` state, so the state alone does not catch this.

A `merge_queue` rule gives `blocked / stop` with the new reason `merge-queue`. Rules that cannot be read give
`policy-unreadable`, as an unreadable repository does today. `arc review merge-method resolve` gains `--base <branch>`,
which defaults to `branch.base`. Delivery's call passes no branch and reads the repository's settings as today.

**The fingerprint covers the chosen method only.** `policyFingerprint` becomes a digest of the repository, the branch,
the stack position and the chosen method. Allowing or forbidding a method nobody chose no longer changes it. If the
chosen method is forbidden, the resolver blocks as it does today. A delivery's fingerprint keeps today's inputs.

### D7. What an approval covers, and what ends it

A merge approval covers the pull request and its target branch, the exact head, and the merge method. For a design unit
it also covers the lifecycle version and the settlement its checkpoint saved. For an Errand it also covers the claim and
the lane. ARC asks again when one of these changes, when the chosen method is forbidden, or when the saved settlement no
longer matches its target. Any new head asks again. A review response that finishes later on the same head changes none
of them.

Everything else keeps the approval, and the result carries the same checkpoint handle or merge request to send again:

| What happened                              | Design unit today                           | Errand today          | From now on                                      |
| ------------------------------------------ | ------------------------------------------- | --------------------- | ------------------------------------------------ |
| a required check failed                    | `invalidated / checkpoint`                  | `invalidated`         | retry, `host-rules-unmet`, naming the check      |
| the final plan could not be read           | `invalidated / checkpoint`                  | retry                 | retry                                            |
| the merge method's rules could not be read | `invalidated / checkpoint`                  | retry                 | retry                                            |
| the lock could not be lifted               | `invalidated / checkpoint`                  | retry, or stop        | retry, or stop where a retry cannot help         |
| a read or the merge call failed            | `operation-failed / stop`, checkpoint again | retry                 | retry                                            |
| the host refused with nothing moved        | `host-refused / stop`, checkpoint again     | `host-refused / stop` | retry, with the host's message and D3's findings |

- ARC still puts the draft lock back wherever it does today.
- A retry reads everything afresh, so a rerun check that passes lets it through. The result names the failed attempt
  where GitHub lists it.
- A required review that goes missing after the approval stops the merge as D4 says, and the approval stands. So does a
  review of ARC's own that is still open, which the prerequisite already handles this way.
- `merge-outcome-unknown` keeps its own result, which confirms what happened before anything is sent again.

### D8. Documents and decisions

- **Workflows and methods,** in both copies: `integrate-design-unit.md` (the checkpoint's new stops), `run-errand.md`
  (the wait before the ask, `host-not-ready`, the threads an ask names, and retries that keep the approval),
  `code-review.md` (the wait without the option only reports), and `strategy-integration.md` (host admission).
- **Reference:** `TECHNICAL-OVERVIEW.md` § Self-Hosting Review Gate, and the help of the two commands that gain an
  option.
- **ADR-054,** new, records three decisions and one reason: GitHub's merge state decides and ARC's readings only
  explain; what an approval covers and what ends it; a missing required review holds the ask; and why a reconcile no
  longer needs the base's history explained.
- **No ADR:** the merge method follows the branch's rules, which is a fuller read behind an existing check and is plain
  from the code. The new field, module, option and reason names are tactical choices.

## Alternatives & Rationale

- **Keep judging required checks, more precisely.** Rejected. It means copying GitHub's rules on apps, triggers,
  attempts and test merges, and each new rule kind would leave the copy further behind.
- **Let the merge request find out.** Rejected. An account that may bypass the rules gets no refusal.
- **Let the approver say to ask without a missing review.** Rejected. `blocked` does not say how many rules are unmet,
  and the request cannot limit a bypass to the review. A person can still do it knowingly on GitHub.
- **Ask for an Errand's merge while its checks still run.** Rejected. A failed check usually means a new head and a
  second approval, and the longer an approval waits, the likelier the base moves under it. The cost is that the ask
  comes after CI finishes.
- **Read the state through GraphQL.** Rejected for now. The REST answer ARC already gets carries the same value, which
  matched in every comparison made. GitHub documents the list of values only for GraphQL, so an unrecognized value gives
  a retry and never a merge. GitHub Enterprise Server is untested, and the same rule covers it.
- **Add `blocked` as a new admission state.** Rejected, for the reason in D1.
- **Wait with the draft lock off while a restarted check runs.** Rejected. A wait that stops early would leave the pull
  request unlocked with nothing to restore it.
- **Split the merge state from the approval's lifetime.** Rejected. Both change the same results in the same two merge
  commands, and D7's first and last rows need D3. This stays one design unit, well below the size marks that would
  prompt a split.

## Cross-cutting Considerations

- **Security.** ARC stops depending on the host to refuse a forbidden merge. No reading of ARC's can turn `blocked` into
  permission.
- **Behavior changes people will notice.** An account that may bypass the rules can no longer land through ARC past an
  unmet one, so a project where one person works under a required review they bypass has to merge on GitHub or drop the
  rule. An Errand's ask comes after its required checks.
- **Performance.** Nothing is added to session start, `arc status`, `agenda`, `locus`, `inbox`, `save`, `sync` or a
  projection refresh. No added read grows with a project's history.
- **Compatibility.** Fingerprints of open checkpoints change once, so an approval waiting at the upgrade is asked for
  again. No stored record changes shape: the fingerprint is already an opaque digest.
- **Testing.** The parser, the decision, the explanation and the rules reader are unit-tested through the existing fake
  runners, with answers recorded from the test repository as fixtures. Both merge commands get a test for each row of
  D7's table, and one that shows a `blocked` last read sends no merge.
- **Order of work.** D1 and D2 come first, since the rest uses them. D6 and D7 do not depend on each other.

## Success Criteria

1. For each answer in D2, each step in D4 gives the listed result. With `blocked`, no test reaches the merge call,
   including one whose `mergePinned` would succeed.
2. A required check that GitHub counts as met does not hold a merge, even where ARC's own reading says pending, as for a
   check that runs only on push.
3. On a branch that requires an approving review, no checkpoint handle is created and no `act-ready` is returned until
   the review is given.
4. Each finding in D3 is named in the stop it causes. With nothing found, the stop names the unread rule kinds.
5. An Errand whose only block is an open thread reaches the ask only when the ask names that thread's settlement. It
   then merges without a second approval.
6. A method that the branch forbids is blocked before the ask: for a ruleset, and for classic linear history read by an
   account that may bypass it and by one that may not.
7. Every row of D7's table returns the same handle or request, and sending that again after the cause clears merges
   without a second approval.
8. Changing whether the repository allows a method nobody chose leaves an open approval valid.
9. A delivery's checkpoint, merge and fingerprint give the same results before and after.
10. Read against live pull requests on this repository, the checkpoint and an Errand's merge act report the state GitHub
    shows, on a blocked one and on one that can merge.

## Open Questions

None that block the build. One is settled by use: how often GitHub takes longer than three reads to compute the state.
In the test it took about two seconds after a base move. If retries prove common, the bound is raised.

---
