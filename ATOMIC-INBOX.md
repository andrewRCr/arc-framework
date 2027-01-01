# Project Inbox

> _Errand-shaped work worth doing: ready to pick up, or waiting on something it names. Each entry carries a `_Kind:_`
> (`Fix`, `Improve`, `Find out` or `Decide`), an `_Area:_` from `inbox.areas` in `.arc/system/arc-config.yml`, and a
> `_Waits on:_` line only while it waits. The first paragraph after those lines is one sentence, which says what goes
> wrong and for whom. `arc inbox project` shows the whole list._

## Inbox

### `[ ]` **Adopt TypeScript 7 and remove the TS6 deprecation bridge when the ecosystem is ready**

- _Created:_ `2026-09-07`
- _Id:_ `eddaafd0`
- _Kind:_ `Improve`
- _Area:_ `Checks and hooks`
- _Waits on:_ TypeScript 7 support in the lint and build tools

Developers can use the faster TypeScript 7 for type checks, but the required lint and declaration build still depend on
TypeScript 6.

- _Awaiting:_ all of: a stable TypeScript 7.1-era programmatic API; typescript-eslint TypeScript 7 support or an
  explicit lint-stack replacement; tsup declaration emit against TypeScript 7; and the decision to adopt.
- _Why it waits:_ retained at the 2026-09-07 housekeep drain; keep actionable until every adoption trigger is met.

- _Observation:_ TypeScript 7.0 is substantially faster but does not yet support the two zero-tolerance gates that
  embed the programmatic API: typescript-eslint's type-aware lint and tsup declaration emit. The TS6 dependency update
  also added `ignoreDeprecations: "6.0"` because the declaration-build path injects or depends on deprecated
  `baseUrl`; that bridge will not carry into TypeScript 7.

- _Approach:_ when the ecosystem triggers are met, upgrade or replace the declaration-build path, adopt TypeScript 7,
  remove `ignoreDeprecations: "6.0"`, and verify the documented quality-gate configuration. Avoid a dual-compiler
  stack unless typecheck cost becomes material before then.

- _Interim:_ type-check cost became material: `test-typecheck-heap` (spec committed 2026-11-06) runs `typecheck` and
  `typecheck:test` on TypeScript 7 beside TypeScript 6. This item keeps typed linting, the declaration build and the
  `ignoreDeprecations` bridge.

- _Came from:_ evacuated `ATOMIC-INBOX`, housekeep drain (2026-07-20); consolidates the TS7 adoption and TS6 bridge
  removal entries.

### `[ ]` **Move ARC's remaining GitHub merges onto the async merge API**

- _Created:_ `2026-10-01`
- _Id:_ `74d22f81`
- _Kind:_ `Improve`
- _Area:_ `Design-unit lifecycle`
- _Waits on:_ delivery work resuming (delivery-rebuild-continuity)

People running direct merges may get an ambiguous result when ARC tries to infer the outcome by rereading the pull
request.

- _Why it waits:_ not a pull-forward candidate — no synchronous merge has been observed to time out, and it taxes no
  program landing. Revisit when the delivery machinery resumes after the cutover; the storage seam half is met
  (2026-11-16 drain).

- _Observation:_ GitHub's async merge API went generally available on 2026-10-01 and is now GitHub's recommended
  programmatic merge path over the synchronous REST endpoint and GraphQL mutations; no deprecation date is stated.
  ARC already uses it for native stacked delivery (`submitNativeMerge` / `observeNativeMerge` in
  `scripts/delivery/hosts/github.ts`). Two paths still merge synchronously: `mergePinned` in
  `scripts/integration/merge-composition.ts` (REST `PUT …/merge` with `sha`), behind both `arc integrate merge` and
  `arc errand merge`; and the delivery host's per-member `mergeRequest` (`gh pr merge --match-head-commit`).

- _Approach:_ move both onto `PUT …/merge-async` with `sha` pinned and `merge_action: direct_merge`, observing the
  result by its returned UUID (retained 24 hours) rather than inferring an ambiguous outcome from a PR re-read. The
  `sha` pin cancels the merge if the head moves, preserving the exact-head guarantee the synchronous 409 gives today.
  Never send `bypass_rules` — bypassing rules is the Owner's merge decision. Fold in the existing async path's gap:
  HTTP 400 ("not ready to be merged", e.g. a closed PR) falls through to a retryable `unavailable` and should be its
  own non-retryable refusal.

- _Boundary:_ direct merges only. Merge-queue landing is its own `§ Work Unit` capture, "Land through a configured
  merge queue".

- _Observation (infra smell):_ the merge seam is load-bearing integration machinery — expect the reviewed lane, and
  check at drain whether the pending-result handling inside `arc errand merge` hides a design fork.

- _Captured during:_ review of GitHub's async merge API announcement, 2026-10-01.

### `[ ]` **Let an Owner's additional-pass authorization reopen a converged delivery member**

- _Created:_ `2026-10-03`
- _Id:_ `c5e5f26a`
- _Kind:_ `Fix`
- _Area:_ `Review`
- _Waits on:_ delivery work resuming (delivery-rebuild-continuity)

When another delivery member still needs review, the Owner cannot reopen a settled member for an extra pass even after
authorizing it.

- _Why it waits:_ Delivery remains paused; adopt this with the delivery rebuild rather than pull a delivery-only repair
  ahead of the seam.

- _Partly met (2026-11-16 drain):_ on the native store, `3048f617a6` (2026-10-20) reopens the queried converged member
  when no member is outstanding (`native-delivery-status-grants.ts`; `review-status-native-defaults.test.ts`). What
  remains is the named member while another member is outstanding.

- _Observation:_ `integrate-work-unit` routes an explicit Owner decision for another named pass through
  `arc review status --additional-pass` on the same status scope, but delivery-member status composition applies the
  authorization only to the first _outstanding_ member (`status-composition.ts`, the `firstOutstandingIndex` block
  around `resolveEvidenceBoundHostedReservationPolicy`). A converged member is already discharged, so the
  authorization never reaches it and status stays `settled / continue-reconcile`. Verified in the fan-out lifecycle
  harness: after a member's pass converged, status with an exact pass-2 authorization still reported the member
  discharged.

- _Observation (why it matters now):_ `review-driver-convergence` made an approved `defer` or `reject` of a confirmed
  major converge, so many more delivery members discharge after one pass — and an Owner who wants another look has
  no working route. It also left three fan-out lifecycle scenarios (source rotation, final-member terminus, five-pass
  member) driving same-head passes through a performed fix at an unchanged head, a state production never reaches;
  once this lands they can be re-expressed as Owner-authorized passes.

- _Approach:_ let an additional-pass authorization select the member it names (its target and preceding producer
  identify one exactly) even when that member is discharged, and reopen only that member; keep every other member's
  discharge untouched.

- _Observation (infra smell):_ delivery review-gate status composition — expect the reviewed lane, and check the
  `state-storage` pull-forward filter (it should add no stored record).

- _Captured during:_ Errand `review-driver-convergence`, 2026-10-01.

### `[ ]` **Check which Git content reads lose trailing whitespace to the executor's default trim**

- _Created:_ `2026-10-24`
- _Id:_ `fb2305a8`
- _Kind:_ `Find out`
- _Area:_ `Storage and sync`

Developers can’t yet tell which remaining Git reads strip trailing whitespace from files that ARC writes back or
compares byte for byte.

- _Earlier hold:_ waits for `cutover-flip` and its deletion passes. Every reader named below is removed or rewritten
  there (notes retirement, the ROADMAP and lifecycle-hook register rows, the archive index), so re-scope to the reads
  that survive it.

- _Observation:_ `createExecaGitExec` returns `stdout.trimEnd()` unless a call passes `preserveOutput: true`, which
  stripped every three-way merged file's final newline until `gitMergeFile` passed it. About ten other `git show` /
  `git cat-file -p` reads run without it; most parse JSON, where trimming is harmless, but some return content that may
  be written back or compared byte for byte, such as `lib/user-sync/notes-ref.ts:460`,
  `lib/status/roadmap-conflict-auto-remedy.ts:360`, `lib/work-unit/completed-index.ts:238,322`, and
  `lib/status/roadmap-regeneration-assert.ts:188`.

- _Approach:_ classify each read by what consumes its output; pass `preserveOutput: true` where the bytes matter, and
  skip readers the storage cutover deletes. Consider whether file-content reads should preserve output by default.

- _Captured during:_ the merge final-newline Errand, 2026-10-23.

### `[ ]` **Profile verified-fix response CPU time on large Candidates**

- _Created:_ `2026-10-28`
- _Id:_ `7a115f64`
- _Kind:_ `Find out`
- _Area:_ `Review`

Sessions recording verified fixes on large review records have waited minutes to resume review, and which operation
accounts for the delay is still unknown.

- _Earlier hold:_ until `cutover-flip` lands. Its reader migration retires the Git-history part of this cost and leaves
  the generic prefix revalidation, so profiling before it would measure code about to change.

- _Observation:_ On 2026-10-27, `npx arc review respond -` performing the approved storage fix response took
  96.4 seconds locally after the full gate passed. A process sample showed 89 CPU seconds over 88 elapsed seconds
  (roughly one WSL core). The resulting Candidate record was 6.3 MiB; its contribution to the cost is unproven.

- _Scope:_ Profile this transition at a comparable Candidate size and history depth; identify the dominant parse,
  validation, copying or graph work before proposing optimization. Route any design change separately.

- _Evidence:_ Source head `bf23c43a561df34c91723dbd397863f4491409e2`; successful response, on this machine, at
  `~/dev/agents/arc-framework/runs/shared/storage-ref-backend/verification/prepublication/standard-pass-6/respond-verified-fix-result.json`.
  File birth/last-write timestamps span 15:15:43.544–15:17:19.941 UTC. Result: `candidate-advanced / continue-review`.

- _Second observation:_ during the storage fix checks, native response, lane-read and prepublication calls
  repeatedly took approximately minutes with an 8.5 MiB Candidate record, while schema calls and private carrier
  checks were quick. A read-only scout found cumulative transition-prefix schema validation and a full pinned Git
  subject collection for every prefix in `respond-composition.ts:556-563,740-751`, plus repeated Candidate parsing
  in lane/currentness readers and supersession-history scans. These are proven repeated operations, not a
  measured cause of the delay. The next approved storage repair again took minutes for native response and
  re-entry; its Candidate commit `400e4bd3d8cc737c4a5fdb91f2224b25bcc1c7bc` holds a 9.2 MiB record.

- _Approach:_ measure schema/digest work, prefix projections, blob reads/hashes and ancestry scans independently
  on a representative large Candidate. Evaluate per-invocation reuse with explicit record-version and endpoint
  keys; preserve every currentness/authority check. Separate Git-history costs the storage reader migration
  retires from generic prefix revalidation that remains. No supported public reuse flag was found.

- _Files:_ review runtime response/lane/prepublication composition; `candidate-attestation.ts`,
  `git-candidate-effective-target.ts`, `git-candidate-subject.ts` and `candidate-record-store.ts`. Exact source
  loci are in `standard-pass-7-fix-check-4/review-command-cost-source-scout.json` under `storage-ref-backend`'s
  private verification directory.

- _Captured during:_ storage-ref-backend deferred fix checks, at the Owner's performance question. Merged at
  the 2026-10-28 housekeep drain with the `§ Work Unit` capture "Measure and bound repeated Candidate validation
  and subject collection in native review" (storage-ref-backend unattended fix checks, 2026-10-27).

- _Third observation — 2026-11-16:_ `projection-worktrees`' Candidate record reached about 1.3 MiB over three standard
  passes and the prepublication applicability resolutions. Every transition carries the full subject listing (each
  reviewable path with its digest), and an applicability transition carries both its prior and current target's, so
  the record grows by whole subjects. Each commit staging it drew the pre-commit gate's large-file warning. The commit
  warning ends with the flip; the per-transition growth does not.

### `[ ]` **Route the unit tier's two shards through the runner pool**

- _Created:_ `2026-12-22`
- _Id:_ `f9abee2a`
- _Kind:_ `Improve`
- _Area:_ `Tests and CI`

People running the unit tests through the runner pool wait much longer when the fast runner is busy because the whole
suite goes to a slower runner.

- _Earlier hold:_ held until a second runner that can take a shard of about 8 GB joins `test:unit`'s route (today
  m4-mini and intel-mbp only), such as the Linux host planned for about 11-24 (Owner, 2026-11-10). The runner registry
  class this adds needs the Owner's approval when it runs.

