# Strategy: Team Coordination

> **Guide and rationale:** [Team Coordination](https://andrewrcr.github.io/arc-framework/reference/team-coordination/)
> on the docs site covers branching pattern trade-offs, merge conflict expectations, and
> tracker complementarity reasoning.

Cross-person coordination conventions for ARC projects with more than one developer. Enable team conventions with
`team.mode: true` in `arc-config.yml`. ARC gives each design unit its own stored meta and task list. It projects the
personal inbox and working memory for the checkout's identity. [State Storage][state-storage] describes how these
records are saved, projected, and exchanged. Use `arc status --project` to see project readiness and work in flight.

Team parallelism comes from multiple single-owner design units across identities. Each started unit has a checkout
while it is held. Planning normally runs detached at base, and activation establishes the work branch.
[Concurrent Work][concurrent-work] covers the mechanics for each design unit.

**Prerequisite:** [Work Organization Strategy][work-org] (branching model, work categories,
protection modes). This strategy layers team-specific patterns on top of that foundation.

**Scope:** Team coordination conventions only. For per-developer workspace structure, see
`user/README.md`.

**Note on validation scope:** Team-mode conventions are designed against the dev+agent-pair
governance model intended to scale across team sizes. Active validation to date has been solo-dev;
team patterns will be refined as projects exercise them at scale. Treat the patterns below as a
deliberate starting point, not a settled standard. Field feedback on what works and what doesn't
shapes the framework's evolution.

---

## Contents

1. [Workflow Adaptations](#workflow-adaptations) — what changes in team mode
2. [Ownership](#ownership) — meta `**Owner:**` field
3. [Person-to-Person Task Handoff](#person-to-person-task-handoff) — transferring work between developers
4. [Interlock-Release Coordination](#interlock-release-coordination) — commit/push settings in team mode
5. [Merge Conflict Expectations](#merge-conflict-expectations) — shared file conventions, concurrent sessions
6. [External Tracker Integration](#external-tracker-integration) — Jira, Linear, GitHub Issues

---

## Workflow Adaptations

Solo and team workflows use the same record layout. Team workflows coordinate those records across identities.

| Aspect          | Solo (default)                  | Team mode                                   |
| --------------- | ------------------------------- | ------------------------------------------- |
| Session handoff | Session Context in the meta     | Context travels with the design unit        |
| Work status     | Stored meta and task list       | Shared through the store                    |
| Personal inbox  | `user/<identity>/INBOX.USER.md` | One record per identity                     |
| Project inbox   | `backlog/INBOX.PROJECT.md`      | The same list, shared by everyone           |
| Order of work   | `backlog/DIRECTION.PROJECT.md`  | The same order, shared by everyone          |
| Branching       | Work branch at activation       | Same lifecycle across parallel design units |

Atomic tasks as a concept (task list sections for off-plan work) are Core and always available.

The active design unit's owner edits the meta and task list from the checkout that holds it. The task list's first open
task is the design unit's next task, and session entry derives its cursor from it. The personal inbox and working memory
follow their identity across work items. ARC applies record write checks to changes from every checkout and reconciles
saved state on synchronization.

---

## Ownership

Every design unit has a **single owner** — one Directly Responsible Individual (DRI) accountable for the design unit
end to end. The stored meta's `Owner` field records that assignment throughout the unit's lifecycle. Task
lists carry the unit's execution detail under that one assignment.

Non-owner contribution happens through three channels:

- **PR review** — first-class and unchanged; anyone can review the owner's pull request.
- **Pairing** — synchronous work with a single driver. Credit co-contributors with `Co-authored-by:`
  trailers on the relevant commits; this is an attribution convention, not a structural role.
- **Handoff** — the current owner uses `arc handover` to change the stored `Owner` to the receiving identity.
  The verb checks for unshared branch work before it writes. The ownership change reaches another clone after
  publishing and pulling state. See [Person-to-Person Task Handoff](#person-to-person-task-handoff).

Cross-person parallelism comes from running **multiple single-owner design units across identities**, not
from multiple developers driving one design unit's task list. When work surfaces that belongs to a _different_
owner's design unit, the self/foreign asymmetry and the all-owner gate in [Concurrent Work][concurrent-work]
govern it — reorder and re-home your own work freely; foreign-owned work you coordinate, not appropriate.

---

## Person-to-Person Task Handoff

A structured approach for transferring active work between developer-agent pairs — vacation,
rotation, workload rebalancing, or specialization change. Distinct from normal session handoff
(same person, different session) in that the _reader changes_, not just the time boundary.

Follow [session-handoff][session-handoff] and [session-init][session-init]. A cross-clone transfer requires a shared
work branch when the design unit has one, and publication of the store state containing the new Owner and Session
Context.

### Outgoing Responsibilities

The outgoing developer runs a standard session handoff with these additions:

1. **Write Session Context for someone new to the work.** Include what the incoming developer needs to resume.
   - **Decisions and rationale** — why the work took its current approach
   - **Code landmarks** — key files, tricky sections, line numbers worth reading first
   - **Known gotchas** — edge cases, data format quirks, things that look wrong but aren't
   - **Approaches tried and abandoned** — prevents the incoming developer from re-exploring
     dead ends
   - **Priority guidance** — if multiple tasks remain, what ordering matters and why

2. **Transfer ownership and publish it.** Share the work branch when the design unit has one, and run
   `arc handover <slug> --to <identity>`. After it succeeds, publish the change with `arc sync --json` per the
   session-handoff workflow. If `state.push.result` is `success` or `noop`, or is `skipped` with detail `no-remote`
   while the recipient works in the same clone, run `arc status <slug> --json --skip-projection` to read the store
   after the pull. Confirm transfer only if the JSON `owner` names the recipient and there is no conflict for this
   design unit's meta. Status refuses a design unit whose meta has unresolved conflicts. If the manual interlock skips
   sync or the state push is `blocked`, `failed`, or `skipped` outside the same-clone exception, report the transfer
   as pending. Also report it as pending if status fails, `owner` differs from the recipient, or sync reports a conflict
   for that meta. Give the observed reason and any reported remedy. Resolve the condition, retry handover if the Owner
   change needs to be reapplied, then run or retry `arc sync --json` and repeat the check.

### Incoming Bootstrap

The incoming developer runs a standard session-init with these additions:

1. **Refresh the clone.** Fetch the shared work branch when the design unit has one, and pull store state through
   session-init. If session-init skips the pull, run `arc sync --json` and check its state pull. Resolve a stopped
   pull or missing designation using the reported remedy, then retry.

2. **Verify the transfer.** Check the design unit's stored `Owner` and `Session Context`. If the owner is still the
   outgoing developer or their handoff context is missing, confirm publication with them and pull again before
   starting work.

3. **Confirm understanding.** Report your understanding in the session-init orientation summary.
   If the outgoing developer is available, confirm before starting work. If not, the documents
   should stand alone — see async conventions below.

### Async Conventions

Person-to-person handoff works asynchronously — the outgoing developer may not be available
when the incoming developer starts.

- **Documents must stand alone.** The design unit's meta, including Session Context, and its task list should provide
  complete orientation without a verbal walkthrough.
- **Questions are expected.** The incoming developer may leave questions in commit messages,
  PR comments, or team channels.

---

## Interlock-Release Coordination

Team mode does not change the interlock model: task approval, commit approval, push approval,
and integration approval keep the same meanings. It changes the coordination consequences because
other developers may be waiting on the branch or task list state.

**Manual commit mode.** With `arc.commitInterlock: manual`, a code-bearing completion waits for the explicit
commit and its task close. A completion with no tracked-file changes can close with `arc task close --state-only`.
Task closure writes to the store, and `arc sync` exchanges that state. In a session handoff, record pending code
work in the meta's Session Context. A transfer to another owner requires sharing the work branch when there is one.

**Commit-on-task-approval mode.** With `arc.commitInterlock: on-task-approval` (or
`on-workflow`, which adds release on workflow-ceremony commits), approved tasks usually land as
task-sized commits immediately after review. This reduces invisible local state but increases
commit frequency.

**Push remains separate.** A local commit is not team-visible until pushed. `arc.pushInterlock:
on-sync` releases push when an `arc sync` event fires — typically handoff-driven sync (via
`arc.syncInterlock: on-handoff`), or explicit mid-session `arc sync` invocation;
`on-workflow` adds release on workflow-driven push events. Teams that depend on a shared
integration branch should agree when mid-session pushes are expected versus when handoff-driven
push is sufficient.

**Release-wrapper opt-in is per-developer.** `arc release setup install` writes
`arc.releaseOptedIn` to local git config (per-clone, never pushed); teammates have independent
opt-in states and independent installed-harness sets. The wrappers themselves run unconditionally
regardless; opt-in changes only harness-prompt behavior on the developer's machine. There is no
project-wide opt-in switch — each teammate decides per machine whether to install per-harness
allowlists and which mode (default-prompt or bypass) to use.

**Asymmetric setup is expected.** Multi-developer repos commonly carry diverging release-wrapper
setup state per developer: different installed harnesses, different opt-in states, different
per-machine modes. This parallels the per-developer variation already accepted for interlock
settings (`arc.commitInterlock`, `arc.pushInterlock`, `arc.syncInterlock`) — autonomy and
interaction-cadence preferences are individual, not project-wide. See [Interlock Release
Wrappers Strategy][interlock-release-wrappers] for trust-model framing and per-harness setup
notes.

---

## Merge Conflict Expectations

### Session State Merge Behavior

Session Context is part of the design unit's stored meta. The inbox, working memory, and saved personal documents use
identity-scoped records. Each identity edits its own personal records. Repository read access governs who can fetch
published state, including personal records. Two sessions using the same identity can still edit the same record.
ARC uses its store merge rules and write checks for concurrent edits to any shared record version.

### Concurrent Sessions

Each design unit has its own store records. Parallel work on distinct units keeps their metas and task lists
independent. Checkouts in the same clone share stored state, and saved changes reach eligible projections as they
refresh. Another clone sees project changes after state publication and pull. The design unit's checkout locus
persists until exact teardown or `arc locus release`.

The mechanics of running units concurrently, including rebase cadence, append-only discipline, merge ordering,
and worktree operations, live in [Concurrent Work][concurrent-work].

### The Project's Order

The project's direction document holds one order of work for everyone, with the reason for each place. See
[Planning Module][planning-module] § Direction for what it holds.

- **Anyone who can push ARC's state can change it,** as with the project inbox. ARC checks no role, names no owner of an
  entry and records no approval. Agree among yourselves who settles the order.
- **An unwanted change is put right afterwards.** `arc direction history` shows what changed, when and by whom, and
  `arc entry removals` shows why an entry left.
- **Two people can change it at once.** ARC merges both changes. When they changed the order in different ways, it reads
  `unconfirmed` until somebody reads it and runs `arc direction confirm`.
- **A person's own direction is theirs alone to change,** and ARC shows it to nobody else. It is published with their
  other personal records, and whoever can read the place it is published to can read it.

### Planning Dependencies Across Design Units

A design unit can depend on decisions, scope, or task structure in a sibling's evolving plan. Discuss the dependency
out of band during planning and use the stored planning artifacts to ground the discussion.

- **Read a sibling's plan.** Use `arc view draft --for <slug>`, `arc view spec --for <slug>`, or
  `arc view design --for <slug>` for the artifact the meta names. `arc view` uses the invoking checkout's projection
  when present and otherwise renders the stored artifact available to the clone. Use `arc status <slug>` to check
  the sibling's state.
- **Refresh a sibling's state.** In another clone, read after the sibling's owner has saved and published the
  changes and your clone has pulled them. `arc sync` exchanges state, and `arc status <slug> --fetch` can pull
  state before inspection. State refresh works while either unit is still planning.
- **Sequence tightly coupled work.** If planning drift would cause real rework, combine the work into one unit or
  agree on explicit sequencing, with one unit advancing to execution before the other begins planning.

### Configuration Notes

`arc.inflightView` controls which other in-flight work items a checkout projects. The default, `mine`, shows other
items owned by the current identity. `cohort` selects the current design unit's exact cohort, and `all` selects every
other in-flight item; `mine` and `cohort` leave out paused items. Set `arc.inflightPin` entries for specific slugs,
paused or not. These settings govern projected files. Use `arc view --for <slug>` to inspect an available record
outside the projected selection.

---

## External Tracker Integration

### ARC as Execution Layer

Teams using external project trackers (Jira, Linear, GitHub Issues) use the tracker's assignment and status views.
ARC's design-unit records carry execution detail and handoff context.

| Concern               | External Tracker                      | ARC Design Unit                                   |
| --------------------- | ------------------------------------- | ------------------------------------------------- |
| Assignment            | Tracker item assignee                 | Design-unit ownership in the meta's `Owner` field |
| Status                | Issue, board, or sprint status        | Stored lifecycle status and task progress         |
| Implementation detail | Issue scope and discussion            | Subtasks, acceptance criteria, and notes          |
| Session context       | Any discussion the team records there | Session Context in the stored design-unit meta    |

### Integration Mechanism

`Origin` provides linkage to an external tracker item. ARC currently supplies no supported tracker notification or
status-synchronization mechanism.

The meta `**Owner:**` field records responsibility for the design unit; external tracker assignment serves its own
audience. These distinct assignment scopes do not require real-time synchronization.

---

## Related Documentation

- [Work Organization Strategy][work-org] — Branching model, work categories, protection modes
- [Concurrent Work][concurrent-work] — Checkout roles, in-flight views, and concurrent work
- [DEV-RULES.ARC][dev-methodology] — Task management protocol, commit standards
- [Process Task Loop][process-task-loop] — Task execution workflow
- [Session Operations][session-operations] — Session Context, personal inbox, and state portability
- [Personal Workspace][personal-workspace] — Per-identity records and checkout layout

---

[work-org]: strategy-work-organization.md
[concurrent-work]: strategy-concurrent-work.md
[planning-module]: strategy-planning-module.md
[dev-methodology]: ../../../system/rules/DEV-RULES.ARC.md
[interlock-release-wrappers]: strategy-interlock-release-wrappers.md
[process-task-loop]: ../../../system/workflows/arc/process-task-loop.md
[session-handoff]: ../../../system/workflows/arc/session-lifecycle/session-handoff.md
[session-init]: ../../../system/workflows/arc/session-lifecycle/session-init.md
[state-storage]: strategy-state-storage.md
[session-operations]: strategy-session-operations.md
[personal-workspace]: ../../../user/README.md
