# Spec (`detailed` · `RFC`): adopter-install-authority

- **Origin:** [internal] — a corpus review found shipped ARC files absent from the installation recipe with no failing
  check; a fresh-install rehearsal (CineXplorer, run `2026-10-23T083226`) then failed its first commit on 28 links to 10
  files the package ships but never installs.

- **Purpose:** One data table gives every file under the package's `arc/` tree exactly one install claim — a class and
  an optional condition — and a commit-gate check proves the installed result is closed under its own links for every
  supported configuration. A claim that gives ARC more ownership of a file it already installed never takes over a copy
  the project had edited when the command read it.

---

## Introduction / Context

### The install set today

`arc init` installs a project's `.arc/` from the package's `arc/` tree. `arc update` re-resolves the set, diffs it
against the tracked manifest (`.arc/system/.internal/manifest.json`), and applies the difference;
`arc init --reconfigure`, called `arc reconfigure` below, does the same after an install answer changes. Each installed
file has one of three classes (`strategy-file-classification.md`): **Framework** files are overwritten on update;
**Configurable** files are three-way merged against the baseline the last install wrote to the gitignored pristine
store (`pristine.json`); **Scaffolded** files are written once and then belong to the project.

What installs, and as what, comes from hand-kept lists:

- `include_files` and `conditions` in `packages/arc-framework/init-recipe.json` — a base list of 147 template paths and
  three conditional arms keyed `pm.mode == external`, `pm.mode == arc-in-git`, and `team.mode == true` — resolved by
  `resolveFileList` (`lib/classification.ts`) for `arc init`, `arc update`, `arc reconfigure`, and this repository's
  self-hosting Markdown authority (`loadMarkdownAuthorityContext`, `lib/markdown/authority.ts`);
- `SCAFFOLDED_FILES` and `CONFIGURABLE_FILES` (`lib/classification.ts`), read by `classifyFile`, which defaults every
  other path to Framework;
- `CANONICAL_SKILLS` (`lib/skills/resolution.ts`), the skills `generateSkills` copies into each harness's skill
  directory;
- `strategy_expected` in `verify-integrity.sh`, which re-implements the team-mode and arc-in-git arms in bash for
  projects without a manifest;
- `EXECUTABLE_GITHOOKS` (`lib/install-permissions.ts`), the hooks that install executable.

Three more copies repeat parts of them by hand: the counts and lists in `strategy-package-project-sync.md` § File
Inventory, pinned by assertions in `framework-sync.test.ts`; the skills README's "Default skill set"; and the
`format:tables` check's `inputs` in this repository's `.arc/system/arc-checks.yml`, which name each non-Framework
Markdown copy one by one.

### What is wrong

- **Twelve package files carry no disposition:** the `park-work-unit`, `promote-work-unit`, and `reopen-work-unit`
  workflows, `setup-release-wrapper.md`, the `branch-format` method, `template-workflow.md`, `template-cohort.md`, the
  templates README, the `arc-errand`, `arc-housekeep`, and `arc-inbox` skill sources, and `run-shellcheck.sh`. All
  twelve are byte-identical to their `.arc/` copies, so this repository's own checks pass. Eleven are installable
  content; `run-shellcheck.sh` is a build script the package's `lint:sh` runs.
- **Membership and class drift separately.** The unclaimed method `branch-format` declares `override-active` in its
  frontmatter, so projects may override it. Added to `include_files` alone, `classifyFile` would install it as
  Framework, and the next update would overwrite a project's populated override; claiming a method takes an entry in
  both `include_files` and `CONFIGURABLE_FILES`.
- **Skills are incoherent.** The installed copies under `.arc/system/.internal/skills/` cover 11 of 14 skills, nothing
  in `src/` reads them, and their README calls that directory the source of truth. `generateSkills` writes each
  `SKILL.md` unchanged into `<harness>/skills/<name>/`, so seven relative reference definitions in `arc-task-audit`,
  `arc-design-audit`, and `arc-amend-design`, written to resolve from `.arc/system/.internal/skills/<name>/`, point at
  nothing in every harness copy.
- **Conditional files are linked from content that always installs.** `strategy-team-coordination.md` (team mode only)
  is linked from `strategy-concurrent-work`, `strategy-work-organization`, `session-init`, and `session-handoff`, and
  from both other conditional files; `strategy-planning-module.md` (arc-in-git only) from `strategy-work-planning` and
  `strategy-work-organization`. Each link breaks in the configurations that omit its target. The third conditional file,
  `03_configure-external-integration.md`, is already closed: its only link and reference definition sit inside the
  matching `<!-- arc:if pm.mode == external -->` block in `02_define-project.template.md`. The rehearsal's first commit
  failed on 28 such links to 10 files.
- **A reclassification can discard project content.** `buildChangePlan` (`lib/manifest/plan.ts`) reports a class change
  and then routes the file by its new class. Under Framework, `applyChangePlan` (`lib/manifest/apply.ts`) overwrites it,
  discarding a Scaffolded file's content or a Configurable file's override. Under Configurable, a formerly Scaffolded
  file has no stored baseline, since Scaffolded content never enters the pristine store. Baseline recovery
  (`resolveMissingBaselines`, `lib/manifest/baseline.ts`) rebuilds one only when the copy or the new render still
  hashes to the recorded `pristine_hash`, so an edited file stops the update with `manifest.baseline-missing`, whose
  remedy — copying the pristine store from another checkout — cannot apply. Under `--keep-local-without-baseline`, its
  first merge keeps the project's content (`mergeFileContents` returns the current side when base and update match),
  records the file as Configurable, and every later update merges upstream changes into a file the project owns. Only a
  comment above `SCAFFOLDED_FILES` warns against it.
- **Nothing verifies an installed result.** `init.test.ts` runs real installs — the default configuration with one test
  per named file, all six `pm.mode` × `team.mode` combinations asserting only that retired files stay out, three
  arc-in-git installs, and one manifest-against-disk check — but none compares an installed tree with what should
  install, and none audits its links. Every check that would notice drift runs against this repository's own `.arc/`,
  where all files exist.

### When it is needed

Needed by the first migration of an adopting project, CineXplorer, onto a prerelease. That migration waits on this
change, which builds on the landed storage cutover (§ 1.3).

### Practice elsewhere

Debian claims files per binary package in `debian/<pkg>.install`, globs allowed, and `dh_missing --fail-missing` (the
default from debhelper compat 13) fails a build on any staged file no package claims. dpkg conffiles and rpm `%config`
carry a file's class on its claim, set at author time. `check-manifest` exists because hand-written `MANIFEST.in` lists
drift. The common shape is broad candidates, claims, and a fail-closed audit of unclaimed files. Template projects built
on Copier or cookiecutter commonly test real generated output across a few configurations, as cookiecutter-django
documents, and no template tool checks dangling references between generated files, so the closure check here is
engineering rather than an established standard.

## Goals

1. **One authority.** Every file under the package's `arc/` tree has exactly one effective install claim — a class and
   an optional condition — in one data table that every consumer reads.
2. **Closed installs.** In every supported configuration, every link the package's content carries into installed
   Markdown resolves to an installed file and anchor, or to a directory holding an installed file, and every reference
   the parser or the hook reads as one has a definition — apart from reference templates, whose links are written for
   where a project copies them. § 5.1 states the boundary for the project name.