- _Result (2026-11-10, Errand abandoned on the Owner's direction):_ with `routed: true` and today's registry, a shard's
  gate run peaked at 7.0–8.1 GB in use on m4-mini (14–16 of its 20 tokens; whole tier 8.7–9.9 GB solo), so two shards
  never share it and a shard class would not change placement. Both shards on m4-mini took 73 s of execution with one
  setup, against 62–65 s for the whole tier; with m4-mini busy, one shard went to intel-mbp (169 s for half the tier,
  242 s wall, on a first-run estimate of 93 s). arc-offload runs `027124f8f7154a2697fe2fbaa162a614` and
  `585db10add9c4fa79ca6c25ccc70f505`; logs in `~/dev/agents/arc-framework/runs/shared/runner-capacity-eval/unit-shard-routing/`.

- _Observation:_ `test:unit` declares `shards: count: 2` without `routed: true` (`.arc/system/arc-checks.yml`), so only
  CI splits it and the pool runs all 1,671 files as one job, which peaks at 8.3–10.8 GB in use on m4-mini (charged
  9,700 MB there, 19 tokens), so nothing heavy runs beside it and it spills to intel-mbp, about 4× slower (61 min a
  day of the 99 in the runner-capacity baseline). Measured warm on m4-mini at 5 workers: shard 1/2 ran 834 files in
  34.3 s at 5.7 GB in use, shard 2/2 ran 837 in 24.3 s at 5.0 GB. Integration, store and the integration content tier
  already route theirs; shards placed on one runner share one setup (`arc_groups.py` in arc-offload).

- _Approach:_ set `routed: true` on `test:unit`'s shards, as `4bffd5daa7` did for the content tier. On the registry
  side (the Owner's), add a class `["test:unit", "--shard=*"]` ahead of the `["test:unit"]` one, charged from measured
  peaks, or each shard is charged as the whole tier and gains nothing in admission. Measure a shard's cold gate peak
  first: gate runs came in about 2 GB above warm direct runs at the same worker count. Then compare spill and the
  push gate's wall time before and after. Results so far:
  `~/dev/agents/arc-framework/runs/shared/runner-capacity-eval/NOTES.md`, 11-05 log.

- _Captured during:_ unit-test optimization investigation for the runner-capacity evaluation, 2026-11-05.

### `[ ]` **Run CI on stacked member pull requests in this repository when delivery resumes**

- _Created:_ `2026-11-10`
- _Id:_ `cb29dc56`
- _Kind:_ `Improve`
- _Area:_ `Tests and CI`
- _Waits on:_ delivery work resuming (delivery-rebuild-continuity)

Reviewers of stacked pull requests have no automatic CI run to show whether a member based on another member’s branch
passed its required checks.

- _Why it waits:_ delivery is paused until the cutover, so no stacked member pull request exists to check. Release it
  when `delivery-rebuild-continuity` resumes. That design makes per-member checks the project's CI policy rather than
  ARC's (`spec-delivery-rebuild-continuity.md` Non-Goals and § D6), so this is this repository's CI change.

- _Observation:_ `.github/workflows/ci.yml` runs on `push` to `main`, on `pull_request` with `branches: [main]`, and by
  `workflow_dispatch`, so a stacked member whose base is another member branch gets no automatic run; `ci-ok` is the
  single required check. A stack can then settle review member by member with no proof that each exact member head
  received its required jobs.

- _Approach:_ run the required jobs for every exact member head, composed with the stack's landing order; keep `ci-ok`
  as the fail-safe aggregate gate, and avoid replaying heavy jobs when the same exact head is already qualified. A
  read-only exact-head readiness projection was extracted earlier as an Errand.

- _Captured during:_ `delivery-native-stack-composition` dogfooding, 2026-09-07. Re-homed 2026-10-01 from the retired
  `ci-defer-heavy-reconciliation` stub, and made this repository's Errand at the 2026-11-10 housekeep drain.

### `[ ]` **Say when `arc check increment`'s staged checks miss unstaged edits**

- _Created:_ `2026-11-16`
- _Id:_ `14b4df78`
- _Kind:_ `Fix`
- _Area:_ `Checks and hooks`

When a session runs `arc check increment` with unstaged Markdown edits, it can report passing checks without having
checked those edits.

- _Earlier hold:_ waits for `cutover-flip` to land; after it, selection checks read projected drafts, so re-scope this
  to unstaged tracked Markdown under `arc check increment` (2026-11-16 drain).

- _Observation:_ `arc check increment` runs its commit checks when the worktree has a changed path, but
  `lint:md:staged`, `lint:md:underwrap` and `lint:arc:links` certify the index. With a Markdown file modified and not
  staged, the index holds the committed bytes, so those checks pass over content the edit does not contain, while the
  selection feedback checks (`lint:md:selection` and its siblings) report "no files to check". Reproduced 2026-11-10:
  a draft carrying an unstaged 206-character line reported `Checks: 4 passed, 16 not selected`; with nothing changed
  the same command reports `20 not selected`. `lint:md`'s fail-closed guard covers only a staged path that still
  differs in the worktree. `draft-design.md` asks for `arc check increment` before readiness approval without saying
  to stage the draft, so its reported pass can cover none of the draft's edits. Observed behavior, not yet traced in
  source.

- _Recurred:_ 2026-11-19, at generate-tasks' Finalize in `cutover-tracked-state-removal`: with the task list, spec,
  notes, and meta unstaged, the command reported `Checks: 4 passed, 16 not selected` again and was reported to the
  Owner as a result over those files. Staged, the same count covered them, and the commit gate reused 3 of the 4.
  `generate-tasks.md`'s Finalize step ("run `arc check increment` and report its result at the pre-save approval")
  doesn't say to stage the files either. The human report lists only checks with something to say and counts passes
  (`renderDeclaredChecks`, `handlers/check/run-output.ts`), so it never shows which checks passed or over what.

- _Approach:_ where a path a commit check would select is modified but unstaged, report that check as not covering
  it, naming the paths, rather than passed, or fail closed as `lint:md` does for a staged path; and have
  `draft-design.md`'s and `generate-tasks.md`'s increment steps stage the planning files first. Neighbor:
  `check-gate-semantics` (which checks increment feedback runs).

- _Captured during:_ `cutover-tracked-state-removal` draft-design close, 2026-11-10 (Owner-approved friction capture).

- _Folded in:_ `9e60bcbd`, "Have `arc check increment` select the Markdown checks for changed Markdown":
    - _Observation:_ in Errand `recover-audit-page`, with four changed Markdown files (a workflow and a skill, shipped
      and laid), `arc check increment` printed `lint:md:selection`, `lint:md:underwrap:selection` and
      `lint:arc:links:selection` as `not selected [feedback] (no files to check)`, both while the files were unstaged
      and after `git add -A`. The Markdown checks first ran at the commit gate (`arc check gate commit`,
      `lint:md:staged`), so the increment feedback the rules ask for at each boundary said nothing about Markdown, and
      a session reading "Checks: 11 passed" could take Markdown as covered.
    - _Approach:_ select the Markdown checks at the increment from the changed Markdown in the worktree (as
      `lint:md:underwrap --worktree` already can), or name in the result why none was selected and which gate will run
      them.
    - _Captured during:_ `guidance.ARC`, Errand `recover-audit-page` (`1bdc7bf3`); Owner approved the capture, 10:37 am
      CT 2026-12-08.

### `[ ]` **Pull and retry once on `state-unresolvable` in `arc reopen` and the other lifecycle verbs after the flip**

- _Created:_ `2026-11-16`
- _Id:_ `0abec068`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

People trying to reopen a work unit get a refusal when its stored history can’t be resolved, leaving them to pull the
records and retry.

- _Earlier hold:_ waits for `cutover-flip` to land, as its approach says (2026-11-16 drain).

- _Observation:_ `spec-storage-ref-backend.md` has a verb meeting `state-unresolvable` pull the named records and retry
  once, naming reopen, restate, recovery, completed-item writes, and `history` readers. `arc rename`, `arc cohort
  remove`, restate, recovery, and the review-gate and save paths retry (`retryEndedItemHistory`,
  `lib/store/history-retry.ts`; `readStateHistory`), but `arc reopen` (`handlers/lifecycle.ts`) and the other lifecycle
  verbs take their store from `openDefaultStore` (`handlers/lifecycle-shared.ts`) without the wrapper, so from the flip
  they refuse with the remedy rather than pulling.

- _Approach:_ wrap the lifecycle verbs' default store in the retry once the flip has landed.

- _Captured during:_ `cutover-flip`'s create-spec planning pass: recoverable, so it does not ride the flip.

### `[ ]` **Say how a later adversarial pass's account states the applied fixes, so its grounding stays independent**

- _Created:_ `2026-11-16`
- _Id:_ `318413b9`
- _Kind:_ `Fix`
- _Area:_ `Review`

From the second adversarial pass on, sessions get no guidance on how to describe fixes, and wording that claims a fix is
complete can cost the reviewer’s independent status.

- _Earlier hold:_ waits for `cutover-flip` to land: its diff edits `adversarial-review.md` (2026-11-16 drain).

- _Observation:_ from pass two on, `adversarial-review`'s `prior-findings` input must carry the prior findings and the
  applied fixes, but nothing says how to word the fixes. `source-grounding`'s runner rule labels a caller input that
  carries author conclusions or self-verification claims `separation-failure`. In projection-worktrees' A7 amendment
  review, pass 2's account described each fix as "Fixed: …", a closure claim, and the reviewer labeled its grounding
  slice `separation-failure`; the fix-check accounts, which listed approved actions and changes by locus, ran
  `independent`.

- _Approach:_ in `adversarial-review` § `prior-findings` (and the pass-two shape of its prompt template), state the
  applied fixes as what changed and where, with no claim that they resolve the finding or were verified.

- _Captured during:_ projection-worktrees Task 3.1, A7 amendment review pass 2 disposition, 2026-11-13 (approved
  capture).

### `[ ]` **Make code-review's ceiling-override re-entry match the lane judgment it is checked against**

- _Created:_ `2026-11-16`
- _Id:_ `97c47cb1`
- _Kind:_ `Fix`
- _Area:_ `Review`

After the Owner approves an extra review pass, the session’s retry is rejected if it resubmits the details exactly as
the instructions say.

- _Earlier hold:_ waits for `cutover-flip` to land: its diff edits `code-review.md` (2026-11-16 drain).

- _Observation:_ `code-review.md` § Ceiling override (`:216-217`) says to re-enter the caller's target or lane "with
  the returned consequence serialized unchanged". `ReviewCeilingJudgmentSchema`
  (`scripts/review-gate/policy/review-ceiling-override.ts`) is a strict object of `exhaustedPassCount` and `nextPass`,
  with an optional `decisionKey` or `conditionalPassAuthorizationId`; the target and lane come from the caller's
  composition. The unchanged consequence is refused as `lanes.standard.ceilingOverride`, so the caller projects it by
  hand.

- _Approach:_ have the consequence carry the exact `ceilingOverride` value to re-enter with, or have the prose name the
  projection; test the documented re-entry end to end.

- _Captured during:_ `projection-worktrees` standard review, re-entering after the Owner's ceiling override
  (2026-11-14).

### `[ ]` **Find why one check runs several times on identical content, and stop the needless reruns**

- _Created:_ `2026-11-16`
- _Id:_ `e4c04669`
- _Kind:_ `Improve`
- _Area:_ `Checks and hooks`

Sessions following the work-unit instructions rerun the full merge checks after a fix that requires full checks, even
when the same checks just passed on identical files.

- _Earlier hold:_ waits for `cutover-flip` to land; what remains is the `prepare-work-unit.md` reconciliation
  `WORKING-MEMORY` names (2026-11-16 drain).

- _Observation:_ in `projection-worktrees`' checkout from verification to integration (2026-11-12 10 pm to 11-16
  11 am CT), arc-offload recorded 993 check runs, and 151 repeated one command on an identical tree (keyed by each
  run's plan tree hash or snapshot): `test:arc-contracts` 47 (37 min), `typecheck:test` 40 (62 min), `typecheck` 40
  (27 min), `test:changed` 10 (21 min), `test:unit` 7 (41 min), `lint:ts` 7 (19 min), about 3.5 hours of run time,
  one tree checked up to five times. The two clusters (40–47 and 7–10) suggest two triggers. One is likely by design:
  `prepare-work-unit.md` has a fix approved at `full` scope run `arc check gate merge --force` before its verified-fix
  replay, and convergence verification repeats it, so a forced gate re-runs what the commit and push gates just passed
  on the same tree; the store reach check (about 10 minutes) ran 17 times, after nearly every fix commit. The run
  records name no requesting gate or verb, so the triggers are not established.

- _Approach:_ diagnose first: record the requesting gate or verb on each run, or read it from the session logs, and
  attribute the repeats. Where a forced gate repeats a pass on identical content inside one flow, propose to the Owner
  whether it may reuse that pass, since `--force` protects what the gate attests; a change to reuse semantics belongs to
  `check-gate-semantics`. Reconcile two texts on `main` while there: #1350 (merged 2026-11-16) has `code-review.md` run
  the commit and push gates between fix rounds, while `prepare-work-unit.md` still has a `full` fix run `arc check gate
  merge --force`. Prior art: content-addressed task caches (Bazel, Nx, Turborepo) skip a task whose inputs hash to an
  earlier pass. `cutover-flip` rewrites the lines just after that rule (`prepare-work-unit.md`, its hunk at line 158),
  so an edit there lands after the flip or is agreed with its session first. Neighbors: the held "Stop convergence
  verification re-running a forced merge gate after a records-only change", and `handoff-optimization`'s sync push gate.

- _Diagnosis (`primary.ARC`, 2026-11-16):_ matching each run's start to the session command that was running
  (both `projection-worktrees` transcripts and their subagents; 94% of runs matched) splits the 152 repeats of the six
  commands into two triggers:
    - 38 (83 min of run time) are the forced merge gate (`arc check gate merge --force`, 13 invocations, 293
      run-minutes with the store suites) re-running what the commit or push gate had just passed on the same tree.
    - 114 are gates that should have reused a pass and could not: the commit gate after `arc check increment` (25),
      the push gate after the commit gate (28), and other gate-to-gate repeats. Routed checks never reuse: arc-offload's
      adapter reports `runtime: {kind: "unknown"}` ("Provider toolchain and dependency identity is not qualified for
      reusable evidence", `arc_adapter.py`, `arc_groups.py`), so ARC forms no key (`composePreparedCheckKey`) and
      writes no pass record. No routed check has written one in any checkout since 2026-10-26; two `typecheck` runs on
      one tree and runner reproduced the miss on 2026-11-16.

- _Decided (Owner, 2026-11-16):_ #1350's rule governs review-fix rounds, including `cutover-flip`'s: commit and push
  gates plus each fix's tests between rounds, the one forced merge gate at convergence, hosted CI once. The
  `prepare-work-unit.md` text (its per-fix forced merge gate) is reconciled after `cutover-flip` lands, as its own
  change on `main` (its session asked; the flip rewrites the neighboring hunks). That reconciliation is what remains of
  this entry; the routed-reuse fix has its own capture, "Qualify arc-offload's runner runtime so routed checks reuse
  passes".

- _Evidence:_ the checkout's run records and plan journals, saved before arc-offload's history rolls them off, in
  `~/dev/agents/arc-framework/runs/inbox/pwt-postimpl-checks-2026-11-16/`; its README summarizes.

- _Captured during:_ `project-manager.ARC`'s review of `projection-worktrees`' post-implementation time, at the
  Owner's request, 2026-11-16.

- _Folded in:_ `11ed8ac0`, "Stop convergence verification re-running a forced merge gate after a records-only change":
    - _Awaiting:_ `cutover-flip`'s landing; then confirm a Candidate or boundary record change no longer moves the head
      before convergence verification, and remove this unrun if so.
    - _Observation:_ `cohort-identity-verbs` (2026-11-08): a review fix (`b8977c4c64`) passed `arc check gate merge
      --force` on its staged tree (20 checks, the store suites in full, about 10 minutes). Two ARC-managed record
      changes followed and nothing else: the Candidate applicability selection (committed as `175f36bf7f`) and the
      boundary record staged by pre-publication re-entry, each one line in
      `.arc/system/.internal/candidates/cohort-identity-verbs{,.boundary}.json`. Pre-publication then returned
      `run-convergence-verification` with `requiredScope: full`, a second forced merge gate over content no check reads
      differently. `prepare-work-unit`'s `full` scope maps to the forced gate, and its rule against an intervening
      commit ties attestation to the exact head; nothing asks whether the commits since the last forced run touched any
      check's inputs, though the applicability resolver already classifies that delta as a bounded residual with its
      paths.
    - _Approach:_ if the flip leaves any of it: let convergence verification accept a forced merge-gate result whose
      only later changes are managed Candidate or boundary records; or, broader, have `arc check` treat those records
      as outside every check's inputs, so an unforced gate reuses results and the workflow drops `--force` there, which
      needs a check that no declared check reads them.
    - _Evidence:_ `~/dev/agents/arc-framework/runs/verification-falsification-contract/standard-1/standard-9/`
      (`adhoc-fixcheck/merge-gate.log`, `convergence/merge-gate.log`), `cohort-identity-verbs`' review ledger, kept
      outside the repository; `git diff --stat b8977c4c64 175f36bf7f`.
    - _Captured during:_ `project-manager.ARC`, from `integration.CIV`'s report at the Owner's direction, 2026-11-08
      (Owner-requested capture; held by this PM's reading of the register).
    - _Follow-up:_ (Owner, 2026-11-08) rather than an interim fix, run this after the flip as a diagnosis-only audit of
      every re-run redundancy that survives it, not only this one. Look at: each workflow step that forces a gate
      (`--force`) where result reuse would otherwise apply; each rule tying attestation to an exact head that a change
      no check reads can move; hosted CI restarts on such changes; ARC-written commits that still land on a branch
      after the flip; and base merges whose incoming changes reach none of the work unit's checks. Measure each on the
      first post-flip landings, keep the ones that buy real assurance, and route fixes for the rest as Errands or
      captures.
    - _Follow-up:_ (2026-11-08, from `integration.CIV` at the Owner's request, weighed by this PM) a second instance
      for the audit: hosted CI runs twice over identical code at publication. The dispatched run at the verified head
      attests verification (`DEV-RULES.PROJECT` § Hosted CI before verification attests; for `cohort-identity-verbs`,
      run 42546456114 at `175f36bf7f`), then opening the pull request starts `ci.yml`'s `pull_request` run at the
      lifecycle-only publish commit, which merge waits on and each later record commit restarts. PM reading: the first
      run is principled and stays. Under the Owner's 11-07 direction it is also the one hosted run at convergence, and
      it catches a CI-only failure while the unit is private, where a fix after publication costs Candidate-record
      churn and re-asks (the landing-bridge entry in `WORKING-MEMORY`). The redundancy is the pull request's repeat.
      Before the flip it is accepted, since few landings remain and reuse would need a tree comparison that ignores
      lifecycle paths, thrown away at the flip. After the flip, records leave the branch, so the publish commit may
      stop moving the code head and one run could serve both. Settle then: whether `arc publish` still commits; whether
      a dispatched run's checks on the pull request's head SHA satisfy the required `ci-ok` check, or `ci.yml` should
      skip a `pull_request` run whose tree already passed; and coverage parity, since the attesting dispatch omits the
      Windows/macOS pair by default (`run_portability_pair`) while the pull request's run adds it, so the single run
      would carry the pair. Neighbor: `review-orchestration-right-sizing`'s entry "Let identical-tree host CI evidence
      discharge the local post-reconcile check".

### `[ ]` **Make the worktree-mutator unit fixtures portable on Windows**

- _Created:_ `2026-12-02`
- _Id:_ `ac80d838`
- _Kind:_ `Fix`
- _Area:_ `Tests and CI`

People running the worktree tests on Windows see failures from Unix-style path expectations and a simulated refusal that
never fires.

- _Observation:_ `__tests__/unit/work-unit/mutators/reconcile-work-unit-worktree.test.ts` fails nine cases on
  unchanged `main` at `e19c713be1` on `desktop-windows`: seven rename-path expectations use POSIX spelling,
  a relative-symlink assertion expects forward slashes, and a mocked identity-global teardown refusal does not
  fire. The containment fix corrects the native-path expectation of the rename-deferral case it extends, leaving
  eight pre-existing failures. All its new `..copy` cases pass.

- _Approach:_ make the six remaining rename expectations and symlink comparison use native path semantics, and
  trace why the teardown refusal mock misses on Windows before correcting its fixture. Preserve the behavior
  assertions; confirm the complete file passes on Windows and Linux.

- _Evidence:_ `~/dev/agents/arc-framework/runs/inbox/windows-worktree-mutator-fixtures/evidence.json`. Unchanged-main
  run `c316765eecd143249f37c2cfe3151213`: 33 passed, 9 failed. Final containment-change run
  `122f44e9922042d38d50e19a7b07a3fe`: 80 passed, 8 failed across five files.

- _Decided:_ defer the broader Windows fixture repairs and continue the containment fix (Owner, 2026-11-16).

- _Captured during:_ `local-path-dotdot-child`, queue item 2, 2026-11-16.

### `[ ]` **Make the store's reference model refuse a write naming a UID no owner holds**

- _Created:_ `2026-12-02`
- _Id:_ `c4a72f38`
- _Kind:_ `Fix`
- _Area:_ `Tests and CI`

Developers can get passing store tests for a write that names an unknown owner even though the real store rejects that
write unless the same batch creates the owner.

- _Observation:_ `canonicalReference` (`__tests__/helpers/store/model.ts`) returns any reference that names a UID
  unchanged, so `LifecycleReferenceBackend` and `createReferenceFixture` admit a write naming a UID no owner holds. The
  ref backend's `resolveOwner` (`lib/store/ref/write-resolution.ts`) refuses one `not-found` unless the same batch puts
  that owner's `work-item/record` with no expected version, which it then records as a birth (`cutover-flip` A18).
  Model-backed tests therefore pass a caller-chosen UID the real store refuses: every full-protection `arc errand open`
  of a new Errand refused on the ref store while the model-backed Errand tests stayed green, until `cutover-flip` Task
  3.R5.

- _Approach:_ refuse that write in the model as the store does, admitting the planned-record case and listing it among
  the batch's allocated owners so creation receipts agree; run the model-backed suites to find any test leaning on the
  looser rule.

- _Files:_ `__tests__/helpers/store/model.ts`, `__tests__/helpers/store/write.ts`.

- _Captured during:_ `cutover-flip` Task 3.4.a.4 (its must-stop became Task 3.R5).

### `[ ]` **Settle the hosted macOS absolute start budget inherited from the worktree projection**

- _Created:_ `2026-12-02`
- _Id:_ `bf8ed2e5`
- _Kind:_ `Decide`
- _Area:_ `Tests and CI`

When the projection starts on hosted macOS, Git startup can push it over the 45 ms limit, leaving CI maintainers without
an agreed threshold for those runners.

- _Observation:_ `projection-team-scale`'s review fix check 7 measured the projection start on hosted macOS at
  62.591 ms with 800 files and 45.132 ms with 60,320 files against the 45 ms limit `projection-worktrees` set (its
  § 15.3), and a same-head rerun measured 60.996 and 53.979 ms (job 135984973134), on 3-core VMs under load averages of
  17 to 31. A matched run on one hosted runner (job 135670676836) measured the code before `projection-team-scale` at
  51.291 and 50.490 ms, so the miss predates that change. The work beneath Git measured 20 to 26 ms, each Git call 25
  to 34 ms against 3.4 ms on the Linux reference (15.184 ms, passing); native macOS measured about 20 ms.

- _Approach:_ decide what the hosted macOS start limit should be, given that Git process cost on the hosted VM, rather
  than the code, sets most of it: a limit relative to a measured Git-call baseline, a hosted-macOS-specific absolute
  limit, or acceptance on native macOS. `projection-team-scale` deferred the miss here (Owner, 2026-11-19 8:00 pm), and
  its own paired archive-growth criterion passed. Raw runs:
  `~/dev/agents/arc-framework/runs/inbox/macos-start-budget-2026-11-19/` under run IDs 44636797674 and 44551744263, with
  the matched run 44555432767 in `b4fd993f92-hosted-verification.json`.

- _Files:_ the projection timing tripwire's budgets in `packages/arc-framework/__tests__/` and the timing job in
  `.github/workflows/ci.yml`.

- _Captured during:_ `projection-team-scale` prepublication review, fix check 7 (finding
  `timing-inherited-macos-absolute-start-round8`).

### `[ ]` **Decide whether a store rename refuses a branch held by another work unit's checkout**

- _Created:_ `2026-12-02`
- _Id:_ `a9f069e6`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

If someone switches a work unit’s checkout to another unit’s branch, renaming that other unit also renames the
checked-out branch and leaves the checkout’s marker as it was.

- _Decided:_ refuse, as ARC did before the store: another checkout holds that branch.

- _Observation:_ on the ref store, `arc rename old-name new-name`, run from a checkout whose ARC marker binds a different
  work unit while it holds `old-name`'s created branch, renames: the store finds holders by the marker's UID
  (`readWorkUnitCheckout`, `lib/work-unit/verbs/unshared-work.ts`), so `old-name` has none, the rename takes the in-place
  shape, and `git branch -m` renames the branch that foreign checkout holds, leaving its marker alone. The in-repo arm
  refused with `role-conflict`, matching markers by slug. Nothing is lost, and ARC never makes this state itself; a
  person switching a work unit's checkout onto another work unit's branch does.

- _Approach:_ decide whether `runStoreRename` (`lib/work-unit/verbs/rename-store.ts`) refuses when the branch it renames
  is checked out in a checkout bound to another owner, as store teardown refuses an unmarked holder of its created
  branch, and add the refusal with its remedy if so.

- _Captured during:_ `cutover-flip` Task 3.4.b.3, moving `e2e/rename.e2e.test.ts` onto the store.

### `[ ]` **Name the expected evaluator identity when local attest refuses a mismatch**

- _Created:_ `2026-12-02`
- _Id:_ `c64ed2ed`
- _Kind:_ `Improve`
- _Area:_ `Review`

When a reviewer submits a local result with the wrong evaluator identity, the refusal leaves them guessing which
identity the review expects.

- _Observation:_ `arc review local attest -` refuses `local review result evaluator identity mismatch` with no remedy
  and without naming the identity the operation was prepared with, and the reviewer payload `arc review local prepare`
  returns carries no evaluator identity. A delegated evaluator that attests for itself must guess:
  `projection-team-scale`'s fix check 8 took two refused attempts before the author supplied the prepared identity
  (`claude-code/opus-5-5-subagent`).

- _Approach:_ name the expected identity in the refusal's remedy, or carry it in the reviewer payload so the evaluator
  attests with it from the start.

- _Captured during:_ `projection-team-scale` prepublication review, fix check round 8.

### `[ ]` **Trial a TypeScript compiler cache (`.tsbuildinfo`) on the standard hosted runners**

- _Created:_ `2026-11-20`
- _Id:_ `98338f9e`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`

People waiting on hosted type checks can’t yet tell whether the compiler cache that sped up local checks would save time
after transfer on hosted runners.

- _Observation:_ a local cross-checkout replay that copied six TypeScript 7 `.tsbuildinfo` files from the previous
  `main` tree cut the source and test-shard type checks from 32.57 s to 4.44 s, with a 9.39 MB cache, before any
  hosted transfer overhead. The repository pins TypeScript 6. ESLint's content cache missed a type change made in an
  imported file, so the typed lint must stay uncached.

- _Approach:_ restore a refreshed compiler cache in the hosted lint and type-check job, and measure its transfer
  overhead and its savings on a changed tree; keep the current gates, the CI matrix and the Vitest split.

- _Captured during:_ the Codex runner's item 17 (toolchain benchmark), `~/dev/agents/arc-framework/runs/typescript-toolchain-bench/benchmark.md`
  § Cache behavior; Owner decision 2026-11-20.

- _Earlier hold:_ after `cutover-flip` lands.

### `[ ]` **Trial one build per OS shared across the Windows and macOS portability shards**

- _Created:_ `2026-11-20`
- _Id:_ `4caf6832`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`

People waiting for Windows and macOS CI sit through repeated builds across the test jobs, and it’s still unclear how
much time sharing a build would save.

- _Observation:_ the seven portability shards each repeat the build: 209–241 s of build work per shard on Windows and
  393–465 s on macOS, and macOS's five-job limit left later shards waiting 7 to 15 minutes for a slot.

- _Approach:_ build once per OS and hand the result to that OS's shards; measure transfer, prerequisite wait and total
  elapsed time, and keep the timing jobs in their own environment. Keep the current gates, matrix and Vitest split.

- _Captured during:_ the Codex runner's item 18 (CI shard setup), `~/dev/agents/arc-framework/runs/ci-shard-setup-bench/report.md`
  § Proposal; Owner decision 2026-11-20.

- _Earlier hold:_ after `cutover-flip` lands.

### `[ ]` **Refuse store review verbs in a repository with no commits rather than fail on a raw Git error**

- _Created:_ `2026-12-02`
- _Id:_ `7c831ccd`
- _Kind:_ `Fix`
- _Area:_ `Review`

Someone running `arc review resolve` before a repository’s first commit gets a raw Git error that gives them no recovery
step.

- _Observation:_ on the ref store, `arc review resolve` in a repository with no commits fails `unexpected-failure` with
  Git's "ambiguous argument 'HEAD'" error. `resolveReviewPolicyInvocation`
  (`scripts/review-gate/runtime/local-review-invocation.ts`) reads the checkout's live context to bind a work item, and
  `readLocalReviewLiveContext` runs `git rev-parse --abbrev-ref HEAD`
  (`scripts/review-gate/hosts/local/live-context.ts`), which an unborn HEAD fails. The in-repo store answered the same
  request with its package-default no-op. `resolveLocalReviewInvocation` reads the same context, so the local review
  verbs likely fail alike; only resolve was observed. No real project meets it often, since nothing is reviewable
  before a first commit.

- _Approach:_ read an unborn HEAD as a checkout on no work unit's branch, or refuse with a typed condition naming the
  missing first commit and a remedy to make one, so the stop is recoverable rather than unexpected.

- _Captured during:_ `cutover-flip` Task 3.4.c.4, moving `e2e/review-cli-surfaces.e2e.test.ts`'s package-default
  no-op case onto the store (Owner-approved).

### `[ ]` **Drop the delivery position suite's stale end-to-end case name**

- _Created:_ `2026-12-02`
- _Id:_ `e9c9659c`
- _Kind:_ `Improve`
- _Area:_ `Tests and CI`

A developer reading the delivery suite’s end-to-end coverage list sees four named cases even though only three exist and
run in that tier.

- _Observation:_ `E2E_CASES` in `__tests__/helpers/delivery-position-suite.ts` lists "returns settled review to the
  highest landed teardown after terminal rebind", but no case has that name, so the set selects three cases while
  naming four. `a2465e41fe` added the name to the set; the case itself left in the merge `2152fc01fc`, which reconciled
  `main` before a verification, and the entry stayed. A dead entry hides nothing today, but the set reads as the
  end-to-end tier's coverage list.

- _Approach:_ remove the entry, or restore the case if the merge dropped it by mistake.

- _Captured during:_ `cutover-flip` Task 3.4.d.4, moving the position suites onto the store (Owner-approved).

### `[ ]` **Name a runnable route in the unreadable retained base's remedy**

- _Created:_ `2026-12-02`
- _Id:_ `46c719c0`
- _Kind:_ `Improve`
- _Area:_ `Storage and sync`

When a person can’t restore an unreadable retained base copy, the recovery message tells them to use stored content
without saying how.

- _Observation:_ `RetainedBaseUnavailable`'s remedy (`lib/store/projection/taken-in.ts`, shipped in `cacf929690`) reads
  "Restore the retained base copy or recover a projection from readable stored content, then retry." The first clause
  works for an unreadable copy, so the hold is not a dead end, but the second names no command and no documented route,
  so a reader who cannot restore the copy is sent nowhere.

- _Approach:_ name a concrete public route for the second clause, or drop it. `projection-team-scale`'s amendment A8
  returns the shared `retainedBaseRecoveryMark` helper to this one use, so the wording change lands in one place.

- _Captured during:_ `projection-team-scale` prepublication review, fix check 13, the sibling sweep of
  `retained-input-mismatch-recovery-unactionable`.

### `[ ]` **Share one source capture across the routed checks of one gate request**

- _Created:_ `2026-12-02`
- _Id:_ `1e5b406d`
- _Kind:_ `Improve`
- _Area:_ `Checks and hooks`

When a session sends several checks to the runner pool in one request, the pool captures and packs the same source
separately for each check.

- _Observation:_ A gate that routes several checks captures the same source once for each. Over 2,000 arc-offload
  records (11-19, 6:45 pm to 11-21, 6:46 am), the two type checks and `test:arc-contracts` captured an identical
  manifest within five seconds in 227 bursts: 564 duplicate captures, each freezing the source and packing and
  indexing Git objects. arc-offload's pool-lever survey (2026-11-21) estimates 4 to 8 s of caller work saved per
  three-check gate; the wall-clock saving depends on overlap and needs measuring.

- _Approach:_ After the bounded copy above, capture once per gate request and hand the one capture to each routed
  check, each keeping its own check identity and record. Measure the wall-clock saving first. Placed after the
  flip's window (PM, 2026-11-21).

### `[ ]` **Decide with arc-offload whether compatible routed checks on one runner can share a preparation**

- _Created:_ `2026-12-02`
- _Id:_ `28f5bc16`
- _Kind:_ `Decide`
- _Area:_ `Checks and hooks`
- _Waits on:_ `1e5b406d`, then a joint decision with arc-offload

When checks use the same source and runner, the pool repeats setup, and ARC and arc-offload maintainers haven’t agreed
what can be shared while keeping each result distinct.

- _Observation:_ arc-offload prepares each routed plan in its own private copy. In its pool-lever survey (2026-11-21),
  353 preparations duplicated another of the same source on the same runner, 317 of them on linux-box, at about
  2.5 s each plus one verification each. Sharing needs ARC to keep distinct check identities inside one plan, and it
  changes arc-offload's private-copy contract.

- _Approach:_ A design question for ARC and arc-offload together, after the flip's window and after the shared capture
  above: what one prepared copy may serve, and how each check's identity and evidence stay distinct. Large; not an
  Errand until that is settled.

- _Why it waits:_ deferred at the 2026-12-02 drain: a joint decision with arc-offload's sessions before it is an
  Errand.

### `[ ]` **Retire `strategy-storage-evolution.md` once its last users have landed**

- _Created:_ `2026-11-24`
- _Id:_ `3e3dced1`
- _Kind:_ `Improve`
- _Area:_ `Guidance and skills`
- _Waits on:_ `history-policy`, `ghost-mode` and `framework-core-from-package`

Readers still need the storage evolution guide while three pending work units rely on it for decisions.

- _Awaiting:_ all of: `history-policy`, `ghost-mode`, and `framework-core-from-package` each landed or dropped.
- _Why it waits:_ those three still make choices the check-doc guards, and no cohort's close waits for them, since all
  three are standalone (Owner, 2026-11-24).

- _Observation:_ the flip makes real the model this forward-compatibility check-doc guided work toward.
  `cutover-documentation` (its D7) cuts it to what still points forward and keeps the surviving principles' numbers.
- _Approach:_ move each surviving rule to ADR-035 or `strategy-state-storage.md`, or drop it; search the repository and
  the store for every remaining citation of the file and re-point or remove each (nineteen backlog drafts cited it on
  the flip's branch on 2026-11-24; `cutover-documentation` re-points those that cite what its shrink removes). Treat
  those in ADRs (020, 022, 025, 027, and 035 that day) by `cutover-documentation`'s D4 rules: ADR-022 item 8 and its
  Coordination still direct work to the file, and a historical link such as ADR-035's is corrected to a commit that
  holds the cited version (`042066fadc`), its words unchanged. Take the check-doc set from four to three where it is
  listed (`PROJECT-PRD.md`, `STRATEGY-INDEX.md`, the three siblings).
- _Captured during:_ `cutover-documentation` draft planning review, fix check round 1.

### `[ ]` **Bind the archive re-lock's close to the file it checked**

- _Created:_ `2026-11-25`
- _Id:_ `4077bf2f`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`

When someone saves an archived non-Markdown file during re-lock, ARC can close it over a replacement it never checked,
leaving the next sync to report the change.

- _Earlier wait:_ `projection-team-scale` landed on `main`.
- _Earlier hold:_ the code is on that unit's branch until it lands; the Owner deferred these findings from its review
  on 2026-11-25 rather than take another fix round there.

- _Observation:_ A third fix check of `projection-team-scale` at `123af1b4f8` left five findings in `arc save`'s
  re-lock (`save-relock.ts`), all for an archived text file other than Markdown, of which `main`'s archive holds none.
  (1) `closeOpening` copies the entry's earlier stat, so after write-back recorded a stat for a file that differed only
  in line endings, a close over a different file leaves that stat trusted: if the earlier file returns with its inode
  and timestamp, sync stays silent and worktree removal deletes a line-ending variant of the stored text, while a
  linked release refuses (`closed-entry-keeps-the-previous-inodes-stat`; the reviewer graded it major, the unit's
  session read it as minor by consequence). (2) `finishRelock`'s last look checks type, emptiness and write bits only,
  so a rename-save landing after the byte read is closed over, and the next sync reports it
  (`last-mode-check-closes-a-different-file`). (3) The remedy for bytes the store does not keep says "line endings"
  when another byte differs. (4) A test title in `removal-archive.test.ts` says retirement is held until the line
  endings are restored, though opening the file lifts the hold. (5) No test uses bytes that differ but decode to the
  same text.

- _Approach:_ Record the stat the re-check observed on the closed entry, and keep the opening when the last look sees a
  different inode, size or modification time than that check did. Word the remedy by what was observed. Correct the
  comment on `restsAsProjected` to say write-back answers no edit only where the projected bytes hold LF. Rename the
  test and add one byte-distinct case. Small enough for one Errand with its own review.

- _Files:_ `packages/arc-framework/src/lib/store/projection/save-relock.ts`,
  `packages/arc-framework/__tests__/integration/store/projection/save-relock.test.ts`,
  `packages/arc-framework/__tests__/integration/store/projection/removal-archive.test.ts`

- _Evidence:_ kept outside the repository, in the inbox evidence folder `archive-relock-close-2026-11-25`: the
  reviewer's report with each finding's scenario, and its brief.

- _Captured during:_ `projection-team-scale`'s pre-publication review, after three fix checks of one narrow case.

### `[ ]` **Reproduce, then fix, a held file's resolution token outliving the drawing that showed the other side**

- _Created:_ `2026-12-02`
- _Id:_ `3c32925a`
- _Kind:_ `Find out`
- _Area:_ `Storage and sync`

If an editor saves over a displayed file conflict, the person resolving it can still use the old token, but whether that
can overwrite an unseen change is unconfirmed.

- _Observation:_ a non-Markdown file held as a `bases-disagree` clash is drawn with both sides and given a resolution
  token. When an editor holding the file open saves through that drawing, the swap puts its text back at the path and
  the drawn clash is gone, but the token still stands and the file is not drawn again. The file no longer shows the
  other side, so `arc save --resolve <token>` could replace a line the person never saw. The replaced version stays in
  the record's history.

- _Result:_ seen on `fix/retried-creation-base` (merged as #1407, 2026-11-25): the late text was back at the path, the
  stored version was unchanged, and the token still stood after the next command. The loss itself was not reproduced.
  From reading `putBack` in `aside-copies.ts`, it applies to any held file, not only an attached one.

- _Approach:_ reproduce the loss first on an ordinary held file: draw, save through an open handle, then resolve with
  the token and read the stored result. If it fails, the return should either redraw the clash or drop the token.

- _Scope:_ after the cutover window (Owner, 2026-11-25 7:37 am CT); not part of the returned-copy cleanup fix.
  `projection-base-retention` (provisional) holds related base questions.

- _Files:_ `aside-copies.ts` (`putBack`), `write-back.ts` (`ambiguousPreparation`), `checkout-drawing.ts`, under
  `packages/arc-framework/src/lib/store/projection/`; the test "never sends a save left open across a held retry's
  drawing over the teammate's change" in `store-ref-adoption-pending.test.ts` drives the sequence.

- _Captured during:_ #1407's review.

### `[ ]` **Record the storage-seam members' contract changes in the storage cohort's § Shared contracts**

- _Created:_ `2026-11-25`
- _Id:_ `1b1affd1`
- _Kind:_ `Improve`
- _Area:_ `Guidance and skills`

Readers checking the storage cohort’s shared rules have to look through individual specs to find changes missing from
the shared record.

- _Earlier hold:_ a stored planning record; write it once, through the store, after `cutover-flip` lands (Owner,
  2026-11-25 2:35 pm CT).

- _Observation:_ `cohort-state-storage.md` § Shared contracts asks for a dated entry whenever a later member's design
  changes a storage-contract decision. It holds none for the storage-seam members. Their specs state the changes:
  `spec-seam-locus.md` § 15.1 lists eight, `spec-seam-lifecycle.md` § 18.2, `spec-seam-status-roadmap.md` § 11.1,
  `spec-seam-decomposition.md` § 17.1, and `spec-seam-delivery-review.md` § 13 more. Two bear on Errands: where an
  abandoned Errand's entries return (contract D11, changed in § 7.5), and its record's placement at `completed`
  (contract D10, changed in § 8 and not in § 15.1's list).

- _Approach:_ read each section and add one dated entry per member, naming the contract decision and what it now says;
  or, if pointing at those sections is enough, say so once in § Shared contracts. Check each spec for a change its own
  list misses, as D10's was.

- _Captured during:_ `cutover-documentation`'s spec review, fix check round 3.

### `[ ]` **Give the handover confirmation a stored-Owner read that an unrelated conflict cannot refuse**

- _Created:_ `2026-12-02`
- _Id:_ `83ff2a89`
- _Kind:_ `Fix`
- _Area:_ `Session start and status`

People confirming a published handover still see it as pending when an unrelated review conflict prevents status from
showing the recorded owner.

- _Observation:_ `arc status <slug> --json --skip-projection` reads the submission boundary before it emits `owner`,
  so a retained review-boundary conflict keeps a published handover reported as pending until that conflict is
  resolved.

- _Scope:_ after `cutover-flip` lands. Evidence: the fix-check report for `902956f915`.

- _Captured during:_ `cutover-flip`'s Thursday correction round (Owner, 8:54 am CT 2026-11-26, capture rather than
  fix); placed by `project-manager.ARC`.

### `[ ]` **Keep verification's close from recording an upstream commit as verification work**

- _Created:_ `2026-12-02`
- _Id:_ `a6b3687e`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

When a fetch fails and the base reference is stale, a session closing verification can record an upstream commit as
though it were verification work.

- _Observation:_ the plain close is right when an author-review fix was committed during verification, but with a
  failed fetch and lagging base refs it captures a newer base commit already on the branch. `--state-only` there loses
  the author fix instead.

- _Scope:_ after `cutover-flip` lands. Evidence: the fix-check report for `382a17d826`.

- _Captured during:_ `cutover-flip`'s Thursday correction round (Owner, 8:54 am CT 2026-11-26, capture rather than
  fix); placed by `project-manager.ARC`.

### `[ ]` **Give `candidate-lineage-settlement.e2e.test.ts` headroom under its 60 s per-case limit on hosted Linux**

- _Created:_ `2026-12-02`
- _Id:_ `89628c1a`
- _Kind:_ `Improve`
- _Area:_ `Tests and CI`

People relying on hosted Linux CI can see `candidate-lineage-settlement.e2e.test.ts` fail when cases hit their time
limits on a slow runner.

- _Observation:_ two cases timed out in CI run 45852145391 (attempt 1) on a runner about 40% slow by two control
  files. Across the flip branch's twelve runs before it, the file took 125 to 250 s for six cases, and 275 s in that
  attempt. The flip changed neither the file nor, as far as shown, its speed.

- _Interim:_ until this lands, rerun the failed job once when a run's only failures are 60 s timeouts in this file, in
  cases the change did not touch; stop for the Owner if the same case fails twice (Owner, 10:33 am CT 2026-11-26).

- _Captured during:_ `cutover-flip`'s Task 6.7 CI (Owner, 10:33 am CT 2026-11-26); placed by `project-manager.ARC`.

- _Also (folded from `d3b95c83` at the 2026-12-02 drain):_ "executes the persisted plan idempotently against the durable
  review records" timed out at its 30 s default on E2E shard 4 of CI run 46055408125 (2026-11-27, over the flip's
  post-deletion tree); the file took 277 s there against 170, 247 and 210 s in three passing runs. Until this lands, the
  next such run is its one rerun; the same case failing again returns to the Owner (Owner, 2026-11-27 1:47 pm CT).

### `[ ]` **Admit a renamed unit's checkpoint at merge after a store-only rename**

- _Created:_ `2026-12-02`
- _Id:_ `70357f26`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

After a store-only rename, a session trying to merge must repeat the checkpoint under the new name even though the
branch, commit and pull request haven’t changed.

- _Observation:_ the checkpoint is found by UID and its ownership passes, then `mergeIntegration` returns
  `invalidated / head-mismatch` because the meta's version moved, with the head, branch and pull request unchanged
  (`scripts/integration/merge.ts`, the lifecycle-version comparison). Re-running the checkpoint under the new slug
  recovers. The flip's spec § 4.6 says a renamed unit's checkpoint is admitted.

- _Scope:_ after the window.

- _Captured during:_ `cutover-flip`'s verification, Task 7.1 (Owner, 10:54 am CT 2026-11-27, "Yes, agreed": capture,
  no change before the window; finding D6); placed by `project-manager.ARC`.

### `[ ]` **Find why two `refresh-path-reuse.test.ts` cases time out at 30 s on hosted Windows**

- _Created:_ `2026-12-02`
- _Id:_ `ca6e8276`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`

People checking hosted Windows CI can see two cases in `refresh-path-reuse.test.ts` fail at the 30-second limit, and the
cause of the slowdown is unknown.

- _Observation:_ CI run 46029530780, attempt 1, portability shard 7: "keeps a new generation retryable when it arrives
  at a renamed cohort's former path" (with an `EBUSY` cleanup) and "checks a journaled installed arrival without
  publishing its ownership confirmation" timed out at 30 s. They took 6 to 9.5 s in three earlier runs, and 7.1 and
  6.4 s in the rerun, which passed. The flip did not change the file.

- _Approach:_ this capture is the cases' captured owner, so the 2026-11-02 rule (rerun failed jobs once when every
  failing case is in an unchanged test with a captured owner; the same case failing twice stops) covers them; listed
  in the hosted Windows failures inventory.

- _Scope:_ after the window.

- _Captured during:_ `cutover-flip`'s verification, Task 7.1 (Owner, 10:54 am CT 2026-11-27, "Yes, agreed": capture,
  no change before the window; finding D17); placed by `project-manager.ARC`.

### `[ ]` **Record the cutover window's outcomes against `cutover-flip`'s five deferred success criteria**

- _Created:_ `2026-12-02`
- _Id:_ `262eeab2`
- _Kind:_ `Improve`
- _Area:_ `Design-unit lifecycle`

Readers of the cutover’s archived verification record can’t tell that all five deferred criteria passed because the
results are recorded elsewhere.

- _Observation:_ `cutover-flip`'s archived verification record (Task 7.1) lists five success criteria as superseded,
  "deferred to the window", each naming the window step that proves it. The window ran on 2026-11-30 and every step
  passed, but the unit was archived during it, so the record does not say so; the outcomes are only in the Owner's
  decision log and in evidence kept outside the repository. What happened: the import landed and was published (364
  refs; 1,080 records imported, 2 deliberately left, 26 superseded; the chain comparison and the recompute passed);
  #1410 merged as `62ebc321b8` with parents `1a7c596190` and `c91487bb29`, after CI run 46448857992 passed at that
  head on its fifth attempt and the last read passed; the 12 other live branches each took a deletion commit through
  their own hooks and pushed; the primary and 11 linked checkouts were converted and materialized, and
  `projection-team-scale`'s was left to its session, accepted by name; the notes ref was retired and every notes
  writer refuses; `close` passed with no finding at 11:40 am CT.

- _Approach:_ settle where a shipped unit's post-archive outcome is recorded (an addendum to its archived notes
  through the store, or the `state-storage` cohort record), then write the five outcomes there against the criteria
  the record names.

- _Captured during:_ `cutover-flip`'s close (Owner, 2026-11-30).

### `[ ]` **Audit a store sync's blocked branch leg as refused**

- _Created:_ `2026-12-02`
- _Id:_ `244bbca9`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`

Someone auditing a store sync sees it recorded as having proceeded even when the branch part was blocked.

- _Observation:_ `storeCellName` (`handlers/sync.ts`) names a blocked branch leg `state+blocked-<reason>`, but
  `writeSyncAuditEntry` (`handlers/sync-audit.ts`) matches only the unprefixed names in `REFUSED_SYNC_CELLS`, so the
  audit records the run as `proceeded` with a null refusal code. ADR-017 maps `blocked-*` cells to code 14.

- _Approach:_ classify a `state+blocked-*` cell as refused (strip or match the `state+` prefix), with a test for each
  blocked reason.

- _Captured during:_ the closing read of `cutover-documentation` (Owner-approved capture, 2026-12-01).

### `[ ]` **Keep duplicate marker claims from stopping the entering checkout's own role**

- _Created:_ `2026-12-02`
- _Id:_ `e0cafe2a`
- _Kind:_ `Fix`
- _Area:_ `Session start and status`

A session entering or recovering its checkout can be blocked if the same work unit is claimed by another checkout.

- _Observation:_ `acquireDerivedLocusEvidence` (`lib/locus/derived-evidence.ts`) passes an incomplete work-unit
  inventory into the per-checkout read, and `guardDuplicateMarkerClaims` (`lib/locus/derived-reader.ts`) makes both
  holders unresolved, the entering or recovering checkout included; `lib/session-init/store-worktree-selection.ts`
  then rejects it. ADR-033 says no repository-wide aggregation can stop entry, recovery, or exit, and
  `spec-session-locus-operability-hardening.md` Success Criterion 1 lets sibling facts diagnose or offer but not stop
  (identity mutations excepted).

- _Approach:_ confirm against the spec, then have the duplicate guard diagnose for the entering checkout rather than
  unresolve it, keeping the refusal for identity mutations. Reported by one closing-read pass; verify before fixing.

- _Captured during:_ the closing read of `cutover-documentation` (Owner-approved capture, 2026-12-01).

### `[ ]` **Reconcile source-grounding's independence rule with ADR-036**

- _Created:_ `2026-12-02`
- _Id:_ `029e4e5a`
- _Kind:_ `Fix`
- _Area:_ `Guidance and skills`

A reviewer who accidentally sees the author’s session files gets conflicting guidance on whether the review still counts
as independent.

- _Earlier hold:_ deferred at the 2026-12-02 drain, as an Errand siding with ADR-036's stricter rule, so it stays a
  text correction (Owner, 2026-12-02).

- _Observation:_ the `source-grounding` method lets a runner report `independent` after disclosing incidental exposure to
  author-side session files, keeping `separation-failure` for supplied author reasoning. ADR-036 Decision item 10 and
  `spec-grounded-planning-review.md` D1 make any exposure to the author's reasoning or session context ineligible.

- _Approach:_ decide which rule holds; then amend ADR-036 or tighten the method, so the two agree.

- _Captured during:_ the closing read of `cutover-documentation` (Owner-approved capture, 2026-12-01).

### `[ ]` **Re-point two workflow references to session-operations sections that do not exist**

- _Created:_ `2026-12-02`
- _Id:_ `8d379a6a`
- _Kind:_ `Fix`
- _Area:_ `Guidance and skills`

Readers following the handoff or session-loop guidance land on missing sections when they look up push toggles or
focused sessions.

- _Observation:_ `session-handoff` (package `session-handoff.template.md`, near line 443) cites
  `strategy-session-operations.md` § Push Toggles, and `session-loop.md` (near line 75) cites its § Focused Sessions.
  Neither heading exists in the strategy, at the landed head or since, so both references lead nowhere.

- _Approach:_ point each at the section that now carries the reasoning (§ Handoff-Interior Toggle Pattern or
  § Push-Timing Reasoning for the first; find or drop the second), in both copies.

- _Captured during:_ the session-operations rewrite in `cutover-documentation`, whose scope leaves workflows alone.

### `[ ]` **Let an adversarial pass record take the fix-check rounds that follow it**

- _Created:_ `2026-12-02`
- _Id:_ `713661b3`
- _Kind:_ `Fix`
- _Area:_ `Review`

Once a session records an adversarial review pass, it can’t attach later fix checks or the stop reason to that pass, and
submitting it again creates a new pass.

- _Observation:_ `arc review adversarial record` writes each pass once, under the next number for its activity
  (`recordApprovedAdversarialPass` and `nextPassNumber` in `scripts/review-gate/runtime/adversarial-record-command.ts`),
  while `adversarial-review.md` § Pass record attaches every fix-check round's set to the record of the pass whose
  fixes it checks. A pass recorded when its dispositions are approved cannot take the rounds that follow, and recording
  again would mint a misnumbered pass. `cutover-documentation`'s verification pass 2 was recorded at 3:37 pm CT
  2026-12-01, before its six rounds, which went into task 6.1's evidence and its notes instead.

- _Approach:_ either let the verb add a round set to an existing pass record, version-checked and keyed by activity and
  number, or have § Pass record and its callers record a pass only once its fix-check rounds settle. Check
  `verification-review.md` and `amend-design.md`'s capture save for the same timing.

- _Captured during:_ `cutover-documentation`'s verification (Owner, 2:17 pm CT 2026-12-02).

- _Folded in:_ at the 2026-12-15 drain, `f42f4e9c`: the loop's stop reason also arrives after the pass is recorded, and
  a request repeating a pass number to add rounds and the stop reason was stored as a new pass (7 became 8); the request
  schema has no field for a round.

### `[ ]` **Decide whether a performed record-only review response is replaceable on the ref store**

- _Created:_ `2026-12-02`
- _Id:_ `c66eb008`
- _Kind:_ `Fix`
- _Area:_ `Review`

When a session tries to replace a review response that already recorded its outcome, the store reports an unexpected
failure.

- _Decided:_ keep refusing, but as a typed refusal with a remedy rather than a thrown error. Land it before
  `cutover-in-repo-removal`, which removes the arm its test selects.
- _Question it settles:_ whether a performed record-only response should be replaceable; if not, a typed refusal with a
  remedy.

- _Observation:_ `publishNativeReviewSuccessor` (`scripts/review-gate/runtime/native-review-successor.ts`) refuses a
  successor disposition whose predecessor has a performed response with a thrown error surfaced as
  `unexpected-failure` ("The predecessor already has a performed response; replay that response or obtain a new
  review result."). The in-repo store admitted the successor and kept the performance. No test asserts the refusal.

  The case "retains record-only response performance across a local disposition successor"
  (`integration/review-fan-out-lifecycle.test.ts`) selects the in-repo store until this lands, so land it before
  `cutover-in-repo-removal` removes that arm, or that unit moves the case.

- _Captured during:_ moving a review suite onto the ref store in `cutover-flip` (Owner, 2026-11-27 11:54 am CT:
  capture, no change before the window); routed by `project-manager.ARC` from
  `~/dev/agents/arc-framework/runs/cutover-flip/captures-for-pm.md` entry 37.

### `[ ]` **Bring the review suites' run time and limits back down on the ref store, and tighten their weak cases**

- _Created:_ `2026-12-02`
- _Id:_ `64ed229e`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`

People waiting on hosted Linux integration checks spend about six extra minutes on two review suites with the ref store,
and it’s unclear whether test setup or review causes the delay.

- _Earlier hold:_ deferred at the 2026-12-02 drain: it measures first, and is promoted to a work unit if the cause
  needs a plan.

- _Observation:_ with 29 of its 41 cases on the ref store, `integration/review-fan-out-lifecycle.test.ts` took 554 s
  on hosted Linux against 283 s on the in-repo store, and `integration/review-member-full-final.test.ts` 132 s
  against 26 s (CI runs 46050034915 and 46029530780). The flip raised the limits (lifecycle cases 120 s, its
  eight-member conjunction 300 s, full-final cases 180 s), adding about six minutes to each integration run. Locally
  the slowest are the conjunction (36 s), "settles a verified member fix and scopes the required local correction"
  (16 s) and "keeps a clean member fix check open until complete review and excludes a later plain commit from delta
  checks" (15 s); hosted Linux is about four times slower. Also: "responds to changed-head incremental findings
  after a performed prior fix" passes with its prior verified fix unseeded (it asserts incremental coverage, not use
  of the performed predecessor).

- _Approach:_ find whether the time is the harness's (a store composed per call) or the review flow's own on the ref
  store, then split or speed the cases and bring the limits back down. Fix the weak case's assertion. Take the
  formal review's review-suite rows here too (the Owner, 2026-11-27 1:08 pm CT): groups `moved-suites-review` (F111,
  F113–F115, F160, F161) and `review-fan-out-fixture` (F79, F80) in
  `~/dev/agents/arc-framework/runs/cutover-flip/review-residue.md`. Related: § Work Unit `6bd28353` (limits from
  measured hosted durations).

- _Captured during:_ `cutover-flip` (Owner, 2026-11-27 1:08 pm CT: raise the limits now, capture the speed-up);
  routed by `project-manager.ARC` from `~/dev/agents/arc-framework/runs/cutover-flip/captures-for-pm.md` entries 39,
  40 and 49.

### `[ ]` **Let `arc sync` publish state when the code remote fails, with the state leg's five minors**

- _Created:_ `2026-12-02`
- _Id:_ `37ea7dae`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`

When a code fetch fails, people running `arc sync` can’t publish state even to a healthy state remote, and whether sync
should allow that is still open.

- _Question it settles:_ keep sync's fetch-before-state order, or let the state leg publish past a failed code fetch.

- _Earlier hold:_ deferred at the 2026-12-02 drain: record state publication's ordering in its pull request; split the
  five minors when it is picked.

- _Observation:_ F1 `2.3/sync-code-fetch-gates-state` (`src/handlers/sync.ts:460`, major): a code-remote outage
  prevents publication to a healthy state remote, since sync fetches code before the state leg. Five minors share
  the state leg: F72 (`join-store-cancellation.test.ts`: the answered retry cases use roles the real command
  rejects), F73 (the recovery command for an interrupted rebase fails), F74 (switching branches during the state leg
  can advance the new branch), F75 (`sync-state-leg.ts:46`: a failed fetch can write receiver-controlled terminal
  commands to stderr), F76 (`sync-state-leg.ts:68`: a store move first observed during push loses its recovery
  notice).

  asked which). Related: § Errand `4c846bf6` (publish state when the code worktree's inspection fetch fails); take
  it together if the order changes.

- _Captured during:_ `cutover-flip`'s formal review (standard lane, pass 1, at `fd089311b1`; the Owner's
  dispositions 2026-11-27 4:57 pm CT); rows in `~/dev/agents/arc-framework/runs/cutover-flip/review-residue.md`;
  routed by `project-manager.ARC` from `~/dev/agents/arc-framework/runs/cutover-flip/captures-for-pm.md` entry 46.

- _Folded in:_ `4c846bf6`, "Publish state when the code worktree's inspection fetch fails":
    - _Observation:_ on the store, a failed or timed-out fetch of the code branch ends `arc sync` before either state
      leg (`handlers/sync-worktree-inspection.ts`): exit 1 with a retry remedy, the audit entry records both legs as
      skipped, and the JSON result carries no state leg. With a state remote separate from the code remote, state could
      still have published.
    - _Scope:_ after the window (Owner, 9:36 am CT 2026-11-26: capture, no change before the window).
    - _Captured during:_ `cutover-flip`'s preliminary verification walk (criterion on sync's state-first legs); placed
      by `project-manager.ARC`.

### `[ ]` **Give the whole-project `lint:ts` run enough heap to prune suppressions**

- _Created:_ `2026-12-15`
- _Id:_ `95a8bf0a`
- _Kind:_ `Fix`
- _Area:_ `Checks and hooks`

A developer pruning lint suppressions can hit an out-of-memory crash and has to restore the file’s final newline by hand
if the prune succeeds.

- _Observation:_ pruning the size-gate baseline needs a whole-project `lint:ts` run (`DEV-RULES.PROJECT` § Size and
  complexity baseline), and on this host `npm run -s lint:ts -- --prune-suppressions` aborted with SIGABRT at a 2372
  MiB peak, Node's default heap. It completed with `NODE_OPTIONS=--max-old-space-size=5120`. A developer following the
  documented step meets an out-of-memory crash, not the unused-suppression report the rule promises. The same prune
  also rewrites `eslint-suppressions.json` without its trailing newline, which must then be restored by hand.

- _Approach:_ set the heap limit in the `lint:ts` script, as the typecheck scripts bound their compilers' memory
  (`src/scripts/typecheck/memory-bound.ts`), or say in the rule how to run it; and keep the file's trailing newline
  after a prune.

- _Captured during:_ `adopter-install-authority` Task 1.1 (2026-12-02), pruning `render.ts`'s complexity suppression;
  the newline in Tasks 2.4 and 2.5 (2026-12-03).

### `[ ]` **Find why `store-marker-creation`'s after-batch case read a missing worktree marker on hosted Windows**

- _Created:_ `2026-12-15`
- _Id:_ `0b9479bd`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`

People checking hosted Windows CI saw a test fail because its checkout marker was missing, and it’s unclear why the
marker was absent when the test read it.

- _Observation:_ In CI run 47126008294's Windows rerun (a targeted 16-file portability dispatch at `7a0d99fc9d`),
  "refuses acting readers, warns in reports, and recovers after-batch unbound creation" failed with `ENOENT` opening
  `.arc/system/.internal/worktree-marker.json` in its fixture, while its before-batch sibling in the same file timed out
  at 30 s. First sighting: the case passed in every other run of the Errand.

- _Approach:_ reproduce on hosted Windows under load, and check whether the sibling's timed-out cleanup or a concurrent
  marker rewrite races the read.

- _Captured during:_ the `windows-main-failures` Errand's hosted verification, 2026-12-03.

### `[ ]` **Keep a finalize pass started from integration cleanup from starting a second pass**

- _Created:_ `2026-12-15`
- _Id:_ `5086141d`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

When integration cleanup starts a second finalization pass inside the first, the session can be told a work unit is
blocked even though the inner pass already finalized it.

- _Observation:_ `integrate-work-unit.md` Step 11 ends by running the same-session finalize pass. For a merged
  work-unit candidate, that pass follows the merged-PR tail and continues to teardown, which is Step 11 again, so its
  finalize call starts a nested pass. The nested pass can finalize a candidate the outer pass has not reached yet; once
  that candidate's branch is reaped, the outer pass's `git rev-parse` cannot resolve its head and reports
  `failed / blocked` for a candidate that is already finalized. CodeRabbit raised it on #1433; the behavior predates
  that change.

- _Approach:_ say that a finalize pass started inside another does not start a second one, or have the outer pass
  treat an already finalized candidate as complete.

- _Captured during:_ `cutover-documentation`'s integration (Owner, 12:16 pm CT 2026-12-03).

### `[ ]` **Qualify the batch drain's worktree fallback by protection mode**

- _Created:_ `2026-12-15`
- _Id:_ `79ef7d13`
- _Kind:_ `Fix`
- _Area:_ `Guidance and skills`

When the primary checkout is occupied under partial protection, a session following the batch instructions is told to
use a temporary checkout but cannot start the batch there.

- _Observation:_ `strategy-work-organization.md` § Batch execution has the session use an ephemeral worktree when the
  main worktree is occupied, but § The cut→occupy invariant says partial-protection Errand entry occupies only the
  free primary and refuses when it is unavailable, so under partial protection the batch cannot start as described.
  CodeRabbit raised it on #1433, outside that change's diff; both passages predate it.

- _Approach:_ keep the refusal under partial protection and allow the ephemeral-worktree fallback only under full
  protection.

- _Captured during:_ `cutover-documentation`'s integration (Owner, 12:16 pm CT 2026-12-03).

### `[ ]` **Bring the inbox drain's split-entry and running-Errand handling to the owner's-pass entry checks**

- _Created:_ `2026-12-15`
- _Id:_ `b56df0f3`
- _Kind:_ `Fix`
- _Area:_ `Errands and inbox`

During planning checks, routing one part of a split inbox entry can leave the rest without a source, and a session can
also move or remove an entry another session is executing.

- _Observation:_ The owner's-pass entry checks in `create-spec.md`, `generate-tasks.md`, `activate-work-unit.md` and
  `verify-work-unit.md` route each listed entry through the routing method's binding, but two cases `drain-inbox.md`
  handles have no step there. An entry split into concerns with different outcomes is moved whole by `arc route` with
  the first destination, leaving no source for the rest (`drain-inbox.md` replaces the row with its confirmed parts in
  one save before dispatching any). And under partial protection a running Errand's origin capture stays in the
  personal inbox and can name the planning unit, so a check can fold, move or remove a capture another session is
  executing (`drain-inbox.md` leaves out each entry an `arc locus --json` roster row's `origin.entry` names).

- _Approach:_ Carry both steps into the shared entry check, preferably by pointing at one statement of them rather
  than restating it in four workflows; mirror both copies and pin them in `routing-workflow-contract.test.ts`.

- _Captured during:_ the `planning-inbound-checks` Errand's second complete review (deferred findings).

### `[ ]` **Have `arc review status` name `arc review resolve` for an Errand's first pass at an open pull request**

- _Created:_ `2026-12-15`
- _Id:_ `e40d7d24`
- _Kind:_ `Fix`
- _Area:_ `Review`
- _Waits on:_ `review-orchestration-right-sizing`, which changes the same files

When an Errand has an open pull request and no recorded standard review, `arc review status` tells the session review is
required without saying how to start it.

- _Observation:_ at an open pull request, `arc review status --target` on an Errand with no recorded standard pass
  returns `review-required / run-review` with no action (`readErrandRoutedObligation` returns the actionless
  "No standard review is recorded for this Errand head." when progress is `unrecorded`), while the submit-ready
  hosted request comes only from `arc review resolve` run in the Errand's own checkout. A reader of status alone
  gets a step with nothing to run.

- _Approach:_ have status's unrecorded-Errand arm carry a typed remedy naming `arc review resolve -` from the
  Errand's checkout with the opened pull request's target, or carry the same first-pass hosted action resolve
  composes; keep the refusal fail-closed.

- _Captured during:_ the `review-status-continuations` Errand, after it made the pre-PR "awaiting a pull request"
  result name that route.

### `[ ]` **Name a delivery member's head-advance route in review status's terminal-failure stop**

- _Created:_ `2026-12-15`
- _Id:_ `5d14f833`
- _Kind:_ `Fix`
- _Area:_ `Review`
- _Waits on:_ delivery work resuming (delivery-rebuild-continuity)

After a hosted review fails for an open delivery member, following the advice to push a fix leaves the session blocked
because delivery still records the old commit.

- _Observation:_ when a hosted attempt ends in `terminal-failure` at an open, nonterminal delivery member's head,
  `arc review status` stops with `source-attempt-terminal` and tells the operator to push a fix commit or base merge
  and re-run status. For a delivery member that leads into a second refusal: status requires the pull request head to
  equal the head retained in delivery state (`observedRequestHeadMatches` in `hosted-reservation-support.ts`), and a
  direct push moves only the pull request head, so the next read reports the member's retained targets unavailable.

- _Approach:_ give the stop's delivery arm the route that advances a member's retained coordinates (delivery's own
  member refresh or restack), and verify the transition from a failed nonterminal member through to its next review
  attempt.

- _Captured during:_ the `review-status-continuations` Errand's pass-1 review (deferred finding); delivery is paused,
  so the member route was left to delivery.

### `[ ]` **Clear or rewrite the five archived review candidates the store can no longer decode**

- _Created:_ `2026-12-15`
- _Id:_ `ffd94f46`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`

Anyone listing all review records gets an incomplete result because the store can’t read five archived records.

- _Decided:_ delete the five records once a check confirms nothing reads them. The store's history keeps the bytes.

- _Observation:_ Listing the `review` family reports five `review/candidate` records under
  `refs/arc/archive/2026-q3` as malformed (`integration-boundary-accuracy`, `decompose-extraction`,
  `delivery-native-stack-composition`, `plan-segmentation`, `test-suite-right-sizing`): old `treatment` values, no
  `transitions`, an unrecognized `responses` key, and non-sha256 `responseId`s. `main` at `2586256be3` refuses the same
  five, so every complete review listing reports `missed: true`.

- _Approach:_ Under the pre-release posture (no migration readers), clear or regenerate the five records rather than
  widening the candidate schema; confirm nothing reads them first. Deleting archived state is the Owner's call.

- _Captured during:_ `cutover-tracked-state-removal` task 5.1.c, parsing every review record under the changed
  routing schemas.

### `[ ]` **Point `validate-links.sh`'s template-fallback comment at the current rename helper**

- _Created:_ `2026-12-15`
- _Id:_ `61b1cc44`
- _Kind:_ `Fix`
- _Area:_ `Guidance and skills`
- _Waits on:_ `ci-cross-platform-hardening`, which changes the same file

People reading `validate-links.sh` to understand the fallback for template links are sent to a function that no longer
exists.

- _Observation:_ the comment above the `<file>.md` → `<file>.template.md` fallback in
  `arc/system/.internal/scripts/validate-links.sh` (both copies) cites `src/lib/classification.ts` `toOutputPath()`.
  `d9c4938b58` (2026-07-20) replaced it with `resolveTemplateOutputPath` in `src/lib/layout/template-output.ts`, so the
  comment sends a reader to a function that no longer exists.

- _Approach:_ name the current helper, or describe the convention without a source pointer; keep the two copies
  byte-identical.

- _Captured during:_ `adopter-install-authority` Task 3.4 (2026-12-03), sweeping inventory pointers.

### `[ ]` **Name the ceiling override's counts in the terms the coverage offer uses**

- _Created:_ `2026-12-15`
- _Id:_ `b8285110`
- _Kind:_ `Fix`
- _Area:_ `Review`

When complete review passes run out, a session using the numbers shown to request an override is refused and has to
guess the counts that include fix checks.

- _Observation:_ at a standard lane whose complete passes are spent, `arc review local prepare -` with
  `coverageAdmission: complete` refuses for want of an override, and an override of
  `policyJudgment.ceilingOverride: { exhaustedPassCount: 2, nextPass: 3 }`, matching the offer's "Complete passes: 2 of
  2", refuses with "Bind the ceiling judgment to the current completed logical count and its next pass". The override
  must name the lane's logical attempt count (`exhaustedPassCount: 5, nextPass: 6`, fix checks included), which
  neither the offer's text nor its choices state, so the session finds it only by trial.

- _Approach:_ have the coverage offer (or the refusal) carry the exact override to submit, with its logical counts, or
  accept the complete-pass counts the offer shows; the refusal's remedy names the values either way.

- _Captured during:_ `candidate-advance-review` (rank 2), admitting complete pass 3 by the Owner's override,
  2026-12-04.

### `[ ]` **Read the Candidate once per pre-publication call and act on that snapshot**

- _Created:_ `2026-12-15`
- _Id:_ `62d1ca52`
- _Kind:_ `Fix`
- _Area:_ `Review`

If a verified response changes the review record during pre-publication without a new commit, the caller’s old approval
can apply to material they haven’t seen.

- _Observation:_ `arc review pre-publication` (`handlers/review.ts`, `handleReviewPrePublication`) checks retained
  replays and the missing-judgment refusal against its own Candidate read, and composition
  (`composePrePublicationReviewRequest`) reads the Candidate again. A verified response recorded between the two reads
  at the same Git head lets a stale bound replay compose the new subject with the old invocation and grants, lets
  composition's lane judgment record a ceiling grant on a subject the caller never saw, and lets a plain or lanes-only
  call pass the fresh-judgment refusal and proceed on the advanced subject. Three repairs in a row each closed one path
  and exposed the next, and the third broke the in-repository backend's own post-fix resume command, so they were cut
  back; the race predates the change that found it and needs a concurrent response during one call.

- _Approach:_ one Candidate read per call, passed to composition, so every check and every lane decision applies to the
  same snapshot and a later call detects any movement; verify by recording a response between the reads for a bound, a
  plain and a lanes-only call, with the decision store unchanged on refusal, on both backends.

- _Files:_ `packages/arc-framework/src/handlers/review.ts`,
  `packages/arc-framework/src/scripts/review-gate/policy/pre-publication-request.ts`.

- _Captured during:_ `candidate-advance-review` (rank 2), complete pass 3, deferred by the Owner (2026-12-04).

### `[ ]` **Keep attestation's Owner-terminus recovery off an interrupted Active publication claim**

- _Created:_ `2026-12-15`
- _Id:_ `d9774391`
- _Kind:_ `Fix`
- _Area:_ `Review`

After an interrupted publish, a session can attest edited material under the Owner’s earlier decision without a fresh
pre-publication call for those edits.

- _Observation:_ `arc attest` (`handlers/lifecycle-delivery-review.ts`, about 430) tries
  `recoverAttestedOwnerTerminusBoundary` (`scripts/review-gate/policy/integration-boundary-locus.ts`) before the
  lifecycle-gated singleton recovery. It rewrites a `publication-pending` claim that carries an Owner terminus to the
  current subject whatever the work unit's lifecycle. On the in-repository backend `publish` writes its claim before
  moving the work unit to Integrating, so after an interrupted publish and a `covered` or `targeted-check` selection,
  attestation can reauthorize the Active claim for the edited subject without a pre-publication call for it. The
  applicability resolution's own rebind already leaves an Active claim alone.

- _Approach:_ apply the same restriction in the Owner-terminus recovery when the subject changes, keeping exact-subject
  retries and Integrating continuations; verify with an interrupted claim carrying a terminus, a selection, `arc attest`
  and a publish retry that asks for pre-publication.

- _Captured during:_ `candidate-advance-review` (rank 2), the fix check after pass 3, deferred by the Owner
  (2026-12-04).

### `[ ]` **Attribute the 1.6 s Node-side stretch in the Windows join before the store opens**

- _Created:_ `2026-12-15`
- _Id:_ `50a0ab56`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`

People investigating join performance don’t yet know why the Windows test spent about 1.6 seconds before opening the
store where Linux took about 0.2 seconds.

- _Observation:_ `adopter-install-authority`'s Windows trace of the join case in `store-ref-init-designation.test.ts`
  (2026-12-04, desktop Windows runner through arc-offload, against hosted run `47239291548`) found a 1.6 s stretch with
  no Git process between the ignore guard and the store open, against 0.19 s on Linux. It is not Git process cost, so it
  stays outside `git-read-reuse`, which takes the same entry's Git rereads (inbound `49384a59`).

- _Approach:_ profile the join on a Windows runner (`--cpu-prof`) across that stretch, name the work in it (file system
  calls, module loading, synchronous waits), and fix it if it is ARC's; otherwise record what it is.

- _Captured during:_ `git-read-reuse` planning, the owner's planning pass over inbound `49384a59` (2026-12-07); split
  from that entry's Git rereads, which fold into the draft.

### `[ ]` **Align the in-flight scope check's workflow, method and output with what the store oracle establishes**

- _Created:_ `2026-12-15`
- _Id:_ `bde99ec1`
- _Kind:_ `Fix`
- _Area:_ `Session start and status`

When a session checks for overlapping work, the guidance overstates what was checked remotely, and the result can omit
another owner’s work or hide warnings when the list is empty.

- _Observation:_ four claims predate the store-backed oracle and no longer match it, in both copies of the scope-check
  workflow and method:
    - a stored branch link yields `remoteOnly: true` with no remote or matching ref (`in-flight-store.ts:78`,
      `handlers/active.ts:73`), and a branchless planning record falls into the workflow's local-branch fallback;
    - the store-backed in-flight command does no advertised-candidate expansion, and the Errand check's
      `reachable: true` does not show contact with a remote, yet the guidance presents both as fresh;
    - in team mode the Errand check omits overlapping units another owner holds, while the workflow asks for an
      all-owner coordination judgment from that result;
    - both scope-check copies skip silently on an empty roster, including a successful response whose inventory
      carries warnings.
- _Approach:_ state in the workflow and method what the oracle establishes, compute `remoteOnly` only from remote
  evidence, and surface inventory warnings on an empty roster.
- _Captured during:_ `cutover-tracked-state-removal`'s pre-publication review (findings L2/l2-in-flight-location,
  PROSE/prose-overlap-freshness, PROSE/prose-overlap-owners and PROSE/prose-incomplete-roster, deferred 2026-12-07).

- _Folded in:_ at the 2026-12-15 drain, `e580e152`: on the store, `arc active in-flight` always returns `reachable:
  false` and the store-backed `arc errand check` overlap always `reachable: true`, while installed text still describes
  the in-repo arm's remote reach: `in-flight-scope-check.md`'s data input ("identity-filtered remote refs + PRs",
  "across machines"), `QUICK-REFERENCE.template.md`'s comment that `arc active in-flight` "may fetch missing advertised
  candidate objects", and `run-errand.md`'s remote-unreachable fallback. Rewrite those passages, in both copies, to the
  store arm's behavior.

### `[ ]` **Reconcile the findings round's commit template with the commit body's line cap**

- _Created:_ `2026-12-15`
- _Id:_ `0362753b`
- _Kind:_ `Fix`
- _Area:_ `Checks and hooks`
- _Waits on:_ `review-orchestration-right-sizing`, which changes the same files

A session committing fixes for a large batch of review findings can exceed the commit message limit by following the
required format for listing each finding.

- _Decided:_ let the commit group findings that share a cause and point to the recorded disposition set for the rest.
  The line cap stays.

- _Observation:_ code-review § Findings round and review-triage ask a review-fix commit body to list every finding as
  `<identity>: <severity> / <disposition> — <rationale>`. The commit check caps the body at 100 non-empty lines
  (`hooks.body_max_lines`) of at most 100 characters each. A 62-finding set first failed `body.too-many-lines` at 131
  lines. It fit only after every rationale was cut to one terse line, and a set approaching 100 findings cannot fit
  at all.

- _Approach:_ Either let the template group findings that share a cause, or point to the disposition set for
  rationales past a threshold; or have the commit check exempt the disposition block. Decide which surface owns the
  limit.

- _Captured during:_ cutover-tracked-state-removal integration, the review fix commit `fa29bda4f1`.

### `[ ]` **Let a verb re-export the spec review copy from the stored spec**

- _Created:_ `2026-12-15`
- _Id:_ `d4111194`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

When integration resumes in another checkout, the stored spec changes after attestation, or the review copy is new,
reviewers can miss the current spec on the first push.

- _Observation:_ the spec review copy (`.arc/specs/{name}/spec-{name}.md`) exists only as what an attestation wrote
  and staged in the attesting checkout's index. A session that resumes integration from another checkout has no
  staged copy and no verb to produce one, so its first push carries the earlier copy. A reconcile that edits the stored
  spec after the attestation (publication's dependency reconcile writes records without touching the index) leaves the
  staged copy behind the stored spec. Integration's entry commits only a staged modification of a copy HEAD already
  tracks, so a first-time export (staged as an addition) also reaches the first push uncommitted. Nothing checks the
  staged bytes against the stored spec, and a path-limited commit records the worktree's bytes rather than the
  index's; verification's export commit and integration's retry arm share that check. Found by review of the
  `prepare-review-copy` Errand (its pass 1, F1 and F2; its fix check, F6 and F10). Integration now commits the copy
  only as the first step of its first push, where no pre-publication step can normally be owed; a unit that changes
  code and re-roots after publication but before that push can still owe one, and committing then triggers
  `attestation-ordering-conflict` (its second fix check, F7).

- _Approach:_ give integration's entry a way to re-derive the copy from the stored spec at the current Candidate (an
  idempotent export verb, or the entry check exporting before it commits), validate the staged copy against it, and
  commit the validated bytes, additions included, so the commit integration Step 1 makes always carries the stored
  spec's current text. Have it read the current Candidate's publication boundary first and refuse while a
  pre-publication step is owed.

- _Captured during:_ the `prepare-review-copy` Errand's review, 2026-12-07.

### `[ ]` **Publish the local head before integration reopens a closed PR**

- _Created:_ `2026-12-15`
- _Id:_ `476261ea`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

When integration reopens a closed pull request, reviewers can be sent back to the old commit while newer fixes and spec
updates are still local.

- _Observation:_ after `arc reopen` closes a work unit's PR (its default), the next integration entry resolves the
  change request with `arc review change-request resolve`, which maps a `CLOSED` request to `closed-unmerged` with no
  comparison of its head against the local head (`src/scripts/review-gate/change-request.ts`). Integration Step 1's
  resume table then reopens the PR straight into review, so commits made after the reopen (task fixes, a refreshed
  review copy) are not pushed first and review resumes against the PR's earlier head. A reopen with `--keep-pr`
  instead stops as `ambiguous` with a push remedy. A spec review copy refreshed at an unchanged head is never committed
  on either route: a retained PR at the local head resolves as `open`, integration commits the copy only before its
  first push, so review sees the earlier copy, and the still-staged refresh later makes Step 7's `git rm` refuse
  (reproduced). Found by the fix checks of the `prepare-review-copy` Errand's review (F9 in the first, F8 in the
  second).

