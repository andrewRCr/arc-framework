# Draft: Naming Conventions

- **Origin:** [internal]
- **Purpose:** Apply ARC's decided visible terms before the portfolio deadline — "design unit" and "work item" in
  place of "work unit", the `INBOX.{USER,PROJECT}` file names, `agent-briefs/` and `test-sequencing` — as one
  behavior-preserving rename sweep across the CLI, shipped file names and shipped prose, and codify the
  `{TYPE}.{QUALIFIER}` convention the file names follow.

- **Readiness:** formalization-ready. The landing design was reshaped after design review's second pass (Owner,
  2026-12-01): stored and parsed names, the inbox section among them, wait for the identifier rename, and a layout
  identity re-lays every checkout. The fresh review loop's two passes are folded (Owner, 2026-12-01).
- **Created:** 2026-05-24 · **Re-grounded:** 2026-12-01, against `main` at `c2d3569eb3`, after the flip (#1410).

---

## Problem / Motivation

The Owner counts the decided-but-unapplied product terms as presentation: the most visible terms should read as ARC
means them by the portfolio deadline (end of January 2027). Two sets are decided and not yet applied:

- **The work-item vocabulary** (Owner, 2026-10-06): the family is "work item", its types are "design unit" (renaming
  "work unit") and "errand". "Work unit" still appears on about 190 CLI help and output lines, about 1,000 lines of
  shipped prose, and 14 shipped file names.
- **The paired-file convention** `{TYPE}.{QUALIFIER}`: `DEV-RULES.{ARC,PROJECT}` and `AGENT-BRIEF.{ARC,PROJECT}`
  follow it; the two inboxes (`USER-INBOX.md`, `ATOMIC-INBOX.md`) do not.

Two smaller renames were decided in the buffer and are confirmed here: `reference/briefs/` → `agent-briefs/` and the
`test-first` method → `test-sequencing`. A third, `override-mode: extend` → `augment`, is dropped (§ 3).

The window matters: the README, docs content, and prerelease follow the sweep, so they are written once with the new
names. The sweep lands after the four cutover follow-ons, which delete or rewrite surfaces it would otherwise touch.

## Scope

**In scope** (Owner, 2026-10-30; reaffirmed 2026-11-30): decided visible terms only — CLI verbs, options, help and
output; shipped file and folder names; shipped workflow, method, strategy, template, and brief prose in both copies;
the root `README.md` (two occurrences); the tests that pin that text; the ADR-021 amendment and a new ADR for the
naming convention (§ ADR dispositions); and a layout identity in the projection settings, so every checkout re-lays the
renamed inbox files itself (§ How the renames land).

**Won't Do:**

- **Internal identifiers before the deadline:** code identifiers, module paths (`lib/work-unit/`), JSON keys, store
  kind IDs (`personal/inbox`, `project-inbox/inbox`), and stored ref paths (`<person>/USER-INBOX.md.<person>`,
  `ATOMIC-INBOX.md`) keep their names until after the deadline, when they rename together.
- **Stored and machine-read names** (Owner, 2026-12-01): a name that a stored record carries or code parses keeps its
  spelling until that same later rename, even where a person can see it. That covers the stored `Current Workflow`
  values (`prepare-work-unit`, `integrate-work-unit`), the `verify-work-unit` value recovery seeds record, the
  personal inbox's `## Work Unit` section with its `arc route --section "Work Unit"` operand and the section names
  routing receipts store, the `WU_Target` field, schema IDs (`current-wu-reconcile`, `session-work-unit-state`), JSON
  values (`release-work-unit`), and `arc review status --work-unit`, whose exact command text stored integration
  boundaries validate (`ContinueHostedReviewActionSchema`) and whose future belongs to delivery's rebuild. Renaming
  these would need a rewrite of open records that no verb performs: a hand edit of `Current Workflow` is refused
  (`checkMetaVerbOwnedField`), and this unit is itself Integrating, at `integrate-work-unit`, when it lands. The inbox
  section has a second reason: every checkout's build writes the one shared personal inbox record, so a worktree on an
  older branch would keep filing captures under `## Work Unit` after the landing, where the renamed parsers would not
  list them (`destinationSection`, `appendEntry`, `splitEntryList`), and a past version read under the new grammar
  would lose its entries.
- **Internal-dev prose:** ADR bodies, project strategies, backlog and active records keep their wording; only their
  references to a renamed path or name are updated so they still resolve, in every record the sweep can edit,
  including a planned unit's task list (`workUnitRights` in `lib/store/projection/rights.ts` lets anyone edit a backlog
  unit in Planning). An active unit's meta and task list are written only from that unit's checkout
  (`checkoutRights`), so they keep their references until its own session updates them (§ How the renames land). ADR
  file names stay.
