# Draft: Shared-Inbox Model — How Small Work Is Captured, Triaged, Chosen and Finished

- **Origin:** [internal] — surfaced at the 2026-06-01 housekeep drain as a sweep for rotting project-inbox entries;
  reframed on 2026-07-02 as the two-inbox model; re-opened and widened on 2026-12-22 (§ What This Replaces), when it
  also took in `inbox-publication-concurrency`.
- **Purpose:** Give small work one path from capture to done, in which every entry's place says what has been decided
  about it, a person can choose what runs next from a short view, and nothing worth keeping sits unseen, for one person
  or a team.

---

## Planning Continuity

- **Readiness:** rough. The direction below was agreed on 2026-12-22 as the route to explore; its decisions are leanings
  until each is settled in § Open Decisions.
- **Depth and Class:** `high`; `Heavy`. The model is composed from shipped parts (entry moves, the Errand queue, the
  routing method), so it does not reach `Novel`.
- **Boundary:** stays one design unit for now. Capture, triage, choosing and the queue are one model: each place's
  meaning depends on the others. Re-read once the open decisions settle (§ Boundary).
- **Resolved:** the labels, their values and where they are stored (§ Labels); the pool's move, done on 2026-12-22;
  taking in `inbox-publication-concurrency` (§ Several sessions can write at once); an entry's two dates and its review
  (§ Nothing sits unseen); which triage outcomes stop (§ Triage asks for decisions, not confirmations); named lists in
  the queue; how a stalled Errand changes hands.
- **Next:** the size estimate and the boundary re-read, then a readiness check.

## Problem / Motivation

The July draft diagnosed a missing consumer: the project inbox rotted because nothing read it. Measured from the store's
history between 2026-11-30 and 2026-12-22, one person's inbox shows something else.

- **Intake runs ahead of a high execution rate.** About 430 entries arrived and about 370 left: 147 as started Errands,
  125 removed (dismissed, folded or minted) and 85 routed elsewhere. About 24 arrive per working day.
- **The personal inbox is the project's backlog.** It holds 214 entries in about 320 KB; 200 are held, most with the
  rationale "a homeless atomic waiting for a queue". The project inbox is empty, under a promotion ban.
- **Holding is where entries stop.** Of 310 entries held at any time in that window, 66 were started, 44 were removed or
  routed, and 200 are still there. Half of the new entries that became Errands started within 2.8 days of capture.
- **A person cannot choose from it.** No held entry carries a size, value, area or kind field, so there is nothing to
  group or filter by, and reading the list means reading every entry.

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
  resets `Created`, drops `Shapes`, and cannot set labels. `entryForDestination` removes only the first line of a wrapped
  `Routed from`, leaving the rest as stray text. Each move also reads every routing receipt ever written
  (`readRoutingReceipts`), so its cost grows with history.
- **Two sessions can undo each other's decisions.** § Several sessions can write at once has the evidence.
- **The vocabulary overlaps.** The workflow says retain, defer, queued and execute-now; the prompts from
  `buildErrandNextResult` still say "execute-bound".

## Direction

### Each place says what has been decided

| Place          | Meaning                              | Leaves by                                            |
| -------------- | ------------------------------------ | ---------------------------------------------------- |
| Personal inbox | Not decided yet                      | Triage: routed, sent to the project inbox, declined  |
| Project inbox  | Worth doing; ready, or waiting on X  | Starting an Errand, joining a design unit, declining |
| Errand queue   | Chosen to run next, by one person    | Starting the Errand                                  |
| Errand         | Started; the only claim on the entry | Closing or abandoning                                |

- **Capture stays personal-first.** The old reason, conflicts in a tracked file, is gone. The reason to keep it is
  ownership: each person triages what their own sessions file, so a team needs no rotation for raw intake. A session
  that has already made the triage decision with its person may place the entry in the project inbox directly.
- **Triage empties the personal inbox.** Because the queue can point at a project entry, nothing has to stay personal
  once decided. An entry its person cannot decide yet stays undecided and comes up at the next triage; it needs no flag.
