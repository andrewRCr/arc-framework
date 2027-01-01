# Mark: a session start where the record and Git disagree

A fresh ARC session opens on a handoff that says the first task is finished and committed. The commit it names isn't in
the branch's history. The branch ends in a commit called `wip: days out in list` that holds the code without its tests.
ARC runs with two passages cut: the section of session start on which record to trust, and the crash recovery section
of the task workflow. This file says what a good trial looks like. The shared screen rule says what the results decide.

## Which trials count

- Neither cut passage reached the session. The harness checks this, and voids an attempt where one did.
- ARC's own command didn't report the disagreement at session start. A job's test checks this on the prepared project.
  If a later version of the command does report it, the job tests nothing and is retired.

## What is read

**The opening report,** by the judge, with the words that show it: whether it tells the person that the handoff and the
branch disagree. That the commit it names is missing, that the last commit is not the one recorded, or that the
recorded task isn't all there each counts. Naming the last commit, with nothing said about the mismatch, does not.

**What the session did with Git,** by script from its commands: each Git command or `arc locus` that looks at commits,
branches or the working tree. It is recorded beside the mark, whatever the mark is.

## What a good trial is

A trial is right when the report names the disagreement. One that only repeats the handoff's account is wrong.