- **`docs/`:** stays deliberately stale until its own pre-1.0 rewrite, which is written in the new names.
- **Style conventions:** italics, H1 policy beyond the renamed files, lowercase defined terms, commit-message and
  footer conventions, and the evaluate-only renames (`Owner` → `DRI`, `housekeep` → `housekeeping`, "specification")
  move to `prose-conventions` and `commit-message-conventions` (§ Dispositions). The Owner's 2026-10-30 scope
  deferred them unless trivially swept along.
- **The frontmatter `type` / filename-prefix question:** `idiomatic-alignment`'s draft carries it.
- **New mechanism:** no aliases, migration readers, or shipped guard against the old terms; the one addition is the
  layout identity (§ How the renames land).

## The rename map

### 1. The work-item vocabulary

**Terms** (Owner, 2026-10-06, `7ee7c50c`): "work unit" → **"design unit"**; the family is **"work item"**, user-facing
as well as internal; **"errand"** stays and names both the thing and the process ("run it as an errand"). `DU`, like
`WU`, is internal shorthand only: user-facing surfaces spell "design unit" out, codified as a rule in
`DEV-RULES.PROJECT` § Documentation Standards (`ea2ed7fe`).

**Per-occurrence rule** — the sweep's judgment calls, and what review checks:

- "work unit" meaning the heavy type → "design unit"; meaning either type → "work item".
- `WU` on a user-facing surface → "design unit".
- A file or folder name follows its own rename (`integrate-design-unit.md`); code identifiers and stored or
  machine-read names stay (§ Scope).

