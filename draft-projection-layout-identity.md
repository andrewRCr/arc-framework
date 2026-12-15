# Draft: projection-layout-identity

- **Origin:** [internal]: minted at the 2026-12-15 inbox drain from `849c6482`.
- **Purpose:** Re-lay a checkout when ARC's laid layout changes, so a renamed laid path never leaves the old file live once
  such a change ships to projects.

- **State:** fresh. The captured concern below is its whole content; nothing is derived yet.
- **Class:** `[TBD]`.

---

## Concerns

### Re-lay a checkout when ARC's layout changes, so a renamed laid path never leaves the old file live

Captured as `849c6482`.

- _Observation:_ The projection removes a record's old laid file only when that record changes
  (`removeRelocatedEntries` in `refresh-plan.ts`), and rebuilds only when its index is missing, unreadable or of
  another format; the index carries no layout identity. A laid-path rename therefore leaves an existing checkout on
  the old paths until something rebuilds it. `naming-conventions` renames the laid inbox paths (`USER-INBOX.md` →
  `INBOX.USER.md`, `ATOMIC-INBOX.md` → `INBOX.PROJECT.md`; stored ref paths unchanged) and, under the
  pre-public-release posture in `DEV-RULES.PROJECT`, regenerates checkouts instead of re-laying them: it raises
  `PROJECTION_INDEX_FORMAT` in the same commit, so each checkout rebuilds from no index on its first command and its
  owner deletes the old inbox files the rebuild holds as withheld (Owner decision, 2026-12-03 1:41 pm CT, with
  `project-manager.ARC`'s agreement; `generate-tasks.NC`). That stops being acceptable once a laid-path change ships
  to projects outside this repository.

- _Approach:_ Record a layout identity in the projection index, derived from the layout registry, and rebuild when it
  differs from the running build's, keeping the unsaved-edit protection and removing laid files the new layout no
  longer names. Every later laid-path rename then re-lays itself.

- _Candidate home:_ The install and update path (`adopter-install-authority`'s successors,
  `framework-core-from-package`) or a projection unit (`projection-narrowed-views`); the drain decides.

- _Sequencing:_ Before the first laid-path change that ships to a project outside this repository, which after the
  first public release means any; not needed for `naming-conventions`.

- _Captured during:_ `naming-conventions`' draft-design, 2026-12-01; placed by `project-manager.ARC`; returned to the
  inbox from `naming-conventions`' generate-tasks, 2026-12-03, when that unit chose regeneration.
