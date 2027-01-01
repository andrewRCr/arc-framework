# Quick Reference - ARC Framework

Command patterns and environment context for the ARC framework.

## Environment & Path Context

**Repository Root**: Current checkout root (the directory containing `.arc/`).
**All commands in this document assume you are at repository root.**

**On-demand sections**: `Command Patterns`, `ARC CLI Commands`, `Platform Commands`, `npm Publishing` — load on
demand when workflow steps reference them.

### Critical Path Reference

| Resource           | Location from Repo Root   | Why It Matters                        |
| ------------------ | ------------------------- | ------------------------------------- |
| Template documents | `.arc/reference/`         | Template/example content for adopters |
| Active work        | `.arc/active/`            | Current feature work                  |
| CLI package        | `packages/arc-framework/` | `@arc-framework/cli` npm package      |
| Quality gates      | `arc check`               | Declared checks at their deadlines    |

**Working Directory Note**: Hybrid project — `.arc/` docs + `packages/arc-framework/` CLI. All
commands run from repository root; npm workspaces delegates to the package automatically.

### Runtime Environment

**No Runtime Containers**: No backend, frontend, database, or services. The CLI package builds
locally via tsup.

**Quality Tools**: `markdownlint-cli2`, TypeScript, Vitest, tsup, Git. Commands live in
§ Command Patterns below; the check declaration assigns their gate deadlines.

---

## Command Patterns

All commands from **repository root**.

### Markdown Linting

```bash
# Install local tooling once (preferred)
npm install

# Lint all documentation (preferred: pinned local version)
npm run -s lint:md

# Lint one file, including an explicitly named projected record
npm run -s lint:md:file -- "path/to/file.md"

# Auto-fix specific file
npm run -s lint:md:fix:file -- "path/to/file.md"

# Certify the exact staged candidate (normally run by pre-commit)
npm run -s lint:md:staged

# Check under-wrapping in the worktree (feedback only)
npm run -s lint:md:underwrap -- --worktree "path/to/file.md"

# Check under-wrapping in a projected record
npm run -s lint:md:underwrap -- ".arc/active/current/spec-example.md"

# Lint specific directory
npx --yes markdownlint-cli2 ".arc/reference/**/*.md"
```

**Important:**

- If local dependencies are unavailable, use fallback: `npx --yes markdownlint-cli2 ...`
- `markdownlint-cli2 --fix` does not fix MD060 (table alignment). Use the repository's explicit table formatter:

```bash
# Fix table formatting without rewriting surrounding prose
npm run format:tables -- "path/to/file.md"
```

### Prettier (Markdown Formatting)

Use `prettier` for bulk line-length wrapping (MD013). It's markdown-aware — won't break inside links, emphasis, or
code spans. Do not use it for MD060 table alignment; use `npm run format:tables -- <file>` so only validated table
ranges change.

```bash
# Format a file (prose wrap at 120 chars, matching markdownlint config)
npx --yes prettier --prose-wrap always --print-width 120 --parser markdown "path/to/file.md"

# Preview without writing (pipe to temp file, diff, then copy if good)
npx --yes prettier --prose-wrap always --print-width 120 --parser markdown "file.md" > /tmp/fmt.md
```

**When to use prettier vs. manual wrapping:**

- **Prettier**: Bulk formatting — new files, agent-generated content, 10+ line-length
  violations. Handles wrapping and indentation in one pass.
- **Manual**: Surgical fixes — 1-5 violations where you can wrap at a natural break
  point without reformatting surrounding prose.

**Gotchas:**

- Adjacent bold metadata lines (e.g., `**Date:**` / `**Purpose:**` on consecutive
  lines) get merged into one paragraph. Add `\` line breaks or blank lines between
  them, or fix manually after running prettier.
- Converts `*emphasis*` to `_emphasis_` (stylistic, not a lint issue).
- Re-indents code blocks inside list items to 4-space indent (correct per MD007 config,
  but may change existing formatting).

### Code Linting

```bash
# Lint TypeScript source (recommended-type-checked rules)
npm run lint:ts

# Focused root targets: repository-relative files, directories, or quoted globs
npm run -s lint:ts:file -- packages/arc-framework/src/lib/dev-check.ts
npm run -s lint:ts:file -- 'packages/arc-framework/src/lib/*.ts'

