# Notes: Host Policy Evidence

Evidence and decisions behind `spec-host-policy-evidence.md` that the specification does not carry. Source readings from
before the build are at `main` `a072d7b51f`, unless an entry names another commit.

**Background**

- [Where the request came from](#where-the-request-came-from)
- [What earlier forms of the design tried](#what-earlier-forms-of-the-design-tried)

**What GitHub does**

- [What GitHub reports about a branch](#what-github-reports-about-a-branch)
- [What an account that may bypass the rules sees](#what-an-account-that-may-bypass-the-rules-sees)
- [Which rows count toward a required check](#which-rows-count-toward-a-required-check)
- [The app a classic rule requires](#the-app-a-classic-rule-requires)

**Decisions**

- [The order of a merge's decisions](#the-order-of-a-merges-decisions)
- [What an approval covers, and what ends it](#what-an-approval-covers-and-what-ends-it)
- [A required review at the ask](#a-required-review-at-the-ask)
- [Checks at the ask and in the wait](#checks-at-the-ask-and-in-the-wait)
- [The merge method](#the-merge-method)
- [Coupling to GitHub](#coupling-to-github)

**The code this changed**

- [Where the merge state fits in the code](#where-the-merge-state-fits-in-the-code)
- [The reconcile gate and base history](#the-reconcile-gate-and-base-history)
- [The pull request that never cleared](#the-pull-request-that-never-cleared)

**Limits and seams**

- [Known limits](#known-limits)
- [Seams with other units](#seams-with-other-units)

## Where the request came from

- **First seen:** PR #510. The checkpoint reported `not-required`, and the host then refused the merge because the
  branch's ruleset required `merge-ok`.
- **Three gaps in the first entry:** the merge method ignored branch rules; an empty required-check result could mean
  either nothing configured or nothing created yet; and the reconcile read `mergeable` instead of the host's merge
  state.

What became of each request:

| Entry      | Outcome                                                                                                                                                | Where it lands         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- |
| `1d2e3836` | folded for its goal; its approach, ARC modelling providers and attempts, was cut, since the host's verdict decides both                                | D1, D2                 |
| `2a344c2b` | dismissed: `0fdbe3aa` replaces its approach and keeps its observation                                                                                  | —                      |
| `0fdbe3aa` | moved with the approval carry                                                                                                                          | `merge-approval-carry` |
| `fcf559e4` | split: the approval cases folded; the reconcile limit shipped as #1596; `review-orchestration-right-sizing` did the base-move and optional-check cases | D7                     |
| `83afd2f1` | folded                                                                                                                                                 | Non-Goals              |
| `2157bbb6` | folded; the split it left open was made on another line, since the carry is separable and the approval rules are not                                   | Non-Goals              |
| `55fa45ba` | folded into Tasks 2.1, 3.3 and 5.3, with no change to the specification                                                                                | the task list          |

## What earlier forms of the design tried

Each of these was in an earlier form of the design and was cut. The first three kept drawing new faults when they were
repaired, so they were cut instead.

- **ARC judging which result satisfies a required check.** It meant matching apps, triggers, attempts and test merges,
  and it contradicted following the host. GitHub's merge state decides instead. A later fallback, which let ARC's own
  reading decide where the state was missing, was cut for the same reason.
- **Keeping an approval across a clean base merge.** Two lists of what an approval covers had drifted apart, and the
  rules for it could be separated from the rest. It is its own unit now, `merge-approval-carry`. The review history
  behind that is this unit's stored `draft-readiness` review number 1: F1 to F5, F7, F8, F16 and F17 of its full pass,
  F1 to F4 of its first fix check, and F1, F3 and F4 of its second.
- **Asking for a merge while a required review is missing, on the approver's word.** It was the last place where ARC's
  reading decided whether a merge is sent. A person who may bypass the rules can merge on GitHub.
- **Lifting the draft lock early, so that a check tied to it can run.** ARC lifts the lock only for the merge itself.
  The message says how to get past such a check instead.
- **Asking again when the diff changes at the same head.** An Errand's approval covers what its merge request holds, and
  no more.
- **Asking while a review thread is open.** ARC settles its own threads before the ask, so nothing used it.
- **A new fingerprint of the merge method.** Both merge commands already compared its parts.
- **Telling a running check from one that has not reported,** and a list of harmless rule kinds. Neither changed what a
  step does.
- **One combined query for everything.** It was dropped once the merge state decided, since the pull request's REST
  answer already carries that state.

## What GitHub reports about a branch

From GitHub's published REST description and GraphQL introspection.

- `GET /repos/{owner}/{repo}/rules/branches/{branch}` returns every active rule that applies, from repository and
  organization rulesets.
- Rules about how a merge lands: `required_linear_history`, `pull_request.allowed_merge_methods`,
  `merge_queue.merge_method`.
- Rules that hold a merge on a result: `required_status_checks`, `workflows`, `code_scanning`, `code_quality`,
  `code_coverage`, `required_deployments`, `license_compliance_scanning`. ARC reads the first only, and names the others
  where it can find nothing else that holds a merge.
- `MergeStateStatus` values: `DIRTY`, `UNKNOWN`, `BLOCKED`, `BEHIND`, `UNSTABLE`, `HAS_HOOKS`, `CLEAN`.
- `RefUpdateRule` answers for a reader without administrator access. On `nodejs/node` it reports linear history
  required, and on `cli/cli` the required check names. `branchProtectionRule` is null for the same reader.
- The REST branch summary's `required_status_checks` has `checks`, `contexts` and `enforcement_level` for that reader,
  and no `strict` field (`cli/cli`, `nodejs/node`).
- A draft pull request with its required check green reports `CLEAN`, and one whose required check has not been created
  reports `BLOCKED`.
- **Classic protection's `strict` setting is hidden from every reader,** administrators included.
  `repos/{owner}/{repo}/branches/{branch}` omits it on a branch where `branchProtectionRule` reads
  `requiresStrictStatusChecks: true`, so `classicStrictCurrentness` never reads it as required. The merge state does
  show it, as `BEHIND`.
- **`base.sha` in a pull request does not follow the branch.** Of 128 open pull requests on four public repositories, 22
  named the current tip, so ARC does not compare it with the base it planned.
- **`PullRequest.canBeRebased`:** on the three public repositories sampled that allow rebasing (`cli/cli`, `pnpm/pnpm`,
  `rust-lang/cargo`), it was true for all 85 mergeable pull requests with a linear history and for two of three that
  contain a merge commit. Where a repository does not allow rebasing it read false throughout.

**This repository's `main`:** one ruleset, no classic protection. It requires `ci-ok` from integration 15368, does not
require a current base, allows only merge commits, and requires review threads to be resolved. No account may bypass it
(`current_user_can_bypass: never`), and `viewerCanMergeAsAdmin` read false for an administrator on a draft pull request
there (#1595).

**The merge state in practice:**

- #1594, a draft whose required `ci-ok` had passed, read `CLEAN`. #1593, a draft whose `ci-ok` had not been created,
  read `BLOCKED`.
- Among 172 recently updated open pull requests on five public repositories, none read `UNKNOWN`, and drafts read
  `BLOCKED` or `DIRTY` where a review, a check or a conflict was outstanding. A second sample of public drafts on the
  same day often found `UNKNOWN`.
- `gh pr merge` treats `CLEAN`, `HAS_HOOKS` and `UNSTABLE` as mergeable now (`isImmediatelyMergeable`) and offers its
  administrator override on `BLOCKED` and `BEHIND` (`allowsAdminOverride`).
- Read live with the finished code, ARC's verdict matched GitHub's state on a blocked pull request (#1676 at
  `5853cce23c`), on ones that can merge (#1672 at `71d914351f`, #1673 at `15d948cad9`, #1674 at `1e72b198c0`), and on
  one with a conflict (#1657 at `e1d90bf1e3`).

## What an account that may bypass the rules sees

Tested in a private repository made for it, by its administrator, with the exact request `mergePinned` sends. The
repository is archived. Both APIs gave the same state each time.

| Pull request                                            | State   | `viewerCanMergeAsAdmin` | ARC's merge request         |
| ------------------------------------------------------- | ------- | ----------------------- | --------------------------- |
| Required check missing, classic, bypass allowed         | BLOCKED | true                    | landed                      |
| Required check missing, ruleset, bypass allowed         | BLOCKED | true                    | landed                      |
| Review missing, classic, bypass allowed                 | BLOCKED | true                    | landed                      |
| Review missing, ruleset, bypass allowed                 | BLOCKED | true                    | landed                      |
| Open review thread, ruleset, bypass allowed             | BLOCKED | true                    | landed                      |
| Behind a required current base, classic, bypass allowed | BEHIND  | true                    | landed                      |
| Linear history required, classic, bypass allowed        | CLEAN   | true                    | landed a merge commit       |
| Required check missing, ruleset, no bypass              | BLOCKED | false                   | refused, 405                |
| Required check pending, classic, no bypass              | BLOCKED | not read again          | refused, 405                |
| Draft, no rules                                         | CLEAN   | false                   | refused, 405: still a draft |
| Rebase conflict on an earlier commit, no rules          | CLEAN   | false                   | rebase refused, 405         |

- **The state is reliable for such an account.** It read `BLOCKED` under classic rules and rulesets alike.
- **The merge request is no backstop for it.** GitHub landed every blocked pull request the account could bypass. That
  is why ARC reads the verdict itself, and never leaves the answer to the merge request.
- **`refUpdateRule` hides rules the account may bypass.** For the branch that requires linear history it said
  `requiresLinearHistory: false`, while `branchProtectionRule` said `true`, which this account can read. The state was
  `CLEAN`, and a merge commit landed. So the merge method reads `branchProtectionRule` where it is visible, and
  `refUpdateRule` otherwise. `rules/branches/{branch}` listed ruleset rules in full.
- **`BEHIND` can hide a missing check.** The branch read `BEHIND` before and after its required check passed. A
  reconcile makes a new head, so the check is read again there. Nothing observed shows `BLOCKED` hiding `BEHIND`, but a
  ruleset's strict setting was not tested, so ARC keeps its own reading of the current-base rule.
- **`canBeRebased` works for the conflict case.** It read `false` where only an earlier commit conflicts, with the state
  `CLEAN`. The REST answer carries the same fact as `rebaseable`.
- **Timing.** After a base move the state read `clean`, then `unknown` at 1.2 s, then `clean` from 2.3 s. The first
  `clean` was the state before GitHub had noticed the move. After a draft with its check passed was marked ready, it
  stayed `clean` for all of the 4 seconds watched. When a passed check went back to pending, it read `blocked` at once.
- **A busy repository refuses with 429,** "Too many merges are in progress". `mergePinned` counts only 405, 409 and 422
  as a refusal by the host.

## Which rows count toward a required check

- GitHub's page on troubleshooting required status checks lists the triggers whose checks can meet one: `push`,
  `pull_request`, `pull_request_review`, `pull_request_target`, `deployment` and `deployment_status`. A
  `workflow_dispatch` run is not listed for the pull request. It also says that a check and a commit status of one name
  must both pass.
- The head of #1580 has one pull request run and one hand-started run. Its rollup lists 32 checks from the first, one
  commit status, and none from the second.
- `createGhRequiredChecksPort`, run at `062a07db5e` with a fake host and one required check, returned `pending` for a
  passing push run alone, and for passing push and pull request runs together. For the pull request's run alone it
  returned `green`. A replaced run takes the same path; that was read, not run.
- `gh pr checks` keeps one row per check name, workflow and event (`eliminateDuplicates` in cli/cli).
- On 4 of 13 public repositories a pull request showed the same check names under both push and pull request. Whether
  those checks are required there was not checked.
- **The test merge:** the same GitHub page says its results decide where it has any. None of five live pull requests had
  any.

These are the cases where ARC's own reading can say `pending` about a check that the host counts as met.

## The app a classic rule requires

- The GraphQL type `RefUpdateRule` gives `requiredStatusCheckContexts`, names only.
- `GET /repos/pnpm/pnpm/branches/main`, read without administrator access, returned each required check with its
  `app_id`; on cli/cli the same field was null, meaning any app. `classicRequiredContexts` reads the names only.

ARC needs only to know whether a branch names any required check, so it reads the names from REST and asks GraphQL for
none of them.

## The order of a merge's decisions

- **One order in every step:** the base, then review closure at that base, then the host's verdict. `mergeErrand`
  already had it. The verdict comes last so that a stop ARC can name itself is never hidden behind a check that is still
  running.
- **The verdict has its own read,** outside deliveries only. The admission observation that deliveries share is
  untouched.
- **An Errand's ask makes the decision its merge command will make,** from the same reads. Before, the ask read closure
  alone, at a base it fetched itself.
- **A needed base merge comes before an Errand's ask** (#1525 is the seen case). It moves the head, so an approval given
  first would be spent. `DEV-RULES.ARC.md` § Review-Increment Invariant already let a design unit do this.
- **An open review comes before that base merge.** Only a step that waits for the merge itself is let through
  (`waitsForBase`). The checkpoint already had this rule: it once merged the base while a review was pending, and
  `reviewBeforeReconcile` was added for that.
- **A merge command's own base merge still comes ahead of an open review,** because the merged head is reviewed before
  the new ask.
- **A conflict resolved by hand on an Errand keeps its approval first.** Letting it run without one was considered and
  set aside.
- **The base's history is not part of any decision.** See [the reconcile gate](#the-reconcile-gate-and-base-history).

## What an approval covers, and what ends it

- **An ended approval can come back.** A checkpoint is written once and never marked
  (`IntegrationCheckpointCompositionRecord`), and each merge compares it again. A record's version comes from its
  content (`refRecordVersion`), so taking an edit back restores the version too. When everything the approval covers
  matches, what lands is what was approved. Marking the approval as ended was set aside: an Errand's request has no
  stored record to mark, so it would need new storage.
- **What a failed lock means for an approval is one rule:** the next attempt decides, and only it counts. Separate rules
  for each way a lock can fail kept drawing faults.
- **The lock could stay off without a word.** `restoreIntegrationMergeLock` called `refreshTarget` before it built the
  lock request, so a failure there gave `operation-failed` and never mentioned the lock. The result now gives the lock's
  own command.
- **A changed meta used to read as a moved head,** and counted no approval asked again, because `headMismatchChanges`
  compares only the head and the target. It is `record-moved` now.
- **The count of approvals asked again** used to include every base merge on an Errand. That was right while each one
  followed an approval. A base merge before the ask now says so (`beforeApproval`) and counts none.
- **`checks-failed` ends an approval on a delivery and keeps it everywhere else,** so the count asks which one it is.

## A required review at the ask

- `createGhHostReviewPort` reads GitHub's `reviewDecision`; `REVIEW_REQUIRED` becomes `approval-required`. Before this
  change the checkpoint and review status read it but only named it, and neither merge command read it.
- GitHub's `PullRequest.viewerCanMergeAsAdmin` says whether the signed-in account can bypass the branch's rules,
  rulesets included. ARC's merge request would use that bypass, and could not limit it to the review, so a missing
  review holds the ask for every account.
- **After a person merges on GitHub,** ARC closes an Errand fully. It cannot fully close a design unit merged that way;
  `integration-merge-boundary` owns that.

## Checks at the ask and in the wait

- **An Errand's ask waits for its checks.** `run-errand.md` used to ask first and wait afterwards, while the checkpoint
  already refused without passed checks. A pull request's CI here took 9 to 28 minutes over 12 passing runs, about 20 in
  the middle.
- **The wait only waits.** It ends when nothing is left that waiting can clear, and the next command decides. That
  leaves one place where a merge is refused.
- **ARC does not try to detect a check tied to the draft lock.** A check that has not reported looks the same as one
  still queued, so a stop on that alone would be wrong soon after a push. The message carries the way out instead.
- **Where a branch names no required check, the pull request's own runs count.** The same check reading can come from
  either kind of branch, so each step asks the branch's rules which one it is, and only where the reading would hold it.
- **A run restarted by lifting the lock does not stop a merge** on such a branch. The read after the lock is lifted
  leaves those runs out.

## The merge method

- **A default for `--base` was set aside.** `arc review merge-method resolve` reads the branch's rules only when it is
  given, since a default would have changed what a delivery's printed command does.
- **`run-errand.md` resolves the method before its merge act.** Otherwise an Errand on a branch with a merge queue never
  hears of the queue.
- **The fingerprint is compared only on a delivery.** It changes when the repository allows or forbids a method nobody
  chose, which is no reason to ask again.

## Coupling to GitHub

- **The rule:** ADR-005 keeps shared code in host-neutral words, and ARC's host reads follow it as ports with one
  adapter under `hosts/github/` (`HostReviewPort`, `RequiredChecksPort`, `MergeMethodPolicyPort`). The verdict is such a
  port, and answers in ARC's words.
- **It fits another host.** GitLab's API documentation lists `detailed_merge_status` with `mergeable`, `checking`,
  `conflict`, `need_rebase`, `draft_status`, and one value each for approvals, discussions, pipelines and status checks.
  There the verdict and most of its explanation come from one field.
- **What still names GitHub elsewhere:** outside `hosts/github/` and the two process wrappers, five source files run
  `gh` themselves, to find a change request, read its state or withdraw it: `withdraw-pr.ts`,
  `change-request-lifecycle.ts`, `promote-change-request.ts`, `work-unit-pr-source.ts` and `handlers/lifecycle.ts`. They
  are captured as separate work (`84b0f8b1`).

## Where the merge state fits in the code

As the code stood before this change.

- **One shared read already existed.** `observeChangeRequestMergeAdmission` serves the checkpoint
  (`checkpoint-composition.ts`), the design unit's merge (`merge-composition.ts`) and the Errand's merge
  (`errand-merge-composition.ts`). Its adapter, `createGhChangeRequestMergeObservationPort`, gets
  `repos/{owner}/{repo}/pulls/{number}` and uses only `mergeable` from the answer.
- **The same answer carries the merge state,** as `mergeable_state` in lowercase. On 26 open pull requests in three
  repositories it matched GraphQL's `mergeStateStatus` every time: 20 blocked, 3 clean, 3 dirty, with 5 drafts among
  them. So no new query was needed there.
- **All three reduce it the same way,** through `composeCheckpointMovementPlan`, which already returned `host-pending`
  and `host-refused`. The read already repeated while GitHub is computing, up to three times (`MAX_PULL_READS`).
- **ARC's own check reading came first.** Both merge commands returned on a pending or failed `observeChecks` before
  they read the final plan, and the checkpoint refused anything but `green` or an unreported head. For GitHub's state to
  decide, it had to be read before those returns, with the checks read to explain a `blocked`.
- **Six places outside deliveries held a merge on ARC's check reading:** both merge commands, the checkpoint, review
  status and the two workflows.
- **Two steps made no such read:** `resolveErrandActClosure`, and `arc review checks await`.
- **`mergeErrand` already kept the approval for most failures;** its `operation-failed` result defaults to a retry with
  the same request. `mergeIntegration` asked for a new checkpoint in every such case.

## The reconcile gate and base history

`analyzeIntegrationEvidence` marks its coverage `partial` when a first-parent base commit is not a merge and the
resolver cannot tie it to a work unit, or when more than 256 commits are in range. `createStoreCompletedResolver` ties a
single-parent commit only to an archived design unit with that pull request number.

- In a throwaway repository whose base gained one squash commit, the analysis with no resolver returned `partial`, with
  `unclassified-commits`.
- `composeCheckpointMovementPlan`, called directly with clean Git feasibility, before the gate was removed:

| Evidence | Overlapping move            | Host requires a current base | Disjoint move |
| -------- | --------------------------- | ---------------------------- | ------------- |
| complete | reconcile                   | reconcile                    | proceed       |
| partial  | blocked, `unsafe-reconcile` | blocked, `unsafe-reconcile`  | proceed       |

This repository's `main` had no such commit since 2026-10-01, so it had not met this. CineXplorer's had 53 of 391, 8 of
them since 2026-12-01, all direct documentation commits among the ones read. No record was found of a reconcile refused
there.

**Where the gate came from:** the first typed checkpoint (`1ed4765f3a`) had it, when overlap and history stood in for a
merge test. The evidence-applicability work added Git feasibility and kept the gate.
`concurrent-integration-characterization` measured a refusal that rested only on one directly pushed commit, and classed
it a mechanical block. None of those records gives a reason the history has to be complete once the merge itself is
tested. The gate went in #1596, and ADR-054 records why.

## The pull request that never cleared

`createGhRequiredChecksPort` with a published head sets `emptyRollupRequiresReport`. With nothing required and no
Actions run of the pull request's own, `observeRequiredChecks` returned `pending`, `checkpointIntegration` refused
anything but `green`, and both merge commands returned `awaiting-checks`. A retry read the same.
`review-orchestration-right-sizing` gave that case its `unreported` answer, which this design lets through with a note.

## Known limits

- **GitHub's delay after a base move.** The state can be the one from before the move for a second or two.
- **An account that may bypass a rule it cannot see** gets no sign of that rule. Reading classic protection's
  `requiresStrictStatusChecks` would narrow this, and was set aside: it changes a read that deliveries share, for a case
  only such an account can meet.
- **A held merge that nothing explains** names the branch's other rules, since the state does not say which one holds
  it. The explanation of a late hold can also name an optional run.
- **A settlement step in a state ARC does not know** still ends a design unit's approval.
- **A closed or renamed pull request** cannot take its lock back, so the result says what stopped the merge and does not
  mention the lock.
- **A head with two merge bases** gets its base merge from an Errand's merge act. A design unit's checkpoint still asks
  for that merge by hand (`829453e2`).
- **A change in the middle of a failed attempt** can hide behind the failure. The next attempt finds it, at the cost of
  one extra try.
- **A stacked delivery's last merge** keeps its earlier order and can land past an unmet rule on an account that may
  bypass it.

## Seams with other units

- **`integration-merge-boundary`:** closing a design unit that a person merged on GitHub.
- **`autonomy-levels`:** a review policy the host does not encode. It also plans an optional member of its own in
  `ErrandBaseReconcileInputSchema`, beside `beforeApproval`, for the generation of a grant; it reads the merge act's
  result and relies on its printed command, and has to stop on `reconcile-regenerable` as on a conflict. It renames
  `DEV-RULES.ARC.md` § Review-Increment Invariant and rewrites its first paragraph, so whichever lands second keeps the
  other's text.
- **`delivery-rebuild-continuity`:** stack members and delivery landings.
- **`merge-approval-carry`:** keeping an approval across a clean base merge.
- **`cutover-in-repo-removal`:** the regenerable reconcile. A delivery's result still prints `--regenerate-roadmap`,
  which the command line does not have. On an Errand `reconcile-regenerable` is the merge by hand, and the checkpoint
  reports it as a conflict.

---
