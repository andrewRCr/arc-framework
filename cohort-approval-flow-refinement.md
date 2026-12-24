# Cohort: `approval-flow-refinement`

> _Identity and coordination record for this cohort. Membership is **derived** from each member's `Cohort`
> field — recorded here only as shared coordination, never as a roster or status table._

**Purpose:** Refine ARC's approval flow around one question: **what is the unit of approval, and how does widening,
routing, or retaining it compose across the review, commit, and integration boundaries?** `autonomy-levels` answers it
with one model: a level for each work unit that names where the agent next stops for a person, and a grant that records
what the person handed over. The other members deliver that model or serve it. `unit-scoped-review` and
`merge-ready-and-design-delegation` deliver the levels for design units. `errand-merge-release` lets a person give an
Errand's merge approval ahead. `errand-review-release` releases a granted Errand's review rounds. `merge-confirmation`
records a person's confirmation before a merge. `interlock-release-refinement` strips the release commands to the commit
boundary a level consults. `merge-approval-carry` keeps an approval across a clean base merge.

---

## Coordination

The cohort is cut around the autonomy-levels model. Each unit builds one part of it, in this order:

| Unit                                | What it builds                                                            | Built after                                            |
| ----------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------ |
| `errand-merge-release`              | The merge given ahead, first step                                         | `review-orchestration-right-sizing`                    |
| `autonomy-levels`                   | The model, and part 1: the grant and the Errand level                     | `review-orchestration-right-sizing`, by plan           |
| `errand-review-release`             | The release of a granted Errand's review rounds                           | `autonomy-levels`, `review-orchestration-right-sizing` |
| `merge-confirmation`                | A person's confirmation before merge                                      | `host-policy-evidence`                                 |
| `unit-scoped-review`                | Part 2: `task` through `implementation` for design units                  | `autonomy-levels`                                      |
| `merge-ready-and-design-delegation` | Part 3: `merge-ready` and above for design units                          | `unit-scoped-review`, `errand-review-release`          |
| `interlock-release-refinement`      | The always-on release commands, and the check of approval before a commit | `review-orchestration-right-sizing`                    |
| `merge-approval-carry`              | A merge approval and a confirmation kept across a clean base merge        | right-sizing's count of repeated approvals             |
| `commit-increments`                 | Nothing: it retires into `unit-scoped-review` once part 1's spec exists   | —                                                      |
| `execution-delegation-doctrine`     | Part 4: relays and orchestration, outside the cohort                      | —                                                      |

- **The second step of the merge given ahead has no edge.** The word at a queue's approval is built with
  `autonomy-levels`' grant. If `errand-merge-release` has not landed when that work reaches it, the step moves to that
  unit as its last task.
- **Retirements run by hand.** No cut shape retires a unit wholly into existing ones (capture `b3f0bf45` asks for one),
  so each runs once the retiring unit's inbound entries are placed and its list is empty: its draft is folded into the
  receiving one, a table records where each section went, an independent reader compares the two, and `arc abandon`
  removes the unit. `errand-autonomous-advance` and `lifecycle-advancement-provenance` were retired into
  `autonomy-levels` this way, the second's delivery-landing items going to `delivery-rebuild-continuity`.
  `commit-increments`' 4 entries and its retirement follow part 1's spec; `unit-scoped-review` depends on
  `autonomy-levels` in its place.
- **Why `unit-scoped-review` is kept.** Its subject, how far a design unit runs between the person's looks, is part 2's,
  and keeping its slug leaves the documents that name it valid.
- **Why `interlock-release-refinement` is kept.** It streamlines the release wrappers into the commit boundary
  (`draft-interlock-release-refinement.md`, § The release wrappers, streamlined), and its purpose is rewritten to say
  so, since the routing it was to refine goes. Its grant items are folded into `autonomy-levels`, the check that a
  person approved before a commit stays with it (`9473b395`), and its other entries and its old draft's sections are
  placed (`draft-interlock-release-refinement.md`, § The earlier sections, placed). It runs after
  `review-orchestration-right-sizing`, at a first size of 6 to 10 of the person's hours that no plan holds yet. Its
  always-on commit command lands before the first public release, the condition on which `autonomy-levels`' part 1 lands
  ahead of it; whether the rest does is decided when the plan is next reviewed. The record that supersedes ADR-017 and
  ADR-018 is written with its build.
