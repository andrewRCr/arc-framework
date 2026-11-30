# Inbound

## Inbound

### `[ ]` **Reconsider the `review increment` term holistically**
- _Created:_ `2026-06-12`
- _Id:_ `c8627b79`

- _Routed from:_ `USER-INBOX § Backlog` (`WU_Target: commit-increments`), housekeep drain (2026-06-12); captured
  during `merge-safety-mechanism` Task 1.2 after a batch-review proposal surfaced the wording problem.
- _Concern:_ `review increment` reads as "an increment of review" and is inaccurate under deferred review, where
  the unit is reviewable but not yet reviewed. The sharper concept is a bounded unit of work that constitutes a
  reviewable unit. The acute wording symptom is phrasing like "review 4.2 as a single increment?", which can read
  as the agent reviewing rather than implementing one reviewable increment for human review.
- _Proposed:_ decide the term alongside the paired `commit increment` vocabulary this WU owns. Options include
  `reviewable increment`, a `review boundary` / `commit boundary` pair, or another term; keep the rename cascade
  whole rather than creating a canonical-but-inconsistent gap. Exclude ADRs as historical record.
- _Scope:_ approximately 72 occurrences across roughly 22 files, with two-copy sync for methodology surfaces.
  Coordinate with `naming-conventions` only for any general prose-vocabulary convention it codifies.

### `[ ]` **Let agents shape completion gates when recommending a held commit**
- _Created:_ `2026-06-12`
- _Id:_ `7bad88b5`

- _Routed from:_ `USER-INBOX § Backlog` (`WU_Target: commit-increments`), housekeep drain (2026-06-12); captured
  during `merge-safety-mechanism` Task 1.2 alongside the term concern.
- _Concern:_ the completion gate currently derives the literal prompt from `commitInterlock` mode, producing
  contradictions when the agent's own recommendation is to hold the commit, such as "recommend holding this until
  the next task lands. Commit and proceed?". The literal verb fights the intended structured approval gate.
- _Proposed:_ separate the invariant from the string: preserve one explicit gate that names the work approval,
  available commit action, and advancement target, while allowing context-fitting wording such as "Approve work;
  hold the commit until X?". The current rules handle a user overriding with `y; hold the commit`; this fills the
  agent-proactive recommendation case already motivating this draft's commit-interlock prompt work.

### `[ ]` **Coordinate vocabulary + decoupling with the new sibling `unit-scoped-review`**
- _Created:_ `2026-06-15`
- _Id:_ `38fc17ec`

- _Routed from:_ cross-member cohort coordination, 2026-06-15.
- _Coordination:_ `unit-scoped-review` joined the cohort — it widens the _review_
  increment to whole-WU scope (the limit of a leaf/phase/WU axis) and carries a hard `Depends On` to this WU.
- _Vocabulary:_ it introduces "review increment = whole WU." The term reconsideration above must settle jointly
  with it — keep the rename cascade whole; don't land a canonical term here that the WU-scope case then bends.
- _Decoupling:_ its per-leaf-commits-_during_-a-WU-batch property IS this WU's deferred-review-releases-commits
  fix at maximal scope. Confirm the fix generalizes to a WU-spanning batch (handoff-clean leaf commits; bundling
  signals still fire within the batch).
- _Provenance:_ the parallel approval-provenance-state concept (§ Unknowns) composes with its batch authorization
  (a provenance source with WU scope) and its deviation ledger. See `cohort-approval-flow-refinement.md`.

### `[ ]` **Vocabulary + gate-shaping compose with `execution-delegation-doctrine`**
- _Created:_ `2026-07-02`
- _Id:_ `7eba16d0`

- _Routed from:_ `--plan` grooming session (2026-07-02) that minted `execution-delegation-doctrine`
  (standalone planned stub).
- _Principle anchor:_ the "let agents shape completion gates" entry above is a local expression of the doctrine's
  "no gate without a decision" half (a stop must carry a decision; separate the invariant from the literal
  string) — anchor its design rationale there rather than deriving it locally.
