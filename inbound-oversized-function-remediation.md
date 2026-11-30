# Inbound

## Inbound

### `[ ]` **Extract the native-landing settlement body back under the project size gate**
- _Created:_ `2026-09-19`
- _Id:_ `f5e71687`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-09-19).

- _Observation:_ `reconcileLinkedNativeDeliverySuffix` spans 422 lines against a `max-lines-per-function`
  ceiling of 100, and `native-landing.ts` is 1593 lines against a `max-lines` ceiling of 1000. The gate is
  green only because `eslint-suppressions.json:569` records per-rule _counts_ (1/3/6), and a count cannot
  observe a unit that grows worse while staying one unit. This is precisely the blind spot DEV-RULES.PROJECT
  names when it forbids re-running `--suppress-rule` to clear a red gate.

- _Approach:_ extract the added stages into named module-level functions, the way the same change already did
  for `observeNativeLandingEffectDisposition` and `standingRemoteTopOf` — at minimum the settlement-phase
  publish block, the local-ref rewrite and restoration-inventory loop, and the terminal absorb/record/publish
  block — so the file moves back toward the recorded ceiling instead of resting on a blind count.

- _Interim rationale:_ real, and a major. Deferred because the correction is a structural extraction of the
  most delicate settlement body in the package, and performing it inside a pre-publication fix increment adds
  more risk than it removes. It wants its own increment with its own verification.

- _Captured during:_ an approved deferral from the `delivery-post-landing-conflict-recovery`
  pre-publication standard review, disposition set `sha256:deb4baeb…`, 2026-09-18. The finding was
  verified against source before it was deferred; nothing here is an unconfirmed report.

### `[ ]` **Decompose the delivery execution handler and the command function inside it**
- _WU_Target:_ `delivery-handler-decomposition (planned)`
- _Created:_ `2026-09-19`
- _Id:_ `c94ac69b`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-19).


- _Observation:_ `src/handlers/delivery-execution.ts` is 6,598 lines, the only source file over 4,000, against a
  codebase where 790 of 891 files sit at or under 500. One module-private function, `executeDeliveryCommand`,
  holds 4,457 of them and dispatches internally on the verb. Its only test seam is `handleDeliveryExecution`
  accepting an injected `execute`, which replaces the entire function — so no arm can be exercised on its own,
  and every refusal reason inside it is unobserved. `candidate-coordinate-unavailable` and
  `candidate-verification-unavailable` have zero test hits anywhere in the suite.

- _Why a work unit rather than a sweep:_ the verb arms share one request envelope, a strict result union of about
  a hundred schemas, and a single `ResultSchema.safeParse` emission point, so separating them is a contract
  decision rather than a file move. `sync-handler-decomposition` is the precedent, and the handler it addresses,
  `src/handlers/sync.ts`, is 1,584 lines — a quarter the size of this one, which has no member at all.

- _Scope:_ structural, with no behavior change intended. The coverage it unblocks is
  `delivery-correction-convergence`'s to write; this work unit only makes it reachable.

- _Cohort:_ `architecture-remediation`, whose members share a theme rather than a design and each plan, build, and
  ship independently.

- _Captured during:_ `delivery-post-landing-conflict-recovery` conversion-set verification, 2026-09-18.

