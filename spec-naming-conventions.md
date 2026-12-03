# Spec (`detailed` · `RFC`): Naming Conventions

- **Origin:** [internal]

- **Purpose:** Apply ARC's decided visible terms in one behavior-preserving rename sweep. "Design unit" and "work item"
  replace "work unit", the inboxes are laid as `INBOX.USER.md` and `INBOX.PROJECT.md`, `reference/briefs/` becomes
  `reference/agent-briefs/`, and the `test-first` method becomes `test-sequencing`. The sweep covers the CLI, shipped
  file and folder names, and shipped prose, and it codifies the `{TYPE}.{QUALIFIER}` file-name convention.

---

## Introduction / Context

ARC has decided product terms it has not applied. The most visible of them should read as ARC means them by the
portfolio deadline at the end of January 2027. Counts below are at `main` `8e7757afc8`.

- **The work-item vocabulary.** The family of tracked work is the **work item**. Its two types are the **design
  unit**, the name for what ARC now calls a "work unit", and the **errand**, which keeps its name. Today the CLI
  carries about 730 source lines of visible text with "work unit", "work-unit" or "WU". Shipped prose carries about
  1,100 lines per copy, and 14 shipped files are named `*-work-unit.md`.
- **The paired-file convention.** `DEV-RULES.{ARC,PROJECT}` and `AGENT-BRIEF.{ARC,PROJECT}` already follow
  `{TYPE}.{QUALIFIER}`. The two inboxes, laid as `USER-INBOX.md` and `ATOMIC-INBOX.md`, do not.
- **Two smaller renames:** `reference/briefs/` → `reference/agent-briefs/`, and the `test-first` method →
  `test-sequencing`.

The timing matters. The root README, the documentation site and the prerelease are written after this sweep, so they
are written once, in the new names. The sweep lands after four removals that delete or rewrite surfaces it would
otherwise touch (§ Cross-cutting Considerations, Dependencies).

## Goals

1. Every visible term in scope reads as decided. That covers CLI help and output, shipped file and folder names,
   shipped prose in both copies, and the root `README.md`. Names that are stored or machine-read are the exception.
2. The inboxes are laid under the convention's names, and every existing checkout re-lays itself through its ordinary
   projection after it updates, with no manual move (§ 6).
3. The convention is codified where file naming is taught, and the vocabulary decision is recorded in ADRs.
4. Behavior is unchanged. The full test suite passes, and no stored data is migrated.
5. Completeness is shown. A leftover-term check over every surface class returns nothing outside a reviewed
   allow-list.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- **Internal identifiers.** Code identifiers, module paths (`lib/work-unit/`), JSON keys, store kind IDs
  (`personal/inbox`, `project-inbox/inbox`) and stored ref paths (`<person>/USER-INBOX.md.<person>`,
  `ATOMIC-INBOX.md` in `lib/store/registry.ts`) keep their names. They rename together after the deadline.
- **Comments, TSDoc and test titles in the CLI's source and tests.** They describe identifiers and behavior that keep
  their names, so they keep their wording until the identifiers rename. The bundle carries the comments, but no one
  reads it as product text. Comments in files a project installs, such as shipped scripts, hooks and configuration, are
  shipped text: they follow § 1, and the check scans them (§ 10).
- **Stored and machine-read names**, even where a person can see them. A name that a stored record carries or that code
  parses keeps its spelling until the identifier rename:
    - the stored `Current Workflow` values `prepare-work-unit` and `integrate-work-unit`;
    - `verify-work-unit`, which `workflowFor` in `lib/locus/subject-meta.ts` derives and recovery seeds record;
    - the personal inbox's `## Work Unit` section, its `arc route --section "Work Unit"` operand, and the section names
      routing receipts store;
    - the `WU_Target` field;
    - the schema IDs `current-wu-reconcile` and `session-work-unit-state`, and JSON values such as `release-work-unit`;
    - `arc review status --work-unit`, whose exact command text stored integration boundaries validate
      (`ContinueHostedReviewActionSchema` in `scripts/review-gate/policy/integration-boundary-locus-shared.ts`);
    - the stored personal-layout key `scratch/work-unit/<slug>/`, and so the laid scratch folder of that name;
    - the verb label `wu-reconcile` that lifecycle writes record in store history;
    - every literal with no whitespace that code compares: kind discriminants such as `work-unit-artifact`, refusal
      and error codes such as `work-unit-name-taken`, command-input schema keys such as `option.work-unit`, and
      flags.
- **Why they wait.** Renaming those names would need a rewrite of open records that no verb performs. A hand edit of
  `Current Workflow` is refused (`checkMetaVerbOwnedField`), and this unit is itself at `integrate-work-unit` while it
  integrates. The inbox section has a second reason. Every checkout's build writes the one shared personal inbox record,
  so a checkout on an older build would keep filing captures under `## Work Unit` after landing. The renamed parsers
  (`destinationSection`, `appendEntry`, `splitEntryList`) would not list those captures, and a past version read under
  the new grammar would lose its entries.
- **Internal-dev prose and tooling:**
    - ADR bodies, project strategies, this repository's own filled-in configurable files and the sections it owns in
      mirrored Configurable files keep their wording. Only a renamed path or name they cite is updated, so it still
      resolves (§ 7).
    - Stored records (backlog and active records, inbound records and the inboxes) keep their text, apart from this
      unit's own task list and two inbox lines. The landing inventory gives their owners every renamed reference they
      hold (§ 7, § 10).
    - Unshipped tooling and its documentation keep their wording on the same terms: `scripts/`,
      `packages/arc-framework/eslint/`, `eslint.config.js`, `eslint-suppressions.json`, the `tsconfig.shard-*.json`
      files, `.github/CODEOWNERS`, and the READMEs under `packages/arc-framework/src/`.
    - Archived records under `.arc/completed/` and the dated analyses and research under `reference/supplemental/`
      keep their text, citations included. They record what was true when they were written.
    - ADR file names stay.
- **`docs/`**, which stays stale until its own rewrite before 1.0 and is then written in the new names.
- **Style conventions:**
    - italics;
    - H1 policy beyond the renamed files;
    - lowercase defined terms;
    - commit-message and footer conventions;
    - the evaluate-only renames `Owner` → `DRI`, `housekeep` → `housekeeping` and "specification".
- **The frontmatter `type` and file-name-prefix question.**
- **The work-unit short-name field** for multi-dependency display, which `roadmap-tooling` takes (its inbound entry
  `1fbdde6f`).
- **Names that stay:**
    - `WORKING-MEMORY.md`;
    - `override-mode: extend`;
    - the `arc user open|close <wu-name>` verbs, which are removed before this lands;
    - `ROADMAP` and `STATUS.USER`, which are not renamed.
- **New mechanism.** There are no aliases, no migration readers, and no shipped guard against the old terms. The one
  addition is the layout version (§ 6).

## Proposed Design

### 1. The vocabulary and its per-occurrence rule

**Terms.** "Work unit" → **"design unit"**. The family is **"work item"**, user-facing as well as internal.
**"Errand"** stays and names both the thing and the process ("run it as an errand"). `DU`, like `WU`, is internal
shorthand only; user-facing surfaces spell "design unit" out. The sweep adds that rule to `DEV-RULES.PROJECT`
§ Documentation Standards.

**The rule, applied occurrence by occurrence:**

- "work unit" meaning the heavier type → "design unit"; meaning either type → "work item".
- `WU` on a user-facing surface → "design unit", or "work item" where it means either type. Shipped prose and CLI
  output are user-facing.
- A file or folder name follows its own rename, as in `integrate-design-unit.md`.
- A stored or machine-read name stays (§ Non-Goals).

**Definitions** in `AGENT-BRIEF.ARC` § Vocabulary:

- the "Work unit (WU)" entry becomes "Design unit";
- a "Work item" entry names the family;
- the errand entry reads "An errand is a standalone task: one self-evident concern that needs no written design".
  "Written" keeps the definition from implying that any design discussion makes a concern a design unit.

**Existing uses of the new terms come first.** In shipped prose (package copy) "work item" appears on 19 lines in 11
files. Most uses already mean the family and stay. These generic uses are reworded so they do not read as the new
term:

- `DEV-RULES.ARC` § Context quality, "Complete the current work item";
- `session-loop.md`, "current work item";
- `02_define-project.template.md`, "dependencies between work items";
- `deactivate-work-unit.md`, "move the work item back" (a tracker's entry);
- `strategy-planning-module.md`, the "New work item" diagram label, which means a discovered concern not yet routed.

"Azure DevOps Work Items" in `03_configure-external-integration.md` is a product name and stays. "Design units" occurs
once, in `decompose-work-unit.md`, for the parts of a source document a decomposition cut allocates; it is reworded.

The CLI's existing "work item" text (69 source lines with whitespace) takes the same sense review at the CLI segment's
head. Where only a design unit is admissible, it becomes "design unit". For example, `checkDecomposeHomes` in
`lib/decompose/check-homes.ts` tells people to allocate content to "a work item or member", while its `resolveHome`
refuses an Errand, so that remedy becomes "a design unit or member".

### 2. What renames

**2.1 CLI help and output.** Every string or template literal in `packages/arc-framework/src/` that contains
whitespace and an old term is visible text. A template literal is judged on its whole text. That is 738 literals on
729 lines in 254 files. They cover help and option text, log and prompt output, error and refusal messages, remedy
text, and schema descriptions. Each follows § 1, except the stored command text and section names § Non-Goals keeps.

A literal with no whitespace (712 of them) is a kind, code, schema key, flag, stored key, module path or file path.
It stays, with two exceptions:

- a shipped or laid path or file name that § 2.3, § 2.4 or § 3 renames;
- the CLI group's command token `wu` (§ 2.2).

The leftover-term check scans literals the same way (§ 10).

**2.2 CLI group.**

- **The rename:** `arc wu reconcile [slug]` → `arc design-unit reconcile [slug]`, described as "Current design-unit
  operations". It sits beside `arc cohort` and reads without ARC knowledge. Its command-input schema ID derives from the
  command path (`commandInputSchemaId` in `lib/command-input/registry.ts`), becomes
  `command-design-unit-reconcile-input`, and nothing stores it.
- **Sites:**
    - the command and help: `cli.ts`, `lib/cli-help-summaries.ts`, `lib/cli-help-content.ts`,
      `command-input-infrastructure-policies.ts`, and `handlers/reconcile.ts`;
    - the argv and text that emit it: `lib/session-init/current-wu-reconcile.ts`, `handlers/lifecycle.ts`,
      `handlers/start.ts`, `lib/work-unit/verbs/publish-store.ts`, `lib/work-unit/verbs/publish.ts`,
      `lib/decompose/check-written-edges.ts`, `lib/status/store-project-dependencies.ts` and
      `lib/store/kinds/work-item/slug-edges.ts`;
    - the argv a consumer compares: `withPausedCurrentWuActions` in `lib/session-init/paused-current-wu-actions.ts`
      matches the full reconcile argv before swapping in resume guidance, so it changes with the producer, and a test
      covers the paused case;
    - `integrate-work-unit.md` and `resume-work-unit.md` in both copies;
    - 29 test files.
- **Machine-read names stay:** the session-envelope slot `current-wu-reconcile` and its schema. No stored schema pins
  the `wu` argv.

These sites are the baseline; the sweep finds every site by the § 10 patterns `arc wu`, the command path
`wu reconcile`, and `wu` as a whole literal.

**2.3 Files and folders.** Each rename applies in every copy that carries the file.

| Current                                                            | Renamed                                                  |
| ------------------------------------------------------------------ | -------------------------------------------------------- |
| `reference/templates/arc/work-unit/` (7 files)                     | `reference/templates/arc/design-unit/`                   |
| `system/workflows/arc/work-unit-lifecycle/` (13 files)             | `system/workflows/arc/design-unit-lifecycle/`            |
| The 12 lifecycle workflows `*-work-unit.md` in that folder¹        | `*-design-unit.md`                                       |
| `system/methods/classify-work-unit.md`                             | `system/methods/classify-design-unit.md`                 |
| `system/workflows/arc/supplemental/clean-work-unit.md`             | `…/clean-design-unit.md`                                 |
| `reference/briefs/` (4 files)                                      | `reference/agent-briefs/`                                |
| `system/methods/test-first.md`                                     | `system/methods/test-sequencing.md`                      |
| `templates/user/USER-INBOX.md` (package only)                      | `templates/user/INBOX.USER.md`                           |

¹ `activate`, `archive`, `deactivate`, `decompose`, `integrate`, `park`, `prepare`, `promote`, `reopen`, `resume`,
`verify`, and `planning/init`.

`in-flight-scope-check.md` moves with its folder and keeps its name. `init-recipe.json` holds 23 entries naming these
paths; each is rewritten to the new path. Five moved files have no recipe entry and gain none, since the sweep leaves
what ARC installs unchanged: `park-`, `promote-` and `reopen-work-unit.md`, `template-cohort.md`, and the personal
inbox seed, which setup reads from the package by the laid file's name (`personal-identity-setup.ts`). Moved methods
take their new basename as `name:`, and their `## <name>.override` and `## <name>.default` headings follow it.

**2.4 Path and name literals in source.**

- **Load a renamed workflow by path:** `lib/load-set/projection.ts`, `lib/recover/audit.ts`,
  `lib/recover/integration-correction.ts` and `commands/agenda/cold-start.ts`.
- **Name a moved template:**
    - `handlers/decompose-store.ts` reads `template-cohort.md` by path when decomposition scaffolds a cohort;
    - `lib/markdown/descriptor-worktree.ts` names `template-tasks.md`.
- **Name the briefs folder:** `lib/load-set/projection.ts`, `commands/agenda/reads.ts`, `commands/init.ts` and
  `lib/classification.ts`.
- **`test-first`:** `lib/classification.ts` (`CONFIGURABLE_FILES`).
- **Stay:** the stored `Current Workflow` values and the comparisons that read them (`commands/status/schema.ts`,
  `commands/active/status.ts`, `lib/active/current-workflow-consistency.ts`).

The sweep finds every site by the patterns in § 10, not by this list.

### 3. The inbox files

The rename changes laid names only.

| Laid path (current)                  | Renamed                              | H1                                   |
| ------------------------------------ | ------------------------------------ | ------------------------------------ |
| `.arc/user/<identity>/USER-INBOX.md` | `.arc/user/<identity>/INBOX.USER.md` | `# User Inbox` (unchanged)           |
| `.arc/backlog/ATOMIC-INBOX.md`       | `.arc/backlog/INBOX.PROJECT.md`      | `# Atomic Inbox` → `# Project Inbox` |

**Where a laid name lives.** A laid inbox name resolves in one place, `projectInbox` in `lib/layout/projection.ts`.
The reverse lookup is `identifyArcFileAddress` and `userFiles` in `lib/layout/file-identification.ts`. The other
literals that name a laid file change with them:

- seeding in `lib/setup.ts`;
- `lib/view-artifact.ts`;
- the display path in `handlers/status.ts`.

The stored ref paths in `lib/store/registry.ts` keep their spelling, so each rename changes atomically with its
literals and needs no resolver indirection.

**Dormant in-repo code is left as it is.** After the four removals, the in-repo store (`lib/store/in-repo/`) and the
user-surface migration (`lib/user-surface-migration.ts`, with the `shapeForFile` it imports from
`lib/user-sync/parser.ts`) remain only for dormant code paths, which `cutover-in-repo-removal` deletes. No store
checkout reaches them: `selectStore` in `lib/store/create.ts` builds the in-repo store only under the
`ARC_IN_REPO_STORE` override, and both callers of the surface migration skip it on a store checkout
(`usesOffBranchState`). The in-repo store finds the inboxes through the layout resolver (`recordPath` in
`lib/store/in-repo/paths.ts`, `personalSingletonKey` in `lib/store/in-repo/personal-paths.ts`), so it follows the
rename unchanged. `shapeForFile`'s `USER-INBOX.md` stays under the allow-list's dormant-code entry (§ 10).

**Configuration and code that exclude the personal inbox** from Markdown checks add `INBOX.USER.md` and keep their
`USER-INBOX.md` exclusion. An old inbox file held at its old path (§ 6) is a pending record file, which
`selectProjectedMarkdown` in `lib/store/projection/selection.ts` still selects, so the old exclusion keeps it out of
`lint:md:selection`. The exclusions are in:

- `.markdownlint-cli2.jsonc`;
- the six exclusions in `.arc/system/arc-checks.yml`;
- the selection glob in `lib/markdown/selection.ts` (`MARKDOWN_SELECTION`);
- `isMarkdownPathExcluded` in `lib/markdown/authority.ts`.

The `surface-names` lint ratchet keeps laid surface names inside the layout resolver (`SURFACE_NAME` in
`packages/arc-framework/eslint/architecture-imports.ts`). It gains `INBOX\.USER` and `INBOX\.PROJECT`. It keeps the old
spellings while the stored ref paths carry them, so per-file suppression counts hold where a literal is renamed in
place.

**Visible text** that names the inbox by file name follows the rename. Examples are the `USER-INBOX` error and help
text in `lib/user-sync/inbox-writer.ts`, `commands/user/inbox-mutation.ts`, `handlers/user.ts`, `handlers/errand.ts`
and `cli.ts`, and the tree in `user/README.md`.

**The seed template and the strategy heading.** The seed template keeps `# User Inbox`. Its opening note's pointer,
`strategy-session-operations.md` § USER-INBOX, follows that heading's rename to § INBOX.USER, as does the same pointer
in the `arc-inbox` skill.

**The project inbox H1.** The project inbox has no seed template; `# Atomic Inbox` is the H1 of this repository's
stored project inbox and of the store tests' fixtures. The H1 is replaced where one exists. A project inbox created by
its first route starts at its section heading (`appendEntry` in `lib/inbox/entry-text.ts`), as now. H1s stay Title
Case: filename-style capitals would depart from standard heading style for no reader gain.

### 4. The small renames

**`reference/briefs/` → `reference/agent-briefs/`**, in both copies, the recipe, the source literals in § 2.4, the
`arc-setup` skill, `verify-integrity.sh` in both copies (four paths each), and the briefs selector in
`.arc/system/arc-checks.yml`.

**`test-first` method → `test-sequencing`.** Only the method's own name changes. The testing approach and the
task-list marker keep the word. `` Build `test-first` (one behavior at a time): ``, "If unsure, default to
test-first", "Test-First Task Structure" and the "Test-first assessment" heading all stay.

Package-copy occurrences that name the method, each mirrored, total 21 lines:

- `test-first.md`: its `name:`, H1, `.override` and `.default` headings;
- `testing-standards.md`: its method list and link;
- `methods/README.md`: two table rows;
- `DEV-RULES.ARC`: the § Test-first assessment link, the two method-name examples in § No meta-project references, and
  its link definition;
- `generate-tasks.template.md`: its `arc.methods` entry, the method-name pointer, the link and its definition;
- `strategy-task-list-formatting.md`: the method link, "overridden test-first to test-after" (the method's override)
  and the link definition;
- `strategy-session-operations.md` and `strategy-configurability-architecture.md`: one method-name mention each.

The other 22 occurrences name the approach or the marker. Beyond prose, `CONFIGURABLE_FILES`, the recipe, the install
manifest and the `arc-checks.yml` selector follow.

**`override-mode: extend` stays.** The rename's one reason was a collision with ARC's Extensions, which have been
retired while method overrides stay. Renaming it would make the method parser (`lib/frontmatter/method.ts`) refuse
every installation's existing `extend` overrides, for no reader gain.

### 5. The convention

`strategy-file-classification.md` § ALL-CAPS vs. lowercase codifies the convention:

- **The rule.** It governs the ALL-CAPS project files that section describes. Such a file that belongs to a family is
  named `{TYPE}.{QUALIFIER}`. Members share a TYPE because they serve the same role, such as rules, a brief or an
  inbox, and differ in what they cover, which the qualifier names. Lowercase repeatable files keep the prefix rule of
  § Prefix patterns, such as `spec-{name}.md` and `tasks-{name}.md`.
- **The qualifier** is one of three:
    - a scope from the ladder `ARC` ⊃ `PROJECT` ⊃ `USER` ⊃ `SESSION`;
    - an audience, as in `AGENT-BRIEF.CONTRIBUTOR`;
    - a subject domain, as in `DEV-RULES.FRONTEND`, which the strategy's `DEV-RULES.{DOMAIN}.md` rule already
      prescribes and `classifyPath` in `scripts/validate-frontmatter.ts` recognizes.
- **No qualifier:**
    - for a file with no sibling, such as `QUICK-REFERENCE.md` and `WORKING-MEMORY.md`;
    - for a file whose folder names its subject: a folder's `README.md`, or a skill's `SKILL.md`, which `generateSkills`
      in `lib/skills/generation.ts` emits under each skill's folder.
- **How a file is updated is not part of its name.** `AGENT-BRIEF.ARC` is framework-managed and `AGENT-BRIEF.PROJECT`
  configurable under one TYPE (`lib/classification.ts`).
- **The sibling names the axis.** `.PROJECT` contrasts with `ARC` in `DEV-RULES.PROJECT` and with `USER` in
  `INBOX.PROJECT`.
- **Explorer sort is a naming criterion.** Choose a new TYPE with its sort position in mind, so that, for example, the
  two inboxes sort together, inbox first.

### 6. The layout version

The projection removes a record's old laid file only when that record changes (`removeRelocatedEntries` in
`lib/store/projection/refresh-plan.ts`). A settled checkout would therefore keep `USER-INBOX.md`, and edits to it would
no longer be recognized as the inbox. Reprojection already performs the whole move:

- it lays each record at its desired path;
- it retires indexed paths no longer desired;
- it holds back any file with unsaved edits.

Those steps are `reprojectProjectionRoot`, `planProjectionSelection` and `removeObsoleteProjectionPaths`. Reprojection
runs when the settings an index was projected under differ from the checkout's (`needsProjectionReprojection` in
`lib/store/projection/settings.ts`, a deep comparison).

