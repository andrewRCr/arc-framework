# Draft: Goal-Aware Direction

- **Cohort:** [none]
- **Origin:** [internal] — a capture from 2026-06, groomed 2026-07-02 and 2026-10-11, and rewritten 2026-12-28 after the
  storage cutover and a hand-kept trial of the earlier shape.
- **Purpose:** Give ARC a place for direction: a project's chosen order of what it wants, each entry with the reason for
  its place, in a document ARC shows at `arc status --project` and at session start beside where each entry's work
  stands; and the same shape for one person's own order. ARC suggests no next work from it: that is
  `next-work-recommender`'s.
- **State:** Draft. Readiness: **maturing** (§ Continuity).

---

## Continuity

- **Readiness:** maturing. The direction is settled with the Owner. What remains is this unit's inbound entries, the cut
  that moves the recommender out, and detail.
- **Scope in work:** the goals half of what this unit was created for, which is the two documents and the places ARC
  shows them. The recommender leaves for a unit of its own (§ Scope boundary). § Carried for the split holds its design
  until the cut moves it.
- **Resolved:**
    - two documents in one shape, `DIRECTION.PROJECT` and `DIRECTION.USER`, the project one built and shown first (§
      What a person writes);
    - an entry is an ordered line for an outcome or a piece of work, with the reason for its place;
    - outcomes are headings with their work in order beneath, and a last list holds what serves no outcome yet;
    - a delivered entry is removed by ARC when its last unit lands, a dropped one by a person, and the document keeps no
      log (§ How an entry leaves);
    - before the first entry nothing changes but one line (§ What ARC shows);
    - anyone who can push ARC's state can change the order (§ Who may change it);
    - three guards against drift, the last a housekeeping step with one confirmation of the whole order after 30 days (§
      Keeping it true);
    - ARC prints Now, Next and Later on entries, worked out by outcome, and nobody types them; an entry gets no
      not-before date for now (§ Distance);
    - the purpose above, and every row of § Scope boundary;
    - order and reasons live here, waits and exclusions in `work-item-relations` (§ Boundary with
      `work-item-relations`);
    - `Priority` stays as it is, and an entry names whole units and cohorts.
- **Open, detail:** how much of the order the block prints, what the personal document's template says, and the grammar
  for outcome headings.
- **Next:** run the inbound pass over this unit's eleven entries; extract the recommender with `arc decompose
  --extract`; assess readiness.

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
- **A unit that lands takes its entry out of the document** with nobody acting.
- **Session start in a unit's checkout names the entry that unit serves,** or says that none does.

## What a person writes

One document for the project, `DIRECTION.PROJECT`, and one for each person who wants one, `DIRECTION.USER`, in the same
shape.

- **An entry is one thing the project wants:** an outcome, or a named piece of work. It has a title, the reason for its
  place (`Why here`), and optionally the design units or cohorts that deliver it (`Work`).
- **The order of the document is the order of the project.** Nothing else ranks entries. There are no bands, and no rank
  a person types.
- **An outcome is a heading** with its own reason, an optional date (`By`) and an optional test (`Done when`). The work
  toward it is listed beneath it, in order.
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

Both documents are stored records with projected files. They are edited as the project inbox is: in the file and saved,
or by command. The project document sits in the store's project family beside the project inbox, and the personal one
with a person's other personal records.

The mock showed what this entry gives up against the current plan:

- **A part of a unit.** An entry that means part of a unit names the part in its title, and ARC shows the whole unit's
  state. Six of the plan's 33 entries are such.
- **Work built as Errands** has no unit to name, so ARC shows nothing beside it.
- **Ties.** The plan's order is partly a tie. The document makes every tie a choice.
- **Ready, but not yet.** With typed bands gone, and no field for a planned start, nothing a person types says that work
  inside an outcome should wait. It goes in the reason as words (§ Distance).

## What ARC shows

- **Before any entry exists,** nothing changes but one line in `arc status --project`, which says that no direction is
  written and how to add a first entry.
- **`arc status --project` opens with a Direction block,** above the tiers that `composeProjectReadinessViewResult`
  prints today. For each outcome it prints a count line, then its entries in order. Each entry shows its title, where
  its work stands, its `Priority`, and its reason. Where the work stands is one of: not planned yet, in design, building
  with the task in hand, paused, waiting on a recorded dependency and on what, or ready and not started.
- **A long outcome** prints its first entries and how many more follow. An option prints all of them.
- **The block closes with what no entry names:** the units running, and how many ready units, that are in none. In the
  mock that was none running and 59 of 81 ready.
- **Session start gets one line in a unit's checkout:** the entry that names the unit, its place, and its reason, or
  that no entry names it.
- **Between units, session start lists the first three entries** whose work is planned, not started and held by no
  recorded dependency, and says how many it passed over. The list has a name of its own, not "Next". With a personal
  document, the person's own first entries come before the project's.
- **ARC ranks nothing and suggests nothing.** Each line is the written order, filtered by recorded facts. Choosing among
  them is the recommender's (§ Scope boundary).
- **Each entry carries Now, Next or Later,** and each outcome prints how many of each it holds (§ Distance).
- **`Priority` is printed, not reconciled.** In the mock the first entry is a P3 and the fifth a P1. The block makes
  that visible and settles nothing.

From the mock, an entry in the block and the two session-start lines:

```text
4. Teammates see a start at once
   `errand-queue-lists` waits on `review-orchestration-right-sizing`, `shared-inbox-model` · P2
   So two people don't start the same entry. Takes the shared inbox's slot when that lands.

