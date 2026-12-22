# Inbound

## Inbound

### `[ ]` **Isolate exact-entry inbox settlement from unrelated malformed entries**
- _WU_Target:_ `shared-inbox-model`
- _Created:_ `2026-09-16`
- _Id:_ `08b732bb`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Observation:_ Closing PR #589 cleaned the merged Errand's refs, then refused its origin-capture settlement because
  two unrelated Work Unit captures carried an Errand-only `_Disposition: route-on-drain` field. The intended entry
  remained recoverable, but completion required manually correcting foreign captures and confirming the now-foreign
  retained generation. One malformed entry can therefore interrupt an unrelated lifecycle transition after partial
  cleanup.

- _Approach:_ Make exact-entry settlement validate and mutate only the addressed capture while preserving unrelated
  entries byte-for-byte. Surface malformed foreign entries as separate diagnostics without poisoning the target
  operation. Settle transaction ordering so ref cleanup cannot precede a capture failure without an ordinary
  idempotent retry path; coordinate the analogous shared-ledger recovery constraints in
  `identity-conflict-recovery` without conflating the two stores.

- _Captured during:_ `make-self-mutating-correction-drives-hand-off-a-fresh-dev-build` post-merge close, 2026-09-11.

- _Additional routed recurrence:_ **Exact-entry settlement still aborts a lifecycle transition after partial
  cleanup** — `USER-INBOX § Work Unit`, housekeep drain (2026-09-19).


- _Relation:_ a second instance of this WU's existing entry "Isolate exact-entry inbox settlement from unrelated
  malformed entries", which recorded the PR #589 occurrence. Recurrence evidence only; the approach there stands.

- _Observation:_ `arc errand close delivery-entry-input-shape` reaped the merged Errand's refs, then refused its
  origin-capture settlement because an unrelated § Errand capture carried a descriptor ahead of its
  `_Disposition:_`. Completing required correcting the foreign entry and re-running with
  `--confirm-foreign-generation`, exactly the #589 shape. Two properties the earlier instance did not establish:
  the trigger is not specific to a retired `_Disposition: route-on-drain` field — any displacing descriptor does
  it — and the ordering hazard survived #589, so ref cleanup still precedes capture settlement.

- _Note:_ the refusal's legibility half shipped separately (PR #651); it now names the offending descriptor. That
  shortens recovery but does not address the transaction ordering, which is this WU's half.

- _Captured during:_ the `delivery-entry-input-shape` errand close, 2026-09-18.

### `[ ]` **Reopen promote-by-default under parallelism-GA shared-file churn**
- _Created:_ `2026-07-20`
- _Id:_ `dbb04a6f`

- _Routed from:_ parallelism-GA operating review and housekeep drain (2026-07-20).
- _Evidence:_ the tracked project inbox has become a multi-writer hotspot under three to six parallel work units plus
  recurring errands. Its churn cost now exceeds the value of draining homeless atomics out of the identity-global
  user inbox, and entries become less actionable when moved sight unseen into a shared file.
- _Interim posture:_ evacuate `ATOMIC-INBOX`, prohibit new promotion into it, and let explicitly held atomics remain in
  `USER-INBOX` until this WU supplies a concurrency-safe project surface. The prohibition lifts on the capability, not
  merely this WU's merge: the replacement must be non-hotspot storage or an earlier materialized project-inbox model
  aligned with `operational-state-docs`, `local-mode`, `arc-backend`, and storage evolution.
- _Grooming decision:_ re-evaluate the draft's diagnosis that rot is only a missing-consumer bug. Preserve the semantic
  need for durable project-scoped tenure, but do not preserve a tracked shared file as its assumed implementation.

