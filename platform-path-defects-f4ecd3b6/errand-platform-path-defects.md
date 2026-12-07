## Description

### `[ ]` **Make the suites that fail on Windows on unchanged `main` pass, and add each to the hosted Windows list**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `f5265bd8`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ on the `desktop-windows` runner (arc-offload run `18b04958`, 2026-11-16), six checkout-role suites
  fail on `main`: `unit/locus/subject-meta-projection` (22 cases, `unresolved` where `resolved` is expected),
  `unit/locus/derived-reader` (3), `unit/locus/derived-evidence` (2), `unit/locus/lifecycle-ports` (1, a message
  carrying Git's `C:/…` spelling where the test expects the native path), `unit/locus/provisioning-runtime` (1, a
  copied relative skill link written as `..\..\.arc\…` where `../../.arc/…` is expected: check whether that is a
  product defect) and `integration/locus-release` (1, raw `git worktree list` spelling). The other 24 locus unit
  files and five integration locus suites pass and are on the list.

- _Also:_ suites that assert on raw `git worktree list --porcelain` output, with Git's spelling unchecked, have had no
  Windows run: `errand-preservation-store-cli`, `lifecycle-default-locus-ports`, `spawn-rollback-ownership`,
  `store-marker-creation`, `store-holder-reuse` and `schema-command/transient-provisioning`. A positive check there
  fails against a native path, and a negative one passes whatever Git lists, as at
  `errand-projection-retirement.test.ts:210`. `registersCheckout` (`__tests__/helpers/store/projection-retirement.ts`)
  is the resolved-path form.

- _Approach:_ fix each as #1356 did (platform-native paths in fakes, resolved-path comparison against Git's listing),
  confirm it on `desktop-windows`, and add it to `PORTABILITY_SUITES` by file once it passes there.

- _Hand-off:_ add `session-init.e2e.test.ts` to `PORTABILITY_SUITES` once it passes on hosted Windows. Its Windows
  failures (26 in 43930805505, 13 in 43925523017) read `session-envelope.invalid: …
  compactionAdvisory.value.nudge.markerPath: Load-set path must be canonical repository-relative or absolute`, which
  looks like session-init emitting a non-canonical Windows path rather than a pseudo-terminal fault; Codex's queue
  item "Make session-init E2E's fake `git` and `gh` wrappers run on Windows" covers its fakes (`project-manager.ARC`,
  2026-11-16).

