# Task List: Naming Conventions

- **Design:** `spec-naming-conventions.md`

---

## **Phase 1:** The CLI's visible text and its command group

_Purpose:_ Segment 1 of three. The CLI's help, output, refusals and remedies read "design unit" or "work item", and
`arc wu reconcile` becomes `arc design-unit reconcile`. The check every segment enumerates with is built and proven
first, and it lists the CLI's existing uses of the new terms before any substitution blurs them.

_Mode:_ `replication` — closes when the CLI's visible text and its command group are exhausted and batch-verified.

_Exit criterion:_ The leftover-term check over `packages/arc-framework/src/` literals finds no vocabulary term and no
`wu` command path outside its allow-list, apart from the paths and names Phases 2 and 3 rename, and the suite passes.

_Design decisions:_ Each substitution batch (1.3–1.6) applies notes § Execution rules 1–4, and reviews the existing
"work item" literals 1.1.d assigns it under § 1's sense rule. A literal whose old term is a renamed path or name stays
for its Phase 2 or 3 task. A batch is done when the check's source-literal run over its areas reports only kept names
and those renamed-path terms, and the tests that pin its literals pass.

### `[ ]` **1.1 The leftover-term check, self-checked at `8e7757afc8` — § 10, § 9, § 1**

- _Goal:_ One script finds every old term § 10 names, on every surface class it names, and is proven by reporting each
  known instance at `8e7757afc8`. Its runs give each segment its sites, and give § 1's sense review the CLI's existing
  uses of "work item" and "design unit(s)" before segment 1 substitutes any.

- _Note:_ The check lives and runs as `notes-naming-conventions.md` § Execution rules 9 states. With no tracked change,
  the task closes with `arc task close 1.1 --state-only` after the save.

    - `[ ]` **1.1.a Write the check into the notes**
        - Terms: the vocabulary terms, with Markdown soft-line-break matching; the path and name terms, with `wu` as a
          whole literal and the kept `wu-reconcile` and `current-wu-reconcile` not matching.
        - Surfaces, each runnable alone so a segment can scan its class:
            - source literals through the compiler API, with import specifiers excluded and § 10's whitespace rule;
            - `join` and `resolve` calls in source and tests, as their literal arguments joined with `/`;
            - shipped files as lines, with owned sections of mirrored Configurable files under the internal-dev rule;
            - configuration;
            - tests, for path and name terms only: TypeScript and JavaScript files through the compiler API, as source
              is, leaving out comments and the title argument of `describe`, `it` and `test`, and fixtures as lines;
            - tracked internal-dev records and unshipped tooling, as lines, for path and name terms only.
        - Owned content takes the internal-dev rule. That means this repository's filled-in copies of
          `DEV-RULES.PROJECT`, `QUICK-REFERENCE`, `AGENT-BRIEF.PROJECT`, `PROJECT-PRD` and `TECHNICAL-OVERVIEW`, and
          `STRATEGY-INDEX`'s Project Strategies section. It also means each `.override` section of an `.arc/` method
          that sets `override-active: true`, today `assess-boundary-fit` and `testing-standards`. Name each with its
          reason, so the list is reviewed with the allow-list.
        - The exclusions, the coverage search, and the allow-list as named senses (§ 10).
        - Output lists each match by surface class, file, line and term, then counts per class and the allow-listed
          matches by sense, in a form the verification record can hold.

    - `[ ]` **1.1.b Prove it at `8e7757afc8`**
        - Run it over a scratch tree of that commit (`git archive`), and confirm it reports every known instance in
          § 10: the line-broken term in `DEV-RULES.ARC.md`, `briefs/` in `maintain-project-docs.md` and the package
          `README.md`, the 23 `# Atomic Inbox` fixture lines, the four `wu reconcile` literals, the two component-joined
          template paths, and the bare workflow name in ADR-024. It also reports the
          `"arc wu reconcile dependent --apply --json"` literal in `wu-reconcile.e2e.test.ts` and leaves out that file's
          `describe("arc wu reconcile", …)` title and the `USER-INBOX` comment opening `inbox-state.test.ts`. Fix a miss
          in the script before any later run counts.

    - `[ ]` **1.1.c Snapshot the CLI's existing uses of the new terms**
        - First confirm, for each of the four removals, that `arc status <slug>` shows it shipped and that its pull
          request's merge commit is on this repository's `main` and is an ancestor of this head. `arc status` names no
          commit, and archiving clears the meta's Branch field: take the `PR URL` that `arc view meta --for <slug>`
          records, read `gh pr view <url> --json state,mergeCommit`, run `git fetch origin main`, and check its merge
          commit with `git merge-base --is-ancestor <merge> origin/main` and again against `HEAD`. Stop if the URL is
          `[none]`, the pull request is not merged, or its merge commit is not an ancestor of both.
        - Record the next free ADR number in notes § ADR number, for task 5.3.a (spec § 11).
        - Every "work item" and "design unit", spaced or hyphenated and singular or plural, in a source literal
          containing whitespace, with its file, line and sense, in notes § Existing uses of the new terms. It includes
          the "work-item occupancy" of `arc locus release`'s help in `cli.ts` and `cli-help-summaries.ts`. Segment 3
          takes its prose list at its own head (4.1).

    - `[ ]` **1.1.d Enumerate segment 1 at its head**
        - Assign every visible-text site, every `wu` group site and every CLI entry of 1.1.c's snapshot to exactly one
          of tasks 1.2–1.6, by the areas their bodies name, with any site outside 1.3–1.5's areas going to 1.6. Record
          counts per task in notes § Enumerations.