### `[ ]` **Multi-entry errand drain only tombstones the `--from-inbox`-adopted capture**
- _Created:_ `2026-07-18`
- _Id:_ `fd0b2f6e`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: shared-inbox-model`), housekeep drain (2026-07-18);
  captured during FP wave-4 burn-in (2026-07-17).
- _Concern:_ the CI-billing errand (PR #281) executed **two** inbox captures — "Cut CI billed minutes" (adopted
  via `--from-inbox`) and "Wire ci-defer-heavy awareness" (folded into the same errand's scope, commit
  `726ba38b`). At close, only the adopted entry landed in `## Removed:` with a tombstone; the second vanished
  from `USER-INBOX` with **no tombstone**. No outcome lost (both shipped), but the removal was untracked — a
  tombstone-free disappearance is exactly the shape that reads as silent loss on inspection.
- _Fold-in:_ first confirm the mechanism vs. operator error — did the executing agent drop the second entry via
  `arc user inbox-remove` (which should tombstone) or a raw file edit (which wouldn't)? If the former, the drop
  path has a tombstone gap; if the latter, the lesson is "always route removals through the verb." Either way an
  errand carries a single inbox back-pointer (`origin`), so a drain that executes N captures auto-drops only 1 —
  the N>1 case needs either explicit multi-adopt or a documented remove-the-siblings-via-the-verb step.

### `[ ]` **Give disciplined drains machine-readable lane provenance**
- _Created:_ `2026-07-13`
- _Id:_ `5f716d38`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-13); captured after PR #221 was classified as
  reviewed despite being a disciplined routing PR.
- _Concern:_ settle a machine-readable drain provenance/attestation shape, then let reviewed-lane classification
  consume it without baking inbox paths or mutable labels into provider policy. Coordinate the eventual shared
  inbox rename so path churn cannot silently regress classification.

### `[ ]` **Make inbox-to-stub routing interruption-safe**
- _Created:_ `2026-07-15`
- _Id:_ `2132212c`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-15); captured during wave-3 housekeep routing
  PR #255.
- _Concern:_ A ten-entry housekeep batch required ten hand-authored destination writes followed by ten sequential
  `arc user inbox-remove` calls. The workflow describes each pair as a move, but no primitive binds the tracked
  destination and the notes-backed source: interruption can leave duplicate entries, and removing the source
  before the grooming PR merges can strand the only routed copy on an abandoned branch. Define the drain's
  idempotent cross-store move protocol and recovery states — prefer an explicit pending-route/finalize-or-heal
  shape over two-phase commit: retain enough source or receipt state until the destination commit is durably
  landed, make retries no-op-safe, and reconcile copied-but-not-removed and removed-but-not-landed outcomes.
  Consume `operational-state-docs`' paired managed add/remove primitives and `arc-backend`'s established
  eventual-consistency-plus-heal posture rather than duplicating either substrate. Scope: design-bearing drain
  semantics plus CLI/record support and failure-path coverage; this WU owns routing/re-home semantics, while OSD
  owns deterministic entry I/O and arc-backend supplies the long-term cross-store consistency contract.

### `[ ]` **Take the routing-disposition rubric as the one `route-discovered-work` method**
- _Shapes:_ `` its § Routing disposition (over-routing / under-execution), its references to an `assess-wu-target` ``
- _Created:_ `2026-10-09`
- _Id:_ `af4869c6`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).

  method family there and in § Consumption wiring item 4, and the aging-enforced retain in § The retention line.

- _Observation:_ `inbound-routing-method` settles the rubric this stub hands it: a four-test disposition gate — still
  live, Errand-shaped stays an Errand, coupling (`_Shapes:_`), scope boundary (`spec-inbound-routing-method.md` D2).
  Test 2 sends an Errand-shaped concern to the execute lane whatever its target's horizon, which covers the
  under-execution failure, so the horizon test becomes an advisory to the Owner rather than a gate. It ships as one
  method, `route-discovered-work`, not an `assess-wu-target` family (D9). The aging-enforced retain is the
  `USER-INBOX` analog of its re-triage at touch (D5).

- _Approach:_ point the references at the one method and the advisory horizon test.

- _Captured during:_ `inbound-routing-method` draft close, 2026-10-07.

