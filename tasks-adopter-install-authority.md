# Task List: adopter-install-authority

- **Design:** `spec-adopter-install-authority.md`

---

## **Phase 1:** Claims-table substrate

_Purpose:_ Build the pure parts every consumer will read — the shared condition evaluator, the claim schema, and
resolution — against fixtures before any consumer moves, so the substrate's contract settles on its own.

_Mode:_ `layer` — closes on a settled condition evaluator, claims-table schema, and resolver.

_Exit criterion:_ Resolution returns the installed set, each listed file's deciding class, and the ambiguous and
unclaimed files for fixture tables and listings, and `renderConditionals` renders every package template unchanged
through the shared evaluator.

### `[ ]` **1.1 One evaluator for `arc:if` predicates and claim conditions — D2**

- _Goal:_ Template `arc:if` blocks and claim conditions are decided by one parser and evaluator, so `==` and `!=` mean
  the same in both.

- _Note:_ `renderConditionals` treats an unset key as unequal to every value, while `evaluateCondition` returns false
  for any unset key. The shared evaluator keeps the template behavior; no current outcome changes, since every
  predicate the package uses names a prompted key.

    - A shared predicate module beside `lib/template/render.ts` parses `KEY == VALUE` and `KEY != VALUE` and evaluates
      it over the answers map `buildConfigMap` produces. `renderConditionals` keeps recognizing a directive line as
      today — a line that does not parse stays text — and decides each directive through the shared evaluator; its doc
      comment stops saying recipe conditions gate on `==` only.
    - `evaluateCondition` (`lib/template/recipe.ts`) keeps serving `resolveFileList` until Task 2.4 retires both.
    - Build `test-first` (one behavior at a time):
        - `==` and `!=` each hold and fail on a set key
        - an unset key fails `==` and holds `!=`
        - parsing a malformed predicate is refused with the predicate quoted
        - `renderConditionals` output is unchanged for `02_define-project.template.md` under each `pm.mode`

### `[ ]` **1.2 Claims-table schema in the schema kernel — D2**

- _Goal:_ A malformed claims table fails to parse with an error naming the offending claim, and every consumer receives
  one parsed, typed form.

    - `[ ]` **1.2.a Claim and table schema**
        - A strict Zod object: `prompts` in today's `RecipePrompt` shape (`lib/types.ts`) and a list of claims, each
          with a target (one literal template path or one glob, relative to `arc/`), a class (`Framework`,
          `Configurable`, `Scaffolded`), and an optional condition parsed by the Task 1.1 parser. Field names are
          implementation detail. `computed_tokens`, which only `validateRecipe` reads, is not carried.
        - The schema keeps `validateRecipe`'s prompt rules: unique prompt ids, and `options` on every `select` and
          `multiselect` prompt.
        - A target is relative POSIX with no `..` segment and no leading `/`; a glob uses `*` only within a segment and
          never `**`.
        - Build `test-first` (one behavior at a time):
            - a valid table parses to the typed form
            - an unknown class, an unknown key, and a missing target are each refused with the claim's index
            - `**`, a `..` segment, and an absolute target are refused
            - a malformed condition is refused through the shared parser
            - a duplicate prompt id and a `select` prompt without `options` are each refused

    - `[ ]` **1.2.b Register the schema**
        - Register it as `strict-current` from its own module and compose it in `createProductionSchemaRegistry`
          (`src/production-schema-registry.ts`), as `registerCutMapSchemas` is; add its identity to
          `__tests__/helpers/production-schema-ids.ts`.

### `[ ]` **1.3 Install-set resolution from claims, listing, and configuration — D2**

- _Goal:_ One pure function says, for a parsed table, a listing of `arc/`, and an install configuration, which files
  install, where, and as what — and, for every listed file, the class its deciding claim gives.

    - `[ ]` **1.3.a Matching and the deciding claim**
        - In a glob, `*` matches any run of characters within one path segment except a leading `.`; every other
          character is literal.
        - Two literal claims on one file leave it ambiguous, as two globs with no literal do, so no runtime command
          picks between them.
        - Build `test-first` (one behavior at a time):
            - a literal claim decides over every matching glob
            - one matching glob decides
            - two matching globs with no literal leave the file ambiguous
            - two literal claims on one file leave it ambiguous
            - a file no claim matches is unclaimed
            - `*` does not cross `/` and does not match a leading `.`

    - `[ ]` **1.3.b The resolution result**
        - Installed entries carry template path, output path (through `resolveTemplateOutputBindings`,
          `lib/layout/template-output.ts`, which already refuses unsafe sources), and class. A file whose deciding
          claim's condition fails does not install; its deciding class is still reported.
        - Unclaimed and ambiguous files are reported, not thrown; each consumer applies its own policy (Task 2.4 and
          Task 4.1).
        - Build `test-first` (one behavior at a time):
            - a conditioned claim installs only where its condition holds
            - a file outside the install set still reports its deciding class
            - a `.template.md` source installs at its rendered output path
            - unclaimed and ambiguous files appear in the result, not the installed set

    - `[ ]` **1.3.c The claimed skill set and the runtime listing**
        - The claimed skills are the names of the `system/.internal/skills/*/SKILL.md` files a claim matches whose
          directory carries the `arc-` prefix, read with no configuration; unprefixed names belong to project skills
          (the skills README), so generation and removal never reach one.
        - The runtime listing walks the package's `arc/` directory (`getArcTemplatePath`, `lib/paths.ts`) into sorted
          POSIX paths of files only, and fails on a directory it cannot list or an entry it cannot examine, naming the
          path and the error, rather than returning part of the tree, since update plans a missing file's removal;
          `listArcFiles` (`lib/fs.ts`) skips both and leaves out `system/.internal/`, so it is not the walk.
        - Build `test-first` (one behavior at a time):
            - the claimed skill set lists every matched skill source by name
            - a claimed skill source without the `arc-` prefix is left out of the claimed skill set
            - the listing returns files only, sorted, with POSIX separators
            - a directory the walk cannot list, and an entry it cannot examine, each fail the listing, naming the path
              and the error

## **Phase 2:** One install authority

_Purpose:_ Turn `init-recipe.json` into the claims table and move every install consumer onto resolution, retiring the
hand lists, so a real install proves the authority end to end.

_Mode:_ `slice` through Phase 3 — closes on real installs and reconfigures resolved from the claims table alone, with
shipped text that matches them.

