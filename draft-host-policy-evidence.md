# Draft: Host Policy Evidence

- **Origin:** `USER-INBOX § Work Unit`, housekeep drain (2026-08-20).
- **Cohort:** `review-protocol-alignment`
- **Purpose:** Make merge and reconcile decisions read the host policy facts that actually govern the target branch.

## Planning Continuity

- **Readiness:** under independent review. Pass 1's fixes are in; its fix check and pass 2 follow.
- **Resolved:** the unit stays whole and builds after `review-orchestration-right-sizing` lands in the merge commands. A
  merge approval carries through clean base merges by default, on hosts that require a current base too, for at most
  three rounds, and the checkpoint at the new head decides it. An approval ends only when something it covers has
  changed. One host read serves each observation, with an order for facts that disagree. An unexplained `BLOCKED` stops
  before the ask, and so does a required review the host is still waiting for, unless the approver says to ask anyway.
  The reconcile gate on base history goes, ahead of this unit, as its own Errand. Right-sizing takes the pull request
  whose checks will never run (its amendment A9).
- **Open:** none.
- **Next:** the fix check, review pass 2, then approval of the draft and its `Class`.
- **Evidence:** `notes-host-policy-evidence.md` holds the probes and the source readings behind this draft.

## Problem / Motivation

Three shipped-path failures share a missing capability: accurate branch-scoped host evidence.

- Merge-method resolution reads repository-level method flags but not branch protection or rulesets such as required
  linear history, so it can attest a method the branch refuses.
- An empty required-check result cannot distinguish an unconfigured repository from required contexts not yet created on
  the current head, allowing a wait to finish before deferred CI appears.
- Reconcile reads the legacy lazy `mergeable` boolean instead of the host's native `mergeStateStatus` signal.

PR #510 confirmed the required-check gap: the checkpoint reported `not-required`, then the host refused merge because
the branch ruleset required `merge-ok`.

A second group arrived through the inbound list: ARC voids a merge approval in cases where neither the host nor the
project asks it to, so a person approves the same change again.

### Where each problem stands

Read at `main` `a072d7b51f` and at right-sizing's branch `34976d2f24`.

| Problem                                                            | On `main`                                                                                                | On right-sizing's branch                                                            | Left for this unit                                        |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------- |
| The merge method ignores branch rules                              | open: `createGhMergeMethodPolicyPort` reads three repository flags                                       | unchanged                                                                           | all of it                                                 |
| A change to an unused method voids the approval                    | open: `resolveMergeMethod` fingerprints every allowed method                                             | unchanged                                                                           | all of it                                                 |
| Unreported required checks read as none required                   | fixed (`4c62517d83`): `mergeConfiguredChecks` adds each configured context as pending                    | adds the pull request's own Actions runs                                            | the rules that hold a merge on another kind of result     |
| No required check and no run of its own                            | proceeds as `not-required`                                                                               | never clears: refused at the checkpoint, `awaiting-checks` at both merges           | nothing: right-sizing takes it (A9)                       |
| Same-named checks from two providers                               | open: `rulesetRequiredContexts` drops `integration_id`                                                   | unchanged                                                                           | matching the required provider                            |
| Attempts of one check                                              | a replaced failing run reads pending (`supersededRunIds`)                                                | takes each workflow's latest run, and reads any row from another trigger as pending | counting every row the host lists, less the replaced ones |
| Reconcile ignores the native merge state                           | open, though `createGhChangeRequestMergeObservationPort` now reads strict currency and stale test merges | unchanged                                                                           | the native state as backstop                              |
| A failing optional check ends the wait                             | open: `awaitRequiredChecks`                                                                              | gone for an ordinary pull request                                                   | nothing, once that lands                                  |
| A failed required check voids the approval, even if a rerun passes | open: `checks-failed` in `mergeIntegration` and `mergeErrand`                                            | unchanged                                                                           | all of it                                                 |
| A failed read or merge call voids the approval                     | open: `mergeIntegration` invalidates on each                                                             | unchanged where the base has not moved                                              | all of it                                                 |
| A required check that starts only once the draft lock lifts        | the ask names it as pending                                                                              | never clears: the checkpoint waits for green                                        | a way out                                                 |
| A reconcile is refused past 256 base landings                      | open: `DEFAULT_BASE_DRIFT_SCAN_LIMIT`                                                                    | unchanged, and `manualBaseReconcile` adds a use of the gate                         | nothing, once project inbox entry `26d7facd` lands        |
| A base move while a refusal is classified voids the approval       | open                                                                                                     | done: both commands observe again                                                   | nothing, once that lands                                  |
| A clean base merge voids the approval                              | open                                                                                                     | declared a non-goal for want of a proof                                             | all of it                                                 |

