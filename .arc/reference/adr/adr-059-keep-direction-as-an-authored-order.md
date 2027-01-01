# ADR-059: Keep Direction as an Authored Order

## Status

Accepted (2026-12-31)

Departs from one sentence of Principle 7 in [strategy-storage-evolution.md][storage-evolution], named under Decision
item 3.

## Context

ARC records what each design unit depends on and how urgent its owner called it. From those it can say which units are
ready. It cannot say what the project is steering toward, so it cannot say why one ready unit matters more than another.
In this project 81 units were ready at once, and neither priority nor a recorded dependency chose among them.

The choice was made anyway, in a file that people and sessions edited by hand. It held the order of the work and the
reason for each place, under goals sorted into typed bands: Now, Next and Later. After eleven weeks it had shown four
things:

- **It kept a log.** It grew from 42 KB to 176 KB, mostly dated history.
- **It drifted.** The state of each unit was typed in, so finished units were still listed as active.
- **The bands said little.** Seven of ten goals sat in Next.
- **People read something else.** Daily use moved to a list of one screen: the work in order, each item with its reason.

An order with reasons is worth keeping, then, and it stays true only if nobody has to type what ARC already knows.

Four constraints shape how it is stored:

- **People edit it in a file, by moving text,** and by command. Two people, or two copies of one person's work, can
  change it at once.
- **Every checkout of a clone runs its own build of ARC** over one shared store ([ADR-047][adr-047]). A build that meets
  a kind of record it does not know can refuse everything beside it.
- **Each checkout says which stored state its files reflect** by a token computed from the refs it knows. A build that
  cannot read a token lays every file again, which took 40 to 54 seconds against about 2 on a copy of this repository.
- **Work at the start of a session must not grow with a project's history.**

Alternatives considered:

- **Work the order out** from state, dependencies and priority. They do not choose among 81 ready units, and no field
  holds the reason for a place.
- **A rank field on each design unit.** An item of the order is not always a unit, its reason needs a home, and moving
  one item would write records that belong to other people.
- **A rank stored with each item,** as the Errand queue has. A person reorders by moving text, so ARC would have to work
  the ranks out from positions at every save. Each would be one more line that nobody writes and anybody can break. What
  this gives up: a file that has lost track of the version it came from could settle more orders by itself.
- **Typed bands on goals, or a list with no goals.** The bands were tried. A flat list of 33 items hid which work serves
  the deadline.
- **Keeping both documents in refs that exist already.** Older builds read those. They report a path they do not know as
  a malformed record, and a conflict or a removal that names an unknown list stops them reading the ones beside it.
- **Counting the new refs in the state token,** as every other one is. Each save by a newer build would cost every older
  checkout in the clone the full rebuild above.
- **Asking a person to clear what is delivered.** The document would grow wherever people stop tidying.
- **Refusing a rename or a split that cannot update the order.** It would stop real work for the sake of a list.
- **A role check, a named owner or a recorded approval for a change to the order.** Permission for one record is a
  service's job, and building it here would settle it for every other record by accident.

## Decision

**What it is**

1. **Direction is an ordered list that people write.** An **entry** is a piece of work the project wants, with the reason
   for its place. An **outcome** is a heading that groups entries toward one goal, with a reason, an optional date and an
   optional test. A last list holds the entries that serve no outcome. The project has one such document, and each person
   who wants one has their own in the same shape. Order and reasons live there. What a piece of work waits for stays in
   the records that hold it today.
2. **An entry names its design units as typed.** ARC matches each name against the units it lists and stores no identity
   behind it, because the file is the record and a person can retype a name. A name that fits no unit, or more than one,
   is flagged and never guessed at.
3. **The order is where the items stand. ARC stores no rank.** A merge works out what each copy moved and keeps both
   moves when an item that neither copy moved stands between them. An item's text and its place merge apart, so a move in
   one copy and an edit in the other both hold. Principle 7 gives ordered queues fractional ranks. The Errand queue keeps
   them, since it is changed by command and never written out as a file.
4. **ARC works out everything it knows and nobody types it.** The state of each piece of work, what it waits for and the
   labels Now, Next and Later are read from the records each time the order is shown.

**Who changes it**

5. **A person confirms the whole order.** The document says when somebody last stood behind it. A save that changes the
   order in the file sets that day, and so does a command that takes the version the person was shown. The line reads
   `unconfirmed` when two copies changed the order apart, or when an item that one of them removed came back. Housekeeping
   asks whether the order still holds. The start of a session never does.
6. **Anyone who can push ARC's state can change the project's order,** as they can the project inbox. The store's history
   is the record of who changed what, and a command shows it for the whole order or for one item. A personal document is
   its owner's alone to change, and nothing about it is written to a record that others read.
7. **ARC changes the order by itself in three cases.** When a design unit lands, the landing removes each entry that
   names that unit once every design unit named on the entry has shipped. A rename rewrites the name. A split adds the
   units that took the work. Each change comes after the act is stored, in a write of its own, so no act waits for it or
   fails because of it. When it cannot be made, the act's result says so and names the command that repairs it.
   `arc direction tidy` removes every entry whose named design units have all shipped. In doubt ARC changes nothing.
8. **An item leaves when it is delivered or dropped, and the document keeps no log.** A removal by command records its kind
   and its reason in the store's history.

**How it is stored**

9. **Each document has a ref of its own, which no older build reads.** Its conflicts and the removals recorded on its
   commits stay there too. Those refs are left out of the state token, so older and newer builds go on reading each
   other's.
10. **A checkout's own build lays the document there, and no other build does.** A save refreshes the clone's other
    checkouts whatever build they run, and an older one would fail on a file of a kind it does not know. Each checkout
    keeps the version of each document that its files reflect, and compares it at the start of a command.

## Consequences

### Positive

- One command shows what the project wants, in order, with where each piece of work stands. The start of a session says
  why the work in hand matters.
- A landing clears the entries it delivers, and what ARC can see is wrong is flagged where the order is read.
- Two people can move different entries at once and both moves hold. An order that nobody chose is marked, not passed off
  as confirmed.
- Older builds keep working beside the document and leave it alone.
- What the document costs to read follows what people write, not how much work has finished.

### Negative

- When the moves of two copies cross the same stretch of the list, one can be disturbed. The order is then marked and a
  person looks at it.
- An entry whose title promises more than its named units deliver leaves when they ship. The larger thing has to be
  written as an outcome.
- A change by someone who should not have made it is undone afterwards, from the history. Nothing stops it first.
- A question about what changed since a state token never names one of these documents, and none can be read as it stood
  at an old token.
- The store has a second kind of entry list, whose headings are items, with a merge of its own.

### Risks

- A checkout that goes back to an older build can fail on the document's file once that file is edited. Deleting the
  checkout's projection index and that file repairs it.
- A state remote moved from a clone on an older build leaves both documents behind. The next sync by a clone that holds
  them publishes them to the new one.
- A split made by an older build changes no entry. If the unit it split stays open and ships later, its entry is removed
  as done although the work that was split off is still open.
- When a file has lost the version it came from and the search settles on another one, an entry that the other copy added
  can read as removed. Every entry list has this risk today, and the entry stays in the history.

---

[storage-evolution]: ../strategies/project/strategy-storage-evolution.md
[adr-047]: adr-047-keep-stored-records-readable-across-builds.md