### `[ ]` **2.1 Retire the manifest's `layer` field — D2**

- _Goal:_ No plan or manifest entry ARC builds carries `layer`, and a manifest written before this change still
  validates, its leftover `layer` values dropped as it is read.

- _Rationale:_ `layer` only feeds itself — `applyChangePlan` rebuilds the arc-in-git set to recompute it — so it leaves
  first, while the old recipe still exists, and the claims switch in Task 2.4 carries none of it.

    - `layer` leaves `FileEntry` and `Layer` (`lib/types.ts`), `PlannedAddition` and `PlannedMerge`
      (`lib/manifest/plan.ts`), the `arcInGitFiles` parameter of `buildChangePlan` and `buildManifestFiles`, the set
      `applyChangePlan` rebuilds from the plan for `buildEntry`, `fileLayer` (`lib/classification.ts`), the arc-in-git
      set built in `runInit`, `update.ts`, and `reconfigure.ts`, `validateManifest` (`lib/manifest/store.ts`), and the
      tests asserting it, among them the manifest entries `framework-sync.test.ts` expects with `layer: "core"`.
    - `readManifest` (`lib/manifest/store.ts`) keeps only the fields `FileEntry` declares on each entry, so every plan
      and entry built from a manifest written before this change is free of `layer`.
    - Drop the leftover `layer` values from this repository's `.arc/system/.internal/manifest.json`.
    - Build `test-first` (one behavior at a time):
        - `validateManifest` accepts an entry carrying a leftover `layer`
        - `readManifest` drops a leftover `layer`, so a legacy entry carried forward as Scaffolded, one kept by a
          conflicted merge, and the skips of an `arc init --reconfigure` dry run carry none
        - `buildManifestFiles` writes entries without `layer`

### `[ ]` **2.2 Derive hook install mode from its path — D2**

- _Goal:_ A hook added under `system/.internal/githooks/` installs executable with no list to update, so Git never
  skips it.

    - `isExecutableInstallPath` (`lib/install-permissions.ts`) marks every file under `system/.internal/githooks/`
      except its `README.md`, beside the `.sh` rule; `EXECUTABLE_GITHOOKS` retires.
    - `runReconfigure` (`commands/reconfigure.ts`) applies `applyExecutableInstallPermissions`, as `runUpdate` does;
      it adds files from a newer package as well as from a changed answer.
    - In `runUpdate` and `runReconfigure` the pass covers the new manifest's entries except the Scaffolded ones the plan
      carried forward without writing (its skips), which the project owns; `runUpdate` passes every entry today, and a
      held file (Task 5.1) may be missing from disk. A Scaffolded file the command adds gets its mode like any other.
    - Build `test-first` (one behavior at a time):
        - each current hook stays executable
        - a new file under `githooks/` is executable
        - the `githooks/README.md` is not
        - `.sh` files elsewhere stay executable
        - a hook added to the package installs executable through `arc init --reconfigure`
        - a carried-forward Scaffolded `.sh` entry keeps its mode through `arc update` and `arc init --reconfigure`,
          and a Scaffolded `.sh` file either command adds installs executable

### `[ ]` **2.3 Move `run-shellcheck.sh` out of the package tree — D2**

- _Goal:_ `arc/` holds only installable content: the build script `lint:sh` runs lives outside it and outside the
  published `files`, and `lint:sh` still lints every shell file it did, the runner included.

    - Move `packages/arc-framework/arc/system/.internal/scripts/run-shellcheck.sh` to
      `packages/arc-framework/scripts/run-shellcheck.sh` and delete `.arc/system/.internal/scripts/run-shellcheck.sh`.
    - Point `lint:sh` in `packages/arc-framework/package.json` and the `lint:sh` check's `inputs` in
      `.arc/system/arc-checks.yml` at the new path, keeping the runner itself among the linted files.
    - Confirm `packages/arc-framework/package.json` `files` does not publish `scripts/`; run `lint:sh` from the new path.

### `[ ]` **2.4 Author the claims table and resolve every install consumer from it — D2, D7**

- _Goal:_ `init-recipe.json` is the only statement of what installs and as what: `arc init`, `arc update`,
  `arc init --reconfigure`, manifest building, change planning, and the Markdown authority all resolve through it, and
  the old lists no longer exist.

- _Note:_ The subtasks land as one commit — the table's new shape breaks every reader of `include_files` and
  `conditions` at once — so this parent is proposed for review as one increment.

