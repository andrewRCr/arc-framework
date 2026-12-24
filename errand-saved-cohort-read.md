## Description

### `[ ]` **Read a cohort by name at a saved state without selecting every archived quarter**

- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `d1559072`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ session start's "State changes since handoff" note selects the entering unit's cohort by reading its
  name at the state the comparison ends on, which keeps the selection right when a cohort is removed, replaced or
  renamed after that state. A name read at a saved state selects every cohort ref and every archived quarter and reads
  the blobs in each, so it took 226–259 ms on the real store against 13–17 ms for a read bound to the cohort's UID,
  and it grows with archived work. Three faster selections built on a current read each missed a case (removal,
  same-name replacement, rename into the name).

- _Approach:_ make the ref store's name read at a saved state consult only live cohort refs (and archived quarters
  only when the name may be archived), or give the note an exact UID from the state it compares against; measure the
  note for a cohort unit before and after.

- _Captured during:_ the `session-start-unit-scope` Errand's review, on `compileStateFreshness`'s cohort selection.