### `[ ]` **1.2 `arc wu reconcile` becomes `arc design-unit reconcile` — § 2.2**

- _Goal:_ `arc design-unit reconcile [slug]` runs with `arc wu reconcile`'s options and behavior, described as "Current
  design-unit operations". Everything that emits or compares its argv uses the new path, and `arc wu` no longer exists.

    - The sites come from 1.1.d, with § 2.2's list as the baseline: the command and help, the argv emitters, the
      consumer `withPausedCurrentWuActions` (`lib/session-init/paused-current-wu-actions.ts`), and the tests.
    - The schema ID follows the command path through `commandInputSchemaId` (`lib/command-input/registry.ts`). The
      session-envelope slot `current-wu-reconcile` and its schema keep their names.
    - `integrate-work-unit.md` and `resume-work-unit.md` change in both copies, with their install hashes (notes
      § Execution rules 6).
    - Build `test-first` (one behavior at a time):
        - `arc design-unit reconcile` reconciles as `arc wu reconcile` did, and `arc wu` is refused as an unknown
          command
        - the session envelope's `current-wu-reconcile` slot carries the new argv
        - a paused unit's envelope still swaps the reconcile command for resume guidance
        - the command-input schema ID reads `command-design-unit-reconcile-input`

### `[ ]` **1.3 Visible text: design-unit lifecycle verbs and work-item records — § 2.1**

- _Goal:_ Every visible literal in the lifecycle verbs, the work-item store kinds and the commands that start or list
  work reads in the decided terms, and the tests that pin those literals assert the new text.

    - `[ ]` 1.3.a `lib/work-unit/`

    - `[ ]` 1.3.b `lib/store/`, `lib/layout/` and `lib/active/`

    - `[ ]` 1.3.c `handlers/lifecycle.ts`, `handlers/start.ts`, `commands/start.ts` and `commands/active/`

### `[ ]` **1.4 Visible text: sessions, status and recovery — § 2.1**

- _Goal:_ Every visible literal in session start, locus selection, status and recovery reads in the decided terms, and
  the tests that pin those literals assert the new text.

    - `[ ]` 1.4.a `lib/session-init/`, `commands/agenda/` and `lib/locus/`

    - `[ ]` 1.4.b `lib/status/`, `commands/status/`, `lib/recover/`, `lib/handoff/` and `lib/compaction-seed/`

### `[ ]` **1.5 Visible text: review, delivery and integration — § 2.1, § 1**

- _Goal:_ Every visible literal in review, delivery, integration, errands and decomposition reads in the decided terms,
  "a design unit" wherever only a design unit is admissible, and the tests that pin those literals assert the new text.

    - `[ ]` 1.5.a `scripts/review-gate/`, `scripts/integration/` and `handlers/review.ts`

    - `[ ]` 1.5.b `lib/delivery/`, `lib/git/`, `handlers/release/` and the candidate handlers

    - `[ ]` **1.5.c `lib/errand/` and `lib/decompose/`**
        - `checkDecomposeHomes` (`lib/decompose/check-homes.ts`) tells people to allocate content to "a design unit or
          member", since `resolveHome` refuses an Errand (§ 1).

### `[ ]` **1.6 Visible text: the command surface, help and personal records — § 2.1**

