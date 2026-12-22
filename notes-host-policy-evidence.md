# Notes: Host Policy Evidence

Evidence behind `draft-host-policy-evidence.md`. Source readings are at `main` `a072d7b51f` and at
`review-orchestration-right-sizing`'s branch `34976d2f24`.

## Redoing a base merge to prove it was clean

**Question:** can ARC tell a base merge Git made alone from one a person changed, using only Git objects?

**Method:** every merge commit from 2026-10-01 (midnight Central) to `a072d7b51f` that is off `main`'s first-parent line
and whose second parent is on it, redone with `git -c merge.directoryRenames=false --attr-source=<first parent>
merge-tree --write-tree <first parent> <second parent>` and compared with the commit's own tree. That setting is the one
`createBaseMergePort` merges with. Git 2.55.0.

| Result                | Count |
| --------------------- | ----- |
| clean, identical tree | 169   |
| clean, different tree | 4     |
| conflict              | 106   |

The four that differ all carry an added edit:

| Commit       | What was edited in the merge                            |
| ------------ | ------------------------------------------------------- |
| `d94fab23ff` | a test new on `main` used an option the branch removes  |
| `c787a4f150` | a test fixture updated to the branch's schema           |
| `1e7b8096d5` | a fixture from `main` lacked fields the branch requires |
| `0d16dbd592` | wording in a notes file                                 |

The first three are breaks that merged with no conflict. Two are unit tests, which `test:unit` runs at the push gate and
so in `arc check new-head`. The third, in `d94fab23ff`, is an integration test, and `test:integration` runs in hosted CI
only. This is read from `arc-checks.yml`; the checks were not replayed on those commits.

These counts show how often each case occurs, not how accurate the proof is: 110 of 279 base merges would ask again.

**Attributes:** without `--attr-source`, Git reads attributes from the current checkout. In a throwaway repository the
base brought in `merge=union` for a file that conflicted. After a hand resolution the plain redo was clean with the
identical tree, and the redo with the first parent's attributes reported the conflict. The option changed none of the
counts above. A rule in `.git/info/attributes` still made that redo clean, and running it from a separate Git directory
over the same objects reported the conflict again.

**The second parent:** a commit from inside a merged branch is an ancestor of the base and passes an ancestor test,
though it was never the base. In a throwaway repository such a merge gave a head with a setting switched off that `main`
had switched back on. The landed tree was still right.

**At landing:** of 172 landings since 2026-12-01, 13 landed a head that was itself a base merge: 11 clean and identical,
2 conflicts. The 11 end in 13 clean merges, since #1571 has three in a row. This is neither a ceiling nor an estimate of
the approvals saved: one landing can hold several, and a merge made before the first ask saves none.

**Cost of a carried round:** a passing hosted run on a pull request took 18 to 27 minutes across the last 12.

**What an approval binds today,** at right-sizing's branch: `createHandle` stores the head, the target, the lifecycle
version, the settlement plan and the merge method with its policy fingerprint. `ErrandMergeRequestSchema` holds the
claim identity, the target, the lane and the method. Neither records how far the approval reaches.

**Limits:** `readMergeTreeComposition` passes neither `merge.directoryRenames=false` nor `--attr-source`, so the proof
has to. A custom merge driver that differs between machines can change the redone tree.

## What GitHub reports about a branch

From GitHub's published REST description and GraphQL introspection.

- `GET /repos/{owner}/{repo}/rules/branches/{branch}` returns every active rule that applies, from repository and
  organization rulesets.
- Rules about how a merge lands: `required_linear_history`, `pull_request.allowed_merge_methods`,
  `merge_queue.merge_method`.
- Rules that hold a merge on a result: `required_status_checks`, `workflows`, `code_scanning`, `code_quality`,
  `code_coverage`, `required_deployments`, `license_compliance_scanning`. ARC reads the first only.
- `MergeStateStatus` values: `DIRTY`, `UNKNOWN`, `BLOCKED`, `BEHIND`, `UNSTABLE`, `HAS_HOOKS`, `CLEAN`.
- `RefUpdateRule` answers for a reader without administrator access. On `nodejs/node` it reports linear history
  required, and on `cli/cli` the required check names. `branchProtectionRule` is null for the same reader.
- The REST branch summary's `required_status_checks` has `checks`, `contexts` and `enforcement_level` for that reader,
  and no `strict` field (`cli/cli`, `nodejs/node`).
- One query returned the merge state, the test merge's parents, the rules with their parameters, and every check with
  its app and whether it is required. It cost one rate-limit point, on pull requests with 30 and 33 checks.
- A draft pull request with its required check green reports `CLEAN`, and one whose required check has not been created
  reports `BLOCKED`.
- The full set the design reads was probed in one query on `cli/cli` #15427, 2026-12-22, by an account with no rights
  there: it adds the review verdict, open threads and `viewerCanMergeAsAdmin`, and still cost one point. That pull
  request read `BLOCKED` with `REVIEW_REQUIRED`.

