## Description

### `[ ]` **Let a clean overlap in a generated file leave a branch mergeable**

- _Created:_ `2026-12-23`
- _Id:_ `ad8939dd`

- _Kind:_ `Improve`
- _Area:_ `Errands and inbox`

Someone merging an Errand repeats checks and CI when both branches change the same generated file, even if Git combines
the edits cleanly.

- _Observation:_ when an Errand's branch and the base have both changed a file, the base no longer reads as disjoint, so
  the Errand merges the base again and repeats its checks and CI, even where Git combines the two edits cleanly.
  `classifyPathTreatment` (`src/lib/evidence-applicability/path-treatment.ts`) treats only the roadmap as generated, so
  a lockfile, a changelog or ARC's own `.arc/system/.internal/manifest.json` counts as reviewed content. In this
  repository every change to a shipped document now updates that manifest's hashes (all seven such landings since #1588),
  so any two of those branches collide. #1605 repeated a round of about 52 minutes for that file alone.
- _Approach:_ decide which generated files may overlap: ARC's own manifest by default, and paths a project names. Require
  a clean merge by Git, and a required check that covers the file at the merged head; the install audit
  (`lint:arc:install`) does for the manifest. Check what `regenerable` already means to the base-merge and conflict
  paths before reusing it. `self-hosting-manifest-freshness`' inbound `b60090a4` asks whether this repository should
  store the hashes at all; dropping them would settle only the manifest's case.
- _Captured during:_ ordering #1605's merge with two other branches that change the manifest.