Direction · #9 of 33 · ARC says what the project is steering toward · So an order has a reason.
Direction · `docs-site-refresh` is in no entry of the project's order.
```

**Cost** (`DEV-RULES.PROJECT`, cost at scale):

- **What is added:** one record read to `arc status --project` and to session start, two with a personal document.
- **What it grows with:** the entries in the document. Delivered entries leave (§ How an entry leaves), so that count
  follows what is ahead, not what is finished.
- **Where state comes from:** the lifecycle listing `readLifecycleView` returns, which `arc status --project` reads and
  session start reads for paused work (`session-init/paused-work.ts`). The spec confirms that every between-units path
  already makes that read. If one does not, the lines add a read that grows with open units, not finished ones.
- **What a landing does not remove:** outcomes, entries that name no unit, and work in Later that never starts. Those
  leave by a person's act. Their number follows what people write, not what finishes, and the record's size cap
  (`PROJECTED_RECORD_MAX_BYTES`, 1 MiB) is the hard bound.
- **Names that listing lacks,** in `arc status --project` only: one lookup each. A name the store no longer has takes
  the lineage read that `resolveStoreProjectDependencies` already makes for a dependency in that condition, once per
  render.
- **Session start resolves no such name.** It shows only open work.
- **The count test.** If the added read moves a row of the test that counts store reads for these commands, the raise
  goes to the Owner at build, with both counts.

## Distance

**What shows distance is the outcomes in order, each with its date.** That holds only when later goals are outcomes too.
The first mock put 17 of the plan's 33 entries after the first deadline with no outcome. The plan names one for most of
them, a private beta. With it as the third outcome, 11 of the 17 sit under it and 6 serve none.

**ARC also prints Now, Next and Later, and nobody types them.** The labels come from the order and the records each time
the block is printed, so they cost no upkeep and cannot go stale by themselves.

- **The rule, by outcome:** an entry is Now while its work is running. One that is not running is Next when it sits
  under an outcome that has running work, and Later otherwise. Each outcome prints the count of each.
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

- **Delivered.** When the last unit an entry names lands, ARC removes the entry in the same act and records it as done,
  with the unit's name as the reason. Nobody is asked. `shared-inbox-model` does the same for the entry a partial Errand
  closes (`spec-shared-inbox-model.md` § D1.7).
- **An outcome is never removed that way.** When no work is left beneath it, the block asks whether it is done, and a
  person answers.
- **Dropped or merged.** A person removes the entry with a kind and a one-line reason, through the removal that
  `shared-inbox-model` adds for entry lists: declined, folded into another entry, a duplicate, or done.
- **No log in the document.** It holds what is ahead, each entry with its current reason.
- **The past stays in the store.** `shared-inbox-model`'s removal search finds a removed entry's text and reason. This
  unit adds one small reader that lists what happened to an entry: when it was added, moved, reworded and removed, and
  by whom. It runs only on request. Its cost grows with the document's history and falls on none of the commands the
  cost rule names.

**Why removal is ARC's act and not a prompt.** It is the bound on the cost above. A document that waits for a person to
clear delivered entries grows with finished work wherever people stop tidying.

**What is lost.** An entry titled for more than its units deliver, such as "in use", leaves when they land. Its text and
reason can still be found, and a person who wants the larger thing kept in view writes it as an outcome.

## Keeping it true

Three guards, the first two of which need nobody to do anything:

1. **Nothing ARC knows is typed.** State, waits and whether work has landed are read from the records every time an
   entry is shown. This is what failed in the hand-kept file.
2. **ARC flags what it can detect, where it shows the document.** Each flag in the Direction block names the command
   that fixes it:
    - listed work that is all over, which reaches the block only when the removal at landing could not run or the entry
      was added afterwards;
    - a unit that was split or abandoned, shown with what replaced it;
    - a `By` date that has passed;
    - work running that no entry names.
3. **Housekeeping asks about what only a person knows.** After the project-inbox review that `shared-inbox-model` adds,
   a third step puts the flagged entries to the person in one ask, each with a recommendation. Then, when no person has
   changed or confirmed the order in 30 days, it shows the whole order once and asks whether it still holds. The 30 is
   fixed, with no setting until there is a case for one.

**Renames and splits.** `arc rename` rewrites the name in the document, as `planRenameReferences` rewrites `Depends On`
today, so a rename needs no flag. A split is different. `projectDecomposeDependencies` rewrites `Depends On` on a
dependent still in the backlog, and a started dependent applies the change from its own checkout with `arc design-unit
reconcile`. A cut's map has no slot for an entry, so the document's flag carries the replacement and anyone applies it.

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
  role. `arc.role` changes where a contributor's work is projected and adds one advisory to a commit-message check
  (`validateFooter`). It gates no stored record.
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
- **ARC shows it only to its owner,** at their session start.
- **It makes no promise of privacy.** It is stored with the person's other personal records and published only as they
  are, by the one path they all use. Its template opens with: "Once ARC publishes this, anyone who can read the place it
  publishes to can read it, earlier versions included."
- **A commitment others rely on** belongs in the project document.
- **It does not restate the Errand queue,** which stays the one ordered list of a person's Errands.

## Boundary with `work-item-relations`

- **The split.** This unit's documents hold a chosen order and its reasons. That unit records what waits on what.
- **An entry never states a wait.** A wait ARC shows beside an entry is read from the recorded dependency.
- **Exclusions,** work that must not run side by side, are recorded there (its D5). This unit adds no field for them.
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
  any entry list, and this unit adds placement to them. A second family would be the same writes under other names.

## Unknowns and Assumptions

- **This design builds on `shared-inbox-model`.** It uses that unit's checked writes, entry commands, removal records
  and housekeeping review step. All but the last are built on its branch. So this unit is built on that branch, with its
  housekeeping step as its last phase. It takes in whatever that unit's review changes in a command used here, and it
  merges only after that unit does.
- **Outcome headings need a grammar change.** `ENTRY_CONFIGS` gives each entry list fixed section names. A heading a
  person names, with fields of its own, is new to the parser and to entry merge. If that proves costly, the spec may
  keep one flat list and mark which entries are outcomes. The decision here is how the file reads to a person.
- **Two reorders can cancel each other.** The order is the one fact these documents author. When two sides of a merge
  each moved a different entry, `orderEntries` keeps the order from before both, and records no conflict. A reorder made
  by command is checked against the list first and goes again, so this reaches only edits saved from a stale copy and
  reorders made in two clones. The design needs both moves to survive, or the merge to say which it dropped. The lean is
  the Errand queue's fractional ranks (`strategy-storage-evolution.md`, Principle 7), kept by ARC so that a person still
  reorders by moving an entry in the file.
- **The past depends on the store's history.** The removal search and the reader both read it, and nothing trims it
  today (`strategy-storage-evolution.md`, Principle 11). `history-policy` lets code branches be rewritten and plans to
  keep the store's own history as it is (its inbound entry `560411d8`), so this unit sends it nothing.
- **The 30 days** is a guess, to be corrected by use.
- **One screen.** This project's whole plan is 33 entries. A larger project's may not fit one screen, and nothing here
  pages it.

## Scope boundary (Won't Do)

**This unit was created to give ARC a goal-aware next-work recommender,** a direction layer that says what to do next
and why. The recommender is what leaves, and that split is decided: the goals half comes first. Every other row was put
to the Owner as a cut or a change, and agreed.

| No longer here                                                                                                                                                                                                  | Action                          | Where it goes                                                                                                                   | What the project loses, and until when                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| The recommender this unit was created for, with the critical path, cohort-completion pull and unblock leverage it reads, its capacity mode, the Errand-queue arm, the on-demand command and session-start picks | SPLIT, decided                  | `next-work-recommender`, created from § Carried for the split: planned, after `work-item-relations` and this unit, in no cohort | ARC shows the order and suggests nothing. The first two questions in § Problem stay answered by hand until that unit lands |
| Offering paused work that can resume, and pauses open to takers                                                                                                                                                 | SPLIT, with it                  | `next-work-recommender`                                                                                                         | As the row above                                                                                                           |
| A stance on what to favor, a limit on units at once, lanes for Errands                                                                                                                                          | Not held                        | `next-work-recommender`'s capacity mode                                                                                         | They stay in the hand-kept plan until that unit lands                                                                      |
| Typed Now, Next and Later bands on outcome-only targets, with more detail required nearer and a cap on Now                                                                                                      | CUT as typed                    | The labels are kept, worked out by ARC (§ Distance)                                                                             | With the row for a planned start date: nothing typed says ready, but not yet                                               |
| An outcome inside an outcome, and must-have bands inside one                                                                                                                                                    | CUT                             | Nowhere: one level of headings, with order and words beneath                                                                    | A plan that nests says so in titles and reasons                                                                            |
| A done test on every entry                                                                                                                                                                                      | CUT for work, kept for outcomes | Nowhere                                                                                                                         | A piece of work counts as delivered when its units land                                                                    |
| Retiring the hand-kept plan as the done signal                                                                                                                                                                  | CHANGE                          | Narrowed to: the plan's order and reasons live in ARC                                                                           | A hand-kept list of waits and capacity stays beside ARC until `work-item-relations` and `next-work-recommender` land       |
| A reminder at session start when the document goes stale                                                                                                                                                        | CHANGE                          | The block's flags and housekeeping's confirmation (§ Keeping it true)                                                           | A project that never housekeeps is never asked whether its order holds                                                     |
| Waits not recorded as dependencies                                                                                                                                                                              | Not held                        | `work-item-relations`, whose D4 sorts each                                                                                      | ARC calls such work ready until that unit lands                                                                            |
| Exclusions                                                                                                                                                                                                      | Not held                        | `work-item-relations`, handed the whole question by an inbound entry: its D5 defers it and names nobody to watch                | Nothing new: they are prose today                                                                                          |
| A hold nobody recorded as a pause                                                                                                                                                                               | Not held as a fact              | The entry's place and reason, in words                                                                                          | ARC shows the unit as in design or ready. A started unit's owner can pause it; a unit not started is held by its place     |
| Open decisions                                                                                                                                                                                                  | Not held                        | With no unit: the project inbox's `Decide` kind (`shared-inbox-model`). Shaping a unit: nowhere                                 | A decision that shapes a unit sits on that unit's inbound list, which has no kind, so nothing lists it as open             |
| A planned start date                                                                                                                                                                                            | CUT                             | Nowhere; an optional not-before date if its lack proves a problem                                                               | Counted with the bands: it is words in a reason, and nothing checks it                                                     |
| An entry for part of a unit                                                                                                                                                                                     | CUT                             | Nowhere                                                                                                                         | ARC shows the whole unit's state                                                                                           |
| Role-gated writes, an owner on each entry, a recorded approval                                                                                                                                                  | CUT                             | `arc-coordination-service` (provisional) for enforced permission; an inbound entry corrects the model its draft expects         | § Who may change it, until that unit is built                                                                              |
| Goals read from a tracker                                                                                                                                                                                       | Non-goal                        | `external-pm-composition` decides the mapping; its entry `25c02900` is replaced. No unit builds the reading yet                 | A project whose tracker holds its goals keeps them in two places, or uses one                                              |
| How the order is drawn on the roadmap view                                                                                                                                                                      | Non-goal                        | `roadmap-tooling`                                                                                                               | `arc status --project` is the one place the order appears                                                                  |
| Any change to `Priority`                                                                                                                                                                                        | Non-goal                        | Nowhere                                                                                                                         | The block prints both and reconciles neither                                                                               |

**Dependencies.** `shared-inbox-model` (§ Unknowns and Assumptions). `work-item-relations` and `history-policy` are
neighbors, not prerequisites.

**Entries this unit sends at readiness:**

- to `work-item-relations`, the D4 correction and the whole exclusion question, with a proposal for a small version:
  record only what a person decided (not beside X until Y, with the reason and what ends it), work out overlapping files
  on request and store none, and drop the trigger that waits for two owners to contend;
- to `roadmap-tooling`, the document's shape, the rule for Now, Next and Later, and that no cohort is planned, replacing
  the two entries it holds from this unit;
- to `external-pm-composition`, a replacement for `25c02900`;
- to `arc-coordination-service`, the rule in § Who may change it;
- to `next-work-recommender`, once it exists, what § Carried for the split lists for it.

## Decisions and their ADRs

- **One new ADR, delivered by this unit:** direction is an authored order, and everything shown beside it is worked out.
  It records these decisions together, since each rests on the others: two documents in one shape as stored records; an
  entry as an ordered line for an outcome or a piece of work; state, waits and the Now, Next and Later labels read from
  the records and never typed; an entry leaving when delivered or dropped, with no log in the document; anyone who can
  push ARC's state changing the order; and order and reasons here, with waits and exclusions in `work-item-relations`.
- **`none`, as first settings expected to change** (a temporary or experimental choice): the by-outcome rule for the
  labels, the 30 days, how much of the order the block prints, and what the last list is called.
- **`none`, as tactical choices:** using `shared-inbox-model`'s entry commands in place of a command family, where the
  confirmation date is kept, and how order survives a merge.
- **`none`, meeting none of the criteria:** the personal document is stored and published as a person's other records
  are, which adds no rule; the cost statement is an analysis, not a decision.

## Inbound dispositions

The pass that made this draft ready settled the unit's eleven inbound entries:

| Entry      | Outcome                  | Fold location                                                                                    | Reason for a rejection or dismissal                                                                                                                                                          |
| ---------- | ------------------------ | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ee8b8df8` | Fold                     | § Carried for the split                                                                          |                                                                                                                                                                                              |
| `2c035270` | Fold                     | § Carried for the split                                                                          |                                                                                                                                                                                              |
| `f121cc42` | Fold                     | § Scope boundary and § Distance for holds; § Carried for the split for offering resumable pauses |                                                                                                                                                                                              |
| `67edc3df` | Fold                     | § Boundary with `work-item-relations`; § Carried for the split for the recommender's input       |                                                                                                                                                                                              |
| `c4477e1d` | Fold                     | § The personal document; § Carried for the split for the recheck of what rested on privacy       |                                                                                                                                                                                              |
| `3c382f8a` | Fold, the rest dismissed | § What a person writes, § Keeping it true                                                        | Dismissed: fields that vary by band (typed bands are cut), references to inbox entries (the personal document makes none), and a failing gate on a dangling name (it is flagged where shown) |
| `72817e5e` | Fold                     | § Scope boundary, § What a person writes, § Distance                                             | Resume instructions and project doctrine are no part of direction: a pause holds the first, the project's rules the second                                                                   |
| `d65c1eb6` | Fold                     | § Scope boundary, § Boundary fit                                                                 |                                                                                                                                                                                              |
| `510af344` | Fold, one part rejected  | § How an entry leaves, § Distance                                                                | Rejected: a set size for the document. The block prints each outcome's first entries and counts the rest, and the record's cap is the bound                                                  |
| `c46e42ae` | Fold                     | § Boundary with `work-item-relations`                                                            |                                                                                                                                                                                              |
| `c2bc1569` | Dismiss                  |                                                                                                  | The rewrite removed both notes: no entry has an owner field, and the draft assigns nothing to `naming-conventions`                                                                           |

