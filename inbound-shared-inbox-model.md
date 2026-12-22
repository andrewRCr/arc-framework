# Inbound

## Inbound

### `[ ]` **Check repeated entry identities in the entry-list parser, so every reader refuses them alike**

- _Shapes:_ `Concurrency (entry-granular, slug-keyed operations)`
- _Created:_ `2026-12-21`
- _Id:_ `706437a4`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ a list whose entries all parse but repeat an identity reads three ways. `arc inbox` refuses it, since
  the listing checks identities itself; the store's listing read admits it, so the projection keeps the file; and
  session back-pressure counts both entries. Writes refuse it in the store's write check. Since Errand
  `malformed-entry-isolation`, the parser refuses a repeat only when it also sets an entry aside.

- _Approach:_ check repeated identities once in the parser for every list, keep the write check's wording, and drop
  the listing's own check; entries with no identity yet stay admitted where stamping supplies one.

- _Files:_ `lib/store/kinds/entry-list.ts`, `lib/store/ref/prepare-content.ts`, `lib/inbox/listing.ts`.

- _Captured during:_ Errand `malformed-entry-isolation`, deferred at its first fix check.

### `[ ]` **Keep a moved entry's Routed-from line and name a work-item source by slug**

- _Shapes:_ `Concurrency (entry-granular, slug-keyed operations)`
- _Created:_ `2026-12-21`
- _Id:_ `ed9be05e`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ on a move into a work item's inbound list (`arc route <id> --from <list> --to <work item>`),
  `entryForDestination` drops the entry's existing `_Routed from:_` line and writes the source coordinate, which names
  a work-item list by its UID (`7aac8ba0-… § Inbound`) rather than its slug; the old line's wrapped continuation
  lines are left stranded in the body. Reproduced on main at `611b8d61fa` with a scratch call to
  `entryForDestination`. Split from `6914631c`, whose Errand took only the descriptor-bullet field parsing.

- _Approach:_ keep the existing Routed-from line, or replace it whole, continuation included; when a move adds a
  line, name the source by slug, or record why the UID stays (it survives a rename).

- _Files:_ `lib/inbox/entry-text.ts`, `lib/inbox/receipts.ts`, `lib/store/kinds/entry-fields.ts` (`writeRoutedFrom`).

- _Captured during:_ Errand `entry-field-bullets`, guidance queue 2026-12-15 item 2.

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
