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

### Terms

- **Entry.** One heading with its text in a list. It has an ID of eight hex digits, unique within its list, and a
  version that changes when its text does (`InboxRowSchema`).
- **Personal inbox, project inbox, inbound list.** The three kinds of list where an entry waits: one per person, one per
  project, and one per design unit.
- **Description.** The list inside a full Errand's record that holds the entry it was started from
  (`work-item/description`).
- **Errand queue.** One person's ordered references to entries in either inbox (`QueueReferenceSchema`). It holds no
  entries itself.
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
- **Nothing selects from the pool.** `resolveQueueExecutionOffer` reads only the queue, and `pickErrand` offers only the
  personal inbox.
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
   or duplicated, apart from the limits stated in D1.5.
6. The commands above cost no more as a project's history grows.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- **Showing other people a start as it happens.** No start publishes state today, and this does not change that. Two
  people in two clones can start the same entry before either syncs (D1.5).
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

#### D1.1 — A write checks every record its decision was read from

A store batch can carry `observations`: a record's version and its open conflicts. `checkRecordObservations` compares
them inside the write and refuses the whole batch on a mismatch. A batch may observe a record it also writes. The inbox
commands start using it:

| Write                                     | Observes                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------ |
| A move, with or without a late edit       | The list it leaves, the list it joins, and the primary record of any unit it names   |
| An edit or a split                        | The list, and the unit's primary record for an inbound list                          |
| A removal                                 | The list, and the unit's primary record, since starting a unit changes who may do it |
| A queue set                               | The queue, and the project inbox when an entry from it joins                         |
| A full start, or `arc errand link`        | The inbox the entry leaves, and the queue                                            |
| A partial start taking its own member off | The queue                                                                            |
| An abandon that returns entries           | The description, the inbox each returns to, and the Errand's record                  |

A list that does not exist yet is observed as absent. The project inbox before its first entry cannot be observed,
because it has no owner generation. Its first write expects no record, and the store already refuses that write if
another session created one.

#### D1.2 — One entry's change retries when only the list moved

A move, edit, split, removal, start or return reads its lists again and repeats, up to three attempts in all, when the
write is refused because a list changed. Three is what `mutatePersonalRecord` uses. A queue set goes again in the same
way when only the project inbox changed, and never when the queue did (D1.3).

It writes nothing for an entry, and says why, when that entry:

- has changed since the version the caller passed (`changed-entry`, with the version found);
- has left the list (`entry-gone`, naming where the latest receipt says it went);
- is held by an open Errand (`entry-held`), or is in flight (`entry-in-flight`, D1.5), naming the Errand;
- has an unresolved conflict of its own (`entry-conflicted`, as today).

If the third attempt fails, the command says the lists kept changing and that nothing was written.

This is why an unrelated capture never stops a triage: the list changed, the entry did not, and the command goes again.

**A set of entries** is one request and one write. Each entry is judged by these rules by itself. Those that fail are
left where they are and named, and the rest are written together. A failure of the write itself, such as a list that
would pass its size cap, writes nothing. The exit code is nonzero when any entry was left.

#### D1.3 — The queue

**A whole-queue set refuses a changed queue.** The set already takes the version its members were listed at. It now
observes that version, so a change that lands between its check and its write refuses too, with `queue-changed`. The
caller lists the queue again and rebuilds. There is no override: forcing an old list over a newer one is the lost write.

**A conflict is settled only by naming it.** Two clones that change one member differently leave a conflict record
beside the queue at their next sync (`entryConflict`). Today the listing does not show it, and any set settles every
one.

- The listing gains `conflicts`. Each has an `id`, which is the conflict record's key, the entry it is about, and both
  versions with their inbox, title and rank.
- The set request gains an optional `settles`, a list of those IDs. A set refuses with `queue-conflicted` while any open
  conflict is not named, and lists the ones missing. It refuses with `queue-changed` when it names one that is no longer
  open.
- A conflict record that cannot be read is listed with the reason and its remedy. It blocks a set until it is repaired.

**A damaged queue is a different thing.** Its text cannot be parsed, so there are no members to list. Its refusal and
repair stay as they are: the refusal carries `foundVersion`, and a set at that version replaces the queue. If a damaged
queue also has conflicts, the refusal lists them and the repair names them.

**A start takes only its own member off.** Other members and conflicts about them stay. When the member it takes off is
itself in conflict, the start settles that one conflict, because neither version is needed once the entry has started.
Only a start by name reaches that case, since the queue's offer passes over a member in conflict (`inspectMember`). A
close and an abandon do not write the queue.

#### D1.4 — A start

A start already pulls state before it reads its entry, in both protection modes (`prepareHandlerErrandAdoption`). After
that pull:

1. **From the queue's offer.** `arc errand next`, the session agenda and the next offer a close prints hand on the
   entry's version and the queue's version beside the entry's key. `arc errand open` takes them as
   `--expected-version` and `--queue-version`. If the queue's version has changed, the start reads the offer again. It
   goes ahead if that still names the same entry, and otherwise refuses with `offer-changed` and names the current
   offer.
