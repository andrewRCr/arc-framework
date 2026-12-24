## Description

### `[ ]` **Size named-file portability shards from what such runs take, and keep a timed-out shard's results**

- _Created:_ `2026-12-22`
- _Id:_ `da75a6b7`

- _Kind:_ Fix
- _Area:_ Tests and CI
- _In the personal inbox since:_ `2026-12-15`

- _Observation:_ `portability-file-shards.ts` planned `review-evaluator-isolation`'s 262-file dispatch (run 48798968079)
  at about 26.2 min on Windows and 9.9 min on macOS, so one shard each under its 30-minute budget. Both hit the
  60-minute job limit: macOS finished 257 files, Windows 102. The estimate sums each file's recorded duration, which
  appears to come from runs where far fewer files share a shard. The time-out also lost the evidence: Vitest prints
  failure details only at the end and the job uploads its report only on completion, so neither the error text nor
  `portability:verdict` was available, and the cases had to be matched to `main`'s nightly by name alone.
- _Approach:_ Weigh named files by what a named-file run of that size takes on each platform (or cap files per shard),
  and have the shard print each failure as it happens or write its report incrementally, so a time-out still leaves
  something the verdict can read.
- _Captured during:_ `review-evaluator-isolation`, Phases 2 and 3's portability dispatch (captured during an
  unattended batch, to be reported).

- _Folded in:_ `1e33da36`, "Size named-file portability dispatches from measured hosted durations":
    - _Observation:_ A `portability_files` dispatch's shard planner undercounts the selected files' hosted durations,
      so a selection it places in one shard can reach the 60-minute job limit. In `ci-cross-platform-hardening`, Phase
      4's phase-close dispatch, run `50199936918`, planned one shard per platform at an estimate of about 10.5 minutes;
      both reached the limit and were cancelled before uploading a report, so the selection was split by hand into five
      groups. Task 4.4's proving run `50138555967` reached the limit the same way, and later proving dispatches were
      split defensively. The phase-close rule in `DEV-RULES.PROJECT` § Platform feedback at phase close assumes the
      planner places the selection safely.
    - _Approach:_ Feed the planner the hosted per-file durations the nightly records already hold, or split the
      selection across more shards when its estimate is near the limit.
    - _Captured during:_ `ci-cross-platform-hardening` Phase 5 deferred-review batch (friction, captured unattended).