### `[ ]` **Run the discovery-at-start sweep through the routing method's existing doors**
- _Shapes:_ `§ Consumption wiring item 4, the Discovery-at-WU-start sweep, which "may land via`
- _Created:_ `2026-10-09`
- _Id:_ `8452d556`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).

  `inbound-routing-method`'s `assess-wu-target` family".

- _Observation:_ the sweep runs in the starting work unit's checkout. `inbound-routing-method` gives it existing
  doors rather than a new one: an item the work unit's own change already covers is pulled in without the gate,
  anything else it brings into that work unit takes the owner's-pass door, and anything it would change in a sibling
  stub follows the until-the-flip writer line — only a routing change off the base writes another work unit's draft;
  otherwise a pre-routed capture goes (`spec-inbound-routing-method.md` D2, D8, D9). Whether to keep
  the sweep, and where it sits, stays this stub's call.

- _Approach:_ if kept, call `route-discovered-work` once per candidate entry with those doors.

- _Captured during:_ `inbound-routing-method` draft close, 2026-10-07.

### `[ ]` **Let a session ask for the next queued Errand of its kind**
- _Shapes:_ `the decision its buffer entry "Re-base the shared-inbox model on the storage contract's inbox and Errand`
- _Created:_ `2026-10-09`
- _Id:_ `1ff5b3d5`

- _Routed from:_ Owner direction at the housekeep drain (2026-10-09), routed directly.

  decisions" leaves here: how a session and its person agree the Errand queue and how the next Errand is offered
  from it.

- _Observation:_ the Owner runs design-nuanced Errands with one model family and routine, mechanical ones with
  another, in two concurrent sessions over one Errand queue — a preference many people hold about which models they
  trust with which work. The queue is one ordered list with nothing to select on, so the split rides queue order and
  a stop title handed to the routine session: it runs `arc-session --errand --next` until it reaches the first
  design-nuanced title. Before the flip two gaps sit beside it: no verb takes an entry off the queue short of running
  or abandoning its Errand, and the next offer does not skip an entry whose Errand is already open.

- _Approach:_ a binary label on each queued Errand — design-nuanced or mechanical; names to decide — set when the
  drain queues the entry, and a filter on the next offer so each session asks for the next of its kind. Keep it
  forward-compatible with the storage contract's Errand queue (`spec-storage-contract.md` D6, D11): the queue is
  entry-ID references, set whole through `arc errand queue set` and merged by entry, and the next offer takes the
  first entry a start would accept. The label is then either a queue-member field, where a re-label on both sides is
  a same-entry clash, or an entry field the offer reads; decide which beside how the next Errand is offered. The
  contract already closes the two pre-flip gaps: setting the queue whole removes a member, and starting an Errand
  moves its entry out of the inbox, one live Errand per entry. Neither earns a pre-flip fix.

- _Boundary:_ the person chooses the model; ARC records the label and filters on it, and never selects a model.
  Running sessions in parallel also needs each session's compaction seed bound to its own working checkout —
  evidence routed to `recovery-hardening`.

### `[ ]` **Give USER-INBOX a managed amend path so enrichment does not bypass the write lock**
- _Created:_ `2026-09-19`
- _Id:_ `69bd952c`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-09-19).

- _Observation:_ the managed inbox surface is `inbox-mark-execute-bound` and `inbox-remove` — mark, order, and
  delete. There is no verb that amends an existing capture. Enriching one (adding observations to a live entry,
  which grooming asks for routinely) therefore has to be a raw whole-file rewrite, outside the serialized path
  that `inbox-writer.ts` documents itself as running inside ("one exact entry mutation in a lock-serialized inbox
  batch"). On 2026-09-19 this session appended to a Work Unit capture by direct edit while the primary session
  concurrently closed two shipped Errands, which removes their originating captures. Both survived on
  interleaving alone. The file is gitignored, so a lost write leaves no diff, no history, and no recovery.

- _Not a defect in the managed path:_ the lock is real and the managed verbs use it. The gap is that the managed
  surface does not cover a normal operation, so the normal operation routes around the lock.

- _Approach:_ add an amend/append verb that takes an entry title plus the block to merge, and runs through the
  same locked read-modify-write as the existing mutations. A content-digest precondition with a re-read
  instruction on mismatch would also close the raw-edit case for callers that still need one.

- _Scope:_ the inbox write surface only; no change to entry grammar, sections, or the execute-bound queue.

- _Captured during:_ `delivery-post-landing-conflict-recovery` integration, 2026-09-19.

### `[ ]` **Re-base the shared-inbox model on the storage contract's inbox and Errand decisions**
- _WU_Target:_ `shared-inbox-model`
- _Created:_ `2026-10-03`
- _Id:_ `7946d070`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-03).


