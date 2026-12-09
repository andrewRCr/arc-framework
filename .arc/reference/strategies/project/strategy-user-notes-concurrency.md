# User Notes Concurrency Strategy

The per-identity notes lock serializes a read-modify-write of an identity's personal state that cannot carry a native
expected-version check, or whose plan must not change between its read and its write. **Every holder takes the lock
through `getNotesLockPath` and `lib/advisory-lock.ts`, and holds it from the read that decides a write through that
write** · `[invariant]`. The one exception is a holder whose write goes through a writer that takes the lock itself:
it releases its hold before that write, the writer checks the expected version inside its own hold, and a version
conflict replans under a fresh hold, up to a bounded number of attempts, then refuses.

Consult this strategy before adding or changing a holder of the notes lock.

## The Lock

- **Lockfile:** `.notes.lock` in the identity's internal directory under the repository's Git common directory,
  `<common dir>/arc/user/{identity}/.internal/` (`lib/user-sync/notes-lock.ts`), so every checkout of a clone
  shares one lock per identity.
- **Primitive:** the advisory lock in `lib/advisory-lock.ts`, an exclusive-create lockfile that records the holder's
  PID, acquisition time, and a per-acquisition token. It cannot be re-entered: a second acquisition waits, even
  from the process that holds it, so a holder releases its hold before calling a writer that takes the lock itself.

## Holders

- **The reference reconcile's store arm** (`handlers/user-reference-store.ts`) prepares its plan once, then validates
  and applies it under the lock, the same lock its scratch moves take.
- **The reference reconcile's legacy arm** (`handlers/user-reference-legacy-store.ts`) holds the lock while it reads
  and replans. Each backend write still guards its own expected version; a version conflict replans under a fresh
  hold, and the third consecutive conflict returns the refusal (`lib/store/personal-mutation.ts`).
- **`arc rename`'s in-repo workspace move** (`lib/work-unit/rename-user-workspace.ts`) moves a work unit's
  per-identity workspace directory under the lock, so the move serializes with the lock's other holders. A writer that
  does not take the lock is not excluded: the workspace seeding (`commands/user/open.ts`) that worktree scaffolding and
  a work unit's move into an active location run writes there without it.
- **The `locks.notes` port** (`lib/store/default-store-ports.ts`, bound per identity by
  `lib/store/personal-command-store.ts`) serves the in-repo store's whole-file personal writes
  (`lib/store/in-repo/personal-write.ts`): they read every target, refuse a stale expected version, and apply the
  batch inside one hold.

## Stale-Lock Break

A lock is broken only when its holder is provably abandoned; a live or unreadable holder is waited on, never evicted.
Breaking `.notes.lock` is itself serialized by a secondary exclusive-create break-lock. The breaker re-reads the main
holder while holding the break-lock, unlinks only when the stale holder record is unchanged, and then re-races the same
exclusive create, so concurrent breakers converge on one holder. Release verifies the holder's PID and token and never
drops a same-process sibling's acquisition.

## Accepted Residual

- **Break-lock residual:** a stale break-lock can itself be broken. That re-admits the stale-break race one level
  down, but only across the tiny read/unlink/release section. A kernel-released `flock` style primitive is the
  upgrade path if this residual ever bites.

## Review Checklist

When reviewing a holder of the notes lock, ask:

- Does the read that decides the write run inside the same hold as the write? Only where the write goes through a
  writer that takes the lock itself does the hold end before it, with that writer checking the expected version.
- Does it take the lock through `getNotesLockPath` and `lib/advisory-lock.ts`, never through a lockfile of its own?
- Where a backend write also checks an expected version, does a conflict refuse, or re-read and replan, rather than
  write a stale plan?
- Does it release the lock on every path, failure included?

---
