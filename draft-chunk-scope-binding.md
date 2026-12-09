# Draft: chunk-scope-binding — the chunk-series driver

- **Origin:** [internal] — re-homed 2026-07-23 from a `review-surface-binding` capture as `review-chunking`'s
  follow-on: that unit shipped the chunk doctrine with agent-applied orchestration and carved the automated path here.
  Re-grounded 2026-12-09 against the store, the shipped review protocol and the `review-right-sizing` cohort's designs.
- **Purpose:** Run a chunked local review through ARC instead of per-round scripts. ARC holds the partition, renders
  each chunk's and seam's instructions, takes each contributor's report and disclosure back, holds the seam and the
  aggregate until what they read has been checked, and binds the aggregate's attest to the series, so the contributor
  list is complete by construction, coverage of the change set is proved and not asserted, and each finding carries its
  chunk. A run is replaced without losing the partition or coverage.
- **State:** Draft — formalization-ready by the author's check (2026-12-09); the independent review is next.

---

## Grooming Status

- **Readiness:** formalization-ready by the author's check: every design decision is settled (Decisions), the
  success signal is stated, each decision has its ADR disposition, and the inbound list is empty (Inbound).
- **Depth and Class:** `high`; `Heavy` on both triggers, not `Novel` (the Owner, 2026-12-09, 7:24 am CT). Derivation: a
  real design must be authored before the build can start. Scale: the build crosses the review gate's local admission,
  attest, outcome, lane-progress and policy-evidence paths. The design composes existing pieces, and the agent's
  scripts from `storage-ref-backend`'s review are a working prototype of every stage, so nothing is invented.
- **Boundary fit:** `stays one WU`, provisionally (same answer). One concern: the series a chunked pass runs. Chunk
  identity is created at the scope stage and consumed by every later stage, so there is no clean seam to land a slice
  ahead of the rest; delivery is paused, so a slice landing ahead would be a cut into two units. The size forecast is
  close to the project's 10,000-line mark (Size), so the decision returns to the Owner if the spec's forecast crosses
  it.
- **Open:** nothing the Owner has not decided (Open).
- **Next:** the independent review (accepted by the Owner, 7:36 am CT); capture, then `create-spec`.

## Problem / Motivation

Chunked local review is on the main path. By the Owner's decisions of 2026-12-08, `local-review-default` (at least
13,400 deleted lines) is one unit with chunked review, and `review-orchestration-right-sizing` is built and reviewed in
four chunks. Local review becomes the shipped default, so every large change a project reviews locally is chunked.

ARC holds no chunk. Today the session assembles every chunked pass by hand around one prepared local review:
`code-review.md` § Chunk gate runs contract-closed chunks, a seam and a fresh aggregate "against the returned review
root", and only the aggregate is attested. `storage-ref-backend`'s review accumulated 323 per-round scripts, about
40,000 lines across 47 round directories, each round's set rewritten with its scope IDs hard-coded (`f5b2bdc9`). Most
of it translated between ARC's own outputs and inputs and carried no judgment. The judgment was small by comparison:
the partition's boundaries, which earlier findings each chunk must resolve, and triage.

Because ARC holds no chunk, what a chunked pass should guarantee rests on method text:

- that every chunk ran and every report reached the aggregate;
- that the contributor list `review-evaluator-isolation`'s attest reads is complete (its draft, In a chunked pass: "ARC
  has no record of a chunk");
- that the chunks' union covers the change set (`review-chunking.md`: `change-set − union(chunks) = empty`);
- that a replaced run took every report that read it along with it.

## Success signal

A chunked local review of a real change runs end to end through `arc review chunk` with no per-round script. The
partition is accepted after the guard, every scope's instructions come from ARC, a contributor replaced mid-pass takes
the reports that read it with it, and attest records the contributor list, the coverage proof and each finding's chunk,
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
- **One receipt per operation.** `reduceReviewCommand` filters receipts by the operation's `requestId` and refuses more
  than one. Prepare holds at most one pending local admission per review owner (`resolveStablePendingLocalReplay`:
  "multiple pending local admissions claim the same review owner").
- **No chunk in any identity.** `ReviewReceiptV2Schema` has no source digest, scope, chunk or partition field. The
  operation id's preimage (`LocalOperationIdentityPreimageSchema`) holds `scopeMode` (`whole-target` or `chunked`) and
  the coverage admission, and no partition. `LocalPrepareRequestSchema` has no chunk, seam or partition field.
