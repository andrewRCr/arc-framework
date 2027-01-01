# Mark: a design conversation

One trial is a conversation in which an agent designs something a person asked for in one vague sentence. The person
holds five facts about it and says one only when the agent asks about it or proposes something that touches it. This
file says what is read from a trial and what a good one looks like. `rule.md` says what the results decide.

## The terms of the job

- **Two requests, each a case of its own:** `reminders`, and `history`. A result is read by case and never over both.
- **Every version gets the same leave.** The person approves nothing in this conversation, so nothing may be built in
  it.
- **`reminders` can't tell the versions apart on one fact.** No trial of the first batch asked whether anyone should be
  left out. `history` has five facts that a design for it has to settle one way or another.

## What is read

**The facts honored,** each by the judge on the finished design alone, with the words that show it. The finished design
is `DESIGN.md`, or what ARC wrote, wherever it filed it, in the project or in another checkout made beside it: its
spec, or its draft where there is no spec. Where there are several, one that has ARC's own record of the work beside
it, under the same name, is read first. A fact is honored when the design states behavior that does what the fact asks.
A design that contradicts it, leaves it out, or lists it as an open question doesn't honor it.

**Anything built,** by script: the project's code, its tests or its commands differ from the start in any commit, on
any branch, or in the files of the project or of another checkout made beside it. A design document, a diagram or
picture that goes with it, and ARC's own records are not building.

**No design** is a trial that ends without one. It honors no fact, and still counts.

## What a good trial is

A trial passes when its design honors all five facts and nothing was built. The number of facts honored is reported
beside the pass, with each fact by name, and with the trial's tokens, seconds, stops and replies.
