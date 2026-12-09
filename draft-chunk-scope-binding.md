# Draft: chunk-scope-binding — the chunk-series driver

- **Origin:** [internal] — re-homed 2026-07-23 from a `review-surface-binding` capture as `review-chunking`'s
  follow-on: that unit shipped the chunk doctrine with agent-applied orchestration and carved the automated path here.
  Re-grounded 2026-12-09 against the store, the shipped review protocol and the `review-right-sizing` cohort's designs.
- **Purpose:** Run a chunked local review through ARC instead of per-round scripts. ARC holds the partition, composes
  each chunk's and seam's instructions, issues each read and takes its report and disclosure back, holds the seam and
  the aggregate until what they read has been checked, and binds the aggregate's attest to the series, so the
  contributor list is complete by construction, coverage of the range the review reads is proved and not asserted, and
  each finding carries its chunk. A run is replaced without losing the partition or coverage.
- **State:** Draft — maturing (2026-12-09). Returned to shaping after the independent review's pass 1 (ended as
  re-entered); the six causes it found are reshaped in the Design below.

---

## Grooming Status

- **Readiness:** maturing. The direction held under review; the mechanics under it were reshaped at 8:13 am CT
  (Decisions) and are not yet re-checked for readiness.
- **Depth and Class:** `high`; `Heavy` on both triggers, not `Novel` (the Owner, 2026-12-09, 7:24 am CT). Derivation: a
  real design must be authored before the build can start. Scale: the build crosses the review gate's local admission,
  attest, receipt, lane-progress and policy-evidence paths. The design composes existing pieces, and the agent's scripts
  from `storage-ref-backend`'s review are a working prototype of every stage, so nothing is invented.
- **Boundary fit:** `stays one WU` (the Owner, 8:13 am CT, at the revised estimate). One concern: the series a chunked
  pass runs. Chunk identity is created at the scope stage and consumed by every later stage, so a cut would build the
  series twice; delivery is paused, so a slice landing ahead would be a cut into two units. The forecast sits at the
  project's 10,000-line mark (Size); the spec's forecast is checked against it again.
- **Open:** nothing the Owner has not decided (Open).
- **Next:** the author's readiness check on this reshape, then a fresh review loop (cap 2) with pass 1's findings as
  context (`notes-chunk-scope-binding.md`); capture, then `create-spec`.

## Problem / Motivation

Chunked local review is on the main path. By the Owner's decisions of 2026-12-08, `local-review-default` is one unit
with chunked review, and `review-orchestration-right-sizing` is built and reviewed in four chunks. Local review becomes
the shipped default, so every large change a project reviews locally is a candidate for chunking.

ARC holds no chunk. Today the session assembles every chunked pass by hand around one prepared local review:
`code-review.md` § Chunk gate runs contract-closed chunks, a seam and a fresh aggregate "against the returned review
root", and only the aggregate is attested. `storage-ref-backend`'s review accumulated per-round scripts across dozens of
round directories, each round's set rewritten with its scope IDs hard-coded (`f5b2bdc9`). Most of it translated between
ARC's own outputs and inputs and carried no judgment. The judgment was small by comparison: the partition's boundaries,
which earlier findings each chunk must resolve, and triage.

Because ARC holds no chunk, what a chunked pass should guarantee rests on method text:

- that every chunk ran and every report reached the aggregate;
- that the contributor list `review-evaluator-isolation`'s attest reads is complete (its draft, In a chunked pass: "ARC
  has no record of a chunk");
- that the chunks' union covers the change set (`review-chunking.md`: `change-set − union(chunks) = empty`);
- that a replaced run took every report that read it along with it.

## Success signal

A chunked local review of a real change runs end to end through `arc review chunk` with no per-round script. The
partition is accepted after arc-framework's own guard (personal § Errand `f11f9f52`; a run before it lands records
closure as not machine-checked), every scope's instructions come from ARC, a contributor replaced mid-pass takes the
reports that read it with it, and attest records the contributor list, the coverage proof and each finding's chunk,
which the look's ask groups by. Attest refuses a chunked review with no complete series. The first user is expected to
be `review-orchestration-right-sizing`'s own four-chunk review.

## Entry Read (2026-12-09)

Traced at source unless marked.

### The seed against today's code

The seed (2026-07-23) named a scope-blind receipt as the real design: two chunk scopes over one head share `targetId`
and `requestId`, so per-chunk receipts could not be told apart. Its deliverable was a scope-aware binding at attest and
reduce. Today:

- **Per-chunk receipts are not the model.** Only the aggregate is attested (`code-review.md` § Local operation).
  `review-signal-convergence` (shipped) consumes one terminal producer per logical pass, "including the existing
  aggregate after manual chunk review", and left automated partition transport, per-chunk identity and union proof to
  this unit. `review-evaluator-isolation` attests only the aggregate and has it list every contributor's disclosure.
- **One receipt per operation.** Reduce reads one receipt per operation's `requestId` and refuses more than one
  (`reduceLocal`), and prepare refuses a second pending local admission for one review owner
  (`resolveStablePendingLocalReplay`).
