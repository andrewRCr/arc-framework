# Inbound

## Inbound

### `[ ]` **Audit interlock-marker convention adoption across remaining workflows**
- _Created:_ `2026-06-02`
- _Id:_ `f8d88b26`

- _Routed from:_ `ATOMIC-INBOX`, shared-inbox sweep (2026-06-02). Filed here for concern-adjacency with the
  _Class-tag fire-site admonition sweep across remaining workflows_ item (§ Watch / Provisional, below) — the
  commit-fire-visibility lobe is the same sweep with a different target list.
- _Concern:_ `strategy-workflow-authoring.md` § Interlock markers codifies the workflow-interlock convention
  (advance-signal forms — quoted-verb / named-target with direction / approval split; trigger-driven embedded
  placement; standalone-step prohibition; gate-vs-fire separation), applied to `integrate-work-unit.md` and
  `1_create-prd.md` as reference implementations. Other workflows have embedded interlocks but their
  advance-signal _language_ predates the convention — likely bare "await direction" rather than the quoted-verb
  / named-target forms.
- _Proposed:_ audit + tighten interlock callouts in `2_generate-tasks.md`, `integrate-external-content.md`,
  `3_process-task-loop.md`, and any workflows authored since — verify embedded placement, retune advance-signal
  language (~1-2 lines each). Folds its commit-fire-visibility lobe into the class-tag-sweep item's target list
  (which already names `session-handoff.md`, `prepare-commits.md`, the `arc-commit` skill).
- _Boundary note:_ the advance-signal-_language_ facet is workflow-authoring convention adoption (vs. IRR's
  release-routing core); it neighbors the `2_generate-tasks` interlock-language items in `task-list-conventions`
  (§ Scope item 3 + the per-phase-cascade buffer entry there) — reconcile the `2_generate-tasks` overlap at
  iteration so the two WUs don't both edit the same callouts.
- _Scope:_ Quick-tier (touches `.arc/system/workflows/`); package-source-primary with `.arc/` mirror sync.

### `[ ]` **Settle whether the complex-commit path is workflow-emitted or off-workflow**
- _Created:_ `2026-07-30`
- _Id:_ `b9b19a51`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-30); captured during
  `judgment-authority-model` Task 4.3.
- _Concern:_ `prepare-commits.md` is the only committing workflow with no release-routing class tag, so it
  defaults to raw Git even when wrappers are enabled. It is skill-owned and workflow-shaped, leaving two
  defensible but mechanically different readings of the off-workflow exemption.
- _Fold-in:_ settle the classification for skill-owned workflow bodies, then either add the appropriate class
  tag and approval callout or state the raw-routing exemption at the commit step. The always-loaded review
  invariant already supplies the gate; this concern is routing authority, not a missing approval rule.