2. **From a name.** A person who names an entry passes neither, and the start reads the entry then. Passing
   `--expected-version` alone is allowed, for a caller that has a listing.
3. **In every case** the start refuses an entry that has changed since the version it holds, under D1.2. The retry plans
   the entry's part again and repeats no branch or checkout step.

Between two clones the older rule still holds: an entry edited elsewhere while it was started here stays in its inbox as
well, and the next listing marks it (`markSurvivors`).

#### D1.5 — Entries in flight, and the limits of these checks

A partial Errand opens only in the clone's primary checkout, one at a time (`handleErrandOpen`). Just before it writes,
every command that moves, edits, splits or removes an entry reads that checkout's marker. It leaves alone the entry a
partial Errand holds, and names the Errand. The reason is that a close keeps an entry that was edited under it
(`removePartialOrigin`), so a changed date would leave finished work listed. A queue set accepts such a member and does
not date it. A marker that cannot be read is reported and does not stop the write.

Only an Errand's owner takes an entry back out of its description. `mayRemoveEntry` limits only a started design unit's
list today, so anyone can route one out and free it for a second start.

These checks hold between sessions that share one store and run this build. Outside that:

- **Two clones act on one entry before either syncs.** Both succeed and no text is lost, and the entry then has two
  homes. It takes two people, or one person in two clones, and the same entry. Nothing reports it, so someone finds the
  second copy by coming across it.
- **A partial Errand in another clone holds the entry,** or one here starts in the instant a move lands. Nobody notices.
  Two people can do the same work, or a finished entry stays listed until its next review. A team in the default mode
  meets this whenever two people pick the same entry.
- **A checkout on an older build** sends no observation, so its stale write is merged as before. The habit of starting
  and closing no Errand during a triage stays until every live checkout has merged this.
- **A removal racing an edit** keeps the store's rule: the edit survives and the entry stays.

#### D1.6 — The commands

| Command                                                                               | What it does                                                    |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `arc route <id> --from <list> --expected-version <v> --to <destination>`              | Moves one entry, as today, and gains the options below          |
| `arc route --file <file>`                                                             | Moves several entries, each with its own source and destination |
| `arc route --to <destination>` with an entry on standard input                        | Adds one, as today                                              |
| `arc entry edit <id> --in <list> --expected-version <v>`, or `--file <file>`          | Changes an entry, or several, where they are                    |
| `arc entry split <id> --in <list> --expected-version <v> --file <file>`               | Replaces one entry with the parts, given as Markdown entries    |
| `arc entry remove <id> --from <list> --expected-version <v> --as <kind> --reason <t>` | Removes one entry; `--file` takes several from one list         |
| `arc entry removals <id>...`, or `--since <date>`                                     | Finds past removals (D1.7)                                      |

- Where a command takes a file, `-` reads standard input. A set of moves, edits or removals is a JSON request, and a
  split is Markdown.
- `arc route` and `arc entry edit` take `--kind`, `--area`, `--waits-on`, `--shapes` and `--opening` (D2.2, D2.3), and
  `--decided`, which says that a person made this decision and dates it (D3.1). `arc entry edit` also takes
  `--clear <field>`. A set gives the same as fields of each entry.
- `--opening` puts a sentence before the entry's text. Other prose is still edited in the file.
- **A split** keeps the original ID on the one part that carries it, or on the first when none does. The other parts get
  new IDs. Every part keeps `Created`, `Captured by` and `Reviewed`. All parts land in one write.
- `arc entry remove` replaces `arc user inbox-remove`, which goes. Rights stay with `mayRemoveEntry`: anyone may remove
  from the project inbox or a backlog unit's list, and only the owner from a started unit's list.
- Every command has a `--json` result. A set's result names each entry with its outcome, and for one that was left, its
  code, reason, remedy and, where it applies, the version found.

Saving an edited file still works as it does now, and still merges. A person's own edits belong there. Triage and review
never save the file to record a decision, because the merge lets an edit beat a removal (`chooseEntries`): a date saved
just after another session started the entry would bring it back.

#### D1.7 — Removals say why, and can be found

A removal takes a kind and a reason of one line, at most 300 characters.

| Kind        | When                                            |
| ----------- | ----------------------------------------------- |
| `declined`  | A person decided not to do it                   |
| `folded`    | Its content is now in a design unit or an entry |
| `duplicate` | Another entry covers it; the reason names it    |
| `done`      | It is already resolved; the reason says by what |

A partial Errand's close removes its entry as `done`, with the Errand's name as the reason, and asks nobody for one.