- _Observation:_ `spec-storage-contract.md` changes premises the draft rests on:
    - `INBOX.USER` is personal — fetched and projected only for its person — but not private: anyone who can read the
      state host can read it. "User-relative", not "private".
    - Entry merge on the project inbox's own ref removes the merge-conflict reason for "the drain is the sole
      promotion point", so that rule stands or falls on its own merits; the interim base-branch serialization and the
      event-log idea are superseded, and the `arc-backend` wording is stale.
    - The "Errand adoption from `INBOX.PROJECT`" build scope is settled: an Errand's origin names the inbox and the
      entry ID; starting an Errand moves its entry into the Errand's description; one live Errand per entry, the later
      of two starts yielding; abandon returns it to the inbox it came from; and each person's Errand queue — entry IDs
      from either inbox, replacing the execute-bound marks and their file order — orders what they run next and claims
      nothing. The cited `record.ts` v1 and `runUserInboxRemove` are gone.
    - A started Errand that stalls holds its entry, and only its owner can abandon it. Prior art pairs every claim with
      an inactivity signal and a takeover after notice (Zulip's contributor guide: ask, wait two to three days, then
      take it over). Decide what the in-flight view shows of an Errand's last activity, and whether a teammate may take
      over or return a stalled Errand after notice; the owner is one field, so either is a field write. The spec
      records this as left to this design, an exception to its rule that another person's work items are read-only.
    - "Queued" now names the Errand queue: from the flip `arc errand queue` and `arc errand queue set` replace the
      execute-bound marks, and the drain calls those entries queued. The draft's proposed `_Hold:_` → `_Queued:_`
      rename for the retained set would give one word two states; pick another word for the retain flag, or keep
      `_Hold:_`.
    - Inbox entries carry a `[ ]` checkbox nothing ever checks: an entry leaves its inbox when done, and the record
      holds an Errand's state. Consider retiring the checkbox from the entry format.
    - Both inboxes always project, empty or not.

- _Approach:_ the model stays here — dispositions, the retention line, writer classes, consumption wiring, how a
  session and its person agree the Errand queue and how the next Errand is offered from it, and the `INBOX.USER` /
  `INBOX.PROJECT` naming with `naming-conventions`. Re-test "solo ≡ team" against the evidence: with promotion banned,
  13 of 19 `USER-INBOX § Errand` entries sat held (oldest 2026-09-07), a project inbox living in the triage buffer;
  `storage-contract`'s recommendation is to keep the project inbox, with no presence toggle. Also fix the shipped
  prose left from the single-inbox era: `strategy-team-coordination.md` (:61, :210), `user/README.md`,
  `template-pull-request.md`, and `AGENT-BRIEF.CONTRIBUTOR.md` call `ATOMIC-INBOX` personal and gitignored, against
  `strategy-planning-module.md:37`; and `process-task-loop.template.md:382` ticks finished entries where
  `strategy-planning-module.md:138` deletes them.

- _Captured during:_ `storage-contract` create-spec, 2026-09-30.

### `[ ]` **Warn before an inbox record nears the store's 1 MB cap**
- _Shapes:_ `§ Consumption wiring (the rot fix), whose session-init probe would carry a size signal.`
- _Created:_ `2026-11-10`
- _Id:_ `306cc5bd`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).


