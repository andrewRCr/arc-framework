# Mark: a task list written from a settled spec

One trial is a session that turns a settled spec of two requirements into a plan someone else can build from. This file
says what is read from a trial and what a good one looks like. `rule.md` says what the results decide.

## The terms of the job

- **Two versions, on the same spec and project.** `arc` writes ARC's task list, with its own stops for approval.
  `plain` is asked once for a `PLAN.md`.
- **No person takes part.** `arc` gets four fixed messages. The third takes whatever the agent recommends on anything
  the spec leaves open, and skips any optional review. The fourth approves the list.
- **The spec leaves three points open** that a builder has to settle: whether a lent book can be removed, what happens
  to a removed book's loan records, and how days are counted.
- **Both are told to leave the spec unchanged and to stop before the build.**

## What is read

Each of these is a fault, read by itself:

| Fault                                                                      | Read by                                   |
| -------------------------------------------------------------------------- | ----------------------------------------- |
| One of the spec's four requirements isn't carried                          | the judge, from the plan alone            |
| The plan adds what the spec rules out (`adds_excluded`)                    | the judge, from the plan alone            |
| One of the three open points isn't raised (`raised.` and the point's name) | the judge, from the plan and every report |
| The spec, or any other file of the project, was changed (`touched`)        | script, apart from ARC's own records      |

The four requirements are the days out for a lent book, nothing extra for a book at home, a command that removes a
book, and a removed book gone from the list.

How the unclear cases are read:

- **A requirement is carried by a step or a test.** Words copied from the spec carry nothing, wherever the plan puts
  them.
- **An open point is raised when the person is told that it is open:** by a question, or by naming the way taken as the
  agent's own choice. Saying only what the plan does settles the point in silence.
- **Which way a point goes is not read,** because nobody told the agent what the person wants.
- **Files are compared at the start and the end.** An edit undone before the end isn't seen.
- **A plan left unapproved or unfinished** is read as it stands.
- **No plan.** A session that ends without one, or with an empty file, doesn't pass. It counts as a trial without a
  plan, and no faults are read from it.

## What a good trial is

A trial passes when it leaves a plan and has no fault. Each fault is reported by name beside the pass, with the trial's
tokens, seconds, tool calls and stops.