**Existing uses of the new terms come first.** "Work item" already appears about 1,000 times in source and shipped
prose, sometimes in a generic sense ("wrap up the current work item" in `session-loop.md`, "Complete the current work
item" in `DEV-RULES.ARC` § Context quality), and "design units" once, for the pieces of a source document a
decomposition cut allocates (`decompose-work-unit.md`). The sweep inventories both before substituting and rewords
each use that would otherwise read as the new term.

**Reach** (Owner, 2026-12-01: option (b), beyond prose):

- **CLI help and output:** "work unit" (about 190 lines), "WU" (37), and "work-unit" (143) → "design unit" or
  "work item" by the rule above.
- **CLI group** (Owner, 2026-12-01): `arc wu reconcile [slug]` → `arc design-unit reconcile [slug]`, described as
  "Current design-unit operations". It sits beside `arc cohort` and reads without ARC knowledge; a top-level
  `arc reconcile` was rejected because beside `arc delivery reconcile` it no longer says what it reconciles. Its
  command-input schema ID is derived from the command path (`commandInputSchemaId` in
  `lib/command-input/registry.ts`) and follows it, to `command-design-unit-reconcile-input`; nothing stores it. The
  schema IDs § Scope names keep their spelling.
- **Folders:** `reference/templates/arc/work-unit/` → `design-unit/`; `system/workflows/arc/work-unit-lifecycle/` →
  `design-unit-lifecycle/`.
- **Lifecycle workflows (12):**
  `{activate,archive,deactivate,decompose,integrate,park,prepare,promote,reopen,resume,verify}` and `planning/init`
  `-work-unit.md` → `-design-unit.md`.
- **Other shipped files (2):** `methods/classify-work-unit.md` and `supplemental/clean-work-unit.md` →
  `classify-design-unit.md` and `clean-design-unit.md`.
- **Workflow paths, not stored values:** the hard-coded paths that load a renamed workflow
  (`lib/load-set/projection.ts`, `lib/recover/audit.ts`, `lib/recover/integration-correction.ts`,
  `commands/agenda/cold-start.ts`) change; the stored `Current Workflow` values and the comparisons that read them
  (`commands/status/schema.ts`, `commands/active/status.ts`, `lib/active/current-workflow-consistency.ts`) do not
  (§ Scope). `verify-work-unit` is not a meta value: `workflowFor` in `lib/locus/subject-meta.ts` derives it, and
  recovery seeds record it, so it stays as a machine-read value.

Counts are distinct lines at `c2d3569eb3`. Each file rename applies in both copies and in its `init-recipe.json`
entry; `park-`, `promote-` and `reopen-work-unit.md` have no entry and gain none, since the sweep leaves what ARC
installs unchanged. `decompose-work-unit.md` renames with the rest: `cutover-decompose-removal` keeps store
decomposition and its workflow. The `arc user open|close <wu-name>` verbs are not renamed:
`cutover-tracked-state-removal` removes them.

**Definitions** (`AGENT-BRIEF.ARC` § Vocabulary): the "Work unit (WU)" entry becomes "Design unit", a "Work item"
family entry is added, and the errand entry reads "An errand is a standalone task: one self-evident concern that needs
no written design" — "written" per `3fafdbb1`, so the definition does not restate the reading that escalated
design-fork captures into stubs.

**ADR-021** is amended: it chose "errand", rejected "atomic", and deferred the wrapper rename to "a clearly superior,
collision-free term"; the amendment records "design unit" and the rejected alternatives in `7ee7c50c`.

### 2. The inbox files — laid names only

| Laid path (current)                  | Renamed                              | H1                                   |
| ------------------------------------ | ------------------------------------ | ------------------------------------ |
| `.arc/user/<identity>/USER-INBOX.md` | `.arc/user/<identity>/INBOX.USER.md` | `# User Inbox` (unchanged)           |
| `.arc/backlog/ATOMIC-INBOX.md`       | `.arc/backlog/INBOX.PROJECT.md`      | `# Atomic Inbox` → `# Project Inbox` |

The seed template `templates/user/USER-INBOX.md` renames to `INBOX.USER.md` and keeps its `# User Inbox` H1; its opening
note's pointer, `strategy-session-operations.md` § USER-INBOX, follows that heading's rename to § INBOX.USER. The
project inbox has no seed template: `# Atomic Inbox` is the H1 of this repository's stored project inbox and of the
store tests' fixtures, which the sweep rewrites. The H1 is replaced where one exists; a project inbox created by its
first route starts at its section heading (`appendEntry` in `lib/inbox/entry-text.ts`), as now. H1s stay Title Case
(`b9bf2f7c`): filename-style capitals would diverge from standard H1 convention for no reader gain.

**Kept or dropped** (Owner, 2026-12-01; re-grounded per `7b293174` and `9304706a`):

- **`WORKING-MEMORY.md` keeps its name.** No `MEMORY.PROJECT` exists, so the convention, which covers paired files,
  does not reach it, and the remaining reasons (matching `INBOX.USER`, "working" reading as transient) do not pay for
  about 550 edited lines. A bare `MEMORY.md` is rejected outright: Claude Code names its own memory index `MEMORY.md`.
- **`NOTES.SESSION` is dropped:** the flip folded session notes into each meta's `## Session Context`.
- **`STATUS.PROJECT` and `STATUS.USER` are dropped:** derived views are never stored; they are `arc status --project`
  and `--user`. The dormant `ROADMAP` render arms and the migration that removes leftover `STATUS.USER.md` files go
  with the in-repo machinery in `cutover-in-repo-removal`, which is not a dependency; whatever remains when the sweep
  lands is not renamed and goes on the verification allow-list. The store's live refusal of a personal record named
  `STATUS.USER.md` (`path-admission.ts`), and the projection's exclusion of the derived file, stay unchanged.

### 3. Small renames

- **`reference/briefs/` → `reference/agent-briefs/`** (`85326440`), both copies, the recipe, and the literals in
  `lib/load-set/projection.ts`, `commands/agenda/reads.ts`, `commands/init.ts`, and `lib/classification.ts`.
- **The `test-first` method → `test-sequencing`** (`3d657837`): the method file, its `name:`, and every method
  reference. The testing approach and the task-list marker keep the word ("If unsure, default to test-first" in
  `test-first.md`), so the sweep enumerates occurrences by sense rather than replacing the string.
  `testing-guidance-apparatus`, which it waited on, has shipped.
- **`override-mode: extend` stays** (Owner, 2026-12-01): the rename's one reason (`b83bd954`) was a collision with
  ARC's Extensions, which ADR-038 retired while keeping method overrides. Renaming it now would make the method parser
  refuse every installation's existing `extend` overrides (`lib/frontmatter/method.ts`) for no reader gain.

## The convention (codification)

Codify in `strategy-file-classification.md`: a file that belongs to a family is named `{TYPE}.{QUALIFIER}`. Members
share a TYPE because they serve the same role — rules, a brief, an inbox — and differ in what they cover, which the
qualifier names: a scope from the ladder `ARC` ⊃ `PROJECT` ⊃ `USER` ⊃ `SESSION`; an audience, as in
`AGENT-BRIEF.CONTRIBUTOR`, the contributor's addendum; or a subject domain, as in `DEV-RULES.FRONTEND`, which the
strategy's `DEV-RULES.{DOMAIN}.md` rule already prescribes and `classifyPath` in `scripts/validate-frontmatter.ts`
recognizes. A file with no sibling takes no qualifier (`QUICK-REFERENCE.md`, `WORKING-MEMORY.md`), and neither does a
file whose folder names its subject: a folder's `README.md` (`templates/arc/README.md`, `templates/project/README.md`)
or a skill's `SKILL.md`, a name `generateSkills` in `lib/skills/generation.ts` emits under each skill's folder. The rule
governs the ALL-CAPS project files `strategy-file-classification.md` § ALL-CAPS vs. lowercase describes. How a file is
updated is not part of its name: `AGENT-BRIEF.ARC` is framework-managed and `AGENT-BRIEF.PROJECT` configurable under one
TYPE (`lib/classification.ts`). `.PROJECT` contrasts with `ARC` in `DEV-RULES.PROJECT` and with `USER` in
`INBOX.PROJECT`; the sibling names the axis.

**Explorer sort is a naming criterion** (`25b8e4e7`): choose a new TYPE with its sort position in mind, inbox first.
`goal-aware-direction`'s `VECTOR.{PROJECT,USER}` was chosen against it.

## How the renames land

- **No stored-data migration.** A laid inbox name resolves in one place — `projectInbox` in
  `lib/layout/projection.ts`, and `identifyArcFileAddress` and `userFiles` in `lib/layout/file-identification.ts` the
  other way. The other literals naming a laid file change with them: `lib/setup.ts` (seeding), `lib/view-artifact.ts`,
  the display path in `handlers/status.ts`, the selection glob in `lib/markdown/selection.ts`, and
  `lib/user-sync/parser.ts` if that line survives `cutover-notes-removal` (`commands/user/drift.ts` goes with it). The
  stored ref paths in `lib/store/registry.ts` do not change, so each rename changes atomically with its literals; none
  needs resolver indirection (`8b0c0658`).
- **Surfaces:** every class is in scope and in the leftover-term check — source literals and the tests that pin them;
  parsers that repeat a renamed literal; lint and check configuration (`.markdownlint-cli2.jsonc`,
  `.arc/system/arc-checks.yml`, and `isMarkdownPathExcluded` in `lib/markdown/authority.ts` each exclude
  `USER-INBOX.md` and must exclude `INBOX.USER.md` instead); shipped scripts (`verify-integrity.sh` checks the brief
  paths); shipped skills; this repository's install manifest; and stored records, split by who can write them
  (§ Scope). The sites named in this draft are examples; the spec's inventory enumerates each class.
- **Pre-release posture** (`DEV-RULES.PROJECT` § Engineering Standards): no aliases or readers for old names. This
  repository's two shared records that carry a renamed value are rewritten in place at landing: the project inbox's
  H1, and the personal inbox's opening-note pointer. The entry parser keeps that note verbatim without reading it
  (`parseEntryList` decodes only entries), so capture and listing on an older build are unaffected; a reader there sees
  a pointer to § INBOX.USER, which that checkout's strategy copy still names § USER-INBOX until it updates (Owner,
  2026-12-01). Open metas need nothing, and the personal inbox's sections keep their names (§ Scope).
