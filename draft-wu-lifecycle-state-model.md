# Draft: wu-lifecycle-state-model — async-first WU lifecycle state model

- **Origin:** [internal] — consolidated from seven `USER-INBOX` captures at the housekeep drain (2026-07-07);
  all surfaced during `finalize-parallelism` planning and wave-1 dogfooding (2026-07-04 → 2026-07-06).
- **Purpose:** Split ARC's conflated lifecycle verbs into two clean axes — **planning-completeness** (a property
  of the work) and **activation/scheduling** (an act) — so async parallelism can hold impl-ready WUs in the
  backlog until bandwidth frees, and so `arc start` / `activate` stop being path-dependent and readiness stops
  being read off the wrong field.
- **Re-scoped:** at the `state-storage` re-cut (2026-09-28). Its placement and record entries moved to
  `storage-seam` and `storage-contract`, where lifecycle state becomes a record field and placement a projection.
  It keeps the state axes and their vocabulary, and waits on `storage-cutover`.

---

