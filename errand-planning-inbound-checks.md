## Description

### `[ ]` **Fold a work unit's inbound entries at each planning stage's start and before it finalizes, not first at activation**
- _Created:_ `2026-12-02`
- _Id:_ `7b6f03ba`

- _Observation:_ the owner's-pass fold of a work unit's inbound list (`route-discovered-work`) fires at drafting's
  readiness exit (`assess-draft-readiness` criterion 3), at create-spec's start, and as activation's gate (and
  verification's). `generate-tasks.template.md` has no fire-point, and create-spec does not check again before it
  finalizes, so an entry routed after spec work starts is first met by a workflow at activation, after the task list
  was approved, where folding it can reopen the list. Session start counts the pending entries but raises an action
  only past 10 entries or 30 days (`inbound.retriage_after_entries`, `inbound.retriage_after_days`;
  `handlers/status/store-session.ts`). On 2026-12-01 and 12-02, entries were routed into units already in
  generate-tasks (`858fab9d`, `790237ed`, `50abd0c3`, `f45d4d7d`, `eabd48da`).

- _Approach:_ add create-spec's owner's-pass entry check (its `arc inbox {name} --json` listing and the
  `route-discovered-work` fire-point) at generate-tasks' start and before its finalization, and before create-spec's
  finalization. Activation's gate stays the backstop. Following the flexibility line, the earlier checks may let the
  Owner defer an entry to the next stage with a note, while activation still requires none pending. Consider having
  session start name any pending inbound entry for the session's own unit while it plans, below the re-triage
  thresholds. Files: `generate-tasks.template.md` and `create-spec.md` (both copies), perhaps `store-session.ts`.

- _Captured during:_ the Owner's question to `project-manager.ARC`, 2026-12-02 4:09 pm CT: "it kind of seems like
  design units are finding out they have inbound captures at activation ... are we missing a routine check for those
  earlier in the planning lifecycle? I'd think it would be worth checking at the start of each planning stage".
