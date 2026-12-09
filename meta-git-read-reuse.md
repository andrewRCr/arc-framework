# Metadata: git-read-reuse

| **State**     | **Owner** | **Branch**             | **Class** | **Priority** |
| ------------- | --------- | ---------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `chore/git-read-reuse` | `Heavy`   | `P1`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-git-read-reuse.md`
- **Task List:** `tasks-git-read-reuse.md`
- **Review Rubric:** [none]

- **Current Workflow:** `integrate-work-unit`
- **Last Completed:** [none]
- **Next Task:** 1.1 - `tasks-git-read-reuse.md`
- **Blockers:** [none]

- **Next Action:** Resume publication at the idempotent push, then resolve or open the change request.

- **State at Handoff:** `14468c32f3e351671f56b7d59cce4d555c85d0ce`
- **Commit at Handoff:** `a6cb1bece0c1d6c702062d3c6ce1fe3e86d283e0`

- **PR URL:** [none]
- **Completed:** [none]

## Release Notes Entry

Session start, publication, and store sync start fewer Git processes, so they finish sooner, most of all on Windows,
where each process start costs the most.

### Changed

- Session start and `arc publish` read the records they reconcile in one batch, so session start's Git process count
  grows far more slowly with the number of work units: 173 rather than 215 at 20 units, and 578 rather than 845 at 200.
- Store sync reads each remote's URL once per operation instead of once per use.

## Completion Notes

**Delivered.** The ref store reads many records and slugs from one tip listing per attempt through two optional batched
reads, carried through every pass-through composition; a store without them keeps the per-item path. Session start's
current-unit and user-reference reconciles and publication's reconcile revalidate acquired records and resolve alias
candidates through them, and counting tests pin that each loop starts no more Git processes at the larger of two item
counts. The Markdown fix resolves the checkout's Git directories once per run, keeping its containment refusals and
retrying a failed resolution; each remote URL form is read once per operation scope. The follow and copy suites build
the late-follow fixture once per file and restore a copy per case. ADR-043 records that ARC reuses a Git answer within
one command and never across commands, and that freshness-bearing reads are never served from an earlier answer.

**Deviations.** Two Non-Goals amendments (2026-12-08) took out the readers on the Candidate's paths, with the four
targets that rested on them, and a shared common-state publisher for the local review commands; their measured repeats
went to `review-orchestration-right-sizing` as design input and the seam-memo question to `store-cross-call-sharing`.
Criterion 9's withdraw-suite figures are the count corrected in verification, 3,168 repeats among 6,380 configuration
and remote reads (2,804 across a lock, 334 with no lock, 30 concurrent), replacing Task 3.4's first count.

**Evidence.** Each phase's exit criterion held at its head: at the larger item count, revalidation started 3 and 1 Git
processes and the alias loop 2, against 9–15, 3–6 and 18–54 at the base; `markdown-fix.test.ts`'s large-corpus cases at 72 starts against 1,188 (93.9% fewer); the follow and
copy suites at 502 and 516 starts per case against 730 and 611 (31.2% and 15.5% fewer). Verification passed at
`d44974c2`: the forced merge gate (23 checks) and hosted CI run 48196179806, then CI on PR #1487 at `d68c3c4c`. Review:
the author check was clean at both heads it read; the independent criteria verification (headless Codex) ran its two
allowed passes, and the approved fixes from both landed in `a9ea33db` through `d44974c2`; a hosted Codex complete pass
on PR #1487 at `d68c3c4c` was clean. Windows and macOS runs of each phase's changed tests (48138611661, 48164001048,
48185561060) attribute no failure to this work: the Windows timeouts also occur at the merge base on a local Windows
machine, and two `markdown-file-lint` cases that fail only on hosted macOS pass on native macOS at `d44974c2`.

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

[none]

### Additional Context

- Run evidence is in `~/dev/agents/arc-framework/runs/git-read-reuse/`. `counter/` holds the counter § 5 defines:
  `count-v7.mjs`, `spawn-hook.mjs`, `grr-plugin.mjs`, `grr-runtime.mjs`, `run.sh` and
  `grr-vitest.config.template.mts` (rendered per checkout), with earlier runs under `runs/` and `summaries-v7/`.
  Task 1.1's baselines are taken with it at the work branch's base (`main` `a6cb1bec`), not at `00c64171`.
- Owner direction for this unit's planning (2026-12-07, held through generate-tasks): direction and scope changes went
  past `project-manager.ARC` first, its view carried as one line in each ask, and every finding-disposition set went
  to the Owner as a structured ask. A scope change during execution still goes to the PM.
- `arc check increment` reports `lint:md:selection` red when a projected inbound list is in its selection: `arc route`
  writes entries without the blank lines markdownlint requires (captured as `7dba4ddf`, `e0ea651b`, `0f164190`). It is
  not this unit's failure.

---
