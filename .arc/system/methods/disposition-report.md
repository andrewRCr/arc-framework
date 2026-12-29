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
> - **Rendered by:** `arc review respond -` for a recorded code review, and `arc review report -` for every other set.
>
> - **Contract:** Present the complete verified set as one report the approver decides from: a header, a table when
>   there is more than one finding, one section per finding unless the look is long, the trend and decisions that bear
>   on what comes next, and one closing approval question. Every finding is in it. Hold each finding's evidence, and a
>   long look's sections, out of the report and give them when the approver asks. Never fabricate a field the finding's
>   source does not supply.

## disposition-report.override

[No override configured]

## disposition-report.default

**Have the command write the report; never write it by hand.** `arc review respond -` renders the set it records, by
[review-triage](review-triage.md). For a planning or verification pass, a fix-check round, or a standalone code-review
report, give your judgments to `arc review report -`, which stores nothing:

```yaml
schemaVersion: 1
review:            # kind: design | spec | task-list | amendment | criteria, with pass and passLimit, plus round for a
                   #   planning fix check, and loop from the second loop on
                   # or kind: code, with run: author-self-review | author-run | unknown-runner | separation-failure |
                   #   replaced-report
findings:          # in the reviewer's order, each with:
                   #   findingId, locus, verificationRefs, title, issue, recommendation, rationale, openQuestions, fails
                   #   reportedSeverity and any reportedNit, as first graded; left out when no one graded it
                   #   sourceVerification: verified, with verifiedSeverity, disposition, trigger, any verifiedNit or
                   #     cause, and a planning fix's tag
                   #   or sourceVerification: not-supported, with disposition: reject
                   #   a nit, reported or verified, only for kind: code
trend:             # from the second look on: reading, rationale, and earlierLooks, one { pass, counts } per pass, its
                   #   count and then each fix check's, with null for a count no note holds
recommendation:    # what to do next, as a first sentence of its own, then why; required when a planning or criteria
                   #   set carries a fix
decisions:         # anything else left to decide, each with its recommendation
releases:          # the steps approval releases, in order; never the next round or pass
writeUps:          # only to print sections the approver asks for: finding labels or IDs, group IDs, or all
```

`arc review report --schema` prints the exact fields, and a refusal names each one to correct. The command counts this
look's findings, labels and orders them, names the looks a fix leaves open, and writes the approval question. It shows
the Markdown in your text as written: use code spans and short lists where they help. It refuses headings, divider
lines, fenced code blocks, and lines that start an HTML comment or a `pre`, `script`, `style`, or `textarea` block. That
catches likely slips, not everything that can hide the rest of a report, so leave out other HTML yourself. Start the
recommendation, the trend's rationale, and each open question with a sentence, since each follows other words on its
line. A look that found nothing has no set, so it gets no report.

Both commands return `dispositionReportText`. Show it whole, as `showReportWhole` says, unless a configured override of
this method replaces or extends the presentation. What follows is the shape they render and what each field says. An
optional element names its condition in brackets and is left out when the condition does not hold.

```markdown
**<review position>** · <verified grade counts, then any unsupported count>

| # | Grade | Trigger | Finding | Action |                [two or more findings]
|---|---|---|---|---|
| F{number} | <verified grade, or —> | <trigger class, or —> | <title, and a repeat note where it has no section> | <FIX, DEFER, or REJECT, with a fix tag when supplied> |

### F{number} — <title>                                     [a look of 25 findings or fewer]

<verified grade, or —> · <trigger class in words> · <action> · fails <rubric anchor><optional repeat note>

**Finding:** <what is wrong and why it matters>               [when supplied]

**Action:** <proposed action and its boundaries>

**Detail:** <how the finding was verified>

---                                                         [something follows the sections]

This look has <number> findings, so their write-ups are left out. <how to ask for them>   [more than 25 findings]

**Trend:** <reading> — <where the review stands>            [two or more looks]

Critical and major findings, those sharing a cause key counted once, each full pass then its fix checks:   [one found]
- <review kind> pass <N>: <its looks' counts>
No critical or major findings at any look.                  [none found]

**Decisions**                                               [something left to decide]

**Recommended: <the action>.** <why>                        [when supplied]

- After the fix: <the looks the lane admits>.               [a fix]
- <one line per other available choice>
- F{number}: <open question>

Approve: <what approval releases>?
```

**Header.** Bold the review position: the review kind in full, then the pass or fix-check round. A code review shows one
counter there, the complete passes counted against the limit, and then the source that ran it. The kinds are design,
spec, task-list, and amendment review, criteria verification, and standard code review. Examples include
`Spec review — pass 1`, `Standard code review — complete passes 1 of 2, Codex (hosted)`, and
`Standard code review — fix check, round 1, complete passes 2 of 3, delegated agent (local)`. A hosted source names its
provider, as `Codex (hosted)`, and a standalone report names what ran it, as `Author self-review`. Outside code review,
leave the configured pass limit unsaid until it binds. A position at the limit adds `(limit reached)` and one past it
`(over limit)`, since another pass then needs an override. A review restarted as a fresh loop names the loop from the
second on: `Design review — loop 2, pass 1`. Then give each verified grade's finding count, most severe first, and the
unsupported count, leaving out a zero count:
`**Standard code review — complete passes 2 of 3, CodeRabbit (hosted)** · 🟠 2 major · 🟡 1 minor · 1 not supported`. Do
not mark the result provisional or converged: every proposal is provisional, and its fixes show whether the look
converged.

