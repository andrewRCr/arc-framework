# Metadata: Naming Conventions

| **State** | **Owner** | **Branch** | **Class** | **Priority** |
| --------- | --------- | ---------- | --------- | ------------ |
| `Shipped` | `andrew`  | [none]     | `Heavy`   | `P1`         |

- **Cohort:** `doc-conventions`
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-naming-conventions.md`
- **Task List:** `tasks-naming-conventions.md`

- **Current Workflow:** [none]
- **Last Completed:** Provisional stub captured from Worktree Foundation planning (2026-05-24): the
  `TYPE.QUALIFIER` convention + scope ladder, inbox collapse, and the `STATUS` / `MEMORY` / `NOTES`
  renames.
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** [none]

- **PR URL:** <https://github.com/andrewRCr/arc-framework/pull/1511>
- **Completed:** 2026-12-11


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
- `arc update` keeps a customized `AGENT-BRIEF.PROJECT.md`, `classify-work-unit.md` or `test-first.md` at its old path
  for review and installs the default at the new path. Carry the content into the new file, then delete the old one.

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
rejected). Review on PR #1511 ran two complete whole-target passes and found no critical or major defect. The first,
a delegated Codex reviewer at `cdcf9b024e`, found two minor defects, both fixed in `5bef695ec2`; the Owner selected
`covered` for that fix. The integration checkpoint does not count that delegated source toward the hosted-first
reservation (`review-source-authority`'s inbound `2b342927`), so a hosted Codex pass ran at `d48c250f89`, after `main`
was merged again through `092150db0f` (new-head check 12 passed, leftover-term check clean). Its one minor finding, a
migration for the moved configurable files, was rejected as the spec's recorded hand step, which the Release Notes now
name.

---
