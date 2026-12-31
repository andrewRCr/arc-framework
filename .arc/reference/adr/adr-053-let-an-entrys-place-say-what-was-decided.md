# ADR-053: Let an Entry's Place Say What Was Decided

## Status

Accepted (2026-12-29)

Replaces one clause of [ADR-037][adr-037] and two of [ADR-042][adr-042], named under Decision items 5 and 6.

## Context

Work that someone notices and does not start at once is captured as an entry in a list. Each person has a personal
inbox, and the project shares one. A design unit has a list of entries that shape it, an Errand (a standalone task that
needs no written design) has a description that holds the entry it works on, and each person has an ordered queue of the
entries they mean to run next.

Three things about these lists did not hold up in use:

- **A place did not say what had been decided.** Housekeeping, the pass that empties a personal inbox, could mark an
  entry `Hold` and keep it there. That one flag stood for "not decided", "waiting for something" and "chosen, but not
  yet", and it hid the entry from the count that prompts the next housekeeping. The project inbox was described as part
  of one way of managing projects, so other projects had no place at all for work worth doing later.
- **Nothing brought a decided entry back.** The project inbox showed titles with no reason to care, no kind and nothing
  about what an entry waited for. Nobody could choose from it, and nothing asked whether an old entry still mattered.
- **Two sessions could undo each other's work.** A command wrote what it had decided from a list that another session
  had changed meanwhile, and the store merged the two. An entry could be started and also moved, a queue could take an
  order that nobody chose, and an entry removed by hand left no reason behind.

Housekeeping also stopped before every write and showed the person its whole plan. Most of that plan held nothing to
decide, which hid the few items that did.

Alternatives considered:

- **Keep `Hold` with a clearer meaning.** It would still be one flag for three states.
- **Close old entries automatically.** Age is a prompt. In a study of four Eclipse projects, 10 to 17% of the bugs
  eventually fixed had been open for more than six months.
- **Keep an entry at its review unless someone objects.** Entries arrive faster than they leave. If keeping needs no
  reason and declining does, the list only grows.
- **Set a maximum number of entries.** We found no evidence for a number. The record's size is the real limit.
- **Refuse an unknown area or kind.** Renaming one area would make a whole list unwritable, and checkouts on different
  branches would disagree about it.
- **Compare one entry's version in the store, in place of the whole list's.** It is a new store mechanism. Observing the
  list and trying again gives the same result with the comparison the store already makes.
- **Merge two whole-queue changes.** Merging two orders gives one that nobody chose.
- **Mark an entry as claimed before starting it.** Starting is already the claim. An earlier mark reaches no other clone
  until both are published, and one that nobody acts on hides shared work.
- **Keep a removal's reason in a record of its own, or in a routing receipt.** An older build refuses every list once it
  meets a record path it does not know, and every listing reads every receipt.
- **Keep the stop over the whole plan.** It asks a person to confirm moves that carry no decision.

## Decision

**What a place means**

1. **An entry's place says what has been decided about it, in every project-management mode but `external`.** The
   personal inbox holds what is not decided. The project inbox holds what is worth doing and can run as an Errand,
   whether it is ready or waits. The queue holds what one person will run next, and claims nothing. An open Errand is
   the only claim. A design unit's list holds what shapes that unit. Under `external`, the project's tracker takes the
   project inbox's role. `Hold` is retired: nothing writes it, and an entry that carries it counts as not decided.
2. **An entry carries its own labels.** Its kind is one of ARC's four, `Fix`, `Improve`, `Find out` and `Decide`,
   because each changes what happens next. Its area is from the project's own list. Both guide a reader and neither is
   ever a reason to refuse a write.
3. **An entry says what it waits for, and ARC compares each name with open work.** A name that ARC can check is written
   in backticks: a date, an entry, a design unit, a cohort or an Errand. An entry is ready when it waits for nothing or
   everything it names is over. It is waiting while something it names is open, and needs a look when ARC cannot tell. A
   `Decide` entry is never ready. The queue's next offer passes over an entry that is not ready. A person can still
   start one by naming it.