- _Goal:_ Every remaining visible literal reads in the decided terms: `arc --help`, each command's help and option text,
  the handlers, and the personal-record commands. The tests that pin those literals assert the new text.

    - `[ ]` 1.6.a `cli.ts`, `lib/cli-help-summaries.ts` and `lib/cli-help-content.ts`

    - `[ ]` **1.6.b The remaining handlers and commands, and `lib/user-sync/`'s survivors**
        - With every site 1.1.d assigned here from outside the named areas, including tooling under `src/scripts/`
          that the bundle leaves out, which § 2.1's rule covers as source. The root `scripts/` folder keeps its wording.

### `[ ]` **1.7 The CLI segment closed** — validate exit criterion at segment scope

- _Goal:_ Phase 1's exit criterion holds at this head, with `arc check segment`: the check's source-literal run, the
  full suite, and a read of `arc --help` together with one help page per command group.

- _Note:_ Phase 1 closes here: start its Windows and macOS runs, or report it has none (notes § Execution rules 11).

## **Phase 2:** The inboxes' laid names and the index format

_Purpose:_ Segment 2 opens on the one change with behavior at stake. The inboxes are laid under their new names, and the
index format changes with them, so each checkout regenerates its laid files on its first command, losing no unsaved
edit.

_Mode:_ `replication` through Phase 3 — closes when every renamed path and name, laid or shipped, is exhausted with
its references and batch-verified.

### `[ ]` **2.1 Segment 2's sites enumerated at its head — § 9, § 10**

- _Goal:_ Every path and name site segment 2 changes is assigned to exactly one of tasks 2.2, 2.3 and 3.1–3.5, from the
  check's path-and-name run at this head, with counts per task in notes § Enumerations.

- _Note:_ State-only: closes with `arc task close 2.1 --state-only`.

### `[ ]` **2.2 The inboxes laid as `INBOX.USER.md` and `INBOX.PROJECT.md` under a new index format — § 3, § 6**

- _Goal:_ After updating, each checkout's first projecting command rebuilds it from no index. By the first rebuild with
  complete evidence, an existing personal inbox record is laid as `INBOX.USER.md` and an existing project inbox record
  as `INBOX.PROJECT.md`. Each rebuild holds each old inbox file, edited or not, never removing it: withheld, or
  evidence-held while the store's listing reports a problem or a placement is unresolved, until a rebuild with complete
  evidence withholds it. An absent project inbox stays absent, and the withheld file's remedy says to reapply a record's
  edit in that record's file.

- _Rationale:_ The format and the laid names change in one commit. With the names alone, a checkout would keep its old
  index, and an edit to an old inbox file would no longer be recognized as the inbox; the raised format makes the first
  command rebuild under the new names instead (`decodeHeader` in `lib/store/projection/index-file.ts`). The format is
  raised as the task's first edit, with no `arc` command run between it and any name change: the dev CLI rebuilds a
  stale build on its own, so a command run on the new names at format 3 would fan them out to every sibling checkout.

