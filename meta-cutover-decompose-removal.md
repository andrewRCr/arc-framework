# Metadata: Cutover Decompose Removal

| **State**  | **Owner** | **Branch**                       | **Class** | **Priority** |
| ---------- | --------- | -------------------------------- | --------- | ------------ |
| `Planning` | `andrew`  | `plan/cutover-decompose-removal` | `Light`   | `P1`         |

- **Cohort:** `state-storage/storage-cutover`
- **Depends On:** `cutover-flip`

- **Origin:** [internal] — the `storage-cutover` cut (2026-11-03)
- **Design:** `spec-cutover-decompose-removal.md`
- **Task List:** [none]
- **Review Rubric:** [none]

- **Current Workflow:** `generate-tasks`
- **Blockers:** Task generation waits for the flip's fixed head at verification, after its Phase 6 rehearsal, or
  `main` after the flip lands.

- **Next Action:** Resume at `generate-tasks` entry once the basis is available; read both PM briefs named in
  SESSION-NOTES, record the basis commit, and re-check the prerequisite contract before enumerating files.

- **Commit at Handoff:** `0ba2a3436e`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Additional Context

- Stop at `generate-tasks` entry; no provisional task structure. Task generation waits for the basis the spec names:
  the flip's fixed head (at its verification, after its Phase 6 rehearsal) or `main` after the flip lands. Record the
  commit used.
- The prerequisite contract, by the flip's task: `createStore`'s default (3.3); surviving test callers on the ref
  backend or explicitly opted in (3.3, or 3.6 if the Owner adopts the flip's amendment A12, which stages in-process
  tests by family); help describing store decomposition (4.2); the representative decomposition cut on a flipped
  copy (the Phase 6 rehearsal, § 9.9). Re-check each at that head before enumerating files.
- PM guidance, which the previous handoff replaced in these notes: the Owner's PM briefs
  `cutover-decompose-removal-guardrails.md` and `cutover-follow-ons-planning.md` in
  `~/dev/agents/arc-framework/pm/pm-briefs/`; a fresh session reads both before `generate-tasks`.

### Blockers

Task generation waits for the flip's fixed head at verification, after its Phase 6 rehearsal, or
`main` after the flip lands.

---
