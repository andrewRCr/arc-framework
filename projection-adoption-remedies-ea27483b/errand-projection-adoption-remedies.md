## Description

### `[ ]` **Name the checkout and the step to retry in adoption's and save-lookup's remedies**
- _Hold:_ `true`
- _Created:_ `2026-11-16`
- _Id:_ `e06125d4`

- _Hold rationale:_ waits for `projection-team-scale` to land; the `projection-worktrees` half is met by #1354
  (2026-11-16 drain).

- _Observation:_ several remedies under `lib/store/projection/` tell the person to "retry adoption", which no command
  runs, or to run `arc save` "there" beside a checkout-relative path, and they reach people from commands running in
  another checkout: `adoption-verdict.ts`, `container-ownership.ts`, `stub-mint.ts`, `archived-owners.ts`,
  `adoption.ts` and `save-lookup.ts`. `projection-worktrees`' standard pass 2 (finding F9) corrected the removal
  check's own remedies of this kind ("Let <path> in <checkout> finish saving, then retry <removal|release>", "run arc
  save from <checkout>"); these predate that work unit, which only moved some of them into `adoption-verdict.ts`, so
  they were left as they were.

- _Approach:_ name the checkout and the step to retry in each, as the removal check's remedies now do.

- _Awaiting:_ both `projection-worktrees` and `projection-team-scale` landed (project-manager.ARC, 2026-11-14):
  `adoption-verdict.ts` exists only on `projection-worktrees`' branch, which changes all six files, and
  `projection-team-scale`'s specification changes `adoption.ts` itself (`refuse`, `reconcileAbsentAdoption`,
  `adoptProjectionFile`, the read-only verdict) and adds read-only refusals naming `arc edit`, so one sweep after it
  covers those too; `projection-team-scale` does not wait on this. Not between the cutover window's intake cutoff and
  its first canary landing, since quiesce plan C12 refuses an open Errand record; it fits the window's "small Errand
  first" canary slot if that is still open. No conflict with `cutover-flip` or `cutover-tracked-state-removal`
  (checked at `c7e5894117`).

- _Captured during:_ `projection-worktrees` standard pass 2's F9 sweep, 2026-11-14 (approved capture as an Errand).
