# ADR-042: Store the Errand as a Work Item

## Status

Accepted (2026-12-01)

Records the Errand's identity, lifecycle, inbox handling, and promotion in the ref-backed store model.

## Context

An Errand is ARC's lightweight wrapper for one self-evident concern. Under full branch protection, it runs on a
short-lived branch and lands changes through a pull request. Under partial protection, it lands changes directly on
the configured base branch. The two modes need different amounts of operational state.

[ADR-021][adr-021] gave Errands a Git-history and commit-footer record, following the completion rule in
[ADR-012][adr-012] Part 2. [ADR-027][adr-027] gave full-protection Errands a per-person identity record and kept
their lifecycle derived from the branch and pull request. [ADR-033][adr-033] retained that identity ref and used
a receipt on the committed work-unit meta to recover a promotion interrupted before settlement.

[ADR-035][adr-035] makes the store under Git refs authoritative for ARC's planning and operational state. A
full-protection Errand can hold inbox entries, close after its branch lands, or become a work unit. Giving it the same
project-scoped identity and history as a work unit lets the store preserve those entries and settle those transitions.
The pull request remains the source of merge status. The partial-protection path needs only the checkout's local marker
to bind an inbox entry during execution, and the base commit, when the Errand made one, for completion.

## Decision

Source paths in this section are relative to `packages/arc-framework/src/`.

1. **Full protection gives Errands and work units one work-item family.** Both types share a slug namespace and
   are keyed by UID at project scope. Each item has a lifecycle location and, once assigned, an owner. This replaces
   [ADR-021][adr-021]'s prohibition on `State` and its June 19, 2026 per-person state ref, [ADR-027][adr-027]
   item 3's identity record and placement at `refs/arc/user/{identity}/errands`, and [ADR-033][adr-033]'s retention
   of that identity ref for Errands.
2. **Full protection records the Errand's lifecycle and completion.** Closing archives the record and captures
   the landing commit when the Errand landed one. The archived record is the completion record. ARC still reads
   merge status from the pull request. This replaces [ADR-021][adr-021]'s rule that landing the commit fully consumes
   the Errand, its exclusion from planning-layer tracking, lifecycle, and archival, and its derived state and Git
   history tracking with the May 27, 2026 `standalone` footer. It also replaces [ADR-027][adr-027]'s opening Decision
   paragraph's Git-history tracking and item 2's derived lifecycle, and [ADR-012][adr-012] Part 2's commit-footer
   completion record for Errands in this mode.
3. **Full protection gives held entries a home in the Errand's description.** Starting from an inbox moves the
   entry into `errand-<slug>.md`, where it lives while the Errand holds it. An entry edited after the start reads it
   also stays in its inbox, as § Operational behavior describes. This replaces [ADR-021][adr-021]'s prohibition on an
   `errand-*` file and its rule keeping the goal in the inbox until completion. It replaces [ADR-027][adr-027] item 1's
   absence of durable context and its pause and resume from the branch diff and originating capture, and item 3's
   records-only ref. ARC projects the description and keeps the machine record in the store.
4. **Both modes give each person an ordered Errand queue of inbox references.** A queue member points to an entry by
   inbox and ID. Queuing claims nothing. This replaces [ADR-021][adr-021]'s prohibition on a queue.
5. **Promotion changes the work-item type in one store write under the same UID.** The write settles the record.
   The branch and checkout marker follow, and recovery reads the store's history. `promoteOrdinaryErrand` in
   `lib/errand/promote.ts` requires full protection. This replaces [ADR-033][adr-033]'s commit before settlement,
   its retention of the identity record until inbox settlement, and its use of the committed receipt as replay
   authority. The receipt still identifies the originating Errand generation during recovery.
6. **Partial protection uses the base-branch commit, when the Errand makes one, as its completion record.** The Errand
   has no stored work-item record, description, or lifecycle. Close verifies that the checkout matches the remote base
   and can also close an Errand that made no commit, which leaves no completion record. Start leaves an originating
   entry in the inbox. Close removes it at the version that start observed and reports `removed` in its JSON result. It
   keeps an edited entry and reports `retained`, or reports a missing entry as `absent`. Abandon leaves the entry in
   place. This replaces the clauses named in items 1–3 for partial protection and [ADR-021][adr-021]'s notes-synced
   origin entry. `openOrdinaryErrand` in `lib/errand/open.ts` supplies the observed version to the checkout marker.
   `settlePartialErrandAtRuntime` in `lib/errand/partial-settle-runtime.ts` passes it to `removePartialOrigin` in
   `lib/inbox/partial-origin.ts`. For an origin recorded by ID and version, that function calls `removeInboxEntry` in
   `lib/inbox/removal.ts`.

The work classes, [ADR-037][adr-037]'s record test for choosing between them, and the review path remain unchanged.

### Operational behavior