- _Vocabulary:_ the review-increment term reconsideration should also accommodate the doctrine's graduated-scope
  framing (increment scope as a parameter: leaf / phase / WU) so the rename cascade lands once across all three
  cohort consumers and the doctrine WU.

### `[ ]` **Give an open planning stage a durability save that is not a review increment**
- _WU_Target:_ `commit-increments`
- _Created:_ `2026-09-19`
- _Id:_ `8e540064`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-19).


- _Observation:_ A planning stage's artifacts reach git only at its ceremony commit, so an open stage accumulates
  uncommitted work for as long as it stays open — and nothing bounds that. A stage that re-enters stays open
  across sessions: `delivery-post-landing-conflict-recovery` carried a 1228-line untracked task list plus modified
  spec and notes across three. The exposure is linear in stage duration with no ceiling, and it is invisible
  because each individual session looks normal.

- _Why it bites:_ there is no baseline to recover from. A bad edit, a crash, a stray `git checkout`, or a worktree
  removal loses work that only exists in one working tree. It cost a ~260-line reconstruction in this WU when an
  unanchored string splice deleted three design sections; recovery was possible only because the region had been
  read in full earlier in that same session. The rule did not cause the mistake, but it converted a recoverable
  one into an unrecoverable one.

- _The sharpest case:_ the handoff ceremony is already an approved, structured boundary that commits the meta —
  and it deliberately leaves the artifacts uncommitted. `SESSION-NOTES` then carries a prose description of the
  work ("1228 lines, 8 phases, 42 parent tasks") standing in for content git could have held. A session boundary
  is exactly where durability matters most, and the gate is already there.

- _Approach:_ keep the ceremony commit as the semantic boundary; add a save that is explicitly not a review
  increment — the commit-versus-review decoupling this work unit owns. The invariant exists so work is not
  advanced or merged without review, not to keep the disk unbacked. Cheapest correct shape: handoff commits
  in-progress planning artifacts on the WU's private branch, with the finalize ceremony still the semantic close.

- _Counter to weigh, not to dismiss:_ this lands an artifact in branch history before it satisfies its own
  contract, and a reader of `git log` sees it. Mitigations are that the branch is private and append-only until
  integration and the subject can mark it — but it is a genuine trade, and the scope owner decides it.

- _One justification that does not survive checking:_ "the artifact is invalid until the checklist passes." The
  in-progress task list passed markdown, descriptor and ARC contract gates as it stood. Unfinished is not
  invalid, and git does not object to unfinished.

- _Files:_ `.arc/system/workflows/arc/generate-tasks.md` (the staging-discipline line and Finalize),
  `.arc/system/workflows/arc/session-lifecycle/session-handoff.md`, `DEV-RULES.ARC` § Review-Increment Invariant
  and § Commit Discipline.

- _Captured during:_ `delivery-post-landing-conflict-recovery` planning, 2026-09-17.

### `[ ]` **Plan the increment ratchet against the storage contract's task close verb**
- _WU_Target:_ `commit-increments`
- _Created:_ `2026-10-03`
- _Id:_ `20165733`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-03).


- _Observation:_ `spec-storage-contract.md` D16 adds one close verb that, from the storage flip, owns task completion:
  it marks a set of tasks complete — one, a parent, a phase, or several phases — and captures that increment's commits
  (`HEAD` or named commits) into their task records, running after the commit it never makes. Write-back refuses a
  hand tick. Nothing in the capture assumes one task per commit or per increment, so a raised review-increment floor
  composes with it. The flip rewords the review-increment invariant only to say a persist is a save, not a commit;
  the broader loosening into a tunable default stays this work unit's and `unit-scoped-review`'s
  (`approval-flow-refinement`). `draft-commit-increments.md` does not yet name this dependency.

- _Approach:_ at the next planning pass, design the ratchet's task-close step through the close verb rather than
  hand-ticking, and confirm the per-task default, the project and user floors, and the conversational override each
  close one increment's tasks in a single call.

- _Captured during:_ `storage-contract` create-spec, 2026-09-30.

