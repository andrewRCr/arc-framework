# Inbound

## Inbound

### `[ ]` **Keep approved staged Candidate fixes recoverable across compaction**

- _Hold:_ `true`
- _Created:_ `2026-10-11`
- _Hold rationale:_ `candidate-reroot-recovery-frame` is in planning; its owning session takes this at its next
  planning iteration.

- `WU_Target: candidate-reroot-recovery-frame`

- _Shapes:_ Actionable `staged-change` recovery frame and correction-aware compaction load-set continuity.
- _Id:_ `fe1bc7c6`

- _Observation:_ During quality-gate-hooks standard review fixes on 2026-10-10, an approved disposition and pending
  review-fix authority existed, HEAD remained `d2361e0a52aad5a822888b92fb44bf85d5694d62`, and all 28 dirty paths matched
  the seed. With the fixes staged, `arc recover audit` returned `locus-unresolved` and `load-set-unresolved`:
  `subject-unresolved: Candidate target requires establish-new-root.` The staged-change branch bypasses the pending
  fix-authority handling in `subject-meta.ts`, so compaction cannot resume verification of the authorized correction.

- _Observation:_ Unstaging those same files without changing their contents restored the prepublication frame and
  `no-open-task` cursor. The exact audit then stopped at `load-set-drift`: the fresh manifest added the owning meta,
  SESSION-NOTES, and prepare-work-unit workflow omitted while the seed's frame was unresolved. Owner direction was
  needed to load that manifest and clear the marker; neither audit was reported as ready.

- _Approach:_ Reuse the planned non-recognizing Candidate transition frame and preserve the owning load set through
  authorized staged corrections. Verify both staged and unstaged representations, pending fix authority, the exact
  seed/audit round trip, successful continuation, and refusal of unrelated drift. Drain against the current design;
  this reproduction is evidence for existing scenarios rather than authority to bypass Candidate or quality checks.

- _Files:_ `packages/arc-framework/src/lib/locus/subject-meta.ts`,
  `packages/arc-framework/src/lib/work-unit/git-candidate-effective-target.ts`, and compaction seed/recovery audit.

- _Captured during:_ quality-gate-hooks prepublication standard pass 1 correction; capture requested 2026-10-10.

- _Additional evidence — 2026-11-07:_ `projection-write-back` reproduced both stops during its approved standard
  pass 2 repairs at `94dd0d6803`. All 27 pending paths matched the seed; three conflict-repair paths were staged.
  Recovery returned `subject-unresolved: Candidate target requires establish-new-root.` Unstaging exactly those
  three paths, without changing working bytes, restored the prepublication frame and `no-open-task` cursor, then
  the exact audit stopped at `load-set-drift`: the fresh set added the meta, SESSION-NOTES, `prepare-work-unit.md`
  and cohort document. The Owner authorized fresh-session re-entry. Neither failed audit was recorded as ready;
  the pending marker was preserved. The same occurrence also supports the held mid-fix-seed capture below.

- _Recurrence evidence:_ `projection-write-back` personal workspace `.internal/prepublication/standard2/` held
  `recovery-after-unstage-stop.json` and the partial-index hook refusal in `conflict-commit.log`; that copy was
  deleted in the 2026-11-10 machine cleanup, and this entry is its record. Recovery and
  packaging were kept separate: temporary retained stashes let the independent commits pass their hooks, with all
  27 file hashes restored exactly. Recurrence capture approved 2026-11-07.

### `[ ]` **Keep a compaction seed taken mid-fix from stopping recovery once the Candidate resolves**

- _Hold:_ `true`
- _Created:_ `2026-10-15`
- _Hold rationale:_ owner adoption — `candidate-reroot-recovery-frame` is in flight at Planning (draft-design); its
  owning session absorbs this. A pulled-forward audit exception was weighed and declined: it covers only this timing,
  changes the seed's format under the storage seam's rewrite, and goes dormant once the frame lands.

- `WU_Target: candidate-reroot-recovery-frame`

- _Shapes:_ Required Scenarios 2 and 3, and the compaction-seed and recovery-audit projection surface.
- _Id:_ `6d2cb85e`

- _Observation:_ observed 2026-10-15 in `seam-lifecycle`: after compaction during Candidate review, recovery stopped
  on load-set drift — "the saved context omits four live work-unit documents". While the effective target is
  `staged-change` or `rerun-checkpoint`, or `changed` or `decision-required` with no pending fix authority,
  `projectCheckoutSubjectMeta` returns unresolved (`subject-unresolved` or `candidate-re-root-required`). The derived
  reader then marks the checkout `unresolved-checkout`, and the seed emitter writes no work unit and only the universal
  seven-entry load set. When the checkout resolves before the audit runs — most likely here because the fix commit
  landed first, and `changed` with pending authority resolves — the fresh set adds exactly the meta, SESSION-NOTES,
  `prepare-work-unit.md`, and the cohort document, and neither existing load-set exception explains it. An audit run
  while the fix is still staged stops differently, on `load-set-unresolved`.

- _Approach:_ give the transition frame the load set the ordinary prepublication frame projects, so a seed taken in
  the frame and an audit taken after the fix commit or the re-root show no drift in either direction; add that
  crossing to the scenarios and test it from both sides.

