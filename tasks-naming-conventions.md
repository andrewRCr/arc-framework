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

### `[x]` **1.1 The leftover-term check, self-checked at `8e7757afc8` — § 10, § 9, § 1**

- _Goal:_ One script finds every old term § 10 names, on every surface class it names, and is proven by reporting each
  known instance at `8e7757afc8`. Its runs give each segment its sites, and give § 1's sense review the CLI's existing
  uses of "work item" and "design unit(s)" before segment 1 substitutes any.

    - `[x]` **1.1.a Write the check into the notes**
        - `notes-naming-conventions.md` § Leftover-term check holds the script with its surface classes, owned content,
          exclusions and allow-list senses. It also classes `examples/`, `changelog/` and `bin/` as shipped, the
          package `scripts/` and the Markdown under `src/` as tooling, and `read-budget.json` as configuration.

    - `[x]` **1.1.b Prove it at `8e7757afc8`**
        - Every known instance is reported and coverage is empty. The source counts differ from § 2.1's by counting
          method, not recall (notes § Leftover-term check).

    - `[x]` **1.1.c Snapshot the CLI's existing uses of the new terms**
        - The four removals' merge commits are ancestors of `origin/main` and the head. The next ADR is 044. Of 113 CLI
          uses of "work item", 20 become "design unit" (notes § Existing uses of the new terms).

    - `[x]` **1.1.d Enumerate segment 1 at its head**
        - 822 sites across tasks 1.2–1.6 at `6ba21605e7` (notes § Enumerations).

### `[x]` **1.2 `arc wu reconcile` becomes `arc design-unit reconcile` — § 2.2**

- _Goal:_ `arc design-unit reconcile [slug]` runs with `arc wu reconcile`'s options and behavior, described as "Current
  design-unit operations". Everything that emits or compares its argv uses the new path, and `arc wu` no longer exists.

- _Outcome:_ The group token and description, 106 command-path and argv literals in source and tests, and both
  workflows in both copies, with their install hashes, moved to `design-unit`; a new e2e assertion shows `arc wu`
  refused as unknown. A clause trim leaves `integrate-work-unit.md` 5 bytes smaller. Commit `3445bf2408`.

### `[x]` **1.3 Visible text: design-unit lifecycle verbs and work-item records — § 2.1**

- _Goal:_ Every visible literal in the lifecycle verbs, the work-item store kinds and the commands that start or list
  work reads in the decided terms, and the tests that pin those literals assert the new text.

    - `[x]` 1.3.a `lib/work-unit/`

    - `[x]` 1.3.b `lib/store/`, `lib/layout/` and `lib/active/`

    - `[x]` 1.3.c `handlers/lifecycle.ts`, `handlers/start.ts`, `commands/start.ts` and `commands/active/`

- _Outcome:_ All 261 sites read "design unit", and the nine 1.3.b "work item" entries notes § Existing uses of the new
  terms marks become "design unit"; two messages an Errand reaches say "work item". The check reports none left in
  these areas; the one `"work-unit"` kind compared inside a template is allow-listed. Comments, titles and
  whitespace-free literals are unchanged (the kept-name guard). Commits `54e48c27fe`, and `b8216fc208` for the three
  emitter lines a documentation test pins.

### `[x]` **1.4 Visible text: sessions, status and recovery — § 2.1**

- _Goal:_ Every visible literal in session start, locus selection, status and recovery reads in the decided terms, and
  the tests that pin those literals assert the new text.

    - `[x]` 1.4.a `lib/session-init/`, `commands/agenda/` and `lib/locus/`

    - `[x]` 1.4.b `lib/status/`, `commands/status/`, `lib/recover/`, `lib/handoff/` and `lib/compaction-seed/`

- _Outcome:_ All 109 sites moved: 108 read "design unit", and the recovery page's idle frame says "between work items".
  The status tables' first column and the empty-tier and dangling-dependency messages, which reach ROADMAP and
  `STATUS.USER` only through their next render, now read "design unit" too; tests and the render-identity fixture
  follow. Commit `c18ebf3c91`.

