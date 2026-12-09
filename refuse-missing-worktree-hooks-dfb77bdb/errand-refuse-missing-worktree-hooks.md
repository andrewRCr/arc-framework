## Description

### `[ ]` **Treat a configured hooks path still missing after worktree setup as a setup failure**
- _Hold:_ `true`
- _Created:_ `2026-11-07`
- _Id:_ `f5ac09ef`

- _Hold rationale:_ not needed by this repository, whose new-worktree script runs `npm run setup` explicitly, and not
  reaching other projects before the public release. The change touches provisioning code that `projection-worktrees`
  and `cutover-flip` work beside, so it waits for the cutover.

- _Awaiting:_ `cutover-flip`'s landing.

- _Decided:_ a setup failure with rollback, not a warning (2026-11-10 housekeep).

- _Observation:_ the Codex Errand "Keep runtime npm policy from silently skipping worktree hooks" (2026-11-07, closed
  diagnosis-only) found that a wrapper-inherited `npm_config_ignore_scripts=true` cannot be told apart from an
  intentional setting, so clearing it would override deliberate policy. That fix needs a contract nobody has designed.
  One narrower gap remains for any project whose post-create setup relies on a plain `npm install` running `prepare`:
  under suppressed scripts, both the Errand and the work-unit provisioning paths report ready while the configured
  `core.hooksPath` does not exist. `arc release commit` refuses at the first commit (the original 2026-10-03 symptom),
  but off-workflow commits use raw `git`, and Git runs no hooks from a missing directory and commits silently (checked
  2026-11-07), so the commit gate's checks would quietly not run.

- _Approach:_ after the project's setup step, if `core.hooksPath` is configured and the directory is missing, treat it
  as a setup failure. That reuses the rollback and repaired-replay path the Errand verified in both provisioning paths
  (a nonzero post-create exit removes the checkout and its marker, and a replay after the repair succeeds), with a
  recovery-complete refusal naming the project's setup command as the remedy. It needs no knowledge of the policy's
  origin or intent, since a configured hooks path that is missing is never intended. Test the refusal and the
  successful replay after repair.

- _Files:_ `packages/arc-framework/src/lib/git/linked-worktree-setup.ts` (runs the configured setup script),
  `lib/locus/provisioning-runtime.ts` (the Errand path), and `lib/work-unit/mutators/reconcile-work-unit-worktree.ts`
  (the work-unit path).

- _Evidence:_ `~/dev/agents/arc-framework/runs/inbox/runtime-npm-policy-2026-11-07/REPORT.md`: the four-setup table, the
  explicit-environment control, the rollback and repaired-replay probes.

- _Captured during:_ `project-manager.ARC`, reviewing the Codex Errand's item 5 diagnosis, 2026-11-07
  (Owner-approved).
