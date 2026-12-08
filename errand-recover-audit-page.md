## Description

### `[ ]` **Make `arc recover audit` answer in a page: verdict, files to read and next step, with the roster behind a flag**
- _Created:_ `2026-12-08`
- _Id:_ `1bdc7bf3`

- _Observation:_ from the guidance audit (`82f78cd9` in `handoff-optimization`, `8b566a3b` in
  `cli-output-contract`). One whole `arc recover audit --json` result is 33.8 KB: 31.3 KB is a roster of all 15
  registered checkouts, and the verdict, the files to read and the workflow to resume are 2.5 KB. The harness shows a
  session a 2 KB preview that ends before the verdict, so sessions script around it. `session-recover.md` (13.2 KB)
  was read 508 times in 48 sessions, about ten a session, and 11.9 KB of it tells the session how to run the command
  and read its verdict.

- _Approach:_ make the default result the verdict, its stop reasons, the files to load and the step to resume,
  first and in about 2 KB. Keep the roster behind an explicit option, after finding which callers read it. Then cut
  `session-recover.md` to what a session needs when the audit stops (each stop reason's remedy), and where ARC itself
  prompts recovery, have the prompt name the command, not the workflow, for a `ready` verdict. Change the typed
  result's readers in the same Errand. The handoff probe's roster and `session-handoff.md` stay with
  `handoff-optimization`; the output contract's wider questions stay with `cli-output-contract`.

- _Owner:_ approved for the guidance runner (`guidance.ARC`), 9:30 am CT 2026-12-08 ("yes, agreed - set up the
  guidance runner").

- _Captured during:_ `project-manager.ARC`, from `audit.ARC`'s findings, 2026-12-08.
