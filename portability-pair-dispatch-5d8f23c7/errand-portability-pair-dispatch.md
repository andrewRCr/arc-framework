## Description

### `[ ]` **Don't repeat the Linux tests in a Windows and macOS run**

- _Created:_ `2026-12-30`
- _Kind:_ `Improve`
- _Area:_ `Tests and CI`
- _Id:_ `228d28ba`

People waiting on a pull request's checks wait longer because the Windows and macOS run beside it repeats the same tests.

- _Observation:_ `gh workflow run ci.yml -f run_portability_pair=true` runs the Windows and macOS pair and also every
  Linux suite, which the open pull request runs at the same commit. From 2026-12-28 to 2026-12-30, six dispatches
  repeated a pull request's Linux suites, about 1,240 job-minutes in all; for pull request 1680, about half of the
  dispatch's 607. The two runs then compete for the account's runner slots, about 40 at once, and the pull request
  waits. A run given `portability_files` already leaves the Linux jobs out.
- _Approach:_ make a dispatch with `run_portability_pair` run only what the pair needs, and keep the Linux suites for a
  dispatch without it, which a work unit with a private delivery plan still uses to attest. Say in
  `DEV-RULES.PROJECT` § Test execution that the pull request supplies the Linux result. What is lost: a dispatch runs
  every store suite on Linux, a pull request only those the change reaches; `main` runs them all after the merge.
- _Files:_ `.github/workflows/ci.yml` (the `if:` of the Linux jobs and what `ci-ok` accepts), its workflow contract
  tests, `.arc/system/rules/DEV-RULES.PROJECT.md`.
- _Captured during:_ timing pull requests after the landing-review tests moved, 2026-12-30.
