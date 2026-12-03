# Draft: inbox-publication-concurrency

- **Origin:** [internal]: minted at the 2026-12-02 inbox drain from `060195f5`.
- **Purpose:** Enforce the inboxes' and the Errand queue's concurrency at publication, so two sessions' writes never
  drop each other's entries and a drain no longer has to freeze Errand opens and closes.

- **State:** fresh. The captured concerns below are its whole content; nothing is derived yet.
- **Class:** `[TBD]`.

---

## Concerns

### Enforce inbox and queue concurrency at publication

Captured as `060195f5`.

- _Shapes:_ `` `src/lib/inbox/queue.ts`, `queue-storage.ts`, `removal.ts`, `partial-origin.ts`, ``

- _Observation:_ A drain's queue and inbox writes are guarded only by reads taken before them, which the
  inbox-drain-corrections Errand's review showed cannot close the races. The store merges a stale queue put, so two
  guarded sets with the same `expectedVersion` both publish and a raced set can publish part of its request beside a
  conflict; a routine set passes every stored queue conflict as `resolves`, settling disputes its caller never saw
  (Errand capture `bd4b7267`); a malformed queue's refusal carries no version, so an approved repair can overwrite one
  another session made; a partial Errand can claim a capture between the drain's roster read and its write, and
  removal admits the unchanged version; an Errand opened before entry IDs is matched by legacy selector, not listed
  title; a split's save keeps an edited row across a concurrent dismissal without a conflict (Errand capture
  `03f47f2f`); and on the backend that keeps state in checkout files, ID-based capture removal refuses, so a fold or
  mint cannot complete there.

- _Approach:_ Enforce the guards where the write publishes: a queue set refuses rather than merges against a
  superseded version, conflicts are kept unless a repair names them, a malformed queue's repair binds to the record
  observed, removal and moves check partial-Errand ownership at write time, legacy origins match by the selector close
  uses, an entry edit conflicts with a concurrent removal, and the in-checkout backend gets a defined completion.
  Flexibility: a lost-update guard cannot sensibly be overridden, since an override would reintroduce the lost write;
  conflict settlement can take an explicit override naming the conflicts it settles.

  `src/lib/store/concurrency/entry-merge.ts`, `drain-inbox.md` §§ 1, 2, 4 and 5; candidate home `shared-inbox-model`.

- _Captured during:_ the inbox-drain-corrections Errand's review (complete pass 1 and its fix check).

## Related

- `shared-inbox-model` § Concurrency builds on this unit; its inbound list holds a pointer entry.
- § Errand `27c114bc` (make `arc errand queue set` refuse a stale write) is queued as an Errand.
- The design comes after `cutover-tracked-state-removal` and `cutover-notes-removal`, which edit the inbox operands.