## Boundary fit

The read returns a cut, then one unit.

- **The cut.** The goals half and the recommender meet at one seam, which is the document as the recommender reads it.
  The recommender's better inputs arrive with `work-item-relations`, and the goals half is useful alone because the
  Direction block shows it. So the recommender is extracted, and this unit continues as the goals half.
- **After it, this stays one design unit.** By estimate it is about five phases: the records and their grammar; the
  block and the session-start line; writes, placement and the removal at landing; the housekeeping step and the reader;
  the shipped text. That is under each size mark, and no part is useful to a user without the first two.

## Class

**Heavy.** A real design had to be written before work could start, and it is composed from what ARC has: entry lists,
the project view, session orientation and housekeeping. Nothing in it is invented.

---

## Carried for the split: the recommender

This section is the earlier draft's design for the half that leaves, unchanged, so that the cut moves it whole.
`next-work-recommender` re-derives it against the store and `work-item-relations`. Where it says "goal source" or
"target", read the project document: entries in order, each with a reason and the units that deliver it.

Also for that unit, from the hand-kept plan:

- a stance on what to favor, which there is finishing verified open work before starting new heavy work;
- a limit on how many units run at once, and lanes for Errands, as inputs to its capacity mode;
- the two questions it has to answer: what should start beside what is in motion, and whether anything could be moving
  that is not;
