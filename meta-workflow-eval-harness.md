# Metadata: workflow-eval-harness

| **State**     | **Owner** | **Branch**                   | **Class** | **Priority** |
| ------------- | --------- | ---------------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `feat/workflow-eval-harness` | `Heavy`   | `P2`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-workflow-eval-harness.md`
- **Task List:** `tasks-workflow-eval-harness.md`

- **Current Workflow:** `integrate-work-unit`
- **Last Completed:** Planned stub created from the release-gates behavioral-evaluation capture.
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Check the reviews against the base again, then push the published head and open or resume its
  change request.

- **State at Handoff:** `4fe4c5ce63120b4b73b1f633f4eba58cd78fd433`
- **Commit at Handoff:** `74a6dc28ca56d37767edc65d5f633bb6552bbf4e`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

[none]

### Additional Context

- Approving the task list approved no activation, commit or trial. Each needs its own yes from the Owner, and every
  trial approval given so far is used up (D6.6).
- A token made for trials (D3.5) exists on this machine, in a private file outside the repository, and stays until the
  unit's trials end. Never print it, and never put it in a shell profile or a settings file: it outranks the saved
  sign-in, so set there it would switch every session on the machine. Check a file for it by counting matches only.
- The first trials' scripts, prepared repositories, answer keys and coverage map are not in the repository. They are in
  the runs folder kept for this unit outside it, and the build starts from them.
- `zz-lint-probe.md`, beside the spec, is a stray old copy of the retired draft. It is no input to the build. The Owner
  approved deleting it, and no command does that yet (capture `500576ea`).

## Completion Notes

**Delivered.** A harness in `evals/` that runs a job with a real model inside a sandbox, under any commit of ARC, and
scores what happened. With it come eight jobs that each test a part of ARC, the jobs that test loaded text, six review
cases with audited answer keys, and five counts from session and review records. The first results are published with
the tables behind every figure. ADR-056 and ADR-057 record how ARC is evaluated and how loaded text is judged, and three
passages of `strategy-procedure-evolution.md` and an entry in `TECHNICAL-OVERVIEW.md` follow them. Nothing in `evals/`
ships, no `arc` command depends on it, and no text of ARC changed because of a result. The change is about 23,300 lines
in 218 files.

**Deviations.** Amendment A1 replaced the first success criterion, which asked for a part of ARC to be changed or cut
because of a result. A job on a small practice project can show that a part is broken, but not that it can go, so a
result may now call for a fix and never for a cut. The same amendment moved four runs to `workflow-eval-coverage`, which
needs cases from finished work for them: the review of three code changes, the spec from a draft, the task list from a
spec, and the two wrong first versions. Their jobs are built, and the last three were rehearsed. The design
conversation's one full run never reached the part it tests, so its rule was set aside and that job waits for a real
case too. The plan reviewer's brief did no better on the scores than a one-line request and left out faults worth
having. It stays as it is, and a brief that reports more is to be tried in the same later unit.

**Evidence.** Verification at `11e60adfb8`, with `main` merged in through `166bc2e746`: of 21 criteria, 20 are met and
one is superseded by A1. Eight are met with a named difference. The harness's 466 tests pass at that commit. They are
outside the declared checks. Every figure in the account was also worked out by separate code. The harness runs on
Linux only, and nothing was run on Windows or macOS.

**Review.** It ended on an accepted stop after two complete code reviews. The first found 25 serious problems and the
second five. They were fixed or settled, and fresh readers checked the fixes, except for two lines of wording. So no
complete review has come back clean, and the criteria marks are the author's own for the last commit. Known limits
stay: the harness trusts the files it wrote, so it refuses one it can't read and doesn't notice one that was removed
or edited. Numbers written in words in the account aren't checked against its tables.

---
