## Description

### `[ ]` **Stop warning "check out a branch before push/sync" in a checkout that plans detached by design**
- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `f7b2aaa0`

- _Hold rationale:_ on the Codex Errand runner's queue of 2026-12-02, item 1 (the canary); it opens as `--from-inbox
  personal:f7b2aaa0`.

- _Observation:_ Since the flip, a work unit in planning works detached at base and activation creates its branch.
  Session start still tells such a checkout "**Detached HEAD:** check out a branch before push/sync."
  (`commands/agenda/checkout.ts:31`), which reads as a fault and advises a step planning never takes: planning saves to
  the store and has nothing to push. Seen at `naming-conventions`' session start, 2026-12-01 (the Owner: "why is the
  head detached?").

- _Approach:_ skip the warning when the checkout's locus is a work unit in planning (or say instead that planning works
  detached and activation creates the branch); keep it for a detached checkout with no planning subject. A test for each
  case.

- _Captured during:_ the Owner's question to `project-manager.ARC` about `naming-conventions`' session-start output,
  2026-12-01 2:28 pm CT.