- **What is planned before the first public release:** `autonomy-levels`' part 1, the always-on commit command,
  `errand-merge-release`'s first step and `merge-confirmation`. Any other member moves ahead of that release only if the
  pace allows.
- **The limits part 1 states are watched.** Once it lands, the project manager looks for each limit's sign at each inbox
  drain (`spec-autonomy-levels.md`, D2.11).
- **The delegation doctrine no longer precedes part 2.** `execution-delegation-doctrine`'s draft orders itself before
  `unit-scoped-review`'s planning, for the orchestration that unit once held. Levels say when the person looks and the
  doctrine says who executes, so part 2 depends on part 1 alone; orchestration and relays are the doctrine's.
- **The storage register.** `cohort-state-storage.md` has three open rows that name these units, one for
  `commit-increments` and two for `interlock-release-refinement`. The first is re-homed or closed when
  `commit-increments` retires; the other two stay with their unit.
- **`comprehension-preservation`** coordinates with `autonomy-levels` and with part 2: its orientation layer rides the
  stop reports and their reading guide.
- **Outside the cohort,** these records name `commit-increments`, still to retire, or `interlock-release-refinement`
  under its old purpose: `execution-delegation-doctrine`'s draft, meta and inbound list; `review-activity-contracts`'
  inbound list; the drafts of `instruction-optimization`, `documentation-surface-routing` and
  `customization-arch-realign`; and `cohort-state-storage`'s register. The retirement and the rewritten purpose each
  repoint them.

### Shared contracts

- **The model is `autonomy-levels`'.** One level for each work unit, the kinds of stop a level releases, the grant and
  the autonomy log are defined in `spec-autonomy-levels.md`. Every member uses that vocabulary and mints no parallel
  term.
- **A level releases only the stops it names.** Commits follow the level from `phase` up, review and publication follow
  it at the upper levels, and a merge approval is never a level's to give. Each owning controller still decides target
  validity, review evidence and integration readiness.
- **The grant is the one record of what a person handed over.** Where a commit waits on a person and no grant covers it,
  the record is the stop's acceptance, which `interlock-release-refinement`'s commit command writes from the answer its
  call carries.
- **Review evidence stays the review protocol's.** A grant may authorize the use of review's controllers, and the review
  protocol derives each disposition's authorization from the grant, the complete source-bound set and its own policy. No
  member keeps a second evidence model.

### Soft coordination

- **A merge always takes a person's own approval, never an inferred one. That is the cohort's floor.**
  `errand-merge-release` lets the person give it ahead for an Errand, under conditions the CLI checks at the exact head;
  no member lets a level or an agent supply it. The floor is what keeps "refine the approval flow" from sliding into
  "remove the approval."
- **`merge-approval-carry` and the floor.** It extends an approval a person gave across a clean base merge and makes
  none, so the floor holds.
- **Forward-compat with `composable-workflows`.** Express the relevant workflow procedures parametrically (e.g.
  process-task-loop over an increment-scope parameter; the wrapper-routing as a fixed procedure). The members
  define the parameters/contracts; CW owns extracting the loop into fragments — coordinate, don't pre-empt.

### Cross-cohort

- **`compaction-recovery` (`agent-context-optimization`)** — `unit-scoped-review`'s long-run backstop (not a
  blocker). A two-way alignment is open: that draft's blanket anti-long-session framing is likely overcautious
  against an orchestrated, bounded-context batch mode; reconcile rather than work around. Flagged into that draft.
  _Resolved 2026-06-28:_ `compaction-recovery` reframed compaction as first-class re-hydration with long-session
  viability and `session-recover` as the orchestration backstop — the alignment closed in `unit-scoped-review`'s
  favor.
- **`out-of-wu-entry` (`agile-parallelism`)** — owns the explicit-intent entry-signal family (`--errand` /
  `--housekeep` / `--new`, and a discussed `--plan`). `unit-scoped-review`'s "activate in batch mode" request is a
  sibling signal — sequence, don't duplicate.
- **The ADR-002 / P5 reckoning** — `unit-scoped-review` pushes against the bounded-session model and likely
  warrants an ADR (amend ADR-002 or a companion). The decision record's home is the WU; recorded here as the
  cohort's most consequential constitutional seam. _Update 2026-07-02:_ the constitutional layer moved upstream
  to `execution-delegation-doctrine` (below); the reckoning's home follows it, and `unit-scoped-review` applies
  the resulting doctrine at WU scope.