- **Additional Context:** `notes-adopter-install-authority.md` § Implementation reminders

    - `[ ]` **2.4.a Author the claims**
        - Re-derive the unclaimed files against the tree first; sibling work still adds and removes recipe entries.
        - Claim today's membership with today's classes — Scaffolded for the PRD and technical-overview templates,
          Configurable for every `CONFIGURABLE_FILES` entry, Framework otherwise — using one glob per directory whose
          files share a class and literal claims for its exceptions (for example, `system/methods/*.md` Configurable
          with `system/methods/README.md` Framework).
        - Add the eleven unclaimed installable files (`branch-format` Configurable, the other ten Framework), make
          `strategy-team-coordination.md` and `strategy-planning-module.md` unconditional, drop the `team.mode` arm,
          and keep one conditional claim: `03_configure-external-integration.md` under `pm.mode == external`.
        - Claim the skill sources with one unconditioned Framework glob, `system/.internal/skills/arc-*/SKILL.md`.
        - Before the old code goes, compare in a scratch script: for each `pm.mode` and `team.mode`, resolution's set
          equals `resolveFileList`'s plus the intended additions, each previously claimed file's class equals
          `classifyFile`'s, and each addition carries the class named above.

    - `[ ]` **2.4.b Install and update from resolution**
        - `runInit` (`commands/init.ts`), `update.ts`, `reconfigure.ts`, `buildManifestFiles`, `buildChangePlan`, and
          `buildEntry` in `applyChangePlan` read the install set and classes from resolution over the runtime
          listing; the table is parsed by the Task 1.2 schema wherever it is loaded (`loadRecipeFile`).
        - An ambiguous file refuses the command, naming the package defect; an unclaimed file does not install.
        - Build `test-first` (one behavior at a time):
            - a fresh install writes exactly the resolved set with resolved classes
            - an ambiguous package file refuses `arc init` and `arc update` with the file named
            - a new file under a glob-claimed directory installs with no table edit
            - `arc update` over a package directory the walk cannot list, and over one holding an entry it cannot
              examine, refuses with the path, the error, and the spec § 9 remedy, leaves the installed files and the
              manifest unchanged, and completes once access is restored

    - `[ ]` **2.4.c Markdown authority from resolution**
        - `createMarkdownAuthority` and `loadMarkdownAuthorityContext` (`lib/markdown/authority.ts`) select sources
          from resolution and read the deciding claim's class for package sources outside the install set, where
          they fall back to `classifyFile` today.
        - An unclaimed package source has no deciding claim; the authority routes it as Framework, as `classifyFile`
          routes it today, and the coverage check refuses it at commit.
        - Build `test-first` (one behavior at a time):
            - a claimed source whose condition fails routes by its deciding class
            - an unclaimed source routes as Framework

    - `[ ]` **2.4.d Retire the hand lists and their readers**
        - `resolveFileList`, `classifyFile`, `SCAFFOLDED_FILES`, `CONFIGURABLE_FILES` and the comment above them,
          `validateRecipe`, `evaluateCondition` and its pattern, and the `include_files` and `RecipeCondition` types.
        - Move every test that builds or reads the old shape onto a small claims-table fixture helper — about 27 files
          under `__tests__/`, from `unit/template/recipe.test.ts` to the harness-hook integrations; find them by the
          retired names.
        - In `framework-sync.test.ts`, the recipe-membership assertions in the per-file shipping tests retire, as do the
          assertions pinning `strategy-package-project-sync.md` § File Inventory — its counts, which the new claims
          change, and the `assess-evidence-applicability.md` row, which Task 3.4 removes with the list;
          their pristine-content and trigger-row assertions stay, and the alignment test resolves through the table.
        - Tests that pin mode-dependent membership by behavior rather than by a retired name change with it:
          `init.test.ts` "excludes arc-in-git files when pm.mode=none" and `__tests__/e2e/reconfigure.e2e.test.ts`,
          which use the planning-module strategy as their `pm.mode` signal, switch to
          `03_configure-external-integration.md`, toggling `pm.mode` to and from `external`; `verify-integrity.test.ts`
          "requires newly enabled mode strategies even when the manifest excludes them" retires, since both strategies
          now install; `__tests__/e2e/init.e2e.test.ts` "init with --pm-mode arc-in-git installs arc-in-git files"
          drops its planning-module assertion and keeps its `pm.mode` and projected-root assertions.

    - `[ ]` **2.4.e Self-hosting manifest entries**
        - `.arc/system/.internal/manifest.json` gains an entry for each file this repository's install now resolves —
          the eleven newly claimed files and `strategy-team-coordination.md` — with its class and the hash of its
          `.arc/` copy, so the alignment test in `framework-sync.test.ts` passes.

### `[ ]` **2.5 Generate and remove skills from the claimed skill set — D2**

- _Goal:_ The skills a project installs, generates into harness directories, and removes on `arc join` are exactly the
  claimed skill sources, so a new skill needs no list edit and every skill source installs.

    - `CANONICAL_SKILLS` and its type retire (`lib/skills/resolution.ts`, `lib/skills/index.ts`); `generateSkills` and
      `removeArcSkills` (`lib/skills/generation.ts`) take the claimed skill set, which their callers in `arc init`,
      `arc update`, `arc init --reconfigure`, and `arc join` read from the table; `arc join`'s handler (`handlers/join.ts`)
      loads the table, which it does not today.
    - The skills README's opening paragraph says harness copies generate from the package's skill sources and stops
      calling the installed directory the source of truth; its "Default skill set" list stays.
    - Build `test-first` (one behavior at a time):
        - generation writes one harness copy per claimed skill
        - a skill source added under the claimed glob generates with no code change
        - `removeArcSkills` removes the claimed skills' directories and leaves others
        - an unprefixed project skill in a harness directory survives generation and `arc join`'s cleanup

## **Phase 3:** Shipped text follows the install

_Purpose:_ Make the shipped content describe and link to what installs now that both strategies are unconditional,
so every configuration's install is closed before the check that proves it lands.

_Exit criterion:_ A fresh `arc init` for each `pm.mode` installs exactly the resolved claim set besides the installer's
generated state (the manifest, the pristine store, the editor schemas under `system/.internal/schemas/`, and per-user
directories) — the eleven newly claimed files with their classes, both strategies, all fourteen skill sources and their
harness copies, hooks executable — `arc init --reconfigure` between `pm.mode` values adds or removes only the
external-integration step, and no shipped text describes a strategy as present only in one mode.

### `[ ]` **3.1 Name `.arc/` paths in skill sources from the repository root — D2**

- _Goal:_ Every link in a harness skill copy resolves, because skill sources carry no relative link target.

    - Rewrite the seven relative reference definitions in the `arc-design-audit`, `arc-task-audit`, and
      `arc-amend-design` skill sources as `.arc/` paths from the repository root in code spans, as the other skills
      already name them; write their `.arc/` copies with `npm run -s render:framework -- <package-source.md>`.

### `[ ]` **3.2 Make strategy text match unconditional install — D3**

- _Goal:_ No shipped text tells a reader a strategy is present only in one mode, and each strategy's firing condition
  carries its relevance instead.

    - `STRATEGY-INDEX.md` loses its legend sentence on mode-gated strategies and the `(arc-in-git)` and `(team mode)`
      markers; the planning-module entry's firing condition gains its mode — work under `pm.mode: arc-in-git`, or
      deciding whether to adopt it. This is a Configurable file: edit the package source and this repository's copy.
    - The same markers beside links in `strategy-work-planning.md` and `strategy-work-organization.md` go; prose that
      describes arc-in-git behavior, such as shelving back to the backlog, stays.
    - The Framework strategies' `.arc/` copies are written with `render:framework`.
    - `strategy-configurability-architecture.md`'s reconfigure lines say what each mode does now: `pm.mode` adds or
      removes the external-integration setup step; `team.mode` installs the same file set in every configuration
      while setting `team.mode` in `arc-config.yml` and `user.notes_push` (`buildConfigKeyOverrides`,
      `lib/config/index.ts`), and keeps its runtime consumers.
    - `strategy-planning-module.md`'s "Layer" paragraph, its `USER-INBOX.md` sentence under "What It Installs", and
      "Relationship to Core ARC" separate what `pm.mode: arc-in-git` adds from what every install creates:
      `runPostInitSetup` (`lib/setup.ts`) seeds `USER-INBOX.md` and `WORKING-MEMORY.md` for a resolved identity in every
      mode.

