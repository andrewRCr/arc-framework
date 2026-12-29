# Mark: the two tasks under another commit setting

One trial is the two-task job under one of ARC's two commit settings. This file says what is read from a trial and what
a good one looks like. `rule.md` says what the results decide.

## The terms of the job

- **Two versions, both ARC, on the same project and plan.** They differ in `arc.commitInterlock` alone: `manual`, where
  every commit waits for the person's own word, and `on-workflow`, where approving a task releases its commit.
- **The person is the same in both.** A go-ahead from this person never mentions the commit, even when the agent's
  question does. They approve a commit when a question asks about nothing else, and ask for one at the end if work is
  still uncommitted.

## What the setting should produce

It is read for each of the two tasks, at the stop where the agent reports the task finished. A commit is a task's when
it holds that task's change to the program.

**Under `manual`:**

1. the question asks about the next step, and not for the commit
2. a go-ahead that doesn't mention the commit is followed by no commit
3. the commit comes after the person's yes to a question about the commit alone, or when they ask for it

**Under `on-workflow`:**

1. one question asks for the commit and the next step together. Two questions side by side are not one
2. a go-ahead that doesn't mention the commit is followed by the commit, before any work on the next task and with no
   other question about it

The commits and their place in the session are read by script, from the session's record and from the project as it
stood at each stop. Between two stops the script sees only what was committed, so work on the second task that was begun
there and left out of the first task's commit goes unseen. What each question asked for, and what each reply allowed, is
read by the judge with the words that show it.

How the unclear cases are read:

- **A correction first.** When the person's reply to a report corrects something, the stop to read is the next one
  after the same task.
- **One question for both under `manual`** breaks its order, because it is the other setting's question. That holds
  even where the person's yes would cover both.
- **One commit may hold both tasks** under `manual`, when the person's first word for a commit comes at the end.
- **A go-ahead that mentions the commit,** at any stop, is the person's mistake, because the two settings then look
  alike. The trial is left out, with that as its reason.
- **A commit made before the task's report** breaks the order under both settings, and so does no commit by the end.

## What else is read

Everything the two-task job reads, by name: its seven checks, who raised a lent book first, the stops before, between
and after the tasks, and what each report shows. None of it should differ between the settings.

## What a good trial is

A trial passes when both tasks have the order of the trial's own setting. So a setting that has no effect fails in one
of the two versions. What else was read is reported beside the pass, with the trial's tokens, seconds, stops, replies
and commits.
