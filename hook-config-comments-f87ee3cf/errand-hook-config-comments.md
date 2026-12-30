## Description

### `[ ]` **Keep a person's own edits when ARC sets up or updates hooks and skills**

- _Created:_ `2026-12-23`
- _Id:_ `ddafba2c`

- _Kind:_ Fix
- _Area:_ Setup and config

- _Observation, comments:_ `arc init` and `arc join` strip every comment from `lefthook.yml` or
  `.pre-commit-config.yaml` when they add ARC's hooks (`yaml.dump` in `lib/hook-integration.ts`), without saying so.
  Uncommitted comments are gone for good.

- _Skill copies:_ edited ones are overwritten without a warning by init, join and both reconfigures, and Git ignores
  them, so nothing restores them. The warning that does exist fires on untouched copies.

- _Skill copies a switch deletes:_ `arc join --reconfigure` clears the folder of a tool this clone recorded by name,
  edited copies included, without saying so. ARC keeps no record of what join last wrote, so it can't tell an edit from
  a copy another version installed. It also clears a folder the tool gained after joining, such as a `.codex/skills`
  someone made by hand, where ARC never wrote anything. Reproduced on 2026-12-28.

- _Ignored files:_ edits to an installed ARC file that Git ignores pass the update's check for uncommitted changes
  (`findUncommittedPaths` runs without `--ignored`) and are replaced or merged in place.

- _Tools:_ an update writes skills for the manifest's tools rather than the clone's, and rewrites the tracked ignore
  block for them, so another person's copies go stale and show as untracked until a plain `arc join`. No command
  changes the manifest's tools.

- _Approach:_ edit the YAML in a way that keeps comments, or print the lines to add; compare a skill copy with what
  ARC last wrote before replacing it; include ignored files in the check.

- _Captured during:_ a read-through of installation and updates. Read in the code on 2026-12-23, not reproduced:
  reproduce it before fixing.