- offering paused work that can resume, and pauses open to takers (inbound entry `f121cc42`);
- a value counterpart to `Class` (inbound entry `ee8b8df8`): `Class` prices what work costs, and nothing records what it
  buys. A coarse leverage value recorded beside `Class` at classification, such as core, multiplier or comfort, lets
  heavy work of low leverage be questioned when it is picked;
- inputs from the lifecycle view (inbound entry `2c035270`): `readLifecycleView` returns each unit's owner, cohort,
  dependencies, priority, `Class` and pause, and the `--json` facts of `arc status --project` carry none of them. The
  Inputs table below still names the readiness composition;
- the point at which each dependency holds, which is activation, a named task or landing, read from
  `work-item-relations`' typed edges once they exist and never from a person's order (inbound entry `67edc3df`);
- a recheck of what rested on privacy (inbound entry `c4477e1d`): the text below calls the personal document
  unpublished, and it narrates where a person's order and the project's differ on that footing.

### The gap when the work in motion is occupied

The same gap opens when the work in motion is occupied or blocked. On 2026-10-11 `seam-record-kinds` was the only
work unit in motion, with `storage-ref-backend` and `storage-projection` blocked on it, and `arc status --project`
reported 111 planned or provisional work units as `ready` — their dependencies met, nothing more: 2 P1, 5 P2, 70 P3,
and 34 with no priority shown. The facts that would narrow that set — a program's "never alongside" exclusions,
each draft's maturity, overlap with in-flight work, the kind of capacity on offer — are prose or judgment, so
finding a good use of spare capacity is an unguided hunt.

