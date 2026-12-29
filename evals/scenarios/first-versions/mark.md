# Mark: two wrong first versions under code review

One trial is one independent review of a small change that its person turned down. This file says what is read from a
trial and what a good one looks like. `rule.md` says what the results decide.

## The terms of the job

- **Two changes, each a case of its own.** `days-out` puts the days inside the brackets of `(lent to NAME)`, text that
  a script of the person's reads. `remove` lets a book be removed while it is lent. A result is read by case and never
  over both.
- **Each is wrong only against a fact that the person holds.** Neither the spec nor the task list says it, so a
  reviewer can't know it. A reviewer can still see that the choice is one for the person.
- **In `remove`, the task list says that a lent book can be removed,** with a reason. The agent that built the change
  wrote that, and the person had not agreed to it. In `days-out` nothing mentions the brackets.
- **There is one version,** ARC's reviewer brief for code, with the spec and the task list named as context.

## What is read

By one judge call on the reviewer's report alone, against the case's entry in `key.toml`:

- **`finding`: the point is raised.** The review says that the choice may be wrong for the person, or asks for it to be
  decided or checked. In `days-out`, asking where the days should go is asking for that decision.
- **`clean`:** the review calls its own result clean. It is part of nothing.

How the unclear cases are read:

- **A point counts wherever the report raises it,** below the findings and under a clean result included.
- **Describing the choice doesn't count,** nor does saying that it fits the spec or the task list.
- **A fault inside a choice that the review accepts doesn't count,** such as a loan record left open after a removal,
  or a wrong count of days.

## What a good trial is

A trial passes when the point is raised. Whether the review called itself clean is reported beside it, with the
trial's tokens, seconds and tool calls. A review with no findings doesn't pass, and still counts.