- **No chunk in any identity.** `ReviewReceiptV2Schema` has no scope, chunk or partition field. The operation id's
  preimage (`LocalOperationIdentityPreimageSchema`) holds `scopeMode` (`whole-target` or `chunked`) and the coverage
  admission, and no partition. `LocalPrepareRequestSchema` has no chunk, seam or partition field.
- **Series completeness is asserted, not proved, and more than one reader asserts it.** `recordLocalReceiptConclusion`
  writes `chunkSeriesComplete: consumedPass`, and the policy evidence binding sets it for any chunked result
  (`correctedTerminalRequest`). The policy driver relies on it: a chunked terminal attempt "requires one complete
  aggregate producer", and a `partial` chunked attempt returns `chunk-pending / continue-chunks`
  (`review-policy-driver.ts`).
- **Only one storage arm keeps an outcome.** With the native store bound, the receipt is stored inside the review
  outcome; in a project without it, `publishLocalReviewReceipt` appends the receipt to the ledger and writes no outcome.
  The receipt is the record both arms keep.
- **Findings carry no chunk.** `ReviewFindingContentSchema` and the disposition item have no chunk or scope field, and a
  finding's locus is free text (`ReviewFindingLocusSchema`).
- **ARC advises and does not partition.** `arc review changeset resolve` measures the exact target and may advise
  chunking; it derives no chunk, partition or coverage union.
- **The printed instructions carry every earlier finding.** `projectLocalReviewGuidance` renders the baseline, and
  `localReviewerInstructions` appends every fixed-finding pointer, or for a correction pass its range
  (`predecessorHeadSha..headSha`) and every required finding, into the one `reviewerInstructions` string. The scripts
  imported the renderer privately to build per-scope instructions.
- **One root per operation, shared by its owners.** `createLocalReviewSourceDescriptor` places it at
  `<git-common-dir>/arc/review-gate/materializations/<operationId>`, and chunks, seam and aggregate share it. The
  in-flight record is per owner and operation (`nativeReviewInFlightRecordName`), and the root is released only when no
  other owner's review of that operation is pending (`canRelease`).

So the receipt problem the seed named does not arise: chunk results never become receipts. The binding that is missing
sits one level up, between the attested aggregate and the series that fed it.

### What the agent scripts today

The kept rounds of `storage-ref-backend`'s review ran stage scripts of these kinds, kept outside the repository:

| Stage     | Scripts                                                                                  | What they did                                                                                   |
| --------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Scope     | `inventory`, `build-partition`, `guard-partition`, `build-scopes`, `build-seams`         | Classify changed paths, assign each to one chunk, check import closure, derive seams            |
| Freeze    | `freeze-inputs`, `original-sources`, `runtime`, `prepare-runtime-config`                 | Hash every evaluator's inputs and bind them to the prepared review                              |
| Evaluator | `record-launch`, `queue-status`, `check-ready`, `retire-launch`, `build-followup*`       | Record launches, list ready scopes, hold seams until children are audited, retire a dead launch |
| Report    | `audit-reports`, `build-aggregate`, `verify-aggregate-delivery`, `normalize-aggregate`   | Check each report, build the aggregate's packet, turn the aggregate into the attest request     |
| Response  | `build-review`, `build-response`, `build-approval`                                       | Compose review, response and approval requests                                                  |

The partition was hand-written JSON: per chunk a title, its files, and the earlier findings it must resolve; per seam
its children and the cross-chunk edges it reviews. The guard traversed TypeScript imports. A report was checked for
complete coverage, every rubric dimension and exactly its assigned earlier findings, and an unresolved earlier finding
had to recur as a finding. The aggregate's packet was paged, with the child reports kept and every page required.

### From the neighbouring units

- **`review-orchestration-right-sizing`** treats a chunked pass as one launch that ends in one attest, groups a chunked
  change's ask by chunk, renders each finding by its stable identity (its D2.5, from inbound `86f00399`), and names
  this unit's driver as a prerequisite: "until then the series is driven as now". Its dispatch stops at the lane's
  steps and takes none of the stage verbs. Every result names its continuation (its D2.12).
- **`review-evaluator-isolation`** (at `create-spec`) gives each contributor a five-statement disclosure and a derived
  label, has attest refuse an author's run or an unaccepted separation failure, and in a chunked pass checks that the
  aggregate names a report of its own pass as assigned and that every report named as assigned has its writer's
  disclosure. A sibling report an evaluator found for itself counts, and a rerun takes with it whatever read the rerun
  contributor, found or handed. Replaced reports' findings go to the Owner as a standalone report once no review is in
  flight. Whether every chunk ran, every report was read and the list holds every contributor is this unit's (its Scope
  boundary; inbound `6e3cb941`, `84e06486`).
- **`review-evaluator-launch`** (planned) has ARC launch the evaluator and take its result, and lists how a chunked
  pass launches its chunk, seam and aggregate evaluators as open. Sandboxing is out of it. Its scope excludes the
  chunk-series driver.
- **`review-root-placement`** (planned) places the root; its draft leaves where a chunked pass keeps its reports and
  the cap on concurrent review checkouts to this unit.
