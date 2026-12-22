# Draft: Host Policy Evidence

- **Origin:** `USER-INBOX § Work Unit`, housekeep drain (2026-08-20).
- **Cohort:** `review-protocol-alignment`
- **Purpose:** Make merge and reconcile decisions read the host policy facts that actually govern the target branch.

## Planning Continuity

- **Readiness:** reshaped after its first review loop, and ready for a fresh full review.
- **Resolved:** GitHub's own merge state decides whether a merge may proceed, and ARC's reading of the parts only
  explains it. The merge method follows the branch's rules. A review the host still waits for holds the ask unless the
  approver says otherwise. A merge approval ends only when something it covers has changed. The reconcile gate on base
  history goes, as its own Errand. The approval carry across a clean base merge is its own unit, `merge-approval-carry`.
- **Open:** none.
- **Next:** the full review, then approval of the draft and its `Class`.
- **Evidence:** `notes-host-policy-evidence.md` holds the probes, the source readings and the review history.

## Problem / Motivation

A person's merge approval is the scarce thing in a landing, and ARC spends it badly in two ways.

**It asks for merges the host will refuse.** The unit began with three such gaps:

- Merge-method resolution reads repository-level method flags but not branch protection or rulesets such as required
  linear history, so it can attest a method the branch refuses.
- An empty required-check result cannot distinguish an unconfigured repository from required contexts not yet created on
  the current head, allowing a wait to finish before deferred CI appears.
- Reconcile reads the legacy lazy `mergeable` boolean instead of the host's native `mergeStateStatus` signal.

PR #510 showed the cost: the checkpoint reported `not-required`, and the host then refused the merge because the branch
ruleset required `merge-ok`. GitHub's merge state would have said so.

**It voids approvals when nothing approved has changed:** after a network failure, a change to a merge method nobody
chose, or a required check that failed and then passed on the same head.

Both come from ARC being stricter than the host by its own choice, or judging for itself what the host already reports.
The direction is to follow the host and the project's configuration instead.

### Where each problem stands

Read at `main` `a072d7b51f` and at right-sizing's branch `062a07db5e`.

| Problem                                               | On `main`                                                                 | On right-sizing's branch                                                      | Left for this unit                                |
| ----------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------- |
| The merge method ignores branch rules                 | open: `createGhMergeMethodPolicyPort` reads three repository flags        | unchanged                                                                     | all of it                                         |
| The host's own verdict is not read                    | open: ARC reads one of the seven rule kinds that hold a merge on a result | unchanged                                                                     | GitHub's merge state                              |
| ARC judges required checks differently from GitHub    | open: by name only, blind to the app a rule names                         | a required check that runs only on push never clears; that unit has been told | GitHub's merge state                              |
| No required check and no run of its own               | proceeds as `not-required`                                                | reaches the ask with a note (its amendment A9)                                | nothing                                           |
| A failing optional check ends the wait                | open: `awaitRequiredChecks`                                               | gone for an ordinary pull request                                             | nothing, once that lands                          |
| A missing required review is named, and asked over    | open                                                                      | unchanged                                                                     | holding the ask                                   |
| A change to an unused method voids the approval       | open: `resolveMergeMethod` fingerprints every allowed method              | unchanged                                                                     | all of it                                         |
| A failed check, read or merge call voids the approval | open: both on a failed check, `mergeIntegration` on the others too        | unchanged where the base has not moved                                        | all of it                                         |
| A base move while a refusal is classified voids it    | open                                                                      | done: both commands observe again                                             | nothing, once that lands                          |
| A reconcile is refused over the base's history        | open: `DEFAULT_BASE_DRIFT_SCAN_LIMIT` and `unclassified-commits`          | adds a use of the gate                                                        | nothing: Errand `base-merge-unclassified-commits` |
| A clean base merge voids the approval                 | open                                                                      | declared a non-goal for want of a proof                                       | nothing: `merge-approval-carry`                   |

## Direction

### GitHub's merge state decides whether a merge may proceed

Where the branch has rules, GitHub computes one verdict from all of them for an exact head: `mergeStateStatus`. That
verdict decides whether ARC may ask for the merge and whether it may send it. ARC's own reading of checks, reviews and
rules decides only what to tell the person, and whether to wait or stop. A mistake in that reading then costs a poor
message, not a refused merge or a merge held for good.

ARC reads the state before the ask, and again before the merge once the approved settlement has run, since resolving
threads changes it. The read names the head it is for; for any other head ARC reads again. It is one more field on the
query `createGhHostReviewPort` already makes, and it needs no administrator access. A pull request held as a draft
reports it the same way as any other.