**Labels and order.** Label each finding by the number its reviewer gave it, which ends its ID: `pass-2-F4` is `F4`.
When any finding's ID ends in no such number, or two findings share one, label the whole set `F1`, `F2`, and onward in
the order the reviewer reported them. A label remains the same in the proposal, approved report, replay, open questions,
and evidence for one set, and replaces no producer-native identity. Display blocking findings first, then by verified
grade with unsupported findings last, then in canonical source order, and keep a nit after other minor findings. Where
tags are supplied, display new-design fixes first within their grade. The display order never changes a label.

**Table.** Render it only when the set has two or more findings, or a finding with no section; a lone finding's status
line carries the same facts. Grade is `🔴 critical`, `🟠 major`, or `🟡 minor`, with `nit` when supplied; an unsupported
finding shows `—`. Trigger is the class the triage gave a verified finding — `seen`, `normal use`, `unusual`, or
`contrived` — and `—` for an unsupported one. Leave out the column, and the words in the status line, where the triage
classes no triggers. A fix's action is `FIX (new design)` or `FIX (local correction)` where tags are supplied; other
actions take no tag.

**Finding sections.** The status line mirrors the row — grade, trigger, and action — and adds only what departs from a
finding confirmed at its reviewer's grade. It gives the trigger class in words, as `trigger already seen`, `triggered in
normal use`, `unusual trigger`, or `contrived trigger`, and says nothing for an unsupported finding. Then:

- after the grade, `Not supported · reviewer graded <grade>` for a refuted finding, or `reviewer graded <grade>` when
  verification changed the grade;
- after the action, `` cause `<key>` `` for a finding the triage gave a shared cause;
- last, `fails <anchor>`, naming the rubric item or success criterion the finding fails in the review's own terms. An
  anchor of `none` keeps its reason and drops `fails`;
- after the anchor, name the cited finding by its report label and complete pass or fix-check round. When the look
  has no known position, say `repeats an earlier finding` and give its finding ID. The citation is in
  `payload.earlierFindings`.

**Long looks.** A look with more than 25 findings, both of its reads counted together, prints every table, one group
after another, and no sections. When the approver asks for some, send the same request again, its `edits` included, with
`writeUps` naming them, and show the returned `writeUpText` word for word. That call records nothing and answers no ask,
so leave out `reply`.

**Repeats.** A finding cited in `report.earlierFindings` with `declineHolds: true` gets a row that names the earlier
finding and look, as `<title> (repeats F4 from complete pass 1)`, and no section. In a look of 25 findings or fewer it
keeps its section when it was seen, when ordinary use reaches it, or when it is no longer rejected. The command refuses
the mark where the lane records no decline of the cited finding.

Never add `Confirmed`, the finding's gating, or a note that a tag is advisory. Separate the fields with a blank line:
Finding states what is wrong and why it matters, Action gives the response and its boundaries, and Detail says how the
finding was verified — the source check, probe, or search behind the verdict. A field that starts with a list, quote, or
table starts on the line below its label. Separate adjacent sections with a blank line, `---`, and another blank line.
Set the last section off the same way from what follows it.

**Trend.** Render it only when the lane has two or more looks; a first look has no trend. Lead with the
[review-model][review-model-trend] reading and, in a sentence or two, where the review stands: what the counts show and
where what remains comes from. Then list the critical and major findings at each look, counting findings that share a
cause key once, one bullet per complete pass followed by its fix checks. Name the review kind briefly at the start of
each bullet, since a line may be quoted alone, and mark the current look: `Standard pass 2: 2 → 1 (this look)`, or
`Criteria pass 3: 1 (this look)`. When no look found a critical or major finding, the list is the single line
`No critical or major findings at any look.` Leave out minor findings, which the header counts for this look, the pass
limit, and the origins, tags, and change signals behind the reading.

**Decisions.** Render the block only when something is left to decide: the decision a fix creates about the next
pass, an offer, or a finding's open question. The recommendation leads on a line of its own, and its first sentence is
in bold, because the approver looks for it first. Make that sentence the action, and give the reasons after it. Then one
line names what follows the fixes, and one line gives each other available choice in plain words. Say when another
complete review goes past the limit and when clean local fix reads can close the lane. For a stop, say what it would
leave unread, how many success criteria it would leave unconfirmed, and any extra review it would end.
The stop also gives the base branch and short comparison commit, says when it relies on the session's record of what
the fixes changed, and excludes later pull-request findings. A recurring cause names the
findings by their report labels and counts the looks in which it appeared. Where only one route is open, state that
route.

**A look on a design unit without a delivery plan, or on an Errand,** ends in one report for both of its reads, and the
approver answers it once using the reference and revision from the printed reply step or `payload.ask`. The report shows:

- the criteria read first, under its own count, as `**Criteria read** · 2 findings`, and then the code read under its
  header. Both take the same table and sections, with a criteria finding shown under its own ID. The counts never mix: a
  criteria finding is no part of the code lane's. With no code findings the code read says `0 findings` or `skipped`,
  and the question covers the criteria dispositions alone;
- any group headings the author supplied, by chunk or fix area;
- the reviewer's disclosure line, whether an earlier local review was given an earlier version of the design,
  whether a hosted reviewer's pull request held the design copy, and whether a finished pull-request review was
  refused and used a review without establishing coverage. Name each local review cancelled before a result was
  recorded by its short commit and use a short operation ID to distinguish reviews at the same commit;
- the choices in Decisions and the recommendation from `successorRecommendation` where the request supplies one.
  For a criteria-only fix, name the code reader or say there is none in the same sentence as the bounded criteria
  read. Say when the complete pull-request review goes past the limit.

Use the result's JSON for the rest. The joint or code response gives the fix reader and pass choices in
`payload.provisionalPassAssessment`. A criteria-only response gives them in `payload.criteriaFixRead` and
`payload.laneOffer`. A complete-pass choice can carry an `authorizationCommand`. The stop's coordinates and terms are
in `payload.stopOffer` or `payload.stopPreview`, and the unconfirmed criteria in `payload.stopUnconfirmedCriteria`.
`payload.closure` holds cancelled reviews and the credited code bar. Read the refused review's details in
`payload.refusedHostedCompletion` and earlier code inputs in `payload.earlierCodePasses`. For a separation question,
`payload.stop` holds the exact result and the steps for accepting or rerunning it.

**Closing question.** End the report with one question that asks for approval of the complete set and names what that
approval releases, and nothing more: the dispositions by action; for a fix, any verification scope, then the commit and
push where the caller's `arc.commitInterlock` and `arc.pushInterlock` release them; then the hosted threads approval
settles — `Approve: 2 fixes, 1 reject → focused verification → commit → push → settle 3 threads?`. A thread a fix
answers settles once the fix is pushed, so it counts only when approval releases the push. Never name the next round or
pass: approving the set authorizes neither, so it stays a decision. A caller without a verification scope or interlocks
names the dispositions alone, as in `Approve: 2 fixes, 1 defer?`.

State each fact once. Do not repeat the header's counts, restate an ask, or label the agent's judgments as advisory.

An approved or replay report uses the reduced shape: a header naming the approved set and any verification scope, then
the tagged table and sections, with no Trigger column, trigger in the status line, rubric anchor, Trend, Decisions, or
closing question. A valid finding's **Action** still names its trigger and class. Omit missing source fields rather than
invent them.

Hold each finding's locus and source-verification references outside the report. Give the command's
`dispositionEvidenceText` when asked; it keeps the same labels and display order:

```markdown
**Evidence**
- F{number} · <locus> · verified at <source-verification references>
```

Show the report as text where the approver reads it, never a file path, link, or summary in its place. A caller may
extend a status or evidence line with fields its source supplies.

**Examples.** An Errand's first look with one finding has no table and no Trend:

```text
**Standard code review — complete passes 1 of 2, delegated agent (local)** · 🟠 1 major

