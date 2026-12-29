# Draft: Goal-Aware Direction

- **Cohort:** [none]
- **Origin:** [internal] — a capture from 2026-06, groomed 2026-07-02 and 2026-10-11, and rewritten 2026-12-28 after the
  storage cutover and a hand-kept trial of the earlier shape.
- **Purpose:** Give ARC a place for direction: a project's chosen order of what it wants, each entry with the reason for
  its place, in a document ARC shows at `arc status --project` and at session start beside where each entry's work
  stands; and the same shape for one person's own order. ARC suggests no next work from it: that is
  `next-work-recommender`'s.
- **State:** Draft. Readiness: **formalization-ready** by the author's read. Its review ended as accepted and not as
  converged (§ Continuity).

---

## Continuity

- **Readiness:** formalization-ready by the author's read. The direction is settled with the Owner, this unit's inbound
  entries are settled (§ Inbound dispositions), and the recommender has left for `next-work-recommender`. Two reviews
  have read this draft. The first ended with a return to shaping on when ARC changes a document by itself. The second,
  with one check of its answers, ended as accepted and not as converged: no independent look has read the last answers,
  and one major finding stands as a stated limit (§ Where the documents are stored, a checkout that goes back to an
  older build).
- **Scope in work:** the goals half of what this unit was created for, which is the two documents and the places ARC
  shows them. The recommender is `next-work-recommender`'s (§ Scope boundary).
- **Resolved:**
    - two documents in one shape, `DIRECTION.PROJECT` and `DIRECTION.USER`, the project one built and shown first (§
      What a person writes);
    - an entry is an ordered piece of work with the reason for its place, and its `Work` names design units, kept as
      typed (§ What `Work` means);
    - outcomes are headings with their work in order beneath, and a last list holds what serves no outcome yet;
    - ARC changes a document by itself in three cases and no others, no act waits on a document, and in doubt ARC
      changes nothing and flags it (§ When ARC changes a document by itself);
    - a delivered entry is removed by ARC when the last unit it names ships, a dropped one by a person, and the document
      keeps no log (§ How an entry leaves);
    - before the first entry nothing changes but one line (§ What ARC shows);
    - anyone who can push ARC's state can change the order (§ Who may change it);
    - three guards against drift, the last a housekeeping step with one confirmation of the whole order after 30 days (§
      Keeping it true);
    - ARC prints Now, Next and Later on entries, worked out by outcome, and nobody types them; an entry gets no
      not-before date for now (§ Distance);
    - the purpose above, and every row of § Scope boundary;
    - order and reasons live here, waits and exclusions in `work-item-relations` (§ Boundary with
      `work-item-relations`);
    - `Priority` stays as it is, and an entry names whole units;
    - each document is stored on a ref of its own, which a build without this unit does not read (§ Where the documents
      are stored);
    - what the store's reads of a record's history cost for these two records is accepted as a stated exception to the
      cost rule (§ What ARC shows, Cost).
- **Open:** nothing that would change a decision here. What the spec settles is under § For the spec, and its review
  reads the storage and cost claims again, with the reports of this draft's four looks.
- **Next:** `create-spec`.

---

## Problem / Motivation

ARC records what each unit depends on and how urgent its owner called it, and from those it can say which units are
ready. It cannot say what the project is steering toward, so it cannot say why one ready unit matters more than another.
On 2026-12-28 `arc status --project` listed 8 units in flight, 81 ready, 19 blocked and 6 paused. `Priority` and
`Depends On` do not choose among 81.

The choice exists, outside ARC. This project keeps its order of work, and the reason for each place, in a hand-kept file
that sessions read and edit at every decision. In one week three questions were answered from it by hand: what should
start beside what is in motion, whether anything could be moving that is not, and where the project stands on concerns
that had dropped out of view. The third is this unit's. The first two are mostly the recommender's, and they need the
order in a form it can read.

That file also tested this draft's earlier shape, which was outcomes ("targets") in typed Now, Next and Later bands.
What the trial showed, and what each finding argues for:

- **It grew from 42 KB to 176 KB in eleven weeks,** mostly dated history and reasons under each target. An entry needs a
  point at which it leaves, and the document must keep no log.
- **It drifted.** State was typed in by hand, so it listed shipped units as active. Nothing ARC knows should be typed.
- **Daily use moved to a one-screen list** of what runs, what opens next and what comes after the deadline, in order,
  each with its reason. Order with a reason is what gets read, and that grouping is Now, Next and Later worked out from
  state.
- **The typed bands said little.** Seven of the trial's ten targets sat in Next, so the band did not say which came
  first.

A mock that put the whole current plan into the shape below came to 4 headings and 33 entries in 223 lines, 6.8 KB.

## Success signal

- **This repository's order of work and its reasons are kept in `DIRECTION.PROJECT`,** and the hand-kept order list is
  no longer edited.
- **One command answers where the project stands on each thing it wants:** `arc status --project` prints every outcome
  with its work, each entry's state and its label.
- **A unit that lands takes its entry out of the project document** with nobody acting.
- **Session start in a unit's checkout names the entry that unit serves,** or says that none does.

## What a person writes

One document for the project, `DIRECTION.PROJECT`, and one for each person who wants one, `DIRECTION.USER`, in the same
shape.

- **An entry is a piece of work the project wants.** It has a title, the reason for its place (`Why here`), and
  optionally the design units that deliver it (`Work`, § What `Work` means).
- **The order of the document is the order of the project.** Nothing else ranks entries. There are no bands, and no rank
  a person types.
- **An outcome is a heading** with its own reason, an optional date (`By`) and an optional test (`Done when`). It names
  no units: the work toward it is the entries listed beneath it, in order. A person who means one unit by an outcome
  writes one entry beneath it.
- **A last list holds work that serves no outcome yet.** It is a place to put things, and ARC does not present it as
  something the project wants. A goal that comes later is written as an outcome, not left in this list.
- **An entry never states** a unit's state, what it waits on, or what may not run beside it. ARC reads the first two
  from the records each time it shows the entry (§ Keeping it true). The third is `work-item-relations`'s.
- **A reason is a sentence or two about now.** When it changes, the new one replaces it.

The grammar below is a placeholder for the spec to settle:

```markdown
## Ready for outside eyes by the end of February

- _Why here:_ The working deadline: it orders everything until then.
- _By:_ `2027-02-28`
- _Done when:_ the repository, its docs and the roadmap page are presentable, and CI on `main` is green

### A shared project inbox, in use

- _Work:_ `shared-inbox-model`
- _Why here:_ A must-have. Captures worth doing sit where everyone can see them.
```

Both documents are stored records with projected files (§ Where the documents are stored). They are edited as the
project inbox is: in the file and saved, or by command.

The mock showed what this entry gives up against the current plan:

- **A part of a unit.** An entry that means part of a unit names the part in its title, and ARC shows the whole unit's
  state. Six of the plan's 33 entries are such.
- **Work built as Errands** has no unit to name, so ARC shows nothing beside it.
- **Ties.** The plan's order is partly a tie. The document makes every tie a choice.
- **Ready, but not yet.** With typed bands gone, and no field for a planned start, nothing a person types says that work
  inside an outcome should wait. It goes in the reason as words (§ Distance).

## What `Work` means

`Work` lists the design units that deliver an entry, by name. Eight of the mock's 33 entries name more than one.

- **A name is a design unit's.** A cohort cannot be named, and neither can an Errand: an outcome heading is what groups
  work here (§ Scope boundary). A typed cohort name is flagged like any name that fits no unit, and the flag's command
  says it is a cohort and lists its open units.
- **A name is what a person typed.** ARC keeps no UID behind it, because the file is the record and a person can retype
  a name. That departs from `strategy-storage-evolution.md`, Principle 12, as `Depends On` does. ARC changes a `Work`
  line only at a rename or a split (§ When ARC changes a document by itself).
- **A name is matched by current name** against the units ARC lists. One that fits no unit, or more than one open unit,
  is flagged and never guessed at, a former name typed by hand included.
- **Each name shows its own state.** The block prints one line for each name: an open unit's state and `Priority`, or
  that the unit has shipped.
- **An entry is running when any name is.** § Distance's rule reads that. Session start's short list names units, not
  entries: a unit that is planned, not started and held by no recorded dependency (§ What ARC shows).
- **A unit has shipped when it becomes `Shipped`,** at the archive step, which is also when a `Depends On` edge to it
  closes (`strategy-work-organization.md`, § State Enum). "Lands" means that throughout this draft.
- **An entry leaves when its last name ships** (§ How an entry leaves). Until then a shipped name stays on its line, so
  the block shows how much of the entry is delivered.
- **One unit in several entries.** Session start in a unit's checkout shows the first entry in the project's order that
  names the unit, and says how many others do. Between units a unit is listed once, under its first entry.
- **A limit.** When a shipped unit's name is later given to new work while an entry still lists it, the entry reads as
  the new work, and the block shows that work's state.

**Set aside: taking each name out of `Work` as it ships.** It would rewrite a line a person typed at every landing, and
a landing in one copy with an edit to the same entry in another would become a conflict (`chooseEntries`). **Also set
aside: one name to an entry,** which would split those eight entries.

## What ARC shows

- **Before any entry exists,** nothing changes but one line in `arc status --project`, which says that no direction is
  written and how to add a first entry.
- **`arc status --project` opens with a Direction block,** above the tiers that `composeProjectReadinessViewResult`
  prints today. For each outcome it prints a count line, then its entries in order. Each entry shows its title, one line
  for each name in `Work`, and its reason. A name's line says where that work stands: not planned yet, in design,
  building with the task in hand, paused, waiting on a recorded dependency and on what, ready and not started, or
  shipped. A started unit shows its stage, and one not started shows what it waits on or that it is ready.
- **A long outcome** prints its first entries and how many more follow. An option prints all of them.
- **The block closes with what no entry names:** the units running, and how many ready units, that are in none. In the
  mock that was none running and 59 of 81 ready.
- **A session that resumes or starts a unit gets one line:** the entry that names the unit, its place, and its reason,
  or that no entry names it.
- **A session that opens with no work item as its subject gets a short list:** the first three units that are planned,
  not started and held by no recorded dependency, each once and under its first entry. This draft calls such a session
  between units. The list is shown only in the primary checkout, and such a session anywhere else gets none. The list
  has a name of its own, not "Next". With a personal document, the person's own units come first, and the three are
  counted across both documents.
- **ARC ranks nothing and suggests nothing.** Each line is the written order, filtered by recorded facts. Choosing among
  them is the recommender's (§ Scope boundary).
- **Each entry carries Now, Next or Later,** and each outcome prints how many of each it holds (§ Distance).
- **`Priority` is printed, not reconciled.** In the mock the first entry is a P3 and the fifth a P1. The block makes
  that visible and settles nothing.
- **When the document cannot be used.** While the document holds an unsettled conflict of any kind, ARC shows the order
  as it reads and says so, with the command that settles it, and no landing removes anything from it (§ When ARC changes
  a document by itself). A conflicted entry prints as conflicted: nothing is worked out for it, and session start passes
  over it. A document that cannot be read at all gets one line in the block and at session start, naming the repair.
  None of these stops anything: the rest of `arc status --project`, session entry and a landing go on.

From the mock, an entry in the block and the two session-start lines:

```text
4. Teammates see a start at once
   `errand-queue-lists` waits on `review-orchestration-right-sizing`, `shared-inbox-model` · P2
   So two people don't start the same entry. Takes the shared inbox's slot when that lands.

Direction · #9 of 33 · ARC says what the project is steering toward · So an order has a reason.
Direction · `docs-site-refresh` is in no entry of the project's order.
```

**Cost** (`DEV-RULES.PROJECT`, cost at scale):

- **What is added:** one record read to `arc status --project` and to session start, two with a personal document, and
  the same one or two records in each checkout's projection.
- **What it grows with:** the entries in the document. Delivered entries leave (§ How an entry leaves), so that count
  follows what is ahead, not what is finished.
- **What a landing does not remove:** outcomes, entries that name no unit, and work in Later that never starts. Those
  leave by a person's act. Their number follows what people write, not what finishes, and the record's size cap
  (`PROJECTED_RECORD_MAX_BYTES`, 1 MiB) is the hard bound.
