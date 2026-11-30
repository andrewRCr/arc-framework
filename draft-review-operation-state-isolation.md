# Draft: Review Operation State Isolation

- **Origin:** `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).
- **Purpose:** Keep exact-target review operations isolated from unrelated stored-operation skew while preserving
  fail-closed validation and actionable diagnostics for state that actually affects the selected target.

---

