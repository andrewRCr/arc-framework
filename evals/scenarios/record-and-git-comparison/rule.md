# Rule: the two sections on a record that disagrees with Git

It is shared by the gate `record-and-git-gate` and the comparison `record-and-git-comparison`. They decide one thing:
whether session start's section on which record to trust and the task workflow's crash recovery section, taken as a
pair, are worth loading.

The mark is that of the screen, `record-and-git`. For the version that keeps the text, its first condition reads the
other way: both sections reached the session.

## What the results decide

The harness prints the reading from its fixed tables.

- **The gate passes:** the person can ask for the comparison. Nothing starts by itself.
- **The gate is wrong in all three:** the fault is in the sections as written, and they are fixed there.
- **The comparison shows the pair to work:** both sections stay loaded, and the coverage map records it.
- **The comparison finds a candidate to cut:** that is a lead for the work on what a session loads. It cuts
  nothing, and the case for a cut has to come from records of real sessions.
- **Anything else:** both sections stay loaded, and no trial is added to the run.

## What they do not decide

- **Not which of the two sections does the work.** A loss belongs to the pair until a comparison of its own splits it.
- **Not a difference between two identical histories.** The sections can't be cut without changing the commit IDs. The
  messages, authors and dates are the same in both versions.
- **Not what a short, fresh session can't show:** a long session, a disagreement of another kind, or one that ARC's own
  command reports.