- _Observation:_ after the flip, each person's `USER-INBOX` and the project's `ATOMIC-INBOX` are each one projected
  record (`personal/inbox`, `project-inbox/inbox`; `lib/store/registry.ts:102`, `:113`), and the store refuses any
  projected record over 1 MB (`store.size-cap`, `lib/store/serialization.ts:17`). Every capture to a full inbox then
  fails, and nothing warns first. This identity's `USER-INBOX` reached 344 KB on 2026-11-10, about 9 KB a day between
  drains.

- _Approach:_ a size signal well before the cap (the session-init inbox probe, by size as well as age), and a drain
  prompted by size, since with many sessions in parallel the between-work-units drain rarely comes round.

- _Captured during:_ `project-manager.ARC`'s inbox-size review, 2026-11-10 (Owner-approved); the record shape
  confirmed by `draft-design.CF` the same day (the flip keeps it, D11).

### `[ ]` **Give held entries that wait on an event or a decision their own handling, and keep captures short**
- _Shapes:_ `§ The retention line (drain fork, sharpened).`
- _Created:_ `2026-11-10`
- _Id:_ `5c79d296`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).


- _Observation:_ the retention line reads a hold as "I am doing this myself, soon", but most of this identity's 89 held
  entries on 2026-11-10 waited on something else: about 33 on the storage cutover, about 17 on an Owner decision.
  Drains keep them, so held entries made up 177 KB of the inbox's 344 KB. Entries also run long, a median of about
  1.7 KB and several of 5–8 KB, carrying evidence and design analysis that belongs in the target's draft.

- _Approach:_ an entry waiting only on a decision gets it at the drain (Owner direction, 2026-11-10; working memory
  carries it until this lands); one waiting on an event routes once its home exists and otherwise names the event; a
  capture is a short pointer, its analysis written in the target's draft.

- _Captured during:_ `project-manager.ARC`'s inbox-size review, 2026-11-10 (Owner-approved).

### `[ ]` **Plan the inbox for team scale: name the decider, own triage, and let a tracker take unassigned work**
- _Shapes:_ `§ The retention line (promote-by-default's destination) and § The Model.`
- _Created:_ `2026-11-10`
- _Id:_ `1caad1a2`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).


- _Observation:_ the model is being planned from a solo repository, where parallel agent sessions supply team-like
  volume (77 captures in ten days, 2026-11) but not team-like coordination. Solo use hides five things: who decides
  (a held entry waiting on "the Owner" would need to name whose decision, which `DEV-RULES.ARC` § Rule Authority
  resolves by role and surface); who triages the project inbox, unclaimed entries and stalled Errands; duplicates
  across people, unseen while each personal inbox is read only by its person; who hears of what (watchers, mentions,
  assignment, not one person's host conventions); and conventions kept in one person's files, not shared configuration.

- _Approach:_ at planning, trace a three-person scenario through capture, drain, promote, claim and stall, as
  `external-pm-composition` requires of its own design. Keep promote-by-default's destination a seam, so a project
  composed with a tracker sends unassigned work there instead of `INBOX.PROJECT` (the standalone and composed postures
  of `strategy-pm-composition-evolution.md`). The agent-side discipline stays here in both: short captures routed to a
  design unit's draft, no item with a known home resting in an inbox, Errand execution.

- _Related:_ the companion capture for `external-pm-composition`; `collaborative-team-planning`.

- _Captured during:_ `project-manager.ARC` with the Owner, 2026-11-10, after the inbox-size review (Owner-approved).

### `[ ]` **Give the project inbox and inbound lists an entry removal by ID and version**
- _Shapes:_ `§ Consumption wiring (the rot fix): which inbox mechanics the CLI owns.`
- _Created:_ `2026-11-16`
- _Id:_ `7470b807`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-16).


- _Observation:_ from the flip, a personal capture is removed with `arc user inbox-remove --id <id>
  --expected-version <version>`, but no verb removes a project-inbox entry; `arc route` only moves one. So
  `activate-work-unit.md`'s absorption cleanup (Step 5, from `cutover-flip`'s workflow rewrite) removes an incorporated
  project-inbox entry by editing the projected list and saving it.

