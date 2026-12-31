---
purpose: Archive a shipped design unit — state flip, archive placement, cohort closeout. Cadence-invariant body.
audience: agent
---

# Workflow: Archive Design Unit

Archival mechanics for a shipped design unit — state flip `Integrating → Shipped`, the move of its records to their
dated archive placement, and cohort closeout when the shipped design unit is the final member. Body is invariant across
invocation contexts: invoked inline from [`integrate-design-unit.md`][integrate-design-unit] once the merge is confirmed
under `archive.cadence: with-integration` (default), or standalone post-merge under `manual` cadence per [Work
Organization Strategy][work-org] § Archival.

**When to use:** The closing content is saved in the meta: the Release Notes Entry when readers or operators see a
change, and Completion Notes when they are owed. Use this workflow for the initial archive or to finish publication and
cohort closeout for the same design unit's persisted archive.

**Completion Notes are owed** only when the landing differs from its plan: a success criterion was superseded, deferred
or met through a deviation, or a fix after publication changed a shipped outcome or added a deferral. Otherwise the
section stays absent, and the criteria marks and the pull request's description are the record. A design unit with a
private delivery plan always owes them. [`verify-design-unit.md`][verify-design-unit] says how to compose both sections.

---

## Steps

### 1) Pre-condition gate — initial archive or recovery

Query the design unit's authoritative lifecycle state:

```bash
arc status {name} --json
```

For recovery, use the unit's UID in place of `{name}` in this step's `arc status` and in Step 2's `arc archive`: an
archived unit's slug can select a live unit that formerly held it. Take the UID from the archive retry a refusal named,
or from the `subject.uid` that `arc locus --json` reports on the row whose subject is the unit. When neither names it,
use the slug, and confirm that it selected the right unit by the `PR URL` that `arc view meta --for {name}` shows.

For a first archive, require `state: "integrating"`, the closing content it owes, and, when the design unit has an
integration PR, its confirmed merge: a `merged` result from `arc integrate merge`, or `merged-at-head` from
`arc review change-request resolve` whose `candidate.baseRefName` is the project's `branch.base`, each read with
`--json`. A stacked PR can also merge into the branch below it: that ships nothing, so halt and report the branch it
landed on. For recovery, require `state: "shipped"` in `completed` for the same design unit. Halt on a failed query or
any other state. Surface the observed condition, follow any reported remedy, and rerun `arc status {name} --json` before
continuing.

### 2) Run the archive — `arc archive`

For recovery, run the archive retry a refusal named, or `arc archive {name}` when none was named, to settle the
persisted archive and recover its cohort report.

Before an initial archive, close the amendments that terminal verification covered: in the design's amendment log, drop
`pending →` from each `_Revalidated:_` that still awaits it, whether the row names `verify-design-unit` or that task's
ID. Run `arc save`, and continue only when `arc status --json` shows a ready projection with no `files` or `copies`
entry for the design. Never do this earlier: once the review launch has recorded the criteria marks, any edit to the
design asks for all of them again.

For an initial archive, run the `arc archive` command the merge's result named as its continuation, or the command below
when it named none. It computes the dated, numbered archive placement, moves the design unit's records there, flips
`**State:**` to `Shipped`, clears the meta `**Branch:**` field to `[none]`, resets the orientation soft fields, writes
the `**PR URL:**` / `**Completed:**` finalize facts as managed fields, and — when the unit is its cohort's final
member — closes the cohort, moving its document to a `{NN}a_cohort-<leaf>` closeout placement. Before running the one
below, set `{branch}` to the `context.branch` that `arc locus --json` reports on the row whose subject is the unit,
wherever the command runs. When no row holds the unit or its branch is null, do not guess one: pass the integration PR's
URL to `--pr-url` directly, or omit it as described below.

```bash
arc archive {name} --pr-url "$(gh pr view {branch} --json url --jq .url)"
# Bare `arc archive` context-defaults to the current worktree's design unit.
```

