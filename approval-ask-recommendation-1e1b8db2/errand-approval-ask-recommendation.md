## Description

### `[ ]` **Carry a recommendation into approval gates, and end the ask with one question a "yes" answers**

- _Created:_ `2026-12-22`
- _Id:_ `fd27b14e`

- _Kind:_ Improve
- _Area:_ Guidance and skills

- _Observation:_ ARC requires a recommendation on every advisory fork and review decision (`DEV-RULES.ARC` § Recommend
  on advisory forks), but that rule excludes mandatory approval gates and asks for no closing question. At an approval
  gate an agent then writes a bare "approve X?" even when a typed result already composed a recommended action or a
  short judgment would change what is worth approving. A session also asks for each decision separately, so the person
  answers several times where once would do.

- _Approach:_ extend `DEV-RULES.ARC` § Recommend on advisory forks, in the package source and its synced copy. An
  approval gate carries a recommendation in the form "given X, I recommend Y: approve?"; where the facts are
  deterministic the verb's result supplies it, and the agent adds one only for a residual that is open. An ask that
  carries recommendations ends with one question whose "yes" accepts every one of them, naming each thing it approves.
  § A stop with one answer and the merge invariant keep their own stops, and the person still decides. The review
  report's closing question is `review-orchestration-right-sizing`'s.

- _Captured during:_ `autonomy-levels` draft design, at the cohort re-cut; from `interlock-release-refinement`'s
  entries `18b2d70b` (first half) and `2888a04b`.
