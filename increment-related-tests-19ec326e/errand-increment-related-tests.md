## Description

### `[ ]` **Have `arc check increment` run the increment's related tests, retiring the two-command recipe**
- _Created:_ `2026-12-08`
- _Id:_ `e61f3900`

- _Observation:_ `DEV-RULES.PROJECT` § Increment feedback (1,657 bytes at `3803f2b580`, always loaded and read again
  after every compaction) tells each session to run `arc check increment` and then
  `arc check run test:changed test:e2e:local --changed` at every increment boundary, with when to add
  `test:integration:content --range`. It is the most-used always-loaded rule the guidance audit measured: named in 49
  of 56 sessions, with `arc check increment` run 2,441 times in 50 sessions and `arc check run` 1,347 times in 34. The
  second command is a fixed follow-on of the first.
- _Approach:_ `arc check increment` requests the related unit and local E2E feedback itself and reports it as feedback,
  so the passage shrinks to the judgment it holds (when a wider run is worth its cost). A different mechanism from
  `90b30429`, which is about which unit tests a Markdown-only change selects; the two could land together.
- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08); placed here by `project-manager.ARC`, which ranks it.