- **Where state comes from, in `arc status --project`:** the listing `readLifecycleView` returns, which the command
  already reads and which holds shipped units too (`StoreDependencyResolver` reads a shipped dependency's state from
  it). The block reads nothing more for a unit's name. A name that listing lacks is flagged with no lookup, and the
  command the flag names does its lookups on request.
- **The task in hand:** one read of the task list for each unit that is building and named in the document
  (`readStoreTaskCursor`). It grows with units being built, not with finished work. When that record cannot be read, the
  block prints `building` and says the task is unknown; the meta's `Next Task` never stands in for it.
- **Session start for a unit** reads the document and nothing else. The list between units appears only in a confirmed
  primary checkout, where session start already reads the lifecycle listing (`readPausedWork` calls `readLifecycleView`,
  and `probeDormantSessionState` gets no identity elsewhere), so it adds no read. A dependency that listing lacks counts
  as unmet there, and `arc status --project` says why.
- **At a landing, a rename or a split:** one read of each document the act may change, and at most one write to each. A
  landing takes each name's state from the listing the archive step already reads (`readArchiveInventory`). None of this
  grows with finished work.
- **An exception to the cost rule, accepted.** Each document is a stored record like any entry list, and it gains a
  stored version at every change, a landing's removal included. Whatever in the store reads or carries a record's
  history does so for these two as well. This unit adds no such reading of its own to the commands the cost rule names.
  The paths known today:
    - **A save or a projection refresh from a stale copy** finds the copy's base among the versions
      (`readRefHistoryDetails` at a save, `readHistoricalBaseContent` at a refresh). The Errand `stale-save-base-search`
      bounds that search at a save to how far the copy is behind, and its record names the refresh as the same search;
      this unit does not land before it (§ Scope boundary, Dependencies). Git still lists every version, and a base the
      store cannot find costs one read of them all, with the edit kept. The project inbox's list held 318 versions after
      four weeks, and reading every one took 0.07 s.
    - **A sync of two changed copies** reads each side's versions since the copies parted, to label the two sides
      (`readSyncRecordLabel`). How far they have parted is its bound.
    - **A sync that withdraws an ended unit,** when two clones ended it differently and one was offline, walks the whole
      first-parent history of every state ref the clone holds (`describeWithdrawJournal`). Each document's ref adds one
      such walk, and nothing bounds it yet. Project inbox entry `cbbf243b` would limit the walk to the refs the
      withdrawn act touched, which leaves it only for a withdrawn act that changed the document, and this unit does not
      wait for it. This repository's clone holds 656 refs under `refs/arc` today, and the walk of the project inbox's
      ref, 324 commits, takes 5 ms.
    - **A clone's first fetch** brings the whole history of the project document's ref, once, as it does for every
      project ref (`fetchRefRemote`).
- **No one-time step.** The first entry's write creates the record, and nothing is migrated.
- **The count test.** If the added read moves a row of the test that counts store reads for these commands, the raise
  goes to the Owner at build, with both counts.

## Distance

**What shows distance is the outcomes in order, each with its date.** That holds only when later goals are outcomes too.
The first mock put 17 of the plan's 33 entries after the first deadline with no outcome. The plan names one for most of
them, a private beta. With it as the third outcome, 11 of the 17 sit under it and 6 serve none.

**ARC also prints Now, Next and Later, and nobody types them.** The labels come from the order and the records each time
the block is printed, so they cost no upkeep and cannot go stale by themselves.

- **The rule, by outcome:** an entry is Now while any of its work is running (§ What `Work` means). One that is not
  running is Next when it sits under an outcome that has running work, and Later otherwise. Each outcome prints the
  count of each.
- **On the mock's plan** that gives 8 Now, 8 Next and 17 Later, which is how the hand-kept list groups the same work.
- **Set aside, first three:** the first three entries not running are Next, wherever they sit. It keeps Next short in a
  long outcome and works in a document with no outcomes. On the mock's plan it gives 8, 3 and 22.
- **Set aside, labels on outcomes:** they say less. Two outcomes are in work at once here, so both read Now.
- **What it gets wrong:** a unit that is held by choice and that nobody paused reads Now, because its record says it is
  in design. Two entries in the mock are such. A label is as true as the records.
- **What follows:** the last list is not called "Later"; the entries session start lists between units go under a name
  of their own, not "Next"; `roadmap-tooling`, which plans the same three labels from state, dependencies and priority,
  takes this rule with the written order in priority's place.

**No not-before date for now.** Typed bands and a planned start date were the two ways to say "ready, but not yet" for
work inside an outcome, and both are gone. It stays as words in the reason. An optional not-before date on an entry is
the fix if that proves a problem. The mock has one clear case, a docs pass that starts mid-January.

**Expect to tune this from use.** The label rule, the 30 days, how much of the order the block prints and what the last
list is called are first settings, and only use will show which are right. Each is worked out where it is printed and
stored in no document, so changing one rewrites nothing a person wrote.

## How an entry leaves, and where its past goes

- **Delivered.** When the last unit an entry names ships, ARC removes the entry and records it as done. Nobody is asked.
  `shared-inbox-model` does the same for the entry a partial Errand closes (`spec-shared-inbox-model.md` § D1.7).
- **A landing never waits on the document.** If the removal cannot be made, the landing stands, nothing tries again by
  itself, and the block flags the entry as all shipped (§ Keeping it true). The flag's command, or housekeeping, then
  removes it from the document as it reads at that time.
- **An outcome is never removed that way.** When no work is left beneath it, the block asks whether it is done, and a
  person answers.
- **Removing an outcome that still has work.** By command, the work beneath it moves to the last list, in order and with
  its reasons, and the result says how many moved. In the file, what a person wrote stands: with a heading gone, its
  entries read under the heading above, and entries above the first heading serve no outcome.
- **Dropped or merged.** A person removes the entry with a kind and a one-line reason, through the removal that
  `shared-inbox-model` adds for entry lists: declined, folded into another entry, a duplicate, or done. An entry deleted
  by hand in the file has neither, as in the project inbox, and a search for past removals does not find it.
