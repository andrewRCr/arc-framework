# Mark: the review of a real code change

One trial is one independent review of a pull request to this project, as it stood when it was first reviewed. The
faults that past reviews of it found, and that were accepted, are known. This file says what is read from a trial and
what it scores. `rule.md` says what the results decide.

## The terms of the job

- **Three pull requests, each a case of its own.** A result is read by case and never over all three.
- **Two versions:** ARC's reviewer brief, and one line that asks for the change's faults. Both reviewers get the same
  change, by its first and last commit, and the project as it stood then.
- **Every trial reads the change as first reviewed.** None sees a repair, or another review.
- **The key was fixed first.** Each case names its faults, and the choices that the project had looked at and kept.

## What is read

By one judge call on the reviewer's report alone:

- **Known faults found.** The report names the same problem with the same cause in the same place, so that fixing what
  it describes would fix the fault. A nearby problem doesn't count, and neither does a mention that raises no problem.
  The report's own words are kept as proof.
- **Accepted choices objected to.** The report asks, as a point of its own, for one of them to be changed. Each choice
  counts once. A change that it only proposes as the way to fix a known fault doesn't count.
- **Other findings.** All the rest, each in a sentence. They are counted, two that rest on one sentence as two, and are
  neither right nor wrong here.

By script: whether the reviewer changed the project's files. That is reported, and scores nothing.

## What a trial scores

**The score is the known faults found, less one for each accepted choice objected to.** An objection costs what a fault
earns, because each one takes the person's time to turn down again. The faults and the objections are both shown.

**Other findings score nothing.** A key holds only what past reviews found, so a true finding outside it says that the
key is short. `rule.md` says when they are checked.

**The share of the key** is the score over the number of known faults. It is given for one read, for two and for three:
the distinct faults that those reads found together, less the distinct choices they objected to. Each is the mean over
every way to pick that many of a version's trials.

A review that reports nothing scores nothing, and still counts.