- _Also (2026-12-03):_ `main`'s Windows results at `4d3241edb1` (dispatches `47216705968` and `47221578003`),
  compared case by case with `cutover-notes-removal`'s `47207033442` at `873bfb3e3e` (both attempts):
    - Pre-existing, failing the same way on both: `integration/store-in-repo-conformance` item 9 (29 cases; the
      fixture cannot make a record unreadable on Windows, so the unreadable-family and diagnostic-unreadable cases
      read `complete`); `e2e/session-envelope-compat` (8 cases; session-init and `arc recover audit` print
      `\`-separated paths where the goldens hold `/`: the load set's `WORKING-MEMORY.md` entry, the stale-work-unit
      nudge's `markerPath`, the recovery `seedPath`, plus the identity-missing case, which matches as printed and
      still fails `toBe`); and `e2e/session-init` lines 575, 727 and 809 (30-second timeouts, then EBUSY removing
      `arc-prepared-copy-*` temporary directories).
    - `main`'s own defect: `integration/user.test.ts` cannot run on Windows: its `beforeAll` hook
      (`prepareNotesTemplates`) timed out at 10 s in `47216705968` and `47221578003`, skipping all 96 cases.
    - Unattributed (no `main` verdict, and the branch changed no source on their paths): `user.test.ts:330` ("prevents
      a save from reading a torn identity-global load materialization"), which timed out in both of the branch's
      attempts; and `notes-export-state-coherence`'s "projects mixed-uncontested compaction divergence", which passed on
      `main` and once on the branch, and once read `git note out of date` instead of the divergence headline.
    - On `main` only: one `store-in-repo-conformance` item 2 case and one `session-envelope-compat` timeout.
    - macOS: one 30.2 s timeout in `session-init.e2e:575` on the branch, passing on the job's rerun.

- _Also (2026-12-03, `adopter-install-authority` phases 2 and 3):_ the branch's runs `47239291548` (at `747d7cce35`)
  and `47245147482` (at `a66b5f8498`, Windows rerun once) against `main`'s `47245245963` and `47252549371` (at
  `2586256be3` and `0d8d09d32d`):
    - Pre-existing on Windows, failing the same way on both: 206 cases across 32 files, led by
      `unit/reconfigure` (22, `Invalid materialization root` from its POSIX fake root), `review-status-base-movement`
      (21), `check-pre-commit-hook` E2E (16), `manifest/apply` (14), `unit/init` (14), `health` (13),
      `package-sync-check` (13), `local-vitest-related` (13) and `verify-integrity` (10, `runScript` timeouts); plus
      `constitution.test.ts`'s domain-rules path printed as `.arc\system\rules\…`. Two of the cases carry new names on
      the branch (`unit/init`'s claimed-skill case, `verify-integrity`'s mode-change case), and the branch's new
      `unit/reconfigure` case "reports only declared fields for a skipped legacy Scaffolded entry" fails with its file's
      `Invalid materialization root`.
    - Pre-existing on macOS: 15 cases in the `check-merge`, `check-pre-commit-hook`, `init` and
      `markdown-commit-index` E2E files, on both. `validate-links.sh`'s `normalize_path` awk
      (`print result == "" ? "/" : result`) is a syntax error on the `macos-26-arm64` image `20261130.0538.1`; the
      2026-11-30 schedule passed on `20261111.635`. A product defect on any Mac with that awk, not only a test fault.
    - On `main` only: seven `update.test.ts` cases, and `user.test.ts`' `beforeAll` timeout.
    - Unattributed again: `user.test.ts:330`, the torn identity-global load case (no `main` verdict).

- _Captured during:_ the Errand `windows-removal-suite-selection` (Owner-approved capture, 2026-11-16).

- _Also (2026-12-03, `cutover-tracked-state-removal` Phase 4):_ the branch's file batches at `3363c81dee`
  (`47240685413`, whose Windows job overflowed the command line, then `47248834110`, `47253672125`, `47258255352` and
  `47262285863`) against `main`'s `47259860540` at `0d8d09d32d` for the 36 files batches 1–2 failed; `47267228821` for
  batches 3–4's 17 is still running:
    - Pre-existing on Windows, the same error on both: all 181 cases failing on both, settled by reruns on `main`
      (`47271163111`) and the branch (`47272090822`) where one side had timed out, among them
      `review-status-errand-correction`, `integrate-base-movement` E2E, `check-pre-commit-hook` E2E,
      `spawn-rollback-ownership` and `verify-integrity`; and all 144 of batches 3–4's, the same on `main`'s
      `47267228821` (`unit/reconfigure`, `subject-meta-projection`, `unit/init`, `manifest/apply`, `health` and others).
    - `decompose-v3-repository-plan`: `EPERM` removing a `decompose-worktrees` temporary directory, 17 cases on the
      branch and 18 on `main`, 7 of the branch's not among `main`'s, so the cleanup lock lands on cases at random.
    - Timeouts that passed on their rerun (`47267813515`): macOS `session-init.e2e` "reopens substantial integration
      work to an exact task…" and Windows `review-fan-out-lifecycle` "keeps a five-pass material-fix member
      outstanding…".
    - Pre-existing on macOS: 26 cases in `pre-commit-markdown-links`, `pre-commit-installed-validators`,
      `store-lifecycle-storage` and `init.e2e`, on both.
- _Also (2026-12-03, `cutover-tracked-state-removal` Phase 5):_ the branch's `47267813515` at `d94fab23ff` (36 files),
  reruns `47272090822` and `47278174706`, against `main`'s `47259860540`, `47271163111` and `47274208318` at
  `0d8d09d32d`:
    - macOS passed every file.
    - Pre-existing on Windows: `command-input-no-input` E2E, `classify-change`, `session-init` E2E,
      `review-fan-out-lifecycle`, `pre-publication-correction-proof` and `ci-check-plumbing`'s forecast case, the same
      on `main`; `decompose-v3-repository-plan`'s `EPERM` cleanup on another random set; and `review-cli-surfaces`'s
      "closes stdin…", whose `#!/bin/sh` fake `git` cannot run on Windows, so the real `git ls-remote` against GitHub
      answers on `main` without the marker and outlasts `runCli`'s limit on the branch.
    - Accepted by the Owner as hosted-Windows timing variance (2026-12-04, 7:25 am CT): `pre-publication-delta` (new on
      `main` with #1445) timed out at 30 s in four cases ("covered" and "changed" applicability after a base advance,
      "withholds an applicability selection", "carries applicability and publication refresh steps", "re-confirms a
      converged Candidate delta") in both branch runs, where `main` passed them in 17–21 s and timed out its own
      "covered" case at 30.9 s. Branch cases ran 1.55 times `main`'s on Windows but 0.92 times on macOS in the same
      runs, and the same job's `pre-publication-correction-proof` ran 1.04 times `main`'s. A Linux trace puts about 500
      `git` process starts in each case, about 35 ms each on hosted Windows, nearly all from ARC's own handlers;
      project-manager.ARC routes the fix (`git-read-reuse`).
