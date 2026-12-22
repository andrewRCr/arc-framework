# Draft: Shared-Inbox Model — How Small Work Is Captured, Triaged, Chosen and Finished

- **Origin:** [internal] — surfaced at the 2026-06-01 housekeep drain as a sweep for rotting project-inbox entries;
  reframed on 2026-07-02 as the two-inbox model; re-opened and widened on 2026-12-22 (§ What This Replaces).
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
- **Resolved:** the labels, their values and where they are stored (2026-12-22, § Labels).
- **Next:** how the existing pool moves (Open Decision 2), then what an entry's date means (Open Decision 8).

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

- **Labels, not essays.** Each project entry carries an area and a kind, set at triage (§ Labels). Size adds little when
  every entry is a one-session task, and value reads better as one plain sentence in the entry than as a score.
- **A view, not a file.** The CLI shows the pool by area and kind with counts and ages. The projected Markdown file
  stays the editable source.
- **A short list.** On request, an agent proposes five to ten candidates, each with its reason, including clusters one
  Errand could clear. The person picks, and the picks join the queue.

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
inbox, design-unit lifecycle, session start and status, checks and hooks, and guidance and skills. The pool pass proposes
a ninth, setup and config: nine entries about installing, updating and configuration fitted none of the eight.

**Changing the areas must never break an entry.** Proposed rules:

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

- **Review by age.** An entry nobody has picked or reviewed within a set period comes back for a keep-or-decline
  decision. Age prompts the decision and never closes an entry by itself.
- **Declining is normal.** A declined entry leaves with its reason; the store's history keeps it findable.
- **Signals before trouble.** Session start reports the project inbox's count, entries due for review, and size as it
  nears the 1 MiB cap (`PROJECTED_RECORD_MAX_BYTES`), which today refuses the write with no earlier warning.

### Triage asks for decisions, not confirmations

Each move is now one small store write that a later move can reverse; the all-or-nothing confirmation dates from drains
that ran on a branch. The leaning is that routine moves happen and are reported, while new design units, declines
and unclear Errand-or-design-unit calls stop for the person. `drain-inbox.md` § 3 is a `workflow-interlock`, an
always-stop, so changing it is an Owner decision this draft must record explicitly, in the terms `autonomy-levels` uses.

### The CLI joins, the agent judges

One read should return the triage plan's facts: undecided entries, queue membership, entries a running partial Errand
holds, survivors, and each one's allowed next actions. This is `strategy-procedure-evolution.md` Principle 1. Terms are
defined once (Principle 7), and each rule sits at the operation that fires it (`strategy-knowledge-evolution.md`
Principles 1 and 3).

## Open Decisions

1. **Labels.** Settled in § Labels, its rules for changing the areas still to confirm. `ENTRY_CONFIGS` admits only
   `Created` as a managed field in the project inbox today, but other descriptors survive a move, so labels can be
   written before the grammar manages them.
2. **Moving the existing pool.** When the held entries move, and who sees what. Leaning: one pass that moves, labels and
   declines together, since reading 200 entries twice is the main cost; the labels being settled, it can run before the
   rest of this design is. It needs the ban lifted, and no Errand opening or closing while it runs. Entries already queued
   for a session move when their Errands close.
3. **How "project inbox in use" lands early.** One design unit has one pull request, so an early slice cannot ship from
   inside this one. Leaning: it needs only the lifted ban, the pass in Open Decision 2, and one or two Errands (project
   removal by command; a session-start line).
4. **Review period and pool limit.** How long before an entry comes back; whether the pool has a cap that makes entries
   compete. Leaning: a period, and no cap until intake and exits have been watched under the new model.
5. **Triage stops.** Which outcomes stop for the person (§ Triage asks for decisions, not confirmations).
6. **The next-Errand filter.** Letting a session ask for the next Errand of its sort (`1ff5b3d5`): design-nuanced or
   mechanical is a different question from an entry's kind, and must not share its name. The same decision covers one
   person running several sessions at once, whose choices today live in files outside ARC.