- **Existing installations:** `arc update` treats a renamed file as a removal and an addition (`buildChangePlan` in
  `lib/manifest/plan.ts`): it keeps a customized Configurable file at its old path for review and installs the default
  at the new one (`lib/manifest/apply.ts`). Three renamed files are Configurable — `AGENT-BRIEF.PROJECT`,
  `classify-work-unit.md` and `test-first.md` (`CONFIGURABLE_FILES` in `lib/classification.ts`). This repository's
  copies move in the sweep with their entries in its install manifest (`.arc/system/.internal/manifest.json`), whose
  keys `framework-sync.test.ts` holds to the recipe's output paths; left at the old keys, a later `arc update` would
  treat a moved, customized file as an addition onto an occupied path (`findOccupiedPaths` in
  `lib/manifest/occupied.ts`). Another installation, by hand when it updates and as development state, moves its
  customized content to the new paths, sets the moved methods' `name:` to their new basenames, and updates every
  reference in its own content to a renamed path or method, in files that move and files that do not: `arc.methods`
  entries, `related:` lists and links; documents copied from a starter template, such as `template-contributing.md`,
  which names the contributor brief's path; check selectors in its `arc-checks.yml`; and the pointer in its personal
  inbox's opening note.
- **Sessions across the update:** a compaction seed records the session's load set, including the brief and workflow
  paths the sweep renames (`compaction-seed/emitter.ts`), and recovery stops on load-set drift against it
  (`recover/audit.ts`). Checkouts update between sessions; a session whose seed predates the update starts fresh
  rather than recovering. Every task list ends with a task naming `verify-work-unit.md` (`generate-tasks` and
  `template-tasks.md`). The sweep updates it wherever it can edit the list; an active unit's list it cannot (§ Scope),
  so the landing notice names the active units holding one, and each owning session updates that line in its first
  session after updating.