- _Captured during:_ the 2026-10-15 housekeep session, diagnosing the `seam-lifecycle` recovery stop.

- _Additional evidence — 2026-11-07:_ `cohort-identity-verbs` reproduced both stages during an approved review-fix
  round at `99dd3ea873`: all ten repair files staged produced `locus-unresolved` and `load-set-unresolved`, with
  `subject-unresolved: Candidate target requires establish-new-root.` After the full merge gate completed, unstaging
  those files without changing their contents resolved the prepublication frame, but the exact audit then stopped on
  `load-set-drift`. Its fresh manifest added exactly the meta, SESSION-NOTES, `prepare-work-unit.md`, and cohort
  document. Branch, HEAD, and dirty path set matched throughout. An explicitly authorized fresh session re-entry
  restored working context; the failed recovery audit was not represented as passed and its marker was preserved.

- _Evidence:_ `~/dev/agents/arc-framework/runs/inbox/cohort-identity-recovery-2026-11-07/` retains
  `recovery-initial-stop.json`, `recovery-after-unstage-stop.json`, `fresh-session-reentry.json`, and
  `recovery-reentry-record.json`. This extends the existing owner-adoption capture; it adds no repair to the current
  work unit.

- _Additional evidence — 2026-11-16:_ `projection-worktrees` reproduced it after a compaction during prepublication's
  fix loop, with the seed taken at `e2e2a8c8c2` while the Candidate target sat at `0d2470f997`. The audit stopped on
  `locus-unresolved` (`subject-unresolved: Candidate target requires request-authority.`) until the Owner's
  applicability selection was recorded, then on `load-set-drift` adding exactly the meta, SESSION-NOTES,
  `prepare-work-unit.md` and the cohort document. After publication it still stopped on that drift, with the frame
  resolved to `integrate-work-unit`. The Owner acknowledged the stop and the session continued unverified.

### `[ ]` **Keep a pending Candidate applicability decision recoverable across compaction**

- _Hold:_ `true`
- _Created:_ `2026-10-28`
- _Hold rationale:_ held for `candidate-reroot-recovery-frame`'s owning session. That work unit is in planning with
  a checkout but no session; its session adopts this beside the sibling captures when it resumes.

- _Observation:_ Compaction landed while pre-publication was refusing `candidate-unexplained-delta` (a plain fix commit
  after a recorded review response; decision-required). The recovery audit stopped on `locus-unresolved` and
  `load-set-unresolved`: `subject-unresolved: Candidate target requires request-authority.` Recording and committing
  the Owner's selection resolved the prepublication frame. The exact audit then stopped on `load-set-drift`, because
  the fresh manifest added the owning meta, SESSION-NOTES and `prepare-work-unit.md` that the seed's unresolved frame
  had omitted. Nothing was removed or changed. This is the same two-stage stop as the staged-fix capture above, in
  the applicability interval rather than the `establish-new-root` one.

- _Approach:_ Extend the non-recognizing Candidate transition frame to a pending `request-authority` applicability
  decision, so recovery derives the owning frame and load set before the Owner selects. Treat additive load-set drift
  as explained when the seed's frame was unresolved and the fresh entries are exactly the resolved frame's members.
  Keep unrelated drift and stale selectors as stops.

- _Captured during:_ `machine-check-runner` pre-publication, 2026-10-27; Owner-requested capture after recovery
  required a manual selector composition and an acknowledged load-set stop.

- _WU_Target:_ `candidate-reroot-recovery-frame`

- _Shapes:_ Design Direction and Required Scenarios. The frame is defined today only for `establish-new-root`; the
  `request-authority` interval is the sibling case. Broad stop calibration stays in `recovery-hardening`.
- _Id:_ `151a2ade`

### `[ ]` **Let a session hand off and start while a Candidate applicability decision is pending**

- _Hold:_ `true`
- _Created:_ `2026-11-25`
- _Id:_ `8293f6b5`
- _Hold rationale:_ held for `candidate-reroot-recovery-frame`'s owning session, beside the sibling capture "Keep a
  pending Candidate applicability decision recoverable across compaction".

- _Observation:_ With a fix commit past the Candidate's recorded target and no applicability selection yet,
  `arc status --session-handoff --json` returned `handoffLocus` `refused` / `locus-unresolved` ("Current checkout
  handoff facts are unresolved: Candidate target requires request-authority."), and `arc status --session-init --json`
  reported the same checkout as `subject-unresolved`. The session could not hand off, and a new one could not orient,
  until the Owner selected applicability and that selection was committed. Recovery after compaction stops on the same
  frame (the sibling capture). In `projection-team-scale` this forced a selection the project manager had advised
  batching with a later merge of `main`.

- _Approach:_ derive the owning work-unit frame for a pending `request-authority` decision, so handoff, session start
  and recovery resolve the checkout and carry the pending selection as the next action instead of refusing.

- _Captured during:_ `projection-team-scale` handoff at `9d4ecf6165`, 2026-11-25.

- _WU_Target:_ `candidate-reroot-recovery-frame`

