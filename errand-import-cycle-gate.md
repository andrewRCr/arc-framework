## Description

### `[ ]` **Gate the CLI's module graph against import cycles**

- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `6d032d12`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ nothing enforces dependency-layering direction (no `import/no-cycle`, no `madge`), so an import cycle
  can pass every gate. `state-ref-write-safety` Task 1.2 (2026-06-27) met a `sync-state-ref` ↔ `sync-state-merge` cycle
  that was benign only because the shared binding was read at call time; it breaks the day an imported binding is used
  at module initialization. Routed out of `ci-cross-platform-hardening` at its inbound pass (Owner, 7:58 am CT
  2026-12-09), which re-scoped that unit to the whole-suite platform shake-out.
- _Approach:_ first count the existing cycles with `madge --circular` over `packages/arc-framework/src`. With none or a
  few, add the check as a declared gate check, in the repository's point-scanner style; with many, the untangling makes
  it a work unit. Until it runs, an import cycle can pass every gate, as today.
- _Captured during:_ `ci-cross-platform-hardening` draft-design, 2026-12-09.
