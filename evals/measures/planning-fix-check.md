# Measure: what a planning fix check found, and whether the repair had caused it

A complete review of a plan is followed by fix checks, each of which reads the repairs made since the look before it.
This count says how often one found something that mattered, and how often a repair was what had gone wrong. The
[rules for all measures](README.md) hold.

## What is counted

**The population** is every fix check in the stored review records of drafts, specifications, task lists and amendments,
of every design unit, finished or not. The kind of plan is the activity that the record names.

**One item is one round:** one look at the repairs made since the last look. One review with three rounds, of which one
found something, can be read as one in one, one in three, or one finding in three rounds. The round is the unit because
it is what ARC asks the person to pay for, and what a rule about stopping would skip.

- A round's key is the record's file name and the round's own name in its report. The records number their passes from
  one again after a plan went back to drafting, so a pass's number is no key.
- A round done in parts is one item. A round that was run again because the first run didn't count is one item, read
  from the run that did.

## How an item is read

- **It found something that mattered** when at least one of its findings was critical or major after it was checked
  against the source. That holds even if the repair was declined. A finding that was refuted doesn't count. Where some
  findings have no severity after checking, one other that is critical or major settles it. Where none is, the round is
  left out.
- **What caused each such finding** is the first of these that fits:
    1. `repair`: a repair to this plan brought it in, by its own words or by what they made untrue elsewhere. It doesn't
       matter which review or check the repair followed, or whether a later complete review read it too
    2. `elsewhere`: something outside the plan had changed
    3. `before`: it was in the plan as drafted
    4. `unknown`: the record says only where the fault stands, or nothing
- The cause is read from the kept versions of the text, back to the one that first holds the fault. Where they aren't
  kept, the record's account settles it if it names what changed.

**Two rates are published, both over all rounds counted:** the rounds that found something that mattered, and the rounds
where a repair had caused at least one such finding. Both are also given for first rounds and for later ones, and by
kind of plan. Rounds whose only such findings are `unknown` are shown beside the second.

## What is left out

- rounds whose record doesn't say what was found, or leaves open whether any of it was critical or major. A round that
  the record calls clean is counted, as having found nothing
- complete reviews that no fix check followed: `no round`

## The table

`plan_kind`, `round`, `critical`, `major`, `minor`, `reported_critical_or_major`, `from_repair`, `from_before`,
`from_elsewhere`, `cause_unknown`, `left_out`. The four causes count critical and major findings.

## What it can't show

- **Not whether a fix check is worth its cost.** That needs trials with and without one.
- **Not what a round missed.**

Some of these records were read for their layout before this file was committed. Their rounds count like any other.
