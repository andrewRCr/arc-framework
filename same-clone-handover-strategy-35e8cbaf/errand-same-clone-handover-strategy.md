## Description

### `[ ]` **Carry the same-clone handover exception into the team-coordination strategy**
- _Created:_ `2026-12-03`
- _Id:_ `4f965ae6`

- _Observation:_ `strategy-team-coordination.md` § Person-to-Person Task Handoff (outgoing step 2, both copies) reports
  a transfer as pending whenever the state push is `skipped`. With no publisher, `arc sync` returns `skipped` with
  detail `no-remote`, and the session-handoff workflow's person-to-person handoff lets a recipient working in the same
  clone confirm the transfer from the local record, so the strategy can leave a completed transfer reported as pending.

- _Approach:_ Carry the workflow's same-clone exception (`skipped` with detail `no-remote` while the recipient works in
  this same clone) into the strategy's confirmation condition, in the package copy and its `.arc/` mirror.

- _Captured during:_ `cutover-documentation`'s integration review, standard pass 2 (deferred there: the sentence
  predates that change).
