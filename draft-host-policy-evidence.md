# Draft: Host Policy Evidence

- **Origin:** `USER-INBOX § Work Unit`, housekeep drain (2026-08-20).
- **Cohort:** `review-protocol-alignment`
- **Purpose:** Make merge and reconcile decisions read the host policy facts that actually govern the target branch.

## Planning Continuity

- **Readiness:** rough. The problems are re-grounded at source; no design decision is settled yet.
- **Resolved:** the unit stays whole, and its changes to the merge commands build after
  `review-orchestration-right-sizing` lands.
- **Open:** how a merge approval carries to a new head (first), then the policy read's shape, what the native merge
  state adds, which provider a required check must come from, and the commit-scan limit.
- **Next:** settle approval carry, since it changes an invariant and shapes what an approval is bound to.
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
| No required check and no run of its own                            | proceeds as `not-required`                                                                               | never clears: refused at the checkpoint, `awaiting-checks` at both merges | a way out, unless right-sizing adds one               |
| Same-named checks from two providers                               | open: `rulesetRequiredContexts` drops `integration_id`                                                   | unchanged                                                                 | matching the required provider                        |
| Attempts of one check                                              | a replaced failing run reads pending (`supersededRunIds`)                                                | binds each Actions check to its workflow's latest run and attempt         | providers other than Actions                          |
| Reconcile ignores the native merge state                           | open, though `createGhChangeRequestMergeObservationPort` now reads strict currency and stale test merges | unchanged                                                                 | decide what the native state adds                     |
| A failing optional check ends the wait                             | open: `awaitRequiredChecks`                                                                              | gone for an ordinary pull request                                         | nothing, once that lands                              |
| A failed required check voids the approval, even if a rerun passes | open: `checks-failed` in `mergeIntegration` and `mergeErrand`                                            | unchanged                                                                 | all of it                                             |
| A reconcile is refused past 256 base landings                      | open: `DEFAULT_BASE_DRIFT_SCAN_LIMIT`                                                                    | unchanged                                                                 | decide the limit                                      |
| A base move while a refusal is classified voids the approval       | open                                                                                                     | done: both commands observe again                                         | nothing, once that lands                              |
| A clean base merge voids the approval                              | open                                                                                                     | declared a non-goal for want of a proof                                   | all of it                                             |

## Direction

### One policy read for each command

`readGhRequiredStatusPolicy` already reads a branch's classic protection and its rulesets. It is the read to extend,
rather than adding a second one for merge methods: one read yields the required checks with their providers, strict
currency, and the methods the branch allows. A command makes that read once and hands it to each decision.

Two facts shape it:

- The ruleset endpoint reports `required_linear_history`, `pull_request` with its `allowed_merge_methods`, and
  `merge_queue` with its method. Classic linear history is not in the branch summary ARC reads today; GitHub's GraphQL
  `RefUpdateRule` carries it, with no administrator access needed according to its description. That still needs a probe
  on a repository with classic protection.
- Several rule types hold a merge on a result ARC does not model: `workflows`, `code_scanning`, `code_quality`,
  `code_coverage`, `required_deployments` and `license_compliance_scanning`.

### What the native merge state adds

ARC cannot model every rule a host may add. `mergeStateStatus` reports `BLOCKED` without saying why, so it can serve as
the backstop: the rules ARC reads explain a refusal, and the native state catches the ones it does not read, before a
person is asked to approve. Open: it is computed lazily, like `mergeable`, so `UNKNOWN` needs the same bounded wait.

### Approval binds what it depends on

- The binding holds the selected method and the rules that govern it. A change to a method nobody chose leaves the
  approval standing.
- A required check that fails stops the merge and keeps the approval. If a rerun passes on the same head, the same
  approved request continues.

### Approval carry across a clean base merge (open)

An approval binds one exact head today. When `main` moves on overlapping files, ARC merges it in, which makes a new
head, and the person approves again though nobody changed anything.

**Leaning: a proof read from Git, with no stored record.** At the merge, ARC accepts the earlier approval for a new head
only when all of these hold:

- the new head is a merge commit whose first parent is the approved head and whose second parent is on the target base;
- redoing that merge with ARC's own settings is clean and gives the identical tree;
- the checks that apply to a new head pass on it, and the host's required checks too;
- review still covers it, by right-sizing's comparison, or the read that comparison orders leaves nothing to decide.

A later clean base merge extends the same chain. Anything else asks again: a conflict, a hand edit inside the merge, any
other commit, a proof that cannot run.

This answers right-sizing's objection. The existing contribution proof (`proveGitDeliveryContribution`) compares a
change with its reapplication, so it cannot show that only a base merge happened. This one checks the merge itself. On
this repository's history it separated the two cases without error.

**What it costs:** the approver has not seen the combined result. The checks on the combined head are the guard. The
history shows why they are needed: of four clean merges someone edited, three repaired tests that the merge had broken
with no conflict.

**It amends an invariant.** `DEV-RULES.ARC` § Review-Increment Invariant withholds "prospective merge authority over a
head that does not yet exist". The amendment is a forward change for approval, in both copies, along with
`strategy-integration.md`, `run-errand.md` and `integrate-design-unit.md`, which each send a new head back for approval.

Two choices are open:

1. **Default or opt-in.** Leaning default: the ask says the approval holds through clean base merges, and the approver
   can limit it to this head.
2. **A host that requires a current base.** The inbound entry has such a host ask again. Leaning to carry there too: the
   proof is the same, and that host makes a new head at every base move, so it is where repeated asks cost most.

## Unknowns and Assumptions

- How many of the repeated approvals this saves. The history gives an upper bound only: 11 of 168 landings since
  2026-12-01 ended on a clean base merge, and some of those merges came before any approval.
- Whether local Git and the host compose the same tree under `rebase` or `squash`. Right-sizing states the same limit
  for its comparison.
- What each command's host reads cost before and after, counted per command.
- Which reads need administrator access on a repository with classic protection.

## Scope Boundary

- **Not here:** the observe-again behavior during a refusal's classification, which right-sizing has built. If it is
  dropped before landing, it returns here.
- **Not here:** stack members and delivery landings, which keep their own path until `delivery-rebuild-continuity`.
- **Limit:** no host read can say whether an optional check will ever appear. The design states what was found and
  leaves the host's own rules to hold the merge.
- **Build order:** after `review-orchestration-right-sizing` lands in `merge.ts`, `errand-merge.ts` and
  `checks-await.ts`.

## Inbound Dispositions (proposed)

| Entry      | Proposed outcome                                                 |
| ---------- | ---------------------------------------------------------------- |
| `1d2e3836` | taken in, narrowed to provider identity and non-Actions attempts |
| `2a344c2b` | replaced by `0fdbe3aa`; its observation stands                   |
| `0fdbe3aa` | taken in as approval carry                                       |
| `fcf559e4` | taken in, less the base-move case and the optional-check case    |
| `83afd2f1` | satisfied by the scope boundary                                  |
| `2157bbb6` | satisfied by the build order                                     |

---