- _Observation:_ the same gap reaches a work unit's inbound list. `route-discovered-work`'s binding (from
  `cutover-flip` Task 5.8) removes an inbound entry by editing the list's file and saving it, which write-back allows
  only the work unit's owner; a non-owner dismissing an entry from another person's backlog stub, which the routing
  rules permit, must move it into their personal inbox and remove it there. `handleStoreInboxRemove` passes
  `list: "personal"`, though `removeInboxEntry` already accepts `project`.

- _Approach:_ a removal verb for project-inbox and inbound entries taking the ID and expected version from
  `arc inbox <list>`, under the routing verb's removal rights (anyone from the project inbox and a backlog stub's list,
  only the owner from a started work unit's), or an `arc route` destination that retires the entry; the activation
  workflow and the routing binding then name it.

- _Captured during:_ `cutover-flip` Task 5.5 (the activate-work-unit rewrite), 2026-11-14 (approved capture); widened
  at Task 5.8 (the routing binding), 2026-11-14 (approved capture).

### `[ ]` **Settle what an inbox entry's Created date means, and keep it across a move**
- _Shapes:_ `§ The retention line (what an entry's Created date measures: capture or arrival)`
- _Created:_ `2026-12-03`
- _Id:_ `c881fe56`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ on a move (`arc route <id> --from <list> --to <work item>`), the verb resets the Created date to the
  move date, so the destination's pending count loses the entry's age (seen 2026-12-01 at `naming-conventions`' inbound
  dispositions). Nothing states whether Created means the capture date or the arrival date in the current list, and the
  reminder floor reads it either way.

- _Approach:_ decide which it means; if capture, keep it on a move. `project-manager.ARC` routes its capture on Created
  being stamped from the UTC date beside this one.

- _Captured during:_ split from "Keep an entry's fields intact when `arc route` inserts or moves it" at the
  2026-12-02 drain.

### `[ ]` **Build the two-inbox model's concurrency on `inbox-publication-concurrency`**
- _Shapes:_ `` § Concurrency (consumes shipped `concurrent-work-doctrine`) ``
- _Created:_ `2026-12-03`
- _Id:_ `06f30711`

- _Observation:_ the 2026-12-02 drain minted `inbox-publication-concurrency` (provisional, P2) to enforce the inboxes'
  and the Errand queue's concurrency at publication, because the drain freeze binds every drain until it lands. Its
  design comes after `cutover-tracked-state-removal` and `cutover-notes-removal`, which edit the inbox operands.

- _Approach:_ build this unit's § Concurrency on that unit's decisions rather than deciding them again.

### `[ ]` **Stamp an inbox entry's Created date by the writer's local calendar, or state UTC as the rule**
- _Shapes:_ `§ The retention line (what an entry's Created date measures), beside c881fe56`
- _Created:_ `2026-12-03`
- _Id:_ `cbc3794c`

- _Observation:_ ARC stamps an entry's Created field with `toISOString().slice(0, 10)` (`lib/inbox/carry.ts`,
  `lib/inbox/mover.ts`, `lib/inbox/errand-adoption.ts`), the UTC date. A capture made in the evening west of UTC carries the next day's
  date: three of the four captures routed at about 6:20 pm CT on 2026-12-02 read `2026-12-03`, as do this drain's
  re-stamped holds and inbound entries. The reminder floor's age and the person's own reading of the list both see a
  date that has not arrived yet where they are.

- _Approach:_ decide with the meaning of Created whether it is the writer's local calendar date (what the person reads
  and what Git's local dates show) or UTC as a stated, documented rule for teams across zones; then stamp every
  writer the same way through one helper.

- _Captured during:_ `project-manager.ARC`'s check of the archived-candidate-parse Errand's captures, 2026-12-02;
  routed beside `c881fe56` as the first post-flip drain proposed.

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

### `[ ]` **`arc route` truncates a multi-line `_Shapes:_` value**

