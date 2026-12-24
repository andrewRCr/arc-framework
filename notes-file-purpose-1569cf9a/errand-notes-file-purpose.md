## Description

### `[ ]` **Say what a notes file is for, and have cleanup leave one an outside reader can use**

- _Created:_ `2026-12-23`
- _Id:_ `3e63512e`

- _Kind:_ Improve
- _Area:_ Design-unit lifecycle

- _Observation:_ A design unit's notes should help someone who wants to understand the work: what was decided and why,
  what was tried and didn't work, measurements, and known limits. Most large ones read as session logs, and three pieces
  of guidance lead there. `strategy-work-organization` calls the file "free-form content", and no template or method says
  who reads it. `planning-review` keeps each pass's number, dispositions, fix-check findings, stop reason and scratch
  report paths in the notes, with nothing that takes them out once the review ends. `clean-design-unit` § Notes File
  Consolidation, which verification runs before closeout, says to "bias toward preservation", keep "chronological
  progression", and remove only exact duplicates, so the cleanup adds a contents table and leaves the log. The largest
  live notes file is 343 KB, about half of it planning-review history. The 44 finished units of 2026-q4 that have notes
  have a median of 61 KB, and the largest is 459 KB.
- _Approach:_
    - State the purpose and the reader once, where a session creating or adding to the file meets it, and point to it
      from the other places. `DEV-RULES.ARC` § Write for the reader already says notes describe what the work delivers,
      not the author's workflow; build on that and don't add to the always-loaded text.
    - In `planning-review`, keep the review's history in the notes only while its loop runs, so a session that lost its
      context can resume. When the loop ends and its stop reason is recorded, cut it to the decisions and their reasons.
      `arc review adversarial record` holds the approved passes. First confirm what the record lacks, such as fix-check
      rounds, and say what happens to it. `planning-review-records` later gives that history its own home.
    - Rewrite the notes cleanup for an outside reader: keep decisions with their reasons, rejected options, findings,
      measurements and limits; take out who approved what and when, review rounds, session events, scratch paths and
      file hashes. Drop "bias toward preservation".
    - In the task-list pass, take out session narration too. Task lines and their outcomes stay as written.
    - Finished units' notes stay as they are.
- _Captured during:_ a review of what design units record in their notes.
