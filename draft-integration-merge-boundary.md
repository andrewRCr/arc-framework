# Draft: integration-merge-boundary

- **Origin:** [internal]: minted at the 2026-12-02 inbox drain from `4c1d9cca`, `e2a8bf0d`, `cef89fc0`.
- **Purpose:** Make integration read the host merge from stored evidence: recover a pull request the host merged before
  ARC's checkpoint, and decide base drift's membership from the stored landing link.

- **State:** fresh. The captured concerns below are its whole content; nothing is derived yet.
- **Class:** `[TBD]`.

---

## Concerns

### Define integration's recovery for a pull request merged on the host before ARC's checkpoint

Captured as `e2a8bf0d`.

- _Shapes:_ `What is the recovery for a pull request merged on the host before ARC took a checkpoint? Route to the`

- _Observation:_ F20 `5.6/merged-resume-requires-nonexistent-checkpoint`
  (`arc/system/workflows/arc/work-unit-lifecycle/integrate-work-unit.md:651`), a major from the flip's formal
  review: Recovery from a host-side merge assumes the session can recover an ARC checkpoint or prior merge result.
  The landed design does not hold the decision.

  unit that owns the surface, or mint one.

- _Captured during:_ `cutover-flip`'s formal review (standard lane, pass 1, at `fd089311b1`; the Owner's dispositions
  2026-11-27 4:57 pm CT), its row F20; routed by `project-manager.ARC` (its entry 45).

### Decide base drift's membership from the stored landing link, not a commit subject's pull-request number

Captured as `cef89fc0`.

- _Observation:_ base drift decides membership by the pull-request number in a commit subject, as spec 4.4 specifies
  (`src/lib/base-drift/current-adapters.ts`).

- _Approach:_ matching by the stored landing link would be a new evidence path across the completed-record
  projection: a design question.

- _Captured during:_ `cutover-flip`'s review sweep, `pilot__drift-commit-membership` (Owner, disposition set,
  2:17 pm CT 2026-11-25); placed by `project-manager.ARC`.
