## Description

### `[ ]` **`arc route` truncates a multi-line `_Shapes:_` value**

- _Created:_ `2026-12-22`
- _Id:_ `9a76189f`

- _Kind:_ Fix
- _Area:_ Errands and inbox

- _Observation:_ `arc route --to <unit>` treats `_Shapes:_` as a managed single-line field. An entry passed with a
  `_Shapes:_` bullet wrapped over two lines was stored with only its first line as the field, and the continuation was
  left as an orphan line below the stamped fields. Seen on 2026-12-08 routing entry `f0f5c973` to `query-cache`; the
  field was rewritten by hand to one line.

- _Approach:_ refuse a multi-line `_Shapes:_` with a remedy, or join its continuation lines before stamping.

- _Captured during:_ `store-cross-call-sharing` draft-design.