The write's provenance (`CallerProvenanceSchema`) gains `removals`: for each entry its list, ID, title, kind, reason,
who captured it and who removed it. It is stored as one JSON trailer on the removal's commit. The commit's parent
still holds the entry's full text, and both last as long as the store's history, which nothing trims today. One
request removes from one list, so that a reason given for a personal entry is never written into a project record.

`arc entry removals` searches those trailers once for all the IDs it is given:

- It covers the project inbox, every design unit's list and the reader's own personal inbox. It never reads another
  person's.
- An ID is unique only within one list, so it returns every match with its list, title, kind, reason, date and people.
- When the history of an ended design unit is not in this clone, it says so beside its results.

An entry deleted by hand in the file keeps its text in history and records no reason. An edit in one clone can also
bring back an entry that another clone removed. The triage read and the review read each run this search once for
their whole batch, so the earlier reason is in front of whoever decides again.

#### D1.8 — The triage read

`arc inbox personal --triage` returns what a triage plan needs, in one read:

- each undecided entry, with its version, its fields, whether it still carries the old `Hold` flag, its past removals,
  and what may be done with it;
- the entries set apart from triage, each with its reason: queued, in flight, moved but edited since (`survivor`), in
  conflict, or malformed;
- the queue with its version, its conflicts, and any member whose entry is gone, with where the entry went.

It reports facts and makes no recommendation. An entry in flight whose Errand began before entries had IDs is matched by
title, as `drain-inbox.md` § 2 does now. A plain `arc inbox personal` does none of this and costs what it does today.

#### D1.9 — Looking up open work

Three rules below ask whether a name or an ID belongs to open work: waits (D2.4), the queue's offer (D2.7) and receipt
cleanup (D3.5). Both ways to ask today also read finished work (`selectLiveListingTips`, `selectLookupTips`).

The store gains one read that returns every open item with its current name, its former names and its UID. It reads only
the small metadata file each item keeps, which a lookup by name already reads (`captureLookupTrees`), and leaves the
archive refs out before reading. In this repository that is 192 files and 0.11 MB, where the archive's are 2.27 MB and
growing. It changes no answer about open work, because an archived record counts only when its item has no live ref
(`selectEndedOwners`), and it drops anything already completed. One read serves a whole view, set or offer. A rule that
needs more than a name reads that one record by the reference returned.

When some open work cannot be read, a wait on it is unknown, the queue's offer passes over the member and says so, and
receipt cleanup deletes nothing.

#### D1.10 — Race cases with one right result

The queue's race tests run under the production `Queue` grammar, which their shared fixture does not use today.

| Case                                                                        | Result                                     |
| --------------------------------------------------------------------------- | ------------------------------------------ |
| A set, after another session changed the queue since the listing            | Refuses                                    |
| A set, when a repair or another set lands after its check                   | Refuses                                    |
| A set, when a conflict is recorded after the listing                        | Refuses                                    |
| A set while a conflict is open, without naming it                           | Refuses and lists it                       |
| A move, when an unrelated capture lands after its check                     | Goes again and lands                       |
| A move, when the same entry is moved elsewhere after its check              | Refuses and names the new home             |
| A removal, when the entry is edited after its check                         | Refuses with the version found             |
| A removal from a unit's list, when someone else starts the unit meanwhile   | Refuses                                    |
| A start, after another session started the entry, while that Errand is open | Refuses and names it                       |
| The same, once that Errand has closed                                       | Refuses, since the entry has gone          |
| The same, once it was abandoned and the entry returned unchanged            | Starts: the entry is free and has one home |
| A start from an offer, when the queue changed and the offer is the same     | Starts                                     |
| A start from an offer, when the queue changed and the offer is another      | Refuses and names the current offer        |
| An edit of an entry in flight in this clone                                 | Leaves it and names the Errand             |
| A set of moves where one entry changed                                      | Moves the others and names that one        |
| A fold of an entry someone has started                                      | The move refuses, and no text is copied    |
| A move that deletes a receipt another session already deleted               | Goes again and lands                       |

### Part 2 — What the places mean

#### D2.1 — The places

| Place                | Meaning                                              | Leaves by                                            |
| -------------------- | ---------------------------------------------------- | ---------------------------------------------------- |
| Personal inbox       | Not decided yet                                      | Triage, or starting an Errand from it                |
| Project inbox        | Worth doing; ready, or waiting on something it names | Starting an Errand, joining a design unit, declining |
| Errand queue         | Chosen to run next, by one person                    | Starting the Errand, or taking it off                |
| Errand               | Started; the only claim on the entry                 | Closing or abandoning                                |
| A design unit's list | Part of that unit's design or work                   | Its owner folding, routing or declining it           |

- **Capture stays personal first.** Each person triages what their own sessions file, so a team needs no rotation for
  raw intake. A session that has already made the triage decision with its person may add an entry to the project inbox
  directly.
- **Triage empties the personal inbox,** except for entries that are queued or in flight and entries their person cannot
  decide yet. Those last ones need no flag and come up at the next triage.
