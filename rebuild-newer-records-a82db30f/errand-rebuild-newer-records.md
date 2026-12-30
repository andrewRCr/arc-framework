## Description

### `[ ]` **Refuse promptly, naming the update, when an old build meets records a newer build wrote**

- _WU_Target:_ `TBD`
- _Hold:_ `true`
- _Created:_ `2026-12-21`
- _Id:_ `843d209c`

- _Hold rationale:_ retained at the 2026-12-21 drain: waits for a queue; `project-manager.ARC` ranks the held pool.

- _Observation:_ on a checkout six days and 207 commits behind `main` (`6ba21605e7`), after other checkouts on newer
  builds had written records in the in-flight-by-kind layout (#1536), `arc recover audit` and `arc save` each ran
  about five minutes and stopped with "Projection lease lost: Projection lock could not be renewed before its last
  confirmed lease deadline … Retry after the lock or Git directory is available." A retry at lower machine load failed
  the same way after 316 s. Nothing else held the lock. The remedy that worked was updating the checkout to `main`:
  the new build re-laid the projection in 7 s and saved in 1 s. The refusal named the wrong remedy and took minutes to
  arrive, where `DEV-RULES.PROJECT` § Recovery-complete refusals asks for the observed condition and an actionable
  remedy. The lease is 120 s, renewed every 10 s (`ADVISORY_LEASE_DURATION_MS`, `ADVISORY_LEASE_RENEW_INTERVAL_MS` in
  `src/lib/renewable-lease.ts`), so the old build's projection work kept renewal from running for over 110 s.
- _Approach:_ find what the old build's projection spends minutes on when it meets newer records (work that starves
  the renewal timer, or a loop over records it cannot read); fail closed early with "this checkout's build predates
  records in the store; update it (merge `main`) and retry", in line with the Stored formats rule that additions fail
  closed on older builds until they merge base. Since an old build cannot be changed after the fact, the fix protects
  checkouts that fall behind later builds.
- _Captured during:_ `test-suite-contention-hardening` draft-design, taking in `main` after a six-day pause
  (Owner-approved capture, 2:33 pm CT 2026-12-15).