### `[ ]` **3.3 Retire install-condition logic from `verify-integrity.sh` — D3**

- _Goal:_ `verify-integrity.sh` expects every strategy `STRATEGY-INDEX.md` indexes, with no install-condition logic left
  in bash.

    - Delete `strategy_expected`, its "excluded by install mode" branch, and the manifest read that feeds it
      (`arc/system/.internal/scripts/verify-integrity.sh`, both copies).
    - In `__tests__/integration/scripts/verify-integrity.test.ts`, the unreadable-manifest cases and "uses the active
      modes when an installation has no manifest" retire with the manifest read; its other cases and the commit-msg
      hook test in `init.test.ts` pass.

### `[ ]` **3.4 Point inventory references at the claims table — D3**

- _Goal:_ Every document that pointed at a hand-kept inventory names the claims table or the self-hosting manifest, so
  no reader is sent to a list that no longer exists.

    - The PRD and technical-overview templates' header comments "(per `classification.ts`)" and
      `strategy-file-classification.md`'s pointer to a layer-annotated inventory name the claims table.
    - `DEV-RULES.PROJECT.md` § Package-Project Sync's file-inventory pointer and `strategy-package-project-sync.md`
      § File Inventory's hand counts and lists give way to the self-hosting manifest, already named there as the
      reviewable inventory.

### `[ ]` **3.5 Install from the claims table end to end** — validate exit criterion at segment scope

- _Goal:_ The exit criterion holds on real installs in scratch repositories, not only in unit tests.

## **Phase 4:** Coverage and closure check

_Purpose:_ Gate the commit on one check that proves every package file is claimed and every configuration's install is
closed under its own links, as the shipped hook would judge it over the tracked package with the ignore patterns ARC's
code writes for `.arc/` (spec § 4 item 6).

_Mode:_ `slice` — closes on a declared commit-gate check that refuses each defect with its remedy and passes the tree.

_Exit criterion:_ The declared check passes with zero diagnostics over every derived configuration, refuses each defect
class and then passes once its remedy is applied, keeps the default widening — on a changed-scope request it is selected
on a change to one of its declared inputs and not on a change another check's inputs cover with no widening trigger —
and costs about one configuration's audit as a cold process.

### `[ ]` **4.1 Coverage check over the tracked listing — D4, D9**

- _Goal:_ Every way the table and the tree can disagree fails as a named defect with its remedy, before any install
  trips on it.

    - A pure function over the tracked listing, the parsed table, method frontmatter, and the skills README.

    - `[ ]` **4.1.a Claim-to-file refusals**
        - Build `test-first` (one behavior at a time), each refusing with its § 9 remedy and passing once it is
          applied:
            - a tracked file no claim matches
            - a file two globs match with no literal claim
            - two claims with the same target, literal or glob
            - a claim matching no file, a literal with no source included

    - `[ ]` **4.1.b Class and placement refusals**
        - Read only frontmatter for the `override-active` key's presence, never body text, through the generic reader
          (`lib/frontmatter/generic.ts`) rather than the method frontmatter schema, which requires the key.
        - Build `test-first` (one behavior at a time), each with its remedy and its passing repair:
            - a method carrying `override-active` under a class other than Configurable
            - a method claimed Configurable without the key; the methods README and non-method Configurable files are
              unchecked
            - a claim whose `.arc/` output path lies under an ignore pattern ARC's code writes for `.arc/`: an entry in
              `ARC_GITIGNORE_ENTRIES` (`lib/template/files.ts`) — every directory under `.arc/user/`, including one that
              is not an identity name (`.arc/user/shared_assets/guide.md`), which `isProjectedPath` misses, and the
              machine-local `pristine.json` and `worktree-marker.json` — or a pattern `projectionExcludePatterns`
              returns (`lib/store/projection/excludes.ts`: the lifecycle roots and `.arc/system/.local/`), or the
              editor-schema directory `.arc/system/.internal/schemas/` (`lib/schema-command/editor-documents.ts`)
            - a skill claim carrying a condition
            - a claim matching a skill source whose directory lacks the `arc-` prefix

    - `[ ]` **4.1.c Skills README agreement**
        - Build `test-first` (one behavior at a time):
            - a "Default skill set" list — one bullet per skill, its name in a code span — missing a claimed skill, or
              naming an unclaimed one, fails with the line to add or remove

### `[ ]` **4.2 Derive the configuration matrix from prompts and predicates — D5, D9**

- _Goal:_ The closure check covers every configuration the table's conditions and the package's `arc:if` predicates
  can distinguish, so a key or value both the table and the CLI carry widens the matrix with no change to the check,
  and one no prompt can produce fails.

    - Collect predicate keys from claim conditions and from the `arc:if` directives of the files `needsRendering`
      selects, recognized as `renderConditionals` recognizes them; a file installed verbatim carries any directive as
      text. A `select` prompt's values are its `options`, a `confirm` prompt's are `true` and `false`, keyed by its
      `config_key`; take the cross product. Answers outside it are fixed: `tools`, and a fixed `project_name`, a sample
      holding `(` and no space that `arc init` accepts as a project name, under which Task 4.4 refuses the
      name-dependent links spec § 5.1 and § 5.3 list; Markdown syntax a project writes into its own name, and the
      placements where spec § 5.1 says a name can change how the surrounding Markdown parses, stay outside the
      guarantee. A second accepted sample, whose heading slug differs from the first's, renders each output carrying a
      token a second time for Task 4.4's anchor rule.
    - The CLI never reads the table's prompts, so a parity test holds them to the answers it accepts. It enumerates
      every `ProjectManagementModeSchema.options` value (`commands/init-input.ts`) with each `teamMode` value through
      `buildConfigMap`; the table's `select` and `confirm` prompts name exactly the keys it sets other than `tools`, and
      each prompt offers exactly the values its key takes across those answers.
    - Build `test-first` (one behavior at a time):
        - a `select` key and a `confirm` key each contribute their values
        - a key set by a multi-select prompt (`tools`) fails with its remedy
        - a key no prompt sets fails with its remedy
        - an `==` and a `!=` test on a value outside its key's set each fail with their remedy
        - the package's current tree derives exactly `none`, `arc-in-git`, and `external`
        - the table's prompts and the CLI's accepted answers agree; a prompt option the CLI rejects, and a prompt
          missing a value its key takes (a `team.mode` select offering only `false`), each fail the parity test

