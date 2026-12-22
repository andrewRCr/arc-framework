# Draft: runtime-composition-seams

- **Origin:** [internal] — consolidated from two `USER-INBOX § Work Unit` captures at the 2026-07-26
  housekeep drain.
- **Purpose:** Make command and runtime decision logic independently testable by separating composition from
  production wiring, using the codebase's established injected-dependency seams.

---

## Test migration off internal mocks

Merged from `test-di-migration` at the 2026-12-21 housekeep drain. Its own origin was a `cli-test-hardening` capture
(2026-07-15).

- **Purpose carried over:** move handler and orchestrator unit tests off internal-module mocking toward dependency
  injection, so the quarantined `unit-mocks` Vitest tier can rejoin the non-isolated tier.

### Problem

This is idiom divergence, not a defect. About 15 unit files, counted when the draft was written, are quarantined in the
isolated `unit-mocks` tier. They register module-level `vi.mock()` against **internal** application modules
(`work-unit/lifecycle-index`, `work-unit/verbs/*`, `handlers/shared`, `commands/user`, `config/status-reader`,
`active/meta-reader` and others), not just the sanctioned `fs`, `execFile`, time and prompt boundaries. That diverges
from the `testing-standards` method ("mock at boundaries; never mock internals — if that is hard, the interface is
wrong; inject dependencies"). `isolate: true` masked the cost. Relaxing isolation surfaced it as hoisted-mock leakage
across the shared worker, which quarantine now contains without fixing the mocking style.

### Approach

Evaluate migrating these tests toward dependency injection so they stop mocking internal seams. For several handlers
that means the production handler must accept injected dependencies (an `IOContext`-style seam), so this reaches
production plumbing, not just test edits. The design judgment is per file: some mocks are legitimate handler-seam mocks
and stay isolated, and others should become injected collaborators. Success lets the quarantined files rejoin the
non-isolated tier.

### Files

The quarantined set is enumerated in `__tests__/helpers/isolated-unit-mock-files.ts`.

---
