# Draft: Errand Queue Lists — Running Chosen Work Across Sessions

- **Origin:** [internal] — split from `shared-inbox-model` on 2026-12-22, when that unit's design outgrew one plan. Its
  source captures are `1ff5b3d5`, `f8b3aee9` and `c8e97e8d`.
- **Purpose:** Let one person run several sessions from one Errand queue, each taking the next Errand of its own list,
  with every entry an Errand covers settled when it lands and every reason a queue is stuck shown.

---

## Planning Continuity

- **Readiness:** maturing. The direction was settled in `shared-inbox-model`'s design; § Open Decisions holds what is
  left.
- **Class:** `Heavy`. The design is mostly settled, but its surface is the Errand lifecycle, which needs mapping first.
- **Depends on:** `shared-inbox-model`, for queue sets that refuse a stale list, starts that notice a competing start,
  and the entry fields. `review-orchestration-right-sizing`, whose branch changes the Errand open, close and abandon
  code.
- **Next:** settle the open decisions, then the specification. It can be written while `shared-inbox-model` is built.

## Problem / Motivation

- **The queue is one list, and people run several sessions.** `QueueReferenceSchema` holds an inbox and an ID, so
  nothing says which session should take which Errand. In this repository the split lives in hand-written files
  outside ARC, one per session, and ARC sees none of it.
- **An Errand can take one entry.** `arc errand link` refuses a second with `inbox-link-conflict`. Entries folded into
  one Errand stay in the inbox after it lands, still reading as open work, until someone removes them by hand.
- **A stuck queue looks empty.** When no queued entry can start, `arc errand next` returns `empty` with "No
  execute-bound Errand is queued.", though its result already holds each blocked entry and the reason.
- **Two clones can do the same work twice.** Each sees only its own store until they sync.

## Direction

### Running what was chosen

- **Named lists.** A queue member may carry a list name the person chooses, such as `judgment` or `routine`; without
  one the queue works as it does today. `arc errand next` takes a list name and offers the first member of that list
  that can start, skipping one already started, as `selectQueueExecutionOffer` does, or one that is not ready, by the
  reading of waits and kinds that `shared-inbox-model` settles.
- **Why a list and not a label on the entry.** A list serves both sorting by kind of work and running several sessions
  at once. A label would serve only the first, since two sessions can do the same kind of work. ARC records the name
  and never chooses a model.
- **One Errand, several entries.** Linking takes further entries into an open Errand. Closing the Errand removes them
  all, and abandoning it returns each to the inbox it came from.
- **A blocked queue says so.** When no queued entry can start, `arc errand next` names each blocked entry with its
  reason and repair. When a later one can start, it names those it passed over. The session agenda shows both.

### Two clones can give one entry two homes

The check for concurrent writes sees one clone and its worktrees, so two clones that start the same entry before
either syncs both succeed. Nothing is lost, but the work is duplicated. Status therefore reports two open Errands
started from one entry, as it reports name clashes today (`renderLifecycleClashWarnings`), and the later start yields
unless the two people agree otherwise, as `spec-storage-contract.md` D11 intended. It yields by abandoning, and that
abandon must not return the entry while the first Errand still holds it. Today `prepareReturnEntry` reads only the
latest receipt, so it finds its own Errand, misses the other, and puts the entry back in the pool. The abandoned
Errand keeps its description instead, as D11 has it.

The same gap reaches moves. One clone can send an entry to a design unit or the project inbox while another starts it,
and both succeed. The warning therefore covers any entry with two homes: two open Errands, an open Errand and a list,
or two lists. Under partial protection an Errand has no record, so two starts show as a clash between their marks on
the entry instead, which `shared-inbox-model` settles. The warning names both homes, and a person settles which one
stays. `shared-inbox-model` states this as a limit of its own checks, which hold within one clone, and relies on this
warning to close it.

## Open Decisions

1. **What `next` offers without a list name.** Leaning: the first entry that can start in the whole queue, as today,
   so a person with one session never meets the feature. The risk is a session that forgets its list taking another's
   work, so the offer names the list its entry is on.
2. **How the queue record holds the name.** The queue is stored state that older builds also read, so a new member field
   has to leave them able to list and set the queue.
3. **How an Errand records several entries.** Its record names one origin today (`originEntry`). Decide where the others
   are kept, what an abandon returns when one was edited or its inbox changed meanwhile, and what partial protection
   does, where entries stay in the inbox until the close.
4. **Which start is the later one.** Two clones' clocks can disagree, so the rule needs a tie-break both sides reach.

## Scope Boundary

**In scope:** list names in the queue, the next offer, several entries on one Errand, blocked-queue reporting, and the
warning for any entry with two homes, whether two Errands, an Errand and a list, or two lists.

**Won't do:**

- Take over a stalled Errand, or hand one over: `stalled-work-handover` holds that for Errands and design units
  together.
- Provide checkouts for sessions running side by side: `errand-launchpads` does, using the lists settled here.
- Change what the project inbox holds, how entries are triaged, or how a person picks: `shared-inbox-model` owns those.

---
