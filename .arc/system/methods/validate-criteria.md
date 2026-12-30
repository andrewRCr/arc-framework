---
name: validate-criteria
description: Evidence-led success-criteria validation over an explicit member or design-unit scope.
related:
  - verification-review
override-active: false
---

# Method: validate-criteria

> - **Workflow:** [verification-review][verification-review], [deliver-stack][deliver-stack], and
>   [amend-design][amend-design] for evidence-only deltas.
> - **When:** A delivery member or whole design unit reaches its criteria-validation boundary.
>
> - **Signature:** `validate-criteria(scope)` → criteria report
> - **Contract:** Walk the criteria, diff, and reachable tree selected by one explicit scope; bind every immutable
>   criterion by its exact task-list locus and criterion digest, and report its evidence, resolved state, and the
>   shared span walked. The check gathers evidence and never marks task-list criteria.

## validate-criteria.override

[No override configured]

## validate-criteria.default

The caller supplies one scope value. That value binds all three validation coordinates together:

- `criteria` — the member group at member scope; the flat Success Criteria section at design-unit scope when no
  Delivery Plan is present; or recorded delivery-member reports plus the seam group at design-unit scope when one is;
- `diff` — the bounded member diff or complete design-unit diff; and
- `reachability` — the cumulative tree through that member or the complete design-unit tree.

Do not widen or reconstruct one coordinate independently of the others. At member scope, read the upstream design,
inspect the bounded diff and reachable tree, and resolve each criterion in the selected member group against
source-grounded evidence.

Direct inspection toward whether the selected criteria and governing spec contract are fulfilled, including required
failure and recovery behavior. Tie each reviewer assignment and seam question to that verification purpose. Read
whole files and follow dependencies when needed to answer it; do not add an independent general code-quality rubric
or an exhaustive file-body reading requirement. Report concrete incidental defects through the ordinary findings
and approval protocol; their discovery does not widen every remaining assignment. Criteria-review evidence does not
satisfy the separate standard-review obligation.

At design-unit scope, first inspect whether the task list contains a Delivery Plan. When none is present, open the
upstream design/spec artifact, inspect the complete design-unit diff and reachable tree, and resolve every criterion
in the flat Success Criteria section against actual outcomes. When a Delivery Plan is present, disposition each
member group from its recorded boundary report; do not re-derive member criteria from the complete design-unit diff.
Require one report whose span matches each planned member, carry its criterion loci, digests, evidence, and state
forward, then use the complete diff and reachable tree to detect regressions across group boundaries and walk the seam
group and union coherence. Resolve each recorded locus against the current task list before carrying it. A missing,
ambiguous, or mismatched member report is an unresolved `[ ]`, not permission to reopen that member's bounded walk.

An amendment recorded with `_Work:_ generate-tasks` feeds the first task list through the amended design. Validate
its obligations in the ordinary criteria walk, and leave its `_Revalidated:_ pending → verify-design-unit` as it is.
[`archive-design-unit`][archive-design-unit] closes the row.

One report has one exact `criteria-slice` and one shared `span`. Every criterion in that slice gets one entry. Its
`locus` is the heading path plus 1-based ordinal — for example,
`Success Criteria > Member 6 — refresh-and-native-landing > 2` — and must resolve to exactly one immutable criterion.
Its `criterion-digest` is the SHA-256 digest of the parsed criterion text after removing the root bullet and checkbox
marker; marker state and Markdown layout are not identity. The task-list text remains the authority; the digest detects
identity drift without duplicating or paraphrasing that text into a second authority. On a design unit without a
delivery plan, the launch computes each digest; compute it yourself only for a member report.

When carrying a member report into design-unit validation, resolve its locus and recompute the criterion digest from
the current task list. A changed digest — including one caused by an insertion or reorder that leaves the recorded
ordinal occupied by another criterion — is unresolved `[ ]`; never transfer the recorded evidence to the new text.

The normal member span records the bounded member diff and cumulative reachability through that member. When an
approved boundary-order deviation made a member's closing walk depend on a later member change, keep the original
member diff bounded and record the exception under `boundary-order-deviation`: name the deviation, identify the
later task or commit that supplies the dependency, and give the exact cumulative reachability actually inspected.
At design-unit scope, validate that dependency as a cross-boundary seam. The exception never absorbs unrelated later
work into the member report or permits member-criterion re-derivation.

Use the three-state model in every report:

- `[x]` — met as planned, or met through a named deviation;
- `[~]` — intentionally superseded, deferred, or made irrelevant by a recorded design decision; and
- `[ ]` — not met; a genuine gap remains.

Criterion text is immutable. Resolve it through the exact locus and attach evidence or disposition; never rewrite
the criterion or its locator to agree with the implementation.

Return one entry per criterion in the selected scope beneath the report's shared span. At design-unit scope without a
Delivery Plan, entries carry evidence from the terminal flat-criteria walk. With a Delivery Plan, member entries
carry their recorded boundary evidence plus any union-level regression disposition, and seam entries carry evidence
from the terminal walk:

```yaml
criteria-slice:      # exact task-list heading path selected by the caller
span:
  diff:              # bounded member diff or complete design-unit diff
  reachability:      # cumulative member tree or complete design-unit tree
  boundary-order-deviation: # null, or the named approved exception and exact later dependency
criteria:
  - locus:             # exact heading path plus 1-based ordinal within criteria-slice
    criterion-digest:  # sha256: digest of parsed immutable criterion text, excluding marker and layout
    evidence:          # source-grounded implementation and verification evidence
    deviation:         # the named deviation the criterion is met through or resolved by, or null
    state:             # "[x]" | "[~]" | "[ ]"
summary:         # count by state and any unresolved gap
```

