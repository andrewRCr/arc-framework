# Draft: Delivery Rebuild Continuity

- **Origin:** `USER-INBOX § Work Unit`, minted from the routing close-out of
  `concurrent-integration-characterization` (2026-09-14). It consolidates two capture targets that were cut by
  lifecycle position — the former `delivery-authoring-rebuild` and `delivery-prepublication-evidence-applicability`
  — into the one mechanism they share, plus the ceremony-repetition doctrine row routed at that work unit's
  close-out re-read (2026-09-15).
- **Purpose:** Make stacked delivery work on the store and the head-bound review model: Git builds each member from the
  work unit's own commits through a thin driver and ARC verifies it, each member is reviewed as any change, base
  movement repeats only the steps whose covered inputs it changed, and the stack's Candidate record goes (the Owner,
  2026-12-09, 8:44 am CT, "yes, agreed"). It replaces the purpose of 2026-09-14: "Make a private delivery chain
  rebuildable when the base moves under it, and make justified Candidate evidence survive that rebuild, so neither
  initial authoring nor a correction-time recut forces a ceremony the covered inputs did not change."
- **Planning posture:** `Class: Heavy`, `P1`, depth `high`. Re-scoped on 2026-12-09, after the storage cutover and the
  Owner's decision of 2026-12-08 that the Candidate record goes for every vehicle.