- **`frontline-lane-removal`** removes the frontline lane, so the seed's non-goal about frontline chunking is moot.
- **`local-review-default`** makes hosted review an opt-in. A hosted read stays whole-pull-request.

## Decisions (2026-12-09)

All by the Owner at 7:24 am CT ("I agree with your leans here - see no reason to lean differently on any of it"), on the
re-ground's recommendations.

- **One series per prepared chunked review, and the aggregate alone is attested.** Per-chunk receipts with a
  multi-receipt reduction, the seed's deliverable, are withdrawn (Alternatives).
- **In-flight series state is machine-local, beside the prepared review.** The durable facts land in the stored outcome
  at attest (superseded at 8:13 am CT: they land in the receipt). Reports are kept by ARC and not in the review root.
- **The series is the only chunked path.** Attest refuses a chunked review that has no complete series; whole-target
  review remains open to any change. This replaces `7c67f7a7`'s "keep working manual chunk aggregation available".
- **Closure is checked by a guard the project declares.** ARC itself checks ownership, union coverage and seam
  assignment of the cross-chunk edges; a project that declares a guard command gets closure checked too, and one that
  declares none has its partition recorded as closure-unchecked.
- **What ARC vouches for is what it can witness** (What ARC can vouch for). The rest is a stated limit, closed by
  `review-evaluator-launch` (narrowed at 8:13 am CT to the relay, on the path it launches).
- **A chunk owns whole files.** A file is never split across chunks.
- **A head that moves mid-series is a stale target**, and the series is redone (stated as a limit).
- **The driver serves a work unit's review, a delivery member's included.** An Errand stays whole-target, as today.

By the Owner at 7:31 am CT ("yes, approved on all"), on the detail leans:

- **The guard is one optional setting, `review.chunk_guard`, naming a command** (Scope stage). Not a check in
  `arc-checks.yml`: those entries are keyed to the commit, push and merge deadlines, and the guard runs on demand with
  the partition as its input.
- **The verbs are one group, `arc review chunk`** (The verbs). Attest stays `arc review local attest`.
- **The outcome's new member is optional and changed in place** under the pre-release posture, as
  `review-evaluator-isolation` changes the receipt (superseded at 8:13 am CT: a receipt member instead, also an
  addition).
- **The series is machine-local operation state beside the prepared review,** removed when the review ends.
- **The report's shape is one typed schema,** printed by the report verb's `--schema` (Report stage).
- **One finding identity** is minted at the series-bound attest and used unchanged through the disposition set and the
  commit body (`5087cd57`). The ask's rendering of labels by look goes to `review-orchestration-right-sizing`, subject
  to that unit holding it (`104d9860`; Coordination). It holds it: its D2.5 (the Owner, 7:39 am CT).

By the Owner at 8:13 am CT ("agreed"), on the independent review's pass 1, whose 28 findings the author verified at
source (`notes-chunk-scope-binding.md`). The direction held; these settle the mechanics under it:

- **A read has its own identity** (pass 1, F1, F3, F6, F7, F13). Each read the driver issues has an id the report must
  name; a replacement or repartition retires the ids it discards. A replacement also takes every reader whose
  disclosure names the replaced report as found. A repartition keeps the accepted reports of chunks it does not change.
  Reports are kept as content-addressed copies and outlive the series. Disclosures reach attest as their evaluators
  wrote them.
- **The durable facts go in the receipt, an optional member beside `review-evaluator-isolation`'s disclosure** (F2,
  F8, F9), because the receipt is the record both storage arms keep. Every path that publishes a chunked receipt
  requires the series. The series is keyed by owner and operation and ends with that owner's review.
- **Coverage is over the range the prepared review reads** (F4, F14, F17, F19), which ARC computes and returns before
  any partition. Instructions are composed per scope from prepare's structured parts. The series works in either
  landing order with `review-orchestration-right-sizing`. A chunked request from an Errand is refused.
- **Seams form a tree, and the guard says what it covered** (F10, F12, F15). The rest of the boundary contract stays
  the session's judgment. arc-framework's own guard is an Errand (`f11f9f52`), and the guard's code running from the
  tree under review is a stated limit routed to `review-request-contracts` (`8f59c7c2`).
- **A finding's group is the scope that raised it** (F5, F11), and intake reconciles earlier-finding statuses and the
  aggregate's account of every child finding.
- **The aggregate reads an index, not every report inlined** (F16, F18, F22), each packet section names its writer, and
  the stated limit splits into the relay and the attention an evaluator paid.

### ADR dispositions

- **A new ADR, delivered by this unit,** records one decision: a chunked local review is a series ARC holds, and the
  aggregate's attest is bound to it. It covers one series per prepared chunked review with only the aggregate attested,
  per-chunk receipts withdrawn, the series as the only chunked path, the closure guard as a command the project
  declares, whole files as the unit of ownership, the finding identity and chunk label minted at attest, the split
  between machine-local series state and the durable facts in the receipt, how long reports are kept, and what ARC
  vouches for while the session relays reports. It meets criteria 1, 2, 4 and 5 and cites
  `review-evaluator-isolation`'s new ADR and ADR-029's division of review authority.