### `[x]` **1.5 Visible text: review, delivery and integration — § 2.1, § 1**

- _Goal:_ Every visible literal in review, delivery, integration, errands and decomposition reads in the decided terms,
  "a design unit" wherever only a design unit is admissible, and the tests that pin those literals assert the new text.

    - `[x]` 1.5.a `scripts/review-gate/`, `scripts/integration/` and `handlers/review.ts`

    - `[x]` 1.5.b `lib/delivery/`, `lib/git/`, `handlers/release/` and the candidate handlers

    - `[x]` **1.5.c `lib/errand/` and `lib/decompose/`**
        - `checkDecomposeHomes` (`lib/decompose/check-homes.ts`) tells people to allocate content to "a design unit or
          member", since `resolveHome` refuses an Errand (§ 1).

- _Outcome:_ 152 sites read "design unit". Six that an Errand also reaches read "work item": review selection, hosted
  invocation, the owning-checkout binding and the base-drift locus refusal. Two are kept under spec § Non-Goals and
  allow-listed in the check: the Git worktree lock reason and the Last Completed value promotion seeds, which stored
  state carries and code compares. Commits `0a9a3400ee`, and `3422d4de83` for an end-to-end test that pinned the old
  remedy wording.

### `[x]` **1.6 Visible text: the command surface, help and personal records — § 2.1**

- _Goal:_ Every remaining visible literal reads in the decided terms: `arc --help`, each command's help and option text,
  the handlers, and the personal-record commands. The tests that pin those literals assert the new text.

    - `[x]` 1.6.a `cli.ts`, `lib/cli-help-summaries.ts` and `lib/cli-help-content.ts`

    - `[x]` **1.6.b The remaining handlers and commands, and `lib/user-sync/`'s survivors**
        - With every site 1.1.d assigned here from outside the named areas, including tooling under `src/scripts/`
          that the bundle leaves out, which § 2.1's rule covers as source. The root `scripts/` folder keeps its wording.

- _Outcome:_ All 180 sites moved: 174 read "design unit", and six that cover both kinds, the in-flight set and the Errand
  overlap check, read "work item". The commit `arc rename` writes takes the `design-unit` scope, matching its fallback
  subject. No vocabulary term remains in `src/` outside the allow-list. Commit `d63a1fdce9`.

### `[x]` **1.7 The CLI segment closed** — validate exit criterion at segment scope

- _Goal:_ Phase 1's exit criterion holds at this head, with `arc check segment`: the check's source-literal run, the
  full suite, and a read of `arc --help` together with one help page per command group.

- _Outcome:_ At `b8216fc208` the check's source-literal run finds no vocabulary term and no `wu` command path outside
  the allow-list, which now names the test folders `lib/local-vitest-runner.ts` lists; its 61 matches are path terms
  that tasks 2.2–3.5 rename. `arc check segment` passed, as did the integration tier and the store suites over the
  range. `arc --help` and the help of all 64 command groups name no old term. Phase 1's Windows and macOS run is
  CI run `48556066078` (notes § Deferred review).

## **Phase 2:** The inboxes' laid names and the index format

_Purpose:_ Segment 2 opens on the one change with behavior at stake. The inboxes are laid under their new names, and the
index format changes with them, so each checkout regenerates its laid files on its first command, losing no unsaved
edit.

_Mode:_ `replication` through Phase 3 — closes when every renamed path and name, laid or shipped, is exhausted with
its references and batch-verified.

### `[x]` **2.1 Segment 2's sites enumerated at its head — § 9, § 10**

- _Goal:_ Every path and name site segment 2 changes is assigned to exactly one of tasks 2.2, 2.3 and 3.1–3.5, from the
  check's path-and-name run at this head, with counts per task in notes § Enumerations.

