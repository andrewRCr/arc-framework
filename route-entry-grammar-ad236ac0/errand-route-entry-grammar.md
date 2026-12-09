## Description

### `[ ]` **Move the entry grammar out of the `arc-inbox` skill into `arc route`**
- _Created:_ `2026-12-08`
- _Id:_ `060380b8`

- _Observation:_ A harness injects a skill's whole body when it runs and again after each later compaction: 519 re-
  injections averaging 12.5 KB in 56 Claude Code transcripts. Most ARC skills are already pointers under 600 bytes
  (`arc-session`, `arc-handoff`, `arc-housekeep`). The heavy one that runs most is `arc-inbox`: 6,197 bytes, run 63
  times in 38 of 56 sessions. About half of it (steps 3 to 5, 3007 bytes at `2318da7624`) is the entry's shape, the
  reminder field's grammar and the write command, which `arc route` already half owns: it stamps the entry's ID and
  creation date. The next largest are `arc-task-review` (4,086), `arc-design-audit` (2,897), `arc-amend-design`
  (2,881), `arc-task-audit` (2,476), `arc-commit` (2,289) and `arc-errand` (2,178).
- _Approach:_ `arc route` prints the entry template for a section on request and refuses a malformed field with the
  grammar in its message. The skill keeps its two judgments, route now or capture and classify by fate, and one line
  for the command. Then look at the six other skills over 2 KB the same way: what is judgment stays, what is format
  or procedure moves to the command or the method it already names.
- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), at the Owner's direction. Entry `977bccc5` in
  `loadset-composition`'s inbound list carries the re-injection measurement.
