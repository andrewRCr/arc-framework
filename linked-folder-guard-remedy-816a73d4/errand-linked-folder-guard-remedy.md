## Description

### `[ ]` **Make the projection's ignore-guard remedy fit a linked personal directory**

- _Created:_ `2026-12-22`
- _Id:_ `a2bf46fd`

- _Kind:_ Fix
- _Area:_ Storage and sync
- _In the personal inbox since:_ `2026-12-02`

- _Observation:_ With `.arc/user/<identity>` a symbolic link pointing outside the repository, every command prints two
  projection diagnostics: `not-a-file`, whose remedy rightly says to replace the link, its target never followed; and
  `Projection ignore guard refused: guard-failed`, whose remedy says "run the command again". Running again cannot pass
  the guard while the link remains, so the second remedy misleads. Nothing is written through the link.

- _Approach:_ Name the link in the guard's remedy, or keep the guard quiet once the walk has refused the link; settle
  which with the Owner.

- _Repro:_ A scratch repository with that link, then `arc init --yes`, then `arc status`: each prints both lines, on the
  flip's build at `7d2bdd202d`.

- _Timing:_ Run after `cutover-flip` lands. Users see it only under the ref default, and the flip edits
  `engine-start.ts` and `spawn-materialization.ts`, where the guard reports, so an earlier fix on `main` would collide.

- _Captured during:_ `cutover-flip`, Task 3.R.a's diagnosis of the switch's suspected defects.
