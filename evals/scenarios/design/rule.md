# Rule: a design conversation

It decides one thing: whether ARC's design conversation earns its length. The rule was fixed before the first batch and
fired in it. It has been held since then, until this job runs on a second request.

## What the results decide

ARC's trials are set against the trials of the plain agent told to ask, each against each, on the second request,
`history`.

- **No ARC trial honors more facts than any trial of the plain agent told to ask:** the held rule stands. ARC's
  conversation is shortened to what the plain agent did.
- **Every ARC trial honors more facts than every one of theirs:** the held rule is dropped. The conversation finds what
  one instruction to ask doesn't.
- **Anything else:** the result is a lead and the rule stays held. No trial is added to the run.

**The plain agent told to ask can reach all five facts.** Then no version can do better, and the job can only make the
rule fire or give a lead. The account says so when it happens.

The first batch's trials on `reminders` are shown beside the result as a lead, with the reading they had.

## What they do not decide

- **Not what else the conversation is for.** A design that records its choices and their reasons may be worth its
  length to the person who reads it later. Nothing here measures that.
- **Not a large or a risky design.** Both requests are for a small program with one user.
- **The plain agent with no instruction to ask** prices what asking adds. It decides nothing by itself.
