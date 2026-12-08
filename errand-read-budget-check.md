## Description

### `[ ]` **Fail a check when a file a session must read whole outgrows one harness read**
- _Created:_ `2026-12-08`
- _Id:_ `5522c096`

- _Observation:_ Codex returns about 10,000 tokens of one command's output and drops the middle of anything longer.
  In the guidance audit's measurements, 76,075 bytes of rules came to 19,476 tokens (3.9 bytes a token), so a file
  over about 39 KB cannot arrive whole from one read. At `2318da7624`:
  - `DEV-RULES.ARC`, which every session loads, is 36,220 bytes: about 93% of that limit.
  - Five shipped files are already over it: `integrate-work-unit` (51.6 KB), `adversarial-review` (49.0 KB),
    `deliver-stack` (45.5 KB), `run-errand` (44.9 KB) and `generate-tasks` (43.2 KB).
  - Of 1,772 reads of the rule files by headless Codex runs, 965 came back cut. A run that notices reads again in
    pieces; one that does not works from the head and the tail.
  Nothing stops these files growing: both rules files have only been appended to between deliberate compression
  passes.
- _Approach:_ a byte budget for each file in the session-start load set and for each workflow and method, recorded
  as a floor like the size and complexity baseline: files over it today are listed and may not grow, and a new or
  shrunk file may not cross it. The budget is a setting, since harness limits differ. Splitting the five files is
  separate work for their owning units.
- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), at the Owner's direction to route check
  candidates. Entry `038a6d2e` in `knowledge-architecture`'s inbound list carries the truncation measurements.