# Optional adapter delimiter: following ESLint options and values stay native
npm run -s lint:ts:file -- packages/arc-framework/src/lib/dev-check.ts -- --fix

# Lint shell scripts (githooks and system scripts)
npm run lint:sh
```

Root TypeScript targets precede the optional adapter `--`. ESLint runs in package cwd so suppression keys remain
package-relative; option values and explicitly forwarded positional patterns after that delimiter use the same
native base. Package-local `lint:ts:file` also retains package-relative paths. Markdown lint/fix helpers accept
literal repository-relative filenames.

### Type Checking

```bash
# Source files (strict mode, no emit)
npm run typecheck

# Test files (strict mode, includes __tests__)
npm run typecheck:test
```

### Testing

```bash
# Run the routine local lane (unit + unit-mocks + integration)
npm test

# Run every Vitest project, including E2E
npm run test:full

# Run unit tests only
npm run test:unit

# Exact repository-relative file, with a native name filter through one npm separator
npm run -s test:file -- packages/arc-framework/__tests__/unit/dev-check.test.ts -t "returns skip when src/ is absent"

# Exact directory selection; each named operand must contribute an eligible specification
npm run -s test:file -- packages/arc-framework/__tests__/integration

# Explicit native execution options override configured defaults
npm run -s test:file -- packages/arc-framework/__tests__/unit/dev-check.test.ts --project unit --maxWorkers 1

# Broad tiers retain native package-relative filename filters
npm run -s test:unit -- __tests__/unit/dev-check.test.ts

# Run tests in watch mode (during development)
npm run -w packages/arc-framework test:watch
```

`test:file` accepts existing files or directories under the configured unit, integration, and E2E test trees.
It selects exact files or directory descendants; every operand must contribute before optional native pre-parsing.
Project filters can restrict that selection. Name filters, pool, isolation, file parallelism, and worker settings
retain native precedence and literal option values; unit-mocks keeps configured isolation unless explicitly
overridden. Invalid/excluded/empty targets, unknown or malformed flags, extra separators, config/root overrides,
and watch/browser/UI or alternate discovery modes receive actionable diagnostics. Zero completed cases is
non-passing even when native empty-run or ignored-error options are supplied.

Supported run-mode scripts, including retained cost measurements, discover first and retain one controller through
closing. Unit-only selections request no heavy admission or build. Integration/E2E selections acquire CPU admission,
then checkout artifact ownership, and prepare qualified CLI and metafile output before setup. Artifact ownership lasts
through test execution and cleanup; logged closing errors and final worker errors fail the run. Native watch remains
the separate package convenience shown above.

### Building

```bash
# Build CLI package (ESM output with shebang and declarations) — the build-verification gate
npm run build

# Fast build: CLI entry, metafile, and qualified input evidence, without declarations
npm run build:fast
```

Explicit `build` and `build:fast` always generate the requested output. Test preparation reuses unchanged qualified
CLI and metafile output, including output from a full build; fast preparation supplies no declaration proof. Supported
builders wait behind an owning controller in the same checkout and remain interruptible. Other worktrees have
independent artifact ownership. CI and `ARC_TEST_ALLOW_CONCURRENCY=1` bypass CPU admission only.

CI downloads the evidence with `dist`, then runs consumer-local preparation with generation enabled before tests
set `ARC_E2E_SKIP_BUILD=1`. Skip-build revalidates matching inputs, installation/tools, Node/platform/architecture,
and required files under artifact ownership; it never generates. Repair unavailable installation evidence with
`npm ci`, then run preparation or `npm run build:fast` before retrying. Direct native Vitest setup may prepare only
when controller evidence is absent; that convenience owns generation alone and does not pin an unmanaged run.

---

## ARC CLI Commands

> **Self-hosting invocation:** This repo develops the `arc` CLI itself — don't rely on a global
> `arc` install in this working tree. A global install would resolve to the published version,
> not local source, so changes you make here wouldn't run. Use `npx arc <command>` for every ARC
> CLI command in the sections below; npm workspaces symlinks the local package binary into
> `node_modules/.bin/arc` automatically, and `npx` picks it up. Requires a current build (the
> binary points at `packages/arc-framework/dist/cli.js`); the guard rebuilds a stale one and runs
> the command again, refusing only when that rebuild fails, and `npm run build:fast` regenerates
> qualified runtime output. This guidance applies only to the self-hosting repo; adopter projects
> install the published CLI globally and use `arc` directly.

### Command Prerequisites and Remote Access

ARC requires Node.js 24 or newer and Git 2.53 or newer.

`npx arc status --session-init --json` is passive for code-repository evidence: it reads one live advertised-head
generation and inspects only objects already present locally. It does not fetch code objects, update or create code
refs, prune, or run maintenance. This holds in linked worktrees, where ref and object writes would target the shared
Git common directory. Missing advertised objects return `pending-fetch`; unreachable transport returns
`unreachable`; disabled or absent transport returns `not-applicable`. Shallow history or missing partial-clone
trees/blobs cannot produce an exact graph or content result and do not trigger lazy fetching.

Use an explicit operation when acquisition is intended:

```bash
# Expand live in-flight candidates; may fetch missing advertised candidate objects
npx arc active in-flight --json

