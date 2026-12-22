## Description

### `[ ]` **Rerun a dev command whose loaded bundle is no longer the published one**

- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `06c1561a`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ the stale-build guard admits a command on a `fresh` verdict, which reads only the published build
  evidence and sources (`runDevBuildGuard` in `lib/dev-check.ts`). A command that loaded the previous bundle and reads
  freshness just after another command publishes a rebuild is admitted and runs its loaded, older code. The window is
  the module-load time; a manual build in it has the same effect, but the automatic rebuild publishes more often.
  Raised by CodeRabbit on PR #1376 (review 5950385255) and deferred there as needing its own design.

- _Approach:_ compile a build identity into the bundle at build time, and have the guard rerun the command when it
  differs from the published build's evidence; reading the stamp at module load would leave the same window.

- _Captured during:_ Errand `dev-build-rebuild-on-stale`, from its final hosted review (2026-11-17).
