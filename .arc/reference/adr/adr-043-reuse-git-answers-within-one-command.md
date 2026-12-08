# ADR-043: Reuse Git Answers Within One Command, Never Across Commands

## Status

Accepted (2026-12-08)

## Context

ARC answers most questions about a repository by starting a Git process: it reads a store record, lists the store's
ref tips, resolves the checkout's Git directories or reads a remote's URL. On Linux each start costs a few
milliseconds; on Windows process creation costs far more, so the same count of starts bounds a command's time there.
One `arc status --session-init` started 2,564 Git processes in this repository, most of them ordinary store tip
listings that two per-item loops repeated for each item they read. A Markdown fix resolved the checkout's two Git
directories again for every path it validated.

Many of those starts repeat an answer the command already had. Whether reusing one is safe depends on what could have
changed it since and on what the read is for, and without a stated rule each reader decides that for itself. The
forces are:

- **Movement detection.** Some reads exist to notice change: revalidating acquired records before a write, observing a
  base or head endpoint, re-reading under a held lock. Served from an earlier answer, they detect nothing.
- **The command's own writes.** A fetch, a ref update, a configuration or replace-ref write changes answers in the
  middle of the command.
- **Other processes.** Another process can change the repository during a command. Outside its locks, the store's
  per-call operation scope already accepts that a remembered configuration answer can miss such a change.
- **Lifetime.** An answer held in module state, keyed by an executor instance or reached through an ambient context
  can outlive the command that read it, or serve another command in the same process. Identity falls back to
  `user.name`, so a longer-lived identity answer could serve the wrong person.

The alternatives considered for the per-item store loops:

- **Keep every read fresh.** Correct, but per-item loops start Git processes in proportion to their item counts.
- **One `Store.list` per loop.** A listing covers exactly one record family, while revalidation guards personal,
  work-item and lineage records together.
- **A store that remembers its tip capture for the whole command.** No caller changes, but every read in the command
  would silently see its starting state, and revalidation would need a bypass.
- **Snapshot lookups (`lookup` with `asOf`).** Each still reads the saved manifest and its objects, so a loop of them
  still starts processes per item.
- **Callers building their own indexes from listings.** Each would re-implement the lookup rules the store owns.
- **Revalidation through `changes` on the acquired records.** It needs a starting state version the callers do not
  hold.
- **Required batched members on every store.** Every wrapper and view would need a batched form of its own, and each
  that pins, observes or retries reads would need per-item semantics written for it.
- **A batch that returns per-item failures as results.** A thrown failure instead fails the whole batch, and the caller
  runs its per-item loop again. That costs only on failure, and a refusal before the failing item still surfaces with
  its recovery.
- **A fallback that reads every item before interpreting any.** The per-item loops stop at the first refusal, and a
  later read can pull history and write notices the loop would never have reached.

Other reuse considered and declined, or left to a later decision measured on its own:

- **Answers held across store calls or across commands in memory.** A process-wide or executor-keyed cache would serve
  one command's answer, identity among them, to another. A cache that every store write invalidates is cross-call
  sharing; it, one store operation scope per command, and one `update-ref --stdin` session kept across a store
  operation's transactions are left to a later decision. A retained update process keeps the configuration it started
  with, so a hook path changed between transactions is not seen.
- **Identity once per store instance.** A store instance can outlive one command, and identity falls back to
  `user.name`, so a longer lifetime could serve another command's identity. Identity stays resolved once per public
  store operation.
- **A review response port's outcome listing held across reads.** Review records are also committed to the store
  outside the ports, so invalidating on port writes would miss them.
- **Repeated immutable reads in the review paths.** Left to the redesign that removes the code they sit on.
- **One common-state publisher per local review command.** It saves a few starts per command, and each form of it left
  a reachable composition uncovered.
- **Capture reuse in the store's write paths.** No capture site is guarded on every branch: a write that finds its
  captured value already current returns without a transaction, so a compare-and-swap on the write branch protects
  nothing on the other.
- **A command-wide answer to whether Git supports `merge-tree --write-tree`.** Its probe answers `false` alike for a
  Git without the form and for a failed execution, so a shared answer could carry a transient failure across a command.