- **Held (2026-09-24), released (2026-12-09):** at Planning, for the storage-substrate program, which moved planning
  and operational state off tracked branch files; the cutover landed on 2026-11-30 (#1410).
- **The spec is superseded.** `spec-delivery-rebuild-continuity.md` describes the design as held on 2026-09-24, and
  `create-spec` re-derives it from this draft. Carried forward, with the amendments named below: its § D1, § D2,
  § D3, § D8 and § D9; § D6's passages on removing the `gateResults` operand, its fourth seam included (to § D2), and
  the mutation path's checkout-verification loop (to § D10); and § Alternatives & Rationale's rejection of a bounded
  in-call recheck. Not carried: § D4, the rest of § D6, and every passage built on the Candidate record. The design as
  held, through pass fifteen's fix, is at `8c43f7a7d`; the draft as it stood before this rewrite is the store's commit
  `921d9bf305` on `refs/arc/work/7d451782-42e6-490a-a552-8cca44a728c8`.

---

## Readiness

**State:** maturing, and parked (2026-12-10). The direction, the driver and the boundary are settled with the Owner.
The unit waits in batch 2 until `review-orchestration-right-sizing`'s spec is final (the Owner, 10:27 am CT 2026-12-09,
batching arc-framework's active units), since nothing it builds lands before right-sizing. What is open is the parts
that wait on that spec, and the owner's pass.

**Resolved at the re-scope** (the Owner, 2026-12-09, unless named):

- The Purpose above (8:44 am CT).
- No ARC constructor: Git builds members through a thin driver, with `rerere` on by default and each conflict counted
  (8:38 am CT, "ok, yes", on `project-manager.ARC`'s read and its two conditions; § D10).
- The driver is this unit's; `delivery-observe-attest` keeps the inert projection layer's deletion and
  host-authoritative stack order (8:33 am CT, "yes, ok, agreed", relayed by `project-manager.ARC`).
- The first stack is the first delivery after this unit's move to the head-bound model, which lands after right-sizing;
  `frontline-lane-removal`'s deletion and right-sizing land single-branch, with chunked review for their size, and this
  unit is not split by landing (8:35 am CT, "yes", relayed by `project-manager.ARC`; § The first stack).
- Three scope admissions: `b082df4c`, `fc876e9d` and `71f74dd2` (8:36 am CT, "yes to the 3 admissions").
- `440a242b` folds into § D11 as a verification case rather than running as an Errand (`project-manager.ARC`, 8:45 am
  CT).
- D1 stays this unit's: right-sizing's spec states only review's moved-head form (`create-spec.RORS`, 8:31 am CT).
- `Class: Heavy` and depth `high`, confirmed (§ Boundary and Class).
- The driver's four detail choices, each as recommended (the Owner, 2026-12-10, in this session; § D10, Decided).
- The boundary: one work unit, reviewed in chunks (the Owner, 2026-12-10, in this session; § Boundary and Class).

**Proposed, for the Owner at the interlock:** the success criteria's amendments, withdrawals and additions; the scope
text as re-scoped; publication requiring each member's review closed at its head (`3437fad3` asked whether to);
§ D1's wording, which right-sizing has read against its section (8:56 am CT); and every lean below.

**Open:**

1. Settled: the driver's four detail choices (§ D10, Decided).
2. Settled: right-sizing read § D1's wording against its section and found that it agrees (`create-spec.RORS`, 8:56 am
   CT); it stands as proposed above.
3. The parts that wait on right-sizing's spec review, whose pass 1 has run since 8:16 am CT: the hosted-read and stop
   parts of § D11; § D8's boundary carry and the fix response's diff base; § D9's review carry; § D3's
   pre-publication request sites; § D6's head binding. Each is written below as an obligation on right-sizing's design,
   not as a restated rule, and settled after that review has read the rule.
4. Settled: both dissolutions verified against right-sizing's spec on 2026-12-10 (§ Inbound dispositions).
5. Settled for the draft: the carried decisions were checked against the delivery library's changes from `1e198d444` to
   `a51edea99e`, though not the execution handler's. None is undone, and two obligations were added, at § D9 and § D11.
   The handler, symbols and line references are re-read at the spec.
6. Receivers confirmed or found shipped, except two: the refusal-remedy item, whose capture was not found, and
   `candidate-reroot-recovery-frame`, a retirement call (§ Coordination). Both go to `project-manager.ARC` at
   readiness.
7. Settled: the boundary (§ Boundary and Class).

**Next, on admission:** settle the Open 3 parts against right-sizing's final spec; the owner's pass over inbound, with
the proposed items above; readiness, with `project-manager.ARC`'s route-out check; then `create-spec`, a full
adversarial pass, and Gate 1.

**History.** Consolidated on 2026-09-21. Re-entered from `create-spec` four times through 2026-09-23, as adversarial
passes three to fifteen found gaps, nearly all in the constructor (§ What went at the re-scope). Held on 2026-09-24
with the folds of passes three to fifteen unattacked by a pass of their own. The re-scope drops the constructor, so
the next pass is a full one.

## Problem / Motivation

Stacked delivery has not run on the store. The cutover moved lifecycle state off the branch (#1410); on 2026-12-08 the
Owner decided that review moves to one head-bound model with the Candidate record deleted for every vehicle; and
right-sizing moves the Errand and the singleton onto that model while leaving a stack member as it is until this unit
moves it. The stack is the last vehicle on the record, and every delivery since the hold has landed single-branch.

The failures the original captures proved still stand, and the store changes their cost rather than removing them:

- Base movement under a prepared chain refuses even where it touches nothing a member authored, while movement that
  overlaps a later member passes unseen, because the eligibility close measures the first member alone (§ D2).
- A refusal names no direction, or names a remedy that cannot clear it (§ D3).
- A rebuild — after base movement that overlaps a member, a top that moved past the chain, or an approved member
  correction — is authored by hand, member by member, and the correction route's own refusals stand between an
  approved fix and that rebuild (§ D8). A published member whose restack onto a moved base conflicts has no typed
  route in either stack shape (§ D9).

The store removes what made a rebuild a reconstruction. No lifecycle content rides the top, so a member can be an
ordinary commit that Git builds from the top's own commits, which is the observe-and-attest posture the
build-versus-compose analysis points at (§ 9): Git, a provider or an agent moves refs, and ARC observes, attests or
refuses. It does not remove the append-only top (`DEV-RULES.ARC` § Commit Discipline), so until `history-policy` makes
the top rewritable, members are presentation commits built beside the top rather than interior refs of it.

The doctrine every part serves is the covered-input rule: a step after execution repeats only when an input it covers
changed (§ D1).

## Boundary and Class

**Boundary: `stays one WU`, reviewed in chunks** (the Owner, 2026-12-10, after the size marks returned the decision).
The concern is one: a stack that works on the store and the head-bound model. The re-scope traded the constructor, the
largest deliverable, for four smaller pieces — the driver, the member's move onto the head-bound model, the record's
removal, and the review copy's exclusion. It lands single-branch (the Owner, 8:35 am CT), so its deliverables are build
segments rather than stack members, and the first stack follows it. The 2026-09-15 widening past
`evidence-applicability`'s narrower successor boundary stands.

**Size evidence.** The spec mark is crossed on the carried text alone. The superseded spec, at 2,949 lines, gave
§ D2, § D3, § D8 and § D9 about 525 lines, and the criteria, alternatives and cross-cutting sections they rely on run
longer; five deliverables are new. The change set is a rough estimate from the deliverables' reach, unmeasured and to
be measured at the spec: about 14,000–17,000 changed lines, § D11 the largest at about 5,000 (the private-plan
admission, the nine record reads replaced, the acknowledgement, the scope choice, the disclosure, the hosted part),
then § D9 and § D10, with § D12's removal mostly deletion. Both cross the project override's marks
(`assess-boundary-fit`), so "stays one WU" needs the Owner's decision and a recorded reason that one review of the
whole change set can hold it. The Owner's 8:35 am CT decision settled the delivery shape, a single branch rather than a
stack. It did not settle this boundary.

**The cut the seams suggest.** Three parts, each landable on its own, separated by the two gates this design already
waits on:

- **The stack on the store:** § D1, § D2, § D3, § D9, § D10, § D13 and § D8's first part — about 8,000 lines. It
  waits on nothing.
- **The stack on the head-bound model:** § D6, § D11 and § D8's other two parts — about 6,000 lines. It waits for
  right-sizing in base.
- **The Candidate record leaves the stack:** § D12 — about 1,000 lines changed. It waits for the move and for
  `store-format-boundary` in base.

What a cut costs: one more review cycle and one more landing for each part, and planning coordination between them.
What it buys: each review holds one part, and the first part's settled design need not wait for right-sizing's spec
review. It buys no earlier use. The first stack follows the second part either way, so the first part alone changes
nothing a user runs.

**Decided: stays one WU, reviewed in chunks** (the Owner, 2026-12-10), the treatment `frontline-lane-removal` and
right-sizing get for their size. The recorded reason one review of the change set can hold it: it is reviewed in three
chunks along the parts above, each read whole, with a seam review across them, and no part is useful on its own.

**`Class: Heavy`**, confirmed rather than ratcheted. A design must be authored across authoring, review and stored
state before a competent engineer can start, and every piece composes existing substrate: Git's rebase and `rerere`,
the contribution proof, eligibility, right-sizing's head-bound model and `store-format-boundary`'s retired-kind arm. So
`Heavy`, not `Novel`.

**Proportionality** (`assess-design-proportionality`, 2026-12-09): proportionate. The driver traces to the Owner's
decision and to member authoring with no hand Git steps; it composes Git's rebase, cherry-pick and `rerere`, and
eligibility's own completeness comparison. The conflict count traces to the route-out rule that a deferral names who
measures its trigger, and costs one outcome per member on a record that already exists. The private-plan admission
traces to `7e76ab20`'s regression under the local default, and extends the existing admission rather than adding a
path around it.

## What the store changed under the design

- **Lifecycle state is off the code branch** (#1410). The shipped store always keeps it there: the in-repo backend is
  an environment override, and the ref backend refuses a `HEAD` that tracks ARC state (`selectStore`). One opt-in
  still commits a lifecycle file to the branch: `storage.track_design_docs: specs`, today's default and `none` under
  right-sizing, exports the spec copy (`exportWorkUnitSpec`), which no member carries (§ D13).
- **The top stays append-only.** `DEV-RULES.ARC` § Commit Discipline still forbids rewriting a pushed branch, and
  nothing in source reads a history policy. `history-policy` (planned, `P2`) owns that change.
- **ARC authors no member commit.** A first cut observes members as cuts of the top's own history
  (`deriveDeliveryMaterialization` copies each member's head and tree from the eligibility snapshot). A rebuild is
  authored by hand in the candidate checkouts, and ARC binds the private refs (`rebindDeliveryCandidateRef`) and proves
  them. ARC writes commits only for the top's absorption and adoption merges (`chain-absorption.ts`,
  `chain-adoption.ts`) and, after publication, through the provider's restack (`gh stack rebase --upstack` in
  `github-refresh.ts`). The contribution contract is tree-level: `proveGitDeliveryContribution` accepts tree equality
  or a mechanical reapplication and never inspects commit count or shape.
- **The Candidate record leaves every vehicle** (the Owner, 2026-12-08). Right-sizing moves the Errand and the
  singleton onto one head-bound model; this unit moves the stack and deletes the record's kind, which takes the version
  boundary's retired-kind arm and so waits for `store-format-boundary` in base. Additions may land before it.

## The stack's use of the Candidate record

Read at source on 2026-12-09 at `0d68965f6e`. Delivery reads the record at nine sites in five modules and three
handlers, for five things:

1. **The attested identity**, threaded through publication, the terminal rebind and claim, and the boundary carry
   (`readCandidate` in `repository-entry.ts`, `composeDeliveryTerminalClaim`, `rebindDeliveryTerminalCoordinates`,
   `executeDeliveryCommand`'s `carryBoundary`, `publishCandidate`).
2. **The recognized and durable-baseline heads** (`projectGitDeliveryTerminalCoordinateAdvance`; the terminal claim's
   recognized revision).
3. **The `verification-response` transition** a member's review fix appends, with its replay guard and record-effect
   reconstruction (`recordDeliveryReviewFixCandidateVerification`, `proveVerificationPredecessor`,
   `isDeliveryReviewFixVerificationResponseAppend`).
4. **The effective target and applicability** (entry inspection's `readCandidate`, the terminal rebind).
5. **Convergence**, at publication and at terminal reconcile (`publishCandidate`, the terminal reconcile arm).

The two modules right-sizing left unread hold no record access. `review-fix-continuation.ts` imports the applicability
type and routes on entry data already projected; `suffix-rematerialization.ts` works on private refs and Delivery State
alone. Right-sizing's "narrow" read holds, and each use has its replacement (§ D11, § D12): identity by the work unit
and the head; the recognized head by the last concluded read's pair; the acknowledgement in Delivery State beside
`pendingReviewFixVerification`; applicability by right-sizing's moved-head comparison; convergence by the fix's fresh
read and its checks.

## Deliverables

### D1 — The covered-input rule, stated in a shared surface

**Survives as this unit's.** The rule — a step after execution repeats only when an input it covers changed — lands in
`strategy-integration` § Review Admission and Head Movement, generalizing the sentence already there ("Evidence
applicability follows the content an earlier result covers, never head movement by itself"). The placement argument,
the trigger read, and the split that puts the restrictive half at its fire sites (§ D2's eligibility close and
`DEV-RULES.ARC` § Rule Authority's check-integrity backstop) stand as the spec's § D1 records them. Framework content
changes go through the package source and sync to `.arc/`.

**What changed.** Right-sizing's build writes review's own form into the same section: its rule for a moved head (its
D1.3) with four limits (D1.9), and the statement that head movement does not by itself void prior coverage. Its ADR-029
amendment covers review alone and claims no general rule (`create-spec.RORS`, 8:31 am CT). Review's form is a content
comparison, not an input-changed test: a review carries where re-applying the last starting point's pair onto the
observed base tip lands the same tree as the current head merged into that tip, so base movement alone can end a carry
at an unmoved head (its D1.7). D1's sentence must agree on that case, so it treats what would land at base's tip as
review's covered input and leaves review's test to that rule. The proposed wording goes to right-sizing before either
spec fixes it: "A step after execution repeats only when an input it covers has changed. For review, what the change
would land at base's tip is the input it covers, so base movement alone can call for a read; the rule for a moved head
decides it." Whichever unit lands second re-reads the section.

### D2 — The eligibility close admits non-covered movement, measured per member

**Survives unchanged in substance; the spec's § D2 carries it.** The close re-observes the relation against a live
protected-base read; the substantive-overlap guard leaves the relation for a per-member walk at both prepare and close,
measuring each member's authored commit set (`m_k ^predecessor_k ^tip`, a merge's authored content read as its
combined diff) against the movement that member has not absorbed, through one new eligibility dependency; the relation
reduces to its variant and `chainBase` over `resolveSoleMergeBase`; `samePredecessorRelation` compares `chainBase`
alone; a pinned check on `snapshot.protectedBase.head` runs ahead of the final loop; and only then does that loop narrow
to `[top, ...members]`. The two residuals, the fixture obligations and the gate-operand removal (`gateResults`, its
validator and five refusal reasons, on the same landing) stand as the spec states them.

**Amended at the re-scope.**

- The fixture had to carry a non-regenerable lifecycle path so the enclosing verb's two live protected-base reads
  (`lifecycle-paths-moved`, `deriveDeliveryMemberLifecycleRevalidation`) are observable. Off the branch the lifecycle
  path set holds at most the exported spec copy. Re-ground whether either read still has an input on the store: where
  it does, the pin and its test stand on the spec-copy path; where it does not, the read is dead code and leaves with
  this deliverable.
- "Once D4 lands, the same guard passing a constructed chain" becomes a chain the driver built (§ D10), anchored on
  the newest base the top absorbed.
- The guard's restated remedy names the driver as the rebuild once § D10 is in, and the hand steps before then.

### D3 — Anchor and completeness refusals carry direction and remedy

**Survives; the spec's § D3 carries it.** One ancestry read, `readAncestry(chainBase, top)`, at eligibility prepare and
again above the close's completeness comparison: a chain on a base the top lacks refuses `wrong-predecessor` at prepare,
carrying the direction and the recut-or-merge remedy, which retires pinned probe 2; a completeness failure the close
reaches is then the stale chain, and its `completeness-*` refusal carries direction, detail and today's rebuild remedy.
The path partitions stay out of the payload.

**Amended at the re-scope.**

- The close-side `rebuild-required` reason, which upgrades the stale arm and retires pinned probe 3, moves from D4 to
  § D10 and names the driver's command in `automatedCommand`. The three `completeness-*` reasons leave the refusal union
  with it, as the design held.
- The pre-publication request's three type sites carry a Candidate composition that right-sizing's pre-publication
  model replaces. D3 owes the same thing at whatever composition that model leaves for a member: the refusal's detail
  and remedy reach the operator. Written against right-sizing's spec after its review (Readiness, Open 3).
- The `checkpointMovementCause` typed-crossing rider stays here: right-sizing's checkpoint rewrite keeps the reconcile
  planner that reads it (`create-spec.RORS`, 8:56 am CT).

### D10 — The member-authoring driver

**Decided** (the Owner, 8:33 and 8:38 am CT). No ARC constructor. A thin driver builds members with Git from the top's
own commits, stops on every conflict and continues typed; ARC verifies what it built through § D2, § D3 and the
contribution proof. It replaces D4; D4's ID is retired and not reused.

**What it does.**

- **Cuts in place only where nothing needs rebuilding:** where the top absorbed no base since the chain base and the
  plan's member ranges lie in order on its first-parent line, members are observed cuts of the top's history, as
  today, and the driver binds them.
- **Otherwise rebuilds with Git onto the newest base the top absorbed:** at a first cut over a top that merged the
  base, after base movement that overlaps a member (§ D2's measurement), after the top moved past the chain (§ D3's
  stale arm), and where the ranges are not cuts of the first-parent line. Each member's non-merge commits are replayed
  onto its predecessor in the member's candidate checkout (`git rebase --update-refs` over the chain, or a cherry-pick
  sequence), so the top's base merges drop out and every member anchors on that base; afterwards a rebuild keeps the
  base the chain was built on unless overlap moves it. Anchor compatibility (§ D3's read) is checked before anything is
  built, and each private candidate ref is bound by compare-and-swap.
- **Compares the rebuilt chain with the top before binding anything.** A replay drops a merge commit, so content the
  top holds only in a base merge — an edit beyond the conflict — reaches no member and raises no conflict. The driver
  runs eligibility's normalized completeness comparison over the rebuilt chain and stops on a difference, naming each
  path and the member whose range authored it, or the terminal where none did; the agent amends that member and
  continues. Left to the close, the same difference would refuse as a stale chain, whose remedy is another rebuild
  that drops the edit again.
- **Leaves an unchanged chain unchanged.** Under disjoint movement the chain base is retained and nothing is rebuilt; a
  newer base OID alone triggers no rebuild, and newer base-only bytes the top lacks are never imported.
- **Stops on every conflict** with nothing adopted, naming the member, the commit and the paths, in that member's
  checkout with Git's conflicted state; the previous chain stays usable until the last bind, and the typed continue
  resumes where Git's `--continue` would.
- **Turns `rerere` on by default and seeds it from the top's own base merges** in the chain's window, as Git's
  contributed `rerere-train` script does, so the top's recorded resolution replays on a first build; a replayed
  resolution still stops for a check before the continue. The override is the project's setting or the operator's flag.
  Tried on 2026-12-09 in a scratch repository: a member whose replay onto the merged base conflicted took the top's own
  resolution from `rerere`, while an edit the merge carried beyond its conflict reached no member and differed only in
  the final tree, which is what the comparison above exists to stop. Replay holds where the member's conflict text
  matches the top's; where a later member also changed the lines, it does not, and the conflict is resolved again.
- **Counts each conflict.** Per member, whether a conflict replayed from `rerere` or took a new resolution.
  `project-manager.ARC` reads the count at each drain and brings `history-policy` forward to the Owner when new
  resolutions per stack are more than occasional. Members go through the driver by default; a member built by hand
  with Git is not observed and not counted.
- **Observes every member's pair before binding any.** A dirty, foreign or attached checkout, or a half-present pair,
  refuses with nothing adopted, naming the dirty paths and separating untracked residue from tracked modification;
  re-running after the repair resumes. The pair coordinator's dirty-status port widens to carry the paths.
- **Replays converge,** and a failure partway through binding stops and resumes rather than rolling back, the
  stacked-change idiom; every condition observable before the first write refuses with no partial adopted chain.
- **Upgrades § D3's stale arm** to the close-side `rebuild-required` reason naming the driver.
- **Keeps the review copy out of every member** (§ D13).
- **Takes over the mutation path's checkout check.** The per-candidate verification loop the mutation path runs ahead
  of the close, and `checkoutPath` on the mutation request, leave with this deliverable (the spec's § D6 placed them on
  the landing after the constructor); the verifier itself stays for the pre-publication review gate.

**What went with the constructor.** Net-contribution recuts, attributed conflict resolutions and their departures,
recorded resolutions keyed by three trees, hunk-level carry, byte-exact commit writing and the derived message, the
binding record and `construct --continue`, and construct's workspaces (§ What went at the re-scope).

**What the project loses.** A conflict the top's base merge already resolved is resolved again in each member it
reaches where `rerere` holds no match — where a later member also changed the conflicted lines; about a third of
recorded refresh and absorption merges carried a resolution. Reduced by seeded `rerere`, not gone. It comes back when
`history-policy` makes the top rewritable and members become interior refs, on the count's trigger above.

**Decided** (the Owner, 2026-12-10, each as recommended):

1. **What a rebuild does with the top's base merges.** Replay only the top's non-merge commits onto the newest
   base the top absorbed, then stop on any content the replay left out because it lived only in a base merge, naming
   the path and the member it belongs in, for the agent to amend (above). The alternatives are strictly worse. Keeping
   the merges in the members puts base content into a non-terminal member's pull request. Cutting each member's tree
   from the top's is the constructor that went.
2. **A member's commits.** Keep the top's commits as Git replays them, authorship preserved by Git with no ARC
   commit writing, the pull request showing the history the author wrote; squashing is the host's merge method's job.
   The alternative, one squashed commit per member, needs ARC to write the message and keep authorship.
3. **The bound correction route's rebuild.** The rematerialize route's recut of the suffix, from the selected
   member up with the fix already on the top, goes through the driver; § D8 makes the route reach it.
4. **Where the count is recorded.** The driver's delivery operation record, one outcome per member (`none`,
   `replayed`, `resolved`) — an addition.

### D13 — No review copy on any member

**Decided by right-sizing's `cb1a25b2` answer** (`be3bf08d`). A design reaches a member's reviewers through the brief,
so no member carries the spec review copy. The driver leaves the export path (`resolveWorkUnitSpecExportPath`) out of
every member, and the eligibility close's completeness treats that path as outside every member, so a copy committed on
the top after the members were prepared no longer refuses `completeness-mismatched` or `-dropped`, and integration's
removal of the copy meets nothing delivery staged. Under right-sizing's default, `storage.track_design_docs: none`, no
copy exists; the rule matters for the `specs` opt-in.

### D6 — Publication reads verification at the head; member checks run after publication

**Survives in a new form.**

- **Kept: per-member verification moves after publication.** The research, the decision, and the record that decides
  check placement stand as the design held them (§ Where member verification runs at `8c43f7a7d`): no mature
  stacked-change tool verifies locally before publication, and member checks run against each published request under
  the project's own check policy. The record takes the next free ADR number, since ADR-035 is now the storage decision,
  and ADR-034 gains the dated cross-reference amendment. § Delivery Shape and Landing Window's line "Review and checks
  gate members incrementally" splits as the design held. The accepted consequence stays stated: a non-terminal member
  may reach the landing window without having been checked alone.
- **Changed: what publication reads.** Not the Candidate attestation, which goes, but right-sizing's head-bound
  verification of the top: the head the CLI bound at verification's launch, the merge gate's evidence at that head,
  and the closed verification task (its § The head-bound model). `arc delivery publish` refuses a top that advanced
  past its verified head, including the case only this read sees: advance the top, rebuild the chain to match so
  completeness passes, and skip verification. How that binding reads for a stack is written against right-sizing's
  spec (Readiness, Open 3).
- **Changed: review closure.** Publication also refuses a member whose review is not closed at its head, read as
  right-sizing reads closure before every act that publishes (`3437fad3`; § D11).
- **Dissolved:** the projection half — every non-current effective-target arm reaching the operator at reconcile, at
  `readCandidate` and at publication — goes with the record.
- **This repository's member checks.** `cb29dc56` runs CI on member pull requests, whose base is another member branch
  today and so draws no run. Under right-sizing the pull request's run is the verification witness, so it is a
  prerequisite of the first stack.

### D8 — The correction continuation reaches its rebuild

**Survives, narrowed; the spec's § D8 carries it.** Its three parts:

1. **The landed-prefix read.** Public `position` refuses a pushed append-only advance of the top, and the continuation
   reads that as no position at all. Off the branch the record-only advances end — record-effect commits no longer land
   on the top — and what stays is a top that merged `main` or a pushed operator correction. The internal landed-prefix
   arm stays for those.
2. **The first acknowledgement's boundary carry**, from `publication-pending` to `delivery-status-required`, checks the
   Candidate and its digest. The boundary record changes with right-sizing's records (its D1.17), so this part is
   written against right-sizing's spec (Readiness, Open 3).
3. **The fix response across a base transition.** The diff-base equality it relaxes is superseded by right-sizing's
   starting-point rule — each concluded read's pair is its head and that head's merge base with the observed remote
   base tip — and the acknowledgement moves into Delivery State (§ D12). Written against right-sizing's spec.

**Folded:** `efacf5ba`, one resumable correction loop with a member-reviewability checkpoint and a typed continuation;
`34b2d81e`, a typed mark on the continuation's stops for a held correction, so status and position refuse the pass
request and the landing preparation themselves; and `fc876e9d`, admitted 8:36 am CT: a fix that correctly lands outside
a finding's cited file passes the authoring rebind. Lean for the spec: the path-overlap check stays the default, and a
cross-file fix passes through an explicit override naming the finding, the changed paths and the head, approved in the
findings ask — a strong default with an approved override, as the project's rule prefers.

### D9 — A conflicting restack onto a moved base is admitted under consent

**Survives; the spec's § D9 carries it,** with its eight decisions: consent follows who made the move; the resolution
is disclosed rather than confined; a distinct reservation field with no pending obligation; the import loop and the
later-member reuse corrected; the whole-stack conflict stop gains remedy text; the native post-landing arm gains the
same disclosure; the refresh arms without a selection admit the top's append-only movement; and delivery entry reads
that movement the same way.

**Amended at the re-scope.**

- Decision 7 read the top's movement "the way construct reads a delta". It is stated on its own: the top's
  first-parent merges whose second parent the protected base contains are base absorption, their recorded resolution
  disclosed; a commit and its recorded revert net out; everything else is the authored remainder. Off the branch, the
  only commits that touch only lifecycle paths are an exported spec copy's, which count as records.
- "Terminal work through Candidate verification" reads as terminal work through head-bound verification (§ D6).
- After a consented resolution, whether the member's review carries is right-sizing's moved-head comparison at the
  member's head; a resolution changes what would land, so a read is owed, which is the design's "not carried"
  (Readiness, Open 3).
- A conflicting landing now refuses with a typed `conflict` cause (`applyDeliveryLanding`, `61b433b995`), whose remedy
  names the refresh route and ends "This build adopts only a clean restack." This deliverable makes that sentence
  false, so it changes here.

### D11 — The stack on the head-bound model

A member is reviewed as any change: a fresh read bound to its head, one ask per look, and right-sizing's rule for a
moved head (its § After the head moves). Nothing in review is specific to a stack. Right-sizing builds the model for
the Errand and the singleton; this unit gives a member the same behavior (`9bc698b3`): the movement rule and the
Owner-accepted stop, the fix and lane-end outcomes, and criteria and verification records bound to a launch. Until this
lands a member keeps today's behavior, its applicability stop and `arc candidate applicability resolve` included.

**What it carries:**

- **A private member is reviewable before publication** (`7e76ab20`). Under the local default a plan's members block
  today: `LocalPrepareRequestSchema` requires a delivery admission for a member head, and
  `validateLocalDeliveryAdmission` needs a stored reservation that does not exist before the first publication. A
  private-plan admission carries the selected member, its base and head, its scope and its source, so the advertised
  local action is executable before publication and a stale replay still fails closed. Each member is read over its
  own diff against its predecessor, so reviewing the last member alone never stands in for the others.
- **Publication honors each member's review** (`3437fad3`; § D6).
- **An Owner-directed additional pass holds a member's review open** (`c0af2980`): a member's unconsumed decision,
  carried under its `delivery-member` lineage, holds that member at the publication ask, at publication and at the
  merge, where right-sizing holds an Errand's and a singleton's. The personal capture `c5e5f26a` is the same concern
  from the status side: an Owner's authorization for a named, converged member does not reach it while another member
  is outstanding. Proposed to fold here.
- **A member's fix carries no approved verification scope, and its response reads its head.** Right-sizing approves
  none per fix (its D2.6), so a member's `approvedVerification` and the `review-fix-verification-insufficient` refusal
  go. The response binds the fix's commits and never the index, which is what dissolves `24b22b95`.
- **A member's disclosure line at publication, and a stale route for a rebuilt member** (`71f74dd2`, admitted 8:36 am
  CT): the publisher reads a private member's receipt line through the private-plan admission, and a member whose pins
  still resolve but whose rederived head differs reads as stale, as a work unit does.
- **An explicit whole-target scope for a member** (`b082df4c`, admitted 8:36 am CT): persisted, replayed through status
  and admission, and invalidated when the member's head moves. Scope never becomes an exemption or extra-pass authority.
- **A moved member re-enters review at its new head and reaches publication** (`440a242b`, as a verification case). If
  right-sizing keeps today's saved post-attest continuation unchanged for a member, it returns to `project-manager.ARC`
  as an Errand.
- **The acknowledgement a member's review fix records** moves to Delivery State, beside
  `pendingReviewFixVerification`, an addition (§ Stored formats).

**Last, after right-sizing's spec review** (the Owner's order, 9:04 pm CT 2026-12-08): which base a member's request is
admitted on, the configured base or the member's own (`resolveHostedProgressContext` admits either); what a landing's
retarget does to it (the shipped teardown retargets an open terminal request to the protected base and deletes the
member branch); how often a hosted read's three conditions and an accepted stop's base fall on a stack, and what they
cost there; the hosted member admission and acknowledgement retry's first real run (`49d45483`); and a member's
head-advance route in review status's terminal-failure stop (`5d14f833`, a personal capture this unit takes at the
owner's pass). Each is designed here against right-sizing's rule as its spec states it, never by restating that rule.

### D12 — The Candidate record leaves the stack

**Last, and gated on `store-format-boundary` in base** (the in-force rule of 7:48 am CT 12-09). That unit is approved
but not yet cut from `frontline-lane-removal`, whose draft holds its rules until then. § D11 lands each replacement
first, as an addition, so no delivery path reads the record when it goes: identity by the work unit and the head; the
recognized head by the last concluded read's pair; the acknowledgement in Delivery State; applicability by the
moved-head comparison; convergence by the fix's fresh read and its checks. The record-effect reconstruction and replay
guards that protect the record go with it. The kind then stays registered as retired, reading no format, so its stored
records read as absent rather than as malformed paths (the boundary's rule 2). No stack runs on the store before this
unit lands, so at its landing no delivery holds a record that matters; the count of who pays is taken at integration,
the boundary's rollout step. The order is in force: `frontline-lane-removal`'s deletion, then right-sizing, then this
deliverable, and at its merge `project-manager.ARC` asks live sessions to finish or cancel pending review operations
and resolve open review conflicts before they merge `main`. Right-sizing deletes the record from the singleton and
Errand paths; this deliverable retires the kind once both have landed.

### Stored formats

Said at the opening, as the in-force rule asks:

- **Additions,** which may land before the boundary and fail closed on older builds until they merge base: the
  acknowledgement field in Delivery State (§ D11); the per-member conflict outcome on the driver's operation record
  (§ D10); and the authoring unit's generation (uid) on delivery plans and authoring maps (`64e10f25`).
- **Additions, besides:** the private-plan review admission and a member's persisted scope choice (§ D11), their
  shapes at the spec.
- **Narrowing and removal,** all in § D12 and behind `store-format-boundary`: the Candidate kind, retired; the
  `candidate-member` binding in `review/evidence` (`ReviewEvidenceBindingSchema`); and the Candidate identity on
  `review/integration-boundary`'s delivery arm (its `candidateId` at `delivery-status-required`), a kind
  right-sizing's D1.17 also changes, so the two raises of that kind are sequenced with it.
- **Dropped:** renaming `delivery-gates/` to `delivery-checkouts/`, cosmetic once gates go. It would have been safe
  anyway: an older build's reaper that finds the private ref but no checkout at the old path returns
  `candidate-gate-mismatch` and deletes nothing (`reapCompletedDeliveryResidue`).

### Carried decisions

- **Later review gates are the authority boundary; no bounded in-call recheck** of the bound target's tip, with the
  residual made legible rather than prevented. Stands as the spec carries it (success criterion 6).
- **The `--refmap=` seam.** No change is planned to `observeGitDeliveryLandingResult`, whose fetch
  `store-cross-call-sharing` changes; whichever lands second re-reads the other.

## The first stack

Decided (the Owner, 8:35 am CT): the first delivery after this unit's move to the head-bound model, which lands after
right-sizing. `project-manager.ARC` names the unit when the order is clearer. Its prerequisites: `store-format-boundary`
in base, `cb29dc56` (CI on member pull requests), this unit's § D13 and § D11 (where `440a242b` is verified), and
`49d45483`'s first real run of hosted member admission, with the Owner present. What the project loses: stacked
delivery's first run on the store waits for this unit's move, after right-sizing's build, and `frontline-lane-removal`'s
deletion and right-sizing land single-branch with chunked review for their size.

## The deliverable stack

The unit lands single-branch, so these are build segments in dependency order, not stack members.

| ID  | Deliverable                                                    | Depends on                   | Retires |
| --- | -------------------------------------------------------------- | ---------------------------- | ------- |
| D1  | The covered-input rule, stated in a shared surface             | —                            | —       |
| D2  | The eligibility close per member; the gate operand removed     | —                            | probe 1 |
| D3  | Anchor and completeness refusals carry direction and remedy    | —                            | probe 2 |
| D13 | No review copy on any member                                   | —                            | —       |
| D9  | A conflicting restack admitted under consent                   | —                            | —       |
| D10 | The member-authoring driver; the close-side `rebuild-required` | D2, D3; D8 (bound route)     | probe 3 |
| D8  | The correction continuation reaches its rebuild                | right-sizing (parts 2, 3)    | —       |
| D6  | Publication reads verification at the head                     | right-sizing                 | —       |
| D11 | The stack on the head-bound model                              | right-sizing; D10            | —       |
| D12 | The Candidate record leaves the stack                          | D11; `store-format-boundary` | —       |

"Right-sizing" and `store-format-boundary` as dependencies mean in base.

D4, D5 and D7 are retired IDs and are not reused. The probes are listed under § Evidence base; probe 3 now awaits the
close-side `rebuild-required` reason naming the driver.

## Success criteria

Criteria are pre-commitment text, so the list as held on 2026-09-24 stays below unedited, and each change is recorded
beside it with its reason.

### Amended at the re-scope (2026-12-09)

- **Stand:** 1 (§ D2), 6, 8 (§ D1), 9 (§ D3), 16 (§ D8, its diff-base clause read under right-sizing's starting-point
  rule) and 20 (§ D9, "Candidate verification" read as head-bound verification).
- **2, amended:** a member's review carries across a transition only by right-sizing's moved-head comparison at the
  member's head; ancestry or contribution similarity alone never carries it (§ D11). The Candidate's carry, bounded and
  fresh treatments go with the record.
- **3, amended:** a rebuilt chain's members reach review through the moved-head comparison at each member's head, and a
  rebuild never draws a read the comparison does not owe (§ D10, § D11).
- **4, withdrawn:** the operator-bound applicability selection goes with the record; right-sizing's rule gives a read of
  exactly what differs instead.
- **5, withdrawn:** the effective candidate target goes with the record; criterion 22 replaces it.
- **7, amended:** jointly § D2, § D10 and § D11, in place of D2 and D4.
- **10, amended:** a clean unbound stack reaches reviewable candidates through the driver with no per-member
  hand-authored Git steps; replay converges; a conflict stops with its exact member in that member's checkout, the
  previous chain still usable, and the continue carries the chain on; a binding that stops partway resumes; every stop
  names the remedy its route has (§ D10). The clause about adopting an attributed resolution goes with the constructor.
- **11, withdrawn:** a rebuilt member's commit shape was the constructor's; criterion 21 keeps its verifiable part.
- **12, amended:** delivery publication refuses a chain rebuilt to match a top that advanced past its verified head, and
  accepts a chain whose top is the verified head (§ D6).
- **13, withdrawn:** the effective-target arms go with the record.
- **14, stands,** for the driver's candidate checkouts (§ D10).
- **15, amended:** the bound correction route runs end to end over real Git on an unregistered stack whose top has
  absorbed a base, including after a partial landing: disjoint movement reaches the terminal alone and every unselected
  member proves a mechanical reapplication; overlapping movement rebuilds the unlanded chain through the driver; and an
  entangled chain clears through the refresh its stop names, whether that restack is clean or conflicts (§ D8, § D9,
  § D10; its rebuild clause rests on § D10's third decision).
- **17, stands,** its "not carried" read as right-sizing's comparison owing a read (§ D9).
- **18, amended:** a first cut anchors every member on the newest base the top absorbed, so only the terminal carries
  an absorption. A fixture shaped like `4ae7872f35` rebuilds complete with each member's content in the member it
  belongs to; a conflict the top's merge resolved stops at that member, replays where `rerere` holds it, and is counted
  (§ D10).
- **19, withdrawn:** composition conflicts, folds and the later-member stop were the constructor's; the conflict stop
  survives in 10.

**Added:**

21. A chain the driver built passes the contribution proof's tree-level contract and § D2's per-member guard wherever
    the uncut history does; no criterion asserts a member's commit shape (§ D10).
22. Once § D12 lands, no delivery path reads or writes the Candidate record; its kind is registered as retired, and an
    older record reads as absent (§ D12).
23. Under the shipped local review default, each member of a private plan is reviewed at its own head before
    publication, and publication refuses a member whose review is not closed at its head, including one held open by an
    unconsumed Owner decision for an additional pass (§ D6, § D11).
24. A member that moved re-enters review at its new head and reaches publication (§ D11, `440a242b`).
25. No member carries the spec review copy, and a copy committed on the top after the members were prepared does not
    refuse publication (§ D13).
26. Each conflict the driver meets is recorded per member as replayed or newly resolved, and `rerere` is on by default
    with an override (§ D10).
27. A delivery plan resolves only to the work-unit generation that authored it (`64e10f25`).
28. A member's request title and body follow the pull-request rules: a `type(scope): summary` subject with no work-unit
    slug as scope and no `[n/N]` position (`5317dd5d`).
29. A bound delivery's reopen runs end to end on the store (`e0d8ddaa`).

### As held on 2026-09-24

Criteria 1 through 7 came from the evidence-applicability capture; 8 onward were added because this work unit's
boundary is deliberately wider than that capture's (§ Boundary and Class). Nothing is built yet, so these are the
targets the outcome will be judged against rather than frozen text — but they are not rewritten to match what gets
built.

1. Disjoint protected-base movement reobserves eligibility and closes eligible rather than refusing, while movement
   overlapping any member's own authored contribution — measured per member against the movement that member has
   not absorbed — still prevents unsupported reuse, and the refusal names the member whose paths intersect (D2).
2. Exact member and suffix transitions receive carry, bounded supplemental, or fresh treatment from verified
   before/after coordinates; ancestry or contribution similarity alone never establishes evidence applicability.
3. An authorized prepublication base reconciliation or rebuilt-chain result reaches Candidate applicability through
   verified endpoints and does not become unexplained merely because it happened before publication.
4. Bounded residuals use the existing operator-bound selection, and supplemental evidence binds to the current
   obligation; unavailable, unbounded, stale, or unrecognized transitions remain conservative.
5. Every delivery site that reads the effective candidate target consumes one coherent applicability result without
   turning it into review clearance or publication authority. The eligibility close is not such a site: it reads
   neither the Candidate record nor the convergence state, and criterion 13 carries the read sites that do.
6. Movement, interruption, and replay preserve completed valid work, reject stale selections, and reobserve all
   mutation authority. In particular, an already-bound-target retry with protected-tip movement after eligibility
   close has a tested safe disposition or an explicit, evidence-backed non-authoritative residual; no recheck is
   claimed to eliminate every external race. Terminal integration retains its own current checkpoint evidence and
   exact-head approval.
7. An end-to-end three-member case encounters disjoint movement and then overlapping reconciliation, repeating only
   the evidence justified by each delta and never forcing an unexplained full reset solely at a lifecycle seam
   (D2 + D4, jointly — one end-to-end fixture that lands with whichever of the two lands second).
8. The covered-input rule is stated once in a surface non-delivery ceremonies reach, and its firing condition
   demonstrably reaches those consumers — verified by reading the trigger, not by asserting the placement (D1).
9. A chain that does not normalize to the top names which side moved and what would clear it — at eligibility
   prepare when the chain is on a base the top lacks, at the close when the top has moved past the chain — and any
   refusal that names a remedy can have that remedy actually clear it (D3).
10. A clean unbound stack reaches reviewable candidates through one typed authoring verb with no per-member
    hand-authored Git steps; replay converges; a conflict stops with its exact member and that member's resolution
    workspace, leaving the previous chain usable, and the continue after its resolution carries the chain on; a binding
    that stops partway is continued rather than re-run; every stop names the remedy its route has; and a resolution
    attributed to a member that did not carry it is adopted only through one approval, which a rebuild reproducing it
    never asks for again (D4).
11. A rebuilt member carries its net contribution as one authored commit — the terminal alone preceded by one absorption
    merge, when it takes a base newer than its predecessor's — whose author and committer are its boundary commit's
    byte-exactly and whose trailers carry forward the co-authorship of its range and of any correction placed on it,
    under a subject derived from the same identity its request title carries. Across the topologies in the test set, the
    per-member guard passes a constructed chain wherever it passes the uncut history, and also where the uncut history
    refuses only an overlap the top has already resolved; no authored commit carries a path its member did not author; a
    correction lands in the member it was placed on and stays there through a later correction placed elsewhere, while
    its removal of a whole file or hunk only a later member added reaches that member before publication, and on the
    bound route takes the later-member stop; the contribution proof accepts a constructed member against the moved
    predecessor, including after a provider restack, a rebuilt terminal against its absorption merge, and a member whose
    content differs only on the base's recorded resolution against the attributed version it recomputes; and rebuilding
    unchanged inputs, continuing a stopped binding, or constructing over a chain a stopped rewrite loop left mixed
    reproduces the same object ids (D4).
12. Delivery publication refuses a chain that was rebuilt to match an advanced top without re-attestation — the state
    the completeness comparison cannot see — and accepts a content-preserving rebuild whose subject digest is
    unchanged (D6).
13. A non-current effective target reaches the operator with its own remedy at the delivery reconcile seam, at
    `readCandidate`, and at delivery publication; the one undecided arm reaches them with choices at reconcile
    rather than a refusal; the record-effect recovery and boundary-carry sites keep their single refusal, each
    accurate for the question it asks; and no stop-class arm is routed to a remedy that cannot clear it (D6).
14. A rebuild blocked by a candidate checkout it cannot reset names the dirty paths it observed and separates untracked
    residue from tracked modification, and re-running the same command after the repair continues rather than restarting
    — verified on both the refusal and the continuation (D4).
15. The bound correction route runs end to end over real Git on an unregistered stack whose top carries lifecycle
    content and has absorbed a base, including after a partial landing. Disjoint movement reaches the terminal alone and
    every unselected member proves a mechanical reapplication; a base a published member authored against re-anchors the
    unlanded chain, advancing the target append-only, and each member whose attributed content changed is proposed,
    admitted by the proof once accepted, and verified; and an entangled chain clears through the refresh its stop names,
    whether that restack is clean or conflicts; and an entangled correction clears once set aside and re-applied on the
    top, the continuation re-entered (D4, D9).
16. A member correction runs from its approval through its acknowledgement and record commits to the review request,
    starting from the boundary publication actually writes, with no hand step; every refusal of substantive or ambiguous
    top movement is unchanged; and a fix response is acknowledged, and its replay accepted, after the selected member's
    base moved, while a consumption whose new diff base is not the member's recorded base still refuses (D8).
17. A published, unlanded non-terminal member whose restack onto a moved base conflicts reaches landing in either stack
    shape through one resolution and one consent — resolved in ARC's workspace and rerun on a registered stack, adopted
    through one exact resubmission on an unregistered one — with every path the resolution changed beyond the conflicts
    disclosed, a stale or altered resolution refused, and the member's prior review not carried: review readiness at
    landing asks for it again at the member's exact head. The selected review fix's consent and the native post-landing
    one disclose the same way (D9).
18. A first cut anchors every member on the newest base the top absorbed, so only the terminal ever carries an
    absorption merge. A fixture shaped like `4ae7872f35` — a merge of `main` into the top that conflicts on one member's
    path and departs from the mechanical merge on a lower member's path and on content the base added — rebuilds
    complete on both routes, with every departure in the member it belongs to and none in an authored commit whose
    member did not author it (D4).
19. A conflict composing a member — a correction beside or within a later member's version, or removing part of what it
    added — stops with nothing adopted and that member's resolution workspace prepared, and the continue after one
    resolution rebuilds complete, the terminal taking the top's version before publication and a recorded resolution
    taken again only for the identical composition. On the bound route a later member's resolved reapplication is
    admitted by the contribution proof and verified, its prior approval not carrying at landing, and a fold that would
    change a later member stops with nothing adopted, naming the split on the top where the selected member changed —
    which, reverted and re-applied in its two parts, rebuilds complete with each part in its own member — and the
    pending review-fix authority where it did not (D4).
20. Over a top that merged `main`, refresh planning, complete-remainder execution, and adoption without a selection
    admit the movement, its resolution disclosed, when nothing authored rides on it or no non-terminal member is
    outstanding, and otherwise refuse naming the commits, the paths, and both routes; delivery entry reads a top that
    only merged `main` as owing Candidate verification rather than as ambiguous (D9).

**Criterion 1 restates its predecessor.** The original read "without repeating member gates whose covered inputs
remain unchanged; changed gate definitions or other actual covered inputs prevent unsupported reuse." With per-member
gates removed there are no member gates to repeat and no gate definition to cover, so the clause is restated around
what the close actually does. Its two-clause structure — permissive and restrictive — is preserved. Criteria that
bound the retired gate-result record and its execution environment are gone with it.

## Scope boundary

**As re-scoped (2026-12-09).** This work unit owns: authoring and rebuilding a stack's members through the driver, and
its recovery ergonomics; the correction continuation's reach from an approved member fix to the rebuild; what
publication reads as verification and review closure; a stack member's review on the head-bound model, including a
member's review scope choice, the admission of a review fix that lands outside its finding's cited file, and a member's
disclosure at publication (admitted by the Owner, 8:36 am CT); the Candidate record's removal from the stack; the
admission of a consented conflict resolution when the base moves under a published stack, with its disclosure on the
selected review fix's and the native post-landing consents; the refresh arms' admission of a top's append-only
movement and delivery entry's reading of it; keeping the review copy out of members; and stating the covered-input
rule.

It does **not**: build an ARC constructor, attribute resolutions or reconstruct members; delete the inert projection
layer or make the host authoritative for stack order (`delivery-observe-attest`); make the top rewritable
(`history-policy`); design review itself — right-sizing decides how review works, and this unit applies it to a member;
design the format boundary (`store-format-boundary`); implement provider restacking; widen the repository-wide
integration lane; weaken review or gate obligations; rewrite public history; redesign Tier 2 membership or cost or
host and checkpoint authorization; own general recovery orchestration; audit every ceremony against the covered-input
rule; retrofit the boundaries the characterization found repeating; or set the size bound that calls for a stack
(`decomposition-doctrine`).

The held text's exclusions of review-fix authorization and consumption and of review policy are lifted for the three
admitted entries alone.

**As held on 2026-09-24.**

This work unit owns prepublication delivery authoring and recovery ergonomics, private candidate reconstruction after an
approved delivery-member fix and the correction continuation's reach from that fix to the rebuild, what publication
reads as verification evidence, the admission of a consented conflict resolution when the base moves under a published
stack, with the disclosure that also reaches the selected review fix's and the native post-landing consents, the refresh
arms' admission of a top's append-only movement and delivery entry's reading of it, preservation and reassessment of
evidence while private delivery preparation changes its observation window or exact targets, and stating the
covered-input rule and choosing its surface.

It does **not**: implement provider restacking; add a kind of public Delivery State write — the bound route's
rematerialization keeps making the writes it makes today, over a rebuilt suffix and a terminal that may carry a base the
top absorbed, widened only so that the first unlanded member's rewrite may advance the target append-only when the chain
re-anchors; change the published-side refresh path beyond D9's admissions; change review-fix authorization or
consumption beyond a fix response following the selected member's moved base; retire a pending delivery review-fix
authority; choose review policy or finding dispositions; widen the repository-wide integration lane; weaken review or
gate obligations; rewrite public history; redesign Tier 2 membership or cost, proposal-side review scope, or
host/checkpoint authorization; own general recovery orchestration; audit every ceremony against the covered-input rule;
or retrofit the boundaries the characterization found repeating.

Adjacent owners: `review-checkout-lifecycle` holds the frontline review path's ephemeral checkout; delivery's candidate
checkouts and resolution paths derive from plan identity and the residue reaper owns them — the resolution paths once D4
has it reap them — so neither is that work unit's. Refusal-remedy accuracy is execute-bound and routed as an Errand.
`review-signal-convergence` owns disposition supersession, which completes the remedy of the bound later-member stop
where the selected member is unchanged. Concurrent gate-process exhaustion remains with
`test-suite-contention-hardening`. The retired `wu-integration-target` projection and the late plan revision did not
create the plan-derived gate paths and are neither the cause nor the remedy.

## Coordination

**`review-orchestration-right-sizing`** decides how review works, and this unit applies it to a stack member. Its
Delivery Boundary routes here what a member keeps until this unit's move, six inbound entries and the hosted-read and
stop parts; its spec's review comes before those parts are designed here. Both units edit `strategy-integration`
§ Review Admission and Head Movement, and whichever lands second re-reads the other's text (§ D1).

**`store-format-boundary`** carries the version boundary's rules, extracted from `frontline-lane-removal` (the Owner,
7:56 am CT). § D12 waits for it in base, and every addition in § Stored formats lands as its rules expect.

**`delivery-observe-attest`** keeps the inert projection layer's deletion — lifecycle exclusion, the absorption and
adoption merges into the top, rematerialization's private namespace — and host-authoritative stack order, through an
inbound entry `project-manager.ARC` routed there on 2026-12-09. The driver it once named as its own is this unit's
(§ D10).

**`history-policy`** makes the top rewritable, which is what returns § D10's loss; `project-manager.ARC` reads the
driver's conflict count and brings it forward on the trigger § D10 states.

**`store-cross-call-sharing`** changes the fetch in `observeGitDeliveryLandingResult`; whichever lands second re-reads
the other.

**`decomposition-doctrine`** owns the size known at planning, and this unit owns stacked delivery for size found in
execution; its refresh re-points `delivery-native-stack-composition` to this unit.

**Route-outs.** Each names its receiver, how the receiver holds it, what the project loses, and when it returns.

- **Deleting the inert projection layer; host-owned order** → `delivery-observe-attest`. Held as: scope, by inbound
  entry. Loss until then: dead code stays; nothing a user sees. Returns: at its landing.
- **A rewritable top, members as interior refs** → `history-policy`. Held as: its purpose. Loss until then: per-member
  re-resolution, reduced by `rerere`. Returns: on the count's trigger.
- **CI on member pull requests** → Errand `cb29dc56`. Held as: ranked first-stack prerequisite. Loss until then: member
  pull requests draw no run. Returns: before the first stack.
- **The absorption written twice (the former D7)** → `delivery-observe-attest`. Held as: its deletion of absorption
  merges. Loss until then: duplicated code on the refresh path. Returns: at its landing.
- **The record-only convergence loop, its public `position`** → `delivery-correction-convergence`. Held as: its scope as
  re-cut 2026-09-22. Loss until then: mostly ends off the branch; the PM re-reads its size. Returns: at its re-scope.
- **`candidate-reroot-recovery-frame`'s subject** → `project-manager.ARC`, for the Owner. Held as: a retirement call.
  Loss until then: nothing; its record goes for every vehicle. Returns: at this unit's readiness.
- **Sequential landing's carry proof; a conflicting landing:** shipped as `1fac46e7bc` (2026-09-22) and as `61b433b995`
  with `4f7b8a3eb3` (2026-09-23). Nothing is routed.
- **Refusal-remedy accuracy beyond § D3** → no receiver found. The 2026-09-22 Errand capture is not in the personal
  inbox under that name on 2026-12-10, and no commit was matched to it. Loss until then: four delivery refusals whose
  remedy was missing or could not clear them, as read in September; some may since be fixed. Returns:
  `project-manager.ARC` says at readiness whether it ran; if not, it comes back to the Owner as a scope call.
- **A machine-resolvable gate command set:** shipped as the declared checks, `arc-checks.yml` and `arc check` (October
  2026). Nothing is routed.
- **`checkpointMovementCause`'s typed crossing** stays in § D3: right-sizing's spec leaves the reconcile planner
  that reads it as it is (`create-spec.RORS`, 8:56 am CT).

**Retired siblings.** `singleton-integration-continuity` dissolved at the storage re-cut: its storage-created items went
to `storage-seam`, its state vocabulary to `wu-lifecycle-state-model`, and two items to Errands; the singleton
integration tail it held is right-sizing's under the head-bound model. `review-checkout-lifecycle` no longer exists, and
the frontline lane whose checkout it held is removed by `frontline-lane-removal`; nothing routes there. The shipped
`review-signal-convergence`'s two seams lapse: the later-member stop whose remedy it completed went with the
constructor, and its review-gate rewrite is in base. `delivery-post-landing-conflict-recovery` and
`delivery-native-stack-composition` are shipped; § D9 supersedes the latter's 2026-08-26 "remain exact" for the three
refresh arms without a selection.

## Inbound dispositions

Proposed for the owner's pass at readiness; only the three admissions are the Owner's word so far.

- **Fold:** `5317dd5d` (member titles and bodies, criterion 28); `49d45483` (the first real hosted member admission
  and acknowledgement retry, with the first stack); `64e10f25` (the authoring generation on plans, an addition);
  `e0d8ddaa` (the bound reopen end to end on the store, criterion 29); `be3bf08d` (§ D13); `efacf5ba` and `34b2d81e`
  (§ D8); `ffb58c84` (this re-scope); `7e76ab20`, `3437fad3`, `9bc698b3`, `c0af2980` and `440a242b` (§ D11, § D6).
- **Admitted and folded** (the Owner, 8:36 am CT): `b082df4c` and `71f74dd2` (§ D11), `fc876e9d` (§ D8).
- **Dissolve with the move, verified against right-sizing's spec on 2026-12-10:** `1042abaa`, since a member on that
  model records no applicability selection, so no choice precedes an approved fix (its D1.15, D2.6); and `24b22b95`,
  since the Candidate response that read staged content goes and a member's response reads its head (§ D11). Until §
  D11 lands, both stand as described.
- **To take in at the owner's pass, from the personal inbox:** `5d14f833`, into § D11's hosted part, and `c5e5f26a`,
  beside `c0af2980` in § D11.

## What went at the re-scope

Dropped deliberately, each preserved at `8c43f7a7d` and in the store's history:

- **The constructor**, the old § The constructor and its six subsections: net-contribution recuts in one authored
  commit; the derived subject and byte-exact authorship; where the constructed chain lived and where construct ran;
  member boundaries as an operand, with the mixed-chain carry, the advance past carried commits and the hunk read;
  attributed resolutions and their departures; recorded resolutions keyed by three input trees; the overlap clearing
  and re-anchor; the later-member and entangled stops; the binding record and `construct --continue`; construct's
  workspaces; and the bound correction route's construct dispatch. The scratch model of its Git algebra is at
  `436218f2c` on `spike/delivery-rebuild-continuity-model`, which never merges and is deleted at archive. Its contract
  half survives in § D10.
- **The applicability sections**, "The applicability obligations, traced" and "Which projection arms reach the
  operator, and where": both rest on the effective Candidate target, which goes with the record.
- **D6's attestation read**, replaced by the head-bound read (§ D6).
- **The old § What the source shows.** Its findings 2 to 4, the eligibility close's analysis, are § D2's and carried
  by the spec. Finding 1, the authoring primitives, is the candidate pair the driver binds through. Finding 5, that
  delivery constructs no member commits and its contribution contract is tree-level, is in § What the store changed
  under the design. Finding 6, that no private pre-publication member namespace exists beyond the gate-paired
  candidates, still holds for the driver's checkouts; its 83M of working tree per member is the driver's cost too.
  The byte-oriented exec port it found mattered only for constructed commits, and went with them.
- **The old § Decisions.** Items 1 to 3 are § D1 to § D3; item 4 is under § Carried decisions; item 5's list was
  folded into the spec's § D2 at the time, except its promise about every non-current target, which goes with the
  record, and the removal of D7, which stands.
- **The goal set**, replaced by the Purpose and the success criteria.
- **The old Readiness's settlements**, the passes' settled items, every one of which concerned the constructor.
- **The readiness history** of passes three to fifteen, summarized under Readiness.
- **The re-scope map** of the morning of 2026-12-09, folded into the sections above.

## Evidence base

### Field incidents

- **2026-09-09** · `plan-segmentation`, the first stacked delivery after `delivery-native-stack-composition`

  Initial unpublished stack authoring had no typed constructor. Recovery required manually constructing normalized
  trees, excluding lifecycle and Candidate records, creating commits, lease-updating ARC-private refs, and
  repositioning detached gate worktrees before eligibility could be prepared again.

- **2026-09-09** · `plan-segmentation`

  The correction controller authorized a fix on the top authoring locus and told the session to cut the complete
  affected suffix, but exposed no typed operation that could construct it. On re-entry it dispatched
  rematerialization against the unchanged private candidate refs, which deterministically refused
  `completeness-mismatched`. That was the first of three stops, not the last. After the suffix was recut by hand, the
  re-dispatched rematerialization failed schema validation at its carry proof (`unrecognized_keys` on the
  coordinates it passed; fixed on `main` the same day in `d09ced5b8`), and past that it refused
  `contribution-diverged` at the **terminal** on exactly the work unit's eight lifecycle paths: the terminal is
  stored as the lifecycle-bearing top while its private candidate is lifecycle-normalized, and the carry proof
  compares them raw. The operator hot-patched the built bundle's proof to normalize, and only then did
  rematerialization settle and adopt (`010a219c96`); two later adoptions were composed by hand. So the bound
  rematerialization route has run end to end exactly once, on a hot-patched bundle. The terminal-proof defect was
  captured into `delivery-correction-convergence` and moves here (§ Coordination).

- **2026-09-13 – 09-14** · `evidence-applicability`, sequential landing and a correction after a base merge

  The top absorbed `main` twice while members were bound and unlanded (`4ae7872f35`, `d5be33aa07`), the second an hour
  before a reviewed member correction was absorbed (`3dd11fb8fe`). Between them, member 1 landed, and landing member 2
  needed a hand reconcile with the landed member 1 first (`ed59db877`): the landing's carry proof takes the plan's
  target as member 2's predecessor, and after member 1 lands that target is the landing merge, which carries `main`
  content member 2 never saw. Across the five stacks delivered so far (22 member requests), two merged `main` into the
  top while non-terminal members were bound and unlanded — three such merges in all — so a correction after a base merge
  is ordinary rather than rare.

  That hand reconcile also needed a conflict resolution: re-running its three-way merge conflicts on `run-errand.md`
  (both copies), `scripts/review-gate/status.ts`, and `review-fan-out-lifecycle.test.ts`, so member 2 was an unlanded
  published member conflicting with moved `main` — the case no refresh route admits. Classified the same way, 34 of
  about 93 delivery refresh and absorption merges recorded since 2026-08-28 carried a conflict resolution, most of them
  top absorptions.

- **2026-09-12** · `test-suite-right-sizing` delivery preparation

  `worktree.post_create` provisions ARC-spawned WU worktrees, but initial delivery authoring exposes plan-derived
  gate locators without constructing or provisioning those detached checkouts. Gates lacked `node_modules` during
  Tier 2, and a gate under the primary checkout's `.git` directory can silently resolve the primary checkout's
  dependencies rather than its owning WU's, making a test failure misleading.

- **2026-09-12** · `evidence-applicability` private delivery verification and review dogfooding

  Three connected evidence losses. One narrowly verified Candidate fix changed a private suffix and made every
  descendant member owe complete Tier 2 again. Eligibility preparation and close are separate observation windows,
  so a fresh preparation can retain the same exact member heads and trees while workflow continuity discards the
  completed gate results. And an authorized base reconciliation during prepublication had no Candidate-applicability
  route at that lifecycle stage, so `arc attest` called the delta unexplained and demanded a full new root.

- **2026-09-13** · `evidence-applicability`

  A chain rebuilt directly on current `main` prepared, then refused `completeness-mismatched` at close: two newer
  disjoint base PRs were present in the final member and absent from the top. Recutting on the top's existing base
  yielded `disjoint-ahead` with no overlapping paths and closed `eligible` without moving the top branch.

- **2026-09-13** · `evidence-applicability`

  Rebuilding three members (13 commits) took about 38 minutes end to end. The clean 13-commit rebase itself took
  under a second; the time went to semantic conflict resolution after an upstream test-file extraction, to finding
  post-cut changes that belonged in specific members, and to two complete sets of three Tier 2 gates spent on the
  wrong-anchor preflight gap.

The 2026-09-13 anchor incident is the load-bearing one: anchor selection must preserve that successful path rather
than force a base merge.

### Characterization ledger rows

Four rows in `notes-concurrent-integration-characterization.md` name this work unit as owner. Read them before
designing against this surface.

- **Eligibility window, disjoint base movement.** The close refuses `source-moved` carrying
  `nextAction: reprepare-delivery-eligibility`, after the entire window has been proved intact. A third case
  establishes the gates are not what is refused: a mechanical close taking no gate results returns a result
  byte-identical to the publication close that validated two passing ones. Classified `redundant ceremony`.
- **Materialization window, disjoint base movement.** Classified `tolerates` and **deliberately unpinned** so
  neither resolution of open decision 2 is prejudged.
- **Delivery authoring, disjoint base movement.** Preparation returns `prepared`, then close refuses
  `completeness-mismatched` — on a fact preparation already held. The reason also follows what the base change
  touched rather than what the operator did: the same recut after a base advance that adds a path returns
  `completeness-invented`, because production takes dropped, then invented, then mismatched in that order.
- **Rematerialization, base movement under a bound plan.** Its typed result is identical to the authoring cell's,
  proven by a third case comparing them equal. One reason code covers two opposite conditions, carries no
  direction, and names neither remedy.

Two further observations bear on the design. The delivery shape narrows a refusal and never a tolerance, so it is
visible only where the singleton path would have stopped — the residual scope is invisible on tolerant results,
which is why the checkpoint's advisory can read "Merge the base before continuing edits on those paths" on the very
result that just admitted a reviewable path. Making the residual scope legible in the payload is the design
response; which component composes the message is the open half, and the message itself is the Errand's.

### Pinned probes

Three probes hold this boundary's behavior as it stands. They **pass today** and the suite is green; each fails the
moment the behavior changes, printing the sentence that names what the probe was waiting for and its exact
replacement. Retiring them is in scope rather than a regression — a fix here cannot merge while one is red, and
each is a single `expectPinnedObservation` call to replace. They retire independently, one per boundary, which
constrains how the stack is cut: a deliverable that changes one boundary retires that boundary's probe in the same
landing.

1. `delivery-window-base-movement.test.ts` — "discards them when the base advances on a path no member touches"
   (D2).
2. `delivery-rebuild-base-movement.test.ts` — "admits a chain recut on the moved base, then refuses it after the gates
   would have run" (D3). Its awaited shape is preparation refused and the close not reached, which D3's prepare-side
   anchor refusal produces. The gate cycle its text cites leaves with the D1+D2 member, and the shape still holds
   without it: whether the chain is on a base the top contains is decided from two heads prepare already has, so there
   is nothing for a window to observe. An ordinary assertion beside it — the same recut with the base adding a path
   rather than changing one (`delivery-rebuild-base-movement.test.ts:103`) — flips with it to preparation refused, since
   the anchor read does not depend on what kind of change the base made.
3. `delivery-rebuild-base-movement.test.ts` — "refuses the unchanged private candidates once the correction lands
   on the top" (D4). Its awaited shape is a _close_ result carrying a new `rebuild-required` reason, not the
   prepare-side refusal probe 2 awaits — the stale arm upgraded, naming the rebuild owed. A D3 that only enriches
   the `completeness-*` payload leaves this probe green and unretired.

A probe that instead reports "the held result no longer describes what happens, and the awaited one has not arrived
either" has found behavior neither shape names. That is a finding, not a retirement.

## What the characterization did not cover

Its enumerated first matrix spans **base movement only** — boundary by movement kind — and its boundary list did
not include delivery authoring or rematerialization at all. So the authoring half of this surface was never probed
by it, and head movement, merge-base cardinality, and ceremony-concurrent writes were outside the axis entirely. A
second matrix covering those axes was added after this work unit's stub was written; read its ledger rows rather
than treating the first matrix's `tolerates` verdicts as coverage of this surface.

---