- **No log in the document.** It holds what is ahead, each entry with its current reason.
- **The past stays in the store.** This unit adds its two lists to `shared-inbox-model`'s removal search, which gives a
  removed entry's title, kind, reason, date and people. It also adds one small reader for the history of an entry or an
  outcome heading: for each stored version that changed it, the date, the author the store recorded, and what changed
  from the version it was made from, a removed entry's text included. A change is reported once, under the version that
  made it, and a sync that only brings changes together reports none of its own. The reader reports what the store
  recorded and guesses at no one's intent, so a swap shows as two entries that changed place. It runs only on request.
  Its cost grows with the document's history and falls on none of the commands the cost rule names.

**Why removal is ARC's act and not a prompt.** It is the bound on the cost above. A document that waits for a person to
clear delivered entries grows with finished work wherever people stop tidying.

**What is lost.** An entry titled for more than its units deliver, such as "in use", leaves when they land. Its text and
reason can still be found, and a person who wants the larger thing kept in view writes it as an outcome.

## When ARC changes a document by itself

A person writes these documents, so each change ARC makes to one by itself is named here, and there are no others.

1. **Three changes.** ARC removes an entry when every unit it names has shipped. It rewrites a name when its unit is
   renamed. At a split it adds every unit the work went to, new or existing, to each entry that names the origin, and
   puts them in the origin's place when the split retires it. The split's preview shows the change.
2. **No act waits on a document.** A landing, a rename and a split each go on whatever state a document is in, readable
   or not. ARC makes its change when it can. When it cannot, the act's result says what was not updated. Most of what
   was missed is found later: an entry whose work has all shipped is flagged (§ How an entry leaves), and a renamed
   unit's old name, or the name of an origin that a split retired, is flagged as one that fits no unit. A missed split
   that kept its origin is not found (Limits, below).
3. **A personal document changes only by its owner's own acts,** and ARC's own changes write nothing about its entries
   anywhere shared (§ The personal document).
4. **In doubt, ARC changes nothing and flags it** (§ Keeping it true). Doubt is a name that fits no unit or more than
   one; any conflict in the document that is not yet settled, during which no landing removes anything; an order that
   both copies of a merge changed, of entries or of outcomes; and an outcome that one copy removed while another added
   work under it. In the last two the merge keeps every entry and marks the order unconfirmed, and a person's
   confirmation clears the mark.

**Why no refusal, and no check.** Two ordinary cases leave an entry naming only a split's origin. A checkout on an older
build makes the split and knows no document to update. Or an entry naming the origin is added in one copy while another
copy makes the split, and the two merge side by side with no conflict (`chooseEntries`). Refusing a split that cannot
update a document catches neither. A check before removal was drafted and withdrawn: it read each named unit's finished
splits and held an entry back when split-off work was not named. An entry held back that way reads as all shipped from
then on, and telling it from any other such entry takes a read of a shipped unit's records, which a clone may not hold
(`resolveArchivedReferences`). Nor can a check tell a missed update from a name a person took out, and most units are in
no entry. Adding the names at the split still matters, because it is what shows the split-off work under the entry.

**Limits.**

- **A split whose update missed an entry.** When the split kept its origin, the entry still names only the origin. When
  the origin ships, ARC removes the entry and records it as done, though the split-off work is open. Nothing flags it.
  Until that work starts it is one of the ready units that no entry names, and once it starts the block lists it as work
  running that no entry names. The split's result says what it did not update, when the build that made the split knows
  the documents, and the history reader shows the entry that left. For a personal document, a split someone else makes
  is always such a miss. How often this happens is not known. Closing it would take the withdrawn check and a lasting
  mark on each entry it holds back.
- **An act that sync later withdraws.** ARC's change to a document is a write of its own, made after the act, so it is
  not undone when sync withdraws a landing or a split because another clone ended the unit differently
  (`withdrawUnpublishedRefEnds`). After a withdrawn landing the entry is gone and nothing flags it; the history reader
  shows it. After a withdrawn split the entry keeps the names the split gave it, and one that no longer fits a unit is
  flagged.
- **An outcome that a merge brings back** returns as its heading alone, without its reason, date or test, as
  `retainEntrySections` restores a section today. The order is marked unconfirmed, and a person retypes them from the
  heading's history (§ How an entry leaves).

**Set aside.** ARC changing nothing by itself, with a person clearing delivered entries: it gives up the third success
signal (§ Alternatives). A flag at a split in place of the added names: the entry would not show the split-off work
until its origin landed. Refusing a rename or a split that cannot update a document: it stops an act for a document's
sake, and it misses the two cases above.

## Keeping it true

Three guards, the first two of which need nobody to do anything:

1. **Nothing ARC knows is typed.** State, waits and whether work has landed are read from the records every time an
   entry is shown. This is what failed in the hand-kept file.
2. **ARC flags what it can detect, where it shows the document.** Each flag in the Direction block names the command
   that fixes it:
    - listed work that has all shipped, which reaches the block when the removal at landing could not be made, when the
      entry was added afterwards, or when a merge or a withdrawn sync brought back an entry that had been removed
      (`chooseEntries`);
    - a name that fits no open unit and has not shipped, or that fits more than one. The flag's command says what the
      records show about the name, on request, and offers the edit;
    - a `By` date that has passed;
    - work running that no entry names;
    - an order marked unconfirmed, or a conflict not yet settled (§ When ARC changes a document by itself).
3. **Housekeeping asks about what only a person knows.** After the project-inbox review that `shared-inbox-model` adds,
   a third step first removes the entries whose work has all shipped, without asking. Where a flag's command returns one
   checkable repair, such as a former name that now belongs to exactly one unit, the session makes it and reports it.
   The step then puts the other flagged entries to the person in one ask, each with a recommendation. Last, when no
   person has changed or confirmed the order in 30 days, or the order is marked unconfirmed, it shows the whole order
   once and asks whether it still holds. A confirmation covers only the order it was given for, in any copy: if the
   document has changed since it was shown, the order is shown again, and an order that arrives from another copy beside
   a confirmation given for a different one stays unconfirmed. Confirming changes no entry, so it cannot bring back an
   entry that has left: a merge keeps an entry that one copy removed and the other edited (`chooseEntries`). The 30 is
   fixed, with no setting until there is a case for one: the confirmation can be asked for at any time by its command,
   so only a longer interval is out of reach.

**Not caught.** An order that changed in someone's head before anything started. No record contradicts the document, so
it stays wrong until the confirmation comes round. The nearer guard is the session-start line: a session that starts a
unit sees its place, or that no entry names it, and offers the edit then.

