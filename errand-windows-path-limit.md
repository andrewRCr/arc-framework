## Description

### `[ ]` **Keep the local-review worktree path within Windows' path limit**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `8840001d`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ on `desktop-windows`, `arc review local prepare` fails in two `errand.e2e` cases with `git worktree:
  … unable to create file .arc/reference/templates/arc/work-unit/spec/template-spec-detailed-prd.md: Filename too
  long` ("persists and idempotently replays a verified fix without Candidate lineage", "settles the Errand through an
  incremental correction pass after its verified fix"). Hosted Windows passes both (run 44111242150): its temp root is
  shorter than the runner's `C:\arc-offload\temp\<32 hex>\`. A checkout under a deep enough path hits the same
  limit.

- _Related:_ "Keep aside-copy paths within Windows' path limit, so teardown can remove a checkout that holds one" is
  the same 260-character limit on another path ARC creates; consider one fix for both, such as enabling
  `core.longpaths` where ARC creates worktrees.

- _Captured during:_ the Errand `e2e-pty-windows-path` (Owner-approved capture, 2026-11-17).

- _Folded in:_ at the 2026-12-15 drain, `e1ec812b`: hosted Windows now hits it too. `arc review local prepare` fails
  when `git worktree add` reports "Filename too long" for `compaction-recovery.settings.json` and others under
  `<temp>\arc-prepared-copy-XXXXXX\.git\arc\review-gate\materializations\local-<64 hex>`, about 173 characters before
  the file's own path.