**The form:**

- `lib/layout/projection.ts` exports `ARC_LAYOUT_VERSION`, a positive integer, set to `1` by this change.
- `projectionSettings` always emits it as `layoutVersion`.
- `ProjectedUnderSchema` in `lib/store/projection/index-schema.ts` declares
  `layoutVersion: z.number().int().positive().optional()`.
- Any later change to a laid path increments the constant in the same change. Every checkout then re-lays the records
  reprojection selects the same way (below). A change to a path outside that selection, such as a completed record's,
  states its own handling.

**Why optional, and how an index is read.** Indexes written before this change have no `layoutVersion`, and the type
must say so. The persisted header is not schema-checked on read: `decodeHeader` in
`lib/store/projection/index-file.ts` checks only that `projectedUnder` is an object (`headerFields`). An index without
the field therefore stays usable. Its settings differ from the checkout's, so the first command that runs projection
starts reprojecting the checkout under the new names.

The index format (`PROJECTION_INDEX_FORMAT`) is not changed. A header with another format reads as unusable
(`other-format`), which rebuilds the checkout from no index (`materializeProjectionRoot` with `index: null`). That
rebuild re-lays an unchanged file at a desired path and keeps an edited one there as a withheld record. A file it no
longer recognizes, such as the old inbox at a retired path, it holds back as ownerless and withheld until someone
deletes it.

**Checkouts on different builds:**

- **An older build in a checkout whose index has `layoutVersion`** sees different settings and re-lays that checkout
  under its own names, on the same terms as a re-lay under the new build (below). This is correct for that build, and
  the new build re-lays it again after the update. The reverse move is clean only when the inbox files hold no unsaved
  edit. An edit left in a new-name inbox file meets that build's own write-back, which can draw a conflict into the file
  as conflict blocks holding both sides (`drawCheckoutClash`) or give its generic refusal (`checkProjectionAdmission`),
  not the recovery below. `arc save` exits 0 with an edit still pending or refused (`projectionSaveResult` in
  `save.ts`), so before running an older build a checkout saves, then settles anything `arc status` lists under `files`
  or `copies` for an inbox file, or that a command's report names for an inbox's aside copy, as before an update.
- **Fan-out between checkouts on different builds skips the mismatched checkout.** `eligibleTarget` in
  `lib/store/projection/fan-out.ts` refuses a checkout that was not spawned and whose recorded settings differ from the
  expected ones. That checkout refreshes itself on its own next command, so no checkout is rebuilt from no index or has
  files withheld for this reason.

The other readers of `projectedUnder` read only its view, identity, claim or layout mode (`engine-start.ts`,
`placement-evidence.ts`, `refresh-owners.ts`), or pass the settings through unchanged (`local-capture.ts`), so the
added field changes none of them.

**What reprojection reaches:**

- existing active records and the current identity's personal files;
- not completed records, which are not selected;
- not another identity's files, which wait until that identity runs a command.

**What the first command does to each inbox:**

- **An existing inbox record** is laid at its new path and its old file retired, when nothing else is at that path and
  no existing guard defers the arrival (below). The old file is retired where its old path holds a regular file;
  anything else at an old path, such as a link or a directory, keeps the projection's existing removal handling
  (`removeObsoleteProjectionPaths` in `refresh-removals.ts`), and this change promises no retirement for it. Once its
  owner replaces it with a regular file, the next change to that inbox record retires the file as above
  (`removeRelocatedEntries` in `refresh-plan.ts` removes every other indexed path bound to a changed record), and until
  then an edit in it takes the retired-path refusal (below).
