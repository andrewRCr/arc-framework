# Inbound

## Inbound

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
