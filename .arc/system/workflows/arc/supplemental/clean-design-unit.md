---
purpose: Toolkit for design-unit content cleanup — notes-file consolidation and task-list temporal-noise removal.
audience: agent
---

# Workflow: Clean Design Unit

A precision toolkit for design-unit content cleanup. Sections are independently invocable; no linear
top-to-bottom flow is required.

## When to Use

- **From [`verify-design-unit.md`][verify]'s cleanup.** Invoked as a delegated subroutine when the design unit's notes
  file is not yet reference-ready (`§ Notes File Consolidation`), or when verification's survey finds temporal markers /
  accumulated scratchpad content in the task list (`§ Task List Temporal-Noise Pass`).

- **Standalone, as needed.** For mid-work tidying when a task list or notes file has accumulated drift that
  hampers session loading or scanning. Genuine need; not part of the strict lifecycle pipeline.

The publication transition (`Active → Integrating`) is owned by [`verify-design-unit.md`][verify], or by
[`prepare-design-unit.md`][prepare] with a private delivery plan; this workflow does not touch the meta file's
`**State:**` field.

## Notes File Consolidation

The notes are reference-ready when someone who saw none of the sessions can learn from them [what the file is
for][notes-purpose]: what was decided and why, what was tried, what was measured, and the known limits. A table of
contents over a session log is not reference-ready.

**Step 1: Cut to what that reader needs.**

1. Read the whole file first. Leave the history of a planning review that is still running, and any approval still in
   force. An ended review, whatever its stop reason, goes by the next two steps.
2. Keep each decision with its reason, rejected option, failed attempt, finding, measurement, and limit. State it once,
   in its most complete version, at its final outcome.
3. Remove who approved what and when, review rounds and their finding tables, session events, scratch paths, file
   hashes, and placeholders such as "To be filled" or "Status: PENDING". When something to keep appears only inside such
   a passage, move it to the section on its subject first.

**Step 2: Arrange by subject.**

- **Name sections for what they say**, without a task, phase, pass, or date (e.g., "Task 5.5: Token Validation
  Implementation" → "Token Validation Issue Resolution"; "Phase 2.R Audit Findings" → "Sync Invariants Audit").
- **Open a long section with its outcome**, then the reasoning and evidence behind it.
- **Add a table of contents** at the top, after any metadata, grouped by category with anchor links.
- **Check references**: the file's own anchors, and each section the spec or task list cites by name.

## Task List Temporal-Noise Pass

> [!WARNING]
> **This is NOT a content reduction exercise.** Don't try to make the task list "scannable" — that's the
> meta file's archive-phase Release Notes Entry + Completion Notes job. The task file preserves the detailed
> sub-task record (can be 500-3000+ lines).
>
> **Task lines are historical records — NEVER modify task descriptions or outcomes.** A task line is the
> checkbox with its description and inline outcome notes (e.g., `- [x] 4.3.3 Consider adding alert
> threshold — DEFERRED to observability sprint`). These document what actually happened and must stay
> verbatim.

**What gets removed:** Temporal markers, session narration (who approved what and when, review rounds, handoffs), and
scaffolding that only made sense during active work.

**What stays:** All task lines verbatim, research summaries, detailed completion notes, decision rationale,
implementation findings, quality gate results.

**Two-step process — structure first, then fine-grained:**

**Step A: Section-level evaluation.** Scan the task file top to bottom. For each section heading (`##`,
`###`), decide: **KEEP**, **REMOVE**, or **EVALUATE CONTENTS**.

Standard task list structure to preserve:

- Header metadata (`**Design:**` — single pointer to PRD or draft-doc per chain-model header)
- Overview / Scope (Will Do / Won't Do)
- Tasks (phases with subtasks)
- Success Criteria; when the task list carries a Delivery Plan, preserve its delivery-member and cross-member seam
  subgroups

Non-standard sections — evaluate each:

- **Temporal scaffolding and session narration** (urgency rationale, status snapshots, "next steps", coordination notes,
  approval and review logs) → Remove
- **Substantive content** (implementation findings, research, architectural decisions not captured
  elsewhere) → Keep in place
- **Completion summaries** → Belong in the meta file's archive-phase composition (Release Notes Entry, and
  Completion Notes when owed), not the task file

Before removing research or decision content, verify it's captured in ADRs or strategy docs. If not
captured elsewhere and substantive, keep it.

⛔ **Complete section evaluation before proceeding to Step B.**

**Step B: Fine-grained cleanup (grep patterns).** Find inline temporal markers within kept sections:

```bash
# Next Steps references (meaningless after completion)
grep -in "next step\|next:\|**next" tasks-*.md

# Temporal status markers
grep -in "status:.*complete\|status:.*pending\|status:.*blocked\|status:.*[0-9]/[0-9]" tasks-*.md

# Resume/Continue markers
grep -in "resume at\|continue with\|pick up at\|blocked on" tasks-*.md

# Inline subtask completion dates (header date is fine, subtask dates are noise)
grep -in "\*\*completed:\*\*.*202[0-9]" tasks-*.md
```

For each match: read context, verify it's temporal noise (not substantive), remove.

## Quality Checks

After invoking any section, request `arc check increment` once over the final cleanup edits. Review the edits to
ensure no accidental task-checkbox edits, then save them:

```bash
arc save
```

**Verify temporal noise removed (after § Task List Temporal-Noise Pass):**

```bash
# Should return 0-2 matches (header metadata only)
grep -in "status:\|completed:.*202" tasks-*.md

# Should return 0 matches
grep -in "next step\|resume at\|blocked on" tasks-*.md
```

---

[prepare]: ../design-unit-lifecycle/prepare-design-unit.md
[verify]: ../design-unit-lifecycle/verify-design-unit.md
[notes-purpose]: ../../../methods/planning-review.md#the-design-units-notes
