# Notes: Host Policy Evidence

Evidence behind `spec-host-policy-evidence.md`, and what its draft recorded that the specification does not. Section
names in the review history of the draft are the draft's own. Source readings are at `main` `a072d7b51f`.
`review-orchestration-right-sizing`'s branch was read at `34976d2f24` and later at `062a07db5e`; an entry names the
commit where it matters.

## Where the request came from

- **First seen:** PR #510. The checkpoint reported `not-required`, and the host then refused the merge because the
  branch's ruleset required `merge-ok`.
- **Three gaps in the first entry:** the merge method ignored branch rules; an empty required-check result could mean
  either nothing configured or nothing created yet; and the reconcile read `mergeable` instead of the host's merge
  state.

What became of each inbound entry:

| Entry      | Outcome                                                                                                                                           | Where it lands         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `1d2e3836` | folded for its goal; its approach, ARC modelling providers and attempts, was cut, since the host's verdict decides both                           | D1, D2                 |
| `2a344c2b` | dismissed: `0fdbe3aa` replaces its approach and keeps its observation                                                                             | —                      |
| `0fdbe3aa` | moved with the approval carry                                                                                                                     | `merge-approval-carry` |
| `fcf559e4` | split: the approval cases folded; the reconcile limit shipped as its own Errand (#1596); right-sizing does the base-move and optional-check cases | D7                     |
| `83afd2f1` | folded                                                                                                                                            | Non-Goals              |
| `2157bbb6` | folded; the split it left open was made on another line, since the carry is separable and the approval rules are not                              | Non-Goals              |

Related work that other units own:

- **Closing a design unit that a person merged on GitHub:** `integration-merge-boundary`.
- **A review policy the host does not encode:** `autonomy-levels`.
- **Stack members and delivery landings:** `delivery-rebuild-continuity`.
- **Keeping an approval across a clean base merge:** `merge-approval-carry`.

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

- `PullRequest.canBeRebased`, 2026-12-22: on the three public repositories sampled that allow rebasing (`cli/cli`,
  `pnpm/pnpm`, `rust-lang/cargo`), it was true for all 85 mergeable pull requests with a linear history and for two of
  three that contain a merge commit. Where a repository does not allow rebasing it read false throughout. A rebase that
  conflicts on an earlier commit while the final merge is clean was reproduced with Git; what the field says for that
  case was not tested.

**This repository's `main`:** one ruleset, no classic protection. It requires `ci-ok` from integration 15368, does not
require a current base, allows only merge commits, and requires review threads to be resolved. No account may bypass it
(`current_user_can_bypass: never`), and `viewerCanMergeAsAdmin` read false for an administrator on a draft pull request
there (#1595).

**The merge state in practice,** 2026-12-22:

- #1594, a draft whose required `ci-ok` had passed, read `CLEAN`. #1593, a draft whose `ci-ok` had not been created,
  read `BLOCKED`.
- Among 172 recently updated open pull requests on five public repositories, none read `UNKNOWN`, and drafts read
  `BLOCKED` or `DIRTY` where a review, a check or a conflict was outstanding. Another reader sampling public drafts the
  same day often found `UNKNOWN`.
- `gh pr merge` treats `CLEAN`, `HAS_HOOKS` and `UNSTABLE` as mergeable now (`isImmediatelyMergeable`) and offers its
  administrator override on `BLOCKED` and `BEHIND` (`allowsAdminOverride`). What the state reads for an account that may
  bypass is tested below.

## What an account that may bypass the rules sees

Tested on 2026-12-22 in a private repository made for it, by its administrator, with the exact request `mergePinned`
sends. The repository is archived. Both APIs gave the same state each time.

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

- **The state is reliable for such an account.** It read `BLOCKED` under classic rules and rulesets alike, so the
  question the draft left for the spec is answered and the design stands.
- **The merge request is no backstop for it.** GitHub landed every blocked pull request the account could bypass. So on
  `main` today, an approval from such an account lands past a missing review or an open thread; ARC's own check reading
  is what stops it for a missing check.
- **`refUpdateRule` hides rules the account may bypass.** For the branch that requires linear history it said
  `requiresLinearHistory: false`, while `branchProtectionRule` said `true`, which this account can read. The state was
  `CLEAN`, and a merge commit landed. So the merge method has to read `branchProtectionRule` where it is visible, and
  `refUpdateRule` otherwise. This corrects the draft's § The merge method follows the branch. `rules/branches/{branch}`
  listed ruleset rules in full.
- **`BEHIND` can hide a missing check.** The branch read `BEHIND` before and after its required check passed. A
  reconcile makes a new head, so the check is read again there.
- **`canBeRebased` works for the conflict case.** It read `false` where only an earlier commit conflicts, with the state
  `CLEAN`. The REST answer carries the same fact as `rebaseable`.
- **Timing.** After a base move the state read `clean`, then `unknown` at 1.2 s, then `clean` from 2.3 s. The first
  `clean` was the state before GitHub had noticed the move. After a draft with its check passed was marked ready, it
  stayed `clean` for all of the 4 seconds watched. When a passed check went back to pending, it read `blocked` at once.
- **A busy repository refuses with 429,** "Too many merges are in progress". `mergePinned` counts only 405, 409 and 422
  as a refusal by the host.

## Corrections made while writing the spec

- **Classic protection's `strict` setting is hidden from every reader,** administrators included.
  `repos/{owner}/{repo}/branches/{branch}` omits it on a branch where `branchProtectionRule` reads
  `requiresStrictStatusChecks: true`. So `classicStrictCurrentness` never reads it as required. The merge state does
  show it, as `BEHIND`.
- **Nothing observed shows `BLOCKED` hiding `BEHIND`.** The test showed the reverse. Today's reading of the current-base
  rule stays because a ruleset's strict setting was not tested.
- **An Errand's ask comes before its checks finish today.** `run-errand.md` asks at its integration interlock and runs
  the wait afterwards, while the checkpoint already refuses without passed checks. A pull request's CI here took 9 to 28
  minutes over the last 12 passing runs, about 20 in the middle. The spec moves the ask after the checks.
- **`mergeErrand` already keeps the approval for most failures:** its `operation-failed` result defaults to a retry with
  the same request. Only a failed check and a host refusal end it or stop. `mergeIntegration` asks for a new checkpoint
  in every such case.
- **The wait only waits.** It ends when nothing is left that waiting can clear, and the next command decides. That
  leaves one place where a merge is refused.
- **ARC does not try to detect a check tied to the draft lock.** A check that has not reported looks the same as one
  still queued, so a stop on that alone would be wrong soon after a push. The message carries the way out instead.

## Where the merge state fits in the code

Read at right-sizing's branch `e31d662409`, for the spec.

- **One shared read already exists.** `observeChangeRequestMergeAdmission` serves the checkpoint
  (`checkpoint-composition.ts`), the design unit's merge (`merge-composition.ts`) and the Errand's merge
  (`errand-merge-composition.ts`). Its adapter, `createGhChangeRequestMergeObservationPort`, gets
  `repos/{owner}/{repo}/pulls/{number}` and uses only `mergeable` from the answer.
- **The same answer carries the merge state,** as `mergeable_state` in lowercase. On 26 open pull requests in three
  repositories it matched GraphQL's `mergeStateStatus` every time: 20 blocked, 3 clean, 3 dirty, with 5 drafts among
  them. So no new query is needed there.
- **All three reduce it the same way,** through `composeCheckpointMovementPlan`, which already returns `host-pending`
  and `host-refused`. The read already repeats while GitHub is computing, up to three times (`MAX_PULL_READS`).
- **ARC's own check reading comes first today.** Both merge commands return on a pending or failed `observeChecks`
  before they read the final plan, and the checkpoint refuses anything but `green` or an unreported head. For GitHub's
  state to decide, it has to be read before those returns, with the checks read to explain a `blocked`.
- **Two steps make no such read:** `resolveErrandActClosure`, and `arc review checks await`, whose inputs are the
  repository, the pull request and the head.
- **The branch's rules are already fetched** for the required checks and a current base, by `readGhRequiredStatusPolicy`
  from `rules/branches/{branch}`. The merge method's port, `createGhMergeMethodPolicyPort`, reads the repository's three
  flags only.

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

- `createGhHostReviewPort` reads GitHub's `reviewDecision`; `REVIEW_REQUIRED` becomes `approval-required`. Outside a
  delivery, review status, the hosted review's wait and the checkpoint read it, all through `observePublishedHead`.
  Neither merge command reads it.
- `integrate-design-unit.md` and `run-errand.md` surface it at the ask. Both require direction for `changes-requested`;
  for `approval-required` they only name it.
- On a host refusal at an unmoved base, `mergeIntegration` records `merge-blocked` through `invalidated` and returns
  `host-refused / stop`. Read in source, not run.
- GitHub's `PullRequest.viewerCanMergeAsAdmin` says whether the signed-in account can bypass the branch's rules,
  rulesets included. ARC's merge request uses that bypass: see § What an account that may bypass the rules sees.

## Review history

### Loop 1

- One full pass and two fix-check rounds, all independent, returned 18, 11 and 8 findings. Stored record:
  `draft-readiness` number 1, stop reason `re-entered`, version
  `sha256:be4dabe12aecd50d7ac0a8ca4e645b00446fbdafe4236a4c25e4af847488d193`. It holds every finding, its action and the
  kept files.
- **Why it stopped:** two causes drew material findings in three looks. ARC was judging required checks for itself,
  which contradicts following the host. The approval carry held spec-level mechanism, and two lists of what an approval
  covers had drifted apart.
- **The reshape:** GitHub's merge state decides, the carry is its own unit, and the combined query is dropped. An
  advisory review by another model, which counted as no pass, reached the first two on its own and proposed the third.
- **For the next loop:** if a full review finds a material problem from one of those causes again, that part is cut or
  split, not repaired.

Where each finding went:

| Finding                                 | Where it went                                                                |
| --------------------------------------- | ---------------------------------------------------------------------------- |
| Pass 1: F1, F2, F3, F4, F5, F7, F8, F16 | `merge-approval-carry`                                                       |
| Pass 1: F6                              | rejected: the scope was already approved                                     |
| Pass 1: F9                              | § GitHub's merge state decides: a read names its head, and one general limit |
| Pass 1: F10, F11                        | cut: ARC no longer decides which result satisfies a check                    |
| Pass 1: F12, F15                        | § An approval ends only when something it covers has changed                 |
| Pass 1: F13                             | § GitHub's merge state decides: one verdict, and a table of states           |
| Pass 1: F14                             | § GitHub's merge state decides: a check that waits for the draft lock        |
| Pass 1: F17                             | the corrected counts, which go with `merge-approval-carry`                   |
| Pass 1: F18                             | cut with the combined query                                                  |
| Round 1: F1, F2, F3, F4                 | `merge-approval-carry`                                                       |
| Round 1: F5                             | the general limit                                                            |
| Round 1: F6, F7, F8                     | cut: ARC no longer decides which result satisfies a check                    |
| Round 1: F9                             | cut: ARC does not lift the draft lock early                                  |
| Round 1: F10, F11                       | rejected: contrived, and owned by the gate's Errand                          |
| Round 2: F1, F3, F4                     | `merge-approval-carry`                                                       |
| Round 2: F2, F5, F7                     | cut: ARC no longer decides which result satisfies a check                    |
| Round 2: F6                             | the general limit                                                            |
| Round 2: F8                             | cut: ARC does not lift the draft lock early                                  |

### Loop 2

- Pass 1, a full review of the reshaped draft, independent, returned 12 findings. All were accepted as fixes: 1
  critical, 7 major and 4 minor as verified. The reviewer graded F2 critical, and F9 and F10 major.
- **From an earlier cause:** F2. A fallback had made ARC's reading of the checks decide again, so it was cut. F7 is
  close to it, and its fix also stops that reading from deciding.
- **Fix check round 1,** independent, returned 7 findings: 5 major and 2 minor, all confirmed. Every major came from a
  rule the pass 1 fixes had added, so the fixes cut those rules back instead of repairing them.
- **A decision it reversed:** an approver could say to ask for a merge while a required review was missing. That
  exception drew a critical or major finding in both looks, and it was the last place where ARC's reading decided
  whether a merge is sent. A person who may bypass the rules can merge on GitHub. ARC then closes an Errand; round 2
  found that it cannot fully close a design unit merged that way.
- **Fix check round 2,** independent, returned 4 findings: 3 major and 1 minor, all confirmed. All four fixes are
  wording: one states what happens after a merge made on GitHub, one rewords the way out of the draft-lock stop, one
  cuts a rule ARC could not check, and one corrects the problem section.
- **Why it stopped:** Owner-accepted, with round 2's four wording changes read by no independent reviewer. Three small
  cases drew critical or major findings in all three looks by the reviewer's grades: merging past a missing review, the
  draft lock, and what counts as the approved settlement. The main design held in each look.
- **For the spec's review:** those three cases are where repairs kept failing. Their text now names a stop or a limit
  and adds no rule.

| Finding         | Where it went                                                                                                         |
| --------------- | --------------------------------------------------------------------------------------------------------------------- |
| F1              | fixed by narrowing "ask anyway", then cut in round 1                                                                  |
| F2              | cut: the fallback in § Unknowns and Assumptions                                                                       |
| F3, F5          | § GitHub's merge state decides: the cases under `BLOCKED`                                                             |
| F4              | § GitHub's merge state decides: a check tied to the draft lock, as cut back in round 1                                |
| F6, F7          | § GitHub's merge state decides: every step that admits a merge                                                        |
| F8              | § GitHub's merge state decides: the `DIRTY` row                                                                       |
| F9              | § An approval ends only when something it covers has changed; the question at a new head is in `merge-approval-carry` |
| F10             | § The merge method follows the branch                                                                                 |
| F11             | the problem table; the description beside the rule was cut in round 1                                                 |
| F12             | § Cost, cut back in round 1                                                                                           |
| Round 1: F1     | cut: "ask anyway"                                                                                                     |
| Round 1: F2, F3 | cut: waiting with the lock off; the early landing is a stated limit                                                   |
| Round 1: F4     | cut in round 2                                                                                                        |
| Round 1: F5     | cut: an Errand's approval covers what its merge request holds                                                         |
| Round 1: F6, F7 | cut: the description of today's behavior, and the query estimate                                                      |
| Round 2: F1     | § A review the host still waits for holds the ask: what closes after a merge on GitHub                                |
| Round 2: F2     | § GitHub's merge state decides: the way out of the draft-lock stop                                                    |
| Round 2: F3     | cut: asking again for a changed diff at the same head                                                                 |
| Round 2: F4     | the problem section and its table                                                                                     |

### The spec's review, pass 1

Two independent readers on the same version: Codex, whose pass counts, and a second reader. Together 31 findings, 27
after four duplicates were merged. Verified grades: 10 major, 17 minor. All 27 were fixed, several by cutting. F1 to F16
are Codex's own numbers. F17 to F27 are the second reader's F1, F4, F6, F7, F8, F10, F11, F12, F13, F14 and F15; its F2,
F3, F5 and F9 are F4, F3, F7 and F13 here.

- **One order of decisions (F3, F4, F17, F18).** GitHub's verdict comes last in every step, an Errand's ask makes the
  decision its merge command will, and review status and the ask no longer hold a merge on ARC's own check reading.
- **Cut (F2, F6):** asking while a thread is open. ARC settles its threads before the ask, so nothing used it.
- **Cut (F27):** the new method fingerprint. Both commands compare its parts already.
- **Cut (F5, F23):** telling a running check from one that has not reported, and the list of harmless rule kinds.
- **A rule extended (F3):** `DEV-RULES.ARC.md` § Review-Increment Invariant lets a design unit reconcile its base before
  the final ask. The build extends that to an Errand. #1525 is the seen case.
- **Stated as limits (F9, F11, F19, F24):** GitHub's delay after a base move, an account that may bypass a rule it
  cannot see, a stacked delivery's last merge, and rules the state leaves out.
- **Corrected while grounding the fixes:** the merge act's read comes before the wait, so a needed base merge does not
  cost a second CI run. The example in criterion 2 is a check whose Actions run ARC cannot identify, since whether
  `gh pr checks --required` lists another app's check of the same name was not verified. Right-sizing's branch was read
  again at `88e8628c16`, where its check-counting amendment A10 is built.

### Fix check round 1 on the specification

An independent reader returned 7 findings: 5 graded major and 2 minor after checking, one of them lowered from major.
All were confirmed and fixed in place.

- **Order of decisions (F1, F2, F4):** `behind` no longer enters the shared plan and is part of the verdict that comes
  last. A conflict that closure reports as `base-reconcile-owed` goes to the base merge. `run-errand.md`'s own green
  condition after the approval goes. A search of the shipped workflows and the code found six places outside deliveries
  that hold a merge on ARC's check reading: both merge commands, the checkpoint, review status and the two workflows.
- **Cut back (F3):** an open thread stops the ask only where the branch requires threads to be resolved.
- **Corrected (F5, F6, F7):** the merge commands stop on a state ARC does not recognize, a visibly old answer is
  accepted and part of the stated limit, and what is read again after a refusal.
- **Right-sizing's branch, read again at `5eaa85b722`:** a design unit's checkpoint now runs the base merge it plans
  (`runIntegrationCheckpoint`), so a `behind` that gives the plan's own reconcile result is merged the same way. That
  unit's Phase 7 replaces `integrate-design-unit.md` for a unit that is not a delivery, so the specification says where
  those edits go.

### Fix check round 2 on the specification

An independent reader returned 6 findings: 2 graded major and 4 minor after checking, two of them lowered from major.
The order of decisions had now drawn major findings in three looks, so it was settled by two rules instead of another
repair in place.

- **The host's verdict has its own read (F4),** always last and only outside deliveries. The admission observation that
  deliveries share is untouched.
- **One order (F2):** the base, then review closure at that base, then the host's verdict. `mergeErrand` has this order,
  and right-sizing settled it for the checkpoint. The exception for `base-reconcile-owed` from round 1 is gone, since
  the plan now comes first.
- **Cut or corrected (F1, F3, F5, F6):** the spec no longer names the regenerable reconcile, whose
  `--regenerate-roadmap` option the CLI does not have; `cutover-in-repo-removal` owns its removal. The wait keeps the
  approval only where D7 does. One rule says when a merge command retries or stops, which also covers a head the host
  cannot rebase. The sentence on today's refusal handling is gone.

### The spec's review, pass 2

Two independent readers on the same version, as in pass 1. Together 23 findings, 20 after the duplicates were merged.
Verified grades: 5 major, 14 minor, 1 not supported. 18 were fixed and 2 left unchanged. F1 to F14 are Codex's own
numbers. F15 to F20 are the second reader's F1, F4, F5, F6, F7 and F8; its F2, F3 and F9 are F5, F2 and F14 here, and
part of its F5 is F10.

- **The order of decisions held.** Both readers found it sound, so the two rules from round 2 settled it.
- **Where the majors lay:** all five in text that pass 1's fixes had added, none in the original text.
- **Cut (F2, F6, F8):** the verdict in review status, the extension that let an Errand's conflict be resolved by hand
  without its approval, and the exception for an Errand's lock that could not be lifted. Right-sizing's specification
  (its D1.14) keeps an Errand's hand resolution with the approver.
- **One new rule (F3, F15):** where a branch names no required check, the pull request's own runs count at an Errand's
  ask too, as they do at the checkpoint. The same check reading can come from either kind of branch, so a step asks the
  branch's rules which one it is. `readGhRequiredStatusPolicy` already gathers the names.
- **Not supported (F1):** comparing the base in GitHub's answer with the planned one. `base.sha` does not follow the
  branch: of 128 open pull requests on four public repositories, 22 named the current tip.
- **Left unchanged (F9):** reading classic protection's `requiresStrictStatusChecks`. It would change a read that
  deliveries share or copy it, to narrow a limit that only a bypassing account can meet.
- **Named as out of scope (F5):** the regenerable reconcile, which had drawn a finding in two looks because the text
  left it out.
- **Right-sizing's branch, read again at `91a9fa8aca`:** the Errand's merge now closes the Errand itself, and `arc
  review hosted await` reports the checks without holding on them. Neither changes this design.

### Fix check round 1 after pass 2

An independent reader returned 5 findings. All were confirmed, graded minor after checking (four were reported as major)
and fixed. None changed the design. The review ended here at its pass limit as Owner-accepted, with no third full review
and these five changes read by no independent reader.

- **The base-history rule (F1):** gone from `main`, but `manualBaseReconcile` on right-sizing's branch still applies it
  to the command for a conflict resolved by hand. That unit's notes plan its removal at its next merge of `main`. The
  prerequisite list now names it.
- **Where the edits go (F5):** right-sizing's D2.1 keeps the merge in `integrate-design-unit.md`, and its Task 7.1.b
  replaces that file for a singleton. The specification now names neither outcome.
- **Text only (F2, F3, F4):** the hosted wait in `code-review.md` that ends on a failed check, "unfinished" for
  "running" in the merge wait, and a row for a lock that could not be put back.

- **Stored records:** `spec-finalization` numbers 1 (pass 1) and 3 (pass 2). Number 2 is an earlier copy of 3 that gives
  some findings the wrong origin.

### The task list's review, pass 1

One independent reader (Codex) read the task list and the design, and returned 10 findings. Verified grades: 3 major, 6
minor, 1 not supported. Nine were fixed. The source was right-sizing's branch at `ccbbeab67c`, for every look below.

- **Majors (F3, F5, F8):** a base merge after the approval asks again, so "a retry keeps the approval" needed that
  exception; `run-errand.md` resolves the merge method before its merge act, or an Errand on a branch with a merge queue
  never hears of the queue; and the scripted hosts answer the new reads from Task 1.6 on, or the end-to-end tests fail
  before anything updates them.
- **Not changed (F1):** a merge command's base merge comes ahead of an open review. Pass 2 raised it again.
- **Fix check round 1:** 4 findings, 1 major and 3 minor. The major was four more tests updated one task too late. Not
  changed (F2): a moved head together with a lock that cannot be put back, whose loss is one attempt.
- **Fix check round 2:** 3 minor. The count lagged in the same way as the tests, so Phase 1 now has a rule for every
  task: a change to a result also changes what states that result. The design's D5 says that a run restarted by lifting
  the lock does not stop a merge on a branch that names no required check, and why.

### The task list's review, pass 2

The same kind of reader, on the corrected list and design, returned 10 findings, nine reported as major. Verified grades:
2 major, 8 minor. Nine were fixed.

- **Majors (F1, F9):** an Errand's base merge that failed early printed a request to merge the Errand, which nobody had
  approved; and a failed wait named the check but not the other findings.
- **A rule instead of single repairs (F1, F6, F9):** a printed retry repeats the operation that failed, with its input
  and options. Pass 1 had fixed two such commands and missed these.
- **F6, turned around:** `arc review merge-method resolve` reads the branch's rules only with `--base`. A default would
  have changed what a delivery's printed command does.
- **Stated in the design (F2, F3, F4, F5):** a failure before the checkpoint is read, the order after the approval, and
  what a change in the middle of an attempt costs. F3 had been turned down in pass 1 because every review is closed by
  the approval. That is not always so: a base that moves can open one (`errand-review-comparison.e2e.test.ts`). The
  order stands, because the merged head is reviewed before the new ask.
- **Not changed (F7):** an explanation of a late hold can also name an optional run. It costs one line of text.
- **Fix check round 1:** 6 minor, all reported as major, all in what pass 2's fixes had written or left. All were fixed.
  What a failed lock means for an approval had now come up in three looks, so it was cut back to one rule: the next
  attempt decides, and only it counts.
- **Why it stopped:** Owner-accepted at its pass limit. Pass 2 confirmed major findings, so it did not converge. No
  independent reader has seen the last six edits. The list is compared with right-sizing's final code before the build.
- **Stored records:** `task-generation` numbers 1 (pass 1) and 2 (pass 2).

### Coupling to GitHub

- **The rule:** ADR-005 keeps shared code in host-neutral words, and ARC's host reads follow it as ports with one
  adapter under `hosts/github/` (`HostReviewPort`, `RequiredChecksPort`, `MergeMethodPolicyPort`). The earlier D1 put
  GitHub's state names in a module it called provider-neutral. D1 is now a port that answers in ARC's words. No behavior
  changed.
- **It fits another host.** GitLab's API documentation lists `detailed_merge_status` with `mergeable`, `checking`,
  `conflict`, `need_rebase`, `draft_status`, and one value each for approvals, discussions, pipelines and status checks
  (read 2026-12-23). There the verdict and most of its explanation come from one field.
- **Where ARC stands today:** GitHub is the only host with an adapter. Outside `hosts/github/` and the two process
  wrappers, five source files also run `gh` themselves, to find a change request, read its state or withdraw it:
  `withdraw-pr.ts`, `change-request-lifecycle.ts`, `promote-change-request.ts` (only on right-sizing's branch),
  `work-unit-pr-source.ts` and `handlers/lifecycle.ts`. This design touches none of those calls. They are captured as
  separate work (`84b0f8b1`).
- **The rule that a reconcile needs the base's history explained** is gone from `main` (#1596), so the specification no
  longer lists it as pending.

## The prerequisite, checked at `1d4c0cc257`

Read in source on right-sizing's branch before it took in `main` or had its last full review. No test was run. All six
items hold.

| Item                                                     | Where                                                  |
| -------------------------------------------------------- | ------------------------------------------------------ |
| the merge act answers `act-ready` or `closure-open`      | `resolveErrandActClosure`                              |
| a branch with no required check waits, then `unreported` | `observeRequiredChecks`, `evaluateReadyCheckpoint`     |
| both merge commands read closure live                    | `runErrandMerge`, `runIntegrationMerge`                |
| both observe again when the base moves during a refusal  | `reobserveErrandAfterBaseMove`, `runIntegrationMerge`  |
| the checkpoint plans before it reads closure             | `checkpointIntegration`, `checkpointSingleton`         |
| no base merge needs the base's history explained         | `composeCheckpointMovementPlan`, `manualBaseReconcile` |

### Checked again on `main` at `c8cdf18f03`

Right-sizing landed there as #1664. Since `ccbbeab67c`, the commit the task list was written against, none of the files
that hold the six items changed: `errand-act-closure.ts`, `checks-await.ts`, `checkpoint.ts`, `checkpoint-reconcile.ts`,
`merge.ts` and `errand-merge.ts`. All six still hold, and no decision moved. No test was run for this.

- **Folded:** entry `55fa45ba` (`v1:a19b75471d692942`) from this unit's inbound list, into Tasks 2.1, 3.3 and 5.3. The
  specification did not change.
- **What the tasks took from it:** `blockedStatusRead` and `carryReviewStatusRetry` beside the reducer in Task 2.1, the
  `review-closure-open` retry that `integrate-design-unit.md` already describes in Task 3.3, and the bytes left in that
  file and in `code-review.md`.
- **Tests that gained cases:** `integrate-base-movement.e2e.test.ts`, whose seed now records a skipped criteria read,
  and `singleton-review-closure.e2e.test.ts`. The tasks name both.

### A1: review before an Errand's base merge

Right-sizing's review ran its checkpoint with a review pending, and the branch gained a base merge. `677b35ec03` made
`reviewBeforeReconcile` report the open review first, and let through only what waits for the merge (`waitsForBase`).
This design moves an Errand's base merge ahead of its ask, so its merge act meets the same case. The specification left
the order to the workflow, and no criterion covered it.

### A2: the count of approvals asked again

- `integrationApprovalAskedAgain` reads the result's reason even where the result is not an invalidation, and
  `HEAD_MUST_CHANGE` holds `checks-failed`. D7 keeps the approval and gives that reason on a branch that names no
  required check.
- `reconcileMeasures` counts `head` for every base merge on an Errand. That was right while each one followed an
  approval.
- **For the build:** a method that is now forbidden reads as unknown in the count today, since `methodChanges` compares
  only a validated method.

### A3: what ends an approval, and a lock left off

An inbound entry from a read of the merge path found three gaps. Each was checked again in the source at `c347b88f4a`.

- **An ended approval can come back.** A checkpoint is written once and never marked
  (`IntegrationCheckpointCompositionRecord`), and each merge compares it again. A record's version comes from its
  content (`refRecordVersion`), so taking an edit back restores the version too. The design now says so and keeps it.
  When everything the approval covers matches, what lands is what was approved. Marking the approval as ended was set
  aside: an Errand's request has no stored record to mark, so it would need new storage.
- **The lock can stay off without a word.** `restoreIntegrationMergeLock` calls `refreshTarget` before it builds the lock
  request, so a failure there gives `operation-failed`. No test makes that read fail. `withReheldTarget` makes no such
  read on an Errand. The entry also said that the tests for putting the lock back start with it on. That holds for some:
  three start with it off, and those that reach the merge call lift it first.
- **A changed meta reads as a moved head,** and counts no approval asked again, because `headMismatchChanges` compares
  only the head and the target. `lifecycle-moved` and `settlement-invalidated` count none either.
- **The workflow's branches.** Right-sizing's `integrate-design-unit.md` already says what to do on `blocked / stop`. It
  has none for the retries that D7 adds.

### For the task list

- `ErrandBaseReconcileInputSchema` is strict in all three of its forms, so the fact that no approval was given yet needs
  an optional member there. The checkout's record of an unfinished conflict keeps the same input, so it carries the
  member too. The `autonomy-levels` unit plans to add one of its own, for the generation of a grant, and reads the merge
  act's result: it relies on the printed command, and has to stop on `reconcile-regenerable` as on a conflict.
- That unit also renames `DEV-RULES.ARC.md` § Review-Increment Invariant and rewrites its first paragraph. Whichever
  lands second keeps the other's text.
- `reconcile-regenerable` now has a command that runs: on an Errand it is the by-hand merge, and the checkpoint reports
  it as a conflict. Only a delivery's result still prints `--regenerate-roadmap`.

---