- **An absent project inbox** stays absent. A project inbox is still created by its first route, as now, or by
  adopting a regular file someone puts at its new path (`inspectProjectionAdoption` in `adoption-verdict.ts`).
- **An old file with unsaved edits** is held at its old path, never overwritten or removed. Each command's write-back,
  which runs before reprojection (`writeBackProjectionFiles`), and the removal guard (`guardReplacement` in
  `lib/store/projection/replace-guard.ts`) both try to take the edit in through write-back's preparation
  (`prepareWriteBack` in `write-back.ts`), and the new build refuses it, since its layout no longer lays the record at
  that path (`matchesIndexedProjectionAddress` in `admission-address.ts`). The held file's entry stays pending, and
  later commands retry it (`removeObsoleteProjectionPaths` in `refresh-removals.ts`; `refresh-plan.ts` keeps pending
  entries). The new layout is still acknowledged once its arrivals are installed: `reprojectProjectionRoot` does not
  let a held file it did not move hold the setting. A record file an older build withheld at an old path is held the
  same way, since the removal guard never sends or replaces a withheld file (`guardReplacement`), and it reports the
  retired-path mark (below). An ownerless file an older build withheld there keeps its recorded mark and remedy, and
  stays until someone deletes it (`recordUnknownFiles` in `materialization.ts`).
- **Anything else already at a new path**, whether a file, a link, a directory or an index entry another build left,
  keeps the projection's existing handling for an occupied laid path, which this change does not alter.
- **An arrival an existing projection guard defers**, such as one under a projected root Git does not ignore
  (`guardProjectionIgnores` in `ignore-guard.ts`), stays pending; the ignore guard, for one, reports its refusal and
  remedy on each command (`engine-start.ts`). Reprojection stays pending until its arrivals are installed
  (`reprojectProjectionRoot`), so a later command lays the inbox once the cause is repaired.

**The held file's refusal names its recovery.** Today that address mismatch shares one refusal with other malformed
requests in `checkProjectionAdmission` (`admission-check.ts`), and its remedy, "Restore the projected path…", cannot be
followed here. Store admission is also reached only after write-back has selected a base, run the record parser and
drawn any conflict with a changed record into the file (`drawCheckoutClash` in `checkout-drawing.ts`). A parser-rejected
or conflicting edit at the old path would first be told to repair the old file, or have conflict blocks written into it.
So the sweep checks the address first. Write-back preparation captures the file's local address
(`captureProjectionLocal`) and applies the same check before base selection, parsing or conflict drawing, and refuses a
retired path with its own condition and remedy. Store admission (`checkProjectionAdmission`) holds no projection root,
and an indexed file's edit reaches it only after preparation has made that check, so it keeps today's refusal.

A path is retired when no lookup the address check makes recognizes any record at that path: the direct lookup, the
work-item artifact lookup, the lookup hinted by the bound record's work item, and the lookup under each candidate
container (`matchesIndexedProjectionAddress` in `admission-address.ts`, with `projectionCandidateContainers`); and the
current layout lays the record the index binds there at another path in this checkout. The address check reads the
layout alone. The second condition needs the records this checkout lays, so it is checked only once the first holds, and
only where a projection root is bound, as it is for every write-back, for the start-time mark (below) and for a removal
check run from another checkout (`bindProjectionRoot` in `engine-binding.ts`; `bindReadOnlyProjectionRoot` in
`engine-read-only.ts`). There the check reads the inventory (`readProjectionInventory` in `inventory.ts`) and takes the
record's path from the paths the projection would lay (`desiredProjectionPaths` in `desired-paths.ts`), less the names
it excludes (`laidProjectionPaths` in `discovery-exclusions.ts`). A record laid nowhere in this checkout, such as a work
item outside the selected view, one whose placement the projection cannot establish, or one whose computed path the
projection excludes, leaves the path unretired. Only that state takes the new condition and remedy; the old inbox paths
meet it once the layout no longer names them, with no list of old names. Any other mismatch keeps the existing refusal
and its binding remedy, whether the live path is recognized directly, such as `WORKING-MEMORY.md`, or only under a
container, such as a work item's `inbound-<slug>.md` in the backlog.

The remedy: the path is no longer laid for that record, so copy the edit into the record's current file, which the
remedy names, and save. Then recover any aside copy kept for the old path, which `arc status` lists under `copies`, or
each command's report names when the index does not record it (`takeOverUnrecorded` in `sweep.ts`): copy what is wanted
into the current file and delete the copy, since a copy left there can be linked back to the old path once that is
absent (`sweepCopy` in `sweep.ts`), and the refusal returns. Last, delete the old file, but only once the current path
holds a regular file of its own with the edit in it. The remedy states these steps and that condition. A link at the
current path blocks the arrival (`leftToLaterPass` in `refresh.ts`), which a command reports when its startup walk finds
the link (`reportProjectionLinks` in `report.ts`), and a link back to the old file would make the copy and the old file
one file, so the old file stays until the link is removed and the record is laid there. With the edit in a file of its
own, deleting the old file loses nothing. The projection takes an edit in or holds its file, never overwriting or
removing it (`recheck` in `lib/store/projection/replace-guard.ts`), and a command whose projection is skipped leaves
unsent edits in their files (`recordProjectionLockSkip` in `engine.ts`). An edit that does not land stays in the current
file, or in an aside copy the projection keeps when a later save takes the path (`settleAsideCopy` in
`aside-copies.ts`). The projection reports why, with a remedy: `arc status` lists a refused or pending file under
`files` and an aside copy under `copies`, and a command reports a skipped projection or a link its walk finds. The
recovery therefore promises no loss, not proof that the store holds the edit, which no command shows while the file is
laid (`presentStoreArtifact` in `lib/view-artifact.ts` renders the laid file). Once the old file and its copies are
gone, the pending removal completes as for any retired path: the guard treats an absent file as settled (`checkChange`
in `change-detection.ts` reports `absent`), and the entry is dropped once no copy is recorded for it
(`dropRemovedEntries` in `swap.ts`). This meets `DEV-RULES.PROJECT`'s recovery-complete refusals without a migration
reader, and serves any later layout change.

A command run with `--skip-projection` starts no projection (`engine.ts`). An index unusable for another reason takes
the existing rebuild path, which withholds the old inbox file as ownerless (`recordUnknownFiles` in
`materialization.ts`). That path is never projected again, and the rebuild records an unknown file with no record
attached, so it cannot name the file the edit belongs in. Its remedy for a withheld file outside the archive
(`withheldProjectionMark` in `materialization-file.ts`) changes from "Copy out anything wanted, then delete the withheld
file and reapply the edit after it is projected again." to "Copy out anything wanted, then delete the withheld file. If
it held an edit to a record, reapply the edit in that record's file once it is projected." This reads the same for a
record that did not move, and promises nothing for a file that held no record's edit. The landing notice names the
inboxes' new files (§ 10). A record file an older build already withheld carries that build's recorded mark, which
`checkFileAtPath` in `engine-files.ts` reports for a withheld entry. Where that file's path is retired (above), the new
build records the retired-path condition and remedy as the entry's mark in place of that build's when a command starts
in that checkout, as it already records an alias refusal there (`refused` on the entry), so the command's report,
`arc status` (`status.ts`), `arc edit` (`edit-path.ts`) and a removal refusal (`removal-files.ts`) all give it, naming
the record's current file. A removal check run from another checkout reads the target's index without writing it
(`checkProjectionRemoval` in `removal-check.ts`), so for such an entry it works out the same condition and remedy rather
than return the recorded mark. The file stays withheld, never overwritten or removed, until its owner deletes it and the
hold is released (`withheld.ts`). Re-laying adds one landing step: save before updating, then settle anything
`arc status` lists for an inbox file or a command's report names for an inbox's aside copy, so no unsaved edit is held
at the old path.

### 7. Records outside the source

**Tracked files change on the branch; stored records keep their text.** Stored records (backlog and active drafts,
specs, notes, metas and task lists, inbound records, and the inboxes) held 1,184 occurrences of the renamed paths and
names across about 240 records in a scan of the store on 2026-12-01. About half are provenance, such as "Routed from:
`USER-INBOX § Work Unit`" in an inbound record, which a rewrite would make false. Telling the rest apart is the same
per-occurrence judgment as prose, at about the size of the whole sweep's. So, like the stored names in § Non-Goals,
stored records keep their text, with three exceptions:

