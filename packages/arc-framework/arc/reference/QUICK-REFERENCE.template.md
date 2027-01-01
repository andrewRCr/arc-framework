# Quick Reference - {{PROJECT_NAME}}

Command patterns and environment context for {{PROJECT_NAME}}.

## Environment & Path Context

**Repository Root**: Current checkout root (the directory containing `.arc/`).
**All commands in this document assume you are at repository root.**

**On-demand sections**: `Command Patterns`, `ARC CLI Commands`, `Platform Commands` — load on demand when workflow
steps reference them.

### Critical Path Reference

| Resource         | Location from Repo Root | Why It Matters       |
| ---------------- | ----------------------- | -------------------- |
| \[Resource name] | `[path]`                | \[brief explanation] |
| \[Resource name] | `[path]`                | \[brief explanation] |

### Runtime Environment

[Runtime description]

**Quality Tools**:

- _[Primary linter/formatter]_: `[command]`
- _[Type checker (if applicable)]_: `[command]`
- _[Test runner]_: `[command]`

---

## Command Patterns

All commands from **repository root**.

<!-- Document the commands your agents will run most often. Group by concern -->
<!-- (code linting, markdown linting, testing, type checking, building). -->
<!-- Include both "check" and "fix" variants where applicable. -->

### Code Linting

```bash
# Check all files
[lint_command_all]

# Check specific file
[lint_command_single]

# Auto-fix
[lint_fix_command]
```

### Markdown Linting

<!-- ARC documentation benefits from markdown linting. Fill in your tool's commands below. -->
<!-- Example using markdownlint-cli2 (zero-install via npx): -->
<!-- npx --yes markdownlint-cli2 "**/*.md" -->
<!-- npx --yes markdownlint-cli2 --no-globs "path/to/file.md" -->
<!-- npx --yes markdownlint-cli2 --fix --no-globs "path/to/file.md" -->

```bash
# Check all documentation
[md_lint_command_all]

# Check specific file
[md_lint_command_single]

# Auto-fix specific file
[md_lint_fix_command]
```

### Type Checking

<!-- Omit this section if your project doesn't use static type checking -->

```bash
# Full project
[type_check_command_all]

# Specific file or directory
[type_check_command_targeted]
```

### Testing

```bash
# Run all tests
[test_command_all]

# Run specific test file
[test_command_single]

# With coverage
[test_command_coverage]
```

<!-- If tests require services (database, containers), note that here -->

---

## ARC CLI Commands

### Command Prerequisites and Remote Access

ARC requires Node.js 24 or newer and Git 2.53 or newer.

`arc status --session-init --json` is passive for code-repository evidence: it reads one live advertised-head
generation and inspects only objects already present locally. It does not fetch code objects, update or create code
refs, prune, or run maintenance. This holds in linked worktrees, where ref and object writes would target the shared
Git common directory. Missing advertised objects return `pending-fetch`; unreachable transport returns
`unreachable`; disabled or absent transport returns `not-applicable`. Shallow history or missing partial-clone
trees/blobs cannot produce an exact graph or content result and do not trigger lazy fetching.

Use an explicit operation when acquisition is intended:

```bash
# Expand live in-flight candidates; may fetch missing advertised candidate objects
arc active in-flight --json

# Fast-forward the local base ref from advertised remote state
arc base sync --json
```

Materialization, pull, and sync verbs likewise own their documented Git writes. The store's refs are a separate channel
with its own operational ref behavior, and they never count as passive code-head evidence.

### Schema Discovery

Use `arc schema list` to find registered contracts and `arc schema get <id>` to retrieve one. Read a result's
`editorDocument` field to locate its editor document.

Run `arc schema install` to refresh checkout editor documents after a CLI upgrade or in a checkout provisioned before
the command existed.

### Artifact Viewing

`arc view [kind]` renders an artifact. With no kind, it checks **tasks → spec → draft → meta**. The `design` kind
follows the meta's `Design` list: the first entry with a Purpose field, or the first readable entry when none has one.
`--path` prints the selected file's absolute path; `--editor` or `-e` opens that same real file in the configured editor.

`--for <slug|uid>` resolves the design unit by its current or a former slug, or by its UID, in the store. With a slug,
the command renders the projected file in this checkout when present, including local edits. `--path` and `--editor`
require that file. If the projection is absent, omit `--path` and `--editor` to render the stored content. With a UID,
it always renders the stored content, and `--path` and `--editor` refuse. `session-notes` reads the design unit's
session context from its meta. `inbox --project` selects the shared project inbox.