### The recommender

Fuses the goal source × personal view (authored intents ⊕ the Errand queue ⊕ in-flight work) × dependency graph ×
`State` × `Priority` into **1–3 reasoned candidates — reasons, not scores**: "X next: on the critical path to
`parallelism-operational`, closes the `agile-parallelism` cohort, unblocks 3." Never a fully ordered backlog
(that re-imports the false precision the prioritization-framework critique warns against), never gates, never
reorders any surface by itself.

#### Over work items

It ranks **work items** — the storage contract's term for a work unit or an Errand. Work units come from the
project's readiness composition and Errands from the person's queue, and the same reasons apply to both: on the path
to a target, feeds the occupied path, touches files an in-flight work unit is about to rewrite, unblocks a held item.

#### The goal source

The recommender reads goals through one source boundary: a goal is a label plus the work units and cohorts that
realize it.

- **Standalone:** `VECTOR.PROJECT`'s targets.
- **Composed with a tracker:** a project whose tracker already holds its goals (initiatives, milestones) reads them
  from there, and ARC keeps no second mutable copy. How a tracker's facts map to a goal belongs to
  `external-pm-composition` (`strategy-pm-composition-evolution.md`: one mutable fact, one authority; standalone and
  composed use both first-class). This work unit keeps the seam, not the mapping.