- **The queue claims nothing.** Another person can start an entry that is in your queue.
- **"Hold" is retired.** No command or guidance writes `Hold`. An entry that carries it counts as not decided yet, in
  the housekeeping count as elsewhere, and `Hold` no longer causes a reminder. `Remind` works as it does now. The first
  triage that finds such entries asks about them as one group and moves none by itself.
- **This applies in every `pm.mode` except `external`.** Under `none`, the default, there is no other place for "not
  now". The store and commands already serve the project inbox in every mode, so this is a change of guidance.
- **Under `external` the tracker takes the project inbox's role.** Decided work goes where the project's convention
  says, as `drain-inbox.md` § 4 has it. After a change to that mode, entries already in the project inbox stay usable
  until they are started, moved or declined. Nothing new joins them, except that an abandoned Errand returns its entry
  where it came from.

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

- `Waits on` mixes names and words, so it is read as one plain line, as `Shapes` is. The other four are read as values
  in backticks (`managedFieldValue`).
- **No field's value is validated against a list.** Any one-line value that is not empty is accepted. A closed check
  would set aside every entry in a removed area, and the store refuses writes to a list holding such an entry. It would
  also refuse entries in a checkout whose branch still has an older list. An unknown kind is accepted for the same
  reason, so an older build tolerates one that a newer build adds.
- Nothing changes `Captured by` once it is set. An entry still in a personal inbox was captured by that inbox's
  person. Any other entry without the field counts as anyone's.
- A late edit carried onto an entry that already moved keeps the fields of the entry at its new home
  (`replacementProse`).

#### D2.3 — The opening sentence, kinds and areas

**An entry in the project inbox opens with one sentence** saying what goes wrong and for whom, because titles name code
and rarely say why a person should care. It is the first paragraph after the fields, when that is not a list item.
Triage writes it with `--opening`. An entry already in the pool gets one at its next review. There is no limit on an
entry's length. Analysis that shapes a design unit goes in that unit's draft.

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
  **Rename or merge** by editing the setting and replacing the name in the project inbox's file. **Split** the same way,
  with a judgment for each entry.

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
another person's inbox. The reader sees "not found in either inbox or an open Errand".

A line with nothing in backticks is unknown. That covers a stage short of the end, such as a spec's approval, and
anything outside ARC. Each review asks about it.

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
4. ready entries, then waiting ones, then ones that need a look, grouped by area.

Each entry prints the `[ ]`, its ID and version, its kind and age, its title, and the first sentence of its opening, up
to 200 characters. It prints the wait line where there is one, and where the entry went if it was edited after it moved.
`--area` and `--kind` narrow all of it. Malformed entries are named on standard error, as today.

The JSON form keeps every field it has (`InboxRowSchema`) and adds, for each entry, its status, its wait with what each
name resolved to, whether it is due, its age in days, and its opening. The projected file stays the editable source, and
no second file is written.

#### D2.6 — Choosing from a short list

A new supplemental workflow, `choose-errands.md`, turns the view into five to ten candidates:

1. Read the view's JSON. Take ready entries, and entries whose wait looks over.
2. Prefer defects that still bite, work that unblocks other work, and groups that one Errand could clear together.
3. Check each candidate against the code. Drop one that is no longer true and recommend removing it.
4. Present each with its opening sentence, the reason it is on the list, and a rough size.
5. The person picks. The picks join the queue in their order.

A person reaches it by asking, from the end of housekeeping, or from the picker that `arc-session --errand` shows when
no work is named (`pickErrand`). That picker gains one choice, "Pick from the project inbox", beside the personal
entries it lists today.

#### D2.7 — What the queue does with this

- **The offer passes over an entry that is not ready,** by the statuses in D2.4, and says why. Today `inspectMember`
  reads neither a kind nor a wait. `arc errand next` and the session agenda name every member passed over before the one
  offered. The offer's other checks also stop reading finished work (`openErrandHolding`, `markSurvivors`), using D1.9.
- A person can still start an entry that is not ready by naming it.
- **Queuing a project entry sets its `Reviewed`,** for entries that join and not for those already there, so a
  teammate's review does not propose declining something just picked. The date shows that someone wants it, not who.
- Text a person sees says "queued", where `buildErrandNextResult` says "execute-bound" today.

#### D2.8 — Triage asks for decisions

`drain-inbox.md` § 3 stops before any write and shows the whole plan. That dates from when a drain was carried out on a
branch and landed whole. Each move is now one store write that a later move can reverse, so stops on named outcomes
replace it.

**Goes ahead, and is reported afterwards:**

- a move to the project inbox, when ADR-037's four questions are all clearly answered no and the entry was filed as an
  Errand;
- a move to a design unit that has started and clearly owns the entry, when at least one of the four is clearly yes,
  the entry was filed as spec-worthy, and `arc status <slug> --json` reports the unit's `scopeWindow` as `open` just
  before the move;
