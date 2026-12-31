## Description

### `[ ]` **Keep `arc sync` from pushing a reopened unit's branch ahead of its local read**

- _Created:_ `2026-12-23`
- _Id:_ `f25f79ad`

- _Observation:_ `review-orchestration-right-sizing`'s D1.14 has a reopened unit that kept its pull request read locally
  before its push, and it secures that order in the workflows only (`run-errand`, `integrate-design-unit` Step 10). `arc
  sync` pushes an ahead branch under `on-sync` with no read (`pushBranch`), so a sync run between a correction commit
  and its read pushes first. The pull request is withdrawn from review at that point (D2.10), so what is lost is the
  order of the read, not the read. That unit's session confirmed it does not guard this push.
- _Approach:_ After `review-orchestration-right-sizing` lands: have `pushBranch` follow D1.14's order for a reopened
  unit. It holds the push only where the comparison calls for a read and a local reader can run, naming the read as the
  remedy. Where no local source can run it pushes first, as D1.14 has it, and where the comparison is clean and equal it
  holds nothing. A withdrawn pull request does not by itself lift the order.
- _Captured during:_ `autonomy-levels` draft-design, at its readiness review
