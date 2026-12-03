# Inbound

## Inbound

### `[ ]` **Compose worktree harness-dir registration with harness/tool selection**
- _Created:_ `2026-07-07`
- _Id:_ `cae3e448`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: agent-platform-support`), housekeep drain (2026-07-07);
  captured during `finalize-parallelism` Task 2.1.b review, 2026-07-04.
- _Concern:_ FP added `worktree.harness_dirs` as the immediate copy-from-primary registration list for fresh
  worktrees. ARC already has rough per-developer harness/tool awareness via `arc.tools`, init/join/reconfigure skill
  generation, `detectExistingSkillDirs`, and the add-agent / verify-and-configure surfaces. When this WU overhauls
  that model, decide how the final harness registry composes with `worktree.harness_dirs`: whether the copy list
  remains explicit config, derives from selected/detected harnesses, or is reconciled by an add-agent / installer
  workflow.
- _Approach:_ Preserve FP's universal default and zero-per-harness copy behavior for the current flip, but route the
  longer-term regeneration / registration design into the same per-harness skill-generation and installer planning
  seam already named in this draft.

### `[ ]` **Cover editor config (`.zed/`) in worktree provisioning, or make it unnecessary**
- _Created:_ `2026-07-07`
- _Id:_ `828f9c82`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: finalize-parallelism` — **re-homed here at drain**: this is
  the same `worktree.harness_dirs` / harness-registry composition concern above, and keeping it off FP avoids
  expanding the throughput-critical WU), housekeep drain (2026-07-07); captured during session-init tooling
  diagnosis of Zed markdown warnings in the FP worktree, 2026-07-05.
- _Concern:_ FP's `worktree.harness_dirs` copies agent-harness dirs (`.claude/`, `.codex/`, `.gemini/`) into a
  spawned worktree, but not editor config like `.zed/`. The repo's markdownlint LSP overrides currently live only in
  gitignored `.zed/settings.json`, so a spawned worktree lints markdown with stock defaults and floods standard ARC
  surfaces with MD013/MD007 noise. A DX papercut, not a quality-gate blocker (`npm run -s lint:md` works fine).
- _Approach:_ decide the durable shape — add `.zed/` (an editor-config class) to the default `worktree.harness_dirs`,
  and/or rely on the LSP-parseability errand (executed in this same housekeep batch — makes the tracked lint config
  LSP-parseable), which removes the lint-specific need to copy `.zed/` at all and leaves editor-copy for genuinely
  un-trackable prefs. Reconcile with the harness-registry composition entry above.

### `[ ]` **Reframe the init-recipe `tools` prompt as harness/tooling, not agent selection**
- _Created:_ `2026-06-02`
- _Id:_ `56e9cbba`

- _Routed from:_ `ATOMIC-INBOX`, shared-inbox sweep (2026-06-02).
- _Concern:_ `init-recipe.json` lists ~14 tool options (amp, cline, codex, cursor, gemini, copilot, kimi,
  opencode, warp, windsurf, antigravity, augment, claude). Now that per-agent file scaffolding
  (`{AGENT}.ARC.md`) is retired, this prompt no longer drives file generation — its remaining role is signaling
  where/how to generate `arc-*` skill files for the user's harness (via `detectExistingSkillDirs`). The "tools"
  framing reads as agent-selection, but the substantive use is harness-tooling.
