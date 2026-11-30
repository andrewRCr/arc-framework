# Inbound

## Inbound

### `[ ]` **Make noninteractive user-note sync conflicts resumable after local save**
- _WU_Target:_ `sync-primitive-discipline`
- _Created:_ `2026-09-16`
- _Id:_ `4a991624`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Observation:_ `arc user sync -y` encountered concurrent local and remote notes movement during this multi-agent
  session, preserved the local save, and degraded to save-only because the noninteractive path could not resolve
  the conflict. The safe refusal is correct, but routine capture work was left without a direct continuation that
  can publish the already-preserved state once the competing update is reconciled.

- _Approach:_ define a typed, lossless continuation or canonical remedy for the save-only conflict outcome so an
  agent can resume from its preserved local state without rediscovering sync internals or repeating work. Compose
  the existing notes lock, reconciliation, and partial-publication evidence; do not auto-select an authoritative
  side or weaken conflict preservation.

- _Captured during:_ `planning-grooming-review-exemption` Errand queue maintenance, 2026-09-07.

### `[ ]` **Entry-aware union at push reconcile — resolve the same-commit notes wedge**
- _Created:_ `2026-07-18`
- _Id:_ `d05986dd`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: sync-primitive-discipline`), housekeep drain (2026-07-18);
  captured at FP wave-3 cell 5.2.b (deferred behind wave 4, surfaced at the Phase 7 pre-handoff audit,
  2026-07-17).
- _Concern:_ two machines saving divergent notes onto the **same** base commit — routine when both drain at the
  same `main` tip — cannot converge through any sanctioned verb. The push auto-reconcile unions manifests
  per-file and refuses on any same-path divergence (misreported as "the union produced an unparseable note"; the
  manifests parse fine), `arc user pull` refuses diverged refs, and `arc sync`'s paired push hits the same wall.
  The only exit is `arc user push --force` — destructive and contagious (the overwrite makes the other machine
  diverge in turn). No data loss, but a hard stuck state with no clean recovery. Root cause: the entry-aware
  `mergeCrossWuFile` machinery (union + tombstones + recency) that resolves exactly this divergence sits on the
  **load** path but is never consulted by the **push reconcile** (`mergeManifestContent`,
  `lib/user-sync/compaction.ts`), which does a structural manifest union and gives up on a per-file content
  collision rather than delegating to the entry-aware merge.
- _Fold-in:_ route the push-reconcile per-file collision through `mergeCrossWuFile` (entry-union + tombstones +
  the deterministic tie-break the `operational-state-docs` same-entry capture defines) instead of refusing. This
  is the structural half; Task 7.5 - `tasks-finalize-parallelism.md` is the guidance/messaging half; the three
  together harden notes merge. Files: `lib/user-sync/compaction.ts` (`mergeManifestContent`),
  `lib/user-sync/merge.ts` (`mergeCrossWuFile`). Weigh timing against `arc-backend` at grooming (git-notes is
  keep-the-lights-on).

### `[ ]` **A save from a stale base can resurrect deleted entries — no guard on the write**
- _Created:_ `2026-07-26`
- _Id:_ `9f1a14fe`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-26).

- _Observation:_ sibling of this WU's divergent-same-base concern, and distinct from it: **one** machine saving from
  a base that is merely _behind_. `runUserSave` writes a note from local disk with no check that the local ref is
  current — `notes-lock.ts` states the underlying `git notes add` "does its own unguarded read-modify-write on the
  notes tree with no old-value protection," and the lock only serializes same-machine concurrency. Divergence is
  detected at **push** (`branch-bounded-notes-export.ts:114`), after the note is written. So: a stale machine saves
  → a note with today's timestamp carries entries deleted elsewhere as _live_ → at merge, the defending tombstone
  is past its TTL → `isLiveTombstone` returns false, `merge.ts:151` skips it → **the deletions resurrect.**

- _Exposure:_ narrow but real — working outside `arc-session`, or declining its notes pull. Session-init's pull
  channel and `loadNeeded` dispatch are the only thing standing between a stale checkout and a silent resurrection.
  Staleness itself is harmless; **staleness plus an unpulled write** is the hazard.

- _Approach (fork, sized against the stop-loss rule):_ (a) cheapest — make the existing init-time drift surface
  louder for the behind-remote case, no new machinery; (b) a `refState` precondition on save, refusing or warning on
  `remote-ahead`, reusing the oracle the session-init probe already computes. Neither deepens notes plumbing; (b)
  converts a silent data-loss path into a stop.

- _Substrate signal (the more important half):_ per `RELEASE-GATES` § Git-notes verdict, a requirement that would
  deepen notes plumbing is a signal to **accelerate the substrate** rather than patch. This is that signal. The
  defect class is "blind read-modify-write from a stale base," which a real store makes structurally impossible via
  compare-and-swap on write — the verdict already characterises the current system as a "versioned, identity-scoped
  snapshot store," and `notes-lock.ts` names the missing CAS outright. TTL length and a save guard are stop-loss
  patches on a design already diagnosed as outgrown; record this as evidence for the acceleration argument, not as
  a reason to invest further in notes.

- _Captured during:_ `WORKING-MEMORY` prune follow-up, 2026-07-25 — traced while answering whether machines can go
  stale without breaking.