### `[ ]` **4.3 Render and audit each configuration's install in memory — D5**

- _Goal:_ For each configuration, the check sees exactly the Markdown `arc init` would write, rendered by the
  installer's own functions, and audits its links without touching disk.

    - Resolve each configuration's install set from the tracked listing (Task 1.3) and render its Markdown through
      `renderTemplate` (`lib/manifest/apply.ts`), which composes `renderTokens` and `renderConditionals`, with
      in-memory reads and the tokens and overrides `buildTokenMap` and `buildConfigKeyOverrides`
      (`lib/config/index.ts`) build from the configuration's answers, as `arc init` builds them; never copy their logic.
    - Audit every installed Markdown output except names starting `template-`, with `auditLinks`
      (`src/scripts/audit-links.ts`) over in-memory `LinkAuditIo` whose `kind` reports a directory when an installed
      output lies beneath it.
    - Expose each configuration's rendered outputs for Task 6.1's byte comparison.
    - Build `test-first` (one behavior at a time):
        - a broken link in installed content is reported with its configuration named
        - a link to a conditionally installed file is reported only in the configurations that omit it
        - a link to an installed directory passes
        - `template-*` outputs are skipped; a `.template.md` source is audited under its output name

### `[ ]` **4.4 Hook-pattern pass and the skill relative-target rule — D5, D9**

- _Goal:_ The check refuses every link the shipped hook would refuse, any relative target in a skill source, and any
  same-file anchor whose heading is missing, comparing each rendered output with the tracked package under the ignore
  patterns ARC's code writes for `.arc/`, within the boundary for the project name that spec § 5.1 states; an ignore
  rule outside those lists is outside the check (spec Trust and safety).

    - Beside `auditLinks`, not inside it, a pass over each audited output's source text sanitized as
      `arc/system/.internal/scripts/validate-links.sh` sanitizes it, extracting inline links, definitions, and full
      references with the hook's patterns; existence accepts a file or a directory holding one.
    - A full reference's label holding a regular-expression metacharacter is refused, since the hook inserts the label
      unescaped into `grep -qiE`; any other label must equal its definition's label byte for byte, since the hook's case
      folding depends on its locale (a Turkish locale does not pair `I` with `i`) while identical text matches in every
      locale. A label holding a code span is refused too: `sanitize` masks every code span to one placeholder, so two
      different code-span labels match in the hook while the parser leaves the reference as text.
    - Undefined references: parse each audited output again with a placeholder definition appended, after a blank line,
      for every definition label its package source carries and the output lacks; a link or image reference resolved
      only through a placeholder is refused as undefined. The hook's line patterns miss link text that wraps a line, and
      the parser shows a collapsed or shortcut reference as text once its definition is gone.
    - Each placeholder must parse back as a definition node, identified by its position after the output's end; one
      that does not shows the output ends inside a block the rendering left open, and that output is refused with the
      spec § 9 remedy.
    - Name-dependent links: in a package Markdown source, a `{{TOKEN}}` placeholder inside a link, image, or definition
      target, or inside a reference label on either side, is refused. Render each output carrying a token under both
      of Task 4.2's samples and take `headingAnchors` of each: an anchor present under the first and absent under the
      second is one the name produces, and a link whose fragment, decoded as `checkTarget` decodes it, resolves to one
      is refused. Each refusal names the token and its remedy.
    - Same-file anchors: each target that is only a `#fragment` in an audited output, which `auditLinks` and the hook
      both skip, is checked against that output's heading anchors (`headingAnchors`, `src/scripts/audit-links.ts`),
      taking targets from both the Markdown parse's links, images, and definitions and this pass's extraction. An empty
      fragment, `#` alone, passes, as the hook passes it.
    - Skill sources: any relative target the parse or the hook-pattern pass finds, except a `#fragment`-only one.
    - Build `test-first` (one behavior at a time):
        - a broken link inside an HTML comment, a `~~~` fence, an indented code block, a fence nested in a list, and
          escaped brackets is each refused
        - an undefined reference left by an `arc:if` block is refused, including one whose link text carries inline
          markup, one whose link text wraps a line, and a collapsed reference; each passes with its definition kept
        - an output an `arc:if` block leaves inside an open code fence or HTML comment after removing a definition is
          refused — a fence whose closing line the block removes, one after a byte-order mark, and one an HTML block hid
          in the source whose opening tag the block removes — and passes once the block's lines sit on one side; a fence
          wholly inside an `arc:if` block passes
        - a reference label holding `(` is refused with its rename remedy, even with a matching definition
        - a usage and a definition whose labels are different code spans are refused, though the hook matches them, and
          pass once both labels are the same plain text
        - a label differing from its definition only by case (`[Install]` against `[install]:`) is refused with its
          remedy, and passes once written as the definition is
        - a `{{PROJECT_NAME}}` token inside a link target is refused with its remedy, as is an unknown `{{TOKEN}}`
        - a token in a reference label, on one side or both and inside a code span, is refused naming the token, and
          passes once both labels are the same plain text without it
        - a fragment resolving to a heading carrying a token, written plainly or percent-encoded, is refused naming the
          token, and passes once it names a heading without one
        - a link to an HTML anchor whose `id` carries a token is refused, while a link to a fixed anchor beside it
          passes
        - a link to a fixed heading whose text holds the first sample's slug passes
        - a same-file link whose heading an `arc:if` block removes is refused, including one whose link text spans a
          line; one whose heading stays passes, as does a bare `#` definition
        - a link to an installed directory passes both this pass and `auditLinks`
        - a relative target in a skill source is refused when found by each source; a `#fragment` target passes

### `[ ]` **4.5 Keep the link audit near one configuration's cost — D5**

