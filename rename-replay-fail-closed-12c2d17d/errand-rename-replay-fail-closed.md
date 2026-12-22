## Description

### `[ ]` **Make a rename replay fail closed when its checkout moves mid-command, and never prescribe a forced move onto a registered destination**

- _Hold:_ `true`
- _Created:_ `2026-12-21`
- _Id:_ `5d920ef0`

- _Hold rationale:_ retained at the 2026-12-21 drain: waits for a queue; `project-manager.ARC` ranks the held pool.

- _Observation:_ two gaps in `arc rename`'s replay, found by the `rename-move-settlement` Errand's last fix check. (1) The
  replay selects the holding checkout before its branch preflight and reads the recorded move at that path later; if the
  checkout moved away in between and the path no longer holds its marker, the reading finds no move and the branch
  catch-up renames the branch the move recorded, so the later settlement refuses on a renamed branch (a race inside one
  command, opened only by the person's own concurrent move). (2) The replay's refusal before a move lands names
  `git worktree move -f -f` to the recorded destination without checking the destination's registration; when a locked
  worktree whose folder is missing is registered there, running it drops that registration. Session start's offer of the
  same command already withholds it when the destination is registered.

- _Approach:_ (1) a reading that finds no marker at the selected checkout refuses the catch-up instead of proceeding;
  (2) name the forced move only while the destination is unregistered, and otherwise name the conflicting registration.
  A real-Git test for each; the fix check's probes are the starting point, kept with its report in
  `~/dev/agents/arc-framework/runs/inbox/rename-replay-fail-closed-2026-12-16/`.

- _Files:_ `packages/arc-framework/src/lib/work-unit/verbs/rename-store.ts` (`persistReplay`, `unlandedCatchUp`),
  `packages/arc-framework/src/commands/rename-store.ts` (`readCheckoutMove`).

- _Captured during:_ Errand `rename-move-settlement`, fix check 4's dispositions (Owner, 11:03 am CT 2026-12-16).
