## Description

### `[ ]` **Weigh each review finding's trigger in real use, and accept contrived cases instead of fixing or capturing them**
- _Created:_ `2026-12-17`
- _Id:_ `5678ae88`

- _Observation:_ `review-triage.md` already asks a session to weigh how likely a finding's case is in real use, yet from
  2026-12-10 to 12-17 code reviews accepted about 7% of findings and deferred 16%, each deferral becoming an inbox
  capture. Its tiebreak ("When unsure, say so and recommend the fix") favors fixing; severe harm is read to cover races
  that only a process already able to write the checkout could cause; findings asks show no trigger or likelihood, so
  an approval cannot see them; and every deferral becomes a capture. The Owner put the corrected rule in working memory
  on 2026-12-17 (3:20 pm CT, "yes, agreed as proposed"); this moves it into the methods.

- _Approach:_ in `review-triage.md`'s disposition weighing and `planning-review.md`'s leave-to-the-build rule, give each
  valid finding in a findings ask its trigger and a class: seen (it happened, or stored data holds the shape), normal
  use, unusual (a hand edit, an odd configuration, a crash at a bad moment) or contrived (another process acting inside
  one command's window, an input shape ARC never writes and nothing stores, several unusual conditions at once).
  Recommend by class: seen or normal use, fix; unusual, fix smaller or accept unless the fix is a line or two;
  contrived, accept. Limit the severe-harm override to lost saved work or commits, a durable record silently wrong, or
  authority passing to someone who did not already have it, answered by the smallest fix that fails closed. Require a
  seen or normal-use trigger for a fix that adds a rule, state or guard layer. Replace the fix tiebreak for unusual and
  contrived triggers with naming the uncertainty and recommending accept. Make a deferred finding an inbox capture only
  when it names an observed failure, stored data that holds it, or lost work. If it stays small, also ask reviewers to
  state each finding's trigger in the rubric's finding requirements. The working-memory entry it replaces is removed
  at the merge.

- _Files:_ `packages/arc-framework/arc/system/methods/review-triage.md` and `planning-review.md`, with their `.arc/`
  copies; the rubric's finding requirements only if the change stays small.

- _Captured during:_ `project-manager.ARC`, the Owner's question about review volume and the held Errand backlog,
  2026-12-17.
