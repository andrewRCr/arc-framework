## Description

### `[ ]` **Give a fix to hosted findings ARC never recorded a route that keeps the Candidate current**
- _Created:_ `2026-12-03`
- _Id:_ `b9194562`

- _Observation:_ when a hosted review's findings never reach ARC (on #1433, CodeRabbit's review at `12354d12d1` ended
  `provider-supplemental-marker-unattributed`), an Owner-approved fix for them lands as a plain commit with no
  `arc review respond` replay, so the Candidate does not advance. At the fixed head `arc review status` returns
  `blocked / stop` ("The owning work-unit Candidate is not current") for every source, and its remedy only re-runs
  status. The one typed continuation that keeps the Candidate is `arc integrate checkpoint`'s
  `candidate-applicability / request-authority`, which `integrate-work-unit.md` reaches only at Step 10, after review
  settles. Seen 2026-12-03 on #1433 at `0a44d8b369`.

- _Approach:_ status, or Step 2, surfaces the Candidate-applicability selection for the moved head; or the findings
  round accepts a hosted finding set ARC could not read, so its verified-fix replay advances the Candidate.

- _Captured during:_ `cutover-documentation`'s integration (Owner, 12:29 pm CT 2026-12-03).
