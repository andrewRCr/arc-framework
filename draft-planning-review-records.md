# Draft: planning-review-records

- **Origin:** [internal] — extracted from `review-orchestration-right-sizing` at its `create-spec` (the Owner,
  2026-12-09, 7:10 am CT, "ok, agreed - A, with the PM's refinements"; the split approved at 7:17 am CT), after that
  spec's first review found its part on planning pass records unsettled.
- **Purpose:** Record each planning look so that a session can take a review's history from its records: one record per
  look, an identity a repeated call can rely on, and what a record cannot hold when it is written kept where a reader
  finds it.
- **State:** Draft — seeded (2026-12-09). Not yet shaped: the sections below are the seed and the inputs to shape from.
- **Created:** 2026-12-09

## Problem / Motivation

A planning review's history sits partly in `review/adversarial-pass` records and partly in the unit's notes. One record
is written per pass at its disposition approval (`recordApprovedAdversarialPass`), keyed by the next number for the
activity (`nextPassNumber`). A later fix-check round cannot be added to a create-only record, so rounds sit in the
record's `report` prose or in the notes. The record takes the checkout's `HEAD` and the stored artifact versions when it
records, and `readArtifactVersions` requires one `work-item/spec`, which a layered design lacks. Nothing lists or shows
a stored pass (`bdcccc8f`), and a loop's stop reason, known only after its last look is recorded, has no place
(`26a42428`). A resuming session cannot take a review's history from its records, and the count of a review's causes,
which the Owner reads to judge whether a loop is converging, is rebuilt by hand from the notes.

## Design

### Pass records

From the inbound entries folded in `review-orchestration-right-sizing`'s draft before the split:

- `86a2b659`, `d9aee54d`: a pass is one `review/adversarial-pass` record of its own shape, written by
  `arc review adversarial record` in one call at the disposition approval; the CLI derives artifact versions and the
  pass number. Measure its calls and time against appending to a file.
