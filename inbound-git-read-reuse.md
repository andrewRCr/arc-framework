## Inbound

### `[ ]` **Profile after the flip: about 500 Git starts per review-gate test case, 42% repeated immutable reads**
- _Created:_ `2026-12-04`
- _Id:_ `190c857a`

- _Observation:_ the post-cutover profile this draft's first step asks for. A Git trace (`GIT_TRACE2_EVENT`) of
  `integration/pre-publication-delta.test.ts` on Linux (arc-offload run `5047d42f`, head `d94fab23ff`, 2026-12-04):
  13 cases start 6,610 `git` processes, about 500 per case. Fewer than 20 per case are the fixture's own commands;
  the rest come from ARC handlers: attest, local prepare, pre-publication, publish, review status, and the
  integration checkpoint's Candidate read and applicability selection (about 216 for that one decision). 78% of
  in-case starts repeat an exact earlier call in the same case; 42% are repeated immutable-object queries or
  repository constants. `rev-parse --git-common-dir` alone ran 367 times (about 28 per case), the repeat `b04dc82ed`
  removed from one state publisher. The top commands: `rev-parse --verify <oid>` 744, `rev-parse <oid>` 682,
  `merge-base --all` 441, `rev-parse --verify HEAD^{commit}` 256, `cat-file --batch` and `--batch-check` 223 each.
  Some repeats span separate commands, so a per-invocation memo removes less than the 42%.
- _Cost:_ Linux ran the whole file in 13 s, with 3.3 s of Git wall time. Hosted Windows pays about 35 ms per start:
  the file's slow cases take 17–21 s on `main` against the 30 s limit and time out on a branch.
  `arc status --session-init` in this repository started 3,358 `git` processes on the Owner's Linux box
  (2026-12-04), so every
  session start pays the same cost, and native Windows pays it most.

- _Approach:_ as the draft says, remember immutable-object answers and repository constants (the common directory,
  the absolute Git directory) for one command invocation at the Git execution seam (`lib/git/exec.ts`,
  `lib/git/process-executor.ts`), keeping only successful answers. Then take each repeated mutable read
  (`HEAD`, `for-each-ref`, `status`, `worktree list`) reader by reader as a freshness decision. Re-measure this file
  and `--session-init` before and after. No live branch changes either seam file (checked 2026-12-04).
- _Neighbors:_ `bf8ed2e5` (the hosted macOS start budget, set by Git process cost) and `7e639611` (session-init's
  store reads per record) measure the same cost from other ends. The test-side fixture rebuild is a separate Errand
  capture, which takes only the fixture's share.

- _Captured during:_ `cutover-tracked-state-removal`, hosted-Windows timeouts in `pre-publication-delta.test.ts`,
  2026-12-04; routed by `project-manager.ARC` at the Owner's word (7:25 am CT: "the real cause we should fix for
  sure - perhaps both fixes. but yeah, not here - take this to the PM and let them triage/sequence/route").

### `[ ]` **Windows pays 65–80 ms per Git start; the join step rereads the same state about 30 times**
- _Created:_ `2026-12-04`
- _Id:_ `49384a59`

- _Observation:_ measured by `adopter-install-authority` (2026-12-04) on the desktop Windows runner through
  arc-offload with `GIT_TRACE2`, against Linux and hosted run `47239291548`. Each `git` start costs about 65–80 ms on
  Windows against about 1 ms on Linux; `git.exe` alone takes about 40 ms, even for `--version`. The join case in
  `store-ref-init-designation.test.ts` starts about 205 `git` processes: 1.4 s on Linux, about 20 s warm on the
  desktop. The join step itself is 71 processes, about 7 s on both the desktop and hosted Windows, and about 30 of
  them reread state already read: `for-each-ref refs/arc/` 17 times in three formats, `git --version` 5 times,
  `worktree list` 4 times, and the `HEAD^{tree}` and `ls-tree` pair 3 times. A 1.6 s Node-side stretch between the
  ignore guard and the store open (0.19 s on Linux) is unattributed. Inbound `190c857a` has the review-gate profile.