## Direction

### One read of the host's facts for each observation

A merge decision takes its host facts from one GitHub GraphQL query instead of the separate reads made today: the pull
request's head and base, its native merge state and review verdict, the test merge's parents, the branch's rules with
their parameters, the merge methods the repository allows, the review threads still open, whether this account may
bypass the rules, and each check with its provider and whether it is required. The query needs no administrator access,
and each probe of it cost one rate-limit point.

**The facts count only together.** A pull request with more than a hundred checks or threads needs further pages, and
the workflow runs are a separate read. Each read names the head and base it saw. Where one differs, ARC drops them all
and reads again within the existing bound, as `readConfiguredContexts` does for the base today.

**Limit:** a change after the last read goes unseen. The merge is pinned to the exact head, and GitHub applies its own
rules when it lands, so a push costs a refused merge and a retry, and a new rule either refuses the merge or lets it
through. Where the host does not require a current base, the base can also move in that window, and the merge lands
without ARC having compared the two; CI on the base afterwards is the backstop, as `strategy-integration.md` already
accepts. A retarget could land on the other base, as it can today. Each needs someone to act within the moment before
the merge, so it should be rare. Closing the base cases needs GitHub to accept the base as a condition of the merge, as
it does the head.

**Limit:** ARC reads the results on the head. Where a CI service reports on GitHub's test merge, GitHub goes by those
instead. If they fail, the state is `BLOCKED` and ARC stops before the ask; if only the head's fail, ARC holds a merge
the host would take. GitHub Actions reports on the head, so this needs another service and results that differ. Reading
the test merge's results as well would close it.

- The query replaces the reads in `createGhMergeMethodPolicyPort`, `readGhRequiredStatusPolicy` and
  `createGhChangeRequestMergeObservationPort`, the required-check rows, and the separate query in
  `createGhHostReviewPort`. Other callers of those ports, such as review status and the checks wait, get the new read
  through the same port. The failed-check logs keep their own `gh pr checks` call, which finds the failed jobs. The
  checkpoint and both merge commands share one result across their ports.
- One read stays. For classic protection the query names a required check but not its app, while the branch read (`GET
  /repos/{owner}/{repo}/branches/{branch}`, which `readGhRequiredStatusPolicy` makes today) gives both without
  administrator access. ARC makes it only where classic protection requires a check.
- Right-sizing's read of a pull request's own workflow runs stays, since it answers a different question: whether a run
  belongs to this head and is the latest attempt.
- A rule type ARC does not know is kept by name, never dropped, so a refusal can say which rules ARC did not evaluate.

### The merge method follows the branch

A method is allowed only when the repository, every `pull_request` rule's `allowed_merge_methods` and linear history all
allow it. Linear history comes from the rulesets and from `refUpdateRule` for classic protection, and it rules out a
merge commit. A merge queue is reported as a rule ARC does not drive, and stops before the ask.

`resolveMergeMethod` knows only the repository today, so it gains the target branch. `arc review merge-method resolve`
gains an option that names it and defaults to `branch.base`. Delivery's call passes none and keeps reading the
repository's methods, since a stack member's base is another member's branch.

### What the native merge state decides

The facts can disagree, since GitHub recomputes some of them late. They are read in this order:

1. **Git** decides whether the merge conflicts and whether the head already contains the base.
2. **The branch's rules** decide what is required. Where they require a current base and the head is behind, ARC
   reconciles, whatever state the host reports.