- _Outcome:_ 2,389 sites at `b8216fc208` assigned to tasks 2.2–3.5 (notes § Enumerations), and 26 kept sites joined
  the allow-list. State-only.

### `[x]` **2.2 The inboxes laid as `INBOX.USER.md` and `INBOX.PROJECT.md` under a new index format — § 3, § 6**

- _Goal:_ After updating, each checkout's first projecting command rebuilds it from no index. By the first rebuild with
  complete evidence, an existing personal inbox record is laid as `INBOX.USER.md` and an existing project inbox record
  as `INBOX.PROJECT.md`. Each rebuild holds each old inbox file, edited or not, never removing it: withheld, or
  evidence-held while the store's listing reports a problem or a placement is unresolved, until a rebuild with complete
  evidence withholds it. An absent project inbox stays absent, and the withheld file's remedy says to reapply a record's
  edit in that record's file.

- _Outcome:_ The index format is 4, and `projectInbox`, the reverse lookup, seeding, the view and status paths and the
  moved seed template lay `INBOX.USER.md` and `INBOX.PROJECT.md`. Every Markdown surface excludes `INBOX.USER.md` beside
  `USER-INBOX.md`, `SURFACE_NAME` flags both new names, and the withheld remedy takes § 6's text. The workspace README's
  tree moved here too, since an end-to-end test reads the inbox's file name from it (notes § Execution rules 3). The
  store's keys and ref paths and the dormant `shapeForFile` keep the old names. This checkout's first command rebuilt it:
  both old files were withheld, byte-identical to the new ones, then saved and deleted, leaving nothing listed. The four
  behaviors are covered by tests. Commit `151e916ee4`.

### `[x]` **2.3 Text, headings and fixtures that name an inbox follow the rename — § 3, § 7**

- _Goal:_ Every visible line, heading, pointer and fixture that names an inbox by file name or H1 reads `INBOX.USER`,
  `INBOX.PROJECT` or `# Project Inbox`, apart from the stored names § Non-Goals keeps. The check's path-and-name run
  then finds no old inbox name outside the allow-list, which closes the inbox family.

    - `[x]` **2.3.a Visible text**
        - The error and help text in `lib/user-sync/inbox-writer.ts`, `commands/user/inbox-mutation.ts`,
          `handlers/user.ts`, `handlers/errand.ts` and `cli.ts`, as far as each survives the removals, renamed in place
          as 2.2 describes.

    - `[x]` **2.3.b The strategy heading and its pointers**
        - `strategy-session-operations.md` § USER-INBOX becomes § INBOX.USER in both copies, with every § reference to
          it, the seed template's opening-note pointer, and the `arc-inbox` skill's pointer. The seed's H1 stays
          `# User Inbox`.

    - `[x]` **2.3.c Shipped and internal-dev references, and the fixtures**
        - The tree in `user/README.md`, and every other reference to either inbox file meant to resolve today, in both
          copies and the tracked internal-dev files.
        - `# Atomic Inbox` becomes `# Project Inbox` in the store tests' fixtures. A test that asserts an old name is no
          longer recognized keeps it.

- _Outcome:_ 86 sites renamed, the README's tree having moved with 2.2. The 23 ADR lines naming an old inbox are dated
  statements and keep it, allow-listed with the tests that name an old inbox on purpose: plants beside the new name,
  the surface-name lint's old spellings, the store's keys and the dormant `shapeForFile`. The check finds no old inbox
  name outside the allow-list, closing the inbox family. Phase 2's Windows and macOS run is in CI run
  `48556066078` (notes § Deferred review). Commit `4679129d4f`.

## **Phase 3:** Shipped file and folder renames

_Purpose:_ Each rename family moves in one increment: the files in every copy that carries them, together with every
source literal, recipe and manifest entry, method identity, reference and pinning test that names them (notes § Rename
family checklist).