# Fast-forward the local base ref from advertised remote state
npx arc base sync --json
```

Materialization, pull, and sync verbs likewise own their documented Git writes. The store's refs are a separate channel
with its own operational ref behavior, and they never count as passive code-head evidence.

### Schema Discovery

Use `arc schema list` to find registered contracts and `arc schema get <id>` to retrieve one. Read a result's
`editorDocument` field to locate its editor document.

Run `arc schema install` to refresh checkout editor documents after a CLI upgrade or in a checkout provisioned before
the command existed.

### Artifact Viewing

`npx arc view [kind]` renders an artifact. With no kind, it checks **tasks → spec → draft → meta**. The `design` kind
follows the meta's `Design` list: the first entry with a Purpose field, or the first readable entry when none has one.
`--path` prints the selected file's absolute path; `--editor` or `-e` opens that same real file in the configured editor.

`--for <slug|uid>` resolves the work unit by its current or a former slug, or by its UID, in the store. With a slug, the
command renders the projected file in this checkout when present, including local edits. `--path` and `--editor` require
that file. If the projection is absent, omit `--path` and `--editor` to render the stored content. With a UID, it always
renders the stored content, and `--path` and `--editor` refuse. `session-notes` reads the work unit's session context
from its meta. `inbox --project` selects the shared project inbox.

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
ARC_EDITOR="code --wait" npx arc view -e
```

### Setup and Configuration

```bash
# Install ARC CLI globally (one-time)
npm install -g @arc-framework/cli

# Initialize ARC in a new project
npx arc init

# Initialize with non-interactive defaults
npx arc init --yes --name "My Project" --pm-mode arc-in-git --tools claude,cursor

# Change structural settings on an existing installation (pm.mode, team.mode, project name)
npx arc init --reconfigure

# Preview reconfigure changes without applying
npx arc init --reconfigure --dry-run

# Join an existing ARC project (personal workspace: role, identity, skills)
npx arc join

# Change personal workspace settings (role, tools)
npx arc join --reconfigure

# Update framework files to the latest version
npx arc update
```

### Lifecycle Verbs

The complete work-unit lifecycle command set — the full verb index. The `design-unit-lifecycle/` workflow files
cover only the judgment-bearing subset, so a verb with no workflow file (`demote`, `rename`, `teardown`, `stub`) is
by design, not a missing ceremony.

