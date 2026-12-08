## Description

### `[ ]` **Attribute real checkouts' slow fan-outs and repeated multi-second command starts**
- _Created:_ `2026-12-01`
- _Id:_ `199f0f58`

- _Observation:_ Recorded fan-out samples in Errand checkouts run 1.2–1.5 s per write, about twice a 16-sibling
  replica's steady state of about 630 ms for a one-record save. Several checkouts also record repeated
  multi-second command starts against 44–50 ms in steady ones: adopter-install-authority five of nine at 4.5–6.5 s,
  cutover-notes-removal a 1.1 s median, cutover-tracked-state-removal four at 2.4–4.1 s, naming-conventions 1.4 and
  2.0 s. Neither cost is attributed.

- _Approach:_ Probe one real write and one slow start with per-phase marks and compare with the replica. Candidates
  are larger store history, siblings behind `main`, and each checkout's rebuild state.

- _Captured during:_ the projection-timing-bounds Errand (`0b78b84a`); evidence in
  `runs/projection-timing-bounds/FINDINGS.md`, 2:55 pm and 3:14 pm entries.
- _Probe:_ fan-out sample