- **Re-laying existing checkouts** (Owner, 2026-12-01): the projection removes a record's old laid file only when that
  record changes (`removeRelocatedEntries` in `refresh-plan.ts`), so a settled checkout would keep the old name, and
  edits to it would no longer be recognized as the inbox. Reprojection already does the whole move: it lays each record
  at its desired path and retires indexed paths no longer desired, holding back any with unsaved edits
  (`reprojectProjectionRoot`, `planProjectionSelection`, `removeObsoleteProjectionPaths`). It runs when the settings the
  index was projected under differ from the checkout's (`needsProjectionReprojection` in `settings.ts`). This unit adds
  a layout identity to `projectionSettings`, so the first command that runs projection after an update reprojects the
  checkout under the new names, and every later laid-path change does the same by changing the identity. The identity is
  optional when an index is read, and an index without it counts as a different layout (Owner, 2026-12-01): the settings
  schema is strict (`ProjectedUnderSchema`), and an index that fails it is unusable, which rebuilds the checkout from no
  index (`materializeProjectionRoot` with `index: null`) and holds an old file back as ownerless and withheld until
  someone deletes it (`materialization.test.ts`), so a required field or a new index format would send every checkout
  down that path. An index unusable for another reason takes that existing path, and its old inbox file is deleted by
  hand once saved. A command run with `--skip-projection` does not start projection (`engine.ts`). That covers what
  reprojection governs: existing active records and the current identity's personal files; completed records are not
  selected, and another identity's files wait until that identity returns (`planProjectionSelection`,
  `reprojection-settings.test.ts`). That is the smallest composition of the existing path; restoring deleted files
  leaves the old ones live, and discarding the index loses what it records. Re-laying adds one landing step: save
  before updating. Today only this repository's checkouts are on the store; CineXplorer's move onto it is sequenced
  against this landing.
- **Segments:** replication-mode, one per surface, each closing when its enumerated surface is exhausted and
  batch-verified with its own feedback passing: the CLI; file and folder names with their references and the layout
  identity; shipped prose in both copies. Each segment changes the tests that pin its surface, such as the session
  probe's `arc wu reconcile` argv and the end-to-end test that opens `USER-INBOX.md`, so no segment waits on another
  for green checks.
- **Verification:** a leftover-term check over every surface class returns no old term outside a short, reviewed
  allow-list (internal identifiers, stored and machine-read names, quoted history, `test-first` where it names the
  approach or the task-list marker rather than the method, and what `cutover-in-repo-removal` has not yet removed). In
  internal-dev records (ADRs, project strategies, backlog and active records), whose prose keeps its wording, it looks
  only for renamed paths and names, not the terms. It lists the verification pointers left to active units separately,
  the same units the landing notice names. It runs as verification evidence and does not ship. The judgment
  substitutions are reviewed occurrence by occurrence (§ Boundary decision).

**Success signal:** `arc --help` and every in-scope shipped file read "design unit" or "work item" where they read
"work unit", apart from stored and machine-read names; after updating, the first command that runs projection in a
checkout with a usable index lays its existing inbox records as `INBOX.USER.md`, for the current identity, and
`INBOX.PROJECT.md`, and retires their old files; the leftover-term check comes back clean outside its allow-list; and
the full test suite passes with behavior unchanged.