- a move to a design unit nobody has started, under the same test, when the agent can say why nothing is lost by
  waiting. The report gives that reason for each.

A unit that leaves its window in the same moment still gets the entry, in its own list, where its owner sees it.

**Stops for the person:**

| Stop                                                                                                | Kind                  |
| --------------------------------------------------------------------------------------------------- | --------------------- |
| A decision, an unclear home, a new design unit, splitting an entry, or settling a queue conflict    | Design                |
| Declining an entry, or merging duplicates                                                           | The person's own word |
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
  cannot wait it is split: the part that hurts now becomes an Errand, and only the design question goes to the unit. The
  person can waive the stop for a named unit during one triage.
- **A fold moves the entry first.** The entry moves to the unit's list, and its text is worked in from there and
  removed as `folded`. If someone has started the entry, the move refuses before any text is copied. A new design unit
  is created first and takes the entry the same way. If that move refuses, triage removes the unit it just created,
  with `arc abandon`, and says so.
- **Duplicates.** Before a move to the project inbox, triage compares the entry with entries and open Errands in the
  same area. Two people who triage before either syncs can still each send one.
- **Messages to other sessions** keep their rule in the routing method (§ Live target).

### Part 3 — Upkeep

#### D3.1 — Two dates

| Date       | Meaning                             | Set by                                                                                                   |
| ---------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `Created`  | When the entry was captured         | The first write, if it has none. Nothing changes it afterwards                                           |
| `Reviewed` | When a person last decided about it | A move or an edit marked `--decided`, joining the queue from the project inbox, and abandoning an Errand |

- A move, a return, a split and a carried late edit keep both. Today a move resets `Created` (`entryForDestination`) and
  holding restamps it.
- A move that triage makes without asking leaves `Reviewed` alone, and so does a change of labels.
- **Abandoning sets it** because the person chose the entry and put it back. Under full protection the return carries
  the date. Under partial protection the abandon dates the entry once its marker is gone. Without this, an entry
  someone had just worked on could come up at once as one that nobody had chosen.
- An entry with no `Reviewed` counts from `Created`. One with neither is due at once.
- `inbound.retriage_after_days` counts the same way, so an inbound entry a person has just moved is not reported as old.

#### D3.2 — Review by age

An entry in the project inbox is **due** when its date is `inbox.review_after_days` old, 90 by default. A decided
move, a decision to keep and a queue pick each restart the count, and a start takes the entry out. So an entry that is
due is one nobody has chosen in that time, and no other record of being chosen is needed.

`arc inbox project --review` returns up to ten due entries with their past removals, and says how many remain. The order
is: entries more than 30 days overdue, whoever captured them; then those the reader captured; then anyone's. Within each
it is oldest first. It leaves out entries in flight in this clone, and marks those in the reader's own queue.

Housekeeping runs it as a second step, after triage. The agent checks each entry against the code and puts the batch to
the person in one ask, with a recommendation for each, from the first row that fits:

| The entry                                                                | Recommendation                                    |
| ------------------------------------------------------------------------ | ------------------------------------------------- |
| Is no longer true                                                        | Remove, as `done` or `declined`                   |
| Waits on something still open                                            | Keep: nobody could have chosen it                 |
| Waited on something now over                                             | Keep and clear the wait: this is its first chance |
| Waits on something unknown                                               | Ask what it waits for now, then as above          |
| Is a decision with one answer the agent can defend                       | That answer                                       |
| Protects something the agent can name, such as a defect that still bites | Keep, and say what                                |
| Is none of these                                                         | Decline                                           |

**Nothing leaves without the person's answer.** One they do not answer stays due. Keeping an entry sets `Reviewed`. No
autonomy setting releases this ask. Housekeeping offers the next batch while more are due.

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

- Past half the cap, `--review` also returns up to ten of the entries closest to their review date, and housekeeping
  puts them to the person the same way, until the list is back under half. Keeping one moves its date, so the next
  batch is different.
- A write that leaves any inbox or inbound list over 80% of the cap says so. Today the first sign is a refused write.

#### D3.4 — What housekeeping reports

`--review` also returns three reports, each read once:

- **Movement:** how many entries arrived in the project inbox and left it in the last 30 days, found by comparing the
  list with the list as its ref stood then. An entry that came and went in between counts in neither. A younger list is
  compared with its first version, and the report says so.
- **Declines by others:** entries the reader captured that someone else declined in the last 30 days. A search since
  an earlier date (D1.7) covers a longer absence.
- **Entries waiting on unstarted design units:** how many, and the age of the oldest.

#### D3.5 — Receipts are deleted once they are not needed

Every move writes a routing receipt to each inbox it touches. Each move now also deletes old ones, in the same write,
from the inbox groups it writes to.

- **A receipt goes** when it is more than 30 days old and its entry is in neither the project inbox nor the mover's
  personal inbox, and the latest receipt for that entry does not name an open Errand. While an entry is open, all its
  receipts stay, because `markSurvivors` and `prepareReturnEntry` read them and an older one must not outlive a newer
  one.
