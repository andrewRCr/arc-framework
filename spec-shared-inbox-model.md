# Spec (`detailed` · `RFC`): shared-inbox-model

- **Origin:** [internal]

- **Purpose:** Give small work one path from capture to being chosen. Every entry's place says what has been decided
  about it, a person picks what runs next from a short view, and nothing worth keeping sits unseen, for one person or a
  team.

---

## Introduction / Context

ARC catches work that surfaces during other work as short Markdown entries. They wait in lists until someone triages
them, chooses one, and runs it as an Errand or takes it into a design unit. The lists work. What they mean, how a person
chooses from them, and how several sessions write to them at once do not.

The store's history from 2026-11-30 to 2026-12-22, for one person in one repository, shows how:

- **Intake runs ahead of a high execution rate.** About 430 entries arrived and about 370 left. About 24 arrive per
  working day.
- **Deciding "not now" is where entries stop.** 310 entries were held in the personal inbox at some time in the window.
  66 were started, 44 were removed or routed, and 200 were still there at its end. Half of the new entries that ran
  started within 2.8 days of capture.
- **A person cannot choose from the pool.** No held entry carried a kind, an area or any other field to group by, so
  reading the list meant reading every entry.
- **The pool is real work.** Of 199 held entries checked against the code, 130 were live, 32 were partly live, 36 could
  not be settled, and one was finished. The pool needs choosing from more than it needs clearing.
- **Waits end and nobody is told.** At least 30 entries were waiting on something that had already happened.

Three weeks and one person bound what these figures show. They do show that moving the pile to another list, and
changing nothing else, would move the problem with it.

This changes a stored format: entries gain fields, and a removal's record gains its reason. § Stored shapes and older
builds lists each addition.

### Terms

- **Entry.** One heading with its text in a list. It has an ID of eight hex digits, unique within its list, and a
  version that changes when its text does (`InboxRowSchema`).
- **Personal inbox, project inbox, inbound list.** The three kinds of list where an entry waits: one per person, one per
  project, and one per design unit.
- **Description.** The list inside a full Errand's record that holds the entry it was started from
  (`work-item/description`).
- **Errand queue.** One person's ordered references to entries in either inbox (`QueueReferenceSchema`). It holds no
  entries itself. It is a record in ARC's store, shown by `arc errand queue`, and never written out as a file.
- **Full and partial protection.** Under `branch.protection: full` an Errand has its own branch and record, and its
  start moves the entry into its description. Under `partial`, the default, it works on the base branch, its only record
  is a marker in one checkout, and its entry stays in the inbox until the close removes it. This spec calls the second a
  **partial Errand**, and an entry one holds **in flight**.
- **Triage.** Deciding where each entry of a personal inbox goes. Housekeeping (`arc-housekeep`, `drain-inbox.md`) runs
  it.
- **Review.** In this spec, a person's second look at project inbox entries that nobody has decided about for a while.
  It is never a code review.
- **Open work.** Every design unit, cohort and Errand that has not been completed or abandoned.
- **Routing method.** `route-discovered-work`, which decides an entry's home and keeps doing so.
- **Clone.** One Git repository with all its worktrees. They share one store.

### What is broken today

- **"Hold" has three meanings.** `strategy-session-operations.md` § INBOX.USER describes an entry kept until vetted or
  soon to be run by its owner. `queuedInboxState` reads the flag only as "leave out of the housekeeping count". In use
  it means not now, waiting on an event, or waiting on a decision.
- **Nothing selects from the pool.** `resolveQueueExecutionOffer` offers only entries already queued, and the picker
  offers only personal entries that carry `Hold` or `Remind` (`projectErrandCaptures`).
- **Two sessions can undo each other.** `setErrandQueue`, `removeInboxEntry` and `prepareEntryMove` each check that a
  list is current and write a moment later. If another session wrote in between, the store merges the older write
  (`mergeCapturedStaleWrite`). That suits two independent edits. It does not suit a decision made from an old list: a
  queue set can drop a member another session kept, and one entry can end up in two homes.
- **Moving entries is slow and loses facts.** `arc route` takes one entry at a time, so moving 136 took six minutes. A
  move resets `Created` (`entryForDestination`), and a move to the project inbox cannot set labels.
- **Removal is uneven and leaves no reason.** `arc user inbox-remove` reaches only the personal inbox. The other lists
  are edited by hand.
- **Costs grow with history.** `markSurvivors` and `prepareEntryMove` read every routing receipt the project and its
  reader keep, and nothing deletes one.

## Goals

1. An entry's place alone says what has been decided about it, in every mode except an external tracker.
2. A person picks a session's work from a short view or a short list, without opening full entries.
3. A triage asks only for the decisions it needs, once, and carries out the rest.
4. Nothing in the project inbox goes undecided for much longer than its review period, and letting an entry go is
   normal, takes a reason, and can be looked up.
5. Within one clone, triage, captures, removals, queue changes and Errand starts run at the same time with nothing lost
   or duplicated, apart from the limits stated in D1.1, D1.4, D1.5 and D2.8.
6. Nothing here adds work that grows with a project's finished work, except an explicit search for past removals.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- **Showing other people a start as it happens.** No start publishes state today, and this does not change that. Two
  people in two clones can start the same entry before either syncs (D1.5). `errand-queue-lists` adds it.
- **Several named queues, several entries on one Errand, or a separate report on a queue where nothing can start.**
  The queue stays one order per person. The offer names each member it passes over and why (D2.7), and nothing more.
- **Freeing an Errand whose owner has stalled.** Only its owner can close or abandon it.
- **A field index or a general view renderer.** The view reads the one list it shows.
- **External tracker adapters.** Every rule names the role a list plays, so a tracker can fill it. None is built.
- **A general rule for unprompted offers.** The session-start housekeeping offer stays as it is (`housekeepRoutes`).
- **A review by age of entries already routed to unstarted design units.** They come up when their unit starts.
  Housekeeping reports how many there are (D3.4).
- **Showing one person another's personal inbox.** Entries an absent person has not triaged wait for them.
- **The older title-based removal for state kept in checkout files.** Those paths (`mutateInboxEntries`,
  `legacyOriginCandidates`) keep working and gain nothing.

## Proposed Design

### Boundary and build order

One design unit. The meanings, labels, view and stops stay together, because settling one alone would leave the others
contradicting it. The safe writes stay with them, because they are a property of the same move, removal, start and queue
commands. It is `Heavy`: the design composes shipped parts and invents none.

It builds in three parts, each usable without the next:

1. **Safe writes** (D1). Every inbox command that decides something checks the lists it read, at the moment it writes.
2. **What the places mean** (D2). Fields, waits, the view, choosing and triage.
3. **Upkeep** (D3). Dates, reviews, size, reports and receipts.

Everything here applies where state is kept off the code branch (`stateOffBranch`). The new commands refuse with
`unsupported` elsewhere, as `arc inbox` does today.

### Part 1 — Safe writes

#### D1.1 — One rule for every write

**A request names each entry it decides about, with the version the decider saw. The write checks those entries and
every record the decision was read from.** An entry that has changed is left alone and named. When only the records
around it changed, the command reads them again and goes again.

The entries a request decides about are the one it moves, edits, splits, removes or starts, the copy that a late edit
replaces, the entry that stays when another is removed because of it, and each entry it adds to the queue.

The store already has the check. A batch can carry `observations`, a record's version and its open conflicts, and
`checkRecordObservations` compares them inside the write and refuses the whole batch on a mismatch. A batch may
observe a record it also writes. The inbox commands start using it.

**The store compares observations before it prepares a write.** It changes when the store checks, not what it accepts.
Today it prepares first, and preparing a write at an old version merges it, which reads every saved version of that list
(`mergeRefMutation`, `readRefHistoryDetails`). For one personal inbox three weeks old that is 1,023 versions, about 6
seconds and 1.8 GB of memory. So the comparison runs first on every attempt, and again inside the write as today. A
write that carries no observation still merges. Comparing a record the project owns reads only the registry's identity.
Today it would load the whole registry, which gains a file for every unit abandoned or split up
(`captureRefPointViewState`).

| Write                                     | Entries it names                         | Records it also checks                                                                                              | When only those records changed                                         |
| ----------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| A move                                    | The entry                                | Both lists, the primary record of a unit either belongs to, and the mover's queue for a personal entry              | Goes again, if the move is still allowed and the entry is not queued    |
| A move that carries a late edit           | The entry, and the copy it replaces      | The same                                                                                                            | The same                                                                |
| An edit or a split                        | The entry                                | The list, and its unit's primary record                                                                             | Goes again                                                              |
| A removal                                 | The entry, and the one that stays (D1.7) | The list, its unit's primary record, the remover's queue for a personal entry, and the list of the entry that stays | Goes again, if the removal is still allowed and the entry is not queued |
| A queue set                               | Each entry that joins                    | The queue, and the inbox of each entry that joins                                                                   | Goes again if only an inbox changed; refuses if the queue did           |
| A full start                              | The entry                                | Its inbox, and the queue                                                                                            | Goes again; from an offer, only while the offer is the same entry       |
| `arc errand link`                         | The entry                                | Its inbox, the queue, and the Errand's record and description                                                       | Goes again, while the Errand is open                                    |
| A partial start taking its own member off | None: the Errand is open                 | The queue                                                                                                           | Goes again                                                              |
| A full abandon                            | None: the Errand holds them              | The description, the inbox each entry returns to, and the Errand's record                                           | Goes again                                                              |
| A partial close                           | The entry its marker names               | Its inbox                                                                                                           | Goes again; a changed entry is kept, as today                           |

A partial abandon writes nothing to an inbox, as today. Adding a new entry checks nothing more than it does today,
because it decides nothing about what is already there.