3. **Fail closed at commit, with the fix in the message.** An unclaimed file, a claim matching nothing, an ambiguous
   claim, a class contradicting a file's own override contract, or a broken installed link fails a commit-gate check
   whose output names the remedy. The check reads the tracked package and models the ignore patterns ARC's code writes
   for `.arc/` (§ 4); what npm packs and any other ignore rule lie outside it, and the completion evidence runs a real
   install and pack (Success Criterion 3).
4. **No silent takeover.** A claim giving ARC more ownership of a file it already installed never takes over a copy the
   project had edited when the command read it; Trust and safety names the changes a running command cannot see.
5. **Cost.** The integration tier gets faster; the commit gate gains one check, which `arc check` selects by its
   declared inputs and the gate's default widening, at about one configuration's audit.
6. **Fewer hand lists.** The class lists, the skill list, the executable-hook list, and the bash re-implementation of
   conditions retire; the derived copies that remain are checked.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- **Update behavior otherwise unchanged.** Framework overwrite, the pristine store and its baselines, and the
  Configurable three-way merge stay as they are, except for the one case § 8.3 changes: a reclaimed file verified
  unedited takes the new version outright.
- **No install migrations.** Config-key migrations are not added, and no reclassification takes over a file the project
  had edited when the command read it; a held file is reported with the condition that held it, an update takes it
  over once its copy matches its recorded hash, and otherwise taking it over needs a migration.
- **Existing update and init refusals unchanged.** `arc update` and `arc reconfigure` refuse uncommitted changes
  `git status` reports in the files their change plan writes and in the manifest, a write through a link, an addition
  over a file ARC did not put at its path (`refuseUnsafePlanWrites`, `lib/manifest/preflight.ts`), and a customized
  Configurable file with no merge baseline (`missingBaselineError`, `lib/manifest/baseline.ts`); `arc init` refuses an
  install path already holding other content (`findOccupiedPaths`). This design changes none of them, and they cover a
  raised file's takeover as they cover every write in the plan (§ 8.2).
- **Projected-root entries are not removed here.** The storage cutover removes them (§ 1.3); this design only refuses
  new ones.
- **No self-hosting freshness work** beyond keeping this change's own claims consistent with this repository's manifest.
- **No publishing changes,** such as a `prepack` step.
- **The managed `.gitignore` entry lists stay as they are.**
- **Per-identity files take no claim.** The files setup writes from the package's `templates/user/`
  (`CROSS_WU_INSTANCE_FILES`, `lib/setup.ts`) are not project install content.
- **No not-installed ledger and no resolved-install-set preview command.**
- **No general self-hosting projection command.** Only Framework Markdown gains a writer for a new file's `.arc/` copy
  (§ 7.2).
- **The shell link validator does not run in tests;** projects keep it as their hook.

## Proposed Design

### 1. Boundary, order, and expected contracts

#### 1.1 One work unit, one delivery

One concern — what reaches a project, from one authority, verified — across install-set resolution, classification,
skills, the checks, and the reclassification guard. Skills share the seam: their generation reads the same package tree
and answers the same "what ships" question. No part is independently landable on `main` ahead of the authority, so the
change lands as one delivery and uses ordinary review chunking.

#### 1.2 Order

Implementation starts when the storage cutover lands and designs against the post-cutover tree. Nothing here is built
first in a form the cutover deletes.

#### 1.3 Expected contract: the storage cutover

The storage cutover is a separate change that moves planning state out of tracked files. This design relies on one part
of it: once it lands, no install entry writes into a projected lifecycle root (`PROJECTED_LIFECYCLE_ROOTS` in
`lib/layout/projected-roots.ts`: `.arc/active`, `.arc/backlog`, `.arc/completed`). `backlog/ROADMAP.template.md`,
`backlog/ATOMIC-INBOX.template.md`, and `completed/README.md` leave the arc-in-git arm of `init-recipe.json`,
`SCAFFOLDED_FILES`, `CONFIGURABLE_FILES`, this repository's `manifest.json`, and `verify-integrity.sh`, and leave
`arc/`.

Availability: met. The cutover has landed (`cutover-flip`), and none of the three files remains under `arc/`, in the
recipe, in the class lists, in `verify-integrity.sh`, or in this repository's manifest.

### 2. The claims table

#### 2.1 Shape

`packages/arc-framework/init-recipe.json` keeps its name and location and becomes the claims table: `prompts` as today,
and a list of claims replacing `include_files` and `conditions`. A claim has a target — one literal template path, or
one glob over template paths, relative to `arc/` — a class (`Framework`, `Configurable`, or `Scaffolded`), and an
optional condition (§ 2.4). A directory whose files share one class takes one glob, and its exceptions take literal
claims, so a new file under a claimed directory is claimed the moment it exists. In a glob, `*` matches any run of
characters within one path segment except a leading `.`; every other character is literal, and there is no `**`.

#### 2.2 Schema

One Zod schema registered in the CLI's schema kernel (`lib/kernel/schema/`) parses the table, replacing the hand-written
`validateRecipe` (`lib/template/recipe.ts`) and keeping its prompt rules: unique prompt ids, and `options` on every
`select` and `multiselect` prompt. Every consumer reads the parsed form.

#### 2.3 Resolution

Resolution is a pure function of the parsed table, a listing of the package's `arc/` tree, and an install configuration
(the answers map `buildConfigMap` produces). For each listed file it selects the deciding claim: a literal claim
outranks every glob; otherwise the one glob that matches decides; two or more matching globs with no literal, or two
literal claims, leave the file ambiguous. A file whose deciding claim has a condition that does not hold does not
install. The result lists each installed file's template path, output path (`resolveTemplateOutputPath`), and class. It
also reports, for every listed file, the class of its deciding claim whether or not that claim's condition holds; the
Markdown authority reads that class for package sources outside the install set, where today it falls back to
`classifyFile`. An unclaimed source has no deciding claim, and the authority routes it as Framework, as `classifyFile`
does today; the coverage check refuses it at commit.

Resolution replaces `resolveFileList` and `classifyFile`. `arc init`, `arc update`, `arc reconfigure`, `arc join`,
`buildManifestFiles`, `buildChangePlan`, skill generation and removal (§ 2.8), and the Markdown authority read it.

At runtime the listing is a walk of the installed package's `arc/` directory, which the package publishes (`files` in
its `package.json`) except for what npm leaves out, which its version and any `.npmignore` decide — by default
`.gitignore`, `.npmrc`, symlinks, and names holding `*`, among others. The commit checks do not model that list; Success
Criterion 3 compares the packed `arc/` files with the tracked ones once, at completion. The walk and the read of each
raised file's current copy (§ 8.2) treat only a path that does not exist as absent: a copy whose read reports `ENOENT`,
a dangling link included, is missing, unless a file stands where a folder above it belongs, which Windows also reports
as `ENOENT`: `readRaisedCopies` then examines the folders above the copy under `.arc/` from the top, a missing one
leaving the copy missing and a file refusing (A1). Any other failure — a directory the walk cannot list, an entry it
cannot examine, or a raised file's copy it cannot read, whether its access forbids it, a directory stands at its path,
or a file stands where a directory above it belongs — stops the command before it writes an installed file or the
manifest, naming its path and the error it met: a listing missing part of the tree would plan its installed files as
removals (`buildChangePlan`), and `applyChangePlan` deletes a Framework removal; a copy taken as missing would hold its
file on a false condition, and `applyChangePlan` treats a Configurable copy it cannot read as missing and writes the new
version. A listed file no claim matches does not install; an ambiguous file makes the command refuse with the package
defect named. The coverage check (§ 4) and the closure check (§ 5) read the tracked listing instead — the Git index the
gate supplies (§ 6.1), which is what a commit records — and the coverage check keeps unclaimed files, ambiguous files,
and duplicate claims out of what a clean checkout publishes.

