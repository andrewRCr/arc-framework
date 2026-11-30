# Metadata: Cutover Flip

| **State**     | **Owner** | **Branch**          | **Class** | **Priority** |
| ------------- | --------- | ------------------- | --------- | ------------ |
| `Integrating` | `andrew`  | `feat/cutover-flip` | `Heavy`   | `P1`         |

- **Cohort:** `state-storage/storage-cutover`
- **Depends On:** [none]

- **Origin:** [internal] — the `storage-cutover` cut (2026-11-03)
- **Design:** `spec-cutover-flip.md`
- **Task List:** `tasks-cutover-flip.md`
- **Review Rubric:** [none]
- **Candidate:** `sha256:9fbdbdc5d7fbdb1862781f58dbf9daeb8de94c86fe21500368401f11370d1a1f`

- **Current Workflow:** `integrate-work-unit`
- **Blockers:** [none]

- **Next Action:** Resume publication at the idempotent push, then resolve or open the change request.

- **Commit at Handoff:** `750285d3d6`

- **PR URL:** [none]
- **Completed:** [none]

## Session Context

### Uncommitted Work

[none]

### Remaining Work Before Returning to Task List

Written for a session with none of the earlier conversation. Facts are marked **verified** (checked 11-24 about 7:10 am
CT, or from a file or the decision log) or **reported** (said by a peer session, not checked).

