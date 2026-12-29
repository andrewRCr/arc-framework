## Description

### `[ ]` **Make updates merge against the text a project really started from**

- _Created:_ `2026-12-23`
- _Id:_ `e0142af0`

- _Kind:_ Fix
- _Area:_ Setup and config

- _Observation:_ `arc update` merges a file a team may edit against `pristine.json`, which Git ignores, and nothing
  compares it with the manifest's hash (`planUpdate`, `mergeFileContents`). So, after an update is undone with Git or
  a branch with an older manifest is checked out, the next update from the same package keeps the old text of each
  such file and says "unchanged".

- _When someone else ran the last update,_ this checkout's base is behind: the next update can put conflict markers in
  a file nobody edited, or replace one the team had put back to older wording on purpose.

- _A conflict settled in the team's favor comes back at every update,_ because `applyMerge` keeps the old base. `arc
  init --reconfigure` from an older CLI puts older files back with no warning, offers newer files for deletion and
  stamps the lower version, which disarms the update's own refusal (`runReconfigure`).

- _Approach:_ treat a base that doesn't match the manifest as missing; record the settled text as the new base; refuse
  a reconfigure from an older version. Test each path.

- _Captured during:_ a read-through of installation and updates. Read in the code on 2026-12-23, not reproduced:
  reproduce it before fixing.
