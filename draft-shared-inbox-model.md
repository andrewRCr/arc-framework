# Draft: Shared-Inbox Model — How Small Work Is Captured, Triaged and Chosen

- **Origin:** [internal] — surfaced at the 2026-06-01 housekeep drain as a sweep for rotting project-inbox entries;
  reframed on 2026-07-02 as the two-inbox model; widened on 2026-12-22 (§ What This Replaces), when it also took in
  `inbox-publication-concurrency`.
- **Purpose:** Give small work one path from capture to being chosen, in which every entry's place says what has been
  decided about it, a person can pick what runs next from a short view, and nothing worth keeping sits unseen, for one
  person or a team.

---

## Planning Continuity

- **Readiness:** formalization-ready. Every decision is settled (§ Decisions and Their Records) and the inbound list
  is empty. A first review on 2026-12-22 ended by returning some passages to shaping. A fresh full review the same day
  found 18 more points, and a check of their fixes found 10. A last check of the changes since then found 10 more. All
  are answered here. An advisory design review then moved how others see a start to `errand-queue-lists`, and changed
  the upkeep, the stop for unstarted units and the default mode. `notes-shared-inbox-model.md` § For the specification
  lists the exact cases the rules leave to the specification.
- **Depth and Class:** `high`; `Heavy`. The model is composed from shipped parts (entry moves, the Errand queue, the
  routing method), so it does not reach `Novel`.
- **Boundary:** one design unit, after a split (§ Boundary). Size estimate: 12 to 16 hours of the maintainer's time.
- **Next:** the specification.

## Problem / Motivation

The July draft diagnosed a missing consumer: the project inbox rotted because nothing read it. Measured from the store's
history between 2026-11-30 and 2026-12-22, one person's inbox shows something else.

- **Intake runs ahead of a high execution rate.** About 430 entries arrived and about 370 left: 147 as started Errands,
  125 removed (dismissed, folded or minted) and 85 routed elsewhere. About 24 arrive per working day.
- **The personal inbox is the project's backlog.** It held 214 entries in about 320 KB; 200 were held, most with the
  rationale "a homeless atomic waiting for a queue". The project inbox was empty, under a promotion ban.
- **Holding is where entries stop.** Of 310 entries held at any time in that window, 66 were started, 44 were removed or
  routed, and 200 were still there. Half of the new entries that became Errands started within 2.8 days of capture.
- **A person cannot choose from it.** No held entry carried a size, value, area or kind field, so there was nothing to
  group or filter by, and reading the list meant reading every entry.

Three weeks, one person and one repository bound what these figures show. They do show that moving the pile to the
project inbox would move the problem with it: a pool nobody can scan becomes the place things are swept under.

### What reading the pool showed

On 2026-12-22 all 199 held entries were checked against the code, to propose labels and moves:

- **The pool is not stale.** Reading the code confirmed 130 as live and 32 as partly live, and could not settle 36. The
  pool needs choosing from more than it needs clearing.
- **A quarter of it was already chosen.** 49 of the 199 were named in queue files kept by hand outside ARC, each with an
  order and a session to run it. The Errand queue holds one order per person, so one person running several sessions at
  once kept the rest elsewhere, and in ARC the entries still read as held.
- **Finished work stays listed.** One entry had been fixed four days earlier. An Errand starts from one entry, and any
  others it settles wait for someone to remove them later.
- **Waits end and nobody is told.** At least 30 entries were waiting on something that had already happened, mostly the
  storage cutover three weeks earlier. A wait is only useful when it names something that can be checked.
- **Questions sit among tasks.** About 17 were written as decisions. Roughly half had one defensible answer, so an agent
  can propose it; the rest need a person.
- **Duplicates build up unseen.** Five pairs described one problem twice.
- **Some entries are not tasks.** One is a running log that a standing rule cites, and a few need a written design.
- **Entries are cited by place.** Rules and other entries name an entry by the inbox it sits in, so moving one can break
  the reference; citing the entry's ID survives a move.

### What shipped since July

The store cutover and later units delivered much of the July design and removed the reason for parts of it:

- The project inbox is its own store record, and `prepareEntryMove` moves an entry between lists in one atomic batch.
- `drain-inbox.md` § 4 already sends a deferred atomic to the project inbox by default.
- `arc errand queue` orders references to entries in either inbox, and an Errand can start from either
  (`QueueReferenceSchema`, `prepareErrandAdoption`).
- `route-discovered-work` owns disposition, homing and re-triage.
- `INBOX.USER` and `INBOX.PROJECT` are the shipped names.

### What the shipped model leaves broken

- **"Hold" has three meanings.** `strategy-session-operations.md` § INBOX.USER describes an entry kept until vetted or
  soon to be executed by its owner; `queuedInboxState` treats the flag only as "leave out of the housekeep count"; in
  use it means not now, waiting on an event, or waiting on a decision.
- **Nothing selects from the pool.** `resolveQueueExecutionOffer` reads only the queue, and the queue is filled at a
  drain or by hand. Once an entry is deferred, the drain mentions the project inbox's age but offers nothing from it.
- **The drain computes by hand what the CLI could.** `drain-inbox.md` §§ 1, 2, 4 and 5 have the agent join the inbox,
  the queue and running partial Errands by ID, then re-read and compare versions before each write.
- **The project inbox lacks a removal command.** `removeInboxEntry` accepts `project`, but `arc user inbox-remove`
  reaches only the personal inbox, so the routing method's binding edits the file.
- **Moving entries is slow and lossy.** `arc route` takes one entry at a time, so moving 136 took six minutes. A move
  from the personal to the project inbox resets `Created`, drops `Shapes`, and cannot set labels.
  `entryForDestination` removes only the first line of a wrapped `Routed from`, leaving the rest as stray text. Each
  move, and each listing of an inbox that holds entries, also reads every routing receipt kept for the project and for
  its own reader (`readRoutingReceipts`), so their cost grows with history.