Use a non-empty `ARC_EDITOR` to supply an editor command, including arguments and shell expansion. Otherwise ARC
delegates to `git var GIT_EDITOR`: `GIT_EDITOR`, `core.editor`, `VISUAL`, `EDITOR`, then Git's compile-time default,
usually `vi`.

Editor mode inherits terminal streams and requires allowed interaction. `--no-input`, CI, piped stdin, or piped
stdout refuse with a nonzero diagnostic. `--editor` also conflicts with `--path` and `--current`. Missing artifacts,
failed editor selection or launch, and unsuccessful exits report failures; set `ARC_EDITOR` to repair the command
and retry.

ARC waits for the configured command to exit and preserves its wait flags. A successful exit confirms handoff;
buffer opening and saving depend on the editor. For a GUI command that waits for the file to close:

```bash
ARC_EDITOR="code --wait" arc view -e
```

### Setup and Configuration

```bash
# Initialize ARC in a new project
arc init

# Join an existing ARC project (personal workspace: role, identity, skills)
arc join

# Change structural project settings (pm.mode, team.mode, project name)
arc init --reconfigure

# Change personal workspace settings (role, tools)
arc join --reconfigure

# Preview reconfigure changes without applying
arc init --reconfigure --dry-run

# Update framework files to the latest version
arc update
```

### Lifecycle Verbs

The complete design-unit lifecycle command set — the full verb index. The `design-unit-lifecycle/` workflow files
cover only the judgment-bearing subset, so a verb with no workflow file (`demote`, `rename`, `teardown`, `stub`) is
by design, not a missing ceremony.

