---
name: disposition-report
description: Scannable presentation of a verified finding set, ending on what its approver decides
related:
  - review-triage
  - adversarial-review
override-active: false
---

# Method: disposition-report

> - **When:** A caller presents a verified finding set for complete-set approval — a code-review set under
>   [review-triage](review-triage.md), or a planning or verification pass under
>   [adversarial-review](adversarial-review.md).
>
> - **Contract:** Present the complete verified set as one report the approver decides from: a header, a table when
>   there is more than one finding, one section per finding, the trend and decisions that bear on what comes next,
>   and one closing approval question. Hold each finding's evidence out of the report and give it when the approver
>   asks. Never fabricate a field the finding's source does not supply.

## disposition-report.override

[No override configured]

## disposition-report.default

Render the report in this order. An optional element names its condition in brackets; leave it out when the
condition does not hold, and never render an element only to say it does not apply.

```markdown
**<review position>** · <verified grade counts, then any unsupported count>

| # | Grade | Trigger | Finding | Action |                [two or more findings]
|---|---|---|---|---|
| F{number} | <verified grade, or —> | <trigger class, or —> | <title> | <FIX, DEFER, or REJECT, with a fix tag when supplied> |

### F{number} — <title>

<verified grade, or —> · <trigger class in words> · <action> · fails <rubric anchor>

**Finding:** <what is wrong and why it matters>               [when supplied]

**Action:** <proposed action and its boundaries>

**Detail:** <how the finding was verified>

---                                                         [something follows the sections]

**Trend:** <reading> — <where the review stands>            [two or more looks]

Critical and major findings, those sharing a cause key counted once, each full pass then its fix checks:   [one found]
- <review kind> pass <N>: <its looks' counts>
No critical or major findings at any look.                  [none found]

**Decisions**                                               [something left to decide]
- After the fix: <the looks the lane admits>. Recommended: <the choice and why>   [a fix]
- Recommended: <the choice and why>                         [no fix]
- F{number}: <open question>

Approve: <what approval releases>?
```

**Header.** Bold the review position: the review kind in full, then the pass or fix-check round, then, for a code
review, the source that ran it. The kinds are design, spec, task-list, and amendment review, criteria verification,
and standard code review. Examples include `Spec review — pass 1` and
`Standard code review — fix check, round 1 since pass 2, delegated agent (local)`. A hosted source names its provider,
as `Codex (hosted)`. Leave the configured pass limit unsaid until it binds: a position at the limit adds
`(limit reached)` and one past it `(over limit)`, since another pass then needs an override. Another stop reason joins
the position. Then give each verified grade's finding count, most severe first, and the unsupported count, leaving out
a zero count: `**Standard code review — pass 2, CodeRabbit (hosted)** · 🟠 2 major · 🟡 1 minor · 1 not supported`. Do
not mark the result provisional or converged: every proposal is provisional, and its fixes show whether the look
converged.

**Labels and order.** Label each finding by the number its reviewer gave it, which ends its ID: `pass-2-F4` is `F4`.
When any finding's ID ends in no such number, or two findings share one, label the whole set `F1`, `F2`, and onward in
the order the reviewer reported them. A label remains the same in the proposal, approved report, replay, open questions,
and evidence for one set, and replaces no producer-native identity. Display blocking findings first, then by verified
grade with unsupported findings last, then in canonical source order, and keep a nit after other minor findings. Where
tags are supplied, display new-design fixes first within their grade. The display order never changes a label.

**Table.** Render it only when the set has two or more findings; one finding's status line carries the same facts.
Grade is `🔴 critical`, `🟠 major`, or `🟡 minor`, with `nit` when supplied; an unsupported finding shows `—`. Trigger is
the class the triage gave a verified finding — `seen`, `normal use`, `unusual`, or `contrived` — and `—` for an
unsupported one. Leave out the column, and the words in the status line, where the triage classes no triggers. A fix's
action is `FIX (new design)` or `FIX (local correction)` where tags are supplied; other actions take no tag.