3. **The native state** can add a stop or a reconcile. It lifts one only for the status case in § Which provider a
   required check must come from.

Facts that contradict each other, such as `BEHIND` on a head that contains the base, are read again within the existing
bound. Then ARC stops and names both. A test merge on an earlier base still admits the head, as
`testMergeLagsOnlyTheBase` has it now.

| State                            | Meaning here                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------------ |
| `BEHIND`                         | the host requires a current base, so ARC reconciles                                              |
| `DIRTY`                          | the host sees a conflict; where local Git merges cleanly, ARC waits as for `UNKNOWN`, then stops |
| `UNKNOWN`                        | not computed yet, so ARC waits within the existing bound                                         |
| `BLOCKED`                        | a rule holds the merge; see below                                                                |
| `UNSTABLE`, `HAS_HOOKS`, `CLEAN` | no obstacle                                                                                      |

`BEHIND` also closes a gap nobody had reported. ARC learns that classic protection requires a current base from a
`strict` field that GitHub omits for a reader without administrator access, and `classicStrictCurrentness` reads the
missing field as not required.

`BLOCKED` is expected while something ARC reads is outstanding: a required check, a required review, or a review thread
where the branch requires them resolved. That cause is the one reported, and open threads go back to the review
responses. When everything ARC reads is satisfied and the state is still `BLOCKED` after a second read, a rule ARC does
not read is holding the merge. ARC then stops before asking for approval and names the rules it could not evaluate,
since the host would refuse the merge that approval is for.

**A required check may be waiting for the draft lock.** With `merge.lock: draft`, ARC keeps the pull request a draft
until the ask, so a required check that runs only on a ready pull request never starts, and the checkpoint waits for it.
Where such a check has no run after the second read, everything else is satisfied and the pull request is locked, ARC
stops, names the check and offers to lift the lock early with `arc merge lock release`, which the approver decides. The
offer says what that opens: the host holds the merge only until the check passes, and after that anyone with merge
rights could land the pull request before the approval, as with no lock at all. `strategy-integration.md` releases the
lock only at the final interlock, and that sentence gains this case. For an Errand, `run-errand.md` already has the
release as its own redirect.

**A required review the host is still waiting for holds the ask.** Today ARC reads it (`createGhHostReviewPort`,
`approval-required`), names it beside the ask and asks anyway. No merge command checks it, so an approval given then is
spent: the host refuses, and `mergeIntegration` relocks and needs a new checkpoint and a new approval. A review needs
another person and may change the work.

- **At the ask,** ARC stops and names the missing review. For a design unit the checkpoint does this, beside the green
  checks right-sizing already has it wait for. For an Errand, `run-errand.md` does it where it reads `hostReview`.
- **The approver can say to ask anyway,** since some accounts may bypass the rule (`viewerCanMergeAsAdmin`). That
  direction comes before the ask, so the checkpoint, or the Errand's merge request, records it, and the merge is then
  sent for the host to decide.
- **After the approval,** a review that has gone missing makes ARC wait with the approval standing, as it does for a
  check. This happens where the branch dismisses reviews on a push (`dismissStaleReviewsOnPush`,
  `requireLastPushApproval`): a carried base merge is a push, so the host may ask its reviewer again. The approval still
  carries once the review is back.
- A review policy the host does not encode stays with `autonomy-levels`.

### Which provider a required check must come from

A required check that names an integration is met only by a check run from that app. A check from another provider with
the same name does not count, and the result says so. A requirement that names no integration is met by any check of
that name. Where the app is not visible, the name decides and the result says so; if the host disagrees, its native
state holds the merge.

A commit status names no app. Where an app's requirement has only a status under its name, the check stays pending,
unless the native state shows nothing is blocking the merge, which means the host accepted the status.