- _Proposed:_ rephrase the prompt label/help to surface harness-choice semantics ("Which AI harness/tooling do
  you use?"); audit the list (drop dead entries, add missing); keep universal-skill-dir detection aligned;
  verify docs cross-references to "tools" still read coherently.
- _Architectural angle:_ weigh an agent-driven self-scaffold path (precedent: the `add-agent.md` workflow
  handles post-init tool addition) over CLI-prompt-driven recording, with the recipe options demoted to a
  "supported examples" set rather than the menu. The list/language refresh is needed either way; the
  architectural choice is the deferred decision. Composes with this WU's `arc init --tools {pi,opencode}`
  recognition scope.
- _Scope:_ small for the rename; medium if the self-scaffold path is taken.

### `[ ]` **Gate `arc-recover` skill installation per-harness / opt-in**
- _Created:_ `2026-06-28`
- _Id:_ `f0708746`

- _Routed from:_ `compaction-recovery` create-spec coordination (2026-06-28).
- _Concern:_ `compaction-recovery` ships an `arc-recover` skill (the manual recovery fallback). Installed
  unconditionally, it lands in every harness's skill registry — including CC/Codex users who recover via the hook
  path and never invoke it manually. Unwanted registry clutter for the majority hook-path case.
- _Proposed:_ gate `arc-recover` generation on harness / opt-in at `arc init` / `arc join` — the per-harness
  skill-generation surface this WU owns (`detectExistingSkillDirs` + the tools/harness prompt reframe above).
  Compose with that reframe rather than treating it separately. `compaction-recovery`'s MVP ships it by default;
  this WU decides the gate.
- _Home note:_ routed here (owns per-harness skill generation + init/join harness selection).
  `skill-infrastructure-cleanup` (skill-inventory placement) is the adjacent home.
- _Scope:_ small (one generation gate, composes with the prompt reframe).

### `[ ]` **Evaluate CLI-managed installers for harness recovery hooks and git-hook setup**
- _Created:_ `2026-06-30`
- _Id:_ `d376b97e`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: agent-platform-support`), housekeep drain (2026-06-30);
  captured during `compaction-recovery` Task 5.3 close / handoff.
- _Concern:_ `compaction-recovery` added an agent-driven opt-in path for Claude Code / Codex compaction recovery
  hooks, while release wrappers already have `arc release setup install` and ARC git hooks use setup/reconfigure
  mechanics. The asymmetry may be right, but it leaves a recurring question: should harness config writes and
  git-hook integration have a first-class CLI installer instead of living only as workflow prose?
- _Approach:_ in this WU, evaluate whether per-harness hook recipes, `arc-recover` skill gating, and add-agent /
  join flows want a shared CLI install / uninstall / status surface. Split or cross-link the git-hook portion to
  `quality-gate-hooks` if the concern belongs to hook-tier setup rather than agent-platform installation.

### `[ ]` **Make cross-checkout compaction recovery a supported Claude Code path**
- _Created:_ `2026-09-07`
- _Id:_ `82052342`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-09-07); captured during
  `delivery-native-stack-composition` dogfooding.
- _Concern:_ Claude Code recovery can cross from a stale or torn-down checkout into a surviving work locus, but
  its hook and instruction discovery assumptions have not been evaluated as a supported harness path.
- _Fold-in:_ ground Claude Code's actual hook, working-directory, and instruction-loading behavior; define the
  supported recovery handoff without duplicating recovery authority outside ARC's typed audit.

### `[ ]` **Declare and verify agent filesystem prerequisites during setup**
- _Created:_ `2026-09-07`
- _Id:_ `4207a567`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-09-07); captured during
  `delivery-native-stack-composition` dogfooding.
- _Concern:_ ARC's harness setup assumes filesystem capabilities and writable locations that differ across agent
  platforms, but setup does not expose or verify those prerequisites before later operations depend on them.
- _Fold-in:_ define the minimum capability contract per supported harness and add bounded setup-time probes or
  actionable diagnostics where capability cannot be established statically.

### `[ ]` **Own ARC's harness hook registration, so a moved hook script cannot silently break sessions**
- _Shapes:_ `§ Scope (routed captures), beside its entry on CLI-managed installers for recovery hooks`
- _Created:_ `2026-12-03`
- _Id:_ `1e2c3219`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ ARC's compaction-recovery hooks register by path into `.arc/system/.internal/harness-hooks/`.
  Initial setup (`01_verify-and-configure.md`) merges a recipe into the project's `.claude/settings.json` or
  `.codex/hooks.json`, and the merged entries name those internal scripts directly; this repository's sessions instead
  load them from the
  Owner's user-level config (dotfiles-ai) by the same internal paths. Either way, a copy outside ARC depends on an
  internal path: if ARC moves or renames a hook script, every session that registered it loses compaction recovery
  without an error, and nothing re-syncs the merged copy on upgrade. Under the Owner's principle (2026-11-19: local
  work composes with ARC through its public surfaces, never couples to its internals), ARC should own the
  registration.

- _Approach:_ give registration a stable, ARC-owned surface: an `arc` command that installs or refreshes the hook
  entries (and reports drift), or a committed project settings file ARC maintains, so an upgrade carries path changes
  with it. Then the Owner's dotfiles-ai entry moves onto that surface. A candidate home is `adopter-install-authority`
  (what an install writes); otherwise a stub of its own after the deadline.

- _Captured during:_ `project-manager.ARC`, from `project-manager.AO`'s coupling review under decision 3, 2026-11-19.