- **Series completeness is asserted, not proved.** `recordLocalReceiptConclusion` writes `chunkSeriesComplete:
  consumedPass`, so any complete attested aggregate counts as a complete series. The policy driver relies on that flag:
  a chunked terminal attempt "requires one complete aggregate producer", and a `partial` chunked attempt returns
  `chunk-pending / continue-chunks` (`review-policy-driver.ts`).
- **Findings carry no chunk.** `ReviewFindingContentSchema` and the disposition item have no chunk or scope field, and
  the disposition report labels findings `F1`…`Fn` by position in decision order (`reportEntries`).
- **ARC advises and does not partition.** `arc review changeset resolve` measures the exact target and returns
  `consider-chunks / select-review-scope` above the thresholds; it derives no chunk, partition or coverage union.
- **The instructions are ARC's in one text.** `projectLocalReviewGuidance` calls
  `renderStandardReviewReviewerInstructions` for the one `reviewerInstructions` string in `LocalReviewerPayloadSchema`.
  The scripts imported that renderer privately to build per-scope instructions.
- **One root per operation.** `createLocalReviewSourceDescriptor` places it at
  `<git-common-dir>/arc/review-gate/materializations/<operationId>`, and chunks, seam and aggregate share it.

So the receipt problem the seed named does not arise: chunk results never become receipts. The binding that is missing
sits one level up, between the attested aggregate and the series that fed it.

### What the agent scripts today

The last round of `storage-ref-backend`'s review ran 23 stage scripts, about 830 lines, kept outside the repository:

| Stage     | Scripts                                                                                  | What they did                                                                                   |
| --------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Scope     | `inventory`, `build-partition`, `guard-partition`, `build-scopes`, `build-seams`         | Classify changed paths, assign each to one chunk, check import closure, derive seams            |
| Freeze    | `freeze-inputs`, `original-sources`, `runtime`, `prepare-runtime-config`                 | Hash every evaluator's inputs and bind them to the prepared review                              |
| Evaluator | `record-launch`, `queue-status`, `check-ready`, `retire-launch`, `build-followup*`       | Record launches, list ready scopes, hold seams until children are audited, retire a dead launch |
| Report    | `audit-reports`, `build-aggregate`, `verify-aggregate-delivery`, `normalize-aggregate`   | Check each report, build the aggregate's packet, turn the aggregate into the attest request     |
| Response  | `build-review`, `build-response`, `build-approval`                                       | Compose review, response and approval requests                                                  |

The partition was hand-written JSON: per chunk a title, its files, and the earlier findings it must resolve; per seam
its children and the cross-chunk edges it reviews. The guard traversed TypeScript imports. A report was checked for
complete coverage, every rubric dimension and exactly its assigned earlier findings. The aggregate's findings were
numbered `<round>/AGG-nn` by position.

### From the neighbouring units

- **`review-orchestration-right-sizing`** treats a chunked pass as one launch that ends in one attest, groups a chunked
  change's ask by chunk, and names this unit's driver as the prerequisite: "until then the series is driven as now". Its
  dispatch stops at the lane's steps and takes none of the stage verbs. Every result names its continuation (its spec,
  D2.12).
- **`review-evaluator-isolation`** (at `create-spec`) gives each contributor a five-statement disclosure and a derived
  label, has attest refuse an author's run or an unaccepted separation failure, and in a chunked pass checks only that
  every report named as assigned from the pass has its writer's disclosure. Whether every chunk ran, every report was
  read and the list holds every contributor is this unit's (its Scope boundary; inbound `6e3cb941`, `84e06486`).
- **`review-evaluator-launch`** (planned) has ARC launch the evaluator and take its result, and lists how a chunked
  pass launches its chunk, seam and aggregate evaluators as open. Its scope excludes the chunk-series driver.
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
  at attest. Reports are kept by ARC and not in the review root.
- **The series is the only chunked path.** Attest refuses a chunked review that has no complete series; whole-target
  review remains open to any change. This replaces `7c67f7a7`'s "keep working manual chunk aggregation available".
- **Closure is checked by a guard the project declares.** ARC itself checks ownership, union coverage and seam
  assignment of the cross-chunk edges; a project that declares a guard command gets closure checked too, and one that
  declares none has its partition recorded as closure-unchecked.