**Every row the host lists for the pull request counts,** whatever triggered it, except one that a newer run or attempt
of the same workflow and trigger has replaced. Where several count under one name, all have to pass, as GitHub requires
of a check and a status that share one. ARC needs no filter for a run started by hand, since GitHub does not list it.
Right-sizing's `bindPublishedRequiredChecks` counts only `pull_request` runs and reads every other row as pending, so a
required check that runs on push never clears there; that unit has been told, and this one carries the rule either way.

Two results from another provider that disagree stay pending, as `coalesceCheckRows` has it now, since nothing says
which is newer.

### An approval binds what it depends on

**An approval ends only when something it covers has changed:** the target, the branch's content by anything but a
carried base merge, the settlement plan, the lifecycle version, or the merge method with the rules that govern it. For
an Errand its claim and lane count too. A conflict ends it, since resolving one changes the content. Any other failure
keeps it: the command says what happened, and the same request can be sent again, which reads everything afresh.

- A change to a merge method nobody chose changes nothing the approval covers.
- A required check that fails stops the merge. If a rerun passes on the same head, the request continues, and the result
  names the earlier failed attempts GitHub Actions lists for that head. For another provider it says that earlier
  attempts are not listed.
- A failed read, a merge call that failed before it took effect, and a refusal by the host with nothing moved each keep
  the approval. Today `mergeIntegration` invalidates on each of these.
- A merge whose outcome is unknown keeps its own stop (`merge-outcome-unknown`), which confirms what happened before
  anything is sent again.

### A reconcile no longer needs the base's history explained

This change ships ahead of this unit as its own Errand (project inbox `26d7facd`), so nothing here builds it. This unit
records the reason in ADR-054.

`composeCheckpointMovementPlan` refuses a reconcile unless every base commit since the fork is accounted for
(`integrationEvidenceComplete`). A squashed, rebased or directly pushed base commit counts as unexplained unless it
belongs to an archived design unit, and so does any history past 256 landings. An overlapping base move, or a host that
requires a current base, then ends in `unsafe-reconcile`. Errands land as direct commits under `branch.protection:
partial`, the default, so a new project meets this in ordinary use, which is why it does not wait for this unit.

That evidence only feeds the drift report's list of what landed (`composeBaseDriftRegister`). The gate dates from before
ARC tested the merge itself: `observeGitMergeFeasibility` now does that, beside exact coordinates and a merge pinned to
the expected base and head.

### Approval carry across a clean base merge

An approval binds one exact head today. When `main` moves on files the branch does not touch, the head stays and the
approval holds. When it moves on overlapping files, ARC merges it in, which makes a new head, and the person approves
again though nobody changed anything.

**The checkpoint at the new head decides the carry.** After a base merge a design unit already runs `arc integrate
checkpoint` again. Given the handle of the checkpoint the person approved, it proves the carry and compares what was
approved. Where both hold it returns ready to merge, with a new handle for this head that names the approved one, so a
later base merge is proven from there too; otherwise it asks, as now. A check still running or failed is neither: the
checkpoint waits or stops as at any head, and the retry names the same approval. Everything the checkpoint does at any
head happens here too: a fresh settlement plan, the local merge gate, review coverage and the checks. The merge command
then takes the new handle as it takes any other, so its settlement, its pinned merge and its recovery after a lost reply
need no change.

An Errand has no checkpoint. Its merge request for the new head carries the whole request the person approved, since
nothing stores it and a commit does not show its target, claim, lane or merge rules. `arc errand merge` runs the same
proof and compares everything but the head before it merges. The rest of its route at a new head stays as it is.

The approval carries only when all of these hold:

- **The approval said so.** The ask states that it holds through clean base merges, and the approver can limit it to
  this head. The session passes the approved checkpoint, or the approved Errand request, to the new head only where the
  answer allowed that. After a limited answer, or one it no longer has, it leaves it out and ARC asks again. The merge's
  reconcile step says so where it names the next command. The merge command itself takes nothing new, so its retries
  stay as they are.
