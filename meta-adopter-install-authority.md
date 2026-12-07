# Metadata: adopter-install-authority

| **State**     | **Owner** | **Branch**                       | **Class** | **Priority** |
| ------------- | --------- | -------------------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `plan/adopter-install-authority` | `Heavy`   | `P1`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `spec-adopter-install-authority.md`
- **Task List:** `tasks-adopter-install-authority.md`
- **Review Rubric:** [none]

- **Current Workflow:** `integrate-work-unit`
- **Blockers:** [none]

- **Next Action:** Resume publication at the idempotent push, then resolve or open the change request.

- **State at Handoff:** `f1a7f88255443f2e2a72627052532bd5e1c9beb7`
- **Commit at Handoff:** `e5a2bf37f1d3b2cebdbad949df7d07ba0322deec`

- **PR URL:** [none]
- **Completed:** [none]

## Release Notes Entry

Every file the framework ships now installs by one declared rule, and a fresh install no longer carries links to files
it does not install. When an update gives ARC more ownership of a file a project has edited, the file keeps its current
handling instead of being overwritten.

### Changed

- `strategy-team-coordination.md` and `strategy-planning-module.md` install in every configuration, and
  `STRATEGY-INDEX.md` scopes them by their firing conditions instead of mode markers. Changing `pm.mode` now adds or
  removes only the external-integration setup step, and `team.mode` no longer changes which files install.
- Every ARC skill source installs under `.arc/system/.internal/skills/` in every configuration, and the harness copies
  are generated from the package's skill sources.
- When a release gives ARC more ownership of an installed file, `arc update` and `arc init --reconfigure` take it over
  only if it still matches what was last installed. An edited copy keeps its current class and is reported with the
  reason it was held; a later update takes it over once the copy matches. A file standing where such a file's parent
  folder belongs stops the update with its path.
- `verify-integrity.sh` expects every strategy `STRATEGY-INDEX.md` indexes, whatever the install mode.
- The installed manifest no longer records a `layer` field; existing manifests still validate.

### Fixed

- Eleven files the package shipped without installing now install: the `park-work-unit`, `promote-work-unit` and
  `reopen-work-unit` workflows, `setup-release-wrapper.md`, the overridable `branch-format` method,
  `template-workflow.md`, `template-cohort.md`, the templates README, and the `arc-errand`, `arc-housekeep` and
  `arc-inbox` skill sources.
- A fresh install in each `pm.mode` makes its first commit through the installed hooks: links from always-installed
  content to the two mode-specific strategies, and the relative links in the `arc-task-audit`, `arc-design-audit` and
  `arc-amend-design` skill copies, no longer break.

## Completion Notes

Delivered one claims table as the package's install authority. `init-recipe.json` now holds literal and glob claims,
each with a class and an optional condition; one schema parses it, and `arc init`, `arc update`,
`arc init --reconfigure`, `arc join`, skill generation and removal, and the Markdown authority read its resolved set.
`include_files`, the class, skill and executable-hook lists, `validateRecipe`, the bash condition logic in
`verify-integrity.sh` and the manifest's `layer` field are gone. The eleven unclaimed installable files now install,
`branch-format` as Configurable. The team-coordination and planning-module strategies install everywhere, leaving the
external-integration setup step as the one conditional claim; skill sources name their targets by `.arc/` path; and
`run-shellcheck.sh` moved to the package's `scripts/`. The new commit-gate check `lint:arc:install` audits the tracked
package from the Git index for coverage (unclaimed, ambiguous or unmatched claims, and method frontmatter that
contradicts its class) and for closure in each derived `pm.mode` configuration, printing each refusal's remedy. When a
claim raises ARC's ownership of an installed file, update and reconfigure take it over only while its copy still hashes
to the recorded `pristine_hash`, and hold and report an edited one. Self-hosting gained a `render:framework` writer for
a new Framework source's `.arc/` copy, and the alignment and drift tests print their repairs.

Two amendments landed. A1 changed how the takeover guard tests a copy's absence: on Windows a path below a file reads as
`ENOENT`, so absence checks the folders above, and a file standing where a raised copy's parent belongs refuses the
update with its path (criterion 13). A2 made the alignment test name an absent copy's remedy (Task 6.R). Criterion 4's
timing half was superseded at verification by two checks, both met: no integration-tier slowdown beyond run-to-run
noise (1,320–1,466 s at the head against 1,437 s at the base, on one runner), and the 23 touched integration files
summing to 74–77 s against 83 s.

All 15 criteria were met at `1b3bfdca3d`. The forced merge gate passed there (21 checks), CI run `47896919657` passed
at that head, and the Windows and macOS pair run `47908257802` passed on its second attempt, after one store case hit its
30 s limit on Windows. Fresh installs for each `pm.mode` passed `validate-links.sh` and committed through the hooks,
and the dry-run pack held the 162 tracked `arc/` files. Verification's independent review, one pass of a cap of two,
reported 18 findings: three fixed in `1b3bfdca3d` and fifteen rejected; the author check's fixes landed in
`51ca3cadbb`. In integration, the required standard lane closed on Codex's hosted complete pass over #1466 at
`e5a2bf37f1`, which found no issues; no frontline source is configured. Errands `95e9811f` (the `arc join` skill
cleanup) and `e11055d8` (Windows Markdown fixture size) carry the follow-ups.

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

[none]

### Additional Context

- **Beside `cutover-tracked-state-removal`, no hold:** whichever lands second re-derives. Shared files include
  `init-recipe.json`, `manifest.json`, `lib/template/files.ts`, `commands/init.ts`, `commands/update.ts`,
  `lib/setup.ts`, `init.test.ts`, `arc-config.yml`, `strategy-file-classification.md`,
  `strategy-work-organization.md`, `DEV-RULES.PROJECT.md` and `production-schema-ids.ts`; keep the claims table's
  derivation re-runnable over a changed recipe.
- **Meta Branch cell:** it still reads `plan/adopter-install-authority`; the stored branch link is
  `feat/adopter-install-authority`. This branch's build activated it without `016baac994` (on `main`, "keep the meta's
  Branch cell on the work branch"), so no capture; session-init does not read the cell.

---