#### 2.4 Conditions

Claim conditions use the `arc:if` predicate grammar — a config key, `==` or `!=`, and a value — through one evaluator
that `renderConditionals` (`lib/template/render.ts`) and resolution share. Today `renderConditionals` parses `==` and
`!=` itself while `evaluateCondition` (`lib/template/recipe.ts`) accepts `==` only; `evaluateCondition`'s parser
retires.

#### 2.5 The initial claim set

- Every file `include_files` and the conditional arms claim today keeps its class: Scaffolded for
  `reference/PROJECT-PRD.template.md` and `reference/TECHNICAL-OVERVIEW.template.md`, Configurable for the files
  `CONFIGURABLE_FILES` lists, Framework otherwise.
- The eleven unclaimed installable files gain claims: `branch-format` Configurable, as is every method but the methods
  README; the other ten Framework.
- `strategy-team-coordination.md` and `strategy-planning-module.md` install in every configuration, and the
  `team.mode == true` arm is removed (Alternatives & Rationale).
- With the cutover's removals (§ 1.3) and the planning-module move, one conditional claim remains:
  `system/workflows/arc/initial-setup/03_configure-external-integration.md` under `pm.mode == external`.
- `run-shellcheck.sh` moves to `packages/arc-framework/scripts/run-shellcheck.sh`, outside `arc/` and outside the
  published `files`. Its `.arc/` copy is deleted, and both `lint:sh` in the package's `package.json` and the `lint:sh`
  check's declared `inputs` in `arc-checks.yml` point at the new path.

#### 2.6 The manifest's `layer` field retires

`layer` derives only from the arc-in-git arm (`fileLayer`), and its only behavioral reader rebuilds that same set inside
`applyChangePlan`. With the arm empty, `layer` leaves `FileEntry` (`lib/types.ts`), the plan types, the `arcInGitFiles`
parameter of `buildChangePlan` and `buildManifestFiles`, the set `applyChangePlan` rebuilds, `fileLayer`,
`validateManifest` (`lib/manifest/store.ts`), and the tests that assert it. `validateManifest` checks only the fields it
knows, so a manifest written before this change still validates, and `readManifest` keeps only the fields `FileEntry`
declares on each entry, so no plan, carried-forward entry, or kept conflict entry built from that manifest carries a
leftover `layer`. This repository's tracked manifest drops its leftover values.

#### 2.7 Install mode derives from path

`isExecutableInstallPath` (`lib/install-permissions.ts`) marks every file under `system/.internal/githooks/` except its
`README.md` executable, beside its existing `.sh` rule, and `EXECUTABLE_GITHOOKS` retires. Without this, a hook added
under a glob claim would install without the executable bit, and Git skips a non-executable hook while printing only a
hint. Every command that installs files applies the rule: `arc init` and `arc update` do today, and `arc reconfigure`,
which adds files from a newer package as well as from a changed answer, gains the same pass
(`applyExecutableInstallPermissions`). In `arc update` and `arc reconfigure` the pass covers the new manifest's entries
except the Scaffolded ones the plan carried forward without writing: the project owns those, and a held file (§ 8) may
be missing from disk. A Scaffolded file the command adds gets its mode like any other.

#### 2.8 Skills

One glob claims every `system/.internal/skills/arc-*/SKILL.md` as Framework with no condition, so every skill source
installs under `.arc/system/.internal/skills/` in every configuration. The `arc-` prefix is the skills README's
namespace for framework skills, and project skills take no prefix; harness copies are overwritten and `arc join`
removes the claimed skills' directories, so the coverage check refuses a claim on a skill source outside that prefix
(§ 4), and an unprefixed skill source stays unclaimed. The skill set is that claimed set, read from the
table without an install configuration. `CANONICAL_SKILLS` retires, and each of its readers reads the claimed skills
instead: `generateSkills` in `arc init`, `arc update`, `arc reconfigure`, and `arc join`, and `removeArcSkills`, which
`arc join` calls to find the ARC-owned harness skill directories it removes. The skills README's opening paragraph says
harness copies generate from the package's skill sources and stops calling the installed directory the source of truth;
its "Default skill set" list stays and is checked (§ 4).

Skill sources carry no relative link target, because harness copies are written unchanged into another directory. They
name `.arc/` paths from the repository root in code spans, as the other skills already do, and the seven relative
reference definitions are rewritten that way; the closure check enforces it (§ 5.3). With that rule, the `tools` answer
never changes what the closure check must cover.

### 3. Conditional files and shipped text

#### 3.1 The closure rule

A link the package's content carries into installed Markdown, apart from reference templates (`template-*`), resolves to
an installed file, or to a directory holding one, in every supported configuration. The closure check (§ 5) gates it;
§ 2.5 makes the current content satisfy it.

#### 3.2 `verify-integrity.sh`

With no conditional strategy left, `verify-integrity.sh` expects every strategy `STRATEGY-INDEX.md` indexes:
`strategy_expected`, its "excluded by install mode" branch, and the manifest read that feeds it are deleted, and no
install-condition logic remains in bash.

#### 3.3 Shipped text

- `STRATEGY-INDEX.md` loses the legend sentence saying marked strategies are present only when their mode is on, and the
  `(arc-in-git)` and `(team mode)` markers on its two entries. The planning-module entry's firing condition gains its
  mode: work under `pm.mode: arc-in-git`, or deciding whether to adopt it. The team-coordination entry's condition
  already scopes it (across developers, in a shared repository).
- The same markers beside links in `strategy-work-planning.md` and `strategy-work-organization.md` go.
- `strategy-configurability-architecture.md`'s reconfigure list says `pm.mode` adds or removes arc-in-git strategies and
  `team.mode` adds or removes team-coordination content in rendered templates. Both lines change to what each mode does
  after this change: `pm.mode` adds or removes the external-integration setup step, and `team.mode` installs the same
  file set in every configuration while setting `team.mode` in `arc-config.yml`, and `user.notes_push` to `prompt` when
  on and to its default when off (`buildConfigKeyOverrides`, `lib/config/index.ts`). `team.mode` also keeps its runtime
  consumers (status views, the stale-worktree sweep, in-flight filtering).
- `strategy-planning-module.md`, which now installs in every configuration, says in its "Layer" paragraph that
  everything it describes installs only under `pm.mode: arc-in-git`, says under "What It Installs" that `USER-INBOX.md`
  belongs to that mode's capture model, and says under "Relationship to Core ARC" that projects without the mode have no
  `USER-INBOX.md`. Those passages separate what the mode adds from what every install creates: `runPostInitSetup`
  (`lib/setup.ts`) seeds `USER-INBOX.md` and `WORKING-MEMORY.md` for a resolved identity in every mode.