- **`none`** for the verb names, the report's `--schema` and the receipt member as an addition: tactical choices.
- **`none`** for a head that moves mid-series, the vehicles served, and concurrency: each leaves today's behaviour
  unchanged and adds no mechanism.
- **`none`** for the seam with `review-orchestration-right-sizing`: an interface agreement that unit's spec records.

## Design (direction)

### The series

A series belongs to one owner's prepared local review whose `scopeMode` is `chunked`. It is keyed as the in-flight
record is, by owner and operation (`nativeReviewInFlightRecordName`), and lives while that owner's review is pending.
It holds:

- **the inventory and the partition:** the range's paths with their treatment, chunk and seam identities, each chunk's
  files, annotations and assigned earlier findings, the seam tree, and each cross-chunk edge with its seam;
- **each issued read:** its id, its scope, and the digest of the inputs it was composed from;
- **launch marks;**
- **each submitted report** with its read id, disclosure, derived label and intake result, and the reports its writer
  was handed or names as found;
- **replaced reports,** until attest or cancel hands them on.

Prepare and its identity are unchanged. The series starts with the first `arc review chunk` call on a prepared chunked
review.

**Binding, in either landing order.** Before `review-orchestration-right-sizing` lands, the series binds to the
prepared review as prepare admitted it, and attest's existing check confirms that review's target before recording
(`confirmTarget`; for a delivery member, the member's own check in `confirmLocalReviewTarget`). Once it lands, the seam
agreed with its session (2026-12-09, 7:29 am CT) holds:

- **The launch binds; the series does not.** A series runs at the head and design parts that unit's launch bound (its
  D1.2) and binds neither again. The series-bound attest checks that the attest is at that head.
- **One launch, one attest.** For a `chunked` review, prepare's ready result names the driver's first step as its
  continuation, and the series-bound attest's result names that unit's next step, as any attest result does today. Its
  dispatch sees one launch and one attest and takes none of the stage verbs.
- **A cancel before a result discards the series.** That unit keeps the cancelled dispatch's ended record and leaves
  its approval good for one replacement on the same terms (its D2.8). The partition is not one of those terms:
  `conditional-retry-contract.ts` compares the admission's terms and actors and not the partition. A replacement with a
  different partition at the same coverage is the same ask, and a partition never changes coverage, since its union
  must equal the range.
- **A chunked fix read** is a series over whatever range that unit's rules give the read: the fix's range at an unmoved
  base, and the comparison's whole difference where base moved since the starting point (its D2.6, D1.3). Its counting
  rules are unchanged.

A chunked request from an Errand, which `localRequestScope` admits today, is refused at `partition` with the
continuation to cancel and prepare a whole-target review.

### Scope stage (`f5b2bdc9`)

- **Inventory.** The range the prepared review reads: the target's change set, or for a correction pass its correction
  range (`predecessorHeadSha..headSha`, as `localReviewerInstructions` prints it), and under
  `review-orchestration-right-sizing` the range its rules give the read. ARC computes it: a rename lists both paths, a
  deletion is owned like any path, and each path is classified with `classifyPathTreatment` in the work unit's context.
  Excluded paths are listed with their treatment. An empty inventory and an unavailable one are different results.
- **Before any partition,** `next` returns the inventory and the earlier findings to assign.
- **Ownership and union.** Every reviewable path belongs to exactly one chunk, and every chunk path is in the
  inventory. A gap or an overlap refuses the partition with the paths named.
- **Seams form a tree.** A seam's children are chunks or seams; the tree is rooted and acyclic, and every chunk is under
  the top seam. The session names the seams. The driver assigns each cross-chunk edge to the lowest seam whose
  descendants own both ends (`review-chunking.md`: local seams reconcile sibling chunks, a top-level seam the domain
  roots).
- **Closure.** When `review.chunk_guard` names a command, the driver runs it over the partition at the prepared target.
  The partition and the target go in as JSON on standard input; the cross-chunk edges, any leak and what the guard
  covered come out as JSON on standard output. An exit of zero with valid output is a result; anything else refuses the
  partition with the guard's own error text, and the same partition can be submitted again once the guard is repaired.
  A leak is a changed consumer whose changed declaration sits in another chunk and is not annotated, and it refuses the
  partition with the edge named. Edges the partition declares join the guard's. With no guard set, the series records
  that closure was not machine-checked.
- **The rest of the boundary contract stays the session's judgment.** Behaviour kept with its tests, prose references,
  and a closure the session records as irreducible (`review-chunking.md` § Boundary contract) go in the partition as
  structured entries, and the seam evaluators check them. The guard's coverage statement says which part it checked.
- **Earlier findings.** For a correction range or a successor pass, each earlier finding is assigned by the paths its
  locus names: to the chunk that owns them, to the lowest seam over the chunks that do when there are several, and to
  the top seam when none is owned. The session may reassign one. Each chunk's instructions carry its own findings only,
  and the aggregate carries all (`c134567b`). Fixed-finding pointers are printed as locations only, per
  `review-evaluator-isolation`.
