## Description

### `[ ]` **Take the release-wrapper step out of first-time setup**

- _Created:_ `2026-12-23`
- _Id:_ `e7ceb3c5`

- _Kind:_ Improve
- _Area:_ Setup and config
- _Observation:_ `01_verify-and-configure.md` offers the release wrappers as an optional step on both paths: § Optional:
  Set Up Interlock Release Wrappers for a fresh install and § Optional: Set Up Release Wrappers for joining an existing
  project. `interlock-release-refinement` will make the two commands always on and remove the opt-in and the per-machine
  marker, so a new user who takes the step now sets up something about to go.
- _Approach:_ remove both sections and the link definitions they leave unused, in the package copy and its `.arc/`
  mirror. Leave `arc release setup install`, its workflow and the wrapper strategy alone: a person can still opt in.
  Don't cut the step down to a harness allow rule. Workflows call the wrappers only where a person opted in
  (`lib/release/routing.ts`), so the rule alone would admit a command nothing calls. The streamlining change adds the
  rule and its one watched call.
- _Sequencing:_ before the prerelease.
- _Captured during:_ `autonomy-levels` draft-design, at the decision to streamline the wrappers.
