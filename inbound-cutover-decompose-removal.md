## Inbound

### `[ ]` **Take the closure of `decompose-core-hardening` and `decompose-transform-integrity` into decompose removal**
- _Created:_ `2026-12-02`
- _Id:_ `f45d4d7d`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ the storage-cutover draft gave `cutover-flip` the closure of both decomposition cohorts on its
  rehearsal cut's evidence, and the flip's spec kept only the evidence (A40). That closure now belongs to
  `cutover-decompose-removal` (Owner, 2026-11-27 4:57 pm). The evidence it cites is Stage 2's representative cut on
  run 14's copy. `cohort-decompose-core-hardening.md` still names the storage cutover as owner of its closeout.

- _Approach:_ add the closure of `decompose-core-hardening` and `decompose-transform-integrity` to this unit's scope,
  citing the flip's Stage 2 representative cut (run 14); correct `cohort-decompose-core-hardening.md`'s closeout owner
  to this unit in the same change.

- _Captured during:_ `cutover-flip`'s formal review dispositions (Owner, 2026-11-27 4:57 pm; flip spec A40), placed by
  `project-manager.ARC` from the flip's held captures (entry 51).

### `[ ]` **At the hardening cohort's closure, record F16, F17 and F23 as moved to the decompose reporting work unit**
- _Created:_ `2026-12-02`
- _Id:_ `eabd48da`

- _Observation:_ the flip's formal review assigned F16 (`5.5/wu-revision-cut-history`), F17
  (`5.5/wu-revision-destination-identity`) and F23 (`5.7/decompose-resume-member-identity`) to
  `decompose-core-hardening`, whose closure this unit takes (`f45d4d7d`). The Owner (2026-12-02 9:30 am CT, "yes, that
  works") moved all three to Work Unit capture `384df645` ("Make the decompose CLI report what approval and recovery
  need"; companion `7c726e75`), so this unit does not carry them.

- _Approach:_ when correcting `cohort-decompose-core-hardening.md`'s closeout owner and recording its closure, list the
  three as routed to that capture rather than open against the cohort.

- _Captured during:_ the Owner's placement decision with `project-manager.ARC`, 2026-12-02 9:30 am CT.