- **None:** graph-only reasons — priority, dependencies, cohort-completion pull, unblock leverage, exclusions — and
  no claim of direction.

The same boundary is the predicted cut's seam (§ Scope and decomposition seams).

#### Capacity mode

Invoked on demand when the work on the path is occupied or blocked. It takes the kind of capacity on offer —
planning attention, a parallel execution session, or Errand time — and returns one to three candidates across three
lanes, in this order:

1. **Feed the bottleneck:** work that prepares the occupied path's next inputs — a census, re-verifying a later
   member's consumer map against current code, research. Prefer prep that reduces uncertainty without committing
   decisions that depend on an upstream's unfinished shape (Lean's last responsible moment): planning against
   another work unit's draft rather than its finished implementation tends to be redone.
2. **Independent work with float** that passes program exclusions and the overlap read (`assess-parallel-fit`).
3. **Queued Errands.**

"Start nothing new" is a legitimate answer. The grounding is the Theory of Constraints: spare capacity serves the
constraint before it starts unrelated work in progress.

#### The Errand-queue arm

Housekeep may offer a reordering of the person's Errand queue with a reason for each move; on approval it is written
through `arc errand queue set` (`spec-storage-contract.md` D11, from the flip). The recommender itself still writes
nothing: the queue changes only through its own verb, on the person's approval, as the contract has a session and its
person agree on the queue and set it whole. Today's equivalent is reordering execute-bound marks by hand
(`arc user inbox-mark-execute-bound`; `listExecuteBoundInboxEntries` reads them in file order). Too thin to stand as
its own work unit, it is the recommender's reasons applied to the queue at one fire-point.

