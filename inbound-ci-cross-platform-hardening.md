# Inbound

## Inbound

### `[ ]` **When `windows-path-limit` merges, remove the 24 `8840001d` entries its run shows passing, and move one to `615ef867`**
- _Shapes:_ `` § 2's leave rule and § 8's per-file queue, for the 25 entries whose cause is `8840001d` ``
- _Created:_ `2026-12-16`
- _Id:_ `5729ccdd`

- _Observation:_ Errand `windows-path-limit` (`8840001d` + `27bebf53`, `primary.ARC`) fixes "Filename too long" on
  hosted Windows. On Windows, ARC sets `core.longpaths=true` in the repository's own Git config before it creates,
  removes or moves a worktree, unless a value is already set. The Owner approved the fix route at 2:43 pm CT and
  accepted it as proven at 4:06 pm CT 2026-12-16. Run `49907081141` at the branch head `531ac1085a` (attempt 2; only
  the comment-only `6b51a4efbe` followed) shows "Filename too long" in neither attempt, and 24 of the 25 listed cases
  pass:
  - all 20 `review-evaluator-disclosure.e2e` entries;
  - both `source-sweep.test.ts` entries;
  - `candidate-lineage`'s "projects a mechanically carried Candidate as the effective pre-publication target";
  - the supersession E2E's "refuses re-root until predecessor findings settle at their exact reviewed head".

  The supersession E2E's "keeps two settled standard passes and frontline closure on a superseding root", now named
  without "and frontline closure", still fails: a 120 s time limit and EBUSY cleanup. Capture `615ef867` (personal §
  Errand) holds that cause. It covers 13 cases in `candidate-lineage`, `errand.e2e` and the supersession E2E that fail
  on hosted Windows once past the path limit (EBUSY cleanup, time limits, and the `GH_TOKEN` text `main`'s nightly
  shows). Comparison run at `main`: `49916859357`.
- _Approach:_ after the Errand merges, in one reviewed change under § 2, remove the 24 entries, citing run
  `49907081141` as the fix's proof. Move the remaining entry to cause `615ef867` under its new name, reading its
  current failure first. Shared file: the Errand adds `integration/git-worktree-long-paths.test.ts` and
  `integration/retirement-store.test.ts` to `PORTABILITY_SUITES` in `lib/local-vitest-runner.ts` (near line 341).
  This unit's hunks there are at lines 10–117, so they do not overlap.
- _Captured during:_ `primary.ARC`, Errand `windows-path-limit`, relayed by `project-manager.ARC`, 2026-12-16.