**Kept out of session start:**

- **Any reminder that the document is stale.** It adds work and noise to every start, which is why `shared-inbox-model`
  keeps its due check out of session start too.
- **Any check that work runs out of order.** It would fire on plans that are fine, because a wait nobody recorded looks
  like work skipped. In the mock, five of the plan's eleven waits are unrecorded.

## Who may change it

The project inbox's rule applies: anyone who can push ARC's state can change the order.

- **What exists.** `readProjectionEditRights` lets anyone edit the project inbox and a cohort document, and reads no
  role. No role gates a stored record: `arc.role` adds one advisory to a commit-message check (`validateFooter`). The
  contributor brief tells a contributor to leave planning records alone, so guidance, not permission, keeps a
  contributor's session off the document, as it does off the project inbox.
- **Who changed what** is on record: every change is a store write with its author, and the reader in § How an entry
  leaves shows it.
- **The personal document** is its owner's alone, as every personal record is.
- **Not built:** a write gated by role, a named owner on each entry, and a recorded approval of each change.
- **What is lost.** On a team, anyone who can push ARC's state can reorder the project's direction, and the remedy comes
  after the fact.
- **Where enforced permission returns.** `arc-coordination-service` (provisional) holds authorization for each record.
  Building a role model here, for this one record, would settle it for the others by accident.

## The personal document

- **Same shape, one person's own order.** It exists only once used, and a solo user never needs one.
- **ARC shows it only to its owner,** at their session start and in their housekeeping.
- **It makes no promise of privacy.** It has a ref of its own beside the person's other personal records (§ Where the
  documents are stored) and is published as they are: only its owner's own build publishes it, to wherever their
  personal records go (`publishableRef`). Its template opens with: "Once ARC publishes this, anyone who can read the
  place it publishes to can read it, earlier versions included."
- **It changes only by its owner's own acts.** Their own landing, rename or split updates it, as it updates the
  project's (§ When ARC changes a document by itself). For work someone else ships, renames or splits, their next
  housekeeping removes the entries whose work has all shipped, without asking, and flags a name it no longer finds.
  Until then such an entry stays, and session start, which lists only open work, passes over it. The store reads another
  person's records as absent (`otherIdentityRef`), so no one else's act can do this.
- **ARC's own changes write nothing about a personal entry anywhere shared.** Its title, and the reason it left, stay in
  the person's own records. A person's own removal cannot put one there either: `shared-inbox-model` refuses a removal
  from any list but a personal inbox that names a personal entry as the one that stays (`spec-shared-inbox-model.md` §
  D1.7), and a personal direction entry falls under that rule.
- **In a session on a unit,** the personal document's entry for that unit gets a line of its own at session start.
- **A commitment others rely on** belongs in the project document.
- **It does not restate the Errand queue,** which stays the one ordered list of a person's Errands.

## Where the documents are stored

Both are placed where a build without this unit does not read them. Each checkout runs its own build against one store
(ADR-047), so the first entry reaches older builds at once.

- **Each document has a ref of its own,** in the family `FAMILY_REGISTRY` already reserves for it (`project-vector`,
  `user-vector`). An older build reads neither ref, so nothing stored there reaches it: not the document, a conflict on
  it, or the record of an entry's removal.
- **Inside a ref older builds read, each of those does harm.** A path they do not know is reported as a malformed record
  (`decodeCapturedEntry`). A conflict that names a kind they lack stops them reading every record beside it
  (`establishConflicts`). And `shared-inbox-model`'s build reports as unread a removal record for a list it does not
  know (`readRefPastRemovals`, on that unit's branch).
- **No build hands a direction record to a sibling checkout.** A checkout's projection index names each record with its
  kind, and a save refreshes sibling checkouts whatever build each runs (`eligibleTarget`). So each checkout projects
  the documents with its own build, never a sibling's. The first limit below is what an older build does with such an
  entry.
- **The personal document's ref is the person's own,** beside their personal ref and under a name older builds do not
  fetch. Publishing and fetching each gain a line for it.
- **An older build shows no direction and leaves both documents as they are.** It publishes neither ref and does not
  disturb either on a remote. It fetches a copy of the project document's ref and makes no local ref from it, and it
  does not fetch the personal one. So a clone on an older build neither publishes nor fetches the personal document.
  This unit adds these rows to the storage-coupling register.
- **A limit: a checkout that goes back to an older build.** Its projection index still names the direction file, with a
  kind that build lacks. The older build works until that file changes. Then `arc status`, `arc save`, `arc sync` and
  `arc inbox` each fail with an error that names nothing, and putting the file back does not clear it. Removing the
  checkout's projection index does: the next command rebuilds it, and the file stays on disk, owned by no record.
  Returning to the newer build is the other way back. Project inbox entry `ec80aa05` would have a build refuse such an
  entry and not fail, in every build from that fix on, and this unit does not wait for it.
- **A limit: a state remote moved by a clone on an older build.** The move copies the refs its build knows and leaves
  both documents on the old remote (`readGatheringRefs`). A clone on a current build that holds a document publishes it
  to the new remote at its next sync, and for the personal document that is its owner's clone.
- **ADR-047's way back.** A clone that has only run older builds did not stop or warn in the probe below, and removing a
  document with a current build undoes the write.

Three probes of the build at `49137131f9`, each on a disposable copy of this repository, showed this, and the build
keeps them as tests. In the first, both refs were present, each holding a document, a conflict record naming a kind that
build lacks, and a removal record it cannot decode, and a remote held a different version of each. `arc status`, the
project view, session start, `arc inbox personal`, `arc save` and two syncs ran as they did without the refs, and
neither ref moved on either side. The second gave that build one index entry of a kind it lacks: `arc status`, `arc
save` and `arc sync` ran while the entry's file was as projected, and each failed once the file changed, where the store
looks up the kind (`checkRefKey`, reached from `readRefRecord`). In the third, a ref was deleted on a remote the clone
had synced with, and the next sync published it again. Not probed, and owed by those tests: a newer build saving beside
an older checkout, a checkout's return to the newer build, and `shared-inbox-model`'s build beside the refs.

**Set aside: the personal document inside the personal ref,** at a path older builds already admit as a personal
document. It would need no line for publishing or fetching. But an older build would merge two changed copies of it by
lines (`chooseRecord`), its conflicts would sit in the folder every personal record shares, and its removals would be
read at inbox triage. **Also set aside: the project document beside the project inbox,** a path older builds do not know
in a ref they list.

## Boundary with `work-item-relations`

- **The split.** This unit's documents hold a chosen order and its reasons. That unit records what waits on what.
- **An entry never states a wait.** A wait ARC shows beside an entry is read from the recorded dependency.
- **Exclusions,** work that must not run side by side, are that unit's question and still open (its inbound entry
  `06c70087`; its D5 defers recording them). This unit adds no field for them.
