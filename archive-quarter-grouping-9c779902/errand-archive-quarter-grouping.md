## Description

### `[ ]` **Group an archive quarter's entries once, instead of rescanning them for every folder**

- _Created:_ `2026-12-28`
- _Kind:_ `Improve`
- _Area:_ `Storage and sync`
- _Waits on:_ `baaa3168` (the archive-read-bounds Errand edits the same file)
- _Id:_ `3f4ee1e2`

People syncing a busy project face longer archive scans late in a quarter because ARC rereads the quarter's whole file
list for every folder.

- _Observation:_ `archivedFolders` (`lib/store/ref/archive-read.ts`) lists a quarter's folders, and
  `decodeArchiveFolder` then filters the quarter's whole entry list once for each. The time grows with the square of
  the work finished in the quarter. One call, in memory with synthetic folders of 6 files (median of 15): 7 ms at 184
  folders, 32 ms at 368 and 154 ms at 736. This project's fourth quarter of 2026 held 293 folders and 2,097 files.
  About a dozen callers use it, sync among them, and most call it once for each family. A new quarter starts small, so
  the cost matters most to a busy project late in a quarter.
- _Approach:_ group the entries by folder in one pass, then decode each folder from its own group. Keep the folder
  order, the diagnostics and the decode memo's keys as they are. Test that the entries examined grow in step with the
  folders, by counting and not by timing.
- _Captured during:_ the review of `autonomy-levels`' amended spec (finding F16).