```bash
# Resolve one design unit's lifecycle state — (phase, location), derived enum, predicates, dep-edges
arc status <slug|uid> [--json]

# Create a backlog stub at a committed tier — no ceremony (judgment-light; required fields per strategy-work-organization.md § Stub required fields)
# Planned requires --class <Light|Heavy|Novel>. Use provisional when Class is unresolved.
# --cohort accepts <cohort> or <cohort>/<subcohort> and requires the planned tier.
arc stub <name> --commitment <provisional|planned> --priority <P#> [--class <Class>] \
  [--origin <ref>] [--design <ref>] [--cohort <cohort-path>]

# Start an existing design unit in Planning; --new explicitly creates an absent name.
# Spawns a worktree; --here uses the current checkout (init-design-unit.md).
arc start [name] [--new] [--here] [--from <pointer-or-blurb>]

# Rename a design unit or cohort by slug or UID, with a design unit's branch, remote, marker, and worktree identities — no ceremony
# --cohort selects only a cohort, as when a design unit shares its slug or UID.
arc rename [--cohort] <slug|uid> <new-slug>

# Close a cohort, or remove an empty one, by slug or UID — no ceremony
arc cohort close <cohort> --yes
arc cohort remove <cohort> --yes

# Set Class at any lifecycle placement; the slug defaults to the checkout's design unit
arc set-class <Light|Heavy|Novel> [slug]

# Promote a provisional stub to planned, requires a resolved Class (promote-design-unit.md)
arc promote <slug>
# Demote a planned stub back to provisional — no ceremony (see promote-design-unit.md § Inverse)
arc demote <slug>

# Set the current design unit's planning-stage pointer; --advance also resets Next Action for the new stage.
arc set-stage <draft-design|create-spec|generate-tasks> [--advance]
# Advance the current design unit's Design pointer at a planning event.
arc repoint-design <draft-created|spec-finalized>
# Persist Class at a planning ceremony; generate-tasks also writes Task List and Next Action.
arc finalize <create-spec|amend-design|generate-tasks> --class <Light|Heavy|Novel>

# Save pending edits in every projected root — work-item records and your personal records
arc save
# For tracked changes, close tasks after committing and capture the increment's commits (process-task-loop.md)
# With no tracked changes, close approved tasks directly.
arc task close [ids...] [--commit <sha>]
# Close tasks without capturing commits
arc task close [ids...] --state-only
# Defer a task and cascade its parent marker
arc task defer <id>
# Remove a wrong capture; a commit no task holds then joins the exclusions until a close captures it
arc task uncapture <ids...> --commit <sha>
# Write the handoff's session context and state from a JSON request (session-handoff.md)
arc handoff write <file|->

# Activate a planning design unit: Planning → Active (activate-design-unit.md)
arc activate [slug] --type <type> --action <next action>
# Deactivate a premature activation: Active → Planning (deactivate-design-unit.md)
arc deactivate [slug]

# Pause a started design unit in place, with its reason and what it waits on (park-design-unit.md)
arc pause [slug] --reason <text> [--waits-on <slug> | --waits-on-note <text>] [--resume-notes <text>] [--open]
# Resume a paused design unit (resume-design-unit.md)
arc resume [slug]
# Hand a design unit to another owner once its work is shared
arc handover [slug] --to <identity>
# Pick up an owned in-flight design unit with no local holding checkout, including one released on this machine.
# --here uses the current checkout (resume-design-unit.md).
arc materialize <slug> [--here]
# Release the current checkout without a slug, or the named unit's holding checkout with a slug.
# Release removes a spawned worktree or clears the marker in an anchored checkout.
arc locus release [slug]

# Attest a verified Candidate without changing lifecycle State; only with a private delivery plan (verify-design-unit.md)
# --new-root roots a new lineage over the current fully verified subject, superseding a blocked Candidate
arc attest <name> --json [--new-root]

# Schedule publication: Active → Integrating, not the merge (verify-design-unit.md; prepare-design-unit.md with a
# private delivery plan)
# --action overrides the boundary read the verb makes on its own
arc publish [slug] [--action <next action>] [--json]
# Integration procedures — checkpoint composes the readiness verdict, merge executes it (integrate-design-unit.md)
arc integrate checkpoint <name> [--json]
arc integrate merge <name> --checkpoint <handle> [--json]
# Withdraw from review: Integrating → Active (reopen-design-unit.md)
arc reopen [slug] [--keep-pr]

# Split one design unit into a cohort of members per a cut-map, or extract from it (decompose-design-unit.md)
arc decompose <origin> --preflight
arc decompose <origin> --execute <cut-map>
arc decompose <origin> --extract <cut-map>
# Generate a revision starter
arc decompose <origin> --revise
# Preview finishing, revising, or discarding the stored cut; --apply takes the approved preview's authority
arc decompose <origin> --finish [--apply <authority>]
arc decompose <origin> --revise <cut-map> [--apply <authority>]
arc decompose <origin> --discard [--apply <authority>]

# Abandon a pre-merge design unit — artifacts, branch, worktree; prints the impact plan (deactivate-design-unit.md § Case A-delete)
arc abandon <slug> --yes

# Archive a shipped design unit's records to their dated completed/ placement (archive-design-unit.md)
# --yes archives one whose record shows no merge
arc archive [slug|uid] [--pr-url <url>] [--completed <date>] [--yes]
# Post-merge cleanup — reap branch, remove worktree, prune refs — no ceremony (invoked from integrate-design-unit.md Step 11)
arc teardown <name> [--husk <absolute-path>]

# Safely fast-forward the configured local base from any worktree
arc base sync [--json]

# Inboxes — list a personal, project, or work-item inbox; move a listed entry, print a section's entry template,
# or insert one from stdin, which always gets a new ID. --home-version names the copy at the destination that a late
# edit replaces.
# <options> on a move or an insertion label the entry (--kind, --area, --waits-on, --shapes), put a sentence before its
# text (--opening), and record today as the day a person decided it (--decided)
# --file moves several entries in one write, in the order given, and adds none. It takes JSON: schemaVersion 1, and
# entries with id, from, expectedVersion, to, and section, homeVersion, kind, area, waitsOn, shapes, opening or decided
arc inbox <personal|project|slug> [--json]
# The project inbox comes as a view for choosing work: counts by area and kind, what needs a decision, what is due for
# review, then what is ready, waits or needs a look, by area, and what is set apart with why. --area and --kind narrow
# all of it
arc inbox project [--area <name>] [--kind <kind>] [--json]
arc inbox personal --target <slug> [--json]
# Read what a triage of your personal inbox plans from — its undecided entries with their past removals, those set apart
# with why, your queue, and the design units that entries name
arc inbox personal --triage [--json]
# Read what a review of the project inbox asks about — the entries due for an answer with their past removals, in the
# order to take them, and past half of the list's size cap those not due yet. It also reports the last 30 days' arrivals
# and departures, your entries that others declined, what waits on unstarted design units, and what is set apart with why
arc inbox project --review [--json]
arc route <id> --from <list> --expected-version <version> --to <destination> [--section <name>] \
  [--home-version <version>] [<options>]
arc route --file <file|->
arc route --to <destination> [--section <name>] --template
arc route --to <destination> [--section <name>] [<options>]

# Change entries where they are, each only at the version you read — a label, an opening or a decision from the same
# <options>, a field to drop, or a new text for everything below the fields. --file takes several entries as JSON:
# schemaVersion 1, and entries with id, in, expectedVersion, and kind, area, waitsOn, shapes, opening, decided, clear or
# text
arc entry edit <id> --in <list> --expected-version <version> [<options>] [--clear <field>]... [--text <file|->] [--json]
arc entry edit --file <file|-> [--json]
# Put several entries, given as Markdown, in one entry's place; its ID stays on the part that carries it, or on the first
arc entry split <id> --in <list> --expected-version <version> --file <file|-> [--json]
# Remove an entry and record why: declined, folded, duplicate or done, with a reason of one line and at most 300
# characters. --kept names the entry that stays, for a duplicate or for one folded into another entry. --file takes
# several entries of one list as JSON: schemaVersion 1, and entries with id, from, expectedVersion, as, reason, and kept
# and keptVersion where they apply
arc entry remove <id> --from <list> --expected-version <version> --as <kind> --reason <text> [--kept <list>:<id> --kept-version <version>] [--json]
arc entry remove --file <file|-> [--json]

# Past removals — find why entries were removed, by ID or since a date, in the project inbox, the direction documents,
# design-unit lists, and your personal inbox
arc entry removals <id>... [--json]
arc entry removals --since <YYYY-MM-DD> [--json]

# The order of work — the project's, or your own with --personal. See the outcomes and entries, the reason for each
# entry's place, where the units they name stand, what is wrong, and the ID and version that a change takes. The
# project view opens with the project's order.
arc status --project [--json]
arc direction [--personal] [--json]
# `arc direction --json` also gives each outcome's reason, which the text form leaves out, and says whether a person
# should confirm the order again.
# Say what a name on a Work line is or was, and the edit that repairs it in the order when the records give exactly one
# answer
arc direction check <name> [--personal] [--json]
# A landing removes each entry that names the shipped unit once every design unit named on the entry has shipped.
# Tidy removes each entry whose named design units have all shipped, in the project's order and in your own.
arc direction tidy [--json]
# Record today as the day that a person stood behind the order, at the version of the document that they were shown
arc direction confirm --expected-version <version> [--personal] [--json]
# Show what changed, when and by whom, in the whole order or in one item, also one that has left
arc direction history [<id>] [--personal] [--json]
# Add an entry or an outcome from stdin, or print the shape of both. <direction> is project-direction or
# personal-direction, here and below. With no place, an entry goes to the end of the last list, which is also --under
# none, and an outcome after the last one
arc route --to <direction> [--before <id> | --after <id> | --under <outcome>]
arc route --to <direction> --template
# Change an item's fields or its text, or move it. In a --file request the changes are work, why, by, doneWhen, clear,
# text, and one of before, after and under
arc entry edit <id> --in <direction> --expected-version <version> [--work <names>] [--why <text>] [--by <date>] \
  [--done-when <text>] [--clear <field>]... [--text <file|->] [--before <id> | --after <id> | --under <outcome>] [--json]
# Remove an item as arc entry remove does elsewhere. The entries of an outcome go to the end of the last list
arc entry remove <id> --from <direction> --expected-version <version> --as <kind> --reason <text> [--json]

# Errand lifecycle — no meta; `open` exactly resumes an existing eligible identity
# Compile the launch for an inbox entry at the version shown in its picker
arc agenda session-init --errand personal:<id> --expected-version <version> --json

# Compile project inbox selection
arc agenda session-init --errand --project-inbox --json

arc errand next [--json]
# A start by name uses the entry's current version. Use --expected-version to require a version you saw.
# For a versioned queue offer, pass its key and version from errand next or errand close along with --from-offer.
arc errand open <slug> [--intent <text>] [--from-inbox <personal|project>:<id>] \
  [--expected-version <version>] [--from-offer] [--isolate] [--json]
# Link uses the current entry version unless you require a version you saw.
arc errand link <slug> --from-inbox <personal|project>:<id> [--expected-version <version>] [--json]
arc errand queue [--json]
# `queue set` replaces your whole queue: {"schemaVersion":1,"expectedVersion":<the listing's version>,"members":[...]}.
# A member is {"inbox":"personal|project","id":"<id>"}, and one that joins adds its entry's version as "expectedVersion".
# "settles":["<id>",...] names every conflict that the listing shows. The set refuses while one is left out.
arc errand queue set <file|->
arc errand materialize <slug> [--claim-id <claim-id> --expected-head <oid>] [--json]
arc errand leave <slug> --state <paused|awaiting-merge> [--confirm-foreign-generation <generation>] [--json]
arc errand close <slug> [--confirm-foreign-generation <generation>] [--json]
arc errand abandon <slug> [--confirm-foreign-generation <generation>] [--json]
arc errand promote <slug> [--name <name>] [--type <type>] --floor <derivation|scale> \
  [--confirm-foreign-generation <generation>] [--json]
```

