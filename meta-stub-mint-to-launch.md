# Metadata: stub-mint-to-launch

| **State**  | **Owner** | **Branch**                 | **Class** | **Priority** |
| ---------- | --------- | -------------------------- | --------- | ------------ |
| `Planning` | `andrew`  | `plan/stub-mint-to-launch` | `Light`   | `P1`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `draft-stub-mint-to-launch.md`
- **Task List:** [none]
- **Review Rubric:** [none]

- **Current Workflow:** `draft-design`
- **Blockers:** Awaiting DTI core; planned-set claim delivery must avoid a `session-locus-model` dependency cycle.

- **Next Action:** Once `decompose-transform-integrity` lands, settle whether claim support comes from
  `claimed-sweep-verbs`, moves here, or follows later; then refresh the draft and run adversarial review.

- **Commit at Handoff:** `9a271c714`

- **PR URL:** [none]
- **Completed:** [none]

## Pause

- **Paused By:** `andrew`
- **Since:** `2026-12-01T21:29:16.803Z`
- **Reason:** Held by the Owner until the storage work completes (2026-10-09)
- **Waits On:** the storage-cutover follow-ons landing, then regrounding against the landed store and locus

## Session Context

### Uncommitted Work

- Planning: rewrote `draft-stub-mint-to-launch.md` into the publication-authority and `arc launch` design. The
  draft is now `maturing`: it records the DTI core-only dependency and the unresolved claim-substrate cycle. The
  file passes Markdown lint.

### Remaining Work Before Returning to Task List

[none]

### Additional Context

- **Related Errand (2026-10-24):** "Refuse an unresolved Class when `arc stub` mints a planned stub" moved to
  `USER-INBOX § Errand` at the 2026-10-24 housekeep drain and is queued to run before the cutover; once it ships,
  `arc stub --commitment planned` refuses an unresolved Class. When planning resumes, after refreshing this checkout
  against base, hold D1's planned-set minting to the same rule.

### Blockers

Awaiting DTI core; planned-set claim delivery must avoid a `session-locus-model` dependency cycle.

---
