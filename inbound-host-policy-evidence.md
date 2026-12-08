## Inbound

### `[ ]` **Model provider-aware required-check attempt authority**
- _Shapes:_ `Direction: the required-check read, which gains provider identity and attempt ordering`
- _Created:_ `2026-12-08`
- _Id:_ `1d2e3836`
- _Routed from:_ 92fd41c5-b9d9-48ae-95d1-395b6aeb93e2 § Inbound

- _Observation:_ GitHub rulesets identify a required check by context plus `integration_id`, but ARC's current
  observation boundary projects host rows immediately to `{ name, state }`. During PR #561 reruns, an older failed
  `merge-ok` and a newer running replacement were therefore indistinguishable attempts, and failure-dominant
  aggregation selected the stale result. Check runs and legacy statuses also expose different provenance and
  ordering fields, so name-only local recency would invent authority the host has not supplied.

- _Interim extraction:_ `hosted-review-ci-failure-surfacing` conservatively keeps conflicting duplicate rows
  pending until GitHub's rollup converges; it does not claim which attempt is latest or collapse distinct providers.

- _Approach:_ carry provider/integration identity and host-supported attempt ordering through the check observation
  boundary, define fail-closed treatment for missing or incomparable provenance, and select the latest authoritative
  attempt without combining evidence across heads. Coordinate the model with aggregate review status and the
  hosted-pending diagnostic path rather than adding a second check-state authority.

- _Captured during:_ `hosted-review-ci-failure-surfacing` boundary recon, 2026-09-07.
