# Draft: Naming Conventions

- **Origin:** [internal]
- **Purpose:** Apply ARC's decided visible terms before the portfolio deadline — "design unit" and "work item" in
  place of "work unit", the `INBOX.{USER,PROJECT}` file names, `agent-briefs/`, `test-sequencing`, and `augment` —
  as one behavior-preserving rename sweep across the CLI, shipped file names and shipped prose, and codify the
  `{TYPE}.{QUALIFIER}` convention the file names follow.

- **Readiness:** formalization-ready — scope, reach, boundary, the rename map, and the CLI group name are settled with
  the Owner (2026-12-01), and every inbound entry is dispositioned (§ Dispositions).
- **Created:** 2026-05-24 · **Re-grounded:** 2026-12-01, against `main` at `c2d3569eb3`, after the flip (#1410).

---

## Problem / Motivation

The Owner counts the decided-but-unapplied product terms as presentation: the most visible terms should read as ARC
means them by the portfolio deadline (end of January 2027). Two sets are decided and not yet applied:

- **The work-item vocabulary** (Owner, 2026-10-06): the family is "work item", its types are "design unit" (renaming
  "work unit") and "errand". "Work unit" still appears on about 190 CLI help and output lines, about 1,000 lines of
  shipped prose, and 13 shipped file names.
- **The paired-file convention** `{TYPE}.{QUALIFIER}`: `DEV-RULES.{ARC,PROJECT}` and `AGENT-BRIEF.{ARC,PROJECT}`
  follow it; the two inboxes (`USER-INBOX.md`, `ATOMIC-INBOX.md`) do not.

Three smaller renames were decided in the buffer and are confirmed here: `reference/briefs/` → `agent-briefs/`, the
`test-first` method → `test-sequencing`, and `override-mode: extend` → `augment`.

The window matters: the README, docs content, and prerelease follow the sweep, so they are written once with the new
names. The sweep lands after the four cutover follow-ons, which delete or rewrite surfaces it would otherwise touch.

## Scope

**In scope** (Owner, 2026-10-30; reaffirmed 2026-11-30): decided visible terms only — CLI verbs, options, help and
output; shipped file and folder names; shipped workflow, method, strategy, template, and brief prose in both copies;
the root `README.md` (two occurrences); the tests that pin that text; the ADR-021 amendment and a new ADR for the
naming convention (§ ADR dispositions).

**Won't Do:**

- **Internal identifiers before the deadline:** code identifiers, module paths (`lib/work-unit/`), JSON keys, store
  kind IDs (`personal/inbox`, `project-inbox/inbox`), and stored ref paths (`<person>/USER-INBOX.md.<person>`,
  `ATOMIC-INBOX.md`) keep their names until after the deadline, when they rename together.
- **Internal-dev prose:** ADR bodies, project strategies, backlog and active records keep their wording; only their
  references to a renamed path or name are updated so they still resolve. ADR file names stay.
- **`docs/`:** stays deliberately stale until its own pre-1.0 rewrite, which is written in the new names.
- **Style conventions:** italics, H1 policy beyond the renamed files, lowercase defined terms, commit-message and
  footer conventions, and the evaluate-only renames (`Owner` → `DRI`, `housekeep` → `housekeeping`, "specification")
  move to `prose-conventions` and `commit-message-conventions` (§ Dispositions). The Owner's 2026-10-30 scope
  deferred them unless trivially swept along.
- **The frontmatter `type` / filename-prefix question:** `idiomatic-alignment`'s draft carries it.
- **New mechanism:** no aliases, migration readers, or shipped guard against the old terms (§ How the renames land).

## The rename map

### 1. The work-item vocabulary

**Terms** (Owner, 2026-10-06, `7ee7c50c`): "work unit" → **"design unit"**; the family is **"work item"**, user-facing
as well as internal; **"errand"** stays and names both the thing and the process ("run it as an errand"). `DU`, like
`WU`, is internal shorthand only: user-facing surfaces spell "design unit" out, codified as a rule in
`DEV-RULES.PROJECT` § Documentation Standards (`ea2ed7fe`).

**Per-occurrence rule** — the sweep's judgment calls, and what review checks:

- "work unit" meaning the heavy type → "design unit"; meaning either type → "work item".
- `WU` on a user-facing surface → "design unit".
- A literal name follows its own rename (`## Design Unit`, `integrate-design-unit`); code identifiers, JSON keys,
  and kind IDs stay (§ Scope).

**Reach** (Owner, 2026-12-01: option (b), beyond prose):

- **CLI help and output:** "work unit" (about 190 lines), "WU" (37), and "work-unit" (143) → "design unit" or
  "work item" by the rule above.
- **CLI group** (Owner, 2026-12-01): `arc wu reconcile [slug]` → `arc design-unit reconcile [slug]`, described as
  "Current design-unit operations". It sits beside `arc cohort` and reads without ARC knowledge; a top-level
  `arc reconcile` was rejected because beside `arc delivery reconcile` it no longer says what it reconciles.
- **CLI option:** `arc review status --work-unit <slug>` → `--design-unit <slug>`.
- **Personal inbox section:** `## Work Unit` and `arc route --section "Work Unit"` → `## Design Unit` and
  `--section "Design Unit"`.
- **Folders:** `reference/templates/arc/work-unit/` → `design-unit/`; `system/workflows/arc/work-unit-lifecycle/` →
  `design-unit-lifecycle/`.
- **Lifecycle workflows (11):** `{activate,archive,deactivate,integrate,park,prepare,promote,reopen,resume,verify}`
  and `planning/init` `-work-unit.md` → `-design-unit.md`.
- **Other shipped files (2):** `methods/classify-work-unit.md` and `supplemental/clean-work-unit.md` →
  `classify-design-unit.md` and `clean-design-unit.md`.
- **Stored `Current Workflow` values** (`prepare-work-unit`, `verify-work-unit`, `integrate-work-unit`, …) follow
  the file names.

Counts are distinct lines at `c2d3569eb3`. The section list is `ENTRY_CONFIGS["personal/inbox"]` in
`lib/store/kinds/entry-configs.ts`, checked by `destinationSection` in `lib/inbox/admission.ts`; the stored workflow
values are compared in `commands/status/schema.ts` and `commands/active/status.ts`. Each file rename applies in both
copies and in `init-recipe.json`. `decompose-work-unit.md` is not renamed: `cutover-decompose-removal` deletes it. The
`arc user open|close <wu-name>` verbs are not renamed: `cutover-tracked-state-removal` removes them.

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

The seed template `templates/user/USER-INBOX.md` renames to `INBOX.USER.md` and keeps its `# User Inbox` H1. The project
inbox has no seed template: `# Atomic Inbox` is the H1 of this repository's stored project inbox and of the store tests'
fixtures, which the sweep rewrites. H1s stay Title Case (`b9bf2f7c`): filename-style capitals would diverge from
standard H1 convention for no reader gain.

**Kept or dropped** (Owner, 2026-12-01; re-grounded per `7b293174` and `9304706a`):

- **`WORKING-MEMORY.md` keeps its name.** No `MEMORY.PROJECT` exists, so the convention, which covers paired files,
  does not reach it, and the remaining reasons (matching `INBOX.USER`, "working" reading as transient) do not pay for
  about 550 edited lines. A bare `MEMORY.md` is rejected outright: Claude Code names its own memory index `MEMORY.md`.
- **`NOTES.SESSION` is dropped:** the flip folded session notes into each meta's `## Session Context`.
- **`STATUS.PROJECT` and `STATUS.USER` are dropped:** derived views are never stored; they are `arc status --project`
  and `--user`. The leftover `ROADMAP.md` and `STATUS.USER.md` code is the follow-ons' removal, not a rename.

### 3. Small renames

- **`reference/briefs/` → `reference/agent-briefs/`** (`85326440`), both copies, the recipe, and the literals in
  `lib/load-set/projection.ts`, `commands/agenda/reads.ts`, `commands/init.ts`, and `lib/classification.ts`.
- **The `test-first` method → `test-sequencing`** (`3d657837`): the method file, its `name:`, and every method
  reference. The task-list marker keyword `test-first` keeps its name, so the sweep enumerates occurrences by sense
  rather than replacing the string. `testing-guidance-apparatus`, which it waited on, has shipped.
- **`override-mode: extend` → `augment`** (`b83bd954`): `MethodFrontmatter["override-mode"]` in
  `lib/frontmatter/method.ts`, its tests, `DEV-RULES.ARC` § Method loading, and this repository's own override files.
  `replace` stays. `customization-arch-realign` keeps the semantics; `composable-workflows` consumes the new value.

## The convention (codification)

Codify in `strategy-file-classification.md`: a file that is one of a scope-paired family is named
`{TYPE}.{QUALIFIER}`, the qualifier drawn from the scope ladder `ARC` ⊃ `PROJECT` ⊃ `USER` ⊃ `SESSION`. A file with
no scoped sibling takes no qualifier (`QUICK-REFERENCE.md`, `WORKING-MEMORY.md`). Members of a family share a TYPE
because they share an update model. `.PROJECT` contrasts with `ARC` in `DEV-RULES.PROJECT` and with `USER` in
`INBOX.PROJECT`; the sibling names the axis. Maintenance mode is never a name component.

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
- **Pre-release posture** (`DEV-RULES.PROJECT` § Engineering Standards): no aliases or readers for old names. This
  repository's own records that carry a renamed value — the personal inbox's `## Work Unit` heading, the project
  inbox's H1, any open meta whose `Current Workflow` names a renamed workflow — are rewritten in place at landing.
- **Segments:** replication-mode, one per surface, each closing when its enumerated surface is exhausted and
  batch-verified: the CLI; file and folder names with their references; shipped prose in both copies; the tests that
  pin text.
- **Old laid files:** no code removes them. If re-laying under the new name leaves `USER-INBOX.md` or
  `ATOMIC-INBOX.md` behind in an existing checkout, it is development state: this repository's checkouts delete it at
  landing, and other ARC checkouts on the same machine take the same in-place record rewrite when they update ARC.
- **Verification:** a leftover-term check over the in-scope surfaces returns no old term outside a short, reviewed
  allow-list (internal identifiers, quoted history, the `test-first` marker). It runs as verification evidence and does
  not ship.

**Success signal:** `arc --help` and every in-scope shipped file read "design unit" or "work item" where they read
"work unit", the inboxes lay as `INBOX.USER.md` and `INBOX.PROJECT.md`, the leftover-term check comes back clean
outside its allow-list, and the full test suite passes with behavior unchanged.

## Boundary decision

**Stays one work unit** (Owner, 2026-12-01). The forecast change set, about 10,000–11,500 changed lines, is at or past
this project's 10,000-line review mark, so holding it whole needs a recorded reason that one review can hold it:

- The change is one concern — the visible names — and its halves often touch the same files. A split would repeat
  planning, review, and landing over those files to move about 1,000 edited lines out of the large review.
- Completeness is shown mechanically (the leftover-term check plus the tests), so review reads the rename map, the
  per-occurrence rule, and the allow-list rather than every line.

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
- **`goal-aware-direction`** names `VECTOR.{PROJECT,USER}` per the convention; its draft records the choice.
- **`prose-conventions` and `commit-message-conventions`**, planned in `doc-conventions` (Owner, 2026-12-01), hold the
  deferred style entries in their inbound lists; `prose-conventions` depends on this unit.
- **ADR-022 § Coordination** names this unit by its pre-rename slug `doc-naming-convention`; the sweep corrects it.

## ADR dispositions

- **The work-item vocabulary and its reach** (terms, CLI group and option, inbox section, file and folder names):
  **amendment** to ADR-021, which deferred the wrapper rename.
- **The `{TYPE}.{QUALIFIER}` convention**, with the inbox renames, the kept `WORKING-MEMORY.md`, and explorer sort:
  **new ADR**, delivered by this unit. Alternatives were weighed (`MEMORY.USER`, a bare `MEMORY.md`, `STATUS.*`), and
  a later reader will ask why `WORKING-MEMORY.md` sits outside the pattern. ADR-022 stays rename-agnostic; its
  § Coordination slug is a Tier 1 correction.
- **The small renames** (`agent-briefs`, `test-sequencing`, `augment`): **none** — tactical naming choices; what each
  name refers to stays as it is.
- **No stored-data migration and the in-place record rewrite:** **none** — they apply `DEV-RULES.PROJECT`'s
  pre-release posture and meet none of the five criteria.
- **The leftover-term check as unshipped evidence, and Title Case H1s:** **none** — tactical choices.
- **One unit, the deferred style entries, and internal identifiers after the deadline:** **none** — planning and
  sequencing decisions that change no system structure.

## Left to the spec

The enumeration only: the `test-first` occurrences by sense, and the exact allow-list for the leftover-term check.

## Scope estimate

About 5,000–5,800 edited lines (roughly 10,000–11,500 changed), most of them tests and shipped prose; counts at
`c2d3569eb3`. `Class` stays `Heavy`: the derivation is settled, but the sweep spans the CLI, both copies, and the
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
| `b83bd954`                                                                                     | fold                         | § 3                                                                                                                                                                                                                                                     |
| `8b0c0658`                                                                                     | fold                         | § How the renames land                                                                                                                                                                                                                                  |
| `eb9aea4a`                                                                                     | fold                         | § Scope, Won't Do                                                                                                                                                                                                                                       |
| `25b8e4e7`                                                                                     | split: fold / dismiss / hold | Explorer sort → § The convention; `VECTOR` naming dismissed, recorded in `goal-aware-direction`'s draft § The surfaces; short-name field → `hold roadmap-tooling` as its inbound entry `1fbdde6f`, shaping its render standard's multi-dependency cells |
| `2ee92958`                                                                                     | dismiss                      | `retire-extension-points` removed the extensions; ADR-038 keeps the `{pre\|post}-{lifecycle-event}` rule                                                                                                                                                |
| `86979dbb`                                                                                     | dismiss                      | As `2ee92958`                                                                                                                                                                                                                                           |
| `653a24cf`                                                                                     | dismiss                      | `arc sync` now fast-forwards a remote-ahead worktree, interactively or under `sync.auto_pull` (`autoPull` in `handlers/sync.ts`)                                                                                                                        |
| `56532d9b`                                                                                     | dismiss                      | As `653a24cf`                                                                                                                                                                                                                                           |
| `c91aa93f`, `e3fb85ac`, `7a936105`, `d0ebe1f4`, `b1830542`, `38089718`, `6550fe72`, `fbbf8b83` | new-stub                     | `commit-message-conventions`, planned in `doc-conventions`, P3, `Light`; held in its inbound list — the footer method, hook, and validator, and commit-type policy                                                                                      |
| `367c9188`, `c9d595ec`, `f20b63ab`, `2bd7d354`, `5ca48309`, `0e05ebda`, `f8dce46d`             | new-stub                     | `prose-conventions`, planned in `doc-conventions`, P2, `Heavy`, depends on this unit; held in its inbound list — style and vocabulary sweeps and evaluations                                                                                            |