- **This unit's own task list.** Its verification task names `verify-work-unit.md`, which segment 2 renames. The unit's
  own checkout writes its task list (`checkoutRights` in `lib/store/projection/rights.ts`) and is the only one that
  executes it, so it updates that pointer in segment 2. This unit's spec and notes quote the old terms by design.
- **The project inbox's H1**, `# Atomic Inbox` → `# Project Inbox`, written at landing (§ 10).
- **The personal inbox's opening-note pointer** to § INBOX.USER, written at landing for the identity that runs the
  landing step. Another identity's personal records are not fetched into this clone (`fetchRefRemote` in
  `lib/store/ref/fetch.ts` fetches only the current identity's personal refs), so the landing notice asks each other
  identity to update its own pointer and check its personal records with the same patterns (§ 10).

This replaces the draft's commitment that the sweep update renamed references in every stored record it can edit, a
planned unit's task list included, and that each active unit's own session update its verification pointer after
updating. The Owner decided it on 2026-12-02 on the measurement above; the landing inventory gives each owner those
references instead (§ 8).

The two inbox lines change only after the merge, so the renamed strategy heading is on the base when they do. The entry
parser keeps the personal inbox's note verbatim without reading it (`parseEntryList` decodes only entries), so capture
and listing on an older build are unaffected. A reader there briefly sees a pointer to § INBOX.USER while that
checkout's strategy copy still says § USER-INBOX; this was accepted. Open metas need nothing, and the personal inbox's
sections keep their names.

Every other renamed reference in a stored record reaches its owner through the landing inventory, or for another
identity's personal records through the landing notice (§ 8, § 10).

**References in tracked internal-dev files.** A renamed path or name that is meant to resolve today is updated: a link,
an instruction, or a statement of how things are now. A name inside a dated statement of what was true then stays,
since rewriting it would change the fact. For example, ADR-012 records that a personal `user/{identity}/ATOMIC-INBOX.md`
was introduced, which is not today's project inbox. The files covered:

- the ADRs (44 lines in 11 files at `8e7757afc8`);
- the project strategies;
- `QUICK-REFERENCE.md`, `TECHNICAL-OVERVIEW.md`, `PROJECT-PRD.md`, and this repository's `AGENT-BRIEF.PROJECT` and
  `DEV-RULES.PROJECT`.

**ADR-022.** Its § Coordination names this unit by its earlier slug, `doc-naming-convention`, and assigns it
`WORKING-MEMORY → MEMORY.USER`. The sweep corrects the slug as an editorial fix. It adds a dated amendment recording
that `WORKING-MEMORY.md` kept its name, pointing to the new ADR.

**This repository's install manifest.** In `.arc/system/.internal/manifest.json`, the 23 keys naming moved files take
their new paths. `framework-sync.test.ts` holds those keys to the recipe's output paths. If a key were left at its old
path, a later `arc update` would treat a moved, customized file as an addition onto an occupied path
(`findOccupiedPaths` in `lib/manifest/occupied.ts`). Every shipped default whose content the sweep changes, moved or
not, takes the `pristine_hash` its entry's update treatment gives it:

- **A Framework or Configurable entry** takes the hash of its new default as `arc update` renders it for this
  installation (`renderTemplate` in `lib/manifest/apply.ts`), which is what `buildManifestFiles` in
  `lib/classification.ts` hashes. The renderer applies `arc-config.yml`'s overrides, fills a `.template` file's tokens
  and conditions, and returns any other file as packaged. `framework-sync.test.ts` checks the hash for named methods
  such as `route-discovered-work.md`. No test checks a rendered template's hash, and `arc update` matches a
  Configurable entry's hash to recover an installation's baseline (`lib/manifest/baseline.ts`).
- **A Scaffolded entry** keeps its hash. `arc update` skips an existing Scaffolded file (`buildChangePlan` in
  `lib/manifest/plan.ts`) and carries its entry forward (`applyChangePlan`), so a new hash would record a baseline no
  update installs.

Of the rendered templates that hold old terms, `QUICK-REFERENCE` is Configurable; `generate-tasks`,
`process-task-loop`, `session-handoff` and `02_define-project` are Framework; and `PROJECT-PRD` is Scaffolded. No script
writes the hash. It is updated with the edit, as method edits already do, and computed with that renderer.

### 8. Existing installations and sessions across the update

**`arc update`** treats a renamed file as a removal and an addition (`buildChangePlan` in `lib/manifest/plan.ts`). It
keeps a customized Configurable file at its old path for review and installs the default at the new one
(`lib/manifest/apply.ts`). Three renamed files are Configurable: `AGENT-BRIEF.PROJECT`, `classify-work-unit.md` and
`test-first.md` (`CONFIGURABLE_FILES`).

`arc update` keeps every removed Configurable path for review without comparing it to the old default, and drops that
path from the new manifest and pristine store (`applyChangePlan` in `lib/manifest/apply.ts`), so the old default is no
longer at hand. Even an installation that never customized these files keeps the old brief and both old method files.

Another installation, when it updates, makes these changes by hand, and as development state:

- for each renamed method kept for review, it carries only its own content onto the newly installed default: the body
  of its `## <old-name>.override` section, under the new `## <new-name>.override` heading, with its `override-active`
  and `override-mode` frontmatter, and the link definitions that body uses, added after the new file's trailing `---`
  with any label the default already defines renamed; the new default stays as installed;
- for the project brief, which is project content throughout, it carries the old file's content to the new path; the
  brief's template holds no renamed term;
- it then deletes the old paths;
- it updates every reference in its own content to a renamed path or method, in files that move and files that do not:
    - `arc.methods` entries, `related:` lists and links;
    - documents copied from a starter template, such as `template-contributing.md`, which names the contributor
      brief's path;
    - check selectors in its `arc-checks.yml`;
    - the pointer in its personal inbox's opening note.

**Sessions across the update.** `emitCompactionSeed` in `lib/compaction-seed/emitter.ts` records the session's load
set, including brief and workflow paths the sweep renames. On recovery, `auditRecoveryState` in `lib/recover/audit.ts`
calls `auditLoadSet`, which stops with `load-set-drift` when the fresh load set diverges from the seed's and no
transition it explains, such as an archival relocation, accounts for the difference. Checkouts update between
sessions. A session whose seed predates the update starts fresh rather than recovering.

**The landing inventory.** At landing, the owners of stored records receive one inventory of the renamed references
their records hold, carried by the landing notice (§ 10). Each owner updates a current reference (a link, an
instruction, a statement of how things are now) when they next work that record, and leaves dated history as it is.
Executable task-list pointers come first: a task list whose verification task names `verify-work-unit.md` is updated
before that unit's verification, by the unit's own checkout when it is active. That pointer sits in the verification
task's own line, which a delivery plan does not hash (`buildDeliveryTaskInventory` gives it no digest).

Text that is frozen or bound stays as written, even in a record its owner can edit:

- a completed task's Goal, whose change a task-list save refuses (`checkTaskListCompletedGoal` in
  `lib/store/kinds/task-list/integrity-rules.ts`);
- under a bound delivery plan, a parent task's Goal, since the plan hashes Goal text (`extractTaskGoalInventory` in
  `lib/delivery/task-inventory.ts`) and refuses a changed landed member (`landed-member-changed` in
  `lib/delivery/amendment.ts`).

An activated spec changes only as `amend-design` directs (§ Where the change lands in the record):

- its body is revised in place;
- a Non-Goals change appends an `Amended` line, and a success criterion is never edited: a new one is appended;
- a design element that a landed delivery member covers keeps its text, since nothing rechecks its recorded digest
  against the live text and an edit would break the binding silently. A supersession line goes outside the digested
  extent, and the replacing design is written as a new element. A seam with a landed incident takes the same split
  (§ Under a bound delivery plan).

Where a frozen or bound reference is still followed, the owner corrects it forward through `amend-design` rather than
editing the original.

### 9. Segments and order

Three replication segments. Each closes when its enumerated surface is exhausted and batch-verified with its own
feedback passing. Each changes the tests that pin its surface, so no segment waits on another for green checks.

1. **The CLI:**
    - visible text (§ 2.1), including the existing "work item" sense review (§ 1);
    - the CLI group (§ 2.2);
    - the tests that pin them, such as the session probe's `arc wu reconcile` argv.
