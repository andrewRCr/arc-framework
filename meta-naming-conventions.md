# Metadata: Naming Conventions

| **State**     | **Owner** | **Branch**                    | **Class** | **Priority** |
| ------------- | --------- | ----------------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `refactor/naming-conventions` | `Heavy`   | `P1`         |

- **Cohort:** `doc-conventions`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-naming-conventions.md`
- **Task List:** `tasks-naming-conventions.md`

- **Current Workflow:** `integrate-work-unit`
- **Last Completed:** Provisional stub captured from Worktree Foundation planning (2026-05-24): the
  `TYPE.QUALIFIER` convention + scope ladder, inbox collapse, and the `STATUS` / `MEMORY` / `NOTES`
  renames.
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Resume publication at the idempotent push, then resolve or open the change request.

- **State at Handoff:** `61a1273fb7e2d39cc1d1a63c290f0c57cedcc304`
- **Commit at Handoff:** `4679129d4f9711ed35e335ce403f4c041a67d152`

## Release Notes Entry

ARC's commands, files and documentation now call a spec-worthy piece of work a design unit, and say work item where a
design unit or an Errand is meant. Paired files follow one `{TYPE}.{QUALIFIER}` naming rule, so the two inboxes are
renamed to match it.

### Changed

- CLI help, output and refusals read "design unit" or "work item" in place of "work unit". Names that stored records
  carry or that code parses keep their spelling, such as the `prepare-work-unit` workflow value and the `--work-unit`
  flag.
- The `*-work-unit.md` workflows and method are now `*-design-unit.md`, and the `work-unit-lifecycle/` folder is now
  `design-unit-lifecycle/`. `reference/briefs/` is now `reference/agent-briefs/`, and the `test-first` method is now
  `test-sequencing`.
- The personal inbox is laid as `INBOX.USER.md` and the project inbox as `INBOX.PROJECT.md`. The first command after
  updating rebuilds each checkout's laid files. An old inbox file that holds an unsaved edit is kept and reported, so
  the edit can be copied into the new file.
- `strategy-file-classification.md` states the `{TYPE}.{QUALIFIER}` rule for paired files.

### Removed

- The `arc wu` command group. `arc design-unit reconcile` takes `arc wu reconcile`'s options and behavior.

### Fixed

- `arc edit` in a checkout with no projection names a route that works, the primary checkout or another checkout
  holding the file's projection, instead of suggesting materializing finished work.

### Breaking Changes

- Scripts that run `arc wu reconcile` call `arc design-unit reconcile`; there is no alias.
- Scripts and tools that open `USER-INBOX.md`, `ATOMIC-INBOX.md`, or a renamed workflow, method or brief by path use
  the new names.

## Completion Notes

**Delivered.** The decided vocabulary is applied across ARC's visible surfaces in one behavior-preserving sweep: CLI
help, output and refusals; the `arc wu` group, now `arc design-unit`; the 14 shipped `*-work-unit.md` files in each copy
and their lifecycle folder, `reference/briefs/` and the `test-first` method, with the install recipe and this
repository's manifest; and shipped prose in both copies. The inboxes are laid as `INBOX.USER.md` and
`INBOX.PROJECT.md`: the projection index format moves from 3 to 4, so each checkout's first command rebuilds it, and an
old inbox file holding an unsaved edit is withheld rather than removed. `strategy-file-classification.md` states the
`{TYPE}.{QUALIFIER}` rule, ADR-044 records it (Accepted 2026-12-10), ADR-021 carries its amendment, and ADR-022 its
correction and the amendment declining `MEMORY.USER`. About 12,300 changed lines across 818 files.

**Deviations.** Code identifiers, module paths, stored and machine-read names, and comments in the CLI's source keep
the old words; the planned design unit `internal-naming` owns their rename. Stored records were not rewritten: the
Owner rejected that on 2026-12-02 in favor of one re-runnable landing step after the merge (notes § Landing step),
which writes two inbox lines and gives each record's owner the inventory of renamed references it holds. Review status
refused to route a review over `main`'s overlapping movement, so `main` was merged before review (`cdcf9b024e`); #1501's
guard change conflicted in `restate-candidates.ts` and kept `main`'s condition with the new wording. Verification
deferred two findings to personal inbox entries: stale manifest hashes outside this change (`0bba96d7`) and the claim
remedy's materialize command (`a8b0f01c`). Review later fixed the two moved brief entries the first one named.

**Evidence.** Verification at `209215215e`: all 8 criteria met; the forced merge gate passed 24 checks, and hosted CI
run 48644235871 passed on its second attempt after three 30 s E2E time-limit failures; the leftover-term check reported
nothing outside its allow-list (857 allowed in 20 senses); platform runs 48556066078 and 48610787740 attributed no
failure to the unit; and the independent criteria pass, 1 of 2, found 1 major and 6 minor (4 fixed, 2 deferred, 1
rejected). Pre-publication review ran on a delegated Codex reviewer: one complete whole-target pass at `cdcf9b024e`
found two minor defects, both fixed in `5bef695ec2`. The Owner selected `covered` for that fix, and the standard lane
settled.

## Session Context

### Uncommitted Work

- Nothing to commit. `packages/arc-framework/.scratch/` is untracked on purpose (notes § Deferred review, Operating
  notes for the range) and never staged.

### Remaining Work Before Returning to Task List

[none]

### Blockers

[none]

### Additional Context

- The deferred range resumes at Task 3.1. Tasks 1.1–2.3 are done but stay open until the range's approval, so the
  cursor still reads 1.1.a; start from notes § Deferred review, not the cursor.
- Phases 1 and 2 were reported to the Owner with their judgment calls on 2026-12-09. The answer, 2026-12-10 at 7:22 am
  CT ("yes, agreed - then handoff"), approved pushing the branch at `4679129d4f`, its platform run and this handoff. It
  did not approve the range's closes or any later push.
- CI run `48556066078` was still running at handoff. Read its result before dispatching another run on the branch.
- The range's report also owes one item no outcome holds: 2.2's four behavior tests were written together before the
  code, because the format raise and the rename land as one edit.

---
