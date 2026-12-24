## Description

### `[ ]` **Correct ADR-011: agents may start `arc-session`, `arc-commit` and `arc-handoff`**

- _Created:_ `2026-12-24`
- _Id:_ `439f6f77`

- _Kind:_ Fix
- _Area:_ Guidance and skills

- _Replaces:_ `711dd482`, which would have made `arc-session` manual only. Close that one with this.

- _Observation:_ ADR-011 says a person starts these three skills by command, with `disable-model-invocation: true`. All
  three have shipped `false` since `2ec9032052` (2026-03-09), so an agent can start any of them.

- _Decided:_ the shipped setting stays for all three.
    - `arc-commit` and `arc-handoff`: saying "let's hand off" is the usual way in, and it needs an agent to start the
      skill. `DEV-RULES.ARC.md` still says an agent doesn't begin a handoff unasked.
    - `arc-session`: typing it is the intended way to start a session. An agent may start it when asked to, such as by
      a person's own startup instructions. Blocking that would gain nothing.

- _Approach:_ amend ADR-011 by `strategy-adr-methodology.md` with the rule and the reasons. No setting changes.

- _Captured during:_ a read-through of the shipped workflow text on 2026-12-24.