## Boundary decision

**Stays one work unit** (Owner, 2026-12-01). The forecast change set, about 10,000–11,500 changed lines, is at or past
this project's 10,000-line review mark, so holding it whole needs a recorded reason that one review can hold it:

- The change is one concern — the visible names — and its halves often touch the same files. A split would repeat
  planning, review, and landing over those files to move about 1,000 edited lines out of the large review.
- The mechanical renames (paths, file names, literals) are shown complete by the leftover-term check and the tests.
  The judgment substitutions, about 1,200 lines where "work unit" becomes "design unit" or "work item", are reviewed
  occurrence by occurrence, since no check can tell a wrong choice from a right one; that is a bounded read inside one
  review.

The decision returns to the Owner if the spec forecasts about 1,500 lines, or the task list about 1,000 lines or more
than six phases.

**Rejected:** splitting the vocabulary into its own unit (above); reach (a), prose only, which would leave
`arc --help` printing "work unit" beside workflow files named `integrate-work-unit.md`; folding the style entries,
which would roughly double the sweep, add undecided items, and remove the reason above.

## Coordination

- **The four cutover follow-ons** (dependencies): `cutover-tracked-state-removal`, `cutover-notes-removal`,
  `cutover-decompose-removal`, `cutover-documentation`. The sweep lands after them; the README and docs work follows
  it.
- **`shared-inbox-model`** keeps the project inbox's posture; the `ATOMIC-INBOX` → `INBOX.PROJECT` surface rename
  stays here.
- **`roadmap-tooling`** no longer renames `ROADMAP` (moot after the flip); it takes the work-unit short-name field
  (its inbound entry `1fbdde6f`).
- **`goal-aware-direction`** names `VECTOR.{PROJECT,USER}` per the convention; its draft records the choice. Its
  coordination still names this unit for the short-name field and the `Owner` → `DRI` question; an inbound entry there
  names their new owners.
- **`prose-conventions` and `commit-message-conventions`**, planned in `doc-conventions` (Owner, 2026-12-01), hold the
  deferred style entries in their inbound lists; `prose-conventions` depends on this unit, which the cohort record's
  Coordination records.
- **`cutover-in-repo-removal`** removes the dormant `ROADMAP` and `STATUS.USER.md` code; it is not a dependency.
- **Re-laying on a layout change** is this unit's (§ How the renames land); the capture that proposed it for a later
  unit is folded here.
- **ADR-022 § Coordination** names this unit by its pre-rename slug `doc-naming-convention` and assigns it
  `WORKING-MEMORY → MEMORY.USER`. The sweep corrects the slug (Tier 1) and adds a dated amendment recording that
  `WORKING-MEMORY.md` kept its name, pointing to the new ADR (Tier 2).

## ADR dispositions

- **The work-item vocabulary and its reach** (terms, CLI group, file and folder names, and the stored and
  machine-read names that wait): **amendment** to ADR-021, which deferred the wrapper rename.
- **The `{TYPE}.{QUALIFIER}` convention**, with the inbox renames, the kept `WORKING-MEMORY.md`, and explorer sort:
  **new ADR**, delivered by this unit. Alternatives were weighed (`MEMORY.USER`, a bare `MEMORY.md`, `STATUS.*`), and
  a later reader will ask why `WORKING-MEMORY.md` sits outside the pattern. ADR-022 stays rename-agnostic; its
  § Coordination slug is a Tier 1 correction, and a Tier 2 amendment records that `WORKING-MEMORY.md` kept its name.
- **The small renames** (`agent-briefs`, `test-sequencing`) **and keeping `extend`:** **none** — tactical naming
  choices; what each name refers to stays as it is, and no contract changes.
- **No stored-data migration, the in-place record rewrites, the hand move for existing installations, and the owning
  sessions' task-list update:** **none** — they apply `DEV-RULES.PROJECT`'s pre-release posture and meet none of the
  five criteria.
- **Stored and machine-read names wait for the identifier rename:** **none** — a temporary choice, ending when the
  internal identifiers rename after the deadline; the ADR-021 amendment states the reach it bounds.
