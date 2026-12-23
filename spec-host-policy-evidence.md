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

- Working out which check result satisfies a required check, by app, trigger, attempt or test merge.
- A way to ask for, or send, a merge while a required review is missing.
- Keeping an approval across a new head, a clean base merge included.
- Stack members and delivery landings, which keep today's reads and results.
- Driving a merge queue, or evaluating rule kinds that ARC only names.
- A review policy that the host does not encode.
- Closing a design unit that a person merged on GitHub without an ARC checkpoint. Its archive works, but the closing
  stops and keeps the checkout. That stays an open limit until it is built separately.
- Removing the rule that a reconcile needs the base's history explained. That ships on its own beforehand; if it has
  not, it is added here by amendment before the build.

## Proposed Design

### D1. One read of the host's merge state

`createGhChangeRequestMergeObservationPort` already gets the pull request from the REST API and keeps only `mergeable`.
The same answer carries `mergeable_state`, `rebaseable` and `draft`. The adapter parses all three through one function,
`parseHostMergeState`, in a new provider-neutral module, `host-merge-state.ts`. Two callers share it:

- **The admission observation.** `ChangeRequestMergeObservation` gains an optional `hostMerge` field: `{ state,
  rebaseable, draft }`. It is a field beside today's `state`, not a new value of it, because review applicability reads
  that `state` too (`normalizeHostAdmission`), and a missing review says nothing about whether earlier evidence still
  applies.
- **A light read,** `readHostMergeState(target)`, for the steps that need only the verdict: an Errand's ask, the wait
  before a merge, and the last read before a merge. It refuses an answer whose head is not the one asked about.

`state` is one of `clean`, `unstable`, `has_hooks`, `blocked`, `behind`, `dirty` and `unknown`. A value ARC does not
recognize, or an answer without one, is reported as unavailable and never read as permission. `unknown` repeats the read
as a null `mergeable` does today: up to `MAX_PULL_READS`, `RECOMPUTATION_PAUSE_MS` apart.

### D2. What each state means

| State                            | Result                                                                                                           |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `clean`, `unstable`, `has_hooks` | proceed                                                                                                          |
| `blocked`                        | explain it (D3), then wait or stop                                                                               |
| `behind`                         | `base-currentness-required`; where Git shows that the head contains the base, read again, then stop with a retry |
| `dirty`                          | Git's own merge test decides, as today; where it finds no conflict, read again, then stop with a retry           |
| `unknown`, unavailable           | stop with a retry                                                                                                |

`composeCheckpointMovementPlan` applies this for the checkpoint and both merge commands. A needed reconcile comes before
a `blocked` state, since it makes a new head whose checks and reviews are read afresh. Only a plan that would otherwise
be `proceed` becomes `blocked` with the new reason `host-rules-unmet`. The plan takes the verdict only for a pull
request outside a delivery, so delivery plans do not change.

ARC keeps reading the rule that requires a current base (`readGhRequiredStatusPolicy`), because `blocked` can hide
`behind`. The state also covers what that read misses: GitHub leaves out classic protection's `strict` setting for an
account without administrator access.

**The verdict comes before ARC's own check reading.** Both merge commands return on a pending or failed `observeChecks`
before they read the host today. They now read the final plan first. Where the state allows the merge and the branch
names a required status check, ARC does not consult its own reading at all. Where the branch names none, the state says
nothing about CI, so the prerequisite's handling runs as it stands. `checkpointIntegration` reads the plan first
already; its refusal of any result but `green` or `unreported` follows the same rule.

### D3. Explaining a blocked merge

`explainHostBlock(target)` runs only when the state is `blocked`. It returns every finding it can make:

| Finding              | Read with                                                   | Effect                              |
| -------------------- | ----------------------------------------------------------- | ----------------------------------- |
| check running        | `observeRequiredChecks`                                     | wait                                |
| check not reported   | `observeRequiredChecks`                                     | wait, or stop if lock-tied          |
| check failed         | `observeRequiredChecks`                                     | stop                                |
| review required      | `readHostReview`                                            | stop                                |
| changes requested    | `readHostReview`                                            | stop                                |
| review thread open   | `readThreads`, where a rule requires threads to be resolved | stop, unless the approval closes it |
| rule ARC cannot read | `rules/branches/{branch}`                                   | stop, naming the rule kinds         |

- **Any stopping finding stops.** Otherwise ARC waits. "Wait" is each step's existing result for a pending check: a
  refusal with a retry at the checkpoint, `awaiting-checks / retry` in the merge commands, and polling in the wait.
- **Nothing found.** ARC reads the state once more after `RECOMPUTATION_PAUSE_MS`. If it is still `blocked`, the stop
  names each rule kind on the branch that ARC does not read. It leaves out kinds that never hold a merge: `creation`,
  `deletion` and `non_fast_forward`.
