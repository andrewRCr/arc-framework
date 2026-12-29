## Description

### `[ ]` **Keep a conflict open when a command stops before drawing its markers**

- _Created:_ `2026-12-29`
- _Id:_ `e1a824e5`

- _Kind:_ Fix
- _Area:_ Storage and sync

- _Observation:_ when a conflict arrives for a file ARC projects, the swap records the conflict's markers in the index
  before it puts the marked file in place (`swapBatch` in `lib/store/projection/swap.ts`). If the command dies between
  the two, the file still holds its old text, while its entry says the markers are in it. The next command then takes
  that text for an edit that settled the conflict, and closes the conflict in the store with no message, though nobody
  ever saw it. The incoming side is left only in history. Reproduced on `main` at `7be440a8c2` by stopping a command at
  the swap's `afterRecheck` hook, for a Markdown file and an attachment, in the backlog and in the archive. It needs a
  crash or a kill in the moment between those two steps, while a conflict is being drawn.
- _Approach:_ have `readUnchangedProjectionFile` (`lib/store/projection/unchanged-file.ts`) recognize a file the
  interrupted swap left untouched. It gives up on any entry that has markers, so the untouched text goes on to be sent
  as an edit. The next command should draw the markers, and a real edit made after the crash must still be kept and
  must not close the conflict unseen. Once #1665 lands, an archived file in this state is reported as edited without
  opening it instead; that message should go away with the same fix.
- _Captured during:_ the first review of `archived-edit-refresh` (#1665), finding F2