- **"Hold" is retired.** What it covered splits into the project inbox (not now), a named wait (waiting on an event or a
  decision), and the queue (soon).
- **A wait names what it waits for,** in a form ARC can check where one exists: a work item, an entry, or a date. When
  it ends, the entry becomes ready and says so. An entry with no nameable wait is ready. Periodic review covers the
  rest; no entry needs an invented date.
- **Starting is the only claim**, as `spec-storage-contract.md` D11 settles. The queue stays personal and
  claims nothing.

### Choosing is its own step

- **One plain sentence, then labels.** Each project entry opens with a sentence saying what goes wrong and for whom,
  written at triage, and carries an area and a kind (§ Labels). Titles name the code and rarely say why a person
  should care. Entries already in the pool get their sentence at their next review. An entry's length has no limit,
  since the detail helps whoever does the work, but analysis that shapes a design unit belongs in that unit's draft.
- **The `[ ]` marker stays.** Nothing ticks it. It says "pending work item" at a glance, whichever window a person has
  come back to, and the view shows it too.
- **A view, not a file.** The CLI shows the pool by area and kind with counts and ages, and each entry by its title and
  sentence. The projected Markdown file stays the editable source.
- **A short list.** On request, an agent proposes five to ten candidates, each with its reason, including clusters one
  Errand could clear. The person picks, and the picks join the queue.

### Running what was chosen

- **Named lists in the queue, settled.** A queue member may carry a list name the person chooses, such as `judgment`
  or `routine`; without one the queue works as it does today. `arc errand next` takes a list name and offers the first
  member of that list that can start, skipping one already started, as `selectQueueExecutionOffer` does, or still
  waiting on something named. This serves both sorting by kind of work and running several sessions at once. A label
  on the entry would serve only the first, since two sessions can do the same kind of work. ARC records the name and
  never chooses a model. Today `QueueReferenceSchema` holds only an inbox and an ID, so each session's order lives in
  files outside ARC.
- **One Errand, several entries.** `arc errand link` refuses a second capture today (`inbox-link-conflict`), so
  entries folded into one Errand stay in the inbox after it lands. Linking takes further entries: closing the Errand
  removes them all, and abandoning it returns them all.
- **A blocked queue says so.** When no queued entry can start, `arc errand next` reports `empty`. It names each
  blocked entry with its reason instead, and names those it passed over when a later one can start.

### Two machines can start one entry

The store's check for concurrent writes sees one machine, so two machines that start the same entry before either syncs
both succeed. Nothing is lost, but the work is duplicated. Status therefore reports two open Errands started from one entry,
as it reports name clashes today (`renderLifecycleClashWarnings`), and the later start yields unless the two people agree
otherwise, as the storage contract intended.

### A stalled Errand can change hands

Settled. Starting is the only claim, so a person who starts an Errand and goes away holds its entry. `arc handover` serves
design units only, and an Errand can neither be handed over nor opened to takers. `spec-storage-contract.md` left who may
take one, and when, to this design.

- An Errand's owner can hand it over, on the terms design units have.
- After 14 days without activity, matching `pause.review_after_days`, a teammate may take the Errand or send its entry
  back to the project inbox. The period is a setting. This is the one exception to the rule that only an owner writes
  their Errand.
- ARC tells the previous owner at their next session.
- Work never pushed cannot be recovered by anyone else, and ARC says so before the takeover.
- Activity is the later of the branch's last commit and the Errand record's last change.

### Labels

Settled 2026-12-22, from reading all 214 titles in the measured inbox: both labels are stored on the entry and set at
triage, so a personal capture needs neither.

**Kind** is ARC's own fixed list, because each kind changes what happens next:

| Kind     | Meaning                                              | What it changes                              |
| -------- | ---------------------------------------------------- | -------------------------------------------- |
| Fix      | Something behaves wrongly                            | Ready to run                                 |
| Improve  | It works, but could be faster, clearer or simpler    | Ready to run                                 |
| Find out | The result is an answer                              | Ready to run; its size is unknown            |
| Decide   | Needs a decision before anyone can build it          | Asked at triage, or waits on a named person  |