- _Note:_ Save and settle this checkout before the task's first source edit (notes § Execution rules 8). The rename
  family checklist applies to the inboxes' laid names for what a check resolves: source literals and path-building
  calls, the seed template's move, configuration, and the tests that pin them. The inboxes' visible text, headings,
  references and fixtures are 2.3's, which closes the family's leftover check (notes § Execution rules 3).

    - `PROJECTION_INDEX_FORMAT` in `lib/store/projection/index-schema.ts` goes from 3 to 4, and tests that pin the
      format value follow it. The rebuild's remedy for a withheld file outside the archive (`withheldProjectionMark` in
      `materialization-file.ts`) takes § 6's new text.
    - The laid names change in `projectInbox` (`lib/layout/projection.ts`), `identifyArcFileAddress` and `userFiles`
      (`lib/layout/file-identification.ts`), seeding (`lib/setup.ts`), `lib/view-artifact.ts` and the display path in
      `handlers/status.ts`. The stored ref paths in `lib/store/registry.ts`, the in-repo store and `shapeForFile` stay.
    - The seed template moves from `templates/user/USER-INBOX.md` to `INBOX.USER.md` in the package, with no recipe
      entry, since `personal-identity-setup.ts` reads it by the laid name.
    - `INBOX.USER.md` joins `USER-INBOX.md` in the exclusions: `.markdownlint-cli2.jsonc`, the six in
      `.arc/system/arc-checks.yml`, `MARKDOWN_SELECTION` (`lib/markdown/selection.ts`) and `isMarkdownPathExcluded`
      (`lib/markdown/authority.ts`). `SURFACE_NAME` (`eslint/architecture-imports.ts`) gains `INBOX\.USER` and
      `INBOX\.PROJECT` and keeps the old spellings.
    - Each exclusion adds no surface-name literal outside the resolver. `MARKDOWN_SELECTION`'s new glob takes the
      personal inbox's laid file name from `lib/layout/`. `.markdownlint-cli2.jsonc` lists both globs literally, in the
      same order, since `validateMarkdownSelectionConfig` compares it entry by entry. `isMarkdownPathExcluded` takes the
      new name inside its existing regex. Each name stays its own glob, since `matchPathList`
      (`lib/checks/path-list.ts`) matches Git pathspecs, which do not expand braces. Both names are shown excluded on
      each surface: `MARKDOWN_SELECTION` through `selectMarkdownlintPaths`, the root configuration through
      `markdownlint-cli2`, `isMarkdownPathExcluded` directly, and each of the six declarations by listing both
      exclusions and, where its inputs reach `.arc/user/`, through `matchPathList` over its inputs, as `arc check`
      applies them.
    - Tests that open an inbox by its laid path take the new names, such as `init-personal-workspace.e2e.test.ts`. So do
      tests that pin text built from the resolver, which changes in this commit, such as the housekeep offer
      `commands/agenda/routes.ts` builds from `resolveArcPath`.
    - Inbox literals are renamed in place. `SURFACE_NAME`'s per-file suppression counts hold only while no new laid
      name appears outside the resolver, and `--suppress-rule` is never re-run to clear the gate.
    - The format change itself needs no new behavior test. The tests of an index written as format 2 being rebuilt
      (`index-loading.test.ts`) and of fan-out skipping a sibling whose index is written as format 2
      (`fan-out-refusals.test.ts`) keep passing at format 4. `removal-check.test.ts`'s missing-index case also runs with
      an index of another format, which takes the same unusable branch, and `index-schema.test.ts` adds format 3 to the
      formats it refuses to parse.
    - Build `test-first` (one behavior at a time):
        - for each inbox, the rebuild from a format-3 index lays an existing record at its new path and holds the old
          file, edited or not, as ownerless and withheld, never removing it, and an absent project inbox stays absent
        - for the personal inbox, a rebuild from a format-3 index while the store refuses the listing of personal
          records holds the old file under the evidence-held mark and lays no `INBOX.USER.md`, and once the store lists
          them again, the next command lays `INBOX.USER.md` and gives the old file the withheld mark with the new remedy
        - `arc status` lists the withheld old file with its remedy, which says to reapply a record's edit in that
          record's file once it is projected
        - `lint:md:selection`, over a projection holding a withheld old personal inbox file, selects neither name:
          `selectProjectedMarkdown` offers no ownerless file, and the check's declared inputs exclude `INBOX.USER.md`
          (`runProjectedCheck` in `handlers/check/run.ts`)

### `[ ]` **2.3 Text, headings and fixtures that name an inbox follow the rename — § 3, § 7**

- _Goal:_ Every visible line, heading, pointer and fixture that names an inbox by file name or H1 reads `INBOX.USER`,
  `INBOX.PROJECT` or `# Project Inbox`, apart from the stored names § Non-Goals keeps. The check's path-and-name run
  then finds no old inbox name outside the allow-list, which closes the inbox family.

- _Note:_ Phase 2 closes here: start its Windows and macOS runs, or report it has none (notes § Execution rules 11).

    - `[ ]` **2.3.a Visible text**
        - The error and help text in `lib/user-sync/inbox-writer.ts`, `commands/user/inbox-mutation.ts`,
          `handlers/user.ts`, `handlers/errand.ts` and `cli.ts`, as far as each survives the removals, renamed in place
          as 2.2 describes.

    - `[ ]` **2.3.b The strategy heading and its pointers**
        - `strategy-session-operations.md` § USER-INBOX becomes § INBOX.USER in both copies, with every § reference to
          it, the seed template's opening-note pointer, and the `arc-inbox` skill's pointer. The seed's H1 stays
          `# User Inbox`.

    - `[ ]` **2.3.c Shipped and internal-dev references, and the fixtures**
        - The tree in `user/README.md`, and every other reference to either inbox file meant to resolve today, in both
          copies and the tracked internal-dev files.
        - `# Atomic Inbox` becomes `# Project Inbox` in the store tests' fixtures. A test that asserts an old name is no
          longer recognized keeps it.

## **Phase 3:** Shipped file and folder renames

_Purpose:_ Each rename family moves in one increment: the files in every copy that carries them, together with every
source literal, recipe and manifest entry, method identity, reference and pinning test that names them (notes § Rename
family checklist).