| State                            | What ARC does                                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `CLEAN`, `UNSTABLE`, `HAS_HOOKS` | proceeds: every rule is met                                                                                        |
| `BLOCKED`                        | explains, then waits or stops, as below                                                                            |
| `BEHIND`                         | reconciles: the host requires a current base; where Git shows the head already contains it, waits as for `UNKNOWN` |
| `DIRTY`                          | stops for the conflict; where local Git merges cleanly, waits as for `UNKNOWN`, then stops                         |
| `UNKNOWN`                        | waits within the existing bound, then stops with a retry                                                           |

**`BLOCKED` is explained before it stops anything.** ARC names what it finds: a required check that failed, is running
or has not reported; a review the host waits for; a thread that must be resolved. It waits for a check as it does today.
Threads that the settlement in this approval will resolve do not hold the ask. Where ARC finds nothing outstanding and a
second read still says `BLOCKED`, a rule ARC does not read is holding the merge. ARC then stops before the ask and names
the rule kinds on the branch that it does not read.

- **A check that waits for the draft lock.** With `merge.lock: draft`, a required check that runs only on a ready pull
  request never starts, and ARC would wait for it for good. Where a required check has no run after the second read and
  the pull request is locked, the stop says so. Marking it ready on GitHub is the person's choice.
- **A branch that requires no check.** GitHub's state then says nothing about CI, so right-sizing's handling stands: it
  waits for the pull request's own runs, and says in the ask when none has reported.
- **A current base.** ARC keeps reading the rule that requires one, since `BLOCKED` can hide `BEHIND`. `BEHIND` also
  covers what that reading misses: GitHub omits classic protection's `strict` field for a reader without administrator
  access, and `classicStrictCurrentness` reads the missing field as not required.

**Limit:** a change after the last read goes unseen. The merge is pinned to the exact head and GitHub applies its own
rules as it lands, so most such changes cost a refused merge and a retry. A base that moves, a retarget, or a rule that
changes and still allows the merge can land without ARC having looked at it. That takes someone acting within the moment
before the merge, so it should be rare, and CI on the base afterwards is the backstop. Closing it needs GitHub to accept
those facts as conditions of the merge.

**Set aside:** working out which result satisfies a required check, by app, trigger, attempt, or head against test
merge. GitHub already decides each of these, and every rule kind it adds would leave ARC's copy further behind. Also set
aside: one combined query for every fact, which no request asks for.

### The merge method follows the branch

A method is allowed only when the repository, every `pull_request` rule's `allowed_merge_methods` and linear history all
allow it. Linear history comes from the rulesets and from `refUpdateRule` for classic protection, and it rules out a
merge commit. A merge queue is reported as a rule ARC does not drive, and stops before the ask.

`resolveMergeMethod` knows only the repository today, so it gains the target branch. `arc review merge-method resolve`
gains an option that names it and defaults to `branch.base`. Delivery's call passes none and keeps reading the
repository's methods, since a stack member's base is another member's branch.

### A review the host still waits for holds the ask

Today ARC reads the missing review (`createGhHostReviewPort`, `approval-required`), names it beside the ask and asks
anyway. No merge command checks it, so an approval given then is spent: the host refuses. A review needs another person
and may change the work.

- **At the ask,** ARC stops and names the missing review, at a design unit's checkpoint and where `run-errand.md` reads
  `hostReview`.
- **The approver can say to ask anyway,** since some accounts may bypass the rule. That direction comes before the ask
  and is recorded with it, and the merge is then sent for the host to decide.
- **After the approval,** a review that has gone missing makes ARC wait with the approval standing.
- A review policy the host does not encode stays with `autonomy-levels`.

### An approval ends only when something it covers has changed

A merge approval covers the pull request and its target branch, the exact head, the settlement plan, the lifecycle
version, and the merge method with the rules that govern it. For an Errand it also covers the claim and the lane. When
one of these changes, ARC asks again. Any new head asks again, a clean base merge included, until `merge-approval-carry`
changes that.

Everything else keeps the approval. The command says what happened, and the same request can be sent again, which reads
everything afresh:

- a merge method nobody chose becomes allowed or forbidden;
- a required check fails: the merge stops, and continues if a rerun passes on the same head, naming the failed attempt
  where GitHub lists it;
- a read fails, a merge call fails before it takes effect, or the host refuses with nothing moved.

Today `mergeIntegration` invalidates on each of these. A merge whose outcome is unknown keeps its own stop
(`merge-outcome-unknown`), which confirms what happened before anything is sent again.

### A reconcile no longer needs the base's history explained

This ships ahead of this unit as its own Errand (`base-merge-unclassified-commits`), so nothing here builds it. This
unit records the reason in ADR-054.

