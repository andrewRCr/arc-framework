# Inbound

## Inbound

### `[ ]` **Let a write to an entry list refuse only the malformed entries it adds or changes**

- _Shapes:_ `Concurrency (entry-granular, slug-keyed operations)`
- _Created:_ `2026-12-21`
- _Id:_ `6948e252`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ after Errand `malformed-entry-isolation`, a list holding one entry its grammar refuses stays
  readable: listing, the projection, capture gates and session start keep every other entry and name that one. Every
  write to the list is still refused, naming the entry, until it is repaired. The store parses the whole incoming
  document before the write batch reads the stored version, so it cannot tell an entry the write adds or changes from
  one already stored. A newer writer can still leave such an entry for older readers, as on 2026-12-15, and then
  every route, removal and capture into that list waits on the repair.

- _Approach:_ inside the write batch, where the stored version is known, compare the incoming document's refused
  entries with the stored ones and refuse only those that are new or changed; keep stamping, the duplicate-Id check
  and entry merge from rewriting a stored refused entry's bytes. The settlement side stays in `shared-inbox-model`'s
  inbound `08b732bb`.

- _Files:_ `lib/store/ref/prepare-content.ts`, `lib/store/ref/write.ts`, `lib/store/ref/write-merge.ts`,
  `lib/store/concurrency/stamp.ts`, `lib/store/kinds/entry-list.ts`, and the inbox write paths that call `rowsInList`.

- _Captured during:_ Errand `malformed-entry-isolation`, set aside at its opening (Owner, 3:34 pm CT 12-15).

### `[ ]` **Name a set-aside entry in projection warnings and beside a refused capture gate**

- _Shapes:_ `Consumption wiring (the rot fix)`
- _Created:_ `2026-12-21`
- _Id:_ `1fe44ee2`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ after Errand `malformed-entry-isolation`, a list holding one entry its grammar refuses stays
  readable, and `arc inbox` and session start name that entry. Two readers still leave it unnamed. The store's
  listing read admits the record without a diagnostic, so the projection's warnings, which come from listing
  diagnostics, never mention it. A capture gate refused by a set-aside entry reports only that entry, though the
  reader has already found the readable matches and the other set-aside entries.

- _Approach:_ give the store's listing a diagnostic that warns without omitting the record, carrying each set-aside
  entry's identity, section and reason into the projection's warnings; let the refused gate result carry the readable
  matches and the remaining set-aside entries beside its refusal.

- _Files:_ `lib/store/ref/content-read.ts`, `lib/store/ref/codec.ts`, `lib/store/read.ts`,
  `lib/store/projection/inventory.ts`, `lib/inbox/listing.ts`, `lib/inbox/types.ts`.

- _Captured during:_ Errand `malformed-entry-isolation`, deferred at its first review pass.