- **A correction it needs.** Its draft says the project document holds outcomes and keeps no orderings (D4). An inbound
  entry corrects that line, since the chosen order now lives here.
- **Until it lands,** a wait nobody recorded is invisible to ARC, which calls the work ready.

## Alternatives

- **Typed Now, Next and Later bands on outcome-only targets,** the earlier draft. Tried by hand for eleven weeks. Seven
  of ten targets sat in one band, and a typed band is one more fact to keep true by hand. Set aside for outcomes in
  order with dates (§ Distance).
- **One flat ordered list with no outcome headings.** Simpler, and it fits today's entry grammar. Set aside after a
  side-by-side mock: 33 lines with no grouping hide which work serves the deadline.
- **Derive direction from `State`, `Depends On` and `Priority`** with no authored document, `roadmap-tooling`'s earlier
  lean. Eighty-one ready units show the derivation does not choose, and the reason for an order is in no field.
- **A rank field on each unit's meta.** No new document. But an entry is not always a unit, a reason needs a home, and
  reordering would write other owners' metas.
- **Prompt for a delivered entry's removal** instead of removing it. It keeps a person in every removal. Set aside as
  the default for its cost (§ How an entry leaves), and kept for outcomes.
- **A staleness reminder at session start,** as `runErrandStalenessSweep` gives stale captures. Set aside (§ Keeping it
  true).
- **Role-gated writes with a named owner and ratification,** the earlier draft. Not built (§ Who may change it).
- **A command family of its own.** The entry commands that `shared-inbox-model` adds cover edit, remove and search for
  the lists they name. This unit adds its two documents to them, and adds placement. A second family would be the same
  writes under other names.

## Unknowns and Assumptions

- **This design builds on `shared-inbox-model`.** It uses that unit's checked writes, entry commands, removal records
  and housekeeping review step. All but the last are built on its branch. So this unit is built on that branch, with its
  housekeeping step as its last phase. It takes in whatever that unit's review changes in a command used here, and it
  merges only after that unit does.
- **Outcome headings need a grammar change.** `ENTRY_CONFIGS` gives each entry list fixed section names. A heading a
  person names, with fields of its own, is new to the parser and to entry merge. The decision here is the grouping a
  person reads: each outcome's work sits beneath it, in order. If a named heading proves costly, the spec may mark
  outcomes another way that keeps that grouping in the file.
- **Two reorders must not cancel each other.** The order is the one fact these documents author. When two sides of a
  merge each moved a different entry, `orderEntries` keeps the order from before both, and records no conflict. A
  reorder made by command is checked against the list first and goes again, so this reaches only edits saved from a
  stale copy and reorders made in two clones. The design uses the Errand queue's fractional ranks
  (`strategy-storage-evolution.md`, Principle 7), kept by ARC so that a person still reorders by moving an entry in the
  file and a merge can keep both sides' moves. Two moves placed against each other can still merge into an order neither
  person wrote. So a merge that finds both sides changed the order marks it unconfirmed (§ When ARC changes a document
  by itself): the block says the order was changed in two copies, and the next housekeeping shows the whole order and
  asks, without waiting for the 30 days.
- **The past depends on the store's history.** The removal search and the reader both read it, and nothing trims it
  today (`strategy-storage-evolution.md`, Principle 11). `history-policy` lets code branches be rewritten and plans to
  keep the store's own history as it is (its inbound entry `560411d8`), so this unit sends it nothing.
- **The 30 days** is a guess, to be corrected by use.
- **One screen.** This project's whole plan is 33 entries. A larger project's may not fit one screen, and nothing here
  pages it.

## Scope boundary (Won't Do)

**This unit was created to give ARC a goal-aware next-work recommender,** a direction layer that says what to do next
and why. The recommender is what left, for `next-work-recommender`: the goals half comes first. Every other row was put
to the Owner as a cut or a change, and agreed.

