## Description

### `[ ]` **Read `arc-config.yml` once per hook run instead of starting several programs for each setting**

- _Created:_ `2026-12-23`
- _Id:_ `4340a8c8`

- _Observation:_ `arc_config_get` in `arc-lib.sh` runs `grep`, `head`, `cut` and up to four `sed` processes for every setting. The pre-commit hook reads about eight settings, and the other hooks read theirs the same way. On a busy Windows desktop, a commit of ten files still took 16 seconds after the staged files were read in batches; a line trace put about 4 of those seconds in these reads and about 9 in the hook's ARC commands.

- _Approach:_ read the file once into memory when the library is sourced and answer each setting from that, in shell that also works on bash 3.2. Keep each value's reading exactly as now: comments, quotes, an empty value counting as absent, and the first match winning. Measure the ten-file commit on Windows before and after.

- _Files:_ `packages/arc-framework/arc/system/.internal/scripts/arc-lib.sh` and its `.arc/` copy, with the manifest.

- _Captured during:_ the Errand `hook-staged-file-batches`.
