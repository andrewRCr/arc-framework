# Inbound

## Inbound

### `[ ]` **Label the publication and merge asks as the person's decisions in command output**

- _Shapes:_ `D1.2 — Four kinds of stop, and which a level releases`
- _Created:_ `2026-12-26`
- _Id:_ `3b08a78b`

- _Observation:_ Review commands mark a wait for a person with `awaits`, but the publication ask and the merge asks carry
  no such label, so a driver has to know from the next action that a person must answer. Nineteen status results also name
  no command to run next. A level that releases some stops needs to tell a person's decision from a step the agent takes.
- _Approach:_ Carry the kind of stop on every result that waits for a person, publication and merge included, and give
  each status result that has a next step its command.
- _Captured during:_ `review-orchestration-right-sizing`, after Task 7.6; deferred there by the Owner, 2026-12-26
