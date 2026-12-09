## Description

### `[ ]` **Count one material finding per cause the triage names in a review round's trend**
- _Created:_ `2026-11-20`
- _Id:_ `a7c8e31a`

- _Observation:_ in `projection-team-scale`'s fix check 8, the report listed F2–F10 as nine major findings, though
  they were one gap in the verification record (no hosted macOS readings after `35842147a3`), and the report itself
  said one cause was behind all nine timing findings. The material trend then read "→ 10" against 2 distinct
  material findings, so the round read as far worse than it was when the Owner weighed whether to continue.

- _Approach:_ find where the reviewer's per-series duplicates should merge (review triage, the report, or the trend
  count), and count one finding per cause the triage names, so the Owner sees distinct findings.

- _Captured during:_ `projection-team-scale`'s fix check 8; Owner decision 2026-11-20, relayed by
  `project-manager.ARC`.
