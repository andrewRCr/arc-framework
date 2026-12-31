---
purpose: Transition a design unit from Planning to Active —
  the state flip, its work branch, and absorption-source cleanup.
audience: agent
arc:
  methods:
    - assess-parallel-fit
    - branch-format
    - classify-design-unit
    - route-discovered-work
---

# Workflow: Activate Design Unit

Transition an existing design unit from `**State:** Planning` to `**State:** Active` in the checkout that holds it.
`arc activate` flips the state and establishes the work branch in that checkout. It creates one at base's tip from a
detached checkout or one on base, takes over a branch of your own by renaming it, or keeps the branch the design unit
already links.

**When to use:** After `generate-tasks.md` produces the task list, when ready to begin implementation.

> [!NOTE]
> **No design unit in this checkout?** If `arc locus` finds no design unit this checkout holds, start with
> [`init-design-unit.md`][init-design-unit] instead. This workflow transitions an existing unit; it does not create one.

---

## Steps

### 1) Pre-condition gate

Verify the activation context is well-formed:

- `arc locus` resolves this checkout to the `{name}` design unit
- `arc view meta` shows `**State:** Planning`
- `arc view design` finds the design the meta's Design field names, a single spec or a PRD and RFC pair, and every
  design the field names is present beside the meta (`arc view meta --path` gives its folder); `arc view tasks` finds
  the task list
- `arc inbox personal --target {name} --json` reports `clear` — no capture still names this design unit — and
  `arc inbox <list> --json` reports no pending inbound entry, where `<list>` is `{name}`, or the design unit's UID when
  `{name}` is `personal` or `project`

If any check fails, surface the mismatch and halt — do not proceed to the activation.

If a listing refuses, surface the condition, apply its reported remedy, and check the gate using the resulting
listing. A `named` capture or a pending inbound entry clears by its disposition at the Owner's pass.

**Method fire-point** · [`route-discovered-work`][route-discovered-work]:

```yaml
route-discovered-work:
  entry: each inbound entry, and each listed capture
  door: owner's planning pass
  host: this design unit
```

On confirmation, carry out each outcome before activation. Move each listed capture that folds here into the inbound
list first, with `arc route` at its listed version, and copy nothing from one whose move is refused. Then list each
moved entry again, since a move gives it a new version, and take back to the pass any that no longer says what was
decided. Every other entry keeps the version it was decided at. A `fold` amends the spec and carries what it changes
into the task list and its success criteria. A `fold` that changes the spec's scope or technical choices also [reruns
create-spec's alignment checks][create-spec-rerun] before it is saved. An outcome cannot hold a capture in this design
unit.

Record each rejection or dismissal and its reason in the `notes-{name}.md` companion, creating it on first need. Record
the source list, entry ID, and version with each rejection, dismissal, or fold in the notes. Run `arc check increment`
and `arc save` before removing any source whose disposition required these edits. If `arc save` refuses, surface the
condition, apply its reported remedy, and continue once the remedy has saved the disposition and its edits.

After a successful `arc save`, inspect `arc status --json`. Require a ready projection with no `files`
or `copies` entries for the edited notes, spec, or task list and no unresolved ARC conflict blocks in those files.
Report outstanding conditions, finish pending edits, and apply any reported remedies. Recover the intended
edits from each aside copy before removing it. Resolve conflict blocks in place and remove their markers and any
resolve-by-hand line. Then repeat the check, save, and status check before removal.

On retry, verify the saved disposition and its edits for that exact source list, ID, and version. Use the same
acceptance checks before removing the source, and the same save steps for any missing edits.

- For an entry the pass settled here, use
  `arc entry remove <id> --from <personal | list> --expected-version <version> --as <kind> --reason <text>` with the
  listed values and the kind and reason of its saved disposition.
- A moved entry has already left its source list. An entry approved as an Errand for later goes where the binding's
  capture vehicles say, and an inbound entry whose home is undecided again moves by its ID to the personal inbox. A
  capture of that second kind stays there and drops this unit's name, with
  `arc entry edit <id> --in personal --expected-version <version> --clear WU_Target`.

