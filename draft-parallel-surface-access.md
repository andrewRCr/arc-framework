# Draft: parallel-surface-access — always-fresh access to common hub surfaces under parallelism

- **Origin:** [internal] — routed from `USER-INBOX § Work Unit` at the housekeep drain (2026-07-07); captured
  during `finalize-parallelism` BI-6 UX review, 2026-07-05.
- **Purpose:** Dissolve per-worktree staleness of cross-WU / hub-authoritative surfaces (`USER-INBOX`,
  `STATUS.USER`, upcoming `VECTOR.USER`, tracked `ROADMAP`) so "look at it in a worktree" always means fresh.
- **Provisional:** design direction only; no design authority until committed.
- **Dependency note (recorded at drain):** the capture's own approach names the delivery mechanism as
  _materialize-on-demand from a backing store_ (`strategy-state-storage.md` § What a Checkout Projects),
  and lists `arc-backend` as a coordination point. As captured this is a **consumer of that substrate**, not
  independently deliverable before it; the pieces that could precede it (render-on-demand `ROADMAP`, the hub-window
  projection) belong to `operational-state-docs` / `roadmap-tooling`, themselves downstream. Kept **provisional**
  at drain for that reason. Promote to `planned` only if an independent interim slice is carved out.

---