**This repository's `main`:** one ruleset, no classic protection. It requires `ci-ok` from integration 15368, does not
require a current base, allows only merge commits, and requires review threads to be resolved.

## The reconcile gate and base history

`analyzeIntegrationEvidence` marks its coverage `partial` when a first-parent base commit is not a merge and the
resolver cannot tie it to a work unit, or when more than 256 commits are in range. `createStoreCompletedResolver` ties a
single-parent commit only to an archived design unit with that pull request number.

- In a throwaway repository whose base gained one squash commit, the analysis with no resolver returned `partial`, with
  `unclassified-commits`.
- `composeCheckpointMovementPlan`, called directly with clean Git feasibility:

| Evidence | Overlapping move            | Host requires a current base | Disjoint move |
| -------- | --------------------------- | ---------------------------- | ------------- |
| complete | reconcile                   | reconcile                    | proceed       |
| partial  | blocked, `unsafe-reconcile` | blocked, `unsafe-reconcile`  | proceed       |

This repository's `main` has no such commit since 2026-10-01, so it has not met this. CineXplorer's has 53 of 391, 8 of
them since 2026-12-01, all direct documentation commits among the ones read. No record was found of a reconcile refused
there.

**Where the gate came from:** the first typed checkpoint (`1ed4765f3a`) had it, when overlap and history stood in for a
merge test. The evidence-applicability work added Git feasibility and kept the gate.
`concurrent-integration-characterization` measured a refusal that rested only on one directly pushed commit, and classed
it a mechanical block. None of those records gives a reason the history has to be complete once the merge itself is
tested.

## The pull request that never clears

On right-sizing's branch, `createGhRequiredChecksPort` with a published head sets `emptyRollupRequiresReport`. With
nothing required and no Actions run of the pull request's own, `observeRequiredChecks` returns `pending`,
`checkpointIntegration` refuses anything but `green`, and both merge commands return `awaiting-checks`. A retry reads
the same. Traced in source, not run. That unit takes the case (its amendment A9, Task 2.R).

## Carrying the original request does not work

- `mergeIntegration` runs the saved settlement before it reads the live head, and `resolveResponsePosition` refuses a
  saved response whose target is no longer current. A design unit with approved review responses would stop there.
  Traced at right-sizing's `062a07db5e`, not run.
- `readMerged` accepts only the exact head in the request, so a carried head that landed would not be recognized under
  the original handle.
- `arc check new-head` runs the push checks (`checkRequestDeadline`). The checkpoint runs the merge gate, which includes
  them (`observeHeadMergeGate`).
- A new checkpoint composes its settlement for the head it reads (`composeSingletonSettlement`), and the merge command
  then works from that handle.

## Which rows count toward a required check

- GitHub's page on troubleshooting required status checks lists the triggers whose checks can meet one: `push`,
  `pull_request`, `pull_request_review`, `pull_request_target`, `deployment` and `deployment_status`. A
  `workflow_dispatch` run is not listed for the pull request. It also says that a check and a commit status of one name
  must both pass.
- The head of #1580 has one pull request run and one hand-started run. Its rollup lists 32 checks from the first, one
  commit status, and none from the second.
- Right-sizing's `createGhRequiredChecksPort`, run at `062a07db5e` with a fake host and one required check, returned
  `pending` for a passing push run alone, and for passing push and pull request runs together. For the pull request's
  run alone it returned `green`. A replaced run takes the same path; that was read, not run.
- `gh pr checks` keeps one row per check name, workflow and event (`eliminateDuplicates` in cli/cli).
- On 4 of 13 public repositories a pull request showed the same check names under both push and pull request. Whether
  those checks are required there was not checked.
- **The test merge:** the same GitHub page says its results decide where it has any. None of five live pull requests had
  any.

## The app a classic rule requires

- The GraphQL type `RefUpdateRule` gives `requiredStatusCheckContexts`, names only.
- `GET /repos/pnpm/pnpm/branches/main`, read without administrator access, returned each required check with its
  `app_id`; on cli/cli the same field was null, meaning any app. `classicRequiredContexts` reads the names only.

## A required review at the ask

- `createGhHostReviewPort` reads GitHub's `reviewDecision`; `REVIEW_REQUIRED` becomes `approval-required`. Only review
  status composes it (`status-composition.ts`). Neither the checkpoint nor either merge command reads it.
- `integrate-design-unit.md` and `run-errand.md` surface it at the ask. Both require direction for `changes-requested`;
  for `approval-required` they only name it.
- On a host refusal at an unmoved base, `mergeIntegration` records `merge-blocked` through `invalidated` and returns
  `host-refused / stop`. Read in source, not run.
- GitHub's `PullRequest.viewerCanMergeAsAdmin` says whether the signed-in account can bypass branch protections. Whether
  ARC's merge request uses that bypass was not tested.

---
