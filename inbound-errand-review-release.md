## Inbound

### `[ ]` **Decide which looks with findings no longer end a merge given ahead**

- _Shapes:_ `Success Signal, and the merge given ahead's check`
- _Created:_ `2026-12-28`
- _Id:_ `2e05cd40`

- _Observation:_ under `autonomy-levels` a merge given with a queue's approval goes through only on a run that never
  stopped for the person. Its merge command also refuses one where review's record holds a look with findings
  (`spec-autonomy-levels.md`, D3.11), since every such look stops for an ask there. This unit releases rounds that hold
  only fixes, and its first success signal has those runs merge with no ask. Under D3.11 as it stands each of them would
  get a merge ask.
- _Approach:_ settle in this unit's spec which looks with findings no longer end the merge, and what record shows it. A
  look whose complete set was released under the grant's policy is the likely case, and one with a riding finding still
  ends it. Amend D3.11's condition with this unit's build.
- _Captured during:_ the review of `autonomy-levels`' amended spec.

### `[ ]` **Set the count of 352 review-finding stops beside the 19-round sample**

- _Shapes:_ `Review rounds under an Errand's grant, what the policy rests on`
- _Created:_ `2026-12-31`
- _Id:_ `88620c13`

- _Observation:_ the policy for what a grant releases rests on 19 Errand review rounds over two days. A count over the
  sessions of finished design units now covers 824 stops, 352 of them for review findings, more than any other stage.
  Of the 352, 310 got a bare yes, 25 an addition, 8 a question and 8 a change. The table and its method are in
  `evals/results/first-results/`, on the branch `feat/workflow-eval-harness` until it lands.
- _Approach:_ weigh it when the spec restates what the policy rests on. It supports letting more rounds go without an
  ask, with three limits: the stops are design units' and not Errands'; it doesn't split them by the reviewer's grade or
  by fix against decline, which is the line the policy draws; and a stop kept for a rare mistake gets a bare yes until
  the day it matters, so the count is no reason alone to drop one.
- _Captured during:_ publishing the first results of `workflow-eval-harness`.
