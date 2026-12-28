## Description

### `[ ]` **Keep an undo log for local state refs, and report when one moves backward**

- _Created:_ `2026-12-22`
- _Id:_ `c5fb1b2d`

- _Kind:_ Improve
- _Area:_ Storage and sync
- _In the personal inbox since:_ `2026-12-15`

- _Observation:_ on 2026-12-10 a hand-typed `git fetch origin '+refs/arc/work/<uid>*:refs/arc/work/<uid>*'` moved an
  open Errand's local ref back to the remote's older tip and dropped six unpublished commits of review records. ARC's
  own fetch writes `refs/arc-remotes/*` and checks ancestry first, so it cannot do this. But nothing noticed the local
  move: `arc review lane read` answered from the older state, and `arc review respond` then refused with
  `corrupt-state`, "No review producer matches", which names neither the cause nor a remedy. Another save would have
  built on the older tip. Git keeps no reflog for `refs/arc/*` by default, so the commits were found only by searching
  loose objects, which Git's cleanup eventually removes. ADR-035 § Risks accepts that state can be rewritten but says
  an ancestry check makes a rewind visible; that check covers fetched tips only.
- _Approach:_ two parts. (1) Keep a reflog for the state refs, so a tip can be found and restored; check its growth
  and that it survives both ref formats. (2) When a command finds that a live ref's tip no longer descends from the
  tip it last recorded (a checkout's projection index names a saved state whose manifest holds each ref's tip), report
  the ref, both tips and the command that restores the newer one. Leave out ARC's own moves: an item ending, reopening
  or being archived. Decide whether a write stops there or only warns. A `reference-transaction` hook did block the
  same fetch in a scratch repository, but it runs on every ref change and must admit ARC's own moves, so start with
  detection.
- _Files:_ `packages/arc-framework/src/lib/store/ref/` (`ref-transaction.ts`, `manifest-read.ts`, `fetch-check.ts`),
  `packages/arc-framework/src/lib/store/projection/refresh.ts`, ADR-035 § Risks
- _Captured during:_ the `projection-rebuild` Errand's review, 2026-12-10
