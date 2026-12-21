## Description

### `[ ]` **Run the store suites in CI only at the merge gate, as the integration and E2E tiers do**

- _Created:_ `2026-12-21`
- _Id:_ `44c236dd`

- _Source:_ `.arc/system/arc-checks.yml` § `test:store`; `DEV-RULES.PROJECT` § Test execution, § Hosted CI before
  verification attests
- _Observation:_ `test:store` is the one large suite the local merge gate still runs. In the 23 December gates whose
  timings survive, it took 7.6 minutes at the median and the next longest check 0.8. Session records hold 183 runs since
  10-31 (about 26 hours): 15 failed, 3 on the machine, 2 on the selection's own declaration and about 10 on the change.
  CI's `store` job makes the same selection on every pull request that changes code, and `ci-ok` requires it, so each
  would have failed there before merge.
- _Approach:_ add `ci_only: true` to `test:store`, the change `e50e6be672` made for `test:integration`, and bring the
  two `DEV-RULES.PROJECT` sections into line. `arc check run test:store` stays for a change to the store itself.
  `ci-cross-platform-hardening` and `test-suite-contention-hardening` also edit that file.
- _Captured during:_ `project-manager.ARC`, the Owner's question on local check time, 2026-12-21.