- **It reads nothing finished.** The move already holds every receipt and at least one inbox, and reads the other.
  Whether an Errand is open comes from D1.9, asked once for a whole set and only when some receipt is old enough.
- **An entry in another person's inbox** cannot be checked and need not be, since that person's own group keeps a copy.
- **If open work cannot be read, nothing is deleted** and the move goes ahead.
- **If another session deleted the same receipts first,** the write is refused as changed and goes again under D1.2.

The set is then bounded by the moves of the last 30 days and by open entries. What is lost: when a move and an edit made
in another clone take more than 30 days to meet, the edited entry can come back unmarked and be triaged twice.

#### D3.6 — One edit of this repository's inbox

136 entries were moved to this repository's project inbox by hand on 2026-12-22. When this lands, one edit brings them
to the shipped grammar. ARC ships no migration for it, and nothing runs again later. The edit:

- puts the first capture date, kept on a line of its own, back in `Created`;
- puts `Kind` and `Area` values in backticks, without which they read as absent;
- checks that each wait names only what it waits for the end of, in backticks. Five name a unit and mean an earlier
  stage of it, and one names a project ARC does not know. Those become plain text;
- sets no `Reviewed`, because one shared date would bring every entry up on the same day.

The working-memory rule that describes moving and labelling by hand is then deleted.

### Shipped text that changes

| Text                                                                     | Change                                                                                |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `drain-inbox.md`                                                         | Rewritten around the triage read, the stops in D2.8, sets, and the review step        |
| `choose-errands.md`                                                      | New (D2.6)                                                                            |
| `route-discovered-work.md`                                               | The two drain doors' stops; removal, `_Shapes:_` and split by command; the fold order |
| `run-errand.md`                                                          | Passes on the offer's versions; what a refused start means                            |
| `strategy-session-operations.md` § INBOX.USER                            | The places; the retain flag goes                                                      |
| `strategy-planning-module.md`                                            | The project inbox serves every mode except `external`                                 |
| `DEV-RULES.ARC.md` § Discovered Work Routing                             | Where a decided entry goes                                                            |
| `create-spec.md`, `activate-design-unit.md`, `verify-design-unit.md`     | `arc entry remove` in place of `arc user inbox-remove` and of deleting a row by hand  |
| The `arc-inbox` skill, `QUICK-REFERENCE`, command help, `arc-config.yml` | The new commands, fields and two settings                                             |

## Alternatives & Rationale

| Considered                                                 | Why not                                                                                                                     |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Keep "hold", with a clearer meaning                        | It would still be one flag for three states. A place, a named wait and the queue say which                                  |
| Move the pool and change nothing else                      | A pool nobody can scan is where things go to be forgotten, in whichever list                                                |
| Close old entries automatically                            | In a study of four Eclipse projects, 10 to 17% of the bugs eventually fixed took over six months. Age prompts; people close |
| Keep by default at review                                  | Entries arrive faster than they leave. If keeping needs no reason and declining does, the pool only grows                   |
| A fixed maximum number of entries                          | No evidence was found for one. The record's size is the real limit, so size brings reviews forward                          |
| A third date for the agent's own checks                    | One of 199 entries had been finished. A recheck when an entry is short-listed or started catches the rest                   |
| Validate areas and kinds                                   | One renamed area would make a list unwritable, and checkouts on different branches would disagree                           |
| A managed field for the opening sentence                   | The sentence is prose for people. A field would duplicate the entry's first paragraph                                       |
| Check the entry's version in the store, not the whole list | It would be a new store mechanism. Observing the list and trying again gets the same result with what exists                |
| Merge two whole-queue sets, as today                       | Merging two orders gives an order nobody chose. Rebuilding costs one read                                                   |
| Mark an entry as started from here                         | A start does not publish, so a mark would reach nobody until a sync. The two belong together                                |
| A new record kind for removals                             | An older build refuses every inbox listing once it meets a path it does not know (`decodeCapturedEntry`)                    |
| Keep a removal's reason in a routing receipt               | Every listing reads every receipt, so it would add to a cost this design bounds                                             |
| Change the store so that a removal beats an edit           | It affects every entry list, to save a second look that rarely happens                                                      |
| One command for moves, edits, splits and removals          | A mixed request needs a mixed result, and one removal's reason must not reach another list's record                         |
| Keep the stop over the whole plan                          | It asks a person to confirm moves that carry no decision, which hides the ones that do                                      |
| Send entries to unstarted units without a stop             | An urgent entry can vanish into a unit with no urgency of its own, and has                                                  |

## Cross-cutting Considerations

### Authority and trust

- A person decides every decline, merge, new unit and split. The agent moves an entry only to a place where it stays
  visible and can be moved back.
