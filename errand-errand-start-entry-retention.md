## Description

### `[ ]` **Say when an Errand start leaves its inbox entry or queue reference in place**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `d104a9b9`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ `run-errand.md` § Launch mode (both copies) says a full-protection start moves the entry into the
  Errand's description and off the queue, and a partial start takes it off the queue. A start removes what it takes at
  the version it read (`prepareErrandAdoption`), and the merge keeps a changed member (`chooseEntries`): under full
  protection an entry edited after the read stays in its inbox, a reference re-ranked after the read stays queued in
  either mode, and a refused partial queue write (`completePartialQueueDrop`) leaves the reference queued. ADR-042
  § Operational behavior and `strategy-work-organization.md` § Entry path state these cases.

- _Approach:_ name the cases in Launch mode, and check `drain-inbox.md`'s queue reconciliation against them.

- _Captured during:_ `cutover-documentation` verification, fix check round 4.
