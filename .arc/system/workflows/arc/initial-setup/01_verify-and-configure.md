---
purpose: Verify that `arc init` completed successfully and walk through initial project configuration.
audience: collaborative (human and agent)
---

# Workflow: Verify and Configure ARC

This workflow runs once after init — for ongoing health checks, use `/arc-verify` instead.

**When to use**: After running `arc init` (fresh install or joining an existing project).

**Which path applies**: `arc init` detects whether ARC is already present in the repo.

- **Fresh install** — first time ARC is used in this repo. Full verification and
  configuration walkthrough.
- **Join existing** — ARC was already initialized by another team member. Verify local
  setup and review existing configuration.

---

## Path 1: Fresh Install

### Verify Directory Structure

Confirm that `.arc/` was created at the repo root with the expected structure:

- `active/` — Current work tracking (meta files and task lists for each design unit). Created
  lazily at first design unit activation; absent immediately after init.
- `backlog/` — Future work (backlog stubs and drafts). Projected in every `pm.mode` once the first stub or the project
  inbox exists; absent immediately after init. `pm.mode: arc-in-git` adds the planning conventions that use it.
- `reference/` — Constitutional documents, strategies, ADRs
- `system/` — Agent configs, workflows, githooks, settings

### Verify Session State

No design unit exists yet. ARC creates a design unit's records, its meta among them, with the unit, not at
init.

Run `arc status --json` to project your personal records, then confirm the bootstrap entry that `arc init` seeded
in `.arc/user/{identity}/WORKING-MEMORY.md`:

```markdown
## Memories

**Post-install setup:**
_Remove when: initial-setup sequence complete._

- First session after `arc init`. Work through the initial-setup sequence, starting at
  `.arc/system/workflows/arc/initial-setup/01_verify-and-configure.md`. The workflow guides onward steps.
```

Session-init loads working memory in every session, so the next `arc-session` invocation surfaces the pointer to
this workflow in its orientation output.

### Verify Agent Configuration

Confirm that agent-specific directories were created for the selected tools
(e.g., `.claude/`, `.codex/`, `.gemini/`). Each contains pre-built skills and
settings for that agent platform.

### User Workspace

Setup seeds the working-memory and personal-inbox records. After the status command, confirm `WORKING-MEMORY.md`
and `INBOX.USER.md` are projected into your gitignored `.arc/user/{identity}/` workspace. Read personal captures with
`arc inbox personal`. A design unit's session context lives in its meta, written at session handoff.

Confirm identity is set:

```bash
git config arc.identity
```

### Configuration Walkthrough