- _Approach:_ compare the closed request's head with the local head, and give Step 1 a publish-and-confirm route before
  reopening or reusing a request when they differ or a review-copy refresh is staged, keeping the reopen idempotent on
  retry.

- _Captured during:_ the `prepare-review-copy` Errand's review, 2026-12-07.

### `[ ]` **Keep attestation's unchanged write-back from overwriting a newer boundary**

- _Created:_ `2026-12-15`
- _Id:_ `ca5d073e`
- _Kind:_ `Fix`
- _Area:_ `Review`

If a session changes a Candidate's integration boundary while an unchanged attestation is finishing, the attestation can
leave the new Candidate paired with the old boundary.

- _Observation:_ after an `unchanged` attestation, `attestCandidate` (`handlers/lifecycle-delivery-review.ts`, the
  block after the result is built) rereads the integration boundary and, when it differs from the result, writes the
  result back with the version it just read, so the version check always passes. A guarded re-root that lands between
  the attestation's own write and that reread is replaced by the older Candidate's publication boundary, leaving the
  new Candidate paired with the old boundary. Reproduced by a probe in the `shipped-publication-refresh` review's first
  pass; the write-back predates that Errand and also serves Integrating units.

- _Approach:_ write back only against the version the attestation itself produced, or drop the write-back where the
  store write already persisted the locus; cover it with a test that interleaves a re-root.

- _Captured during:_ the `shipped-publication-refresh` Errand's first complete review pass (deferred finding F1).

### `[ ]` **Carry an archived checkout's generation through review and integration when a live unit reuses its slug**

- _Created:_ `2026-12-15`
- _Id:_ `4ec9e4a5`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

When a live unit reuses an archived unit's name, a session in the archived checkout can hit refusals because review and
integration commands look up the live unit.

- _Observation:_ `arc integrate checkpoint <slug>` and `arc review pre-publication <slug>` bind their work unit through
  `resolveNamedReviewWorkUnitInvocation` (`scripts/review-gate/runtime/review-work-unit.ts`), which reads the slug alone
  (`readWorkUnit(store, name)`), so when a new live unit reuses an archived, still-unmerged unit's slug, they select
  the live unit from the archived checkout and stop (`lifecycle-incomplete`, "No managed Candidate record exists").
  `arc publish <slug>` and `arc reopen <slug>` read the slug alone too (`resolvePublicationTarget` in
  `handlers/lifecycle.ts`), while attestation binds the checkout's own generation, so sequential commands in one
  checkout can target different generations. Every case ends in a refusal rather than a write to the wrong unit.
  Reproduced by probes in the `shipped-publication-refresh` fix check and second complete pass; a publish-only marker
  binding was tried there and cut back, because it left the commands disagreeing (uppercase marker UID, branch-only
  link). On `main`, a hand-edited uppercase marker UID also makes `arc attest --json` throw a raw `ZodError`
  (`readMarkedDeliveryWorkItem`'s `OwnerIdentitySchema.parse`), since the marker reader accepts any UUID and the store
  only a lowercase one.

- _Approach:_ bind the checkout's own generation in the shared resolvers (`resolveNamedReviewWorkUnitInvocation` and
  `resolvePublicationTarget`) when no generation is selected: the marker's UID, else the branch link (as attestation's
  `resolveOwnedCandidateGeneration` does), so every command agrees; cover it with a namesake e2e from an archived
  singleton's stale publication through `arc integrate merge`.

- _Captured during:_ the `shipped-publication-refresh` Errand's fix check (deferred finding).

### `[ ]` **Bind integration readiness to the committed head, not an index that recreates the Candidate's older subject**

- _Created:_ `2026-12-15`
- _Id:_ `4628d99d`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

After merging a base that changed the same file, a session that stages the old contents can be told the committed
version is ready even though its publication is stale.

- _Observation:_ the effective-target projection (`lib/work-unit/git-candidate-effective-target.ts`, the staged fast
  path) accepts a staged subject that is current with the Candidate record before it compares the committed head. With
  an overlapping file's pre-merge content restored into the index and working tree after a typed base merge, attestation
  keeps publication and `arc integrate checkpoint` returns `ready`, although the pushed head carries the base's line;
  clearing the reversal makes the same head stale again. Integrating units take the same path; Shipped units reach it
  through the publication refresh. Reproduced by a probe in the `shipped-publication-refresh` Errand's second complete
  review pass.

- _Approach:_ have readiness (and the refresh's kept publication) bind the committed head's subject, or refuse when the
  index and the committed subject differ, with a test that stages the pre-merge copy after an overlapping base merge.

- _Captured during:_ the `shipped-publication-refresh` Errand's second complete review pass (deferred finding).

### `[ ]` **Require evidence that a Shipped work unit was published before `arc publish` resumes it**

- _Created:_ `2026-12-15`
- _Id:_ `4636ef33`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

When someone publishes a private unit archived at readiness, ARC can treat it as a resumed publication and skip the
reconciliation required the first time.

- _Observation:_ `arc publish` resumes a Shipped unit's publication from a stored `candidate-publish-ready` boundary
  (`lib/work-unit/verbs/publish-store.ts`, `inspectPublication`) without checking that the generation ever crossed
  publication. A private unit archived straight from Active at readiness takes the same resume on a direct
  `arc publish` and persists `publication-pending` without first publication's reconciliation. Both archive
  transitions (from Active and from Integrating) write the same Shipped metadata, and no durable per-generation record
  shows that a unit was published. Reproduced by a probe in the `shipped-publication-refresh` Errand's second complete
  review pass.

- _Approach:_ decide which durable fact proves prior publication (for example a record written at first publication)
  and refuse the Shipped resume without it, with a refusal test for a unit archived from Active.

- _Captured during:_ the `shipped-publication-refresh` Errand's second complete review pass (deferred finding).

### `[ ]` **Skip a fan-out sibling's tracked-state check while its HEAD has not moved**

- _Created:_ `2026-12-15`
- _Id:_ `66d98e09`
- _Kind:_ `Improve`
- _Area:_ `Storage and sync`

People saving changes wait for a repeated Git check in every current sibling checkout, and with enough checkouts the
refresh exceeds its time limit.

- _Observation:_ every fan-out visit to a current sibling runs a tracked-state `git` check in that checkout before its
  refresh, 7–13 ms of the 18–33 ms each sibling costs, on every write. The cost grows linearly with current checkouts:
  at about 25 ms a sibling, a write passes the 750 ms fan-out bound at roughly 25 current checkouts.

- _Approach:_ record the HEAD each sibling's last check passed at, and repeat the check only when the sibling's HEAD
  has moved since; a switched branch still gets checked.

- _Files:_ `lib/store/projection/fan-out.ts`, `lib/store/projection/index-schema.ts`.

- _Constraint:_ an unmoved `HEAD` alone does not show the check would still pass: a replacement ref can change the
  tree that commit reads as, and `findTrackedStateRoots` reads `HEAD^{tree}` without disabling replacement objects.
  From `store-cross-call-sharing`'s design review, pass 1 (finding F20, deferred here; Owner, 3:51 pm CT 2026-12-08).

- _Captured during:_ the `write-fan-out-attribution` Errand (`199f0f58`); probe evidence in
  `runs/write-fan-out-attribution/FINDINGS.md`, cause 3.

### `[ ]` **Rename the review-gate module for the architecture that remains**

- _Created:_ `2026-12-15`
- _Id:_ `e7486ae8`
- _Kind:_ `Improve`
- _Area:_ `Review`
- _Waits on:_ the `review-protocol-alignment` cohort

Developers working on review code still encounter the old review-gate directory name, which refers to a retired gate and
clashes with ARC's current use of the word.

- _Decided:_ rename the directory only. A vocabulary-wide rename would conflict with every open review branch.

- _Concern:_ `src/scripts/review-gate/` now contains review architecture after the required-status gate was retired;
  its name collides with ARC's technical use of “gate” and deepens with every new module.
- _Approach:_ settle directory-only versus vocabulary-wide rename scope, then sequence the mechanical move after
  `review-protocol-alignment` so in-flight branches do not all conflict on imports and paths.

### `[ ]` **Let projection view selection answer per owner, so one malformed unit doesn't hold another's departure**

- _Created:_ `2026-12-15`
- _Id:_ `4aac73d0`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`

People can still see files for a unit that left their view if a different unit has a conflict or an unreadable record
when both are refreshed together.

- _Observation:_ When a write fan-out re-plans several owners together and one of them has a conflicted or malformed
  primary, `selectProjectionView` returns `unavailable` for the whole selection. `placementKnown` in `desired-paths.ts`
  then treats every re-planned owner's view membership as unknown, so a healthy peer that has left the view (handed to
  another owner, for example) keeps its files laid until the other unit's conflict clears. Before
  `write-fan-out-attribution`, selection read the whole active inventory, so any malformed active unit held every
  departure; that Errand narrowed the hold to malformed units in the same re-plan without removing it.

- _Approach:_ Have view selection return a verdict per owner (included, excluded, unknown) in place of one
  all-or-nothing `unavailable`, and have `placementKnown` hold only owners whose verdict is unknown. Test at the
  planner: re-plan a conflicted owner and a healthy owner leaving `mine` together; the healthy owner's removal is
  planned while the conflicted owner's paths hold.

- _Files:_ `packages/arc-framework/src/lib/store/projection/view-selection.ts`, `desired-paths.ts`,
  `refresh-owners.ts`; tests in `__tests__/unit/store/projection/view-selection.test.ts` and
  `__tests__/integration/store/projection/refresh-placement-availability.test.ts`.

- _Captured during:_ `write-fan-out-attribution`, fix check round 1 (finding F3, rejected there as pre-existing and
  narrowed by that change).

### `[ ]` **Hold a renamed cohort's former path while its listing is incomplete**

- _Created:_ `2026-12-15`
- _Id:_ `ad337d50`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`

After a cohort is renamed, someone browsing the backlog can find the renamed document under its old path until a later
refresh if the listing omits the document.

- _Observation:_ When a cohort is renamed (for example `group` to `root`) and its owner listing comes back without the
  cohort document, the write fan-out keeps the write queued at the document's former path
  (`.arc/backlog/planned/group/cohort-group.md`), and the incomplete listing skips that path's cleanup. A read by the
  cohort's identity then supplies the renamed document, so its content lands under the former name until a later
  refresh repairs it. The base behaves the same; the guard for an unreadable work-item primary does not reach cohorts,
  whose document is their primary.

- _Approach:_ In the owner re-plan, hold a cohort owner's indexed paths (no write, no removal) while its listing is
  incomplete, as a work item listed without its primary already is. Test at the planner: rename a cohort with its
  listing omitting the document; the former path is neither written nor removed, and the next refresh after repair
  converges.

- _Files:_ `packages/arc-framework/src/lib/store/projection/desired-paths.ts`, `refresh-owners.ts`, `refresh-plan.ts`;
  tests in `__tests__/integration/store/projection/refresh-placement-availability.test.ts` or a planner unit test.

- _Captured during:_ `write-fan-out-attribution`, review pass 2 (finding F2, rejected there as pre-existing and outside
  that change).

### `[ ]` **Key the documented-command check's dormant list by file and command, not line**

- _Created:_ `2026-12-15`
- _Id:_ `0325d0f2`
- _Kind:_ `Improve`
- _Area:_ `Tests and CI`

When an edit only shifts the line of a dormant command, contributors can pass `test:changed` and then fail the
documented-command check in the integration suite.

- _Observation:_ `integration/command-surface-documentation.test.ts` pins each dormant emitted command as
  `<file>:<line>: <command>` (`DORMANT_EMITTED_COMMANDS`). An edit that only shifts a line in one of those files fails
  the integration tier, which `test:changed` never selects, so the failure surfaces late. In `cutover-notes-removal` a
  deletion in the save/load module moved its entry's line, and only the integration content tier caught it.

- _Approach:_ match dormant entries on file and command, keeping the count, so moving code does not fail the check.

- _Files:_ `packages/arc-framework/__tests__/integration/command-surface-documentation.test.ts`.

- _Captured during:_ `cutover-notes-removal`'s deferred-review batch (Owner, 2026-12-08).

### `[ ]` **Run the harness vendor's prompt audit over the shipped rules and skills as a cross-check**

- _Created:_ `2026-12-15`
- _Id:_ `d921c77a`
- _Kind:_ `Find out`
- _Area:_ `Guidance and skills`

The guidance team has yet to learn which lines in the shipped rules and skills the vendor's prompt audit would classify
differently from ARC's own audit.

- _Observation:_ Anthropic's post "Unhobbling agent harnesses" (2026-12-08) names an audit command for instruction
  files, `/doctor prompt-audit` in Claude Code; the guide it follows is present in the installed `claude-api` skill
  (about 96 KB). It reads each file, blames each emphatic or prohibitive line in Git, classes every line, and
  writes a report with a proposed diff. It applies nothing unless asked. The guidance audit classed the same files
  line by line, so this is a second classifier over the same text, and the lines where the two disagree are the
  useful output.
- _Approach:_ in a session of its own on Opus, run it over the shipped `DEV-RULES.ARC`, `AGENT-BRIEF.ARC`,
  `STRATEGY-INDEX` and the fourteen skill bodies, targeting the Opus model. Apply nothing. Compare its findings with
  the guidance audit's class table and report only the disagreements, each with the line and both readings. Read it
  with three limits in mind:
    - it is tuned to one vendor's current models, so "the model no longer needs this" says nothing about a headless run
      on another vendor's model or about other installations' models;
    - its own keep list says never to cut for size alone, to keep reasons, exact scripts for fragile operations and
      approval stops a person set on purpose;
    - its proposed diff is a hypothesis to test, by its own Step 7, not a change to land.
- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), at the Owner's direction.

### `[ ]` **Write the store suites' backing pointers through the production writer**

- _Created:_ `2026-12-15`
- _Id:_ `6953616a`
- _Kind:_ `Fix`
- _Area:_ `Tests and CI`

People running the store tests on Windows see assertions fail and simulated pushes miss their destination because test
fixtures leave doubled backslashes in repository paths.

- _Observation:_ 18 store test files and helpers write `storage.backing_repository: ${JSON.stringify(path)}` into
  `arc-config.yml`. ARC's reader strips one pair of quotes and unescapes nothing (`writeBackingRepository`,
  `status-reader.ts`), so on Windows each such pointer keeps doubled backslashes: remote-URL, remedy and migrate
  assertions fail, and push interceptions on the destination path miss. Native Windows run `arc-offload` `1479f21c`
  fails `store-ref-follow-copy-handoff.test.ts` 24 of 24, its fresh first case included (pointer at line 63), and the
  copy suite's `missingSourceFixture` case (`helpers/store/leave-source.ts`); `main`'s nightly Full portability run
  `48028489830` fails the follow suite 24 of 24.

- _Approach:_ write each pointer with `writeBackingRepository` and read it back where a test compares it, as the
  late-follow fixture in `helpers/store/follow.ts` now does (`b596d423`), then re-run the affected suites with
  `arc-offload --runner desktop-windows`. Some cases also reach the 30-second limit on Windows, which this may not
  clear.

- _Files:_ under `packages/arc-framework/__tests__/`: `helpers/store/follow.ts`, `follow-account.ts`,
  `leave-source.ts` and `remote-move.ts`; `integration/store-ref-follow-*.test.ts`, `store-ref-leave-*.test.ts`,
  `store-ref-backing-repoint.test.ts`, `store-ref-remote-delete.test.ts`, `store-remote-command.test.ts` and
  `prepared-repository.test.ts`.

- _Captured during:_ `git-read-reuse`, the Windows check of its late-follow fixture reuse.

### `[ ]` **Say in `arc decompose` that `direct-member` placement means no cohort**

- _Created:_ `2026-12-15`
- _Id:_ `2f41eed5`
- _Kind:_ `Improve`
- _Area:_ `Guidance and skills`

When authors split work from a unit in a cohort, the placement choices can lead them to create the new unit outside that
cohort and need another approval to move it.

- _Observation:_ a cut map's `placement: { kind: "direct-member" }` places the one new member outside any cohort
  (`planDecomposeTopology` returns `memberCohort: null`), also when the origin is itself a member of a cohort. The
  name reads as "a direct member of the origin's cohort". Placing a new member beside an origin in its existing
  cohort takes `{ kind: "cohort", cohort: "<existing path>" }`, which neither the schema from `arc schema get
  cut-map` nor `assess-boundary-fit`'s output section says.

- _Observation:_ in `local-review-default`'s extraction on 2026-12-08 the stub was created with no cohort and
  needed a revision round, with its own approval, to move it into `review-right-sizing`.

- _Approach:_ describe each placement kind in the schema and in the method's output section, including which one
  reuses an existing cohort; or have the additive batch report the member's resulting cohort so a wrong choice shows
  before authoring.

- _Files:_ `packages/arc-framework/src/lib/decompose/topology.ts`, `cut-map-authoring.ts`,
  `arc/system/methods/assess-boundary-fit.md`, `arc/system/workflows/arc/work-unit-lifecycle/decompose-work-unit.md`.

- _Captured during:_ `local-review-default` draft-design, at handoff, 2026-12-08.

### `[ ]` **Find why stage verbs print a repair line for other worktrees while succeeding**

- _Created:_ `2026-12-15`
- _Id:_ `a8d97873`
- _Kind:_ `Find out`
- _Area:_ `Storage and sync`

Sessions changing a unit's stage or other settings see repeated repair messages for other checkouts even when the
commands succeed, and the reason remains unknown.

- _Observation:_ friction, factual. On 2026-12-08 `arc set-class`, `arc repoint-design` and `arc set-stage` each
  printed "Other worktrees refresh at their next command; repair the reported destination and retry" several times
  and then succeeded; the checkout's own projection read ready. The cause was not read, and the line reads as a
  failure with a remedy.

- _Approach:_ reproduce from a planning checkout with several sibling worktrees; either fix the refresh that fails
  or word the line as the notice it is.

- _Captured during:_ `review-orchestration-right-sizing`'s draft-design, 2026-12-08.

### `[ ]` **Leave the unit's notes out of a fix-check round's supplied artifacts**

- _Created:_ `2026-12-15`
- _Id:_ `34a93ee9`
- _Kind:_ `Improve`
- _Area:_ `Review`

When a fix-check runner receives notes containing the review's prior conclusions, it can mark its report as lacking
independence and leave the Owner to decide whether it counts.

- _Observation:_ Fold verification supplies a fix-check round with every changed planning artifact, and a work unit's
  notes record the review loop's own approvals, verified figures and conclusions. A headless fix-check runner then
  labels itself `separation-failure` under source-grounding's rule: twice in `git-read-reuse`'s spec loop
  (2026-12-07), each needing an Owner decision to count the report. Leaving the notes out of the round's clone, and
  saying so in the brief, gave `independent` runs in the three rounds after.

- _Approach:_ Have `adversarial-review`'s fix-check context rule leave the notes out of a round's supplied artifacts
  (or supply only their non-loop content), and have the brief name them as outside the round. The kept reviewed
  versions can still copy the notes for the author's own diffing.

- _Captured during:_ `git-read-reuse` create-spec, spec review loop 1 (Owner-approved capture, 2026-12-07).

### `[ ]` **Probe the range a hosted provider says it reviewed**

- _Created:_ `2026-12-15`
- _Id:_ `a0b86a2b`
- _Kind:_ `Find out`
- _Area:_ `Review`

When a pull request's base changes and then returns, ARC can credit a hosted review while the team still has no way to
tell whether the provider saw the credited diff.