- **Two sessions can undo each other's decisions.** § Several sessions can write at once has the evidence.
- **The vocabulary overlaps.** The workflow says retain, defer, queued and execute-now; the prompts from
  `buildErrandNextResult` still say "execute-bound".

## Direction

### Each place says what has been decided

| Place                | Meaning                              | Leaves by                                            |
| -------------------- | ------------------------------------ | ---------------------------------------------------- |
| Personal inbox       | Not decided yet                      | Triage: routed, sent to the project inbox, declined  |
| Project inbox        | Worth doing; ready, or waiting on X  | Starting an Errand, joining a design unit, declining |
| Errand queue         | Chosen to run next, by one person    | Starting the Errand                                  |
| Errand               | Started; the only claim on the entry | Closing or abandoning                                |
| A design unit's list | Part of that unit's design or work   | Its owner folding, routing or declining it           |

- **Capture stays personal-first.** The old reason, conflicts in a tracked file, is gone. The reason to keep it is
  ownership: each person triages what their own sessions file, so a team needs no rotation for raw intake. A session
  that has already made the triage decision with its person may place the entry in the project inbox directly.
- **Triage empties the personal inbox.** Because the queue can point at a project entry, nothing has to stay personal
  once decided. An entry its person cannot decide yet stays undecided and comes up at the next triage; it needs no flag.
  An Errand can still start straight from a personal entry, since starting is itself the decision.
- **"Hold" is retired.** What it covered splits into the project inbox (not now), a named wait (waiting on an event or a
  decision), and the queue (soon). A `_Hold:_` flag already stored, or written later by an older build, reads as not
  decided yet. The first triage after this lands asks about the entries that carry one as a single group and moves none
  of them by itself. Queued entries and `_Remind:_` work as they do today.
- **A wait names what it waits for,** as a design unit, a cohort, an Errand or an entry in backticks, or a date. Every
  name in backticks on the line counts and means waiting for it to end; the rest of the line is for people. Each is
  open, over or unknown:
    - A design unit, a cohort or an Errand is over once nothing open has that name.
    - Eight hex digits always mean an entry, though a unit's name could look the same. An entry is open while it is in
      the project inbox or the reader's own personal inbox, or an open Errand has it. Otherwise it is unknown until a
      review settles it, since it may still be open in a design unit's list.
    - A date is over once it has passed.
    - A name that fits more than one thing is unknown.
- **A wait for anything else is plain text.** That covers a stage short of the end, such as a spec's approval or work
  resuming, and anything outside ARC. It is unknown, and each review asks about it.
- **A waiting entry is ready only when everything its wait names is over.** The view then says the wait looks over and
  puts the entry with the ready ones, and it marks an unknown one as needing a look. This is a prompt: nothing is
  rewritten until someone decides.
- **An entry with no wait is ready, unless its kind is `Decide`.** An unanswered decision is never ready to run,
  whether or not it waits. The view lists it under "needs a decision", and the answer changes its kind or sends it
  elsewhere. The queue's next offer reads waits and kinds the same way: it passes over an entry that is not ready and
  says why, where today `inspectMember` reads neither. A person can still start one by naming it, since choosing it is
  an answer. Work that needs a written design still goes to a design unit, by the routing method's own test. No entry
  needs an invented date.
- **Starting is the only claim**, as `spec-storage-contract.md` D11 settles. The queue stays personal and claims
  nothing. Only an Errand's owner takes an entry back out of it; today `mayRemoveEntry` limits only a design unit's
  list, so anyone can route one out and free it for a second start.
- **These rules apply in every mode except `pm.mode: external`.** `none` is the default and has no other place for
  "not now": without the project inbox, retiring hold would leave decided work in the personal inbox, where
  housekeeping would offer it forever. ARC's store and verbs already serve the project inbox in every mode
  (`strategy-planning-module.md` § Relationship to Core ARC), so this changes guidance and no storage. The roadmap and
  backlog conventions stay with `arc-in-git`.
- **An outside tracker takes over the project inbox's role,** work worth doing and not yet started. Decided work then
  goes where the project's convention says, as `drain-inbox.md` § 4 has it today, and the queue takes personal entries
  only. After a change to that mode, entries already in the project inbox or the queue stay usable until they are
  started, moved or declined, and nothing new joins them, though an abandoned Errand still returns its entry there.
  Every rule here names the role, so whatever `external-pm-composition` decides can fill it.

### Choosing is its own step

- **One plain sentence, then labels.** Each project entry opens with a sentence saying what goes wrong and for whom,
  written at triage, and carries an area and a kind (§ Labels). Titles name the code and rarely say why a person
  should care. Entries already in the pool get their sentence at their next review. An entry's length has no limit,
  since the detail helps whoever does the work, but analysis that shapes a design unit belongs in that unit's draft.
- **The `[ ]` marker stays.** Nothing ticks it. It says "pending work item" at a glance, whichever window a person has
  come back to, and the view shows it too.
- **A view, not a file.** `arc inbox project` shows the pool by area and kind with counts and ages, what needs a
  decision, what is due for review, and each entry by its title and sentence, and narrows to one area or kind. Today
  it prints an ID, a version and a title per line, and where a moved entry went, which the view keeps (`listedText`).
  Its JSON form gains fields and loses none. The projected Markdown file stays the editable source.
- **A short list.** On request, an agent proposes five to ten candidates, each with its reason, including clusters one
  Errand could clear. The person picks, and the picks join the queue.

### Labels

From reading all 214 titles in the measured inbox: both labels are stored on the entry and set at triage, so a personal
capture needs neither.

**Kind** is ARC's own fixed list, because each kind changes what happens next:

| Kind     | Meaning                                           | What it changes                                   |
| -------- | ------------------------------------------------- | ------------------------------------------------- |
| Fix      | Something behaves wrongly                         | Ready to run                                      |
| Improve  | It works, but could be faster, clearer or simpler | Ready to run                                      |
| Find out | The result is an answer                           | Ready to run; its size is unknown                 |
| Decide   | Needs a decision before anyone can build it       | Never offered as ready; asked at triage or review |