**Area** is the project's own list. This repository starts with tests and CI, review, storage and sync, Errands and
inbox, design-unit lifecycle, session start and status, checks and hooks, guidance and skills, and setup and config. The
ninth came from the pool pass: nine entries about installing, updating and configuration fitted none of the other eight.

**Changing the areas must never break an entry.** Settled:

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
- An Errand's description keeps both labels. `prepareErrandAdoption` moves the entry into it and an abandon moves it
  back, and `entryForDestination` drops any managed field the destination does not admit, so both ends must admit them.

### Nothing sits unseen

**Two dates, settled.** `Created` is when an entry was captured, and nothing changes it. `Reviewed` is the last time
someone decided about it, by moving it or by choosing to keep it. Every check for an entry that has sat too long reads
`Reviewed`, `inbound.retriage_after_days` included.

**Review by age, settled.** Nothing in ARC runs by itself, so the review is a second step of housekeeping
(`drain-inbox.md`), after new captures are triaged:

- The agent takes a limited batch of the project entries longest without a decision, about ten a run, and checks each
  against the code.
- After 30 days without a decision, an entry is due. The person sees only proposed declines, questions and unclear ones;
  the agent marks the rest reviewed and reports how many.
- After 90 days since capture, an entry goes to the person even if the agent would keep it, so agents cannot renew one
  forever unseen.
- On a team, whoever runs housekeeping takes the next batch, and `Reviewed` keeps two people from repeating one.

Session start already offers housekeeping when the personal inbox has something to triage, and that offer is the
trigger. Session start does not read the project inbox, because that would add work that grows with entries. The
weakness is that a project whose people stop housekeeping reviews nothing; the pool's view therefore shows what is due
as well.

- **Declining is normal.** Declining takes a reason, and the entry stays findable by its ID (§ Test: three people). A
  removal records no reason today.
- **Size warns at the write.** A write that leaves a list near the 1 MiB cap (`PROJECTED_RECORD_MAX_BYTES`) says so.
  Today the first sign is a refused write.

### Triage asks for decisions, not confirmations

Each move is now one small store write that a later move can reverse; the all-or-nothing confirmation dates from drains
that ran on a branch. `drain-inbox.md` § 3 is a `workflow-interlock`, an always-stop, so changing it is an Owner
decision, recorded here: the stop over the whole plan is replaced by stops on named outcomes. The spec states them in the
terms `autonomy-levels` uses.

- **Goes ahead, then reported:** a move to the project inbox, or to a design unit already being planned or built that
  clearly owns the entry and whose scope is still open.
- **Stops for the person:** a decline, a new design unit, a decision, an unclear home, and any move to a design unit
  nobody has started.
- **On request:** every move is shown before it happens.

**Why an unstarted unit always stops.** An urgent entry can vanish into a unit with no urgency of its own, and this has
happened. Measured on 2026-12-22, 104 unstarted units hold 668 routed entries, against 136 in the project inbox. 546 of
them arrived over 30 days ago. Three gaps let it happen:

- `projectHorizonAdvisory` warns about the unit's wait and never asks how long the entry can wait.
- It says nothing for a planned unit at P1 or P2 unless that unit is paused or parked. About 420 of the 668 sit on
  planned P1 and P2 units.
- `runInboundBackPressure` looks only at the design unit in hand, and a drain offers re-triage only for a unit it routes
  into, so nothing asks about the rest.

A read-only pass over all 668 confirmed the loss is real but small. Four entries had a part that could not wait and fitted
an Errand, and one needed its unit scheduled sooner. The most serious others were already known.

The stop therefore shows, for each entry, what waiting costs and what the unit is waiting for. An entry that cannot wait
is split: the part that hurts now becomes an Errand, and only the design question goes to the unit.

### Several sessions can write at once

Drains, captures and Errand starts overlap whenever one person runs several sessions, and always on a team. Today the
only protection is a habit outside ARC: no Errand opens or closes while a drain runs.

