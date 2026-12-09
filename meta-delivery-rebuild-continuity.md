# Metadata: delivery-rebuild-continuity

| **State**  | **Owner** | **Branch**                         | **Class** | **Priority** |
| ---------- | --------- | ---------------------------------- | --------- | ------------ |
| `Planning` | `andrew`  | `plan/delivery-rebuild-continuity` | `Heavy`   | `P1`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `draft-delivery-rebuild-continuity.md`
- **Task List:** [none]
- **Review Rubric:** [none]

- **Current Workflow:** `draft-design`
- **Blockers:** [none] — the storage-substrate hold (Owner, 2026-09-24) ended with the storage cutover (#1410,
  2026-11-30); `main` merged 2026-12-09. The Candidate removal alone waits for `store-format-boundary` in base.

- **Next Action:** Re-scope at `draft-design` from `review-orchestration-right-sizing`'s Delivery Boundary
  (`ffb58c84`): D4 and D6 against the store and the head-bound model, then create-spec — a full adversarial pass,
  then Gate 1

- **Commit at Handoff:** `36320b547`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

[none]

### Additional Context

- **The hold ended (2026-12-09).** The storage cutover landed (#1410, 2026-11-30), and `main` was merged into this
  checkout on 2026-12-09 at `a51edea99e`; the re-scope reopened `draft-design`. The record of the hold follows.

- **Held for the storage-substrate program (Owner, 2026-09-24).** Planning and operational state — metas, drafts,
  specs, task lists, backlog, completed, and the git-notes user state — moves off tracked branch files into same-repo
  `refs/arc/*` behind a pluggable storage-backend contract, and git notes retire. Resume only after that cutover.
  Nothing here needs design work before it, and the storage program itself is not this work unit's concern. The
  direction lives in `STORAGE-PROGRAM.md` (the primary checkout's user directory),
  `analysis-stacked-delivery-build-vs-compose.md` (§ 6.1 D4, § 8 rewritability, § 9 observe-and-attest, § 10 options —
  option 3 was selected), `analysis-storage-substrate-direction.md`, and ADR-035 (Proposed); the last three land on
  main through the first execute-bound Errand in `USER-INBOX`.

- **While held:** no `arc park`, no teardown, and no base merge — expect behind-base advisories at session-init. At
  the storage cutover this work unit's artifacts are imported from the plan branch head, as for any planning-only work
  unit.

- **On resume, re-scope D4 and D6 first.** With lifecycle state off the code branch, members can be real commits on
  real branches, so D4's constructor-and-recut middle is expected largely to dissolve, and D6 depends on D4. D1's
  evidence carry by contribution equivalence becomes the central ARC-owned piece under observe-and-attest, and a
  configurable history policy (rewrite-with-lease by default) lets provider tools restack while ARC observes and
  attests. D1–D3, D8, and D9 are expected to survive.

- **A held position, not an oversight.** The draft is not retired, and Gate 1, Gate 2, `repoint-design`, `finalize`,
  and `set-stage` have not run. The folds of passes three through fifteen and the fix approved after pass fifteen have
  not been attacked by an adversarial pass of their own: the planned narrow sixteenth pass never ran, and its scope
  snapshots lived in session scratch and are gone. After the re-scope a full pass is the likelier scope anyway.

- **Checkpoints.** `8c43f7a7d` holds the spec and draft through that fix. `436218f2c` on
  `spike/delivery-rebuild-continuity-model` (pushed) holds the draft's "scratch model" — the bash git-algebra model and
  its case catalogue, whose `README.md` maps each case and flag. The spike branch never merges and is deleted at
  archive. Having no Errand record or meta, it is named "cleanup may be required" by the pre-commit foreign-write
  advisory — leave it.

- Apply a disposition set by sweeping the **claim family**, never the cited instances. Three of pass one's ten
  fixes were defective in exactly that way — each repaired the line the finding quoted while the same claim
  survived elsewhere in the spec — and the systematic fourteen-family sweep that replaced the habit then turned
  up three more residues no finding had named. An instance-only fold looks green and the next pass re-finds it.

### Blockers

[none] — the storage-substrate hold ended with the storage cutover (#1410, 2026-11-30).

---