- **Shared history walks and batched personal alias lookups at session start.** Each still costs one walk or lookup per
  record; both are counted, so a later decision has the numbers.
- **The store test suites' remaining cost.** Building each slow fixture once per file was chosen, as a test-organization
  choice. Fewer migration steps (each step is a durability point) and blob staging (a step writes at most one blob)
  were declined, and per-file time limits are set from measured durations elsewhere.

## Decision

We will reuse a Git answer within one command and never across commands. This governs answers a command holds in
memory.

1. **Reuse.** An answer read once may serve later reads in the same command only when no write the command makes can
   change it. The command's own fetch, ref, configuration or replace-ref writes drop the answers they can change. A
   holder may share a read still in flight with a later identical read. A read that fails is not kept, so a later read
   tries again.
2. **Accepted staleness.** Within one command, a reused answer may miss another process's change that the command
   does not read in order to detect movement: an object answer may miss a replace-ref or shallow-history change, or
   the object's removal by Git's automatic garbage collection, after which a read of its content fails as it does
   today. For configuration, the staleness the store's per-call scope accepts outside locks extends from one call to
   one command.
3. **Always fresh.** A read whose purpose is to detect movement is never served from an earlier answer: revalidation
   of acquired records, every read in a movement check or endpoint observation, re-reads under a held lock or after
   the command's own write, and the ref captures that store decisions act on. An object read made while a review lock
   is held is never served from an earlier answer, whenever that answer was read.
4. **Exact forms.** An immutable answer is keyed by repository, every argument (global options included) and every
   execution option that changes it. A diff never qualifies: its rename detection and path quoting follow later
   options and configuration.
5. **Where an answer lives.** A reused answer is held by an object whose lifetime is one command or less: the reader's
   own call, or the store operation scope of one public store call. It is never held in module state, keyed by an
   executor instance, or reached through an ambient context.
6. **Batched point reads.** The store contract ([ADR-035][adr-035]) offers two optional reads, `readMany` and
   `lookupSlugs`. Each answers every item, in input order, with the result its single read or slug lookup would give,
   within one store operation. The items that need the store's tips share one tip listing per attempt, listed again
   only when a listing is torn; a live work-item or cohort UID reads its own ref instead, and an item refused for
   missing conflict evidence takes the extra listing its single read takes. `lookupSlugs` matches every slug against
   one lookup capture. A thrown failure fails the whole call, and the caller runs its per-item loop. A store or view
   that changes, pins, observes or retries a point read or slug lookup does not offer them, so its callers read item
   by item.

The process-level lookup cache, which reuses parsed lookup metadata for tips that have not moved, and the per-executor
answer to whether Git supports `merge-tree --write-tree` are outside this decision and unchanged. So is an index
persisted across commands and validated against the current tips before use.

## Consequences

### Positive

- Session start's two per-item reconcile loops, one resolving the current work unit's alias candidates and one
  revalidating acquired records, no longer scale their Git starts with their item counts: each reads its items in one
  batched call. In a fixture of 200 work units, `arc status --session-init` fell from 845 Git processes to 578; its
  history walks and personal alias lookups still cost one read per record.
- One rule decides every later reuse, so a reader that wants to share an answer cites it rather than re-arguing
  freshness.
- Readers that detect movement stay correct without a bypass: nothing they read is served from an earlier answer.

### Negative

- A batched read promises answers from a shared tip listing, not one committed store state: on the files ref backend a
  listing can see a multi-ref transaction half-applied. Writes keep binding what they acted on through their
  record-version observations.
- Each store wrapper must decide whether to offer the batched reads. One that leaves them out returns its callers to
  per-item reads without failing anything; the savings are pinned only where tests count a path's Git processes.
- Reads this rule leaves unshared, across store calls within one command and across commands, still start their
  processes.

### Risks

- A new reader can reuse an answer this rule keeps fresh; nothing enforces the always-fresh list mechanically.
- Whether a wider store scope, or an index persisted across commands, pays for itself is unmeasured; either is a
  decision of its own.

---

[adr-035]: adr-035-keep-operational-state-in-repository-refs.md