1. **Revise `notes-cutover-flip.md` § The parallel run from 11-24** (owed since 11-21, left for this first task). Commit
   it at the plan's approval gate; nothing in it may start before the Owner's approvals. Edits, in the section's order:
    - **Intro:** the session that drives the parallel run is the one that takes over; delete "which keeps the session".
    - **Delegated builds:** every delegated run passes `--level high` to `agent-run` (the Owner classed this unit highly
      sensitive, 11-21 11:50 am; registry since 11:57 am). Verified today: `build` answers headless Codex Sol high with
      no `-s` flag; `lookup` answers Terra low, read-only.
    - **How delegated work lands:** today's printed `build` recipe names no clone (verified), so the plan's `git clone
      --shared` sentence stands; re-read the recipe at launch. Still unverified: whether arc-offload places runs started
      from a clone (the plan's "first run confirms" line).
    - **Headless Codex reviewers:**
        - `agent-run --which review --level high` answers Astra xhigh for chunk and seam reviewers;
          `--which verify --level high` answers Astra xhigh for verification's companion; `--which fix-check --level
          high` answers Sol xhigh. Replace the sentences naming `--which review` for the companion and `--which
          fix-check` without the level. Verified today, from the tool.
        - **Reviewer clone:** use the registry's `arc-review` recipe (live 11-21 3:18 pm, reported; its text is printed
          by `agent-run --which review`): a `--no-hardlinks` clone of the committed target, about 270 MB, pushes
          disabled, detached, `mkdir review-probes`, then `codex-run` with `-c default_permissions=arc-review` in place
          of `-s read-only`. The reviewer may run focused tests through arc-offload and write only `review-probes/`.
          Delete the plan's "second disposable clone for reviewer-named runs" passage.
        - Give each concurrent reviewer its own `<key>` folder under `runs/cutover-flip/`. Copy evidence out of
          `review-probes/`, then remove the clone.
        - The `verify` and `build` recipes have no `-s` flag and may write the repository's shared `.git`: point `-C` at
          a disposable clone, never at this checkout. (Read from the recipe text.)
        - **Briefs:** rubric-only, the chunk's exact scope and target head, raw results (CI run IDs and logs), never a
          reading of them (Owner, 12:24 pm), never author conclusions. The brief is a prompt argument: `codex-run`
          closes stdin. Run the relevant checks before each review.
        - `codex-run` refuses `--json`, `-o`, and an existing report path, and stops a run after an hour unless
          `--max` is set. Use a new report path per run (read from its source).
        - `--ephemeral --output-schema <schema>` with `codex-run` is untested; the pilot confirms it.
    - **The reviewer model:** Astra for reviews and verification's companion, Sol for fix checks, now all from the
      registry at `--level high`; delete "The registry has no per-work-unit override yet, so the plan applies this
      choice directly". Keep the pilot first, and its projected burn to the Owner.
    - **Approvals batched Tuesday morning:** item 2 becomes "the pilot, then its projected burn"; delete "the model
      split". Item 1 names the builds: 4.2.a–c, 4.R.a, 6.3.b, and 6.3.a's four group runs.
    - **Effect on 6.8:** the 11-26 to 11-27 estimate assumed the rehearsal started 11-24. Restate it from the actual
      start; the Owner kept the window at 12-01 (11-20 9:40 pm), reported with about a day of slack.
2. **Bring `main` in.** Verified today: `main` last merged at `ac09996b07` (11-16 9:55 pm); `origin/main` is
   `cedb6f49e1`, 121 commits (41 first-parent landings, 11-16 to 11-20) past it, with none after 11-20. Dry-run merge
   (`git merge-tree`, changes nothing) conflicts in exactly three files:
    - `packages/arc-framework/__tests__/e2e/errand-open-provisioning-recovery.e2e.test.ts`
    - `packages/arc-framework/__tests__/e2e/session-init.e2e.test.ts`
    - `packages/arc-framework/src/lib/work-unit/verbs/activate-deactivate-store.ts`

   I did not merge `main` between 11-16 and 11-24, so "intake stays open, merge what lands" was not kept up. Resolve it
   with `git merge --no-commit`, stop at an approval gate before the commit, then `arc check new-head --from <pre-merge
   head>`. This precedes 6.4.b: 6.4's goal is a copy at the branch's head, and the runbook's step 1.2 repeats the merge
   on the copy only where `main` has moved since.
3. Return to the task list: 4.2, 4.R and 6.3 as the named builds, then Task 6.4.b.

### Blockers

Waiting on the Owner, who gives them in the new session after the plan revision (DECISIONS.md 11-24 7:05 am; none given
yet): the named builds, the pilot, and pushes of `feat/cutover-flip` with CI. A go-ahead for 6.4.b is also open: I asked
on 11-21 and the Owner answered only "let's wait on the rest".

The branch is four commits ahead of `origin/feat/cutover-flip` (at `eb37be691f`), none pushed: `90e213978e`,
`7b387d9682`, `2d9d6db717`, and this handoff. The push awaits the Owner's approval. Do not run `arc sync`: it pushes the
branch.

### Additional Context

### Task 6.4, exact state

- **6.4.a is done** and committed: the runbook is `notes-cutover-flip.md` § Stage 2.
- **What ran between 9:38 and 9:50 pm on 11-20** (verified from this session's transcript): only reading (the spec, the
  tooling README and notes, `rehearse*.ts`, `processes.md`, `quiesce-plan.md`), one message to the PM that 6.4 started,
  writing the runbook and the task note, lint and `arc check increment`, the 6.4.a commit `12686ca092`, and the handoff
  commit. No `copy`, no import, no scratch clone, no trial, no probe.
- **On disk** (verified today): no Stage 2 copy exists. `~/dev/agents/arc-framework/runs/cutover-flip/` holds only older
  material: `decompose-probe/` (10-30), `stash-export/` (11-11), two `task-8.1-*` folders, and two patches
  from 11-19, `34a4-switches.patch` and `3r3-orphan-sweep-unlinked.patch`. Their tasks are closed, so don't re-apply
  them. No `.git` directory sits under `runs/` to depth 4. Free disk: 727 GB.
- **Where 6.4.b starts:** runbook step 1, from the copy onward: `copy --repo <live primary> --destination <copy>`
  from this checkout's source, then prepare through a hookless scratch clone, plant the pre-lock items, build the flip
  build in `<F>`, and run the first refusal probe. Expected outcomes are written down before each step.
- **What makes a copy unusable** (runbook and 6.4's goal; judgment where marked):
    - the destination already exists or is inside a checkout, or `<P>` holds an Errand awaiting merge (`copy` refuses);
    - a commit to the flip branch after the copy: it is no longer "at the flip branch's head" (judgment from the goal);
    - a step whose outcome differs from the one written down, or an import killed or interrupted: discard and recopy
      (the runbook's Stops rule; I judged partial state after `lock` not resumable);
    - review-gate records under `<P>`'s `<commonDir>/arc/review-gate/` naming paths outside the copy, unless cleared.
- **Sizes and times:** "about 5 GB" for the copy and "a couple of hours" for 6.4.b were my estimates, never measured.
  Measured on 11-20: the primary's `.git` is 433 MB, and 13 worktrees. From Stage 1's record: import and trial 15 to 19
  minutes each, import peak about 2.4 GiB, operations about 2.9 GiB.
- **Run preconditions:** `memcap_policy` must allow (`allowed, serially, capped` at 7:10 am today, verified).
  `memcap_gated` refuses heavy runs while a Steam game runs (reported), so 6.4.b's import can't start during one;
  whether a game starting mid-import kills it is unknown to me. Do not start it when a game is likely.

### Traps met

- The session's environment sets `ARC_IN_REPO_STORE=1`; outside the flip checkout, drop it with `env -u`. In this
  checkout `arc task close`, `save`, `inbox`, `route` and `handoff write` refuse `unsupported`: mark tasks `[x]` by
  hand, commit planning files, write these notes by hand.
- Never run a raw `tsc` locally: one ran out of memory once. Use `npm run -s lint:ts:file` and the routed typechecks.
- Commits: `npx arc release commit -F <file>`, subject at most 72 characters, footer as
  `Context: <file> (<reason>)`. Planning commits `chore(planning): …` with `Context: spec-cutover-flip.md (planning)`.
  Never a bare `git stash`; stash entry `a3acd37518` is projection-team-scale's, not mine.
- Markdown edits to `notes-cutover-flip.md`: rewrap paragraphs to about 120 columns, or MD013 and the under-wrap check
  fail in alternation. Run `lint:md:file` and `lint:md:underwrap -- --worktree <file>`.
- Committed files never cite machine paths: say "the host's `codex-run` wrapper".
- Recovery after compaction: `npx arc recover audit --json`, then its load set (session-recover.md). The audit was
  `ready` on 11-21 with `head-advanced` drift only.
- `arc review local prepare` must not be run as a probe (WORKING-MEMORY).

### Judgment calls, with reasons

- **Order** (Owner, 11-20 9:37 pm: "your call, honestly"): tasks a worker can do (4.2, 4.R, 6.3) wait for the parallel
  run; the session takes the rehearsal chain, because it is 6.8's critical path and can't be delegated.
- **Task 6.4.b not started on 11-20 or 11-21:** the Owner held it for arc-offload's work, and Claude capacity was low
  (an interrupted run costs a redo on a fresh copy).
- **`refs/retired-notes/arc/user/<id>`** for the retired notes ref: my choice; the spec leaves the namespace open.
- **Stage 2's window commits pass through the copied checkouts' hooks;** stand-ins for other sessions' work go through
  a hookless scratch clone of the mirror, as the Stage 1 driver's did.
- **Delegated builds go to Codex:** the registry decides (`agent-run --which build`), not `arc-worker`:
  the Owner's registry (11-21 11:24 am) sends builds to headless Codex, and Claude capacity was scarce.
- **Flip pull request:** none exists; Stage 2's `--pull-requests` listing uses a stand-in number.

### Window and messages

- **Window driver:** the session that takes over inherits this role (Owner, 11-20 8:07 pm). Window: Tuesday 12-01 in the
  morning, after the weekly usage reset Monday 11-30 at 11 pm. The driver runs the check, designation and import from
  the primary on `main`; the deletion commit here under the override; and settles `covered`, `targeted-check` or
  `changed` for any Candidate holder reading `unresolved-checkout` before `check`. Read, never write,
  `~/dev/agents/arc-framework/pm/quiesce-plan.md` (§ Decisions before the cutoff, § Ahead of the window, § Suspend
  order, § Resume order).
- **Message owed to `project-manager.ARC`:** when 6.8 starts (it calls the intake cutoff); the reviewer token totals
  after the reviews. Intake stays open until 6.8.
- **PM owes nothing here.** The AO PM no longer needs the pilot's burn figure: the Owner chose the companion's model.
- **Budget reads:** ask the Owner for Codex's weekly percentage before the pilot, after it, after the complete pass, and
  after its fix checks; record each reviewer process's tokens from the events file beside its report.
- **arc-offload** (verified: box install is the `a967ad0` clone; desktop's install not checked by me, reported by PM):
  on 11-21 it gained the graduated game guard (merge approved 5:15 pm, enabling approved 5:16 pm in DECISIONS.md;
  enabled 6:35 pm, reported) and `--fetch` (merge approved 5:27 pm; merged 6:23 pm, reported). TaskFocus's place in its
  registry on desktop-wsl is reported. While a Steam game runs, linux-box runs only ARC's type checks, `lint:ts`,
  `test:unit` and unit-file `test:file`, one at a time (reported; the guard's effect on routed checks here is not
  something I tested). The earlier note that arc-offload changes nothing until the window is out of date. Tell
  primary.AO first if a routed check fails in a new way; rollback points are `ba0284d` and earlier (reported).
- **projection-team-scale** (verified: its branch head on origin is `37f4531c1b`; reported: review paused since 11-22
  for a redesign, not expected before the window): the two branches overlap in 12 files, seven under
  `src/lib/store/projection`: `engine-start.ts`, `lock.ts`, `materialization.ts`, `process-state.ts`,
  `removal-persist.ts`, `save.ts`, and `sync-materialization.ts`. Whichever lands second rebases. `quiesce-plan.md` now
  treats its "has not landed" condition as live: recheck PTS's Task 3.4 and Task 1.1.b on its branch before the head is
  fixed (that file, line 35).
- **Disposable clones:** leave none in `runs/`. That the window's inventory checks there is reported by the PM; I did
  not find it in the window tooling's README.
- **Hold history** (Owner, 11-20 9:53 pm, 11-21 6:49 am): rehearsal waited for arc-offload's deploys. Those deploys
  finished 11-21 10:03 am. The Owner, 11-21 2:01 pm in the decision log: the rehearsal won't
  resume before Tuesday.

## Release Notes Entry

ARC now keeps a project's operational and planning state in its ref store, under `refs/arc/*` in the same repository, in
place of tracked files under `.arc/` and Git notes. Every command opens that store by default, the workflows, rules, and
methods save state through store commands where they committed it before, and each checkout works on the store's
projection at the familiar paths.

### Changed

- Work-unit, cohort, inbox, review, and lifecycle records are store writes. Starting, publishing, archiving, pausing,
  renaming, and decomposing a work unit each write the store; a commit carries tracked files only.
- Workflow steps that committed state now save it: `arc save` persists an edited record, `arc task close` closes a task
  after the commit that carries its work, or with `--state-only` where no tracked file changed, `arc handoff write`
  records session context in the work unit's meta, and `arc inbox` and `arc route` capture and place discovered work.
- Session start and recovery read state from the store, and checkout roles derive from a checkout's marker and the store
  in place of branch topology.
- Status renders from the store on demand: `arc status --project` replaces the stored `ROADMAP.md`, which is no longer
  written or read, and `--fetch` pulls remote store state first.
- Where a project archives with integration, the archive remains ahead of the merge, as one store write that moves no
  tracked file.

### Removed

- Git notes as the home of personal working files. Notes-based session start and publication are retired, and the `arc
  user` notes writers refuse once a repository's store is imported, stating that notes are retired.
- The integrity check's requirement that `ROADMAP.md` exist.

### Breaking Changes

- Repository state layout. A checkout whose `HEAD` tracks ARC state under `.arc/active/`, `.arc/backlog/`,
  `.arc/completed/`, `.arc/system/.internal/candidates/`, or `.arc/system/.internal/transitions/` is refused,
  recoverably, by every command that opens the store, with the steps that convert it. To migrate, import the tracked
  state once with the build of ARC that wrote it (`arc store migrate --import`); then, on each branch, delete the
  tracked state, commit, and merge the updated base.

## Completion Notes

Delivered the change that makes the ref backend every command's default, with everything that has to be true at the same
moment. Store selection builds the ref backend unless the window's override is set, and a tree that still tracks state
meets a recoverable refusal naming its conversion steps, with hooks skipping projection while it holds. The store paths
the earlier units left for this one are complete: sync's state-first legs, the capture gates over `arc inbox`, direct
routing into inbound records, archival and rename as store writes, pause as one lifecycle write, Errands on UID
work-item refs, and a write fence that refuses a change prepared against a store that has since moved. Every workflow,
rule, method, skill, and brief in the shipped text, its strategies apart, is rewritten onto the store's verbs, in the
package source and synced; notes-based session start and publication are retired; the stored `ROADMAP.md` has no writer
or reader left; and ADR-035 carries dated amendments to items 2 and 8. The change measures 937 files against `main`.
What it makes inert stays in place for the units that follow: the in-repo store, notes sync, the old decomposition
machine, and the verbs and hook checks that now refuse or do nothing.

The design was amended forward 42 times. Most rows record what implementation or the rehearsal showed a section had left
open; the ones that change what ships or how the window runs are these. A26 keeps the archive ahead of the merge under
`with-integration`. A28 lands a test-only change on `main` ahead of the window so a branch's deletion commit passes its
hooks. A32 admits a `lineage/` write naming a UID no owner holds, and A33 has a removing self-teardown on Windows leave
a stamped husk; each replaces a success criterion. A35 and A36 name residuals verification found, nine corner cases and
six review lifecycle cases that still select the in-repo store, each captured for a later unit. A37, A41, and A42 come
from pre-publication review: seven checks the window gains, what a result other than the expected one stops at each, and
notes retiring over a checkout left to its own session once it is accepted by name. A39 lets one commit made after the
last rehearsal, the commit validator's task-list lookup, rest on a targeted run in that rehearsal's flipped copy. This
unit also lands through the window in place of the ordinary archive, checkpoint, and merge steps, since the import reads
its records at its branch tip and the store archives it only after the merge.

The success-criteria record holds 35 lines: 28 met, 16 of them after a deviation note, and 7 superseded, two replaced by
A32 and A33 and five deferred to the window, which alone can show them: the window's completion, the register rows'
closure, the notes refs' retirement, the first Errand and work unit landed afterwards, and the added checks' record.
Verification ran seven scoped verifiers and a whole-change pass with a reproduction pass over their findings.
Pre-publication review ran one complete standard pass, read in chunks by 45 reviewers, and one fix check, then closed by
Owner acceptance, with frontline skipped by direction for the change's size; of 41 findings verified at major, twelve
were fixed and 29 deferred with a named home, and the fix check's four corrections are text in the window's procedure.
The dress rehearsal ran fourteen times on copies of this repository. The last, at `6ce9ca565c`, passed the whole window
with its six perturbations, from the copy through the import, the switch, each branch's and checkout's conversion,
notes' retirement, and the close; one checkout, whose merge of the flipped `main` conflicts in its own code, was left to
its session there and is authorized to be left the same way in the window. The fence harness, re-run at `b3280a2cb5`,
refused 337 of 354 interleaved writes and admitted 17, none failing, as that rehearsal's had. The forced merge gate
passed 22 checks at `b9100e2e57`, and hosted run `46096533340` passed every job it ran there, Windows and macOS
included; run `46059892131` passed over the tree with tracked state deleted, at `982c5fadb4`. The import, the deletion
commit, the merge, the archive, the register closures, and notes' retirement remain the window's.

---