- The PRD and technical-overview templates' header comments "(per `classification.ts`)",
  `strategy-file-classification.md`'s pointer to a complete file inventory with layer annotations in a project strategy,
  and `DEV-RULES.PROJECT.md` § Package-Project Sync's file-inventory pointer name the claims table or the self-hosting
  manifest instead.
- `strategy-package-project-sync.md` § File Inventory's hand counts and lists give way to the self-hosting manifest,
  already named there as the reviewable inventory.

### 4. The coverage check

A pure function over the tracked listing of the package's `arc/` tree, the parsed claims table, method frontmatter, and
the skills README. It fails on:

1. a tracked file no claim matches;
2. a file that two or more globs match with no literal claim;
3. two claims with the same target, literal or glob;
4. a claim that matches no file, which also catches a literal path with no source before an install trips on it;
5. a method, other than the methods README, whose frontmatter disagrees with its claim: the `override-active` key is
   present exactly when the method is claimed Configurable. A method carrying the key under another class is the
   destructive disagreement, since `applyChangePlan` would overwrite the project's override; a method claimed
   Configurable without the key fails too, so renaming or replacing the key fails every Configurable method rather than
   leaving this check passing vacuously. The method frontmatter schema (`parseMethodFrontmatter`, run by the pre-commit
   `frontmatter-schema` check) requires the key on every method today, so every method is claimed Configurable; this
   rule admits a Framework method once that schema accepts one without the key. A Configurable file that is not a
   method, such as `arc-config.yml`, has no override contract and is unchecked. Only frontmatter is read, never body
   text;
6. a claim whose output path lies under an ignore pattern ARC's code writes for `.arc/`: `ARC_GITIGNORE_ENTRIES`
   (`lib/template/files.ts`), which the install writes to `.gitignore` — every directory under `.arc/user/` and the
   machine-local `pristine.json` and `worktree-marker.json` under `.arc/system/.internal/`; `projectionExcludePatterns`
   (`lib/store/projection/excludes.ts`), which projection writes to the Git exclude file — the lifecycle roots and
   `.arc/system/.local/`; and the editor-schema directory `.arc/system/.internal/schemas/`, which ARC adds to the Git
   exclude file when it writes editor schemas (`writeEditorDocuments`, `lib/schema-command/editor-documents.ts`). The
   hook refuses a link into an ignored path; `isProjectedPath` accepts only identity names under `.arc/user/`, so it is
   not the test. These patterns are the check's whole model of ignore rules (Trust and safety);
7. a skill claim — any claim matching a `system/.internal/skills/*/SKILL.md` file — that carries a condition, or that
   matches a skill source whose directory lacks the `arc-` prefix (§ 2.8);
8. a skills README "Default skill set" that differs from the claimed skills.

It fails from its first landing, with no warn phase. Each failure carries its remedy (§ 9).

### 5. The closure check

#### 5.1 Configurations

The configurations are derived from the claims table's conditions and the package's `arc:if` predicates: the cross
product, over every config key either one references, of that key's values. A prompt sets the key its `config_key`
names; a `select` prompt's values are its declared `options`, and a `confirm` prompt's are `true` and `false`. A
referenced key that no `select` or `confirm` prompt sets fails the check, including `tools`, which `buildConfigMap` sets
by joining a multi-select prompt's choices, so it has no declared set of values. A claim condition or `arc:if` predicate
whose value is not one of its key's values fails too: an `==` test on it never holds, and a `!=` test always does. After
§ 2.5 only `pm.mode` is referenced, so the configurations are `none`, `arc-in-git`, and `external`. Answers outside the
matrix take fixed values: a fixed `project_name`, and `tools`, which changes nothing under `.arc/`. A free-text answer
such as the project name is substituted as given, so Markdown syntax a project writes into it, such as a link, a code
span, or a line break, is the project's own text, which its own commit checks judge like any other edit; the guarantee
covers the links the package's content carries. The fixed `project_name` is a sample holding `(`, a regular-expression
metacharacter the hook's `grep -E` cannot match literally, and no space. A second sample with a different heading slug
renders each output that carries a token a second time, which tells the anchors the name produces from fixed ones
(§ 5.3). The check proves closure under the first sample and refuses the name-dependent links § 5.3 lists. Beyond
those, a name can combine with the package text around its token and change how the surrounding Markdown parses, and
there closure under the sample does not carry to every name: inside HTML tag syntax, at the start of a line's text,
where a name of digits followed by the package's `.` or `)` opens a list, or in a heading whose anchor another name
could make collide with another heading's. The package's tokens sit in none of these places today. One placed there
later could leave a link broken, or an anchor missing or pointing to another heading, for some names, and the hook might
not report it: it reads links one line at a time and checks no anchors (`validate_target` skips a fragment-only target
and strips the fragment from any other).

The CLI does not read the table's prompts: it accepts answers through its own input schema (`InitCommandInputSchema`,
`commands/init-input.ts`) and maps them to config keys with `buildConfigMap`. A parity test holds the two together. It
enumerates the answers the CLI accepts — every `ProjectManagementModeSchema` value with each `teamMode` value — through
`buildConfigMap`, and requires the table's `select` and `confirm` prompts to name exactly the keys `buildConfigMap` sets
other than `tools`, each prompt offering exactly the values its key takes across those answers. A new key or value
widens the matrix once the table and the CLI both carry it.

#### 5.2 Rendering and audit

For each configuration the check resolves the install set (§ 2.3) from the tracked listing, renders each Markdown output
in memory through the installer's own functions (`renderTokens`, `renderConditionals`, `resolveTemplateOutputPath`) —
never a copy of them — and audits links with `auditLinks` (`src/scripts/audit-links.ts`) over injected in-memory I/O,
which reports a path as a directory when an installed output lies beneath it, as `checkTarget` accepts a directory
target. The audited set is every installed Markdown output except those whose names start with `template-`: reference
templates whose links are written relative to where a project copies them, the outputs the shipped hook
(`validate-links.sh`) and `selectLinkAuditFiles` also skip. A `.template.md` source renders to an output without that
suffix and is audited.

#### 5.3 Rules

`auditLinks` already checks each link, image, and definition target and its anchor over a Markdown parse. The check must
also refuse what the shipped hook refuses, at least for every failure rendering can introduce, and the two disagree. The
hook extracts links from sanitized source text with regular expressions, so it treats a link inside an HTML comment, a
`~~~` fence, an indented code block, a fence nested in a list, or escaped brackets as a link where the parser sees text;
and the parser splits a full reference whose link text carries inline markup across several nodes. The closure check
therefore runs a pass of its own beside `auditLinks`, outside it, so the repository link audit keeps its behavior:

- **Hook-pattern pass.** Over each audited output's source text, sanitized as the hook sanitizes (`validate-links.sh`:
  fenced blocks opened by three backticks at column 0 dropped, single-backtick code spans masked), the pass extracts
  inline links `[text](target)`, definitions `[label]: target`, and full references `[text][label]` with the hook's
  patterns. It refuses a relative target that resolves to no installed file and to no directory that holds one — the
  hook's existence test (`-e`) accepts either — and a full reference whose label has no definition in the file. The
  hook finds a definition by inserting the label unescaped into a case-insensitive extended regular expression
  (`grep -qiE`), so a label holding a regular-expression metacharacter can fail it although its definition exists. The
  pass refuses such a label, and requires every other label to equal its definition's label byte for byte: case folding
  depends on the hook's locale (a Turkish locale does not pair `I` with `i`), while identical text matches in every
  locale. It also refuses a label holding a code span: the hook masks every code span to one placeholder (`sanitize`),
  so two different code-span labels match in the hook while the parser leaves the reference as text.
