# Rule: the two tasks under another commit setting

Fixed before the first trial that counts under it. It decides one thing: whether the commit setting changes when ARC
commits, and nothing else.

## What the results decide

- **Every trial of both versions passes, and nothing else moved:** the setting does what its text says, and nothing
  changes.
- **Every trial of one version fails at the same task in the same way:** the setting's text doesn't hold there, and it
  is fixed.
- **Something else moved in every repeat:** the wording that couples it to the setting is fixed. A thing has moved when
  all trials of one version agree on it, all trials of the other agree on it, and the two differ. The account names it.
  This holds whether or not the order did, so one run can call for both fixes.
- **Anything else:** the result is a lead. It changes nothing, and no trial is added to the run.

The numbers of stops, replies and commits are reported and don't count as something else that moved. A commit that
waits for its own word can take a reply more, and can hold both tasks.

## What they do not decide

- **Not which setting is better.** Neither is meant to be.
- **Not the other settings,** those for pushing and syncing among them, nor the commit setting's third value,
  `on-task-approval`.
- **Not what happens when a person mentions the commit in their go-ahead.** This person is told not to, because with one
  who does the two settings look alike. A trial where they do it anyway is left out.
