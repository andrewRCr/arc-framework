## Description

### `[ ]` **Put `node_modules/.bin` on `PATH` for a named-file portability run**
- _Created:_ `2026-12-10`
- _Id:_ `8595fa38`

- _Observation:_ `ci.yml`'s "Run named files only" step starts `run-focused-tests.ts` with `node`, not through npm, so
  the repository's `node_modules/.bin` is missing from `PATH`. Tests that start a tool from there without npm fail in
  every such run and pass in the nightly, so the verdict blames the branch. Three cases did on macOS in both attempts of
  run `48556066078`: `init.test.ts`, "installs a commit-msg hook accepted by the integrity verifier", and two
  `markdown-file-lint.test.ts` cases on file names with pattern characters. On Linux the same three fail when started
  that way, and pass through `npm run test:file` or with that folder on `PATH`.
- _Approach:_ add the folder to `PATH` in that step, keeping the direct `node` call, which avoids npm's command-length
  limit on Windows. `0b1516d6`'s approach would clear the two lint cases but not the `init.test.ts` one. Confirm with a
  named-file run of both test files.
- _Files:_ `.github/workflows/ci.yml`
- _Captured during:_ `naming-conventions`, reading the Phase 1 and 2 platform run.