_Exit criterion:_ The leftover-term check finds no path or name term outside its allow-list in source literals,
path-building calls, shipped files, configuration, tests or tracked internal-dev records. This checkout, on the new
build, lays its personal inbox as `INBOX.USER.md`, its withheld `USER-INBOX.md` checked and deleted, and the suite
passes.

### `[ ]` **3.1 `reference/briefs/` becomes `reference/agent-briefs/` — § 2.3, § 2.4, § 4**

- _Goal:_ The four briefs live under `reference/agent-briefs/` in both copies. Everything that loads, installs, checks
  or cites them names the new folder, and a session in this checkout loads them from there.

- _Note:_ After this task's commit, rebuild with `npm run build:fast` and start the next session fresh rather than
  recovering across it (notes § Execution rules 8).

    - Source literals: `lib/load-set/projection.ts`, `commands/agenda/reads.ts`, `commands/init.ts` and
      `lib/classification.ts`. The `arc-setup` skill, `verify-integrity.sh` in both copies (four paths each), and the
      briefs selectors in `.arc/system/arc-checks.yml`, the `lint:arc:read-budget` inputs among them, also change.
    - `briefs/` as a path component naming the folder, such as in `maintain-project-docs.md` and the package
      `README.md`.
    - `AGENT-BRIEF.PROJECT` is Configurable, with a template counterpart: targeted edits in each copy.

### `[ ]` **3.2 The `test-first` method becomes `test-sequencing` — § 2.3, § 2.4, § 4**

- _Goal:_ The method is `test-sequencing` in its file name, `name:`, H1 and section headings, in both copies, and every
  reference to the method by name follows it. The testing approach, the task-list marker and the "Test-first assessment"
  heading keep the word.

    - The 21 method-name lines § 4 lists, each mirrored, plus `CONFIGURABLE_FILES`, the recipe, the manifest and the
      `arc-checks.yml` selector.
    - `test-first.md` and `testing-standards.md` are Configurable, so they take targeted edits in each copy. The
      ``Build `test-first` (one behavior at a time):`` marker stays everywhere, this list's own included.

### `[ ]` **3.3 `classify-work-unit` and `clean-work-unit` take the design-unit name — § 2.3**

- _Goal:_ `classify-design-unit.md` and `clean-design-unit.md` live under their new names in both copies. The method's
  identity, and every `arc.methods` entry, `related:` entry, link and reference naming either file, follow.

    - `classify-work-unit.md` is Configurable, so it takes targeted edits in each copy. The workflows that declare it in
      `arc.methods` change with it.

### `[ ]` **3.4 The work-unit templates move to `reference/templates/arc/design-unit/` — § 2.3, § 2.4**

- _Goal:_ The seven templates live under `design-unit/` in both copies, and decomposition and descriptor checks read
  them from there.

    - `handlers/decompose-store.ts` reads `template-cohort.md` by path, which has no recipe entry, and
      `lib/markdown/descriptor-worktree.ts` names `template-tasks.md`. Paths built from separate components, such as a
      `join` with `"work-unit"`, are found by the check's path-building scan.

### `[ ]` **3.5 The lifecycle workflows move to `design-unit-lifecycle/` as `*-design-unit.md` — § 2.3, § 2.4, § 7**

- _Goal:_ The folder and its twelve `*-work-unit.md` workflows live under their new names in both copies. Everything
  that loads, installs or cites them names the new paths, while the stored `Current Workflow` values keep their
  spelling. This unit's own task list points its verification at `verify-design-unit.md`.

- _Rationale:_ One leaf task, since the loaders read the moved files by path and no part of the move can commit
  without the rest.

- _Note:_ After this task's commit, rebuild with `npm run build:fast` and start the next session fresh rather than
  recovering across it (notes § Execution rules 8).

    - The move, the recipe and the manifest:
        - `in-flight-scope-check.md` moves with the folder and keeps its name. `park-`, `promote-` and
          `reopen-work-unit.md` have no recipe entry and gain none.
        - The `integrate-work-unit.md` key in `packages/arc-framework/read-budget.json` follows the move, at its
          recorded size.
    - Source literals and visible text:
        - The loaders: `lib/load-set/projection.ts`, `lib/recover/audit.ts`, `lib/recover/integration-correction.ts` and
          `commands/agenda/cold-start.ts`, with any CLI text naming these workflows.
        - The stored values and the comparisons that read them stay: `commands/status/schema.ts`,
          `commands/active/status.ts`, `lib/active/current-workflow-consistency.ts`, the recovery audit's workflow
          comparisons, and `nextAction` in `lib/delivery/entry-inspection.ts`.
    - References in shipped and internal-dev files:
        - Including the verification-phase pointer in `template-tasks.md` and `strategy-task-list-formatting.md`, and
          the skills that name lifecycle workflow paths.
    - This unit's own verification pointer:
        - Task 6.1's line names `verify-design-unit.md`, saved with `arc save`. The task closes only once
          `arc status --json` lists nothing for the task list and the stored copy, read through `Store.read` from a
          scratch `.mts`, holds the new line, since `arc save` exits 0 while an edit stays pending or refused.
        - This unit's spec and notes keep quoting the old terms by design (§ 7).

