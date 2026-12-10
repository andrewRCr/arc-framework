## Description

### `[ ]` **Stop the review contribution proof deriving the reviewed base from the current base**
- _Created:_ `2026-12-08`
- _Id:_ `5c13c191`

- _Observation:_ `comparisonBase` in `scripts/review-gate/policy/git-review-contribution-applicability.ts` returns the
  recorded `priorBase` (the review target's `diffBaseSha`) only when the head is unchanged. When the head moved it
  takes the merge base of the reviewed head and the current base. If base absorbs the first commit of a reviewed
  series and then reverts it, and the branch merges base, that merge base is the absorbed commit: the re-applied
  contribution equals the current tree and the proof reads accepted, although a reviewed change is gone.
  `readCarriedErrandReview` and a work unit's review applicability then carry the review with no ask. Reproduced on
  2026-12-08 in a scratch repository with the proof's own Git arguments: from the recomputed base the trees are equal;
  from the reviewed base the reverted file is the one difference.

- _Approach:_ measure from the recorded `priorBase` whether or not the head moved. First find the case the recompute
  served (it predates `a0886ff5dc`, whose message does not say) and keep it. The reproduction is the failing test: the
  branch commits A, which adds a file, then B; base fast-forwards to A and removes the file; the branch merges base;
  compare `git merge-tree --write-tree --merge-base <reviewed diff base> <merge base of the current head and base>
  <reviewed head>` with the current tree.

- _Scope:_ one function and its tests. `review-orchestration-right-sizing`'s build restates the rule and fixes this
  anyway (its draft, § Design, After the head moves); this Errand only closes the hole sooner.

- _Captured during:_ `review-orchestration-right-sizing` draft-design, from its design review's finding 1 (the Owner
  approved the capture, 2026-12-08, 1:45 pm CT).
