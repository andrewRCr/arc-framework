# Metadata: store-cross-call-sharing

| **State**  | **Owner** | **Branch** | **Class** | **Priority** |
| ---------- | --------- | ---------- | --------- | ------------ |
| `Planning` | `andrew`  | [none]     | `Heavy`   | `P2`         |

- **Cohort:** [none]
- **Depends On:** `store-operation-git-access`

- **Origin:** [internal]
- **Design:** `draft-store-cross-call-sharing.md`
- **Task List:** [none]
- **Review Rubric:** [none]

- **Current Workflow:** `draft-design`
- **Last Completed:** [none]
- **Next Task:** [none]
- **Blockers:** [none]

- **Next Action:** Continue draft-design on the rough draft: rewrite it as one coherent input, then shape the
    read session's reads and the latency check's fixture and bounds (the draft's § Continuity)

- **State at Handoff:** `8a8702cbd9b89acbce5b8e87907bc77ac47557c4`
- **Commit at Handoff:** `a6cb1bece0c1d6c702062d3c6ce1fe3e86d283e0`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Blockers

[none]

### Additional Context

- **Where `draft-design` stands.** The entry read is done: depth `high`, Class `Heavy` confirmed as composed, and the
  boundary decided as one work unit (the draft's § Decided, item 4). The draft is rough and was saved by the handoff;
  that save is not the workflow interlock's approval. Still to run, in order: an integrating rewrite (the draft grew to
  about 470 lines in one sitting), the shaping the draft's § Continuity names, the planning pass over the inbound list
  (ten entries here, `83ab318b` in `session-init-performance`'s list, and personal capture `66d98e09`),
  `assess-design-proportionality` over the settled design, `assess-draft-readiness`, `planning-review`, then the
  interlock.
- **Evidence** is in this unit's `runs/store-cross-call-sharing/` folder beside the PM files (working memory
  `bc30ebb4`): `draft-2026-12-08/` holds the traces, spawn records, profiles and the scripts that read them;
  `proto/` is the prototype's scratch clone at `a6cb1bece0`, with `proto.patch`, `proto-brief.md`,
  `proto-fixtures/` and my own re-measurement in `proto-verify/`.
- **The prototype runs only on fixture copies.** The approval (2026-12-08, 12:30 pm CT) was for a throwaway prototype
  in a scratch copy. It was never run against a real checkout, because session start pulls and refreshes other
  sessions' checkouts. Its switch is `ARC_PROTO_READ_SESSION` (levels 1–3); unset, the build behaves as shipped.
- **`project-manager.ARC` has decisions 1–5** (relayed 12:14 pm). Items 6–8 and the prototype's result are only in
  the draft; the PM brief lists what that role checks in it.

---