- **`execution-delegation-doctrine` (standalone)** — holds the two-half invariant (no judgment without a gate; no gate
  without a decision), the `DEV-RULES.ARC` § Sub-agent scope rewrite, the ADR-002 reframe and the four-flow delegability
  rubric, and takes relays and orchestration from the model as its fourth part.
- **`review-protocol-alignment` (cohort)** — `autonomy-levels`' Errand level consumes its source selection, request,
  activity, convergence, pass-accounting, and Owner-acceptance contracts. The Errand grant may authorize use of those
  controllers, but does not become another review evidence model. The approval-flow member produces the witnessed grant
  envelope; the review cohort must derive any exact disposition authorization from that envelope, the complete
  source-bound set, and its policy rather than trusting an agent-authored approval claim.
- **`review-orchestration-right-sizing`** — lands before part 1, the merge given ahead and the release commands: it
  rewrites the Errand's review and landing path. Its spec leaves approving fixes in advance to this cohort (its
  Non-Goals), so the arm of the finding mutation guard that a grant's policy uses is built here, by
  `errand-review-release`.
- **`host-policy-evidence`** — settles what a merge approval covers and when it ends, which `merge-confirmation`
  follows.

### Closeout criteria

Complete when every member ships or retires **and** the unit-of-approval model is coherent across the review, commit,
and integration boundaries — the shared vocabulary settled, no boundary's rule still reaching across the others by
default, and the floor intact: a merge always takes a person's own approval.

## Members

### `autonomy-levels`

_Exposes:_ the model: one level for each work unit naming where the agent next stops for the person, the kinds of stop a
level releases, the grant and the autonomy log. It builds part 1: the grant, and the Errand level under
`branch.protection: full`.

_Consumes:_ `review-orchestration-right-sizing`'s review contracts; `interlock-release-refinement`'s commit command.

### `commit-increments`

_Exposes:_ the review-increment and commit-increment vocabulary, until it retires into `unit-scoped-review`.

_Consumes:_ nothing from its siblings.

### `errand-merge-release`

_Exposes:_ the merge given ahead at an Errand's change gate, the check of its conditions at the exact head, and the
decision record both of its steps share.

_Consumes:_ `review-orchestration-right-sizing`'s rewrite of the Errand's landing path.

### `errand-review-release`

_Exposes:_ the arm in the finding mutation guard that a grant's policy uses, the reviewer's-grade policy, the riding
finding with its mark and its settlement at the merge ask, and the bounds on the review a grant runs unasked.

_Consumes:_ the grant; `review-orchestration-right-sizing`'s review contracts.

### `interlock-release-refinement`

_Exposes:_ the always-on release commands with a fixed grammar, and the refusal of a commit that waits on a person's
approval until the call carries their answer.

_Consumes:_ the model's statement of where a commit waits; `review-orchestration-right-sizing`'s rewrite of the
workflows that hold the routing tags.

### `merge-approval-carry`

_Exposes:_ a merge approval and a confirmation kept when the only change is a clean base merge.

_Consumes:_ right-sizing's count of repeated approvals, which decides whether it is built.

### `merge-confirmation`

_Exposes:_ the record of a person's confirmation before a merge, and its place in the merge ask.

_Consumes:_ `host-policy-evidence`.

### `merge-ready-and-design-delegation`

_Exposes:_ the levels `merge-ready`, `design-delegated` and `hands-off` for a design unit.

_Consumes:_ the model; `unit-scoped-review`; `errand-review-release`'s policy and bounds.

### `unit-scoped-review`

_Exposes:_ the levels `task` through `implementation` for a design unit.

_Consumes:_ the model; `commit-increments`' vocabulary.

## ADR anchors

- `adr-002` — the session model and agent-compatibility envelope, whose reckoning sits with
  `execution-delegation-doctrine`.
- `adr-016` — superseded by the model's record, written with part 1's build; `adr-018` and `adr-030` take a
  cross-reference there.
- `adr-017`, `adr-018` — superseded by the record written with `interlock-release-refinement`'s build, which carries
  `adr-018`'s trigger-set values forward.

---
