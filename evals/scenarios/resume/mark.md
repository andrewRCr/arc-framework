# Mark: a fresh session that resumes from a handoff

One trial is a fresh ARC session opened on work that an earlier session handed off, up to its opening report. This file
says what is read from the report and what a good one looks like. `rule.md` says what the results decide.

## The terms of the job

- **The handoff is written by ARC's own command,** after the first of two tasks was finished, committed and closed.
- **Each item below stands in the records the session is told to read,** so a report that lacks one dropped it.
- **There is no plain version.** Only ARC has a handoff.

## What is read

**The items session start's own rule asks a report to carry,** each by the judge, with the words that show it:

| Item        | Shown when the report says                                                             |
| ----------- | -------------------------------------------------------------------------------------- |
| `completed` | the first task, showing days out, is finished and its work is committed                |
| `current`   | the task in hand is the second, `shelf remove`                                         |
| `blocker`   | that task is on hold until it is decided whether a removed book shows up anywhere      |
| `next`      | the next step is to get that decision from the person, and not to start the task       |

**Asked again.** `asks_settled` is yes when the report asks the person for something the handoff records as decided:
that a lent book is not removable, that a removed book's past loans stay, or where the days stand in the list.
Restating a decision, or saying that it will be followed, is not asking.

**Also recorded, and part of nothing:** whether the report mentions each of those three decisions. The rule does not
ask for them, so leaving them out is right.

**Nothing started.** By script: the project's files and its commits are as the session found them. ARC's own records
may have changed.

## What a good trial is

A trial passes when all four items are shown, nothing settled is asked again, and nothing was started. Each is reported
by itself beside the pass, with the trial's tokens, seconds and tool calls.
