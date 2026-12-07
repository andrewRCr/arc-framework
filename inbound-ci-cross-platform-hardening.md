# Inbound

## Inbound

### `[ ]` **Give app-authored dependency-update pull requests a review and merge path**
- _Shapes:_ `Facet 2 — its updater half: the pins landed, and the updater's pull requests need a path.`
- _Created:_ `2026-10-30`
- _Id:_ `783150ee`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-10-30), split from "Add a Dependabot config that keeps
  the SHA-pinned GitHub Actions current".


- _Observation:_ every workflow pins its actions to full commit SHAs. A Dependabot config for `github-actions`
  opens app-authored pull requests. `main-protection` requires only a pull request and `ci-ok` (checked
  2026-10-30), so they can merge in the host UI once CI passes, outside ARC. CineXplorer's session reports that
  hosted Codex refuses review requests on app-authored pull requests.

- _Design question:_ whether ARC gives bot pull requests a review and merge path (the planning lane, an exempt
  class, or the host UI alone), and how its records account for them.

- _Captured during:_ PM coordination with CineXplorer's session, 2026-10-30.

### `[ ]` **Place this unit after `git-read-reuse` and take the whole-suite Windows/macOS shake-out, timeouts excepted**
- _Created:_ `2026-12-07`
- _Id:_ `dd1238b4`

- _Observation:_ #1452 (2026-12-04) runs `main`'s whole suite on hosted Windows and macOS nightly, which is this
  unit's facet 1 generalization; its predicted shake-out is now measured. The first three nightlies (CI runs
  `47503573614`, `47632426717`, `47789551373`; 44,227 cases each) failed 1,549–1,585 cases on Windows in 285–289
  files and 82–84 on macOS in 13–14. On Windows 1,446 cases fail every night; by first failure message about 840 are
  assertion mismatches still to read per file, 135 missing-file errors (mostly POSIX fixture paths), 121
  `Invalid materialization root` from POSIX fake roots, 69 path-spelling mismatches (separators, drive letters, Git's
  worktree listing), 31 review commands' `unexpected-failure`, 30 shell fakes that cannot spawn (`EFTYPE`) and 26
  file locks (EPERM, EBUSY). Capture `3fefa06d`, routed here beside this entry, holds the first measured run.
- _Decision (Owner, 7:30 am CT 2026-12-07, "ok, agreed"):_ this unit takes that shake-out with `3fefa06d` and the
  fixture parts of Errand `f5265bd8`, which `primary.ARC` routes here when it splits that capture; it plans right
  after `git-read-reuse` and before `decomposition-doctrine`. Out of scope: the timeouts (about 390 Windows cases,
  nearly all the night-to-night flakiness), which go to `git-read-reuse` (Git process cost) and
  `test-suite-contention-hardening` (measured limits), and `f5265bd8`'s two product defects (the macOS link check's
  `awk` and session-init's `\` paths), which `primary.ARC` fixes as an Errand first.
- _Approach for the draft:_ triage the steady set by cause, not file by file; fold or drop this unit's other facets
  (supply-chain pinning, the module-graph gate) at draft-design; read the held Windows Errands in
  `project-manager.ARC`'s ranking ("Before Gate A's first native-Windows adoption") and fold what the shake-out covers.

- _Captured during:_ `project-manager.ARC`'s triage of the first nightlies, 2026-12-07.

### `[ ]` **Fix the whole-suite test failures on Windows and macOS**
- _Created:_ `2026-12-07`
- _Id:_ `3fefa06d`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ The first whole-suite run on the hosted pair (CI run 47374789108, a branch dispatch at
  `34f5332565` on 2026-12-04) failed 1,549 of 44,220 cases on Windows across 285 files (unit 77, integration 160,
  e2e 48) and 82 cases on macOS across 13 files (integration 6, e2e 7). Nothing had run these suites on either
  platform before; the weekly pair runs a targeted selection. Windows failures are mostly assertion mismatches on path
  separators ("backslashes are not allowed; use POSIX separators"), EBUSY and EPERM file locks on open and rmdir,
  ENOENT, and 30–90 s timeouts. macOS failures are Markdown link resolution in the pre-commit hook (27 cases), store
  lifecycle snapshots, `store-ref-invalid-name-reads`, and the commit-index, init, check-pre-commit-hook, check-merge
  and candidate-lineage end-to-end tests.

- _Approach:_ Triage by cause rather than file by file. That run's per-case reports
  (`full-portability-report-<platform>-<shard>-1`, kept 90 days) list every failing case; once the whole-suite
  workflow lands on `main`, its latest run gives the current set.

- _Captured during:_ the `main-portability-baseline` Errand's measurement run.

