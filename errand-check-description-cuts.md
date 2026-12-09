## Description

### `[ ]` **Confirm each check says what the rule says, then cut `DEV-RULES.PROJECT`'s descriptions of those checks**
- _Created:_ `2026-12-08`
- _Id:_ `a2bf4456`

- _Observation:_ The guidance audit classed 8.4 KB of this repository's `DEV-RULES.PROJECT` (27.1 KB, loaded at every
  session start and after every compaction) as prose describing what a check, lint rule or hook already does (line
  numbers at `2318da7624`):
  - § Quality Gates, what each check certifies, L8–28 (1,429 bytes);
  - § Size and complexity baseline, L29–55 (1,959);
  - § Test execution, L151–173 (1,847);
  - § Engineering Standards, the TypeScript rules that lint and the compiler enforce, L215–230 (1,087);
  - Markdown quality, L241–253 (732);
  - § Package-Project Sync, L283–301 (1,388), which ends "Pre-commit hooks catch the two mechanical failures of that
    rule".
  The audit read the rule text, not each check's failure output, so whether a failure explains itself is unverified.
- _Approach:_ for each passage, trip the check and read what it prints. Where the output already tells the session
  what is wrong and what to do, cut the passage to one line. Where it does not, move the explanation into the check's
  failure text, then cut. Keep any sentence that is a judgment the check cannot make. This file is project-owned, so
  the saving is to this repository's sessions, not to every installation.
- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), at the Owner's direction to route clear cuts.
  Entry `cad37fe0` in `instruction-optimization`'s inbound list lists the same passages.