Source `--pr-url` from the integration PR. Omit it when no PR exists (offline / standalone). The command writes a
`[none]` placeholder and warns. Once the PR exists, have the Owner locate the archived meta with
`arc view meta --for {name} --path`, open it with `arc edit <path>`, and set its `PR URL`. Run `arc save`. If it
refuses, surface the condition and apply the reported remedy. If the remedy saves the edit, continue to verification.
Otherwise, retry the save after repair. Verify the saved value with `arc view meta --for {name}` and report if the URL
is still missing. `--completed` defaults to today (the ship day). Pass it only on the initial archive, when the merge
landed on an earlier day.

When the unit's record shows no merge, the command changes nothing and names the design units the archive would release.
Repeat it with `--yes` only when Step 1 confirmed the merge through `merged-at-head`, the merge reported its landing
link `not-written`, or the unit has no integration PR.

`{dated}` follows `YYYY-q*` (e.g., `2026-q2`); `{NN}` is the next completion-order index in that quarter,
reset per quarter — both computed by the command. The write is published by the command itself, with nothing to commit
or push. The command reports the archived meta's path and each cohort document it closed — the final-member signal
Step 3 consumes. On refusal, surface the reason and follow the supplied remedy. If it names an archive retry, run that
retry after repair; it selects the archived design unit by UID. Require a successful archive report before Step 3.

**No teardown.** `arc archive` does **not** delete the working branch or tear down the worktree: that physical
teardown stays the integration tail's post-merge cleanup ([`integrate-design-unit.md`][integrate-design-unit] Step 11).
The archive itself is protection-agnostic and runs the same under either cadence.

### 3) Cohort closeout content — final member only

Use the successful archive report as evidence of the cohorts this design unit closed. Open only the reported
closeout paths. Skip authoring if the document already has a complete `## Closeout` section. Otherwise, complete
the section as follows. Save any outstanding closeout edits with `arc save` and require success before continuing.
On refusal, surface the condition and apply the reported remedy. If the remedy saves the edits, continue.
Otherwise retry the save after repair.

1. Lightly clean the doc for archive: remove transient open coordination, route unresolved follow-up to its
   authoritative home, and keep only historical coordination that helps future readers.
2. Add an archive-phase separator and a brief `## Closeout` section above the file's final `---` separator:

    ```markdown
    ---

    ## Closeout

    - **Closed:** {YYYY-MM-DD}
    - **Final member:** `{name}`
    - **Member archives:** `{NN_member}`, `{NN_member}`, ...
    - **Outcome:** <one meaningful sentence>
    - **Follow-up:** [none] or <routed destination>
    ```

The cohort closeout entry is not a design-unit archive: it carries no meta, task list, branch, or release notes entry.
It preserves completion-order browsing while the cohort doc's `Parent` field records its nesting.

---

## Post-`Shipped` errata convention

Release Notes Entry edits after `**State:** Shipped` are errata only, matching keep-a-changelog norms: open the
archived meta with `arc edit <path>`, edit its Release Notes Entry, then save it with `arc save`, which lays the file
read-only again; the store's history of the archived meta records each correction. A substantial change is a new,
origin-linked design unit, since no verb reopens archived work. No mechanical enforcement; convention only.

---

## Next step

- **Initial archive under `with-integration`:** Return to [`integrate-design-unit.md`][integrate-design-unit] Step 11
  at teardown. With a private delivery plan, return first to its Step 10 — the landing-link check and delivery closeout.
- **Integration recovery:** Return to the integration resume point that invoked archival.
- **Post-merge archive under `manual`:** Resume integration Step 11 at teardown.

## Related workflows

- [`verify-design-unit.md`][verify-design-unit] — how the closing content is composed.
- [`integrate-design-unit.md`][integrate-design-unit] — cadence dispatch; this workflow handles archival mechanics only.

---

[work-org]: ../../../../reference/strategies/arc/strategy-work-organization.md
[integrate-design-unit]: integrate-design-unit.md
[verify-design-unit]: verify-design-unit.md