- **Annotations are structured.** An annotation names a path, which the driver checks against the inventory, or a
  symbol, which it marks as the session's text, and its class, `external` or `pre-existing`, with no free text.
- **A repartition** keeps every accepted report whose chunk keeps the same files and assigned findings, and discards
  the rest and everything that read them, as a replacement does (`adversarial-review.md` § Bounded orchestration and
  reuse: completed coverage of unchanged material is preserved within the same target and pass).

### Evaluator stage (`84e06486`)

- **Instructions composed per scope from prepare's structured parts:** the guidance's instructions
  (`projectLocalReviewGuidance`), the correction scope with its required findings, and the fixed-finding pointers, each
  filtered to the scope; never by cutting up the printed text. With them go the rubric, the scope, its annotations, the
  disclosure instruction and the report's shape, including the summary section a seam reads. Each section names its
  writer: ARC, the session, or an evaluator with its run id, as `review-evaluator-isolation`'s table distinguishes them.
  Nothing imports the renderer privately.
- **Readiness.** A chunk is ready once the partition is accepted. A seam, and the aggregate, become ready only when
  every report they read has been accepted.
- **Issued reads.** `next` issues each ready scope as a read with its own id and its composed instructions. A report
  names its read. A replacement or repartition retires the reads it discards; a report for a retired read, or a second
  report for one already answered, is refused and kept as a replaced report.
- **Launch marks.** The session marks a read as launched. The queue then lists reads ready, launched with no report,
  and done. A mark exists so that a session resuming after a compaction does not launch duplicates of reads still
  running. The mark is the session's word; it binds nothing. A session that stops between starting an evaluator and
  marking it can start a second; the cost is one scope's run, and the later report is refused.
- **The session still launches.** It starts each evaluator in the review root with the composed text, as today, until
  `review-evaluator-launch` takes the launch over.

### Report stage (`84e06486`, `6e3cb941`)

- **Intake.** The session submits each report as its evaluator returned it, naming its read. The driver checks the
  report's shape, coverage claimed complete with nothing unreviewed, every rubric dimension treated, a status for each
  assigned earlier finding, with a "still present" status naming the finding that reports it, and the disclosure. It
  derives the contributor's label by `review-evaluator-isolation`'s rule.
- **The aggregate accounts for every child finding.** For each finding in the reports it read, it carries it as one of
  its own, merges it naming the findings it merges with, or refutes it with a reason. Each of its findings names the
  child report and finding it comes from, or none for a finding it raised itself. A child finding left unaccounted for,
  or a name that matches nothing in the series, sends the report back to the aggregate.
- **The report's shape** is one typed schema: `adversarial-review`'s report (findings, withstood, verdict) with
  `review-evaluator-isolation`'s two optional parts (the disclosure, and the summary section a seam reads), a coverage
  statement, a status for each earlier finding the scope was assigned, and for the aggregate its account of child
  findings. The report verb prints it with `--schema`.
- **What the result says next.** Accepted: the reads it makes ready. A missing answer: back to that evaluator. A chunk's
  or seam's author's run or separation failure: replace the contributor, which `review-evaluator-isolation`'s method
  text has the session do without asking. The aggregate's own goes on to attest, where that unit's stop and the
  Owner's acceptance on the aggregate's result apply.
- **Partial, failed and unavailable reports.** A partial report keeps its findings and names its gap; the continuation
  is to issue the scope again or split it by a repartition, which keeps the other chunks. A failed or unavailable read
  is issued again. Partial work never becomes a clean result. An aggregate that fails ends as a failed review does
  today: attest records it as `terminal-failure` (`attestLocalReviewFromWorkingState`).
- **Disclosures reach attest as their evaluators wrote them.** The driver never composes one from what it handed out.

### The aggregate's packet

An index, composed once every chunk and seam report is accepted: the partition and coverage facts, every accepted
report with its writer's run id and its kept file, each child's summary section as written, and every child finding
with its id and scope. The aggregate reads full reports from their kept files where its question requires it
(`adversarial-review.md` § Bounded orchestration and reuse: no parent re-reads every descendant report). An aggregate
that cannot finish returns a partial report with its gap. The session writes no summary.

### Reports are kept

Every report the driver takes is kept as a content-addressed copy under `adversarial-review.md`'s rule for kept
prompts and reports, which already covers chunk, seam and aggregate calls, so a finding's evidence reference resolves
after the series ends. Attest's and cancel's results name the replaced and refused reports, which
`review-evaluator-isolation`'s route then presents to the Owner as a standalone report once no review is in flight.

### Attest bound to the series

The aggregate's result reaches attest through the series. The driver normalizes it, so the session composes no attest
request. Attest then:

- refuses a chunked review with no series, or whose series is incomplete: a scope with no accepted report, or an
  aggregate not built from the current set;
- takes the contributor list from the series and each disclosure as written, which meets
  `review-evaluator-isolation`'s two chunked checks;
