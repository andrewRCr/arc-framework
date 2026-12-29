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