`composeCheckpointMovementPlan` refuses a reconcile unless every base commit since the fork is accounted for
(`integrationEvidenceComplete`). A squashed, rebased or directly pushed commit counts as unexplained unless it belongs
to an archived design unit, and so does any history past 256 landings. The gate dates from before ARC tested the merge
itself. `observeGitMergeFeasibility` now does that, and the evidence otherwise only feeds the drift report's list of
what landed.

## Left to the Spec

These have one sensible answer each once the code is in view, and none changes a decision above:

- how each state maps to the commands' existing results and remedies, and where the shared read lives;
- how long ARC waits on `UNKNOWN` and between the two reads of `BLOCKED`, within the bounds that exist;
- where the last read sits beside the lock release and the pinned merge;
- the wording of each stop, and of the note about rules ARC does not read;
- how "ask anyway" is recorded in the checkpoint and in an Errand's merge request.

## Unknowns and Assumptions

- **What the state reads for an account that may bypass the rules.** For such an account the merge call is no backstop.
  `gh` offers its administrator override only on `BLOCKED` and `BEHIND`, which suggests the state still says so. The
  spec tests it in a throwaway repository first. If it reads anything else, ARC also requires its own reading of the
  required checks and reviews to pass for that account.
- How often GitHub is slow to compute the state. Two samples of open pull requests disagree, and a base move makes
  GitHub compute it again. The cost is a wait, then a stop that can be retried.
- Whether the fields exist on every GitHub Enterprise Server version ARC should support. Where the query is refused, ARC
  reports the state as unavailable, and does not guess.

## Scope Boundary

- **Not here:** carrying an approval to a new head, which `merge-approval-carry` holds with its settled decisions.
- **Not here:** the observe-again behavior during a refusal's classification, which right-sizing has built. If it is
  dropped before landing, it returns here.
- **Not here:** stack members and delivery landings, which keep their own path until `delivery-rebuild-continuity`.
- **Not here:** driving a merge queue, or evaluating the rules ARC only names.
- **Not here:** the reconcile gate's removal. If that Errand has not landed when this unit builds, it returns here.
- **Limit:** no host read can say whether an optional check will ever appear.
- **Build order:** after `review-orchestration-right-sizing` lands in `merge.ts`, `errand-merge.ts` and
  `checks-await.ts`.

## How We Will Know It Worked

- A pull request GitHub reports as `BLOCKED` is never put to the person for merge without either the reason it will
  clear or their direction to ask anyway.
- A merge GitHub allows is not held because ARC reads the checks differently, such as a required check that runs only on
  push.
- A method the branch refuses is reported before the ask, for a ruleset and for classic linear history, by a reader
  without administrator access.
- A network failure during a merge, or a required check that fails and then passes on one head, costs no second
  approval.
- On a branch that requires an approving review, ARC does not ask until the review is given or the approver says to ask
  anyway.

## Cost

Nothing here runs at session start, or in `arc status`, `agenda`, `locus`, `inbox`, `save`, `sync` or a projection
refresh. The merge state is a field on a query ARC already makes, so a landing gains at most the second read of
`BLOCKED` and the read before the merge.

## ADR Dispositions

| Decision                                                      | Disposition                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| GitHub's merge state decides, and ARC's reading only explains | a new ADR, 054                                                                       |
| What an approval covers and when it ends                      | a new ADR, 054                                                                       |
| A review the host still waits for holds the ask               | a new ADR, 054                                                                       |
| Removing the reconcile gate on base history                   | a new ADR, 054, for the reason; the change ships as its own Errand                   |
| The merge method follows the branch's rules                   | `none`: obvious from code, a fuller read behind the check `resolveMergeMethod` makes |

## Inbound Dispositions

| Entry      | Outcome                                                                                                                    | Where it lands                                             |
| ---------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `1d2e3836` | fold its goal; its approach, ARC modelling providers and attempts, is cut, since GitHub's state already decides both       | GitHub's merge state decides                               |
| `2a344c2b` | dismiss: `0fdbe3aa` replaces its approach and keeps its observation                                                        | —                                                          |
| `0fdbe3aa` | moved with the approval carry                                                                                              | `merge-approval-carry`                                     |
| `fcf559e4` | split: fold the approval cases; the reconcile limit is an Errand; right-sizing does the base-move and optional-check cases | An approval ends only when something it covers has changed |
| `83afd2f1` | fold                                                                                                                       | Scope Boundary                                             |
| `2157bbb6` | fold; the split it left open is made on another line, since the carry is separable and the approval rules are not          | Scope Boundary                                             |

---
