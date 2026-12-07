## Description

### `[ ]` **Say in prepare-work-unit what to do with the spec review copy a convergence attestation exports**
- _Created:_ `2026-12-01`
- _Id:_ `aa1dd90d`

- _Observation:_ `prepare-work-unit` says nothing about the spec review copy that its convergence attestation exports.
  In `projection-team-scale`, the copy was committed under `verify-work-unit` Step 3's rule, and pre-publication then
  refused with `attestation-ordering-conflict`; the typed remedy recovered it. Verification's Step 3 and integration's
  Step 10 retry arm each say how to handle the copy after their attestation; pre-publication's does not.

- _Approach:_ first establish what pre-publication expects of the exported copy (commit it before or after which
  verb, or leave it staged), from the attestation and ordering code, then state it in `prepare-work-unit` beside the
  convergence attestation, in both copies.

- _Captured during:_ `projection-team-scale`'s close report (relayed by project-manager.ARC, 2026-11-30 5:49 pm), left
  out of the Errand `lifecycle-gate-text` because the right instruction needs the ordering established first.