Review `.arc/system/arc-config.yml` section by section. For each setting, consider the
current value, what it controls, and whether the available alternatives (documented in
the file's inline comments) are a better fit.

**Sections to review:**

- **Branch model** — base branch and protection level
- **Commit discipline** — message format and context footer requirements
- **Merge strategy** — how branches are integrated
- **Hooks** — pre-commit and commit-msg validation toggles
- **Review** — pre-merge diff review
- **Platform** — git hosting platform (informational)
- **Project Management** — PM mode (already set during init, confirm)
- **Team mode** — solo vs. team behavioral defaults

### Customization Beyond Config

Method overrides customize how ARC performs an operation:

- **`system/methods/`** — one file per method, each replacing _how_ ARC does something.
  Example: a team using Jira populates the `.override` section in `commit-footer.md`
  to reference tickets instead of task lists. Methods ship with working defaults.
Overrides are configured on demand as specific workflows reference them — not
during initial setup.

Teams also extend ARC through project-owned content: project strategies (`strategies/project/`),
project workflows (`workflows/project/`), and DEV-RULES.PROJECT (defined in
the next workflow). These grow organically as project patterns emerge. See [Configurability
Architecture Strategy][config-arch] for the full model.

### Optional: Set Up Interlock Release Wrappers

Most setups ask for confirmation before every `git commit` / `git push` — through the
agent harness's per-invocation prompt, a custom user-level hook, or both. Once ARC's
interlock layer (the `arc.commitInterlock` / `arc.pushInterlock` settings reviewed during
initial configuration) is already authorizing each commit and push at the workflow
level, that per-invocation confirmation can become redundant.

The release wrappers (`arc release commit` and `arc release push`) close that gap:
ARC's interlock validation becomes the per-invocation authorization point for those
specific commands, and the wrappers run without re-asking for confirmation that ARC has
already given. Raw `git commit` / `git push` continue to prompt as before — only
wrapper invocations are affected.

The trade-off is trust: ARC's mechanical validation replaces the prompting layer as the
review surface for matching invocations. Setup is a per-developer per-machine opt-in,
and it's reasonable to defer until ARC's commit and push flow feels familiar.

See [Interlock Release Wrappers Strategy][interlock-strategy] for the full trust-model
framing, when-to-use guidance, and prompt-source layer interactions. The [Set Up
Release Wrappers Workflow][setup-workflow] carries the step-by-step procedure that
`arc release setup install` drives.

Three options:

- **Set up now** — run `arc release setup install`. The setup workflow detects the
  harness, walks through trust-model acknowledgment, and verifies before recording
  opt-in.
- **Defer** — continue initial setup; run `arc release setup install` whenever ready.
- **Skip entirely** — continue initial setup; `arc release setup install` remains
  available regardless of this choice. The framework doesn't gate the feature out.

### Optional: Install Compaction Recovery Hooks

ARC ships opt-in hook recipes for harnesses with reliable compaction events. The hooks write a
machine-local compaction seed before auto/manual compaction and require `session-recover` after
compaction, so the ARC procedural layer is restored without rerunning full session init.

This is a project-scoped harness-config write, not a user/global hook, git-hook, or release-wrapper
allowlist. Hooks run local commands, so install only after the user explicitly accepts the trust
shift for the current project and harness. Do not auto-install during `arc init`, and do not install
for unrecognized harnesses. Do not install clear-time recovery injection; the only allowed `clear`
hook is cleanup-only stale-marker removal, so deliberate resets continue to enter ARC through ordinary
`session-init`.

Three options:

- **Install for this harness** — continue only after explicit user acceptance, then select the
  matching recipe below.
- **Defer** — continue initial setup; the recipe files remain available under
  `.arc/system/.internal/harness-hooks/`.
- **Skip entirely** — continue initial setup; the portable `arc-recover` skill remains the fallback.

On accept, write only the selected harness recipe:

- **Claude Code** — merge into the project-root harness config:
  `.arc/system/.internal/harness-hooks/claude-code/compaction-recovery.settings.json` into
  `.claude/settings.json`. Merge the top-level `hooks` object; preserve all unrelated settings and
  existing non-ARC hook entries.
- **Codex CLI** — merge into the project-root harness config: `.arc/system/.internal/harness-hooks/codex-cli/hooks.json`
  into `.codex/hooks.json`, then ensure `.codex/config.toml` has `[features]
  hooks = true` unless an existing policy or user choice keeps hooks disabled.
  Codex project-local hooks load only after the project `.codex/` layer and the
  exact hook definitions are trusted.

Install discipline:

- Use structured JSON/TOML edits where available. If a target file does not exist, create it with
  only the accepted recipe content and any required parent directory.
- Before each write, create a timestamped backup beside the target file.
- Idempotency is exact-entry based: if the ARC matcher group and command handler already exist, do
  not duplicate them. Preserve all non-ARC hook groups and handlers.
- The installed events are harness-specific: Claude Code installs only `PreCompact(manual|auto)` and
  `SessionStart(compact)`. Codex CLI installs `PreCompact(manual|auto)`, `PostToolUse`,
  `UserPromptSubmit`, and cleanup-only `SessionStart(clear)`; Codex `PreCompact` writes a
  session-scoped pending marker beside the seed, the first tool boundary after compaction injects
  recovery context mid-turn (`PostToolUse`), and `UserPromptSubmit` is the turn-boundary backstop
  when no tool call follows. The two channels share an atomic per-marker claim, so recovery injects
  exactly once and later boundaries stay silent until recovery clears the marker. Recovery restores
  ARC session context; repository instruction files such as `AGENTS.md` and
  `CLAUDE.md` remain harness-managed and outside ARC's recovery load set. Do
  not add Codex `SessionStart(compact)` or a catch-all `SessionStart` matcher, and do not make
  `SessionStart(clear)` inject recovery.
- After writing, re-read the target files and report one line: `ARC post-compaction
  session-recovery hooks installed for <harness>.`
- Ask the user to review/trust the new hook definitions in the harness UI when the harness requires
  it (Codex uses `/hooks`; Claude Code exposes hook review through its hook settings flow). Codex
  silently skips untrusted or modified hook definitions — including in non-interactive runs — so any
  later change to an installed hook entry needs a re-trust before it fires again.
- Rollback by restoring the timestamped backup, or by removing only the ARC recipe entries. For
  Codex, remove `[features].hooks` only if this install created that key.

### Optional: Choose Review Sources and Merge Guards

These choices are independent. Standard review is on by default, and the merge lock defaults off:

- **Standard-review sources** — the ordered `review.standard_sources` list says who reviews a change's code. Keep the
  default, change the list, or turn review off.
    - **On by default.** `[delegated-agent]` reviews locally, before publication: an evaluator in a fresh context that
      is not the author.
    - **What it reaches.** A design unit delivered as one change and a changed Errand under `branch.protection: full`
      are reviewed. An Errand under `partial` protection is not.
    - **Turning it off.** `review.standard_sources: []` turns standard review off. A review already under way can still
      stop the work: run it, cancel it or answer it. A design unit that holds a stored hosted reservation keeps it.
    - **Hosted sources.** Add `coderabbit-pr` or `codex-pr` to the same list. Each needs its provider and a pull
      request. Hosted sources run complete passes first or after a converged look. Keep `delegated-agent` for fix
      checks; without it the lane stops after a pass approves material fixes.
    - **Private delivery plans.** Before the first review, choose `[]`, at any review scope, or list a hosted source
      ahead of `delegated-agent` and run the review whole-target.
    - **Access.** Local review needs an origin that names a repository, reachable from this machine, and an
      authenticated `gh`, since it looks up the branch's pull requests.
- **Draft-state merge lock** — set `merge.lock: draft` in project config (or leave `none`) when you want
  `arc merge lock` / draft-PR structural hold semantics. Opens design-unit PRs locked (draft) and releases only at
  the lifecycle-ready exact-head interlock; the integration interlock remains the merge authority. See the
  [Draft-State Merge Lock][draft-state-merge-lock] section. Config opt-in only — no install ceremony.

For each choice: keep the default, change it now, or defer the change while its prerequisites are missing.

### Optional: Verify Installation

Run `/arc-verify` to confirm that the installation is complete and consistent — file
structure, config validity, hook status, and reference integrity. This is optional but
recommended for first-time setup.

### Next Step

Proceed to [02_define-project.md](02_define-project.md) to establish the project's
identity and constitutional documents.

---

## Path 2: Join Existing

ARC was already initialized and committed by another team member. The `.arc/` directory,
configuration, and constitutional documents are already in the repo.

### Verify Local Setup

Confirm that `arc init` set up the local environment:

- **Agent directories** — tool-specific directories created for your selected tools
  (e.g., `.claude/`, `.codex/`). These contain skills and settings.
- **Git hooks** — if your project uses a hook manager (husky, lefthook, pre-commit),
  ARC hooks are integrated into the manager's config. Otherwise, `core.hooksPath` is set
  to `.arc/system/.internal/githooks/`. Verify with `git config core.hooksPath` or check your
  hook manager's config for ARC entries.
- **Identity** — `git config arc.identity` is set. This determines your personal
  workspace directory (`user/{identity}/`).
- **User workspace** — setup seeds any missing personal records. Run `arc status --json` to project them, then
  confirm `WORKING-MEMORY.md` and `INBOX.USER.md` in `.arc/user/{identity}/`.

### Configuration Review

Review `.arc/system/arc-config.yml` section by section. The configuration was set during
initial setup — review each value, what it controls, and what it means for your workflow.
Adjustments are committed to the repo like any other code change. The config file's inline
comments document all available values.

### Optional: Set Up Release Wrappers

ARC's release wrappers — `arc release commit` and `arc release push` — wrap
`git commit` / `git push` with mechanical interlock validation (the same interlock
values reviewed during § Configuration Review), refuse destructive flags, and write one
audit-log entry per invocation. Setup translates a small allowlist into the harness's
permission surface so the wrappers run without per-invocation harness prompts under
default-prompt harnesses; under bypass-mode harnesses, setup records opt-in to engage
the validation + audit layer as the canonical authorization signal for matching
invocations. The trade-off is a per-developer per-machine opt-in.

See [Interlock Release Wrappers Strategy][interlock-strategy] for the full trust-model
framing, when-to-use guidance, and per-harness setup notes.

Three options:

- **Set up now** — run `arc release setup install`. The setup workflow detects the
  harness, walks through trust-model acknowledgment, writes the allowlist, verifies with
  a behavioral test under default-prompt mode, and records opt-in.
- **Defer** — continue initial setup; run `arc release setup install` whenever ready.
  Available indefinitely.
- **Skip entirely** — continue initial setup; `arc release setup install` remains
  available regardless of this choice. The framework doesn't gate the feature out.

### Optional: Install Compaction Recovery Hooks

ARC ships opt-in hook recipes for Claude Code and Codex CLI. They write a machine-local seed before
compaction and require `session-recover` after `compact`; `clear` does not inject recovery.

This is a project-scoped harness-config write and requires explicit user trust. If the user accepts,
write only the selected harness recipe into the current project:

- **Claude Code** — merge `.arc/system/.internal/harness-hooks/claude-code/compaction-recovery.settings.json`
  into `.claude/settings.json`.
- **Codex CLI** — merge `.arc/system/.internal/harness-hooks/codex-cli/hooks.json` into
  `.codex/hooks.json`, then ensure `.codex/config.toml` has `[features] hooks = true` unless an
  existing policy or user choice keeps hooks disabled.

Use structured JSON/TOML edits where available, back up target files first, preserve non-ARC hooks,
and keep exact-entry idempotency. Claude Code installs only `PreCompact(manual|auto)` and
`SessionStart(compact)`; Codex CLI installs `PreCompact(manual|auto)`, `PostToolUse`,
`UserPromptSubmit`, and cleanup-only `SessionStart(clear)` as the documented workaround for Codex's
missing immediate post-compaction context injection. Codex's pending marker is scoped to the current
thread, and recovery restores ARC session context; repository instruction files such as `AGENTS.md`
and `CLAUDE.md` remain harness-managed and outside ARC's recovery load set. After writing, re-read
the target files and report one line: `ARC post-compaction session-recovery
hooks installed for <harness>.` Then ask the user to review/trust the hook definitions
in the harness UI. Roll back by restoring the backup, or by removing only the
ARC recipe entries. For Codex, remove `[features].hooks` only if this install
created that key.

### Optional: Choose Review Sources and Merge Guards

These repository choices are independent. Standard review is on by default, and the merge lock defaults off:

- **Standard-review sources** — the ordered `review.standard_sources` list says who reviews a change's code. Review
  the list as it stands and confirm that what each source needs is available.
    - **On by default.** `[delegated-agent]` reviews locally, before publication: an evaluator in a fresh context that
      is not the author.
    - **What it reaches.** A design unit delivered as one change and a changed Errand under `branch.protection: full`
      are reviewed. An Errand under `partial` protection is not.
    - **Turning it off.** `review.standard_sources: []` turns standard review off. A review already under way can still
      stop the work: run it, cancel it or answer it. A design unit that holds a stored hosted reservation keeps it.
    - **Hosted sources.** Add `coderabbit-pr` or `codex-pr` to the same list. Each needs its provider and a pull
      request. Hosted sources run complete passes first or after a converged look. Keep `delegated-agent` for fix
      checks; without it the lane stops after a pass approves material fixes.
    - **Private delivery plans.** Before the first review, choose `[]`, at any review scope, or list a hosted source
      ahead of `delegated-agent` and run the review whole-target.
    - **Access.** Local review needs an origin that names a repository, reachable from this machine, and an
      authenticated `gh`, since it looks up the branch's pull requests.
- **Draft-state merge lock** — set `merge.lock: draft` (or leave `none`) for draft-PR structural hold; use
  existing `arc merge lock` verbs. See the [Draft-State Merge Lock][draft-state-merge-lock] section.

Keep, change, or defer each choice without coupling it to the others.

### Optional: Verify Installation

Run `/arc-verify` to confirm that the installation is complete and consistent.

### Next Step

Constitutional documents (PROJECT-PRD, TECHNICAL-OVERVIEW, AGENT-BRIEF.PROJECT, DEV-RULES.PROJECT,
QUICK-REFERENCE) already exist. Read them for project context rather than creating them —
skip [02_define-project.md](02_define-project.md) unless documents need updating.

> **With arc-in-git PM** (`pm.mode: arc-in-git`) — Run `arc status --project` for current project state.

---

[config-arch]: ../../../../reference/strategies/arc/strategy-configurability-architecture.md
[draft-state-merge-lock]: ../../../../reference/strategies/arc/strategy-integration.md#draft-state-merge-lock
[interlock-strategy]: ../../../../reference/strategies/arc/strategy-interlock-release-wrappers.md
[setup-workflow]: ../supplemental/setup-release-wrapper.md