_Exit criterion:_ The leftover-term check finds no path or name term outside its allow-list in source literals,
path-building calls, shipped files, configuration, tests or tracked internal-dev records. This checkout, on the new
build, lays its personal inbox as `INBOX.USER.md`, its withheld `USER-INBOX.md` checked and deleted, and the suite
passes.

### `[x]` **3.1 `reference/briefs/` becomes `reference/agent-briefs/` — § 2.3, § 2.4, § 4**

- _Goal:_ The four briefs live under `reference/agent-briefs/` in both copies. Everything that loads, installs, checks
  or cites them names the new folder, and a session in this checkout loads them from there.

- _Outcome:_ The eight files moved with their contents unchanged, and all 139 sites follow. `lib/classification.ts` no
  longer names the folder. The coupling audit's corpus, outside the check's scan, lists `AGENT-BRIEF.PROJECT.md` by exact
  path and refuses a missing one, so that line follows and its search patterns keep the old spelling. Commit
  `08d5e6c696`.

### `[x]` **3.2 The `test-first` method becomes `test-sequencing` — § 2.3, § 2.4, § 4**

- _Goal:_ The method is `test-sequencing` in its file name, `name:`, H1 and section headings, in both copies, and every
  reference to the method by name follows it. The testing approach, the task-list marker and the "Test-first assessment"
  heading keep the word.

- _Outcome:_ The 21 method-name lines per copy changed, with the tests, the check selector, the manifest key and six
  internal-dev lines. ADR-013's table keeps the old name as the method set of its time. `CONFIGURABLE_FILES` and the
  recipe no longer name the method. Three phrases trimmed from `generate-tasks` offset the longer name. Commit
  `eeda6a995d`.

### `[x]` **3.3 `classify-work-unit` and `clean-work-unit` take the design-unit name — § 2.3**

- _Goal:_ `classify-design-unit.md` and `clean-design-unit.md` live under their new names in both copies. The method's
  identity, and every `arc.methods` entry, `related:` entry, link and reference naming either file, follow.

- _Outcome:_ Both files moved and every reference followed, with ADR-023's and ADR-037's pointers to the method. Two test
  titles keep `clean-work-unit` (notes § Execution rules 2). Four phrases trimmed from `generate-tasks` and `run-errand`
  offset the longer name. Commit `7f84a998a1`.

### `[x]` **3.4 The work-unit templates move to `reference/templates/arc/design-unit/` — § 2.3, § 2.4**

- _Goal:_ The seven templates live under `design-unit/` in both copies, and decomposition and descriptor checks read
  them from there.

- _Outcome:_ The folder moved with its 45 live references. The three guards against the retired pull-request template now
  watch the new folder; `update.test.ts` keeps the old path, whose removal it replays. Commit `465058e1c3`.

### `[x]` **3.5 The lifecycle workflows move to `design-unit-lifecycle/` as `*-design-unit.md` — § 2.3, § 2.4, § 7**

- _Goal:_ The folder and its twelve `*-work-unit.md` workflows live under their new names in both copies. Everything
  that loads, installs or cites them names the new paths, while the stored `Current Workflow` values keep their
  spelling. This unit's own task list points its verification at `verify-design-unit.md`.

- _Outcome:_ The folder and its twelve workflows moved, and 679 lines follow. Four lines per copy that quote a stored or
  projected value keep it, as do the compared values in source and tests. `_Revalidated:_` names the document, which no
  code parses, so it follows. The recovery page (`lib/recover/page.ts`) took a workflow's file name from its recorded
  value and would have reported every verification, preparation and integration recovery as a projection defect; it now
  maps the three values to their documents. The leftover check missed a name after a pattern escape such as `\b` and now
  finds it. Commit `5ee2a6ef06`.

### `[x]` **3.6 The file and folder segment closed** — validate exit criterion at segment scope

- _Goal:_ Phase 3's exit criterion holds at this head. The evidence is the check's path-and-name runs, this checkout's
  laid inbox, the full suite, `arc check segment`, `framework-sync.test.ts`, § Execution rules 7's copy comparison for
  each changed mirror it names, and a path inventory: `git ls-files` compared with § 2.3's table shows, in each copy
  that carries a file, its old path absent and its new path present, the five files outside the recipe included.