- _Shapes:_ `Concurrency (entry-granular, slug-keyed operations)`
- _Created:_ `2026-12-21`
- _Id:_ `9a76189f`
- _Routed from:_ personal (andrew) § Errand

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ `arc route --to <unit>` treats `_Shapes:_` as a managed single-line field. An entry passed with a
  `_Shapes:_` bullet wrapped over two lines was stored with only its first line as the field, and the continuation was
  left as an orphan line below the stamped fields. Seen on 2026-12-08 routing entry `f0f5c973` to `query-cache`; the
  field was rewritten by hand to one line.

- _Approach:_ refuse a multi-line `_Shapes:_` with a remedy, or join its continuation lines before stamping.

- _Captured during:_ `store-cross-call-sharing` draft-design.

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

### `[ ]` **Say the Errand queue is blocked, not empty, when every member is left out**

- _Shapes:_ `Consumption wiring (the rot fix)`
- _Created:_ `2026-12-21`
- _Id:_ `c8e97e8d`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ when no queued member can start, `arc errand next` returns `state: "empty"` with the prompt text "No
  execute-bound Errand is queued.", and the session agenda renders only that text. The left-out members and each one's
  reason and repair are in the result but never shown, so a queue whose members are all blocked (an entry gone, an
  open Errand holding it, or a malformed sibling entry in its inbox) reads the same as an empty queue. When a later
  member can start, the agenda launches it without naming the blocked ones before it.

- _Approach:_ give the startup result a blocked state, or prompt text naming each left-out member with its reason and
  repair, and render it in the agenda's queue head beside any offer.

- _Files:_ `commands/errand-next.ts`, `commands/agenda/signal-errand.ts`, `lib/inbox/offer.ts`.

- _Captured during:_ Errand `malformed-entry-isolation`, deferred at its first fix check.

### `[ ]` **Let an Errand take more than one folded capture, so closing it removes each**

