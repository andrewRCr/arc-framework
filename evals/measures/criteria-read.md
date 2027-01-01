# Measure: what an independent read of the success criteria adds

At verification, the agent walks a design unit's success criteria and says which are met. ARC then offers a second read
by someone who hasn't seen that walk. This count says in how many units the second read found a criterion unmet that
the walk had passed. The [rules for all measures](README.md) hold.

## What is counted

**The population** is every finished design unit whose stored record holds a verification review by an independent
reader. The records call it `verification` or `criteria`.

**One item is one unit,** read from the first complete review that counted and that covers all of the unit's criteria. A
review done in parts and put together is one. A review of only a part that is merged by itself is listed and not
counted, even where the whole unit's review took over its verdicts. Checks of repairs, and later complete reviews, are
listed and not counted either, because they read what the first one changed. The first one is settled before anyone
looks whether its walk was kept.

## Whose walk it follows

The walk is the one over the same criteria that the verifying session made before the review's report came back, with a
verdict on each. A verdict that it took over from the walk of a part is its own. It is read from that session's own
record, because the stored verification record is written after the review and shows what both found together. The
reviewer's own verdicts are not the walk. A session that built the work is likelier to pass it, so:

- **`fresh`:** the records show that the session that made the walk had committed nothing for the unit before
  verification began. A session that was compacted is still the same one.
- **`built`:** they show that it had.
- **`unknown`:** they show neither.

**The result** is, within each of these, the number of units with at least one criterion overturned, out of the units
counted. The answer is the `fresh` one. The other two stand beside it. It is given as counts and never as a rate,
because fewer than ten finished units hold such a review.

## How an item is read

- **Overturned:** a criterion that the walk passed, and that an accepted finding shows was not met. Each criterion
  counts once, however many findings name it.
- **Other faults:** accepted findings about the work that overturn nothing, by the severity they had after checking.
- **Record only:** accepted findings where the work was right and its wording, evidence or count was not.
- **Rejected:** findings whose recorded decision is to reject them, whatever else the account says.

## What is left out

- units whose walk isn't kept with a verdict for each criterion: `no walk`
- finished units with no such review: `no review`. The records seldom say whether it was offered

## The table

`walk`, `class`, `overturned`, `other_critical`, `other_major`, `other_minor`, `record_only`, `rejected`, `undecided`,
`left_out`

## What it can't show

- **Not how often it will happen.** The units are too few.
- **Not what the first review missed.** Nothing checks that for every unit.
- **Not what declining it costs.** The units without one weren't picked at random.

Some of these records were read for their layout before this file was committed. They count like any other.