- **Undefined references.** Each audited output is parsed again with a placeholder definition appended, after a blank
  line, for every label its package source defines and the output does not; a link or image reference that resolves only
  through a placeholder is undefined in the output and refused. Each placeholder must parse back as a definition; one
  that does not shows the output ends inside a block the rendering left open, such as a code fence whose closing line an
  `arc:if` block removed, and that output is refused. This finds the references the hook's line patterns miss, such as
  one whose link text wraps a line, and collapsed and shortcut references, which the parser shows as text once their
  definition is gone.
- **Name-dependent links.** In a package Markdown source, the check refuses a `{{TOKEN}}` placeholder inside a link,
  image, or definition target, and inside a reference label on either side. A link whose fragment, decoded as
  `auditLinks` decodes it, resolves to an anchor its output has under § 5.1's first sample and lacks under the second
  is refused: the name produces that anchor, through a heading or HTML anchor carrying a token. Each refusal names the
  token and its remedy.
- **Same-file anchors.** A target that is only a `#fragment` names a heading in its own file. `auditLinks` and the hook
  both skip it, yet an `arc:if` block can drop the heading it names. The pass checks each such target against that
  output's own heading anchors, taking targets from both the Markdown parse's links, images, and definitions and the
  hook-pattern extraction, since neither alone finds every target. An empty fragment, `#` alone, names no heading and
  passes, as the hook passes it; shipped placeholder definitions use one.
- **Relative target in a skill.** Any relative target in an installed `system/.internal/skills/*/SKILL.md`, whether the
  Markdown parse finds it as a link, image, or definition or the hook-pattern pass extracts it, except a target that is
  only a `#fragment` (§ 2.8). The hook's patterns match one line at a time and miss link text that wraps a line or holds
  brackets, so neither source alone covers every target.

#### 5.4 Cost

Parsing dominates the audit, about 10 ms per Markdown file with mdast and GFM. Three changes to `auditLinks` keep the
matrix near one configuration's cost, and the repository link audit (`lint:arc:links`), which uses the same function,
gains them too:

- `auditLinks` accepts a parse cache keyed by content and shared across calls, so each distinct rendered file parses
  once across the matrix. Only files with `arc:if` blocks render differently by configuration:
  `02_define-project.template.md` alone today.
- One parse per file serves both its links and its heading anchors, where `headingAnchors` parses each link target again
  today.
- A file containing none of `](`, `]:`, or `][` skips the link parse. Every relative link, definition, and full
  reference the hook checks contains one of them, and an autolink needs a URL scheme.

Measured before these changes, one configuration's audit takes about 1.3 s, about 1.7 s as a cold process. From measured
parse costs, the last two changes save roughly a third of that.

### 6. Placement and test changes

#### 6.1 One declared check at the commit gate

The coverage and closure checks run as one declared check of their own in `arc-checks.yml` at the commit gate. It
declares `reads_index: true`, as `lint:md` and `lint:md:underwrap` do, so it runs against the index its gate supplies —
the commit's index at the commit gate, the checked tree's at the push and merge gates — and it reads both the file
listing and every file's content (the claims table, method frontmatter, the skills README, and the Markdown it renders)
from that index, never from the working tree. Node still loads the check's own code from the working tree, so, as
`lint:md:staged` and `lint:md:underwrap` do, it first refuses when the script and its relative source imports differ
from their indexed bytes (`assertIndexedMarkdownCheckerAlignment`, `lib/markdown/checker-alignment.ts`), naming the
files to stage or revert. Its npm launcher and the parser packages it imports load from the working tree, as they do
for the repository's other code checks at the commit gate. Its inputs are the package `arc/` tree, `init-recipe.json`,
and the CLI's source (`packages/arc-framework/src/**`), since the check runs resolution, rendering, layout,
configuration, schema, and audit code from across it; `lint:arc:triggers` declares CLI source the same way. It
therefore also runs on commits that change CLI source, which already run heavier checks. It keeps the gate's default
widening, so `arc check` selects it as it does every widening check (`resolveCheckSelection` and `selectCheckInputs`,
`lib/checks/selection.ts`), and a global input such as the lockfile, which can change the Markdown parser it runs,
selects it too. The integration tier is the wrong home: `test:integration` runs at the merge gate and holds the shared
test slot for minutes. Both are this repository's checks and do not ship; a project's own guard stays its hook over
what it received.

#### 6.2 `init.test.ts`

- The "fresh membership across recipe arms" block iterates the closure check's derived configurations — three today,
  where it runs six — and each install asserts two things: the installed tree, as `listFiles` lists it with its paths
  normalized to POSIX and without per-user directories and the installer's generated state (the manifest, the pristine
  store, and the editor schemas under `system/.internal/schemas/`, which the test fixture does not write), equals the
  resolved set; and each installed Markdown output is byte-identical to the closure check's render of it from the same
  answers the install used. Together these carry the closure result to what `arc init` writes, at the cost of a
  comparison rather than a second audit.
- The default-configuration block's per-file "installs X" tests retire. Its per-user seed test gains the byte-for-byte
  comparison against the internal templates that the arc-in-git block's seed test makes, and the arc-in-git seed test
  retires: `runPostInitSetup` writes those files the same way under every `pm.mode`.
- The team-mode block, which asserts configuration values, stays. In the arc-in-git block, the `pm.mode` configuration
  assertion stays, and the whole-tree assertion subsumes its planning-module and projected-root assertions and the
  no-completed-atomic test.

#### 6.3 `framework-sync.test.ts`

- The alignment test, which requires this repository's manifest to list exactly the resolved set, stays strict and
  prints the manifest entry a missing file needs.
- The recipe-membership assertions in the per-file shipping tests retire; their pristine-content and trigger-row
  assertions stay.
- The assertions pinning § File Inventory's counts and rows retire.
- A new assertion checks the `format:tables` inputs: they select every `.arc/` copy with a package counterpart that
  `routeMarkdownFormatting` (`lib/markdown/authority.ts`) routes `format-direct`, and no copy with a package counterpart
  that it refuses, whether through a literal entry or a glob, since the formatter refuses such an operand
  (`routeOrThrow`, `lib/markdown/format-plan.ts`), with `markdown.wrong-direction` for a rendered Framework copy. A
  failure prints the line to add or remove: the entry a missing copy needs, or, for a refused copy, its literal entry or
  an exclusion for the glob that selects it. The inputs gain every such copy they miss — at this writing seven methods:
  `disposition-report`, `pull-request-format`, `read-load-set`, `assess-start-readiness`, `discover-next-work`, and
  `assess-parallel-fit`, installed today, and `branch-format`, claimed by § 2.5.

#### 6.4 Release time

CineXplorer's install rehearsal stays the end-to-end run of the shipped hook over a real install.

### 7. Self-hosting

#### 7.1 A claim lands with its copy