### `[ ]` **3.6 The file and folder segment closed** — validate exit criterion at segment scope

- _Goal:_ Phase 3's exit criterion holds at this head. The evidence is the check's path-and-name runs, this checkout's
  laid inbox, the full suite, `arc check segment`, `framework-sync.test.ts`, § Execution rules 7's copy comparison for
  each changed mirror it names, and a path inventory: `git ls-files` compared with § 2.3's table shows, in each copy
  that carries a file, its old path absent and its new path present, the five files outside the recipe included.

- _Note:_ Phase 3 closes here: start its Windows and macOS runs, or report it has none (notes § Execution rules 11).

## **Phase 4:** Shipped prose vocabulary

_Purpose:_ Segment 3 opens on the judgment substitutions in shipped prose, in both copies, reviewed occurrence by
occurrence. The definitions come first, so later batches use the terms as defined.

_Mode:_ `replication` through Phase 5 — closes when shipped prose, the root `README.md` and the decision record read in
the decided terms, batch-verified.

_Design decisions:_ Each prose batch (4.2–4.5) applies notes § Execution rules 1–7. A batch that renames a heading
changes every link fragment and § pointer into it in the same commit, in both copies, whichever batch owns the prose
around them, and 4.1 assigns those sites to it (rule 3). A batch is done when the check's shipped-file run over the
sites 4.1 assigns it finds no vocabulary term outside the allow-list, the search rule 7 names finds no definition,
§ pointer or fragment of a heading it renames, the copy comparison rule 7 names passes for each changed mirror it names,
and `arc check run test:integration:content --range` passes, since content tests read shipped prose. A site in its files
that 4.1 assigns to a later batch's heading rename stays for that batch.

### `[ ]` **4.1 Segment 3's sites enumerated at its head, and the generic uses of the new terms reworded — § 1, § 9**

- _Goal:_ Every vocabulary site in shipped prose is assigned to exactly one of tasks 4.2–4.5, and the root `README.md`'s
  to 5.2. Each existing use of the new terms in shipped prose, listed at this head, takes § 1's sense review: a use
  meaning the family stays, one where only a design unit is admissible becomes "design unit", and a generic use is
  reworded so it no longer reads as the new term.

    - The prose list: every "work item" and "design unit", spaced or hyphenated and singular or plural, in shipped
      prose, in both copies, matched as words, with a match inside a path or file name, such as
      `design-unit-lifecycle/`, not counted, with its file, line and sense, in notes § Existing uses of the new terms.
    - § 1 names the known generic uses: `DEV-RULES.ARC` § Context quality, `session-loop.md`,
      `02_define-project.template.md`, `deactivate-design-unit.md`, the "New work item" label in
      `strategy-planning-module.md`, and "design units" in `decompose-design-unit.md`. "Azure DevOps Work Items" stays.
    - Each § pointer and link fragment naming a heading that a batch renames goes to that batch, whichever batch owns
      the prose around it, such as `assess-boundary-fit.md`'s pointer to § WU sizing standard, a heading in
      `strategy-work-organization.md` that 4.5.a renames.
    - The assignment and counts go in notes § Enumerations.

### `[ ]` **4.2 Prose: definitions, rules, briefs, templates and skills — § 1**

- _Goal:_ `AGENT-BRIEF.ARC` § Vocabulary defines "Design unit", "Work item" and the errand as § 1 words them. The
  shipped briefs, rules, READMEs, templates, skills, hooks and the comments in shipped scripts and configuration read in
  the decided terms.

    - `[ ]` **4.2.a The briefs, starting with the definitions**
        - The "Work unit (WU)" entry becomes "Design unit", a "Work item" entry names the family, and the errand entry
          reads "An errand is a standalone task: one self-evident concern that needs no written design".
        - Then the rest of `AGENT-BRIEF.ARC`, `AGENT-BRIEF.CONTRIBUTOR`, the `AGENT-BRIEF.PROJECT` template and the
          briefs' `README.md`, in both copies, with this repository's filled-in `AGENT-BRIEF.PROJECT` under the
          internal-dev rule (1.1.a).

    - `[ ]` **4.2.b Rules, READMEs, templates, skills, hooks, shipped scripts and configuration comments**
        - `QUICK-REFERENCE.template.md` and `arc-config.yml` are Configurable, so they take targeted edits.