2. **File and folder names:**
    - the renames in § 2.3;
    - their source literals (§ 2.4) and laid inbox names (§ 3);
    - text that names an inbox file, whether written out or taken from the layout resolver, such as the housekeep
      offer `routes.ts` builds from `resolveArcPath` (§ 3);
    - every method ID, `arc.methods` and `related:` entry, `name:` field, method heading and link that names a moved
      method or workflow, so that checks such as `lint:arc:triggers` (`enumerateMethods` in
      `scripts/audit-method-triggers.ts` takes method IDs from file names) pass at the segment's close;
    - recipe and manifest entries, lint and check configuration, skills and scripts;
    - every reference to a renamed path in tracked shipped and internal-dev files (§ 7);
    - the layout version, the held file's refusal and the rebuild's withheld remedy (§ 6);
    - this unit's own task list's verification pointer (§ 7);
    - the tests that pin them, such as the end-to-end test that opens `USER-INBOX.md`.
3. **Shipped prose in both copies:**
    - the vocabulary substitutions (§ 1);
    - prose about the testing approach left after segment 2's method references (§ 4);
    - the convention codification (§ 5);
    - `DEV-RULES.PROJECT`'s spelled-out rule;
    - the two root `README.md` occurrences;
    - the ADR deliverables (§ 11).

Stored records are not part of any segment, apart from this unit's own task list in segment 2. The two inbox lines and
the landing inventory are one landing step after the merge (§ 7, § 10).

**Enumeration.** The counts in this spec are at `8e7757afc8`, before the four removals land. The task list may be
generated before they land, so it names each segment's surface by its § 10 patterns rather than by a frozen list of
sites. Each segment's first task re-runs those patterns at that segment's head and enumerates its sites from the
result. The removals must have landed by then (§ Cross-cutting Considerations, Dependencies).

Segments 1 and 3 also list, at their heads, the existing uses of "work item" and "design unit(s)" in their surface, for
§ 1's sense review. These are review inputs, not leftover-term failures.

**Install hashes.** Each segment refreshes, in the same change, this repository's install-manifest `pristine_hash` for
every Framework or Configurable entry whose default it changes, moved or not, computing each with the installation's
renderer; a Scaffolded entry keeps its hash (§ 7).

### 10. Verification: the leftover-term check

The check is a one-off script run at verification. It does not ship and is not committed. Its text is kept in this
unit's notes record, so anyone with the repository's state can rerun it. Its output is recorded in the task list's
verification record, which exists whether verification closes with a commit or with `--state-only`
(`verify-work-unit.md` § Verification Record). Its terms, surfaces and allow-list are fixed here, and each segment's
re-enumeration uses the same patterns (§ 9). It scans tracked files; stored records keep their text, and the landing
step lists theirs (below).

**Old terms.**

- **Vocabulary:** `work unit(s)` and `work-unit(s)` in any case, and `WU(s)` as a word. In Markdown, a term matches
  across a soft line break together with the indentation or blockquote marker that follows it, so a term wrapped
  between two lines is found.
- **Paths and names:**
    - `USER-INBOX`, `ATOMIC-INBOX`;
    - `reference/briefs`, and `briefs/` as a path component that names ARC's briefs folder;
    - `work-unit-lifecycle`, `templates/arc/work-unit`, and `work-unit/` as a path component;
    - each renamed workflow and method name (`*-work-unit`, `classify-work-unit`, `clean-work-unit`), with or without
      `.md`;
    - the H1 `# Atomic Inbox`;
    - `test-first` in its method sense;
    - `arc wu`, the command path `wu reconcile`, and `wu` as a whole literal; the kept `wu-reconcile` verb label and
      `current-wu-reconcile` slot do not match.

**The enumerator is checked first.** Run at `8e7757afc8`, it must report each of these known instances before its
result at any later head counts:

- the line-broken "work unit" at lines 117–118 of the package `DEV-RULES.ARC.md`, one of 13 line-broken terms in
  package prose;
- `briefs/` at lines 18, 28, 38 and 62 of the package `maintain-project-docs.md` (`system/workflows/arc/supplemental/`)
  and line 27 of `packages/arc-framework/arc/README.md`;
- the 23 `# Atomic Inbox` lines in `packages/arc-framework/__tests__/integration/`;
- the command path `wu reconcile` at line 153 of `command-input-infrastructure-policies.ts`, one of four such literals
  in `packages/arc-framework/src/`;
- the cohort template path joined from separate components at lines 271–278 of `handlers/decompose.ts`, and the task
  template path joined the same way at lines 123–132 of `__tests__/e2e/init.e2e.test.ts`;
- the bare workflow name "the `decompose-work-unit` **workflow**" at line 98 of
  `adr-024-cohort-decomposition-model.md`, one of 13 such lines in the ADRs and project strategies.

**Surfaces and method.**

- **Source** (`packages/arc-framework/src/`, TypeScript files):
    - string, template and regular-expression literals found through the TypeScript compiler API, import specifiers
      excluded;
    - a template literal is judged on its whole text;
    - literals containing whitespace are checked for every old term;
    - literals without whitespace, and regular expressions, are checked for the path and name terms only;
    - comments are not scanned.
- **Path-building calls** in source and tests: each call to `join` or `resolve`, found through the TypeScript
  compiler API, is checked for the path and name terms as its string-literal arguments joined with `/`. A path built
  from separate components, such as `join("templates", "arc", "work-unit")`, is found this way.
- **Shipped files** in both copies:
    - prose and templates: `packages/arc-framework/arc/`, `packages/arc-framework/templates/`, and their `.arc/`
      mirror;
    - skills under `system/.internal/skills/`;
    - scripts;
    - `init-recipe.json`;
    - the root `README.md`.

  These are scanned as lines for every old term, except a section this repository owns inside a mirrored
  Configurable file, such as the `assess-boundary-fit.override` section, which follows the internal-dev rule below
  (§ Non-Goals).
- **Configuration:** `.markdownlint-cli2.jsonc`, `.arc/system/arc-checks.yml`, `eslint/architecture-imports.ts` and the
  install manifest, scanned for the path and name terms.
