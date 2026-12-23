## Description

### `[ ]` **Store a drafting fold's edit before its readiness pass removes the inbound row**

- _Created:_ `2026-12-22`
- _Id:_ `0b33537f`

- _Kind:_ Fix
- _Area:_ Errands and inbox
- _In the personal inbox since:_ `2026-12-15`

- _Observation:_ `draft-design.md`'s readiness paragraph (the owner's planning pass at loop-exit) executes the routing
  binding before re-assessing readiness, and that binding deletes a folded inbound row and saves with `arc save`.
  The draft's stored-edit check runs only later, at its capture step, and projection writes records independently, so
  the row deletion can land while the draft edit is refused or still pending. Spec creation's entry check now confirms
  the edits are stored before removing either kind of source; drafting does not.

- _Approach:_ Apply the stored-edit check before the readiness pass removes any source, and decide whether its
  removals wait for the draft's approved save, as task generation's Finalize does with its late check. Mirror the
  edit in both copies and pin it in `routing-workflow-contract.test.ts`.

- _Captured during:_ the `planning-inbound-checks` Errand's standard-review fix check (deferred finding).