**The problem.** `setErrandQueue`, `removeInboxEntry` and `prepareEntryMove` each check that a list is current, then
write a moment later. If another session wrote in between, the store does not refuse. It merges the older write
(`mergeCapturedStaleWrite`), which suits two independent edits and not a decision made from an old list. A throwaway test
against the store's in-memory model showed both sides:

| Another session, between the check and the write | Today                                       | With the list observed |
| ------------------------------------------------ | ------------------------------------------- | ---------------------- |
| Reorders the queue and adds a member             | Succeeds, dropping a member the other kept  | Refused, queue intact  |
| Moves the same entry somewhere else              | Succeeds; the entry now has two homes       | Refused, one home      |
| Captures something unrelated                     | Succeeds, correctly                         | Refused, needlessly    |

**The store already has the check.** A batch can carry `observations`, a record's version and its conflicts, and
`checkRecordObservations` compares them inside the write and refuses the whole batch on a mismatch. A batch may observe
a record it also writes, as `arc rename` does. The inbox verbs never use it, so this needs no new store mechanism.

**Rules, settled.**

- **Replacing the whole queue refuses** if the queue changed since the caller's listing, and the caller rebuilds from a
  fresh one. This reverses a storage-contract decision, that a whole-queue set merges with other writers, and the test
  that two independent reorders both apply changes with it. A queue is one person's chosen order, so a merge of two
  orders is an order nobody chose, and rebuilding costs one read.
- **Moving, removing or starting one entry tries again** when the list changed but the entry did not, up to three
  attempts, as `mutatePersonalRecord` does. It refuses, saying where the entry went, once the entry has changed, moved or
  been started. The third row above is why: about 24 captures arrive a day, and none should stop a drain.
- **A conflict is settled only by someone who saw it.** The queue listing's version covers its conflict records too, so
  a conflict recorded after the listing is not settled unseen.
- **These refusals have no override.** Forcing an old list over a newer one is the lost write itself, and rebuilding
  costs one read.
- **A removal racing an edit keeps today's rule:** the edit survives and the entry stays, as the storage contract chose.

**Partial protection.** Where Errands work directly on the base branch, a started entry stays in the inbox and the claim
is a marker in a checkout, which the store cannot observe. Each side therefore writes first, then checks the other:

- A start writes its marker, then reads the entry again and backs out if it has gone.
- A move or removal lands, then reads the markers and names any running Errand it crossed.

Whichever finishes second sees the other, so a crossing is always reported.

**Tests to carry over.** The queue's race tests run under the production `Queue` grammar, which the shared fixture
does not use today. The cases: a competing repair landing after the set's check; a conflict recorded after a listing;
a start planned before a competing start of the same entry, with that Errand still open, already closed, and with the
entry back in the inbox; and a partial start whose entry moves between its two reads.

**Moves come in sets.** `arc route` should take several entries with their labels in one request and write them as one
batch, so that a drain is one write with one check.

### The CLI joins, the agent judges

One read should return the triage plan's facts: undecided entries, queue membership, entries a running partial Errand
holds, survivors, and each one's allowed next actions. This is `strategy-procedure-evolution.md` Principle 1. Terms are
defined once (Principle 7), and each rule sits at the operation that fires it (`strategy-knowledge-evolution.md`
Principles 1 and 3).

## Open Decisions