**Area** is the project's own list. This repository starts with tests and CI, review, storage and sync, Errands and
inbox, design-unit lifecycle, session start and status, checks and hooks, guidance and skills, and setup and config. The
ninth came from the pool pass: nine entries about installing, updating and configuration fitted none of the other eight.

A project that sets no list still works: the view groups by kind, and by whatever areas its entries carry.

**Changing the areas must never break an entry.**

- The list is tracked project configuration, like `review.standard_sources`, so a change is reviewed as any other.
- The list guides; it never validates. The entry grammar accepts any non-empty area, as `validEntryFieldValue` does for
  a field with no rule of its own. A closed check there would set aside every entry in a removed area, and the store
  refuses writes to a list holding such an entry (`6948e252`). It would also refuse entries wherever a checkout's branch
  still has the older list, since configuration follows the branch and the inbox does not.
- **Add:** edit the list. **Remove:** its entries stay valid and show under "not on the list" until relabelled.
  **Rename or merge:** edit the list, then replace the name in the projected project inbox and save; one file holds
  every labelled entry not yet started. **Split:** the same, with a judgment per entry.
- A write naming an unlisted area warns and names the list; it does not refuse.
- An unknown kind reads the same way, so an older build tolerates a kind a newer one adds.
- The project inbox's grammar (`ENTRY_CONFIGS`) manages only `Created` today. It gains the labels, the wait, `Captured
  by` and `Reviewed`. An older build reads them as ordinary lines and keeps them, but still resets `Created` on a move
  until its checkout merges `main`.
- A design unit's inbound list keeps neither label, since the unit is now the entry's home. It keeps the dates and
  `Captured by`.
- An Errand's description keeps all of them. `prepareErrandAdoption` moves the entry into it and an abandon moves it
  back, and `entryForDestination` drops any managed field the destination does not admit, so both ends must admit
  them. An abandon can also return an entry to a personal inbox (`prepareReturnEntry`), so that grammar admits them
  too. The two share `PERSONAL_FIELDS`, so they gain them together.

### Nothing sits unseen

**Two dates.** `Created` is when an entry was captured, and nothing changes it. `Reviewed` is the last time a person
decided about it, by moving it, choosing to keep it or queuing it. A move or a return drops neither. Today
`entryForDestination` resets `Created` on a move and the drain restamps it on a hold; both stop.
`inbound.retriage_after_days` reads `Reviewed` too, so a design unit's inbound list gains that field.

- An entry with no `Reviewed` date counts from `Created`, and one with neither, typed in by hand, is due at once. None
  of the entries in the project inbox has one today.
- A move that triage makes without asking leaves `Reviewed` alone, since no person decided.
- Queuing a project entry sets its `Reviewed`. A queue is personal, so without this a teammate's review could propose
  declining an entry someone had just picked. The date shows that a person wants it, not who. A queue set writes it
  only for entries that join.

**Who captured it.** An entry carries `Captured by`, set when it first leaves a personal inbox, from that inbox's
person, or when it is added directly, from the person adding it. Nothing changes it after that. `_Routed from:_`
cannot serve: `entryForDestination` writes it only into a design unit's list, and it names the last place. An entry
without the field counts as anyone's.

**Review by age.** Nothing in ARC runs by itself, so the review is a second step of housekeeping (`drain-inbox.md`),
after new captures are triaged:

- **When.** An entry is due 90 days after a person last decided about it, or after its capture if nobody has. The
  period is a setting.
- **What the person sees.** The agent checks about ten against the code and puts them to the person as one batch, each
  with a recommendation. For an entry nobody has chosen in that time it recommends declining, unless it can say what
  keeping the entry protects, such as a defect that still bites. Nothing leaves without the person's answer, and keeping
  one sets `Reviewed`.
- **Why the default is to let go.** Entries arrive faster than they leave, and most work is picked early or not at
  all: half of what ran started within 2.8 days of capture, and 200 of the 310 held entries were still there. If
  keeping needs no reason and declining does, the pool only grows. What is lost is some real work that would have to
  be found again; its text and the reason stay findable by ID.
- **Between reviews** the agent checks an entry against the code when it goes on a short list and when its Errand
  starts. There is no periodic recheck: one of 199 entries had been finished, and the view already shows a wait that
  has ended. An entry that has become false stays listed until someone picks or reviews it.
- When more are due than one batch holds, housekeeping says how many remain and offers another. Ten a run keeps up
  today: the pool holds about 150, and housekeeping ran on 17 of the last 30 days.
- On a team, whoever runs housekeeping takes a batch in this order: anything more than 30 days overdue, whoever captured
  it; then the entries they captured, since they know those best; then anyone's, oldest first. The dates keep two people
  from repeating one.
- A review passes over an entry that a running Errand in this clone holds. A new date is an edit, and an Errand's close
  keeps an edited entry (`removePartialOrigin`), so finished work would stay listed.

Session start in the primary checkout already offers housekeeping when the personal inbox has something to triage
(`housekeepRoutes`), and that offer is the main trigger. Creating a design unit recommends it on the same condition
(`init-design-unit.md`), and a person can run it at any time. Session start does not look for due entries in the
project inbox, because that would add work that grows with entries. The weakness is that a project whose people stop
housekeeping reviews nothing; the view therefore shows what is due as well.

**Removing an entry says why.** A decline is normal, and it takes a reason. So does a removal because the entry was
folded into other work or duplicates another. One command removes an entry from the personal inbox, the project inbox or
a design unit's inbound list, under the rights `mayRemoveEntry` gives; today `arc user inbox-remove` reaches only the
first. The removal's own commit in the store's history records the entry's ID, title, reason, who captured it and who
removed it. Its parent still holds the full text.

- **Why there.** A new record kind would make an older build refuse every inbox listing and move as soon as one was
  written, since `decodeCapturedEntry` reports a path it does not know and `readRoutingReceipts` refuses an incomplete
  reading. `parseStoreCommitProvenance` ignores a trailer it does not know. Routing receipts would add to what every
  listing reads.
- **Finding one.** An ID is unique only within one list, so a search by ID returns every match with its list, title and
  date. It covers the project's records and the reader's own, never another person's personal inbox, and says when an
  ended design unit's history is not in this clone.
- **What it needs.** One more field in what a write may record (`CallerProvenanceSchema`) and a read of its own. The
  store's `lookup` returns one record, and its `history` returns every version of a list in full, so neither can serve.
  A search of this kind passed over all 25,711 stored commits in about 115 ms. The history stays: `prepareSyncMerge`
  gives a sync's merge commit both sides as parents, and `archiveRefChanges` keeps an ended design unit's history under
  `refs/arc/history/`.
- **What it does not cover.** An entry deleted by hand in the file keeps its text in history but records no reason.
- **Who hears of it.** Housekeeping lists the last 30 days' declines that someone else made of the reader's captures. A
  person who was away longer asks for a longer period.
- **An entry that comes back.** The store lets an edit beat a removal (`chooseEntries`), so an entry declined in one
  clone and dated by a review in another returns when they sync, each time that happens. When an entry comes up for
  triage or review, that check looks up its past removals and shows the reason. Changing the store's merge rule would
  cost more than the second look.

**Size brings reviews forward.** The pool has no set number of entries, but it is one record with a 1 MiB cap
(`PROJECTED_RECORD_MAX_BYTES`). At today's size per entry that is 650 to 700 entries, which the measured growth
reaches in about six months, and a team sooner. Past half the cap, about 350 entries, each housekeeping also takes a
batch of the entries closest to their review date, until the list is back under half. Keeping one moves its date, so
the next batch is a different one. A write that leaves a list near the cap says so; today the first sign is a refused
write.

Housekeeping reports how many entries arrived and left in the last 30 days, by comparing the list with the list as it
stood then, which the store's history holds. An entry that came and went in between counts in neither, so the
difference is still right. The bar for capture stays where it is, since no good published evidence was found on
limiting agent-filed work.

**Two limits:**

- **Entries already routed to an unstarted design unit** are not reviewed by age; they come up when the unit starts. A
  read of all 668 on 2026-12-22 found five that could not wait, so the loss is real but under one in a hundred. The
  next section says how new ones are judged. Housekeeping reports how many there are and how old the oldest is, so the
  pile is visible, and the full read can be repeated.
- **Untriaged captures of someone who is away** wait for them. A personal inbox is its person's own, so ARC shows nobody
  else its contents, though anyone who can read the store's remote can read it. Someone leaving a project for good has
  to run housekeeping first.

### Triage asks for decisions, not confirmations

Each move is now one small store write that a later move can reverse; the all-or-nothing confirmation dates from drains
that ran on a branch. `drain-inbox.md` § 3 is a `workflow-interlock`, an always-stop, so changing it is a
maintainer decision, recorded here: the stop over the whole plan is replaced by stops on named outcomes. The spec states
them in the terms `autonomy-levels` uses.

- **Goes ahead, then reported:** a move to the project inbox, or to a design unit already being planned or built that
  clearly owns the entry and whose scope window is `open` (`route-discovered-work`), read just before the move. Either
  way ADR-037's four questions must have clear answers that match how the entry was filed: all no for the project
  inbox, at least one yes for a design unit. A unit that leaves that window in the same moment still gets the entry,
  in its own list, where its owner sees it. A move to a design unit nobody has started goes ahead too, when the agent
  can say why nothing is lost by waiting; the report gives that reason for each one.
- **Stops for the person:** everything else. That covers a decline, a new design unit, a decision, an unclear home,
  and a move to a design unit nobody has started when waiting costs something or the agent cannot tell. It also covers
  merging duplicates, splitting an entry, repairing a damaged queue and settling an entry that was edited after it
  moved, each of which `drain-inbox.md` gets approval for today, and settling a queue conflict, which it does not
  mention. One triage puts all its stops in one ask.
- **On request:** every move is shown before it happens.
- **Messages keep their own rule.** `route-discovered-work` § Live target says when a session may message another
  without asking, and this does not change it.

**Why an unstarted unit can stop.** An urgent entry can vanish into a unit with no urgency of its own, and this has
happened. Measured on 2026-12-22, 104 unstarted units hold 668 routed entries, against 136 in the project inbox. 546
of them arrived over 30 days ago. Three gaps let it happen:

- `projectHorizonAdvisory` warns about the unit's wait and never asks how long the entry can wait.
- It says nothing for a planned unit at P1 or P2 unless that unit is paused or parked. About 420 of the 668 sit on
  planned P1 and P2 units.
- `runInboundBackPressure` looks only at the design unit in hand, and a drain offers re-triage only for a unit it routes
  into, so nothing asks about the rest.

A read-only pass over all 668 confirmed the loss is real but small. Four entries had a part that could not wait and
fitted an Errand, and one needed its unit scheduled sooner. The most serious others were already known.

So for each entry the agent answers two questions: what waiting costs, and what the unit is waiting for. If waiting
costs nothing, the entry moves. If it costs something, or the agent cannot tell, it stops and shows both answers; a
person can waive that for a named unit during the triage. An entry that cannot wait is split: the part that hurts now
becomes an Errand, and only the design question goes to the unit. What is lost: an entry the agent misjudges waits
unseen until its unit starts. Only five of the 668 could not wait, so there is little to misjudge.

**Duplicates are caught at triage.** Before an entry moves to the project inbox, triage compares it with the entries and
open Errands in the same area. Two people who triage before either syncs can still each send one; the review and the
short list catch those later.

### Several sessions can write at once

Drains, captures and Errand starts overlap whenever one person runs several sessions, and always on a team. Today the
only protection is a habit outside ARC: no Errand opens or closes while a drain runs.

**The problem.** `setErrandQueue`, `removeInboxEntry` and `prepareEntryMove` each check that a list is current, then
write a moment later. If another session wrote in between, the store does not refuse. It merges the older write
(`mergeCapturedStaleWrite`), which suits two independent edits and not a decision made from an old list. A throwaway
test against the store's in-memory model showed both sides:

| Another session, between the check and the write | Today                                      | With the list observed |
| ------------------------------------------------ | ------------------------------------------ | ---------------------- |
| Reorders the queue and adds a member             | Succeeds, dropping a member the other kept | Refused, queue intact  |
| Moves the same entry somewhere else              | Succeeds; the entry now has two homes      | Refused, one home      |
| Captures something unrelated                     | Succeeds, correctly                        | Refused, needlessly    |

**The store already has the check.** A batch can carry `observations`, a record's version and its conflicts, and
`checkRecordObservations` compares them inside the write and refuses the whole batch on a mismatch. A batch may observe
a record it also writes, as `arc rename` does. The inbox verbs never use it, so this needs no new store mechanism.

**Rules.**

- **A write observes every record its decision was read from,** and refuses if one has changed. That is the list the
  entry leaves, the list it joins, and the queue where one is involved. It is also two records nothing checks today: the
  moved copy that a late edit is carried onto (`prepareObservedMove` checks only the source), and a design unit's own
  record when an entry is removed from its list, since starting the unit changes who may remove.
- **Moving, removing or starting one entry tries again** when the list changed but the entry did not, up to three
  attempts, as `mutatePersonalRecord` does. It refuses, saying where the entry went, once the entry has changed, moved
  or been started since the caller saw it. The third row above is why it retries: about 24 captures arrive a day, and
  none should stop a drain.
- **A start from the queue's offer** counts from the version it was offered. If the queue has changed, it reads the
  offer again and goes ahead only if that is still the same entry.
- **Triage and review write through commands, never by saving the file.** They set labels, waits and dates, and split an
  entry, under the same check. A saved file is merged, and the merge lets an edit beat a removal (`prepareContent`,
  `chooseEntries`), so a date saved just after a start would bring the entry back. A person's own edits to the file keep
  that merge.
- **Folding an entry into a design unit moves it first.** The move to the unit's own list is one write, and the text
  is worked in from there. If someone has started the entry, the move refuses before any text is copied. A new unit is
  created first and then takes the entry the same way; if that move refuses, triage removes the new unit and says so.
  Today a small note or a new unit is written first and the inbox entry removed after (`drain-inbox.md` § 4), so an
  Errand can start in between.
- **Replacing the whole queue refuses** if the queue changed since the caller's listing, and the caller rebuilds from a
  fresh one. This reverses a storage-contract decision, that a whole-queue set merges with other writers, and the test
  that two independent reorders both apply changes with it. A queue is one person's chosen order, so a merge of two
  orders is an order nobody chose, and rebuilding costs one read. This refusal has no override, since forcing an old
  list over a newer one is the lost write itself.
- **A queue conflict is settled only on purpose.** The queue listing shows both versions of each clashing entry, which
  the store keeps (`entryConflict`). A set refuses while a conflict is open, unless its request names the conflict it
  settles. Today `listErrandQueue` returns only members and a version, and any set settles every stored conflict.
- **A removal racing an edit keeps today's rule:** the edit survives and the entry stays, as the storage contract chose.

**Partial protection.** Where Errands work directly on the base branch, which is ARC's default, a started entry stays
in its inbox and the only claim is a marker in one checkout. This unit keeps today's protection: triage and review
read this clone's running Errands just before each write and leave their entries alone (`drain-inbox.md` §§ 2 and 4).
How other people see a start belongs to `errand-queue-lists`, in both modes. Today no start publishes, so others see
one only after a later sync, usually at a handoff. Under full protection a start does fetch, but after it has picked
its entry (`readBasis`). That unit has a start fetch first and publish at once, and has a start under partial
protection mark the entry itself.

**What these checks do not reach.** They hold between sessions that share one store, a clone and its worktrees, and
that all run this build. Outside that:

- **Two clones act on one entry before either syncs.** Both succeed, and no work is lost. It takes two people, or one
  person in two clones, and the same entry. The entry then has two homes. `errand-queue-lists` will warn of any such
  entry; until then a person finds the second copy only by coming across it.
- **An Errand under partial protection in another clone,** or one that starts or ends in the second a move lands. Nobody
  notices. Two people can both do the work, or a finished entry stays listed until its next review. A team on ARC's
  default mode meets the first whenever two people pick the same entry. `errand-queue-lists`, which follows directly,
  closes it.
- **A checkout on an older build** sends no observation with its write (`routeEntry`), so its stale move is merged in,
  as today. The pause on Errands during a drain therefore stays until every live checkout has merged this.

**Tests to carry over.** The queue's race tests run under the production `Queue` grammar, which the shared fixture
does not use today. Each case has one right result:

| Case                                                                                    | Result                                           |
| --------------------------------------------------------------------------------------- | ------------------------------------------------ |
| A competing repair lands after the set's check                                          | The set refuses                                  |
| A conflict is recorded after the listing                                                | The set refuses                                  |
| A set while a conflict is open, without naming it                                       | The set refuses                                  |
| A start planned before a competing start, whose Errand is still open                    | Refuses and names that Errand                    |
| The same, with that Errand closed                                                       | Refuses, since the entry has gone                |
| The same, with the entry returned unchanged                                             | Starts: the entry is free again and has one home |
| A triage write on an entry that a partial Errand in this clone holds                    | Skipped, and reported as in flight               |
| A fold of an entry that someone has started, outside the partial-protection limit above | Refuses before any text is copied                |

**Moves come in sets.** `arc route` takes several entries with their labels in one request and writes them as one batch.
An entry that changed since it was listed is left where it is and named in the result; the others move.

### The CLI joins, the agent judges

One read returns the facts a triage plan needs: undecided entries, queue membership, entries a running partial Errand
in this clone holds, survivors, and each one's allowed next actions. It is asked for by name, so a plain listing costs
no more than today. This is `strategy-procedure-evolution.md` Principle 1. Terms are defined once (Principle 7), and
each rule sits at the operation that fires it (`strategy-knowledge-evolution.md` Principles 1 and 3).

### What this costs as a project grows

`DEV-RULES.PROJECT` § Cost at scale bars added work that grows with history from session start and `arc inbox`.

| Where                                                                | Added work                                                | Grows with                | Bound                                         |
| -------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------- | --------------------------------------------- |
| Session start, `arc inbox`, sync and every refresh                   | Receipts of the added moves                               | Moves in the last 30 days | Each move deletes older ones                  |
| `arc inbox project`                                                  | One lookup of the names that waits hold                   | Work now open             | Only when an entry waits; skips finished work |
| The queue's next offer, when a session start or a close asks for one | The same lookup, for queued entries that wait or are held | Work now open             | Only until it finds one that is ready         |
| The triage read                                                      | The queue and running Errands                             | Work now open             | Only when asked for                           |
| A queue or entry write                                               | One version check                                         | —                         | Three attempts                                |
| Finding a removal                                                    | One search of the store's history                         | Every write ever made     | On request, and once a housekeeping           |
| Entries waiting on unstarted units                                   | One read of their lists                                   | Units not started         | Once a housekeeping                           |
| The 30-day count                                                     | One read of the list as it stood then                     | Writes in those 30 days   | Once a housekeeping                           |

**Receipts need a bound.** `markSurvivors` reads every receipt when it lists an inbox that holds entries,
`readProjectionInventory` lists both groups that hold them on a refresh, and a sync that finds both sides changed
compares them all (`reconcileSyncRecords`). `listCapturedRecords` reads every record's content before it filters, so a
narrower listing would not help. There were 956 after 22 days, which is cheap now: a listing that reads none took as
long, and ADR-049's limit is 1 s. But sending each entry through the project inbox adds about two receipts per entry,
roughly 12,000 a year at the measured rate.

Each move therefore also deletes old receipts, in the same write, from every inbox group it writes to. A receipt goes
once it is 30 days old and its entry is no longer in an inbox or an open Errand. While the entry is open all of its
receipts stay, since `markSurvivors` and `prepareReturnEntry` read them and an older one must not outlive a newer one.
An entry in someone else's personal inbox cannot be checked and need not be, since that person's own group keeps a
copy. `prepareEntryMove` already reads every receipt, and the verbs that write one may also remove one
(`checkRefWriterRules`). In a throwaway test between two synced clones, an ordinary move deleted old receipts and the
deletions merged cleanly.

Only a move adds a receipt, so the set is bounded by the moves of the 30 days before the latest one and by open
entries. What is lost: when a move and an edit made elsewhere take more than 30 days to reach each other, in either
direction, the edited entry can come back unmarked and be triaged twice.

**Waits need a lookup that skips finished work.** Both ways to ask today read the archive: `selectLiveListingTips`
includes it in a listing, even one that asks for open work only, and `selectLookupTips` includes it in a lookup by
name. Listing all the work also took about 2.1 s, against 0.55 s for `arc inbox project`. The view and the queue's
offer therefore look up only the names their waits hold, among open work. Nothing else the offer checks reads finished
work either. Passing over one entry now reaches the next one's checks, and today two of them can list finished work
through `readWorkItemByUid`: whether an Errand holds the entry (`openErrandHolding`) and whether it has already moved
(`markSurvivors`).

**One-time step:** one edit of the project inbox when this lands. It puts the first capture date back in `Created` for
the entries moved on 2026-12-22 and puts the labels in backticks, without which `managedFieldValue` reads them as
absent. It sets no `Reviewed` date: that move was made in bulk, and one shared date would bring every entry up on the
same day in March. Counting from capture spreads most of them over about five weeks. The edit also checks that each
wait names its target in backticks, and rewrites the five that name a unit but mean an earlier stage of it. ARC ships
no migration for it, so nothing runs again later.

### What it stores, and what an older build does with it

This changes stored formats, so ADR-047 asks for a row in the storage-coupling register (`cohort-state-storage.md`) for
each shape. It adds no record kind and drops no old shape; deleting an old receipt leaves nothing an older build would
miss. A checkout on an older build keeps working until it merges `main`:

| Added                                                           | What an older build does with it                                                                         |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Labels, the wait, `Captured by` and `Reviewed` on entries       | Keeps them as ordinary lines; still resets `Created` on a move                                           |
| The same fields, when a late edit is carried onto a moved entry | Keeps only the fields it knows (`replacementProse`); the entry reads as unlabelled until its next review |
| A removal's reason in its write's provenance                    | Ignores it, and removes entries without recording one                                                    |

The removal's reason lasts as long as the store's history does. `history-policy` will let teams rewrite pushed code
branches; the store's refs are outside it.

## Decisions and Their Records

| Decision                                                                       | Record                                                |
| ------------------------------------------------------------------------------ | ----------------------------------------------------- |
| What each place means; hold retired                                            | New ADR (ADR-053)                                     |
| A wait is compared with open work                                              | Covered by the new ADR                                |
| Labels stored on the entry; kinds fixed by ARC; areas guide and never validate | Covered by the new ADR                                |
| The project inbox serves every mode except an outside tracker                  | Covered by the new ADR                                |
| Review 90 days after a person last decided; the default is to let go           | Covered by the new ADR                                |
| What each of the two dates means; size brings reviews forward                  | Covered by the new ADR                                |
| Triage stops on named outcomes instead of the whole plan                       | Covered by the new ADR                                |
| Triage settles a clear choice between an Errand and a design unit              | Covered by the new ADR, replacing a clause of ADR-037 |
| A pointer from the replaced clause to the new ADR                              | Amendment to ADR-037                                  |
| A removal takes a reason, findable by ID                                       | Covered by the new ADR                                |
| That reason lives in the store's history                                       | Covered by the new ADR                                |
| Replacing the whole queue refuses a stale list                                 | Covered by the new ADR                                |
| A start refuses once its entry has changed; retry when only the list changed   | Covered by the new ADR, replacing a clause of ADR-042 |
| Triage and review write through commands, with the same check                  | Covered by the new ADR                                |
| A move's receipt goes after 30 days, once its entry is closed                  | Covered by the new ADR                                |
| A queue conflict is settled only by a request that names it                    | Covered by the new ADR                                |
| A pointer from the clause replaced there to the new ADR                        | Amendment to ADR-042                                  |
| Moves come in sets                                                             | None: obvious from the command                        |
| A changed entry stays while the rest of its set moves                          | None: obvious from the command                        |
| `arc inbox project` prints the view; the short list; the triage read           | None: obvious from the command                        |
| Who captured an entry; the size warning; the one-time edit                     | None: tactical                                        |

The new ADR says what each place where small work waits means and how entries leave it. ADR-037 has the Owner choose
between an Errand and a design unit at the drain's stop. The new ADR lets the agent settle that when the four answers
are clear and match how the entry was filed, and replaces the clause there. ADR-016 and ADR-018 govern when commits and
pushes follow an approval, so neither changes.

ADR-042 item 3 and its operational section say an Errand takes the version its start read, and an entry edited
meanwhile also stays in its inbox. Within one clone a start now refuses instead, so the new ADR replaces that clause
there. A reversed decision takes a new ADR rather than an amendment (`strategy-adr-methodology.md`), as ADR-042 did
for clauses of ADR-021. Between clones the clause still holds. So does the queue's merge as an entry list, by ADR-035
item 7; within one clone a whole-queue set now refuses.

## How We Will Know It Worked

1. A person picks a session's Errands from the view or the short list without opening a full entry.
2. A triage of a mixed batch stops once, for only the entries that need a decision, and moves the rest.
3. Once reviews start coming due, a month of ordinary housekeeping leaves no project entry more than 30 days overdue.
4. Within one clone and its worktrees, a drain, captures and Errand starts run at the same time with nothing lost or
   duplicated, outside the limit stated for partial protection. Once every live checkout has merged this, the habit of
   pausing Errands during a drain is dropped.
5. The working-memory rule that says how to move and label an entry by hand is deleted.

## Test: three people

Every decision is walked through this, since one person's use hides who decides:

- Ana's agents file eight captures while she works; Ben's file ten; two describe the same defect.
- Ana triages hers: one joins Ben's live design unit, one is declined, six go to the project inbox.
- Ben and Chao each ask for a short list the same morning and both pick one entry.
- Chao starts an Errand and goes on leave.
- A month later, 40 entries have had no reader. Who is asked, and what are they shown?
- The same project later adopts an external tracker for unassigned work.

| Step                             | How the design answers it                                                                                                                                                                                                 |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Two captures of one defect       | Triage compares within the area; two people who have not synced can still each send one                                                                                                                                   |
| Ana's entry joins Ben's unit     | It waits in Ben's inbound list, shown at his next planning session, for him to accept                                                                                                                                     |
| Ana declines one                 | The reason is recorded and found by entry ID                                                                                                                                                                              |
| Ben and Chao pick the same entry | If the first start has reached the other's clone, the next offer skips the entry. If not, both start. `errand-queue-lists` has a start fetch and publish at once, which closes most of that gap, and warns about the rest |
| Chao goes on leave               | `stalled-work-handover` holds the started Errand; untriaged captures are an accepted limit                                                                                                                                |
| 40 entries with no reader        | Whoever runs housekeeping is shown about ten that are due, each with a recommendation, and answers once                                                                                                                   |
| An external tracker              | It fills the project inbox's role; every rule names the role                                                                                                                                                              |

Anyone may decide on a project entry, as `mayRemoveEntry` allows today, and the person who captured it sees a decline by
someone else at their next housekeeping.

## What This Replaces

The 2026-07-02 draft's decisions, and why each is kept or reopened:

| July decision                                       | Now           | Reason                                                               |
| --------------------------------------------------- | ------------- | -------------------------------------------------------------------- |
| Project inbox is durable until claimed              | Kept          | Release plan (2026-12-21) requires it in use                         |
| Promote by default                                  | Kept          | Shipped in `drain-inbox.md` § 4; the ban's storage cause is gone     |
| Capture lands personal-first, always                | Kept, changed | Now for triage ownership; a decided entry may skip it                |
| Solo and team follow one discipline                 | Kept, tested  | § Test: three people                                                 |
| Hold as a near-term commitment, nudged after two    | Replaced      | In use it meant everything else; the flag is retired                 |
| `_Hold:_` renamed to `_Queued:_`                    | Dropped       | "Queued" names the Errand queue                                      |
| Coupling and horizon rubric                         | Shipped       | `route-discovered-work`; horizon is advisory there                   |
| Base-branch serialization, event-log lift           | Dropped       | Superseded by the store's entry merge                                |
| Errand adoption from the project inbox              | Shipped       | `prepareErrandAdoption`                                              |
| Completed-entry reorder                             | Dropped       | Finished entries leave the inbox                                     |
| Discovery sweep when a unit starts                  | Dropped       | Triage matches entries to units; `draft-design` reads captured ideas |
| Aggregation: several captures as one Errand or unit | Split         | The short list proposes clusters; `errand-queue-lists` links them    |

**Moving the pool:** done on 2026-12-22, ahead of this design: 136 entries moved with labels, five were merged and five
removed. Another 49, already queued for a session in files outside ARC, stay in the personal inbox until their Errands
close. Until this lands, a working-memory rule says how to move and label an entry by hand.

## External Practice

A single-pass search on 2026-12-22, not independently verified. It informs the direction and settles nothing alone.

- [Linear][linear-triage] captures into a shared triage state, then accepts, declines, merges or snoozes. The decision
  matters; a private file is one way to hold what is undecided.
- [VS Code][vscode-triage] separates candidates from the accepted backlog and expires candidates without support; its
  thresholds assume a voting public.
- [Shape Up][shape-up] lets unchosen work lapse; [GTD][gtd-review] reviews it periodically. They disagree about keeping
  a long tail at all.
- In a [study of four Eclipse systems][eclipse-bugs], 10–17% of the bugs eventually fixed took over six months. Age
  alone does not show that an entry is worthless, which is why review prompts rather than closes.
- [Zulip][zulip-claims] treats a claim as inactive after two weeks without a pull request update.
- "On hold" is ambiguous across trackers. No evidence was found for an ideal pool size, short-list length or review
  period.

## Scope Boundary

**In scope:** capture placement, triage, the project inbox's meaning and upkeep, choosing, what the Errand queue means,
the vocabulary across them, and safe writes to all of these by several sessions at once.

**Won't do:**

- Give the queue named lists, link several entries to one Errand, say why a queue is stuck, or show other people a
  start as it happens: `errand-queue-lists`.
- Let anyone but its owner free a stalled Errand that has its own record: `stalled-work-handover`. Until it is built,
  only the owner can.
- Build a field index: `query-cache` owns that. This needs no general view renderer either.
- Build external tracker adapters. `external-pm-composition` decides whether they are wanted and what they would do, and
  leaves building them to later design units. This one needs none.
- Provide checkouts for parallel Errand sessions: `errand-launchpads` does.
- Set the general rule for unprompted offers: `nudge-offer-evaluation` owns it. The session-start offer is the review
  by age's main trigger, so removing it needs a replacement; an entry on that unit's list says so.

**Seams:** `operational-state-docs` owns the entry format this adds fields to. The routing rubric shipped as
`route-discovered-work`; this changes where its outcomes stop, not how it judges.

**Nothing is needed before this lands.** Removing a project entry by command arrives with this unit; until then its file
is edited by hand. The wrapped-field defect in `arc route` has its own Errand, already started (`9a76189f`).

## Boundary

Outcome: one design unit, after a split on 2026-12-22. The whole design was estimated at 18 to 26 hours and about eight
phases, past what one plan holds. The places, the labels, choosing and the stops stay together, because settling any of
them alone would leave the others contradicting it. Safe writes stay too: they are a property of the same move, removal,
start and queue verbs, built from a check the store already has.

Two parts stand apart and moved, with their settled rules. How chosen work runs across sessions, and how others see it
start, is `errand-queue-lists`, which follows directly. Taking over a stalled Errand went to `stalled-work-handover`,
so that one mechanism serves Errands and design units. It is ordered after the end of February, so a team waits longer
for it; one person working alone loses nothing.

**Build order.** Safe writes come first, with moves in sets, the removal command and the triage read: they depend on
nothing else here, and once every live checkout has them they end the habit of pausing Errands during a drain, within
the limit stated for partial protection. The meanings, labels, view and stops come second, and the upkeep last.

## Inbound Dispositions

| Entry                              | Outcome   | Where, or why                                                                |
| ---------------------------------- | --------- | ---------------------------------------------------------------------------- |
| `8cc62527`, `d6c1b71a`, `d84f8243` | Folded    | § Several sessions can write at once                                         |
| `3437098d`, `61a66690`             | Folded    | § Several sessions can write at once                                         |
| `1ff5b3d5`, `f8b3aee9`, `c8e97e8d` | Folded    | Moved to `errand-queue-lists`                                                |
| `c881fe56`, `306cc5bd`             | Folded    | § Nothing sits unseen                                                        |
| `5c79d296`                         | Folded    | § Each place says what has been decided; § Choosing is its own step          |
| `1caad1a2`, `7470b807`             | Folded    | § Test: three people                                                         |
| `7946d070`                         | Folded    | Across the Direction; its old inbox names are gone from shipped guidance     |
| `9a76189f`                         | Errand    | Started: `arc route` cuts wrapped fields                                     |
| `cbc3794c`                         | Dismissed | Entries are stamped with the local calendar date (`localCalendarDate`)       |
| `08b732bb`                         | Dismissed | A close settles its capture before cleanup; the rest is `6948e252`           |
| `5f716d38`                         | Dismissed | A drain opens no pull request, so review needs no proof it was a drain       |
| `2132212c`                         | Dismissed | A move is one atomic batch (`prepareEntryMove`)                              |
| `fd0b2f6e`                         | Dismissed | Tombstones are gone; the rest is `f8b3aee9`                                  |
| `69bd952c`                         | Dismissed | Inbox edits are saved to the store, which merges them and keeps history      |
| `af4869c6`, `8452d556`             | Dismissed | `route-discovered-work` shipped with both, and the text they correct is gone |
| `dbb04a6f`                         | Dismissed | The promotion ban is lifted                                                  |
| `06f30711`                         | Dismissed | That unit is folded into this one                                            |

Four more moved to the project inbox as Errands: `ed9be05e`, `706437a4`, `6948e252` and `1fe44ee2`.

`inbox-publication-concurrency`'s draft (`060195f5`) also asked whether two older paths still matter. Matching an
entry by title (`legacyOriginCandidates`) serves only Errands opened under partial protection before the storage
cutover, since later ones record the entry's ID and version. Triage keeps that match, as `drain-inbox.md` § 2 has it,
and this design does not change it. Removal by ID where state is kept in checkout files belongs to the in-repo store.
Both go with `cutover-in-repo-removal`; an entry on its list names the first, which its scope does not mention.

---

[linear-triage]: https://linear.app/docs/triage
[vscode-triage]: https://github.com/microsoft/vscode/wiki/Automated-Issue-Triaging
[shape-up]: https://basecamp.com/shapeup/2.1-chapter-07
[gtd-review]: https://gettingthingsdone.com/wp-content/uploads/2014/10/Weekly_review.pdf
[eclipse-bugs]: https://users.ece.utexas.edu/~perry/work/papers/1402-RS-wcre.pdf
[zulip-claims]: https://github.com/zulip/zulip/blob/main/CONTRIBUTING.md
