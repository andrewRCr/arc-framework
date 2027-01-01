## Description

### `[ ]` **Put a unit's kept review files only in that unit's own checkout**

- _Created:_ `2026-12-29`
- _Id:_ `2d35b576`

- _Kind:_ `Improve`
- _Area:_ `Storage and sync`

Everyone who opens a checkout waits while ARC copies every unit's kept review files into it, and the wait grows with
each planning review.

- _Observation:_ planning reviews keep every prompt and report under the unit's personal scratch folder, and each
  checkout gets a copy of all of them, finished units' included. On 2026-12-29 that was 984 files and 12 MB in every
  checkout, 683 of them for finished units, up from 778 on 2026-12-22. Writing them took between 0.7 and 5.5 seconds in
  the checkouts opened that day, errands' included. It grows with every planning review, which `DEV-RULES.PROJECT`
  § Cost at scale rules out for a refresh.

- _Approach:_ lay `scratch/work-unit/<slug>/` only in the checkout that holds that unit, and in the primary while no
  checkout does. Every file stays in the store. A file a checkout no longer shows must never read as deleted, there or
  in an older build. Say how someone reads a finished unit's files. Test that opening a checkout writes the same number
  of files as finished units are added.

- _Not here:_ how long the files are kept, and what removes them (`planning-review-records`' inbound `f251ab68`).

- _Captured during:_ timing `arc start`.
