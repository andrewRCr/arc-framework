# Draft: projection-save-boundary

- **Origin:** [internal]: minted at the 2026-12-02 inbox drain from `a96b746f`, `ad752509`.
- **Purpose:** Decide what an approval interlock governs once projection saves are automatic, and make the planning
  workflows' pre-save stops name what they still gate.

- **State:** fresh. The captured concerns below are its whole content; nothing is derived yet.
- **Class:** `[TBD]`.

---

## Concerns

### Reconcile automatic projection saves with workflows that stop before a save

Captured as `a96b746f`.

- _Observation:_ Any `arc` command's automatic projection work saves pending edits to projected records. During
  `cutover-documentation`'s task-list finalize, `arc check increment` saved the task list and notes before the
  `generate-tasks` pre-save interlock, whose text says to await direction "before the save and the meta update". The
  interlock no longer bounds what it names: an edit is persisted by the next command whatever the approval state.

- _Approach:_ Decide which side moves: check verbs run without saving (as `--skip-projection` does), or the workflows'
  pre-save stops name what they still gate (the finalize verb, a commit, publication) rather than the save. Sweep the
  planning workflows' interlocks either way.

- _Captured during:_ `cutover-documentation` generate-tasks finalize, 2026-11-30 (Owner-approved friction capture).

### Reconcile draft-design's "saving any draft" gate with automatic write-back

Captured as `ad752509`.

- _Observation:_ `draft-design.md`'s capture interlock awaits approval "before persisting `Class` and saving any
  draft", but ARC commands write pending projected edits back to the store on their own (`write-back` entries in a
  work unit's store history). A draft is therefore stored before the interlock fires: `naming-conventions`' draft was
  written back at 10:50 and 11:13 am CT on 2026-12-01, ahead of its approval.

- _Approach:_ decide what the interlock gates under the store model. Most likely the `Class` write and the stage
  advance, with a draft persisted as it is written (DEV-RULES.ARC already calls a save a persist, not a commit): reword
  `draft-design.md`, then check `create-spec.md` and `generate-tasks.md` for the same save wording. If an unapproved
  draft must stay out of the store, the change is to write-back instead.

- _Captured during:_ `naming-conventions` draft-design, at the capture interlock.
