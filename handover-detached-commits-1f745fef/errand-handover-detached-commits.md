## Description

### `[ ]` **Hold a branchless handover while its detached checkout has unshared commits**

- _Created:_ `2026-12-22`
- _Id:_ `2ce5237a`

- _Kind:_ Fix
- _Area:_ Session start and status
- _In the personal inbox since:_ `2026-12-02`

- _Observation:_ A Planning unit has no work branch, but its detached checkout can hold commits beyond base.
  `arc sync` then publishes the store and reports the branch leg `blocked` (`detached-head`), while the
  person-to-person handover confirmation in `session-handoff.md` and `strategy-team-coordination.md` checks only
  `state.push.result` and the stored Owner. The transfer can be confirmed while the handoff's commit stays in the
  sender's clone. `branchlessSharing` (`lib/work-unit/verbs/unshared-work.ts`) reports no unshared commits without
  reading `HEAD`.

- _Approach:_ treat a detached checkout's commits beyond base as unshared work at handover, or keep the transfer
  pending until the branch leg's block is resolved.

- _Captured during:_ cutover-documentation's integration movement check (finding M1), 2026-12-02.
