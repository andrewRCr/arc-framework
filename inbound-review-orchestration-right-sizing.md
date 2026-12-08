# Inbound

## Inbound

### `[ ]` **Review a partial-protection Errand locally before its push to the base branch**
- _Shapes:_ `§ Throughline — the sequence for one change, work unit or Errand`
- _Created:_ `2026-12-08`
- _Id:_ `c968060e`

- _Observation:_ under the shipped `branch.protection: partial`, `arc errand open` occupies the primary on the base
  branch with no branch and no claim, and `run-errand` § Ship — partial protection pushes and closes with no review
  step. `arc review local prepare` there refuses "No single work unit or Errand is active at this checkout to review
  for". So once `local-review-default` ships code review on by default, it reaches work units and full-protection
  Errands, and no Errand in a default install. Not intended (the Owner, 2026-12-08): partial protection relaxes
  branches and pull requests, and a local review needs neither.

- _Approach:_ review the unpushed commit before the push to base. For a partial Errand the push is the publication,
  so the throughline's sequence holds unchanged. The obligation comes from routing as for any Errand, so a small
  determinate change stays `recommended`. What is new is an owner for the review's records that lasts until the
  Errand closes; no branch and no pull request are added.

- _Evidence:_ a throwaway project built with the CLI at `a6cb1bece0`, default protection,
  `review.standard_sources: [delegated-agent]`; outputs kept outside the repository.

- _Captured during:_ `local-review-default` draft-design, the end-to-end walk, 2026-12-08.