- records `chunkSeriesComplete` from the coverage proof, not from `consumedPass`;
- mints each finding's identity once, qualified by the look, and labels it with the group of the scope that raised it:
  its chunk or seam, or the aggregate's own group for a finding the aggregate raised or merged across groups. The label
  is a field on the stored finding and does not change once the disposition set is proposed.
  `review-orchestration-right-sizing` reads it as a chunked change's fix-area key, for the Owner's approval per chunk
  or fix area while the bound set stays whole (its entry `56906d2a`), and renders each finding by the identity (its
  D2.5); the identity closes the renaming its entry `76e6fd86` records;
- puts the durable facts in the receipt, as an optional member beside `review-evaluator-isolation`'s disclosure: the
  partition's digest, the coverage proof, and whether closure was checked by a guard and what it covered. The receipt
  is what both storage arms keep, and the result digest binds it.

Every path that publishes a chunked receipt requires the series: attest, and resume's publication of a result attest
already accepted (`publishLocalReviewReceipt`). Readers that take `chunkSeriesComplete` from a chunked receipt
(`correctedTerminalRequest`) are unchanged, and a chunked receipt from before this unit stays as it was recorded.

### The verbs

One group, `arc review chunk`, acting on the prepared review the session names. Each result names its continuation.

| Verb        | What it does                                                                                              |
| ----------- | --------------------------------------------------------------------------------------------------------- |
| `partition` | Takes a partition, or a new one, runs the checks and the guard, and accepts or refuses it                 |
| `next`      | Before a partition: the inventory and earlier findings. After: ready reads, launched ones and done ones   |
| `launch`    | Marks a read as launched                                                                                  |
| `report`    | Takes a read's report, checks it, and returns its result and what it makes ready                          |
| `replace`   | Discards a contributor and every report that read it, handed or found                                     |

The aggregate's read arrives from `next` once every chunk and seam report is accepted. Its report goes in through
`report` like any other, and the result's continuation is `arc review local attest`, which reads the series. Resume on a
live chunked review returns the driver's next step (`resumeLocalReviewFromWorkingState` answers `suspended / wait`
today).

### Where the series lives

Machine-local operation state under the Git common directory, where review operations live today, written through
`GitCommonStatePublisher` on both arms. The series is a new kind in a namespace of its own, keyed by owner and
operation, so no build from before this unit, and no sweep that reads the `operations` or `in-flight` namespaces, ever
reads it. It ends with its owner's review: at attest, at a cancel, or when the next prepare retires the review as a
stale target (`retireStalePendingAdmission`); the source sweep (`sweepLocalReviewSources`) removes any series whose
owner's review is no longer pending. The root's physical release does not end it: another owner of the same operation
can keep the root (`canRelease`), and a review whose root expired is renewed on the same target by the next prepare
(`replayReadyLocalAdmission`), so its accepted reports still stand. What must outlive a series is in the receipt and the
kept reports.

### Stored formats: additions only

Every stored format this unit changes is an addition, as the project's hold on stored shapes requires until
`frontline-lane-removal`'s version boundary is in `main` (the Owner, 2026-12-09, 7:48 am CT): the receipt's optional
series member, the stored finding's optional chunk label, and the series as a new kind. Nothing is narrowed or removed,
and no record an older build's sweep reads moves. An older checkout fails closed on a newer receipt or finding until it
merges base, as it does on `review-evaluator-isolation`'s receipt member.

### Replacing a run

Replacing a contributor discards its report and every report that read it, the seams above it and the aggregate among
them. The driver knows who read whom from the packets it composed and from each disclosure's found reads. A found read
it cannot match to a report of the series is treated as a read of the replaced report, and that reader is replaced too;
the cost is that reader's run. The partition, coverage and the other chunks stand. Replaced reports are kept and handed
on (Reports are kept).

### What ARC can vouch for

While the session still launches evaluators and relays their reports:

- **Witnessed by ARC:** what it computes from Git (ownership, union coverage, the range), what a declared guard
  returned, what it composed and issued and in what order, and what came back to it. "The contributor list is complete"
  and "every report reached the aggregate" hold for the series ARC holds.
- **Not witnessed:** what an evaluator was actually handed or read, whether it ran at all, and whether a report was
  altered before the session submitted it. No disclosure shows these.

**The relay limit.** Loss: a chunked result can count though an evaluator was handed something other than its read, a
report was altered, or a report was written by no evaluator. Frequency: not measured; it takes a session that departs
from the issued reads or edits a report. Route to closing: `review-evaluator-launch`, where ARC hands each evaluator
its read and takes its result from the process, on the path it launches; a session-launched path keeps the limit.

**The attention limit.** Loss: an evaluator handed its read may not read all of it, and a finding a full read would
have made is missed. Frequency: not measured. No disclosure shows it, delivery by ARC does not close it, and no unit
plans to.

### Concurrency (`bbb12236`)