- _Outcome:_ At `5ee2a6ef06` the check's path-and-name run reports nothing outside the allow-list. `arc check segment`,
  the integration tier, the end-to-end tier and the store suites over the range passed, `framework-sync.test.ts` among
  them. All 55 moved files have their new path and no old one, the nine copies of the five outside the recipe included,
  and this checkout lays `INBOX.USER.md`. The compared mirrors differ only in what this repository owns. Phase 3's
  Windows and macOS run is shared with Phases 4 and 5 (notes § Deferred review).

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

### `[x]` **4.1 Segment 3's sites enumerated at its head, and the generic uses of the new terms reworded — § 1, § 9**

- _Goal:_ Every vocabulary site in shipped prose is assigned to exactly one of tasks 4.2–4.5, and the root `README.md`'s
  to 5.2. Each existing use of the new terms in shipped prose, listed at this head, takes § 1's sense review: a use
  meaning the family stays, one where only a design unit is admissible becomes "design unit", and a generic use is
  reworded so it no longer reads as the new term.

- _Outcome:_ 1,168 vocabulary sites in the package copy and 1,132 in `.arc/`, assigned to 4.2–4.5, and one `README.md`
  line to 5.2 (notes § Enumerations). Of 34 existing uses of the new terms, the six generic ones were reworded (notes
  § Existing uses of the new terms). The planning strategy's "New work item" label was already gone. Commit
  `2acf47050b`.

### `[x]` **4.2 Prose: definitions, rules, briefs, templates and skills — § 1**

- _Goal:_ `AGENT-BRIEF.ARC` § Vocabulary defines "Design unit", "Work item" and the errand as § 1 words them. The
  shipped briefs, rules, READMEs, templates, skills, hooks and the comments in shipped scripts and configuration read in
  the decided terms.

    - `[x]` 4.2.a The briefs, starting with the definitions

    - `[x]` 4.2.b Rules, READMEs, templates, skills, hooks, shipped scripts and configuration comments

- _Outcome:_ § Vocabulary defines all three terms, and the files 4.1 assigned here follow. Placeholders such as
  `{wu-name}` are spelled out too, which § 1 implies but no list named. `template-tasks.md`'s member-verifier line
  changed with 4.5, since one test holds it and a strategy to the same words. Commit `0a168d8502`.

### `[x]` **4.3 Prose: workflows — § 1**

- _Goal:_ Every workflow reads in the decided terms in both copies, its file and folder names already renamed.

    - `[x]` 4.3.a The design-unit lifecycle workflows

    - `[x]` 4.3.b The planning stages, `process-task-loop` and the session-lifecycle workflows

    - `[x]` 4.3.c The supplemental and initial-setup workflows

- _Outcome:_ Every workflow follows. Six section headings and the workflow titles were renamed with every link to them,
  and the `verification-review` scope kind became `design-unit` in the method and its calls. The workflows held at a
  recorded size stay within it. Commits `033bc5e05f` and `714e0e3765`.

### `[x]` **4.4 Prose: methods — § 1, § 4**

- _Goal:_ Every method reads in the decided terms in both copies. The prose about the testing approach left after 3.2
  still names the approach, not the renamed method.

- _Outcome:_ Every method follows, and `assess-parallel-fit` speaks of work items, since an Errand can be the candidate
  or the collision. The outcome `assess-boundary-fit` records reads "stays one design unit"; this repository's override
  keeps "stays one WU", and no code reads either. Commit `a89615e4b6`.

### `[x]` **4.5 Prose: strategies — § 1**