- _Scope:_ `git --version`, `worktree list` and the `HEAD^{tree}` pair go through the Git execution seam, this unit's
  scope. The `refs/arc/` reads are the ref store's own, which this draft's § Neighbors leaves to
  `store-cross-call-sharing` (planned, unscheduled): decide at planning whether this unit takes them.

- _Captured during:_ `adopter-install-authority`'s hosted-Windows time-limit failures in
  `store-ref-init-designation.test.ts`, 2026-12-04; routed by `project-manager.ARC` (Owner, 8:25 am CT, in
  `process-task-loop.AIA`: "ask the PM - they already have a plan for this root issue, but see how this factors in").

### `[ ]` **Measure how session-init's store reads grow with the records a person holds**
- _Created:_ `2026-12-07`
- _Id:_ `7e639611`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ one `arc status --session-init --write-compaction-seed` on the ref store spawned 110 Git commands in
  the store's own Git directory (`.git/arc/store`): 54 `for-each-ref` over all of `refs/arc/` and 52 `cat-file --batch`,
  the same with 40 and 400 Candidate files, over a fixture holding one work unit. How the count grows with the records
  held was not measured. `session-init.e2e`'s large-Candidate case now counts only code-repository commands, so its
  batched-read assertions no longer see these; its 29-second deadline still bounds them in wall time.

- _Approach:_ measure the store-directory spawns and their time across record counts; if they grow per record, read
  through one listing and one batch per command, and give the large-Candidate case a bound on store reads.

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Captured during:_ `cutover-flip`, Task 3.4.a.3, moving `session-init.e2e` onto the store.

### `[ ]` **Build each slow review-gate test fixture once and restore it for each case**
- _Created:_ `2026-12-07`
- _Id:_ `3bf958d7`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ on hosted Windows, `integration/pre-publication-delta.test.ts` (new with #1445) takes 17–21 s per
  slow case on `main` against the 30 s limit, and four cases time out on `cutover-tracked-state-removal`'s branch. A
  Linux Git trace (arc-offload run `5047d42f`, head `d94fab23ff`, 2026-12-04) counts about 500 `git` starts per case,
  and hosted Windows pays about 35 ms per start. About half of each case is the shared fixture: attest, then local
  prepare, review, push, pre-publication and publish (about 260 starts), rebuilt before every case body.

- _Approach:_ build each fixture variant once in a setup hook with its own time limit (vitest's default is 10 s),
  snapshot the temporary repository, and restore it at the same path for each case. First confirm the fixture
  writes nothing outside its temporary directory. Estimate on hosted Windows: the four slow status cases from about
  20 s to about 10 s, the delta cases to about 6 s. The same applies to
  `integration/pre-publication-correction-proof.test.ts`, `integration/review-fan-out-lifecycle.test.ts` and
  `e2e/session-init.e2e.test.ts`. Test-only: the cause, ARC's repeated Git reads, is `git-read-reuse`'s.
- _Order:_ open after `candidate-advance-review` (it edits both pre-publication suites),
  `cutover-tracked-state-removal` (it edits `pre-publication-delta.test.ts`) and `cutover-notes-removal` (it edits
  `e2e/session-init.e2e.test.ts` and `helpers/session-init-fixtures.ts`) land. Read with `f5265bd8`, whose
  timeouts half covers `session-init.e2e`'s 30 s Windows timeouts.

- _Captured during:_ `cutover-tracked-state-removal`, hosted-Windows timeouts in `pre-publication-delta.test.ts`,
  2026-12-04; routed by `project-manager.ARC` at the Owner's word (7:25 am CT: "the real cause we should fix for
  sure - perhaps both fixes. but yeah, not here - take this to the PM and let them triage/sequence/route").

