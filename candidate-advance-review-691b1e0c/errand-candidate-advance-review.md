## Description

### `[ ]` **Let a published Candidate absorb an approved fix without re-entering pre-publication review**
- _Created:_ `2026-12-03`
- _Id:_ `8923de3e`

- _Observation:_ on #1433, after `targeted-check` moved Candidate `094c69e3` to `0827578bf7`, `arc review status`
  still returned `blocked / stop` ("The publication boundary belongs to a different Candidate subject"). Only
  `arc integrate checkpoint` named a continuation: focused convergence verification, then `arc attest --scope focused`,
  whose result put the published unit back at `candidate-review-pending / run-self-review`. That re-entry needs the
  original `--change-set`, `--lanes`, and `--self-review` inputs re-supplied, and the reservation came back `null`.
  Follows `b9194562`.

- _Approach:_ once the Candidate is current at the new head, rebind the publication boundary to its subject and
  return status's ordinary review route at the open PR, keeping the reservation and the recorded routing facts.

- _Captured during:_ `cutover-documentation`'s integration (Owner, 12:54 pm CT 2026-12-03).
