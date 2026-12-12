## Description

### `[ ]` **Let `arc repoint-design` name the work unit it repoints**
- _Hold:_ `true`
- _Created:_ `2026-11-16`
- _Id:_ `17a0ad7c`

- _Hold rationale:_ waits for `cutover-flip` to land: the hand-off step it would remove exists only in the flip's
  `init-work-unit.md` rewrite (2026-11-16 drain).

- _Observation:_ `arc repoint-design <event>` acts only on the checkout's own work unit and takes no slug. From
  `cutover-flip`'s workflow rewrite, starting a stub specified before its start runs `arc repoint-design
  spec-finalized` to point `Design` at the spec and remove the draft record; after a spawned start the launching
  session cannot run it, so `init-work-unit.md` hands the step to the next session in the new worktree.

- _Approach:_ accept an optional `[slug]` operand, as `arc set-class <class> [slug]` does, resolving the current work
  unit when it is omitted; then let init's Path A run in the launching session.

- _Captured during:_ `cutover-flip` Task 5.5 (the init-work-unit rewrite), 2026-11-14 (approved capture).
