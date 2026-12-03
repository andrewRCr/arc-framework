# Inbound

## Inbound

### `[ ]` **Design the contribution ceremony and the export's removal handshake**
- _Created:_ `2026-09-30`
- _Id:_ `d4980c3d`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: contributor-path`), housekeep drain (2026-09-30); captured during
  `storage-contract` draft close, 2026-09-30.
- _Observation:_ `storage-contract` defers three things here (C7, C14): the contribution's ceremony and tooling, and
  the review-only spec export's removal when a maintainer merges a fork's pull request — the owner's candidate-tail
  cleanup deletes the copy, but a maintainer merges, and ARC's merge gate refuses a merge that outruns the cleanup
  (C10). Its open question of who creates a contributor's meta falls away: a contributor's work unit is an ordinary
  record in their own store, and the contributor layout retires.
- _Approach:_ Design the handshake so the contributor's cleanup follows the maintainer's approval without a round
  trip; drop the contributor-meta question.

### `[ ]` **Give contributor personal planning a stored home and handoff, and realign the contributor docs**
- _Shapes:_ `§ Alternatives`
- _Created:_ `2026-12-03`
- _Id:_ `51ef60df`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ on the store, handoff needs a held work-unit record and refuses for a contribution kept under
  `user/{identity}/active/`. The flip withdrew the contributor brief's "Framework Read Contract" and "Running a Full
  Planning Pipeline Locally" sections and the user README's "Advanced: Personal Planning Pipeline", replacing them with
  what the store supports: an optional local meta read at entry, the between-work-units handoff, the inbox, working
  memory and scratch. Three gaps remain: `template-contributing.md` still points at the brief for "layout, framework
  read contract, and lifecycle" and opens by saying the full planning pipeline can run in the personal workspace; the
  rewritten brief and README say session-init reads a local `user/{identity}/active/meta-*.md`, which the shipped
  agenda skips on the store; and they infer the between-work-units handoff from holding no work unit, where the handoff
  probe decides it.

- _Approach:_ restoring a personal planning pipeline is this unit's design; correct the three gaps with it.

- _Captured during:_ `cutover-flip`'s review sweep and corrections, `5.10__` and `5.h__contributor-personal-handoff`
  (Owner, 2:17 pm and 7:24 pm CT 2026-11-25, and 8:54 am CT 2026-11-26); placed by `project-manager.ARC`.

