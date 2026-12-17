## Description

### `[ ]` **Join the current work unit's artifact paths with POSIX separators**
- _Created:_ `2026-12-17`
- _Id:_ `197a67e7`

- _Observation:_ On Windows, `listCurrentWuArtifactPaths` (`src/lib/work-unit/reference-reconcile.ts`) joins the
  meta's directory and each artifact name with native `path.join`, so it returns `.arc\active\current\…`.
  `CurrentDeliveryLifecycleContributionPathSource.resolve` (`src/lib/delivery/lifecycle-contribution.ts`) maps those
  paths through `validateManagedPath`, which refuses backslashes, and review-fix publish
  (`src/handlers/delivery-execution.ts`) catches the throw and refuses `evidence-unavailable`. With the in-repo store
  (state on the branch), review-fix publish therefore cannot run on Windows. The same function also feeds
  `status.ts`, `reconcile.ts` and `executor-context-current-wu.ts`. Seen on hosted Windows (run `50151245803`):
  `delivery-position.e2e` "arc delivery position drives a registered review correction through superseded
  verification to hosted review", once its fake `gh` ran.
- _Approach:_ join with `posix` (or normalize with `toForwardSlash`) where the result is a repository-relative managed
  path; check the other three callers for the same assumption.
- _Captured during:_ `ci-cross-platform-hardening` Task 4.4 (shared fake writers on the fake-program writer); the
  case is listed under this capture until it is fixed.