**How an entry moves on**

4. **A person's answer has a date of its own.** `Created` is the day of capture, and no command changes it. `Reviewed`
   is set only by an act that a person answered for. A project entry that nobody has answered about for 90 days, or the
   number of days the project sets, is due for review. The recommendation is to let it go unless something speaks for
   it, and nothing leaves without an answer. Once the list passes half of the most it can hold, entries that are not yet
   due are reviewed too.
5. **Housekeeping stops on named outcomes, and the agent settles a clear home.** The agent makes a move by itself when
   the record test's four answers are clear and match how the entry was filed, when the target clearly owns the entry,
   and when a design unit nobody has started costs the entry nothing by waiting. A decline, a merge, a split, a new
   design unit and every unclear case go to the person, all in one ask. This replaces ADR-037's clause that the Owner
   decides between an Errand and a design unit at the existing placement stop. The four questions, and every other
   clause, stand.

**How a list is written**

6. **A write lands only on what its decision was read from.** Commands that move, edit, split or remove an entry, or
   that start, link or abandon an Errand, observe the records they decided from. When only the rest of a list changed,
   the command reads again and goes on, up to three times. When the entry itself changed, it leaves the entry and gives
   the version it found. Within one clone this replaces two clauses of ADR-042: item 3's, that an entry edited after a
   start read it also stays in its inbox, and § Operational behavior's, that a queue reference re-ranked after that read
   stays queued. A start now refuses the changed entry, and takes its own reference off whatever its rank. Between
   clones, which meet only at a sync, both clauses still hold.
7. **A change to the whole queue names the queue it replaces.** It refuses when the queue is not as it was listed.
   Conflicts between two clones are kept, and each stays until a change names it as settled.
8. **Housekeeping writes each decision by command and never by saving a list's file.** A saved file is a write of the
   whole list and carries none of these checks. An entry that ARC cannot read is the one exception: no command can name
   it, so its syntax is repaired in the file, and the list is read again before anything is decided from it.
9. **Only an Errand's owner takes an entry back out of it.**
10. **A removal by command has a kind and a reason.** The kind is `declined`, `folded`, `duplicate` or `done`. Both are
    kept in the store's history with the write that removed the entry, and its ID finds them later. A list that others
    read never loses an entry in favor of one that only its owner can see.
11. **A move's receipt goes once it is over 30 days old and its entry is closed,** on the next move that writes to that
    inbox's receipts. Every listing reads every receipt, so they must not grow with a project's history. Adding an entry
    writes none.

## Consequences

### Positive

- A person can choose work from the project inbox: it shows what is ready, what each entry waits for and why each
  matters.
- An entry is asked about at a known age, and one that was declined can be found again with its reason.
- Triage, capture and starts can run at the same time in one clone without losing or duplicating an entry.
- A person is asked once in a triage, about what needs them. The review that follows asks about the entries that are
  due, ten at a time.

### Negative

- Some real work is let go at review and would have to be found again.
- A command can refuse where it used to merge, so its caller reads again and decides again. Rebuilding a queue change
  costs one more read.
- An agent settles moves that a person used to confirm. The report names each with its reasons, afterwards.
- Another clone's change is seen only after a sync, so two people can still start one entry in two clones.
- A list's file can still be saved by hand, and a removal made that way has no reason on record.

### Risks

- Reviews come up in housekeeping, and the reminder to run it follows the personal inbox. A project whose people stop
  capturing or stop housekeeping reviews nothing, though its project inbox still shows what is due.
- A checkout on an older build keeps the new labels as ordinary lines, resets `Created` when it moves an entry, and
  removes entries with no reason on record, until it takes in this change.
- An edit made in another clone more than 30 days after a move can bring an entry back with nothing to show that it
  moved, and it is then triaged twice.

---

[adr-037]: adr-037-decide-errand-boundary-by-record-test.md
[adr-042]: adr-042-store-the-errand-as-a-work-item.md