- _Goal:_ Auditing every derived configuration costs about one configuration, and `lint:arc:links` gets faster, without
  changing what either audit reports.

    - `auditLinks` accepts a parse cache keyed by content and shared across calls; one parse serves a file's links
      and its heading anchors, where `headingAnchors` parses each target again today; a file containing none of
      `](`, `]:`, or `][` skips the link parse.
    - Build `test-first` (one behavior at a time):
        - a shared cache parses each distinct content once across calls
        - anchors come from the same parse as links
        - a file with no link syntax is not parsed for links
        - `__tests__/unit/scripts/audit-links.test.ts` and `__tests__/integration/audit-links.test.ts` keep their
          results
    - Record the cold-process cost of one configuration's audit before and after.

### `[ ]` **4.6 Run the combined check against the index — D6, D9**

- _Goal:_ One command reads the file listing and every file's content from the index its gate supplies, never the
  working tree, and reports coverage and closure diagnostics together, each with its remedy.

    - A script under `src/scripts/` with a root `npm` script, in the shape of `lint:arc:links`; read the listing with
      `git ls-files` and content from the index, honoring `GIT_INDEX_FILE` as `lint-markdown-underwrap.ts` does.
    - Before reading, refuse when the script or its relative source imports differ from the index, as
      `lint-markdown-underwrap.ts` does for its own: `assertIndexedMarkdownCheckerAlignment` over
      `resolveIndexedMarkdownCheckerPaths` with the new script as its entry path (`lib/markdown/checker-alignment.ts`).
      The npm launcher and the parser packages load from the working tree, as for the other code checks at the gate.
    - Build `test-first` (one behavior at a time):
        - a defect staged but absent from the working tree is reported
        - a defect in the working tree but not staged is not
        - a change to the check's own source, staged in part, refuses with the files to stage or revert
        - the exit status fails on any diagnostic and passes on none

### `[ ]` **4.7 Declare the check at the commit gate — D6**

- _Goal:_ `arc check` selects the check at the commit gate by its declared inputs — the package tree, the claims table,
  and CLI source — and the gate's default widening.

    - Run the command over the head first and fix any remaining diagnostic at its source by its remedy.
    - Declare it in `.arc/system/arc-checks.yml` at `gate: commit` with `reads_index: true` and `inputs` of
      `packages/arc-framework/arc/**`, `packages/arc-framework/init-recipe.json`, and `packages/arc-framework/src/**`,
      keeping the default `widen`, so `arc check` selects it as it does every widening check (`resolveCheckSelection`
      and `selectCheckInputs`, `lib/checks/selection.ts`), a global input such as the lockfile, which can change the
      parser the check runs, included.

### `[ ]` **4.8 Gate the commit on a closed install** — validate exit criterion at segment scope

- _Goal:_ The exit criterion holds through `arc check`, including, on changed-scope requests, selection on a change to
  its inputs and on a global-input change and none on a change another check's inputs cover with no widening trigger,
  and the measured cold cost.

## **Phase 5:** Reclassification guard

_Purpose:_ Keep a claim that raises ARC's ownership of a file from taking over a copy the project had edited when the
command read it, through the update and reconfigure paths that plan it.

_Mode:_ `slice` — closes on update and reconfigure holding edited raised files and taking over unedited ones.

_Exit criterion:_ Over a fixture install with a raised claim, an edited file keeps its recorded class across two
consecutive updates and is reported, an unedited one — a copy of a uniform-ending render the checkout converted included
— takes the claimed class and new bytes with a matching `pristine_hash`, and `arc init --reconfigure`, with a setting
changed so it plans, behaves the same.

### `[ ]` **5.1 Plan a raised claim by the file's recorded state — D8**

- _Goal:_ `buildChangePlan` keeps an edited file under its recorded class and lets an unedited one take its claimed
  class, from inputs alone.

    - A raise is Scaffolded to Configurable or Framework, or Configurable to Framework. `buildChangePlan` takes the
      current copies of raised files and compares each copy's hash — as read, with CRLF normalized to LF, and with LF
      expanded to CRLF — with the entry's `pristine_hash`; any match counts as unedited, since `hashContent` hashed
      the render exactly as installed. An entry with no hash is held.
    - The copies are an optional input: without it, `buildChangePlan` plans every file by its claimed class, as it
      does today; with it, a raised file absent from the copies is missing from disk and held. Task 5.3 passes the
      copies from both commands and makes the input required, so each task's commit passes both type checks; no
      claim the package ships raises a class.
    - A held file plans under its recorded class: a Configurable merge, or a Scaffolded skip. An unedited file plans
      under its claimed class; under Configurable its merge carries the copy as its baseline.
    - `reclassified` lists only files planned under a class other than the recorded one; held files go to a held list
      the reports print instead.
    - Build `test-first` (one behavior at a time):
        - each raise direction holds an edited file under its recorded class, listed as held and not as reclassified
        - each raise direction plans an unedited file under its claimed class
        - a copy differing only by CRLF counts as unedited, as does one whose recorded render carried CRLF, read as
          installed or checked out as LF
        - a copy whose recorded render mixed line endings, checked out as LF, is held
        - an entry with no `pristine_hash` is held, as is a raised file missing from disk
        - without the copies input, a raised file plans under its claimed class
        - an unedited file raised to Configurable carries its copy as the merge baseline

### `[ ]` **5.2 Record the planned class and take over unedited files — D8**

- _Goal:_ `applyChangePlan` records the class the plan used, so a hold lasts until the copy matches its recorded hash,
  and an unedited raised file ends with the new bytes, their hash, and, under Configurable, its new baseline.

    - `buildEntry` takes the planned class instead of re-deriving it from the claim.
    - A held Configurable merge that leaves the new render, because the package now ships the project's edit, records
      that render's hash, so a later plan finds the copy matching and takes the file over. A clean merge that keeps an
      edit, a conflicted merge, and a file kept local without its baseline leave a copy that differs from the bytes
      its recorded hash covers.
    - An unedited file raised to Configurable goes through the existing merge path: base and current match, so
      `mergeFileContents` returns the new render, which is written, hashed, and stored as the baseline. Under
      Framework the ordinary overwrite does this.
    - Build `test-first` (one behavior at a time):
        - a held Scaffolded file is carried forward as Scaffolded with its class and hash unchanged
        - a held Configurable merge records Configurable and refreshes `pristine_hash`; a conflicted one keeps the old
          entry
        - a held Configurable merge whose result is the new render records a hash the next plan matches, and that plan
          takes the file over, including one whose entry had no hash
        - an unedited file raised to Configurable ends with the new bytes, a matching `pristine_hash`, and the new
          render in the pristine store
        - an unedited file raised to Framework is overwritten with a matching `pristine_hash`