### F1 — Keep left and right delimiter alignment distinct

🟠 major · triggered in normal use · FIX (local correction) · fails Correctness and failure behavior

**Finding:** Removing every delimiter hyphen turns left-aligned `:---` and right-aligned `---:` cells into the same token, so opposing alignment edits merge silently instead of conflicting.

**Action:** Collapse each hyphen run to one hyphen, keeping colon positions, and add delimiter-only conflict regressions. Trigger: two branches align the same column differently and merge; normal use.

**Detail:** A delimiter-only probe with left and right alignment returns the current side with no conflict. No other delimiter normalization exists in the reviewed code.

---

**Decisions**

**Recommended: Run another complete pass once the fix is read.** This one found a major defect.

- After the fix: fix check, round 1, where its chain is proven.
- Run another complete review.
- Or stop here: accept the change with its fixes unread. The stop is measured from main at 29e0f0b2, relies on the
  session's record of what the fixes changed, and excludes later pull-request findings.

Approve: 1 fix → commit?
```

A later hosted pass on a delivery member, with two findings, adds the table and the Trend. Its approval names a
verification scope and settles both threads:

```text
**Standard code review — complete passes 2 of 3, Codex (hosted)** · 🟠 1 major · 🟡 1 minor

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

**Recommended: Run the fix check.** The repair is local, and a fix check costs little.

- After the fix: fix check, round 1, where its chain is proven.
- F2: Should the remedy also name the configuration key?

Approve: 2 fixes → focused verification → commit → push → settle 2 threads?
```

---

[review-model-trend]: review-model.md#trend
