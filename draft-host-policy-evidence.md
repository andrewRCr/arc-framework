# Draft: Host Policy Evidence

- **Origin:** `USER-INBOX § Work Unit`, housekeep drain (2026-08-20).
- **Cohort:** `review-protocol-alignment`
- **Purpose:** Make merge and reconcile decisions read the host policy facts that actually govern the target branch.

## Planning Continuity

- **Readiness:** formalization-ready. Every design decision is settled, the inbound list is empty, and each decision has
  its ADR disposition.
- **Resolved:** the unit stays whole and builds after `review-orchestration-right-sizing` lands in the merge commands. A
  merge approval carries through clean base merges by default, on hosts that require a current base too, for at most
  three rounds. One host read serves each observation. An unexplained `BLOCKED` stops before the ask, and so does a
  required review the host is still waiting for, unless the approver says to ask anyway. The reconcile gate on base
  history goes, ahead of this unit, as its own Errand. Right-sizing takes the pull request whose checks will never run
  (its amendment A9).
- **Open:** none.
- **Next:** the independent review, if accepted, then approval of the draft and its `Class`.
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

| Problem                                                            | On `main`                                                                                                | On right-sizing's branch                                                  | Left for this unit                                    |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------- |
| The merge method ignores branch rules                              | open: `createGhMergeMethodPolicyPort` reads three repository flags                                       | unchanged                                                                 | all of it                                             |
| A change to an unused method voids the approval                    | open: `resolveMergeMethod` fingerprints every allowed method                                             | unchanged                                                                 | all of it                                             |
| Unreported required checks read as none required                   | fixed (`4c62517d83`): `mergeConfiguredChecks` adds each configured context as pending                    | adds the pull request's own Actions runs                                  | the rules that hold a merge on another kind of result |
| No required check and no run of its own                            | proceeds as `not-required`                                                                               | never clears: refused at the checkpoint, `awaiting-checks` at both merges | nothing: right-sizing takes it (A9)                   |
| Same-named checks from two providers                               | open: `rulesetRequiredContexts` drops `integration_id`                                                   | unchanged                                                                 | matching the required provider                        |
| Attempts of one check                                              | a replaced failing run reads pending (`supersededRunIds`)                                                | binds each Actions check to its workflow's latest run and attempt         | providers other than Actions                          |
| Reconcile ignores the native merge state                           | open, though `createGhChangeRequestMergeObservationPort` now reads strict currency and stale test merges | unchanged                                                                 | the native state as backstop                          |
| A failing optional check ends the wait                             | open: `awaitRequiredChecks`                                                                              | gone for an ordinary pull request                                         | nothing, once that lands                              |
| A failed required check voids the approval, even if a rerun passes | open: `checks-failed` in `mergeIntegration` and `mergeErrand`                                            | unchanged                                                                 | all of it                                             |
| A reconcile is refused past 256 base landings                      | open: `DEFAULT_BASE_DRIFT_SCAN_LIMIT`                                                                    | unchanged, and `manualBaseReconcile` adds a use of the gate               | nothing, once project inbox entry `26d7facd` lands    |
| A base move while a refusal is classified voids the approval       | open                                                                                                     | done: both commands observe again                                         | nothing, once that lands                              |
| A clean base merge voids the approval                              | open                                                                                                     | declared a non-goal for want of a proof                                   | all of it                                             |

## Direction

### One read of the host's facts for each observation

A merge decision takes its host facts from one GitHub GraphQL query instead of the separate REST reads made today: the
pull request's head and base, its native merge state and review verdict, the test merge's parents, the branch's rules
with their parameters, the merge methods the repository allows, the review threads still open, whether this account may
bypass the rules, and each check with its provider and whether it is required. One query costs one rate-limit point,
needs no administrator access, and describes one moment, so the facts cannot disagree with each other about the head.

- It replaces the reads in `createGhMergeMethodPolicyPort`, `readGhRequiredStatusPolicy`,
  `createGhChangeRequestMergeObservationPort` and `createGhHostReviewPort`, and the required-check rows. Every other
  caller of those ports, such as review status, the failed-check logs and the checks wait, gets the new read through the
  same port. The checkpoint and both merge commands share one result across their ports.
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
where the branch requires them resolved. That cause is the one reported. When everything ARC reads is satisfied and the
state is still `BLOCKED` after a second read, a rule ARC does not read is holding the merge. ARC then stops before
asking for approval and names the rules it could not evaluate, since the host would refuse the merge that approval is
for.

**A required review the host is still waiting for holds the ask.** Today ARC reads it (`createGhHostReviewPort`,
`approval-required`), names it beside the ask and asks anyway. No merge command checks it, so an approval given then is
spent: the host refuses, and `mergeIntegration` relocks and needs a new checkpoint and a new approval. A review needs
another person and may change the work.

- **At the ask,** ARC stops and names the missing review. For a design unit the checkpoint does this, beside the green
  checks right-sizing already has it wait for. For an Errand, `run-errand.md` does it where it reads `hostReview`.
