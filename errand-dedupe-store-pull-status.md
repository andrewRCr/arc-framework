## Description

### `[ ]` **Write each notice once in an incomplete pull's status warning**

- _Created:_ `2026-12-22`
- _Id:_ `767bf3a1`

- _Kind:_ Fix
- _Area:_ Session start and status
- _In the personal inbox since:_ `2026-12-21`

- _Observation:_ When a store pull ends incomplete (a read source failed) but still applied a merge that raised a
  notice, `pullStoreStatus` writes the notice twice: once inside the incomplete pull's summary, which
  `describeStorePull` builds from each notice's condition and remedy, and again as its own `pull-notice` warning. It
  shows on a successful `arc status --fetch`, and since `store-cross-call-sharing` also on a command a move stops, which
  renders the same way.
- _Approach:_ Leave the notices out of the incomplete summary that status renders, or drop the separate warnings for a
  pull whose summary already carries them; either changes the success path's output and its tests.
- _Captured during:_ `store-cross-call-sharing` Task 6.R6, approved for capture 2026-12-17.
