# Notes: adopter-install-authority

## Contents

- [Research grounding](#research-grounding)
- [Check-doc fit](#check-doc-fit)
- [Neighboring flaws and their homes](#neighboring-flaws-and-their-homes)
- [Coordination with other work units](#coordination-with-other-work-units)
- [Implementation reminders](#implementation-reminders)
- [Activation dispositions](#activation-dispositions)
- [Execution dispositions](#execution-dispositions)
- [A1: a raised copy below a file on Windows](#a1-a-raised-copy-below-a-file-on-windows)

---

## Research grounding

Medium research, 2026-10-23: three parallel facets, unverified synthesis. Load-bearing claims are primary-sourced; the
rest are context only.

- **Inventory authority (primary-sourced).** Debian claims files per binary package in `debian/<pkg>.install` (globs
  allowed), lists deliberately uninstalled files in `debian/not-installed`, and `dh_missing --fail-missing` (the default
  from debhelper compat 13) fails the build on any staged file no package claims. `check-manifest` exists because
  hand-written `MANIFEST.in` lists drift; npm `files` and Cargo `include`/`exclude` derive broadly, with
  `npm pack --dry-run` and `cargo package --list` as previews. The dominant idiom is broad candidates, claims, and a
  fail-closed audit for unclaimed files.
- **File class (primary-sourced).** dpkg conffiles and rpm `%config` / `%config(noreplace)` carry the class on the claim,
  set at author time; no ecosystem keeps a class list apart from the install rule. Neither merges content.
- **Removals (primary-sourced).** dpkg keeps a dropped conffile until a maintainer script removes it
  (`dpkg-maintscript-helper rm_conffile`); ARC already keeps an orphaned Configurable file for review and leaves
  Scaffolded files alone (`applyChangePlan`).
- **Update tools (primary-sourced).** Copier and cruft rebuild the merge base from the pinned old version and stored
  answers; projen deletes stale generated files through a manifest, as ARC does for Framework files; Copier and cruft
  refuse a dirty tree, and `ng update` refuses one unless given `--allow-dirty`.
- **Installed-result checks (engineering, not idiom).** Template projects test real generated output across a few
  configurations (cookiecutter-django's documented split); no template tool checks dangling references between
  generated files.
- **Secondary only, not relied on:** rpmbuild's unpackaged-files check, `.dpkg-dist` behavior, and whether Copier deletes
  upstream-removed or condition-flipped files.

## Check-doc fit

- **Procedure evolution, Principles 1 and 4:** one source the CLI computes from.
- **Knowledge evolution, Principle 4:** class in a central table rather than a per-file field; Principle 2: relevance
  of the two newly unconditional strategies sits in their `STRATEGY-INDEX` firing conditions, so `knowledge-architecture`
  has no presence-marker scheme to undo; Principle 7: diagnostics carry the remedy.
- **Storage evolution, Principle 7:** team mode configures conventions, not installed content.
- **PM composition, Interim Boundaries:** installing the planning-module strategy changes document availability only;
  conditions stay generic predicates over install answers, so a `pm.mode` change under `external-pm-composition`
  changes data, not mechanism.
- **`composable-workflows`:** install-time `arc:if` remains the binding time for variation that depends only on
  configuration.

## Neighboring flaws and their homes

Routing test (2026-10-23): an item CineXplorer's install or ordinary use would hit before its receiver can land stays
here or ships as a bounded interim; otherwise it routes.

| Flaw                                                                         | Home                                                                                                       |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Configurable merge baseline is machine-local (`pristine.json` is gitignored) | Interim landed (baseline recovery, `manifest.baseline-missing`); redesign in `framework-core-from-package` |
| `arc update` had no dirty-tree guard                                         | Landed for plan writes and the manifest `git status` reports; edits hidden by index flags: separate work   |
| Inline config migrations in `update.ts`                                      | `config-migration-registry` (P1)                                                                           |
| `arc init` and `arc update` additions wrote over existing files              | Landed: occupied-path refusals in init, update, and reconfigure                                            |
| Deliberate takeover of a file the project edited                             | `config-migration-registry` (install migration)                                                            |
| Self-hosting manifest and pristine freshness                                 | `self-hosting-manifest-freshness`                                                                          |
| `prepack` so `npm publish` cannot ship a stale `dist/`                       | CineXplorer migration prep list (prerelease item)                                                          |
| Managed `.gitignore` entry-list consolidation                                | `framework-core-from-package`                                                                              |

The reclassification guard stays in this unit because `composable-workflows` can make methods fixed after CineXplorer's
migration and before `framework-core-from-package`, which waits on the cutover, lands.

## Coordination with other work units

Pre-routed as `USER-INBOX § Work Unit` captures on 2026-10-23; each target's next drain re-gates its entry.

- **`package-project-development-sync`:** `render:framework` writes a pending Framework Markdown copy, while other
  classes keep a hand-placed copy; its projection core becomes the general remedy for a new file of any class.
- **`cutover-flip`** (landed): removed the projected-root install entries outright rather than relocating them within
  `arc/`, and left the recipe's structure for this unit's rebuild.
- **`cutover-tracked-state-removal`:** removes further `init-recipe.json` and manifest entries (the merge-gate files and
  `confirm-live-change-pair.sh`), so the two units edit the same recipe and manifest; the PM sets their order from both
  task lists.
- **`config-migration-registry`:** a deliberate takeover of an edited file is a second install-migration case beside
  `bootstrapRetiredChecks`.
- **`composable-workflows` and `customization-arch-realign`:** the claims table stays the only install-class authority;
  a fixed method lands with its own Framework claim and without its override contract, which also needs the method
  frontmatter schema (`parseMethodFrontmatter`) to stop requiring `override-active`, as do `verify-integrity.sh`'s
  method check, which requires the key (pinned in `verify-integrity.test.ts`), `reconfigure.e2e.test.ts`, which
  asserts that every installed method other than the README is Configurable, and the pre-commit hook's package
  neutrality check (`validate-package-neutrality.ts`), which requires each package method's `.override` section.

## Implementation reminders

- Re-derive the unclaimed files and the claim set against the tree when building starts. The spec's counts were
  re-taken against `main` after the cutover landed (2026-11-30), but sibling units still add and remove recipe
  entries.
- A file found under `arc/` after the cutover that must not install is a reason to move it out, not to add a
  not-installed ledger; a real case of one reopens that alternative.
- Probe scripts from the planning reviews (closure timing, hook-versus-parser link cases, the no-pristine-store merge)
  lived in a session scratchpad and are not retained; rebuild them from the spec's Testing cases.

## Activation dispositions

Owner's pass at activation, 2026-12-02: each entry naming this unit folds into it, covered by its own change.

| Entry      | Source list                         | Version               | Outcome | Covered by                                                                                                                                                                                                                                      |
| ---------- | ----------------------------------- | --------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `50abd0c3` | inbound (adopter-install-authority) | `v1:da69e6d433897566` | fold    | D2, Task 2.4.a: the six unclaimed targets are claimed and `strategy-team-coordination.md` installs unconditionally; if `park-work-unit.md` leaves the package while installed text still links it, the closure check (Phase 4) refuses the link |
| `e26cdc32` | inbound (adopter-install-authority) | `v1:d182078a01dc03e8` | fold    | § 3.3, Task 3.2: the planning-module guide separates what `pm.mode: arc-in-git` adds from what every install creates                                                                                                                            |
| `277c8de7` | personal (andrew) § Work Unit       | `v1:8c3ddf059c382955` | fold    | D2, Task 2.4.a: `park-work-unit.md`, `promote-work-unit.md` and `reopen-work-unit.md` are among the eleven files claimed; the coverage check (Task 4.1) refuses the next unclaimed file                                                         |

## Execution dispositions

Inbound `68a0714a` (`v1:3bd7124332f80bf7`), admitted by the Owner at the 2026-12-02 drain and confirmed 2026-12-03,
carried two concerns, split by concern identity.

| Part                                                                                         | Outcome                                           | Covered by or reason                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sixteen installed pages link to eight files the install leaves out, failing the first commit | fold (own-work coverage)                          | § 2.5 claims all eight, with both strategies unconditional; § 3.1's closure rule and the Phase 4 check refuse such a link; Success Criterion 3. Reproduced on this branch: 21 staged-link refusals on a fresh default install. Task 3.5 gains the staged link check. |
| `AGENT-BRIEF.CONTRIBUTOR.md` links to an ignored `user/README.md`                            | hold `cutover-tracked-state-removal` (`bcc95649`) | Not reproduced on a fresh install, which ignores only `.arc/user/*/`; likely an ignore rule a hand-migrated project already carries, which § 2.7 of that unit's design governs                                                                                       |

## A1: a raised copy below a file on Windows

Before A1, the spec's § 2.3 ¶3 read: "a copy whose read reports `ENOENT`, a dangling link included, is missing. Any
other failure — … or a raised file's copy it cannot read, whether its access forbids it, a directory stands at its
path, or a file stands where a directory above it belongs — stops the command". The second half assumed that reading
a path below a file fails with `ENOTDIR`, as it does on Linux and macOS; Windows reports `ENOENT`, so there the two
halves disagreed. The refusal is the outcome the design needs: a copy taken as missing would be held on a false
condition, and the plan would write the new version over that path.

The case surfaced when Task 5.3's builder stopped on its Windows run. The folder check was chosen at that stop and
landed with the task in `65debbece9`, before this amendment, so A1 records no corrective work; Success Criterion 13
makes the Windows refusal a verification item. Agreed at the 2026-12-07 approval.
