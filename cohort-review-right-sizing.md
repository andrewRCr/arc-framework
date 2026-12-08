# Cohort: `review-right-sizing`

> _Identity and coordination record for this cohort. Membership is **derived** from each member's `Cohort`
> field — recorded here only as shared coordination, never as a roster or status table._

**Purpose:** Make the path from verification to merge lighter for the person and the agent while keeping its structure.
Each member changes one part of review and landing against one shared throughline (what must hold, the sequence for one
change, and who decides), so a part can land alone without the parts drifting apart.

---

## Coordination

`applicability-by-head-movement` lands first (the Owner, 2026-12-08); `review-orchestration-right-sizing` then moves
the Errand and the singleton onto one head-bound model. No member records a dependency edge.

### Shared contracts

- **The throughline** (what must hold, the sequence for one change, who decides). Owner:
  `review-orchestration-right-sizing`, in `draft-review-orchestration-right-sizing.md` § Throughline. Consumers: every
  member.

### Soft coordination

- `review-guidance-cut` and `local-review-default` both change `code-review-frontline` and `code-review-standard`.
  Whichever lands second re-reads its list against the other's change.
- `review-guidance-cut` removes only text a command or another passage already states. Text that waits on CLI work
  stays until `review-orchestration-right-sizing` ships that work.

### Cross-cohort

- `review-protocol-alignment` designs hosted review (`review-source-authority`, `host-policy-evidence`), which becomes
  an opt-in under `local-review-default`.
- `delivery-rebuild-continuity` moves the stack onto the head-bound model.
- `autonomy-levels` decides which of the remaining stops a level releases.

### Closeout criteria

Every member has shipped and the throughline has its shipped home.

---
