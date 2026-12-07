## Description

### `[ ]` **After the flip, retire create-spec's Novel-only ADR-companion prompt and widen spec-review's ADR nudge**
- _Hold:_ `true`
- _Created:_ `2026-11-04`
- _Id:_ `6452dd81`

- _Hold rationale:_ waits for `cutover-flip` to land, so the `create-spec.md` edit applies to its rewritten text
  rather than colliding with the rewrite. `spec-review.md`'s nudge points at create-spec's Novel overlay, so it
  changes with it (Owner and `project-manager.ARC`, 2026-11-04).

- _Observation:_ `adr-accept-timing` adds a fourth `assess-draft-readiness` criterion: every settled decision carries
  an ADR disposition, at every Class and depth. It leaves two older prompts in place to stay clear of the flip.
  `create-spec.md` § Novel overlay still recommends an ADR-companion at `Class == Novel`, `detailed`, which now
  duplicates the readiness criterion for that case, and says the ADR "rides the normal ceremony commit", which
  contradicts the work unit's timing rule: the ADR file is written with the implementation and delivered by the
  change that completes the work unit. `spec-review.md`'s Novel overlay still nudges for an ADR-companion only at
  `Novel`, so a decision first settled in a spec or a later amendment, after the draft is gone, gets no ADR prompt
  at other Classes.

- _Approach:_ In package source, then synced to `.arc/`: drop the ADR-companion recommendation from `create-spec.md`.
  Keep its statement that an ADR is a non-moving artifact under `reference/adr/`, and replace "rides the normal
  ceremony commit" with the strategy's timing: written with the implementation, delivered by the change that
  completes the work unit. Widen `spec-review.md`'s nudge to every Class, asking whether each decision the spec or
  amendment settles beyond the draft carries an ADR disposition. Re-check the integration tests that pin either
  file's text.

- _Captured during:_ `adr-accept-timing`'s draft-design, 2026-11-04 (Owner-approved split).
