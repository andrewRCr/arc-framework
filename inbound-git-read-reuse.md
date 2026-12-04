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