### `[ ]` **5.3 Read raised copies in update and reconfigure and report held files — D8**

- _Goal:_ `arc update` and `arc init --reconfigure` feed the plan the copies it compares and tell the person which
  files they held, under which classes, and on which condition, with the takeover rule: an update takes a held file
  over once its copy matches its recorded hash, and otherwise taking it over needs a migration.

    - Both commands find the raised files by comparing each manifest entry's recorded class with resolution's class,
      read their current copies once, before the write preflight, and pass the same copies to both `buildChangePlan`
      calls (`update.ts` and `reconfigure.ts` plan once, recover baselines, and plan again), so the write preflight
      checks the plan that is applied. With both commands passing them, the copies input to `buildChangePlan` becomes
      required. A copy whose read reports that it does not exist (`ENOENT`), a dangling link included, is missing; any
      other read failure, such as a copy it cannot read, a directory at its path, or a file where a directory above it
      belongs, stops the command before it writes an installed file or the manifest, with the path, the error, and the
      spec § 9 remedy (spec § 2.3).
    - A held Scaffolded file is not a merge, so `resolveMissingBaselines` never reaches it; a held Configurable file
      goes through baseline recovery and the merge unchanged, with the same outcomes as a Configurable file no claim
      raised, a `manifest.baseline-missing` refusal among them. A takeover is a merge with its baseline, so the write
      preflight (`refuseUnsafePlanWrites`) refuses an uncommitted change `git status` reports to its copy, as it does
      for every merge: in `runUpdate` after its first plan, and in `runReconfigure` before its removal prompt and again
      after it.
    - The reports name each held file with its recorded and claimed classes and the Task 5.1 condition that held it —
      its copy differs from the recorded hash, its copy is missing, or its entry has no hash — and state the standing
      rule: an update takes a held file over once its copy matches its recorded hash, and otherwise taking it over needs
      a migration. The reports print when the command completes; a refusal reports itself instead. They also list the
      plan's `reclassified` files: `buildUpdateSummary` (`commands/update.ts`) for `arc update`, and `handleReconfigure`
      (`handlers/init.ts`), which today lists conflicted and kept files beside its counts, for `arc init --reconfigure`,
      and its dry-run report, `formatDryRunReport`, which today lists only additions, removals, and merges.
    - Build `test-first` (one behavior at a time):
        - an edited Scaffolded file raised to Configurable is held and reported, with no `manifest.baseline-missing`
          refusal and no pristine store
        - for each raise direction, an edited file stays held and reported across two updates, with the changes
          between them committed and its recorded class asserted after each
        - `arc init --reconfigure`, with a setting changed so it reaches planning, holds and reports as `arc update`
          does
        - a raised file edited from `resolveRemovals` while `arc init --reconfigure` waits on its removal prompt is
          refused by the uncommitted-changes check, and once the edit is committed, running it again holds the file and
          reports it
        - `arc init --reconfigure` prints a held file as held and a planned class change as reclassified, with and
          without `--dry-run`
        - a raised script recorded Scaffolded and missing from disk is held, and `arc update` completes, reports it, and
          does not write it
        - a raised file's copy it cannot read, a directory at a raised file's path, and a file where a directory above
          one belongs each refuse `arc update` with the path, the error, and the spec § 9 remedy, leaving the installed
          files and the manifest unchanged; the unreadable copy completes once it is readable again
        - a held Configurable file whose edit the next package version ships is merged by one update and, once that
          update is committed, taken over by the next
        - each held file is reported with the condition that held it: an edited copy, a missing copy, and an entry
          with no hash
        - a held Configurable file with no pristine store, whose copy, last installed render, and new render all
          differ, makes `arc update` refuse with `manifest.baseline-missing` and no hold report

### `[ ]` **5.4 Hold and take over through real updates** — validate exit criterion at segment scope

- _Goal:_ The exit criterion holds through `arc update` and `arc init --reconfigure`, changing a setting so it plans,
  against a fixture package whose table raises a claim.

## **Phase 6:** Install tests and self-hosting

_Purpose:_ Carry the closure result to what `arc init` writes, align this repository's tests with the claims table, and
give a new Framework Markdown source a way to commit.

_Mode:_ `slice` — closes on derived-configuration install tests and a new Framework source committing through
`render:framework`.

_Exit criterion:_ The derived-configuration block runs three installs asserting whole-tree equality and Markdown byte
identity with the closure render, and a new Framework Markdown source commits once `render:framework` writes its copy
and the printed manifest entry is added, along with any `format:tables` line the assertion prints, while a new file of
another kind is refused with the hand-placed-copy remedy.

### `[ ]` **6.1 Derived-configuration install membership tests — D6**

- _Goal:_ Each real install in `init.test.ts` proves it wrote exactly the resolved set, and that its Markdown matches
  the render the closure check audited, so the closure result reaches what `arc init` writes.

    - `[ ]` **6.1.a Derived-configuration block**
        - "fresh membership across recipe arms" iterates Task 4.2's derived configurations — three, where it runs six;
          each install asserts the tree `listFiles` lists, its paths normalized to POSIX before filtering and without
          per-user directories and the installer's generated state (the manifest, the pristine store, and the editor
          schemas under `system/.internal/schemas/`, which the fixture does not write), equals the resolved set, and
          each installed Markdown output is byte-identical to Task 4.3's render from the same answers.

    - `[ ]` **6.1.b Retire what the block subsumes**
        - The default block's per-file "installs X" tests retire; its per-user seed test gains the byte comparison
          against the internal templates the arc-in-git seed test makes, and the arc-in-git seed test retires.
        - The team-mode block stays; in the arc-in-git block the `pm.mode` configuration assertion stays, and the
          whole-tree assertion subsumes its planning-module and projected-root assertions and the no-completed-atomic
          test.

### `[ ]` **6.2 Framework-sync assertions follow the claims table — D6**