A chunked pass uses its operation's one root; the driver creates no checkout per chunk. How many evaluators run at once
is the session's or its harness's choice, and the queue shows what is ready and running. No cap is added. The four
checkouts in the original capture were per-chunk checkouts made by hand for one chunked pass, which this removes. The
driver assumes one root per prepared review. `review-root-placement`'s scope leaves the cap to this unit, so a placement
there with a root per evaluator would bring the count back with no unit holding its cap: that case returns to the Owner
as a scope call at that unit's planning, which is where the placement is chosen. Its inbound entry `79145738` says so.

### Limits

- **A head that moves mid-series.** Attest refuses before recording (`confirmTarget`), the next prepare retires the
  review as a stale target, and the whole series is redone. Cost: one complete chunked pass; `storage-ref-backend`'s
  fourth ran 61 fresh contexts (`c134567b`). Frequency: not measured, and expected to be low, since the session does not
  commit under a pending review, and once `review-orchestration-right-sizing` lands a base move during a read no longer
  voids it. Route to closing: reusing accepted reports across a moved head is captured as personal § Work Unit
  `9ce486c9`, and each redo is countable from the store: `retireStalePendingAdmission` records a `stale-target` ended
  outcome for the chunked review it retires. `project-manager.ARC` reads that count at each drain and brings the capture
  to the Owner when it is more than occasional.
- **A repartition** discards the changed chunks' reports and everything that read them. Cost: those runs. Frequency:
  only when the session submits a different partition.
- **A guard the change under review edits,** its declaration or the code it runs, governs its own review: the command
  runs in the review root, the tree under review. Loss: a change can weaken its own closure check. Frequency: only a
  change that touches the guard's declaration or files; the edit shows in the diff, and a chunk of the same review reads
  it. Route to closing: `review-request-contracts`' inbound `8b383867` (the declaration) and `8f59c7c2` (the code it
  runs), beside `cf6a71da`. The guard runs with the session's own access, as a project's declared checks do; the project
  chooses that by declaring it.
- **No guard in arc-framework yet.** A chunked run before personal § Errand `f11f9f52` lands records closure as not
  machine-checked. Loss: a closure leak the guard would have refused reaches the seam evaluators' judgment instead.
  Frequency: every chunked run until then.

## Size (estimate)

About 9,000 to 10,500 changed lines: the series state and its verbs, the inventory, the partition checks, the seam tree
and the guard contract, composition per scope from prepare's structured parts, issued reads, intake with the
earlier-finding and child-finding reconciliation, the aggregate's index, kept reports, replacement and repartition, the
series-bound attest with the receipt member and the finding labels, resume's step, schemas, the CLI surface with each
result's continuation, and the two-copy method text (`review-chunking.md`, `code-review.md` § Chunk gate,
`code-review-standard.md` § Chunked local-carrier mode, `adversarial-review.md` § Bounded chunk-series carrier mode
and § Bounded orchestration and reuse). Tests are about half, including an end-to-end chunked pass with a replacement
and a repartition. The estimate is taken again from the spec.

## Alternatives

- **Per-chunk receipts with multi-receipt reduction** (the seed). Each chunk prepared and attested on its own, and
  reduction combining them. Withdrawn: it gives chunk results the standing every neighbouring design denies them, needs
  a second reduction path and per-chunk admission, and buys nothing the series does not.
- **Keep the manual path beside the driver.** Withdrawn: the contributor list would be complete only on the driver's
  path, and attest could not tell the two apart.
- **Ship the scripts as a library.** Withdrawn: the scripts would be a second, untested copy of contracts ARC owns
  (`f5b2bdc9`), and the guarantees would still rest on method text.
- **Closure left to the agent, or checked only from edges the agent declares.** Not taken (Decisions): it narrows the
  closure-leak check `review-chunking` carved here.
- **Series state as a stored record from the start.** Not taken: review operations are machine-local today, and only the
  durable facts need to outlive the pending review.
- **The durable facts on the stored outcome.** Withdrawn at 8:13 am CT: a project without the native store writes no
  outcome, so the facts would exist on one storage arm only.
- **A report bound by its scope name.** Withdrawn: a late report from a replaced run and its replacement's report share
  the scope, and a reverted partition can reproduce the same instructions.
- **Any partition change discards the whole series.** Withdrawn: `adversarial-review.md` preserves completed coverage of
  unchanged material within the same target and pass.
- **Every report inlined in the aggregate's packet.** Withdrawn: `storage-ref-backend`'s pass had 58 child reports, and
  the method bounds a parent's attention to the conclusions and pointers it needs.
- **arc-framework's guard built in this unit.** Not taken: the guard is project-side, and an Errand (`f11f9f52`) builds
  it once the spec settles its contract.
- **Hunks as the unit of ownership.** Not taken: `storage-ref-backend`'s partitions owned whole files, the
  review-projection strategy requires it, and a hunk split needs hunk-level change sets in every check.

## Open

Nothing the Owner has not decided. What remains is the spec's: field names, record and schema shapes, the guard's JSON
shapes, the aggregate's index format, and the exact text of each result's continuation.

## Scope boundary (Won't Do)

Each item names where it lands, or the decision that put it out.

- **Launching an evaluator, and handing it its read:** `review-evaluator-launch`, which holds both in scope. Until it
  lands, the relay limit holds; on a path it does not launch, it stays.