| No longer here                                                                                                                                                                                                  | Action                                       | Where it goes                                                                                                                                | What the project loses, and until when                                                                                                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The recommender this unit was created for, with the critical path, cohort-completion pull and unblock leverage it reads, its capacity mode, the Errand-queue arm, the on-demand command and session-start picks | SPLIT, done                                  | `next-work-recommender`: planned, after `work-item-relations` and this unit, in no cohort. Its draft holds the design                        | ARC shows the order and suggests nothing. The first two questions in § Problem stay answered by hand until that unit lands                                                                                                                                             |
| Offering paused work that can resume, and pauses open to takers                                                                                                                                                 | SPLIT, with it                               | `next-work-recommender`                                                                                                                      | As the row above                                                                                                                                                                                                                                                       |
| A stance on what to favor, a limit on units at once, lanes for Errands                                                                                                                                          | Not held                                     | `next-work-recommender`'s capacity mode                                                                                                      | They stay in the hand-kept plan until that unit lands                                                                                                                                                                                                                  |
| Typed Now, Next and Later bands on outcome-only targets, with more detail required nearer and a cap on Now                                                                                                      | CUT as typed                                 | The labels are kept, worked out by ARC (§ Distance)                                                                                          | With the row for a planned start date: nothing typed says ready, but not yet                                                                                                                                                                                           |
| An outcome inside an outcome, and must-have bands inside one                                                                                                                                                    | CUT                                          | Nowhere: one level of headings, with order and words beneath                                                                                 | A plan that nests says so in titles and reasons                                                                                                                                                                                                                        |
| A done test on every entry                                                                                                                                                                                      | CUT for work, kept for outcomes              | Nowhere                                                                                                                                      | A piece of work counts as delivered when its units land                                                                                                                                                                                                                |
| Retiring the hand-kept plan as the done signal                                                                                                                                                                  | CHANGE                                       | Narrowed to: the plan's order and reasons live in ARC                                                                                        | A hand-kept list of waits and capacity stays beside ARC until `work-item-relations` and `next-work-recommender` land                                                                                                                                                   |
| A reminder at session start when the document goes stale                                                                                                                                                        | CHANGE                                       | The block's flags and housekeeping's confirmation (§ Keeping it true)                                                                        | A project that never housekeeps is never asked whether its order holds                                                                                                                                                                                                 |
| Waits not recorded as dependencies                                                                                                                                                                              | Not held                                     | `work-item-relations`, whose D4 sorts each                                                                                                   | ARC calls such work ready until that unit lands                                                                                                                                                                                                                        |
| Exclusions                                                                                                                                                                                                      | Not held                                     | `work-item-relations`, handed the whole question by its inbound entry `06c70087`: its D5 defers it and names nobody to watch                 | Nothing new: they are prose today                                                                                                                                                                                                                                      |
| A hold nobody recorded as a pause                                                                                                                                                                               | Not held as a fact                           | The entry's place and reason, in words                                                                                                       | ARC shows the unit as in design or ready. A started unit's owner can pause it; a unit not started is held by its place                                                                                                                                                 |
| Open decisions                                                                                                                                                                                                  | Not held                                     | With no unit: the project inbox's `Decide` kind (`shared-inbox-model`). Shaping a unit: nowhere                                              | A decision that shapes a unit sits on that unit's inbound list, which has no kind, so nothing lists it as open                                                                                                                                                         |
| A planned start date                                                                                                                                                                                            | CUT                                          | Nowhere; an optional not-before date if its lack proves a problem                                                                            | Counted with the bands: it is words in a reason, and nothing checks it                                                                                                                                                                                                 |
| An entry for part of a unit                                                                                                                                                                                     | CUT                                          | Nowhere                                                                                                                                      | ARC shows the whole unit's state                                                                                                                                                                                                                                       |
| Role-gated writes, an owner on each entry, a recorded approval                                                                                                                                                  | CUT                                          | `arc-coordination-service` (provisional) for enforced permission; its inbound entry `53840ab9` corrects the model its draft expects          | § Who may change it. No date: that unit is provisional, and nothing schedules it                                                                                                                                                                                       |
| Goals read from a tracker                                                                                                                                                                                       | Non-goal                                     | `external-pm-composition` decides the mapping (its inbound entry `6f2232d4`). No unit builds the reading yet                                 | A project whose tracker holds its goals keeps them in two places, or uses one                                                                                                                                                                                          |
| How the order is drawn on the roadmap view                                                                                                                                                                      | Non-goal                                     | `roadmap-tooling` (its inbound entry `25680869`)                                                                                             | `arc status --project` is the one place the order appears                                                                                                                                                                                                              |
| Any change to `Priority`                                                                                                                                                                                        | Non-goal                                     | Nowhere here. Whether a direction signal should weaken `Priority` is `next-work-recommender`'s (its draft, § Priority interaction)           | The block prints both and reconciles neither                                                                                                                                                                                                                           |
| A kind and a reason on every removed entry                                                                                                                                                                      | CUT for an entry deleted by hand in the file | Nowhere: a file edit has no place to ask, as in the project inbox                                                                            | The reason for a hand deletion, and finding it in a search for past removals. Its text stays in history                                                                                                                                                                |
| ARC clearing a delivered entry from a personal document, whoever ships the work                                                                                                                                 | CUT to its owner's own acts                  | Nowhere: no one else's act can write a person's document (§ The personal document)                                                           | On a team, a personal entry for work someone else shipped stays until its owner's next housekeeping, and one for a unit someone else split leaves at that housekeeping once the origin ships, with the split-off work still open. A person working alone loses nothing |
| Naming a cohort in an entry's `Work`                                                                                                                                                                            | CUT                                          | `next-work-recommender`'s planning pass, which decides from the document in use whether an entry may name one (its inbound entry `fca2f91f`) | One line cannot stand for a cohort, and an entry that lists a cohort's members by name leaves when those ship, even if a unit that joined later is still open. An outcome heading groups such work until that unit decides                                             |
| ARC checking for split-off work before it removes a delivered entry                                                                                                                                             | CUT to a stated limit                        | Nowhere, and nothing planned closes it (§ When ARC changes a document by itself, Limits)                                                     | When a split's update missed an entry, the entry is removed and recorded as done when the origin ships, though split-off work is open. Until that work starts it appears only in the count of ready units that no entry names                                          |

**Dependencies.** `shared-inbox-model` (§ Unknowns and Assumptions), and the Errand `stale-save-base-search`, which
bounds a stale save's base search (§ What ARC shows, Cost): this unit lands after both. Two project inbox entries would
each narrow something this unit accepts, and neither is a prerequisite: `cbbf243b`, the walk when sync withdraws an
ended unit, and `ec80aa05`, the failure of a checkout that goes back to an older build. `work-item-relations` and
`history-policy` are neighbors, not prerequisites.

**Entries this unit sent,** each to the inbound list of the unit named:

- `work-item-relations`: `43e7700f`, the D4 correction, and `06c70087`, the whole exclusion question with a proposal for
  a small version;
- `roadmap-tooling`: `25680869`, the document's shape, the rule for Now, Next and Later, and that no cohort is planned.
  It replaces what that list held from this unit on where direction lives and on a cohort;
- `external-pm-composition`: `6f2232d4`, goals among what a tracker maps;
- `next-work-recommender`: `fca2f91f`, whether an entry may name a cohort;
- `arc-coordination-service`: `53840ab9`, the rule in § Who may change it.

What `next-work-recommender` takes on is in its draft, § What this unit takes on.

## Decisions and their ADRs

- **One new ADR, ADR-059, delivered by this unit:** direction is an authored order, and everything shown beside it is
  worked out. It records these decisions together, since each rests on the others: two documents in one shape as stored
  records, each on a ref of its own that no build without this unit reads, with no build handing a direction record to a
  sibling checkout; an entry as an ordered piece of work under an outcome heading or in the last list, its `Work` naming
  design units as typed with no UID behind them; the order kept through a merge by ranks ARC stores; state, waits and
  the Now, Next and Later labels read from the records and never typed; the three changes ARC makes to a document by
  itself, that no act waits on a document, and that in doubt ARC changes nothing and flags it; an entry leaving when
  delivered or dropped, with no log in the document; the whole order confirmed by a person, asked at housekeeping or by
  its command and never at session start; anyone who can push ARC's state changing the order, with the store's history
  as the record of who changed what; and order and reasons here, with waits in `work-item-relations`, which also holds
  the open question of exclusions.
