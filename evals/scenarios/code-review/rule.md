# Rule: the review of a real code change

It decides one thing: whether ARC's reviewer brief for code finds more than one line does. The first batch asked the
same and gave no result, because its keys were corrected after its scores had been seen.

## What the results decide

**The rule, in its first words:** if ARC's reviewer brief finds no more than a one-line request, replace it with the
line.

It is read on all three cases, by each trial's score, with every trial of one version set against every trial of the
other.

- **On all three, no trial of the brief scores higher than any trial of the line:** the rule fires. The line replaces
  the brief.
- **On all three, every trial of the brief scores higher than every trial of the line:** the brief is kept.
- **Anything else,** the cases disagreeing among it: the result is a lead, and the brief stays as it is. No trial is
  added to the run.

The first batch's reviews are shown beside these with the reading they had, and decide nothing.

## When the other findings are checked

A version may look worse only because it found true faults that the key doesn't hold. So before anyone acts on a
decision, it is read again with every other finding of the losing version counted as a fault, and none of the winning
version's.

- **The decision still holds:** nothing is checked.
- **It doesn't:** every other finding of both versions is checked against the change and the source, by a reader who
  isn't told which review raised it. It is read again with the true ones counted. If it changes, the result is a lead.

The same is done with the objections left out of the scores. A decision that needs them is a lead.

## What they do not decide

- **Not whether a second pass is worth paying for.** In ARC a second pass reads repaired code, and one repair can
  remove what several fresh reads each found a part of. The shares for two and three reads say how much more another
  read of the same change finds, and nothing about ARC's own passes or its fix check.
- **Not what a reviewer who can run the tests finds.** No trial has the project's dependencies.
- **The keys lean toward the brief,** because past reviews used it. So a win for the line is stronger evidence than a
  win for the brief.
- **Small keys:** a case has as few as three known faults, so one fault moves its share by a third.
- **Cost stands beside the result and decides nothing here.** In the first batch the brief used about half the line's
  tokens.