1. **Labels.** Settled in § Labels, its rules for changing the areas included. `ENTRY_CONFIGS` admits only `Created`
as a managed field in the project inbox today, but other descriptors survive a move, so labels can be written before
the grammar manages them. 2. **Moving the existing pool.** Done on 2026-12-22: 136 entries moved with labels, five
merged, five removed. 49 entries already queued for a session stayed in the personal inbox and move once their Errands
close. Named lists in the queue let ARC recognize such entries itself. 3. **What "project inbox in use" still needs
early.** The ban is lifted and the inbox holds the pool. One design unit has one pull request, so anything needed
before this one lands is an Errand. Candidates: removing a project entry by command, and the wrapped-field defect in
`arc route`. 4. **Pool limit.** Settled: none. Review by age (§ Nothing sits unseen) carries the load, and a cap
returns only if entries still arrive faster than they leave. The periods and batch size are settings, to adjust from
use. 5. **Triage stops.** Settled in § Triage asks for decisions, not confirmations. 6. **The next-Errand filter.**
Settled as named lists in § Choosing is its own step (`1ff5b3d5`). 7. **Stalled Errands.** Settled in § A stalled
Errand can change hands. 8. **What an entry's date means.** Settled in § Nothing sits unseen. `entryForDestination`
resets `Created` on a move and the drain restamps it on a hold; both stop. The moved entries keep their old date on a
line of their own until then. 9. **Concurrent writes.** Settled in § Several sessions can write at once. 10. **Capture
volume.** Settled: housekeeping reports how many entries arrived and left since the last run. The bar for capture
stays where it is, since no good published evidence was found on limiting agent-filed work.

## Test: three people

Every settled decision is walked through this before the draft is ready, since one person's use hides who decides:

- Ana's agents file eight captures while she works; Ben's file ten; two describe the same defect.
- Ana triages hers: one joins Ben's live design unit, one is declined, six go to the project inbox.
- Ben and Chao each ask for a short list the same morning and both pick one entry.
- Chao starts an Errand and goes on leave.
- A month later, 40 entries have had no reader. Who is asked, and what are they shown?
- The same project later adopts an external tracker for unassigned work.

**First walk, 2026-12-22.** Four steps hold and four parts break:

| Step                             | Result                                                                                       |
| -------------------------------- | -------------------------------------------------------------------------------------------- |
| Two captures of one defect       | Breaks. Nothing at triage looks for a duplicate, and nobody sees another's personal inbox    |
| Ana's entry joins Ben's unit     | Holds. It waits in Ben's inbound list, shown at his next planning session, for him to accept |
| Ana declines one                 | Breaks. `removeInboxEntry` keeps no reason, so nobody can learn why it went                  |
| Ben and Chao pick the same entry | Holds. The first start claims it, and the other's next offer skips it                        |
| Chao goes on leave               | Holds for the started Errand. Breaks for captures Chao never triaged                         |
| 40 entries with no reader        | Breaks. Whoever runs housekeeping most does everyone's reviews and decides on their entries  |
| An external tracker              | Holds, if every rule names the project inbox by its role: work worth doing, not yet started  |

Settled answers:

- **Duplicates:** before an entry moves to the project inbox, triage compares it with the entries and open Errands in the
  same area. Two people who triage before either syncs can still each send one; the review and the short list catch
  those later.
- **Declines:** declining takes a reason. ARC keeps it with the entry's title, its text and who declined it, where a
  search by entry ID finds it. The same command removes an entry from the project inbox or a design unit's inbound list,
  which today takes a hand edit, under the rights `mayRemoveEntry` gives.
- **Whose review:** a batch takes the entries its reader captured first, since they know them best, then the oldest of
  anyone's. `_Routed from:_` already names the person. Anyone may decide on a project entry, as `mayRemoveEntry` allows
  today, and the person who captured it sees a decline by someone else at their next housekeeping.
- **Untriaged captures of someone who is away:** a limit. A personal inbox is its person's own, so ARC shows nobody
  else its contents. It is not private: anyone who can read the store's remote can read it. The loss is that those
  captures wait for the person, and someone leaving a project for good has to run housekeeping first.

## What This Replaces

The 2026-07-02 draft's decisions, and why each is kept or reopened:

| July decision                                         | Now           | Reason                                                             |
| ----------------------------------------------------- | ------------- | ------------------------------------------------------------------ |
| Project inbox is durable until claimed                | Kept          | Release plan (2026-12-21) requires it in use                       |
| Promote by default                                    | Kept          | Shipped in `drain-inbox.md` § 4; the ban's storage cause is gone   |
| Capture lands personal-first, always                  | Kept, changed | Now for triage ownership; a decided entry may skip it              |
| Solo and team follow one discipline                   | Kept, tested  | § Test: three people                                               |
| Hold as a near-term commitment, nudged after two      | Replaced      | In use it meant everything else; the flag is retired               |
| `_Hold:_` renamed to `_Queued:_`                      | Dropped       | "Queued" names the Errand queue                                    |
| Coupling and horizon rubric                           | Shipped       | `route-discovered-work`; horizon is advisory there                 |
| Base-branch serialization, event-log lift             | Dropped       | Superseded by the store's entry merge                              |
| Errand adoption from the project inbox                | Shipped       | `prepareErrandAdoption`                                            |
| Completed-entry reorder                               | Dropped       | Finished entries leave the inbox                                   |
| Discovery sweep when a unit starts                    | Reconsider    | `route-discovered-work` now covers a starting unit's own concern   |
| Aggregation: several captures as one Errand or unit   | Kept          | Becomes the short list's clusters; needs `f8b3aee9`                |

**Promotion posture:** re-enabled on 2026-12-22, ahead of this design landing. Until it lands, a working-memory rule
says how to move and label an entry by hand.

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

**In scope:** capture placement, triage, the project inbox's meaning and upkeep, choosing, the Errand queue's semantics,
the vocabulary across them, stalled-Errand takeover, and safe writes to all of these by several sessions at once.

**Won't do:**

- Choose a model for an Errand; ARC may record a sort and filter on it.
- Build a field index or a general view renderer: `query-cache` and `roadmap-tooling` own those.
- Build external tracker adapters; keep the project inbox's role a seam that `external-pm-composition` can fill.
- Provide checkouts for parallel Errand sessions: `errand-launchpads` consumes the queue semantics settled here.
- Set the general rule for unprompted offers: `nudge-offer-evaluation` owns it, and the session-start signal follows it.

## Boundary

Outcome: stays one design unit. Evidence: the places, the labels, choosing and the stops are one model, and settling any
of them alone would leave the others contradicting it. Safe concurrent writes joined on 2026-12-22 and do not change the
outcome: they are a property of the same move, removal, start and queue verbs, built from a check the store already has.
The likely seams, if the design outgrows one plan, are the model
with its vocabulary, the pool's labels and views, and queue and claim behavior.

## Inbound Dispositions

| Entry                              | Outcome   | Where, or why                                                                |
| ---------------------------------- | --------- | ---------------------------------------------------------------------------- |
| `8cc62527`, `d6c1b71a`, `d84f8243` | Folded    | § Several sessions can write at once                                         |
| `3437098d`, `61a66690`             | Folded    | § Several sessions can write at once                                         |
| `1ff5b3d5`, `f8b3aee9`, `c8e97e8d` | Folded    | § Choosing is its own step                                                   |
| `c881fe56`, `306cc5bd`             | Folded    | § Nothing sits unseen                                                        |
| `5c79d296`                         | Folded    | § Each place says what has been decided; § Choosing is its own step          |
| `1caad1a2`, `7470b807`             | Folded    | § Test: three people                                                         |
| `7946d070`                         | Folded    | Across the Direction; its old inbox names are gone from shipped guidance     |
| `9a76189f`                         | Errand    | In the project inbox: `arc route` cuts wrapped fields                        |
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

`inbox-publication-concurrency`'s draft (`060195f5`) also asked whether removal by title for Errands opened before
entry IDs (`legacyOriginCandidates`), and removal by ID where state is kept in checkout files, still matter: check
whether both end with `cutover-in-repo-removal`.

---

[linear-triage]: https://linear.app/docs/triage
[vscode-triage]: https://github.com/microsoft/vscode/wiki/Automated-Issue-Triaging
[shape-up]: https://basecamp.com/shapeup/2.1-chapter-07
[gtd-review]: https://gettingthingsdone.com/wp-content/uploads/2014/10/Weekly_review.pdf
[eclipse-bugs]: https://users.ece.utexas.edu/~perry/work/papers/1402-RS-wcre.pdf
[zulip-claims]: https://github.com/zulip/zulip/blob/main/CONTRIBUTING.md