A start from an offer leaves two things unchecked that the offer was read from: the other inbox, for queue members
ahead of the one offered, and the open work that they or the offered entry wait on. It takes a change in the instant
between the offer's check and the write. What is lost: when a member ahead becomes ready, one Errand runs slightly out
of order; when work that the offered entry waits on opens again, one Errand starts while it is blocked. Checking every
open item inside each start would close both, and is not worth its cost.

A list that does not exist yet is observed as absent. The project inbox before its first entry is not observed. Its
first write expects no record, and the store already refuses that write if another session created one.

#### D1.2 — What refuses, and what goes again

A command goes again up to three attempts in all, as `mutatePersonalRecord` does. If the third fails, it says the
records kept changing and that nothing was written. So an unrelated capture never stops a triage.

It writes nothing for an entry, and says why, when that entry:

- has changed since the version named (`changed-entry`, with the version found);
- has left the list (`entry-gone`, with its new home when a receipt records one, and otherwise that the home is not
  known: a move between two units' lists leaves no receipt, `routingReceiptMutations`);
- is held by an open Errand (`entry-held`) or in flight (`entry-in-flight`, D1.5), naming the Errand;
- was edited after it moved, and so came back (`entry-moved`, naming the place it went to, below);
- is a personal entry in the queue of the person moving or removing it (`entry-queued`), who takes it off the queue
  first or leaves it;
- is to be removed because another entry covers it, and that one has gone (`kept-gone`) or changed (`changed-entry`),
  naming it (D1.7);
- has an unresolved conflict of its own (`entry-conflicted`, as today).

One move of a held entry is allowed: carrying a late edit into the Errand that holds it. `returnToDestination` tells
the person to do exactly that before an abandon can go on.

**An entry that came back is settled before it is used.** An edit saved from an older copy can bring an entry back to an
inbox it has left (D1.5). The listing marks it, for everyone who reads that inbox, with the place its latest receipt
there says it went (`markSurvivors`). A marked entry is not started, linked, queued or moved to any other place. It can
be carried to the copy in that place, or removed. When no copy is there, the edit is kept by adding it as a new entry
and removing the marked one. The same holds when that place is an open Errand, where the code is `entry-held`. Nothing
looks further than that one receipt, because the next step can sit in another person's inbox. Today a start and a queue
set take a marked entry.

**A set of entries** is one request and one write. Each entry is judged by these rules by itself. Those that fail are
left where they are and named, and the rest are written together. A request that names one entry twice is refused
before anything is written. An ID already used at the destination fails that entry alone (`id-clash`, as today), and
two entries that would bring one ID to one list both fail that way. A failure of the write itself, such as a list that
would pass its size cap, writes nothing. The exit code is nonzero when any entry was left.

**A move whose entry is already at the destination** counts as done, as today, only when the entry there has everything
the move asked for. Otherwise the move is left as `entry-gone` with that home, because its labels, its sentence or the
person's answer never landed.

A queue set is the exception, because it is one order. If any entry that joins fails, the set refuses, names each one,
and changes nothing.

#### D1.3 — The queue

**A whole-queue set refuses a changed queue.** The set already takes the version its members were listed at. It now
observes that version, so a change that lands between its check and its write refuses too, with `queue-changed`. The
caller lists the queue again and rebuilds. There is no override: forcing an old list over a newer one is the lost
write.

**An entry that joins carries its version** as a new field of its member. Members already in the queue need none and
stay as they are, even when their entry has since changed or gone.

**A conflict is settled only by naming it.** Two clones that change one member differently leave a conflict record
beside the queue at their next sync (`entryConflict`). Today the listing does not show it, and any set settles every
one.

- The listing gains `conflicts`. Each has an `id`, which is the conflict record's key, the entry it is about, and both
  versions with their inbox, title and rank. A conflict that is not about one member, such as a sync leaves when one
  side's queue was damaged, names no entry and gives both texts. It is settled by its ID like the rest.
- The set request gains an optional `settles`, a list of those IDs. A set refuses with `queue-conflicted` while any
  open conflict is not named, and lists the ones missing. It refuses with `queue-changed` when it names one that is no
  longer open.
- A conflict record that cannot be read is listed with the reason and its remedy, and it blocks a set until it is
  repaired. When a record is too damaged to say what it is about, the store refuses to read the queue at all, and the
  listing and the set give that refusal with its remedy.

**A damaged queue is a different thing.** Its text cannot be parsed, so there are no members to list. Its refusal and
repair stay as they are: the refusal carries `foundVersion` (`readQueueState`), and a set at that version replaces the
queue (`setErrandQueue`). If a damaged queue also has conflicts, the refusal lists them and the repair names them. No
member can be read as already there, so in a repair every member joins and carries its version.

**A start takes only its own member off.** Other members and conflicts about them stay. When the member it takes off is
itself in conflict, the start settles each conflict about it, because neither version is needed once the entry has
started: an entry keeps its ID when it moves, so both versions are about one entry. Should two random IDs ever match,
one pick is lost and can be queued again. Only a start by name meets such a conflict, since the queue's offer passes
over a member in conflict (`inspectMember`). Neither a close nor an abandon writes the queue. A close reads it for the
next offer it prints, and refuses when it cannot be read, as today (`settleStorePartialCapture`).

#### D1.4 — A start

A start already pulls state before it reads its entry, in both protection modes (`prepareHandlerErrandAdoption`).
After that pull:

1. **From the queue's offer.** `arc errand next`, the session agenda and the next offer a close prints hand on the
   entry's version beside its key. `arc errand open` takes it as `--expected-version`, with `--from-offer`. The start
   then works out the offer again, on every attempt, and goes ahead only while it names the same entry. Otherwise it
   refuses with `offer-changed` and names the current offer. A version alone would not do, because a conflict that
   arrives with the pull does not change the queue's version (`refRecordVersion`).
2. **From a name.** A person who names an entry passes neither, and the start reads the entry then and holds it to
   that version. `--expected-version` alone is allowed, for a caller that has a listing.

The retry plans the entry's part again and repeats no branch or checkout step. It keeps the Errand's ID that the first
plan drew, because the branch is named from that ID (`planOpenOwnerUid`).

**A partial start checks all this before it takes the checkout, and those checks are final.** Its queue change comes
after the Errand is open. It takes its own member off, whatever else has changed, and never refuses with
`offer-changed`. If that write fails for another reason, the Errand stays open and the message says which member to
take off, which it does not today (`completePartialQueueDrop`). What is lost: a queue changed in that instant has one
Errand run in its old order.

**A start that fails after its entry moved** returns the entry through the same code as an abandon
(`rollbackAfterRefusal`, `prepareErrandReturn`), and says that the entry left the queue, so that the person can queue
it again. It does so only when the start was fully undone. Otherwise the Errand keeps its claim and its entry:

- **Setup left a checkout or a marker behind.** This stays as today (`durableResidue`), and the message names what was
  left.
- **The return is refused,** because an edit brought the entry back to its inbox meanwhile. The message gives both
  reasons, why the start failed and why the entry could not return, where today it gives only the second
  (`rollbackAfterFailure`). It says to put the first right and open the same Errand again by its name alone, which
  makes the missing branch (`recoverOpenIdentityBranch`). The entry is not named again, because the Errand already
  holds it. It does not send the person to an abandon, as the return's own message does today (`returnToDestination`),
  because an abandon refuses until there is a branch (`proveOrdinaryErrandAbandonmentPreservation`).

Between two clones the older rule still holds: an entry edited elsewhere while it was started here stays in its inbox
as well, and the listing marks it for as long as the Errand is open (`markSurvivors`, D1.5).

#### D1.5 — Entries in flight, and the limits of these checks

A partial Errand opens only in the clone's primary checkout, one at a time (`handleErrandOpen`). Just before it writes,
every command that moves, edits, splits, removes or queues an entry reads that checkout's marker. It leaves alone the
entry a partial Errand holds, and names the Errand. Only that Errand's own close writes it. The reason is that a close
keeps an entry that was edited under it (`removePartialOrigin`), so a changed date would leave finished work listed. A
marker that cannot be read, or a primary checkout that cannot be found from a linked worktree, is reported and does not
stop the write: stopping would block triage in every checkout over one damaged file, and the loss is a finished entry
that stays listed until its next review or, in a design unit's list, until its owner reaches it.

Only an Errand's owner takes an entry back out of its description. `mayRemoveEntry` limits only the list of a design
unit outside the backlog today, so anyone can route one out and free it for a second start while the first may still
be running. That is why there is no override. Someone who needs the work from an absent owner needs to take over the
Errand, which is outside this design (Non-Goals), and until then can add a copy as a new entry.

These checks hold between sessions that share one store and run this build. Outside that:

- **Two clones act on one entry before either syncs.** Both succeed and no text is lost, and the entry then has two
  homes. It takes two people, or one person in two clones, and the same entry. Nothing reports it, so someone finds the
  second copy by coming across it.
- **A partial Errand in another clone holds the entry,** or one here starts in the instant a move lands. Nobody notices.
  Two people can do the same work, or a finished entry stays listed until its next review. A team in the default mode
  meets this whenever two people pick the same entry.
- **A checkout on an older build** sends no observation, so its stale write is merged as before. The habit of starting
  and closing no Errand during a triage stays until every live checkout has merged this.
- **Two clones each remove one of a pair of duplicates,** and each keeps the one the other removes. Both entries go at
  the next sync. It takes two people, or one person in two clones, who choose opposite entries. Nothing reports it. Each
  removal's record names the other entry, and the text stays in the store's history (D1.7).
- **A start or a removal in one clone meets an edit made in another.** The store keeps the edit (`chooseEntries`), so
  the entry comes back to its inbox. Any edit does this: a changed label, a sentence, an answer at a review. It takes
  two people, or one person in two clones, who act on one entry before they sync. While the place it went to takes
  entries, the listing marks the entry as edited after it moved, and a start of it refuses (D1.2). Once that place has
  ended, as when an Errand closes, nothing marks the entry and it reads as ready. That is so even when a design unit
  sent it on to an Errand that is still open, because a move out of a unit's list leaves no receipt. Two things then
  stand before repeated work: `run-errand.md` checks the entry against the code first, and when the entry went straight
  to an Errand, the start says that this Errand has ended (`reportPriorErrand`). One that came back after a removal is
  found by the search in D1.7. Two different edits of one entry leave a conflict, which someone settles by hand.

So a command edits a shared entry in place only to record a person's answer about it, or to correct it. Queuing,
short-listing and abandoning leave it as it is.

#### D1.6 — The commands

| Command                                                                               | What it does                                                    |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `arc route <id> --from <list> --expected-version <v> --to <destination>`              | Moves one entry, as today, and gains the options below          |
| `arc route --file <file>`                                                             | Moves several entries, each with its own source and destination |
| `arc route --to <destination>` with an entry on standard input                        | Adds one, always under a new ID (D3.5)                          |
| `arc entry edit <id> --in <list> --expected-version <v>`, or `--file <file>`          | Changes an entry, or several, where they are                    |
| `arc entry split <id> --in <list> --expected-version <v> --file <file>`               | Replaces one entry with the parts, given as Markdown entries    |
| `arc entry remove <id> --from <list> --expected-version <v> --as <kind> --reason <t>` | Removes one entry; `--file` takes several from one list         |
| `arc entry removals <id>...`, or `--since <date>`                                     | Finds past removals (D1.7)                                      |

- A move that would replace the copy at the entry's new home with a late edit takes `--home-version`, the version of
  that copy. Without it the move refuses and gives the version, so the two copies are compared first.
- Where a command takes a file, `-` reads standard input. A set of moves, edits or removals is a JSON request. A split
  and a new text are Markdown.
- `arc route` and `arc entry edit` take `--kind`, `--area`, `--waits-on`, `--shapes` and `--opening` (D2.2, D2.3), and
  `--decided`, which says that a person made this decision and dates it (D3.1). `arc entry edit` also takes
  `--clear <field>`. A set gives the same, and the home version, as fields of each entry.
- `--opening` puts a sentence before the entry's text. When a new text is given too, the sentence goes before that.
- `arc entry edit --text <file>` replaces the entry's text, which is everything below its fields. In a set, each entry
  gives its own. It is there for a merge, where the entry that stays takes in what the other one says (D2.8). The
  heading, the ID, the fields and the `Routed from` line stay as they are. An entry is left as it was (`invalid-text`)
  when its new text is empty, or when the list would not read back with exactly that text there and every heading, field
  and other entry unchanged. A person's own rewriting still belongs in the file.
- **Every `arc route` and `arc entry` write reads the changed list back first.** It writes nothing for an entry
  (`invalid-text`) when a text or a value opens a comment and never closes it, or when the list would not hold just what
  was asked for, with every other entry as it was. A comment left open hides everything after it, even when it stands in
  backticks (`maskComments`). Today such an entry is added, and the ones added after it are not listed. When an entry
  already in the list is the cause, the refusal names it.
- **A split** keeps the original ID on the one part that carries it, or on the first when none does. The other parts get
  new IDs. Every part keeps `Created`, `Captured by` and `Reviewed`. All parts land in one write.
- `arc entry remove` replaces `arc user inbox-remove`, which goes. It takes `--kept` and `--kept-version` when another
  entry covers the one it removes (D1.7). Rights stay with `mayRemoveEntry`: anyone may remove from the project inbox or
  the list of a unit in the backlog, and only the owner from any other unit's list.
- `arc entry edit` and `arc entry split` follow the right to edit the list's file (`readProjectionEditRights`): anyone
  in the project inbox, each person in their own personal inbox, and the owner in a design unit's list, started or
  not, or in an Errand's description. Anyone else asks the owner, or moves the entry out first where a move is
  allowed, as it is from a unit in the backlog.
- A late edit that a move carries keeps today's rule as the one exception (`mayReplaceEntry`). In an inbox or on the
  list of a unit in the backlog, anyone's late edit replaces the copy there, which gives no new right, since anyone
  may already move that entry out. On any other unit's list only its owner's does. Anywhere else, an Errand's
  description included, the edit joins the original as a new entry that cites it (`prepareSurvivorCarry`).
- Every command has a `--json` result. A set's result names each entry with its outcome, and for one that was changed,
  its new version, and for one that was left, its code, reason, remedy and, where it applies, the version found.

Saving an edited file still works as it does now, and still merges. A person's own edits belong there. Triage and
review never save the file to record a decision, because the merge lets an edit beat a removal (`chooseEntries`): a
date saved just after another session started the entry would bring it back. A command's version check prevents that
within one clone.

#### D1.7 — Removals say why, and can be found

A removal takes a kind and a reason of one line, at most 300 characters.

| Kind        | When                                                                      |
| ----------- | ------------------------------------------------------------------------- |
| `declined`  | A person decided not to do it                                             |
| `folded`    | Its content is now in a design unit or an entry; `--kept` names the entry |
| `duplicate` | Another entry covers it; `--kept` names it                                |
| `done`      | It is already resolved; the reason says by what                           |

A partial Errand's close removes its entry as `done`, with the Errand's name as the reason, and asks nobody for one.

**The entry that stays is named and checked like the one that goes.** A removal as `duplicate` takes `--kept
<list>:<id>` and `--kept-version <v>`, and so does one as `folded` when the text went into another entry. The list can
be an inbox, a design unit's list or an Errand's description. Only a removal from a personal inbox can name a personal
entry as the one that stays (A1). From any other list it refuses (`kept-private`), because the others who read that list
could not see what covers the entry. It says to move the personal entry to the project inbox and name it there, or to
remove the personal entry instead. The removal also refuses when that entry has changed since that version
(`changed-entry`), and when it is not in that list or will not be once the request is done (`kept-gone`). Otherwise two
sessions that each keep the entry the other removes would together remove both. An Errand that closes meanwhile changes
nothing, because its work is done. One that is abandoned sends its entry back to an inbox, so the entry reads as gone
from the Errand.

The write's provenance (`CallerProvenanceSchema`) gains `removals`: for each entry its list, ID, title, kind, reason,
the entry that stays if there is one, who captured it and who removed it. It is stored as one JSON trailer on the
removal's commit. The message goes to Git on standard input, because `commitRefTreeOid` passes it as an argument today
and a large set would pass the limit on Windows. The commit's parent still holds the entry's full text, and both last as
long as the store's history, which nothing trims today. One request removes from one list, so that a reason given for a
personal entry is never written into a project record.

`arc entry removals` searches those trailers once for all the IDs it is given:

- It covers the project inbox, every design unit's list and the reader's own personal inbox. It never reads another
  person's.
- An ID is unique only within one list, so it returns every match with its list, title, kind, reason, date and people,
  and the entry that stayed.
- When the history of an ended design unit is not in this clone, it says so beside its results.

An entry deleted by hand in the file keeps its text in history and records no reason. An edit in one clone can also
bring back an entry that another clone removed. So that the earlier reason is in front of whoever decides again, the
triage read and the review read each run a narrower search, once for their whole batch. It covers the reader's
personal inbox and the project inbox, over the last two review periods, 180 days by default. An entry that came back
is due again one period later, which one period would just miss. What is lost: an older removal is found only by
asking for the ID.

#### D1.8 — The triage read

`arc inbox personal --triage` returns what a triage plan needs, in one read:

- each undecided entry, with its version, its fields, whether it still carries the old `Hold` flag, and its past
  removals (D1.7);
- the entries set apart from triage, each with its reason: queued, in flight, moved but edited since (`survivor`), in
  conflict, or malformed;
- the queue with its version, its conflicts, and any member whose entry is gone, with where the entry went;
- for each name in the entries' `WU_Target` fields, every open item it fits by a current or former name (D1.9), with its
  current name, type and owner, and for a design unit its state and its scope window as far as its own record tells.

The window is what `projectScopeWindow` gives without a checkout. A unit in the backlog or in planning reads `open`
unless it is paused, and one being integrated reads `closed`. One being built reads as unknown, because only its
checkout says whether its verification has begun. The result then points to `arc status <slug> --json`, which reads the
checkout and takes seconds. A name that nothing open has is reported as that, so an ended unit and a misspelled name
look alike. All this is for planning a triage: D2.8 reads the window again just before each move.

It reports facts and makes no recommendation. An entry in flight whose Errand began before entries had IDs is matched by
title, as `drain-inbox.md` § 2 does now. A plain `arc inbox personal` does none of this and costs what it does today.

#### D1.9 — Looking up open work

The triage read asks which open work a name fits (D1.8). Three rules below ask whether a name or an ID belongs to any:
waits (D2.4), the queue's offer (D2.7) and receipt cleanup (D3.5). Both ways to ask today also read finished work
(`selectLiveListingTips`, `selectLookupTips`).

The store gains one read that returns every open item with its current name, its former names and its UID. It reads
only the small metadata file each item keeps, which a lookup by name already reads (`captureLookupTrees`), and leaves
the archive refs out before reading. In this repository that is 192 files and 0.11 MB, where the archive's are 2.27 MB
and growing. It changes no answer about open work, because an archived record counts only when its item has no live
ref (`selectEndedOwners`), and it drops anything already completed. A partial Errand has no stored record, so the read
adds the one open in this clone, by the name in the primary checkout's marker. One in another clone cannot be seen, so
a wait on its name reads as over. A wait on its entry's ID does not, because that entry is still in its inbox. One
read serves a whole view, set or offer. A rule that needs more than a name reads that one record by the reference
returned.

When an open item's metadata file cannot be read, its name is not known either. So while any cannot be read, a name that
matches nothing is unknown and not over, the queue's offer passes over a member that waits on such a name and says so,
and receipt cleanup deletes nothing. A damaged record beside an intact metadata file changes no answer, because this
read never opens it.

#### D1.10 — Race cases with one right result

The queue's race tests run under the production `Queue` grammar. Their shared harness, `createInboxHarness`, declares
another one today.

| Case                                                                                                         | Result                                                                                                           |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| A queue set, after another session changed the queue since the listing                                       | Refuses                                                                                                          |
| A queue set, when a repair or another set lands after its check                                              | Refuses                                                                                                          |
| A queue set, when a conflict is recorded after the listing                                                   | Refuses                                                                                                          |
| A queue set while a conflict is open, without naming it                                                      | Refuses and lists it                                                                                             |
| A queue set, when an entry that joins is changed, moved or started after the listing                         | Refuses and names it; the queue is unchanged                                                                     |
| A queue set, when an unrelated capture lands in an inbox after its check                                     | Goes again and lands                                                                                             |
| A move, when an unrelated capture lands after its check                                                      | Goes again and lands                                                                                             |
| A move, when the same entry is moved elsewhere after its check                                               | Refuses, and names the new home when a receipt records it                                                        |
| A move of a personal entry, when another session queues it after the listing                                 | Refuses; the entry and the queue are unchanged                                                                   |
| A move of a personal entry, when the queue changes in another way                                            | Goes again and lands                                                                                             |
| A late edit, when the copy it replaces changes after the comparison                                          | Refuses with the version found                                                                                   |
| A late edit carried into the Errand that holds the entry, then the abandon                                   | Both land                                                                                                        |
| A removal, when the entry is edited after its check                                                          | Refuses with the version found                                                                                   |
| A removal from a unit's list, when someone else starts the unit meanwhile                                    | Refuses                                                                                                          |
| A start, after another session started the entry, while that Errand is open                                  | Refuses and names it                                                                                             |
| The same, once that Errand has closed                                                                        | Refuses, since the entry has gone                                                                                |
| The same, once it was abandoned and the entry returned unchanged                                             | Starts: the entry is free and has one home                                                                       |
| A start, a queue set or a move to a new place, of an entry that an edit brought back to an inbox it had left | Refuses and names the place it went to                                                                           |
| A start from an offer, when the queue changed and the offer is the same                                      | Starts                                                                                                           |
| A start from an offer, when the queue changed and the offer is another                                       | Refuses and names the current offer                                                                              |
| A start from an offer, when its pull brings a conflict about that entry                                      | Refuses and names the current offer                                                                              |
| A partial start, when the queue changes after its Errand opens                                               | The Errand stays open; its own member comes off                                                                  |
| A full start whose checkout step fails and is undone                                                         | The entry returns, and the message says it left the queue                                                        |
| A full start whose failed setup leaves a checkout behind                                                     | The Errand keeps its entry, and the message names what was left                                                  |
| A full start that fails after an edit brought its entry back to the inbox                                    | The Errand keeps its entry, and the message gives both reasons; opening it again succeeds once the first is gone |
| A partial abandon, when its entry has left the inbox                                                         | Ends, and frees the checkout                                                                                     |
| A close, when a queued entry waits on the closing Errand                                                     | Offers that entry                                                                                                |
| A close, when the closing Errand holds a queued entry                                                        | Reports that entry as finished with the Errand, and offers the next ready one                                    |
| A write whose observation is out of date                                                                     | Refuses without reading the list's saved versions                                                                |
| An edit of an entry in flight in this clone                                                                  | Leaves it and names the Errand                                                                                   |
| A set of moves where one entry changed                                                                       | Moves the others and names that one                                                                              |
| A set that names one entry twice                                                                             | Refuses; nothing is written                                                                                      |
| A fold of an entry someone has started                                                                       | The move refuses, and no text is copied                                                                          |
| A fold, when another session sends the entry on before it is removed                                         | The removal refuses, and the report names both places, or says that the second is not known                      |
| A merge, when the entry that stays changes after the two were compared                                       | The edit refuses with the version found, and neither entry is removed                                            |
| A merge, when someone starts the other entry before it is removed                                            | The removal refuses, and the report names both                                                                   |
| Two removals, each keeping the entry the other removes                                                       | The first lands; the second refuses and names the entry that has gone                                            |
| A removal, when the entry that stays changes after the two were compared                                     | Refuses with the version found                                                                                   |
| A move that deletes a receipt another session already deleted                                                | Goes again and lands                                                                                             |

### Part 2 — What the places mean

#### D2.1 — The places

| Place                | Meaning                                              | Leaves by                                            |
| -------------------- | ---------------------------------------------------- | ---------------------------------------------------- |
| Personal inbox       | Not decided yet                                      | Triage, or starting an Errand from it                |
| Project inbox        | Worth doing; ready, or waiting on something it names | Starting an Errand, joining a design unit, declining |
| Errand queue         | Chosen to run next, by one person                    | Starting the Errand, or taking it off                |
| Errand               | Started; the only claim on the entry                 | Closing or abandoning                                |
| A design unit's list | Part of that unit's design or work                   | Its owner folding, routing or declining it           |

- **What an entry needs decides where it goes.** The project inbox takes only work that can run as an Errand. An entry
  that needs a written design goes to the design unit it shapes, or becomes a new one. A personal inbox holds both kinds
  until triage.
- **Capture stays personal first.** Each person triages what their own sessions file, so a team needs no rotation for
  raw intake. A session that has already made the triage decision with its person may add an entry to the project inbox
  directly.
- **Triage empties the personal inbox,** except for entries that are queued or in flight and entries their person cannot
  decide yet. Those last ones need no flag and come up at the next triage.
- **The queue claims nothing.** Another person can start an entry that is in your queue.
- **"Hold" is retired.** No command or guidance writes `Hold`. An entry that carries it counts as not decided yet, in
  the housekeeping count as elsewhere, and `Hold` no longer causes a reminder. `Remind` works as it does now. The
  first triage that finds such entries asks about them as one group and moves none by itself. The routing method's
  `hold` outcome is a different thing and keeps its name: it puts an entry on a named design unit's list.
- **This applies in every `pm.mode` except `external`.** Under `none`, the default, there is no other place for "not
  now". The store and commands already serve the project inbox in every mode, so this is a change of guidance. The
  roadmap and backlog conventions stay with `arc-in-git`.
- **Under `external` the tracker takes the project inbox's role.** Decided work goes where the project's convention
  says, as `drain-inbox.md` § 4 has it. After a change to that mode, entries already in the project inbox stay usable
  until they are started, moved or declined. Nothing new joins them, except that an abandoned Errand returns its entry
  where it came from. Only personal entries join the queue. Project entries already queued stay, and any other can
  still be started by name. This is guidance, and no command reads the mode for it.

#### D2.2 — Fields

Five fields join the entry grammar (`ENTRY_FIELDS`):

| Field         | Value                                                   | Written by                                                                     |
| ------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `Kind`        | `Fix`, `Improve`, `Find out` or `Decide`                | Triage, or whoever adds to the project inbox                                   |
| `Area`        | A name from the project's list                          | The same                                                                       |
| `Waits on`    | One line of text; names in backticks are checked (D2.4) | The same, only while it waits                                                  |
| `Captured by` | An ARC identity                                         | The command, when an entry first leaves a personal inbox or is added elsewhere |
| `Reviewed`    | A date                                                  | The command, when a person decides (D3.1)                                      |

| List                             | Keeps, beside what it keeps today                                             |
| -------------------------------- | ----------------------------------------------------------------------------- |
| Personal inbox, and descriptions | All five; the two share `PERSONAL_FIELDS`                                     |
| Project inbox                    | All five                                                                      |
| Inbound list                     | `Captured by` and `Reviewed`. The unit is now the home, so the other three go |

- `Waits on` mixes names and words, so it is read as one line with its backticks kept. The reader for `Shapes` will
  not do: it strips them from a line that is one name (`readShapes`), and then nothing says the name is to be checked.
  The other four are read as values in backticks (`managedFieldValue`).
- **No field's value is validated against a list.** Any one-line value that is not empty is accepted, and in the four
  read in backticks it holds no backtick itself. The one other limit is that it leaves no comment open (D1.6). A closed
  check would set aside every entry in a removed area, and the store refuses writes to a list holding such an entry. It
  would also refuse entries in a checkout whose branch still has an older list. An unknown kind is accepted for the same
  reason, so an older build tolerates one that a newer build adds.
- Nothing changes `Captured by` once it is set. An entry still in a personal inbox was captured by that inbox's
  person. Any other entry without the field counts as anyone's.
- **An added entry is new,** whatever its text brings. `arc route` drops `Hold`, `Reviewed`, `Captured by` and `Created`
  from the text it is given and sets that day's `Created`. Outside a personal inbox it also sets `Captured by`.
  `--decided` dates it when a person has already answered.
- A late edit carried onto an entry that already moved keeps the fields of the entry at its new home
  (`replacementProse`).

#### D2.3 — The opening sentence, kinds and areas

**An entry in the project inbox opens with one sentence** saying what goes wrong and for whom, because titles name
code and rarely say why a person should care. It is the first paragraph after the fields, when that is not a list
item. Triage writes it with `--opening`. Entries already in this repository's pool get theirs in one edit (D3.6). An
entry without one shows only its title, and gets one when a review keeps it. The template that `arc route --template`
prints for the project inbox includes the sentence and the fields its author fills in (`Waits on`, `Kind`, `Area`).
Today it writes a field list of its own (`entryTemplate`). There is no limit on an entry's length. Analysis that
shapes a design unit goes in that unit's draft.

The heading's `[ ]` stays. Nothing ticks it. It says "pending work item" at a glance.

**Kinds are ARC's own fixed list,** because each changes what happens next. `Fix` means something behaves wrongly.
`Improve` means it works and could be faster, clearer or simpler. `Find out` means the result is an answer, so its
size is unknown. All three can be ready to run. `Decide` means someone must decide before anyone can build it, and it
is never offered as ready. The answer changes its kind or sends it elsewhere.

**Areas are the project's own list,** a new setting `inbox.areas`: names in brackets, separated by commas. Spaces are
allowed inside a name. It is empty by default. With no list, the view groups by kind and by whatever areas entries
carry.

- A write that names an unlisted area lands and warns with the list.
- **Add** by editing the setting. **Remove** the same way; its entries show under "not on the list" until relabelled.
  **Rename or merge** by editing the setting and giving its entries the new name in one set (`arc entry edit --file`),
  which leaves out any that changed. **Split** the same way, with a judgment for each entry.

This repository sets Tests and CI, Review, Storage and sync, Errands and inbox, Design-unit lifecycle, Session start and
status, Checks and hooks, Guidance and skills, and Setup and config.

#### D2.4 — Waits, and what is ready

Every value in backticks on a `Waits on` line is something to wait for the end of. The rest of the line is for people.
Each value is read in this order:

| In backticks                                      | What it names                                                    | Over when                          | Otherwise |
| ------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------- | --------- |
| A date, `YYYY-MM-DD`                              | That day                                                         | The local calendar date is past it | Open      |
| Eight hex digits                                  | An entry, even if a unit's name looks the same                   | Never by itself                    | See below |
| A slug                                            | A design unit, cohort or Errand, by its current or a former name | Nothing open has that name         | Open      |
| Anything else, or a slug that fits two open items | Nothing that can be checked                                      | Never by itself                    | Unknown   |

An entry is open while it is in the project inbox, in the reader's own personal inbox, or in an open Errand's
description, which its latest receipt names. Anywhere else it is unknown, since it may be open in a unit's list or in
another person's inbox. The reader sees "not found in either inbox or an open Errand". That is also the answer for an
entry that never waited in an inbox, such as the one an Errand started from typed text holds, because it has no
receipt (`prepareTextDescription`). A wait names that Errand instead.

A line with nothing in backticks is unknown. So is a name that matches nothing while some open work cannot be read
(D1.9). That covers a stage short of the end, such as a spec's approval, and anything outside ARC. Each review asks
about it.

| Kind               | Wait                            | Status                            |
| ------------------ | ------------------------------- | --------------------------------- |
| `Decide`           | Any or none                     | Needs a decision                  |
| Any other, or none | None                            | Ready                             |
| Any other, or none | Everything named is over        | Ready, with "its wait looks over" |
| Any other, or none | Something named is open         | Waiting                           |
| Any other, or none | Nothing open, something unknown | Needs a look                      |

"Looks over" is a prompt and shows the whole line, so that words outside the backticks are read. Nothing rewrites the
entry until someone decides.

A write that sets a wait warns when a name matches nothing open, because a misspelled name would read as over at once.

#### D2.5 — The view

`arc inbox project` becomes the view. It prints:

1. counts by area and kind, and the age of the oldest entry in each;
2. entries that need a decision;
3. entries due for review (D3.2);
4. ready entries, then waiting ones, then ones that need a look, grouped by area;
5. entries set apart, each with its reason: in flight in this clone, in conflict, or edited after they moved. None of
   these counts as ready, and the queue's offer passes over each of them. Today it does so for all but an entry in
   flight (`inspectMember`).

Each entry prints the `[ ]`, its ID and version, its kind and age, its title, and the first sentence of its opening,
up to 200 characters. It prints the wait line where there is one, and the new home of an entry that was edited after
it moved. `--area` and `--kind` narrow all of it. Malformed entries are named on standard error, as today.

The JSON form keeps every field it has (`InboxRowSchema`) and adds, for each entry, its status or why it is set apart,
its wait with what each name resolved to, whether it is due, its age in days, and its opening. The projected file
stays the editable source, and no second file is written.

#### D2.6 — Choosing from a short list

A new supplemental workflow, `choose-errands.md`, turns the view into five to ten candidates:

1. Read the view's JSON. Take ready entries, and entries whose wait looks over.
2. Prefer defects that still bite, work that unblocks other work, and groups that one Errand could clear together.
3. Check each candidate against the code. Drop one that is no longer true and recommend removing it.
4. Present each with its opening sentence, the reason it is on the list, and a rough size. For one that has none,
   draft it and show it without saving it, since saving it would edit the shared entry (D1.5).
5. The person picks. The picks join the queue in their order, each at the version that was shown (D1.3). Under
   `external` a pick is started by its name instead (D2.1).

A person reaches it by asking, from the end of housekeeping, or from the picker that `arc-session --errand` shows when
no work is named (`pickErrand`). That picker gains one choice, "Pick from the project inbox". Beside it, it lists every
Errand entry in the personal inbox, apart from those marked as edited after they moved. Today it lists only those that
carry `Hold` or `Remind`, which would leave it almost empty once `Hold` goes. The picker hands on the version it showed,
as `--expected-version` (D1.4). If the start's pull changed that entry, the start refuses, and the person sees the new
text before choosing again.

#### D2.7 — What the queue does with this

- **The offer passes over an entry that is not ready,** by the statuses in D2.4, and one that is in flight in this
  clone, and says why. Today `inspectMember` reads neither a kind, a wait nor the primary checkout's marker. `arc
  errand next` and the session agenda name every member passed over before the one offered. The offer's other checks
  also stop reading finished work (`openErrandHolding`, `markSurvivors`), using D1.9.
- **A close works out the next offer as the queue will stand once the Errand has ended,** and prints it only then. A
  queued entry that is then gone from its inbox because that Errand held it is reported as finished with it. The close
  does not write the queue (D1.3), so the member stays until the person's next set. Today the offer is chosen while the
  Errand still counts as open and is printed even when the close refuses (`prepareInbox`, `removeInbox`). So an entry
  waiting on that Errand would be passed over, the one offered in its place would then refuse to start, and the close
  says of an entry the Errand holds to resume it there.
- A person can still start an entry that is not ready by naming it, but not one that is in flight or marked as edited
  after it moved (D1.2).
- **Queuing writes nothing to the entry.** A date there would be an edit, and would bring the entry back if someone in
  another clone had started it meanwhile (D1.5). What is lost: a teammate's review can recommend declining an entry in
  someone else's queue. It leaves only on that teammate's answer, and its member then shows as gone.
- Text a person sees says "queued", where `buildErrandNextResult` says "execute-bound" today.

#### D2.8 — Triage asks for decisions

`drain-inbox.md` § 3 stops before any write and shows the whole plan. That dates from when a drain was carried out on
a branch and landed whole. Each move is now one store write, and whoever owns the list an entry has joined can send it
on. So stops on named outcomes replace it.

**Goes ahead, and is reported afterwards:**

- a move to the project inbox, when ADR-037's four questions are all clearly answered no and the entry was filed as an
  Errand;
- a move to a design unit that has started and clearly owns the entry, when at least one of the four is clearly yes,
  the entry was filed as spec-worthy, and `arc status <slug> --json` reports the unit's `scopeWindow` as `open` just
  before the move;
- a move to a design unit nobody has started, under the same test, when the agent can say why nothing is lost by
  waiting. The report gives that reason for each.

A unit that leaves its window in the same moment still gets the entry, in its own list, where its owner sees it, unless
it no longer takes entries, when the move refuses.

**Stops for the person: everything else.** An outcome that neither list names stops too. The ones known now are:

| Stop                                                                                                | Kind                  |
| --------------------------------------------------------------------------------------------------- | --------------------- |
| A decision, an unclear home, a new design unit, splitting an entry, or settling a queue conflict    | Design                |
| What becomes of the entries that still carry `Hold`, asked once about the group                     | Design                |
| Declining an entry, removing it for any other reason, or merging duplicates                         | The person's own word |
| Sending an entry to an unstarted design unit when waiting costs something, or the agent cannot tell | The person's own word |
| Replacing a damaged queue                                                                           | Break-out             |
| Settling an entry edited after it moved, where that could drop work already routed                  | Break-out             |

_Design_ means the answer shapes the work. _The person's own word_ means only they can commit to it. _Break-out_ means
the ordinary path failed and going on could lose something. The kind is a label: the condition in the first column
decides. None of these is a quality gate, no autonomy setting releases one, and one triage puts all of them in one ask.

- **On request,** every move is shown before it happens.
- **Running something now.** The agent may propose entries worth running straight away, in the same ask. The ones the
  person picks join the queue, and housekeeping hands them to `run-errand` when it has finished, as it does today.
- **A backlog unit's own list,** when the person asks to go through it, follows the same stops.
- **The agent asks two questions of each entry bound for an unstarted unit:** what waiting costs, and what the unit is
  waiting for. Of 668 entries on 104 unstarted units, five could not wait, so the loss is real and rare. When an entry
  cannot wait it is split, if the part that hurts now passes the routing method's test for an Errand by itself. That
  part becomes an Errand, and only the design question goes to the unit. When no part does, the person decides whether
  to plan the unit sooner. The person can waive the stop for a named unit during one triage.
- **A fold moves the entry first.** The entry moves to the unit's list, and its text is worked in from there and removed
  as `folded`. When that removal finds the entry gone, because another session sent it on meanwhile, its text is in two
  places. The report names both, or says that the second is not known (D1.2), and the person says which keeps it. If
  someone has started the entry, the move refuses before any text is copied. A new design unit is created first and
  takes its entries the same way. The unit stays even when none of them arrives. The report names what was left behind
  and why, and for an empty unit gives the `arc abandon` command, which the person runs if they no longer want it.
- **Planning moves first too.** When a draft, spec or task list takes in an entry from either inbox, the entry moves to
  the unit's list first and is settled there in the same pass. Today it stays where it was until activation
  (`strategy-planning-module.md` § Shared-Inbox Write Discipline), and someone can start it in between. The same pass
  settles it because `create-spec.md` and activation go no further while that list holds entries.
- **Duplicates.** Before a move to the project inbox, triage compares the entry with entries and open Errands in the
  same area. Two people who triage before either syncs can still each send one. When the person agrees to a merge, the
  entry that stays takes in what the other one says (`--text`, D1.6), and only then is the other removed, as `folded`,
  naming the one that stays at the version the edit gave it. If the edit refuses, nothing is removed. If the removal
  refuses, because someone changed or started the other entry meanwhile, both still stand and the report names them. If
  it refuses because the one that stays has changed or gone, the other keeps its place and the report says so.
- **Messages to other sessions** keep their rule in the routing method (§ Live target).

### Part 3 — Upkeep

#### D3.1 — Two dates

| Date       | Meaning                              | Set by                                                                                                      |
| ---------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `Created`  | When the entry was captured          | The first write, if it has none, and always when a command adds the entry. No command changes it afterwards |
| `Reviewed` | When a person last answered about it | A move, an edit or an added entry marked `--decided`, and nothing else                                      |

- A move, a return, a split and a carried late edit keep both. Today a move resets `Created` (`entryForDestination`) and
  holding restamps it.
- A move that triage makes without asking leaves `Reviewed` alone. So do a change of labels, queuing an entry and
  abandoning an Errand. It is one rule in both protection modes, and it keeps those acts from editing a shared entry
  (D1.5). What is lost: an entry that someone else has queued, or that was just put back, can come up for review.
- An entry whose `Reviewed` is missing, or is not a calendar date, counts from `Created`. One with neither is due at
  once.
- `inbound.retriage_after_days` counts the same way, so an inbound entry a person has just moved is not reported as
  old. One that triage moved without asking keeps its capture date, and can put its unit over the threshold on the day
  it arrives. That is meant: the unit's owner has not answered about it yet.

#### D3.2 — Review by age

An entry in the project inbox is **due** when its date is `inbox.review_after_days` old, 90 by default. A decided move
and a decision to keep each restart the count, and a start takes the entry out. So an entry that is due is one nobody
has answered about in that time. Someone may have queued it, or started it and put it back, which the date does not
show.

`arc inbox project --review` returns every due entry, with its past removals (D1.7), in the order housekeeping takes
them: entries more than 30 days overdue, whoever captured them; then those the reader captured; then anyone's. Within
each it is oldest first. It leaves out the entries that D2.5 sets apart, since no answer could be carried out on them
until that is settled, and the view lists them with the reason. It also leaves out an entry in the reader's own queue
that the queue's offer would not pass over (D2.7), which the reader has chosen. Any other entry there is reviewed like
the rest, because nothing else would ask about it.

Housekeeping runs it as a second step, after triage. It takes ten entries at a time and says how many remain. The
agent checks each against the code and puts the batch to the person in one ask, with a recommendation for each, from
the first row that fits:

| The entry                                                                | Recommendation                                    |
| ------------------------------------------------------------------------ | ------------------------------------------------- |
| Is no longer true                                                        | Remove, as `done` or `declined`                   |
| Waits on something still open                                            | Keep: nobody could have chosen it                 |
| Waited on something now over                                             | Keep and clear the wait: this is its first chance |
| Waits on something unknown                                               | Ask what it waits for now, then as above          |
| Is a decision with one answer the agent can defend                       | That answer                                       |
| Protects something the agent can name, such as a defect that still bites | Keep, and say what                                |
| Is none of these                                                         | Decline                                           |

**Nothing leaves without the person's answer.** One they do not answer stays due. Keeping an entry sets `Reviewed`,
and writes an opening sentence where it has none. No autonomy setting releases this ask. Housekeeping offers the next
batch while there are due entries it has not yet asked about, and asks about each at most once in one run. So a batch
left for later never hides the ones behind it.

Between reviews nothing rechecks an entry except a short list (D2.6) and the start of its Errand, so one that has
become false stays listed until then.

The default is to let go because entries arrive faster than they leave. What is lost is some real work that would have
to be found again, and its text and reason can still be looked up.

The main trigger is the existing session-start offer, which appears when the personal inbox has something to triage.
Session start does not look for due entries, since that would add work that grows with entries. A project whose people
stop housekeeping reviews nothing, so the view shows what is due as well.

#### D3.3 — Size brings reviews forward

There is no set number of entries. The project inbox is one record with a cap of 1 MiB (`PROJECTED_RECORD_MAX_BYTES`),
650 to 700 entries at today's size, which one person's growth reaches in about six months.

- Past half the cap, `--review` also returns the entries not yet due, closest to their review date first. Housekeeping
  puts them to the person the same way, until the list is back under half, the person stops, or it has asked about
  them all. If the list is still over half then, the report says so and names the largest entries.
- A write that leaves any inbox or inbound list over 80% of the cap says so, going by the list as stored after any
  merge. Today the first sign is a refused write.

#### D3.4 — What housekeeping reports

`--review` also returns four reports, each read once:

- **Movement:** how many entries arrived in the project inbox and left it in the last 30 days, found by comparing the
  list with its newest version that is at least 30 days old. The search follows the first parent of each commit on the
  list's ref, so where two clones' histories meet it stays on one line, and entries that came in from the other line
  since then count as arrivals. An entry that came and went in between counts in neither. A younger list is compared
  with its first version, and the report says so.
- **Declines by others:** entries the reader captured that someone else declined in the last 30 days, from the project
  inbox or an open unit's list. A search since an earlier date (D1.7) covers a longer absence.
- **Entries waiting on unstarted design units:** how many, and the age of the oldest.
- **Entries set apart:** each project entry that D2.5 sets apart, and so the review leaves out, with the reason.

#### D3.5 — Receipts are deleted once they are not needed

Every move writes a routing receipt to each inbox it touches. Each move now also deletes old ones, in the same write,
from the inbox groups it writes to.

- **A receipt goes** when it is more than 30 days old and its entry is in neither the project inbox nor the mover's
  personal inbox, and the latest receipt for that entry does not name an open Errand. While an entry is open, all its
  receipts stay, because `markSurvivors` and `prepareReturnEntry` read them and an older one must not outlive a newer
  one.
- **Adding an entry writes none, and always gives the entry a new ID.** Today every capture writes a receipt
  (`prepareInsert`), and under partial protection a person who captures and closes but rarely moves would collect them
  for good. For a new ID, everything that reads receipts decides the same without one. Text that brings an ID gets a new
  one too, where today it keeps its own. Otherwise the copy could look free while an Errand holds the original
  (`openErrandHolding`). What is lost: adding the same text twice makes two entries, where today the second is refused
  while an entry with that ID is still listed.
- **It reads nothing finished.** The move already holds every receipt and at least one inbox, and reads the other.
  Whether an Errand is open comes from D1.9, asked once for a whole set and only when some receipt is old enough.
- **An entry in another person's inbox** cannot be checked and need not be, since that person's own group keeps a copy.
- **If open work cannot be read, nothing is deleted** and the move goes ahead.
- **If another session deleted the same receipts first,** the write is refused as changed and goes again under D1.2.

The set is then bounded by the moves of the last 30 days and by the moves open entries have made. An entry that was
started and abandoned hundreds of times would keep every one of its receipts, which is accepted. What is lost: when a
move and an edit made in another clone take more than 30 days to meet, the edited entry can come back unmarked and be
triaged twice.

#### D3.6 — One edit of this repository's inbox

This repository's project inbox was filled by hand on 2026-12-22, and entries have been added in the same form since.
None has a label the shipped reader can read, or an opening sentence. When this lands, one edit brings every entry then
in the list to the shipped grammar. It is a save of the file, because no command changes `Created`. ARC ships no
migration for it, and nothing runs again later. The edit:

- writes each entry's opening sentence, drafted from its own text;
- puts the earliest date an entry kept back in `Created`, for those that have one on a line of its own ("In the
  personal inbox since" or "First captured"). Most look like the day an entry was last held, not the day it was
  captured, and many share a day. So entries come due in groups, which batches of ten absorb;
- puts `Kind` and `Area` values in backticks, without which they read as absent;
- checks that each wait names only what it waits for the end of, in backticks. Some name a unit and mean an earlier
  stage of it, name a project ARC does not know, or have a code symbol in backticks. Those parts become plain text;
- sets no `Reviewed`, because one shared date would bring every entry up on the same day.

The save edits every entry, so one that another session started or removed after the edit began would come back
(D1.5). The text is therefore drafted first, then applied to a freshly refreshed copy and saved at once, while nothing
else changes the list.

The maintainer's working-memory entry `a84df9d5`, "The project inbox is in use", describes moving and labelling by hand
and names this change as its end. It is then deleted.

### Shipped text that changes

| Text                                                                                                                 | Change                                                                                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `drain-inbox.md`                                                                                                     | Rewritten around the triage read, the stops in D2.8, sets, and the review step                                                                                                                                                                                                                             |
| `choose-errands.md`                                                                                                  | New (D2.6)                                                                                                                                                                                                                                                                                                 |
| `route-discovered-work.md`                                                                                           | The two drain doors' stops; removal, `_Shapes:_` and split by command; the fold order, at the planning door as well as the drain's                                                                                                                                                                         |
| `run-errand.md`                                                                                                      | Checks the entry against the code before the Errand opens, however it was chosen, and asks to remove one already resolved as `done`; passes on `--from-offer` and the version; what a refused start means                                                                                                  |
| `strategy-session-operations.md` § INBOX.USER                                                                        | The places; the retain flag goes                                                                                                                                                                                                                                                                           |
| `strategy-work-organization.md` § Entry path                                                                         | A start in the same clone refuses an entry that changed, and takes its own member off the queue even when it was re-ranked. What holds between clones stays                                                                                                                                                |
| `strategy-planning-module.md`                                                                                        | The project inbox serves every mode except `external`; planning moves an entry before it takes in its text                                                                                                                                                                                                 |
| `strategy-work-planning.md`, `strategy-team-coordination.md`, `README.md`, the `pm.mode` comment in `arc-config.yml` | Stop tying the project inbox to `arc-in-git`                                                                                                                                                                                                                                                               |
| `DEV-RULES.ARC.md` § Discovered Work Routing                                                                         | Where a decided entry goes                                                                                                                                                                                                                                                                                 |
| `create-spec.md`, `activate-design-unit.md`, `verify-design-unit.md`                                                 | `arc entry remove` in place of `arc user inbox-remove` and of deleting a row by hand                                                                                                                                                                                                                       |
| `activate-design-unit.md` § 5                                                                                        | Stays, for entries a plan took in before planning moved them first (D2.8), and runs in every mode. It removes one only when the plan covers everything the entry says now, and otherwise asks the unit's owner. Today it is skipped under `none` and `external`, so they would still be offered as Errands |
| `classify-design-unit.md` § Boundary tests                                                                           | The agent settles an Errand or a design unit when the four answers are clear and match how the entry was filed (D2.8)                                                                                                                                                                                      |
| The `arc-inbox` skill                                                                                                | The new commands and fields. It no longer bars a session from adding a decided entry to the project inbox (D2.1)                                                                                                                                                                                           |
| The `arc-housekeep` skill                                                                                            | Says that housekeeping also reviews the project inbox                                                                                                                                                                                                                                                      |
| `QUICK-REFERENCE`, command help, `arc-config.yml`, and the template `arc route --template` prints                    | The new commands, fields and two settings; the opening sentence                                                                                                                                                                                                                                            |

Each rule goes at the step that uses it, and each term is defined once, in `strategy-session-operations.md`.

### Decision records

A new ADR, **ADR-053**, records what each place means and how entries leave it. It ships with the implementation. Two
existing ADRs each gain a pointer to it, because it replaces clauses in both:

- **ADR-037** has the person choose between an Errand and a design unit at the drain's stop. The agent now settles that
  when the four answers are clear and match how the entry was filed.
- **ADR-042** item 3 says a start takes the version it read, and an entry edited meanwhile also stays in its inbox.
  Within one clone a start now refuses. Its operational section says a queue reference re-ranked after the start read
  the queue stays queued; the start now takes it off. Between clones both still hold.

One decision of the storage contract changes with no pointer, because no ADR holds it: a whole-queue set no longer
merges with another session's in the same clone. Between clones the queue still merges as an entry list (ADR-035 item
7).

| Decision                                                                                                                            | Record                                           |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| The places, hold's retirement, and every mode except `external` (D2.1)                                                              | ADR-053                                          |
| Labels on the entry; kinds fixed by ARC; areas guide and never validate (D2.2, D2.3)                                                | ADR-053                                          |
| Waits compared with open work; what counts as ready (D2.4)                                                                          | ADR-053                                          |
| Triage stops on named outcomes; the agent settles a clear home (D2.8)                                                               | ADR-053, replacing in ADR-037                    |
| Two dates, one set only by a person's answer; review after 90 days; the default is to let go; size brings it forward (D3.1 to D3.3) | ADR-053                                          |
| A decision's write checks what it was read from; a start refuses a changed entry (D1.1, D1.2, D1.4)                                 | ADR-053, replacing in ADR-042                    |
| A whole-queue set refuses a changed queue; conflicts are settled by name (D1.3)                                                     | ADR-053                                          |
| Triage and review write by command and never save the file (D1.6)                                                                   | ADR-053                                          |
| Only an Errand's owner takes an entry back out of it (D1.5)                                                                         | ADR-053                                          |
| A removal takes a kind and a reason, kept in the store's history (D1.7)                                                             | ADR-053                                          |
| A removal names the entry that stays, and refuses once that has changed or gone (D1.7)                                              | None: visible in the command                     |
| An entry that came back after it moved is settled before it is used (D1.2)                                                          | None: visible in the command                     |
| Receipts go after 30 days once the entry is closed (D3.5)                                                                           | ADR-053                                          |
| Several moves, edits or removals go in one request (D1.6)                                                                           | None: visible in the command                     |
| An entry that changed stays while the rest of its set lands (D1.2)                                                                  | None: visible in the command                     |
| `arc entry`, and `arc user inbox-remove` going (D1.6)                                                                               | None: visible in the command                     |
| An added entry always gets a new ID (D3.5)                                                                                          | None: visible in the command                     |
| A command replaces an entry's text, for a merge (D1.6)                                                                              | None: visible in the command                     |
| Entries in flight are skipped by the commands, where guidance did it before (D1.5)                                                  | None: the same rule, moved                       |
| Planning moves an entry before it takes in its text (D2.8)                                                                          | None: guidance, in `strategy-planning-module.md` |
| A read of open work alone (D1.9)                                                                                                    | None: internal to the store                      |
| The view, the short list, the triage and review reads (D1.8, D2.5, D2.6, D3.2)                                                      | None: visible in the command                     |
| `Captured by`, the 80% warning, the reports, the one-time edit                                                                      | None: tactical                                   |

## Alternatives & Rationale

| Considered                                                       | Why not                                                                                                                                                                                 |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep "hold", with a clearer meaning                              | It would still be one flag for three states. A place, a named wait and the queue say which                                                                                              |
| Move the pool and change nothing else                            | A pool nobody can scan is where things go to be forgotten, in whichever list                                                                                                            |
| Close old entries automatically                                  | In a study of four Eclipse projects, 10 to 17% of the bugs eventually fixed took over six months. Age prompts; people close                                                             |
| Keep by default at review                                        | Entries arrive faster than they leave. If keeping needs no reason and declining does, the pool only grows                                                                               |
| A fixed maximum number of entries                                | No evidence was found for one. The record's size is the real limit, so size brings reviews forward                                                                                      |
| A third date for the agent's own checks                          | One of 199 entries had been finished. A recheck when an entry is short-listed or started catches the rest                                                                               |
| Validate areas and kinds                                         | One renamed area would make a list unwritable, and checkouts on different branches would disagree                                                                                       |
| A managed field for the opening sentence                         | The sentence is prose for people. A field would duplicate the entry's first paragraph                                                                                                   |
| Check the entry's version in the store, not the whole list       | It would be a new store mechanism. Observing the list and trying again gets the same result with the comparison the store already makes                                                 |
| Merge two whole-queue sets, as today                             | Merging two orders gives an order nobody chose. Rebuilding costs one read                                                                                                               |
| Mark an entry as started from here                               | A start does not publish, so a mark would reach nobody until a sync. The two belong together                                                                                            |
| Claim an entry by moving it to your own inbox before starting    | A start is already the claim, so the move adds a step, and other clones see neither until it is published. A claim nobody acts on hides shared work in one person's list, as `Hold` did |
| A new record kind for removals                                   | An older build refuses every inbox listing once it meets a path it does not know (`decodeCapturedEntry`)                                                                                |
| Keep a removal's reason in a routing receipt                     | Every listing reads every receipt, so it would add to a cost this design bounds                                                                                                         |
| Follow an entry that came back to where it is now                | A step can sit in another person's inbox, and carrying an edit past one inbox changes where an abandon returns the entry. Refusing at the mark needs neither                            |
| Change the store so that a removal beats an edit                 | It affects every entry list, and could drop text someone had just written. With picks and abandons kept out of the entry, only a real edit meets this                                   |
| Date an entry when it is queued, or when its Errand is abandoned | Each date is an edit, so it would bring back an entry started in another clone. Under partial protection it would also give the abandon a write that could leave it stuck               |
| One command for moves, edits, splits and removals                | A mixed request needs a mixed result, and one removal's reason must not reach another list's record                                                                                     |
| Keep the stop over the whole plan                                | It asks a person to confirm moves that carry no decision, which hides the ones that do                                                                                                  |
| Send entries to unstarted units without a stop                   | An urgent entry can vanish into a unit with no urgency of its own, and has                                                                                                              |

## Cross-cutting Considerations

### Authority and trust

- A person decides every decline, merge, new unit and split. The agent moves an entry only to a place where it stays
  visible. The owner of the list it joins can send it on; for another person's unit outside the backlog that is only
  that person, so the report names every such move.
- Rights stay with `mayRemoveEntry` for taking an entry out and `readProjectionEditRights` for changing one. They gain
  the rule that only an Errand's owner empties its description. A carried late edit keeps the exception in D1.6.
- Anyone who can read the state remote can read a personal inbox once it is synced. That is so today. No command shows
  one person another's entries, reasons for removing them, or matches from them.

### Performance

`DEV-RULES.PROJECT` § Cost at scale bars added work that grows with history from session start and `arc inbox`.

| Where                                                 | Added work                                                                                   | Grows with                                     | Bound                                        |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------- | -------------------------------------------- |
| Session start, `arc inbox`, sync, every refresh       | Receipts of the added moves                                                                  | Moves in the last 30 days                      | Each move deletes older ones                 |
| `arc inbox project`                                   | One read of open work's names, and the primary checkout's marker                             | Open work                                      | The read only when an entry waits            |
| The queue's offer                                     | The same read, for members that wait or were started, and that marker                        | Open work                                      | Stops at the first ready member              |
| The triage read, and `--review`                       | The queue, that marker, and a search of two lists for removals                               | Writes to those two lists in the last 180 days | Two review periods; only when asked for      |
| The triage read, when an entry names a unit           | The open-work read, and the record of each unit named                                        | Open work                                      | One record for each name; no checkout        |
| A move, edit, split, removal or queue set             | A version check, and the primary checkout's marker                                           | Nothing                                        | Three attempts                               |
| A move with old receipts, or a write that sets a wait | The same read                                                                                | Open work                                      | Once for each set                            |
| `--review`: its four reports                          | One older version of the list, one read of unstarted units' lists, and a search for removals | Units not started; writes in the last 30 days  | Once each housekeeping                       |
| `arc entry removals`                                  | One search of the store's history                                                            | Every write ever made                          | Only when someone asks for an ID or a period |

- A search of this kind passed over all 25,711 stored commits in about 115 ms, and over the 1,782 of the two inboxes
  in about 17 ms.
- A first lookup by name takes about 160 ms with finished work included. `arc inbox project` takes about 550 ms today,
  and must stay within the 1 s that ADR-049 sets.
- The open-work read, the triage read and `--review` read no finished work.
- Listing receipts reads the whole project registry, which grows with units abandoned or split up. A listing of an inbox
  that has entries does that today. The triage read does it once, also when the inbox is empty.

### Stored shapes and older builds

ADR-047 asks that stored records stay readable across builds, and that each changed shape has a row in the
storage-coupling register (`cohort-state-storage.md`). No record kind is added and no old shape is dropped. This change
adds the rows: the five entry fields, with `Hold` still read; the removals trailer; and receipts that are no longer
written for an added entry or kept past their use. It closes the register's open row for this unit, on moving an entry
from an inbox to a design unit's list, because D1.1 checks both ends.

| Added                                        | What an older build does with it                                                                               |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| The five fields on entries                   | Keeps them as ordinary lines. Still resets `Created` on a move                                                 |
| The same fields, when it carries a late edit | Knows none of them, so the edited copy's labels and dates replace the current ones until someone corrects them |
| `removals` in a write's provenance           | Ignores the trailer (`parseStoreCommitProvenance`), and removes entries without recording one                  |
| Fewer receipts                               | Nothing: it reads whatever receipts are there                                                                  |

An older build meets the new fields from the moment one checkout writes them, and catches up when it merges the base
branch. The queue's request and listing are read only by the build that prints them.

### Refusals

Every new refusal names the condition, the remedy and, where the caller can go again, the version to use.
`queue-changed`, `queue-conflicted`, `offer-changed`, `changed-entry`, `entry-gone`, `entry-held`, `entry-in-flight`,
`entry-queued`, `entry-moved`, `kept-gone` and `kept-private` each lead to a listing or an Errand the caller can act on.
`invalid-text` names what the text would hide or change. None is a dead end. An Errand command gives the same code,
remedy and version in its own result, printed and as JSON. Today `prepareHandlerErrandAdoption` turns every refusal into
one general error with its text.

### Testing

- Every case in D1.10, against the ref store, with two sessions interleaved at the store's write boundary. The test of a
  refusal fails without the observation wherever the store alone would merge the older write. A refusal made before the
  write, and a first write that the store refuses by itself, pass either way. A case that goes again may pass without it
  too, because the store can merge the older write. So its test shows that the command read the lists again and that the
  store merged nothing.
- Each refusal's remedy, followed as printed, then succeeds and leaves other entries, members and conflicts as they
  were. That includes a queue that is damaged and in conflict at once.
- Each way a full start can fail (D1.4), followed to a working end: the entry queued and started again, what was left
  cleared and the Errand opened again, and the Errand opened again by its name.
- Expectations in today's tests change with the design. Among them: that two independent reorders of the queue both
  apply, and that any set settles every conflict (`queue.test.ts`); that adding an entry writes a receipt
  (`route.test.ts`) and keeps an ID its text brings, which tests such as `source-binding.test.ts` use to set up known
  entries; that a move and a return restamp `Created` (`mover.test.ts`, `errand-return.test.ts`); that a removal reports
  a changed entry without refusing (`removal.test.ts`); that `Hold` keeps an entry out of the count
  (`inbox-state.test.ts`); the cases of `routing-workflow-contract.test.ts` that run these commands; and the tests of
  `arc user inbox-remove`.
- Two clones: an entry kept at a review in one and started in the other comes back, is marked while that Errand is
  open, and names the ended Errand when it is started later.
- A review with more due entries than one batch, where the first batch is left unanswered; and one past half the cap
  where every entry is kept.
- Fields through a full cycle: captured, triaged, queued, started, abandoned, reviewed and removed, in both protection
  modes and with an entry of each list's grammar.
- The project inbox's template, filled in and added, shows in the view with its sentence, kind, area and wait.
- A new text: a merge, for one entry and in a set; and texts that are empty, or that hold a field line, a heading, a
  `---` line or a comment that is never closed, each of which leaves its entry and the rest of the list as they were.
  The same for an added entry, a wait, an opening sentence and a part of a split that leave a comment open.
- Names in the triage read: a unit in the backlog, in planning, paused, being built and being integrated; a renamed
  one; an ended one; a cohort; and a name nothing has.
- Waits: each row of both tables in D2.4, a renamed unit, a finished unit, and a wait on another person's entry.
- Receipts: deletion between two synced clones; an old receipt of a still-open Errand stays; a second move on the same
  day deletes nothing more.
- Older build: a list written by this build, read, moved and carried by the build before it, each as § Stored shapes
  and older builds says.
- Work counts: for each command in `store-cli-counts.e2e.test.ts`, the difference between its small and its large
  project is no greater than before. That test's project has no waiting entry and no queue, so a second one, at both
  sizes, runs the view with a named wait, an offer with a queued waiting entry, and a move between inboxes with old
  receipts. It checks that each was decided, and that none does more in the larger project.
- A triage and a review walked through as a person sees them, for one person and for the three below.

### Three people

Ana's sessions file eight entries and Ben's ten; two describe one defect. Ana triages first: one joins the design unit
Ben is planning, one is declined, and six go to the project inbox. Ben and Chao each ask for a short list and pick the
same entry. Chao starts an Errand and goes on leave. Later the project adopts an outside tracker.

| Step                         | What happens                                                                                                                                                                                                    |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Two captures of one defect   | Triage compares within the area. If neither has synced, each can still send one                                                                                                                                 |
| Ana's entry joins Ben's unit | It moves without asking and waits in Ben's list until Ben takes it up; the report says so                                                                                                                       |
| Ana declines one             | The answer and the reason are recorded, and found by the entry's ID                                                                                                                                             |
| Ben and Chao pick one entry  | With full protection, once the first start has synced, the other's start pulls it and refuses. Before that, or with partial protection, both start and nothing says so (D1.5). Neither pick writes to the entry |
| Chao goes on leave           | The started Errand stays Chao's. Chao's untriaged entries wait                                                                                                                                                  |
| Forty entries reach 90 days  | Whoever runs housekeeping sees ten, those far overdue and their own first, each with a recommendation, and answers once                                                                                         |
| Someone else declines Ana's  | Ana sees it, with the reason, the next time Ana runs housekeeping                                                                                                                                               |
| An outside tracker arrives   | Decided work goes there. What is in the project inbox stays usable until it is started, moved or declined                                                                                                       |

### Alignment

Checked against `PROJECT-PRD.md`. _Operational friction down, judgment friction up_ passes: moves that carry no decision
stop asking, and decisions still ask. _Configurable methodology, open ecosystem_ passes: areas and the review period are
the project's, and every rule names a role an external tracker can fill. _Co-development_ passes: a person decides what
is chosen, declined and merged. Out of Scope lists team coordination methodology, such as board structures and
estimation. This sets neither. It says what ARC's own lists mean, and an external tracker replaces the project inbox.

Checked against `TECHNICAL-OVERVIEW.md` § 2 Architecture Components (CLI Package, Customization Surfaces, Cross-Machine
User State): it adds commands, two settings and no dependency, framework or service.

## Success Criteria

1. Every case in D1.10 has a passing test. Where the store alone would merge the older write, the test of a refusal
   fails without the observation. Where the command goes again, its test shows that it read the lists again and that the
   store merged nothing.
2. In one clone, a triage, captures and Errand starts run together under full protection, and every entry ends in
   exactly one place, with its text whole.
3. A triage of a mixed batch moves only what D2.8 lists as going ahead, and stops once for everything else.
4. `arc inbox project` shows this repository's pool by area and kind, with status, and a person can pick a session's
   Errands from it or from a short list without opening an entry.
5. An entry captured, triaged, queued, started, abandoned and kept at a review still has its first `Created`, its
   `Captured by`, and in `Reviewed` the date of that last answer, in both protection modes.
6. Each status in D2.4 is right for a design unit, a cohort, an Errand, an entry and a date, before and after it ends.
   A partial Errand's is right in its own clone.
7. A removal from each of the three kinds of list is found by the entry's ID with its reason.
8. `arc inbox project` stays within ADR-049's 1 s in this repository. No command that `store-cli-counts.e2e.test.ts`
   covers gains work that grows with finished units, and the view, an offer and a move that need the open-work read do
   none.
9. After a move, no receipt remains, in the inbox groups it wrote to, that is over 30 days old and whose entry is
   closed. Receipts of open entries remain.
10. No shipped text or prompt teaches the `Hold` flag, retaining an entry in the personal inbox or
    `arc user inbox-remove`, ties the project inbox to `arc-in-git`, or bars adding a decided entry to it.
    "Execute-bound" appears only for state kept in checkout files. The working-memory entry named in D3.6 is deleted,
    and the storage-coupling register has the rows listed above.
11. Every entry in this repository's project inbox has an opening sentence, and labels and waits that the shipped
    reader reads. Each that kept an earlier date has it in `Created`.
12. The build before this one still lists, moves and starts entries from lists this one wrote.
13. No removal from a list that others read names a personal entry as the one that stays (A1).

Two outcomes show only in use, after this lands. Each is an entry in the project inbox that waits for a date and is in
the maintainer's queue, so the queue's offer brings it up once the date has passed:

- Once reviews start coming due, a month of ordinary housekeeping leaves no project entry more than 30 days overdue.
- Once every live checkout has merged this, Errands start and close during a triage, and nothing is lost.

## Open Questions

Each is implementation detail and none blocks the start:

- Where the modules live, and whether the view's text is rendered by `handlers/inbox.ts` or a module beside it.
- The exact wording of statuses, warnings and stops, within the meanings given here.
- Whether the search for removals is one Git command over all the refs it covers, or one for each group.

## Amendments

- **A1** — 2026-12-28 — design: a removal from a shared list cannot keep a personal entry. _Supersedes:_ D1.7 ¶3.
  _Trigger:_ door. _Work:_ 2.R. _Revalidated:_ pending → verify-design-unit.