- **Start from an inbox.** `prepareErrandAdoption` in `lib/inbox/errand-adoption.ts` reads the queue and prepares
  removal of the starter's own queue reference to the named entry when present, at the version it read. The queue
  merges as an entry list (`chooseEntries` in `lib/store/concurrency/entry-merge.ts`), so in either mode a reference
  re-ranked after start reads the queue stays queued. In full protection, one batch opens the stored Errand, moves the
  entry into its description, and drops the reference, removing both at the versions start read. When the entry
  changed meanwhile, the inbox's entry merge keeps the changed version: the Errand holds the version start read, and
  abandon refuses the resulting ID collision with the `arc route` repair it names. In partial protection, the entry
  stays in the inbox and `completePartialQueueDrop` in `handlers/errand-entry-storage.ts` writes the queue change after
  the Errand opens. If that write is refused, start reports an error with the Errand open and the reference still
  queued. `setErrandQueue` and `listErrandQueue` in `lib/inbox/queue.ts` replace the whole queue and list it in rank
  order, respectively.
- **Close or abandon under full protection.** `prepareMutation` in `lib/errand/store-runtime.ts` places both records at
  `completed`, which includes them in the quarterly archive. A close proves either a merged pull request or an unchanged
  base. `resolveCloseChangeRequest` in `lib/errand/close-runtime.ts` uses pull-request proof for an Errand awaiting
  merge even when its branch equals the base. For an open Errand it uses unchanged-base proof when the Errand branch
  equals both the local and remote base, and otherwise looks for a merged pull request. `isCloseableOrdinary` in
  `lib/errand/close-locus.ts` admits only those two states, so a paused Errand resumes before it closes.
  `readCloseLandingCommit` in `lib/errand/close-store-landing.ts` supplies a landing commit only for the merged case.
  `retirementLinks` in `lib/errand/store-runtime.ts` stores it when supplied. An unchanged-base close has no landing
  commit, so an absent link alone cannot identify an abandonment. `copyArchiveEntries` in
  `lib/store/ref/write-archive.ts` archives the description with the closed record, and `runErrandCloseHandler` in
  `handlers/errand.ts` leaves the inbox untouched.
- **Return entries on full-protection abandon.** `prepareErrandReturn` in `lib/inbox/errand-return.ts` returns each
  entry to its previous list if that list is the project inbox or the abandoner's own inbox. All other entries go
  to the abandoner's personal inbox. An entry another open Errand holds stays with that Errand. A destination ID
  clash refuses the return and names the repair. The returns and retirement share a batch.
- **Retry promotion.** `createStorePromotionSteps` in `lib/errand/promote-store.ts` writes the new role at the
  version it read. A rerun of the same promotion finds the stored work-unit meta and uses its history to recover
  the Errand record and the exact commit at which to cut the branch. It completes the branch creation and switch
  as needed, and `settlePromotedOccupancy` in `lib/errand/promote-runtime.ts` settles the checkout marker. Recovery
  refuses if the caller lacks ownership, the target branch's created link is missing, or that branch points to
  a different commit.

## Consequences

### Positive

- A project-scoped UID keeps the item's identity and history through promotion. Archived records keep completion
  evidence with the Errand, including cases where landing changed the commit ID.
- Full-protection start moves the entry to its execution home atomically. Abandon can return it with its routing
  history, and partial close preserves edits made in the inbox after start.

### Negative

- Full-protection Errands now require store reads and writes to start and finish. A merged close depends on the
  host reporting the landing commit.
- The meaning of completion depends on branch protection. Full protection archives an Errand record, while partial
  protection records completion on the base branch when the Errand made a commit; a close without one leaves no
  completion record.

### Risks

- The promotion write can succeed before branch creation or marker settlement. A retry needs the original role
  history and a compatible branch and checkout.
- A partial start can leave a stale queue reference if the separate drop fails. A full-protection abandon can be
  blocked by a destination ID clash until the reported repair is made.

### Amendments

**Amendment (2026-12-29):** [ADR-053][adr-053] replaces two clauses for sessions that share one clone. Item 3 says that
an entry edited after the start reads it also stays in its inbox: a start now refuses an entry that changed. §
Operational behavior says that a queue reference re-ranked after the start reads the queue stays queued: the start now
takes its own reference off. Between clones, which meet only at a sync, both clauses still hold.

---

[adr-012]: adr-012-adopt-unified-user-directory-model.md
[adr-021]: adr-021-introduce-errand-work-class.md
[adr-027]: adr-027-refine-errand-model.md
[adr-033]: adr-033-retire-locus-records-derive-roles.md
[adr-035]: adr-035-keep-operational-state-in-repository-refs.md
[adr-037]: adr-037-decide-errand-boundary-by-record-test.md
[adr-053]: adr-053-let-an-entrys-place-say-what-was-decided.md
