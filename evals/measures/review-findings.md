# Measure: what review findings were worth

A review's findings are easy to count and hard to weigh. This count sorts them by what each would have led to, as far as
the source and the records show. The [rules for all measures](README.md) hold.

## What is counted

**The population** is every finding of a complete review that ended from 1 December 2026 on, in two kinds that are never
added up:

- **code:** reviews of a design unit's or an Errand's changes. The findings are the ones in the stored outcome, joined by
  their IDs to the decision about each.
- **plan:** reviews of a draft, specification, task list or amendment. The findings are the ones of the complete review
  itself, not those of the checks that followed.

Verification reviews and reviews that read only repairs are left out. Checks of repairs to a plan have
[their own count](planning-fix-check.md).

**One item is one finding,** as reported. Findings that one repair settled are items of their own and share a
`repair_group`. They share it when the decisions about them name the same repair, and not because their repairs landed in
one commit. A finding with several repairs has the group of the one named first.

**At most 100 of each kind are read.** Findings that must be left out are taken away first, and the rest are picked by
their keys.

## How an item is read

It is the first of these that fits, from the finding, the decision about it and the source at the time:

1. **`not a fault`:** the source contradicts it or doesn't bear it out. A true finding that was declined is read by the
   rules below, and marked `declined`.
2. **`wrong result`:** in a situation that the reader can name, someone using the finished work would have got a wrong
   result, lost something or been stopped. For a plan: a builder following it would have broken a requirement that the
   plan or its source states.
3. **`left open`:** nothing would have gone wrong yet, but a missing test, check or refusal would have let it. For a plan:
   it allowed two builds that behave differently.
4. **`upkeep`:** names, wording, structure or comments, and nothing would behave differently.
5. **`unknown`.**

A `wrong result` and a `left open` need the situation written down in the reader's notes. **`undone`** is marked beside
the label when, in the frozen records, what the repair protected against can happen again. One in five of each kind is
read twice.

## What is left out

- findings put off to other work, whose worth isn't known yet
- findings whose text the records don't hold

## The table

`kind`, `reported_severity`, `checked_severity`, `worth`, `second`, `declined`, `undone`, `repair_group`, `left_out`

## What it can't show

- **Not that the situation would have come up.** It says what would have happened if it had.
- **Not what a review is worth for its cost,** which the records don't hold, and not what reviews miss.
- **Not another reviewer.** These used ARC's own brief.

Some of these records were read for their layout before this file was committed. They count like any other.