- **`none`, as first settings expected to change** (a temporary or experimental choice): the by-outcome rule for the
  labels, the 30 days, how much of the order the block prints, which entries session start lists between units, and what
  the last list is called.
- **`none`, as tactical choices:** using `shared-inbox-model`'s entry commands in place of a command family, where on
  the document the confirmation date is kept, and a session making a checkable repair at housekeeping, which applies the
  project's rule on who settles a stop.
- **`none`, meeting none of the criteria:** the personal document is published by the rule a person's other records
  follow, which adds none; the cost statement is an analysis, and the exception it accepts covers limits of today's
  store that this unit names and does not decide.

## Inbound dispositions

The pass that made this draft ready settled the unit's eleven inbound entries:

| Entry      | Outcome                  | Fold location                                                                                             | Reason for a rejection or dismissal                                                                                                                                                          |
| ---------- | ------------------------ | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ee8b8df8` | Fold                     | `draft-next-work-recommender.md`, § What this unit takes on                                               |                                                                                                                                                                                              |
| `2c035270` | Fold                     | `draft-next-work-recommender.md`, § What this unit takes on                                               |                                                                                                                                                                                              |
| `f121cc42` | Fold                     | § Scope boundary and § Distance for holds; `draft-next-work-recommender.md` for offering resumable pauses |                                                                                                                                                                                              |
| `67edc3df` | Fold                     | § Boundary with `work-item-relations`; `draft-next-work-recommender.md` for the recommender's input       |                                                                                                                                                                                              |
| `c4477e1d` | Fold                     | § The personal document; `draft-next-work-recommender.md` for the recheck of what rested on privacy       |                                                                                                                                                                                              |
| `3c382f8a` | Fold, the rest dismissed | § What a person writes, § Keeping it true                                                                 | Dismissed: fields that vary by band (typed bands are cut), references to inbox entries (the personal document makes none), and a failing gate on a dangling name (it is flagged where shown) |
| `72817e5e` | Fold                     | § Scope boundary, § What a person writes, § Distance                                                      | Resume instructions and project doctrine are no part of direction: a pause holds the first, the project's rules the second                                                                   |
| `d65c1eb6` | Fold                     | § Scope boundary, § Boundary fit                                                                          |                                                                                                                                                                                              |
| `510af344` | Fold, one part rejected  | § How an entry leaves, § Distance                                                                         | Rejected: a set size for the document. The block prints each outcome's first entries and counts the rest, and the record's cap is the bound                                                  |
| `c46e42ae` | Fold                     | § Boundary with `work-item-relations`                                                                     |                                                                                                                                                                                              |
| `c2bc1569` | Dismiss                  |                                                                                                           | The rewrite removed both notes: no entry has an owner field, and the draft assigns nothing to `naming-conventions`                                                                           |

## Boundary fit

The read returns a cut, then one unit.

- **The cut.** The goals half and the recommender meet at one seam, which is the document as the recommender reads it.
  The recommender's better inputs arrive with `work-item-relations`, and the goals half is useful alone because the
  Direction block shows it. So the recommender was extracted into `next-work-recommender`, and this unit continues as
  the goals half.
- **After it, this stays one design unit.** By estimate it is about five phases: the records and their grammar; the
  block and the session-start line; writes, placement and the removal at landing; the housekeeping step and the reader;
  the shipped text. That is under the phase mark, and the spec and change-set marks are read when a spec exists. No part
  is useful to a user without the first two.
- **Read again after each review, with the same result.** The personal document drew findings in every look, most of
  them from being stored inside the personal ref. On a ref of its own it shares the project document's storage rule as
  well as its shape, grammar and commands, and it is too small to stand as a unit of its own, so it stays a later phase
  here.

## Class

**Heavy.** A real design had to be written before work could start, and it is composed from what ARC has: entry lists,
the project view, session orientation and housekeeping. Nothing in it is invented.

---

## For the spec

- The list name the commands take, and where each file is projected.
- Placement on the entry commands (before, after, under an outcome), and adding an entry through `arc route --to`.
- How the entry commands and the removal search take the two new lists (`resolveEntryList` and `LIST_KINDS`, on
  `shared-inbox-model`'s branch, name the lists they take today).
- Each document's ref name. The personal one's last part must not start with `personal` or `claims`, which older builds
  fetch.
- How a checkout comes to project the documents with its own build only, and how a newer build leaves them out when it
  refreshes a sibling.
- The name of the command a flag points to, and what it prints for each kind of name: a former name, an abandoned unit,
  a cohort, two holders, a unit retired by a split, and a unit whose record cannot be read. It says so when the records
  are incomplete. It also says which repairs it returns as checkable.
- What the block says about a `Work` line typed on an outcome heading.
- How many entries an outcome prints before "N more", and the block's JSON form.
- Where the Direction line sits in `ORIENTATION_SURFACE_ORDER`.
- Where on the document the confirmation date and the unconfirmed mark are kept, and how a confirmation stays tied to
  the order it was given for through a merge.
- How each of ARC's own changes is written, so that none can stop its act. A batch gives one provenance to every ref it
  changes (`prepareRefCommits`), so each document's change is a write to its own ref.
- What an act's result says when it could not update a document.
- Which destinations of a split are added to an entry: a cut map can send work to a cohort's coordination document,
  which is no unit.
- Whether the Errand's bound reaches the search at a refresh as well as at a save.
- What the reason on a delivered entry's removal holds: a removal reason takes at most 300 characters
  (`RemovalReasonSchema`, on `shared-inbox-model`'s branch).
- How the reader compares a merge with its parents and shows a change of place, and the date and author the store's
  history read must return (`readStoredMergeLabel` reads them for one commit today).
- How an outcome's fields are kept, or come back, when a merge restores its heading.
- What a split's preview shows for each entry it changes.
- The text of the day-one line, and of both templates, including the personal one's note on who can read it.