### `[ ]` **4.3 Prose: workflows — § 1**

- _Goal:_ Every workflow reads in the decided terms in both copies, its file and folder names already renamed.

    - `[ ]` 4.3.a The design-unit lifecycle workflows

    - `[ ]` 4.3.b The planning stages, `process-task-loop` and the session-lifecycle workflows

    - `[ ]` 4.3.c The supplemental and initial-setup workflows

### `[ ]` **4.4 Prose: methods — § 1, § 4**

- _Goal:_ Every method reads in the decided terms in both copies. The prose about the testing approach left after 3.2
  still names the approach, not the renamed method.

    - The sections this repository owns in Configurable methods, such as `assess-boundary-fit.override`, keep their
      wording.

### `[ ]` **4.5 Prose: strategies — § 1**

- _Goal:_ Every shipped strategy and the strategy index read in the decided terms in both copies.

- _Note:_ Phase 4 closes here: start its Windows and macOS runs, or report it has none (notes § Execution rules 11).

    - `[ ]` 4.5.a `strategy-work-organization.md`

    - `[ ]` 4.5.b `strategy-concurrent-work.md`, `strategy-session-operations.md`, `strategy-planning-module.md` and
      `strategy-team-coordination.md`

    - `[ ]` 4.5.c The remaining strategies and `STRATEGY-INDEX.md`

## **Phase 5:** The convention, the decision record and the landing

_Purpose:_ The convention is taught where file naming is taught, the decisions are recorded, the whole check is
reviewed, and the landing step is ready to run after the merge.

_Exit criterion:_ The leftover-term check over every surface class returns nothing outside its reviewed allow-list,
and its coverage search comes back empty. The convention and the three ADR changes are present, and the suite passes.

### `[ ]` **5.1 The `{TYPE}.{QUALIFIER}` convention codified — § 5**

- _Goal:_ `strategy-file-classification.md` § ALL-CAPS vs. lowercase states, in both copies, the rule for the ALL-CAPS
  files of a family, while lowercase repeatable files keep § Prefix patterns' rule. It also states the three qualifier
  kinds, the no-qualifier cases, that how a file is updated is not part of its name, that the sibling names the axis,
  and explorer sort as a naming criterion.

### `[ ]` **5.2 `DEV-RULES.PROJECT`'s spelled-out rule and the root `README.md` — § 1**

- _Goal:_ `DEV-RULES.PROJECT` § Documentation Standards states that `DU`, like `WU`, is internal shorthand only, and
  that user-facing surfaces spell out "design unit". The root `README.md`'s two occurrences read in the decided terms.

### `[ ]` **5.3 The new ADR, the ADR-021 amendment and the ADR-022 correction and amendment — § 11, § 7**

- _Goal:_ A new ADR records the `{TYPE}.{QUALIFIER}` convention and its alternatives, ADR-021's amendment records
  "design unit" with its alternatives and reach, and ADR-022 carries its slug correction and dated amendment.

- **Additional Context:** `strategy-adr-methodology.md`, loaded before writing.

    - `[ ]` **5.3.a The new ADR**
        - It takes the number 1.1.c recorded in notes § ADR number and records the inbox renames, the kept
          `WORKING-MEMORY.md` and explorer sort.

    - `[ ]` **5.3.b The ADR-021 amendment**
        - It records the four naming alternatives § 11 carries and the reach decisions with their reasons.

    - `[ ]` **5.3.c ADR-022**
        - The Tier 1 correction changes `doc-naming-convention` to `naming-conventions`, and the Tier 2 amendment
          records that `WORKING-MEMORY.md` kept its name, pointing to the new ADR.

### `[ ]` **5.4 The landing step's script and notice, rehearsed read-only — § 10, § 7, § 8**

- _Goal:_ The landing step's four steps are written in the notes, ready to run from the primary checkout after the
  merge, with the notice they feed. A read-only rehearsal shows the inventory lists matches by record, owner and state,
  with executable pointers first, and lists an incomplete listing or unreadable record as such, not as clean, and a
  record with open conflicts for its owner to review.