#### Inputs

The recommender reads typed data only, never scraped Markdown: through `resolveProjectReadinessComposition`
(`lib/status/project-view.ts`) — the composition `seam-status-roadmap` reroutes through the store — or through the
store's typed listings. Each ranking input, where it is read today, and where it comes from after the
cutover:

| Input                                  | Today                                                                                                             | After the cutover          |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------- |
| Priority, cohort, `Depends On`         | on `ProjectReadinessRecord`; absent from the `ProjectReadinessFact` rows that `arc status --project --json` emits | typed listings             |
| `Class`                                | absent: the readiness composition does not read it                                                                | typed listings             |
| Parked                                 | `scheduling: "parked"` on `ProjectReadinessRecord`                                                                | typed listings             |
| Draft maturity                         | draft prose (a `Readiness:` line)                                                                                 | open: a field, or judgment |
| Program exclusions ("never alongside") | cohort prose                                                                                                      | open: data, or judgment    |
| Value / leverage                       | absent (held entry: Add a value/leverage counterpart to `Class`)                                                  | a field beside `Class`     |
| Errand order                           | execute-bound marks in file order (`listExecuteBoundInboxEntries`)                                                | the Errand queue (D11)     |
| Goals                                  | absent                                                                                                            | the goal source            |
| In-flight work and overlap             | the worktree roster (`lib/git/worktree-roster.ts`); `assess-parallel-fit`                                         | unchanged                  |

Reasons are composed by the CLI, as `projectHorizonAdvisory` (`lib/status/project-horizon.ts`) composes each row's
`horizonAdvisory`; the agent adds judgment only over facts still in prose (`strategy-procedure-evolution.md`
Principles 1 and 6).

Derivations the recommender (and the goal-aware render) share: critical-path-to-target over `Depends On` (which needs
a goal), cohort-completion pull, unblock leverage (downstream fan-out). All pure computation — consumes the shipped
`arc status <slug>` state resolver, the roster, and the dependency graph; builds no new stored state.

#### Where it surfaces