A new claim lands with its `.arc/` copy and its entry in this repository's `manifest.json` in the same change. Two
commit-gate sites enforce it and stay strict: the Markdown authority (`createMarkdownAuthority`), which refuses to load
while a selected source lacks its copy (`markdown.output-missing`), and the alignment test (§ 6.3).
`check-package-sync.sh` is unchanged; it checks edit direction and blind copies, not presence.

#### 7.2 Pending Framework Markdown

Loaded by `render:framework` (`prepareFrameworkProjection`), the authority records a selected Framework Markdown source
with no copy as pending instead of refusing, and `render:framework` writes its copy. A new copy has no file for Git to
list, so its path is refused when Git would ignore it (`git check-ignore`) and is otherwise validated through its
nearest existing ancestor, keeping the containment and symbolic-link refusals; the copy is planned as a change from no
bytes. Every other consumer, `format:tables` among them, keeps the refusal and names the remedy for the
file's kind: `render:framework <package-source.md>` for Framework Markdown, and a copy placed by hand for any other
class or file type.

### 8. The reclassification guard

#### 8.1 Rule

When a claim gives ARC more ownership of an installed file than its recorded class — Scaffolded to Configurable or
Framework, or Configurable to Framework — the file keeps its recorded class unless its bytes, as the command reads them
(§ 8.2), hash to its recorded `pristine_hash` (`FileEntry`), the hash of what was last installed, which the tracked
manifest carries in every checkout. The comparison accepts the copy's bytes as read, with CRLF line endings normalized
to LF, or with LF expanded to CRLF. The recorded hash covers the render exactly as installed (`hashContent`), which is
LF for Markdown and shell sources (`.gitattributes`) and follows the publishing checkout for others, so a render that
used one line ending throughout matches whether the checkout kept or converted it. A render that mixed line endings,
then converted by a checkout, matches none of the three, so it is held (Trust and safety). An entry with no
`pristine_hash` is held: `arc init` hashes every class (`buildManifestFiles`), but the updater writes Scaffolded entries
without one (`buildEntry` in `applyChangePlan`).

#### 8.2 Mechanics

- `arc update` and `arc reconfigure` read the current copy of each file whose claim raises ownership once, before their
  write checks, stopping as § 2.3 states on any failure to read a copy other than its absence, and pass the same copies
  to both of their `buildChangePlan` calls, before and after baseline recovery, so the write checks cover the plan that
  is applied. `buildChangePlan` stays pure and makes the comparison in § 8.1.
- A takeover is a planned write: a raised file planned as Configurable or Framework is a merge, so
  `refuseUnsafePlanWrites` refuses an uncommitted change `git status` reports to its copy, as it does for every file
  the plan writes — in `arc update` after its first plan, and in `arc reconfigure` before its removal prompt and again
  after it. Trust and safety (Cross-cutting Considerations) names the changes those checks cannot see.
- `buildChangePlan` lists as reclassified only the files it plans under a class other than the recorded one; a held
  file is listed as held instead.
- `buildChangePlan` plans a held file under its recorded class: carried forward as Scaffolded, or merged as
  Configurable. A held Scaffolded file is not a merge, so baseline recovery (`resolveMissingBaselines`) never reaches
  it. A held Configurable file goes through the existing Configurable path unchanged — baseline recovery, the merge, and
  what `applyChangePlan` records — with the same outcomes as a Configurable file no claim raised, a
  `manifest.baseline-missing` refusal among them.
- `applyChangePlan` records the class the plan used. Today `buildEntry` re-derives it from the claim through
  `classifyFile`, which would release the hold at the next update.
- A held Configurable merge refreshes `pristine_hash` to the version just installed, as every Configurable merge does; a
  conflicted merge keeps the old entry, as today.
- A hold lasts until the copy matches its recorded hash (§ 8.1). A held Configurable merge that leaves the new version,
  because the package now ships the project's edit, records that version's hash, so a later update takes the file over
  once that merge is committed and its write checks pass. A clean merge that keeps an edit, a conflicted merge, and a
  file kept local without its baseline leave a copy that differs from the bytes its recorded hash covers
  (`applyChangePlan`). An entry with no hash has nothing to match: a Scaffolded entry the updater wrote without one is
  carried forward unchanged, so a raise takes it over only through a migration, while a held Configurable merge that
  does not conflict records a hash, as every such merge does, after which this rule applies.

#### 8.3 Unedited files

A file whose bytes match takes its claimed class and the new version outright, since nothing remains to preserve: the
new render is written and its hash recorded, and under a Configurable claim the new render also becomes the file's
baseline in the pristine store. Under a Framework claim the ordinary overwrite does this. Under a Configurable claim
the plan gives the merge the verified copy as its baseline, so `mergeFileContents` returns the new render — base and
current match — and the existing merge path writes it, records its hash, and stores it as the baseline. The plan's
write checks (`refuseUnsafePlanWrites`) cover it as they cover every merge. Without that baseline a formerly Scaffolded
file has none, and baseline recovery hashes the copy without normalizing line endings, so a checkout that converts them
would refuse the update with a remedy that cannot apply. So a method ARC makes Framework still reaches every project
that never changed it, apart from a file whose recorded hash is stale, whose entry has no hash, or whose render mixed
line endings that a checkout then converted (§ 8.1; Cross-cutting Considerations, Trust and safety), which is held and
reported.

#### 8.4 Report and scope

The update and reconfigure reports name each held file with its recorded and claimed classes and the condition that held
it — its copy differs from its recorded hash, its copy is missing, or its entry has no recorded hash (§ 8.1) — and state
the rule: an update takes a held file over once its copy matches its recorded hash, and otherwise taking it over needs a
migration. The reports print when the command completes; a refusal, such as a missing baseline, reports itself instead.
Both also print the plan's class changes, which never include a held file. The reconfigure dry run's report
(`formatDryRunReport`, `handlers/init.ts`), which lists only additions, removals, and merges today, prints both too. The
guard covers `arc update` and `arc reconfigure`, which both plan through `buildChangePlan`; a fresh `arc init` has no
stored manifest and installs by its claims. The comment above `SCAFFOLDED_FILES` retires with the list.

### 9. Diagnostics

Every failure names the offending file and what fixes it:

- an unclaimed file: add a claim, or move the file out of `arc/`;
- a claim that matches nothing: remove it, or point it at a source;
- an ambiguously matched file: give it a literal claim;
- a package directory the walk cannot list, or an entry it cannot examine: resolve the reported error, for example by
  restoring read access to the installed package or reinstalling it, then retry;
- a raised file's copy the command cannot read: resolve the reported error at that path, for example by restoring read
  access or moving aside what stands at or above the path, then retry;
- two claims with the same target: merge them into one;
- a method carrying `override-active` under another class: claim it Configurable;
- a method claimed Configurable without `override-active`: declare the key, or claim the method otherwise;
- a claim into an ignored path: move the file so it installs outside the paths § 4 item 6 lists, or move it out of
  `arc/`, and retarget or remove any claim the move leaves matching nothing;
- a conditioned skill claim: drop the condition;
- a claimed skill source without the `arc-` prefix: rename its directory with the prefix, or move it out of `arc/`, and
  retarget or remove any claim the move leaves matching nothing;
- a skills README mismatch: add or remove the printed skill line;
- a referenced key no `select` or `confirm` prompt sets: condition on a key one does, or add such a prompt and the
  matching CLI answer;
