# Cohort: `test-suite-health`

> _Identity and coordination record for this cohort. Membership is **derived** from each member's `Cohort`
> field — recorded here only as shared coordination, never as a roster or status table._

**Purpose:** Keep the test suites reliable and affordable at every gate: time limits derived from measured hosted
durations, local admission that matches what checks use, tests selected by what a change reaches, and budgets that catch
a stage getting slower.

## Shared premise for the cohort

Measured on hosted runners over five nights, 2026-12-05 to 12-09: `main`'s whole-suite timeouts come mostly from
limits sized for Linux and macOS, which hosted Windows runs at a median 2.6× and spreads by up to about 2× between
nights. Contention between concurrent runs is not the main cause, so no member plans on that assumption. Case limits
are hang detectors that `test-suite-contention-hardening` derives from measured hosted durations; a stage getting
slower surfaces through `test-cost-budgets`. Free GitHub-hosted runners only.

---