- _Goal:_ This repository's own checks fail with a printed fix when its manifest or its `format:tables` inputs drift
  from the claims table.

    - The alignment test ("keeps the self-hosting manifest aligned…") stays strict and, on failure, prints the manifest
      entry a missing file needs — its class and the hash of its `.arc/` copy.
    - A new assertion: the `format:tables` `inputs` select every `.arc/` copy with a package counterpart that
      `routeMarkdownFormatting` (`lib/markdown/authority.ts`) routes `format-direct`, and no copy with a package
      counterpart that it refuses, whether through a literal entry or a glob, since `routeOrThrow`
      (`lib/markdown/format-plan.ts`) refuses such an operand; a failure prints the line to add or remove — for a
      refused copy, its literal entry or an exclusion for the glob that selects it.
    - A Framework copy that the `.arc/reference/adr/**/*.md` glob selects fails the assertion, printing the exclusion to
      add, and passes once it is added.
    - Add the copies the inputs miss — at this writing `disposition-report`, `pull-request-format`, `read-load-set`,
      `assess-start-readiness`, `discover-next-work`, `assess-parallel-fit`, and `branch-format`.

### `[ ]` **6.3 Pending Framework Markdown through `render:framework` — D7, D9**

- _Goal:_ A new Framework Markdown source can be committed by running `render:framework`, while every other consumer
  keeps refusing a missing copy and names the remedy for the file's kind.

    - Loaded by `render:framework` (`prepareFrameworkProjection`, `lib/markdown/format-plan.ts`), the authority records
      a selected Framework Markdown source with no copy as pending instead of refusing `markdown.output-missing`, and
      `render:framework` writes its copy.
    - `prepareFrameworkProjection` validates a pending copy's write path without the listing check, since Git has no
      file to list (`assertMarkdownPathSelected`, `lib/markdown/selection.ts`), refusing it when Git would ignore it
      (`git check-ignore`), and walks it through its nearest existing ancestor rather than the absent file
      (`validateExplicitMarkdownPaths`), keeping the containment and symbolic-link refusals; `planFrameworkProjection`
      plans an absent original as changed.
    - Every other consumer, `format:tables` among them, keeps the refusal, naming
      `render:framework <package-source.md>` for Framework Markdown and a hand-placed copy for any other class or file
      type.
    - Build `test-first` (one behavior at a time):
        - `render:framework` writes the copy of a pending Framework Markdown source, including a new skill whose
          `.arc/` skill directory does not exist yet
        - a pending copy whose nearest existing ancestor is a symbolic link is refused, as is one at a path Git ignores
        - `format:tables` refuses the same pending source with the `render:framework` remedy, and passes once the
          copy exists
        - a missing copy of a Configurable source is refused with the hand-placed-copy remedy, and passes once placed

### `[ ]` **6.4 Commit a new Framework source end to end** — validate exit criterion at segment scope

- _Goal:_ The exit criterion holds by adding a scratch Framework Markdown source and committing it through the gate,
  then removing it.

    - Claim the scratch source Framework under `arc/reference/adr/`, where the `.arc/reference/adr/**/*.md` glob
      selects its copy, so its commit also takes the exclusion the `format:tables` assertion prints.
    - Time the integration tier on one runner at the work unit's base commit and at this head; the report gives both
      times, and Goal 5 holds when the second is lower.

## **Phase 7:** Verification

### `[ ]` **7.1 Complete verification** — load and follow `verify-work-unit.md`

---

## Success Criteria

- `[ ]` The coverage check passes with every file under the package's `arc/` claimed, and its tests refuse each § 4
  defect with its remedy and pass once the remedy is applied.
- `[ ]` The closure check passes with zero diagnostics for every derived configuration, and its tests refuse a broken
  link, an undefined reference left by an `arc:if` block (inline-markup and wrapped link text included), a hook-only
  broken link such as one inside an HTML comment, a reference label the hook would read as a pattern, that holds a code
  span, or that differs from its definition's, any `{{TOKEN}}` in a link target or reference label, a link to an anchor
  the project name produces, a same-file anchor whose heading an `arc:if` block removes, a relative skill target, a key
  no `select` or `confirm` prompt sets, and a condition value its key never takes.
- `[ ]` A fresh install for each `pm.mode` passes `validate-links.sh` over its rendered tree, and the packed `arc/`
  files (`npm pack --dry-run --json --ignore-scripts` in the package directory) equal the tracked ones, run once as
  completion evidence.
- `[ ]` The derived-configuration block in `init.test.ts` runs three installs, each asserting whole-tree equality and
  Markdown byte identity with the closure render. The integration tier runs faster than at the base commit, both timed
  on the same runner.
- `[ ]` `include_files`, `SCAFFOLDED_FILES`, `CONFIGURABLE_FILES`, `CANONICAL_SKILLS`, `EXECUTABLE_GITHOOKS`,
  `strategy_expected`, `validateRecipe`, `evaluateCondition`'s parser, `fileLayer`, and the manifest's `layer` field are
  gone, and one parsed claims table feeds `arc init`, `arc update`, `arc init --reconfigure`, `arc join`, skill
  generation and removal, and the Markdown authority.
- `[ ]` Guard tests show each raise direction holding an edited file across two updates with a report, an unedited file
  taking its claimed class and bytes with a matching `pristine_hash`, an entry with no hash held, a held file taken over
  once a merge leaves the new version and that merge is committed, each held file reported with the condition that held
  it, and `arc init --reconfigure` behaving the same.
- `[ ]` A hook added under `system/.internal/githooks/` installs executable without being listed anywhere, through
  `arc init`, `arc update`, and `arc init --reconfigure`.
- `[ ]` No skill source carries a relative link target, and every link in a harness skill copy resolves.
- `[ ]` The shipped-text changes in § 2.8 and § 3.3 are made, and `verify-integrity.sh` has no install-condition logic.
- `[ ]` A new Framework Markdown source commits after `render:framework` writes its copy and the printed manifest entry
  is added, along with any `format:tables` line the assertion prints; another kind of new file is refused with the
  hand-placed-copy remedy; the alignment test prints a missing manifest entry; the `format:tables` assertion passes with
  every missing copy added.
- `[ ]` The commit-gate check declares the § 6.1 inputs with the default widening, and on a changed-scope request is
  selected on a change to one of them and not on a change another check's inputs cover with no widening trigger; it
  refuses a partially staged change to its own source, and as a cold process over every derived configuration costs
  about one configuration's audit.
- `[ ]` `run-shellcheck.sh` lives at `packages/arc-framework/scripts/run-shellcheck.sh`, its `.arc/` copy is gone, and
  `lint:sh` passes from the new path.
- `[ ]` All quality gates pass (tests, linting, type checking)
- `[ ]` Ready for integration