- Rights over a list stay with `mayRemoveEntry`, and gain the rule that only an Errand's owner empties its description.
- Anyone who can read the state remote can read a personal inbox once it is synced. That is so today. No command shows
  one person another's entries, reasons for removing them, or matches from them.

### Performance

`DEV-RULES.PROJECT` § Cost at scale bars added work that grows with history from session start and `arc inbox`.

| Where                                                 | Added work                                             | Grows with                | Bound                                           |
| ----------------------------------------------------- | ------------------------------------------------------ | ------------------------- | ----------------------------------------------- |
| Session start, `arc inbox`, sync, every refresh       | Receipts of the added moves                            | Moves in the last 30 days | Each move deletes older ones                    |
| `arc inbox project`                                   | One read of open work's names                          | Open work                 | Only when an entry waits                        |
| The queue's offer                                     | The same read, for members that wait or were started   | Open work                 | Stops at the first ready member                 |
| The triage read                                       | The queue, that marker, one search for removals        | See the last row          | Only when asked for                             |
| A move, edit, split or removal                        | A version check, and the primary checkout's marker     | Nothing                   | Three attempts                                  |
| A move with old receipts, or a write that sets a wait | The same read                                          | Open work                 | Once for each set                               |
| `--review`: movement, unstarted units                 | One older version of the list; one read of their lists | Units not started         | Once each housekeeping                          |
| Finding removals                                      | One search of the store's history                      | Every write ever made     | On request, and once each for triage and review |

- A search of this kind passed over all 25,711 stored commits in about 115 ms.
- A first lookup by name takes about 160 ms with finished work included. `arc inbox project` takes about 550 ms today,
  and must stay within the 1 s that ADR-049 sets.
- The open-work read and `--review` read no finished work, except for the search for removals.

### Stored shapes and older builds

ADR-047 asks that stored records stay readable across builds, and that each changed shape has a row in the
storage-coupling register (`cohort-state-storage.md`). No record kind is added and no old shape is dropped.

| Added                                        | What an older build does with it                                                              |
| -------------------------------------------- | --------------------------------------------------------------------------------------------- |
| The five fields on entries                   | Keeps them as ordinary lines. Still resets `Created` on a move                                |
| The same fields, when it carries a late edit | Keeps only the fields it knows, so the entry reads as unlabelled until its next review        |
| `removals` in a write's provenance           | Ignores the trailer (`parseStoreCommitProvenance`), and removes entries without recording one |
| Fewer receipts                               | Nothing: it reads whatever receipts are there                                                 |

An older build meets the new fields from the moment one checkout writes them, and catches up when it merges the base
branch. The queue's request and listing are read only by the build that prints them.

### Refusals

Every new refusal names the condition, the remedy and, where the caller can go again, the version to use.
`queue-changed`, `queue-conflicted`, `offer-changed`, `changed-entry`, `entry-gone`, `entry-held` and
`entry-in-flight` each lead to a listing or an Errand the caller can act on. None is a dead end.

### Testing

- Every case in D1.10, against the ref store, with two sessions interleaved at the store's write boundary. Each race
  between a check and its write has a test that fails without the observation.
- Fields through a full cycle: captured, triaged, queued, started, abandoned, reviewed and removed, in both protection
  modes and with an entry of each list's grammar.
- Waits: each row of both tables in D2.4, a renamed unit, a finished unit, and a wait on another person's entry.
- Receipts: deletion between two synced clones; an old receipt of a still-open Errand stays; a second move on the same
  day deletes nothing more.
- Older build: a list written by this build, read, moved and carried by the build before it.
- Work counts in `store-cli-counts.e2e.test.ts` for the inbox commands do not grow with finished units.
- A triage and a review walked through as a person sees them, for one person and for the three below.

### Three people

Ana's sessions file eight entries and Ben's ten; two describe one defect. Ana triages first: one joins the design unit
Ben is planning, one is declined, and six go to the project inbox. Ben and Chao each ask for a short list and pick the
same entry. Chao starts an Errand and goes on leave.

| Step                         | What happens                                                                                                            |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Two captures of one defect   | Triage compares within the area. If neither has synced, each can still send one                                         |
| Ana's entry joins Ben's unit | It moves without asking and waits in Ben's list until Ben takes it up; the report says so                               |
| Ana declines one             | The answer and the reason are recorded, and found by the entry's ID                                                     |
| Ben and Chao pick one entry  | Once the first start has synced, the other's start pulls it and refuses. Before that, both start and nothing says so    |
| Chao goes on leave           | The started Errand stays Chao's. Chao's untriaged entries wait                                                          |
| Forty entries reach 90 days  | Whoever runs housekeeping sees ten, those far overdue and their own first, each with a recommendation, and answers once |
| Someone else declines Ana's  | Ana sees it, with the reason, the next time Ana runs housekeeping                                                       |

### Decision records

A new ADR, **ADR-053**, records what each place means and how entries leave it. It ships with the implementation. Two
existing ADRs each gain a pointer to it, because it replaces one clause in each:

- **ADR-037** has the person choose between an Errand and a design unit at the drain's stop. The agent now settles that
  when the four answers are clear and match how the entry was filed.
- **ADR-042** item 3 says a start takes the version it read, and an entry edited meanwhile also stays in its inbox.
  Within one clone a start now refuses. Between clones the clause still holds.

| Decision                                                                                            | Record                        |
| --------------------------------------------------------------------------------------------------- | ----------------------------- |
| The places, hold's retirement, and every mode except `external` (D2.1)                              | ADR-053                       |
| Labels on the entry; kinds fixed by ARC; areas guide and never validate (D2.2, D2.3)                | ADR-053                       |
| Waits compared with open work; what counts as ready (D2.4)                                          | ADR-053                       |
| Triage stops on named outcomes; the agent settles a clear home (D2.8)                               | ADR-053, replacing in ADR-037 |
| Two dates; review after 90 days; the default is to let go; size brings it forward (D3.1 to D3.3)    | ADR-053                       |
| Abandoning counts as a decision and dates the entry (D3.1)                                          | ADR-053                       |
| A decision's write checks what it was read from; a start refuses a changed entry (D1.1, D1.2, D1.4) | ADR-053, replacing in ADR-042 |
| A whole-queue set refuses a changed queue; conflicts are settled by name (D1.3)                     | ADR-053                       |
| Triage and review write by command and never save the file (D1.6)                                   | ADR-053                       |
| A removal takes a kind and a reason, kept in the store's history (D1.7)                             | ADR-053                       |
| Receipts go after 30 days once the entry is closed (D3.5)                                           | ADR-053                       |
| `arc entry`, and `arc user inbox-remove` going (D1.6)                                               | None: visible in the command  |
| Entries in flight are skipped by the commands, where guidance did it before (D1.5)                  | None: the same rule, moved    |
| A read of open work alone (D1.9)                                                                    | None: internal to the store   |
| The view, the short list, the triage and review reads (D1.8, D2.5, D2.6, D3.2)                      | None: visible in the command  |
| `Captured by`, the 80% warning, the reports, the one-time edit                                      | None: tactical                |

### Alignment

Checked against `PROJECT-PRD.md`. _Operational friction down, judgment friction up_ passes: moves that carry no decision
stop asking, and decisions still ask. _Configurable methodology, open ecosystem_ passes: areas and the review period are
the project's, and every rule names a role an external tracker can fill. _Co-development_ passes: a person decides what
is chosen, declined and merged. Out of Scope lists team coordination methodology, such as board structures and
estimation. This sets neither. It says what ARC's own lists mean, and an external tracker replaces the project inbox.

Checked against `TECHNICAL-OVERVIEW.md` § 2 Architecture Components (CLI Package, Customization Surfaces, Cross-Machine
User State): it adds commands, two settings and no dependency, framework or service.

## Success Criteria

1. Every case in D1.10 has a passing test, and each race between a check and its write fails that test without its
   observation.
2. In one clone, a triage, captures and Errand starts run together under full protection, and every entry ends in
   exactly one place, with its text whole.
3. A triage of a mixed batch stops once, shows only the outcomes in D2.8's table, and moves the rest without asking.
4. `arc inbox project` shows this repository's pool by area and kind, with status, and a person can pick a session's
   Errands from it or from a short list without opening an entry.
5. An entry captured, triaged, queued, started, abandoned and kept at a review still has its first `Created`, its
   `Captured by`, and the `Reviewed` of the last decision, in both protection modes.
6. Each status in D2.4 is right for a design unit, a cohort, an Errand, an entry and a date, before and after it ends.
7. A removal from each of the three kinds of list is found by the entry's ID with its reason.
8. `arc inbox project` stays within ADR-049's 1 s in this repository, and its work count, and that of every command
   `store-cli-counts.e2e.test.ts` covers, does not grow with finished units.
9. After a move, no receipt remains that is over 30 days old and whose entry is closed. Receipts of open entries remain.
10. No shipped text or prompt teaches holding, retaining, execute-bound entries or `arc user inbox-remove`, and the
    working-memory rule on moving entries by hand is deleted.
11. This repository's 136 moved entries carry their first capture date, and labels and waits that the shipped reader
    reads.
12. The build before this one still lists, moves and starts entries from lists this one wrote.

Two outcomes show only in use, after this lands, and are checked at the first housekeeping past each date:

- Once reviews start coming due, a month of ordinary housekeeping leaves no project entry more than 30 days overdue.
- Once every live checkout has merged this, Errands start and close during a triage, and nothing is lost.

## Open Questions

Each is implementation detail and none blocks the start:

- Where the modules live, and whether the view's text is rendered by `handlers/inbox.ts` or a module beside it.
- The exact wording of statuses, warnings and stops, within the meanings given here.
- Whether the search for removals is one Git command over all the refs it covers, or one for each group.