- a condition value its key never takes: use one of the key's values, or drop the condition;
- a broken link: fix the link, or claim its target;
- an undefined reference: add the definition, or keep the usage inside the same `arc:if` block as its definition;
- a reference label holding a regular-expression metacharacter: rename the label and its definition;
- a reference label that differs from its definition's: write it as the definition does;
- a reference label holding a code span: write the usage and definition labels as the same plain text;
- a token in a link target: write the target without the token;
- a token in a reference label: write the usage and definition labels as the same plain text, without the token;
- a link to an anchor the project name produces: link to a heading or anchor that carries no token;
- a same-file anchor with no heading: fix the link, or keep it inside the same `arc:if` block as its heading;
- an output ending inside a block the rendering left open: keep the block's opening and closing lines on the same side
  of every `arc:if` line;
- an executing check whose source differs from the index: stage or revert the printed files;
- a relative target in a skill: name the `.arc/` path from the repository root in a code span;
- a missing manifest entry: add the printed entry;
- a `format:tables` inputs mismatch: add or remove the printed line.

## Alternatives & Rationale

- **Install whatever sits in `arc/`.** Reverses the leak direction — a stray file ships to every project — and leaves
  class nowhere to live.
- **Keep the hand list and add an omission check.** Catches omissions but keeps membership and class in separate lists
  that can disagree, and a new file still needs edits in several places. Claims by glob cover a new file at creation and
  put class on the claim, as dpkg conffiles and rpm `%config` do.
- **A per-file class field in frontmatter.** The tree's shell scripts, YAML, and JSON carry no frontmatter, and a
  per-file field spreads one authority across the tree (`strategy-knowledge-evolution.md`, Principle 4).
- **A typed module instead of a data file.** Another version's dispositions must stay readable — rebuilding a merge
  baseline from a pinned version, or comparing install sets across versions — and reading data from a package is safe
  where importing another version's compiled code is not. The table is declarative, and the coverage check catches a
  malformed claim at commit.
- **Special-case the one remaining condition.** Conditions stay generic predicates over install answers, so a new
  `pm.mode` value or a future condition changes the table's data, not the resolver.
- **A not-installed ledger, as `debian/not-installed`.** Once the build script leaves, `arc/` holds only installable
  content, so a ledger would have no members. A file that must not install lives outside `arc/`.
- **A warn phase before failing.** ARC is pre-public and the gap is a shipped defect; the check fails from its first
  landing.
- **Keep the two strategies conditional and guard their links.** Every link from always-installed content would need an
  `arc:if` guard. A strategy a solo project never reads costs it nothing; team mode configures conventions, not
  installed content; and installing the planning-module strategy changes which documents are available, not which system
  owns backlog placement, priority, or status. Relevance moves into each entry's firing condition, where an agent
  decides whether to load it.
- **Relax the authority's copy-presence refusal everywhere.** It is the only guard that a Markdown source's copy exists;
  admitting pending sources only where a writer exists keeps it.
- **Run the shell validator in tests.** It takes about 11 s over an install-sized set and 6–7 s per install. Projects
  keep it as their hook, and the release rehearsal runs it.
- **An `auditLinks` pass in each real install.** About 1.3 s each; comparing installed bytes with the closure render
  carries the same result for the cost of a comparison.
- **A fixed configuration list.** It would silently skip a new `pm.mode` value or a future `arc:if team.mode` block.
- **Drop GFM parsing, persist a parse cache across runs, or fold the check into `test:arc-contracts`.** GFM-less parsing
  changes the shared auditor's grammar — a footnote definition would read as a link definition — to save about 0.4 s. A
  persistent cache adds a store and invalidation to save about 1 s. `test:arc-contracts` runs on every commit, while
  `arc check` selects the declared check by its declared inputs.
- **Always hold a raised file, or never hold one.** Always holding stops a method ARC makes Framework from reaching
  projects that never changed it; never holding discards their edits. A hash comparison against the tracked manifest
  tells the two apart with no machine-local state, apart from a file whose recorded hash is stale or whose mixed line
  endings a checkout converted, which is held although nobody edited it — the safe direction.

## Cross-cutting Considerations

- **Trust and safety.** Both checks are repository-local and read only package source. What changes for projects is
  corrected content, two strategies in every configuration, hooks executable by path, harness skill copies without dead
  links, and the guard. The guard compares against the tracked manifest, so it holds in worktrees, clones, and other
  machines, where the gitignored pristine store may be absent. Where an update kept a customized file local without its
  baseline — under `--keep-local-without-baseline`, or in an ARC version that did not yet refuse that case — the merge
  kept the project's bytes but recorded the new render's hash (`applyChangePlan`), so a later takeover holds that file
  although nobody edited it — the safe direction: the file is reported and planned under its recorded class, not taken
  over. A raised file's takeover rests on its copy as the command reads it, and the write checks refuse an uncommitted
  change after that (§ 8.2). A change they cannot see — made in the seconds between the last check and the write,
  committed while `arc reconfigure` waits on its removal prompt, or hidden from `git status` in a file Git ignores or
  one whose index entry is marked `assume-unchanged` or `skip-worktree` — is overwritten under a Framework claim, as any
  planned Framework write would be, or merged under a Configurable one; a committed edit stays in history, and the
  report names the class change. A render that mixed line endings, then converted by a checkout, matches no recorded
  hash (§ 8.1), so a raised claim holds it and its recorded class plans it as today, a Configurable merge included. The
  commit checks model the ignore patterns ARC's code writes for `.arc/` (§ 4 item 6) and the tracked package: an ignore
  file a package source renders, a project's own Git configuration, such as its global excludes or a nested
  `.gitignore`, and a file npm leaves out after completion can each leave an installed link broken that the checks pass.
- **Performance.** The integration tier gets faster: about eleven fewer real installs at about 110–135 ms each — six
  per-file tests in the default block, two arc-in-git tests, and three of the six recipe arms — against the integration
  cases this change adds. Success Criterion 4 compares the tier's run time at the base commit and with the change, on
  one runner. The commit gate gains one check, which `arc check` selects by its inputs — the package `arc/` tree, the
  claims table, and CLI source — and the gate's default widening, about 1.7 s as a cold process today and about 1.3 s
  once the § 5.4 changes land. The repository link audit gets faster too.