7. **Stalled Errands.** What shows an Errand's last activity, and whether a teammate may return or take over a stalled
   one after notice. `spec-storage-contract.md` leaves this to this design.
8. **What an entry's date means.** `entryForDestination` resets `Created` on a move, and the drain restamps it on a
   hold, so it measures neither capture nor review. Review by age needs a date that means one thing.
9. **`inbox-publication-concurrency`.** Two sessions writing the inboxes or the queue at once can lose or half-apply a
   write, so no Errand may open or close while a drain runs. Leaning: take it in, because it changes the same code
   (`queue.ts`, `removal.ts`, `mover.ts`) and a project inbox used by several sessions depends on it. If the whole then
   outgrows one unit, split by what a user gets: first a project inbox that several sessions can safely use, then review,
   stalled Errands and choosing.
10. **Capture volume.** Whether to raise the bar for capture. No good published evidence was found on limiting
    agent-filed work, so the first step is to report intake against exits.

## Test: three people

Every settled decision is walked through this before the draft is ready, since one person's use hides who decides:

- Ana's agents file eight captures while she works; Ben's file ten; two describe the same defect.
- Ana triages hers: one joins Ben's live design unit, one is declined, six go to the project inbox.
- Ben and Chao each ask for a short list the same morning and both pick one entry.
- Chao starts an Errand and goes on leave.
- A month later, 40 entries have had no reader. Who is asked, and what are they shown?
- The same project later adopts an external tracker for unassigned work.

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

**Promotion posture:** not re-enabled. The ban on routing into the project inbox stands until the Owner lifts it, on
Open Decisions 2 and 3.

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
the vocabulary across them, and stalled-Errand takeover.

**Won't do:**

- Choose a model for an Errand; ARC may record a sort and filter on it.
- Build a field index or a general view renderer: `query-cache` and `roadmap-tooling` own those.
- Build external tracker adapters; keep the project inbox's role a seam that `external-pm-composition` can fill.
- Provide checkouts for parallel Errand sessions: `errand-launchpads` consumes the queue semantics settled here.
- Set the general rule for unprompted offers: `nudge-offer-evaluation` owns it, and the session-start signal follows it.

## Boundary

Outcome: stays one design unit. Evidence: the places, the labels, choosing and the stops are one model, and settling any
of them alone would leave the others contradicting it. The likely seams, if the design outgrows one plan, are the model
with its vocabulary, the pool's labels and views, and queue and claim behavior.

## Inbound, First Read

Not dispositions; those come at the pass that makes this draft ready.

- **Likely resolved or overtaken, to verify:** `cbc3794c`, `5f716d38`, `2132212c`, `fd0b2f6e`, `69bd952c`, `af4869c6`,
  `8452d556`.
- **Shape this design:** `dbb04a6f`, `7946d070`, `5c79d296`, `306cc5bd`, `1caad1a2`, `1ff5b3d5`, `c881fe56`, `06f30711`,
  `7470b807`.
- **May be Errands instead:** `08b732bb`, `706437a4`, `ed9be05e`, `9a76189f`, `6948e252`, `1fe44ee2`, `c8e97e8d`,
  `f8b3aee9`. The last is needed for clearing a cluster with one Errand.

---

[linear-triage]: https://linear.app/docs/triage
[vscode-triage]: https://github.com/microsoft/vscode/wiki/Automated-Issue-Triaging
[shape-up]: https://basecamp.com/shapeup/2.1-chapter-07
[gtd-review]: https://gettingthingsdone.com/wp-content/uploads/2014/10/Weekly_review.pdf
[eclipse-bugs]: https://users.ece.utexas.edu/~perry/work/papers/1402-RS-wcre.pdf
[zulip-claims]: https://github.com/zulip/zulip/blob/main/CONTRIBUTING.md