- **These readings never permit a merge.** A mistake in one costs a poor message, or a stop in place of a wait.
- **A failed read** is reported as a finding ARC could not make, and stops with a retry.

**A check tied to the draft lock.** With `merge.lock: draft`, two setups can stall a merge. A required check that runs
only on a ready pull request never starts. One that also runs when a pull request is marked ready starts again as ARC
lifts the lock. ARC stops for the first when the check has not reported, the pull request is a draft and a second read
agrees; it stops for the second when the last read (D5) or GitHub's refusal shows the check pending after ARC lifted the
lock. Both stops name the check and say: mark the pull request ready on GitHub, let the check finish, and continue.
Changing the trigger or turning the lock off avoids it next time. An approval already given stands.

### D4. The ask

- **A design unit.** `checkpointIntegration` returns `blocked / stop` with reason `host-rules-unmet` and the findings,
  and creates no checkpoint handle.
- **An Errand.** For a merge act whose review is closed, `resolveErrandActClosure` calls `readHostMergeState`. It
  returns `act-ready` when the state allows the merge. Otherwise it returns `host-not-ready / recheck` with the state
  and findings, and the workflow does not ask. For `behind` and `dirty` the workflow goes to its base-merge step.
- **A thread the approval closes.** An Errand's final settlements run after its approval, so an open thread can be the
  only thing holding the merge. `act-ready` then lists the open threads. `run-errand.md` asks only when each one is
  among the settlements the ask names, and otherwise stops for it. A design unit's responses are finished before its
  checkpoint, so an open thread always stops it.
- **A missing required review** stops both. The stop says that a person whose account may bypass the rules can merge on
  GitHub, and what ARC closes afterwards: an Errand fully, a design unit up to its archive.
- **A draft with no ARC lock.** GitHub can report `clean` for a draft and still refuse to merge it. With `merge.lock:
  none`, a draft pull request stops with reason `pull-request-draft`, and the person marks it ready.

### D5. The wait and the merge

- **The wait before a merge.** `arc review checks await` gains `--for-merge`. With it, the command polls
  `readHostMergeState` within its existing bounds. It returns `green / complete` when the state allows the merge, or
  when open threads are the only finding left; the merge command then decides. It returns `host-rules-unmet / stop` for
  a finding that waiting cannot clear. `run-errand.md` passes the option before a merge. Without it the command reports
  checks as it does today, which is how `code-review.md` uses it.
- **The last read.** When a merge command has lifted the draft lock, it calls `readHostMergeState` once more before
  `mergePinned`. Where no lock was lifted, the final plan's read is the last one; it already follows the settlement. If
  the last read does not allow the merge, ARC puts the lock back and stops as D3 says.
- **After approval,** a required review that has gone missing gives `host-rules-unmet / retry` with the same approval.

**Limit.** A change after the last read goes unseen. The request is pinned to the exact head. For an account that cannot
bypass the rules, GitHub refuses a merge they forbid. For one that can, a rule that stops being met in that moment is
passed over. A base that moves, a retarget or a rule change that still allows the merge can also land unseen. Each needs
someone, or a check, to act in the moment before the merge, so it should be rare; CI on the base is the backstop. A
check that restarts when the lock lifts belongs here too: GitHub may accept the merge on the head's earlier pass before
the new run appears. Closing this needs GitHub to take those facts as conditions of the merge.

### D6. The merge method follows the branch

`readPolicy` takes the target branch, and a method is allowed only when all of these allow it:

- the repository's three settings;
- every `pull_request` rule's `allowed_merge_methods`;
- linear history, which rules out a merge commit. It comes from a `required_linear_history` rule, or from classic
  protection: `branchProtectionRule` where the account can read it, and `refUpdateRule` otherwise. The order matters,
  because `refUpdateRule` leaves out rules the account may bypass, and the merge state then reads `clean`.

A `merge_queue` rule gives `blocked / stop` with the new reason `merge-queue`. `arc review merge-method resolve` gains
`--base <branch>`, which defaults to `branch.base`. Delivery's call passes no branch and reads the repository's settings
as today.

With the rebase method, a `rebaseable` of `false` stops before the ask with reason `rebase-unavailable`. It is read only
once the state is no longer `unknown`.

**The fingerprint covers the chosen method only.** `policyFingerprint` becomes a digest of the repository, the branch,
the stack position and the chosen method. Allowing or forbidding a method nobody chose no longer changes it. If the
chosen method is forbidden, the resolver blocks as it does today. A delivery's fingerprint keeps today's inputs.

### D7. What an approval covers, and what ends it

A merge approval covers the pull request and its target branch, the exact head, and the merge method. For a design unit
it also covers the lifecycle version and the settlement its checkpoint saved. For an Errand it also covers the claim and
the lane. ARC asks again when one of these changes, and any new head asks again. A review response that finishes later
on the same head changes none of them. Where the saved settlement no longer matches its target, ARC asks again, as
today.

