# Inbound

## Inbound

### `[ ]` **Back the internal-mocking rule with a lint baseline, across the whole inventory**
- _Shapes:_ `Test migration off internal mocks: its Approach (a lint baseline beside the paydown) and Files (wider scope)`
- _Created:_ `2026-11-05`
- _Id:_ `c5d5d519`

- _Routed from:_ `USER-INBOX § Work Unit` ("Consolidate low-value test bulk and back the internal-mocking rule with
  a lint baseline", captured during `test-typecheck-heap` draft-design), 2026-11-05 drain.
- _Observation:_ 57 test files `vi.mock` modules under `src/`, 13 of them five or more, and assert which internal
  was called (`unit/sync-orchestrator.test.ts`: 13 internal mocks, 122 of 257 expects are spy-call checks;
  `unit/handlers/lifecycle-verbs.test.ts` 1133–1143). `testing-standards` says "Mock at boundaries; never mock
  internals", and nothing enforces it.
- _Approach:_ an ESLint rule for `vi.mock` of `src/` modules with a recorded baseline, in the
  `eslint-suppressions.json` form the size gate uses, so new internal mocks fail while existing ones are paid down.
  Consider a concrete, example-backed rule for agent-written tests: mining studies find agent commits add mocks at
  higher rates than human ones (Hora and Robbes, MSR 2026, arXiv 2602.00409).
- _Caution (project-manager.ARC, 2026-11-05):_ `unit/sync-orchestrator.test.ts`, the audit's flagship example, mocks
  `commands/user`, `handlers/push-recovery` and `lib/user-sync/branch-bounded-notes-export`, which
  `cutover-notes-removal` deletes. Spend no paydown there before that lands.
- _Evidence:_ `test-typecheck-heap`'s test audit (`test-audit/`), kept outside the repository.