- **Only base merges happened.** Every commit from the approved head to this one is a merge with exactly two parents.
  The first is the approved head or the previous such merge. The second is on the first-parent line of the base tip just
  fetched from the remote. Redoing each merge with ARC's own settings, and with the attributes of its first parent
  (`--attr-source`), is clean and gives the identical tree. **Limit:** a merge rule kept outside the repository, as in
  `.git/info/attributes`, still applies. One added between the merge and the proof could make a resolved conflict look
  clean, and the approval would carry over a resolution identical to what that rule produces. That takes a personal rule
  for that very file in that short time; running the proof in a Git directory of its own would close the
  `.git/info/attributes` case.
- **Nothing else that was approved changed.** For a design unit, the new checkpoint holds the same review dispositions,
  lifecycle version, and merge method with the rules that govern it. For an Errand, its target, claim, lane and merge
  method with those rules are the same. The head, the base and what is computed from them differ by design.
- **The combined head was tested.** Every required hosted check passed on it, and at least one hosted check ran and
  passed; a skipped or neutral one does not count. A design unit's checkpoint also runs the local merge gate there. An
  Errand's `arc check new-head` runs as today, but `arc errand merge` does not read its result, so there the hosted
  check is the guard. ARC asks again only once the checks have finished and none of them ran and passed, or where the
  project has none.
- **Review still covers it,** by right-sizing's comparison, or the read that comparison orders leaves nothing to decide.

Anything else asks again: a conflict, one ARC resolves by regenerating a file included; a hand edit inside the merge;
any other commit; a proof that cannot run. The merge's result names every base commit it took in.

The second parent is what makes this safe: everything the merge adds has already landed on the protected base. The
identical tree then shows that nothing else came with it. This answers right-sizing's objection, since
`proveGitDeliveryContribution` compares a change with its reapplication and cannot show that only a base merge happened.

**What it costs:** the approver has not seen the combined result, so its tests are the guard. The local checks alone are
not enough. Of three known breaks that merged with no conflict, two were in unit tests, which the push gate runs, and
one was in an integration test, which only hosted CI runs.

**It amends an invariant.** `DEV-RULES.ARC` § Review-Increment Invariant withholds "prospective merge authority over a
head that does not yet exist", and its base-reconcile item ends in "exact-head authorization". The amendment is a
forward change for approval, in both copies. Three documents send a reconciled head back for approval and change with
it: `strategy-integration.md`, `run-errand.md` and `integrate-design-unit.md`.

Two other units edit that section, in an agreed order: right-sizing, which changes how a hand-resolved merge is read;
then this unit; then `autonomy-levels`, which replaces the section with a successor and carries both changes over. None
waits for another: whichever lands later carries the earlier change over.

The amendment states one rule, so that a later change of scope needs no exception: merge authority is the approval a
person gave, on the head or scope it named. ARC extends such an approval and never makes one.

- **It is the default.** The ask states the scope, and the approver can limit it to this head.
- **It applies where the host requires a current base too.** This replaces that stop in the inbound entry `0fdbe3aa`.
  The proof is the same, the host itself makes the required checks run on the combined head, and that host makes a new
  head at every base move, so repeated asks cost most there. No data here shows how often, since this repository does
  not use the setting.
- **It is bounded.** Each carried round costs a push and a full hosted run, and a busy base can outpace it. The third
  carried head can still land. A fourth base merge needs a new approval, which starts the count again. The count is the
  number of merges Git shows since the approved head, so nothing stores it.

**Alternatives set aside:** sending the original approved request at the new head, since it holds review responses bound
to the old one and would skip the checkpoint's merge gate; a stored record that ARC made the merge, which adds state for
what Git already shows; the contribution proof, for the reason above; and asking for the wider scope each time, which
adds a choice to every ask for a case most asks never meet.

## Unknowns and Assumptions

- How many of the repeated approvals this saves. History gives the size of the case only: 11 of 172 landings since
  2026-12-01 ended in clean base merges, 13 merges in all, and some of those came before any approval. Right-sizing
  counts repeated merge approvals per landing once it lands, which replaces this figure before the build starts.
- Whether local Git and the host compose the same tree under `rebase` or `squash`. Right-sizing states the same limit
  for its comparison.
