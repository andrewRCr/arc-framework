## Description

### `[ ]` **Run a hosted review when the user names one, after a clean review or a fix**

- _Created:_ `2026-12-26`
- _Kind:_ `Fix`
- _Area:_ `Review`
- _Waits on:_ `review-orchestration-right-sizing`, which rewrites the same source-selection code
- _Id:_ `77fc688f`

After a commit follows a clean review or someone makes a substantial fix, a person who explicitly asks for a hosted
review is refused.

- _Observation:_ after a clean review, one more commit leaves a "delta check" of the new change, and after a material
  fix, a check of that fix. Both run on `delegated-agent`, which is a sound default: a hosted source reads only the whole
  pull request. But naming a hosted source is refused outright. On #1625 at `8ce113db24`, with one of two complete
  passes used, `arc review status --source codex-pr --coverage complete` answered `blocked`,
  `delta-check-local-review-required`. After a fix the code is `material-fix-local-review-required`. The rule dates from
  `252806d7ef`. `review-orchestration-right-sizing` keeps both refusals while a local reader can run; its additional
  complete pass appears to be the only way to a hosted one, and neither refusal mentions it.

- _Approach:_ keep the local default, and let an explicit hosted choice override it. When the user names a hosted source
  that `review.standard_sources` lists and the pull request exists, admit a whole-target complete pass on it, counted
  against `review.standard_max_passes`, with the ceiling's usual question when the passes are spent. That unit already
  lets a complete hosted pass stand as the later read where no local reader can run, so reuse that path, and settle in
  the plan whether it also stands for a fix's read when a local reader could have run. Have the default's message name
  the hosted choice and its command.

- _Also check:_ `arc review resolve -` offered the hosted pass at that same head, because its request said the Errand had
  no earlier review while ARC's record held one. If it still trusts the request over the record after that unit lands,
  have it refuse or correct the mismatch, so `resolve` and `status` can't disagree.

- _Tests:_ an explicit hosted source after a clean look and after a material fix, on an Errand and a singleton; the
  default still local; a spent ceiling still asks; a source the project doesn't list is still refused.

- _Files:_ `src/scripts/review-gate/policy/review-source-eligibility.ts`, `runtime/review-policy-remedy.ts` and
  `status-driver-refusal.ts` beside it, and the `code-review` method's Convergence section, all in
  `packages/arc-framework`

- _Captured during:_ `unrecorded-test-files-first`'s review of its second commit, 2026-12-26.
