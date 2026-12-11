# Notes: Naming Conventions

## Contents

- Plan and rules
    - [Neighboring units](#neighboring-units)
    - [Capture dispositions](#capture-dispositions)
    - [Execution rules](#execution-rules)
    - [Rename family checklist](#rename-family-checklist)
    - [ADR number](#adr-number)
- Execution record
    - [Deferred review](#deferred-review)
    - [Existing uses of the new terms](#existing-uses-of-the-new-terms)
    - [Enumerations](#enumerations)
- Scripts and the landing
    - [Leftover-term check](#leftover-term-check)
    - [Landing step](#landing-step)
- Review records
    - [Verification](#verification)
    - [Design review](#design-review)
    - [Spec review](#spec-review)
    - [Task-list review](#task-list-review)

## Neighboring units

Where the concerns this unit leaves out are held, as recorded when the design was settled (2026-12-01):

- **`shared-inbox-model`** keeps the project inbox's posture; the `ATOMIC-INBOX` → `INBOX.PROJECT` surface rename
  stays here.
- **`roadmap-tooling`** takes the work-unit short-name field (its inbound entry `1fbdde6f`); after the flip it no longer
  renames `ROADMAP`.
- **`goal-aware-direction`** names `VECTOR.{PROJECT,USER}` per the convention, and its draft records the choice. Its
  coordination still names this unit for the short-name field and the `Owner` → `DRI` question; an inbound entry there
  names their new owners.
- **`prose-conventions` and `commit-message-conventions`**, planned in `doc-conventions`, hold the deferred style
  entries in their inbound lists. `prose-conventions` depends on this unit and lands after it, which the cohort
  record's Coordination states.
- **`idiomatic-alignment`**'s draft carries the frontmatter `type` and file-name-prefix question.
- **`cutover-in-repo-removal`** removes the dormant `ROADMAP` and `STATUS.USER.md` code; it is not a dependency.
- Re-laying checkouts in code on a layout change is captured as `849c6482`, sequenced before the first public release;
  this unit regenerates checkouts instead (spec § 6).

## Capture dispositions

The captures routed into the design at its owner's pass (2026-12-01):

- **Folded:** `7b293174` and `9304706a` (the rename map and inbox names, re-grounded after the flip); `7ee7c50c` (the
  terms, the per-occurrence rule, the definitions and the ADR-021 amendment); `ea2ed7fe` (`DU` spelled out on
  user-facing surfaces); `3fafdbb1` ("written" in the errand definition); `e286aef8` (the scope, and ADR-022's stale
  slug); `b9bf2f7c` (Title Case H1s); `85326440` (`agent-briefs/`); `3d657837` (`test-sequencing`); `8b0c0658` (no
  resolver indirection); `eb9aea4a` (the Non-Goals).
- **Split:** `25b8e4e7` — explorer sort folded into the convention; the `VECTOR` naming dismissed, recorded in
  `goal-aware-direction`'s draft; the short-name field held for `roadmap-tooling` as `1fbdde6f`.
- **Dismissed:** `b83bd954`, since ADR-038 retired the Extensions it collided with, so `extend` stays; `2ee92958` and
  `86979dbb`, since `retire-extension-points` removed the extensions and ADR-038 keeps the
  `{pre|post}-{lifecycle-event}` rule; `653a24cf` and `56532d9b`, since `arc sync` now fast-forwards a remote-ahead
  worktree (`autoPull` in `handlers/sync.ts`).
- **New stubs:** `c91aa93f`, `e3fb85ac`, `7a936105`, `d0ebe1f4`, `b1830542`, `38089718`, `6550fe72` and `fbbf8b83` to
  `commit-message-conventions` (P3, `Light`); `367c9188`, `c9d595ec`, `f20b63ab`, `2bd7d354`, `5ca48309`, `0e05ebda`
  and `f8dce46d` to `prose-conventions` (P2, `Heavy`). Each is held in its unit's inbound list.

At activation (2026-12-09):

- **Folded:** `25baa114` from this unit's inbound list, version `v1:65287e5b8805597b` (the sweep must not grow the files
  the read-budget check holds), into § Execution rules 12, § Rename family checklist and tasks 3.1 and 3.5. A held file
  is trimmed in place rather than having its record raised, so the check's no-growth hold stays intact.

## Execution rules

Every task in `tasks-naming-conventions.md` applies these; a task points here rather than restating them.

1. **Enumerate at the head; never trust a frozen list.** Each segment takes its sites from its enumeration task's run
   of the leftover-term check, at that segment's head with the four removals on the base. The spec's site lists and
   counts at `8e7757afc8` are a baseline. Ground each cited symbol at that head. A symbol the spec names may have been
   deleted or moved by a removal, such as `lib/user-sync/`, most of `commands/user/` or the repository-backed
   decomposition, so check it against what those removals' specs delete.
2. **Apply spec § 1's rule occurrence by occurrence.** The stored and machine-read names in § Non-Goals stay. So do
   comments, TSDoc and test titles in the CLI's source and tests. A change that touches a kept name is a finding, not
   a fix.
3. **A rename and everything resolved against it commit together.** A renamed file, folder, method or heading commits in
   one leaf task with every reference resolved against it: links and their fragments, § references, loaders and other
   source literals, recipe and manifest keys, method IDs, and the tests that pin them. Checks and tests resolve each of
   these but § references, which rule 7's search finds. A plain mention of an old name that nothing resolves may follow
   in a later task of the same segment, which then closes that family's leftover check. Nothing names a new path or
   heading before its rename: a literal or prose line whose old term is a path or name that a Phase 2 or Phase 3 task
   renames never changes earlier than that task. Examples are `verify-work-unit.md`, `USER-INBOX`, `reference/briefs/`
   and `classify-work-unit`.
4. **Show the judgment calls.** Each completion report for a substitution batch lists every occurrence the batch
   changed or kept, with its file, line and outcome: "design unit", "work item", reworded, or kept with its reason, and
   each `WU` with its expansion. Generate the list from the diff and the check's run and group it by outcome, so review
   reads every call. Review reads the "design unit" group for any occurrence that means the family, and the "work item"
   group for any that means only a design unit.
5. **Both copies.** A Framework file is edited in `packages/arc-framework/arc/`, and the `.arc/` mirror takes the same
   edit. A Configurable file takes targeted edits in each copy, never `cp`, and a section this repository owns keeps its
   wording. A `.template.md` file is edited in the package, and its rendered `.arc/` copy takes the rendered change,
   except a `Scaffolded` file's: the `.arc/` copies of `PROJECT-PRD` and `TECHNICAL-OVERVIEW` are this repository's own
   documents, which take only the internal-dev rule (task 1.1.a).
6. **Install hashes, in the same change.** Every Framework or Configurable entry in
   `.arc/system/.internal/manifest.json` whose default the change alters takes, as its `pristine_hash`, the hash of that
   default as `renderTemplate` (`lib/manifest/apply.ts`) renders it for this installation. That is the hash
   `buildManifestFiles` (`lib/classification.ts`) computes. Compute it with a scratch script, since no script writes
   it. A Scaffolded entry (`PROJECT-PRD`, `TECHNICAL-OVERVIEW`) keeps its hash.
7. **Re-wrap, run the Markdown and reference gates, and search for renamed headings.** A longer term pushes a line past
   120 columns, and a shorter one leaves it short. Re-wrap the paragraph. Run `lint:md`, which lints the worktree, and
   `lint:md:underwrap` with `--worktree` on the changed files, since without it the check reads only what is staged.
   Where a link or a method ID changes, also run `lint:arc:links`, which checks links and their fragments in the `.arc/`
   copy, and `lint:arc:triggers`, which checks `arc.methods` reachability in the package copy. `framework-sync.test.ts`
   holds each file the install manifest lists as Framework to its rendered package source, and no other. So a task
   compares the two copies, with `git diff --no-index`, of every file it changes under `packages/arc-framework/arc/`
   that has an `.arc/` counterpart and no Framework or `Scaffolded` entry in `.arc/system/.internal/manifest.json`,
   taking the list from its diff: a Configurable file, a recipe entry this installation's settings leave out, such as
   `strategy-team-coordination.md` while team mode is off, or a mirrored file the manifest does not list at all, such as
   `park-`, `promote-` and `reopen-work-unit.md`, `template-cohort.md` and the template folder's `README.md`. A
   Configurable file's copies differ only in what this repository owns, its override sections, their frontmatter and
   rendered template values, and the others' not at all. A `Scaffolded` file is not compared, since its `.arc/` copy is
   this repository's own document (rule 5). No check reads a § pointer in prose, so a task that renames a heading
   searches the tracked files, both copies included, for the old heading's definition line, `§ <old heading>` pointers
   and `#<old fragment>` link fragments, and finds none. Any other hit of the old heading text, such as a stored name
   the spec keeps, is classed against the leftover-term check's allow-list (§ Leftover-term check).
8. **This checkout runs its own build.** `arc agenda session-init` loads the briefs and workflows by the paths source
   names, and the projection lays this checkout's inboxes. After a commit that moves a loaded path (tasks 3.1, 3.5) or
   an inbox's laid name (task 2.2), rebuild with `npm run build:fast`. After 3.1 and 3.5, start the next session fresh
   rather than recovering across the commit: a seed whose load set holds a moved path stops on `load-set-drift`
   (`auditLoadSet` in `lib/recover/audit.ts`). Every load set holds the briefs. A verification closeout's,
   prepublication's or integration's holds a lifecycle workflow, apart from integration task work, which holds
   `process-task-loop.md` (`resolveLoadSetManifest`). The inboxes are not in the load set, so 2.2 needs no fresh
   session. Before task 2.2's first source edit, run `arc save` and settle anything `arc status` lists under `files` or
   `copies`, since the dev CLI rebuilds a stale build on its own and this checkout's first command after that edit
   rebuilds it from no index; then check each old inbox file `arc status` lists under `files`, first, for a file held as
   evidence-held, resolving the condition it reports and running a command, and copy any edit across, run `arc save`,
   which also clears the rebuild's changed marks on the files it accepts, and delete each old file only once
   `arc status` lists nothing under `files` or `copies` for the inbox's new file. This checkout lays its own personal
   files, but identity-global paths (`resolvePersonalPaths` in `lib/personal-paths.ts`) point at the primary checkout's,
   which keep the old names until the primary runs a build with the change. A display path naming an `INBOX.USER.md` the
   primary does not have yet is that split, not a defect.
9. **The leftover-term check.** Its text lives in § Leftover-term check, which task 1.1 writes. It runs from a scratch
   `.mts` under `packages/arc-framework`, which loads as ESM with the package's `typescript`, and is never committed.
   Every enumeration task (1.1, 2.1, 4.1), every segment verifier (1.7, 3.6, 5.5) and verification run it from there.
10. **The landing step is owed after the merge.** Task 5.4 writes it in § Landing step. It runs after the terminal merge
    and the integration workflow's post-merge cleanup, from the primary checkout on the merged base (spec § 10), so no
    task closes it. Before the primary checkout takes the merged base, save and settle it as rule 8 does for this one;
    its first command on the new build rebuilds it, and its old inbox files are checked the same way. The integrating
    session runs it as its last act. If it cannot, its handoff names the run as the next action.
11. **Platform runs at phase close.** Each phase close applies `DEV-RULES.PROJECT` § Platform feedback at phase close:
    it starts a Windows and macOS run of the phase's changed and affected tests, or reports that the phase has none.
    Phase 2 closes inside segment 2, at 2.3, so its run starts there rather than waiting for 3.6.
12. **Held files do not grow.** `lint:arc:read-budget`, a commit-gate check, holds each workflow or method over its
    39,000-byte budget at the size `packages/arc-framework/read-budget.json` records for it: today
    `integrate-work-unit`, with 74 bytes of headroom, and `generate-tasks`, `run-errand`, `deliver-stack` and
    `adversarial-review`, with none. A change that grows a held file frees at least as many bytes in that file, in
    both copies and in the same commit, with trims that leave every instruction's meaning unchanged, such as a filler
    word or a restated clause. It never raises a record. The completion report lists each trim beside the
    substitutions it offsets (rule 4). A file the record does not hold stays within the budget; `DEV-RULES.ARC`,
    about 2.8 KB under it, is the nearest.

## Rename family checklist

Each Phase 3 task changes one rename family in one increment. The inboxes' family splits across tasks 2.2 and 2.3: 2.2
takes what a check resolves, and 2.3 the visible text, headings, references and fixtures (§ Execution rules 3). Moving a
file without everything that names it breaks the build or a check, so the increment covers:

- the move, with `git mv`, in every copy that carries the file: the package and its `.arc/` mirror, or the package alone
  for a package-only file;
- the `init-recipe.json` entries naming it, and the matching keys of `.arc/system/.internal/manifest.json`, which
  `framework-sync.test.ts` holds to the recipe's output paths, and their hashes, which no check compares, computed as
  § Execution rules 6 states;
- source literals and path-building calls naming it (spec § 2.4), and `CONFIGURABLE_FILES` (`lib/classification.ts`)
  where it lists the file;
- for a method: its `name:`, its `## <name>.override` and `## <name>.default` headings, and every `arc.methods` entry,
  `related:` entry, link and link definition naming it; `lint:arc:triggers` checks the `arc.methods` entries in the
  package copy, and the family's path-and-name run finds the rest;
- references that are meant to resolve today, in tracked shipped files (prose, skills under `system/.internal/skills/`,
  shipped scripts and hooks) and tracked internal-dev files (the ADRs, the project strategies, `QUICK-REFERENCE`,
  `TECHNICAL-OVERVIEW`, `PROJECT-PRD`, `AGENT-BRIEF.PROJECT`, `DEV-RULES.PROJECT`); a name inside a dated statement
  of what was true then stays (spec § 7);
- configuration naming the path: the `.arc/system/arc-checks.yml` selectors and exclusions, the keys of
  `packages/arc-framework/read-budget.json`, and `.markdownlint-cli2.jsonc`;
- CLI visible text naming the file or folder;
- the tests that pin the path.

The increment is done when its tests, `lint:arc:links` and `lint:arc:triggers` pass, when `framework-sync.test.ts`
passes, run by file (`npm run test:file -- packages/arc-framework/__tests__/integration/framework-sync.test.ts`) since
`arc check increment` runs no integration test, when § Execution rules 7's copy comparison passes for each changed
mirror it names, and when its search finds no definition, § pointer or fragment of a renamed heading. A family is done
when the check's path-and-name run finds none of its old names outside the allow-list: each Phase 3 family at its own
task, and the inboxes at task 2.3, which carries their plain mentions (§ Execution rules 3).

## Deferred review

Phases 1–5 ran under deferred review, with a commit for each task. The Owner gave the direction on 2026-12-09 at 7:06 am
CT ("you can batch all non-verification phases under deferred review … with atomic commits as you go where viable; use
/delegate where applicable") and confirmed the range on 2026-12-10 at 7:58 am CT. On 2026-12-10 the Owner also approved
one push with the platform run for Phases 3 to 5 (11:34 am CT, "great. yes, go ahead") and, after the range's report,
the closes of tasks 1.1–5.5 (11:57 am CT). Each task's outcome names its commits.

**Phases 1 and 2's platform run** is CI run `48556066078` at `4679129d4f`, read against `main`'s nightly run
`48270535003` by `DEV-RULES.PROJECT` § Platform feedback at phase close. `vitest list --changed` selects nearly the whole
suite for either phase, so the dispatch named each phase's changed test files, the tests of its changed modules and the
tests that import its changed fixtures. Both attempts failed on both platforms:

- **macOS, attempt 2:** three failures, none this unit's: the `PATH` cause below. Attempt 1's two timeouts passed.
- **Windows, attempt 2:** 393 failing cases, of which 373 fail on the nightly too. Of the other 20, 18 are timeouts and
  two are `TypeError … reading 'target'` in `candidate-lineage.test.ts`. Twelve cases that pass on the nightly failed in
  both attempts.
- **Seven of those twelve pass on a desktop Windows machine** at `714e0e3765`, each file run alone: four in
  `errand.e2e`, and one each in `rename.e2e`, `session-envelope-compat.e2e` and `wu-reconcile.e2e`. On the nightly they
  take 20 to 29 s, the limit being 30 s for all but `rename`'s 45 s, and this job runs end-to-end tests about 1.4 times
  slower than the nightly. A slow job is the likely cause.
- **Five were unattributed then,** all in `integration/candidate-lineage.test.ts` (settled below): the cases on an
  unresolved carrier, on malformed and unrelated disposition residue, on a disposition whose source disappeared, and on
  a malformed Candidate-named disposition. The desktop cannot answer for them, since its temporary folder is deep enough
  that Git hits Windows' path limit first. The branch does not move that limit: the longest installed path is 76
  characters before and after.

**The `PATH` cause.** `ci.yml`'s "Run named files only" step starts `run-focused-tests.ts` with `node` rather than
through npm, so `node_modules/.bin` is not on `PATH`, and tests that start tools from there fail: one case in
`init.test.ts`, two in `markdown-file-lint.test.ts` and seven in `scripts/verify-integrity.test.ts`. On Linux the same
cases fail when started that way and pass with that folder on `PATH`. `main` starts the step the same way (personal
inbox entry `8595fa38`).

**Phases 3 to 5's platform run** is CI run `48610787740` at `714e0e3765`, over 697 test files: the 470 that
`vitest list --changed` selects from `4679129d4f`, 89 more that were changed or that read a changed document or fixture,
and the rest of the folders named whole to stay under the dispatch's length limit.

- **macOS:** 16 failed and 9,661 passed. Ten are the `PATH` cause, four fail on the nightly with the same text
  (`store-lifecycle-storage.test.ts`), and two time out at 30 s there too (`candidate-lineage-settlement.e2e`). None is
  this unit's.
- **Windows:** 606 failed and 9,024 passed, in one job of 2 h 44 min. Of 603 distinct failing cases, 562 fail on the
  nightly too. Of the other 41, 39 are time-limit failures, which count only after a rerun of the job, and none was
  rerun. The last two are the `candidate-lineage.test.ts` errors below. None is attributed to this unit.

**The five `candidate-lineage.test.ts` cases are not this unit's.** They pass in the nightly run above, which by the
rule would make them the unit's, but other nightly runs on `main` fail them the same way: `47503573614` and
`47789551373`, whose heads are ancestors of the merge base, and `48514273673`, at a later `main`. Each of those runs has
the `TypeError … reading 'target'` text in one or two of the five and fails 13 of the file's 18 cases, as both branch
runs do, while `47632426717` fails 11 and `48028489830` 8. The file fails intermittently on hosted Windows, and on Linux
it passes all 18 at `209215215e`. The error hides the preparation's refusal, since the test helper reads the missing
payload before printing it; a case in the same file that fails on `main` too shows Git hitting Windows' path limit.

**The integration content check cannot launch every shard here.** arc-offload refuses shards of `arc check run
test:integration:content` that it places on `linux-box-host` with "Prepared Git context changed", every time on
2026-12-10. The same 687 files run as four lists through `arc-offload --runner <name> npm run -s test:file`, with the
same pass and skip counts as the check's own shards. Tasks 3.1–3.5 are covered that way.

**At the next merge of `main`,** #1501 conflicts in `lib/handoff/restate-candidates.ts`: `guidance.ARC` reports that it
removes the `identity` input from the guard whose error this branch rewords. Check its suggested resolution against the
code then.

## Leftover-term check

The check for spec § 10, kept here and run from a scratch copy at `packages/arc-framework/.scratch/leftover-check.mts`,
which is never committed (§ Execution rules 9). Run it from `packages/arc-framework` with `npx tsx
.scratch/leftover-check.mts`. `--class` limits the scan to named surface classes, `--terms vocab|path` to one term
family, and `--under <prefix>` to one batch's files. `--show-allowed` lists each allow-listed match, and `--new-terms`
lists existing uses of "work item" and "design unit" for the sense review. Point `--root` at a `git archive` tree and
`--rev` at its commit to scan an older state.

**Surface classes**, as the script's `classify` assigns them:

- **source:** `.ts`, `.mts` and `.mjs` files under `packages/arc-framework/src/`, read through the compiler API, with
  import specifiers and comments left out. A literal with whitespace is checked for every term; a literal without
  whitespace, and a regular expression, for path and name terms only. A template literal is judged on its whole text.
- **path-building:** each `join` or `resolve` call in source and tests, as its literal arguments joined with `/`,
  reported only where the joined path matches and no single argument does.
- **shipped:** `packages/arc-framework/arc/`, `templates/`, `examples/`, `changelog/` and `bin/` (what the package's
  `files` ships), `init-recipe.json`, the root `README.md`, and the `.arc/` mirror of every package `arc/` file and
  of `system/.internal/`. Scanned as lines for every term, Markdown with soft-line-break matching.
- **configuration:** `.markdownlint-cli2.jsonc`, `.arc/system/arc-checks.yml`, `eslint/architecture-imports.ts`, the
  install manifest, and `read-budget.json`, whose keys are paths (§ Execution rules 12). Path and name terms.
- **tests:** `packages/arc-framework/__tests__/`, path and name terms only. Code files are read as source, leaving out
  comments and the title argument of `describe`, `it`, `test` and `suite` calls; other files are fixtures, as lines.
- **internal-dev:** path and name terms only, as lines. The ADRs, the project strategies, the owned content below, the
  root `scripts/` and `packages/arc-framework/scripts/`, `eslint/` apart from `architecture-imports.ts`,
  `eslint.config.js`, `eslint-suppressions.json`, the `tsconfig.shard-*.json` files, `.github/CODEOWNERS`, and the
  Markdown under `packages/arc-framework/src/`.

**Owned content** takes the internal-dev rule. Reviewed with the allow-list:

- `.arc/system/rules/DEV-RULES.PROJECT.md`, `.arc/reference/QUICK-REFERENCE.md` and the `.arc/` `AGENT-BRIEF.PROJECT.md`:
  this repository's filled-in copies of Configurable files.
- `.arc/reference/PROJECT-PRD.md` and `.arc/reference/TECHNICAL-OVERVIEW.md`: Scaffolded, this repository's own
  documents (§ Execution rules 5).
- `.arc/reference/strategies/STRATEGY-INDEX.md` § Project Strategies, which this repository writes.
- The `.override` section of each `.arc/` method whose frontmatter sets `override-active: true`, found at run time:
  today `assess-boundary-fit` and `testing-standards`.

**Excluded**, and skipped by the coverage search: `docs/` and `mkdocs.yml` (Non-Goals); `.arc/completed/`; the dated
analyses and research under `.arc/reference/supplemental/`, apart from the shipped READMEs; `packages/arc-framework/audits/`,
whose manifest names old spellings as search patterns; projected records under `.arc/active/`, `.arc/backlog/` and
`.arc/user/<identity>/`, which are not tracked; and `package-lock.json`.

**Coverage:** every other tracked file is searched for every term; one with a match is reported, so no file escapes a
class.

**The allow-list**, as named senses; each allow-listed match is listed by sense with `--show-allowed`:

- a reviewed site, by exact entry (file and line text), added as segments settle them;
- a stored or machine-read token, where `work-unit` sits inside a quoted kind, code, schema key or JSON value, or a
  flag; a hyphenated compound in a sentence is reported;
- the module path `lib/work-unit/`, and the test folders `__tests__/unit/work-unit/` and
  `__tests__/integration/work-unit/` wherever a test list or a relative import names them;
- the stored personal-layout key `scratch/work-unit/`;
- a stored `Current Workflow` value (`prepare-`, `integrate-`, `verify-work-unit`) in the files that read it;
- the stored ref paths in `lib/store/registry.ts`, and in tests that name `<person>/USER-INBOX.md.<person>`;
- the personal-store keys under `work-unit/` in the store-boundary fixtures;
- the tests that name an old inbox on purpose (`KEPT_INBOX_TESTS`), and the dated ADR lines that name one;
- the old spellings `SURFACE_NAME` keeps;
- the kept `USER-INBOX.md` Markdown exclusions;
- the personal inbox's stored `Work Unit` section name;
- `test-first` naming the approach or the task-list marker, that is, any match outside the method-name forms, which
  include a table's first column and an override of the method;
- dormant code a later removal deletes: `lib/store/in-repo/` and `lib/user-surface-migration.ts`, with their tests;

**Proof at `8e7757afc8`** (task 1.1.b), over a `git archive` tree of that commit. Every known instance in spec § 10
is reported:

- 13 line-broken terms in package prose, among them `DEV-RULES.ARC.md:117` (26 with the mirror);
- `briefs/` at lines 18, 28, 38 and 62 of `maintain-project-docs.md` and line 27 of the package `README.md`, in both
  copies;
- the 23 `# Atomic Inbox` lines, all in `__tests__/integration/`;
- the four `wu reconcile` command-path literals: `command-input-infrastructure-policies.ts:153`, `reconcile.ts:60` and
  `:71`, and `cli-help-summaries.ts:33`;
- the component-joined template paths at `handlers/decompose.ts:271` and `__tests__/e2e/init.e2e.test.ts:123`, beside
  two single-line joins in `init.e2e.test.ts:121` and `lifecycle.e2e.test.ts:45`;
- the bare workflow name at `adr-024-cohort-decomposition-model.md:98`, one of 14 bare-name lines in the ADRs and
  project strategies (11 workflow and 3 method lines; the spec counted 13).

It reports the `"arc wu reconcile dependent --apply --json"` literal in `wu-reconcile.e2e.test.ts:175`, and leaves out
that file's `describe` title and the `USER-INBOX` comment opening `inbox-state.test.ts`. Coverage is empty, which a
plain `grep` over the same tree confirms. The source counts differ from spec § 2.1's, whose method is not recorded: 764
literals with whitespace on 756 lines in 251 files and 642 without, against 738, 729, 254 and 712. Variants of the
spec's wording (case folding, word boundaries, path terms, raw or cooked whitespace, import specifiers) bracket its
figures without reproducing them, and the compiler-API scan visits every literal, so the difference is in counting,
not recall.

At `6ba21605e7`, the segment 1 head, the check reports 5,482 matches outside the allow-list (source 808,
path-building 3, shipped 3,409, configuration 45, tests 1,134, internal-dev 83), 448 allow-listed, and empty coverage.

```ts
/**
 * Leftover-term check for the naming-conventions sweep. Scratch tooling: never committed; its text lives in the
 * unit's notes. Run from packages/arc-framework:
 *
 *   node --experimental-strip-types .scratch/leftover-check.mts [--root <dir>] [--rev <rev>] [--class <a,b>]
 *        [--terms vocab|path|all] [--under <prefix>]... [--show-allowed] [--new-terms] [--json]
 *
 * --root   tree to read (default: the repository root); --rev lists files from that revision (for a `git archive`
 *          scratch tree, which has no .git); otherwise `git ls-files` in the root lists them.
 * --class  surface classes to scan: source, path-building, shipped, configuration, tests, internal-dev, coverage.
 * --under  only report matches in files under these repository-relative prefixes.
 * --new-terms  list existing "work item" / "design unit" uses instead (source literals with whitespace, and shipped
 *          prose), for the sense review.
 */

import ts from "typescript";
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// ---------------------------------------------------------------------------------------------------------------
// Arguments

const argv = process.argv.slice(2);
function opt(name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}
function opts(name: string): string[] {
  const out: string[] = [];
  argv.forEach((a, i) => { if (a === name && argv[i + 1] !== undefined) out.push(argv[i + 1]!); });
  return out;
}
const repoRoot = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const root = opt("--root") ?? repoRoot;
const rev = opt("--rev");
const ALL_CLASSES = ["source", "path-building", "shipped", "configuration", "tests", "internal-dev", "coverage"];
const classes = new Set((opt("--class") ?? ALL_CLASSES.join(",")).split(","));
const termFilter = opt("--terms") ?? "all";
const under = opts("--under");
const showAllowed = argv.includes("--show-allowed");
const newTermsMode = argv.includes("--new-terms");
const asJson = argv.includes("--json");

// ---------------------------------------------------------------------------------------------------------------
// Terms

type Kind = "vocab" | "path";
interface Term { name: string; kind: Kind; re: RegExp }

/** A Markdown soft line break: the newline plus the next line's indentation or blockquote markers. */
const SOFT = String.raw`[ \t]*\r?\n[ \t]*(?:>[ \t]*)*`;

/** Path and name terms, most specific first; an earlier match wins an overlapping span. */
const PATH_TERMS: Term[] = [
  { name: "work-unit-lifecycle", kind: "path", re: /work-unit-lifecycle/g },
  { name: "templates/arc/work-unit", kind: "path", re: /templates\/arc\/work-unit\b/g },
  {
    name: "renamed workflow/method",
    kind: "path",
    // A name in a pattern can follow an escape such as \\b, whose letter would hide the word boundary.
    re: /(?:\b|(?<=\\[bBnstw]))(?:activate|archive|deactivate|decompose|integrate|park|prepare|promote|reopen|resume|verify|init|classify|clean)-work-unit\b(?:\.md)?/g,
  },
  { name: "work-unit/", kind: "path", re: /(?<![\w.-])work-unit\//g },
  { name: "reference/briefs", kind: "path", re: /reference\/briefs\b/g },
  { name: "briefs/", kind: "path", re: /(?<![\w.-])briefs\//g },
  { name: "USER-INBOX", kind: "path", re: /USER-INBOX/g },
  { name: "ATOMIC-INBOX", kind: "path", re: /ATOMIC-INBOX/g },
  { name: "# Atomic Inbox", kind: "path", re: /(?<=^|\n|\\n|[`'"])# Atomic Inbox\b/g },
  { name: "test-first", kind: "path", re: /(?:\b|(?<=\\[bBnstw]))test-first\b/g },
  { name: "wu command", kind: "path", re: /\barc wu(?![\w-])(?: reconcile\b)?|(?<![\w-])wu reconcile\b/g },
];

function vocabTerms(soft: boolean): Term[] {
  const gap = soft ? `(?:[ \\t]+|-|${SOFT})` : "(?:[ \\t]+|-)";
  return [
    { name: "work unit", kind: "vocab", re: new RegExp(String.raw`(?:\b|(?<=\\[bBnstw]))work${gap}units?\b`, "gi") },
    { name: "WU", kind: "vocab", re: /(?:\b|(?<=\\[bBnstw]))WUs?\b/g },
  ];
}

interface Hit { term: string; kind: Kind; index: number; text: string }

/** Every term match in `text`, path terms first; a later match overlapping an accepted span is dropped. */
function scanText(text: string, kinds: { vocab: boolean; path: boolean }, soft: boolean): Hit[] {
  const taken: Array<[number, number]> = [];
  const hits: Hit[] = [];
  const terms = [...(kinds.path ? PATH_TERMS : []), ...(kinds.vocab ? vocabTerms(soft) : [])];
  for (const term of terms) {
    term.re.lastIndex = 0;
    for (const m of text.matchAll(term.re)) {
      const start = m.index ?? 0;
      const end = start + m[0].length;
      if (taken.some(([s, e]) => start < e && end > s)) continue;
      taken.push([start, end]);
      let name = term.name;
      if (term.kind === "vocab" && name === "work unit") {
        name = /\n/.test(m[0]) ? "work unit (line-broken)" : m[0].includes("-") ? "work-unit" : "work unit";
      }
      hits.push({ term: name, kind: term.kind, index: start, text: m[0] });
    }
  }
  return hits.sort((a, b) => a.index - b.index);
}

function wantKinds(all: boolean): { vocab: boolean; path: boolean } {
  const vocab = all && termFilter !== "path";
  const path = termFilter !== "vocab";
  return { vocab, path };
}

// ---------------------------------------------------------------------------------------------------------------
// Files

function listFiles(): string[] {
  const out = rev
    ? execFileSync("git", ["ls-tree", "-r", "--name-only", "-z", rev], { cwd: repoRoot, encoding: "utf8", maxBuffer: 1 << 28 })
    : execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });
  return out.split("\0").filter(Boolean);
}
const files = listFiles();
const fileSet = new Set(files);

const textCache = new Map<string, string | null>();
function readText(file: string): string | null {
  if (textCache.has(file)) return textCache.get(file)!;
  let text: string | null = null;
  try {
    const path = join(root, file);
    if (statSync(path).isFile()) {
      const buf = readFileSync(path);
      text = buf.includes(0) ? null : buf.toString("utf8");
    }
  } catch { text = null; }
  textCache.set(file, text);
  return text;
}

function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return starts;
}
function lineOf(starts: number[], index: number): number {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= index) lo = mid; else hi = mid - 1;
  }
  return lo + 1;
}

// ---------------------------------------------------------------------------------------------------------------
// Surface classes

const PKG = "packages/arc-framework/";
const isCode = (f: string): boolean => /\.(?:ts|mts|cts|js|mjs|cjs)$/.test(f);

/** This repository's filled-in copies of configurable files: internal-dev rule (path and name terms only). */
const OWNED_FILES: Array<{ re: RegExp; reason: string }> = [
  { re: /^\.arc\/system\/rules\/DEV-RULES\.PROJECT\.md$/, reason: "this repository's filled-in DEV-RULES.PROJECT" },
  { re: /^\.arc\/reference\/QUICK-REFERENCE\.md$/, reason: "this repository's filled-in QUICK-REFERENCE" },
  { re: /^\.arc\/reference\/(?:agent-)?briefs\/AGENT-BRIEF\.PROJECT\.md$/, reason: "this repository's filled-in AGENT-BRIEF.PROJECT" },
  { re: /^\.arc\/reference\/PROJECT-PRD\.md$/, reason: "this repository's PROJECT-PRD (Scaffolded)" },
  { re: /^\.arc\/reference\/TECHNICAL-OVERVIEW\.md$/, reason: "this repository's TECHNICAL-OVERVIEW (Scaffolded)" },
];
const ownedReason = (f: string): string | undefined => OWNED_FILES.find((o) => o.re.test(f))?.reason;

/** The `.arc/` mirror of shipped package content: each package `arc/` file's counterpart, `.template` stripped. */
const mirrorOfShipped = new Set(
  files.filter((f) => f.startsWith(`${PKG}arc/`)).map((f) => `.arc/${f.slice(`${PKG}arc/`.length).replace(/\.template\.md$/, ".md")}`),
);

const CONFIG_FILES = new Set([
  ".markdownlint-cli2.jsonc",
  ".arc/system/arc-checks.yml",
  `${PKG}eslint/architecture-imports.ts`,
  ".arc/system/.internal/manifest.json",
  `${PKG}read-budget.json`,
]);

/** Paths left out of every class, with the reason; the coverage search skips them too. */
const EXCLUDED: Array<{ re: RegExp; reason: string }> = [
  { re: /^docs\//, reason: "docs/ waits for its own rewrite (Non-Goals)" },
  { re: /^mkdocs\.yml$/, reason: "the docs site's configuration (Non-Goals, docs/)" },
  { re: /^\.arc\/completed\//, reason: "archived records keep their text (Non-Goals)" },
  { re: /^\.arc\/reference\/supplemental\/(?!.*README\.md$)/, reason: "dated analyses and research keep their text (Non-Goals)" },
  { re: /^packages\/arc-framework\/audits\//, reason: "the audit manifest names old spellings as search patterns (allow-list)" },
  { re: /^\.arc\/(?:active|backlog|user\/[^/]+)\//, reason: "projected records, not tracked source; this unit's own planning records quote old terms" },
  { re: /^package-lock\.json$/, reason: "generated lockfile" },
];
const excludedReason = (f: string): string | undefined => EXCLUDED.find((e) => e.re.test(f))?.reason;

function classify(f: string): string | undefined {
  if (excludedReason(f)) return undefined;
  if (CONFIG_FILES.has(f)) return "configuration";
  if (f.startsWith(`${PKG}src/`)) return isCode(f) ? "source" : "internal-dev";
  if (f.startsWith(`${PKG}__tests__/`)) return "tests";
  if (ownedReason(f)) return "internal-dev";
  if (/^\.arc\/reference\/adr\/adr-/.test(f)) return "internal-dev";
  if (f.startsWith(".arc/reference/strategies/project/")) return "internal-dev";
  if (f.startsWith("scripts/") || f.startsWith(`${PKG}scripts/`)) return "internal-dev";
  if (f.startsWith(`${PKG}eslint/`) || f === `${PKG}eslint.config.js` || f === `${PKG}eslint-suppressions.json`) return "internal-dev";
  if (/^packages\/arc-framework\/tsconfig\.shard-[^/]*\.json$/.test(f) || f === ".github/CODEOWNERS") return "internal-dev";
  if (f.startsWith(`${PKG}arc/`) || f.startsWith(`${PKG}templates/`)) return "shipped";
  if (f.startsWith(`${PKG}examples/`) || f.startsWith(`${PKG}changelog/`) || f.startsWith(`${PKG}bin/`)) return "shipped";
  if (f === `${PKG}init-recipe.json` || f === "README.md") return "shipped";
  if (f.startsWith(".arc/") && (mirrorOfShipped.has(f) || f.startsWith(".arc/system/.internal/"))) return "shipped";
  return undefined;
}

// ---------------------------------------------------------------------------------------------------------------
// Owned sections inside mirrored files (internal-dev rule)

/** Line ranges [from, to] (1-based, inclusive) of sections this repository owns in a mirrored `.arc/` file. */
function ownedRanges(file: string, text: string): Array<{ from: number; to: number; reason: string }> {
  if (!file.startsWith(".arc/")) return [];
  const lines = text.split("\n");
  const ranges: Array<{ from: number; to: number; reason: string }> = [];
  const section = (heading: RegExp, reason: string): void => {
    const start = lines.findIndex((l) => heading.test(l));
    if (start < 0) return;
    const level = /^#+/.exec(lines[start]!)![0].length;
    let end = lines.length;
    for (let i = start + 1; i < lines.length; i++) {
      const m = /^(#+) /.exec(lines[i]!);
      if (m && m[1]!.length <= level) { end = i; break; }
    }
    ranges.push({ from: start + 1, to: end, reason });
  };
  if (file === ".arc/reference/strategies/STRATEGY-INDEX.md") {
    section(/^## Project Strategies\b/, "STRATEGY-INDEX's Project Strategies section, which this repository owns");
  }
  if (/^\.arc\/system\/methods\/[^/]+\.md$/.test(file) && /^override-active:\s*true\s*$/m.test(text)) {
    const name = file.replace(/^.*\//, "").replace(/\.md$/, "");
    section(new RegExp(`^## ${name.replace(/[-.]/g, "\\$&")}\\.override\\b`), `the active override section of ${name}`);
  }
  return ranges;
}

// ---------------------------------------------------------------------------------------------------------------
// Matches

interface Match {
  cls: string;
  file: string;
  line: number;
  term: string;
  kind: Kind;
  text: string;
  context: string;
  allowed?: string;
}
const matches: Match[] = [];

function contextLine(text: string, starts: number[], line: number): string {
  const s = starts[line - 1] ?? 0;
  const e = text.indexOf("\n", s);
  return (e < 0 ? text.slice(s) : text.slice(s, e)).trim();
}

function scanLines(cls: string, file: string, allTerms: boolean): void {
  const text = readText(file);
  if (text === null) return;
  const md = /\.md$/.test(file);
  const starts = lineStarts(text);
  const owned = allTerms ? ownedRanges(file, text) : [];
  for (const hit of scanText(text, wantKinds(allTerms), md)) {
    const line = lineOf(starts, hit.index);
    const inOwned = owned.find((r) => line >= r.from && line <= r.to);
    if (inOwned && hit.kind === "vocab") continue;
    matches.push({
      cls: inOwned ? "internal-dev" : cls, file, line, term: hit.term, kind: hit.kind, text: hit.text,
      context: contextLine(text, starts, line),
    });
  }
}

const TEST_CALLS = new Set(["describe", "it", "test", "suite"]);
function rootIdentifier(expr: ts.Expression): string | undefined {
  let e: ts.Expression = expr;
  for (;;) {
    if (ts.isIdentifier(e)) return e.text;
    if (ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e) || ts.isCallExpression(e)) { e = e.expression; continue; }
    if (ts.isTaggedTemplateExpression(e)) { e = e.tag; continue; }
    return undefined;
  }
}

function isModuleSpecifier(node: ts.Node): boolean {
  const p = node.parent;
  if (!p) return false;
  if ((ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) && p.moduleSpecifier === node) return true;
  if (ts.isExternalModuleReference(p)) return true;
  if (ts.isLiteralTypeNode(p) && p.parent && ts.isImportTypeNode(p.parent)) return true;
  if (ts.isCallExpression(p) && p.arguments[0] === node) {
    if (p.expression.kind === ts.SyntaxKind.ImportKeyword) return true;
    if (ts.isIdentifier(p.expression) && p.expression.text === "require") return true;
  }
  if (ts.isImportAttribute?.(p)) return true;
  return false;
}

function hasTemplateAncestor(node: ts.Node): boolean {
  for (let p = node.parent; p; p = p.parent) if (ts.isTemplateExpression(p)) return true;
  return false;
}

interface SourceStats { wsLiterals: number; wsLines: Set<string>; wsFiles: Set<string>; bareLiterals: number }
const stats: SourceStats = { wsLiterals: 0, wsLines: new Set(), wsFiles: new Set(), bareLiterals: 0 };

interface NewTermUse { file: string; line: number; text: string; context: string }
const newTermUses: NewTermUse[] = [];
const NEW_TERMS = /\b(?:work[ -]items?|design[ -]units?)\b/gi;

function scanCode(cls: "source" | "tests", file: string): void {
  const text = readText(file);
  if (text === null) return;
  const kind = /\.(?:js|mjs|cjs)$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const starts = lineStarts(text);
  const titles = new Set<ts.Node>();

  const visit = (node: ts.Node): void => {
    if (cls === "tests" && ts.isCallExpression(node)) {
      const rootName = rootIdentifier(node.expression);
      const first = node.arguments[0];
      if (rootName && TEST_CALLS.has(rootName) && first && (ts.isStringLiteralLike(first) || ts.isTemplateExpression(first))) {
        titles.add(first);
      }
    }
    if (ts.isCallExpression(node) && classes.has("path-building")) scanPathBuilding(cls, file, node, sf, starts, text);
    const literal = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)
      || ts.isRegularExpressionLiteral(node);
    if (literal && !isModuleSpecifier(node) && !hasTemplateAncestor(node) && !titles.has(node)) {
      scanLiteral(cls, file, node, sf, starts, text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

function cookedText(node: ts.Node): string {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map((s) => s.literal.text).join("");
  return node.getText();
}

function scanLiteral(cls: "source" | "tests", file: string, node: ts.Node, sf: ts.SourceFile, starts: number[], text: string): void {
  const regex = ts.isRegularExpressionLiteral(node);
  const cooked = cookedText(node);
  const whitespace = !regex && /\s/.test(cooked);
  const raw = node.getText(sf);
  const base = node.getStart(sf);
  const allTerms = cls === "source" && whitespace;

  if (cls === "source" && !regex && !newTermsMode) {
    const any = scanText(raw, { vocab: true, path: false }, true);
    if (any.length > 0) {
      if (whitespace) {
        stats.wsLiterals++;
        stats.wsFiles.add(file);
        stats.wsLines.add(`${file}:${lineOf(starts, base)}`);
      } else stats.bareLiterals++;
    }
  }
  if (newTermsMode) {
    if (cls === "source" && whitespace) {
      for (const m of raw.matchAll(NEW_TERMS)) {
        const line = lineOf(starts, base + (m.index ?? 0));
        newTermUses.push({ file, line, text: m[0], context: contextLine(text, starts, line) });
      }
    }
    return;
  }
  if (!classes.has(cls)) return;
  const hits = scanText(raw, wantKinds(allTerms), true);
  if (!regex && cooked === "wu" && termFilter !== "vocab") hits.push({ term: "wu literal", kind: "path", index: 0, text: raw });
  for (const hit of hits) {
    const line = lineOf(starts, base + hit.index);
    matches.push({ cls, file, line, term: hit.term, kind: hit.kind, text: hit.text, context: contextLine(text, starts, line) });
  }
}

function scanPathBuilding(cls: "source" | "tests", file: string, node: ts.CallExpression, sf: ts.SourceFile, starts: number[], text: string): void {
  if (newTermsMode) return;
  const callee = node.expression;
  const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : undefined;
  if (name !== "join" && name !== "resolve") return;
  const parts = node.arguments.filter((a) => ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)).map((a) => (a as ts.StringLiteral).text);
  if (parts.length < 2) return;
  const joined = `${parts.join("/")}/`;
  const singly = new Set(parts.flatMap((p) => scanText(`${p}/`, { vocab: false, path: true }, false).map((h) => h.term)));
  for (const hit of scanText(joined, { vocab: false, path: true }, false)) {
    if (singly.has(hit.term)) continue;
    if (termFilter === "vocab") continue;
    const line = lineOf(starts, node.getStart(sf));
    matches.push({ cls: "path-building", file, line, term: hit.term, kind: "path", text: joined, context: contextLine(text, starts, line) });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The allow-list: named senses, reviewed with the change

const STORED_WORKFLOW_FILES = [
  "src/commands/status/schema.ts",
  "src/commands/active/status.ts",
  "src/lib/active/current-workflow-consistency.ts",
  "src/lib/recover/audit.ts",
  "src/lib/delivery/entry-inspection.ts",
  "src/lib/locus/subject-meta.ts",
  "src/commands/agenda/context.ts",
  "src/handlers/delivery-execution.ts",
  "src/handlers/status/lifecycle.ts",
  "src/lib/recover/integration-correction.ts",
  "src/lib/recover/page.ts",
  "src/lib/recover/state-basis.ts",
  "src/lib/store/active-review-access.ts",
  "src/lib/store/kinds/meta/lifecycle-rules.ts",
  "src/lib/work-unit/lifecycle-executor.ts",
  "src/lib/work-unit/lifecycle-transitions.ts",
  "src/lib/work-unit/verbs/attest.ts",
  "src/lib/work-unit/verbs/publish-store.ts",
  "src/lib/work-unit/verbs/publish.ts",
].map((f) => PKG + f);
const MARKDOWN_EXCLUSION_FILES = [".markdownlint-cli2.jsonc", ".arc/system/arc-checks.yml", `${PKG}src/lib/markdown/selection.ts`, `${PKG}src/lib/markdown/authority.ts`];
const DORMANT = [/^packages\/arc-framework\/src\/lib\/store\/in-repo\//, /^packages\/arc-framework\/src\/lib\/user-surface-migration\.ts$/,
  /^packages\/arc-framework\/__tests__\/unit\/user-surface-migration\.test\.ts$/, /^packages\/arc-framework\/__tests__\/helpers\/store\/in-repo-substrates\.ts$/];

/** Exact sites a reviewer accepted, each with its sense: `file` plus a substring of the line. */
const EXACT: Array<{ sense: string; file: string; includes: string }> = [
  { sense: "a test asserting the old command is refused", file: `${PKG}__tests__/e2e/wu-reconcile.e2e.test.ts`, includes: 'runArc(["wu"], repo)' },
  { sense: "the commit-subject identity fallback `wu` (commit-format), not the command", file: `${PKG}__tests__/integration/commit-check-corpus.test.ts`, includes: '"wu"' },
  { sense: "a fixture slug `wu`, not the command", file: `${PKG}__tests__/unit/scripts/review-gate/core/contracts.test.ts`, includes: 'workUnitId: "wu"' },
  { sense: "a fixture slug `wu`, not the command", file: `${PKG}__tests__/unit/status/render.test.ts`, includes: 'workUnit: "wu"' },
  { sense: "the stored kind value \"work-unit\" compared inside a template", file: `${PKG}src/lib/store/kinds/meta/pause-section.ts`, includes: 'waitsOn.kind === "work-unit"' },
  { sense: "the Git worktree lock reason each checkout stores, compared to recognize ARC's own locks", file: `${PKG}src/lib/git/worktree-removal.ts`, includes: "PROJECTION_LOCK_REASON = " },
  { sense: "shapeForFile keeps the old laid name for the dormant migration", file: `${PKG}src/lib/user-sync/parser.ts`, includes: 'base === "USER-INBOX.md"' },
  { sense: "the row kind `arc locus --json` prints", file: ".arc/system/methods/assess-start-readiness.md", includes: "to be a `work-unit` whose" },
  { sense: "the row kind `arc locus --json` prints", file: `${PKG}arc/system/methods/assess-start-readiness.md`, includes: "to be a `work-unit` whose" },
  { sense: "the personal inbox's two section names", file: ".arc/reference/strategies/arc/strategy-planning-module.md", includes: "Live capture in Errand or Work Unit" },
  { sense: "the personal inbox's two section names", file: `${PKG}arc/reference/strategies/arc/strategy-planning-module.md`, includes: "Live capture in Errand or Work Unit" },
  { sense: "a dated ADR table naming the method as it then was", file: ".arc/reference/adr/adr-013-adopt-on-demand-method-loading.md", includes: "| test-first            | process-task-loop" },
  { sense: "an ADR naming the command it renames", file: ".arc/reference/adr/adr-021-introduce-errand-work-class.md", includes: "in place of `arc wu reconcile`" },
  { sense: "a captured hosted review, kept as received", file: `${PKG}__tests__/fixtures/coderabbit-hosted/actionable-findings-v1-review-body.txt`, includes: "" },
  { sense: "a retired template's old install path, which the update test replays removing", file: `${PKG}__tests__/integration/update.test.ts`, includes: 'const old = "reference/templates/arc/work-unit/template-pull-request.md"' },
  { sense: "test-first naming the approach beside the renamed method", file: ".arc/reference/strategies/arc/strategy-task-list-formatting.md", includes: "assessment selects test-first for this work" },
  { sense: "test-first naming the approach beside the renamed method", file: `${PKG}arc/reference/strategies/arc/strategy-task-list-formatting.md`, includes: "assessment selects test-first for this work" },
  { sense: "the Last Completed value promotion seeds into a stored meta, compared byte for byte on retry", file: `${PKG}src/lib/errand/promote-runtime.ts`, includes: 'lastCompleted: "Errand promoted to work unit"' },
];

const TEST_FIRST_METHOD = /test-first\.md|test-first\.(?:override|default)|name: test-first|^\s*-\s+test-first\s*$|`test-first` method|test-first method|^\|\s*`?test-first`?\s*\||overrid\w+ `?test-first|\[test-first\]|methods-tf|methods\/test-first/;

/** Test files that name an old inbox on purpose, each with its sense; only the two old inbox names are allowed. */
const KEPT_INBOX_TESTS: Record<string, string> = {
  "integration/check-projected-selection.test.ts": "an old laid name planted to show it withheld or excluded",
  "integration/markdown-file-lint.test.ts": "an old laid name planted to show it withheld or excluded",
  "integration/markdown-fix.test.ts": "an old laid name planted to show it withheld or excluded",
  "integration/markdown-selection-admission.test.ts": "an old laid name planted to show it withheld or excluded",
  "integration/markdown-selection-recipes.test.ts": "an old laid name planted to show it withheld or excluded",
  "integration/markdown-worktree-lint.test.ts": "an old laid name planted to show it withheld or excluded",
  "integration/store/projection/materialization.test.ts": "an old laid name planted to show it withheld or excluded",
  "integration/store/projection/status.test.ts": "an old laid name planted to show it withheld or excluded",
  "unit/markdown/staged-gate.test.ts": "an old laid name planted to show it withheld or excluded",
  "integration/eslint-architecture-rows.test.ts": "the old spellings the surface-name lint keeps",
  "unit/eslint-architecture-imports.test.ts": "the old spellings the surface-name lint keeps",
  "integration/store-ref-key-admission.test.ts": "the store's own key or ref path",
  "integration/store-ref-personal-paths.test.ts": "the store's own key or ref path",
  "unit/lib/store/ref-key-admission.test.ts": "the store's own key or ref path",
  "unit/lib/store/registry.test.ts": "the store's own key or ref path",
  "unit/lib/store/stored-path.test.ts": "the store's own key or ref path",
  "unit/lib/store/record-links.test.ts": "a link fixture's file name, which the record-link rule ignores",
  "integration/teardown.test.ts": "the dormant shapeForFile path",
  "unit/user-sync-merge.test.ts": "the dormant shapeForFile path",
  "fixtures/legacy-pull-request-template.txt": "a historical fixture",
};

/** ADRs whose old inbox names sit in dated statements of what was true then. */
const DATED_INBOX_ADRS = ["adr-012-adopt-unified-user-directory-model.md", "adr-019-work-unit-lifecycle-reform.md",
  "adr-021-introduce-errand-work-class.md", "adr-022-managed-operational-state-documents.md",
  "adr-044-name-file-families-by-type-and-qualifier.md"];

/** ADRs whose old workflow names sit in dated statements or revision-pinned paths. */
const DATED_WORKFLOW_ADRS = ["adr-008-decompose-framework-into-core-and-pm-layers.md",
  "adr-012-adopt-unified-user-directory-model.md", "adr-013-adopt-on-demand-method-loading.md",
  "adr-018-interlock-value-extension.md", "adr-019-work-unit-lifecycle-reform.md",
  "adr-020-adopt-principle-anchored-scalable-core.md", "adr-021-introduce-errand-work-class.md",
  "adr-038-retire-inactive-extension-points.md"];

/** Shipped lines that quote a stored or projected workflow value rather than name its document. */
const SHIPPED_WORKFLOW_VALUES = ["with `workflow: prepare-work-unit`", "`Current Workflow` returns to `prepare-work-unit`",
  "session init and recovery project `verify-work-unit`", "and `workflow: prepare-work-unit`"];

const ALLOW: Array<{ sense: string; test: (m: Match) => boolean }> = [
  { sense: "ADR-019's own file name", test: (m) => m.term === "work-unit-lifecycle" && m.context.includes("adr-019-work-unit-lifecycle-reform") },
  { sense: "a dated statement in an ADR naming an old workflow", test: (m) => (m.term === "renamed workflow/method" || m.term === "work-unit-lifecycle") && DATED_WORKFLOW_ADRS.some((f) => m.file === `.arc/reference/adr/${f}`) },
  { sense: "a shipped line quoting a stored or projected workflow value", test: (m) => /design-unit-lifecycle\/(?:prepare|reopen)-design-unit\.md$/.test(m.file) && /^(?:prepare|verify)-work-unit$/.test(m.text) && SHIPPED_WORKFLOW_VALUES.some((v) => m.context.includes(v)) },
  { sense: "a stored Current Workflow value in a test", test: (m) => m.file.startsWith(`${PKG}__tests__/`) && m.term === "renamed workflow/method" && /^(?:prepare|integrate|verify)-work-unit$/.test(m.text) },
  { sense: "a dated statement in an ADR naming an old inbox", test: (m) => (m.term === "USER-INBOX" || m.term === "ATOMIC-INBOX") && DATED_INBOX_ADRS.some((f) => m.file === `.arc/reference/adr/${f}`) },
  { sense: "a test that names an old inbox on purpose (KEPT_INBOX_TESTS)", test: (m) => (m.term === "USER-INBOX" || m.term === "ATOMIC-INBOX") && m.file.startsWith(`${PKG}__tests__/`) && KEPT_INBOX_TESTS[m.file.slice(`${PKG}__tests__/`.length)] !== undefined },
  { sense: "reviewed site (exact entry)", test: (m) => EXACT.some((e) => e.file === m.file && m.context.includes(e.includes)) },
  {
    sense: "stored or machine-read token: a kind, code, schema key, flag or JSON value carrying the old term",
    test: (m) => m.kind === "vocab" && m.term === "work-unit" && tokenEmbedded(m) && !proseCompound(m),
  },
  { sense: "module path lib/work-unit/ (internal identifier)", test: (m) => /lib\/work-unit\//.test(m.context) && m.term === "work-unit/" },
  { sense: "test-tree folder __tests__/{unit,integration}/work-unit/ (internal identifier)", test: (m) => m.term === "work-unit/" && (m.file === `${PKG}src/lib/local-vitest-runner.ts` || /__tests__\/(unit|integration)\/work-unit\/|"work-unit\/[a-z0-9-]+-(contract|boundary|namespace)"|\.\.\/work-unit\//.test(m.context)) },
  { sense: "personal-store keys under work-unit/ in the store-boundary fixtures", test: (m) => m.term === "work-unit/" && /"work-unit\/(\.internal|one)\//.test(m.context) },
  { sense: "stored ref path <person>/USER-INBOX.md.<person> in tests", test: (m) => m.term === "USER-INBOX" && m.file.startsWith(`${PKG}__tests__/`) && /USER-INBOX\.md\.[a-z<$]|<person>\/USER-INBOX|reference\("personal\/inbox"\)/.test(m.context) },
  { sense: "stored personal-layout key scratch/work-unit/", test: (m) => /scratch\/work-unit/.test(m.context) },
  {
    sense: "stored Current Workflow value and the comparisons that read it",
    test: (m) => STORED_WORKFLOW_FILES.includes(m.file) && /^(?:prepare|integrate|verify)-work-unit$/.test(m.text),
  },
  { sense: "stored ref path (lib/store/registry.ts)", test: (m) => m.file === `${PKG}src/lib/store/registry.ts` && /INBOX/.test(m.term) },
  { sense: "SURFACE_NAME keeps the old spellings", test: (m) => m.file === `${PKG}eslint/architecture-imports.ts` && /INBOX/.test(m.term) },
  { sense: "kept USER-INBOX.md Markdown exclusion", test: (m) => MARKDOWN_EXCLUSION_FILES.includes(m.file) && m.term === "USER-INBOX" },
  { sense: "the personal inbox's stored Work Unit section name", test: (m) => m.text === "Work Unit" && /## Work Unit|"Work Unit"|'Work Unit'|section/.test(m.context) },
  { sense: "test-first naming the approach or the task-list marker", test: (m) => m.term === "test-first" && !TEST_FIRST_METHOD.test(m.context) },
  { sense: "dormant code a later removal deletes", test: (m) => DORMANT.some((re) => re.test(m.file)) },
];

/** Whether the term sits inside a longer token that the line quotes, or a flag, rather than in a sentence. */
function tokenEmbedded(m: Match): boolean {
  const idx = m.context.indexOf(m.text);
  if (idx < 0) return false;
  const before = m.context[idx - 1] ?? "";
  const after = m.context.slice(idx + m.text.length, idx + m.text.length + 2);
  return (/[\w.\-/]/.test(before) || /^[-_.][\w]/.test(after))
    && /(?:--|[`"'])(?:[a-z]+-)*work-units?(?:-[a-z]+)*\b|\b(?:[a-z]+-)+work-units?(?:-[a-z]+)*[`"']/.test(m.context);
}

/** Whether the match sits in an English compound such as "cross-work-unit" rather than a quoted machine token. */
function proseCompound(m: Match): boolean {
  return [...m.context.matchAll(/([`"'#/(]?)\b((?:[a-z]+-)*work-units?(?:-[a-z]+)*)\b/gi)].some(([, quote, word]) =>
    quote === "" && /^(?:(?:cross|off|out-of|per|multi|new|next|whole|between|[a-z]+-vs|[a-z]+-versus|[a-z]+-[a-z]+-per)-work-units?|work-unit-(?:shaped|scope|scoped|owned|level|of-this-commit))$/i.test(word!));
}

// ---------------------------------------------------------------------------------------------------------------
// Run

const coverage: Array<{ file: string; terms: string[] }> = [];
for (const file of files) {
  const cls = classify(file);
  if (cls === undefined) {
    if (!classes.has("coverage") || newTermsMode || excludedReason(file)) continue;
    const text = readText(file);
    if (text === null) continue;
    const hits = scanText(text, { vocab: true, path: true }, /\.md$/.test(file));
    if (hits.length > 0) coverage.push({ file, terms: [...new Set(hits.map((h) => h.term))] });
    continue;
  }
  if (cls === "source" || cls === "tests") {
    if (cls === "tests" && !isCode(file)) { if (classes.has("tests") && !newTermsMode) scanLines("tests", file, false); continue; }
    scanCode(cls, file);
    continue;
  }
  if (newTermsMode) {
    if (cls === "shipped" && /\.md$/.test(file)) {
      const text = readText(file);
      if (text === null) continue;
      const starts = lineStarts(text);
      const words = new RegExp(String.raw`\b(?:work(?:[ \t]+|-|${SOFT})items?|design(?:[ \t]+|-|${SOFT})units?)\b`, "gi");
      for (const m of text.matchAll(words)) {
        const idx = m.index ?? 0;
        const before = text[idx - 1] ?? "";
        const after = text[idx + m[0].length] ?? "";
        if (/[\w/.-]/.test(before) || /[\w/.-]/.test(after)) continue;
        const line = lineOf(starts, idx);
        newTermUses.push({ file, line, text: m[0].replace(/\s+/g, " "), context: contextLine(text, starts, line) });
      }
    }
    continue;
  }
  if (!classes.has(cls)) continue;
  scanLines(cls, file, cls === "shipped");
}

for (const m of matches) {
  for (const rule of ALLOW) if (rule.test(m)) { m.allowed = rule.sense; break; }
}
const inScope = (m: { file: string }): boolean => under.length === 0 || under.some((p) => m.file.startsWith(p));
const shown = matches.filter(inScope);
const reported = shown.filter((m) => !m.allowed);
const allowed = shown.filter((m) => m.allowed);

if (asJson) {
  process.stdout.write(`${JSON.stringify({ reported, allowed: showAllowed ? allowed : allowed.length, coverage, newTermUses, stats: {
    wsLiterals: stats.wsLiterals, wsLines: stats.wsLines.size, wsFiles: stats.wsFiles.size, bareLiterals: stats.bareLiterals,
  } }, null, 1)}\n`);
} else if (newTermsMode) {
  const lines = [`== Existing uses of the new terms (${newTermUses.length})`];
  for (const u of newTermUses) lines.push(`${u.file}:${u.line}\t${u.text}\t${u.context}`);
  process.stdout.write(`${lines.join("\n")}\n`);
} else {
const out: string[] = [];
out.push(`== Reported, outside the allow-list (${reported.length})`);
for (const m of reported) out.push(`${m.cls}\t${m.file}:${m.line}\t${m.term}\t${m.context.slice(0, 160)}`);
out.push("", "== Counts by class (reported)");
const byClass = new Map<string, number>();
for (const m of reported) byClass.set(m.cls, (byClass.get(m.cls) ?? 0) + 1);
for (const c of ALL_CLASSES) if (byClass.has(c)) out.push(`${c}: ${byClass.get(c)}`);
out.push("", "== Counts by term (reported)");
const byTerm = new Map<string, number>();
for (const m of reported) byTerm.set(m.term, (byTerm.get(m.term) ?? 0) + 1);
for (const [t, n] of [...byTerm].sort()) out.push(`${t}: ${n}`);
out.push("", `== Allow-listed by sense (${allowed.length})`);
const bySense = new Map<string, Match[]>();
for (const m of allowed) bySense.set(m.allowed!, [...(bySense.get(m.allowed!) ?? []), m]);
for (const [sense, ms] of bySense) {
  out.push(`${sense}: ${ms.length}`);
  if (showAllowed) for (const m of ms) out.push(`  ${m.cls}\t${m.file}:${m.line}\t${m.term}\t${m.context.slice(0, 140)}`);
}
if (classes.has("coverage")) {
  out.push("", `== Coverage: tracked files with an old term in no class (${coverage.length})`);
  for (const c of coverage.filter(inScope)) out.push(`${c.file}\t${c.terms.join(", ")}`);
}
if (classes.has("source")) {
  out.push("", "== Source literal statistics (vocabulary terms, path terms not split out)",
    `literals with whitespace: ${stats.wsLiterals} on ${stats.wsLines.size} lines in ${stats.wsFiles.size} files`,
    `literals without whitespace: ${stats.bareLiterals}`);
}
process.stdout.write(`${out.join("\n")}\n`);
}
```

## Landing step

Owed after the terminal merge and the integration workflow's post-merge cleanup. The integrating session runs it from
the primary checkout as its last act, or its handoff names the run as the next action (§ Execution rules 10). A rerun
repeats each step and changes nothing already done.

**Before the primary takes the merged base:** run `arc save` there and settle everything `arc status` lists under
`files` or `copies`. Then update it to the merged base and run `npm run build:fast`. Its next command rebuilds it from
no index. Check its old inbox files as the notice below tells every checkout's owner to.

1. **Sync.** `npx arc sync`, so the store holds what the designated remote holds.
2. **Write the two inbox lines and prove them.**
    - In `.arc/backlog/INBOX.PROJECT.md`, when the project inbox exists, the H1 `# Atomic Inbox` becomes
      `# Project Inbox`.
    - In the personal `INBOX.USER.md`, the opening note's `strategy-session-operations.md` § USER-INBOX pointer becomes
      § INBOX.USER.
    - Run `npx arc save`. It exits 0 even while an edit stays pending or refused, so read both records back with
      `Store.read` (`project-inbox/inbox` and `personal/inbox`) from a scratch `.mts` and go on only when each holds its
      new line.
3. **Take the inventory.** Write the script below to `packages/arc-framework/.scratch/landing-inventory.mts` and run it
   from `packages/arc-framework` with `npx tsx .scratch/landing-inventory.mts <checkout root> <identity>`. It takes one
   store version after step 2's writes, lists and reads every record at that version, and exits 1 when a listing or a
   record could not be read. Those are reported as not scanned, never as clean. It takes about two minutes.
4. **Sync again** with `npx arc sync`, and report the push result with the inventory. A failed, blocked or skipped push
   is reported, not passed over.

**Rehearsed read-only on 2026-12-10** at store version `e388f82caf`: 1,557 records scanned, none unread, no open
conflict, 2,343 matches. Outside this unit, whose own records are completed by then, the one executable pointer is
`local-review-default`'s verification task. Against a stand-in store, each failure is listed by name and never counted
as clean: a refused listing, an unreadable family, a listing that missed records, an entry diagnostic, a refused read
and a record with an open conflict.

```ts
/**
 * Landing step 3: list every renamed path or name that open stored records still hold, at one store version.
 * Run from packages/arc-framework: npx tsx .scratch/landing-inventory.mts <checkout root> <identity> > inventory.md
 * It writes no record and syncs nothing.
 */
import { pathToFileURL } from "node:url";
import type { Store } from "../src/lib/store/contract.js";
import { createStore } from "../src/lib/store/create.js";
import { createDefaultStorePorts } from "../src/lib/store/default-store-ports.js";
import { OwnerIdentitySchema, type RecordReference } from "../src/lib/store/identity.js";
import type { ListInput, StoreRecord } from "../src/lib/store/read.js";

const VERBS = "activate|archive|deactivate|decompose|integrate|park|prepare|promote|reopen|resume|verify|init|classify|clean";
/** Old path or name, and what it is now. */
const TERMS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\barc wu\b(?: reconcile)?|(?<![\w-])wu reconcile\b/g, "arc design-unit reconcile"],
  [/USER-INBOX/g, "INBOX.USER"],
  [/ATOMIC-INBOX/g, "INBOX.PROJECT"],
  [/(?<=^|\n)# Atomic Inbox\b/g, "# Project Inbox"],
  [/reference\/briefs\b|(?<![\w./-])briefs\//g, "reference/agent-briefs/"],
  [/templates\/arc\/work-unit\b/g, "templates/arc/design-unit"],
  [/(?<!adr-019-)work-unit-lifecycle/g, "design-unit-lifecycle"],
  [new RegExp(`\\b(?:${VERBS})-work-unit\\b(?:\\.md)?`, "g"), "the same name ending in -design-unit"],
  [/\btest-first\.md\b|\btest-first(?=`? method\b)|(?<=methods\/)test-first\b|(?<=^\s*- )test-first$/gm, "test-sequencing"],
];
/** Lines that hold a stored name, which keeps its spelling. */
const KEPT = [/^\s*- \*\*Current Workflow:\*\*/, /\bworkflow: `?(?:prepare|integrate|verify)-work-unit\b/];
const KINDS = new Set(["work-item/meta", "work-item/draft", "work-item/spec", "work-item/notes", "work-item/task-list",
  "work-item/companion", "work-item/description", "work-item/inbound", "cohort/document", "project-inbox/inbox"]);

export interface Match { record: string; owner: string; state: string; line: number; text: string; now: string; executable: boolean; context: string }
export interface Inventory { version: string; scanned: number; matches: Match[]; failures: string[]; review: string[] }

const name = (r: RecordReference): string =>
  `${r.owner.name} · ${r.kind.split("/")[1]}${r.key === undefined ? "" : ` · ${typeof r.key === "string" ? r.key : JSON.stringify(r.key)}`}`;
const inScope = (r: RecordReference): boolean => KINDS.has(r.kind) || r.kind.startsWith("personal/") && !r.kind.endsWith("conflict-record");

/** Take the inventory at one store version, reporting every listing or record it could not read. */
export async function takeInventory(store: Pick<Store, "version" | "list" | "read">, identity: string): Promise<Inventory> {
  const at = await store.version();
  if (at.status === "refused") throw new Error(`The store has no readable version: ${at.refusal.condition}`);
  const asOf = at.result;
  const failures: string[] = [], review: string[] = [], matches: Match[] = [], records: StoreRecord[] = [];
  const queries: ListInput[] = [
    { family: "work-item", asOf, filter: { locations: ["active", "planned", "provisional"] } },
    { family: "cohort", asOf }, { family: "project-inbox", asOf },
    { family: "personal", asOf, owner: OwnerIdentitySchema.parse({ type: "person", name: identity }) },
  ];
  for (const query of queries) {
    const listing = await store.list(query);
    if (listing.status === "refused") { failures.push(`Family ${query.family}: the listing was refused. ${listing.refusal.condition}`); continue; }
    if (listing.result.status === "absent") continue;
    if (listing.result.status === "unreadable") { failures.push(`Family ${query.family}: unreadable. ${listing.result.condition}`); continue; }
    if (listing.result.missed) failures.push(`Family ${query.family}: the listing missed records, so it is incomplete.`);
    for (const d of listing.result.diagnostics) failures.push(`Family ${query.family}, record ${d.key}: ${d.kind}. ${d.condition}`);
    records.push(...listing.result.records);
  }
  const subject = new Map<string, { owner: string; state: string }>();
  for (const { reference, fields, placement } of records) {
    if (reference.kind !== "work-item/meta" && reference.kind !== "work-item/record") continue;
    const f = (fields ?? {}) as { owner?: string | null; state?: string | null };
    const place = placement?.kind === "backlog" ? placement.commitment : placement?.kind;
    subject.set(reference.owner.name, { owner: f.owner ?? "unassigned", state: [f.state, place].filter(Boolean).join(", ") });
  }
  let scanned = 0;
  for (const { reference, placement } of records) {
    if (!inScope(reference) || reference.kind === "cohort/document" && placement?.kind === "completed") continue;
    const read = await store.read({ reference, asOf });
    if (read.status === "refused") { failures.push(`Record ${name(reference)}: could not be read. ${read.refusal.condition}`); continue; }
    scanned++;
    if (read.result.conflicts.length > 0) review.push(`${name(reference)}: ${read.result.conflicts.length} open conflict(s); the other side is not scanned`);
    const who = reference.owner.type === "person" ? { owner: reference.owner.name, state: "personal" }
      : reference.owner.type === "work-item" ? subject.get(reference.owner.name) ?? { owner: "unknown", state: "unknown" }
      : { owner: "shared", state: reference.owner.type };
    const { content } = read.result, lines = content.split("\n");
    for (const [pattern, now] of TERMS) for (const found of content.matchAll(pattern)) {
      const line = content.slice(0, found.index).split("\n").length, context = lines[line - 1]!;
      if (KEPT.some((kept) => kept.test(context))) continue;
      const executable = reference.kind === "work-item/task-list" && /`?\[ \]`?/.test(context);
      matches.push({ record: name(reference), ...who, line, text: found[0], now, executable, context: context.trim() });
    }
  }
  return { version: asOf, scanned, matches, failures, review };
}

/** Render the inventory, executable task-list pointers first and nothing unread counted as clean. */
export function render(i: Inventory): string {
  const out = [`Store version \`${i.version}\`; ${i.scanned} records scanned, ${i.matches.length} matches.`, ""];
  const section = (title: string, rows: string[]): void => { out.push(`## ${title} (${rows.length})`, "", ...(rows.length > 0 ? rows : ["None."]), ""); };
  section("Not scanned or incomplete", i.failures.map((f) => `- ${f}`));
  section("Open conflicts, for their owners to review", i.review.map((r) => `- ${r}`));
  const executable = i.matches.filter((m) => m.executable);
  section("Executable task-list pointers", executable.map((m) => `- ${m.record} (${m.owner}; ${m.state}), line ${m.line}: \`${m.text}\` is now ${m.now}`));
  const rest = new Map<string, Match[]>();
  for (const m of i.matches) if (!m.executable) rest.set(m.record, [...(rest.get(m.record) ?? []), m]);
  section("Other references, by record", [...rest].sort(([a], [b]) => a.localeCompare(b)).map(([record, ms]) =>
    `- ${record} (${ms[0]!.owner}; ${ms[0]!.state}): ${[...new Set(ms.map((m) => m.text))].map((t) => `\`${t}\` at ${ms.filter((m) => m.text === t).map((m) => m.line).join(", ")}`).join("; ")}`));
  return out.join("\n");
}

if (import.meta.url === pathToFileURL(process.argv[1]!).href) {
  const [root, identity] = process.argv.slice(2);
  if (root === undefined || identity === undefined) throw new Error("Usage: landing-inventory.mts <checkout root> <identity>");
  const result = await takeInventory(createStore(createDefaultStorePorts({ checkoutRoot: root })), identity);
  console.log(render(result));
  if (result.failures.length > 0) process.exitCode = 1;
}
```

### Landing notice

Send it with the inventory to the records' owners, every live session and every checkout's owner.

> **ARC's renames have landed.** "Work unit" is now "design unit", and either a design unit or an Errand is a "work
> item". `arc wu reconcile` is `arc design-unit reconcile`. The personal inbox is laid as
> `.arc/user/<identity>/INBOX.USER.md` and the project inbox as `.arc/backlog/INBOX.PROJECT.md`. The briefs are in
> `reference/agent-briefs/`, the lifecycle workflows in `design-unit-lifecycle/` under names ending in
> `-design-unit.md`, and the `test-first` method is `test-sequencing`. Stored values such as
> `Current Workflow: prepare-work-unit` and the inbox's `## Work Unit` section keep their names.
>
> **Every checkout**
>
> 1. Before updating, run `arc save` and settle anything `arc status` lists under `files` or `copies`. Do the same
>    before running an older build in an updated checkout.
> 2. Update. The first command on the new build rebuilds the checkout.
> 3. Check each old inbox file (`USER-INBOX.md`, `ATOMIC-INBOX.md`) that `arc status` lists under `files`. If one is
>    held because the store's evidence was incomplete, resolve the condition it reports and run any command first. Copy
>    any edit it holds into the inbox's new file.
> 4. Run `arc save`, which also clears the rebuild's changed marks on the files it accepts. Delete an old file only once
>    `arc status` lists nothing under `files` or `copies` for the new one.
> 5. Removing or closing a checkout refuses while its index is in a format the remover's build does not read. From an
>    updated checkout, wait until the other one has updated and run a command. From an older one, update your own first.
>
> **Live sessions:** update a checkout between sessions, and start fresh rather than recovering when the session's
> recovery seed predates the update.
>
> **Owners of open records:** the inventory lists the old names your records hold.
>
> - Update an executable task-list pointer before that unit's verification, and any other current reference when you
>   next work the record. Leave dated history as written.
> - Leave frozen or bound text as written: a completed task's Goal, or a parent task's Goal under a bound delivery plan.
>   If such a reference is still followed, correct it forward through `amend-design`.
> - A record listed with an open conflict needs your review, since only one side was scanned.
> - A record held only in a clone that has not synced is not in the inventory: check it with the same patterns.
>
> **Every other identity:** your personal records are not visible from this clone. Update your inbox's opening note to
> point to § INBOX.USER, and check your records with the same patterns.
>
> **Other installations:** `arc update` installs each renamed file at its new path and keeps a Configurable one at its
> old path for review. By hand:
>
> - For `classify-work-unit.md` and `test-first.md`, carry only your own content onto the new default: the override
>   section's body under the new `## <new-name>.override` heading, its `override-active` and `override-mode`
>   frontmatter, and the link definitions the body uses, renaming any label the default already defines.
> - For `AGENT-BRIEF.PROJECT.md`, carry the old file's content to `reference/agent-briefs/`.
> - Delete the old paths.
> - Update your own references to a renamed path or method: `arc.methods` entries, `related:` lists, links, documents
>   copied from a starter template, check selectors in `arc-checks.yml`, and your inbox's opening note.

## ADR number

The next free ADR number at `6ba21605e7` is 044: the last ADR is `adr-043-reuse-git-answers-within-one-command.md`.

## Existing uses of the new terms

**The CLI at `6ba21605e7`** (task 1.1.c): 113 uses of "work item" or "design unit" in source literals with whitespace,
all "work item"; no literal says "design unit" yet. A read-only lookup traced which kinds reach each message; its
verdicts are checked against the guard each cites. Each batch applies the outcome to the entries 1.1.d assigns it.

- **Becomes "design unit"** (20), where only a design unit reaches the message: `cli.ts` 1581;
  `handlers/lifecycle-publication-boundary.ts` 39, 68; `lib/cli-help-summaries.ts` 16; `lib/decompose/check-homes.ts`
  27; `lib/decompose/removal-cohorts.ts` 20, 27; `lib/delivery/repository-entry.ts` 68; `lib/inbox/retirement.ts` 25;
  `lib/layout/schema.ts` 174, 180, 183, 187; `lib/session-init/missing-worktree-store.ts` 36;
  `lib/store/kinds/lineage/check.ts` 28, 65; `lib/store/kinds/meta/inbound-held-rule.ts` 24;
  `lib/store/projection/container-ownership.ts` 131; `lib/store/projection/stub-mint.ts` 101;
  `scripts/review-gate/runtime/hosted-invocation.ts` 44. Among them are the `arc locus release` help in `cli.ts` and
  `cli-help-summaries.ts`, since release refuses a checkout without a work-unit marker (`runLocusRelease`), and
  `checkDecomposeHomes`, since `resolveHome` refuses an Errand.
- **Stays, meaning the family** (20): `cli.ts` 1588, 1600; `handlers/errand.ts` 327, 330, 424;
  `lib/cli-help-summaries.ts` 14; `lib/decompose/check-written-edges.ts` 88; `lib/git/in-flight-store.ts` 143;
  `lib/inbox/lists.ts` 107, 119; `lib/layout/schema.ts` 189, 191; `lib/session-init/missing-worktree-store.ts` 30;
  `lib/store/projection/adoption-claim.ts` 61; `lib/store/projection/desired-paths.ts` 95;
  `lib/store/projection/view-status.ts` 34, 35; `lib/store/ref/namespace-admission.ts` 55; `lib/store/slug-history.ts`
  59; `scripts/review-gate/runtime/review-policy-context.ts` 13.
- **Stays, naming a store concept** (46), a record kind, owner type, primary, generation, UID or folder: `cli.ts` 261,
  262; `lib/decompose/edge-facts.ts` 81; `lib/decompose/source-facts.ts` 30; `lib/errand/abandon-runtime.ts` 236;
  `lib/inbox/errand-adoption.ts` 85; `lib/inbox/lists.ts` 54, 120; `lib/inbox/mover.ts` 58; `lib/inbox/retirement.ts`
  22; `lib/session-init/orphan-store-candidates.ts` 54; `lib/store/commands.ts` 93, 102;
  `lib/store/kinds/meta/reference-rules.ts` 38; `lib/store/kinds/review/evidence-root-selection/key.ts` 9;
  `lib/store/lookup.ts` 38; `lib/store/projection/admission-selection.ts` 36; `lib/store/projection/adoption-claim.ts`
  60; `lib/store/projection/adoption-intent.ts` 35; `lib/store/projection/adoption-target.ts` 54;
  `lib/store/projection/archived-owners.ts` 19; `lib/store/projection/container-ownership.ts` 98, 99, 102, 103;
  `lib/store/projection/stub-adoption.ts` 14; `lib/store/projection/view-selection.ts` 115, 127, 128;
  `lib/store/projection/view-settings.ts` 24; `lib/store/read.ts` 28; `lib/store/ref/write-build.ts` 213, 214;
  `lib/store/ref/write-rename.ts` 79; `lib/store/review-root-repair-view.ts` 77, 78, 81, 82; `lib/store/slug-history.ts`
  59; `lib/work-unit/locus-ports.ts` 11; `scripts/integration/checkpoint-composition.ts` 1476;
  `scripts/integration/merge-composition.ts` 305; `scripts/review-gate/core/in-flight-state-schema.ts` 8;
  `scripts/review-gate/core/operation-state-schema.ts` 58; `scripts/review-gate/core/review-operation-reference.ts` 13;
  `scripts/review-gate/runtime/adversarial-record-command.ts` 34.
- **Stays, reachable by either kind** (23): review records, integration checkpoints, ended owners, and linked branches,
  which an Errand also holds: `handlers/candidate-mutation-owner.ts` 206; `handlers/review.ts` 3256, 3257;
  `lib/store/kinds/review/access-shared.ts` 48, 63, 96, 108; `lib/store/kinds/review/decision/check.ts` 25;
  `lib/store/kinds/review/evidence/result-check.ts` 18, 19; `lib/store/ref/sync-ended-conflicts.ts` 36;
  `lib/work-unit/verbs/activation-branch-plan.ts` 51; `scripts/integration/checkpoint-store.ts` 174, 193;
  `scripts/review-gate/hosts/local/in-flight-state-store.ts` 74; `scripts/review-gate/hosts/local/live-context.ts` 38;
  `scripts/review-gate/hosts/local/stored-result-reader.ts` 47;
  `scripts/review-gate/policy/pre-publication-composition.ts` 683;
  `scripts/review-gate/runtime/continuation-invocation.ts` 65; `scripts/review-gate/runtime/hosted-invocation.ts` 33,
  43; `scripts/review-gate/runtime/review-work-unit.ts` 31.
- **Stays, dormant** (4): `lib/store/in-repo/backend.ts` 78, 126; `lib/store/in-repo/transient-common.ts` 53.

**Shipped prose at `5ee2a6ef06`** (task 4.1): 34 uses in the package copy, at the same places in `.arc/` apart from
`03_configure-external-integration.md`, which only the package holds, and `02_define-project.md` line 153.

- **Reworded, generic** (6): `DEV-RULES.ARC.md` 402, 432; `deactivate-design-unit.md` 101; `decompose-design-unit.md`
  73; `02_define-project.template.md` 155; `session-loop.md` 54.
- **Stays, meaning the family** (25): `strategy-concurrent-work.md` 279; `strategy-configurability-architecture.md` 245,
  246 (2), 268, 270, 271; `strategy-file-classification.md` 101; `strategy-session-operations.md` 136, 635, 688;
  `strategy-state-storage.md` 11, 33, 34, 86; `strategy-work-organization.md` 515, 625, 643, 940, 948, 1071, 1083;
  `route-discovered-work.md` 203; `DEV-RULES.ARC.md` 501; `run-errand.md` 103.
- **Stays, a name** (3): the `arc design-unit reconcile` command in `integrate-design-unit.md` 469 and
  `resume-design-unit.md` 55, and "Azure DevOps Work Items" in `03_configure-external-integration.md` 26.

## Enumerations

**Segment 1 at `6ba21605e7`** (task 1.1.d), from the check's source run with vocabulary terms, plus `wu` command and
literal sites in source and tests. A literal's path or name term (an inbox, the briefs folder, a renamed workflow or
method, `test-first`, the moved folders) stays for its Phase 2 or 3 task, so it is not counted here. Allow-listed
vocabulary matches are kept and not assigned: 30, of which 10 are dormant `lib/store/in-repo/` text, 8 are the `Work
Unit` section name, and 12 are machine-read tokens such as `--work-unit`.

| Task  | Area                                                                                      | Sites | Files | New-term entries |
| ----- | ----------------------------------------------------------------------------------------- | ----- | ----- | ---------------- |
| 1.2   | `wu` command and literals, source and tests                                               | 111   | 44    | 0                |
| 1.3.a | `lib/work-unit/`                                                                          | 125   | 45    | 2                |
| 1.3.b | `lib/store/`, `lib/layout/`, `lib/active/`                                                | 72    | 36    | 58               |
| 1.3.c | `handlers/lifecycle.ts`, `handlers/start.ts`, `commands/start.ts`, `commands/active/`     | 64    | 5     | 0                |
| 1.4.a | `lib/session-init/`, `commands/agenda/`, `lib/locus/`                                     | 73    | 28    | 3                |
| 1.4.b | `lib/status/`, `commands/status/`, `lib/recover/`, `lib/handoff/`, `lib/compaction-seed/` | 36    | 16    | 0                |
| 1.5.a | `scripts/review-gate/`, `scripts/integration/`, `handlers/review.ts`                      | 100   | 31    | 20               |
| 1.5.b | `lib/delivery/`, `lib/git/`, `handlers/release/`, the candidate handlers                  | 34    | 14    | 3                |
| 1.5.c | `lib/errand/`, `lib/decompose/`                                                           | 26    | 10    | 7                |
| 1.6.a | `cli.ts`, `lib/cli-help-summaries.ts`, `lib/cli-help-content.ts`                          | 81    | 3     | 7                |
| 1.6.b | every other file under `src/`                                                             | 100   | 41    | 13               |
| Total |                                                                                           | 822   | 273   | 113              |

A literal that both carries a `wu` site and a vocabulary term counts once per match, under each task that owns it.

**Segment 2 at `b8216fc208`** (task 2.1), from the check's path-and-name run over every surface class. Each site goes to
the task that owns its family, which applies spec § 1 and § 7 occurrence by occurrence and lists what it keeps
(§ Execution rules 4). Allow-listed path matches are kept and not assigned: 316, of which 26 joined at this enumeration:
the test folders and store-key fixtures under `work-unit/`, the stored ref paths and dormant-code tests that name
`USER-INBOX.md`, and `shapeForFile`.

| Task  | Family                                                                                  | Sites | Files |
| ----- | --------------------------------------------------------------------------------------- | ----- | ----- |
| 2.2   | the inboxes' laid names in layout, setup, view and status source, and the tests of them | 195   | 84    |
| 2.3.a | inbox error and help text, and the tests that pin it                                    | 22    | 10    |
| 2.3.b | § USER-INBOX and its pointers                                                           | 9     | 7     |
| 2.3.c | the other inbox references, `# Atomic Inbox` and the fixtures                           | 92    | 37    |
| 3.1   | `reference/briefs/` and `briefs/`                                                       | 139   | 62    |
| 3.2   | `test-first` naming the method                                                          | 43    | 16    |
| 3.3   | `classify-work-unit` and `clean-work-unit`                                              | 264   | 47    |
| 3.4   | `templates/arc/work-unit/`                                                              | 46    | 27    |
| 3.5   | `work-unit-lifecycle/` and the lifecycle workflow names                                 | 1,579 | 278   |
| Total |                                                                                         | 2,389 | 463   |

- 2.2's 187 test sites include tests that name the store's own key `USER-INBOX.md`, which stays with the stored ref
  path, beside those that open or list a laid inbox; 2.2 decides each.
- 384 of 3.5's sites are bare workflow names in source and tests, most of them stored `Current Workflow` values or
  recorded workflow IDs that keep their spelling; 3.5 decides each.
- Internal-dev lines: 23 for 2.3, 2 for 3.1, 6 for 3.2, 3 for 3.3 and 49 for 3.5. A name inside a dated statement stays
  (spec § 7).

**Segment 3 at `2acf47050b`** (task 4.1), from the check's shipped-file run with vocabulary terms. The check had first
allowed hyphenated English compounds such as "cross-work-unit" as machine-read tokens; it now reports them, and they are
counted here.

| Task  | Files                                                                     | Package sites | `.arc/` sites |
| ----- | ------------------------------------------------------------------------- | ------------- | ------------- |
| 4.2.a | the briefs                                                                | 18            | 18            |
| 4.2.b | rules, READMEs, templates, skills, hooks, shipped scripts, configuration  | 130           | 96            |
| 4.3.a | the design-unit lifecycle workflows                                       | 216           | 216           |
| 4.3.b | the planning stages, `process-task-loop`, the session-lifecycle workflows | 114           | 114           |
| 4.3.c | the supplemental and initial-setup workflows                              | 62            | 60            |
| 4.4   | the methods                                                               | 196           | 196           |
| 4.5.a | `strategy-work-organization.md`                                           | 170           | 170           |
| 4.5.b | the concurrent-work, session, planning-module and team strategies         | 184           | 184           |
| 4.5.c | the remaining strategies and the index                                    | 78            | 78            |
| Total |                                                                           | 1,168         | 1,132         |

The root `README.md` has one site, for 5.2. A § pointer or link fragment to a renamed heading went with the batch that
renamed the heading: `assess-boundary-fit.md`'s § WU sizing standard and the pointers to § Work Unit State with 4.5.

## Verification

**Subject:** `03c1d7a5d2` against merge base `6ba21605e7`, target
`sha256:37fb01d4084398d0303752cc6a0b7345f4a4bb593e0c7856b847f8a2baad8cdd`, 816 files and 11,331 changed lines. The sizing
check returned `consider-chunks`. The author's walk took the change in four scopes that cover every file, with the
consumer of each renamed path, name and command checked across them:

- the CLI's text, command group and path literals, with their tests: 478 files, one of them audit configuration;
- the inbox names and the index format: 111 files;
- the shipped files in both copies, with the recipe and manifest: 212 files;
- the convention, the ADRs and this repository's own documents: 15 files.

The independent pass takes the whole target with one reviewer. It checks criteria rather than every file's body, most
hunks are plain substitutions a filter removes, and the scopes share the renamed names, so a split would mostly add seams.

**Final subject:** `209215215e`, after the independent pass's fixes, target
`sha256:28c5b4e45d34e1d8a088ab1cc82cdfef97c0c28fa0955dbfcb375d0a02150338`, 816 files and 11,340 changed lines. Sizing
again returns `consider-chunks`; the fixes fall in the first two scopes above, so the author walk keeps them.

**Author check.** Findings, each approved by the Owner on 2026-12-10 before its commit:

- Labels padded for "Work unit:" no longer lined up beside "Design unit:" (12:03 pm CT). `5603e39bea`, with
  `46ad9f446d` restoring the cohort rename line, which the first commit had widened too (12:49 pm CT).
- ADR-044 still read Proposed, which `lint:adr:status` refuses at the merge gate (12:49 pm CT). `54f80b970b`.
- The identifier and stored-name rename this unit leaves out had no owner (12:49 pm CT). `internal-naming` is planned
  for it.
- Spec § Testing's removal check against an index of another format was missing (1:05 pm CT). `03c1d7a5d2`; the case
  fails with the format put back to 3.

**Independent pass 1 of 2** over `03c1d7a5d2`, recorded with `arc review adversarial record` under `verification`. Seven
findings: one major and six minor after source verification. Dispositions approved by the Owner on 2026-12-10 at 1:30 pm
CT, with no second pass:

- **Fixed:** two messages that still said "work-unit", which the check's token sense had allowed, and a cohort refusal
  that left Errands out (`1d1c03fdc4`); an inbox test that never read the edit it protects (`209215215e`); and the
  check's two broad senses, now narrower (§ Leftover-term check). All 96 matches those senses allowed were read, and the
  two messages were the only leftovers.
- **Deferred:** stale install-manifest hashes (personal inbox entry `0bba96d7`) and a claim remedy that gives Errands
  the design-unit command (`a8b0f01c`). Both are the same on `main`.
- **Rejected:** restoring the old `ATOMIC-INBOX.md` name in four seed tests. No code writes that file, and the
  `surface-names` lint refuses the name outside the layout resolver.

**Criteria report** at design-unit scope, over the flat Success Criteria (no Delivery Plan). Span: the diff
`6ba21605e7..209215215e` and the complete design-unit tree at `209215215e`, with no boundary-order deviation. Each entry
gives its locus, digest and state:

1. `Success Criteria > 1`, `sha256:0a319f39e40cdbf960b40d711f3c961f0260271c55bbe469e9d3464a12109a9f`, `[x]`. All 206
   help pages read at `209215215e` keep one old term, `review status --work-unit <slug>`, a flag the spec keeps among
   the machine-read names. `arc wu` is an unknown command, and `arc design-unit reconcile --help` lists `arc wu
   reconcile`'s `--apply` and `--json`; the tests that drive it pass. Output and refusals: criterion 5's check, after
   the independent pass's two messages.
2. `Success Criteria > 2`, `sha256:06cdb92dcb7f6aad235f19fe2301fe1e2bbeeab2fedb60ef94e15d7eddefd5e5`, `[x]`. The three
   renamed folders hold 7, 4 and 13 files in each copy and the old ones none; the inbox seed is
   `templates/user/INBOX.USER.md` with no `USER-INBOX.md`. `init-recipe.json` and the install manifest name no old path,
   and `framework-sync.test.ts` passes.
3. `Success Criteria > 3`, `sha256:ac78831b56b56c1220271379f9b975fb528d5ed0b6ef794a0c3dcbc608febfc4`, `[x]`. The
   projection index format moves from 3 to 4, so the first projecting command rebuilds from no index. The regeneration
   tests in `materialization.test.ts`, now reading the held edit through a refused listing, and `removal-check.test.ts`,
   with an index of another format, pass. This checkout lays `.arc/user/andrew/INBOX.USER.md` and
   `.arc/backlog/INBOX.PROJECT.md`.
4. `Success Criteria > 4`, `sha256:44dff011281dda3deced139010695d8a3a9c4d45096a239fc991c56962f2d6b9`, `[x]`.
   `strategy-file-classification.md` states the rule, the no-qualifier cases and the explorer sort; ADR-044 is Accepted
   (2026-12-10); ADR-021 carries its 2026-12-10 amendment; ADR-022's § Coordination names `naming-conventions` and its
   2026-12-10 amendment declines `MEMORY.USER`.
5. `Success Criteria > 5`, `sha256:873c006b4e187db1a1be7c7d4d563a0b4e67455aecf6cfbf83fa4ead7cf13dbe`, `[x]`. At
   `209215215e`: 0 reported, 857 allowed in 20 senses, coverage 0. The output is in task 6.1's verification record.
6. `Success Criteria > 6`, `sha256:e2364ea9501c9b9d1ac9083060640bf4f1f042cbe61e81453040fe22415c5c12`, `[x]`. CI run
   `48644235871` at `209215215e`, with no diagnostic inputs, passed on its second attempt, which reran only E2E shard 3
   after three 30 s time-limit failures in the first: two in `candidate-lineage-settlement.e2e` and one in
   `integrate-base-movement.e2e`. The change is wording, paths and one command name. The one persisted-format change is
   the projection index format, a local index each checkout rebuilds, and no stored schema literal changed, so no stored
   data is migrated. The platform runs attribute no failure to this unit (§ Deferred review).
7. `Success Criteria > 7`, `sha256:5593b9f1ac7e795d091c38cf2074ed0f1542f562232da3a19ee68e48905a962c`, `[x]`. The forced
   merge gate at `209215215e` passed 24 checks, and run `48644235871` ran the 4 CI-only ones.
8. `Success Criteria > 8`, `sha256:6e3400fca90dcb0c0f525a97a0a95374806d40ee0e68fea7e2323786a1b6f82f`, `[x]`. The
   criteria above hold and every gate passed. The base conflict with #1501 is settled at integration (§ Deferred
   review).

Summary: 8 met, none superseded, no gap.

**Delivery integrity.** The leftover-term check fails when an old term survives outside its allow-list, as it did for
the two messages before their fix, and the end-to-end refusal of `arc wu`, `framework-sync.test.ts` and the regeneration
tests fail when a rename or a rebuild is missed. The inbox regeneration is proven by tests and in this checkout, not yet
in another project's update. The one part of the original intent left out, renaming identifiers and stored names, is
owned by the planned design unit `internal-naming`; the `MEMORY.USER` rename was declined, not deferred.

## Design review

The draft's adversarial review loop: design review (`draft-readiness`), cap 2 at `Heavy`, fold verification on. Each
pass is recorded with `arc review adversarial record`; the record carries the full disposition set and accounts.

### Pass 1 — 2026-12-01

- **Evaluator:** headless Codex `gpt-6.2-astra` at `xhigh`, fresh context on a disposable clone at `c2d3569eb3`.
- **Result:** 1 critical, 9 major, 4 minor after source verification; the reviewer graded F2 and F3 critical and F11
  major. All fourteen fixed: seven new-design folds (F1, F3, F4, F6, F7, F8, F10) and seven local corrections.
- **Shared causes:** stored and machine-read names (F1, F3, F4, F6); hand-listed surfaces (F2, F5, F9, F11, F12,
  F14); prior meanings of the new terms (F2, F10).
- **Owner decisions:** option (a) — stored and machine-read names keep their spelling until the identifier rename, and
  `## Work Unit` renames behind a landing check; the re-lay landing step, with project-manager.ARC's read that the
  manual step stands and the code trigger is captured (`849c6482`).
- **Outside the draft:** the sequencing constraint in `cohort-doc-conventions.md`; inbound entry `c2bc1569` to
  `goal-aware-direction`; capture `277c8de7` for the three workflows with no install entry.
- **Author fold grounding:** one correction (the generic "work item" citation's section).
- **Stop reason:** none; the Owner approved pass 2 with the recommendations.
- **Kept files** (evaluator run folder): `draft-review-pass1-prompt.md`, `draft-review-pass1.md`,
  `draft-pass1-reviewed.md`, `draft-pass1-folded.md`.

### Pass 2 — 2026-12-01 (limit reached; loop ended as re-entered)

- **Evaluator:** as pass 1, with pass 1's findings and fixes as context.
- **Result:** 1 critical, 6 major, 2 minor, each confirmed at the reviewer's grade. Four of the seven material findings
  came from pass 1's new-design folds, three needing new design again, mostly at the landing: the sign the loop was
  designing rather than reviewing. The Owner accepted the re-entry offer for the landing locus.
- **Shaping decisions (Owner):** `## Work Unit` keeps its name with the other stored and parsed names, since every
  checkout's build writes the one shared personal inbox record (F1, F3); a layout identity in the projection settings
  re-lays every checkout through the existing reprojection, replacing the manual step and folding capture `849c6482`
  (F5); a folder's `README.md` takes no qualifier (F7). project-manager.ARC informed of the re-lay change.
- **Local corrections:** sessions update between sessions (F2); the manual update covers method-override values and
  moved methods' fields (F4); each segment carries its pinning tests (F6); the live status-file admission rule named
  (F8); the cohort summary (F9).
- **Proportionality:** re-run over the layout identity; proportionate.
- **Kept files:** `draft-review-pass2-prompt.md`, `draft-review-pass2.md`, `draft-pass2-reviewed.md`,
  `draft-pass2-folded.md`.
- **Next:** readiness again, then a fresh loop with a fresh cap, taking both passes' findings as context.

### Fresh loop, pass 1 — 2026-12-01

- **Evaluator:** as before, with the ended loop's findings (not its fixes) as context.
- **Result:** 7 major and 3 minor, all confirmed; F1 graded major (reviewer: critical) and F6 minor (reviewer: major).
  The layout identity withstood. Only F1's fix is new design, so this is not the non-convergence pattern.
- **Shared causes:** places a renamed name is stored that the draft did not list (F1, F3, F4, F6, F10), answered with
  two surface classes, this repository's install manifest and stored records split by who can write them; rule text
  narrower than existing practice (F2, F5, F9).
- **Owner decisions:** the `extend` → `augment` rename is dropped, since its one reason went with ADR-038's retirement
  of Extensions (`b83bd954` dismissed); an open unit's task list keeps its `verify-work-unit.md` pointer until its own
  session updates it, and the landing notice names those units.
- **Kept files:** `draft-review-loop2-pass1-prompt.md`, `draft-review-loop2-pass1.md`,
  `draft-loop2-pass1-reviewed.md`, `draft-loop2-pass1-folded.md`.
- **Stop reason:** none; the Owner approved pass 2.

### Fresh loop, pass 2 — 2026-12-01 (limit reached; loop ended as cap-exhausted)

- **Result:** 4 major and 2 minor, each confirmed at the reviewer's grade, all from earlier fixes; only F2's fix is new
  design. Material findings across the four looks: 10, 7, 7, 4, with no critical since the re-entry.
- **Owner decisions:** an index recorded without the layout identity reads as a different layout, so existing indexes
  stay usable and reproject (F2); the inbox note's short-lived pointer mismatch on an older checkout is accepted (F6);
  stop at the limit rather than run an over-limit pass, since `create-spec` reviews the design again.
- **Local corrections:** the edit-rights boundary for task lists (F1); every project-owned reference in the hand update
  (F3); a reference-only leftover check over internal-dev records (F4); files whose folder names their subject (F5).
- **Kept files:** `draft-review-loop2-pass2-prompt.md`, `draft-review-loop2-pass2.md`,
  `draft-loop2-pass2-reviewed.md`, `draft-loop2-pass2-folded.md`.

## Spec review

The spec's adversarial review loop: `spec-finalization`, cap 2 at `Heavy`, fold verification on, rubric `spec-review`
with `assess-design-proportionality`, `design-audit` and `source-grounding` at `8e7757afc8`.

### Pass 1 — 2026-12-01

- **Evaluator:** headless Codex `gpt-6.2-astra` at `xhigh`, fresh context on a disposable clone at `8e7757afc8`, prior
  findings omitted.
- **Result:** 1 critical, 11 major, 5 minor after source verification; F13 graded minor (reviewer: major). All
  seventeen fixed: two new-design folds and fifteen local corrections.
- **New design (Owner):** the in-repo backend and `shapeForFile` keep the pre-flip inbox names, since they read only
  pre-flip trees (F6); every stored-record rewrite moves to one re-runnable landing step after the merge, so the
  branch changes tracked files only (F8).
- **Shared causes:** commitments the draft recorded that the spec dropped or narrowed (F2, F3, F5, F11, F12); a check
  and site lists narrower than the surface (F1, F7, F16).
- **Author fold grounding:** the pending removal named (`removeObsoleteProjectionPaths`); the load-set stop narrowed to
  unexplained divergence; activation's base-tip claim narrowed to detached or on-base checkouts; the test folder
  corrected to `packages/arc-framework/__tests__/`; the ADR-021 alternatives worded from capture `7ee7c50c`.
- **Stop reason:** none; the Owner approved pass 2.
- **Kept files** (evaluator run folder): `spec-review-pass1-prompt.md`, `spec-review-pass1.md`,
  `spec-pass1-reviewed.md`, `spec-pass1-folded.md`.

### Pass 2 — 2026-12-01 (limit reached; loop ended as re-entered)

- **Evaluator:** as pass 1, on a fresh clone, with pass 1's findings and fixes as context.
- **Result:** 1 critical, 11 major, 3 minor after source verification; F13 graded minor (reviewer: major). Material
  findings held at 12 with a critical again; 8 trace to pass 1's fixes, 3 of them to its new-design folds.
- **F1 reverts pass 1's F6 fold:** the tracked-state removal deletes `arc store migrate --import`, and the in-repo store
  and user-surface migration stay only as dormant code, so the sweep leaves them as they are (Owner). Pass 1's
  verification had checked source at `8e7757afc8` but not the four predecessor specs; every pass-2 fix's symbols were
  checked against them.
- **Signal:** the sustained non-convergence test is not met (only F2's fix is new design), but the rollout locus has
  needed new design at every look: the draft loop's re-entry, spec pass 1 F6 and F8, and pass 2 F2.
- **Owner decisions:** all fifteen fixes; F2's held-file refusal names the recovery; return to discovery over the
  rollout sections, folding the eight non-rollout fixes now (F1, F8–F11, F13–F15).
- **Re-entry scope:** § 6's held files, § 7–§ 8's landing step, notice and installation update, § 10's landing step,
  and Migration and rollout. Starting proposals: F2 refusal names the recovery; F3 settings acknowledged on arrival,
  the held file's entry retried; F4 this unit's own task list excepted; F5 Goals under a bound delivery plan kept;
  F6 every readable unwritable match listed by record and owner; F7 one-clone claim, `arc sync` before and after;
  F12 carry only the project's own content onto the new default.
- **Stop reason:** re-entered. `Class` stays `Heavy`. Next: discovery over the rollout sections, `spec-review` over
  them, then a fresh loop with a fresh cap taking this loop's findings as context.
- **Kept files:** `spec-review-pass2-prompt.md`, `spec-review-pass2.md`, `spec-pass2-reviewed.md`,
  `spec-pass2-folded.md`.

### Re-entry over the rollout sections — 2026-12-02

- **Measurement:** a scan of the store's work records on 2026-12-01 found 1,184 occurrences of the renamed paths and
  names across about 240 records (105 inbound, 97 drafts, 21 metas, 6 specs, 5 notes, 4 task lists, a few machine
  records); about half are provenance lines such as "Routed from: `USER-INBOX § Work Unit`". Of the four task lists,
  three belong to the prerequisite removals; one live list (`adopter-install-authority`) holds a verification pointer.
- **Owner decision:** stored records keep their text, like stored names. The landing step writes only the project
  inbox's H1 and this identity's inbox-note pointer, with `arc sync` before and after, and produces a landing inventory
  of every stored record holding a renamed reference, by record, owner and state, executable pointers first; owners
  update current references when they next work a record. This drops the draft's commitment that the sweep updates the
  verification pointer wherever it can edit the list.
- **Folded with it:** F2 (the held file's refusal gets its own condition and remedy naming the recovery), F3 (layout
  acknowledged on arrival; the held entry stays pending), F4 (this unit's own task list in segment 2), F5 (Goals under
  a bound delivery plan stay), F6 (the inventory lists every record, so no write-rights question), F7 (one-clone
  claim; `arc sync` before and after), F12 (carry only the project's own content onto the new default).
- **Grounding:** an absent old file lets the pending removal complete (`checkChange` reports `absent`, and the guard
  then removes the entry); `applyChangePlan` drops removed Configurables from the new manifest and pristine store.
- **Readiness:** `spec-review` over the changed footprint; one correction (other identities' inbox pointers reach them
  through the inventory). Proportionality: the redesign removes the bulk rewrite and adds one split refusal, traced to
  the recovery-complete-refusals rule.

### Fresh loop, pass 1 — 2026-12-02

- **Evaluator:** headless Codex `gpt-6.2-astra` at `xhigh`, fresh context on a disposable clone at `8e7757afc8`, with
  the ended loop's 32 findings (not its fixes) as context.
- **Result:** 8 major and 7 minor after source verification; F1 and F2 graded major (reviewer: critical), F9 minor
  (reviewer: critical), F10 and F11 minor (reviewer: major). All fifteen fixed as local corrections.
- **Origins:** the re-entry's rollout text (F1–F5, F8, F9, F11), earlier fixes (F6 install hashes, F10 hand update,
  F12), and the original text (F7, F13–F15). Trend: 12, 12, 8 material findings, no critical this look; F7 is a new
  class in text every look read.
- **Main fixes:** the spec records that keeping stored records' text replaces the draft's commitment (F1); write-back
  checks a retired path's address before base selection, parsing or conflict drawing (F2); the old file is deleted only
  once `arc status` shows the current file saved (F3); other identities check their own personal records (F4); frozen
  and bound text stays as written (F5); rendered templates' install hashes come from the rendering (F6); comments in
  installed files are shipped text (F7); the landing inventory covers open work records only (F8).
- **Author fold grounding:** one correction, `projectionSaveResult` cited in `save.ts`.
- **Owner decisions:** all fifteen fixes; the fix check, and pass 2 once the response is complete.
- **Kept files:** `spec-review-loop2-pass1-prompt.md`, `spec-review-loop2-pass1.md` (and the evaluator's own copy,
  `spec-review-loop2-pass1-probe.yaml`), `spec-loop2-pass1-reviewed.md`, `spec-loop2-pass1-folded.md`,
  `spec-fixcheck-loop2-pass1-r1-prompt.md`.

### Fresh loop, pass 1 — fix check, round 1 — 2026-12-02

- **Evaluator:** headless Codex `gpt-6.2-sol` at `xhigh`, fresh context on a disposable clone at `8e7757afc8`, reading
  the reviewed and folded versions with pass 1's report and the account of its fifteen fixes.
- **Result:** 5 major and 2 minor after source verification; F1 graded major (reviewer: critical), F6 and F7 minor
  (reviewer: major). All seven fixed as local corrections, each in the section its fix changed. Trend: discovering;
  every finding is incomplete closure of a pass-1 fix in the rollout sections, which have now drawn majors in two
  looks since the re-entry.
- **Fixes:** the old file is deleted only once `arc status --json` (which takes in pending edits first) lists nothing
  for the current file, and that file exists, shows the edit and holds no conflict block; landing step 2 confirms the
  same way (F1). An activated spec changes only as `amend-design` directs, and a followed frozen reference is corrected
  forward through it (F2). A Framework or Configurable entry takes the renderer's hash; a Scaffolded entry such as
  `PROJECT-PRD` keeps its own (F3). Landing step 3 reads open owner-written kinds, companions and Errand descriptions
  included, from `Store.list` rather than the laid files (F4). The patterns gain the command path `wu reconcile`, with
  an enumerator instance (F5). The rebuild's remedy reapplies a record's edit conditionally, and the landing notice
  names the inboxes' new files (F6). The occupied-path condition reaches Goal 2, § 6 and the rollout, with link,
  unindexed file and indexed file distinguished (F7).
- **Author fold grounding:** one correction to the approved F1 action. `arc view inbox` renders the laid file
  whenever one exists (`presentStoreArtifact` in `lib/view-artifact.ts`), so it is not a read of the stored record;
  the positive read is the laid file itself after `arc status`, whose command start takes in pending edits
  (`startProjection`). F2's seam case was narrowed: a landed seam is guarded, and only a design element breaks
  silently.
- **Owner decisions:** all seven fixes, and fix-check round 2.
- **Kept files:** `spec-fixcheck-loop2-pass1-r1.md` (and the evaluator's own copy,
  `spec-fixcheck-loop2-pass1-r1-probe.yaml`, with its probe script `spec-fixcheck-loop2-pass1-r1-probes.mjs`),
  `spec-loop2-pass1-r1-folded.md`.

### Fresh loop, pass 1 — fix check, round 2 — 2026-12-02

- **Evaluator:** headless Codex `gpt-6.2-sol` at `xhigh`, fresh context on a disposable clone at `8e7757afc8`, reading
  round 1's reviewed and folded versions with round 1's report and the account of its seven fixes.
- **Result:** 2 major after source verification; F1 graded major (reviewer: critical), since the edit stays on disk.
  F1: a lock skip (`recordProjectionLockSkip`) or a link at the path (`leftToLaterPass`) passes the three-part check
  with nothing stored. F2: an ownerless index entry at the new path goes through adoption, not write-back, and a
  directory holds the arrival as not-a-file (`guardReplacement`). The rebuild remedy, the `amend-design` rule, the
  install-hash split, the store-listing inventory and the `wu reconcile` pattern withstood.
- **Trend:** sustained non-convergence. One cause, confirming that a held inbox edit reached the store before the old
  file is deleted, drew a major finding in three looks (pass 1, rounds 1 and 2); the occupied-path cause drew material
  findings in two.
- **Owner decision on the cause (2026-12-02):** the held-file recovery promises no loss, not proof of storage, and
  the spec stops enumerating occupied-path cases it does not change; the cause's look count restarts here. Rejected:
  a new stored-read surface (new mechanism outside the Non-Goals) and a return to discovery.
- **Fixes:** § 6's recovery is copy, save, delete; the projection takes an edit in or holds its file
  (`recheck` in `replace-guard.ts`), a skipped command leaves edits in their files, and what does not land is reported
  with a remedy. Landing step 2 reads both records back through `Store.read`. Goal 2, § 6 and the rollout take success
  criterion 3's vacancy condition, and anything else at a new path keeps the projection's existing handling.
- **Author fold grounding:** landing step 2 cites `projectionSaveResult` itself, since § 6 no longer states it; the
  absent-inbox bullet cites `inspectProjectionAdoption` in place of the removed adoption detail.
- **Owner decisions:** option A, both fixes, and fix-check round 3.
- **Kept files:** `spec-fixcheck-loop2-pass1-r2-prompt.md`, `spec-fixcheck-loop2-pass1-r2.md` (and the evaluator's own
  copy, `spec-fixcheck-loop2-pass1-r2-probe.yaml`), `spec-loop2-pass1-r2-folded.md`.

### Fresh loop, pass 1 — fix check, round 3 — 2026-12-02

- **Evaluator:** headless Codex `gpt-6.2-sol` at `xhigh`, fresh context on a disposable clone at `8e7757afc8`, reading
  round 2's reviewed and folded versions with round 2's report and the account of its two fixes and the Owner's
  decision.
- **Result:** 1 critical and 2 minor after source verification; F2 and F3 minor (reviewer: major). The landing
  read-back and the occupied-path rule withstood.
- **Findings:** F1, a link at the new path aliasing the old file turns copy, save, delete into loss of the only copy,
  since write-back skips link-blocked paths (`engine-files.ts`). F2, an edit that does not land can be kept in an aside
  copy rather than the current file (`settleAsideCopy`; `second-check.test.ts`). F3, Goal 2, the rollout and the
  mixed-build paragraph lacked criterion 3's usable-index and vacancy conditions.
- **Trend:** discovering; rounds narrowing (5, 2, 1 material). The no-loss promise's count restarted at the Owner's
  decision, so this is its first look.
- **Fixes:** the old file is deleted only once the current path holds a regular file of its own with the edit, and
  the remedy states the condition; the refusal test covers it (F1). An unlanded edit stays in the current file or an
  aside copy, listed under `copies` (F2). Goal 2 and the rollout take both conditions, and each build in the
  mixed-build paragraph re-lays where nothing else is at its paths (F3).
- **Owner decisions:** all three fixes, and fix-check round 4.
- **Kept files:** `spec-fixcheck-loop2-pass1-r3-prompt.md`, `spec-fixcheck-loop2-pass1-r3.md` (and the evaluator's own
  copy, `spec-fixcheck-loop2-pass1-r3-probe.yaml`), `spec-loop2-pass1-r3-folded.md`.

### Fresh loop, pass 1 — fix check, round 4 — 2026-12-02

- **Evaluator:** headless Codex `gpt-6.2-sol` at `xhigh`, fresh context on a disposable clone at `8e7757afc8`, reading
  round 3's reviewed and folded versions with round 3's report and the account of its three fixes.
- **Result:** 1 major and 2 minor after source verification; F2 and F3 minor (reviewer: major). The regular-file
  deletion condition, the aside-copy wording and the usable-index condition withstood.
- **Findings:** F1, round 3's text said anything at the current path blocks the arrival and is reported; only a link
  does (`leftToLaterPass`, `reportProjectionLinks`), and a regular file is adopted. F2, a leftover aside copy of the old
  path is linked back once the old file is deleted (`sweepCopy`; `sweep.test.ts`), so the refusal returns. F3, an
  existing projection guard, such as an unignored root (`guardProjectionIgnores`), defers the arrival past the first
  command.
- **Trend:** discovering. Since the Owner's decision after round 2, § 6 restating existing projection behavior has drawn
  material findings in two looks (rounds 3 and 4); a third look's material instance stops for the Owner.
- **Fixes:** the blocking sentence is limited to a link (F1). The remedy recovers any aside copy of the old path before
  deleting the old file, removal completes once the old file and its copies are gone, and the refusal test covers a
  leftover copy (F2). Goal 2 and the rollout drop their condition lists for "through its ordinary projection"; § 6
  gains a bullet for an arrival an existing guard defers; the existing-record bullet, the mixed-build bullet and
  criterion 3 carry the guard condition, and the index paragraph says the first command starts reprojecting (F3).
- **Owner decisions:** all three fixes, and fix-check round 5.
- **Kept files:** `spec-fixcheck-loop2-pass1-r4-prompt.md`, `spec-fixcheck-loop2-pass1-r4.md` (and the evaluator's own
  copy, `spec-fixcheck-loop2-pass1-r4-probe.yaml`), `spec-loop2-pass1-r4-folded.md`.

### Fresh loop, pass 1 — fix check, round 5 — 2026-12-02

- **Evaluator:** headless Codex `gpt-6.2-sol` at `xhigh`, fresh context on a disposable clone at `8e7757afc8`, reading
  round 4's reviewed and folded versions with round 4's report and the account of its three fixes.
- **Result:** 3 minor after source verification (reviewer: major each); no critical or major. The ignore-guard case and
  the return of a recorded aside copy withstood.
- **Findings:** F1, a link created after a command's startup walk is deferred with no diagnostic
  (`leftToLaterPass`), and only the ignore guard is shown to report on each command. F2, an aside copy the index does
  not record is named in command reports (`takeOverUnrecorded`), not under `arc status`'s `copies`. F3, a copy record
  from another process scope keeps the retired entry (`dropRemovedEntries` needs none; `sweep.test.ts`). Each needs a
  race, a crash leftover or a second process scope, and none loses an edit.
- **Trend:** the rounds ran 5, 2, 1, 1, 0 material. Since the Owner's decision, § 6's restatement of existing behavior
  drew material findings in rounds 3 and 4 only, so the three-look stop did not fire.
- **Fixes:** the link report is scoped to a command's walk and the reporting claim to the ignore guard (F1); the
  recovery names both places an aside copy appears, and the test covers an unrecorded copy (F2); removal completes as
  for any retired path, and criterion 3 says a later command retires the old file (F3).
- **Owner decisions:** all three fixes; round 6 skipped (minor-only repairs); pass 2 launches next.
- **Kept files:** `spec-fixcheck-loop2-pass1-r5-prompt.md`, `spec-fixcheck-loop2-pass1-r5.md` (and the evaluator's own
  copy, `spec-fixcheck-loop2-pass1-r5-probe.yaml`), `spec-loop2-pass1-r5-folded.md`.

### Fresh loop, pass 2 — 2026-12-02 (limit reached; loop ends as cap-exhausted)

- **Evaluator:** headless Codex `gpt-6.2-astra` at `xhigh`, fresh context on a disposable clone at `8e7757afc8`, with
  pass 1's findings and fixes and fix-check rounds 1–5 as context. Recorded as store key 4.
- **Result:** 2 major and 6 minor after source verification; F1, F2, F4, F5 and F6 minor (reviewer: major each). Stop
  reason `cap-exhausted`. Trend: converging; complete passes ran 8 then 2 critical-or-major.
- **Majors:** F3, § 6 never said what makes a path "retired", and `matchesIndexedProjectionAddress` fails for any
  mismatch, so a live file bound to the wrong record could be told to be deleted. F7, § 10's patterns miss a path
  built from separate components (`join(..., "templates", "arc", "work-unit", ...)` in `handlers/decompose.ts` and two
  e2e tests); `"work-unit"` alone matches 1,426 literals, so it cannot be a term.
- **Fixes:** § 6 defines a retired path (bound to a record laid elsewhere, at a path the layout lays nothing at), and
  Testing pins a live wrong-record path keeping the existing refusal (F3). § 10 checks `join` and `resolve` calls as
  their joined arguments, with two known instances (F7). § 6 covers a mark an older build recorded (F1), a link at an
  old path (F2) and the reverse move with unsaved edits (F5); landing step 3 reads at one store version (F4); § 3
  keeps the `USER-INBOX.md` exclusions beside the new ones (F6); a Performance entry (F8).
- **Author fold grounding:** `identifyArcFileAddress` returns `null` where the layout lays nothing; `decompose-store.ts`
  uses one path string; `readProjectionInventory` pins listings with `asOf`.
- **Owner decisions:** all eight fixes, a fix-check round over them, the loop ends at the cap with no over-cap pass
  (the primary advised against another full pass), then Gate 1.
- **Kept files:** `spec-review-loop2-pass2-prompt.md`, `spec-review-loop2-pass2.md` (and the evaluator's own copy,
  `spec-review-loop2-pass2-probe.yaml`), `spec-loop2-pass2-reviewed.md`, `spec-loop2-pass2-folded.md`.

### Fresh loop, pass 2, fix-check round 1 — 2026-12-02

- **Evaluator:** headless Codex `gpt-6.2-sol` at `xhigh`, fresh context on a disposable clone at `8e7757afc8`, over
  pass 2's eight fixes.
- **Result:** 1 major and 5 minor after source verification; FC1, FC2, FC4 and FC6 minor (reviewer: major each). It
  confirmed the pinned inventory version and the component-joined path scan (pass 2's F4 and F7).
- **Major:** FC3, the retired-path definition used the direct lookup alone, which returns `null` for a live file
  recognized only under a work-item container, such as a backlog `inbound-<slug>.md`.
- **Fixes:** the definition requires that no lookup `matchesIndexedProjectionAddress` makes recognize a record at the
  path, and Testing adds a container-recognized live path (FC3). A record file an older build withheld reports the
  retired-path condition and remedy (FC1). Old files are retired where the old path holds a regular file; anything else
  keeps the existing removal handling, with no retry promised (FC2). Before an older build, a checkout saves and then
  settles what `arc status` lists for an inbox file (FC4). Testing adds the two-name Markdown exclusion over a pending
  old inbox (FC5). The Performance entry states the repeat while arrivals are pending, the reuse of one capture, and the
  timing coverage that does and does not apply (FC6).
- **Trend:** converging. § 6's behavior narration drew only minor findings in round 5, pass 2 and this round; the
  retired-path definition drew a major in pass 2 and here.
- **Owner decisions:** all six fixes and fix-check round 2.
- **Kept files:** `spec-fixcheck-loop2-pass2-r1-prompt.md`, `spec-fixcheck-loop2-pass2-r1.md` (and the evaluator's own
  copy, `spec-fixcheck-loop2-pass2-r1-probe.yaml`, with `spec-fixcheck-loop2-pass2-r1-probes.mjs`),
  `spec-loop2-pass2-r1-folded.md`.

### Fresh loop, pass 2, fix-check round 2 — 2026-12-02

- **Evaluator:** headless Codex `gpt-6.2-sol` at `xhigh`, fresh context on a disposable clone at `8e7757afc8`, over
  round 1's six fixes.
- **Result:** 0 major and 4 minor after source verification; the reviewer graded all four major. Each needs a rare or
  hand-made state or concerns cost wording, and none loses an edit.
- **Findings and fixes:** R2-1, round 1's mark fix reached only the command's report, while `arc status`, `arc edit`
  and the removal refusal read the entry's recorded mark; the new build now records the retired-path mark in place of
  the older build's, and the test checks `arc status` too. R2-2, after the owner replaces a link at an old path with a
  regular file, the next change to that inbox record retires it (`removeRelocatedEntries`), and until then an edit
  there takes the retired-path refusal. R2-3, the build-switch steps and rollout also settle an aside copy that only a
  command's report names. R2-4, the Performance entry adds one capture where preparation ends before submission, and
  the timing notices fire only when a median crosses its bound.
- **Trend:** converging; major-or-worse per look in pass 2's rounds ran 2, 1, 0. On the reviewer's grades, § 6's
  narration of rare projection states would have drawn majors in three looks, the sustained non-convergence stop; on
  the primary's it does not. This was disclosed with the dispositions.
- **Owner decisions:** all four fixes, no round 3, then Gate 1.
- **Kept files:** `spec-fixcheck-loop2-pass2-r2-prompt.md`, `spec-fixcheck-loop2-pass2-r2.md` (and the evaluator's
  own notes, `spec-fixcheck-loop2-pass2-r2-probe.md`, with `spec-fixcheck-loop2-pass2-r2-probes.mjs`),
  `spec-loop2-pass2-r2-folded.md`.

## Task-list review

The task list's adversarial review loop: task-list review (`task-generation`), cap 2 at `Heavy`, fold verification on.
Each pass is recorded with `arc review adversarial record` once its fix-check rounds settle.

### Pass 1 — 2026-12-02

- **Evaluator:** headless Codex `gpt-6.2-astra` at `xhigh`, fresh context on a disposable clone at `8e7757afc8`, given
  the spec, the task list, this file's two execution sections and the four removals' specs; `task-audit` at `full`.
- **Result:** 13 major and 1 minor after source verification; F1 major (reviewer: critical). All fourteen fixed as
  local corrections.
- **Shared causes:** a rename committed apart from what a check resolves against it (F1, F2, F8); evidence that checks
  a stand-in rather than the property (F6, F10, F11, F12); a restatement of the spec that drops a condition (F3, F7,
  F11, F13, and by sweep 2.3's and 5.1's Goals).
- **Fixes:** § Execution rules 3 commits a renamed file, method or heading with everything a check resolves against it,
  and lets plain mentions follow in the segment, so 2.3 closes on its tests and 2.4 closes the inbox family (F1, F8).
  3.5 is one leaf (F2). 2.2 states both retired-path conditions and tests a record laid nowhere here (F3), and a
  removal check on another checkout works out the retired-path mark (F4, with spec § 6 and Testing). The Markdown
  exclusions add no surface-name literal (F5). 1.1.c checks each removal's merge is in the head (F6) and lists the
  CLI's uses only, 4.1 the prose's (F7). Rule 4 lists every outcome (F9). 3.6 adds a path inventory (F10). 3.5 and
  5.4.a confirm stored content (F11). 5.4.c runs step 3 against a stand-in store (F12). 5.4.b carries § 8's owner and
  installation steps, and rule 8 the aside copies (F13). Rule 8 limits fresh sessions to 3.1 and 3.5 (F14).
- **Spec review:** over F4's changed § 6 sentence and Testing bullet; clean.
- **Kept files:** `tasks-review-pass1-prompt.md`, `tasks-review-pass1.md`, `tasks-pass1-reviewed.md`,
  `tasks-pass1-notes-reviewed.md`, `tasks-pass1-spec-reviewed.md`, `tasks-pass1-folded.md`,
  `tasks-pass1-notes-folded.md`, `tasks-pass1-spec-folded.md`.

### Pass 1, fix-check round 1 — 2026-12-02

- **Evaluator:** headless Codex `gpt-6.2-sol` at `xhigh`, fresh context on a disposable clone at `8e7757afc8`, over
  pass 1's fourteen fixes and the author's three corrections.
- **Result:** 2 major and 5 minor after source verification; F3–F6 minor (reviewer: major each). It confirmed the
  removals' ancestry check, the lint-neutral Markdown exclusions, 3.5 as one leaf and 3.6's path inventory.
- **Majors:** F1, the inbox retirement promise in spec criterion 3, the task list's criterion 3 and 2.3's Goal
  contradicted § 6's rule that a file an older build withheld stays held (origin: the spec's criterion, copied into
  2.3's Goal by a correction). F2, the landing rehearsal had no refused `Store.list` (origin: F12's fix).
- **Fixes:** a held or older-build-withheld old file is held, in § 6, both criteria and 2.3's Goal (F1). 5.4.c adds a
  refused `Store.list` and names the family or record and failure (F2). The retired-path destination is one
  `laidProjectionPaths` keeps (F3). A Phase 4 batch's check runs over its assigned files (F4). The inbox family splits
  across 2.3 and 2.4 by what a check resolves (F5). The live rehearsal makes no record write, and may update a local
  version token (F6). Rule 8 states which load sets hold a moved path (F7).
- **Spec review:** over the § 6 sentence and criterion 3; clean.
- **Trend:** converging; major-or-worse per look 13, 2.
- **Kept files:** `tasks-fixcheck-pass1-r1-prompt.md`, `tasks-fixcheck-pass1-r1.md`, `tasks-pass1-r1-folded.md`,
  `tasks-pass1-r1-notes-folded.md`, `tasks-pass1-r1-spec-folded.md`.

### Pass 1, fix-check round 2 — 2026-12-02

- **Evaluator:** headless Codex `gpt-6.2-sol` at `xhigh`, fresh context on a disposable clone at `8e7757afc8`, over
  round 1's seven fixes.
- **Result:** 2 major and 3 minor after source verification; F3 and F4 minor (reviewer: major each). It confirmed the
  inbox family's split across 2.3 and 2.4, 5.4.c's refused `Store.list` and the live rehearsal's allowance for a local
  version token.
- **Majors:** F1, batch 4.4 could not close while it held a pointer to a heading 4.5.a renames (origin: round 1's F4
  fix). F2, the checks the plan cited for § pointers and fragments read no § pointer in prose and only the `.arc/`
  copy's links (origin: round 1's F4 fix and § Execution rules 7 as generated).
- **Minors:** F3, the retired-path destination could be a path the projection drops for uncertain placement (origin:
  round 1's F3 fix). F4, "one an older build withheld" took in ownerless holds (origin: round 1's F1 fix). F5,
  integration task work loads `process-task-loop.md`, not a lifecycle workflow (origin: round 1's F7 fix).
- **Fixes:** 4.1 assigns each § pointer and link fragment to the batch that renames its heading, and a batch's check
  counts only its assigned sites (F1). A task that renames a heading searches both copies for the old heading text and
  its fragment, and rule 7 states what each check covers and no longer names `lint:arc:section-refs` (F2). § 6, both
  success criteria and 2.3's Goal say "a record file an older build withheld", and § 6 says an ownerless hold keeps its
  recorded mark (F4). Rule 8 names the stages whose load set holds a lifecycle workflow (F5). F3 is settled at the
  re-entry below.
- **Trend:** sustained non-convergence; major-or-worse per look 13, 2, 2. One cause recurred in all three looks: the
  plan cited a check or test as evidence for a property it does not verify.
- **Stop:** `re-entered`, approved 2026-12-03: apply the fixes, end the loop, return to grounding for every evidence
  claim, then offer a fresh loop with a fresh cap of 2 and this loop's findings as context.
- **Kept files:** `tasks-fixcheck-pass1-r2-prompt.md`, `tasks-fixcheck-pass1-r2.md`, `tasks-pass1-r2-folded.md`,
  `tasks-pass1-r2-notes-folded.md`, `tasks-pass1-r2-spec-folded.md`.

### Re-entry: evidence-claim grounding — 2026-12-03

- **Sweep:** every place the task list and notes cite a check, gate, test or command as evidence, checked for what it
  scans, which copies it covers and which failure modes it exercises. Five corrections: 2.3's selection test credits the
  check's declared inputs (`runProjectedCheck`), not `selectProjectedMarkdown`, with the spec's Testing bullet; 2.3's
  exclusion evidence covers all four surfaces, the six declarations through `matchPathList` included; 1.1.c takes the
  merge commit from `gh pr view <branch> --json mergeCommit`, since `arc status` names none; rule 7 runs
  `lint:md:underwrap` with `--worktree` and credits `lint:arc:triggers` only with `arc.methods` reachability in the
  package copy; the rename checklist runs `framework-sync.test.ts` by file, since `arc check increment` runs no
  integration test, drops `lint:arc:section-refs` and says no check compares install hashes.
- **Held:** `test:integration:content` runs the integration tier; `framework-sync.test.ts` holds the Framework copies
  and the manifest keys; 3.5's status and `Store.read` check; 5.4's store reads; rule 8's `load-set-drift` stop; 5.4.c's
  `refStateVersion` allowance.
- **F3 settlement:** round 2's approved fix took the destination from `desiredProjectionPaths`, which command-start
  write-back, run before any inventory read, and store admission, which holds no projection root, cannot reach. Approved
  2026-12-03: the address check runs first, and only when it fails, and only where a projection root is bound (every
  write-back, the start-time mark and a removal check from another checkout), the check reads the inventory and takes
  the record's path from `desiredProjectionPaths` less `laidProjectionPaths`' exclusions. Store admission keeps today's
  refusal. Task 2.2, spec § 6's predicate and admission sentence, the Testing case for a record laid nowhere and the
  Performance section changed.
- **Spec review:** over this loop's spec changes since round 1: § 6's withheld-file bullet, criterion 3, the Testing
  selection bullet, and F3's predicate, admission sentence, Testing case and Performance paragraph. Two inline
  corrections: the admission sentence names an indexed file's edit, since an adoption reaches admission with no index
  binding, and the uncertain-placement example names the two live work items claiming the checkout's slug. Otherwise
  clean.
- **Kept files:** `tasks-pass1-reentry.md`, `tasks-pass1-reentry-notes.md`, `tasks-pass1-reentry-spec.md`.

### Fresh loop, pass 1 — 2026-12-03 (loop ended as re-entered)

- **Evaluator:** headless Codex `gpt-6.2-astra` at `xhigh`, fresh context on a disposable clone at `8e7757afc8`, given
  the spec, the task list, this file's two execution sections and the four removals' specs, with the ended loop's
  findings as context; `task-audit` at `full`.
- **Result:** 1 critical, 6 major and 3 minor after source verification; F3 minor (reviewer: major).
- **The retired-path recovery (F1–F5):** F1 critical, an incomplete inventory could send an edit held at a retired path
  into conflict drawing at that path. F2, the removal check's read-only store has no version for the inventory read. F3,
  the read-only root has no `claimUid`. F4, the recovery could copy an edit into another record's file. F5, a standing
  bases-disagree mark looped its remedy. F1–F3 came from the re-entry's predicate, F4 and F5 from the recovery as
  generated.
- **Local corrections (F6–F10):** a task that renames a heading searches for its definition line, § pointers and
  fragments, and classes any other hit against the allow-list (F6). 4.2.a takes the shipped briefs, starting with the
  definitions (F7). Rule 7 says `framework-sync.test.ts` compares only the manifest's Framework files, and adds a
  two-copy comparison for the Configurable files and the four mirrored outside the recipe, which 3.6 and the checklist
  run (F8). 5.4.b tells owners of records held only in an unsynced clone, and live sessions, what to do (F9). The three
  segment verifiers name `arc check segment` (F10).
- **Stop:** `re-entered`, approved 2026-12-03: apply F6–F10 and return the retired-path recovery to design, since the
  same seam had re-entered repeatedly. F1–F5 went with the mechanism they faulted (§ Re-entry: regenerating checkouts),
  not as local fixes.
- **Kept files:** `tasks-review-loop2-pass1-prompt.md`, `tasks-review-loop2-pass1.md`, `tasks-loop2-pass1-reviewed.md`,
  `tasks-loop2-pass1-notes-reviewed.md`, `tasks-loop2-pass1-spec-reviewed.md`.

### Re-entry: regenerating checkouts — 2026-12-03

- **Cause:** every look since the draft found a new defect in the layout version's recovery for an edit held at a
  retired path. Measured against the project's standing rules rather than finding by finding, the mechanism was
  migration machinery for development state, which `DEV-RULES.PROJECT`'s pre-public-release posture regenerates instead.
- **Decision:** approved 2026-12-03 at 1:08 pm CT with `project-manager.ARC`'s read: the inbox rename stays in this
  unit, the layout version and its recovery are dropped, and checkouts regenerate. Spec criterion 3 narrows to no
  unsaved edit lost, and criterion 4, the layout version's, is dropped. Refined at 1:41 pm CT, with the PM's agreement:
  the commit that renames the laid names raises `PROJECTION_INDEX_FORMAT` from 3 to 4 in place of a hand index deletion.
  Each checkout then rebuilds on its first command, and fan-out, which skips a sibling whose index reads as another
  format, keeps the two builds' checkouts apart before the merge and after it. Re-laying in code is captured as
  `849c6482`, sequenced before the first public release and returned to the inbox.
- **Changes:** spec § 6 is rewritten as "Moving existing checkouts to the new names". Goals 2, Non-Goals, § 3's
  exclusion reason, § 9, § 10's landing notice, § 11, Alternatives, Testing, Migration and rollout, User-facing impact,
  Performance and Success Criteria follow it, and criteria 5–7 become 4–6. The task list drops the recovery task: 2.2
  lays the inbox names under the new format and 2.3 carries the inboxes' text. Phase 2's purpose, Phase 3's exit
  criterion, 5.4.b and the success criteria follow, and § Execution rules 8 says what to do before building 2.2.
- **Checks:** a removal or release check against a checkout on the other build refuses rather than proceeds, and session
  start's worktree sweeps leave that checkout in place (`removeWorktreeCheckout`, `checkWorktreeRemoval`). Its remedy
  works only once that checkout updates, which § 6 and the notice say. Spec review over the changed contract: clean
  after that correction and one to the rollout's before-merge step. Proportionality against the standing rules:
  proportionate. Phase 2's grounding audit at `full`: one correction, since the format change's own behaviors already
  have tests that read `PROJECTION_INDEX_FORMAT`, so 2.2's test-first list keeps the inbox behaviors only.
- **Kept files:** `tasks-loop2-reentry.md`, `tasks-loop2-reentry-notes.md`, `tasks-loop2-reentry-spec.md`.
- **Corrections after the record:** a read against the snapshots found the selection test dropped from 2.2 and Testing,
  restored with its mechanism under the rebuild (an ownerless file is never offered); § 6's removal remedy is
  `arc save`, since an other-format index has no header; Testing and 2.2 credit what each existing test exercises, and
  the removal case gains an other-format run; § 6 restores why saving is not enough without settling, and states that
  fan-out isolation covers every record, a skipped checkout catching up at its own command; Performance restores the
  runtime-notice paragraph; 2.2 raises the format as its first edit, and rule 8 settles before that edit, since the dev
  CLI rebuilds a stale build on its own. `849c6482` is described as captured, not held, since a hold is set only at a
  drain.

### Third loop, pass 1 — 2026-12-03

- **Evaluator:** headless Codex `gpt-6.2-astra` at `xhigh`, fresh context on a disposable clone at `8e7757afc8`, given
  the spec, the task list, this file's two execution sections and the four removals' specs, with both ended loops'
  findings as context; `task-audit` at `full`; runner `independent`.
- **Result:** 7 major and 4 minor after source verification at `main` `6ce6ecd1be`; F8 and F9 minor (reviewer: major).
- **Fixes, all local corrections, approved 2026-12-03 at 3:51 pm CT:** F1, 1.1.c reads each removal's `PR URL`, since
  archiving clears the meta's Branch field, and checks that the pull request merged and its merge commit is an ancestor.
  F2, § 6, Testing, 2.2 and criterion 3 state the evidence-held mark a rebuild with incomplete evidence gives an old
  inbox file, which the next complete rebuild settles to the withheld mark. F3, an old inbox file is deleted only once
  `arc status` lists nothing under `files` or `copies` for the new one, since `arc save` succeeds with an entry still
  unaccepted (§ 10, rollout, rule 8, 5.4.b). F4, the primary checkout saves and settles before it takes the merged base
  (§ 10, rule 10, 5.4.a). F5, rule 7 takes its copy-comparison set from each task's diff, every changed mirror with no
  Framework manifest entry, such as `strategy-team-coordination.md` and the template folder's `README.md`; 3.6, Phase 4
  and the checklist follow. F6, § 6, § 10 and 5.4.b describe the removal refusal by the target's index format against
  the remover's build. F7, tests are scanned through the compiler API without comments or titles, fixtures as lines
  (§ 10, 1.1.a), and 1.1.b's self-check tells a kept title from a command literal. F8, § 6 says what another identity in
  the same checkout sees, with no fixture, since no checkout here has one. F9, rule 11 points each phase close to the
  platform runs. F10, 1.7 names `arc check segment`, the site loop 2's F10 fix missed. F11, 1.1.c records the next free
  ADR number and 5.3.a takes it.
- **Re-grounding at `main`:** before activation, at the Owner's direction (3:34 pm CT), this checkout moved from
  `8e7757afc8` to `main` `6ce6ecd1be`. Of the files the spec, task list and notes cite that `main` changed, only the
  projection's rebuild notice changes a claim: a rebuild with no usable index leaves the laid Markdown files marked
  changed until the next `arc save` (`reportRebuildMarks`), which § 6, rule 8 and the landing notice now say. The counts
  stay a baseline at `8e7757afc8` (rule 1). The generate-tasks inbound entry check `main` adds came back clear.
- **Checks:** spec review over the changed contract: clean after two wording corrections. No fix adds a mechanism, so no
  proportionality run was due.
- **Kept files:** `tasks-review-loop3-pass1-prompt.md`, `tasks-review-loop3-pass1.md`, `tasks-loop3-pass1-reviewed.md`,
  `tasks-loop3-pass1-notes-reviewed.md`, `tasks-loop3-pass1-spec-reviewed.md`.
- **Fix check, round 1:** headless Codex `gpt-6.2-sol` at `xhigh` on a disposable clone at `main` `6ce6ecd1be`, from the
  pass's kept versions to the settled files; runner `independent`. Result: 1 major and 6 minor after source
  verification; R1-F2, R1-F3 and R1-F5 minor (reviewer: major). Approved 2026-12-03 at 5:16 pm CT, all fixes local
  corrections: R1-F1, rule 7 leaves `Scaffolded` files out of the copy comparison and rule 5 says why. R1-F3, § 10,
  rollout, rule 8 and 5.4.b check each old inbox file `arc status` lists under `files`, first resolving any condition
  its remedy names, and 2.2's Goal names the evidence-held state. R1-F4, a save clears the rebuild's marks only on the
  files it accepts (§ 6, § 10, rollout, rule 8, 5.4.b). R1-F5, 1.1.c requires the pull request merged into `main`.
  R1-F6, § 11 takes the ADR number when implementation starts. R1-F7, § 6, § 10 and 5.4.b state the removal refusal by
  the index format the remover's build reads. Rejected: R1-F2, a deletion check that passes when the new inbox file is a
  symbolic link, which needs the owner to make it one. Spec review over the changed contract: clean after one wording
  correction in § 6. Kept: `tasks-fixcheck-loop3-pass1-r1-prompt.md`, `tasks-fixcheck-loop3-pass1-r1.md`, and the
  round's launch copies `tasks-loop3-pass1-r1-reviewed.md`, `tasks-loop3-pass1-r1-notes-reviewed.md` and
  `tasks-loop3-pass1-r1-spec-reviewed.md`.
- **Fix check, round 2:** headless Codex `gpt-6.2-sol` at `xhigh` on a fresh clone at `main` `6ce6ecd1be`, from round
  1's launch copies to the settled files; runner `independent`. Result: 6 minor after source verification; R2-F1, R2-F2,
  R2-F4 and R2-F5 minor (reviewer: major). Approved 2026-12-03 at 5:37 pm CT, all local corrections: R2-F1, the recovery
  step resolves a reported condition only for an evidence-held file, since a second identity's old file carries a
  no-owner remedy that would move it. R2-F2, § 6 states once that a rebuild with incomplete evidence lays only the
  records it listed in full and placed and leaves the index unsettled, so later commands rebuild until one has complete
  evidence; criterion 3, 2.2's Goal and test, Testing and § Performance follow. R2-F3, § 6 drops the claim that a save
  reports the marks it leaves. R2-F4, § 10's shipped-file scan leaves this repository's filled-in copies to the
  internal-dev rule. R2-F5, 1.1.c checks the merge commit against `origin/main` and `HEAD`, without `baseRefName`.
  R2-F6, the rollout's pre-merge fan-out condition reads by index format. Spec review over the changed contract: clean
  after one precision correction in § 6. Round 3 declined at the same approval, the repairs being minor only. Kept:
  `tasks-fixcheck-loop3-pass1-r2-prompt.md`, `tasks-fixcheck-loop3-pass1-r2.md`, and the round's launch copies
  `tasks-loop3-pass1-r2-reviewed.md`, `tasks-loop3-pass1-r2-notes-reviewed.md` and
  `tasks-loop3-pass1-r2-spec-reviewed.md`.
- **Stop:** none; the loop continues. Pass 2 (limit reached) approved at 5:37 pm CT, launched after round 2's repairs
  landed.

### Third loop, pass 2 — 2026-12-03

- **Evaluator:** headless Codex `gpt-6.2-astra` at `xhigh`, fresh context on a disposable clone at `main` `6ce6ecd1be`,
  given the spec, the task list, this file's two execution sections and the four removals' specs, with this loop's pass
  1 and both fix-check rounds as context; `task-audit` at `full`; runner `independent`.
- **Result:** 2 major and 3 minor after source verification; P2-F3 and P2-F4 minor (reviewer: major). Not converged, and
  the pass cap is reached.
- **Fixes, all local corrections, approved 2026-12-03 at 6:30 pm CT:** P2-F1, § 6 states what each listing outcome lays:
  a refused or unreadable family listing returns no records, while a problem with one entry leaves the family's other
  records laid; the Testing case and 2.2's test take a refused personal listing (origin: round 2's repair). P2-F2, 1.1.c
  and 4.1 take "work item" and "design unit" spaced or hyphenated, singular or plural, in source only in literals
  containing whitespace, and 1.1.c names the release help's "work-item occupancy"; § 1's count says so. P2-F3, § 10's
  inventory and 5.4's rehearsal list a record with open conflicts for its owner. P2-F4, 3.1 and 3.5 point to rule 8, and
  each phase's closing task to rule 11 (origin, in part: pass 1's F9 fix). P2-F5, 2.2 asserts that each of the six
  declarations lists both exclusions.
- **Checks:** spec review over the changed contract: clean after one precision correction in § 6.
- **Kept files:** `tasks-review-loop3-pass2-prompt.md`, `tasks-review-loop3-pass2.md`, `tasks-loop3-pass2-reviewed.md`,
  `tasks-loop3-pass2-notes-reviewed.md`, `tasks-loop3-pass2-spec-reviewed.md`.
- **Fix check, round 1:** headless Codex `gpt-6.2-sol` at `xhigh` on a fresh clone at `main` `6ce6ecd1be`, from the
  pass's kept versions to the settled files; runner `independent`. Result: 3 minor after source verification (reviewer:
  all major). Approved 2026-12-03 at 6:47 pm CT: R1-F1, § 6 says the rebuild lays every record a listing returned, an
  inbox its family's listing did not return at a later rebuild that returns it, and gives the old files the withheld
  mark only with complete evidence (`settleHeldMarks`); "once" leaves § 10's notice, the rollout, § User-facing impact
  and 5.4.b, and criterion 3 and 2.2's Goal read "by the first rebuild with complete evidence", a propagation the spec
  review found. R1-F3, 5.4.c's conflicted record holds no match in its own content, and § Non-Goals and § 7 say a
  reference on a conflict's other side reaches its owner as that record's listing. Rejected: R1-F2, a second
  partial-listing fixture, which the pass's approval had already declined. Spec review over the changed contract: clean
  after that propagation. Round 2 declined at the same approval, the repairs being minor only. Kept:
  `tasks-fixcheck-loop3-pass2-r1-prompt.md`, `tasks-fixcheck-loop3-pass2-r1.md`, and the round's launch copies
  `tasks-loop3-pass2-r1-reviewed.md`, `tasks-loop3-pass2-r1-notes-reviewed.md` and
  `tasks-loop3-pass2-r1-spec-reviewed.md`.
- **Stop:** `cap-exhausted`, approved at 6:30 pm CT. The fix-check rounds since pass 2 ended at round 1 with minor-only
  repairs (6:47 pm CT), and no pass 3 runs. Round 1's repairs are the final repair residual, which the post-settle
  reread covers.
