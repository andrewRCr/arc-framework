## Description

### `[ ]` **Name the remedy when the Markdown lints refuse a projected record**

- _Hold:_ `true`
- _Created:_ `2026-12-02`
- _Id:_ `151c6ff5`

- _Hold rationale:_ deferred at the 2026-12-02 drain: a homeless atomic waiting for a queue; `project-manager.ARC` ranks
  the held pool (Owner, 2026-12-02).

- _Observation:_ After the cutover, `npm run -s lint:md:file -- <projected path>` refuses with
  `markdown.ignored: Markdown path is ignored or excluded`, and `lint:md:underwrap` with
  `markdown.index-blob-missing`, both exit 1 with no remedy. The working invocations are `--allow-ignored`, plus
  `--worktree` for underwrap, which only `arc-checks.yml`'s `lint:md:selection` and `lint:md:underwrap:selection`
  declarations show. A session following "run markdownlint and `lint:md:underwrap` with the file paths" hits a dead
  end.

- _Approach:_ Each refusal names its flag as the remedy when the path is a projected record, or an explicit projected
  path lints without the flag.

- _Files:_ `packages/arc-framework/src/scripts/lint-markdown-file.ts`, `lint-markdown-underwrap.ts`.

- _Captured during:_ `cutover-documentation` generate-tasks finalize, 2026-11-30 (Owner-approved friction capture).

Planted MD009 test. 