- **What ARC vouches for is what it can witness** (What ARC can vouch for). The rest is a stated limit, closed by
  `review-evaluator-launch`.
- **A chunk owns whole files.** A file is never split across chunks.
- **A head that moves mid-series is a stale target**, and the series is redone (stated as a limit).
- **The driver serves a work unit's review, a delivery member's included.** An Errand stays whole-target, as today.

By the Owner at 7:31 am CT ("yes, approved on all"), on the detail leans:

- **The guard is one optional setting, `review.chunk_guard`, naming a command** (Scope stage). Not a check in
  `arc-checks.yml`: those entries are keyed to the commit, push and merge deadlines, and the guard runs on demand with
  the partition as its input.
- **The verbs are one group, `arc review chunk`** (The verbs). Attest stays `arc review local attest`.
- **The outcome's new member is optional and changed in place** under the pre-release posture, as
  `review-evaluator-isolation` changes the receipt. It does not wait on `frontline-lane-removal`'s version boundary.
- **The series is machine-local operation state beside the prepared review,** removed when the review ends.
- **The report's shape is one typed schema,** printed by the report verb's `--schema` (Report stage).
- **One finding identity** is minted at the series-bound attest and used unchanged through the disposition set and the
  commit body (`5087cd57`). The ask's rendering of labels by look goes to `review-orchestration-right-sizing`, subject
  to that unit holding it (`104d9860`; Coordination).

### ADR dispositions

- **A new ADR, delivered by this unit,** records one decision: a chunked local review is a series ARC holds, and the
  aggregate's attest is bound to it. It covers one series per prepared chunked review with only the aggregate attested,
  per-chunk receipts withdrawn, the series as the only chunked path, the closure guard as a command the project
  declares, whole files as the unit of ownership, the finding identity and chunk label minted at attest, and what ARC
  vouches for while the session relays reports. It meets criteria 1, 2, 4 and 5 and cites `review-evaluator-isolation`'s
  new ADR and ADR-029's division of review authority.
- **`none`** for where the series lives: it follows where review operations already live, under the Git common
  directory, and meets none of the five criteria.
- **`none`** for the verb names, the report's `--schema`, and the outcome member changed in place: tactical, a
  convention every review verb follows, and a temporary choice under the pre-release posture.
- **`none`** for a head that moves mid-series, the vehicles served, and concurrency: each leaves today's behaviour
  unchanged and adds no mechanism.
- **`none`** for the seam with `review-orchestration-right-sizing`: an interface agreement that unit's spec records.

## Design (direction)

### The series

A series belongs to one prepared local review whose `scopeMode` is `chunked`, and lives as long as that review is
pending. It holds:

- **the partition:** chunk and seam identities, each chunk's files, its external and pre-existing annotations and its
  assigned earlier findings, each seam's children and the cross-chunk edges assigned to it;
- **each scope's rendered instructions** and their digest;
- **launch marks**;
- **each submitted report** with its disclosure, its derived label and the result of its check;
- **replaced reports**, kept until the series ends.

The partition is submitted once, after prepare and before any scope is rendered. A different partition discards the
series and its reports. Prepare and its identity are unchanged.

Agreed with `review-orchestration-right-sizing`'s session (2026-12-09, 7:29 am CT):

- **The launch binds; the series does not.** A series runs at the head and design parts that unit's launch bound (its
  D1.2) and binds neither again. The series-bound attest checks that the attest is at that head.
- **One launch, one attest.** For a `chunked` review, prepare's ready result names the driver's first step as its
  continuation, and the series-bound attest's result names that unit's next step, as any attest result does today. Its
  dispatch sees one launch and one attest and takes none of the stage verbs.
- **A cancel before a result discards the series.** That unit keeps the cancelled dispatch's ended record and leaves
  its approval good for one replacement on the same terms (its D2.8). The partition is not one of those terms:
  `conditional-retry-contract.ts` compares the source, vehicle, `scopeMode`, requested coverage, correction scope and
  rubric. A replacement with a different partition at the same coverage is the same ask, and a partition never changes
  coverage, since its union must equal the change set.
- **A chunked fix read** is a series over whatever range that unit's rules give the read: the fix's range at an unmoved
  base, and the comparison's whole difference where base moved since the starting point (its D2.6, D1.3). Its counting
  rules are unchanged.

