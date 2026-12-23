## Description

### `[ ]` **Carry a failed worktree-identity probe in the session-init envelope so primary-only slots can skip and still validate**

- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `ff19d9e6`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ `runSessionInitStatus` (`commands/status/run.ts`) degrades a failed `worktreeIdentity` probe to `{ kind: "primary" }` in the published worktree slot, and the envelope schema (`commands/status/schema.ts`) reads that slot to decide which primary-only slots must be present. `errandSweep` and `inboxState` skip on a failed probe while the schema still requires them whenever an identity is configured, so `assertSessionInitProbeResult` (`handlers/status.ts`) throws and session start fails on that probe failure. The stale-worktree sweep, orphan-branch sweep and paused work run on the coerced primary instead, so they validate but run their scans in a linked checkout whose identity probe failed. One layer down, `resolveWorktreeIdentity` (`lib/git/worktree-identity.ts`) returns `{ kind: "primary" }` as a success when a `git rev-parse` read fails, so a linked checkout whose topology read fails also runs every primary-only slot (found by the Errand's fix check, 2026-12-08).

- _Approach:_ publish the probe's failure distinctly (an unknown identity or a failed identity slot), have the schema require primary-only slots only on a confirmed primary, then gate all five on it, so a failed probe neither throws nor runs cross-checkout scans.

- _Captured during:_ Errand `session-start-unit-scope`, 2026-12-08 (Owner, 4:19 pm, "agreed as recommended").