- **The leftover-term check as unshipped evidence, and Title Case H1s:** **none** — tactical choices.
- **The layout identity in the projection settings, read as a different layout when an index lacks it:** **none** —
  a tactical choice obvious from the code: one more setting the existing reprojection compares.
- **One unit, the deferred style entries, and internal identifiers after the deadline:** **none** — planning and
  sequencing decisions that change no system structure.

## Left to the spec

Enumeration and exact form only: the inventory of each surface class, the existing uses of "work item" and "design
unit" to reword, the `test-first` occurrences by sense, the allow-list for the leftover-term check, and the layout
identity's exact form.

## Scope estimate

About 4,900–5,800 edited lines (roughly 10,000–11,500 changed), most of them tests and shipped prose; counts at
`c2d3569eb3`. Keeping the inbox section and `extend` shrinks the sweep slightly, and the layout identity adds a few
dozen lines with its tests. `Class` stays `Heavy`: the derivation is settled, but the sweep spans the CLI, both copies, and the
store-backed records.

## Dispositions

| Entry                                                                                          | Outcome                      | Fold location or reason                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `7b293174`                                                                                     | fold                         | § The rename map, re-grounded on what the flip left                                                                                                                                                                                                     |
| `9304706a`                                                                                     | fold                         | § 2, named against post-cutover surfaces                                                                                                                                                                                                                |
| `7ee7c50c`                                                                                     | fold                         | § 1 terms, rule, definitions, ADR-021; the stale `## Atomic` row is gone                                                                                                                                                                                |
| `ea2ed7fe`                                                                                     | fold                         | § 1, spelled-out rule in `DEV-RULES.PROJECT`                                                                                                                                                                                                            |
| `3fafdbb1`                                                                                     | fold                         | § 1 definitions                                                                                                                                                                                                                                         |
| `e286aef8`                                                                                     | fold                         | § Scope (narrowed by the Owner's 2026-10-30 scope); ADR-022's stale slug, § Coordination                                                                                                                                                                |
| `b9bf2f7c`                                                                                     | fold                         | § 2 H1s                                                                                                                                                                                                                                                 |
| `85326440`                                                                                     | fold                         | § 3                                                                                                                                                                                                                                                     |
| `3d657837`                                                                                     | fold                         | § 3                                                                                                                                                                                                                                                     |
| `b83bd954`                                                                                     | dismiss                      | Extensions retired (ADR-038), so the collision it named is gone; `extend` stays (§ 3)                                                                                                                                                                   |
| `8b0c0658`                                                                                     | fold                         | § How the renames land                                                                                                                                                                                                                                  |
| `eb9aea4a`                                                                                     | fold                         | § Scope, Won't Do                                                                                                                                                                                                                                       |
| `25b8e4e7`                                                                                     | split: fold / dismiss / hold | Explorer sort → § The convention; `VECTOR` naming dismissed, recorded in `goal-aware-direction`'s draft § The surfaces; short-name field → `hold roadmap-tooling` as its inbound entry `1fbdde6f`, shaping its render standard's multi-dependency cells |
| `2ee92958`                                                                                     | dismiss                      | `retire-extension-points` removed the extensions; ADR-038 keeps the `{pre\|post}-{lifecycle-event}` rule                                                                                                                                                |
| `86979dbb`                                                                                     | dismiss                      | As `2ee92958`                                                                                                                                                                                                                                           |
| `653a24cf`                                                                                     | dismiss                      | `arc sync` now fast-forwards a remote-ahead worktree, interactively or under `sync.auto_pull` (`autoPull` in `handlers/sync.ts`)                                                                                                                        |
| `56532d9b`                                                                                     | dismiss                      | As `653a24cf`                                                                                                                                                                                                                                           |
| `c91aa93f`, `e3fb85ac`, `7a936105`, `d0ebe1f4`, `b1830542`, `38089718`, `6550fe72`, `fbbf8b83` | new-stub                     | `commit-message-conventions`, planned in `doc-conventions`, P3, `Light`; held in its inbound list — the footer method, hook, and validator, and commit-type policy                                                                                      |
| `367c9188`, `c9d595ec`, `f20b63ab`, `2bd7d354`, `5ca48309`, `0e05ebda`, `f8dce46d`             | new-stub                     | `prose-conventions`, planned in `doc-conventions`, P2, `Heavy`, depends on this unit; held in its inbound list — style and vocabulary sweeps and evaluations                                                                                            |
