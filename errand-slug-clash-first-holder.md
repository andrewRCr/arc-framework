## Description

### `[ ]` **Keep a slug clash's first holder on its projection path**

- _Created:_ `2026-12-22`
- _Id:_ `dfa2f066`

- _Kind:_ Fix
- _Area:_ Storage and sync
- _In the personal inbox since:_ `2026-12-02`

- _Observation:_ `desiredProjectionPaths` (`lib/store/projection/desired-paths.ts`) does `files.set(path, record)` per
  candidate and checks duplicate claimants only for the active claim, and `materializeProjectionRoot` can hand an
  indexed path to the later record. ADR-035 item 7 and `spec-storage-contract.md` D14 say the projection refuses to place
  the second record on the taken path. Both records stay in the store; which one a person sees and edits can change.

- _Approach:_ keep the path's current holder and report the clash for the other, with a test for two visible
  same-path backlog records. Reported by one closing-read pass; verify before fixing.

- _Captured during:_ the closing read of `cutover-documentation` (Owner-approved capture, 2026-12-01).