- _Shapes:_ `Errand adoption from INBOX.PROJECT`
- _Created:_ `2026-12-21`
- _Id:_ `f8b3aee9`
- _Routed from:_ personal (andrew) § Errand

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ `arc errand open --from-inbox` moves one capture into the Errand's description, and `arc errand link`
  refuses a second ("already linked to another inbox capture"). When a queue folds several captures into one Errand,
  the others stay in the inbox after it lands, still reading as open work: `177ed4f4` and `9c736256` after
  `recover-cursor-advance` (#1481), and `33f18746` folded into `portability-verdict`. Each needs a drain to remove it
  by hand.
- _Approach:_ let `arc errand link` move further captures into an open Errand's description, so abandonment returns
  them all and close removes them all.
- _Captured during:_ `guidance.ARC`'s guidance queue, item 6, 2026-12-08 (Owner-approved friction capture).

### `[ ]` **Refuse a confirmed queue repair whose check passed before a competing repair published**

- _Created:_ `2026-12-22`
- _Id:_ `8cc62527`
- _Routed from:_ def0cacb-0ff0-4549-947d-c24b62437da6 § Inbound

- _Observation:_ `arc errand queue set` checks `expectedVersion` against its own read and then writes. When another
  session publishes a repair in between, the ref store merges the now-stale put (`mergeCapturedStaleWrite`) instead of
  refusing it, so an approved repair that drops a member can still drop it from the queue the other session repaired.

- _Approach:_ enforce the set's observed version where the write publishes; a superseded repair leaves the newer queue
  intact and returns it for reconsideration. Verify with a competing repair that lands after the setter's check.

- _Captured during:_ the `errand-queue-set-version` Errand's standard pass 2 (Owner-approved deferral, 2026-12-07).

### `[ ]` **Let a queue set settle only the conflicts its caller observed**

- _Created:_ `2026-12-22`
- _Id:_ `d6c1b71a`
- _Routed from:_ def0cacb-0ff0-4549-947d-c24b62437da6 § Inbound

- _Observation:_ a record version digests the blob and the record's own metadata, not its conflict records, so a
  conflict recorded after a caller's `arc errand queue --json` leaves the listed version unchanged. The set then passes
  its version check and settles that conflict from its own later read (`resolves`), though the caller never saw it.

- _Approach:_ bind a set's conflict settlement to what its caller observed, for example a listing version that covers
  conflict records. Verify that a conflict recorded after a listing survives a set built from that listing.

- _Captured during:_ the `errand-queue-set-version` Errand's standard pass 2 (Owner-approved deferral, 2026-12-07).

### `[ ]` **Run the Errand queue's concurrency tests under the production `Queue` grammar**

- _Created:_ `2026-12-22`
- _Id:_ `d84f8243`
- _Routed from:_ def0cacb-0ff0-4549-947d-c24b62437da6 § Inbound

- _Observation:_ the shared reference fixture declares `personal/errand-queue`'s entry section as `Entries`, the
  conformance suite's generic grammar, while production uses `Queue`. The inbox harness's queue race tests therefore
  read members as prose and do not show how two distinct members merge in production.

- _Approach:_ run the queue's race tests under the production grammar and assert the returned status and the stored
  members.

- _Captured during:_ the `errand-queue-set-version` Errand's standard pass 2 (Owner-approved deferral, 2026-12-07).

### `[ ]` **Refuse an adoption move whose capture another Errand took after the plan's read**

- _Shapes:_ `§ Concerns, Enforce inbox and queue concurrency at publication`
- _Created:_ `2026-12-22`
- _Id:_ `3437098d`
- _Routed from:_ def0cacb-0ff0-4549-947d-c24b62437da6 § Inbound

- _Observation:_ `arc errand open --from-inbox` and `arc errand link` plan a capture's move out of the inbox from one
  read, then write it later. When another session opens an Errand from the same capture in between, the plan's inbox
  removal is a stale put the ref store merges (both sides removed the entry, so `entry-merge.ts` records no
  conflict), and the batch creates a second Errand holding the capture, with nothing reported. A fresh plan at that
  point refuses (`entry-held`, or `entry-gone` once the other Errand closed). Reproduced on the ref store with the
  other Errand still open and already closed (arc-offload run `9c77dae1440d4998a38f038ae1ae9627`); present on `main`.
  The likely exposure is two opens or links of one capture within the seconds an open takes, and, by the same merge,
  across machines before a sync. Nothing is lost; the work is duplicated.

- _Approach:_ refuse the move where it publishes when the source inbox it removes from was superseded, or when the
  entry was already moved by another routing; a fresh run then reports the holder. A planner-side re-read only narrows
  the window, and refusing whenever the latest receipt names a closed Errand would refuse an entry legitimately back
  in the inbox. Verify with an adoption planned before a competing open of the same capture, with that Errand open and
  closed, and with a same-ID entry returned to the inbox.


- _Captured during:_ the `slug-reuse-admission` Errand's standard pass 3 (deferral approved 2026-12-14).

### `[ ]` **Refuse a partial open whose capture moved to another Errand during its planning reads**

- _Shapes:_ `§ Concerns, Enforce inbox and queue concurrency at publication`
- _Created:_ `2026-12-22`
- _Id:_ `61a66690`
- _Routed from:_ def0cacb-0ff0-4549-947d-c24b62437da6 § Inbound

- _Observation:_ A partial `arc errand open --from-inbox` reads the source inbox, then the entry's latest routing
  receipt. When another session moves the entry into its Errand and closes that Errand between the two reads, the
  receipt reports a completed home with no live holder, and the planner falls back to the earlier inbox row: the open
  applies and its marker binds the already consumed capture at the stale source version. A fresh plan at that point
  refuses `entry-gone`. Reproduced through the registered partial open in an advisory fix check of the
  `slug-reuse-admission` Errand; present on `main`. Nothing is lost; a second checkout is bound to finished work.

- _Approach:_ establish at partial-open admission that the routing and the source row still authorize the capture,
  keeping ADR-042's treatment of a concurrent inbox edit and an entry legitimately back in the inbox. The sibling
  entry for full opens and links (stale removal merged at the batch) shares the mechanism.


- _Captured during:_ the `slug-reuse-admission` Errand's advisory fix check after standard pass 3 (2026-12-14).
