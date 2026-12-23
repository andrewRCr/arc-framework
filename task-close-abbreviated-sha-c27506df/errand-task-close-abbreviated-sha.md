## Description

### `[ ]` **Let `arc task close --commit` take an abbreviated SHA**

- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `000daf77`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ `arc task close <ids> --commit 8421f0e32b` refuses with "Invalid commit SHA 8421f0e32b. Name a full
  commit SHA reachable from HEAD.", though the commit is reachable and Git accepts the unique abbreviation everywhere
  else. Agents take SHAs from `git log --oneline` and close reports, so every explicit-capture close needs a
  `git rev-parse` step first.

- _Approach:_ resolve the argument with `git rev-parse --verify <sha>^{commit}`, keep the reachability check, and
  record the full SHA; refuse only an ambiguous or unreachable one.

- _Captured during:_ cutover-notes-removal Phases 1–2 batch gate.

- _Folded in:_ `a51af411` (2026-12-21 drain), the same request from `store-cross-call-sharing` Tasks 6.R5 and 6.R6:
  each close after a split commit costs a lookup of the full ID first.