- _Observation:_ `review-orchestration-right-sizing` keeps a stated limit on crediting a hosted read (its draft, § Design,
  After the head moves, The fourth limit): where the three observed conditions pass, ARC still cannot see which base the
  provider read, so a base rewound and returned, a pull request retargeted and returned, or a provider that began
  reading before its request can leave a read credited with a diff it was not shown. CodeRabbit's summary names a range
  ("between X and Y"); `summaryCompletesHead` reads only its right end, and nothing in the tree says what its left end
  is. Codex's receipt names no range. A stated range is the only witness found for that limit, and no unit builds it.

- _Approach:_ Read what CodeRabbit's left end is on a full review and on an incremental one, from live pull requests.
  If it is the head's merge base on a full review, say whether a receipt whose left end differs from the hosted read's
  diff base could be refused as a starting point, and what Codex offers in its place. The result goes to the Owner as
  the limit's route to closing; the probe decides nothing. A range closes the limit only if it is bound to the result
  credited on every result path: CodeRabbit's is read on its summary-clean path only today, and its findings and
  approval paths extract none (narrow check 3, finding 4).

- _Captured during:_ `review-orchestration-right-sizing`'s `create-spec`, the second narrow check of the open
  question's answer (the Owner, 2026-12-08, 8:29 pm CT).

### `[ ]` **Session start omits the inbox probes where its schema requires them, when the checkout-identity probe fails**

- _Created:_ `2026-12-15`
- _Id:_ `ea5e814b`
- _Kind:_ `Fix`
- _Area:_ `Session start and status`

When startup knows the session's identity but cannot identify its checkout, the session can get a status response
missing the inbox and Errand checks its format requires.

- _Observation:_ At `9b622b2c03`, `runSessionInitStatus` (`commands/status/run.ts`) publishes the checkout identity as
  `primary` when the `worktreeIdentity` probe fails. It gates `errandSweep` and `inboxState` on `primaryIdentity`,
  which needs that probe to succeed, so both slots are left out. `commands/status/schema.ts` requires both whenever
  the identity is known and the published checkout is primary (`requireExactPresence` with
  `identityKnown && primaryCheckout`). So with a known identity and a failed probe the envelope appears to fail its
  own schema. The landed test for that failure (`run.test.ts`, "runs the primary-only scans on the primary coerce of
  an unresolved worktree identity") asserts the schema only when the identity is null. Read at source, not run.

- _Approach:_ Reproduce first, with a known identity and a failing probe. Then either let the schema admit the
  omission, which it cannot derive from the published identity today, or publish an identity the schema can tell
  from a real primary.

- _Files:_ `packages/arc-framework/src/commands/status/run.ts`, `packages/arc-framework/src/commands/status/schema.ts`,
  `packages/arc-framework/__tests__/unit/status/run.test.ts`.

- _Captured during:_ `store-cross-call-sharing` draft-design, design review pass 2, its finding on the personal
  reference slot.

### `[ ]` **Have `arc wu reconcile --apply` observe the transition records its plan relied on**

- _Created:_ `2026-12-15`
- _Id:_ `85ae5d05`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

A person applying a work-unit reconciliation can commit edits based on a transition record that changes or disappears
while the command runs.

- _Observation:_ `arc wu reconcile --apply` guards only the unit's own records (`acquireLifecycleRecords`); it reads
  transition records apart from them (`storeLineageEnumeration`) and guards none. A transition record its plan read
  that changes or goes missing in the seconds the apply runs is not detected, and the apply lands the edit its plan
  made from the record as read. An apply with nothing to write revalidates only the plan's own records
  (`applyStoreCurrentWuReconcile`). This is today's behavior, stated as a limit in `store-cross-call-sharing`'s draft
  (D17), which names this capture as its route to closing.

- _Approach:_ that unit's decision 47, as decided on 2026-12-08: "`arc wu reconcile --apply` observes the transition
  records its plan relied on. They join the record versions its write already carries (`observations`), so a
  transition record or former name that changes between its read and its write refuses the write."
  `PreparedLifecycleWrite.observations` are checked inside the batch's admission (`checkRecordObservations`, refusing
  `version-conflict`); an observation needs its owner's UID (`observationReference`), which every transition record
  has (`lineage/<uid>.json`). An apply with nothing to write needs the same check without a write. A transition
  record's version covers only its own blob (that unit's decision 70), so a change to a unit's former names or current
  name alone moves no version: closing that part takes a guard that compares the registry entry beside the record's
  version, as an observation already compares a record's conflicts.

- _Scope:_ decision 71 (2026-12-09) withdrew 47 from `store-cross-call-sharing` after its review found the guard
  covered only an apply that writes; that unit keeps today's behavior. The project loses nothing it has today and
  gains the guard when this capture is built. The drain may find it a work unit rather than an Errand.

- _Captured during:_ `store-cross-call-sharing` draft-design, third review loop, pass 4.

### `[ ]` **Decide how `arc-config.yml` reads a double-quoted Windows path**

- _Created:_ `2026-12-15`
- _Id:_ `574bc228`
- _Kind:_ `Find out`
- _Area:_ `Setup and config`

Windows users who double-quote a repository path in `arc-config.yml` get doubled backslashes back, and whether Git and
the store reach the intended repository is unresolved.

- _Decided:_ check on Windows what the doubled path reaches first; the choice depends on it.

- _Observation:_ `parseArcConfig` (`src/lib/config/index.ts`) strips a value's surrounding quotes the way the shell's
  `sed` does and unescapes nothing, so a hand-written `storage.backing_repository: "C:\\Users\\…"`, valid YAML for
  `C:\Users\…`, reads back with doubled backslashes. Windows collapses repeated separators, so the path may still
  resolve; whether Git and the store then reach the intended repository is this capture's first question. ARC's own
  writer, `writeBackingRepository` (`src/lib/config/status-reader.ts`), writes the value single-quoted and round-trips.
  Found when `store-ref-follow-copy-handoff.test.ts` failed at nightly run `48270535003` (2026-12-09): its fixture writes
  the pointer as `JSON.stringify(path)`. That fixture failure is `ci-cross-platform-hardening`'s (its draft, S4), so no
  test waits on this capture.
- _Approach:_ first check on Windows what the doubled path reaches. Then decide whether the reader unescapes a
  double-quoted value as YAML does, refuses one with a backslash escape and names the single-quoted form, or keeps the
  shell's reading and documents it; the shell-side readers that `parseArcConfig` mirrors move with it.
- _Captured during:_ `ci-cross-platform-hardening` draft-design, 2026-12-09.

### `[ ]` **Give arc-framework its own chunk guard for chunked reviews**

- _Created:_ `2026-12-15`
- _Id:_ `f11f9f52`
- _Kind:_ `Improve`
- _Area:_ `Review`
- _Waits on:_ `chunk-scope-binding`

When a review is split into chunks here, a changed declaration and the changed code that uses it can land in separate
chunks without any reviewer seeing both.

- _Observation:_ `chunk-scope-binding`'s success signal accepts a chunked partition only after the project's guard has
  checked it, but this repository declares no guard: `.arc/system/arc-config.yml` has no `review.chunk_guard`, and
  `scripts/review-projection.sh` checks only file ownership for projections. The unit's driver stays language-neutral
  and runs a project-declared command, so the guard is project-side work, not part of that unit (its independent design
  review, pass 1, finding F15). Until a guard is declared, a chunked run here records "closure not checked": a changed
  declaration and its changed consumer can sit in different chunks with no reviewer seeing both.
- _Approach:_ A project script that takes a chunked partition and the prepared target as JSON on standard input, and
  returns the cross-chunk TypeScript import edges and any leak (a changed consumer whose changed declaration sits in
  another chunk without an annotation) as JSON on standard output, saying what it covered; `review.chunk_guard` declared
  in `arc-config.yml`; tests. About 300–500 lines. Write it fresh: the prototype guard from `storage-ref-backend`'s
  review lives outside both repositories and is not arc-framework's own work to port. The input and output shapes are
  `chunk-scope-binding`'s guard contract, settled in its spec, so this opens after that spec is approved and lands
  before that unit's first chunked run. The Owner agreed on 2026-12-09, 8:13 am CT, in `draft-design.CSB`.
- _Captured during:_ `chunk-scope-binding`'s independent design review, pass 1, relayed by project-manager.ARC,
  2026-12-09.

### `[ ]` **Make the package-sync output carry the two-copy model, then cut § Package-Project Sync's description**

- _Created:_ `2026-12-15`
- _Id:_ `8dd73ce4`
- _Kind:_ `Improve`
- _Area:_ `Checks and hooks`
- _Waits on:_ `55108b6a`

Contributors who copy a project file back into the package get no warning from the package-sync check, whose output also
omits the manifest it uses.

- _Decided:_ check the reverse copy too, since that is the mistake the rule warns about.

- _Observation:_ `check-package-sync`'s failure for a byte-identical configurable copy explains the two copies and
  the recovery, but the rule section still describes the copies, what the pre-commit hooks catch, the manifest and the
  claims table. The check says nothing about the manifest it reads, and a copy from `.arc/` into the package passes
  unchecked.

- _Approach:_ Decide whether the reverse copy should be checked, have the output name the manifest and claims table
  where it uses them, then cut what it then says. The npm-spike warning has no check and stays. Cuts about 700 bytes
  from what every session loads.

- _Sequencing:_ After the passing-warning fix for `check-package-sync` and after `naming-conventions` lands. It edits
  `DEV-RULES.PROJECT`, so it runs one at a time with the other check-text captures.

- _Captured during:_ the check-description cuts (`a2bf4456`), probing at `a51edea99e`.

### `[ ]` **Keep machine-local paths out of the review prompts ARC keeps in the personal store**

- _Created:_ `2026-12-15`
- _Id:_ `293f4526`
- _Kind:_ `Fix`
- _Area:_ `Review`

When a kept review brief names paths on the author's machine, saving and syncing the brief publishes those paths to the
personal store, where edits leave them in history.

- _Decided:_ prompts cite only paths inside the reviewer's copy, with evidence copied in. What is already published
  stays in history.

- _Observation:_ `adversarial-review.md` § Kept prompts and reports keeps each look's exact prompt in the identity's
  scratch folder, which is saved to the personal ref and published at `arc sync`. A delegated reviewer's brief
  naturally cites paths on the authoring machine: the remote tip of that ref already holds 120 files containing such
  paths, most of them kept review briefs. The host rule is that published files never cite a path on this machine. A
  stored file cannot be removed (inbox `500576ea`), and an edit leaves the original in the ref's history, so once a
  brief is saved the paths stay. Automatic write-back saves a kept file as soon as it is written, so there is no window
  to check it first (`5913557d`, `9413a4f1`).
- _Approach:_ have briefs cite only paths inside the reviewer's clone, with evidence copied in, and say so in the
  method's kept-prompts rule or in the delegation route's brief headings; or withhold machine-local paths from the kept
  copy, keeping the exact brief beside the run's evidence. Decide which before changing either.
- _Captured during:_ `chunk-scope-binding`'s draft design, 2026-12-09; agreed with the Owner at 8:32 am CT. Its
  pass-1 brief was stored with two such paths, left in place since the same kind of path is already public.

### `[ ]` **Share one snapshot-view load between view selection's two listings**

- _Created:_ `2026-12-15`
- _Id:_ `2c9b393d`
- _Kind:_ `Improve`
- _Area:_ `Storage and sync`

When someone refreshes the cohort view or refreshes after an incomplete plan, listing work units and Errands loads the
same store snapshot twice.

- _Observation:_ In the cohort view, or after an incomplete re-plan, `readViewInventory`
  (`lib/store/projection/view-selection.ts`) takes a version and lists active work units and active Errands at it. Each
  listing loads that version's snapshot view separately (`listSnapshotRecords` calls `snapshotView`), about 130 ms
  apiece on a 177-ref store (measured 2026-12-08). `store-cross-call-sharing` dropped this from its spec at Gate 1
  (decision 81): no measured run reaches the path (the default view is `mine`), and how a `Pick<Store, "list" |
  "version">` source would hand over one held view is unsettled.
- _Approach:_ Hold the anchor's loaded view for `readViewInventory`'s own call and list both kinds from it. A listing
  that finds the store moved reloads it at the new location, as `restartOnVanishedStore` does today. Settle the
  interface first, for example an optional batched listing on the store contract as `readMany` is offered, and weigh
  that against about 130 ms in a non-default view. It touches the store contract, so the drain may re-triage it as a
  work unit.
- _Captured during:_ `store-cross-call-sharing` create-spec, Gate 1 (2026-12-09).

### `[ ]` **Say how to go on when a CLI version change refuses a finished local review**

- _Created:_ `2026-12-15`
- _Id:_ `c1d31655`
- _Kind:_ `Improve`
- _Area:_ `Review`

If the ARC version changes before a finished local review is submitted, the session gets a refusal with no recovery
instructions and can end up repeating the review.

- _Observation:_ `arc review local prepare` binds the review to `arc-cli/<version>` (`local-prepare-composition.ts`). If
  the CLI's version changes before the finished result is submitted, `arc review local attest` refuses with "local
  review attestation authority mismatch" and no remedy (`local-attest-command.ts`). The way on exists but nothing says
  so: the same prepare request again rebinds the operation to the new version, and the finished result is then accepted.
  Prepare itself answers `launch-review`, which `code-review.md` takes as an order to run the evaluator again, so a
  person repeats a review they already have. Any version change does this; the package version has been `0.1.0` since
  April, so the first release that changes it brings the case.
- _Approach:_ Where only the runtime identity differs, give attest's refusal a remedy: rerun prepare with the same
  request, then submit the same result for the same operation. Cover it with a test that changes the version between the
  evaluator's finish and attest, with one evaluator run; `local-prepare-member.test.ts` already covers the rebinding.
- _Files:_ `packages/arc-framework/src/scripts/review-gate/runtime/local-attest-command.ts`,
  `packages/arc-framework/src/handlers/review.ts`
- _Captured during:_ `frontline-lane-removal`'s fifth design review, its fix check (the Owner, 2026-12-10, 12:51 pm CT)

### `[ ]` **Have the portability verdict check a new test file's failures against main's known failure text**

- _Created:_ `2026-12-15`
- _Id:_ `cfe47a83`
- _Kind:_ `Fix`
- _Area:_ `Tests and CI`

When a new test file hits a known platform failure, the portability verdict can blame the branch and leave CI readers to
compare logs by hand.

- _Observation:_ `npm run -s portability:verdict` calls every failing case in a test file the branch added the
  branch's, from the added-files set alone (`portability-verdict.ts`, `addedFiles`), even when the case fails with a
  signature `main`'s nightly already shows in other files. In `review-evaluator-isolation`'s Phase 1 dispatch (run
  48654780207, attempt 2, Windows) all 18 "branch's" cases in the new `review-evaluator-disclosure.e2e` failed in
  `arc review local prepare` with Git's "Filename too long", which `main`'s nightly 48514273673 shows in
  `review-candidate-supersession.e2e` and `candidate-lineage`. Telling them apart took reading both job logs by hand,
  and a reader who trusts the label would treat a pre-existing platform defect as the branch's.
- _Approach:_ For a case in an added file, compare its normalized failure text with the nightly run's failures in
  any file, and report a match as its own label (or as unattributed, naming the matching nightly case) rather than
  the branch's; the text comparison the rules already ask the reader to make for a case failing on both becomes the
  script's for this case.
- _Captured during:_ `review-evaluator-isolation`, reading Phase 1's portability dispatch (Owner-approved capture,
  2026-12-11).

### `[ ]` **Move the passing tests' own fakes to the shared fake writer, so each fake runs on Windows**

- _Created:_ `2026-12-11`
- _Id:_ `bd0ccfc3`
- _Kind:_ `Fix`
- _Area:_ `Tests and CI`
- _Waits on:_ `ci-cross-platform-hardening`

People running some passing tests on Windows get results from real programs because Windows cannot launch the stand-ins
those tests were meant to use.

- _Why it waits:_ waits on `ci-cross-platform-hardening`, which adds the shared fake writer in `__tests__/helpers/`; it
  runs once that unit lands (Owner, 2026-12-11, 8:22 am CT).
- _Observation:_ about 44 test files that pass on Windows write their own fake programs: an extensionless script made
  executable with `chmod` and found through a `PATH` joined with `:`. Windows cannot launch such a script and does not
  read `:` as a separator, so the fake never runs there and the real program answers; each such test proves less on
  Windows than it says. `ci-cross-platform-hardening`'s shared writer adds a `.cmd` launcher beside each fake and joins
  `PATH` with `path.delimiter`, but moves only the failing files and the shared helpers to it.
- _Approach:_ sweep for test files that still write an executable script outside the shared writer, move their fakes to
  it and their `PATH` joins to `path.delimiter`, and run the moved files on Windows through the phase-close dispatch. A
  test that then fails on Windows is read as any new failure: fixed, or listed with a capture. A faked `git` that the
  product writes its store through may meet execa's refusal of a line break to a `.cmd` (that unit's spec,
  `fake-program`).
- _Captured during:_ `ci-cross-platform-hardening`'s spec review, pass 1 (F14).

### `[ ]` **Reconcile an overlapping base before an Errand's merge ask, so one approval covers the head that lands**

- _Created:_ `2026-12-15`
- _Id:_ `28555792`
- _Kind:_ `Improve`
- _Area:_ `Errands and inbox`

When an Errand and its base change the same file, the merge can refuse after approval, leaving the Owner to approve
again and the session to wait for fresh CI.

- _Observation:_ `run-errand` Step 5 composes the merge request from any `clean` or `reconcile` drift verdict,
  whatever its overlap. When base changed a path the Errand also changed, `arc errand merge` then refuses with
  `reconcile-base` ("overlapping base paths require an ordinary base reconcile"), even where Git merges cleanly. The
  typed base merge makes a new head, which voids the accepted review stop and the exact-head merge approval, so the
  Owner is asked twice and the session waits for CI at the new head. On #1507 (2026-12-11) drift read `reconcile` /
  `overlapping` (`cli.ts` only) when the ask was composed; the second ask and its CI cost about 35 minutes for a
  branch whose own diff was unchanged.