- _Goal:_ Every shipped strategy and the strategy index read in the decided terms in both copies.

    - `[x]` 4.5.a `strategy-work-organization.md`

    - `[x]` 4.5.b `strategy-concurrent-work.md`, `strategy-session-operations.md`, `strategy-planning-module.md` and
      `strategy-team-coordination.md`

    - `[x]` 4.5.c The remaining strategies and `STRATEGY-INDEX.md`

- _Outcome:_ Every shipped strategy and the index follow, with seven headings renamed and every link and § pointer to
  them. `strategy-concurrent-work.md` speaks of work items where its advice also covers Errands. Phase 4's Windows and
  macOS run is shared with Phases 3 and 5 (notes § Deferred review). Commit `6447a7c2ab`.

## **Phase 5:** The convention, the decision record and the landing

_Purpose:_ The convention is taught where file naming is taught, the decisions are recorded, the whole check is
reviewed, and the landing step is ready to run after the merge.

_Exit criterion:_ The leftover-term check over every surface class returns nothing outside its reviewed allow-list,
and its coverage search comes back empty. The convention and the three ADR changes are present, and the suite passes.

### `[x]` **5.1 The `{TYPE}.{QUALIFIER}` convention codified — § 5**

- _Goal:_ `strategy-file-classification.md` § ALL-CAPS vs. lowercase states, in both copies, the rule for the ALL-CAPS
  files of a family, while lowercase repeatable files keep § Prefix patterns' rule. It also states the three qualifier
  kinds, the no-qualifier cases, that how a file is updated is not part of its name, that the sibling names the axis,
  and explorer sort as a naming criterion.

- _Outcome:_ As the Goal states. Commit `f712d9d002`.

### `[x]` **5.2 `DEV-RULES.PROJECT`'s spelled-out rule and the root `README.md` — § 1**

- _Goal:_ `DEV-RULES.PROJECT` § Documentation Standards states that `DU`, like `WU`, is internal shorthand only, and
  that user-facing surfaces spell out "design unit". The root `README.md`'s two occurrences read in the decided terms.

- _Outcome:_ The rule is in § Documentation style. The `README.md` had one occurrence left, since `main` had removed the
  other. Commit `7aa8b9c3f7`.

### `[x]` **5.3 The new ADR, the ADR-021 amendment and the ADR-022 correction and amendment — § 11, § 7**

- _Goal:_ A new ADR records the `{TYPE}.{QUALIFIER}` convention and its alternatives, ADR-021's amendment records
  "design unit" with its alternatives and reach, and ADR-022 carries its slug correction and dated amendment.

    - `[x]` 5.3.a The new ADR

    - `[x]` 5.3.b The ADR-021 amendment

    - `[x]` 5.3.c ADR-022

- _Outcome:_ ADR-044 is written as Proposed, so its Status becomes Accepted with its date before the merge. Commit
  `c87b98541d`.

### `[x]` **5.4 The landing step's script and notice, rehearsed read-only — § 10, § 7, § 8**

- _Goal:_ The landing step's four steps are written in the notes, ready to run from the primary checkout after the
  merge, with the notice they feed. A read-only rehearsal shows the inventory lists matches by record, owner and state,
  with executable pointers first, and lists an incomplete listing or unreadable record as such, not as clean, and a
  record with open conflicts for its owner to review.

    - `[x]` 5.4.a The script, in notes § Landing step

    - `[x]` 5.4.b The landing notice

    - `[x]` 5.4.c The read-only rehearsal

- _Outcome:_ Notes § Landing step holds the steps, the script and the notice. The rehearsal read all 1,557 open records;
  outside this unit, one open task points to a renamed file, `local-review-default`'s verification task. Against the
  stand-in store, each failure and the conflicted record are listed by name. The run itself is owed after the merge
  (notes § Execution rules 10).

### `[x]` **5.5 The prose segment and the whole check closed** — validate exit criterion at segment scope

- _Goal:_ Phase 5's exit criterion holds at this head, with `arc check segment`. The check runs over every surface class
  with the coverage search, every allow-list entry names its sense, and the list is reviewed with the change. This run
  rehearses the one the verification record holds.