- _Note:_ The run itself is owed after the merge, as notes § Execution rules 10 records, so no task here closes it.

    - `[ ]` **5.4.a The script, in notes § Landing step**
        - Before the primary checkout takes the merged base, save and settle it (§ 10); then § 10's four steps in full:
          `arc sync`; write both inbox lines and save, then read both records back from the store (`Store.read`) and
          confirm each holds its new line before going on; take the inventory at one store version through `Store.list`
          and `Store.read` with `asOf`; `arc sync` again, reporting the push result.

    - `[ ]` **5.4.b The landing notice**
        - It carries the inventory, the inboxes' new file names, and the request that each other identity update its
          own inbox pointer and check its personal records with the same patterns.
        - For records held only in a clone that has not synced since step 1: their owner checks them with the same
          patterns (§ 10).
        - For live sessions: update each checkout between sessions, and start a session fresh rather than recovering
          when its seed predates the update (§ 8).
        - For record owners: update a current reference when next working the record, and an executable task-list
          pointer before that unit's verification; leave frozen or bound text as written, and correct a still-followed
          one forward through `amend-design` (§ 8).
        - For every checkout: save and settle before updating and before running an older build. The first command on
          the new build rebuilds the checkout; then check each old inbox file `arc status` lists under `files`, first,
          for a file held as evidence-held, resolving the condition it reports and running a command, and copy any edit
          into the inbox's new file; run `arc save`, which also clears the rebuild's changed marks on the files it
          accepts; and delete each old file only once `arc status` lists nothing under `files` or `copies` for the new
          one. Removing or closing a checkout refuses while its index is in a format the remover's build does not read:
          an updated remover waits for that checkout to update and run a command, and an older remover updates its own
          checkout first (§ 6).
        - For other installations: § 8's hand update, in the notice or as a pointer to it.

    - `[ ]` **5.4.c The read-only rehearsal**
        - Step 3 alone, at the current store version, with no record write and no sync. Taking the version may update
          a local manifest and token (`refStateVersion` in `lib/store/ref/manifest.ts`), which changes no record.
        - Step 3 again against a stand-in store, a scratch harness that is never committed, returning a refused
          `Store.list`, an `unreadable` family listing, a `complete` listing with `missed: true`, a listing with one
          entry diagnostic, a refused `Store.read` (`ListingOutcomeSchema` in `lib/store/read.ts`), and a record read
          with open conflicts whose own content holds no match. Each is listed as such, naming its family or record and
          the failure or conflict, never as clean.

### `[ ]` **5.5 The prose segment and the whole check closed** — validate exit criterion at segment scope

- _Goal:_ Phase 5's exit criterion holds at this head, with `arc check segment`. The check runs over every surface class
  with the coverage search, every allow-list entry names its sense, and the list is reviewed with the change. This run
  rehearses the one the verification record holds.

- _Note:_ Phase 5 closes here: start its Windows and macOS runs, or report it has none (notes § Execution rules 11).

## **Phase 6:** Verification

### `[ ]` **6.1 Complete verification** — load and follow `verify-work-unit.md`

---

## Success Criteria

- `[ ]` `arc --help` and every in-scope command's help and output read "design unit" or "work item" where they read
  "work unit", apart from the stored and machine-read names the spec keeps. `arc design-unit reconcile` runs with
  `arc wu reconcile`'s options and behavior, and `arc wu` is an unknown command.

- `[ ]` Every file and folder in the spec's rename table exists at its new path and none at its old: in both copies for
  a mirrored file, and in the package for a package-only one. `init-recipe.json` and the install manifest name only the
  new paths, and `framework-sync.test.ts` passes.

- `[ ]` After updating, a checkout's first projecting command rebuilds it from no index, and by the first rebuild with
  complete evidence an existing personal inbox is laid as `INBOX.USER.md` and an existing project inbox as
  `INBOX.PROJECT.md`; an absent project inbox stays absent. No unsaved edit in an old inbox file is lost: the file is
  never removed while it holds one, and the rebuild holds it withheld; once a rebuild has complete evidence, the remedy
  tells its owner to reapply the edit in the record's file. The regeneration tests pass, and this checkout's own laid
  personal inbox is `INBOX.USER.md`.

- `[ ]` `strategy-file-classification.md` states the `{TYPE}.{QUALIFIER}` rule with its no-qualifier cases and explorer
  sort, and the new ADR, the ADR-021 amendment, and the ADR-022 correction and amendment are present.

- `[ ]` The leftover-term check returns nothing outside its allow-list, and its output is recorded in this list's
  verification record.

- `[ ]` The full test suite passes with behavior unchanged, and no stored data is migrated.

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