- Whether the GraphQL fields exist on every GitHub Enterprise Server version ARC should support. Where the query is
  refused, ARC reports the host facts as unavailable and does not guess.
- Whether GitHub accepts a commit status for a requirement that names an app. The design leaves that to the native
  state, so it does not depend on the answer.
- Whether `isRequired` on a check already accounts for the required provider. The design compares the provider itself,
  so it does not depend on the answer.

## Scope Boundary

- **Not here:** the observe-again behavior during a refusal's classification, which right-sizing has built. If it is
  dropped before landing, it returns here.
- **Not here:** stack members and delivery landings, which keep their own path until `delivery-rebuild-continuity`.
- **Not here:** driving a merge queue, or evaluating the rules ARC only names.
- **Not here:** removing the reconcile gate on base history, which project inbox entry `26d7facd` carries. If it has not
  landed when this unit builds, it returns here.
- **Limit:** no host read can say whether an optional check will ever appear. The design states what was found and
  leaves the host's own rules to hold the merge.
- **Limit:** the carry covers a base merge. `history-policy` plans to let a pushed branch be rewritten onto its base by
  default, and a rewritten head is not a merge commit, so it asks again. That unit holds the question as inbound entry
  `92bb23b7`.
- **Build order:** after `review-orchestration-right-sizing` lands in `merge.ts`, `errand-merge.ts` and
  `checks-await.ts`.

## How We Will Know It Worked

- A method the branch refuses is reported before the ask, for a ruleset and for classic linear history, by a reader
  without administrator access.
- After a clean base merge, a design unit with approved review responses gets ready to merge from its new checkpoint
  with no second ask, and an Errand's request merges the same way. The result names the base commits it took in.
- Each of these asks again: a conflict resolved by hand, also where the base brought in the merge rule that hides it; an
  edited merge; a merge of a commit that was never on the base's own line; a head where every hosted check was skipped;
  and a fourth base merge.
- A required check that runs only on push clears when that run passes, and one that runs on both push and pull request
  clears when both pass.
- A network failure during a merge costs no approval.
- A required check that fails and then passes on one head needs no second approval.
- On a branch that requires an approving review, ARC does not ask for the merge until the review is given or the
  approver says to ask anyway, and a review dismissed by a carried base merge does not cost a second merge approval.
- A merge makes fewer host reads than right-sizing's landing does, counted per command.

## Cost

Nothing here runs at session start, or in `arc status`, `agenda`, `locus`, `inbox`, `save`, `sync` or a projection
refresh. The host reads grow with one pull request's checks and threads, a page per hundred. The carry's proof redoes at
most three merges.

## ADR Dispositions

| Decision                                                                                                     | Disposition                                                                          |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| What an approval covers and when it ends, and its carry through a clean base merge                           | a new ADR, 054                                                                       |
| Which host facts decide a landing: one read, the order when they disagree, a required review holding the ask | a new ADR, 054                                                                       |
| Removing the reconcile gate on base history                                                                  | a new ADR, 054, for the reason; the change ships as `26d7facd`                       |
| The merge method follows the branch's rules                                                                  | `none`: obvious from code, a fuller read behind the check `resolveMergeMethod` makes |
| Which results meet a required check: its provider, a status that names none, and rows left out               | a new ADR, 054                                                                       |

## Inbound Dispositions

| Entry      | Outcome                                                                                                                            | Where it lands                                 |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `1d2e3836` | fold, less attempt ordering for Actions checks, which right-sizing does                                                            | Which provider a required check must come from |
| `2a344c2b` | dismiss: `0fdbe3aa` replaces its approach and keeps its observation                                                                | —                                              |
| `0fdbe3aa` | fold, with its stop for a host that requires a current base replaced                                                               | Approval carry across a clean base merge       |
| `fcf559e4` | split: fold the approval cases; the reconcile limit is Errand `26d7facd`; right-sizing does the base-move and optional-check cases | An approval binds what it depends on           |
| `83afd2f1` | fold                                                                                                                               | Scope Boundary                                 |
| `2157bbb6` | fold                                                                                                                               | Scope Boundary, build order                    |

---