At member scope, record the report as ordinary closing-task evidence without changing the task list's criterion
checkboxes. At design-unit scope, let the terminal verification workflow own marking after it consumes the flat report
or the combined member-and-seam report.

### The walk a launch binds

On a design unit without a delivery plan, a launch binds the walk to a head, and the walk is short: each criterion's
state, one evidence pointer, and its named deviation or null. Write no prose report, since the ask after the reads shows
the marks beside what the reads found.

1. Size first, with `arc review changeset resolve -` and `forLaunch: true`, and walk at the head it names. A commit made
   after that needs sizing, and the walk, again.
2. An unmet criterion stops here, before any launch. Fix it, or take it to [amend-design][amend-design].
3. Give the launch that sizing's `sizedAt` and one mark per criterion.

**When the head moves,** the launch's `criteriaMarking` says whether the marks still stand:

- `carried` and `re-marked` — they stand.
- `accepted-unconfirmed` — an accepted stop left them unconfirmed. Leave them, and say so in the ask.
- `re-mark-required` — mark every criterion again now.
- `re-mark-after-read` — mark every criterion again once the launch's reads are concluded and recorded.

To mark again, size at the current head, walk every criterion there, and send the walk through `arc review launch -`
with `purpose: marks-only`. A recorded fix's printed step can ask for these marks, and the result each ask reads says so
with `landingReads.criteriaMarksOwed`. It needs no second merge gate. Where publication records a clean criteria read,
walk before its ask and show the new marks there, since the result still lists the earlier ones, then send the launch
once publication is claimed and before the push.

**An amendment at an unmoved head** voids only what it changed. Launch there again with fresh marks for the criteria it
added, changed, moved or superseded, each superseded one as `[~]`; the launch keeps the other marks, and its
`payload.criteriaAmendment` lists the criteria it took as affected. The criteria read that follows covers those alone,
and the code read stands. Where no reader can run, those marks are their only check, and the ask says so.

### Amendment deltas

An amendment landing after a member's boundary report supplements that report rather than producing a second one.
[`amend-design`][amend-design] owns the amendment record and its `## Amendments` log; what follows is the report
side of that closure.

A member's **effective report** is its base boundary report plus its ordered deltas. Apply each delta to the
effective report produced by all preceding deltas. For a same-locus entry, the delta supplies current evidence and
state while inheriting the `criterion-digest` from the preceding effective entry, including one introduced by an
earlier delta; the delta never restates it. An appended criterion must carry its own `criterion-digest`. The latest
delta supplies the span. Consume the effective report wherever the walk at design-unit scope above consumes the base one
— dispositioning a member group and detecting cross-boundary regressions read it the same way.

A **delta** here is a supplement to one member's report, not a diff of the work tree. It carries the changed
criteria with their evidence, any criteria the amendment appended with theirs and a new digest, the new span, and
the summary. Unchanged criteria are omitted, and a digest already recorded in an effective entry is never restated.

Each entry carries a **per-criterion verdict** saying why it is present or absent — a judgment applied per
criterion; independent review has its own report-level verdict:

- `carries` — the base entry still holds; this is why an unchanged criterion is absent from the delta;
- `supplemental` — the entry is listed because evidence was added to what the base already carries; and
- `fresh` — the entry is listed because its evidence now stands on its own.

A verdict never replaces the entry's `state`, which stays `[x]` / `[~]` / `[ ]` as above. A criterion superseded by
the amendment is `[~]` citing the log row's id and carries no verdict.

Locate a member's deltas through the `## Amendments` log. When `_Work:_` names a corrective parent, its closing
subtask carries the delta. For `_Work:_ none`, `_Revalidated:_` names the covering verifier; `pending → X.Z` names `X.Z`
while the detour is open.

When the caller is that covering verifier and the row is pending, run the bounded delta walk over the amendment's
changed criteria and span, and record its delta in the caller's verification evidence under the row id before composing
the effective report. Preserve the base report and inherited criterion digests; this is not a fresh member walk.
Close the row only after the verifier passes, or at the archive where that verifier is the terminal task. Member
completion stays unresolved while any effective criterion remains `[ ]`.

For `_Work:_ none`, consume only the delta keyed by the amendment row's id in the named verifier's verification evidence.
A missing or ambiguous delta leaves the affected member unresolved `[ ]`; never substitute another amendment's evidence.
Other callers consume the recorded delta through the same locator.

Never locate a delta positionally or by scanning revision parents — either would be a second authority over the same
fact.

### Verification subject

For the caller's pre-walk `arc review changeset resolve -`, use the selected diff's actual baseline: the member's
bounded base or the design unit's merge base. A committed subject uses its exact commit coordinates. For local content,
anchor `target.headSha` to current HEAD and supply `localSubject: index` or `localSubject: worktree` to include the
index or staged, unstaged, and non-ignored untracked content respectively. Use `kind: change-set` for local sizing
with that bounded diff base; a snapshot has no published delivery-member binding. Never measure HEAD alone when
verifying local edits.

The local mode snapshots through a private index without staging files or moving refs. Retain the returned exact
target and use its snapshot as the reviewed subject; refresh sizing and scope selection when that subject changes.
Any `scopeSelection` must name that returned target, rather than the HEAD used to anchor the snapshot.

---

[amend-design]: ../workflows/arc/supplemental/amend-design.md
[archive-design-unit]: ../workflows/arc/design-unit-lifecycle/archive-design-unit.md
[verification-review]: verification-review.md
[deliver-stack]: ../workflows/arc/supplemental/deliver-stack.md