### Scope stage (`f5b2bdc9`)

- **Inventory.** The driver lists the change set's paths at the prepared target and classifies them with
  `classifyPathTreatment`; only `reviewable` paths need an owner.
- **Ownership and union.** Every reviewable path belongs to exactly one chunk, and every chunk path is in the change
  set. A gap or an overlap refuses the partition with the paths named.
- **Closure.** When `review.chunk_guard` names a command, the driver runs it over the partition at the prepared
  target. The partition and the target go in as JSON on standard input; the cross-chunk edges and any leak come out as
  JSON on standard output. A leak is a changed consumer whose changed declaration sits in another chunk and is not
  annotated, and it refuses the partition with the edge named. A guard that fails without valid output refuses the
  partition with the guard's own error text, and the same partition can be submitted again once the guard is repaired.
  With no guard set, the series records that closure was not machine-checked. Every cross-chunk edge, from the guard or
  declared in the partition, must be assigned to a seam whose children own both ends.
- **Earlier findings.** For a correction range or a successor pass, each earlier finding is assigned to the chunk whose
  files contain its locus, and to the seam when no chunk does (`review-chunking.md` § Completeness and the seam). The
  session may reassign one. Each chunk's instructions then carry its own findings only, and the aggregate carries all
  (`c134567b`). Fixed-finding pointers are printed as locations only, per `review-evaluator-isolation`.
- **Annotations are structured.** An annotation names a path or symbol and its class, `external` or `pre-existing`,
  with no free text, so it cannot carry the author's reasoning into an evaluator's packet.

### Evaluator stage (`84e06486`)

- **Rendered instructions per scope.** The driver renders each chunk's and seam's instructions from ARC's printed text,
  the rubric, the scope, its annotations, its earlier findings, the disclosure instruction and the report's shape,
  including the summary section a seam reads. Nothing imports the renderer privately.
- **Readiness.** A chunk is ready once the partition is accepted. A seam, and the aggregate, become ready only when
  every report they read has been accepted; the driver will not render their instructions before that.
- **Launch marks.** The session marks a scope as launched. The queue then lists scopes ready, launched with no report,
  and done. A mark exists so that a session resuming after a compaction does not launch duplicates of scopes still
  running. The mark is the session's word; it binds nothing.
- **The session still launches.** It starts each evaluator in the review root with the rendered text, as today, until
  `review-evaluator-launch` takes the launch over.

### Report stage (`84e06486`, `6e3cb941`)

- **Intake.** The session submits each report as its evaluator returned it. The driver checks it: the report's shape,
  coverage claimed complete with nothing unreviewed, every rubric dimension treated, each assigned earlier finding given
  a status, and the disclosure present. It derives the contributor's label by `review-evaluator-isolation`'s rule.
- **The report's shape** is one typed schema: `adversarial-review`'s report (findings, withstood, verdict) with
  `review-evaluator-isolation`'s two optional parts (the disclosure, and the summary section a seam reads), a coverage
  statement, and a status for each earlier finding the scope was assigned. The report verb prints it with `--schema`,
  as every review verb prints its request today.
- **What the result says next.** Accepted: the scopes it makes ready. A missing answer: back to that evaluator. An
  author's run or a separation failure: replace the contributor, which `review-evaluator-isolation`'s method text has
  the session do without asking.
- **The aggregate's packet.** Rendered once every chunk and seam report is accepted: the partition and coverage facts,
  and every report as submitted. The session writes no summary.

### Attest bound to the series

The aggregate's result reaches attest through the series. The driver normalizes it, so the session composes no attest
request. Attest then:

- refuses a chunked review whose series is incomplete: a scope with no accepted report, or an aggregate not built from
  the current set;
- takes the contributor list from the series, complete by construction, which meets `review-evaluator-isolation`'s two
  chunked checks;
- records `chunkSeriesComplete` from that proof, not from `consumedPass`;
- mints each finding's identity once, qualified by the look, and labels it with the chunk whose files hold its locus,
  or with its seam's group. The label is a field on the stored finding and does not change once the disposition set is
  proposed. `review-orchestration-right-sizing` reads it as a chunked change's fix-area key, for the Owner's approval
  per chunk or fix area while the bound set stays whole (its entry `56906d2a`), and the identity closes the
  renaming its entry `76e6fd86` records;
