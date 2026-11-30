# Inbound

## Inbound

### `[ ]` **Account for `partial-push-marker`'s user-sync surface growth in the split**
- _Created:_ `2026-06-25`
- _Id:_ `43ee17ec`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-06-25); captured during `partial-push-marker`
  draft-design (scope / dependency pass).
- _Concern:_ `partial-push-marker` grows the user-sync module — a new `sync-state` ref, push-before-notes
  ordering, an auto-retry leg in the push flow, and marker read/write. The decomposition should account for the
  added surface (it will likely land first, as a P1 `finalize-parallelism` gate).

### `[ ]` **Account for `stale-state-detect-and-pull`'s user-sync surface growth in the split**
- _Created:_ `2026-06-26`
- _Id:_ `de59bdf2`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-06-26); captured during
  `stale-state-detect-and-pull` planning forward-compat sanity check (2026-06-25).
- _Concern:_ `stale-state-detect-and-pull` (S3 notes/disk-drift) edits `inspectDiskVsLocalSnapshot`, the
  user-sync spine, and the projection bridge — the `sync-status.ts` functions this split relocates (to
  `disk-snapshot.ts` / `spine.ts`). It also adds a shared "unpushed-local-drift" predicate its retired-subdir
  reconcile consumes. The decomposition should account for the added/edited surface — mirrors the
  `partial-push-marker` growth note above.

### `[ ]` **Scope the user-load `try/catch` so reconcile/backup errors propagate**
- _Created:_ `2026-06-27`
- _Id:_ `3b777bb1`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: user-sync-module-split`), housekeep drain (2026-06-27);
  captured during the `reconcile-shipped-subdirs` errand — CodeRabbit Finding 2, 2026-06-27.
- _Concern:_ in `commands/user/save-load.ts` the load path's `try/catch` (around `serialize` → backup write →
  `reconcileRetiredSubdirs` → notice tiering; catch ~line 201) is over-broad. Its "user dir doesn't exist yet"
  comment only justifies the `serialize` throw, but a git/exec failure in the shipped-set read or a removal
  failure in `removeStaleUserWuSubdir` is silently swallowed and the load proceeds to `deserialize`, masking
  diagnostics.
- _Approach:_ scope the catch to the `serialize` call alone (the only expected dir-absent throw) so reconcile and
  backup failures surface instead of being absorbed.
- _Scope:_ pre-existing (the reconcile already sat inside this catch before the `reconcile-shipped-subdirs`
  errand); no data-loss risk (the pre-load backup is written before reconcile); minor. Folds with this WU since
  it relocates exactly these `save-load.ts` / `sync-status.ts` surfaces.

### `[ ]` **Consolidate compaction-boundary adoption**
- _Created:_ `2026-07-10`
- _Id:_ `9472fa71`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: user-sync-module-split`), housekeep drain
  (2026-07-10); captured during CodeRabbit review of `user-notes-retention`.
- _Concern:_ branch-bounded export and reconcile-push duplicate generation comparison, missing-input handling,
  `adoptCompactedNotesRef`, and outcome mapping.
- _Fold-in:_ extract one compaction-adoption helper while keeping full/snapshot-ref selection and flow-specific
  behavior at the call-site edges.

### `[ ]` **Make nearest-note resolution inert on Errand branches**
- _Created:_ `2026-07-10`
- _Id:_ `d890cff4`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: user-sync-module-split`), housekeep drain
  (2026-07-10); captured during the notes-window Errand.
- _Concern:_ a meta-less `fix/*` / `chore/*` branch is currently treated as a phantom WU by branch fallback,
  so the reachable current note can be filtered out and `savedCommit` renders `null`.
- _Fold-in:_ add a non-WU-branch regression and keep WU-subdir filtering inactive when no real WU resolves.
  FP wave 3 will re-check whether the observed effect remains cosmetic under a live parallel Errand.

### `[ ]` **Name the reconcilable note-relation predicate once**
- _Created:_ `2026-07-10`
- _Id:_ `1b6dca12`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: user-sync-module-split`), housekeep drain
  (2026-07-10); captured during the `notes-export-state-coherence` review.
- _Concern:_ the exact `local-subset || equal || mixed-uncontested` predicate is repeated across status,
  session-init, and sync dispatch.
- _Fold-in:_ centralize zero-contested/reconcilable semantics in one pure classifier predicate. Keep
  `remote-subset`'s clean-collapse rule distinct and preserve disk-independent dispatch tests.

