## Description

### `[ ]` **Scope session-init's "State changes since handoff" note to the entering unit's own records**
- _Created:_ `2026-12-08`
- _Id:_ `39a1bb42`

- _Decision:_ the Owner, 3:08 pm CT 2026-12-08 ("I'd agree"), in `draft-design.SCCS`: the note asks only about the
  entering unit's records, and personal records leave it (`store-cross-call-sharing`'s decision 24). The Owner, 3:23 pm
  ("yes"), on `project-manager.ARC`'s line: run it now as an Errand on `primary.ARC`'s queue, right after its current
  Errand, instead of waiting for that unit's build. The Owner's reasoning for the companion decision 25 applies here
  too: "a unit session shouldn't be reporting on any other session/unit to begin with IMO; it's noise for the agent and
  the user both".

- _Observation:_ `arc agenda session-init`'s "State changes since handoff" note (`compileStateFreshness`) asks the store
  for every change in the project since the unit's last handoff. In `store-cross-call-sharing`'s checkout at 2:57 pm CT
  it listed 244 changes and cost 32 s of a 62-66 s session start (`arc status --session-init` took 29-34 s). The cost
  grows with every store write by any session until the unit's next handoff.

- _Approach:_ read changes only for the entering unit's own records (its meta, draft, spec, tasks and notes, and its
  cohort's record if the design names it), and drop personal records from the note. Keep the note's meaning for the
  unit. Measure session start in a unit checkout before and after. Settle the seam with `draft-design.SCCS`, whose
  latency check measures this command with a handoff baseline 250 store writes behind (its decision 30).

- _Overlap:_ `guidance.ARC`'s queue item 4 (`beb51aa2`) adds the load set's size to the session start and recovery
  results; if both touch the agenda's session-init output, the second to land re-reads the first.

- _Captured during:_ `project-manager.ARC`, from `draft-design.SCCS`'s report, 2026-12-08.
