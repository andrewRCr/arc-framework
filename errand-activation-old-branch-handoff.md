## Description

### `[ ]` **Hand activation's old-branch deletion to the person, or retire it, instead of having the agent run a destructive push**

- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `356d47c5`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ `activate-work-unit.md` Step 4 has the agent delete the renamed-away origin branch with raw Git after
  the push succeeds (`git push --force-with-lease=refs/heads/<old>:<old-tip> origin --delete <old>`), raw because `arc
  release push` refuses destructive flags. At `cutover-documentation`'s activation (2026-12-01) Claude Code's auto-mode
  classifier denied the call as destructive although the Owner had approved the deletion; the Owner ran it with `!` at
  about 9:35 am CT. A harness that guards destructive remote actions will deny this step for anyone running agents under
  it. The step is reached when a rename keeps the old remote branch: `rename-store.ts` keeps it for a continuation,
  which is activation's case, and for an adopted branch. For an adopted branch the CLI already hands the person the
  command instead ("Owner decision: delete it only if no longer needed.", with the `git push origin --delete` argv).
  After the flip, planning works detached at base and activation creates the branch, so units planned since have no old
  remote branch; ten units planned before it still have `plan/` branches on `origin`.

- _Approach:_ check whether anything after the flip still reaches Step 4's deletion (a continuation with an old remote
  branch, CineXplorer's units at its migration, an adopted branch). If nothing does once the ten `plan/` branches drain,
  remove the deletion text under the pre-release posture. If something does, have activation report the exact
  lease-guarded command for the person to run, as the adopted case does, rather than add a typed deleting verb. Until
  then, an activating session hands the Owner the exact command after the push succeeds rather than attempting it.

- _Sequencing:_ after the rename-history Errand (`delivery-rename-store`) lands, since it changes the same code; low
  priority, as each remaining activation costs the Owner one `!` command.

- _Captured during:_ `cutover-documentation`'s activation, reported by `process-task-loop.CD` 2026-12-01 9:40 am CT;
  placed by `project-manager.ARC`.

- _Related:_ `9e86d6d3` (held in `lifecycle-advancement-provenance`): keep activation's planned branch deletion where a
  resumed session can trust it. Whichever is picked first reads the other.