- **Tests, tracked internal-dev records and tooling:** `packages/arc-framework/__tests__/`, the tracked records § 7
  lists (the ADRs, project strategies and this repository's filled-in configurable files), and the unshipped tooling
  § Non-Goals names, scanned for the path and name terms only. The suite proves that tests pinning visible text were
  updated. Test titles and comments keep their wording.
- **Excluded:** this unit's own planning records (its spec, notes, task list and meta), which quote the old terms by
  design.
- **Coverage.** A whole-repository search for the old terms, minus the surfaces above and the paths § Non-Goals
  excludes, must come back empty, so no file escapes a class.

**The allow-list.** Each entry names its sense, and the whole list is reviewed with the change.

- Internal identifiers and module paths (§ Non-Goals).
- The stored and machine-read names § Non-Goals lists. These include whitespace-free codes, kinds and schema keys, the
  stored ref paths in `lib/store/registry.ts`, the `scratch/work-unit/` personal-layout key, the `wu-reconcile` verb
  label, the old spellings `SURFACE_NAME` keeps, and the `USER-INBOX.md` Markdown exclusions § 3 keeps.
- Quoted history: in an internal-dev record, a name inside a dated statement of what was true then (§ 7).
- `test-first` where it names the approach or the task-list marker (§ 4).
- Tests that deliberately use an old name, such as a fixture asserting that `USER-INBOX.md` is no longer recognized.
- Dormant code that a later removal deletes and that the sweep leaves unrenamed: the in-repo store and the
  user-surface migration with `shapeForFile` (§ 3), the `ROADMAP` render arms, and the migration removing leftover
  `STATUS.USER.md` files, if still present. The store's live refusal of a personal record
  named `STATUS.USER.md` (`path-admission.ts`) and the projection's exclusion of that derived file stay unchanged.
- `packages/arc-framework/audits/`, whose manifest names old spellings as search patterns.

**The landing step.** After the terminal merge and the integration workflow's post-merge cleanup, this unit's session
runs the landing step from the primary checkout once it is on the merged base. No lifecycle step changes. Its script is
kept in this unit's notes beside the check:

1. `arc sync`, so the store holds what the designated remote holds.
2. Write the project inbox's H1 and this identity's personal-inbox pointer (§ 7), and save. Before going on, read both
   records back from the store (`Store.read` in `lib/store/contract.ts`) and confirm that each holds its new line,
   since `arc save` exits 0 even while an edit stays pending or refused (`projectionSaveResult` in
   `lib/store/projection/save.ts`).
3. Take one store version after step 2's writes. Read the records to scan from the store's own listing at that version,
   not from the checkout's laid files, whose view can leave active records out (`view-selection.ts`). Every listing and
   read passes that version (`Store.list` and `Store.read` in `lib/store/contract.ts`, with `asOf`, as
   `readProjectionInventory` does), so the inventory covers one state. The records are:
    - every owner-written work-item kind in open work, that is, not completed: metas, drafts, specs, notes, task lists,
      companions, Errand descriptions and inbound records;
    - cohort documents;
    - the project inbox and this identity's personal records.

   Apply the path and name patterns to each, and list each match by record, owner and state, executable task-list
   pointers first. Leave out matches that are stored names § Non-Goals keeps, such as `Current Workflow` values. A
   listing the store reports incomplete or unreadable, and a record that cannot be read, is listed as such, not counted
   as clean. Archived records and machine-owned records (Errand records, cut maps, and review, delivery, registry and
   history records) are not scanned: they hold history, or stored names that stay. This list is the landing inventory
   (§ 8).
4. `arc sync` again, and report the push result with the inventory; a failed, blocked or skipped push is reported, not
   passed over (`runStateLeg` in `handlers/sync-state-leg.ts`).

A save reaches this clone's checkouts at once, but another clone only through its own sync, so the inventory covers this
clone after step 1. A record held only in an unsynchronized clone is its owner's to check with the same patterns.
Another identity's personal records are never fetched here, so the landing notice asks each identity to check its own
(§ 7). A rerun repeats each step and changes nothing already done.

The landing notice carries the inventory to the records' owners, with that request to other identities and the
inboxes' new file names, which a withheld file's remedy relies on (§ 6).

### 11. ADR dispositions and deliverables

The work delivers three ADR changes:

- a **new ADR** for the `{TYPE}.{QUALIFIER}` convention, taking the next free number at activation;
- an **amendment to ADR-021**;
- a Tier 1 correction and a Tier 2 amendment to **ADR-022** (§ 7).

Each decision's disposition:

- **The work-item vocabulary and its reach** (terms, CLI group, file and folder names, and the stored names that
  wait): **amendment** to ADR-021, which chose "errand" and deferred the wrapper rename to a clearly superior,
  collision-free term.
- **The `{TYPE}.{QUALIFIER}` convention**, with the inbox renames, the kept `WORKING-MEMORY.md` and explorer sort:
  **new ADR**. Alternatives were weighed, and a later reader will ask why `WORKING-MEMORY.md` sits outside the pattern.
- **ADR-022's earlier slug and its `MEMORY.USER` assignment:** a Tier 1 correction plus a Tier 2 amendment to
  ADR-022, which stays rename-agnostic.
- **The small renames, and keeping `extend`:** **none**. They are tactical naming choices, and no contract changes.
- **No stored-data migration, the landing inventory for stored records' owners, and the hand update for
  installations:** **none**. They apply the pre-release compatibility posture in `DEV-RULES.PROJECT` and meet none
  of the five criteria.
- **Stored and machine-read names wait for the identifier rename, and stored records keep their text:** **none**.
  The choice is temporary, and the ADR-021 amendment states the reach it bounds.
- **The leftover-term check as unshipped evidence, the held file's refusal naming its recovery, Title Case H1s, and
  comments and test titles keeping their wording:** **none**. They are tactical choices.
- **The layout version in the projection settings:** **none**. It is obvious from the code: one more setting the
  existing reprojection compares.
- **One unit, the deferred style entries, and identifiers after the deadline:** **none**. They are planning and
  sequencing decisions that change no system structure.

**The ADR-021 amendment** records "design unit", why it was chosen over the other names, and the reach. The naming
alternatives it carries:

- **"Atomic" as the noun.** It names indivisibility, not the absence of design, so the pair would mis-teach both
  off-diagonal cases: a small change with real tradeoffs is a design unit, and a large determinate sweep is an
  extended errand. The character sense stays in use, and ADR-021's original rejection stands.
- **"Task" as the noun.** It collides at the exact routing fork, where a concern either folds into the task list as a
  new task or routes out. It is also the unmarked word for whatever an agent is asked to do, and it is wired into the
  task interlock, `taskCommit`, `taskCursor` and `process-task-loop`. It survives as the definition's gloss.
- **"Work unit" as the family noun, with a type field.** Widening the term would make a per-occurrence semantic
  migration that no search can separate: about 1,200 shipped and 4,200 source occurrences, nearly all meaning the
  heavier type. Prose is mostly type-specific, so each type needs a strong standalone noun.
- **A register-neutral replacement for "errand".** Each candidate collides or mis-signals: chore is a commit and
  branch type implying maintenance only, while errands land `feat`; change is a change request; patch and fix are
  fix-shaped; increment is a review increment; standalone task clips to "task"; and action item collides with
  `Next Action` and GitHub Actions. The lighter register is deliberate, signalling weight against "design unit".

It also records the reach decisions, each with its reason: reach (a), prose only; a top-level `arc reconcile`; and
migrating stored names now (§ Alternatives & Rationale).

### 12. Boundary decision

**Stays one design unit.** This was decided by the Owner when the draft was settled, and re-confirmed when this spec's
inventory raised the counts.

The forecast change set is about 10,600–12,600 changed lines (5,300–6,300 edited). That is past this project's
10,000-line review mark, so holding it whole needs a recorded reason that one review can hold it:

- **It is one concern, the visible names.** Its parts often touch the same files: the file renames move the prose the
  vocabulary sweep edits. A split would repeat planning, review and landing over those files. Between landings, `main`
  would say "design unit" on one surface and "work unit" on the next.
- **The mechanical renames are shown complete by the leftover-term check and the tests.** They are the paths, file
  names and literals.
- **The judgment substitutions are a bounded read.** They are about 1,800 lines: about 730 CLI lines and about 1,100
  shipped-prose lines per copy, where "work unit" or `WU` becomes "design unit" or "work item". No check can tell a
  wrong choice from a right one, so they are reviewed occurrence by occurrence. The CLI and prose segments review as
  separate chunks.

The decision returns to the Owner if this spec reaches about 1,500 lines of its own text, or the task list about
1,000 lines or more than six phases.

## Alternatives & Rationale

- **Reach (a), prose only.** Rejected. It would leave `arc --help` printing "work unit" beside workflow files named
  `integrate-work-unit.md`.
- **A top-level `arc reconcile`.** Rejected. Beside `arc delivery reconcile` it no longer says what it reconciles.
- **Renaming stored and machine-read names now.** Rejected. Open records would need a rewrite no verb performs, and
  checkouts on older builds would file captures where the renamed parsers cannot list them (§ Non-Goals).
- **`MEMORY.USER` or a bare `MEMORY.md` for working memory.** Rejected:
    - the convention covers paired files, and no `MEMORY.PROJECT` exists;
    - matching `INBOX.USER`, or "working" reading as transient, does not pay for about 550 edited lines;
    - Claude Code names its own memory index `MEMORY.md`.
- **`NOTES.SESSION`, `STATUS.PROJECT`, `STATUS.USER`.** Dropped:
    - session notes now live in each meta's `## Session Context`;
    - the derived views are never stored; they are `arc status --project` and `--user`.
- **`override-mode: augment`.** Dropped. Its only reason went with the retired Extensions (§ 4).
- **Splitting the vocabulary, or the CLI text, into its own unit.** Rejected (§ 12).
- **Folding in the deferred style entries.** Rejected. It would roughly double the sweep, add undecided items, and
  remove the reason one review can hold the change.
- **Re-laying checkouts:**
    - **A manual move at landing.** Replaced by the layout version, which needs no step from each checkout's owner.
    - **A required settings field or a new index format.** Rejected. A new format sends every checkout through the
      rebuild that withholds old files (§ 6). A required field would misstate the type of every index written before
      this change.
    - **Restoring deleted files.** Rejected, since it leaves the old ones live.
    - **Discarding the index.** Rejected, since it loses what the index records.
- **Resolver indirection for the inbox names.** Not needed. The stored ref paths do not change, so each laid name
  changes atomically with its literals.
- **Rewriting stored records, on the branch or at landing.** Rejected by the Owner on 2026-12-02, replacing the draft's
  commitment to update references in every record the sweep can edit (§ 7). Before the merge, a save reaches this
  clone's checkouts at once, so one still on the old build would read pointers to files it does not have. At landing,
  about half of the 1,184 occurrences are provenance a rewrite would falsify, and telling the rest apart is a
  per-occurrence judgment about the size of the whole sweep's, outside the boundary forecast (§ 7).
- **Rewriting only executable task-list pointers at landing.** Rejected. One live task list held one when measured;
  its owner updates it from the inventory, without the write-rights and bound-Goal rules a rewrite would need.
- **Accepting a retired inbox name on write-back.** Rejected. It is a migration reader, which the pre-release posture
  forbids (§ 6).
- **A recovery described only in the landing notice.** Rejected. The refusal would still name a remedy that cannot be
  followed (§ 6).
- **The repository's coupling audit (`npm run audit:coupling`) as the leftover-term check.** Rejected. It classifies a
  whole-repository corpus for a different question, at far greater cost. A literal scan plus a line scan with a
  reviewed allow-list gives the evidence verification needs.
- **Filename-style H1s (`# INBOX.USER`).** Rejected. They depart from standard heading style for no reader gain.

## Cross-cutting Considerations

### Testing

Each segment changes the tests that pin its surface and keeps the suite green at its close. The full suite passing
with behavior unchanged is part of the success signal. The layout version gets its own unit tests:

- an index without `layoutVersion` reprojects;
- an index with the current version does not;
- for each inbox, a reprojection under the new version lays an existing record at its new path and retires the old
  file, and an absent project inbox stays absent;
- the new layout is acknowledged once its arrivals are installed, while an old file with unsaved edits is held and its
  entry stays pending;
- through a command, an edited old file is never overwritten or removed, its refusal names the record's current file
  and the recovery with its condition that the current path hold a regular file of its own, and once the recovery is
  followed, recorded and unrecorded aside copies of the old path included, the next command completes the removal;
- an edit at the old path that the record parser would reject, and one that conflicts with a changed record, each get
  that recovery refusal, and the old file is left byte for byte;
- a live path bound to the wrong record keeps the existing refusal and its binding remedy, not the retired-path
  recovery, both for a directly recognized path such as `WORKING-MEMORY.md` and for a path recognized only under a
  candidate container, such as a backlog work item's `inbound-<slug>.md`, each bound to the inbox record;
- a file bound to a record the current layout lays nowhere in this checkout keeps the existing refusal and its binding
  remedy, both where the projection cannot establish the record's placement, such as a work item while two live work
  items claim this checkout's slug, and where the record's computed path is one the projection excludes;
- a rebuild from no index withholds an edited old inbox file and never removes it, and its remedy tells the reader to
  reapply a record's edit in that record's file, without promising that the withheld path is projected again;
- an old inbox file an older build's rebuild withheld as a record entry reports the retired-path condition and remedy
  under the new build, in the command's report and in `arc status`, not its recorded mark, and is left byte for byte;
  a removal check run from another checkout, against one whose index still holds that mark, gives the same condition
  and remedy and leaves that index unchanged;
- `lint:md:selection`, over a projection holding a pending old personal inbox file at its old path, selects neither
  `USER-INBOX.md` nor `INBOX.USER.md`: `selectProjectedMarkdown` still offers the old file, and the check's declared
  inputs exclude both names (`runProjectedCheck` in `handlers/check/run.ts`);
- fan-out skips an ordinary sibling checkout whose recorded `layoutVersion` differs, while the writer's own checkout
  and a spawned checkout keep their current handling.

A further test covers the CLI group: a paused unit's session envelope still swaps the renamed reconcile command for
resume guidance (§ 2.2).

`framework-sync.test.ts` holds the manifest to the recipe. Platform-sensitive surfaces (paths, file renames) take the
project's phase-close portability runs.

### Migration and rollout

There is no stored-data migration. Rollout:

- **Before the merge:** the branch changes tracked files, and this unit's own task list (§ 7).
- **At landing, after the merge:**
    - the landing step writes the two inbox lines and produces the landing inventory, which the landing notice carries
      to the records' owners (§ 10);
    - each checkout's owner saves before updating, and before running an older build in an updated checkout, then
      settles anything `arc status` lists under `files` or `copies` for an inbox file, or that a command's report
      names for an inbox's aside copy (§ 6).
- **After updating:** each checkout re-lays its inbox records through its ordinary projection (§ 6). Each owner updates
  current references in its stored records when it next works them, executable task-list pointers before that unit's
  verification (§ 8).
- **Other installations:** they follow § 8 by hand. Today only this repository's checkouts are on the store.
  CineXplorer moves onto it by hand, installing ARC fresh and carrying its state across, as the tracked-state removal
  specifies; a move after this landing carries its inbox content to the new names.

### User-facing impact

People see new words, a renamed CLI group and renamed files. Their behavior does not change:

- `arc wu reconcile` is gone, with no alias;
- `arc design-unit reconcile` replaces it with identical options and behavior; its messages read in the new terms;
- people and scripts that open `USER-INBOX.md` or `ATOMIC-INBOX.md` by path must use the new names after updating.

### Dependencies

The sweep lands after four removals. Each is an expected contract with an availability condition: when its change has
landed on `main`.

- **Tracked-state removal:** removes surfaces that read as live once state left the branch, including the
  `arc user open|close` verbs and the one-time import (`arc store migrate --import`). It leaves the in-repo store as
  dormant code for `cutover-in-repo-removal`.
- **Notes removal:** removes the Git-notes layer for personal state, including `commands/user/drift.ts` and part of
  `lib/user-sync/parser.ts`. It keeps the inbox writer and mutation commands.
- **Decompose removal:** removes repository-backed decomposition and keeps store decomposition, its workflow and
  `handlers/decompose-store.ts`.
- **Documentation update:** rewrites the strategies and ADRs that still teach tracked state.

The README and documentation-site work follows this sweep. The projected-inbox posture and the inbox's shared model
stay as they are; only the inbox's surface name changes here.

### Performance

The layout change costs one reprojection per checkout, at its first projecting command after updating. That is the same
inventory and re-lay any settings change already runs (`planProjectionSelection` in
`lib/store/projection/selection-plan.ts` reads the non-completed inventory). While an arrival stays unresolved, such as
one an existing guard defers (§ 6), each projecting command repeats that inventory and refresh until the arrivals are
installed (`reprojectProjectionRoot` in `reprojection.ts`), as for any settings change.

The early address check needs the file's local address before preparation. Where preparation reaches submission, the
check takes the capture submission already takes (`captureProjectionLocal`), and submission starts from that capture
instead of taking its first one again, keeping its existing second capture before admission (`prepareStable` in
`submission.ts`), so such an edit adds one address classification and no capture. Where preparation ends before
submission, in a parser hold, a clash (`prepareWriteBack` in `write-back.ts`) or the new refusal, the edit adds one
capture, which that path takes no capture for today.

Settling whether a path is retired adds one inventory read (`readProjectionInventory`), taken only for a file the
address check does not recognize, so a settled edit and a recognized path take none. Command start reads the inventory
only after write-back (`updateProjection` in `engine-start.ts`), so that read is not shared.

No timing test covers a layout change or a held edit: the existing timing tests cover settled starts, saves, fan-out
and materialization (`store-ref-projection-timing.test.ts`). The runtime notices compare nine-sample medians of start,
fan-out and materialization times against `projectionPerformanceBounds` in `lib/store/projection/timings.ts`, and
report only when a median crosses its bound (`projectionTripwires`). They measure neither a one-time re-lay nor a
regression that stays under its bound. No new benchmark is added.

### Security and privacy

None. No trust boundary, permission or data flow changes.

## Success Criteria

1. `arc --help` and every in-scope command's help and output read "design unit" or "work item" where they read "work
   unit". The exceptions are the stored and machine-read names § Non-Goals keeps. `arc design-unit reconcile` exists,
   and `arc wu` does not.
2. Every file and folder in § 2.3 exists at its new path, in both copies for a mirrored file and in the package for a
   package-only one, and none exists at its old path. `init-recipe.json` and the install manifest name only the new
   paths, and `framework-sync.test.ts` passes.
3. After updating, the first command that runs projection in a checkout with a usable index, nothing else at the new
   paths and no existing projection guard deferring the arrival lays the current identity's existing personal inbox
   record as `INBOX.USER.md` and an existing project inbox record as `INBOX.PROJECT.md`, and retires each old file whose
   old path holds a regular file, unless it is held. An absent project inbox stays absent. An old file with unsaved
   edits, or a record file an older build withheld, is held, never overwritten or removed, and its refusal names the
   recovery; once that is followed, a later command retires it.
4. An index whose `layoutVersion` differs from the build's is never rebuilt from no index on that account.
5. `strategy-file-classification.md` states the `{TYPE}.{QUALIFIER}` rule with its no-qualifier cases and explorer
   sort. The new ADR, the ADR-021 amendment and the ADR-022 correction and amendment are present.
6. The leftover-term check returns nothing outside its allow-list, and its output is recorded in the task list's
   verification record.
7. The full test suite passes with behavior unchanged, and the declared quality gates pass.

## Open Questions

None.

## Amendments

None yet.
