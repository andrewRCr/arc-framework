## Description

### `[ ]` **Keep entry lists readable when one entry is malformed: name it and list the rest**
- _Created:_ `2026-12-15`
- _Id:_ `fac194f7`

- _Observation:_ from about 1:51 to 2:09 pm CT on 2026-12-15, `arc inbox personal` refused on `main` (`a0b00e0cd5`)
  with `record-malformed` ("Invalid Hold entry value"), and every command's projection warned that its inventory
  missed records and left the inbox file out. Every session's inbox listing was blocked, and with it the inbox gates
  at generate-tasks, activation and verification. The cause was one entry, `6a4bf94d`, written from the
  `entry-field-bullets` Errand's checkout: a wrapped line of its Observation began with the Hold field's marker. That
  Errand's parser reads a field only from a line that holds it alone; the parser on `main` read the line as a live
  Hold field with an empty value. `guidance.ARC` rewrapped the entry (store `eaf4badf33`). The inbox is one shared
  record read by checkouts on different parser versions, so a writer ahead of `main` can save bytes `main` refuses,
  and one entry then blocks every reader. `shared-inbox-model`'s inbound `08b732bb` records the same shape for
  exact-entry settlement (PR #589 and a 09-19 recurrence); this is the read side.
- _Approach:_ read entry lists entry by entry, the personal inbox first (unit inbound lists share the parser). A
  malformed entry becomes a diagnostic naming its id, section and failing field, and listing and projection keep every
  other entry. An operation fails only on a malformed entry it addresses (a gate for that unit, a route or settlement
  of that entry) and reports the rest beside its result. Set aside: refusing a write that the parser on `main` would
  read differently, since a branch build does not carry that reader and it would need a design of its own. What that
  leaves: a newer writer can still save an entry `main` refuses, now one named entry until the writer lands or the
  entry is rewrapped, or one `main` misreads without refusing (a prose line read as a field with a valid value), which
  reading entry by entry does not catch; the `entry-field-bullets` fix removes today's trigger. Files: after
  `entry-field-bullets` merges (`lib/store/kinds/entry-fields.ts`, `lib/store/concurrency/entries.ts`); store
  concurrency code, so not for the Codex runner.
- _Captured during:_ `ci-cross-platform-hardening`'s activation, reported by `generate-tasks.CCPH`; routed by
  `project-manager.ARC` at the Owner's ask (2:18 pm CT, "we need to guard against it happening again - tell the PM").