- _Approach:_ when drift reads `reconcile` with substantive overlap, run the typed base merge and its gates before
  composing the stop offer and the merge request, so the ask names the head that lands; or have the drift reading say
  that the merge verb will refuse. Check coupling with `review-orchestration-right-sizing` at the drain: its draft
  (§ The Owner-accepted stop; An accepted stop's base) ends a stop at a base merge its ask did not cover and reconciles
  base first.

- _Captured during:_ `projection-rebuild` (#1507) integration.

### `[ ]` **Have a bare `arc base merge` name where its two object IDs come from**

- _Created:_ `2026-12-15`
- _Id:_ `024c8c08`
- _Kind:_ `Improve`
- _Area:_ `Design-unit lifecycle`

When someone runs `arc base merge` without options, neither the refusal nor the help tells them where to get the
required base and head IDs outside integration.

- _Observation:_ `arc base merge` run without options, as handoff notes write it, stops on the argument parser's
  "required option '--expected-base <oid>' not specified" with no remedy. The help text says only "approved by the
  checkpoint", which gives no source outside integration. Outside integration, `arc base drift --json` supplies both
  values as `baseOid` and `headOid`, but nothing in the refusal or the help says so. A refusal that names no remedy
  misses `DEV-RULES.PROJECT` § Recovery-complete refusals.
- _Approach:_ keep both options required, since they bind the merge to a base and head someone has read, and make
  the refusal and the help name the source: `arc base drift --json`'s `baseOid` and `headOid`, or the integration
  checkpoint's approved pair. Test the refusal and a merge with the named values.
- _Files:_ `packages/arc-framework/src/cli.ts`, `packages/arc-framework/src/handlers/base.ts`
- _Captured during:_ `review-evaluator-isolation`, updating the checkout for `naming-conventions`' landing,
  2026-12-11.

### `[ ]` **Let an unrelated configuration warning stop only the operation that reads that setting**

- _Created:_ `2026-12-15`
- _Id:_ `15d887c7`
- _Kind:_ `Fix`
- _Area:_ `Setup and config`

Someone resolving the base branch or merge method can be blocked by an invalid session-pull preference that the
operation does not use.

- _Observation:_ checked on `main` at `2e79aaaa37` (2026-12-14, host-strictness audit): `handlers/review.ts`
  (`readBaseRef`, and the merge-strategy read) and `delivery-execution.ts` throw on any configuration warning, so an
  invalid session-pull preference can stop base-ref and merge-method resolution.
- _Approach:_ the Owner (2026-12-14, 11:44 am CT): refuse an unreadable or invalid setting the operation uses; report
  other warnings and leave them to their owning operation.

### `[ ]` **Refuse a machine path in a new verified-fix evidence reference**

- _Created:_ `2026-12-15`
- _Id:_ `16930ed1`
- _Kind:_ `Fix`
- _Area:_ `Review`
- _Waits on:_ `review-orchestration-right-sizing`, which changes the same files

When someone records a verified fix, ARC accepts evidence references that point to paths on that person's machine,
leaving reviewers elsewhere with a local path as the reference.

- _Observation:_ the shipped text now says an evidence reference names a commit, a CI run ID, or a check and its result
  at a named head, never a local path, but `arc review respond -` still accepts a path in
  `verifiedFix.verificationEvidenceRefs`. Of 127 closed records' reference lists, 39 hold machine paths, mostly under
  `/tmp/`. A refusal in `RespondVerifiedFixSchema` would also refuse an exact replay of a response an older build
  recorded with a path, and a replay with other references conflicts with the record, so that work could never replay
  its verified fix.
- _Approach:_ refuse an absolute or home-relative path only when a new response is recorded, with the remedy naming
  the allowed forms, and let an exact replay of a recorded response through. The delivery-member, Errand and Candidate
  persistence paths in `respond-command.ts` each detect their own replay, so each needs the check and a test of both
  arms.
- _Captured during:_ the guidance queue's 12-14 item 4 (`52fed835`), which landed the text only.

### `[ ]` **Remove or check the unused local attest helper**

- _Created:_ `2026-12-15`
- _Id:_ `fabadbad`
- _Kind:_ `Improve`
- _Area:_ `Review`

Developers testing the unused local review helper can see tests pass disclosures to it even though it saves a receipt
without keeping or checking them.

- _Observation:_ `attestLocalReviewResult` in `packages/arc-framework/src/scripts/review-gate/runtime/local-attestation.ts`
  has no caller under `src`, yet it appends a local review receipt without the disclosure checks the attest command
  applies, so the two recording paths follow different rules. Its tests (`local-attestation.test.ts`,
  `local-review-receipt-store.test.ts`) pass disclosures it never keeps.
- _Approach:_ Remove the helper and re-point its validation tests at `createLocalReviewReceipt`, or route it through
  the command's disclosure checks.
- _Captured during:_ `review-evaluator-isolation`'s standard code review, pass 1: finding F1, deferred in disposition
  set `sha256:a1be21695e1dc89909ab63acecccd7d85f8171a004669b6976d1ce163728ecd7`.

### `[ ]` **Let an Errand's owner add its inbound list from another checkout**

- _Created:_ `2026-12-15`
- _Id:_ `1ae5f140`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`

An Errand owner who saves a new inbound list beside the Errand's description in another checkout gets a refusal saying
no record owns the file.

- _Observation:_ A new `inbound-<slug>.md` saved beside the owner's projected Errand description in another checkout
  is refused with "No record owns": adoption sends only the description to the Errand lookup, and needs a design
  unit's meta for any other file, while an Errand's primary is its record. An inbound list already in the store
  saves and moves as it should. Behavior on `main`; found by the `in-flight-by-kind` review's pass 2.

- _Approach:_ resolve a new inbound list against the work item's actual primary (meta or Errand record) in adoption;
  test owner and non-owner attempts from another checkout.

- _Captured during:_ the `in-flight-by-kind` Errand's review (pass 2).

### `[ ]` **Check a review loop's added mechanism against the project's standing rules, not only against each finding**

- _Created:_ `2026-12-15`
- _Id:_ `09a6faad`
- _Kind:_ `Improve`
- _Area:_ `Guidance and skills`

When reviewers check each fix in isolation, a series of fixes can build up a mechanism that conflicts with standing
project rules and draws more findings later.

- _Observation:_ In `naming-conventions`, each adversarial pass folded a fix for the finding in hand, and
  `assess-design-proportionality` was rerun fix by fix ("re-run over the layout identity; proportionate"). No rerun
  checked the accumulating mechanism — a projection layout version, a retired-path recovery, a cross-checkout removal
  check, inventory reads — against `DEV-RULES.PROJECT`'s pre-public-release compatibility posture, which bars migration
  readers and data migrations for development-only state. The task list's second loop then found five more defects in
  that machinery, and it was cut for regenerating checkouts (2026-12-03). A pass-2 report had already named "the sign
  the loop was designing rather than reviewing"; a check against the posture there would have cut it then. The
  method's six questions trace each mechanism to the goal that wants it; none asks whether a standing project rule
  bars that kind of mechanism.

- _Approach:_ Give `assess-design-proportionality` the project's standing rules as a constraint that can count
  against a mechanism, and have the adversarial-review exit gate run it over the cumulative mechanism on a locus,
  not the single fix, when a fix adds mechanism or the same locus draws findings across passes or re-enters.

- _Captured during:_ `naming-conventions` task generation, from the project-manager session's read of the inbox
  laid-name re-entry.

### `[ ]` **Sweep workflow and rule text for instructions that contradict how the store behaves**

- _Created:_ `2026-12-15`
- _Id:_ `dd5fadbb`
- _Kind:_ `Improve`
- _Area:_ `Guidance and skills`

An agent following the draft-design workflow can report that a draft is still unsaved while waiting for approval, even
though a required check already saved it.

- _Observation:_ `draft-design.md` says to "await approval before persisting `Class` and saving any draft", but the
  `arc check increment` it requires before that interlock saved the pending draft edit to the local store: the file's
  `arc-base` marker advanced during the command and `arc status --json` then listed no pending files, with no
  `arc save` run. The instruction describes a gate an ordinary ARC command already crosses, so an agent that follows
  it reports an unsaved draft that is in fact saved.

- _Approach:_ Sweep every workflow, method, rule and strategy for the same class, and correct each to what the store
  does (the Owner, 2026-12-08, 11:56 am CT: "we should sweep for any and all instructions that contradict how the new
  storage system actaully works, like this"). Look for: save timing that assumes an edit stays pending until
  `arc save`; a "do not save until approved" gate that automatic projection work crosses; text that treats a save as
  a commit or as publication; and steps written for tracked files (commit the meta, stage the draft) that are now
  stored records. Decide for each gate whether the approval still guards something real, such as `arc sync`'s
  publication or the `Class` and stage writes, and restate it there.

- _Scope:_ the steps are not knowable until the text is mapped, so this is captured as a work unit; the drain may
  find it is a known sweep. Candidate homes to check: the guidance audit's queue and the `state-storage` cohort.

- _Captured during:_ `applicability-by-head-movement` draft-design.

### `[ ]` **A change that edits its own review rubric can steer its own local review**

- _Created:_ `2026-12-15`
- _Id:_ `50d529f5`
- _Kind:_ `Fix`
- _Area:_ `Review`

When a change edits the rubric used for its own local review, it can steer the reviewer toward its own conclusion
without the Owner being told the rubric changed.

- _Observation:_ Local review reads the selected rubric method from the preparing checkout
  (`createLocalReviewRubricBindingPort`), and `renderStandardReviewReviewerInstructions` prints a project dimension's
  instruction text verbatim into the evaluator's instructions (`StandardReviewProjectDimensionSchema` accepts
  single-line free text). So a work unit that edits its active rubric can put its own conclusion about the reviewed
  change into text ARC prints, and the evaluator truthfully discloses that the caller supplied nothing. The edit is
  visible in the reviewed diff and the receipt binds the rubric digest, but nothing compares the rubric with the base
  branch's or shows the Owner that it changed.

- _Approach:_ Read the rubric from the base branch, or surface a rubric that differs from the base's at the result.
  Either changes rubric binding for hosted review as well; not traced.

- _Scope:_ Found in `review-evaluator-isolation`'s design review; that unit's disclosure and refusals do not cover it,
  and no unit is known to own rubric binding. The project manager places it.

- _Captured during:_ `review-evaluator-isolation`'s draft design, 2026-12-08; capture confirmed by the Owner at 5:01 pm
  CT as a scope call: a home elsewhere.

### `[ ]` **Keep an integration approval through store writes that leave its settlement plan unchanged**

- _Created:_ `2026-12-15`
- _Id:_ `b19b3507`
- _Kind:_ `Improve`
- _Area:_ `Design-unit lifecycle`

An unrelated store write between checkpoint approval and merge can make the merge refuse and send the Owner back for
another approval of the same settlement plan.

- _Observation:_ `arc integrate merge` refused an approved checkpoint as `settlement-invalidated` (settlement `stale`,
  no action run). Between that checkpoint and the merge, only the store's state version and the required checks
  (pending to green) changed; the head, base, disposition sets, and settlement actions were the same. The rerun
  checkpoint then needed a fresh Owner approval at an unchanged head and base, so any unrelated store write between
  approval and merge costs another approval round.

- _Approach:_ bind the settlement plan to the records it settles, the disposition sets and their channel state, rather
  than the store-wide version; or let the merge re-derive the plan and proceed when it equals the approved one.

- _Captured during:_ `cutover-notes-removal` integration (#1491), 2026-12-08: the third integration approval.

### `[ ]` **Print a request schema for `arc merge lock resolve -` and `arc candidate applicability resolve -`**

- _Created:_ `2026-12-21`
- _Id:_ `3bfcfee5`
- _Kind:_ `Improve`
- _Area:_ `Design-unit lifecycle`

Sessions preparing merge lock and Candidate applicability requests get no input format from either command and can end
up reading source code to build the requests.

- _Observation:_ `--schema` prints no request schema for either verb, though every integration runs both, so
  `review-evaluator-isolation`'s integration (#1534, 2026-12-15) read source to build their input. The shapes it
  found: merge lock, `{"schemaVersion":1,"treeRoot":"<absolute checkout root>"}`; applicability, the checkpoint's
  `payload.resolutionSelector` plus `selectedBy` and `choice`, and `targetedEvidenceRef` for `targeted-check`.
  Working-memory `27687548` says every review verb prints its schema; these two are outside that set.
- _Approach:_ give both verbs `--schema` as the review verbs have it. Read `review-orchestration-right-sizing` first:
  it removes the applicability stop for singletons and Errands (working-memory `a5444d78`) and keeps the verb for a
  stack member's selection, so the applicability half may shrink to that caller.
- _Captured during:_ `review-evaluator-isolation`'s integration, 2026-12-15; routed by `project-manager.ARC` at the
  Owner's ask (9:34 am CT, "yes to both", relayed by `integration.REI`).

### `[ ]` **Stop the CodeRabbit adapter failing every later request on a pull request after one overlap**

- _Created:_ `2026-12-21`
- _Id:_ `b0f3ef64`
- _Kind:_ `Fix`
- _Area:_ `Review`

If a second CodeRabbit request goes out before the first gets a reply, every later request on that pull request can
fail, blocking teams that rely on CodeRabbit alone.

- _Observation:_ `earlierRequestGenerationsSettled` (`hosted/coderabbit.ts`) checks every earlier request command on
  the pull request for a settling reply created before the next command, with no head filter, and the observe path
  returns `terminal-failure` `provider-request-generation-overlap` before it filters reviews by head. Once one request's
  first reply lands after the next request was made, that pair never settles, so every later request on the pull
  request fails at any head, and `resolveReviewPolicy` blocks on it. It is reachable today without any stop: hosted
  capacity is held only by a pending attempt at the current head (`candidateCapacityAttemptMatchesTarget` in
  `policy/hosted-reservation-admission.ts`), so a push while a CodeRabbit request is unanswered admits a new request
  that overlaps it. A CodeRabbit-only project then has no hosted pass left on that pull request.
- _Approach:_ Bound the overlap check to the requests that could answer the one being observed (since the last settled
  pair, or at its head), so an old unsettled pair stops poisoning later requests; test a push during an unanswered
  request, then a request at the next head.
- _Captured during:_ `review-orchestration-right-sizing` `generate-tasks`, task-list review pass 2 (finding G8), which
  states the limit in D1.11 and lets an accepted stop reach past a hosted terminal failure.

### `[ ]` **Keep a cancelled fetch's cause in the store pull's result**

- _Created:_ `2026-12-21`
- _Id:_ `9bac052a`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`

When a caller cancels a fetch, the store reports an unreachable remote with a generic error, so the person reading the
pull result cannot see what stopped it.

- _Observation:_ `parseFetchPorcelain` (`src/lib/git/fetch.ts`) turns every incomplete `GitProcessError` into
  `{ status: "unreachable", cause: input.timedOut ? "timeout" : "error" }`. A fetch cancelled by its caller's signal
  has kind `canceled` and `timedOut` false, so the store's pull reports it as an unreachable remote with cause
  `error`, and the error's kind and cause chain are dropped. That falls short of the recovery-complete refusal
  standard (`DEV-RULES.PROJECT`: "report the observed condition"). It also hides the test's own limit: in
  `store-ref-fetch.test.ts`, the exec port's 2 s default signal ends a slow fetch as a plain pull failure, so a
  `TestTimeLimitError` can't reach the portability check's record. `ci-cross-platform-hardening` recorded that site as
  handling its own limit, out of its scope as a production change (Owner, 4:19 pm CT 2026-12-15), so until this lands,
  a hosted limit there is red and listable only by its message.
- _Approach:_ Give `unreachable` a `canceled` cause and keep the rejection as its cause, so pull reports what stopped
  the fetch; then let the test's signal carry `TestTimeLimitError` as its reason, if the cause reaches the result.
- _Captured during:_ `ci-cross-platform-hardening` Task 1.3.c, the sweep for helper time-limit sites;
  `project-manager.ARC` ranks it.

### `[ ]` **Make the pre-publication correction test's fix commit detect a same-size rewrite**

- _Created:_ `2026-12-21`
- _Id:_ `27c71e92`
- _Kind:_ `Fix`
- _Area:_ `Tests and CI`

A contributor's integration checks can fail intermittently when the pre-publication correction test rewrites a file and
Git reports that there is nothing to commit.

- _Observation:_ the integration case "offers correction coverage after 'no selection'" in
  `pre-publication-correction-proof.test.ts` failed once in a full integration run (`9cde4be9`, 2026-12-16): after the
  case rewrote `source.ts` from `value = 1` to `value = 2`, its `git commit -am fix` reported nothing to commit. Three
  reruns of the file at the same head passed all 26 cases, and it passed in the tier run before. Suspected cause, not
  established: Git missed a rewrite of the same size made within one file-timestamp tick, so `commit -a` staged nothing.
  Until fixed, the case can fail an integration run (and the pull-request CI tier) at random.

- _Approach:_ reproduce it reliably first (loop the case, or pin the rewritten file's modification time to its first
  write), then make the fixture's edit unambiguous to Git, such as a change of size or an explicit `git add` of the file
  before the commit; check the file's other cases and neighboring fixtures for the same pattern.

- _Files:_ `packages/arc-framework/__tests__/integration/pre-publication-correction-proof.test.ts`.

- _Captured during:_ Errand `rename-move-settlement`, whose fourth fix round carries the failure to its merge gate
  (Owner, 9:13 am CT 2026-12-16).

### `[ ]` **Check a review source's own registry entry before reading its capability**

- _Created:_ `2026-12-21`
- _Id:_ `ff0cbfed`
- _Kind:_ `Fix`
- _Area:_ `Review`

Someone who names an unregistered review source such as constructor can get an unexpected error instead of being told
the source is unknown.

- _Observation:_ The capability lookup in `review-source-eligibility.ts` reads `REVIEW_SOURCE_CAPABILITIES[sourceId]`
  without an own-property check. Both source-ID patterns admit `constructor`, which returns the inherited function, so
  the lane check throws a TypeError (`unexpected-failure`) instead of returning `unknown-source`, in request validation
  and in the evidence decoder's refinement. Unchanged since before `frontline-lane-removal`.
- _Approach:_ Check `Object.hasOwn` before dereferencing, and test the unknown-source path with `constructor`.
- _Captured during:_ `frontline-lane-removal`'s author check (finding A2), 2026-12-16

### `[ ]` **Keep the host-race evidence probes from passing on a cancelled Git call**

- _Created:_ `2026-12-21`
- _Id:_ `a4a47d03`
- _Kind:_ `Fix`
- _Area:_ `Tests and CI`

On a slow host, someone running the receiver race tests can get a pass when Git times out before the test reaches the
rejection it is meant to check.

- _Observation:_ In `ref-host-race-evidence.test.ts`, each negative receiver-race probe expects status `failed`.
  `probeReceiverLeaseRaces` (`__tests__/benchmarks/ref-host-lease-races.ts`) catches any error from `receiverRace` as
  `failed`, and a Git call cancelled by the test's `AbortSignal.timeout` (a `GitProcessError` of kind `canceled`, as
  `src/lib/git/process-cancellation.ts` produces) can end the probe before it seeds a ref, at its first `ls-remote` read.
  The test then passes on a timeout rather than on the rejection it means to observe, so a slow host can hide a real
  regression in the receiver's lease behavior. Found by the independent review of `test-suite-contention-hardening`'s
  spec (2026-12-16); that unit gives these calls a named time-limit class and states the weakness as a limit, but does
  not change what the probes record.
- _Approach:_ Distinguish a cancellation from a rejection at the test boundary: record the cancelled call as its own
  probe status, or have the negative probes require the rejection's own evidence, and fail the test when a probe was
  cancelled. Keep what the real-host evidence runs record.
- _Captured during:_ `test-suite-contention-hardening` create-spec, spec review pass 1, finding F20 (Owner-approved,
  3:05 pm CT 2026-12-16).

### `[ ]` **Find why candidate-lineage, errand.e2e and the supersession E2E fail on hosted Windows once past the path limit**

- _Created:_ `2026-12-21`
- _Id:_ `615ef867`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`

People reading hosted Windows CI still see timeouts and changing failures after the path limit is cleared, and the cause
of the remaining end-to-end failures is unresolved.

- _Observation:_ with `core.longpaths` set before ARC's worktree changes (Errand `windows-path-limit`), "Filename too
  long" is gone on hosted Windows, but a targeted dispatch of seven files at `531ac1085a` (run 49907081141, two
  attempts) still failed 29, then 13 cases in `integration/candidate-lineage.test.ts`, `e2e/errand.e2e.test.ts` and
  `e2e/review-candidate-supersession.e2e.test.ts`, which ran together in one shard. Signatures: EBUSY on fixture
  cleanup (20 to 30 per attempt), 30 s, 60 s and 120 s time limits, `GH_TOKEN` unset for `gh` in two `errand close`
  cases (the same text as `main`'s nightly 49762407521), and two seen only on that branch: a fresh fixture's first
  `arc review local prepare` returning another case's approved respond result (suspected: state left behind through
  the shared fixture template after a failed cleanup) and an attest refused with `project-identity-unavailable`. Many
  cases changed outcome between attempts. Most of these cases used to fail fast on the path limit, so they had no
  recent Windows result past that point. The same files at `main` `8517356bc8`: run 49916859357, for comparison.

- _Also:_ `unit/git/process-executor.test.ts`'s "proves inherited conflicting values lose by OpenSSH first-value
  precedence" timed out at its own 2 s limit on hosted Windows twice (2.8 s, then 2.6 s) in a dispatch of three files at
  `00986c86a2` (run 50163786477, attempts 1 and 2). It passed in `main`'s nightly 49762407521 and on the
  `desktop-windows` runner, and it runs the raw executor, outside the long-path change. Suspected: a cold first
  Git-over-SSH start on a fresh runner, which the whole suite warms earlier. Its job logs and verdict are in the
  evidence folder below, named `ssh-precedence-*` (Owner, 4:14 pm CT 2026-12-17).

- _Also:_ `ci-cross-platform-hardening` Task 5.6 (2026-12-18) settled the `EBUSY` cleanups: an operation a time limit
  abandoned kept the copy in use, and removal now waits for it after the file's tests. The other signatures remain, and
  each one seen there came straight after a test cut at its limit, so the abandoned operation is the likely cause: it
  still runs in the worker, or drives the CLI, while the next test sets up. In run `50363348838`,
  `candidate-lineage`'s "does not advance an owned Candidate from an unresolved work-unit carrier" failed with "Project
  identity record is missing", and it failed on `main`'s nightlies `49507402249` and `50264924094` with two other
  errors; in run `50363353554`, `delivery-position.e2e`'s "…after terminal rebind" failed with
  `top-request-unavailable`. The error changes from run to run, so an entry's `text` in the known-failures list cannot
  hold such a case.

- _Also:_ `ci-cross-platform-hardening` Task 5.7.b (2026-12-18) confirmed the cause for `integration/candidate-lineage`
  and fixed it (`75936f4ac3` on its branch): a cut test's body ran on and shared the process's output, directory and
  in-repo store setting with the next test. Two captured commands mixing explains a first `arc review local prepare`
  that returns another case's respond result, and the store setting explains `project-identity-unavailable`; both were
  red in one run each and gone in the next (`50409393745`, `50427113799`). Still open: the E2E files drive the CLI in
  its own process, which those fixes do not reach, so the `delivery-position.e2e` failure has no confirmed cause, and
  most of these cases still reach their time limits on hosted Windows.

- _Also:_ `test-suite-contention-hardening`'s first time-limit derivation (2026-12-30) flags
  `integration/candidate-lineage.test.ts`'s "review-bearing integration checkpoint and merge keeps the checkpoint when
  the final plan requires base reconciliation" as a suspected hang on hosted Windows, held here: it stopped at its 30 s
  limit in both runs that ran it, the locating dispatch `52632778017` and night `52719776381` (each
  `full-portability-report-Windows-11-1`), with no Windows pass, beside Linux 11.7 s and macOS 20.4 s to 21.9 s. Its
  known-failures entry (`windows`, kind `test`, text `Test timed out in`) lands with that unit and cites this capture;
  its Windows limit there is 58,241 ms (`derived43790ms` times Windows' 1.33).

- _Approach:_ compare the two runs case by case with `npm run -s portability:verdict`, dispatch the three files
  separately to tell contention from defects, then fix each case or list it under its own cause in
  `portability-known-failures.json` once that list is on `main`.

- _Files:_ the three test files and `packages/arc-framework/__tests__/helpers/candidate-lineage-suite.ts`.

- _Evidence:_ verdicts, the rerun's Windows job log and the `desktop-windows` runs in
  `~/dev/agents/arc-framework/runs/inbox/windows-uncovered-failures-2026-12-16/`.

- _Captured during:_ Errand `windows-path-limit` (Owner, 4:06 pm CT 2026-12-16).

### `[ ]` **Let `arc check segment` take a pinned starting point**

- _Created:_ `2026-12-21`
- _Id:_ `75e1654b`
- _Kind:_ `Improve`
- _Area:_ `Checks and hooks`

Someone closing a segment after pushing each phase gets checks only for commits since the last push and needs a separate
check to cover the whole segment.

- _Observation:_ `arc check segment` runs commit and push checks over the unpublished segment only, with no range or
  `--from` option (`arc check run` has `--range [base]`). A segment spanning several phases that is pushed at each
  phase close, as the platform-feedback rule asks, leaves the segment verifier checking only the commits since the last
  push, so a segment's closing check cannot cover the whole segment without a separate `arc check run --range`.
- _Approach:_ Accept a pinned base on `arc check segment` (for example `--from <commit>`), and report the range it
  used.
- _Captured during:_ `review-orchestration-right-sizing` Task 2.1.b, the fix check of Task 3.6's segment range (the
  Owner approved the capture, 2026-12-17, 11:14 am CT).

### `[ ]` **Read a long process list in the cancellation and deadline tests, and leave no process running**

- _Created:_ `2026-12-21`
- _Id:_ `f04dbc1d`
- _Kind:_ `Fix`
- _Area:_ `Tests and CI`
- _Waits on:_ `test-suite-contention-hardening`

On a busy machine two integration tests fail because the process list is longer than they can read, and one of them then
leaves processes running for days.

- _Observation:_ `store-ref-sync-deadline.test.ts` lists processes with `ps -A -o pid=,args=` through `execFile`, whose
  default `maxBuffer` is 1 MiB, and `git-executor-cancellation-stdin.test.ts` does the same in three places. In a forced
  merge gate at `907047c3c7` the first file's five listing cases failed with `RangeError: stdout maxBuffer length
  exceeded`; the second failed the same way on 2026-12-28 and 2026-12-30. Both pass when run alone, so it depends on
  what else the machine runs: several test runs at once, each with a long command line, are enough.
- _What it leaves behind:_ after the 2026-12-28 failure a blocked `git` and its `node` child ran on for more than two
  days. The test's cleanup reads the same list, met the same limit, and by design kills nothing when it can't read it
  (`killOwnedProcesses` in `helpers/owned-processes.ts`).
- _Likely cause of the leftovers, read in the code and not run:_ the first driver in the stdin file ends with
  `finally { controller.abort(); }` and doesn't wait for the cancellation, so when the listing throws, the driver exits
  before its Git process has been ended. The second driver in that file waits for it. The cleanup knows only the PID in
  the `ready` file, the `node` child, and not the `git` above it.
- _Approach:_ give the full listings a larger `maxBuffer`, on Windows too. Have the first driver wait, with a bound, for
  the canceled call before it exits. In the cleanup, ask `ps` only for the recorded PIDs, so the list can't outgrow a
  limit, record the `git` PID too, and keep the check that a PID still runs what the test started. Prove it by making
  the listing fail and showing that neither process is left.
- _Overlap:_ `test-suite-contention-hardening` changes time limits in both files, so this starts after it lands.
- _Captured during:_ `store-cross-call-sharing` verification (7.1); the leftovers were found on 2026-12-31.

### `[ ]` **Match failure texts that differ only in a random temp-directory name in `portability:verdict`**

- _Created:_ `2026-12-21`
- _Id:_ `f68abfaf`
- _Kind:_ `Fix`
- _Area:_ `Tests and CI`

When a failure message includes a random temporary folder name, the portability verdict can leave CI readers to compare
runs by hand even when the failure is the same.

- _Observation:_ `portability:verdict` compares a failing case's failure texts with `main`'s nightly by exact string
  (`candidate` in `src/lib/portability-verdict/verdicts.ts`), after `messageBeforeStack` normalizes only the runner's
  checkout root. A message carrying a random temp-directory name never matches. On dispatch `50142161681` (Windows,
  after the one rerun) it reported all 13 failing `local-vitest-related.test.ts` cases unattributed with "The failure
  texts differ", against nightly `50019012247`, which fails them the same way. Both runs hold
  `EBUSY: resource busy or locked, rmdir '...\Temp\arc-native-build-<random>'` and `STACK_TRACE_ERROR`. The only
  differences are the random suffix and the dispatch's second EBUSY line, which comes from its rerun's other temp
  directory. So any case whose error names a temp directory is left for a hand comparison.
- _Approach:_ Replace the random part of temp-directory names (such as `mkdtemp` suffixes under the runner's temp
  root) with a placeholder in `messageBeforeStack`, so `failureTexts`' de-duplication folds the reruns' lines together.
  Test with these two runs' texts.
- _Captured during:_ `test-suite-contention-hardening` Phase 3, reading Phase 2's platform dispatch

### `[ ]` **Let a zero-change or moved-head Errand close resume after its branch is gone**

- _Created:_ `2026-12-21`
- _Id:_ `9e7d4271`
- _Kind:_ `Fix`
- _Area:_ `Errands and inbox`

If a close stops after deleting the branch of an Errand with no changes or a moved head, the session cannot finish
closing it by retrying and has to repair it by hand.

- _Observation:_ A close of an Errand with no change takes the unchanged-base route, which never records its close
  target in the identity (the merged route moves it to `awaiting-merge` with the change request before deleting
  anything). So when anything stops a zero-change close after it deletes the Errand branch and before it retires the
  identity, a re-run refuses with "The Errand branch is absent locally, so its merged head cannot be proven." and the
  Errand stays open. An `awaiting-merge` Errand whose head moved after it was recorded has the same gap:
  `retainCloseTarget` keeps no target for it either, and with the branch gone `resolveMovedRecordedHead` finds no head,
  so the re-run falls back to the recorded head, which no longer matches the merged change request (traced at source,
  12-18). Ways in: an inbox or store error at that step, or a crash; `close-head-lock`'s second fix check (12-18, run
  `929677e3-4808-4cad-8f02-9d4437702964`) reproduced two, a one-time store conflict at retirement and a remote outage in
  the identity write, for both an unchanged-base and a moved awaiting-merge Errand, and that review deferred the finding
  here (Owner 2:08 pm 12-18). A checkout switching onto the branch within the delete no longer stops the close: since
  `close-head-lock`'s review, the close finishes and reports that checkout. First seen in `close-head-lock`'s end-to-end
  test of that switch race with a zero-change Errand (12-18); the remaining ways in are read from
  `resolveCloseChangeRequest` in `close-runtime.ts`. Trigger class: unusual. Loss: none to work, but the Errand needs a
  by-hand repair: recreate the branch at the head it carried and re-run the close, or abandon it.

- _Approach:_ Record the unchanged-base target and a moved awaiting-merge head (the head the branch carried) in the
  identity before the delete, as the merged route's retain does, so a re-run resolves from the record; or let a re-run
  accept an absent branch when the recorded generation proves the head.

- _Evidence:_ `~/dev/agents/arc-framework/runs/inbox/zero-change-close-replay-2026-12-18/` (the failing run's log).

- _Captured during:_ Errand `close-head-lock` (`3dc20f42`), approved by the Owner 8:10 am 12-18.

### `[ ]` **Run the hosted Windows tests under PowerShell, so read denials hold for them**

- _Created:_ `2026-12-21`
- _Id:_ `2f230409`
- _Kind:_ `Improve`
- _Area:_ `Tests and CI`

People relying on hosted Windows CI miss coverage of unreadable records when tests run under Bash, because Node can read
the denied paths and the tests skip.

- _Observation:_ The whole-suite shards (`.github/actions/full-portability-shard`, "Run full test shard") and the
  named-file step of `ci.yml` start the tests under `shell: bash`. On the hosted runner Node started that way has the
  backup privilege enabled and reads past an `icacls` read denial; started from a `pwsh` step it is refused (probe run
  `50358607833`). Every test that makes a path unreadable through `denyRead` (`__tests__/helpers/deny-read.ts`) is
  therefore skipped there with that reason, and ARC's unreadable-record handling runs on Windows only on a machine that
  enforces the denial. The targeted pair's sharded step already runs under the default `pwsh`, so the two also differ in
  every other way a shell can.
- _Approach:_ Start the tests from `pwsh` in both places. It changes `PATH` and the shell-set variables for every hosted
  Windows test, and the known-failures list was measured under bash, so compare a whole-suite dispatch before and after
  and settle what moves. The skips end on their own once the denial holds.
- _Captured during:_ `ci-cross-platform-hardening` Task 5.5 (Owner-approved, 2026-12-18, 12:27 pm CT).

### `[ ]` **Stop telling a second session to pull an occupied checkout from under the first session's Errand**

- _Created:_ `2026-12-22`
- _Id:_ `d50ce45a`
- _Kind:_ `Fix`
- _Area:_ `Errands and inbox`

If a second session tries to open an Errand in an occupied checkout, following the refusal's advice can take the
checkout away from the session still working there.

- _Observation:_ opening an Errand, with or without `--isolate`, from a checkout that already holds one refuses with
  `role-conflict`, and the only remedy it names is to checkpoint the first Errand and run `arc errand leave` on it
  (`warmWorkUnitParent` in `lib/errand/open.ts`). When another session is still working there, following the remedy takes
  the checkout from under it.

- _Approach:_ change the remedy only: say the checkout may belong to another session, and name a route that leaves that
  Errand alone, such as opening from a checkout that holds none. Whether an open from an occupied checkout may provision
  its own checkout stays with `errand-launchpads` (`76bc717d`).

- _Captured during:_ `shared-inbox-model`'s pass over entries on unstarted design units, split from `76bc717d`.

### `[ ]` **Have verification find success criteria the spec has and the task list lacks**

- _Created:_ `2026-12-22`
- _Id:_ `5e42bc5b`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`
- _Waits on:_ `review-orchestration-right-sizing`, which rewrites the verification step this check goes in

When review adds a success criterion to the spec alone, the person verifying the work can miss it because verification
checks only the criteria on the task list.

- _Observation:_ verification walks the task list's Success Criteria section only (`verify-design-unit.md` Step 2), so a
  criterion that a review fix adds to the spec is never checked unless someone also adds its line to the task list. In
  `storage-ref-backend`, fifteen criteria reached integration that way.

- _Approach:_ before the criteria walk, compare the spec's criteria with the task list's and stop on any without a line.
  Whether the task list should mirror the spec's criteria at all stays with `planning-iteration-mechanics` (`fff5308c`).

- _Captured during:_ `shared-inbox-model`'s pass over entries on unstarted design units, split from `fff5308c`.

### `[ ]` **Send a compacted session to its design unit's checkout when it was launched in another**

- _Created:_ `2026-12-22`
- _Id:_ `ef51efc2`
- _Kind:_ `Fix`
- _Area:_ `Session start and status`

After compaction, a session launched in an empty checkout can be told it is ready to resume without being shown the
design unit it was working on in another checkout.

- _Observation:_ when the folder a session was launched in holds no work, `arc recover audit` returns `ready` and lists
  the Errands open in other checkouts, but not the design units (`noWorkLines` in `lib/recover/page.ts` keeps only
  transient rows). A session launched in the main checkout that works in a design unit's checkout, without
  `EnterWorktree`, is told nothing about that unit. Read from the code, not reproduced.

- _Approach:_ reproduce it first. Then, when the summary names a design unit, have the page send the session to that
  unit's checkout to recover there. `review-orchestration-right-sizing` Task 6.4 also changes the recovery readers, in
  `lib/recover/audit.ts`; recheck for overlap before opening.

- _Captured during:_ `shared-inbox-model`'s pass over entries on unstarted design units; what #1574 left of `60704fdf`.

### `[ ]` **Check repeated entry identities in the entry-list parser, so every reader refuses them alike**

- _Created:_ `2026-12-22`
- _Id:_ `706437a4`
- _Kind:_ `Fix`
- _Area:_ `Errands and inbox`

When an inbox list repeats an entry ID, people opening the inbox get a refusal while the checkout keeps the list and
session startup counts both entries.

- _Observation:_ a list whose entries all parse but repeat an identity reads three ways. `arc inbox` refuses it, since
  the listing checks identities itself; the store's listing read admits it, so the projection keeps the file; and
  session back-pressure counts both entries. Writes refuse it in the store's write check. Since Errand
  `malformed-entry-isolation`, the parser refuses a repeat only when it also sets an entry aside.

- _Approach:_ check repeated identities once in the parser for every list, keep the write check's wording, and drop
  the listing's own check; entries with no identity yet stay admitted where stamping supplies one.

- _Files:_ `lib/store/kinds/entry-list.ts`, `lib/store/ref/prepare-content.ts`, `lib/inbox/listing.ts`.

- _Captured during:_ Errand `malformed-entry-isolation`, deferred at its first fix check.

### `[ ]` **Keep a moved entry's Routed-from line and name a work-item source by slug**

- _Created:_ `2026-12-22`
- _Id:_ `ed9be05e`
- _Kind:_ `Fix`
- _Area:_ `Errands and inbox`

After moving an entry into a work item's inbox, readers can see a hard-to-read source ID and stray text left behind from
the entry's old routing note.

- _Observation:_ on a move into a work item's inbound list (`arc route <id> --from <list> --to <work item>`),
  `entryForDestination` drops the entry's existing `_Routed from:_` line and writes the source coordinate, which names
  a work-item list by its UID (`7aac8ba0-… § Inbound`) rather than its slug; the old line's wrapped continuation
  lines are left stranded in the body. Reproduced on main at `611b8d61fa` with a scratch call to
  `entryForDestination`. Split from `6914631c`, whose Errand took only the descriptor-bullet field parsing.

- _Approach:_ keep the existing Routed-from line, or replace it whole, continuation included; when a move adds a
  line, name the source by slug, or record why the UID stays (it survives a rename).

- _Files:_ `lib/inbox/entry-text.ts`, `lib/inbox/receipts.ts`, `lib/store/kinds/entry-fields.ts` (`writeRoutedFrom`).

- _Captured during:_ Errand `entry-field-bullets`, guidance queue 2026-12-15 item 2.

### `[ ]` **Let a write to an entry list refuse only the malformed entries it adds or changes**

- _Created:_ `2026-12-22`
- _Id:_ `6948e252`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`

One malformed entry can block people from adding, moving or removing otherwise valid entries in the same list until
someone repairs it.

- _Observation:_ after Errand `malformed-entry-isolation`, a list holding one entry its grammar refuses stays
  readable: listing, the projection, capture gates and session start keep every other entry and name that one. Every
  write to the list is still refused, naming the entry, until it is repaired. The store parses the whole incoming
  document before the write batch reads the stored version, so it cannot tell an entry the write adds or changes from
  one already stored. A newer writer can still leave such an entry for older readers, as on 2026-12-15, and then
  every route, removal and capture into that list waits on the repair.

- _Approach:_ inside the write batch, where the stored version is known, compare the incoming document's refused
  entries with the stored ones and refuse only those that are new or changed; keep stamping, the duplicate-Id check
  and entry merge from rewriting a stored refused entry's bytes. The settlement side stays in `shared-inbox-model`'s
  inbound `08b732bb`.

- _Files:_ `lib/store/ref/prepare-content.ts`, `lib/store/ref/write.ts`, `lib/store/ref/write-merge.ts`,
  `lib/store/concurrency/stamp.ts`, `lib/store/kinds/entry-list.ts`, and the inbox write paths that call `rowsInList`.

- _Captured during:_ Errand `malformed-entry-isolation`, set aside at its opening (Owner, 3:34 pm CT 12-15).

### `[ ]` **Name a set-aside entry in projection warnings and beside a refused capture gate**

- _Created:_ `2026-12-22`
- _Id:_ `1fe44ee2`
- _Kind:_ `Improve`
- _Area:_ `Errands and inbox`

When a list has malformed entries, checkout warnings omit them and a session blocked while capturing an entry sees only
one blocker, without the other matches.

- _Observation:_ after Errand `malformed-entry-isolation`, a list holding one entry its grammar refuses stays
  readable, and `arc inbox` and session start name that entry. Two readers still leave it unnamed. The store's
  listing read admits the record without a diagnostic, so the projection's warnings, which come from listing
  diagnostics, never mention it. A capture gate refused by a set-aside entry reports only that entry, though the
  reader has already found the readable matches and the other set-aside entries.

- _Approach:_ give the store's listing a diagnostic that warns without omitting the record, carrying each set-aside
  entry's identity, section and reason into the projection's warnings; let the refused gate result carry the readable
  matches and the remaining set-aside entries beside its refusal.

- _Files:_ `lib/store/ref/content-read.ts`, `lib/store/ref/codec.ts`, `lib/store/read.ts`,
  `lib/store/projection/inventory.ts`, `lib/inbox/listing.ts`, `lib/inbox/types.ts`.

- _Captured during:_ Errand `malformed-entry-isolation`, deferred at its first review pass.

### `[ ]` **Pass a named review source through a stacked delivery's status**

- _Created:_ `2026-12-22`
- _Id:_ `0f715b31`
- _Kind:_ `Fix`
- _Area:_ `Review`
- _Waits on:_ `review-orchestration-right-sizing`, which is changing the same file

Someone checking whether a named hosted source reviewed a stack can be told review is settled based on local reviews,
even after the head moves.

- _Observation:_ `arc review status --source <id>` on a stacked delivery reads each pull request's review state without
  the named source (`status-composition.ts`, the `deliveryTargets.map` call to `readDischarge`), and applies the name
  only to a pull request still outstanding. A single pull request's status passes it through (`status-singleton.ts`).
  At a local review's own commit the name was therefore already ignored. Since #1580 it is also ignored after the head
  moves: with a plan that lists `codex-pr` first and reviews that ran locally, naming `codex-pr` now answers settled,
  where it used to ask for the hosted review. The merge checkpoint names no source, so it is not affected.

- _Approach:_ decide what a named source means for a pull request whose review another source already settled, then
  pass it to every read the answer covers, and to the work-unit form of the discharge reader. Test the default, the
  local source and a hosted source by name on a two-member delivery after a head move that changes nothing reviewed.

- _Files:_ `scripts/review-gate/status-composition.ts`, `scripts/review-gate/policy/hosted-reservation-discharge.ts`.

- _Captured during:_ Errand `settled-local-pass-discharge` (#1580), deferred at its second complete review pass.

### `[ ]` **Keep sequential landing review current through preparation and no-effect recovery**

- _Created:_ `2026-12-22`
- _Id:_ `2c8605f8`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`
- _Waits on:_ `delivery-rebuild-continuity`, whose move of a stack to the head-bound model (its § D11) changes the code
  under this fix

A session landing a stack in sequence can be blocked by its own preparation, then remain blocked after clearing the
reservation even though the work-unit review is still settled.

- _Observation:_ With Member 2 review discharged and PR #619 checks green, sequential `delivery land prepare`
  reserved operation `0a7928e6-a935-4782-93f4-06cb48338c2f`, but `delivery land apply` refused at
  `readiness-revalidation / before-lock-release / review-readiness-refused / review-unsettled`. The exact-target
  review status said the public delivery continuation was not current: preparation's own reservation had advanced
  Delivery State beyond that continuation. No lock was released and no merge occurred. `delivery reconcile` proved
  no effect and cleared the reservation, but advanced the state again; work-unit review remained settled while
  exact-target status remained blocked. An unchanged `npx arc attest evidence-applicability --json` renewed the
  continuation without repeating verification or review, but the refusal did not offer that typed remedy.

- _Approach:_ Make sequential prepare-to-apply readiness evaluate the exact operation against a bounded
  pre-reservation review projection, as native preparation already does, without relaxing state, PR, head, check,
  or review guards. Cover both a successful sequential prepare-to-apply path and stale or mismatched refusals. On
  no-effect recovery, surface a typed unchanged-Candidate continuation renewal or explicit Owner-directed escape
  hatch, rather than stranding a routine retry or demanding new gates when the subject and members did not change.

- _First:_ recheck this against `delivery-rebuild-continuity`'s § D11 once it lands: moving the stack to the head-bound
  model may remove the readiness check that refused.
- _Scope:_ Genuine unlinked sequential delivery and its no-effect recovery. This is separate from the registered
  native-route guard above; it does not bypass independent verification, review, or merge authority.

- _Files:_ `packages/arc-framework/src/scripts/review-gate/status-composition.ts`,
  `packages/arc-framework/src/handlers/delivery-execution.ts`, `packages/arc-framework/src/lib/delivery/landing.ts`,
  and delivery landing/status integration tests; the typed recovery workflow only if needed.

- _Captured during:_ `evidence-applicability` Member 2 landing dogfooding, 2026-09-14.

### `[ ]` **Audit workflow stops against the authoring convention and the one-answer rule**

- _Created:_ `2026-06-02`
- _Id:_ `f8d88b26`
- _Kind:_ `Improve`
- _Area:_ `Guidance and skills`
- _Waits on:_ `review-orchestration-right-sizing`, whose Phase 7 rewrites several of these workflows

Agents following workflows can stop to ask for decisions with only one defensible answer or receive a refusal that gives
them no command to continue.

- _Observation:_ `strategy-workflow-authoring.md` § Interlock markers sets how a workflow's stop is written: the advance
  signal's form, embedded placement, no standalone stop step, and the gate kept apart from the fire. No check enforces
  it, and a workflow written before it may still say a bare "await direction". Three neighbors read the same callouts.
  `DEV-RULES.ARC` § Rule Authority has "A stop with one answer", and agents still stop on workflow-mandated asks that
  have one defensible answer. Two results once came back with no runnable next step: teardown's refusal when it cannot
  resolve its lifecycle authority ref, and review status's `rerun-checkpoint`, which names an action without a
  command. A harness may refuse destructive Git hidden inside a shell wrapper, and nothing tells a workflow author to
  emit such a command directly.

- _Approach:_ audit every workflow's stop callouts against § Interlock markers and tighten the advance-signal wording,
  a line or two each. In the same pass, list the asks a workflow mandates that have one defensible answer, and either
  remove the stop or say what decision it carries. Recheck the two results above and give each a runnable next step if
  it still lacks one. Add a line to `strategy-workflow-authoring.md` that a workflow emits a destructive Git command
  directly, never inside a shell wrapper. Package source first, then the synced copy.

- _Captured during:_ the retirement of `interlock-release-refinement`; joins that unit's entry on the interlock-marker
  audit with the one-answer audit from its entry `2888a04b` and the direct-commands note from its entry `4a976e1f`.

### `[ ]` **Name the waiting inbound entries in `arc abandon`'s impact plan**

- _Created:_ `2026-12-22`
- _Id:_ `1d2bfa91`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`
- _Waits on:_ `review-orchestration-right-sizing`, whose branch changes handleStoreAbandon

When someone abandons a unit, the preview omits any waiting inbox entries that will disappear and any planned units that
depend on it.

- _Observation:_ `arc abandon <slug>` removes a design unit's records, its inbound list among them, but the impact plan
  `handleStoreAbandon` prints names only the primary, the checkout and the refs, plus any integrating unit that depends
  on it. A unit abandoned with entries waiting in its inbound list loses them without a line saying so, and they stay
  readable only in the unit's store history. Before a retirement by hand the list has to be checked separately with `arc
  inbox <slug>`. The plan also passes `dependentsOf` only the integrating units, so a planned unit whose `Depends On`
  names the abandoned one is not named either.

- _Approach:_ read the unit's inbound list when composing the plan and print the count and each entry's title, and name
  every dependent, whatever its state. Test a unit with waiting entries, one with none, and one a planned unit depends
  on.

- _Captured during:_ `autonomy-levels` draft-design, before abandoning two stubs whose inbound lists had to be checked
  by hand.

### `[ ]` **Make the store's README and its `single-writer` rule say what the code does**

- _Created:_ `2026-12-22`
- _Id:_ `a365b681`
- _Kind:_ `Improve`
- _Area:_ `Storage and sync`

Callers who follow the store README and check only the top-level push or pull result can miss a failed outcome inside a
reported success.

- _Observation:_ two descriptions promise more than the code does, with no wrong result found from either.
    - `lib/store/README.md` says every operation returns an `ok` result or a typed refusal. `push` and `pull` can return
      `ok` with a failed outcome inside `publishes` or `pulls` (`PublishOutcomeSchema`, `PullOutcomeSchema`), so a caller
      that checks only the outer status misses it.
    - The registry declares `writerRule: "single-writer"` for metas, task lists and machine records. Nothing in the ref
      backend reads that value: `checkRefWriterRules` tests only `write-once`, and `write-current.ts` tests `create-only`
      and `write-once`. A stale write to these kinds is still kept from merging, by `merge: "single-writer"`.
- _Approach:_ state the partial result in the README and check that each caller of `push` and `pull` reads the inner
  outcomes. For the rule, either drop the value in favor of `cas`, or say beside it which layer keeps a record to its own
  checkout. Do not add a new refusal without a case that needs one.
- _Captured during:_ a read-through of the store's write and sync paths.

### `[ ]` **Refuse `arc activate <unit>` in a checkout that isn't that unit's**

- _Created:_ `2026-12-23`
- _Id:_ `ef28968a`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

When someone activates a unit from the wrong checkout, ARC can create its branch there or rename an unrelated branch.

- _Observation:_ `arc activate <unit>` acts on the checkout it runs in, and nothing compares that checkout's marker with
  the named unit. From another unit's detached planning checkout, or from the base, it cuts the named unit's work branch
  there; on a branch no work item links, it renames that branch. A branch another item links is refused. Only the
  workflow's first step checks today. In the same function (`planActivationBranch`,
  `lib/work-unit/verbs/activation-branch-plan.ts`): a deactivated unit activated again from the base or a detached
  checkout is told its own kept branch is "already taken; choose another --type", which would cut a second branch
  without the earlier commits. Both read in the code, not reproduced.
- _Approach:_ refuse when the checkout's marker names another item, with the right checkout's path. When the taken branch
  is linked to this unit, say to switch to it and activate again.
- _Captured during:_ a read-through of the lifecycle commands.

### `[ ]` **Let a published unit with no pull request yet be reopened or abandoned**

- _Created:_ `2026-12-23`
- _Id:_ `7116936d`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`
- _Waits on:_ `review-orchestration-right-sizing`, which changes src/handlers/lifecycle.ts and what a reopen does

After publishing a unit and before opening its pull request, a person can neither reopen nor abandon the unit.

- _Observation:_ `arc publish` comes before the pull request is opened. In between, `arc reopen` says the merge state
  can't be confirmed, and `arc abandon` sends the person to `arc reopen`. `resolvePrMerged` reads every failure of
  `gh pr view` as unknown, "no pull requests found" included. The only way out is to open the pull request first. Read
  in the code, not reproduced.
- _Approach:_ tell "no pull request" apart from "could not ask" and treat the first as not merged. Keep refusing when the
  host can't be reached.
- _Captured during:_ a read-through of the lifecycle commands.

### `[ ]` **Refuse to deactivate or abandon a design unit whose branch has already merged**

- _Created:_ `2026-12-23`
- _Id:_ `7e2ef4c1`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`
- _Waits on:_ `72a08fd6`, whose landing check this should use

If a unit's branch merges before publication, someone can still abandon the unit or send it back to planning even though
its changes have landed.

- _Observation:_ ADR-026's amendment on merged units says a guard keeps `abandon` away from one, since merging is the
  final commitment. Nothing implements it for a unit still `Active`: `resolvePrMerged` (`src/handlers/lifecycle.ts`) is
  called only for `reopen`, and neither `handlers/abandon-store.ts` nor the deactivate path reads whether the branch has
  landed. A unit merged on the host before `arc publish` could be recorded as abandoned, or sent back to planning, with
  its work on the base. Read in the code, not reproduced.
- _Approach:_ write the failing case first: an `Active` unit whose branch is in the base. Then refuse both verbs with the
  finishing route as the remedy.
- _Captured during:_ a read-through of the lifecycle verbs.

### `[ ]` **Say when abandoning or decomposing an item drops its open conflicts**

- _Created:_ `2026-12-23`
- _Id:_ `0e85a05f`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`

When someone abandons or splits an item, its open edit conflicts can disappear without warning, leaving the other
version only in history.

- _Observation:_ retiring an item clears every entry of its live ref, open conflict records included
  (`sweepRefRetirements`, `lib/store/ref/write-retirement.ts`), and no check was found that stops on or names a conflict
  in its draft or notes. The other side's text survives only in earlier commits of the item's history ref, where nobody
  is told to look. Read in the code, not reproduced.
- _Approach:_ reproduce with an item holding an open conflict in its draft. Then have the impact plan name each open
  conflict before the person confirms. `1d2bfa91` changes the same plan, so take them together. `arc decompose` needs the
  same line in its preview.
- _Captured during:_ a read-through of the store's write paths.

### `[ ]` **Have task close, publish and an interrupted pull say what they left out or kept**

- _Created:_ `2026-12-23`
- _Id:_ `1d2c1994`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`
- _Waits on:_ `review-orchestration-right-sizing`, which changes verbs/publish-store.ts

People get no notice when task close skips commits already on the base, a refused publish keeps dependency edits or a
pull stopped by a Git lock keeps earlier merges.

- _Observation:_ three results leave out something the person needs. `arc task close` leaves out commits that are already
  on the base when others remain, and refuses only when all of them are (`lib/work-unit/verbs/task-close.ts`).
  `arc publish` keeps its dependency edits when it is then refused, and the refusal doesn't say so
  (`reconcilePublication`). A pull stopped by Git's own lock doesn't say that earlier merges stand
  (`refGitLockRefusal`), though one stopped by ARC's lock does. Read in the code, not reproduced.
- _Approach:_ one line in each result, with a test for each. What the commands do stays the same.
- _Captured during:_ a read-through of the lifecycle verbs and the store's write paths.

### `[ ]` **Bring the technical overview and three ADRs back in line with the code**

- _Created:_ `2026-12-23`
- _Id:_ `abb0a1da`
- _Kind:_ `Improve`
- _Area:_ `Guidance and skills`
- _Waits on:_ `test-suite-contention-hardening`, which edits TECHNICAL-OVERVIEW.md

Developers reading the technical overview and decision records get outdated accounts of code structure, decision status,
which records are shared and how long an example can be.

- _Observation:_ four statements no longer hold. `TECHNICAL-OVERVIEW.md` § 2 describes three layers and a library that
  never reaches up, but omits `src/handlers/`, and 18 library files import `src/commands/`. ADR-020 is still Proposed,
  though accepted ADR-023 rests on it. ADR-035 item 3 says all delivery and review records move to the store, and its
  amendment names only checkpoints as staying local, while delivery plans, delivery state and reviews under way stay in
  the clone too. ADR-039's 600-line bound is below the 856 lines in `examples/check-runner/README.md`.
- _Approach:_ check each against the code first. Correct the overview. Bring each ADR's change as a proposal, since an
  accepted decision isn't rewritten to match what was built.
- _Captured during:_ a read-through of the codebase's structure.

### `[ ]` **Remove code that only tests reach**

- _Created:_ `2026-12-23`
- _Id:_ `b20de83e`
- _Kind:_ `Improve`
- _Area:_ `Review`
- _Waits on:_ `review-orchestration-right-sizing`, which changes the review engine

Maintainers reviewing the code have to determine whether routines the CLI and scripts never call, including a cleanup
and a guard, are obsolete or were meant to run.

- _Observation:_ an import scan found 29 files, about 1,400 lines, that neither the CLI nor the repository's scripts
  reach, and eight more in `review-gate/core/`, about 1,650 lines, that only tests run. Among them:
  `pruneRemoteTrackingRefs` (whose docstring says session start runs it), `cutErrandBranch`, `resolveHostedFallback`,
  `checkoutRefusalFromPreflight`, `lib/git/write-context.ts` (whose docstring claims a live guard),
  `core/lifecycle-tail.ts`, and the parked position with its three edges.
- _Approach:_ scan again once the wait ends, since much of this may be gone. For each, decide whether it should be called
  or removed: a prune or a guard that nothing calls may be a lost behavior. Live files import types from three of the
  eight. Split it if it outgrows one Errand. While there, test `fromFlip`, the form of an edge the store path runs.
- _Captured during:_ a read-through of the codebase's structure.

### `[ ]` **Warn when an interlock setting holds a value ARC doesn't know**

- _Created:_ `2026-12-23`
- _Id:_ `525a6960`
- _Kind:_ `Fix`
- _Area:_ `Setup and config`

If someone mistypes the setting meant to stop automatic sync, a handoff can sync anyway without showing a warning about
the setting.

- _Observation:_ an unknown `arc.syncInterlock` value falls back to `on-handoff`, which lets a handoff sync, while a
  person who mistypes `manual` meant to stop it. Unknown commit and push values fall back to `manual`, the stricter way.
  `resolveSettings` (`lib/config/resolved-settings.ts`) collects a warning for each, but no command was found that shows
  it. Read in the code, not reproduced.
- _Approach:_ set a misspelled value and see what `arc status --session-init`, `arc sync` and `arc config validate` say.
  Where nothing does, show the collected warning, naming the value in force.
- _Captured during:_ a read-through of the checks and interlocks.

### `[ ]` **Tell a resuming session which commits landed since its handoff, or that the handoff's commit is gone**

- _Created:_ `2026-12-23`
- _Id:_ `f9c598c4`
- _Kind:_ `Fix`
- _Area:_ `Session start and status`
- _Waits on:_ `review-orchestration-right-sizing`, which changes commands/agenda/context.ts

A session resuming from the default store gets no warning when commits have been added since handoff or the handoff
commit is missing from the branch.

- _Observation:_ session start compares a design unit's `Commit at Handoff` with the checkout only on the in-repo
  store (`compileHandoffFreshness`, `commands/agenda/context.ts`). On the ref store, the default, `readHandoffFields`
  calls `compileStateFreshness` instead, which lists changes to stored records and never looks at commits. So a branch
  that gained a commit after the handoff, or no longer holds the handoff's commit, starts with no note. The meta still
  records `Commit at Handoff`. Seen in three of three trial sessions whose handoff named a commit missing from the
  branch: the start-up output held no freshness note, and each opening report repeated the handoff's account.
- _Approach:_ on the ref store, add the commits since `Commit at Handoff` to the same note, capped in number, and say
  when that commit is not an ancestor of `HEAD` or can't be found. Print nothing when `HEAD` is the handoff's commit.
  The in-repo path doesn't test ancestry either. Once this lands, `session-init.md` § State authority and mismatches
  may need fewer words.
- _Captured during:_ an evaluation of what the session-start text prevents.

### `[ ]` **Prove that a merge names the head and method it was approved for**

- _Created:_ `2026-12-23`
- _Id:_ `de1305cb`
- _Kind:_ `Fix`
- _Area:_ `Tests and CI`

Maintainers relying on the merge tests would get no failure if the command stopped specifying the approved commit or
merge method.

- _Observation:_ `mergePinned` (`scripts/integration/merge-composition.ts`) sends GitHub `sha=` and `merge_method=`,
  so GitHub refuses a pull request whose head has moved. No test would fail if either were dropped:
  `merge-composition.test.ts` ignores the arguments, and so does the fake `gh` in the end-to-end tests. A delivery's
  separate merge has the `sha=` test (`hosts/github.test.ts`).

- _Approach:_ assert both arguments in the unit test, and show that it fails with each one removed. Tests only.

- _Sequencing:_ after `review-orchestration-right-sizing`, which changes this file, and before `errand-merge-release`,
  where no person looks at the head again before the merge.

- _Captured during:_ a read-through of the merge path on 2026-12-23.

### `[ ]` **Say when session start couldn't read the other checkouts, and stop probing two values nothing reads**

- _Created:_ `2026-12-23`
- _Id:_ `d49eaf09`
- _Kind:_ `Fix`
- _Area:_ `Session start and status`

When startup cannot read the checkout roster, the session loses its list of in-flight units and cleanup information
without being told the read failed.

- _Observation:_ when the `roster` read fails at session start, worktree cleanup and the units in flight vanish from
  the report with no line, because `RESUME_SLOTS` (`commands/agenda/orientation.ts`) leaves that read out.
  `cleanup.test.ts` expects the silence for cleanup, so check whether that part is deliberate. Separately,
  `pausedWork` and `inboundBackPressure` are probed at every session start (`probeDormantSessionState` in
  `commands/status/run.ts`) and nothing reads them. `commands/status/types.ts` calls them dormant until off-branch
  state is active, which it now is.

- _Approach:_ add the degraded line for `roster`. For the two probes, find what they were meant to show: wire each one
  up or delete it, with its schema field.

- _Captured during:_ a read-through of session start on 2026-12-23. Read in the code, not reproduced.

### `[ ]` **Correct a remedy and several descriptions that name behavior ARC no longer has**

- _Created:_ `2026-12-23`
- _Id:_ `04b2b401`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

Someone following the publication remedy is sent to a command option that no longer exists.

- _Observation:_ `LAST_COMPLETED_REMEDY` (`lib/work-unit/verbs/publish.ts`) tells the reader to use
  `--last-completed`, which is gone. These are out of date too: the docstring in `publish.ts`; the "sessionHandoff
  branch above" comment in `handlers/status.ts`; the SESSION-NOTES docstrings in `lib/handoff/`; and ADR-026's
  2026-06-16 amendment, which says the archive rides the pull request.

- _Approach:_ fix the remedy first and test that the command it names exists. The ADR needs an amendment by
  `strategy-adr-methodology.md`, not an edit in place.

- _Sequencing:_ recheck each after `review-orchestration-right-sizing` lands, since it changes neighboring code.

- _Captured during:_ a read-through of publication and session start on 2026-12-23.

### `[ ]` **Tell the person when a save from an editor that didn't reload removes someone else's lines**

- _Created:_ `2026-12-23`
- _Id:_ `b96cb483`
- _Kind:_ `Decide`
- _Area:_ `Storage and sync`

Editors who save without reloading can silently erase someone else's lines, and it is undecided whether ARC should warn
them or record a conflict.

- _Observation, a silent drop:_ two editors have the same projected file open in one worktree. The first saves and a
  command takes that in. The second then saves without having reloaded. ARC merges against what the first save landed,
  not the version the second one's stamp names (`selectPersistedBase` in `lib/store/projection/taken-in.ts`), so the
  first editor's lines read as deleted and leave the store and the file, with no conflict and no message. The rule
  exists so that one editor that never reloads doesn't undo itself, and ARC can't tell that editor from a second one.
  `base-selection.test.ts` holds the behavior: in "uses the last landed content for its old stamp after a refresh",
  the second save removes "first edit". It covers any Markdown file a person may edit. Changes made by ARC's commands
  or in another worktree survive, and the lost text stays in the ref's Git history.

- _Observation, a conflict settled by accident:_ when a stale save clashes, the file is redrawn with markers, but an
  editor that didn't reload still shows the old text. Its next save has no markers, so `parseMarkers` counts the
  conflict as resolved, the other writer's lines win and `applyResolutions` deletes the conflict record. The only sign
  is one `resolved <token>` line on stderr.

- _Approach:_ decide this before building. A save on an old stamp that removes lines landed since that stamp could be
  taken in with a notice naming them and how to restore them, or filed as a conflict. The notice keeps today's
  behavior for a single editor and may be enough. For the second case, don't count a conflict as resolved by a save
  that never held its markers.

- _Captured during:_ a read-through of how edits are saved on 2026-12-23. Read in the code and its test, not
  reproduced.

### `[ ]` **Refuse to take in a file that isn't valid UTF-8, and leave its bytes alone**

- _Created:_ `2026-12-23`
- _Id:_ `0949e410`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`

If someone saves a file containing invalid UTF-8, ARC can silently replace unreadable bytes in both the stored copy and
the file.

- _Observation:_ write-back decodes a file with `toString("utf8")` (`captureWriteBackFile` in
  `lib/store/projection/write-back.ts`), so each byte it can't read becomes a replacement character, first in the
  store and then in the file, with no word. `adoption-verdict.ts` and `materialization-file.ts` decode the same way.

- _Approach:_ decode strictly and refuse, naming the file and the remedy, with nothing written. Check whether the
  other two readers can also write what they decoded. Test with a Latin-1 file: the refusal, the untouched bytes, and
  a save that works once the file is converted.

- _Captured during:_ a read-through of how edits are saved on 2026-12-23. Read in the code, not reproduced.

### `[ ]` **Tell people when work lands on a unit or Errand that has ended on another machine**

- _Created:_ `2026-12-23`
- _Id:_ `7580892e`
- _Kind:_ `Decide`
- _Area:_ `Storage and sync`

When work arrives after a unit or Errand ends on another machine, it is unsettled who should be told and how they can
find the late work.

- _Observation:_ work written on one machine after another has ended the unit goes into history with little or no
  word. For an archived unit nobody is told, even of a clash. For an abandoned or decomposed one, a new record can be
  shown by no command. `ended-with-conflicts` is printed once, only by the pull that merges the conflicts; the machine
  that ended the unit hears nothing. No sync message says that a unit you hold has ended elsewhere.

- _Also:_ a route that reaches an Errand after it ended elsewhere merges into the archived description with no notice.
  If this machine abandons an Errand and another machine's end was published first, the pull withdraws the abandon and
  takes the returned entry back out of the inbox, and the line printed holds only a batch ID
  (`store-ref-withdraw-side-effects.test.ts` expects it). Abandon's plan doesn't say that the notes, spec and task
  list go out of view.

- _Approach:_ decide what each side is told, and which command lists late work afterwards. A notice to both sides and
  one listing may be enough. No test covers an entry routed on one machine meeting an end made on another.

- _Captured during:_ a read-through of how work ends on two machines. Read in the code on 2026-12-23, not reproduced:
  reproduce it before fixing.

### `[ ]` **Keep one damaged unit record from stopping every other unit**

- _Created:_ `2026-12-23`
- _Id:_ `e7c64e6a`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

A single damaged or conflicted unit record, even an archived one, can block people from closing tasks or changing the
state of unrelated work.

- _Observation:_ one unit record that doesn't parse, or has an open conflict, an unknown State, a malformed Pause or a
  bad Cohort path, stops every task close and most lifecycle moves on every unit (`requireCompleteInventory`),
  archived records included. One that doesn't parse also stops most Errand commands, `open` and `merge` among them
  (`acquireDerivedLocusEvidence`). The refusal names the record but no command.

- _No repair inside ARC:_ `projection/rights.ts` refuses the hand edit of a record that doesn't parse, because it
  can't read the owner, while its remedy says to make that edit. The likely cause is a record written by another
  build. A checkout whose own record is damaged would probably fail at the start of every command with a raw schema
  error (`addCurrentCohortCopies`); `--skip-projection` avoids it.

- _Smaller:_ a pull that fast-forwards onto a damaged record says nothing (`observeSyncChecks` runs only on a merge),
  and `arc task close` hides the reason when the damaged record is its own unit's (`createTaskCommandContext`).

- _Approach:_ refuse only the act that needs the damaged record; name the command that clears each kind; give a record
  that doesn't parse one supported repair. Test each kind, an unreadable archived meta over the ref store and
  `--discard` on an archived unit's conflict.

- _Captured during:_ a read-through of how stored records are read. Read in the code on 2026-12-23, not reproduced:
  reproduce it before fixing.

### `[ ]` **Let a setup that stopped part-way be finished**

- _Created:_ `2026-12-23`
- _Id:_ `e4fdafc3`
- _Kind:_ `Fix`
- _Area:_ `Setup and config`

After an interrupted first install, a person can get stuck with setup saying ARC is already installed and update sending
them back to setup.

- _Observation:_ after a first install stops part-way, `arc init` says ARC is already installed and `arc update` says
  to run `arc init`. The manifest is written last, and `arc-config.yml` is 78th of 157 files. Deleting
  `.arc/system/arc-config.yml` should get out of it. Two more messages advise an `arc init` that refuses.

- _Misleading output nearby:_ `arc diff` says `arc update` will rebuild a missing base when it refuses for an edited
  file, and `arc health` probably lists projected work items as new files.

- _Approach:_ recognize an unfinished install and resume it, or name the one step that clears it. Test by stopping an
  install at several points.

- _Captured during:_ a read-through of installation and updates. Read in the code on 2026-12-23, not reproduced:
  reproduce it before fixing.

### `[ ]` **Update a unit's Design field when an extraction takes its whole design file**

- _Created:_ `2026-12-23`
- _Id:_ `8ad673d8`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

After an extraction removes a unit's entire design file, a session can still be pointed to the missing file and blocked
from activating or integrating the unit.

- _Observation:_ an extraction that keeps none of a design file leaves the meta's `Design` naming a file that's gone
  (`prepareDecomposeExtraction` never writes it). The next `--preflight` refuses `planning-profile`, `arc view design`
  shows the surviving half or nothing, and the activate and integrate workflows tell the agent to stop.
  `extraction-scenario.test.ts` lands this and never checks `Design`. No unit in this repository has it today.

- _Approach:_ write `Design` from what remains, or refuse the extraction with the choice to make. Extend that test to
  check the field and the next `--preflight`.

- _Captured during:_ a read-through of splitting a unit. Read in the code on 2026-12-23, not reproduced: reproduce it
  before fixing.

### `[ ]` **Say what teardown, returning a checkout and abandon will remove, before they do**

- _Created:_ `2026-12-23`
- _Id:_ `37ce58e7`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`
- _Waits on:_ `review-orchestration-right-sizing`, which changes teardown-store.ts and the abandon commands

People retiring a checkout can lose ignored files or unpushed commits without warning, and returning a checkout to its
base can overwrite an ignored file.

- _Ignored files:_ files Git ignores that aren't ARC's go with a unit's worktree at teardown, unannounced, a changed
  local `.env` included. Returning a checkout ARC didn't make to its base can replace an ignored file that the base
  tracks: `returnRetiringCheckout` runs `git switch` or `git merge --ff-only` without `--no-overwrite-ignore`.

- _Commits:_ abandon's plan and report don't count the unpushed commits that go with the branch, though pause checks
  them (`readUnsharedWork`), and don't say when the folder to be deleted is the one you're in. It can also drop ARC's
  copy of origin's branch, with someone else's commits in it, when origin's branch is already gone. A commit that
  differs from a landed one only in whitespace counts as landed (`git cherry`), so its branch is deleted.

- _Outcomes:_ a teardown that keeps a branch still reports `torn-down` and exits 0, and `runStoreTeardown` says
  "Prune: done" though it prunes nothing. Teardown from inside the unit's own worktree runs an older file reconcile
  (`createStoreSelfTeardownHusk`) that can refuse or bring back a removed working-memory entry.

- _Approach:_ list ignored files that aren't ARC's and unpushed commits in the plan, and stop for a yes when there are
  any; add the missing flag; report what was kept. Missing tests: `reapRetiringRemote` when origin's branch has moved
  past ARC's copy, and a spawn against a teardown under the worktree lock.

- _Captured during:_ a read-through of how checkouts are removed. Read in the code on 2026-12-23, not reproduced:
  reproduce it before fixing.

### `[ ]` **Keep another writer's change when a file that isn't Markdown is saved or emptied**

- _Created:_ `2026-12-23`
- _Id:_ `8197a5c5`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`

If someone saves a stale copy of a file other than Markdown, another writer's edits can vanish silently, and emptying
the file clears the stored copy everywhere.

- _Observation:_ a stale save of a projected file that isn't Markdown can drop another writer's change without a word
  (`stampless.ts`) when this worktree has recorded no earlier take-in of it. Emptying such a file empties the stored
  record everywhere, while emptying a Markdown one is ignored. It covers files in a person's scratch folder and extra
  files in a unit's folder.

- _Read beside_ the entry on a save from an editor that didn't reload (`b96cb483`). This repository's editor tests
  found that Zed never reloads a file changed on disk, so a stale save is ordinary use there, and advice to reload
  doesn't help.

- _Approach:_ decide it with that entry: the same notice or conflict should cover both kinds of file, and an emptied
  file should need confirming whatever its type. An archived spec accepted the first case; say in a current document
  which losses are accepted.

- _Captured during:_ a read-through of how edits are saved. Read in the code on 2026-12-23, not reproduced: reproduce
  it before fixing.

### `[ ]` **Say when a hand edit clashes, and keep the messages of a command that throws**

- _Created:_ `2026-12-23`
- _Id:_ `3a77823f`
- _Kind:_ `Improve`
- _Area:_ `Storage and sync`

People get no command message when a hand edit creates a conflict, and a command that crashes also drops any pending
messages about those files.

- _Observation:_ nothing is printed when a hand edit clashes and a conflict is filed; the file is redrawn with both
  sides between markers. A command that throws doesn't print the projection messages raised after it started, because
  Commander skips `postAction` and `endProjection` never runs, so one-off messages are gone.

- _Upgrades:_ one that raises `PROJECTION_INDEX_FORMAT` holds back every hand edit not yet taken in. Nothing is lost
  and each file is named, but it has shipped three times.

- _Lists:_ one malformed entry blocks every write to its list, routing included. The message names each bad entry, and
  fixing them in the file works.

- _Approach:_ print one line naming the file and `arc status --conflicts` when a conflict is filed, and flush
  projection messages on failure too.

- _Captured during:_ a read-through of how edits are saved. Read in the code on 2026-12-23, not reproduced: reproduce
  it before fixing.

### `[ ]` **Finish the Errand commands' stops with what happened and what to do**

- _Created:_ `2026-12-23`
- _Id:_ `9c7b566b`
- _Kind:_ `Fix`
- _Area:_ `Errands and inbox`
- _Waits on:_ `shared-inbox-model` and `review-orchestration-right-sizing`, which both change handlers/errand.ts

Someone opening an Errand can lose their place in the queue without warning or get an error that leaves them unsure
whether the Errand opened.

- _Queue place:_ a full-protection open refused after its claim loses the entry's place in the queue without saying
  so; `errand-open-rollback-cli.test.ts` asserts the emptied queue.

- _Open or not:_ a partial open whose queue drop is refused exits 1 without saying the Errand is open. The same code
  (`locus.errand-open.inbox`) also means nothing opened, a retry says to settle or leave, and `leave` refuses under
  partial.

- _Close:_ an Errand closed on an unchanged base whose last write fails can't be finished by close or abandon; opening
  the same slug again recreates the branch, and then close works. Close on a pull request that hasn't merged says
  "unverifiable", not that it isn't merged yet.

- _Promotion:_ afterwards no file or command shows the original entry's text, though the store keeps it.

- _Approach:_ recheck each once both units below have landed, since they change these commands, then fix what is left.

- _Captured during:_ a read-through of the Errand commands. Read in the code on 2026-12-23, not reproduced: reproduce
  it before fixing.

### `[ ]` **Decide who may archive or abandon another person's design unit**

- _Created:_ `2026-12-23`
- _Id:_ `c738df4a`
- _Kind:_ `Decide`
- _Area:_ `Design-unit lifecycle`

Project members lack an agreed rule for who may archive or abandon someone else's design unit, which anyone with write
access can currently do without warning.

- _Observation:_ anyone with write access can archive or abandon another person's design unit with no warning, while
  an Errand refuses. No ADR or spec was found that decides it.

- _Approach:_ a strong default with an override fits here: refuse unless the person confirms that they are acting on
  someone else's unit, naming the owner, and record who ended it. It matters once a second person uses a project;
  `stalled-work-handover` covers the case where the owner is gone.

- _Captured during:_ a read-through of how work ends on two machines. Read in the code on 2026-12-23, not reproduced:
  reproduce it before fixing.

### `[ ]` **Remove unused code and correct comments and records that no longer match**

- _Created:_ `2026-12-23`
- _Id:_ `b798f36b`
- _Kind:_ `Improve`
- _Area:_ `Guidance and skills`
- _Waits on:_ `review-orchestration-right-sizing` and `shared-inbox-model`, which change several of these files

Someone switching machines during delivery or review can lose access to work in progress that ARC's documentation says
is shared.

- _Errands:_ the `handleErrandPromote` docstring; module docstrings in `handlers/errand.ts`, `lib/errand/index.ts` and
  `record.ts`; the `arc errand abandon` help; ADR-012's amendment naming `appendImportPersonal`; `renderArgument` in
  `lib/errand/terminal-authority.ts`, which never closes its quote.

- _Checkouts:_ "Dormant" in `derived-reader.ts`, `derived-roster.ts`, `derived-lifecycle-evidence.ts` and
  `occupancy-marker.ts`; the module docs of `worktree-marker.ts` and `verbs/teardown.ts`;
  `createSpawnedLocusWorktree`, which has no caller.

- _Store:_ `handleDormantStoreCommand`; `FAMILY_REGISTRY`'s `sync`; the root `.machine-id` in `MACHINE_LOCAL_PATHS`;
  the `outcomes` namespace; `readStoreCompletedBranches`; the store README's "every operation returns ok or a
  refusal"; `kinds/README.md` without `review/evidence-root-selection`; the `store-raw-state` lint list without the
  cohort, lineage, task-list and cut-map parsers; the projection README's "save mode includes completed files".

- _ADR-035_ says some records are shared that the code keeps on one machine: the delivery plan, state and authoring
  map, and review's in-flight records. Someone who changes machines loses them, and no workflow mentions `arc delivery
  transfer`, which carries the plan. It also still names `importQueue`.

- _Install and review:_ docstrings in `occupied.ts`, `merge.ts`, `lib/config/index.ts`, `template/files.ts` and
  `handlers/init.ts`; the comment on Errand progress in `runtime/fix-consequence.ts`; `createLineageReviewComposer`'s
  docstring; `gating`, which nothing acts on.

- _Approach:_ recheck each name first, then sweep by area.

- _Captured during:_ a read-through of the code's structure. Read in the code on 2026-12-23, not reproduced: reproduce
  it before fixing.

### `[ ]` **Give a contributor their own brief after a compaction, as session start does**

- _Created:_ `2026-12-24`
- _Id:_ `e93cfc93`
- _Kind:_ `Fix`
- _Area:_ `Session start and status`
- _Waits on:_ `review-orchestration-right-sizing`, which changes lib/recover/page.ts

After a compaction, a contributor's recovery instructions omit their own brief and tell them to read only the listed
files.

- _Observation:_ `compileManifestReads` (`commands/agenda/reads.ts`) adds `AGENT-BRIEF.CONTRIBUTOR.md` to the reads at
  session start when the role is contributor. The recovery page builds its list without it, calls that list the
  complete recovery read, and tells the agent to read no other instruction file. So after a compaction a contributor's
  session works without its own brief. Read in the code, not reproduced.

- _Approach:_ build both lists from one function that knows the role. Test the recovery page for a contributor and for a
  maintainer.

- _Captured during:_ a read-through of the shipped workflow text on 2026-12-24.

### `[ ]` **Keep the commit footer's grammar in one place, and make the guidance match the check**

- _Created:_ `2026-12-24`
- _Id:_ `b5318b13`
- _Kind:_ `Improve`
- _Area:_ `Checks and hooks`

When writing a commit footer, contributors get different lists of accepted forms from the guidance and the check.

- _Observation:_ the forms a `Context:` footer may take are written in several places that differ.
  `lib/commit-check/policy.ts` suggests `standalone (planning)`, which `commit-footer.md` doesn't list, and it accepts
  other meta and task-list forms the method leaves out. `contextAttribution` in `lib/store/in-repo/lookup.ts` is a
  second copy in code, and `strategy-work-organization.md` keeps a list of its own.

- _Check first:_ whether the method's rule for an incidental fix during planning can lead to a footer the hook refuses.
  It reads that way, and nobody has tried it.

- _Approach:_ one grammar in code that both callers use, and one list in the method that the strategy links to. Add a
  test that every form the method lists passes the check.

- _Captured during:_ a read-through of the shipped workflow text on 2026-12-24.

### `[ ]` **Catch method declarations that are missing, unused or misspelled**

- _Created:_ `2026-12-24`
- _Id:_ `3009fb6c`
- _Kind:_ `Fix`
- _Area:_ `Checks and hooks`
- _Waits on:_ `review-orchestration-right-sizing` and `shared-inbox-model`, which rewrite some of these workflows

Workflow authors can pass the audit with missing or unused method declarations, and misspelled method names in project
files may also pass.

- _Observation, mismatches the audit passes:_ `session-handoff.template.md` uses `commit-footer` and doesn't declare it.
  `prepare-design-unit.md` and `verify-design-unit.md` declare it and never use it, and `verify-design-unit.md` uses
  `validate-criteria` undeclared. `prepare-design-unit.md` also commits the review copy without giving a message or a
  footer. `audit-method-triggers.ts` checks only that each method can be reached, and it doesn't read skills.

- _Observation, projects' own files:_ `strategy-workflow-authoring.md` says the hooks check that declared names are real
  methods. A misspelled name in a project's own workflow, or in a method it has edited, was read to pass. Reproduce
  this one first.

- _Approach:_ compare each workflow's declarations with the methods its body names, in both directions, and check names
  in project files. Correct the workflows above. If a full comparison brings too many false reports, say what the audit
  can't see in the strategy instead.

- _Also:_ no test would fail if the task interlock's callout were deleted from `process-task-loop.md`; add one.

- _Captured during:_ a read-through of the shipped workflow text on 2026-12-24.

### `[ ]` **Correct shipped guidance that names missing folders or lists only part of a set**

- _Created:_ `2026-12-24`
- _Id:_ `9dae3945`
- _Kind:_ `Improve`
- _Area:_ `Guidance and skills`

Readers of the shipped guidance are sent to folders that do not exist and get a trigger table that lists fewer than half
the methods.

- _Observation:_
    - `arc/system/README.md` ships and names `agent/`, `commands/` and `githooks/`, which aren't there.
    - The trigger table in `strategy-session-operations.md` lists fewer than half of the methods.
    - The interlock types are listed in two ways.
    - Three `.template.md` workflows have nothing to fill in, so they needn't be templates.
    - Nothing shipped links to `add-agent.md` or `maintain-project-docs.md`.
    - `audit-domain-rules.ts` appears to check files the package doesn't have, so it would always pass.

- _Approach:_ check each before changing it. Fix or remove the wrong text, and link the two workflows or drop them. For
  the table, point at the methods folder unless the full list earns its place.

- _Captured during:_ a read-through of the shipped workflow text on 2026-12-24.

### `[ ]` **Say why `arc check increment` skipped a planning file that was already saved, and how to check it**

- _Created:_ `2026-12-24`
- _Id:_ `66409901`
- _Kind:_ `Fix`
- _Area:_ `Checks and hooks`
- _Waits on:_ `review-orchestration-right-sizing`, which changes handlers/check/run.ts and run-output.ts

If a session saves a planning file before running `arc check increment`, the command skips its file checks and exits
successfully without explaining why.

- _Observation:_ the checks on stored files (`lint:md:selection`, `lint:md:underwrap:selection` and
  `lint:arc:links:selection`) cover only files changed since the last `arc save`. A session that saved its spec first
  and then ran `arc check increment` got "not selected (no files to check)" for all three, and exit 0. It decided the
  command can't check a spec at all, linted the file by hand, and so missed the other two checks. The planning
  workflows do put the check before the save, but they don't say that the order matters.

- _What works today:_ naming the file, saved or not: `arc check run lint:md:selection lint:md:underwrap:selection
  lint:arc:links:selection --paths <file>`. Confirmed on a saved draft on 2026-12-24.

- _Approach, the command:_ when none is selected because nothing changed since the last save, say that, and print the
  command above with the unit's own planning files. Don't count those checks as passed.

- _Approach, the workflows:_ in `create-spec.md`, `draft-design.md`, `generate-tasks.md` and `init-design-unit.md`, say
  that the check covers unsaved edits, so it runs before `arc save`, and give the form that names the file for one
  already saved.

- _Do with it:_ `14b4df78`, the same misleading result for tracked Markdown that isn't staged. One Errand.

- _Captured during:_ `autonomy-levels` create-spec, 2026-12-24.

### `[ ]` **Take in remote state before `arc archive` writes**

- _Created:_ `2026-12-24`
- _Id:_ `ee02e3a1`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

When someone archives a unit that another clone handed off since the last sync, the resulting conflict blocks every
clone from starting or listing design units.

- _Observation:_ `arc archive` writes the archived record first and meets the remote only when it publishes. If another
  clone has handed the unit off since this one last synced, the two versions of the meta clash. The archive reports
  "Archive persisted; completion is pending", and from then on every clone refuses to start or list design units until
  someone discards the leftover version. Reproduced with two clones, both when the archive ran online and when it ran
  offline and synced later. The archived version is kept either way, and discarding the other one clears it.

- _Approach:_ pull before the archive writes, as `arc handoff write` now does, and go on when the remote can't be
  reached. Weigh against it a rule that a clash on an archived record never stops other units, since the kept version is
  always the archived one; that would cover the offline case too.

- _Captured during:_ the change that makes a handoff pull before it writes.

### `[ ]` **Let a checkout close while another unit's file it shows holds a conflict**

- _Created:_ `2026-12-24`
- _Id:_ `aa3f0075`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`

Someone trying to close an Errand can be blocked by a conflict in another unit's notes, even if the Errand never touched
the file.

- _Observation:_ every checkout shows the files of every open design unit, and `arc errand close` refuses with
  `preservation-unproven` while any file it shows holds an unresolved conflict. So a clash in one unit's notes stops
  every Errand in every checkout from closing until that unit's own session resolves it. Seen on 2026-12-24: two
  conflicts in one unit's notes held the close of an Errand that had never touched the file.

- _Approach:_ hold the close only for conflicts this checkout could lose, such as an unsaved edit of its own. The other
  unit's two versions are already in the store and survive the checkout's removal.

- _Captured during:_ closing an Errand after its merge.

### `[ ]` **Say so when a check can't start because the temporary folder is full**

- _Created:_ `2026-12-24`
- _Id:_ `36972ace`
- _Kind:_ `Fix`
- _Area:_ `Checks and hooks`

When simultaneous checks fill the temporary folder, people whose checks fail to start get a Git error that leaves them
to find the disk-space problem themselves.

- _Observation:_ on 2026-12-24 several checks starting at once filled the temporary folder, and those that lost failed
  with "Required local Git code objects or independent Git administration could not be established". The message names
  neither the full disk nor the folder, so two sessions had to look for the cause themselves. Each check copies the
  source first, about 190 MB here, and on many Linux systems the temporary folder is held in memory.

- _Approach:_ keep the cause of the failed copy or Git command, and when it is a lack of space or of quota (`ENOSPC`,
  `EDQUOT`, or Git's own text for either), say that, name the folder and the space it needs, and give the remedy: free
  some space, or set `TMPDIR` to a folder on disk. Consider checking the free space before the copy starts. Test with a
  small file system or a stubbed error.

- _Captured during:_ a look at source copies left behind by ended checks.

### `[ ]` **Let a check's kept source copy go when its plan never settles**

- _Created:_ `2026-12-24`
- _Id:_ `eb46a532`
- _Kind:_ `Decide`
- _Area:_ `Checks and hooks`

When an interrupted upload leaves a check plan unsettled, its source copy can sit on disk indefinitely, and runners lack
a decision on when it should be shown or removed.

- _Observation:_ since #1629 a later check removes a copy once the adapter reports its plan settled. A plan whose
  upload to another machine was cut off can stay "unknown" for good, so its copy, about 190 MB here, is never removed
  and nothing says it is there. On 2026-12-24 eight of sixteen leftover copies were like this. Nothing in ARC reads a
  copy again after the command that made it has ended: each check captures afresh under a new plan.

- _Approach:_ decide between an age limit (remove the whole folder once its command has ended and nothing in it has been
  used for some days), a line in `arc verify` that lists such copies and their size, or both. If a limit is chosen, the
  README's rule that a person removes a copy only after the plan settles changes with it.

- _Captured during:_ a question about moving temporary files from memory to disk.

### `[ ]` **Find out why review commands take 16 to 22 seconds each on Windows**

- _Created:_ `2026-12-26`
- _Id:_ `97a02abf`
- _Kind:_ `Find out`
- _Area:_ `Review`

Reviewers on Windows wait 16 to 22 seconds per command, and it remains unclear how much of that delay comes from
starting Git.

- _Observation:_ On native Windows, `arc review local prepare` took 21.9 s, `local attest` 16.0 s and `respond` 21.8 and
  22.1 s; on Linux the same calls took 0.8 to 1.3 s. A whole clean local review took 92 and 98 s at `f8579a057f` and 72
  and 73 s at `e9ebba7a20`, against 5 to 7 s on Linux, so it predates `review-orchestration-right-sizing`. A person
  reviewing on Windows waits through several of these per look, and hosted Windows runs stop review tests at their
  command limits.

- _Unmeasured cause:_ on Linux, each of the three starts 114 to 189 Git processes. `reduce`, which starts 14, took 3.0 s
  on Windows against 0.4 s. That starting Git is what costs the time on Windows is suspected, not shown.

- _Approach:_ first measure on Windows how much of one command's time goes to starting Git and how much to its own work.
  If Git starts dominate, find the reads that repeat within one command and share them, as the store's reads already do.
  Route any design change separately.

- _Related, not the same:_ `7a115f64`, `respond`'s CPU time on very large Candidates, seen on Linux.

- _Captured during:_ `review-orchestration-right-sizing`, its Windows runs before the landing walk.

### `[ ]` **Run a hosted review when the user names one, after a clean review or a fix**

- _Created:_ `2026-12-26`
- _Id:_ `77fc688f`
- _Kind:_ `Fix`
- _Area:_ `Review`
- _Waits on:_ `review-orchestration-right-sizing`, which rewrites the same source-selection code

After a commit follows a clean review or someone makes a substantial fix, a person who explicitly asks for a hosted
review is refused.

- _Observation:_ after a clean review, one more commit leaves a "delta check" of the new change, and after a material
  fix, a check of that fix. Both run on `delegated-agent`, which is a sound default: a hosted source reads only the whole
  pull request. But naming a hosted source is refused outright. On #1625 at `8ce113db24`, with one of two complete
  passes used, `arc review status --source codex-pr --coverage complete` answered `blocked`,
  `delta-check-local-review-required`. After a fix the code is `material-fix-local-review-required`. The rule dates from
  `252806d7ef`. `review-orchestration-right-sizing` keeps both refusals while a local reader can run; its additional
  complete pass appears to be the only way to a hosted one, and neither refusal mentions it.

- _Approach:_ keep the local default, and let an explicit hosted choice override it. When the user names a hosted source
  that `review.standard_sources` lists and the pull request exists, admit a whole-target complete pass on it, counted
  against `review.standard_max_passes`, with the ceiling's usual question when the passes are spent. That unit already
  lets a complete hosted pass stand as the later read where no local reader can run, so reuse that path, and settle in
  the plan whether it also stands for a fix's read when a local reader could have run. Have the default's message name
  the hosted choice and its command.

- _Also check:_ `arc review resolve -` offered the hosted pass at that same head, because its request said the Errand had
  no earlier review while ARC's record held one. If it still trusts the request over the record after that unit lands,
  have it refuse or correct the mismatch, so `resolve` and `status` can't disagree.

- _Tests:_ an explicit hosted source after a clean look and after a material fix, on an Errand and a singleton; the
  default still local; a spent ceiling still asks; a source the project doesn't list is still refused.

- _Files:_ `src/scripts/review-gate/policy/review-source-eligibility.ts`, `runtime/review-policy-remedy.ts` and
  `status-driver-refusal.ts` beside it, and the `code-review` method's Convergence section, all in
  `packages/arc-framework`

- _Captured during:_ `unrecorded-test-files-first`'s review of its second commit, 2026-12-26.

### `[ ]` **Lowercase "errand" in ARC's prose, and check that it stays that way**

- _Created:_ `2026-12-26`
- _Id:_ `2f614b55`
- _Kind:_ `Improve`
- _Area:_ `Guidance and skills`
- _Waits on:_ `review-orchestration-right-sizing`, which changes 18 of the 33 shipped files and adds about 60 such lines

In shipped guidance, readers keep seeing “errand” capitalized mid-sentence, which makes it read like a proper noun.

- _Observation:_ shipped prose under `packages/arc-framework/arc/` writes "Errand" with a capital mid-sentence 237 times
  out of 300, up from 129 out of 233 in October. "Design unit" is lowercase there, so the capital reads as a proper
  noun.

- _Decided:_ `c9d595ec`, in `prose-conventions`' inbound list, holds the rule, its exceptions and its reasons: defined
  terms are lowercase in running prose, and capitalized only at a sentence start, in a heading and as a glossary entry's
  bold label. The enumerated list that keeps its capital is `Owner`, `Candidate` and `Class`; `Class` is new, since it
  names a metadata field and "class" alone is ambiguous. This entry takes that part of the unit and nothing else.

- _Approach:_ state the rule and its list in `DEV-RULES.PROJECT` § Documentation Standards. Sweep the package's shipped
  files, their `.arc/` copies and this repository's own briefs, rules and strategies. Add a check that flags an unlisted
  term capitalized mid-sentence outside headings, code spans and quoted literal names, with a mode that fixes what it
  flags, so a branch open during the sweep can merge the base and run it. Count again on the landed text first.

- _Leave alone:_ literal names, such as the personal inbox's `Errand` section; code identifiers and stored values; ADRs,
  `supplemental/analysis/`, archived records and `docs/`; code comments and test names.

- _Also:_ close `c9d595ec` when this lands, since nothing of it remains for that unit but the CLI's text, a separate
  entry.

### `[ ]` **Lowercase "errand" in the text the CLI prints**

- _Created:_ `2026-12-26`
- _Id:_ `36bbab5c`
- _Kind:_ `Improve`
- _Area:_ `Guidance and skills`
- _Waits on:_ `2f614b55`, which states the rule and lands first

People reading CLI help, results or refusal messages repeatedly see “errand” capitalized mid-sentence.

- _Observation:_ help text, results and refusals in `packages/arc-framework/src/` write "Errand" mid-sentence, on up to
  394 lines in 100 files. About 114 test lines in 64 files check that wording.

- _Approach:_ apply the rule `2f614b55` states to text a person reads, and update the tests that check it, in one
  mechanical change. Change no behavior. Reuse that entry's fixing mode where it can read a string literal; otherwise
  keep the script used, so a branch open during the sweep can merge the base and run it. Count again before starting.

- _Leave alone:_ a value that code compares, parses or stores, read one by one (21 lines hold exactly `"Errand"`:
  section names, record labels and a review's vehicle among them); text that starts a sentence, a line or a label; code
  comments and test names.

- _Check:_ search the shipped workflows for any quoted CLI message that changes, and update the quote with it.

### `[ ]` **Give delivery's review-fix push the same protected-base check as `arc release push`**

- _Created:_ `2026-12-26`
- _Id:_ `fbd64af9`
- _Kind:_ `Fix`
- _Area:_ `Checks and hooks`
- _Waits on:_ delivery work resuming

After a delivery review fix, someone can push to a fully protected base if Git is configured to send the branch there.

- _Observation:_ under `branch.protection: full`, `arc release push` refuses by where the push would land. The push that
  delivery makes after a review fix (`runRecordPush` in `handlers/delivery-review-fix-release-effects.ts`) runs the same
  `runReleasePush`, but passes no `pushTarget`, so it still checks only the branch's name. `push.default: upstream` or a
  push mapping could send that branch to the protected base. Found by reading the code, not reproduced.

- _Approach:_ pass a `pushTarget` there too. `readPushTarget` looks only at `origin` and runs in the current directory,
  while delivery names its own remote and checkout, so give the lookup both.

- _Captured during:_ the change that made `arc release push` check where a push lands.

### `[ ]` **Share one search for the worktrees registered inside a folder**

- _Created:_ `2026-12-28`
- _Id:_ `3f294f7d`
- _Kind:_ `Improve`
- _Area:_ `Review`
- _Waits on:_ `review-orchestration-right-sizing`, which changes source-sweep.ts

Maintainers fixing how nested checkouts are found have to update two searches, because checkout removal and review
cleanup compare paths separately.

- _Observation:_ two places work out which registered worktrees lie inside a folder, deepest first: `findCheckoutsInside`
  in `lib/git/checkout-work.ts`, which guards a checkout's removal, and the private `worktreesBelow` in
  `scripts/review-gate/hosts/local/source-sweep.ts`, which clears a review's folder. They compare paths differently:
  the first by relative path, keeping a name it can't read, and the second with `localPathContains`. A fix to one
  won't reach the other.
- _Approach:_ once that unit lands, have the review sweep call the shared helper, keeping its path comparison where the
  two differ, and test both callers on nested worktrees.
- _Captured during:_ the `checkout-hidden-work` Errand (#1647)

### `[ ]` **Give a second design unit's own path in a checkout that shares its slug**

- _Created:_ `2026-12-28`
- _Id:_ `34e50607`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`

When two machines create units with the same name before syncing, someone asking about the other unit from their own
checkout can be shown their own file path.

- _Observation:_ in a design unit's checkout, the paths ARC works out for a second live design unit with the same slug
  are the checkout's own, so a command can name this unit's metadata file while answering about the other one. The
  projection lays the second unit's files under `.arc/active/in-flight/design-units/<slug>/`, because it compares UIDs.
  `workItemLayoutPlacement` (`lib/store/lifecycle-storage.ts`) compares the slug alone, and its callers pass no UID.
  Two machines must each create the slug before either syncs. Reproduced on 2026-12-28 with a checkout whose marker
  holds a UID: the second unit's metadata was laid in flight, and `workItemArtifactPath` answered
  `.arc/active/current/meta-<slug>.md`.

- _Approach:_ pass the owner's UID through `workItemArtifactPath` and `workItemLayoutPlacement`, and compare it with the
  marker's, which `ProjectionCheckoutContext` already holds. Most callers have the record's owner in hand; a few pass
  only a slug and keep today's answer. Test both units' paths in one checkout.

- _Captured during:_ `checkout-own-item-kind`, which made the same function compare the item's kind.

### `[ ]` **Name the input a planning fix check takes, so the author's report isn't handed to the reviewer**

- _Created:_ `2026-12-28`
- _Id:_ `c3c763f9`
- _Kind:_ `Fix`
- _Area:_ `Review`
- _Waits on:_ `review-orchestration-right-sizing`, which changes adversarial-review.md

When a planning session uses the printed disposition report for a fix check, the reviewer sees the author's grades and
reasons, compromising the independent review.

- _Observation:_ `adversarial-review` § Fold verification says a fix check's `prior-findings` takes the checked
  findings as reported and their approved actions, without the author's reasoning. The only text a command prints for
  such a set is `arc review report -`'s `dispositionReportText`, which carries the author's grades and reasons. In
  `test-suite-contention-hardening`'s A13 amendment review a session supplied that text. The reviewer labeled its round
  `separation-failure`, and the round had to be accepted with a note. The rounds after it used a hand-written account.

- _Seen before:_ `318413b9` is the same gap from a pass-two account that said each finding was fixed. Do both in one
  change.

- _Approach:_ in § Fold verification and under `prior-findings`, name the input: the reviewer's report as returned,
  then a list of what changed and where. Say that the disposition report is never the input. The method is at its
  recorded size, so make room by trimming what this replaces.

- _Not here:_ a command that prints this account is `planning-review-records`', which keeps each look's findings.

- _Files:_ `methods/adversarial-review.md`, in both copies

- _Captured during:_ `test-suite-contention-hardening`'s A13 amendment review, 2026-12-28.

### `[ ]` **Group an archive quarter's entries once, instead of rescanning them for every folder**

- _Created:_ `2026-12-28`
- _Id:_ `3f4ee1e2`
- _Kind:_ `Improve`
- _Area:_ `Storage and sync`
- _Waits on:_ `baaa3168` (the archive-read-bounds Errand edits the same file)

People syncing a busy project face longer archive scans late in a quarter because ARC rereads the quarter's whole file
list for every folder.

- _Observation:_ `archivedFolders` (`lib/store/ref/archive-read.ts`) lists a quarter's folders, and
  `decodeArchiveFolder` then filters the quarter's whole entry list once for each. The time grows with the square of
  the work finished in the quarter. One call, in memory with synthetic folders of 6 files (median of 15): 7 ms at 184
  folders, 32 ms at 368 and 154 ms at 736. This project's fourth quarter of 2026 held 293 folders and 2,097 files.
  About a dozen callers use it, sync among them, and most call it once for each family. A new quarter starts small, so
  the cost matters most to a busy project late in a quarter.
- _Approach:_ group the entries by folder in one pass, then decode each folder from its own group. Keep the folder
  order, the diagnostics and the decode memo's keys as they are. Test that the entries examined grow in step with the
  folders, by counting and not by timing.
- _Captured during:_ the review of `autonomy-levels`' amended spec (finding F16).

### `[ ]` **Search only the refs a withdrawn batch touched when sync withdraws an end**

- _Created:_ `2026-12-28`
- _Id:_ `cbbf243b`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`

When sync replaces an unpublished end with a published one, it takes longer for the person syncing as the number and
history of unrelated state refs grow.

- _Observation:_ when a published end supersedes an unpublished one, sync's withdrawal (`commitWithdrawEnd`, then
  `describeWithdrawJournal`) runs `git log --first-parent` over the whole history of every state ref the clone holds,
  and only then filters the commits by batch. The cost grows with the number of state refs and with each ref's
  history, on `sync`, where the cost rule bars such growth. This repository's clone holds 656 refs under `refs/arc`,
  448 of them archive or history refs, and one such walk of the project inbox's ref, 324 commits, took 5 ms.
- _Why now:_ `goal-aware-direction` adds a ref for the project's direction document, whose history grows with
  landings, so it adds one more walk. Its design names this entry as that cost's bound, and does not wait for it.
- _Approach:_ walk only the refs the withdrawn batches touched. One bound to check: the losing batch was never
  published, so a walk may be able to stop at the ref's last published commit. Add a count test that a withdrawal's
  reads do not grow with unrelated refs or with their history.
- _Captured during:_ `goal-aware-direction`'s draft review.

### `[ ]` **Say which fixes get a fresh read, in the change gate's review terms**

- _Created:_ `2026-12-28`
- _Id:_ `a2459ef6`
- _Kind:_ `Fix`
- _Area:_ `Errands and inbox`
- _Waits on:_ `review-orchestration-right-sizing`, which writes this text

Someone approving an Errand's review terms is promised a fresh read of every approved fix, even when review is off or
the fix touches nothing review covers.

- _Observation:_ `run-errand`'s change gate promises "a fresh read of each approved fix". No read is owed where the fix
  changes nothing review covers (`codeFixReadRemedy` returns none when coverage carries) or where review is switched off
  (`readPerformedFixClosure`). A person approving the review terms is told more than ARC does.
- _Approach:_ word it by what review orders, such as "a fresh read of each approved fix that needs one". The file is
  nearly at its size limit, so it needs a cut of the same length. `autonomy-levels`' confirmation shows this gate's
  words and follows by itself.
- _Captured during:_ the review of `autonomy-levels`' amended spec.

### `[ ]` **Refuse a projection-index entry of a record kind the build lacks, without failing**

- _Created:_ `2026-12-29`
- _Id:_ `ec80aa05`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`

After someone returns to an older ARC build, changing a file of a record kind left by the newer build can make status,
save, sync and inbox commands crash.

- _Observation:_ when a checkout's projection index names a record of a kind the running build lacks, the build works
  until that entry's file changes. Then `arc status`, `arc save`, `arc sync` and `arc inbox` each fail with an uncaught
  `TypeError`, thrown where the store looks up the kind's registry entry (`malformedKeyProblem`, reached from
  `checkRefKey`, `admitPointReference` and `readRefRecord`). Putting the file's bytes back does not clear it, and
  neither does deleting the file; removing the checkout's projection index does, because the next command rebuilds it.
  Seen on the build at `49137131f9`, with one such entry added by hand. A checkout meets this when it goes back to an
  older build after a newer one projected a record of a new kind there, so every new kind of record meets it in each
  build that lacks this fix (ADR-047).
- _Approach:_ refuse a reference of an unknown kind as a recoverable stop that names the file and the remedy, or leave
  such an entry out of the take-in, so the rest of the checkout keeps working. Add a test with an index entry of an
  unknown kind and a changed file.
- _Captured during:_ `goal-aware-direction`'s draft review.

### `[ ]` **Keep a person's own edits to skill copies and ignored ARC files when ARC sets up or updates**

- _Created:_ `2026-12-29`
- _Id:_ `ef4f0bdd`
- _Kind:_ `Fix`
- _Area:_ `Setup and config`

People setting up, switching tools or updating ARC can lose edits to their local skill copies or ignored ARC files
without warning.

- _Skill copies:_ edited ones are overwritten without a warning by init, join and both reconfigures, and Git ignores
  them, so nothing restores them. The warning that does exist fires on untouched copies.

- _Skill copies a switch deletes:_ `arc join --reconfigure` clears the folder of a tool this clone recorded by name,
  edited copies included, without saying so. ARC keeps no record of what join last wrote, so it can't tell an edit from
  a copy another version installed. It also clears a folder the tool gained after joining, such as a `.codex/skills`
  someone made by hand, where ARC never wrote anything. Reproduced on 2026-12-28.

- _Ignored files:_ edits to an installed ARC file that Git ignores pass the update's check for uncommitted changes
  (`findUncommittedPaths` runs without `--ignored`) and are replaced or merged in place.

- _Tools:_ an update writes skills for the manifest's tools rather than the clone's, and rewrites the tracked ignore
  block for them, so another person's copies go stale and show as untracked until a plain `arc join`. No command
  changes the manifest's tools.

- _Approach:_ compare a skill copy with what ARC last wrote before replacing it; include ignored files in the check.

- _Captured during:_ a read-through of installation and updates, first recorded on 2026-12-23 as `ddafba2c`. That
  entry's other part, keeping the comments in hook files, is being fixed on its own. Except for the switch, these were
  read in the code and not reproduced: reproduce each before fixing.

### `[ ]` **Keep the Next Action that publishing writes within the Markdown line limit**

- _Created:_ `2026-12-29`
- _Id:_ `2f77d392`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

After publication, the next check that selects the unit's metadata can fail for the person running it because ARC wrote
a line over the Markdown limit.

- _Observation:_ `arc publish` stores a design unit's Next Action as one unwrapped line. With the text in
  `publish-store.ts` (line 255) the meta's line is 128 characters, over the 120 limit, so the next `arc check increment`
  that selects the meta fails `lint:md:selection` with MD013. Seen on `review-orchestration-right-sizing` right after
  its merge. The failure names a line ARC wrote, and archiving clears it, so it only shows between publication and the
  archive.
- _Approach:_ Wrap narrative fields where `bullet-writers.ts` writes them, or shorten the text. Test that every Next
  Action a lifecycle verb writes renders within the limit.
- _Captured during:_ `review-orchestration-right-sizing`, landing

### `[ ]` **Say whose text each side of an update's conflict is**

- _Created:_ `2026-12-29`
- _Id:_ `055f248c`
- _Kind:_ `Improve`
- _Area:_ `Setup and config`

When an update conflicts, the person resolving it can't tell which side is their own text, because the markers show
temporary file paths.

- _Observation:_ when `arc update` conflicts in a customizable file, the markers name the temporary files that were
  merged, by their paths in the system's temporary folder, so the reader can't tell which side is the project's.

- _Approach:_ give `git merge-file` a label for each side with `-L`, such as "your version" and "ARC's new version".

- _Files:_ `gitMergeFile` in `packages/arc-framework/src/lib/git/exec.ts`. `update-recorded-base.test.ts` strips the
  labels before it compares, and can stop doing so.

### `[ ]` **Name the operation in full when `arc review respond` prints its reduce step**

- _Created:_ `2026-12-29`
- _Id:_ `1ee08595`
- _Kind:_ `Fix`
- _Area:_ `Review`

Someone settling a review whose findings were all declined is given a next command that ARC then refuses.

- _Observation:_ When a local read's findings are all declined, `arc review respond -` returns `settled / reduce` and
  prints the `arc review reduce -` request to run next. That request holds only `operationId`. In a repository that
  keeps its state in refs, `reduce` refuses it with "native continuation requires operationRef", so the printed step
  can't be run as printed. Seen twice in a row on an Errand's fix check. Nothing is lost: sending the request again with
  the `operationRef` that `arc review local prepare` returned settles the read.
- _Approach:_ Pass the operation's reference to `reduceContinuation` where respond builds this step
  (`review-respond-continuations.ts`); `operationRequest` already includes it when given one. Check the other steps that
  build a request from an operation the same way. The test runs the printed request as printed in a repository with native
  storage.
- _Captured during:_ publishing the `adr-number-clash` and `state-remote-naming` Errands

### `[ ]` **Have `arc health` recognize files whose line endings Git converted**

- _Created:_ `2026-12-29`
- _Id:_ `3a2e7ea0`
- _Kind:_ `Fix`
- _Area:_ `Setup and config`

On Windows, `arc health` can report nearly every ARC file as modified when nobody has edited one.

- _Observation:_ `arc health` compares each file with the manifest byte for byte. Where Git gives files Windows line
  endings, as Git for Windows often does with `core.autocrlf=true`, it lists nearly every ARC file as modified when
  nobody has edited one.

- _Reproduced:_ on a fresh install checked out with `core.autocrlf=true`, it reported 156 of 158 files as modified.

- _Approach:_ use `matchesRecordedHash` from `lib/manifest/recorded-text.ts`, as `arc update` and `arc diff` do.

- _Files:_ the tracked-file loop in `packages/arc-framework/src/commands/health.ts`

### `[ ]` **Stop `arc update` from putting a conflict in a config installed before August 11**

- _Created:_ `2026-12-29`
- _Kind:_ `Decide`
- _Area:_ `Setup and config`
- _Id:_ `4fe047ab`

Someone updating a project set up before August 11 gets a conflict marker in its ARC config, even if nobody edited that
file.

- _Observation:_ on August 11 two size settings, `changeset.advisory_threshold_lines` and
  `changeset.advisory_threshold_files`, joined `arc-config.yml`. For an older config, `arc update` adds them to its
  record of the installed text only (`ensureChangesetAdvisoryThresholds` in `commands/update.ts`). The file then looks
  as if the project had deleted them, so even an unedited one gets a conflict marker. The configs of July 23 and
  August 4 each conflict once, edited or not, and so does the config of the published 0.1.0. Nothing is lost, and a
  later install never reaches this step.

- _Approach:_ decide whether to limit that step to configs that already have the settings, or to remove it before the
  prerelease. Without it, both old configs update cleanly when unedited. Two tests in `update.test.ts` rely on it: the
  one that inserts the settings after the standard sources, and the one that expects a conflict for the older setting
  names.

- _Files:_ `packages/arc-framework/src/commands/update.ts`,
  `packages/arc-framework/__tests__/integration/update.test.ts`

### `[ ]` **Tell a caller to leave out the launch when a pending local review is prepared again**

- _Created:_ `2026-12-30`
- _Id:_ `e4a75691`
- _Kind:_ `Fix`
- _Area:_ `Review`

Someone rerunning a local review follows ARC's own advice to prepare it again, and ARC refuses the second launch instead
of returning the pending review.

- _Observation:_ Three messages in `runtime/local-attest-disclosure.ts` (the rerun advice for the same kind of evaluator,
  the one for missing answers, and the one for an author's run) and one sentence in `code-review.md` § Local operation say
  that `arc review local prepare`, called again, returns the pending review. That holds only where the request leaves out
  its `launch`. Every first review of a design unit or an Errand sends one, and sending it again is refused because the
  pending review holds the lane. The caller can then only cancel a review that could have been rerun. Reproduced through
  the built CLI on an Errand: the same request was refused, and without its launch it returned the same review.
- _Approach:_ say in all four places to send the same request without its launch. Cover one of the messages end to end:
  start a review with a launch, meet the refusal, follow it, and get the same review back.
- _Captured during:_ the first review of `review-result-target`

### `[ ]` **Stop `arc review status` asking for a review an Errand doesn't owe**

- _Created:_ `2026-12-30`
- _Id:_ `0ee85776`
- _Kind:_ `Fix`
- _Area:_ `Review`

A session that reads `arc review status` before an Errand's merge is told to run another review, though nothing is owed
and the merge would go through.

- _Observation:_ After an Errand's review findings are fixed and the fix's read is clean, `arc review status --target …`
  answers `review-required / run-review` ("The exact Errand standard-review lane requires ready/local-prepare"). At the
  same head, `arc review resolve -` with `errandAct: "merge"` answers `act-ready / request-approval`, and the merge
  lands. Status asks whether the lane would admit another pass (`readUnreviewedErrandHead` in
  `review-gate/status-errand.ts`, reached when the head has no attempts and passes have completed), not whether one is
  owed. Seen on #1673 before its merge.
- _Approach:_ have status answer from the same closure the merge reads, so a head that owes nothing reads as settled. Check
  both answers side by side at a head whose fix was read clean.
- _Captured during:_ the merge ask for `drop-timing-lines` (#1673)

### `[ ]` **Identify a branch's pull request the same way at each step of a merge**

- _Created:_ `2026-12-30`
- _Id:_ `14115948`
- _Kind:_ `Fix`
- _Area:_ `Design-unit lifecycle`

People merging a work item whose branch also has a closed pull request can have the merge refused, or its landing go
unrecognized.

- _Observation:_ a merge identifies its pull request in three places, and they disagree when a closed request sits
  beside the open one on the same branch and base. `checkActTarget`
  (`scripts/review-gate/runtime/errand-act-closure.ts`) resolves by branch, and `classifyCandidates`
  (`scripts/review-gate/change-request.ts`) answers `ambiguous` for more than one request on the accepted base before it
  looks at their state, since `listByHead` lists requests in every state, so an Errand's merge act is refused.
  `liveTarget` (`scripts/integration/merge-composition.ts`) finds the request by its number among the same list and
  passes. `readMerged`, in that file and used by both `arc integrate merge` and `arc errand merge`, resolves by branch
  again and answers not merged on `ambiguous`, so a run that re-enters after the pinned request landed does not
  recognize the landing. Reproduced by a probe in `errand-merge-release`'s draft review, in the second check of its
  corrections.
- _Approach:_ decide one rule for which request is the work item's when a branch has more than one, such as the pinned
  number wherever the target already carries it and only open or merged requests where a branch is resolved, and apply
  it in all three places.
- _Captured during:_ `errand-merge-release`'s draft review.

### `[ ]` **Count the same reviews against the limit in `arc review resolve` and `arc review local prepare`**

- _Created:_ `2026-12-30`
- _Kind:_ `Fix`
- _Area:_ `Review`
- _Id:_ `00dbfcd9`

Someone whose branch has older reviews can be told to get approval past the review limit, and ARC then refuses that
approval and blocks further local reviews at that commit.

- _Observation:_ on a branch whose complete reviews were made before reviews recorded their launch, `resolve` and
  `prepare` disagree about how many count. `resolve` falls back to counting the older reviews
  (`handlers/review-next-pass-context.ts`, the `completePasses` fallback), says the limit is reached and returns
  `approval-required / obtain-ceiling-override`. `prepare` counts only launched reviews
  (`runtime/local-launch-admission.ts`), so it refuses the approval as `pass-count-mismatch`. Once the approval is
  recorded, `prepare` reads it back and refuses at that head even when the request leaves it out, so no local review can
  start there. Moving the head frees it, since an Errand's approval reaches only its exact head.
- _Approach:_ have `resolve` count only launched reviews against the limit, as `prepare` and the lane's own record do.
  Test it with a lane holding two older complete reviews: `resolve` offers the next review as 1 of 2, `prepare` admits
  it, and a stored approval that no longer applies doesn't block `prepare`.
- _Scope:_ only branches with complete reviews from before that change. It lapses when the last of them lands.
- _Captured during:_ `update-merge-base`, bringing `main` in before its complete review.

### `[ ]` **Check that project inbox reviews are keeping up**

- _Created:_ `2026-12-30`
- _Captured by:_ `andrew`
- _Kind:_ `Find out`
- _Area:_ `Errands and inbox`
- _Waits on:_ `2027-04-30`
- _Id:_ `8708da93`

If reviews of the project inbox fall behind, people choose work from entries that may no longer be true.

Don't start this before April 30, 2027. Entries come up for review 90 days after someone last answered about them, so
most of the pool comes due in March 2027.

- _Observation:_ the review of the project inbox was built so that no entry goes unanswered for long. Tests show that
  it finds the due entries, but only use shows whether people keep up with them.
- _Approach:_ run `arc inbox project --json`, which lists every entry, and count those whose `ageDays` is more than 30
  over the wait before a review (`inbox.review_after_days`, 90 by default). Don't count from `--review`: it leaves out
  the ready entries that you have queued. The goal is none. If there are any, say how many and how late, and whether the
  wait before a review, the number offered at a time or the triage itself should change.
- _Scope:_ find out and report. A change to the review is its own entry.

### `[ ]` **Check that Errands start and close safely during a triage**

- _Created:_ `2026-12-30`
- _Captured by:_ `andrew`
- _Kind:_ `Find out`
- _Area:_ `Errands and inbox`
- _Waits on:_ `2027-01-15`
- _Id:_ `fe214eaf`

If an Errand starts or closes while someone is sorting the inbox, an entry could be lost or duplicated in real use in a
way the tests didn't catch.

Don't start this before January 15, 2027, or while any live checkout still runs a build from before the checked inbox
commands. An older build moves entries without those checks, so its losses would say nothing about them.

- _Observation:_ inbox commands now change an entry only while it is as the reader last saw it. Tests interleave a
  triage, captures and Errand starts, but none of them is a real day of several sessions in one clone.
- _Approach:_ first confirm that every live checkout has the change. Then take the triages since that day, and the
  Errands that started or closed while each ran. Follow each entry through the store's history: it should be in one
  place with its text whole, or have a removal with a reason. Report any that isn't, with the commands that led there.
- _Scope:_ find out and report. A fault it finds is its own entry.

### `[ ]` **Hold an Errand's merge while a hosted review response awaits its settlement**

- _Created:_ `2026-12-30`
- _Id:_ `c6f8af86`
- _Kind:_ `Fix`
- _Area:_ `Review`

People merging an Errand after answering a hosted review can land it while the host's review threads are still
unsettled.

- _Observation:_ `arc errand merge` reads review through `readActReviewClosure` alone (`createErrandMergeDependencies`,
  `scripts/integration/errand-merge-composition.ts`). Its `responseBlockers`
  (`scripts/review-gate/runtime/review-closure.ts`) blocks on undisposed findings or an unperformed response and reads
  no hosted settlement receipts, while review's stored outcome reads settled only with a receipt for every sealed hosted
  finding (`reviewOutcomeIsSettled`, `lib/store/kinds/review/outcome/settlement.ts`). So the merge can go ahead while an
  approved hosted response's findings are still open on the host. Found by reading the source in
  `errand-merge-release`'s draft review, and not reproduced against a host.
- _Approach:_ decide whether a merge waits for the receipts. If it does, have the closure take review's settled answer
  from the stored outcome, and refuse with the settlement step as the remedy.
- _Captured during:_ `errand-merge-release`'s draft review.

### `[ ]` **Keep an entry that fails the Markdown lint out of the project inbox**

- _Created:_ `2026-12-30`
- _Id:_ `22c1f455`
- _Kind:_ `Fix`
- _Area:_ `Errands and inbox`

People capturing work to the project inbox get two lint checks failing on lines that other entries wrote.

- _Observation:_ `INBOX.PROJECT.md` failed the Markdown lint with 15 errors, in nine entries: 10 lines over 120 columns,
  one of them 1,691 characters long, 3 list items indented by 2 where 4 is expected, and 2 asterisk emphasis marks. The
  underwrap check failed two more. A session whose change includes the project inbox, as any capture routed there does,
  then got `lint:md:selection` and `lint:md:underwrap:selection` failing at `arc check increment` on lines it did not
  write. Those lines were corrected on 2026-12-30, words unchanged except for one shortened title. Nothing stops the
  next one.
- _Approach:_ find which write admits such an entry, and have it refuse or rewrap an entry the file's lint would fail.
  The personal inbox is outside the lint, so an entry moved from it is the likely source, which is not confirmed.
- _Captured during:_ `errand-merge-release`'s draft review.

### `[ ]` **Find why 4 cases in `store-ref-withdraw-entry-encoding.test.ts` never finish on hosted Windows**

- _Created:_ `2026-12-30`
- _Id:_ `98ef0f9c`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`
- _Waits on:_ test-suite-contention-hardening landing

People reading the hosted Windows nightly never see 4 cases of `store-ref-withdraw-entry-encoding.test.ts` pass: each
stops at its time limit in every run.

- _Observation:_ the first time-limit derivation flags these 4 cases as suspected hangs on hosted Windows: each ended at
  its case limit in every run read that recorded it, and passed in none. Once `test-suite-contention-hardening` lands,
  the Windows limit is 58,241 ms (`derived43790ms` times Windows' 1.33).
- _Stops:_ every case at its limit in night `51927156129` (`full-portability-report-Windows-14-1`); night `52086982440`
  (`full-portability-report-Windows-10-1`); night `52265229629` (`full-portability-report-Windows-11-1`); night
  `52489873174` (`full-portability-report-Windows-12-1`); the locating dispatch `52632778017`
  (`full-portability-report-Windows-4-1`); night `52719776381` (`full-portability-report-Windows-7-1`).
- _Cases:_ each with the limit it stopped at, and its passes across the runs read:
    - "withdrawal UTF-8 admission in default holds malformed ancestor evidence atomically and continues from a genuinely
      readable basis": 30 s; no Windows pass; Linux 3.8 s to 6.6 s, macOS 6.9 s to 18.2 s.
    - "withdrawal UTF-8 admission in separate holds malformed after evidence atomically and continues from a genuinely
      readable basis": 30 s; no Windows pass; Linux 3.5 s to 6.6 s, macOS 6.6 s to 18.0 s.
    - "withdrawal UTF-8 admission in separate holds malformed ancestor evidence atomically and continues from a
      genuinely readable basis": 30 s; no Windows pass; Linux 3.8 s to 6.9 s, macOS 7.7 s to 18.9 s.
    - "withdrawal UTF-8 admission in separate holds malformed published evidence atomically and continues from a
      genuinely readable basis": 30 s; no Windows pass; Linux 3.2 s to 5.7 s, macOS 5.9 s to 16.0 s.
- _Known failures:_ none: the entries came off the list once the cases passed under the derived limits
  (`test-suite-contention-hardening`, Task 5.R8.a).
- _Approach:_ run the file on a Windows runner with its limits raised tenfold to tell a slow case from one that never
  finishes, then fix the cause; the fix takes the entries off the list, with a named-file run on Windows and macOS as
  proof.
- _Resolved:_ in the derived limits' two whole-suite runs, `52811966120` and `52834541244`, all 4 cases passed on
  Windows in 21.5 s to 34.3 s against 58,241 ms, so the next derivation flags none: slow cases under `main`'s 30 s
  limit, not hangs. Dismiss at the drain once a nightly after landing shows the same.
- _Captured during:_ `test-suite-contention-hardening`, routing the first derivation's suspected hangs (Task 5.5.c),
  2026-12-30.

### `[ ]` **Find out whether `handoff-read-session-cli.test.ts`'s Windows time-limit stops are an intermittent hang**

- _Created:_ `2026-12-30`
- _Id:_ `65bd0bad`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`
- _Waits on:_ test-suite-contention-hardening landing

People reading the hosted Windows nightly see 2 cases of `handoff-read-session-cli.test.ts` stop at their time limit on
some nights, though they pass well inside it on the others.

- _Observation:_ the first time-limit derivation flags these 2 cases as suspected hangs on hosted Windows: each ended at
  its case limit in a run while its passes there fit that limit with the margin. Once `test-suite-contention-hardening`
  lands, the Windows limit is 58,241 ms (`derived43790ms` times Windows' 1.33).
- _Stops:_ every case at its limit in night `52086982440` (`full-portability-report-Windows-4-1`).
- _Cases:_ each with the limit it stopped at, and its passes across the runs read:
    - "prints a history pull notice once when the store moves after recapture": 30 s; 5 Windows passes, 8.8 s to 17.7 s;
      Linux 3.0 s, macOS 3.1 s to 4.5 s.
    - "writes the history pull notice before propagating a failed recapture": 30 s; 5 Windows passes, 7.9 s to 14.5 s;
      Linux 2.9 s, macOS 2.7 s to 4.7 s.
- _Known failures:_ none for now. Until the known-failures check counts time limits, an entry for an intermittent case
  excuses nothing and turns the nightly red as cleanup once the case passes three scheduled nightlies running, so this
  capture alone holds the case. Its entries go on with the change that makes the check count time limits, which also
  sets how the list marks a hang.
- _Approach:_ read the nightlies once the derived limits land. A stop at the new limit is a hang to diagnose on a
  Windows runner and fix at its cause.
- _Captured during:_ `test-suite-contention-hardening`, routing the first derivation's suspected hangs (Task 5.5.c),
  2026-12-30.

### `[ ]` **Find out whether `inbox-cli-repair.test.ts`'s Windows time-limit stop is an intermittent hang**

- _Created:_ `2026-12-30`
- _Id:_ `bb5bc3b9`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`
- _Waits on:_ test-suite-contention-hardening landing

People reading the hosted Windows nightly see a case of `inbox-cli-repair.test.ts` stop at its time limit on some
nights, though it passes well inside it on the others.

- _Observation:_ the first time-limit derivation flags this case as a suspected hang on hosted Windows: it ended at its
  case limit in a run while its passes there fit that limit with the margin. Once `test-suite-contention-hardening`
  lands, the Windows limit is 58,241 ms (`derived43790ms` times Windows' 1.33).
- _Stops:_ at its limit in night `52489873174` (`full-portability-report-Windows-6-1`).
- _Cases:_ each with the limit it stopped at, and its passes across the runs read:
    - "keeps generated-origin entry notes through onward routing with "\n" endings": 30 s; 9 Windows passes, 7.9 s to
      14.1 s; Linux 2.0 s to 3.3 s, macOS 2.1 s to 4.9 s.
- _Known failures:_ none for now. Until the known-failures check counts time limits, an entry for an intermittent case
  excuses nothing and turns the nightly red as cleanup once the case passes three scheduled nightlies running, so this
  capture alone holds the case. Its entries go on with the change that makes the check count time limits, which also
  sets how the list marks a hang.
- _Approach:_ read the nightlies once the derived limits land. A stop at the new limit is a hang to diagnose on a
  Windows runner and fix at its cause.
- _Captured during:_ `test-suite-contention-hardening`, routing the first derivation's suspected hangs (Task 5.5.c),
  2026-12-30.

### `[ ]` **Find out whether `init.e2e.test.ts`'s Windows time-limit stop is an intermittent hang**

- _Created:_ `2026-12-30`
- _Id:_ `f692bdcf`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`
- _Waits on:_ test-suite-contention-hardening landing

People reading the hosted Windows nightly see a case of `init.e2e.test.ts` stop at its time limit on some nights, though
it passes well inside it on the others.

- _Observation:_ the first time-limit derivation flags this case as a suspected hang on hosted Windows: it ended at its
  case limit in a run while its passes there fit that limit with the margin. Once `test-suite-contention-hardening`
  lands, the Windows limit is 58,241 ms (`derived43790ms` times Windows' 1.33).
- _Stops:_ at its limit in night `52086982440` (`full-portability-report-Windows-4-1`).
- _Cases:_ each with the limit it stopped at, and its passes across the runs read:
    - "arc join restores editor documents when joining a fresh clone": 30 s; 9 Windows passes, 8.9 s to 14.8 s; Linux
      2.2 s to 3.8 s, macOS 2.8 s to 5.9 s.
- _Known failures:_ none for now. Until the known-failures check counts time limits, an entry for an intermittent case
  excuses nothing and turns the nightly red as cleanup once the case passes three scheduled nightlies running, so this
  capture alone holds the case. Its entries go on with the change that makes the check count time limits, which also
  sets how the list marks a hang.
- _Approach:_ read the nightlies once the derived limits land. A stop at the new limit is a hang to diagnose on a
  Windows runner and fix at its cause.
- _Resolved:_ in the derived limits' two whole-suite runs, `52811966120` and `52834541244`, the case passed on Windows
  in 22.6 s and 20.1 s, which with the margin no longer fit the 30 s it stopped at, and its 58,241 ms limit holds them:
  a slow case under `main`'s limit, not a hang. A derivation that reads those runs flags it no longer; the one at the
  change's head leaves them out for their staging samples, so it still flags the stop, and this capture holds it.
  Dismiss at the drain once a nightly after landing shows the same.
- _Captured during:_ `test-suite-contention-hardening`, routing the first derivation's suspected hangs (Task 5.5.c),
  2026-12-30.

### `[ ]` **Find out whether `ref-metadata-read.test.ts`'s Windows time-limit stop is an intermittent hang**

- _Created:_ `2026-12-30`
- _Id:_ `cfddc710`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`
- _Waits on:_ test-suite-contention-hardening landing

People reading the hosted Windows nightly see a case of `ref-metadata-read.test.ts` stop at its time limit on some
nights, though it passes well inside it on the others.

- _Observation:_ the first time-limit derivation flags this case as a suspected hang on hosted Windows: it ended at its
  case limit in a run while its passes there fit that limit with the margin. Once `test-suite-contention-hardening`
  lands, the Windows limit is 7,671 ms (`derived5767ms` times Windows' 1.33).
- _Stops:_ at its limit in night `52086982440` (`full-portability-report-Windows-14-1`).
- _Cases:_ each with the limit it stopped at, and its passes across the runs read:
    - "ref store metadata facts lists an entry whose metadata blob is missing with a restore remedy": 5 s; 9 Windows
      passes, 199 ms to 3.0 s; Linux 1.5 s to 2.6 s, macOS 190 ms to 2.6 s.
- _Known failures:_ none for now. Until the known-failures check counts time limits, an entry for an intermittent case
  excuses nothing and turns the nightly red as cleanup once the case passes three scheduled nightlies running, so this
  capture alone holds the case. Its entries go on with the change that makes the check count time limits, which also
  sets how the list marks a hang.
- _Approach:_ read the nightlies once the derived limits land. A stop at the new limit is a hang to diagnose on a
  Windows runner and fix at its cause.
- _Captured during:_ `test-suite-contention-hardening`, routing the first derivation's suspected hangs (Task 5.5.c),
  2026-12-30.

### `[ ]` **Find why 2 cases in `review-protocol.e2e.test.ts` never finish on hosted Windows**

- _Created:_ `2026-12-30`
- _Id:_ `bcba6d7f`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`
- _Waits on:_ test-suite-contention-hardening landing

People reading the hosted Windows nightly never see 2 cases of `review-protocol.e2e.test.ts` pass: each stops at its
time limit in every run.

- _Observation:_ the first time-limit derivation flags these 2 cases as suspected hangs on hosted Windows: each ended at
  its case limit in every run read that recorded it, and passed in none. Once `test-suite-contention-hardening` lands,
  the Windows limit is 58,241 ms (`derived43790ms` times Windows' 1.33) or 87,362 ms (`derived65685ms` times Windows'
  1.33).
- _Stops:_ every case at its limit in night `51927156129` (`full-portability-report-Windows-4-1`); night `52086982440`
  (`full-portability-report-Windows-9-1`); night `52265229629` (`full-portability-report-Windows-8-1`); night
  `52489873174` (`full-portability-report-Windows-6-1`); the locating dispatch `52632778017`
  (`full-portability-report-Windows-14-1`); night `52719776381` (`full-portability-report-Windows-8-1`).
- _Cases:_ each with the limit it stopped at, and its passes across the runs read:
    - "built review protocol keeps a renewed source live while an expiry sweep runs concurrently": 30 s; no Windows
      pass; Linux 5.0 s to 9.2 s, macOS 8.6 s to 16.7 s.
    - "built review protocol settles local findings and replays the approved disposition through public verbs": 60 s; no
      Windows pass; Linux 14.1 s to 18.8 s, macOS 18.2 s to 40.0 s.
- _Known failures:_ none: the entries came off the list once the cases passed under the derived limits
  (`test-suite-contention-hardening`, Task 5.R8.a).
- _Approach:_ run the file on a Windows runner with its limits raised tenfold to tell a slow case from one that never
  finishes, then fix the cause; the fix takes the entries off the list, with a named-file run on Windows and macOS as
  proof.
- _Resolved:_ in the derived limits' two whole-suite runs, `52811966120` and `52834541244`, both cases passed on
  Windows, in 22.1 s and 30.2 s, and in 44.8 s and 55.2 s, each within its derived limit, so the next derivation flags
  neither: slow cases under `main`'s limits, not hangs. Dismiss at the drain once a nightly after landing shows the
  same.
- _Captured during:_ `test-suite-contention-hardening`, routing the first derivation's suspected hangs (Task 5.5.c),
  2026-12-30.

### `[ ]` **Find out whether `selection-override.test.ts`'s macOS time-limit stops are an intermittent hang**

- _Created:_ `2026-12-30`
- _Id:_ `d972d182`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`
- _Waits on:_ test-suite-contention-hardening landing

People reading the hosted macOS nightly see 2 cases of `selection-override.test.ts` stop at their time limit on some
nights, though they pass well inside it on the others.

- _Observation:_ the first time-limit derivation flags these 2 cases as suspected hangs on hosted macOS: each ended at
  its case limit in a run while its passes there fit that limit with the margin. Once `test-suite-contention-hardening`
  lands, the macOS limit is 5,767 ms (`derived5767ms`).
- _Stops:_ every case at its limit in the locating dispatch `52632778017` (`full-portability-report-macOS-9-1`).
- _Cases:_ each with the limit it stopped at, and its passes across the runs read:
    - "operational store selection builds the ref backend from the caller's ports with the override empty": 5 s; 9 macOS
      passes, 1 ms to 2 ms; Linux 1 ms to 2 ms, Windows 1 ms to 2 ms.
    - "operational store selection builds the ref backend from the caller's ports with the override unset": 5 s; 9 macOS
      passes, 377 ms to 3.0 s; Linux 477 ms to 644 ms, Windows 541 ms to 3.8 s.
- _Known failures:_ none for now. Until the known-failures check counts time limits, an entry for an intermittent case
  excuses nothing and turns the nightly red as cleanup once the case passes three scheduled nightlies running, so this
  capture alone holds the case. Its entries go on with the change that makes the check count time limits, which also
  sets how the list marks a hang.
- _Approach:_ read the nightlies once the derived limits land. A stop at the new limit is a hang to diagnose on a macOS
  runner and fix at its cause.
- _Captured during:_ `test-suite-contention-hardening`, routing the first derivation's suspected hangs (Task 5.5.c),
  2026-12-30.

### `[ ]` **Find why a case in `singleton-owed-read.e2e.test.ts` never finishes on hosted Windows**

- _Created:_ `2026-12-30`
- _Id:_ `5e8c5943`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`
- _Waits on:_ test-suite-contention-hardening landing

People reading the hosted Windows nightly never see this case of `singleton-owed-read.e2e.test.ts` pass: it stops at its
time limit in every run.

- _Observation:_ the first time-limit derivation flags this case as a suspected hang on hosted Windows: it ended at its
  case limit in every run read that recorded it, and passed in none. Once `test-suite-contention-hardening` lands, the
  Windows limit is 442,260 ms (`derived332526ms` times Windows' 1.33).
- _Stops:_ at its limit in the locating dispatch `52632778017` (`full-portability-report-Windows-7-1`); night
  `52719776381` (`full-portability-report-Windows-6-1`).
- _Cases:_ each with the limit it stopped at, and its passes across the runs read:
    - "asks the Owner for a pass past the ceiling at the published fix head, and requests it there": 240 s; no Windows
      pass; Linux 55.5 s, macOS 55.1 s to 57.5 s.
- _Known failures:_ none: the entries came off the list once the cases passed under the derived limits
  (`test-suite-contention-hardening`, Task 5.R8.a).
- _Approach:_ run the file on a Windows runner with its limits raised tenfold to tell a slow case from one that never
  finishes, then fix the cause; the fix takes the entries off the list, with a named-file run on Windows and macOS as
  proof.
- _Resolved:_ in the derived limits' two whole-suite runs, `52811966120` and `52834541244`, the case passed on Windows
  in 146.2 s and 179.9 s against 442,260 ms, so the next derivation flags it no longer: a slow case under `main`'s
  limit, not a hang. Dismiss at the drain once a nightly after landing shows the same.
- _Captured during:_ `test-suite-contention-hardening`, routing the first derivation's suspected hangs (Task 5.5.c),
  2026-12-30.

### `[ ]` **Find out whether `stale-build-guard.e2e.test.ts`'s Windows time-limit stop is an intermittent hang**

- _Created:_ `2026-12-30`
- _Id:_ `6b45b609`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`
- _Waits on:_ test-suite-contention-hardening landing

People reading the hosted Windows nightly see a case of `stale-build-guard.e2e.test.ts` stop at its time limit on some
nights, though it passes well inside it on the others.

- _Observation:_ the first time-limit derivation flags this case as a suspected hang on hosted Windows: it ended at its
  case limit in a run while its passes there fit that limit with the margin. Once `test-suite-contention-hardening`
  lands, the Windows limit is 58,241 ms (`derived43790ms` times Windows' 1.33).
- _Stops:_ at its limit in night `51927156129` (`full-portability-report-Windows-4-1`).
- _Cases:_ each with the limit it stopped at, and its passes across the runs read:
    - "stale-build guard lets the compaction-seed write proceed and still names the stale build": 30 s; 8 Windows
      passes, 9.8 s to 16.4 s; Linux 2.8 s to 4.8 s, macOS 3.2 s to 7.0 s.
- _Known failures:_ none for now. Until the known-failures check counts time limits, an entry for an intermittent case
  excuses nothing and turns the nightly red as cleanup once the case passes three scheduled nightlies running, so this
  capture alone holds the case. Its entries go on with the change that makes the check count time limits, which also
  sets how the list marks a hang.
- _Approach:_ read the nightlies once the derived limits land. A stop at the new limit is a hang to diagnose on a
  Windows runner and fix at its cause.
- _Captured during:_ `test-suite-contention-hardening`, routing the first derivation's suspected hangs (Task 5.5.c),
  2026-12-30.

### `[ ]` **Find out whether `store-errand-inbox.e2e.test.ts`'s Windows time-limit stop is an intermittent hang**

- _Created:_ `2026-12-30`
- _Id:_ `34e8a80a`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`
- _Waits on:_ test-suite-contention-hardening landing

People reading the hosted Windows nightly see a case of `store-errand-inbox.e2e.test.ts` stop at its time limit on some
nights, though it passes well inside it on the others.

- _Observation:_ the first time-limit derivation flags this case as a suspected hang on hosted Windows: it ended at its
  case limit in a run while its passes there fit that limit with the margin. Once `test-suite-contention-hardening`
  lands, the Windows limit is 131,041 ms (`derived98527ms` times Windows' 1.33).
- _Stops:_ at its limit in night `51927156129` (`full-portability-report-Windows-4-1`).
- _Cases:_ each with the limit it stopped at, and its passes across the runs read:
    - "moves a queued project capture and repairs an abandon collision by carrying its listed survivor": 90 s; 9 Windows
      passes, 39.2 s to 59.9 s; Linux 9.1 s to 16.5 s, macOS 11.8 s to 39.2 s.
- _Known failures:_ none for now. Until the known-failures check counts time limits, an entry for an intermittent case
  excuses nothing and turns the nightly red as cleanup once the case passes three scheduled nightlies running, so this
  capture alone holds the case. Its entries go on with the change that makes the check count time limits, which also
  sets how the list marks a hang.
- _Approach:_ read the nightlies once the derived limits land. A stop at the new limit is a hang to diagnose on a
  Windows runner and fix at its cause.
- _Resolved:_ in the derived limits' two whole-suite runs, `52811966120` and `52834541244`, the case passed on Windows
  in 59.3 s and 76.4 s, which with the margin no longer fit the 90 s it stopped at, and its 131,041 ms limit holds them,
  so the next derivation flags it no longer: a slow case under `main`'s limit, not a hang. Dismiss at the drain once a
  nightly after landing shows the same.
- _Captured during:_ `test-suite-contention-hardening`, routing the first derivation's suspected hangs (Task 5.5.c),
  2026-12-30.

### `[ ]` **Find out whether `store-holder-reuse.test.ts`'s Windows time-limit stops are an intermittent hang**

- _Created:_ `2026-12-30`
- _Id:_ `b84a29ce`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`
- _Waits on:_ test-suite-contention-hardening landing

People reading the hosted Windows nightly see 9 cases of `store-holder-reuse.test.ts` stop at their time limit on some
nights, though they pass well inside it on the others.

- _Observation:_ the first time-limit derivation flags these 9 cases as suspected hangs on hosted Windows: each ended at
  its case limit in a run while its passes there fit that limit with the margin. Once `test-suite-contention-hardening`
  lands, the Windows limit is 58,241 ms (`derived43790ms` times Windows' 1.33).
- _Cases:_ each with the limit it stopped at, its stops, and its passes across the runs read:
    - "named release refuses two unbound matches and releases the remaining one after unnamed repair": 30 s in night
      `52265229629` (`full-portability-report-Windows-6-1`); 9 Windows passes, 9.0 s to 18.6 s; Linux 1.6 s to 2.4 s,
      macOS 2.4 s to 4.3 s.
    - "named release requires binding an owned live marker before its normal pause-and-release path": 30 s in night
      `52265229629` (`full-portability-report-Windows-6-1`); 9 Windows passes, 7.6 s to 18.5 s; Linux 1.8 s to 2.4 s,
      macOS 2.2 s to 4.5 s.
    - "named release selects an unbound creation residue beside a completed bound holder": 30 s in night `52265229629`
      (`full-portability-report-Windows-6-1`); 9 Windows passes, 6.0 s to 13.0 s; Linux 1.3 s to 1.9 s, macOS 1.7 s to
      3.3 s.
    - "releases a free slug's marker and creates that slug afterward, named=false": 30 s in night `52265229629`
      (`full-portability-report-Windows-6-1`); 9 Windows passes, 6.8 s to 16.4 s; Linux 1.4 s to 2.0 s, macOS 2.0 s to
      3.6 s.
    - "releases a free slug's marker and creates that slug afterward, named=true": 30 s in night `52265229629`
      (`full-portability-report-Windows-6-1`); 9 Windows passes, 6.8 s to 18.4 s; Linux 1.4 s to 2.0 s, macOS 1.9 s to
      3.9 s.
    - "teardown refuses a incomplete UID selection and accepts an exact repaired operand": 30 s in night `52265229629`
      (`full-portability-report-Windows-6-1`); night `52719776381` (`full-portability-report-Windows-11-1`); 8 Windows
      passes, 6.5 s to 19.7 s; Linux 1.4 s to 2.0 s, macOS 1.9 s to 4.0 s.
    - "teardown refuses a refused UID selection and accepts an exact repaired operand": 30 s in night `52265229629`
      (`full-portability-report-Windows-6-1`); night `52719776381` (`full-portability-report-Windows-11-1`); 8 Windows
      passes, 6.5 s to 19.4 s; Linux 1.4 s to 2.0 s, macOS 1.9 s to 3.9 s.
    - "teardown refuses a unknown UID selection and accepts an exact repaired operand": 30 s in night `52265229629`
      (`full-portability-report-Windows-6-1`); night `52719776381` (`full-portability-report-Windows-11-1`); 8 Windows
      passes, 6.7 s to 19.7 s; Linux 1.4 s to 2.1 s, macOS 1.9 s to 3.8 s.
    - "teardown resolves a retired origin's UID through lineage without selecting its archived namesake": 30 s in night
      `52265229629` (`full-portability-report-Windows-6-1`); night `52719776381`
      (`full-portability-report-Windows-11-1`); 8 Windows passes, 7.5 s to 16.1 s; Linux 1.5 s to 2.2 s, macOS 2.3 s to
      4.5 s.
- _Known failures:_ none for now. Until the known-failures check counts time limits, an entry for an intermittent case
  excuses nothing and turns the nightly red as cleanup once the case passes three scheduled nightlies running, so this
  capture alone holds the case. Its entries go on with the change that makes the check count time limits, which also
  sets how the list marks a hang.
- _Approach:_ read the nightlies once the derived limits land. A stop at the new limit is a hang to diagnose on a
  Windows runner and fix at its cause.
- _Captured during:_ `test-suite-contention-hardening`, routing the first derivation's suspected hangs (Task 5.5.c),
  2026-12-30.

### `[ ]` **Find why a case in `store-ref-follow-copy-layout.test.ts` never finishes on hosted Windows**

- _Created:_ `2026-12-30`
- _Id:_ `34b590df`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`
- _Waits on:_ test-suite-contention-hardening landing

People reading the hosted Windows nightly never see this case of `store-ref-follow-copy-layout.test.ts` pass: it stops
at its time limit in every run.

- _Observation:_ the first time-limit derivation flags this case as a suspected hang on hosted Windows: it ended at its
  case limit in every run read that recorded it, and passed in none. Once `test-suite-contention-hardening` lands, the
  Windows limit is 58,241 ms (`derived43790ms` times Windows' 1.33).
- _Stops:_ at its limit in night `51927156129` (`full-portability-report-Windows-8-1`); night `52086982440`
  (`full-portability-report-Windows-7-1`); night `52265229629` (`full-portability-report-Windows-7-1`); night
  `52489873174` (`full-portability-report-Windows-7-1`); the locating dispatch `52632778017`
  (`full-portability-report-Windows-11-1`); night `52719776381` (`full-portability-report-Windows-5-1`).
- _Cases:_ each with the limit it stopped at, and its passes across the runs read:
    - "keeps a backing source's uncertain evidence through both ordinary layout directions": 30 s; no Windows pass;
      Linux 5.1 s to 7.8 s, macOS 8.1 s to 24.4 s.
- _Known failures:_ none: the entries came off the list once the cases passed under the derived limits
  (`test-suite-contention-hardening`, Task 5.R8.a).
- _Approach:_ run the file on a Windows runner with its limits raised tenfold to tell a slow case from one that never
  finishes, then fix the cause; the fix takes the entries off the list, with a named-file run on Windows and macOS as
  proof.
- _Resolved:_ in the derived limits' two whole-suite runs, `52811966120` and `52834541244`, the case passed on Windows
  in 45.6 s and 42.6 s, and the derivation raises it to `derived65685ms` (87,362 ms on Windows) for those passes, so it
  flags it no longer: a slow case under `main`'s limit, not a hang. Dismiss at the drain once a nightly after landing
  shows the same.
- _Captured during:_ `test-suite-contention-hardening`, routing the first derivation's suspected hangs (Task 5.5.c),
  2026-12-30.

### `[ ]` **Find out whether `store-ref-follow-restart.test.ts`'s Windows time-limit stop is an intermittent hang**

- _Created:_ `2026-12-30`
- _Id:_ `9a9fe8fc`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`
- _Waits on:_ test-suite-contention-hardening landing

People reading the hosted Windows nightly see a case of `store-ref-follow-restart.test.ts` stop at its time limit on
some nights, though it passes well inside it on the others.

- _Observation:_ the first time-limit derivation flags this case as a suspected hang on hosted Windows: it ended at its
  case limit in a run while its passes there fit that limit with the margin. Once `test-suite-contention-hardening`
  lands, the Windows limit is 87,362 ms (`derived65685ms` times Windows' 1.33).
- _Stops:_ at its limit in night `52489873174` (`full-portability-report-Windows-6-1`).
- _Cases:_ each with the limit it stopped at, and its passes across the runs read:
    - "offers a usable escape when a recorded follow cannot read its source": 60 s; 9 Windows passes, 26.5 s to 39.6 s;
      Linux 3.1 s to 7.1 s, macOS 8.4 s to 16.2 s.
- _Known failures:_ none for now. Until the known-failures check counts time limits, an entry for an intermittent case
  excuses nothing and turns the nightly red as cleanup once the case passes three scheduled nightlies running, so this
  capture alone holds the case. Its entries go on with the change that makes the check count time limits, which also
  sets how the list marks a hang.
- _Approach:_ read the nightlies once the derived limits land. A stop at the new limit is a hang to diagnose on a
  Windows runner and fix at its cause.
- _Captured during:_ `test-suite-contention-hardening`, routing the first derivation's suspected hangs (Task 5.5.c),
  2026-12-30.

### `[ ]` **Find out whether `teardown.e2e.test.ts`'s Windows time-limit stop is an intermittent hang**

- _Created:_ `2026-12-30`
- _Id:_ `5f3026c6`
- _Kind:_ `Find out`
- _Area:_ `Tests and CI`
- _Waits on:_ test-suite-contention-hardening landing

People reading the hosted Windows nightly see a case of `teardown.e2e.test.ts` stop at its time limit on some nights,
though it passes well inside it on the others.

- _Observation:_ the first time-limit derivation flags this case as a suspected hang on hosted Windows: it ended at its
  case limit in a run while its passes there fit that limit with the margin. Once `test-suite-contention-hardening`
  lands, the Windows limit is 58,241 ms (`derived43790ms` times Windows' 1.33).
- _Stops:_ at its limit in night `51927156129` (`full-portability-report-Windows-6-1`).
- _Cases:_ each with the limit it stopped at, and its passes across the runs read:
    - "arc teardown (CLI surface) refuses the husk sweep from inside a husk and names the outside continuation": 30 s; 9
      Windows passes, 8.1 s to 15.1 s; Linux 2.0 s to 3.9 s, macOS 2.4 s to 5.8 s.
- _Known failures:_ none for now. Until the known-failures check counts time limits, an entry for an intermittent case
  excuses nothing and turns the nightly red as cleanup once the case passes three scheduled nightlies running, so this
  capture alone holds the case. Its entries go on with the change that makes the check count time limits, which also
  sets how the list marks a hang.
- _Approach:_ read the nightlies once the derived limits land. A stop at the new limit is a hang to diagnose on a
  Windows runner and fix at its cause.
- _Captured during:_ `test-suite-contention-hardening`, routing the first derivation's suspected hangs (Task 5.5.c),
  2026-12-30.

### `[ ]` **Count out a design unit's review left running at an earlier commit in `arc review status`**

- _Created:_ `2026-12-30`
- _Id:_ `da08ff98`
- _Kind:_ `Fix`
- _Area:_ `Review`

Someone checking a design unit's review is told to finish an old review that its merge would drop.

- _Observation:_ A review is still running when the branch moves on. The merge drops that review and records it as
  retired, but `arc review status` only reads, so it still names the review as an open step (`readPendingLook` in
  `review-gate/runtime/review-closure-pending.ts`). The Errand `errand-status-next-step` corrects this for Errands only.
  Read in the code, not yet reproduced for a design unit.
- _Approach:_ First reproduce it for a design unit delivered as one change. Making every read-only reader count the
  review out was tried and broke two cases of "counts the request from 'refused later difference' for a 'singleton'",
  with and without a local reader, in `hosted-request-launch.e2e.test.ts`. So give status the rule by an input of its
  own, as the Errand fix does, and leave the hosted request's reading alone.
- _Captured during:_ the second full review of `errand-status-next-step`

### `[ ]` **Don't repeat the Linux tests in a Windows and macOS run**

- _Created:_ `2026-12-30`
- _Id:_ `228d28ba`
- _Kind:_ `Improve`
- _Area:_ `Tests and CI`

People waiting on a pull request's checks wait longer because the Windows and macOS run beside it repeats the same tests.

- _Observation:_ `gh workflow run ci.yml -f run_portability_pair=true` runs the Windows and macOS pair and also every
  Linux suite, which the open pull request runs at the same commit. From 2026-12-28 to 2026-12-30, six dispatches
  repeated a pull request's Linux suites, about 1,240 job-minutes in all; for pull request 1680, about half of the
  dispatch's 607. The two runs then compete for the account's runner slots, about 40 at once, and the pull request
  waits. A run given `portability_files` already leaves the Linux jobs out.
- _Approach:_ make a dispatch with `run_portability_pair` run only what the pair needs, and keep the Linux suites for a
  dispatch without it, which a work unit with a private delivery plan still uses to attest. Say in
  `DEV-RULES.PROJECT` § Test execution that the pull request supplies the Linux result. What is lost: a dispatch runs
  every store suite on Linux, a pull request only those the change reaches; `main` runs them all after the merge.
- _Files:_ `.github/workflows/ci.yml` (the `if:` of the Linux jobs and what `ci-ok` accepts), its workflow contract
  tests, `.arc/system/rules/DEV-RULES.PROJECT.md`.
- _Captured during:_ timing pull requests after the landing-review tests moved, 2026-12-30.

### `[ ]` **Settle what a session recommends when cutting text back did not fix the cause**

- _Created:_ `2026-12-30`
- _Id:_ `5eadcec5`

- _Kind:_ `Improve`
- _Area:_ `Review`

A cut-back ends the repairs on one cause and the review goes on. What to recommend after a cut that didn't work, or after
a small one at the review limit, has no rule that fits the rules around it.

- _Observation:_ `review-model` lacks two rules the Owner wants. First, a cause that comes back after a cut-back goes to
  the Owner at its first return; today it stops only at three looks in a row, and the Owner's decision to cut restarts
  that count. Second, a minor-only cut made when no complete pass is left gets a recommended fix check; today the check
  is only offered, since minor-only fixes end fix checking and a planning review has no `full` verification scope.
  Sentences for both, added to § Successor passes, drew major findings in three complete reviews in a row, each time
  because they disagreed with a rule stated elsewhere: when a fix check is recommended (`review-model` § Passes and fix
  checks, `adversarial-review` § Rounds and recommendation), the re-inspection test, and minor-only convergence. They
  were taken out again.
- _Approach:_ Put each rule where its count or condition already lives, § Recurrence for the first and § Passes and fix
  checks for the second, and say which rule wins where two apply. Keep both off whether another complete pass follows,
  which § Successor passes already decides for a count that isn't falling.
- _Workaround until then:_ working memory `d7a97cf9` states both rules, so it stays until this lands.
- _Files:_ `packages/arc-framework/arc/system/methods/review-model.md`, `adversarial-review.md`, their `.arc/` copies and
  manifest lines.
- _Captured during:_ `cut-back-keeps-next-pass`

### `[ ]` **Run the whole Linux suite on `main` every night**

- _Created:_ `2026-12-30`
- _Id:_ `386096c9`
- _Kind:_ `Improve`
- _Area:_ `Tests and CI`

People building on `main` can meet a break between two merged changes that no Linux run has shown for up to a week.

- _Observation:_ a push to `main` runs the build, lint, types, unit tests, every store suite and the landing review
  tests. The integration tier and the other end-to-end tests run on `main` only in Monday's scheduled run, or by hand.
  Each pull request runs both, but two changes that pass alone and break together can stay unnoticed on Linux for a
  week. The nightly `Full portability` run covers Windows and macOS only.
- _Approach:_ run `ci.yml`'s Linux jobs every night at about the time `Full portability` runs, so that both usually test
  the same commit, and keep the scheduled Windows and macOS pair and the Git floor jobs weekly. Each run names its
  commit, since a release is cut only from one that passed both. A failure shows as a failed scheduled run, as the
  weekly one does.
- _Cost:_ about 260 job-minutes a night on standard hosted runners, which are free for this repository.
- _Files:_ `.github/workflows/ci.yml` and its tests, `.arc/system/rules/DEV-RULES.PROJECT.md` § Test execution. It
  follows `project:228d28ba`, which changes the same jobs' conditions.
- _Captured during:_ a look at which checks run when, 2026-12-30.

### `[ ]` **Keep a conflict open when a command stops before drawing its markers**

- _Created:_ `2026-12-29`
- _Id:_ `e1a824e5`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`

A command killed while it draws a conflict into a file can make the next command close that conflict, though nobody has
seen it.

- _Observation:_ when a conflict arrives for a file ARC projects, the swap records the conflict's markers in the index
  before it puts the marked file in place (`swapBatch` in `lib/store/projection/swap.ts`). If the command dies between
  the two, the file still holds its old text, while its entry says the markers are in it. The next command then takes
  that text for an edit that settled the conflict, and closes the conflict in the store with no message, though nobody
  ever saw it. The incoming side is left only in history. Reproduced on `main` at `7be440a8c2` by stopping a command at
  the swap's `afterRecheck` hook, for a Markdown file and an attachment, in the backlog and in the archive. It needs a
  crash or a kill in the moment between those two steps, while a conflict is being drawn.
- _Approach:_ fix only a file nobody has touched. One that still holds exactly the bytes it had before the update never
  showed the new version, so the next command should draw the conflict. `main` already records those bytes' blob
  (`moving` on the aside copy's record), and `readUnchangedProjectionFile` gives up on any entry that has markers. Not
  built or tested. An edit made after the kill and before the next command isn't covered.
- _Limit:_ one try. If its first complete review finds that it can still misjudge a file, close this as won't fix.
- _Rules that failed_ at telling whether a file had shown the conflict:
    - The new version still waits beside the file. It also waits when the command stops just after putting it in place.
    - The file holds marker lines. A person's own `=======` line looks the same.
    - The new version waits and nothing was moved aside. A rebuild moves nothing, and a stop during cleanup leaves the
      same picture.
    - The index lists the conflict as not shown until it is drawn. Taking it off the list still relies on the file's
      identity on disk, which a later file can be given, and a version that draws no conflict has nothing to list.
- _Earlier work:_ branch `chore/unseen-conflict-after-crash-d3c33b32`, last commit `af23c51626`; dropped after its fifth
  review.
- _Reopen as a design question_ (how ARC records what a file has shown) on one case seen in real use, or once several
  clones share a store. `project:3c32925a` asks the same question about a held file's token, also in `aside-copies.ts`.
- _Captured during:_ the first review of `archived-edit-refresh` (#1665), finding F2

### `[ ]` **Find why a store write is refused when four writers save at once**

- _Created:_ `2026-12-31`
- _Id:_ `41897a1c`
- _Kind:_ `Find out`
- _Area:_ `Storage and sync`

A save can be refused as `lock-held` while other sessions are saving, although none of them is stuck.

- _Observation:_ `store-ref-processes.test.ts` has four writers save 25 records each. In "many processes … retains four
  writers' 25 writes across 1 surfaces", where all four write one person's records, a write sometimes ends "The lock
  remained held for 10000ms." on that person's surface lock. The other writers finish. It fails on most hosted Windows
  nights in both layouts, and the known-failures list holds both. On hosted macOS it failed in the separate layout in
  runs 49092206196 and 52938442597, with no entry there.
- _Suspected cause:_ `acquireAdvisoryLock` in `advisory-lock.ts` waits by polling, and each miss doubles its pause up to
  a cap. Nothing keeps an order among waiters, so one that has waited longest also looks least often and can lose to a
  writer that has just released the lock. Not reproduced.
- _Approach:_ Reproduce it with several writers on one surface, and measure each write's hold and wait. If a waiter is
  passed over, make the wait fair or steady. If one write holds the lock for seconds, shorten what it does under the
  lock. Keep the refusal for a lock that is really held. The fix takes both Windows entries off
  `portability-known-failures.json`.
- _Until then:_ don't list the macOS case. It passes most nights, and a listed case that passes three nights in a row
  turns the nightly red.
- _Captured during:_ reading the nightly run 52938442597.

### `[ ]` **Keep `markdown-file-lint.test.ts`'s setup out of the linked `node_modules` on Windows**

- _Created:_ `2026-12-21`
- _Kind:_ `Fix`
- _Area:_ `Tests and CI`
- _Id:_ `a105b969`

On Windows, none of the tests in `markdown-file-lint.test.ts` run, because their setup times out every night.

- _Observation:_ `__tests__/integration/markdown-file-lint.test.ts` times out in its `beforeAll`, at the 10 s hook limit,
  on every Windows night, so none of its cases run there and the known-failures check excuses the file as a time limit.
  The likely cause: the setup links the repository's `node_modules` into its fixture as a junction and then runs
  `git add .`. Git follows a junction on Windows, so it adds the whole tree. The same thing held
  `markdown-fix.e2e.test.ts` to its limit (130 s in `git add` alone, 16 s for the whole test once excluded).
- _Approach:_ Write `node_modules` to the fixture's `.git/info/exclude` before `git add .`, as `markdown-fix.e2e.test.ts`
  now does, then run the file on Windows: its cases have not run there before, so read what they show.
- _Files:_ `packages/arc-framework/__tests__/integration/markdown-file-lint.test.ts`.
- _Captured during:_ `ci-cross-platform-hardening`, Task 5.7.b

### `[ ]` **Describe unavailable overlap checks at Errand launch**

- _Created:_ `2026-12-31`
- _Id:_ `05d28b41`

- _Kind:_ `Fix`
- _Area:_ `Errands and inbox`

When ARC can't check an Errand for overlap because no identity is set, the launch guidance can make that look like no overlap.

- _Observation:_ Without a personal identity, `arc errand check` reports `state: "unavailable"`, `reason: "identity-unavailable"`, and a recovery detail. The launch guidance can make that result look like an empty overlap check.
- _Approach:_ After `shared-inbox-model` lands and the manifest is available, update the shipped and self-hosted Errand launch guidance. Keep overlap advisory and direct the caller to set an ARC identity and retry when the check is unavailable.
- _Captured during:_ Review of `errand-overlap-coverage` at `c445388cb2`, finding F4.

### `[ ]` **Bring session start back under its two-second bar on hosted Linux**

- _Created:_ `2026-12-31`
- _Id:_ `5960f267`
- _Kind:_ `Improve`
- _Area:_ `Session start and status`

Session start on a store with 150 live units now takes about two seconds on hosted Linux, which is ADR-049's limit for
it.

- _Observation:_ scaled by each runner's Node speed, the median of `arc agenda session-init --json` on the small store
  went from about 1,815 ms (2026-12-23 to 12-26) to about 2,000 ms (12-29 to 12-31), over 31 hosted runs. All nine
  timed commands rose, by about 0.6% to 1.5% a day, while the counted work in `latency-bounds.ts` stayed the same.
- _Part of the cause, measured:_ starting ARC costs more. Two builds timed in alternation in one small project,
  `244501b4e6` (2026-12-22) and `a0045fc2d2` (2026-12-31), took 162 and 176 ms for `arc --version`, and 476 and 500 ms
  for session start. Every command loads the whole of `dist/cli.js`, which grew from 11.0 to 12.4 MB. It also loads 72
  files of the `yaml` package, which came in on 2026-12-29 and is used only to edit a hook manager's file.
- _What that leaves open:_ the hosted rise is larger than start-up explains. Time the two builds in alternation on one
  hosted runner, with the timing suite's fixture, before choosing a fix for the rest.
- _Approach:_ load `yaml` only where a hook file is edited. Weigh `splitting: true` in `tsup.config.ts`, so a command
  loads only its own part: in a trial it took `arc --version` from 147 to 120 ms and session start from 438 to 413 ms,
  with the same output from the four commands tried. Read why it is off first, and check that the published package
  and the stale-build check still work with many files. Add a check that start-up loads no more than it does now, so
  it can't grow unnoticed.
- _Captured during:_ `test-suite-contention-hardening`'s verification, from a Linux timing miss.

### `[ ]` **Stop the timing check failing on nights when nothing got slower**

- _Created:_ `2026-12-31`
- _Id:_ `0977cb72`
- _Kind:_ `Fix`
- _Area:_ `Tests and CI`
- _Waits on:_ `test-suite-contention-hardening`

The nightly's timing jobs fail about three nights in ten without a slowdown, and each one turns the whole run red.

- _Observation:_ of ten scheduled nights from 2026-12-22 to 2026-12-31, three failed a timing job: macOS on the
  ten-file fan-out (51553991889 at 2,889 ms and 51761829993 at 2,859 ms, against 2,850 ms) and Linux on `arc agenda
  session-init --json` with the small store (52086982440). A dispatched run, 52987034517, failed both, and its rerun
  at the same commit, 52990643758, passed both.
- _Cause on Linux:_ `runner-speed.ts` adds a Git time and a Node time and divides each command's median by the sum. In
  31 hosted runs from 2026-12-23 to 2026-12-31, the commands followed the Node time and not the Git time. Dividing by
  the sum leaves 12% variation in session start, and by the Node time alone 6.6%; the other eight commands show the
  same. A runner whose Git work is quick reads as fast although the commands are no faster there: all eight runs with
  a factor below 0.96 put session start over its 2,000 ms bar once adjusted, against one of the other 23.
- _Cause on macOS:_ the fan-out's bound is a third over one run. The commands' medians stopped failing there for the
  same reason (ADR-049), and `test-cost-budgets` holds the search for a macOS yardstick (`417e84c3`).
- _Approach:_ on Linux, and on Windows if its runs agree, take the factor from the Node time alone, then set the
  baselines and the calibrated bounds again from several runs. On macOS, report the fan-out beside its bound without
  failing, as the commands do, until that yardstick exists. That part changes ADR-049's text, so the plan asks for it
  by name.
- _Order:_ land "Bring session start back under its two-second bar on hosted Linux" first. By the Node time alone,
  session start was over the bar in both raw and adjusted terms in seven of the 31 runs, against three today.
- _Overlap:_ `test-suite-contention-hardening` changes `runner-speed.ts` and `store-ref-projection-timing.test.ts`, so
  this starts after that unit lands.
- _Captured during:_ `test-suite-contention-hardening`'s verification.

### `[ ]` **Wrap the opening sentence that `--opening` writes**

- _Kind:_ `Fix`
- _Area:_ `Errands and inbox`
- _Created:_ `2026-12-31`
- _Captured by:_ `andrew`
- _Reviewed:_ `2026-12-31`
- _Id:_ `c796866b`

A person who gives an entry a long opening sentence gets it stored as one line, however long it is.

- _Observation:_ `--opening` on `arc entry edit` and `arc route` writes the sentence unwrapped. Both inboxes are exempt
  from the Markdown style checks, but a design unit's inbound list is not, so a sentence over 120 characters there fails
  the line-length check on a line that ARC wrote.
- _Approach:_ wrap the sentence at 120 columns where it is written. `22c1f455` covers entries that arrive with long lines
  of their own.
- _Captured during:_ `shared-inbox-model`, landing.

### `[ ]` **Leave out the details of another person's conflict from a state move's report**

- _Created:_ `2026-12-31`
- _Captured by:_ `andrew`
- _Kind:_ `Fix`
- _Area:_ `Storage and sync`
- _Id:_ `86c88c43`

Someone who moves a project's stored state to another remote sees the details of conflicts in other people's personal records.

- _Observation:_ a move between remotes fetches everyone's published personal records (`fetchMigrationRemote`). When two
  addresses hold clashing copies of one person's record, `migrate-copy.ts` passes the notice on whoever owns it. The
  report, and a trial's, then print that record's reference, the entry ID, both clone labels, the save times and the
  conflict token. The entry's text isn't printed. Reproduced with a personal direction document at `5c878fc04a`; the
  code is the same on `main` and serves every personal record.
- _How much it matters:_ little. Whoever runs the move can already fetch the same records from those addresses, so
  nothing new is exposed. The details are noise to that person, who can't settle the conflict, and a pasted report
  carries them further.
- _Approach:_ in the move's own path, where `migrateNoticeFromPull` converts a notice, check who owns the record. For
  another person's record, name only the person and say that their own next sync shows the conflict to settle. Keep the
  full notice for the runner's own records and for shared ones. Changing only the wording in `conflict-diagnostics.ts`
  would not be enough, since `migrateNoticeFromPull` also prints the record and conflict references as JSON.
- _Check in the plan:_ that the owner really is told of the conflict after the move, by a sync or by `arc status`.
- _Not here:_ a notice about a conflict in the runner's own record, such as the one `arc status --project --fetch`
  prints. The fetch filed it, and its owner has to hear about it.
- _Captured during:_ `goal-aware-direction`'s criteria review.

### `[ ]` **Let a stop end the criteria read of a finding's fix after that fix is launched**

- _Kind:_ `Fix`
- _Area:_ `Review`
- _Created:_ `2026-12-31`
- _Captured by:_ `andrew`
- _Reviewed:_ `2026-12-31`
- _Id:_ `84b00854`

Someone who accepts a stop after a criteria finding's fix was launched still can't land the change until the fix's
criteria read has run, even though the stop names that fix.

- _Observation:_ accepted before the launch, a stop that names the fix ends its read: the launch records the read as
  skipped. Accepted after the launch, the stop is recorded as `owner-accepted`, but `arc review pre-publication` keeps the
  `criteria-read-unfinished` and `criteria-fix-read-owed` blockers. Their remedies only say to run the read.
  Reproduced end to end on `be87eef158`, on a published singleton design unit.
- _Approach:_ treat the read as ended whichever came first, as a fix that no finding asked for is treated once
  `stop-covers-unasked-fix-read` lands. That Errand adds one shared test for a read a stop ended
  (`isCriteriaReadStopped` in `scripts/review-gate/runtime/review-launch-amendment.ts`), which skips any launch that
  reads a finding's fix. The criteria fix's own blocker in `review-closure.ts` needs the same answer. A read that has
  returned findings still needs its answers, and a stop given for something else must not end it.
- _Captured during:_ `stop-covers-unasked-fix-read`.

### `[ ]` **Let a fresh approval replace a cancelled review with a different evaluator**

- _Kind:_ `Fix`
- _Area:_ `Review`
- _Created:_ `2026-12-31`
- _Captured by:_ `andrew`
- _Reviewed:_ `2026-12-31`
- _Id:_ `34873c22`

A session that cancels an extra complete review the person chose can't have a different evaluator run it, even with
their fresh approval, although ARC's instructions say that it can.

- _Observation:_ `code-review` § Local operation gives a cancelled pass one replacement by the same evaluator on the
  same terms, and says "Another evaluator for it needs fresh approval." Read in the code at `be87eef158`, not run:
  recording that approval returns the pass already held, because `recordInvocationHeldPass`
  (`runtime/native-extra-pass.ts`) finds one outstanding or on the same basis. `requireCancelledApprovalRetry`
  (`runtime/local-launch-admission.ts`) then refuses the launch and asks for a fresh approval again. What should get
  through is an accepted stop that names the held pass, then a new pass based on that stop, so it takes two more
  decisions. Met when a review was prepared under the wrong evaluator.
- _Approach:_ first reproduce it with a test. Then let the fresh approval replace the held pass whose launch was
  cancelled, or have the refusal name the stop-and-new-pass route and correct the method's sentence.
- _Captured during:_ `saved-state-archive-reads`.