Everything else keeps the approval, and the result carries the same checkpoint handle or merge request to send again:

| What happened                             | Design unit today                     | Errand today          | From now on                                      |
| ----------------------------------------- | ------------------------------------- | --------------------- | ------------------------------------------------ |
| a required check failed                   | `invalidated / checkpoint`            | `invalidated`         | `host-rules-unmet / retry`, naming the check     |
| the final plan could not be read          | `invalidated / checkpoint`            | `operation-failed`    | retry                                            |
| the merge method could not be resolved    | `invalidated / checkpoint`            | `operation-failed`    | retry                                            |
| the lock could not be lifted              | `invalidated / checkpoint`            | `operation-failed`    | retry, or stop where a retry cannot help         |
| the merge call failed with nothing merged | `invalidated / checkpoint`            | `operation-failed`    | retry                                            |
| the host refused with nothing moved       | `host-refused / stop`, new checkpoint | `host-refused / stop` | retry, with the host's message and D3's findings |

ARC still puts the draft lock back wherever it does today. A retry reads everything afresh, and a rerun check that
passes lets it through; the result names the failed attempt where GitHub lists it. `merge-outcome-unknown` keeps its own
stop, which confirms what happened before anything is sent again. If the chosen method is forbidden, or the settlement,
lifecycle version, head or target changes, the result stays `invalidated`.

### D8. Documents and decisions

- **Workflows and methods,** in both copies: `integrate-design-unit.md` (the checkpoint's new stops, and `hostReview` as
  a reason not to ask), `run-errand.md` (`host-not-ready`, the threads an ask names, `--for-merge`, and retries that
  keep the approval), `code-review.md` (the wait without the option only reports), and `strategy-integration.md` (host
  admission).
- **Reference:** `TECHNICAL-OVERVIEW.md` § Self-Hosting Review Gate, and the help of the two commands that gain an
  option.
- **ADR-054,** new, records three decisions and one reason: GitHub's merge state decides and ARC's readings only
  explain; what an approval covers and what ends it; a missing required review holds the ask; and why a reconcile no
  longer needs the base's history explained.
- **No ADR:** the merge method follows the branch's rules, which is a fuller read behind an existing check and is plain
  from the code. The new field, module and option names are tactical choices.

## Alternatives & Rationale

- **Keep judging required checks, more precisely.** Rejected. It means copying GitHub's rules on apps, triggers,
  attempts and test merges, and each new rule kind would leave the copy further behind.
- **Let the merge request find out.** Rejected. An account that may bypass the rules gets no refusal.
- **Let the approver say to ask without a missing review.** Rejected. `blocked` does not say how many rules are unmet,
  and the request cannot limit a bypass to the review. A person can still do it knowingly on GitHub.
- **Read the state through GraphQL.** Rejected for now. The REST answer ARC already gets carries the same value, which
  matched in every comparison made. GitHub documents the list of values only for GraphQL, so an unrecognized value
  stops.
- **Add `blocked` as a new admission state.** Rejected, for the reason in D1.
- **Wait with the draft lock off while a restarted check runs.** Rejected. A retry that stops early would leave the pull
  request unlocked with nothing to restore it.
- **Drop the wait before an Errand's merge.** Rejected. The merge command reads once and returns, so a session would
  have to poll by calling it repeatedly.

## Cross-cutting Considerations

- **Security.** ARC stops depending on the host to refuse a forbidden merge. No reading of ARC's can turn `blocked` into
  permission.
- **Behavior change.** An account that may bypass the rules can no longer land through ARC past an unmet one. A project
  where one person works under a required review that they bypass has to merge on GitHub or drop the rule.
- **Performance.** Nothing is added to session start, `arc status`, `agenda`, `locus`, `inbox`, `save`, `sync` or a
  projection refresh. No added read grows with a project's history.
- **Compatibility.** Fingerprints of open checkpoints change once, so an approval waiting at the upgrade is asked for
  again. No stored record changes shape: the fingerprint is already an opaque digest.
- **Testing.** The adapter, the plan, the explanation and the method policy are unit-tested through their existing fake
  runners, with the answers recorded from the test repository as fixtures. Both merge commands get a test for each row
  of D7's table, and one that shows a `blocked` last read sends no merge.
- **Order of work.** D1 and D2 come first, since the rest uses them. D6 and D7 do not depend on each other.

## Success Criteria

1. For each state in D2, the checkpoint and both merge commands give the listed result. With `blocked`, no test reaches
   the merge call, including one whose `mergePinned` would succeed.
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
10. A checkpoint, a design unit's merge and an Errand's merge on this repository each complete with the state read from
    GitHub.

## Open Questions

None that block the build. One is settled by using it: how often GitHub takes longer than three reads to compute the
state. In the test it took about two seconds after a base move. If retries prove common, the bound is raised.

---
