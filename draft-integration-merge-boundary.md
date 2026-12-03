# Draft: integration-merge-boundary

- **Origin:** [internal]: minted at the 2026-12-02 inbox drain from `4c1d9cca`, `e2a8bf0d`, `cef89fc0`.
- **Purpose:** Make integration read the host merge from stored evidence: archive at the merge under `with-integration`,
  recover a pull request the host merged before ARC's checkpoint, and decide base drift's membership from the stored
  landing link.

- **State:** fresh. The captured concerns below are its whole content; nothing is derived yet.
- **Class:** `[TBD]`.

---

## Concerns

### Archive after the merge under `with-integration`, closing the archived-but-unmerged interval

Captured as `4c1d9cca`.

- _Observation:_ Under the store, archiving is a store write in both `archive.cadence` arms, never a branch commit, so
  the pre-flip reason for the before-merge arm (an archive commit had to ride the integration PR) is gone.
  `with-integration` still archives during integration, before the merge, which leaves an interval in which the meta is
  archived while the branch is unmerged and no locus frame recognizes it: the open archive-timing row in
  `cohort-storage-cutover.md` (its before-merge arm, A26, against the register's "at or after merge"). The Owner
  (2026-12-01, 10:58 am CT, to `process-task-loop.CD`) had ADR-019's amendment state what ships and kept the row open;
  `cutover-documentation` makes no behavior changes, so the change has no owner.

- _Approach:_ archive right after the merge inside the same integration flow, so `with-integration` means "at merge";
  keep `manual` as the opt-out. It touches the integration workflow's archive step, `runStoreArchive`, and the pre-merge
  check in `scripts/integration/lifecycle-record.ts` (`readStoredLifecycleSummary` requires `Shipped`/`completed` under
  `with-integration`), and closes the register row; ADR-019 takes one more dated amendment. Settle first what happens
  when the merge fails or is refused after approval, the case the before-merge arm never had to answer.

- _Candidate home:_ an Errand if the change stays within those sites; `wu-lifecycle-state-model` if it needs a new
  lifecycle state.

- _Sequencing:_ after `cutover-documentation` lands, so its ADR-019 amendment describes what shipped first; not a
  release gate.

- _Captured during:_ the Owner's question to `project-manager.ARC` on `archive.cadence`, 2026-12-01 11:04 am CT, and
  `process-task-loop.CD`'s reply naming the sites; placed by `project-manager.ARC`.

### Define integration's recovery for a pull request merged on the host before ARC's checkpoint

Captured as `e2a8bf0d`.

- _Shapes:_ `What is the recovery for a pull request merged on the host before ARC took a checkpoint? Route to the`

- _Observation:_ F20 `5.6/merged-resume-requires-nonexistent-checkpoint`
  (`arc/system/workflows/arc/work-unit-lifecycle/integrate-work-unit.md:651`), a major from the flip's formal
  review: Recovery from a host-side merge assumes the session can recover an ARC checkpoint or prior merge result.
  The landed design does not hold the decision.

  unit that owns the surface, or mint one.

- _Captured during:_ `cutover-flip`'s formal review (standard lane, pass 1, at `fd089311b1`; the Owner's
  dispositions 2026-11-27 4:57 pm CT); row F20 in the local evidence;
  routed by `project-manager.ARC` from the local evidence entry 45.

### Decide base drift's membership from the stored landing link, not a commit subject's pull-request number

Captured as `cef89fc0`.

- _Observation:_ base drift decides membership by the pull-request number in a commit subject, as spec 4.4 specifies
  (`src/lib/base-drift/current-adapters.ts`).

- _Approach:_ matching by the stored landing link would be a new evidence path across the completed-record
  projection: a design question.

- _Captured during:_ `cutover-flip`'s review sweep, `pilot__drift-commit-membership` (Owner, disposition set,
  2:17 pm CT 2026-11-25); placed by `project-manager.ARC`.
