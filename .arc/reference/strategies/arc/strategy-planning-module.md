# Strategy: Planning Module · `arc-in-git`

> **Decision guide:** [The Planning Module](https://andrewrcr.github.io/arc-framework/work-planning/#the-planning-module)
> on the docs site covers when arc-in-git fits, scaling considerations, and the external tracker
> alternative.

`pm.mode: arc-in-git` selects ARC's built-in planning workflow for capture, backlog organization, and work sequencing.
ARC stores the records and projects their files under `.arc/` in each checkout. [State Storage][state-storage] explains
how the store, the checkout, and synchronization fit together.

---

## Contents

- [What It Installs](#what-it-installs) — capture surfaces and directory shape
- [Inbox Family](#inbox-family) — per-inbox orientation: purpose, lifecycle, write discipline
- [How Work Flows Through](#how-work-flows-through) — routing by intent, ownership, and character
- [Shared-Inbox Write Discipline](#shared-inbox-write-discipline) — routing, removal, and visibility
- [State-Dir Promotion](#state-dir-promotion) — `provisional/` → `planned/` commitment semantics
- [Cohort Wrapper Subdirs](#cohort-wrapper-subdirs) — codified sibling sets, backlog-only
- [When to Use Arc-in-Git](#when-to-use-arc-in-git) — fit and scaling boundaries
- [Relationship to Core ARC](#relationship-to-core-arc) — what changes without it

---

## What It Installs

ARC seeds `INBOX.USER.md` and `WORKING-MEMORY.md` for a resolved identity during setup in every PM mode. The planning
module uses the personal inbox for live capture, the project inbox for deferred atomics, and backlog stubs for work
with a durable home. Paths below are relative to `.arc/`.

| Surface          | Path or command                         | Scope    | Use                                 |
| ---------------- | --------------------------------------- | -------- | ----------------------------------- |
| Personal inbox   | `user/<identity>/INBOX.USER.md`         | Personal | Live capture in Errand or Work Unit |
| Project inbox    | `backlog/INBOX.PROJECT.md`              | Project  | Deferred atomics without a home     |
| Design-unit stub | `backlog/{planned,provisional}/<slug>/` | Project  | Meta and any planning companions    |
| ROADMAP          | `arc status --project`                  | Project  | Readiness and sequencing            |

ARC projects each stored stub with its meta and any other records it holds. ROADMAP renders from stored design-unit
metas, lifecycle placement, and dependency evidence on request. See [Work Organization][work-org] § ROADMAP
for the source of truth and readiness rules.

---

## Inbox Family

The capture surfaces split by **ownership** (personal vs. project-shared) and **work character**
(atomic vs. multi-step):

- **Personal** — ARC projects the current identity's `user/<identity>/INBOX.USER.md` in each eligible checkout.
  The identity can capture whenever a concern surfaces. See [Session Operations][session-operations] § INBOX.USER
  for the lifecycle and entry grammar.
- **Project-shared atomic** — ARC projects the shared inbox record at `backlog/INBOX.PROJECT.md`. Multi-step work
  routes to a design-unit home.

§ How Work Flows Through covers the routing choices.

### `backlog/INBOX.PROJECT.md` — project-shared atomic capture

This queue holds deferred Errand-class concerns without a design-unit home. Read it with `arc inbox project`, which
shows what is ready, what waits and for what, and what needs a decision or a review. Housekeep routes a deferred atomic
entry here after confirmation. An atomic concern can also be queued for Errand execution or retained in the personal
inbox by explicit choice. The anti-rider concern-identity test limits incorporation to work the receiving change already
covers. When planning incorporates an entry into the design unit's spec or task list, activation's cleanup step removes
it after the transition; entries not incorporated stay. Independent concerns can run as Errands. The Errand workflow
moves the source entry at start under full protection, unless it is edited after the start reads it, and removes it at
completion under partial protection if its version still matches. The store's history records deletions and moves into
and out of the inboxes. Spec-worthy work routes to a design unit.

**Entry shape:** H3 with a `[ ]` checkbox and bold title, followed by italic-descriptor bullets — `_Observation:_`,
`_Proposed action:_`, `_Scope:_`, `_Branch:_`, `_Captured during:_` (and others as the entry warrants). Entries sit
under a `## Inbox` H2 wrapper (the H2 layer below the file H1). `INBOX.USER` shares the shape but splits into
`## Errand` / `## Work Unit` in lieu of `## Inbox`, and its multi-step entries carry the `WU_Target` grammar — see
`strategy-session-operations.md` § INBOX.USER. Multi-line bullets within an entry separate with blank lines
(loose-list per `strategy-task-list-formatting.md` § Blank-Line Discipline).

Work outside the design unit is committed with the `standalone (...)` footer; browse that history with
`arc log standalone`.

### Write-discipline summary

Capture into the personal record with `arc route --to personal`, selecting its `Errand` or `Work Unit` section.
Housekeep moves confirmed deferred atomics with `arc route --to project` using the source entry's ID and version.
Both forms write to the local store. Permitted edits to either projected inbox go through `arc save`. See
[DEV-RULES.ARC][dev-rules] § Discovered Work Routing for the routing discipline.

---

## How Work Flows Through

Route by urgency and ownership. Apply the anti-rider test to work within the current change. In-scope multi-step work
goes into the task list, and a same-concern micro-cleanup can fold into the change. Route concerns that belong to a
different live design unit to its inbound list when admitted, then notify its owner. An urgent, independent atomic
concern takes the Errand workflow. Capture deferred concerns in the personal inbox.

Housekeep normally drains between design units and can run on demand during one. The drain checks each capture's home
and confirms placement before routing. Errand-shaped items take the execution, project-inbox deferral, or explicit
retention outcome. Concerns that need a design unit route to an existing design unit or a new backlog stub. `WU_Target`
names a candidate for the routing gate to verify. A stub can hold a draft that develops into a spec when ready. See
[Discovered Work Routing][route-discovered-work] and [Work Planning][work-planning] for the routing and design rules.

---

## Shared-Inbox Write Discipline

The [drain workflow][drain-inbox] uses `arc route` to move a confirmed deferred Errand to the project inbox.
The version check binds the move to the listed source entry. The verb can also insert an entry from standard input,
and the store accepts authorized edits to the inbox projection. The [routing method][route-discovered-work] governs
when to use each path.

Planning can incorporate a concern that the design unit's own change covers. Captures that name the design unit and
entries in its inbound list are settled by their outcomes as planning proceeds, and [activation][activate-design-unit]
refuses while one remains. A concern taken from the project inbox or from an untargeted personal capture is folded into
the spec or task list during planning, and activation's cleanup step removes its entry after the transition. The saved
work and the store's history carry the evidence of incorporation and removal. The source inbox continues to hold
independent concerns for their own disposition.

Saved entries are available to other eligible worktrees sharing the local store as their projections refresh. Teammates
in other clones see the shared changes after successful publication and pull of state. Concurrent changes are subject
to the store's merge rules and write checks.

---

## State-Dir Promotion

A backlog stub's stored placement has one of two commitment tiers:

- `backlog/planned/<slug>/` projects a committed design unit for sequencing on ROADMAP.
- `backlog/provisional/<slug>/` projects an idea awaiting commitment, outside ROADMAP's planned-work list.

Commitment expresses a maintainer's decision to sequence the work. A developed draft can remain provisional, and a
committed stub can be brief. The drain normally uses provisional for an unvetted new concern. Deliberately committed
backlog work can start in planned with a resolved `Class`. `arc stub` records the chosen commitment and priority,
creates the design unit's meta, and projects it in that tier.

`arc promote` records the move from provisional to planned and requires a resolved `Class`. ARC reprojects the
stub and its artifacts at the new location. `arc demote` reverses the tier and preserves the resolved Class. The
meta's `State` remains `Planning` across either move. The next ROADMAP render uses the resulting stored placement
and applies the usual readiness and ordering rules. See [Work Organization][work-org] § Design Unit State.

---

## Cohort Wrapper Subdirs

Formally codified sibling sets use cohort records. The backlog projection uses the member's `Cohort` field
to nest its folder inside the commitment tier. A standalone stub sits directly under that tier.

```text
backlog/planned/<cohort>/<slug>/
backlog/provisional/<cohort>/<slug>/
```

`arc stub --cohort` enrolls a new member in the planned tier. Tier changes preserve the cohort path, and ARC
projects the live cohort documents under the planned backlog. A checkout's own in-flight work projects under
`active/current/` by default, with copies of its live cohort documents. Other selected in-flight work projects
under `active/in-flight/`, in `design-units/<slug>/` or `errands/<slug>/` by kind. `layout.active: flat` puts the
checkout's current work and its cohort copies directly in `active/`. See [Concurrent Work][concurrent-work] for the
projection layout.

ROADMAP reads members' stored metas and placement for both standalone and cohort-wrapped backlog entries.

---

## When to Use Arc-in-Git

Use arc-in-git when the team wants ARC to hold its shared backlog and readiness view. The store keeps the records under
`refs/arc/*`, so teammates can exchange backlog updates while planning is detached or implementation branches are
still in flight. `arc sync` pulls state and publishes eligible changes before its independent branch leg. The shared
backlog's freshness depends on saving edits, publishing them, and pulling state in the receiving clone.

Separate records let teammates work on different items in parallel. Concurrent changes to the same record reconcile
under the store's merge rules, and some edits can require conflict resolution. `arc status --project` renders the
backlog and readiness from the state the clone holds. Add `--fetch` when you need to pull state before reading it.

Choose `pm.mode: external` when the team wants an external tracker to own assignment and global status for its
issue, board, or sprint workflow. ARC's built-in store supplies the shared, branch-independent backlog in arc-in-git.
An external tracker can retain its own assignment and status, while ARC owns design-unit execution and quality gates.
The meta's `Origin` links the external item. Tracker notifications and automated status synchronization require
project-specific tooling.

---

## Relationship to Core ARC

Core ARC provides design-unit records, Errands, and the project status view in every PM mode. A resolved identity also
has a personal inbox and working memory. The design-unit workflow uses the same store for planning and execution. A
spawned start plans detached at base, an in-place start on the checkout's current HEAD. Activation creates the work
branch from a detached or base checkout and adopts any other branch an in-place start kept. The design unit projects
into the active layout for its checkout.

With `pm.mode: arc-in-git`, the planning module adds conventions for using the project inbox for deferred atomics
and the backlog tiers for spec-worthy work. In `none` or `external` mode, deferred routing follows the project's
convention or tracker workflow. ARC's underlying store and verbs can still represent backlog and project inbox records.

---

## Related Documentation

- [Work Planning][work-planning] — Planning pipeline, spec forms, depth model
- [Work Organization][work-org] — Branching, archival, the ROADMAP readiness view, and design-unit state
- [DEV-RULES.ARC][dev-rules] § Discovered Work Routing — Capture and placement rules
- [Process Task Loop][process-loop] § Atomic Task Completion — atomic task execution and routing

---

[work-planning]: strategy-work-planning.md
[work-org]: strategy-work-organization.md
[dev-rules]: ../../../system/rules/DEV-RULES.ARC.md
[process-loop]: ../../../system/workflows/arc/process-task-loop.md
[state-storage]: strategy-state-storage.md
[session-operations]: strategy-session-operations.md
[concurrent-work]: strategy-concurrent-work.md
[route-discovered-work]: ../../../system/methods/route-discovered-work.md
[drain-inbox]: ../../../system/workflows/arc/supplemental/drain-inbox.md
[activate-design-unit]: ../../../system/workflows/arc/design-unit-lifecycle/activate-design-unit.md