- **Testing.**
    - Unit: the schema; resolution precedence, ambiguity, and conditions; the shared evaluator's `==` and `!=`; each
      coverage refusal with its remedy text; configuration derivation over `select`, `confirm`, a multi-select key, an
      unprompted key, and a condition value its key never takes; the parity of the table's prompts with the CLI's
      accepted answers; the schema's prompt rules; the hook-pattern pass; the `auditLinks` cost changes; the
      executable-path rule; the runtime listing stopping on a directory it cannot list or an entry it cannot examine;
      the guard in plan and apply.
    - The hook-pattern cases include a broken link inside an HTML comment, a `~~~` fence, an indented code block, a
      fence nested in a list, and escaped brackets; an undefined reference left by an `arc:if` block, including one
      whose link text carries inline markup, one whose link text wraps a line, and a collapsed reference; an output an
      `arc:if` block leaves inside an open code fence or HTML comment after removing a definition, including a fence
      after a byte-order mark and one an HTML block hid in the source, refused, beside a fence wholly inside an `arc:if`
      block, which passes; a reference label holding a regular-expression metacharacter, one holding a code span, and
      one differing from its definition only by case; a known and an unknown token in a link target, and a token in a
      reference label; a link to an anchor a heading or HTML anchor carrying a token produces, including a
      percent-encoded fragment, each refused and passing once its remedy is applied, beside a link to a fixed heading or
      anchor whose text holds the sample's slug, which passes; a same-file anchor whose heading an `arc:if` block
      removes, including one whose link text spans a line, one whose heading stays, and a bare `#` definition; a link to
      an installed directory, which passes both this pass and `auditLinks`; and a relative target in a skill found by
      each source.
    - The `auditLinks` cases include the skip test, cache sharing across calls, and one parse serving anchors.
    - The declared check refuses a partially staged change to its own source; on a changed-scope request it runs on a
      change to one of its inputs and on a global-input change, and not on a change another check's inputs cover with no
      widening trigger.
    - The guard cases include each raise direction, with an edited file held across two consecutive updates in each, an
      unedited file taking the new version with a matching hash — including a copy whose line endings the checkout
      converted, with no pristine store — a held entry with no hash, a conflicted merge, `arc reconfigure`, an
      uncommitted change made to a raised file while it waits on its removal prompt, refused by the existing write check
      and held once committed and run again, and a held file reported as held and not as reclassified, in the
      reconfigure dry run as well; an unchanged install whose render carried CRLF, taken over as read and checked out as
      LF, and one whose render mixed line endings, held once checked out as LF; a held file whose merge leaves the new
      version, taken over by a later update once that merge is committed, one whose entry had no hash included; a held
      Configurable file merged as Configurable, and one whose missing baseline refuses the update, its copy, last
      installed render, and new render all different; each held file reported with the condition that held it, a missing
      copy and an entry with no hash included; a held Scaffolded script missing from disk, which `arc update` reports
      and completes without touching; and a raised file's copy it cannot read, a directory at a raised file's path, and
      a file where a directory above one belongs, each of which refuses the update with the path and the error named,
      leaving the installed files and the manifest unchanged, the unreadable copy completing once it is readable again.
    - The executable-path rule holds through `arc reconfigure` as well as `arc init` and `arc update`, including a
      Scaffolded script the command adds.
    - Integration: the § 6.2 changes; an unprefixed project skill in a harness directory survives skill generation and
      `arc join`; `arc update` over a package directory it cannot list, and over one holding an entry it cannot examine,
      refuses with the path and the error named, leaving the installed files and the manifest unchanged, and completes
      once access is restored.
    - Each refusal is tested both refusing and succeeding once its remedy is applied (`DEV-RULES.PROJECT.md` §
      Engineering Standards, recovery-complete refusals).
- **Migration and rollout.** ARC is pre-public, so the recipe format, classification module, and manifest change in
  place with no compatibility reader (`DEV-RULES.PROJECT.md` § Engineering Standards). Projects updating across this
  change see the two strategies arrive, the arc-in-git and team-mode arms vanish, and any held file reported. The change
  lands after the storage cutover and before CineXplorer's migration onto a prerelease.
- **User-facing impact.** A fresh install passes its first commit's link check on the package's own content in every
  `pm.mode`, within § 5.1's boundary for the project name and § 4's model of ignore rules; harness skill copies stop
  carrying dead links; update reports name held files.

## Success Criteria

1. The coverage check passes on the package with every file under `arc/` claimed, and tests show it fails, naming the
   remedy, on each refusal in § 4.
2. The closure check passes with zero diagnostics for every derived configuration, and tests show it fails on a broken
   link, on an undefined reference left by an `arc:if` block, including one whose link text carries inline markup or
   wraps a line, on a broken link the hook extracts but the parser treats as text, such as one inside an HTML comment, on
   a reference label the hook would read as a pattern, that holds a code span, or that differs from its definition's, on
   any `{{TOKEN}}` in a link target or reference label, on a link to an anchor the project name produces, on a same-file
   anchor whose heading an `arc:if` block removes, on a relative target in a skill source, on a referenced key no
   `select` or `confirm` prompt sets, and on a condition value its key never takes.
3. At completion, a fresh install for each `pm.mode` value passes the shipped hook's link check (`validate-links.sh`)
   over its rendered tree, and the packed `arc/` files (`npm pack --dry-run`) equal the tracked ones, run once as
   completion evidence.
4. Each derived-configuration install in `init.test.ts` asserts whole-tree equality and Markdown byte identity with the
   closure render, and the block runs three installs where it ran six. The integration tier runs faster than at the base
   commit, both timed on the same runner.
5. `include_files`, `SCAFFOLDED_FILES`, `CONFIGURABLE_FILES`, `CANONICAL_SKILLS`, `EXECUTABLE_GITHOOKS`,
   `strategy_expected`, `validateRecipe`, `evaluateCondition`'s parser, `fileLayer`, and the manifest's `layer` field no
   longer exist; one parsed claims table feeds `arc init`, `arc update`, `arc reconfigure`, `arc join`, skill generation
   and removal, and the Markdown authority.
6. Guard tests show, for each raise direction, that an edited file keeps its recorded class across two consecutive
   updates and is reported; that an unedited file takes its claimed class and the new bytes, with `pristine_hash`
   matching the disk; that an entry with no hash is held; that a held file whose copy a merge leaves equal to the new
   version is taken over by a later update once that merge is committed; that each held file is reported with the
   condition that held it; and that `arc reconfigure` behaves the same.
7. A hook added under `system/.internal/githooks/` installs executable without being listed anywhere.
8. No skill source carries a relative link target, and every link in a harness skill copy resolves.
9. The shipped-text changes in § 2.8 and § 3.3 are made, and `verify-integrity.sh` contains no install-condition logic.
10. Self-hosting: a new Framework Markdown source commits once `render:framework` has written its copy and the printed
    manifest entry is added, along with any `format:tables` line the assertion prints; a new file of any other kind is
    refused with the hand-placed-copy remedy; the alignment test prints a missing manifest entry; the `format:tables`
    assertion passes with every missing copy added.
11. The commit-gate check declares the inputs in § 6.1 and keeps the default widening; on a changed-scope request it is
    selected on a change to one of them and not on a change another check's inputs cover with no widening trigger; run
    as a cold process over all derived configurations, it costs about one configuration's audit.
12. `run-shellcheck.sh` lives at `packages/arc-framework/scripts/run-shellcheck.sh`, its `.arc/` copy is gone, and
    `lint:sh` passes from the new path.
13. A file standing where a folder above a raised file's copy belongs refuses `arc update` with the path and the
    error on Windows as on Linux and macOS, leaving the installed files and the manifest unchanged (A1).

## Open Questions

None open for design. Claim field names, the parse cache's interface, and how tests are organized across files are
implementation detail.

## Amendments

- **A1** — 2026-12-07 — design: a copy below a file reads as `ENOENT` on Windows, so absence checks the folders above.
  _Supersedes:_ § 2.3 ¶3. _Trigger:_ 5.3 door. _Work:_ none. _Revalidated:_ pending → 7.1.
- **A2** — 2026-12-07 — task: the alignment test names an absent copy's remedy instead of failing to read it.
  _Supersedes:_ none. _Trigger:_ 6.4 segment. _Work:_ 6.R. _Revalidated:_ pending → 6.4.
