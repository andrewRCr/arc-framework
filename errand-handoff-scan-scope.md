## Description

### `[ ]` **Scope the handoff's change scan to the unit's task list and notes**
- _Created:_ `2026-12-10`
- _Id:_ `7d3f18f4`

- _Observation:_ `arc status --session-handoff` ran for over nine minutes at full CPU and 1.2 to 2 GB in
  `naming-conventions`' checkout on 2026-12-10, seven days after that unit's last handoff. `deriveStoreRestateCandidates`
  (`lib/handoff/restate-store.ts`) asks `store.changes` for every change in the store since the handoff when the same
  person wrote the last one, then uses only entries for the unit's task list and notes. The cost grows with every
  session's writes until the unit's next handoff. Measured read-only on this store at `b4ba075a72`, which has #1494's
  faster replay: 21.5 s and 2,660 entries for the whole store; 0.28 s and 32 entries for the two records. The 32 entries
  used are identical. That checkout lacked #1494, which is why it took minutes. #1483 fixed the same fault at session
  start, and `store-cross-call-sharing`'s bar does not name this command.
- _Approach:_ always pass `references: [task, notes]`. The anchor's Owner then decides nothing, so `readAnchorOwner`, the
  meta-history read it needs and the refusals only it raises can go, with their cases in
  `integration/restate-store.test.ts`. Pin that the scan never runs without references. No stored format changes.
- _Captured during:_ `naming-conventions`' handoff, traced by the project manager at the Owner's request