If a removal refuses, surface the condition and apply its reported remedy. On a changed version, refresh the listing and
settle the current entry. Re-run both listings and require the gate to pass before proceeding.

### 2) Supplementary alignment checks

#### PROJECT-PRD

Fires only when PROJECT-PRD has been edited since the design unit's PRD was approved. Soft check; rarely blocks. Surface
any conflict with the design unit's PRD; halt and ask on material disagreement.

#### TECHNICAL-OVERVIEW

Fires only when TECHNICAL-OVERVIEW has been edited since the design unit's PRD was approved **and** the PRD touches
technical surfaces (tech stack, architecture, runtime, dependencies, infrastructure). Soft check; rarely blocks.
Independent of the PROJECT-PRD check — scope distinction is the trigger.

#### In-flight overlap

Apply [`assess-parallel-fit`][assess-parallel-fit]'s **overlap read only** against the current in-flight set
(`arc active in-flight --json`). The design unit's design is settled at the flip, so the design-load read self-quiets;
this re-checks overlap, which may have drifted since the design unit was scoped at pick/scaffold time. Advisory, never
gates — surface any overlap (a foreign-owned collision can warrant pausing the design unit until that unit integrates)
and proceed unless the operator redirects.

### 3) Settle Class, then run the `activate` transition

Settle `**Class:**` via [`classify-design-unit`][classify-design-unit] — pre-implementation is the last cheap
confirm-or-ratchet before execution. Ratchet up to the realized floor with `arc set-class <Class>` when planning
authored design since the last touchpoint; otherwise confirm the value holds.

Bring any accepted ADR and moved research from planning into this checkout as uncommitted changes. Apply the
commit interlock below when there are files to carry.

> [!IMPORTANT]
> `commit-interlock`: Stop for review of the pending ADR and research. Surface the files and await approval to
> activate and make the first commit on the work branch.

Compose the activation inputs (judgment — never fabricated):

- `<type>` — working-branch type per [`branch-format`][branch-format]. The selected branch is `{type}/{name}` when
  creating or renaming it. A linked work branch already checked out with the same type keeps its current name.
- next action — `activate-design-unit Step 4 — Publish the work branch` unless an accepted ADR or moved research
  awaits its first commit. In that case, use
  `activate-design-unit Step 3 — Commit the accepted ADR or research at <paths>`
  with the approved paths.

> [!IMPORTANT]
> `workflow-interlock`: Stop before activation unless the operator has already approved this transition and its inputs.
> Present the unit, proposed branch and type, next action, and the move from Planning to Active, including the branch
> creation, rename, or reattachment. Await approval to activate.

When there are files to commit, set the meta's `**Next Action:**` to the commit pointer and persist it with
`arc save` while still in Planning. If saving refuses, surface the condition and apply its reported remedy. Verify
the saved pointer with `arc view meta` before running activation, and pass that same value as `--action`.

```bash
arc activate {name} --type {type} --action "{next action}"
```

The verb flips `**State:** Planning → Active`, links the selected work branch, and saves `**Next Action:**` with
any old origin branch the rename leaves behind and its observed tip. The same write discharges satisfied
`**Depends On:**` edges and removes a draft that `Design` no longer names. `{name}` defaults to the current
checkout's design unit. The report also names any commits excluded from the design unit's task work.

When Next Action points to the pending commit, stage the named files after activation succeeds. If a fresh session
resumes at this pointer with the unit already Active, continue here on the linked work branch. If Git history shows
the approved commit already landed, continue with Step 4. When there is no planning commit, proceed to Step 4.

> [!CAUTION]
> `commit-interlock` release — commit the ADR or moved research as `workflowCommit` before pushing or starting
> task work. This is the first commit on the work branch.

```text
chore(arc): record {name} planning artifacts

Context: spec-{name}.md (planning)
```