### Session State Portability

```bash
# Save pending edits, your personal records among them
arc save

# Pull state from the state remote, publish this clone's state, then push the branch
arc sync

# Show or set this clone's answer about publishing your own records; keep holds them in this clone
arc store personal [publish|keep] [--to <address>]

# Inspect or set the state remote's roles; --own-state picks this remote for the clone's project state
arc store remote [remote] [role] [--own-state]

# Move state to another remote or a changed backing URL; --personal publish confirms the copy where no one can be asked
arc store migrate --to <remote-or-url> [--personal publish] [--trial]
arc store remote backing push [--personal publish]

# Inspect a conflict. --discard keeps the current state and removes the retained alternative at <uid> <kind> <id>.
arc store conflict <uid> <kind> <id> [--discard]
```

Your personal records, `scratch/` included, are stored under your identity beside the project's state: `arc save`
persists edits. An interactive `arc sync` asks before it first publishes them to the state remote's address, then
publishes them with the project's state. Until you answer, it publishes the project's state and names what it left out.

### Release Wrappers

```bash
# Wrapped `git commit` — validates interlock state and branch protection, refuses
# destructive flags, preflights deterministic messages, writes one audit entry
# Choose a quoted delimiter absent as a complete message line
arc release commit -F - <<'ARC_COMMIT_MESSAGE_9F3D'
feat(scope): sufficiently descriptive subject

- Explain the change and its impact.

Context: standalone (maintenance)
ARC_COMMIT_MESSAGE_9F3D

# Validate a message file independently
arc check commit-msg path/to/message.txt
# Or validate stdin with a machine envelope
arc check commit-msg - --json

# Wrapped `git push` (worktree leg) — validates pushability matrix and interlock,
# refuses destructive flags (--force, --force-with-lease, --mirror, +refspec, --delete)
arc release push

# Record per-developer opt-in (writes `arc.releaseOptedIn: true` to local git config)
arc release opt-in

# Record per-developer opt-out (writes `arc.releaseOptedIn: false` to local git config —
# captures explicit decline, idempotent on already-`false`)
arc release opt-out

# Show resolved opt-in flag and interlock states with provenance
arc release status

# Same as above as a structured envelope (`schemaVersion: 2`)
arc release status --json
```