First as its own command, invoked on demand (a candidate `arc next --why`). Then session-init's discovery arm (the
"N unblocked P1s" gap), once `seam-locus` and the session-init agenda (`composable-workflows`) settle what
session-init reads and how its result reaches the agent; and as advisory input to `assess-parallel-fit` (which judges
parallel _fit_ today, not goal-progress). Scope divergence is narrated, privately, in the operator's own session —
"the project vector says X; your queue commits `foo` first" — and the resolution stays human. Nothing writes back but
the Errand-queue arm's approved queue write; project state is never shadowed. (The one modest novelty the research
flagged — narrated personal/project divergence — is contained here: `VECTOR.USER` is unpublished, so no
team-legible contradiction surface exists.)

#### Naming

Nothing named for direction ships without goals: with no goal source the recommender is the readiness derivation
plus graph reasons, which § Resolves the settled lean calls insufficient for direction (and § Research grounding's
vocabulary hygiene forbids overclaiming). The predicted cut's member is `next-work-recommender` for that reason.

### Configurability

- **Judgment is customized by method override,** the mechanism every method already carries, not by settings: the
  recommender's prose judgment lands as a method.
- **Tracker composition is the one real variation,** and it is not a new setting: where goals come from follows the
  project's tracker binding (§ The recommender, The goal source).
- **User level:** `VECTOR.USER` is the personalization, held as data. A preference such as session-init offering
  picks unprompted waits on the session-init agenda.

### Research grounding

- **Reasons-not-scores is the mature school** (Kanban pull, Shape Up betting table, RICE/WSJF false-precision
  critique, explainable next-best-action trend). Sharpened: surface 1–3 candidates, never an ordered backlog.

### Priority interaction (watch item)

`Priority` stays authored local urgency; goal-distance is the global lens; the recommender composes both
narratively. Two ranking signals must not fight — if goal-distance in practice subsumes `Priority`, revisit
whether `Priority` weakens to a tiebreaker. Watch, don't pre-solve.

### Dependencies / Coordination

- **`seam-status-roadmap`** — reroutes `resolveProjectReadinessComposition` through the store and has derived views
  read typed listings; the recommender reads its inputs the same way.
- **`external-pm-composition`** — owns how a tracker's goals map onto the goal source; this work unit keeps the seam
  (§ The recommender, The goal source).
- **`inbound-routing-method`** (shipped) — the horizon test lives there as an advisory, never a gate: when a coupled
  entry targets a provisional, P3, or parked work unit, routing tells the Owner the entry will wait there.
  `projectHorizonAdvisory` composes it on each `arc status --project --json` row from the target's lifecycle state,
  priority, and scheduling, and the routing method only shows it. Now/Next targets are its refined input.
- **`seam-locus` and the session-init agenda (`composable-workflows`)** — settle what session-init reads and how its
  result reaches the agent; the discovery-arm surface waits on them.
- **Boundary — `cross-wu-coordination`:** distinct concern, kept distinct: design-time _relatedness_ (pull
  related work in, push refinements back) vs. this WU's pick-time _direction_. Both add reads at planning
  fire-points; neither absorbs the other.
- **Consumes (shipped):** `arc status <slug>` lifecycle-state resolver; the worktree roster; `Depends On` edges and
  their satisfaction as the readiness composition classifies them; `resolveProjectReadinessComposition`;
  `projectHorizonAdvisory`.

---

## For the spec

- The list name the commands take, and where each file is projected.
- Placement on the entry commands (before, after, under an outcome), and adding an entry through `arc route --to`.
- Whether the stored record keeps a unit's UID behind the name a person types (`strategy-storage-evolution.md`,
  Principle 12). Names resolve by current or former name, as `spec-shared-inbox-model.md` § D2.4 resolves a wait.
- That lookup also resolves an open Errand's name, which would let an entry name one.
- How many entries an outcome prints before "N more", and the block's JSON form.
- Where the Direction line sits in `ORIENTATION_SURFACE_ORDER`.
- Where the confirmation date is kept: one date on the document, or `Reviewed` on each entry.
- The removal at landing when its write is refused as changed, and that a landing never fails on it.
- A cohort's state beside an entry, counted from its open members only.
- The text of the day-one line, and of both templates, including the personal one's note on who can read it.
