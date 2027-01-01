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
- [Direction](#direction) — the project's order of work and a person's own, each place with its reason
- [How Work Flows Through](#how-work-flows-through) — routing by intent, ownership, and character
- [Shared-Inbox Write Discipline](#shared-inbox-write-discipline) — routing, removal, and visibility
- [State-Dir Promotion](#state-dir-promotion) — `provisional/` → `planned/` commitment semantics
- [Cohort Wrapper Subdirs](#cohort-wrapper-subdirs) — codified sibling sets, backlog-only
- [When to Use Arc-in-Git](#when-to-use-arc-in-git) — fit and scaling boundaries
- [Relationship to Core ARC](#relationship-to-core-arc) — what changes without it

---

## What It Installs

ARC seeds `INBOX.USER.md` and `WORKING-MEMORY.md` for a resolved identity during setup in every PM mode. The project
inbox holds decided Errand-shaped work in every mode except `external`. A direction document holds an order of work, in
every mode, once its first item is written. The planning module adds backlog stubs, and the conventions for their tiers,
for work with a durable home. Paths below are relative to `.arc/`.

| Surface            | Path or command                         | Scope    | Use                                   |
| ------------------ | --------------------------------------- | -------- | ------------------------------------- |
| Personal inbox     | `user/<identity>/INBOX.USER.md`         | Personal | Live capture, not decided yet         |
| Project inbox      | `backlog/INBOX.PROJECT.md`              | Project  | Decided Errand-shaped work            |
| Project direction  | `backlog/DIRECTION.PROJECT.md`          | Project  | The project's order, with its reasons |
| Personal direction | `user/<identity>/DIRECTION.USER.md`     | Personal | One person's own order                |
| Design-unit stub   | `backlog/{planned,provisional}/<slug>/` | Project  | Meta and any planning companions      |
| ROADMAP            | `arc status --project`                  | Project  | Readiness, below the project's order  |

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
- **Project-shared atomic** — the project inbox, which ARC projects at `backlog/INBOX.PROJECT.md`. Multi-step work
  routes to a design-unit home.

§ How Work Flows Through covers the routing choices.

### `backlog/INBOX.PROJECT.md` — project-shared atomic capture

It holds Errand-shaped work that is worth doing, ready or waiting on something it names, in every `pm.mode` except
`external`. Read it with `arc inbox project`, which shows what is ready, what waits and for what, and what needs a
decision or a review. Housekeeping moves an entry here from a personal inbox and reviews the ones nobody has answered
about for a while; a session that has already decided with its person may add one directly. Choose from it with
[choose-errands][choose-errands]. Starting an Errand takes the entry out under full protection; under partial protection
its close does, and leaves an entry that was edited meanwhile. The anti-rider concern-identity test limits what a design
unit takes in to work its change already covers, and such an entry moves to the unit's list first. The store's history
records each move, and each removal by command with its reason. Spec-worthy work routes to a design unit.

**Entry shape:** H3 with a `[ ]` checkbox and bold title, the labels (`_Kind:_` and `_Area:_` with their values in
backticks, and `_Waits on:_` while it waits, with only the names ARC can check in backticks), one opening sentence that
says what goes wrong and for whom, then italic-descriptor bullets — `_Observation:_`, `_Proposed action:_`, `_Scope:_`
(and others as the entry warrants). Entries sit under a `## Inbox` H2 wrapper (the H2 layer below the file H1).
`INBOX.USER` shares the shape but splits into `## Errand` / `## Work Unit` in lieu of `## Inbox`, and its multi-step
entries carry the `WU_Target` grammar — see `strategy-session-operations.md` § INBOX.USER. Multi-line bullets within an
entry separate with blank lines (loose-list per `strategy-task-list-formatting.md` § Blank-Line Discipline).

Work outside the design unit is committed with the `standalone (...)` footer; browse that history with
`arc log standalone`.

### Write-discipline summary

Capture into the personal record with `arc route --to personal`, selecting its `Errand` or `Work Unit` section.
Housekeeping moves, edits, splits and removes entries by command (`arc route` and `arc entry`), each at the version it
was read at, so that a change another session made is never overwritten. Saving either inbox's file with `arc save`
still works, and checks and records none of that. See [DEV-RULES.ARC][dev-rules] § Discovered Work Routing for the
routing discipline.

---

## Direction

A **direction document** says what is wanted, in order, with the reason for each place. The project's order of work
lives in the project's document. Each person can keep an order of their own beside it, in theirs. Neither document
exists until its first item is written.

```markdown
## Orchard irrigation ready before summer

- _Id:_ `c62e971a`
- _Why here:_ The young trees need reliable water before the dry season.
- _By:_ `2031-05-17`
- _Done when:_ every row gets water in a full trial run

### Install drip lines along the west rows

- _Id:_ `e74ac3d2`
- _Work:_ `west-row-irrigation`
- _Why here:_ The west rows dry out first in afternoon sun.

## No outcome

### Label the tool shed shelves

- _Id:_ `72f6e4b9`
- _Why here:_ Volunteers lose time looking for pruning tools.
```

- **An outcome** is a second-level heading that groups entries toward one goal. It can have a date (`_By:_`) and what
  shows that it is reached (`_Done when:_`).
- **An entry** is a third-level heading for one piece of wanted work, under the outcome it serves. `_Work:_` names the
  design units that deliver it. One that serves no outcome stands under the fixed last heading, `## No outcome`, or
  above the first outcome.
- **The order of the text is the order of the work,** and `_Why here:_` gives the reason for a place. Only a title is
  required. ARC stamps each `_Id:_`.

**Write no state there.** Each time ARC shows an order, it works out where every named design unit stands, whether an
entry is Now, Next or Later, and what is wrong with the document. An entry is Now while one of its units runs, Next
while another entry of its outcome is Now, and otherwise Later. ARC ranks nothing and chooses nothing: people keep the
order, and a session proposes from it.

**Read it.** `arc status --project` opens with the project's order, up to ten entries of each outcome. `arc direction`
prints all of it, with each item's ID and version, and `arc direction --personal` prints your own.
`arc direction history` shows what changed, when and by whom.

**Change it** in its file and save, or by command: `arc route --to project-direction` adds an item, `arc entry edit`
changes or moves one, and `arc entry remove` takes one out with a reason. In these commands `personal-direction` names
your own document.

**ARC changes it in three cases.** When a design unit ships, the landing removes each entry that names that unit,
once every design unit named on the entry has shipped. A rename gives its entries the new name. A split gives its
entries the units that hold its work now. Each of these changes the project's document and that of the person who
acted, and its result says when it could not.

**A person confirms the order.** `_Order confirmed:_` holds the day that somebody last stood behind the whole of it.
Saving the file with an item added, moved or removed sets it unless it reads `unconfirmed`, which only a confirmation
clears. `arc direction confirm` confirms the order. A command that changes one item leaves the date alone. A merge
keeps each item that neither copy removed. An edit survives a removal, and a removal wins over a move alone. When
two copies changed the order in different ways, the merge marks it `unconfirmed`. [Housekeeping][drain-inbox] asks
about an order that is unconfirmed, has no date, or was confirmed 30 days ago or more. It also repairs names, runs
`arc direction tidy` to remove each entry whose named design units have all shipped, and asks once about whatever
else is wrong.

A concern that nobody has decided about belongs in an inbox. A person's order of Errands is their Errand queue. Work
held back by choice is paused, or stands where its reason says why.

---

## How Work Flows Through

Route by urgency and ownership. Apply the anti-rider test to work within the current change. In-scope multi-step work
goes into the task list, and a same-concern micro-cleanup can fold into the change. Route concerns that belong to a
different live design unit to its inbound list when admitted, then notify its owner. An urgent, independent atomic
concern takes the Errand workflow. Capture deferred concerns in the personal inbox.

Housekeep normally drains between design units and can run on demand during one. The drain checks each capture against
the code, places what is clear, and asks once about the rest. Errand-shaped items worth doing go to the project inbox or
are queued to run now. Concerns that need a design unit route to an existing design unit or a new backlog stub.
`WU_Target` names a candidate for the routing gate to verify. A stub can hold a draft that develops into a spec when
ready. See [Discovered Work Routing][route-discovered-work] and [Work Planning][work-planning] for the routing and
design rules.

---

## Shared-Inbox Write Discipline

The [drain workflow][drain-inbox] uses `arc route` to move an Errand-shaped entry to the project inbox. The version
check binds the move to the entry as it was listed. The verb can also insert an entry from standard input. The [routing
method][route-discovered-work] governs when to use each path.

Planning can incorporate a concern that the design unit's own change covers. Captures that name the design unit and
entries in its inbound list are settled by their outcomes as planning proceeds, and [activation][activate-design-unit]
refuses while one remains. A concern taken from either inbox moves to the design unit's list before planning takes in
its text, and the same pass removes it from there once that text is saved. So nobody can start it as an Errand in
between. The saved work and the store's history carry the evidence of incorporation and removal. The source inbox
continues to hold independent concerns for their own disposition.

Saved entries are available to other eligible worktrees sharing the local store as their projections refresh. Teammates
in other clones see the shared changes after successful publication and pull of state. Concurrent changes are subject
to the store's merge rules and write checks.

---

## State-Dir Promotion

A backlog stub's stored placement has one of two commitment tiers:

- `backlog/planned/<slug>/` projects a committed design unit, in ROADMAP's planned-work list.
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
has a personal inbox and working memory. The project and each person can keep a direction document. The design-unit
workflow uses the same store for planning and execution. A spawned start plans detached at base, an in-place start on
the checkout's current HEAD. Activation creates the work branch from a detached or base checkout and adopts any other
branch an in-place start kept. The design unit projects into the active layout for its checkout.

The project inbox serves every mode except `external`, where the tracker takes its role. With `pm.mode: arc-in-git`, the
planning module adds conventions for the backlog tiers and the roadmap. In `none` or `external` mode, spec-worthy work
follows the project's convention or tracker workflow. ARC's underlying store and verbs can still represent its records.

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
[choose-errands]: ../../../system/workflows/arc/supplemental/choose-errands.md
[drain-inbox]: ../../../system/workflows/arc/supplemental/drain-inbox.md
[activate-design-unit]: ../../../system/workflows/arc/design-unit-lifecycle/activate-design-unit.md