See [`commit-format`](../system/methods/commit-format.md) for multiline transport, direct-file matcher fallback,
message structure, and wrapper retry behavior.

Refusal exit codes 10–17 cover `ambiguous-active-wu`, `interlock-not-authorized`, `destructive-flag`,
`branch-protection-violation`, `pushability-precheck-failed`, `arg-grammar-fallthrough`, and
`commit-message-preflight-failed`, and `close-precheck-failed`; audit entries land at
`.arc/user/{identity}/.internal/.audit-log.jsonl`. See [DEV-RULES.ARC](../system/rules/DEV-RULES.ARC.md) § Commit
Discipline for the trust model and opt-in semantics.

### Standalone Work History

```bash
# Browse standalone commits made outside design units
arc log standalone

# Filter by category (maintenance | planning | documentation | refactor)
arc log standalone --category maintenance
```

---

## Platform Commands

ARC workflows use GitHub CLI (`gh`) examples by default. For GitLab, Bitbucket,
Azure DevOps, or another platform, replace these commands with your team's CLI
equivalents.

| Operation    | Command                                      |
| ------------ | -------------------------------------------- |
| Create PR/MR | `gh pr create --base {base} --head {branch}` |
| List PRs/MRs | `gh pr list --head {branch} --base {base}`   |
| View PR/MR   | `gh pr view --json number,url,state`         |
| Merge PR/MR  | `gh pr merge {pr-number} --merge`            |
| Create issue | `gh issue create`                            |