```bash
# Resolve one work unit's lifecycle state — (phase, location), derived enum, predicates, dep-edges
arc status <slug|uid> [--json]

# Create a backlog stub at a committed tier — no ceremony (judgment-light; required fields per strategy-work-organization.md § Stub required fields)
# Planned requires --class <Light|Heavy|Novel>. Use provisional when Class is unresolved.
# --cohort accepts <cohort> or <cohort>/<subcohort> and requires the planned tier.
arc stub <name> --commitment <provisional|planned> --priority <P#> [--class <Class>] \
  [--origin <ref>] [--design <ref>] [--cohort <cohort-path>]

# Start an existing work unit in Planning; --new explicitly creates an absent name.
# Spawns a worktree; --here uses the current checkout (init-design-unit.md).
arc start [name] [--new] [--here] [--from <pointer-or-blurb>]

# Rename a WU or cohort by slug or UID, with a WU's branch, remote, marker, and worktree identities — no ceremony
# --cohort selects only a cohort, as when a work unit shares its slug or UID.
arc rename [--cohort] <slug|uid> <new-slug>

# Close a cohort, or remove an empty one, by slug or UID — no ceremony
arc cohort close <cohort> --yes
arc cohort remove <cohort> --yes

# Set Class at any lifecycle placement; the slug defaults to the checkout's work unit
arc set-class <Light|Heavy|Novel> [slug]

# Promote a provisional stub to planned, requires a resolved Class (promote-design-unit.md)
arc promote <slug>
# Demote a planned stub back to provisional — no ceremony (see promote-design-unit.md § Inverse)
arc demote <slug>

# Set the current WU's planning-stage pointer; --advance also resets Next Action for the new stage.
arc set-stage <draft-design|create-spec|generate-tasks> [--advance]
# Advance the current WU's Design pointer at a planning event.
arc repoint-design <draft-created|spec-finalized>
# Persist Class at a planning ceremony; generate-tasks also writes Task List and Next Action.
arc finalize <create-spec|amend-design|generate-tasks> --class <Light|Heavy|Novel>

# Save pending edits in every projected root — work-unit records and your personal records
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

# Activate a planning WU: Planning → Active (activate-design-unit.md)
arc activate [slug] --type <type> --action <next action>
# Deactivate a premature activation: Active → Planning (deactivate-design-unit.md)
arc deactivate [slug]

# Pause a started WU in place, with its reason and what it waits on (park-design-unit.md)
arc pause [slug] --reason <text> [--waits-on <slug> | --waits-on-note <text>] [--resume-notes <text>] [--open]
# Resume a paused WU (resume-design-unit.md)
arc resume [slug]
# Hand a WU to another owner once its work is shared
arc handover [slug] --to <identity>
# Pick up an owned in-flight WU with no local holding checkout, including one released on this machine.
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

# Split one WU into a cohort of members per a cut-map, or extract from it (decompose-design-unit.md)
arc decompose <origin> --preflight
arc decompose <origin> --execute <cut-map>
arc decompose <origin> --extract <cut-map>
# Generate a revision starter
arc decompose <origin> --revise
# Preview finishing, revising, or discarding the stored cut; --apply takes the approved preview's authority
arc decompose <origin> --finish [--apply <authority>]
arc decompose <origin> --revise <cut-map> [--apply <authority>]
arc decompose <origin> --discard [--apply <authority>]

# Abandon a pre-merge WU — artifacts, branch, worktree; prints the impact plan (deactivate-design-unit.md § Case A-delete)
arc abandon <slug> --yes

# Archive a shipped WU's records to their dated completed/ placement (archive-design-unit.md)
# --yes archives one whose record shows no merge
arc archive [slug|uid] [--pr-url <url>] [--completed <date>] [--yes]
# Post-merge cleanup — reap branch, remove worktree, prune refs — no ceremony (invoked from integrate-design-unit.md Step 11)
arc teardown <name> [--husk <absolute-path>]

# Safely fast-forward the configured local base from any worktree
arc base sync [--json]

# Inboxes — list a personal, project, or work-unit inbox; move a listed entry, print a section's entry template,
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
`.arc/user/{identity}/.internal/.audit-log.jsonl`. See [DEV-RULES.ARC][dev-rules-arc] § Commit Discipline for the
trust model and opt-in semantics.

### Standalone Work History

```bash
# Browse off-WU standalone commits from history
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

---

## npm Publishing

**Auth model:** Token-only. Use a granular access token from npmjs.com with "Bypass 2FA"
enabled, stored as a literal `//registry.npmjs.org/:_authToken=<token>` in `~/.npmrc`.

**Never run `npm login`** — it triggers browser-based WebAuthn that doesn't work in WSL2
and creates a session that overrides the granular token. If interactive login is needed,
use `npm login --auth-type=legacy` for prompt-based auth.

**Recovery:** `npm logout` removes auth entries (`_authToken`, registry-scoped keys) from
`~/.npmrc`. If the file only contained auth, it's effectively empty — recreate from the
token. Write tokens expire at 90 days max — rotate before expiry.

---

[dev-rules-arc]: ../system/rules/DEV-RULES.ARC.md
