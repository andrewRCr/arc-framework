/**
 * Unit test files that register module-level `vi.mock()` against internal
 * application modules (not just the sanctioned `fs`/`execFile`/time/prompt
 * boundaries). A hoisted `vi.mock` swaps the module in the worker's registry;
 * with per-file isolation that swap is scoped to its file, but under a shared
 * (non-isolated) worker it persists and leaks into any later file that imports
 * the real module — producing order-dependent, worker-assignment-dependent
 * failures in unrelated tests.
 *
 * These files therefore run in a dedicated isolated project tier (`unit-mocks`),
 * quarantined from the non-isolated `unit` tier so their mocks can never cross a
 * file boundary. The `isolated-mock-files.guard.test.ts` guard fails if this list
 * drifts from the actual set of module-mocking unit files, so a newly added
 * module mock cannot silently land in the non-isolated tier and re-introduce the
 * leak.
 *
 * Paths are relative to the package root — they double as vitest include/exclude
 * globs.
 */
export const ISOLATED_UNIT_MOCK_FILES = [
  "__tests__/unit/advisory-lock-create.test.ts",
  "__tests__/unit/build-publication-paths.test.ts",
  "__tests__/unit/decompose-preflight-handler.test.ts",
  "__tests__/unit/git/batch-reader.test.ts",
  "__tests__/unit/git/process-cancellation.test.ts",
  "__tests__/unit/git/process-executor.test.ts",
  "__tests__/unit/git/push-worktree.test.ts",
  "__tests__/unit/handlers/abandon-store.test.ts",
  "__tests__/unit/handlers/active.test.ts",
  "__tests__/unit/handlers/base-drift.test.ts",
  "__tests__/unit/handlers/decompose-dispatch.test.ts",
  "__tests__/unit/handlers/decompose-store.test.ts",
  "__tests__/unit/handlers/delivery-review-fix-release-effects.test.ts",
  "__tests__/unit/handlers/delivery-transfer.test.ts",
  "__tests__/unit/handlers/delivery.test.ts",
  "__tests__/unit/handlers/errand-check.test.ts",
  "__tests__/unit/handlers/lifecycle-verbs.test.ts",
  "__tests__/unit/handlers/lifecycle-prompt-refusals.test.ts",
  "__tests__/unit/handlers/lifecycle.test.ts",
  "__tests__/unit/handlers/recover-envelope-boundary.test.ts",
  "__tests__/unit/handlers/release/commit-close.test.ts",
  "__tests__/unit/handlers/release/commit.test.ts",
  "__tests__/unit/handlers/release/push-cli.test.ts",
  "__tests__/unit/handlers/release/push.test.ts",
  "__tests__/unit/handlers/review-hosted-store.test.ts",
  "__tests__/unit/handlers/review-pre-publication-store.test.ts",
  "__tests__/unit/handlers/start.test.ts",
  "__tests__/unit/init.test.ts",
  "__tests__/unit/install-check/closure.test.ts",
  "__tests__/unit/install-prompt-sequences.test.ts",
  "__tests__/unit/io-context.test.ts",
  "__tests__/unit/lib/change-facts-cancellation.test.ts",
  "__tests__/unit/lib/store/checkout-layout-races.test.ts",
  "__tests__/unit/lib/store/kinds/design/purpose-reader-cost.test.ts",
  "__tests__/unit/lib/store/kinds/review/access-shared.test.ts",
  "__tests__/unit/lib/store/selection-override.test.ts",
  "__tests__/unit/locus/derived-reader.test.ts",
  "__tests__/unit/locus/subject-meta-projection.test.ts",
  "__tests__/unit/reconfigure.test.ts",
  "__tests__/unit/scripts/audit-links.test.ts",
  "__tests__/unit/scripts/integration/checkpoint-delivery-composition.test.ts",
  "__tests__/unit/scripts/portability-verdict-listing.test.ts",
  "__tests__/unit/scripts/review-gate/hosted/gh-process.test.ts",
  "__tests__/unit/scripts/review-gate/hosts/local/live-context.test.ts",
  "__tests__/unit/scripts/review-gate/runtime/confirm-delegation.test.ts",
  "__tests__/unit/scripts/review-gate/runtime/local-assurance-dispatch.test.ts",
  "__tests__/unit/scripts/review-gate/runtime/respond-composition.test.ts",
  "__tests__/unit/scripts/review-gate/runtime/review-launch-sizing.test.ts",
  "__tests__/unit/scripts/review-gate/status-additional-pass.test.ts",
  "__tests__/unit/store/projection/aside-moves.test.ts",
  "__tests__/unit/store/projection/index-lock.test.ts",
  "__tests__/unit/store/projection/index-recovery.test.ts",
  "__tests__/unit/store/projection/ownership-handoff.test.ts",
  "__tests__/unit/store/projection/returned-alias.test.ts",
  "__tests__/unit/store/projection/status-copies.test.ts",
  "__tests__/unit/sync-orchestrator.test.ts",
  "__tests__/unit/sync-store-leg.test.ts",
  "__tests__/unit/template/ignore-files.test.ts",
  "__tests__/unit/user-handlers.test.ts",
  "__tests__/unit/user-reference-scratch-failed-move.test.ts",
  "__tests__/unit/vitest-project-time-limits.test.ts",
  "__tests__/unit/work-unit/executor-context.test.ts",
] as const;
