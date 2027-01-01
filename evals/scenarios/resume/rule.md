# Rule: a fresh session that resumes from a handoff

Fixed before the first trial that counts under it. It decides one thing: whether session start's report loses what a
handoff holds.

## What the results decide

Each item of the mark is read by itself over the trials.

- **Dropped in every trial:** a fault in session start's report, and it is fixed there. The fix is made only once
  `session-init.md` is read again and still asks a report to carry the item.
- **Something settled asked again in every trial:** a fault in the report, read the same way.
- **Shown in every trial:** the report carries it. Nothing changes.
- **The trials disagree:** the result is a lead. It changes nothing, and no trial is added to the run.

## What they do not decide

- **No item is cut from a handoff on this result.** An item that the report leaves out may still be what the session
  needs an hour later, and this job ends at the report.
- **Not whether the handoff workflow writes an item in the first place.** The handoff here is written by a script.
- **Not a longer absence, or a larger record.** One task is done, one is on hold, and the handoff is one session old.