- _Outcome:_ At `714e0e3765` the check over every surface class reports nothing, its coverage search is empty, and each
  of its 859 allowed sites carries one of 20 senses. `arc check segment`, the integration and end-to-end tiers and the
  store suites passed. The first segment run failed on three unit snapshots of `02_define-project`, which still held the
  old wording; `714e0e3765` corrects them. Phases 3 to 5 share one Windows and macOS run (notes § Deferred review).

## **Phase 6:** Verification

### `[ ]` **6.1 Complete verification** — load and follow `verify-design-unit.md`

- _Quality gates:_ The forced merge gate at `209215215e` passed 24 checks, leaving 4 to CI. CI run `48644235871` at that
  head, dispatched with no diagnostic inputs: passed on its second attempt, which reran only E2E shard 3 after three 30
  s time-limit failures in the first: two in `candidate-lineage-settlement.e2e` and one in
  `integrate-base-movement.e2e`. The increment check passed. The platform runs `48556066078` and `48610787740` attribute
  no failure to this unit (`notes-naming-conventions.md` § Deferred review).
- _Success criteria:_ 8 criteria: 8 met (`notes-naming-conventions.md` § Verification). The independent pass, 1 of 2,
  found 1 major and 6 minor: 4 fixed, 2 deferred, 1 rejected, with no second pass.
- _Leftover-term check at `209215215e`:_ 0 reported outside the allow-list; 857 allowed, by sense: `test-first` naming
  the approach or the task marker 52, `lib/work-unit/` 145, a dated ADR statement naming an old workflow 23 or an old
  inbox 26, reviewed sites 28, ADR-019's file name 7, stored or machine-read tokens 40, the inbox's stored Work Unit
  section 27, `scratch/work-unit/` 15, the kept `USER-INBOX.md` exclusion 9, shipped lines quoting a stored workflow
  value 8, stored Current Workflow values in tests 338 and in the code that reads them 52, tests naming an old inbox on
  purpose 41, the `work-unit/` test folders 21, store-boundary fixture keys 4, the stored personal inbox ref in tests 2,
  dormant code 15, `SURFACE_NAME` 2, `lib/store/registry.ts` 2. Coverage: no tracked file with an old term is
  unclassified.

---

## Success Criteria

- `[x]` `arc --help` and every in-scope command's help and output read "design unit" or "work item" where they read
  "work unit", apart from the stored and machine-read names the spec keeps. `arc design-unit reconcile` runs with
  `arc wu reconcile`'s options and behavior, and `arc wu` is an unknown command.

- `[x]` Every file and folder in the spec's rename table exists at its new path and none at its old: in both copies for
  a mirrored file, and in the package for a package-only one. `init-recipe.json` and the install manifest name only the
  new paths, and `framework-sync.test.ts` passes.

- `[x]` After updating, a checkout's first projecting command rebuilds it from no index, and by the first rebuild with
  complete evidence an existing personal inbox is laid as `INBOX.USER.md` and an existing project inbox as
  `INBOX.PROJECT.md`; an absent project inbox stays absent. No unsaved edit in an old inbox file is lost: the file is
  never removed while it holds one, and the rebuild holds it withheld; once a rebuild has complete evidence, the remedy
  tells its owner to reapply the edit in the record's file. The regeneration tests pass, and this checkout's own laid
  personal inbox is `INBOX.USER.md`.

- `[x]` `strategy-file-classification.md` states the `{TYPE}.{QUALIFIER}` rule with its no-qualifier cases and explorer
  sort, and the new ADR, the ADR-021 amendment, and the ADR-022 correction and amendment are present.

- `[x]` The leftover-term check returns nothing outside its allow-list, and its output is recorded in this list's
  verification record.

- `[x]` The full test suite passes with behavior unchanged, and no stored data is migrated.

- `[x]` All quality gates pass (tests, linting, type checking)

- `[x]` Ready for integration
