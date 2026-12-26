## Description

### `[ ]` **Take in remote state before a handoff writes, so an ended unit doesn't stop every other one**

- _Created:_ `2026-12-23`
- _Id:_ `5faa9e06`

- _Kind:_ Fix
- _Area:_ Session start and status

- _Observation:_ `session-handoff.md` writes the handoff (`arc handoff write`) and only then syncs. When another
  machine has archived that unit and this one hasn't pulled, the two versions of its meta clash and a conflict is
  filed on the archived meta, unannounced. An unresolved conflict makes the record count as malformed
  (`lifecycle-index.ts`), so `requireCompleteInventory` refuses task closes and most lifecycle commands for every
  unit, in every clone that pulls it. The refusal names no command.

- _Way out today:_ copy out any late text; the unit's owner runs `arc save --resolve <token>` (the token is in `arc
  status --conflicts`), or anyone runs `arc store conflict <uid> work-item/conflict-record <id> --discard`; then `arc
  sync`.

- _Approach:_ pull before the write and stop with a clear message when the unit has ended elsewhere. Have the refusal
  name the commands above. Consider whether a conflict on an archived record should stop work on others at all. Test
  with two clones.

- _Captured during:_ a read-through of how work ends on two machines. Read in the code on 2026-12-23, not reproduced:
  reproduce it before fixing.
