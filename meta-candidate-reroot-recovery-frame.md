# Metadata: candidate-reroot-recovery-frame

| **State**  | **Owner** | **Branch**                             | **Class** | **Priority** |
| ---------- | --------- | -------------------------------------- | --------- | ------------ |
| `Planning` | `andrew`  | `plan/candidate-reroot-recovery-frame` | `Heavy`   | `P1`         |

- **Cohort:** [none]
- **Depends On:** [none]

- **Origin:** [internal]
- **Design:** `draft-candidate-reroot-recovery-frame.md`
- **Task List:** [none]
- **Review Rubric:** [none]

- **Current Workflow:** `draft-design`
- **Blockers:** `evidence-applicability` must merge before spec finalization — its base merge rewrites both
  files this work owns

- **Next Action:** Hold at `maturing` until `evidence-applicability` merges; then reground the draft against the
  merged files, run adversarial review, and assess formalization-readiness

- **Commit at Handoff:** `0c5e5c80d`
- **Session Type:** `Planning`

- **PR URL:** [none]
- **Completed:** [none]

## Pause

- **Paused By:** `andrew`
- **Since:** `2026-12-01T21:29:10.525Z`
- **Reason:** Held by the Owner until the storage work completes (2026-10-09)
- **Waits On:** the storage-cutover follow-ons landing, then regrounding against the landed store and locus

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

Planning work unit — no task list. The draft holds at `maturing` by design, not by interruption: the payload
shape cannot bind until `evidence-applicability` merges, because that merge rewrites both files it would bind
against. Sequence on resume:

1. Confirm `evidence-applicability` has merged to base, then merge base in.
2. Re-read the merged `subject-meta.ts` and `candidate-effective-target.ts` from the merged result — not from
   either pre-merge side. Its base merge resolves a conflict between PR #591's typed re-root code and its own
   convergence-projection refactor, and this work inherits whichever shape that resolution produced.
3. Reground the draft against those files and bind the payload shape.
4. Run the `adversarial-review` fire-point at the readiness boundary (`Class: Heavy` → neutral offer, pass cap 2).
5. Assess formalization-readiness; on `ready`, capture and advance the stage to create-spec.

### Additional Context

- Two sibling worktrees cannot session-init at all: `evidence-applicability` and `review-signal-convergence` each
  return `locusGuidance.kind: "unavailable"`. Both are at a real pending Candidate applicability decision, not a
  broken checkout — each committed an approved review fix after attestation. `arc review pre-publication <name>`
  composes the offer; `arc review status --work-unit <slug>` is the wrong door and reports a nonexistent
  operational failure. These are the live reproduction of this work unit's motivating failure.
- Read from any other checkout, `evidence-applicability`'s row reports a Candidate-id mismatch that does not
  exist. Its record carries subject-entry treatments this build's enum rejects, so the parse returns `null` and
  the guard misreports the cause. An errand to split that guard is queued; do not chase the mismatch.
- `arc review status --work-unit` is for stacked-delivery continuations only. For an Active pre-publication work
  unit the entry point is `arc review pre-publication <name>`.
- **A capture is held for this work unit (housekeep drain, 2026-10-11).** "Keep approved staged Candidate fixes
  recoverable across compaction" waits in `USER-INBOX § Work Unit` (`_Hold: true`), shaping the actionable
  `staged-change` recovery frame and correction-aware compaction load-set continuity. It is a fresh reproduction from
  `quality-gate-hooks` on 2026-10-10: with approved review fixes staged, `arc recover audit` returned
  `subject-unresolved: Candidate target requires establish-new-root`, because the staged-change branch bypasses the
  pending fix-authority handling in `subject-meta.ts`. Unstaging the same files restored the frame, and the audit then
  stopped at `load-set-drift`. Treat it as evidence for existing scenarios rather than new scope; integrate or reject
  it before this draft's readiness exit, since nothing surfaces it at session-init yet.

### Resume Evaluation — added 2026-09-19 by a sibling session

Written from outside this work unit, after `delivery-post-landing-conflict-recovery` shipped. Nothing below is a
decision for this work unit — it is staleness to evaluate before acting on the resume sequence above.

**The base target is farther than step 1 assumes.** `evidence-applicability` merged as `cbf075da7`; `main` is now
`eca39fc53`. Step 1 is still correct, just aimed at a moving target.

**Of the two files step 2 binds against, one moved and one did not.**

- `candidate-effective-target.ts` — unchanged since EA merged. Step 2's warning about inheriting whichever shape
  the conflict resolution produced still applies exactly as written.
- `subject-meta.ts` — changed by `674e436cd fix(locus): distinguish foreign Candidate schema skew`. Re-read it
  from current `main`, not from the EA merge result.

**The queued guard-split errand has shipped.** Additional Context says "An errand to split that guard is queued;
do not chase the mismatch." That is `674e436cd`. Its typed diagnostic is live and observable: a `recover audit`
on 2026-09-19 returned `candidate-record-schema-skew` — "Candidate record could not be read by this inspecting
build's schema … This foreign read does not establish cleanup eligibility" — for `decompose-conservation-coverage`,
`local-ci-capacity-qualification`, and `review-signal-convergence`.

**That fix corroborates the draft's thesis rather than obsoleting it — consider citing it.** Every row carrying
the new distinct code still came back as `kind: "unresolved-checkout"`. The draft argues that richer diagnostic
codes cannot fix the collapse because no consumer dispatches on the code. `674e436cd` added precisely a richer
code, and the row type did not change. That is a shipped, independent confirmation of the structural claim.

**One motivating claim may be overtaken — verify before designing on it.** The draft cites `session-guidance.ts`
rendering `Inspect checkout <path> before cleanup.` in _every sibling session_.
`b4b9fd0d0 fix(status): localize session-init attention to this checkout` touched that file. Observed on
2026-09-19 from a different checkout: `locusGuidance` came back `kind: "ready"` with `cleanup: []` and
`diagnostics: []`, while three sibling rows carried diagnostics — consistent with the complaint having been
fixed. Re-read the file before relying on that argument.

**The live-reproduction note is stale.** `evidence-applicability` shipped, closed, and was torn down; its
worktree is gone. `review-signal-convergence` still exists but now presents as `unresolved-checkout` with
`candidate-record-schema-skew`, which is a different cause than the pending-applicability-decision one described
above. Re-derive the reproduction set rather than trusting that paragraph.

**Fresh reproduction in this work unit's favor.** `delivery-post-landing-conflict-recovery`'s integration drove a
real non-`establish-new-root` Candidate state to resolution: the checkpoint returned
`state: candidate-applicability` / `nextAction: request-authority` with `choices: [covered, targeted-check,
changed]`, and it was settled through `arc candidate applicability resolve`. That is a live instance of exactly
the wider actionable state set the amended purpose argues for, outside the original single transition.

**Scheduling, for context only.** `RELEASE-GATES.md` records that this work unit does not wait on the delivery
set and can resume now. It also adds a not-yet-stubbed back-end lifecycle work unit to the corrective runway; its
scope boundary is that it must not redesign the Candidate-state projection this work unit owns. Coordinate at
that boundary if both become active.

### Blockers

`evidence-applicability` must merge before spec finalization — its base merge rewrites both
files this work owns

---