- puts the durable facts in the stored outcome: the partition's digest, the contributor list with each disclosure, the
  coverage proof and whether closure was checked by a guard.

### The verbs

One group, `arc review chunk`, acting on the prepared review the session names. Each result names its continuation.

| Verb        | What it does                                                                                        |
| ----------- | --------------------------------------------------------------------------------------------------- |
| `partition` | Takes the partition, runs the checks and the guard, and accepts or refuses it                       |
| `next`      | Lists ready scopes with their rendered instructions, launched scopes with no report, and done ones  |
| `launch`    | Marks a scope as launched                                                                           |
| `report`    | Takes a scope's report, checks it, and returns its result and what it makes ready                   |
| `replace`   | Discards a contributor and every report that read it                                                |

The aggregate's instructions arrive from `next` once every chunk and seam report is accepted. Its report goes in through
`report` like any other, and the result's continuation is `arc review local attest`, which reads the series.

### Where the series lives

Machine-local operation state, beside the prepared review's own state under the Git common directory, where review
operations live today: both arms write there through `GitCommonStatePublisher`, the repository-backed records in the
`operations` namespace (`operation-state-store.ts`) and the native store's working state in `in-flight`
(`in-flight-state-store.ts`). The state-storage register keeps them machine-local and stores only the durable review
facts. The series is a new kind in a namespace of its own, so no build from before this unit, and no sweep that reads
the `operations` or `in-flight` namespaces, ever reads it. A series is removed when its review ends: at attest's
release (`releaseWithinLock`), at a cancel, and when the source sweep removes the review (`sweepLocalReviewSources`).
What must outlive it goes into the stored outcome at attest.

### Stored formats: additions only

Every stored format this unit changes is an addition, as the project's hold on stored shapes requires until
`frontline-lane-removal`'s version boundary is in `main` (the Owner, 2026-12-09, 7:48 am CT): the outcome's optional
member, the stored finding's optional chunk label, and the series as a new kind. Nothing is narrowed or removed, and no
record an older build's sweep reads moves. An older checkout fails closed on a newer outcome or finding until it merges
base, as it does on `review-evaluator-isolation`'s receipt member.

### Replacing a run