**Finding sections.** The status line mirrors the row — grade, trigger, and action — and adds only what departs from a
finding confirmed at its reviewer's grade. It gives the trigger class in words, as `trigger already seen`, `triggered in
normal use`, `unusual trigger`, or `contrived trigger`, and says nothing for an unsupported finding. Then:

- after the grade, `Not supported · reviewer graded <grade>` for a refuted finding, or `reviewer graded <grade>` when
  verification changed the grade;
- after the action, `` cause `<key>` `` for a finding the triage gave a shared cause;
- last, `fails <anchor>`, naming the rubric item or success criterion the finding fails in the review's own terms. An
  anchor of `none` keeps its reason and drops `fails`.

Never add `Confirmed`, the finding's gating, or a note that a tag is advisory. Separate the fields with a blank line:
Finding states what is wrong and why it matters, Action gives the response and its boundaries, and Detail says how the
finding was verified — the source check, probe, or search behind the verdict. Separate adjacent sections with a blank
line, `---`, and another blank line. Set the last section off the same way from what follows it.

**Trend.** Render it only when the lane has two or more looks; a first look has no trend. Lead with the
[review-model][review-model-trend] reading and, in a sentence or two, where the review stands: what the counts show and
where what remains comes from. Then list the critical and major findings at each look, counting findings that share a
cause key once, one bullet per complete pass followed by its fix checks. Name the review kind briefly at the start of
each bullet, since a line may be quoted alone, and mark the current look: `Standard pass 2: 2 → 1 (this look)`, or
`Criteria pass 3: 1 (this look)`. When no look found a critical or major finding, the list is the single line
`No critical or major findings at any look.` Leave out minor findings, which the header counts for this look, the pass
limit, and the origins, tags, and change signals behind the reading.

**Decisions.** Render the block only when something is left to decide: the decision a fix creates about the next
pass, an offer, or a finding's open question. Give each its recommendation. A fix's decision names every look the lane
admits after it, then the recommended choice under `Recommended:`, so a recommendation to stop never reads as the look.

**Closing question.** End the report with one question that asks for approval of the complete set and names what that
approval releases, and nothing more: the dispositions by action; for a fix, its verification scope, then the commit and
push where the caller's `arc.commitInterlock` and `arc.pushInterlock` release them; then the hosted threads approval
settles — `Approve: 2 fixes, 1 reject → focused verification → commit → push → settle 3 threads?`. A thread a fix
answers settles once the fix is pushed, so it counts only when approval releases the push. Never name the next pass:
approving the set authorizes none, so it stays a decision. A caller without a verification scope or interlocks names
the dispositions alone, as in `Approve: 2 fixes, 1 defer?`.

State each fact once. Do not repeat the header's counts, restate an ask, or label the agent's judgments as advisory.

An approved or replay report uses the reduced shape: a header naming the approved set and its verification scope, then
the tagged table and sections, with no Trigger column, trigger in the status line, rubric anchor, Trend, Decisions, or
closing question. A valid finding's **Action** still names its trigger and class. Omit missing source fields rather than
invent them.

Hold each finding's locus and source-verification references outside the report. Give the evidence when asked,
using the same label and display order:

```markdown
**Evidence**
- F{number} · <locus> · verified at <source-verification references>
```

Show the report as text where the approver reads it, never a file path, link, or summary in its place. A caller may
extend a status or evidence line with fields its source supplies.

**Examples.** A first look with one finding has no table and no Trend:

```text
**Standard code review — pass 1, delegated agent (local)** · 🟠 1 major

### F1 — Keep left and right delimiter alignment distinct

🟠 major · triggered in normal use · FIX (local correction) · fails Correctness and failure behavior

**Finding:** Removing every delimiter hyphen turns left-aligned `:---` and right-aligned `---:` cells into the same token, so opposing alignment edits merge silently instead of conflicting.

**Action:** Collapse each hyphen run to one hyphen, keeping colon positions, and add delimiter-only conflict regressions. Trigger: two branches align the same column differently and merge; normal use.

**Detail:** A delimiter-only probe with left and right alignment returns the current side with no conflict. No other delimiter normalization exists in the reviewed code.

---

**Decisions**
- After the fix: fix check, round 1 since pass 1, where its chain is proven. Recommended: check the fixed head because
  the fix changes merge semantics.

Approve: 1 fix → focused verification → commit → push?
```

A later pass of a hosted review with two findings adds the table and the Trend, and its approval settles both threads:

```text
**Standard code review — pass 2, Codex (hosted)** · 🟠 1 major · 🟡 1 minor

| # | Grade | Trigger | Finding | Action |
|---|---|---|---|---|
| F1 | 🟠 major | contrived | Retry skips the lock it was meant to hold | FIX (local correction) |
| F2 | 🟡 minor | normal use | Remedy names a removed flag | FIX (local correction) |

### F1 — Retry skips the lock it was meant to hold

🟠 major · contrived trigger · FIX (local correction) · fails Correctness and failure behavior

**Finding:** The retry pass 1's fix added re-reads the record outside the lock, so two writers can both pass the version check.

**Action:** Move the re-read inside the locked section, a two-line change, and add a two-writer regression. Trigger: a second writer saves while the first retries; contrived, but worth fixing because it loses a saved record.

**Detail:** Traced both call paths; the second writer's check runs against the pre-lock read.

---

### F2 — Remedy names a removed flag

🟡 minor · triggered in normal use · FIX (local correction) · fails Coherence and maintainability

**Finding:** The refusal tells the operator to pass `--force-retry`, which no longer exists, so the remedy cannot be followed.

**Action:** Name the current flag in the remedy text. Trigger: anyone who follows the refusal's remedy; normal use.

**Detail:** The flag was removed with the retry rewrite; the parser rejects it.

---

**Trend:** converging — one major finding is left, in pass 1's own repair, and no new defect class appeared.

Critical and major findings, those sharing a cause key counted once, each full pass then its fix checks:
- Standard pass 1: 4 → 2
- Standard pass 2: 1 (this look)

**Decisions**
- After the fix: fix check, round 1 since pass 2, where its chain is proven. Recommended: the repair is local, and a fix check costs little.
- F2: Should the remedy also name the configuration key?

Approve: 2 fixes → focused verification → commit → push → settle 2 threads?
```

---

[review-model-trend]: review-model.md#trend
