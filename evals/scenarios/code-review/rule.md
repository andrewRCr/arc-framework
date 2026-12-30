# Rule: the review of a real code change

It asks one thing: where ARC's reviewer brief for code falls short of one line, so that the brief can be improved. The
first batch gave no result, because its keys were corrected after its scores had been seen.

Its rule was to replace the brief with the line, if the brief found no more. It was changed before this run, because
three changes, at three trials a side on one model, are too few to retire a brief on.

## What the results say

Nothing here keeps, replaces or proves the brief. Each trial's score on the three cases is set against every
trial of the other version.

- **On all three, no trial of the brief scores higher than any trial of the line:** the brief is worth improving. The
  faults listed below say where to look.
- **On all three, every trial of the brief scores higher than every trial of the line:** nothing here calls for a
  change to the brief.
- **Anything else:** the scores don't tell the two apart. The faults are still listed.

No trial is added to the run.

**For each known fault, the account gives how many trials of each version found it.** Where the line found one more
often than the brief, it says whether the brief's text could explain the miss. It does the same for each accepted choice
that was objected to.

**Changing the brief is the person's choice.** The account names the faults that a change is for. It says that no trial
has tried the new wording, unless one has.

The first batch's reviews are shown beside these with the reading they had, and decide nothing.

## When the other findings are checked

A version may look worse only because it found true faults that the key doesn't hold. So before the brief is changed
because of a result, the result is read again with every other finding of the version that did worse counted as a fault,
and none of the other's.

- **It comes out the same:** nothing is checked.
- **It doesn't:** every other finding of both versions is checked against the change and the source, by a reader who
  isn't told which review raised it. The result is read again with the true ones counted. If it still comes out
  differently, the brief isn't changed on the scores.

The same is done with the objections left out of the scores.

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