- One record per look (the Owner, 2:34 pm CT, after the design review's finding 17). A complete pass and each fix-check
  round are each written once, at their own disposition approval, and a round's record names the pass whose fixes it
  checks. The kind stays create-only (`registry.ts`); what a record cannot hold when it is written is carried to the
  spec (finding 18, with `26a42428`); `adversarial-review` § Pass record, which attaches a round's set to its pass's
  record, changes with it. Turned down: keeping one record per pass with later rounds in the unit's notes, which leaves
  a resuming session unable to take its history from the records (`bdcccc8f`); and delaying the record to successor
  launch, which leaves the last pass unwritten.
- From the design review's finding 4: `recordApprovedAdversarialPass` reads the checkout's `HEAD` and the stored
  artifact versions when it records, and `readArtifactVersions` requires one `work-item/spec`, which a layered design
  lacks. The record takes the head and the design parts from the launch that bound them (The head-bound model), a
  layered design's parts included. For a `verification` or `criteria` record that rule stays with
  `review-orchestration-right-sizing`, whose launch binds them; this unit settles the other four activities and a
  layered design.
- `11aa9224`: the record admits fix-check finding sets with rounds, each finding's origin, fold tags and the author's
  grounding corrections, or recording moves to successor launch; decided above as one record per look. Stored passes
  hold rounds inconsistently today.
- `438f2bfe`: a neutral render verb takes typed finding judgments and returns the report and evidence texts, reusing
  code review's renderer and none of its records.
- `bdcccc8f`: nothing lists or shows a stored pass, so a resuming session cannot take its history from the records.

### What `review-orchestration-right-sizing`'s spec proposed

That spec's Part 3, as its first review read it (2026-12-08), is the starting point and not a settled design; twelve of
that review's findings sit on it (below). References to D1.x and D2.x are to that spec.

Chunk 3. A planning review's looks, and the criteria read's, are recorded so that a session can take a review's history
from its records. The activities are the six the record kind has today: `draft-readiness`, `spec-finalization`,
`task-generation`, `design-amendment`, `verification` and `criteria`. Planning review's rounds and approvals do not
change.

#### D3.1 — One record per look

Each look, a complete pass or a fix-check round, is one `review/adversarial-pass` record, written by `arc review
adversarial record` in one call at that look's disposition approval. A round's record names the pass whose fixes it
checks.

- The kind stays create-only (`lib/store/registry.ts`). A record holds only what is known when it is written (D3.3).
- Recording still creates no lane progress, no review-gate operation and no receipt, as now.

Today one record is written per pass, and `adversarial-review` § Pass record attaches every round's set to the record of
the pass whose fixes it checks. A create-only record written at the pass's approval cannot take a later round, so stored
passes hold rounds inconsistently, as prose in the `report` string, and `planning-review` keeps the rest in the unit's
notes.

#### D3.2 — What identifies a look

A look is identified by its activity, its loop, and its place in the loop: a pass by its number, and a round by the pass
it checks and its own number.

- **The caller states the identity and the CLI checks it** against the stored records. A loop's first look is pass 1. A
  pass's number is one more than the loop's last pass. A round's number is one more than the last round of its pass. A
  new loop's number is one more than the last loop's, and it opens only once that loop has its close record (D3.3).
  Anything else is refused with what the records hold.
- **The stored key is that identity,** so the store's create-only write is what makes a repeated call safe. Where a
  record with the identity exists and its content equals the request, the command returns that record. Where the content
  differs, it refuses and names the stored record.
- **The cap belongs to the loop.** A record states its loop's cap, and a later record of the same loop that states
  another cap needs the over-cap approval, as now.

Today the request's `pass: { number, cap }` is the caller's count within its loop and is not checked; the stored key
counts every pass of the activity (`nextPassNumber`); and nothing in the request or the record names the loop. One
record was written as pass 2 of 2 where pass 1 of a fresh loop was meant, and a create-only record cannot be corrected.
A repeated call after a lost reply creates a second record under the next number.

Records of the earlier format are outside the new reader, as the version boundary has it. A planning loop under way when
this lands records its remaining looks as a new loop, and that loop's first record names the earlier looks in its
report.

#### D3.3 — What a look's record holds, and the loop's close

**A look's record** holds what its disposition approval knows:

- the versions of the design parts reviewed, and the name, content hash and role of each kept look file;
- the rubric, the loop's cap, the approval and any over-cap approval;
- the complete source-verified finding set: for each finding its account, its action, its origin (the original artifact,
  a previous pass's fix, a fix-check repair, or another change approved between reviews), and for a fix made in place
  its fold tag (`local correction` or `new design`);
- the author's grounding corrections made before the approval;
- what the approval decided comes next: a fix check, a successor pass, or neither.

These are typed fields. The `report` string keeps the evaluator's prose and nothing a reader has to parse.

**Two facts are read from the next record and stored nowhere else.** That a look's approved fixes were performed shows
in the next look's reviewed versions, and that an approval for a next look was used shows in that look's record
existing.

**The loop's close is its own record,** one per loop, written when the loop ends. It is a third content shape of the
same kind, keyed by its loop. It holds what is known only after the last look:

- the stop reason: `converged`, `cap-exhausted`, `suspended`, `re-entered` or `owner-accepted`;
- that the last look's approved fixes were performed, with the design parts' versions after them;
- an approval for a next look that was left unused or withdrawn;
- grounding corrections made after the last look's record.

Today `stopReason` is a nullable field on every pass's record, written at that pass's approval. A loop that ends
Owner-accepted after its last record exists has no place to say so.

#### D3.4 — The head and the design parts come from the launch

Split at the extraction: the first sentence stays with `review-orchestration-right-sizing`; the rest is this unit's.

A `verification` or `criteria` record takes its head, its design parts and the criteria digests from the launch that
bound them (D1.2). The other activities take the stored version of every design part when they record, both halves of a
layered design included.

Today `recordApprovedAdversarialPass` reads the checkout's `HEAD` when it records, so a commit made between the read and
the approval is recorded as the head read. `readArtifactVersions` requires one `work-item/spec` record, which a layered
design lacks.

#### D3.5 — Reading and rendering

**A reader lists a work unit's looks by activity and loop, and shows one record.** A resuming session takes its review
history from it. Nothing lists or shows a stored pass today: the only listing reader is `nextPassNumber`, which assigns
keys.

**A render verb takes typed finding judgments and returns the report and the evidence texts.** It shares code review's
report composition and none of its records. `renderDispositionReport` requires a code-review disposition set and its
producer findings today (`DispositionReportInput`), so the text composition is separated from that input and both
callers use it.

`adversarial-review` § Pass record and `planning-review`'s notes rule change with this part: the unit's notes keep the
kept look files and nothing a record holds.

### Review findings to shape from

From `review-orchestration-right-sizing`'s spec review, loop 1, pass 1 (2026-12-08), by the reviewers' IDs and grades.

- **C1 (critical): a successor can spend its permission before the records say it ran.** D3.3 infers a successor's use
  from its record, written at its disposition approval, while the permission is consumed at launch. A session that
  stops after dispatch and before approval leaves records that read the same whether the permission is spent or not,
  so a resumer can run the same authorized look twice. Needed: how resumption tells the two apart, or stops on doubt.
- **C2: a planned fix check and a conditional successor cannot both be represented.** The Owner can approve both in one
  turn, and the record keeps one "what comes next". Needed: separate bindings, each fulfilled, withdrawn or superseded.
- **C3 (critical): a record can bind the wrong version of the reviewed artifact, or none.** D3.4 reads stored versions
  when it records. At a spec's first finalization look the spec may exist only in the projection, and a save after
  launch moves the stored version. Needed: binding the bytes each look was handed, including an unsaved first part and
  a retry after a save, and keeping planning review's no-record case for a determinacy confirmation.
- **C4: a later artifact version cannot establish that a response was performed.** D3.3 infers it from the next look's
  versions, and a version shows neither the author's grounding nor which repair was made. Needed: a recorded
  performance check for each response, the last included.
- **C6: typed findings omit the grade a trend needs.** The fields are account, action, origin and fold tag; counts go
  by verified grade, with unsupported findings ungraded. Needed: the verification outcome and grade as structured data,
  tested with a regrade and an unsupported finding.
- **C7: a cutover can turn a fix-check round into an unauthorized complete pass.** A loop crossing the format boundary
  restarts as a new loop at pass 1; where its next look is a round of an old pass, there is no parent to name. Needed: a
  truthful cutover for that state and for an old loop's close.
- **C8: a one-pass over-cap approval can read as a change to the loop's cap.** The shipped header check
  (`validateReviewAdversarialPassHeader`) compares number to cap on one header only and accepts 3 of 3 after 2 of 2.
  Needed: which cap stays fixed, each over-cap pass with its own approval, and rounds outside the count.
- **C13: a loop's close and a later look can both be accepted.** They have different create-only keys, and the
  open-loop check is not tied to the write. Needed: the admissible order, validated with the write (the store's
  `staleMutation` and batch observations), tested with a close racing a round.
- **C18: the typed file list loses which partition call produced each report.** Kept files are named by content hash,
  and several calls in one look share a role. Needed: each reference tied to its call (chunk, seam or aggregate).
- **C22: a clean criteria look has no recording event.** D3.1 records at disposition approval, but a look that leaves
  nothing to decide has no stop (D2.5, D2.6). Needed: the real event, without adding a stop.
- **S8: the history drops re-entry and boundary offers and the Owner's answers**, including an offer declined while the
  loop continues. Needed: the offer and its settlement in the look or the close.
- **S13: the same key with different content refuses, with no recovery.** Where two approvals claim one look, reusing
  the key keeps refusing and incrementing it fabricates a look. Needed: which state is authoritative and whether the
  conflict is terminal, tested apart from an idempotent retry and a wrong position.

### Asks carried from the origin's draft

- **What a pass record cannot hold when it is written** (its design review's finding 18). Case: the last approved
  repair, which has no successor round, and a successor approval left unused or withdrawn. Settle which facts belong to
  the approval and where the response-performance check, the author's grounding corrections and the consumption of a
  next-pass approval are read. A further case (`26a42428`): a loop's stop reason is known only after its last look's
  record is written. Settle where a loop's stop reason is kept.
- **What identifies a look** (finding 19). `adversarial-record-command.ts` takes the next global number for the
  activity, a repeated call after a lost reply takes the one after it, and a fresh loop has its own pass 1. Settle the
  identity of an admitted look, what a repeated call returns, and which identity a round names, and how a record names
  its loop (`bfd12b39`): the request's `pass: { number, cap }` is a pass's place in its loop, while the stored key
  counts every pass of the activity, and nothing names the loop. One record was written as 2 of 2 where 1 of 2 was
  meant, and a create-only record cannot be corrected.
- **Counting causes in design and planning reviews** (the design-review half of capture `a6c357f3`, routed here on its
  own). The records hold what a count of causes needs, a cause, an origin and a grade, so a review's trend is read from
  its records under the reading `review-orchestration-right-sizing` states in `review-model` (its D2.13).

## Alternatives

Turned down in the origin's spec, to be confirmed or reopened while shaping:

- **One record per pass, with later rounds in the unit's notes.** A resuming session cannot take its history from the
  records.
- **Delaying a pass's record to the launch of its successor.** The last pass is never written.
- **A loop's stop reason in the unit's notes.** The stop reason is the fact a reader of the records most needs, and
  notes are not read by the CLI.
- **A request identity separate from the look's identity.** Keying the record by the look lets the store's create-only
  write serve a repeated call with no second mechanism.

## Unknowns and Assumptions

- Record formats change behind `frontline-lane-removal`'s version boundary, which is not designed yet. A loop under way
  at the change (C7) depends on what that boundary does with earlier-format records.
- Whether one record per look holds depends on the recording event for a look that leaves nothing to decide (C22).

## Scope boundary (Won't Do)

- Planning review's rounds and approvals do not change.
- Code review's records (`review-model` § Cadence and records) do not change.
- A `verification` or `criteria` record's head and design parts from the launch are `review-orchestration-right-sizing`'s.
- How a series of counts is read is `review-orchestration-right-sizing`'s text (its D2.13); this unit makes the records
  hold what that reading needs.

## Coordination

- **Depends On** `frontline-lane-removal`: the version boundary for stored review state.
- `review-orchestration-right-sizing`: no dependency either way. Both change `adversarial-review` § Pass record and
  `planning-review`; whichever lands second re-reads the other's change. Until this unit lands, planning pass records
  stay as they are today, the loss accepted at the split.
- `delivery-rebuild-continuity`: a stack member's criteria records (that review's C15) go to its inbound list, not here.