### 4) Push the work branch

In the activated checkout, set `{branch}` to the work branch `arc locus --json` reports on this checkout's row
(`context.branch`). Stop and report when that row has no resolved context or its branch is null, never falling back to a
constructed name, and stop if `git branch --show-current` names a branch other than `{branch}`. Read Next Action with
`arc view meta`. If it records an old origin branch and tip, complete the merge with
`git --no-replace-objects merge --ff --no-edit <old-tip>` before pushing, unless
`git --no-replace-objects merge-base --is-ancestor <old-tip> HEAD` shows the work branch already contains that tip.

> [!CAUTION]
> `push-interlock` release — `workflowPush`: `-u origin {branch}`.

Only after the push succeeds, give the Owner the recorded old branch's deletion to run, if they no longer need it:
`git push --force-with-lease=refs/heads/<old-branch>:<old-tip> origin --delete <old-branch>`.
Leave it to them unless they ask you to run it, and go on without waiting. Skip it when the old branch is already gone.

If Git refuses that deletion because the lease is stale, the old branch has gained commits. Fetch it into its
remote-tracking ref with `git fetch origin +refs/heads/<old-branch>:refs/remotes/origin/<old-branch>` and read the new
tip with `git rev-parse refs/remotes/origin/<old-branch>`. Continue only when
`git --no-replace-objects merge-base --is-ancestor <old-tip> <new-tip>` shows the new tip descends from the recorded
one; otherwise the name now holds other work, so stop and leave the old branch in place. Merge that exact tip into the
work branch with `git --no-replace-objects merge --ff --no-edit <new-tip>`. Repeat the routed push. When it succeeds,
give the Owner the command to retry the deletion with the lease set to the merged tip.

See [Work Organization Strategy § Branching][work-org-branching] for the work branch's lifecycle.

### 5) Absorption-source cleanup

Planning moves an entry to this design unit's list before it takes in its text, so an inbox normally holds none that the
spec or task list already covers. Where planning took one in and left it in your inbox or the project inbox, compare the
entry as it is listed now with the plan. When the plan covers everything it says, remove it with
`arc entry remove <id> --from <personal | project> --expected-version <version> --as folded --reason <text>`, naming
this design unit in the reason. Otherwise ask the design unit's owner what becomes of the rest. Leave every other entry
for housekeeping.

See [DEV-RULES.ARC § Discovered Work Routing][dev-rules-discovered-routing] for the capture-routing table.

---

## Next Step

With activation complete, replace the activation pointer and any old branch details in Next Action with the next
task action. Run `arc save`. If it refuses, surface the condition, apply the reported remedy, and proceed when the
next task action is saved.

**→ [process-task-loop.md](../process-task-loop.md)** — Execute tasks with quality gates.

## Related workflows

- [`init-design-unit.md`][init-design-unit] — preceding ceremony; starts the design unit in Planning.
- [`verify-design-unit.md`][verify-design-unit] — succeeding ceremony, once the tasks are done; verification through
  publication.
- [`integrate-design-unit.md`][integrate-design-unit] — follows publication; PR-open through merge.
- [`deactivate-design-unit.md`][deactivate] — the inverse; Active → Planning (undo a premature activation).

---

[init-design-unit]: planning/init-design-unit.md
[integrate-design-unit]: integrate-design-unit.md
[verify-design-unit]: verify-design-unit.md
[deactivate]: deactivate-design-unit.md
[assess-parallel-fit]: ../../../methods/assess-parallel-fit.md
[branch-format]: ../../../methods/branch-format.md
[classify-design-unit]: ../../../methods/classify-design-unit.md
[route-discovered-work]: ../../../methods/route-discovered-work.md
[work-org-branching]: ../../../../reference/strategies/arc/strategy-work-organization.md#branching
[dev-rules-discovered-routing]: ../../../../system/rules/DEV-RULES.ARC.md#discovered-work-routing
[create-spec-rerun]: ../create-spec.md#rerun-on-amendment