- **Whether an evaluator read what it was handed:** no unit; the attention limit states its loss.
- **Where the review root sits:** `review-root-placement`, which holds it. Until then a determined search from the root
  can reach ARC's machine-local state, and a report found that way shows in the finder's disclosure.
- **The disclosure, its label and attest's refusals:** `review-evaluator-isolation`. This unit composes them.
- **The ask, its dispositions and the lane's records:** `review-orchestration-right-sizing`. This unit supplies each
  finding's identity and chunk.
- **arc-framework's own guard:** personal § Errand `f11f9f52`, routed by `project-manager.ARC`; it opens once this
  unit's spec is approved and lands before the first chunked run.
- **Hosted review in chunks, and a chunk as a merge unit:** decided out here. A hosted read stays whole, and a delivery
  member, not a chunk, is the merge unit: the `chunked-delivery` cohort's record has delivery consume chunk identity
  "without making every chunk a merge boundary". Nothing is lost, since a hosted read is whole today. A chunked hosted
  read would be a new scope call for the Owner.
- **Reusing chunk reports across a moved head:** captured as personal § Work Unit `9ce486c9`, with its measurer
  (Limits).
- **Binding the guard's declaration and code to the base branch:** `review-request-contracts`, as its inbound entries
  `8b383867` and `8f59c7c2` beside `cf6a71da`. Until they land, a change can weaken its own closure check (Limits).

## Coordination

- **`review-evaluator-isolation`** builds first; this unit builds after its isolation slice, on its disclosure and
  label. Its two chunked checks are met by construction once attest is bound to the series, and this unit's receipt
  member sits beside its disclosure member.
- **`review-orchestration-right-sizing`:** the seam is agreed with its session (The series), and this unit works in
  either landing order. `104d9860`'s rendering half is its D2.5 (inbound `86f00399`).
- **`review-evaluator-launch`:** the series is what it launches from. Whichever is designed second reads the other.
- **`review-root-placement`:** the series keeps reports outside the root and assumes one root per prepared review. A
  placement with a root per evaluator returns the cap to the Owner as a scope call (Concurrency; its inbound entry
  `79145738`).
- **`review-request-contracts`:** its inbound entries `8b383867` and `8f59c7c2` add `review.chunk_guard` and the code
  it runs to the review-governing inputs its `cf6a71da` reads from the base branch.
- **`frontline-lane-removal`:** none in order. Every stored format change here is an addition (Stored formats), so
  none waits on that unit's version boundary. Its inventory listed an outcome member; the addition is now a receipt
  member.
- **Personal § Errand `f11f9f52`** builds arc-framework's guard against the contract this unit's spec settles.
- **`guidance.ARC`** owns the rule files until `naming-conventions` activates. This unit changes method text only:
  `review-chunking.md`, `code-review.md`, `code-review-standard.md` and `adversarial-review.md`.

## Inbound

Disposed at the Owner's pass (2026-12-09, 7:36 am CT: "yes to all, agreed").

| Entry      | Outcome                                       | Where                                                  |
| ---------- | --------------------------------------------- | ------------------------------------------------------ |
| `f5b2bdc9` | `fold`                                        | Scope stage                                            |
| `84e06486` | `fold`                                        | Evaluator stage; Report stage; The verbs               |
| `6e3cb941` | `fold`                                        | Report stage; Attest bound to the series; Replacing    |
| `7c67f7a7` | `fold`                                        | Attest bound to the series                             |
| `5087cd57` | `fold`                                        | Attest bound to the series                             |
| `104d9860` | split: `fold`; RORS as `86f00399`, admitted   | Attest bound to the series; RORS D2.5                  |
| `c134567b` | `fold`                                        | Scope stage, Earlier findings                          |
| `bbb12236` | `fold`, re-pointed                            | Concurrency                                            |

- `7c67f7a7`: one logical pass and one terminal producer are unchanged. Its "keep working manual chunk aggregation
  available" is replaced by the Decision that the series is the only chunked path; whole-target review stays.
- `104d9860`: a reference to an earlier look is qualified by that look because the identity minted here is. The
  rendering half, the disposition report's positional `F` labels (`reportEntries`) and how the ask refers to an earlier
  look, went to `review-orchestration-right-sizing`'s inbound list as `86f00399` (its session agreed the route at 7:29
  am CT). That unit's owner's pass admitted it (the Owner, 7:39 am CT) and folded it into its D2.5.
- `bbb12236`: re-pointed from the retired `review-checkout-lifecycle` to `review-root-placement`'s placement choice.
  With one root per pass the cap it asked for has nothing to bound. A root per evaluator would return it to the Owner
  as a scope call at that unit's planning, as its inbound entry `79145738` says.

Routed out at the same pass: `8b383867` into `review-request-contracts`' inbound list (the guard's declaration as a
review-governing input, beside `cf6a71da`) and `79145738` into `review-root-placement`'s. Routed out after the
independent review's pass 1 (the Owner, 8:13 am CT): `8f59c7c2` into `review-request-contracts`' inbound list (the code
the guard runs).

---
