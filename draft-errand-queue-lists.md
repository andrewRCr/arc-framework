# Draft: Errand Queue Lists — Running Chosen Work Across Sessions

- **Origin:** [internal] — split from `shared-inbox-model` on 2026-12-22, when that unit's design outgrew one plan. Its
  source captures are `1ff5b3d5`, `f8b3aee9` and `c8e97e8d`.
- **Purpose:** Let one person run several sessions from one Errand queue, each taking the next Errand of its own list,
  with every entry an Errand covers settled when it lands, every reason a queue is stuck shown, and every start from
  the shared pool visible to the rest of the team at once.

---

## Planning Continuity

- **Readiness:** maturing. The direction was settled in `shared-inbox-model`'s design; § Open Decisions holds what is
  left.
- **Class:** `Heavy`. The design is mostly settled, but its surface is the Errand lifecycle, which needs mapping first.
- **Depends on:** `shared-inbox-model`, for queue sets that refuse a stale list, starts that notice a competing start
  in one clone, and the entry fields. `review-orchestration-right-sizing`, whose branch changes the Errand open, close
  and abandon code.
- **Next:** settle the open decisions, then the specification. It can be written while `shared-inbox-model` is built.

## Problem / Motivation

- **The queue is one list, and people run several sessions.** `QueueReferenceSchema` holds an inbox and an ID, so
  nothing says which session should take which Errand. In this repository the split lives in hand-written files
  outside ARC, one per session, and ARC sees none of it.
- **An Errand can take one entry.** `arc errand link` refuses a second with `inbox-link-conflict`. Entries folded into
  one Errand stay in the inbox after it lands, still reading as open work, until someone removes them by hand.
- **A stuck queue looks empty.** When no queued entry can start, `arc errand next` returns `empty` with "No
  execute-bound Errand is queued.", though its result already holds each blocked entry and the reason.
- **Two clones can do the same work twice.** Each sees only its own store until they sync, and starting an Errand
  publishes nothing. A teammate usually sees a start only after the next handoff.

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

### Others see a start at once

Moved here from `shared-inbox-model`, so that one unit settles how two people avoid starting the same entry.

- **A start publishes right after it lands.** It already fetches first, in both modes: `prepareHandlerErrandAdoption`
  pulls state before it reads the entry, so it refuses one whose start or move has reached the remote. What is missing
  is the publish, which `spec-storage-contract.md` D12 lists among the points where state is pushed. The queue's offer
  is read before that pull (`resolveErrandNext`), so it can still name an entry the start then refuses. Offline, or
  when the publish fails, the start stands and says that others cannot see it yet. That is a change: today a start
  stops when the state remote cannot be reached (`consumePull`).
- **Under partial protection a start also marks its entry.** A mark on a personal entry reaches only its owner's other
  clones, which is enough, since nobody else can start that entry. ARC's default mode keeps no Errand record, so
  without a mark there is nothing to publish. `Started by` holds who, when and the Errand's name. Listings and the
  view name the person, and the queue's offer, triage and review pass over the entry.
- **The first start to reach the remote should win.** Leaning, and not yet tried. Today a push that loses a race pulls,
  merges and tries again (`publishRefAttempt`), so both starts would stand. Instead, a start publishes before it sets up
  its checkout. When its pull brings another start's receipt for the same entry, it undoes itself, leaves the entry with
  the other Errand, and says who started it and when. The remote's order then says which start was first, with no clocks
  to compare. A start made offline cannot know, so the warning below stays for that case.
- **Moving the entry may serve better than a mark.** Under partial protection, starting a project entry could move it
  to the starter's personal inbox. A started entry then leaves the shared list in both modes, its receipt already says
  where it went and when, and there is no new field, no period and no clash between two marks. What it costs: an
  abandon has to move the entry back, and a session that dies leaves it in one person's inbox until they triage it,
  where a mark lapses.
- **The mark is written under the same check as any other change,** so a start and a move in one clone cannot both
  win. The start records the version its own mark produces (`entryVersion`), so the close still finds the entry.
- **Closing removes the entry and abandoning clears the mark.** A close that keeps an edited entry clears it too. Each
  clears only the mark its own Errand left, so a late close never clears the mark of someone who took the entry over.
- **A mark lapses.** After its period the entry counts as not started, so a dead session or a late sync hides nothing
  for long. Before then someone else can start the entry by saying they are taking it over.
- **What stays open between two clones:** two people who start one entry while either is offline, or who both fetch
  before either publishes, a window of seconds. Under full protection both Errands are open and the warning below
  names them. Under partial protection their marks clash at the next sync (`chooseEntries`) while both are open; once
  either has closed, the work may be done twice and nothing says so.

Until this lands, a team in the default mode can start one entry twice without a sign of it. This reverses ADR-042
item 6 where a close removes the version its start observed and an abandon leaves the entry alone, so it needs a new
ADR or a place in this unit's.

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
or two lists. Under partial protection an Errand has no record, so two starts show as a clash between their marks
instead. The warning names both homes, and a person settles which one stays. `shared-inbox-model` states this as a
limit of its own checks, which hold within one clone, and relies on this warning to close it.

## Open Decisions

1. **What `next` offers without a list name.** Leaning: the first entry that can start in the whole queue, as today,
   so a person with one session never meets the feature. The risk is a session that forgets its list taking another's
   work, so the offer names the list its entry is on.
2. **How the queue record holds the name.** The queue is stored state that older builds also read, so a new member field
   has to leave them able to list and set the queue.
3. **How an Errand records several entries.** Its record names one origin today (`originEntry`). Decide where the others
   are kept, what an abandon returns when one was edited or its inbox changed meanwhile, and what partial protection
   does, where entries stay in the inbox until the close.
4. **Which start is the later one.** If the first to reach the remote wins, its order answers this for starts made
   online. Two made offline still need a tie-break both sides reach, since two clones' clocks can disagree.
5. **How long a mark holds an entry.** Leaning: seven days, since an Errand under partial protection cannot be paused.
   `stalled-work-handover` uses 14 days for Errands with a record, and one period for both would be simpler.
6. **What a start undoes when its mark is refused** after its checkout marker is written, what promotion to a design
   unit does with a marked entry, and how an Errand opened before this lands is treated, since it has a marker and no
   mark.
7. **A mark or a move under partial protection** (§ Others see a start at once). A move makes decision 5 unnecessary.

## Order and Where to Cut

The design holds two pieces of different value, and the first comes first:

1. **Visible starts:** a start that publishes, the mark on its entry, and the warning for an entry with two
   homes. This keeps two people from doing the same work, and ARC's default mode has that gap today.
2. **Running several sessions:** list names, several entries on one Errand, and blocked-queue reporting.

If the specification forecasts more than one plan holds, cut between them and land the first alone. Until the second
lands, one person running several sessions keeps splitting the queue by hand, as now.

## Scope Boundary

**In scope:** list names in the queue, the next offer, several entries on one Errand, blocked-queue reporting, a start
that publishes at once, the mark a start leaves under partial protection, and the warning for any
entry with two homes, whether two Errands, an Errand and a list, or two lists.

**Won't do:**

- Take over a stalled Errand, or hand one over: `stalled-work-handover` holds that for Errands and design units
  together.
- Provide checkouts for sessions running side by side: `errand-launchpads` does, using the lists settled here.
- Change what the project inbox holds, how entries are triaged, or how a person picks: `shared-inbox-model` owns those.

---