- **The approver can say to ask anyway,** since some accounts may bypass the rule (`viewerCanMergeAsAdmin`). The
  direction is recorded with the approval's scope, and the merge is then sent for the host to decide.
- **At the merge,** a review that has gone missing makes the command wait with the approval standing, as it does for a
  check. This happens where the branch dismisses reviews on a push (`dismissStaleReviewsOnPush`,
  `requireLastPushApproval`): a carried base merge is a push, so the host may ask its reviewer again while the merge
  approval stands.
- A review policy the host does not encode stays with `autonomy-levels`.

### Which provider a required check must come from

A required check that names an integration is met only by a check run from that app. A check from another provider with
the same name does not count, and the result says so. A legacy commit status carries no app identity, so ARC takes it by
name and leaves the final word to the native merge state. Two results from the same provider that disagree stay pending,
as `coalesceCheckRows` has it now.

### An approval binds what it depends on

- The binding holds the selected method and the rules that govern it. A change to a method nobody chose leaves the
  approval standing.
- A required check that fails stops the merge and keeps the approval. If a rerun passes on the same head, the same
  approved request continues, and the merge's result names the failed attempt.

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

**The merge command decides the carry, from a proof it reads in Git.** It accepts the earlier approval for a new head
only when all of these hold:

- **The approval said so.** The ask stated that it holds through clean base merges, and what the merge command reads
  (the checkpoint handle, or the Errand's merge request) records that scope. An approval limited to one head, or given
  before the scope existed, never carries. Git cannot witness what a person agreed to, so this part is recorded.
- **Only a base merge happened.** The new head is a merge commit whose first parent is the approved head and whose
  second parent is an ancestor of the base tip just fetched from the remote. Redoing the merge with ARC's own settings
  is clean and gives the identical tree.
- **Nothing else that was approved changed.** The plan composed again at the new head differs from the approved one only
  in its head and base. For a design unit that is the settlement plan, the lifecycle version, and the merge method with
  the rules that govern it; for an Errand, its claim, lane and method.
- **The combined head was tested.** The local new-head checks passed on it, and at least one hosted check reported on it
  and every required one passed. Where no hosted check ran, ARC asks again.
- **Review still covers it,** by right-sizing's comparison, or the read that comparison orders leaves nothing to decide.

The same approved request is sent again at the new head. A later clean base merge extends the chain, and its length is
the number of merges Git shows between the approved head and this one, so nothing counts it separately. Anything else
asks again: a conflict, one ARC resolves by regenerating a file included; a hand edit inside the merge; any other
commit; a proof that cannot run. The merge's result names every base commit it took in.

The second parent is what makes this safe: everything the merge adds is already on the protected base. The identical
tree then shows that nothing else came with it. This answers right-sizing's objection, since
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
- **It is bounded.** Each carried round costs a push and a full hosted run, and a busy base can outpace it. After three
  carried rounds for one approval, ARC stops and reports it, with the approval still standing.

**Alternatives set aside:** a stored record that ARC made the merge, which adds state for what Git already shows; the
contribution proof, for the reason above; and asking for the wider scope each time, which adds a choice to every ask for
a case most asks never meet.

## Unknowns and Assumptions

- How many of the repeated approvals this saves. The history gives an upper bound only: 11 of 168 landings since
  2026-12-01 ended on a clean base merge, and some of those merges came before any approval. Right-sizing counts
  repeated merge approvals per landing once it lands, which replaces this bound before the build starts.
- Whether local Git and the host compose the same tree under `rebase` or `squash`. Right-sizing states the same limit
  for its comparison.
- Whether the GraphQL fields exist on every GitHub Enterprise Server version ARC should support. Where the query is
  refused, ARC reports the host facts as unavailable and does not guess.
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
- After a clean base merge, the approved request merges with no second ask, and its result names the base commits it
  took in. An edited merge, a conflict and a head with no hosted check each ask again.
- A required check that fails and then passes on one head needs no second approval.
- On a branch that requires an approving review, ARC does not ask for the merge until the review is given or the
  approver says to ask anyway, and a review dismissed by a carried base merge does not cost a second merge approval.
- A merge makes fewer host reads than right-sizing's landing does, counted per command.

## Cost

Nothing here runs at session start, or in `arc status`, `agenda`, `locus`, `inbox`, `save`, `sync` or a projection
refresh. The host reads grow with one pull request's checks and threads, a page per hundred. The carry's proof redoes at
most three merges.

## ADR Dispositions

| Decision                                                                                                           | Disposition                                                                          |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| What an approval binds, and its carry through a clean base merge                                                   | a new ADR, 054                                                                       |
| Which host facts decide a landing: one read, the native merge state as backstop, a required review holding the ask | a new ADR, 054                                                                       |
| Removing the reconcile gate on base history                                                                        | a new ADR, 054, for the reason; the change ships as `26d7facd`                       |
| The merge method follows the branch's rules                                                                        | `none`: obvious from code, a fuller read behind the check `resolveMergeMethod` makes |
| A required check is matched to its provider                                                                        | `none`: obvious from code, it applies a field the rule already carries               |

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