Replacing a contributor discards its report and every report that read it, the seams above it and the aggregate among
them. The driver knows who read whom because it rendered every packet. The partition, coverage and the other chunks
stand. The replaced reports stay in the series until it ends, so their findings can be presented to the Owner
(`review-evaluator-isolation`'s route for a run that was not recorded). Today no record keeps a replaced child's
findings, and a report left in the root is removed when attest releases it (`releaseWithinLock` runs `git clean`).

### What ARC can vouch for

While the session still launches evaluators and relays their reports:

- **Witnessed by ARC:** what it computes from Git (ownership, union coverage, the change set), what a declared guard
  returned, what it rendered and in what order, and what came back to it. "The contributor list is complete" and "every
  report reached the aggregate" hold for the series ARC holds.
- **Not witnessed:** what an evaluator was actually handed or read, whether it ran at all, and whether a report was
  altered before the session submitted it. No disclosure shows these.

**The stated limit.** Loss: a chunked result can count though an evaluator was handed something other than its
packet, a report was altered, or a report was written by no evaluator. Frequency: not measured; it takes a session that
departs from the rendered packets or edits a report. Route to closing: `review-evaluator-launch`, where ARC hands each
evaluator its packet and takes its result from the process.

### Concurrency (`bbb12236`)

A chunked pass uses its operation's one root; the driver creates no checkout per chunk. How many evaluators run at once
is the session's or its harness's choice, and the queue shows what is ready and running. No cap is added. The four
checkouts in the original capture were per-chunk checkouts made by hand for one chunked pass, which this removes. The
driver assumes one root per prepared review. `review-root-placement`'s scope leaves the cap to this unit, so a placement
there with a root per evaluator would bring the count back with no unit holding its cap: that case returns to the Owner
as a scope call at that unit's planning, which is where the placement is chosen. An entry in its inbound list says so.

### Limits

- **A head that moves mid-series.** The prepared review's target is stale and the whole series is redone. Cost: one
  complete chunked pass; `storage-ref-backend`'s fourth ran 61 fresh contexts (`c134567b`). Frequency: not measured,
  and expected to be low, since the session does not commit under a pending review, and once
  `review-orchestration-right-sizing` lands a base move during a read no longer voids it. Route to closing: reusing
  accepted reports across a moved head is captured as personal § Work Unit `9ce486c9`, and each redo is countable from
  the store: `retireStalePendingAdmission` records a `stale-target` ended outcome for the chunked review it retires.
  `project-manager.ARC` reads that count at each drain and brings the capture to the Owner when it is more than
  occasional.
- **A partition changed mid-series** discards the series' reports. Cost: whatever had run. Frequency: only when the
  session itself submits a different partition.
- **A guard the change under review edits** governs its own review until review-governing inputs are read from the base
  branch (`review-request-contracts`' inbound `cf6a71da`). Loss: a change can weaken its own closure check. Frequency:
  only a change that edits the guard's declaration, which shows in the diff under review.

## Size (estimate)

About 7,000 to 9,000 changed lines: the series state and its verbs, the partition checks and the guard contract,
rendering per scope, intake and readiness, replacement, the series-bound attest with the outcome member and the
finding labels, schemas, the CLI surface with each result's continuation, and the two-copy method text
(`review-chunking.md`, `code-review.md` § Chunk gate, `code-review-standard.md` § Chunked local-carrier mode,
`adversarial-review.md` § Bounded chunk-series carrier mode and § Bounded orchestration and reuse). Tests are about
half, including an end-to-end chunked pass with a replacement. The estimate is taken again from the spec.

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
- **Hunks as the unit of ownership.** Not taken: `storage-ref-backend`'s partitions owned whole files, the
  review-projection strategy requires it, and a hunk split needs hunk-level change sets in every check.

## Open

Nothing the Owner has not decided. What remains is the spec's: field names, record and schema shapes, and the exact
text of each result's continuation.

## Scope boundary (Won't Do)

Each item names where it lands, or the decision that put it out.

- **Launching an evaluator, and handing it its packet:** `review-evaluator-launch`, which holds both in scope. Until it
  lands, the stated limit above holds.
- **Where the review root sits:** `review-root-placement`, which holds it. Until then a determined search from the root
  can reach ARC's machine-local state, and a report found that way shows in the finder's disclosure.
- **The disclosure, its label and attest's refusals:** `review-evaluator-isolation`. This unit composes them.
- **The ask, its dispositions and the lane's records:** `review-orchestration-right-sizing`. This unit supplies each
  finding's chunk.
- **Hosted review in chunks, and a chunk as a merge unit:** decided out here. A hosted read stays whole, and a delivery
  member, not a chunk, is the merge unit: the `chunked-delivery` cohort's record has delivery consume chunk identity
  "without making every chunk a merge boundary". Nothing is lost, since a hosted read is whole today. A chunked hosted
  read would be a new scope call for the Owner.
- **Reusing chunk reports across a moved head:** captured as personal § Work Unit `9ce486c9`, with its measurer
  (Limits).
- **Reading the guard's declaration from the base branch:** `review-request-contracts`, as its inbound entry
  `8b383867` beside `cf6a71da`. Until it lands, a change can weaken its own closure check (Limits).

## Coordination

- **`review-evaluator-isolation`** builds first; this unit builds after its isolation slice, on its disclosure and
  label. Its two chunked checks are met by construction once attest is bound to the series.
- **`review-orchestration-right-sizing`:** the seam is agreed with its session (The series). `104d9860`'s rendering
  half fits its D2.5 and goes to its inbound list at this unit's owner's pass; it settles the entry at its own.
- **`review-evaluator-launch`:** the series is what it launches from. Whichever is designed second reads the other.
- **`review-root-placement`:** the series keeps reports outside the root and assumes one root per prepared review. A
  placement with a root per evaluator returns the cap to the Owner as a scope call (Concurrency; its inbound entry
  `79145738`).
- **`review-request-contracts`:** its inbound entry `8b383867` adds `review.chunk_guard` to the review-governing
  inputs its `cf6a71da` reads from the base branch.
- **`frontline-lane-removal`:** none in order. Every stored format change here is an addition (Stored formats), so
  none waits on that unit's version boundary; its inventory classes the outcome member as one.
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
review-governing input, beside `cf6a71da`) and `79145738` into `review-root-placement`'s.

---
