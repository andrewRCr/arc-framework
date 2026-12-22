# Project Inbox

> _Interim no-use posture: do not add, promote, or route entries into this tracked shared file. Keep homeless atomics
> explicitly held in the identity-global `USER-INBOX` until the project-inbox model provides a concurrency-safe,
> non-hotspot home. This surface remains empty so parallel work does not churn on shared operational state._

## Inbox

### `[ ]` **Stop `headingAnchors` from counting anchor markup inside HTML comments**

- _Created:_ `2026-12-22`
- _Id:_ `76cb27f6`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ `headingAnchors` (`src/scripts/audit-links.ts`) matches `<a id>` and `<a name>` markup in every mdast
  `html` node, comments included, so a link whose only matching anchor is markup quoted in a comment passes the anchor
  check. `auditLinks` uses the helper for every anchor check, and `adopter-install-authority`'s same-file anchor check
  will too. No package Markdown carries an HTML anchor today.

- _Approach:_ skip comment nodes when collecting anchors; test a link whose only matching anchor is quoted in a comment,
  beside one with a live anchor.

- _Captured during:_ `adopter-install-authority` task-list review, pass 2.

### `[ ]` **Adopt TypeScript 7 and remove the TS6 deprecation bridge when the ecosystem is ready**

- _Created:_ `2026-12-22`
- _Id:_ `eddaafd0`

- _Awaiting:_ all of: a stable TypeScript 7.1-era programmatic API; typescript-eslint TypeScript 7 support or an
  explicit lint-stack replacement; tsup declaration emit against TypeScript 7; and the decision to adopt.
- _Hold rationale:_ retained at the 2026-09-07 housekeep drain; keep actionable until every adoption trigger is met.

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

  removal entries.

### `[ ]` **Move ARC's remaining GitHub merges onto the async merge API**

- _Created:_ `2026-12-22`
- _Id:_ `74d22f81`

- _Hold rationale:_ not a pull-forward candidate — no synchronous merge has been observed to time out, and it taxes no
  program landing. Revisit when the delivery machinery resumes after the
  cutover; the storage seam half is met (2026-11-16 drain).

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

- _Created:_ `2026-12-22`
- _Id:_ `c5e5f26a`

- _Hold rationale:_ Delivery remains paused; adopt this with the delivery rebuild rather than pull a delivery-only
  repair ahead of the seam.

- _Partly met (2026-11-16 drain):_ on the native store, `3048f617a6` (2026-10-20) reopens the queried converged member
  when no member is outstanding (`native-delivery-status-grants.ts`; `review-status-native-defaults.test.ts`). What
  remains is the named member while another member is outstanding.

- _Observation:_ `integrate-work-unit` routes an explicit Owner decision for another named pass through
  `arc review status --additional-pass` on the same status scope, but delivery-member status composition applies the
  authorization only to the first *outstanding* member (`status-composition.ts`, the `firstOutstandingIndex` block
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

- _Created:_ `2026-12-22`
- _Id:_ `fb2305a8`

- _Hold rationale:_ waits for `cutover-flip` and its deletion passes. Every reader named below is removed or rewritten there (notes
  retirement, the ROADMAP and lifecycle-hook register rows, the archive index), so re-scope to the reads that
  survive it.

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

- _Created:_ `2026-12-22`
- _Id:_ `7a115f64`

- _Hold rationale:_ until `cutover-flip` lands. Its reader migration retires the Git-history part of this
  cost and leaves the generic prefix revalidation, so profiling before it would measure code about to change.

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
