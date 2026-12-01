## Description

### `[ ]` **Scope the increment's Markdown checks under `--changed` to the change's own records**
- _Created:_ `2026-12-01`
- _Id:_ `9ef41e47`

- _Observation:_ `arc check increment` runs `lint:md:selection` and `lint:md:underwrap:selection`, whose `--changed`
  selection takes in every projected record in the checkout, every record under `.arc/active/in-flight/**` and
  `.arc/backlog/**`, not only the work item's own. Every build's increment then fails on other units' pre-existing
  findings (MD022/MD032 in backlog inbound records, underwrap in drafts and inbound records), which it cannot clear
  without editing records it does not own. Seen 2026-12-01 at `cutover-tracked-state-removal`'s generate-tasks: both
  checks failed while that unit's records were clean.

- _Approach:_ under `--changed`, select the work item's own records and the files the change touched, never every
  projected record. Leave other units' pre-existing findings alone.

- _Files:_ the two declarations in `.arc/system/arc-checks.yml` (`mode: selection`, inputs `**/*.md`) and the
  selection `arc check` builds for them under `--changed`.

- _Sequencing:_ first in primary.ARC's batch, ahead of the remaining correction families (project-manager.ARC,
  2026-12-01), since every build running its increment meets it.

- _Captured during:_ `cutover-tracked-state-removal` generate-tasks, pre-save `arc check increment`, 2026-12-01
  (Owner approved the capture).
