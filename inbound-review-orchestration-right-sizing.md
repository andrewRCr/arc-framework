# Inbound

## Inbound

### `[ ]` **Retire superseded private Frontline response authority without losing its audit trail**
- _WU_Target:_ `review-orchestration-right-sizing`
- _Created:_ `2026-09-16`
- _Id:_ `0811a49e`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Observation:_ An older private M2 Frontline disposition record retained `candidate: null`, an approved
  `fixAuthorization`, and no fix response after the exact approved fixes landed in commit `73cb57cf6` (which names
  disposition set `sha256:96525f1a4b08dbe78ecea66a898b47fbce7a81714eceb97e6bbc0f80870ccfe0`) and a
  later Candidate root was attested. `delivery entry inspect` still selected that stale record as pending delivery
  correction and refused `review-fix-response-invalid`, blocking publication before push. New private-member
  Frontline responses carry Candidate binding, but old repository-common records can remain live indefinitely.

- _Approach:_ fold into the existing terminal ownership and collection design. Define a typed, monotonic
  supersession or retirement path for an approved private Frontline fix whose exact disposition is proved landed
  and covered by a later Candidate; preserve the original evidence for audit and fail closed when proof is absent.
  Do not silently filter all Frontline fix authorizations or rely on manual removal from the active evidence
  namespace. Cover prepublication-to-integration entry with a stranded legacy record and a still-pending fix.

- _Field workaround:_ after proving the exact disposition-set commit is an ancestor of the WU head, the old record
  was moved byte-for-byte to Git-common `review-gate/quarantine/` (SHA-256
  `049c7d47b4b651e5babdd3052be5cb79193985c10321a45805c0cc900162529f`); typed entry then returned
  `validate-canonical / validate-eligibility`. This is recoverable operational quarantine, not the design.

- _Recurrence:_ During public M2 correction verification, a second, Candidate-bound private Frontline disposition
  (`sha256:7285138c757d088f121b6900622280d56d3874bfeb29a14b40ef3412c0028133`) remained unanswered even
  though its exact fix commit `df32ad3bc` was an ancestor of the current WU head. The acknowledgment treated it and
  the current attested-local M2 disposition as two live responses and refused `review-fix-response-ambiguous` at
  Delivery State revision 30. Extend retirement through public correction acknowledgment; prove supersession before
  excluding old authority, while preserving the current response and the audit trail.

- _Recurrence workaround:_ the old record was moved byte-for-byte to Git-common `review-gate/quarantine/` (SHA-256
  `acb85cf0cb44dd95258de4d776ec8d9b3e098f9465e9663d8ab054e2a7be7e9c`); the typed acknowledgment then
  consumed the current local fix authorization and cleared pending verification at Delivery State revision 32.

- _Captured during:_ `evidence-applicability` delivery publication, 2026-09-13.

### `[ ]` **Include carrier-native review blockers in integration readiness**
- _WU_Target:_ `review-orchestration-right-sizing`
- _Created:_ `2026-09-16`
- _Id:_ `3338762c`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Observation:_ the final `plan-segmentation` checkpoint reported `ready`, green checks, and both delivery-member
  reviews discharged, but GitHub rejected the exact-SHA merge with HTTP 405 because CodeRabbit still had a formal
  `CHANGES_REQUESTED` review. The underlying findings had already been corrected or explicitly owner-rejected;
  clearing the stale host review still required manual provider inspection and dismissal. ARC's machine-evidence
  surface omitted the blocker entirely.

- _Direction to settle:_ make final readiness observe carrier-native required-review and conversation state in
  addition to ARC lane settlement. Return a typed blocker with exact host loci, and decide explicitly whether an
  owner-accepted disposition may compose a bounded dismissal into the approved settlement plan or must surface a
  separate host action. Never auto-dismiss an unmatched or undecided carrier finding.

- _Captured during:_ `plan-segmentation` terminal integration, PR #580, 2026-09-09.

- _Additional evidence during:_ `test-suite-right-sizing` native landing, PRs #605–#609, 2026-09-12. ARC
  reported all six member reviews discharged and prepared the five-member atomic effect after readiness checks,
  but GitHub's async merge failed: `1 review requesting changes by reviewers with write access.` PR #606 retained
  a CodeRabbit `CHANGES_REQUESTED` review on an older head after its exact-head Owner-accepted terminus. Dismissing
  only the latest stale review (ID `5188891084`) cleared the host block; ARC had already proved no landing and
  cleared the failed reservation. The pre-native readiness gap costs a failed effect and a second attended interlock.

### `[ ]` **Require delivery evidence beyond review-surface separation**
- _WU_Target:_ `decomposition-doctrine`
- _Shapes:_ `Where stacked delivery ends and decomposition begins: what warrants a delivery-plan candidate`
- _Created:_ `2026-09-16`
- _Id:_ `5796e031`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Observation:_ `assess-boundary-fit` permits an independently reviewable surface to trigger a delivery-plan
  candidate, while integration doctrine defines delivery members as independently landable merge boundaries. In
  `plan-segmentation`, two coherent review surfaces became two members, improving reviewer attention but doubling
  per-member review and landing overhead even though one hosted change request could carry the combined diff.

- _Approach:_ make review-only separation prefer review chunks within one merge boundary. Require a delivery-plan
  candidate to establish a coherent intermediate landing plus a material merge-topology benefit such as dependency
  ordering, rollback value, distinct ownership, or a review-carrier limitation. Decide whether canonicalization
  should revalidate that stronger evidence when planning records only independent reviewability.

- _Files:_ `assess-boundary-fit.md`, `review-chunking.md`, `strategy-integration.md`, and delivery-plan authoring and
  canonicalization surfaces as the resulting policy requires.

- _Captured during:_ `plan-segmentation` pre-publication review, 2026-09-08.

### `[ ]` **Carry explicit whole-target review scope through delivery-member admission**
- _WU_Target:_ `review-orchestration-right-sizing`
- _Created:_ `2026-09-16`
- _Id:_ `b082df4c`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Observation:_ delivery-member status currently turns changeset-size attention directly into chunked scope,
  which can exclude hosted sources and select delegated local review even when the Owner would choose coherent
  whole-target review. Unlike the ordinary command path, delivery has no exact-target Owner selection to persist
  and replay through status and admission.

- _Approach:_ design the authority, persistence, stale-target invalidation, and source-capability behavior for an
  explicit whole-target delivery-member choice. Preserve review obligations, convergence evidence, pass ceilings,
  and fail-closed admission; scope choice must not become review exemption or extra-pass authority.

- _Field evidence (2026-09-12):_ private prepublication admitted a default whole-target Frontline run over an exact
  13,381-line delivery member even though the existing sizing resolver returned `consider-chunks`. The workflow
  instruction was bypassable because neither prepublication policy nor `review frontline run` requires the sizing
  result or an exact-target scope decision. The run timed out once, then consumed a second provider invocation before
  the oversized target was recognized. The interim Errand **Guard delivery-member scale before expensive verification
  and review** adds a workflow stop; this WU should consume that field evidence and replace the prose-only rail with
  typed admission shared by private prepublication and public delivery status.

- _Field evidence (2026-09-12):_ private prepublication then selected `standard / chunked / delegated-agent` for an
  exact member and returned `ready / local-prepare`, but supplied no local-review admission. Passing the selected
  private member head to `arc review local prepare` refused `delivery-member-unbound` because authority resolution
  recognizes only an already-public Delivery State member. The required review could run only outside the durable
  local-review operation, leaving exact-target Owner acceptance as the remaining typed terminus. Add a private-plan
  admission carrying the selected deliverable, base/head coordinates, Candidate binding, scope, and source so the
  policy's advertised local action is executable before publication and stale replay still fails closed.

- _Files:_ delivery status composition, delivery local-review admission, governing preparation/integration
  workflows, and end-to-end fan-out coverage.

- _Captured during:_ `planning-grooming-review-exemption` Errand routing follow-up, 2026-09-07.

### `[ ]` **Collapse approved review correction into one resumable action**
- _WU_Target:_ `review-orchestration-right-sizing`
- _Created:_ `2026-09-16`
- _Id:_ `6b83a3b1`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Observation:_ One verified finding plus one directly related CI-matrix omission on PR #561 required separate
  proposal materialization, conversational approval, canonical approval replay, clean-old-head authorization,
  fix restoration, verification, persistence, hosted settlement, and review rerouting. The authorization record is
  valuable; requiring the caller to reconstruct and sequence every internal state transition made the orchestration
  substantially longer and more failure-prone than the correction.

- _Approach:_ preserve explicit Owner approval, the immutable old target, single-use fix authority, verified new
  target, and provider settlement, while letting one durable operation reference drive the approved
  fix/verify/persist/re-enter cycle. The caller should supply only judgments and actual verification evidence, never
  replay canonical records or maintain controller state in prose.

- _Interim extraction:_ ready-to-submit approval and continuation actions remain with the pulled-forward Errand;
  this WU owns any semantic reduction of phases, clean-tree policy, or review retrigger authority.

- _Additional evidence:_ PR #575 completed a hosted pass against its originating exact head after the local branch
  had already advanced. The stale-target guard correctly refused to ingest that result as current-head evidence,
  but no continuation exposed the concluded old-head findings for response and settlement. Two unresolved hosted
  conversations remained invisible to ARC progress until the host rejected the final merge release.

- _Fold-in:_ preserve stale-target refusal for current-head clearance while making a concluded pass inspectable and
  settleable against its originating target, and surface unresolved earlier-target conversations before merge
  release. The caller should not need provider API archaeology to recover a completed review result.

- _Captured during:_ `batch-execute-bound-marking` review correction, PR #561, 2026-09-07.

- _Additional evidence captured during:_ `serialize-subprocess-heavy-local-test-tiers` review correction, PR #575,
  2026-09-08.

### `[ ]` **Conserve Errand scope across successive review corrections**
- _WU_Target:_ `review-orchestration-right-sizing`
- _Created:_ `2026-09-16`
- _Id:_ `a86947b2`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Observation:_ PR #584 began as a determinate Errand, then successive complete review passes expanded its
  correction chain into seven review-driven commits across 13 files and roughly 900 added lines. The findings exposed
  adjacent arms of one delivery-recovery state machine piecemeal, so individually plausible fixes accumulated new
  reservation state, recovery, rematerialization, workflow guidance, and tests without an explicit Work Unit boundary
  decision. Review thereby became an ungoverned substitute for design and scope-amendment discipline.

- _Approach:_ establish an Errand scope-conservation boundary in review response. When a proposed disposition crosses
  the Work Unit floor through a new architectural concept, multi-seam protocol design, material scope expansion, or a
  growing correction chain, stop before fix authorization and require an explicit choice: reject it as outside the
  Errand's responsibility, defer it durably to an existing or new Work Unit, or promote the Errand and establish or
  amend a design and scope guard before resuming. Surface repeated complete passes, cumulative review-driven delta,
  and cross-seam growth as escalation evidence; do not reduce the judgment to a line-count or file-count threshold.

- _Scope:_ compose with the target Work Unit's existing Owner-accepted Errand terminus and resumable stacked correction
  loop. Preserve review's ability to correct a bounded Errand within its existing concern, and treat successive passes
  discovering adjacent protocol arms as a whole-contract coverage warning as well as a scope signal.

- _Captured during:_ `review-signal-convergence` Member 5 adversarial verification, from live PR #584 evidence,
  2026-09-10.

### `[ ]` **Admit review fixes that correctly land outside a finding's cited file**
- _WU_Target:_ `delivery-review-fix-locus-applicability (provisional)`
- _Created:_ `2026-09-16`
- _Id:_ `fc876e9d`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Observation:_ A PR #609 finding cited `.github/workflows/ci.yml:345`, but its approved correction belonged
  in the shared CI budget reporter and its unit test. The stacked-delivery authoring rebind refused
  `authoring-rebind-finding-path-missing` because no changed path equaled the cited workflow file. A truthful
  workflow comment about the new warning was added to satisfy that file-presence check; the actual behavioral
  fix and tests were already committed. The current check proves path overlap, not correction relevance.

- _Approach:_ preserve the exact approved finding, authoring locus, and changed-head checks while allowing a
  source-verified cross-file fix. Assess whether the normal path can establish a bounded relationship from
  changed files and approved disposition evidence, or whether an explicit Owner/operator override should
  authorize the nonlocal correction. Any override should name the exact finding, changed paths, and head
  rather than silently disabling the guard.

- _Boundary:_ delivery review-fix admission only; do not relax review finding provenance, disposition approval,
  or general delivery-member authoring scope.

- _Captured during:_ `test-suite-right-sizing` member 5 correction, PR #609, 2026-09-12.

### `[ ]` **Give exact Errand targets an Owner-accepted review terminus**
- _Created:_ `2026-09-07`
- _Id:_ `df71b130`

- _Routed from:_ `USER-INBOX § Errand`, housekeep execution recon (2026-09-07); promoted when the attempted
  pull-forward crossed the design floor.
- _Concern:_ an ordinary Errand can retain exact-head review progress but has no typed way for the agent to
  recommend that further frontline or standard review is disproportionate and for the Owner to accept that
  residual risk. The existing terminus is inseparable from a delivery member's Candidate boundary. Correct Errand
  support therefore has to settle strict identity and canonical-target binding, portable versus local authority,
  replay and invalidation, and resumable completion; a workflow-only conversational bypass would preserve the
  brittleness this mechanism is meant to remove.
- _Fold-in:_ emit one submit-ready, lane-specific recommendation bound to exact Errand key, claim, branch, base,
  head, review progress, and rationale; accept only explicit Owner judgment; invalidate every material movement;
  resume the accepted operation by reference; and preserve accepted risk as distinct from provider clean or
  convergence. Coordinate provider-neutral native-review dismissal with `review-source-authority`'s existing
  hosted-blocker concern rather than duplicating that authority design here.

### `[ ]` **Define terminal ownership and collection for review evidence**
- _Created:_ `2026-08-22`
- _Id:_ `0151bc32`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-08-22); captured during `decompose-extraction`
  integration checkpoint recovery.
- _Concern:_ repository-common disposition records and their operation, outcome, and source evidence have no
  terminal ownership boundary. Already-landed residue survived a development schema change and blocked an unrelated
  Candidate because integration parsed the entire evidence directory before lineage scoping.
- _Immediate extraction:_ an Errand isolates unrelated malformed residue while preserving strict failure for
  evidence named by the current Candidate or Errand.
- _Fold-in:_ decide which review records remain live through settlement and replay, when terminal paths collect
  them, and how development-only schema changes reset the repository-common state without compatibility readers.
  Keep the records storage-agnostic per ADR-035 Decision items 1 and 5. Do not widen the managed-document WU into
  a second review-orchestration owner.

### `[ ]` **Give review-lane doctrine a strategy home**
- _Created:_ `2026-08-22`
- _Id:_ `bb743704`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: review-orchestration-right-sizing`), housekeep drain
  (2026-08-22).
- _Concern:_ no adopter-facing strategy owns review architecture, so obligation, applicability, findings,
  clearance, lane precedence, and carrier ranking land wherever a Work Unit happens to need them. The recurring
  principle that review applicability follows covered semantic content rather than head movement likewise has no
  durable strategy home.
- _Fold-in:_ decide whether the review cohort should mint a review-architecture strategy and charter it against the
  integration strategy. Own placement and charter here; preserve the cohort members as the doctrine's substantive
  sources rather than re-authoring them in this WU.
- _Split:_ `review-coverage-cadence` authors the review-pass model's section — pass, fix check, cap, convergence,
  re-inspection, and cadence, shared by code review and adversarial review — and mints the strategy that holds it if
  none exists yet. This entry keeps the placement charter and the rest of the doctrine.

### `[ ]` **Prune the interlock, status, discharge, and Candidate surfaces against their live readers**
- _Created:_ `2026-08-20`
- _Id:_ `f56a55af`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: review-orchestration-right-sizing`), housekeep drain
  (2026-08-20).
- _Concern:_ the checkpoint carries hard-coded-clean signals and a permanently-null extension slot while omitting
  review facts prose must remember; status duplicates host reads; hosted discharge is checkout-local despite host
  evidence; Candidate stores a large per-path manifest over facts Git already carries; three wait policies diverge.
- _Fold-in:_ compose only variable signals and required review facts, collapse host reads, prefer host-observed
  discharge, re-encode Candidate subject identity proportionately, and state one bounded-wait policy. Consume
  `host-policy-evidence`'s truthful host-read shape rather than pruning correctness work into this WU.

### `[ ]` **Make the review-exempt route reachable from caller-held facts**
- _Created:_ `2026-09-07`
- _Id:_ `5d1d57d6`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: review-orchestration-right-sizing`), housekeep drain
  (2026-09-07); captured during `delivery-native-stack-composition` dogfooding.
- _Concern:_ the review-exempt fast path exists behind internal schemas and projections that ordinary workflow
  callers cannot compose without source archaeology.
- _Fold-in:_ preserve strict exemption authority while reducing the route to discoverable caller-held facts and a
  typed refusal when the exemption does not apply.

### `[ ]` **Treat stacked review correction as one resumable control loop**
- _Created:_ `2026-09-07`
- _Id:_ `efacf5ba`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: review-orchestration-right-sizing`), housekeep drain
  (2026-09-07); captured during `delivery-native-stack-composition` dogfooding.
- _Concern:_ review correction across a delivery stack repeatedly re-enters member selection, reviewability,
  response, verification, and progression as separate ceremonies, losing the active correction position and
  multiplying manual reconstruction.
- _Fold-in:_ compose one resumable correction loop with an explicit member-reviewability checkpoint and typed
  continuation. The `tier1Reuse` vocabulary cleanup is extracted as an Errand; local-coverage truthfulness remains
  with `review-signal-convergence`.

### `[ ]` **Retire a retained attempt when a later clean pass proves complete residual coverage**
- _Created:_ `2026-09-07`
- _Id:_ `cb00f1db`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: review-orchestration-right-sizing`), housekeep drain
  (2026-09-07); captured during `delivery-native-stack-composition` dogfooding.
- _Concern:_ retained attempts remain live even when a later clean pass can prove it covered their complete
  residual, leaving redundant review state to settle manually.
- _Fold-in:_ define the proof and terminal collection boundary for safe supersession without converting temporal
  sequence into an ungrounded assumption of coverage.

- _Folded in:_ field evidence from "Add complete-review supersession evidence to review orchestration", routed from
  `USER-INBOX § Work Unit`, housekeep drain (2026-10-09). Its bounded repair ran as the Errand "Let a later complete
  clean review supersede earlier coverage decisions" and landed (#798); what follows is the policy evidence that stays
  here.

    - _Observation:_ PR #790 completed a clean whole-change Codex pass 2 at
      `e478b13646f6510b62fbfc017a781a7fdc3139da`. Its only subsequent content change was a checked 37-line completion
      entry at `de63887a56ea7d90b464411ab126499e70c9fa4d`. ARC nevertheless requested applicability authority first for
      pass 1 at `c40d5bf3c8b68b21b118bf9c547b60768166c44d`. After that approved choice committed as
      `c07bc68f8563d37da3af3c5cf5b1d44e2fd954a5`, status requested a second choice for pass 2. The second residual
      contained only the same completion entry and the native record of the first choice. This imposed two attended
      choices and record commits after one complete clean review, without intervening implementation changes.

    - _Source:_ At runtime source `31af4fd168c64181ffb3249bae21ea5cac8da4d8`, `projectEarlierReviewApplicability`
      projects every retained producer; `projectHostedReservationDischarge` selects the first stopped applicability
      among historical complete attempts before selecting applicable terminal coverage. Equivalent-residual batching
      only combines equal residual classes, so the older implementation residual and newer completion residual surfaced
      separately. The native carry across each selection's own record commit worked for the first choice.

    - _Direction:_ A later qualifying complete review of the same Candidate and lane should supersede earlier coverage
      authority. Preserve earlier findings and response or settlement history without requiring separate applicability
      approval for every superseded producer. Let proved coverage, rather than temporal order alone, establish the
      supersession; a bounded supplemental review supplies only its covered scope.

    - _Verification boundary:_ Characterize complete-clean pass 2 followed by a completion-only change and a selection
      record commit; prove the latest review alone supplies the current coverage judgment. Also retain material
      unresolved findings and fail closed for missing, partial, or mismatched coverage.

    - _Further field evidence (2026-10-03):_ After both applicability choices were recorded and review status was
      settled, the approved generated-ROADMAP base repair advanced PR #790 to `028fde519411f8feb85170b6f8de6b0a69e0bd3f`
      against `e418f7c7e40e745ad26a2c4bc42f2ecf63b50f27`. The contribution patch stayed byte-identical apart from ROADMAP;
      its sole ROADMAP difference from the new base was the WU row's Active-to-Integrating state and table padding.
      Restoring the exact public boundary after the separate convergence-attestation defect exposed another Owner
      applicability stop for pass 1, still preceding the complete clean pass 2. ARC reported `interaction`,
      `judgmentRequired: false`, and only ROADMAP in `paths`, while offering `covered` or `review-required` anyway.
      Current required CI was green, base movement disjoint, and substantive overlap absent. The new choice remained
      pending at capture. This is further evidence that superseded coverage authority and machine-classified generated
      effects expose repeated attended decisions; it does not establish that any additional hosted pass ran.

    - _Coordination:_ The stored record's head movement is already in the state-storage register. This capture concerns
      which review remains authoritative and how many decisions orchestration exposes, beyond storage placement.

    - _Captured during:_ `spec-reader-standard` integration, PR #790, 2026-10-03.

### `[ ]` **Let project policy set the review floor for documentation, and let an Owner waive a recommended pass**
- _Created:_ `2026-09-30`
- _Id:_ `bda801cf`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: review-orchestration-right-sizing`), housekeep drain
  (2026-09-30); captured during `land-storage-direction-record` Errand, 2026-09-24.
- _Observation:_ ADR-035 and its two analyses landed as an Errand (PR #706, 2026-09-24) with no review, by Owner
  decision. The planning-grooming exemption refused them (`non-planning-change`): ADRs and analyses are not plain
  planning artifacts. Self-owned routine documentation then routes to `standardReview: recommended`, and a
  `design-authority` judgment would promote it to `required` with a `full-final` retrigger. Project routing policy
  can only promote (`applyProjectPromotion` in `routing.ts`, deliberately promote-only), so no project can relax
  that floor. On a solo repository there is no second reviewer, and `run-errand` had no route for the Owner's
  decision: its Owner-directed review stop presumes at least one completed standard pass. The merge proceeded on
  explicit Owner acceptance at the integration interlock, disclosed as crossing that guard. `arc review status`
  read `review-required` ("No standard review is recorded for this Errand head") with no obligation level.
- _Approach:_ make review of ADRs, analyses, research, and planning artifacts project policy. ARC's default should
  not force it; a team that wants it opts in. Engage the recorded rationale for promote-only routing before
  relaxing it. Extend the Errand Owner terminus (sibling entry "Give exact Errand targets an Owner-accepted review
  terminus") to a zero-pass waiver of a `recommended` obligation, recorded as accepted residual risk and kept
  distinct from a provider-clean result. Have `arc review status` report the routed obligation rather than
  `review-required` for every unrecorded head.
- _Boundary:_ ADR-035 takes planning state off code branches, which removes most planning artifacts from PR review
  on the default backend. ADRs, analyses, and research stay tracked (its item 3), so this survives the storage
  program.
- _Recurred:_ `state-storage-register-batch-2` Errand (PR #742, 2026-09-29) — register rows plus an ADR-035
  amendment, refused as `non-planning-change`, merged on Owner acceptance at zero passes composed by hand at the
  integration interlock; `arc review status` again read `review-required` with no obligation level.
- _Recurred:_ `state-storage-register-batch-3` Errand (PR #743, 2026-09-29) — register rows plus ADR-035 and
  ADR-022 amendments, the same refusal, merged on Owner acceptance at zero passes; `arc review status` read
  `review-required` with no obligation level.
- _Recurred:_ Errand `prepare-underwrap` (PR #972, 2026-10-13) — a whitespace-only rewrap of one workflow paragraph
  routed to `standardReview: recommended` (`reviewed-routine-documentation`). The Owner asked to skip review, but the
  driver refuses a standard-lane `invocation: { mode: "skip" }` (`review-policy-driver.ts`) and `run-errand`'s
  Owner-directed review stop needs a completed pass, so one Codex pass (clean) was spent rather than the guard crossed
  at the interlock. The verdict never blocks on `recommended` (`core/verdict.ts`); what is missing is the Owner's typed
  waiver. Routed from `USER-INBOX § Work Unit`, housekeep drain (2026-10-15).

### `[ ]` **Hold the adversarial-pass recording verb to one call**
- _WU_Target:_ `review-orchestration-right-sizing`
- _Created:_ `2026-10-03`
- _Id:_ `86a2b659`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-03).


- _Observation:_ `spec-storage-contract.md` D5 makes each adversarial pass a review record from the storage flip and
  bounds its recording: one verb call at the disposition approval, whose input is the evaluator's report in the
  adversarial-review method's shape plus one disposition and account per finding. The CLI derives the artifact
  versions, pass number, and lineage itself, publishes its input schema, and refuses malformed input naming the
  expected shape, so no session hand-builds an identifier, writes a request file, or reads source to record a pass.
  The records share the review gate's record shapes, never its operation machinery. Today's review recording is
  slower than writing a Markdown file, and an agent that cannot find a request's shape repeats commands or reads
  source.

- _Approach:_ when right-sizing review recording, keep the pass-recording verb inside that bound, and measure the
  calls and wall-clock time a pass's recording takes against appending to a file.

- _Captured during:_ `storage-contract` create-spec, 2026-10-01.

### `[ ]` **Render agent-composed finding reports CLI-side, as code review's already are**
- _Shapes:_ `the held entry "Hold the adversarial-pass recording verb to one call" — the CLI surface planning and`
- _Created:_ `2026-10-11`
- _Id:_ `438f2bfe`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: TBD`), housekeep drain (2026-10-11).

  verification passes record through, beside which a render verb for their finding reports would sit.

- _Observation:_ `arc review respond -` renders code review's disposition report and evidence text, but planning and
  verification passes under `adversarial-review`, and author self-review, have the agent compose the same report by
  hand from the `disposition-report` method's Markdown shape — ordering, labels, grade symbols, and separators
  included. That is the tension `strategy-procedure-evolution` Principles 1 and 6 name: a Markdown template is
  untestable, and the agent evaluates a deterministic ordering. The `disposition-report-scan` Errand concentrated the
  shape in one method, so a later compile has one site to replace, and pinned it to the renderer with a parity test.

- _Approach:_ a neutral render verb that takes the agent's typed finding judgments — title, issue, action, detail,
  verified grade, verdict, disposition, open questions, locus, verification references — and returns the report and
  evidence texts, reusing the code-review renderer's core. Keep it free of code-review records and response machinery,
  which the archived `review-signal-convergence` decision bars planning review from acquiring: the input is
  caller-supplied, not a durable producer result. Once it ships, the method's shape block documents the verb's output
  or is generated from it (Principle 4).

- _Captured during:_ `disposition-report-scan` Errand, strategy check before commit, 2026-10-10.

### `[ ]` **Admit the fix-check finding sets, rounds, and finding origin in the adversarial-pass record**
- _WU_Target:_ `review-orchestration-right-sizing`
- _Created:_ `2026-10-03`
- _Id:_ `11aa9224`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-03).


- _Observation:_ `storage-contract` D5 makes each adversarial pass a review record, recorded in one call at the
  disposition approval. `grounded-planning-review` puts the fix check's finding sets beside a pass's own, approved
  after the pass's disposition and possibly over several rounds, each round with its own reviewed version. Each
  finding's account also names its origin — a previous pass's fix or a fix-check repair — and each fold carries a tag,
  local correction or new design. The entry also lists the corrections the author's own grounding of its folds made,
  after the pass and after each round. Today these are sections of the pass's `ADVERSARIAL-PASSES.md` entry.

- _Approach:_ either the record schema admits the fix-check sets, with rounds, origin, fold tags, and the author's
  corrections, or recording moves to successor launch; decide beside "Hold the adversarial-pass recording verb to one
  call".

- _Captured during:_ `grounded-planning-review` draft-design close, 2026-10-01 (draft at `725ddeaa9`).

### `[ ]` **Make settled singleton integration a short, measurable path to merge**
- _Shapes:_ `the buffer entries "Collapse approved review correction into one resumable action", "Prune the`
- _Created:_ `2026-10-09`
- _Id:_ `dc028077`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).

  interlock, status, discharge, and Candidate surfaces against their live readers", and "Treat stacked review
  correction as one resumable control loop" — the normal-path budget they settle together.

- _Product assessment:_ An ordinary integration should let the Owner understand what remains and make the meaningful
  risk and merge decisions. Requiring them to manage retained producers, record persistence, repeated applicability,
  and publication repair makes the product expensive to use even when the implementation is ready. This is a likely
  adoption blocker, not merely documentation polish. Assess the successful normal path separately from defects.

- _Additional field evidence (2026-10-05):_ PR #813 retained one clean whole-target hosted Codex review through the
  Owner's covered selection. Completion text and the managed applicability record still produced two post-review
  commits/pushes and fresh CI cycles. The final checkpoint then stalled before a verdict in lifecycle reading.
  Its bounded diagnostic made 5,699 Git calls in 30 seconds. The immediate rescan repair is a separate position-1
  execute-bound Errand. This session also used the documented manual archive bridge in isolated PR #814 because
  primary was occupied. Both PRs merged. Preserve the checkpoint failure as unavailable evidence, not clean.

- _Liveness assessment:_ Review waits have bounded calls and attention thresholds, but this checkpoint supplied no
  progress, deadline or usable cancellation handle. Assess an observable, bounded read/continuation boundary that
  survives storage cutover; do not duplicate the temporary backend repair or treat a timeout as merge clearance.
  Separate machine delay from attended decisions. The agent also waited too long before bounding diagnosis and
  asking for the bridge continuation; that execution mistake compounded the product's opaque wait.

- _Post-mortem:_ `postmortems/2026-10-05-artifact-editor-handoff/POST-MORTEM.md`, kept outside the repository, records
  outcomes, witnessed failures, ownership and avoidable execution costs. Reassess the successful path after storage
  cutover; branch-carried record commits and the two-PR archive bridge already belong to the storage program.

- _Field evidence:_ PR #790's complete hosted Codex pass 2 returned clean at `e478b13646f6510b62fbfc017a781a7fdc3139da`
  on 2026-10-04 at 00:56:03 UTC. The approved final head `ce04ece722980873628ca26e94624b4a5fcd91b7` merged at
  02:32:53 UTC, 96 minutes 50 seconds later. The six subsequent first-parent commits comprised completion content,
  two applicability records, one base merge, convergence evidence, and a publication record; the nine reviewed
  implementation sources and their projections remained unchanged. That elapsed interval includes diagnosis,
  discussion, and Owner response time and is not an estimate of wholly avoidable ceremony. Native review completion,
  immutable targets, explicit dispositions, required checks, and exact-head merge authority remain valuable.

- _Structural cost:_ The shipped integration workflow settles hosted review before composing completion content,
  then pushes a different target and resolves applicability. Its final checkpoint is also the first permitted base
  mutation point. These are deliberate sequencing rules, not symptoms of the three queued defects. They add late
  residuals and serial waits. Separate status, attestation, publication, persistence, push, reconciliation, and
  checkpoint calls expose machine bookkeeping to the executing agent; the session compounded that cost by turning
  too much bookkeeping into separate conversations with the Owner.

- _Design direction:_ Audit every attended stop and every mandatory reread, write, review, and check against the new
  fact or authority it supplies. Assemble predictable completion content before the last necessary complete review,
  or establish proportionate residual coverage without repeating the complete pass. Observe base feasibility early
  enough to avoid predictable late churn without imposing a base-refresh requirement for admitted disjoint movement.
  Carry the selected review source, proved applicable evidence, and prior Owner judgments forward automatically.
  Let one resumable typed operation compose determinate transitions and emit only the next genuine judgment or final
  exact-head approval. Keep agent-checkable residuals with the agent; reserve Owner stops for material risk, scope,
  spend, or authorization. Decide any required authority change explicitly rather than inferring a clean result.

- _Normal-path acceptance:_ Characterize a settled singleton, a completion-only residual, an operational-record
  write, an admitted disjoint base advance, a substantive residual, and an interrupted continuation. The settled path
  reaches one final exact-head merge approval without repeating settled coverage or provider choices. Neutral writes
  create no new implementation review obligation. Reuse checks only when their covered inputs are proved unchanged;
  materially changed inputs and actual host requirements still require current evidence. Show retained review,
  remaining obligation, reason, and executable continuation in one concise status surface. Deliberate re-entry remains
  available and explicit; bookkeeping cannot implicitly undo completed lifecycle progress.

- _Measurement:_ Record review-complete-to-merge elapsed time, machine processing and wait time separately from Owner
  response time, attended decisions by authority, repeated host reads, post-review head changes, full versus residual
  review passes, and checks repeated over equivalent inputs. Establish the baseline on representative successful
  singleton integrations, then set and verify an overhead budget before declaring orchestration right-sized. Do not
  treat fewer CLI calls alone as success if their latency or attention cost remains.

- _Coordination:_ Fold into this draft's existing correction-loop and surface-pruning concerns. The three execute-bound
  Errands named at capture — convergence regression, complete-review supersession, and retained source selection — have
  since landed (#797, #798, #799, #815); build on their results. `state-storage` owns branch-carried records, ceremony
  commits, and the manual two-PR archive bridge. Its cutover removes those costs but does not by itself settle evidence
  policy, decision routing, or the normal-path experience. Discoverable request schemas remain with
  `review-request-contracts`; durable Owner termini with `review-source-authority`; general procedure composition
  follows `strategy-procedure-evolution.md`. Evaluate this experience as part of the existing review-domain exit,
  without silently reprioritizing or launching the held work units.

- _Captured during:_ `spec-reader-standard` after PR #790 merged, before archival, 2026-10-03; requested integration
  UX/DX and wall-clock assessment. Hosted clean result: PR #790 issue comment 5975175841; merge `dffe40fb5ec28d5e213c29d3bb83b8c0279154d7`.

### `[ ]` **Let identical-tree host CI evidence discharge the local post-reconcile check**
- _Shapes:_ `inbound "Make settled singleton integration a short, measurable path to merge".`
- _Created:_ `2026-10-11`
- _Id:_ `7d37c13d`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: review-orchestration-right-sizing`),
  housekeep drain (2026-10-11).


- _Observation:_ Once check passes persist and CI matches the tree it tested, an overlapping reconcile still verifies
  one tree twice: host CI on the pull request's test merge, and the local `arc check new-head --from <pre-merge head>`
  that `DEV-RULES.ARC` § Review-Increment Invariant names. `new-head` now runs the whole push-deadline set (it
  replaced the earlier fast tier), so the repeat is expensive. Trimming its selection is unsound: every selected
  check's inputs changed on both sides of the merge. No seam accepts host evidence — `arc check` never reads the host,
  pass keys include runtime fingerprints a CI runner will not match, host jobs are coarser than check ids, and the
  pre-push hook would have to accept the same evidence.

- _Approach:_ A host-evidence type bound to the tested tree (declaration digest, workflow identity, required checks
  green) that the reuse path the hook consults can accept, plus an amendment to the invariant's named local command.
  Local enforcement accepting a remote attestation is an authority change, so it is design work, not an Errand.

- _Evidence:_ `postmortems/2026-10-10-quality-gate-hooks-bridge/BRIDGE-LANDING/DUPLICATE-MERGED-TREE-EVIDENCE.json` and
  `NEW-HEAD-CHECKS.json`, kept outside the repository.

- _Captured during:_ housekeep triage of the `quality-gate-hooks` landing inefficiencies, 2026-10-10.

### `[ ]` **Make `arc review resolve` and hosted admission recognize a carried Errand review**
- _Shapes:_ `the review driver's preceding-producer authority on a carried Errand head, beside the buffer entry`
- _Created:_ `2026-10-09`
- _Id:_ `32793de1`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).

  "Treat stacked review correction as one resumable control loop"; co-designed with
  `review-source-authority`'s "Let an explicit Owner merge authorization bind a later head the tooling proves
  carries no unseen change".

- _Observation:_ `arc review status` now reports a settled earlier Errand review as carried onto a head that
  mechanically reapplies it over a base merge with no overlapping base movement, and `run-errand` reads status after
  a reconcile before resolving review. The review driver and hosted admission still see only current-head attempts,
  so on a carried head `arc review resolve -` returns `ready / hosted-request`, and admission accepts an ordinary next
  pass without the additional-pass authorization a settled same-head lane requires.

- _Why not a guard:_ an additional-pass authorization cannot validate on a carried head —
  `invalidAdditionalPassReason` requires the preceding producer to be the last current-head attempt, which a carried
  head lacks — so refusing admission unless authorized would leave no route to an Owner-requested pass.

- _Approach:_ let the driver accept a carried terminal result, bound to its own head and the carry proof, as the
  preceding producer, without relabeling it as a review of the new head. Status, resolve, and admission would then
  agree on one carried state, and an additional-pass authorization could validate against it. This is a new
  authority contract, hence a work unit rather than an Errand.

- _Captured during:_ the "Carry Errand review evidence across an approved base reconciliation" Errand, 2026-10-05.

### `[ ]` **Let an incremental review drop correction obligations a later pass independently validated**
- _Shapes:_ `the decision beside complete-or-incremental coverage that its buffer entry "Decide whether code-review`
- _Created:_ `2026-10-09`
- _Id:_ `9d4c9076`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).

  lanes' next-pass recommendation adopts the re-inspection test" names: what a pass's coverage must re-carry, and on
  what evidence an earlier obligation is discharged.

- _Observation:_ every incremental correction scope re-instructs the material findings of every earlier pass back to
  the complete root. In `test-suite-reliability` pass 6 that was ten finding pairs, though an incremental pass at
  `77ce8fb35` had already re-examined the earlier corrections. The carry is enforced in code: in
  `scripts/review-gate/policy/incremental-coverage-basis.ts`, `buildIncrementalCorrectionScope` unions inherited and
  new findings, and `resolveCoverageChain` refuses any scope that omits one (`material-finding-omitted`). That
  safeguard is what keeps an unreviewed fix from disappearing behind a later commit.

- _Design needed:_
    - **What proves a correction was independently validated.** Review results record no per-finding verdict on the
      findings a pass was told to re-examine. Reading "not raised again" as validation would be new policy on the gate's
      integrity path; recording a verdict would add a record field.
    - **When a later change affects an earlier correction**, which keeps that obligation live (path overlap with the
      finding's locus, or something stronger).
    - **How the chain validator accepts the reduction** while still proving every obligation was discharged once.

- _Storage note:_ a new result field is a record shape, which the `state-storage` cohort's pull-forward filter
  excludes before the seam; that is why this half was not run as an Errand. It waits with this work unit.

- _Origin:_ split from the `USER-INBOX § Errand` capture "Advance incremental review scope after independently
  validated corrections", whose range half (reviewing only from the predecessor head) runs as an Errand. Scoped
  2026-10-07 against `main` @ `2feb6b727`.

- _Captured during:_ scoping that Errand, 2026-10-07.

### `[ ]` **Settle which movement voids an accepted Errand review stop, absorbing the interim disjoint-base rule**
- _Shapes:_ `the inbound entry "Give exact Errand targets an Owner-accepted review terminus".`
- _Created:_ `2026-10-13`
- _Id:_ `b6355673`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: review-orchestration-right-sizing`), housekeep drain
  (2026-10-13).


- _Observation:_ the `owner-stop-base-movement` Errand landed an interim in `run-errand`, at the Owner's direction:
  an Owner-directed review stop now holds when the base alone moves and `arc base drift --json` reads the exact
  accepted head with `movement: disjoint`, naming the new base OID at the next report; a changed claim, PR, or head,
  a new finding, or any other drift reading still voids it. Before it, every merge another session landed during a
  checks wait cost a fresh offer with nothing changed under review (PR #935, where Codex's PR #936 landed mid-wait).

- _Approach:_ when the durable Errand terminus is designed, decide whether disjoint base-only movement is immaterial
  there too, and replace the prose rule with the terminus's own invalidation; keep it distinct from
  `review-source-authority`'s "stop binds through the fix it authorized" item, which concerns head movement.

- _Captured during:_ the `owner-stop-base-movement` Errand, 2026-10-13.

### `[ ]` **Let a Candidate fix's verified-fix record defer its approved suite to convergence**
- _Shapes:_ `the inbound entries "Collapse approved review correction into one resumable action" and "Make settled`
- _Created:_ `2026-10-13`
- _Id:_ `30d46b61`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: TBD`), housekeep drain (2026-10-13).

  singleton integration a short, measurable path to merge" (its reuse of checks over unchanged inputs).

- _Observation:_ a fix to a work unit's Candidate with a `focused` or `full` approval runs that suite twice: once
  before its `verifiedFix` replay, which `RespondApprovedRequestSchema` requires to carry an applicability at least the
  approved scope and `RespondVerifiedFixSchema` documents as the actual scope performed, and again at Candidate
  convergence, which keys on `approvedVerification` and refuses the fix's own evidence. In `quality-gate-hooks` the
  repeat cost 880,283 ms over a tree differing only in managed Candidate and boundary JSON. Prose cannot remove it:
  PR #923 first tried deferring the suite in prose, and its review found the replay would then attest verification
  that never ran.

- _Approach:_ give `verifiedFix` a way to record verification deferred to convergence for a Candidate-bound fix, so
  the replay carries commit-gate evidence honestly and convergence runs the suite once; or revisit letting the fix's
  forced run satisfy convergence (rejected on 2026-10-10 as amending the convergence design and the Candidate record).
  Either changes the response protocol, so it needs design.

- _Captured during:_ the Errand aligning Candidate fix verification with the performed-scope rule, PR #923,
  2026-10-12.

### `[ ]` **Decide residual review applicability by project policy for every vehicle**
- _Shapes:_ `Residual applicability and project review policy`
- _Created:_ `2026-10-19`
- _Id:_ `62d67220`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ whether earlier review carries to a moved subject is computed for every vehicle
  (`reduceEvidenceApplicability`: `carries`, `supplemental`, `fresh`). Where a bounded residual remains, a work unit
  gets an attended covered-or-review-required selection (`ReviewApplicabilitySelectionOffer`,
  `resolveReviewApplicability`) and an Errand gets none: its review carries only when the movement merges without a
  substantive conflict (`readCarriedErrandReview`, `status-errand.ts`, since `808c8181e`), and otherwise it asks for
  another pass or, past the ceiling, the Owner's stop. The tools ARC sits beside ask no person: Gerrit copies a vote to
  a new patch set by a per-label `copyCondition` over computed change kinds (`NO_CHANGE`, `NO_CODE_CHANGE`,
  `TRIVIAL_REBASE`, `MERGE_FIRST_PARENT_UPDATE`, `REWORK`) and keeps blocking votes sticky; GitLab compares pushes by
  `git patch-id`.

- _Approach:_ a project rule, by change kind and path class, decides the residual for Errands and work units alike,
  asking a person only where the rule says to. `seam-delivery-review` stores a decision only where a person chose; a
  rule's verdict is derived, as the mechanical carry is (`draft-seam-delivery-review.md` § Decisions), so the rule needs
  no stored record or schema change, and a decision is written only where the rule asks a person. Errand review records
  reach the store at its flip.

- _Evidence:_ `notes-seam-delivery-review.md` § Prior art, from a research pass that verified nothing itself.

- _Captured during:_ Errand `errand-overlap-continuation`, 2026-10-10, as the Errand half; routed here at
  `seam-delivery-review`'s owner's planning pass, 2026-10-15, which keeps the derived carry and leaves the choice to
  pass policy.

### `[ ]` **Compose `arc errand merge` and the work-unit integration checkpoint through one terminal sequence**
- _Shapes:_ `Settled singleton integration: shared terminal sequence`
- _Created:_ `2026-10-19`
- _Id:_ `b838cc68`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ both terminal paths use the shared movement planner (`composeCheckpointMovementPlan`) and applicability
  reducer (`reduceEvidenceApplicability`), but each sequences them itself, in `errand-merge.ts` and `checkpoint.ts`.
  That is how the Errand path came to judge review applicability before reconciling while the work-unit checkpoint
  reconciled first, a divergence `errand-overlap-continuation` closed by hand. Nothing keeps the two orders from
  drifting again.

- _Approach:_ extract one terminal sequence — blocked plan, then reconcile, then review applicability for a direct merge
  — with each vehicle supplying its own gates: delivery's residual containment and the Candidate selection for a work
  unit, the base-movement reduction for an Errand.

- _Routed:_ held in `seam-delivery-review`'s draft from the 2026-10-11 drain; its owner's pass (2026-10-15) found it an
  integration-path concern, which that member leaves to its owners.

- _Captured during:_ Errand `errand-overlap-continuation`, 2026-10-10.

### `[ ]` **Separate machine waits from Owner decisions in review and integration**
- _Shapes:_ `Settled singleton integration: resumable machine waits versus Owner stops`
- _Created:_ `2026-10-19`
- _Id:_ `d6c611ab`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ a long wait — a hosted review, CI, the final checkpoint — gives the agent no handle to poll or resume,
  and an Owner decision is asked in conversation, then re-supplied by echoing whole offers or command strings
  (`buildPrePublicationResumeCommand`'s `--resume` token). Established patterns keep the two apart: a long-running
  operation returns a handle with `done`, progress, and result (Google AIP-151); a person's decision binds to one
  pending request by a token, and the waiting work resumes on it (AWS Step Functions task tokens, Temporal updates).

- _Approach:_ give each machine wait a resumable handle with a deadline and progress, and each Owner decision a typed
  pause carrying its facts and continuation, answered by reference to the offer rather than an echo of it (the held
  entry "Answer a review offer by reference rather than echoing it whole"). The CLI holds the wait, so the agent spends
  no attention on it.

- _Evidence:_ `notes-seam-delivery-review.md` § Prior art.

- _Captured during:_ `seam-delivery-review` draft-design, the prior-art research, 2026-10-15.

### `[ ]` **Measure review and integration cost from session transcripts**
- _Shapes:_ `Normal-path Measurement: transcript-based cost evidence`
- _Created:_ `2026-10-19`
- _Id:_ `565d2303`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ no controlled study isolates CLI call count, output size, or record shape against an agent's cost.
  Published guidance (Anthropic on writing tools for agents) and the one measured study (SWE-agent's interface
  ablations) support compact output and guardrails at the point of action, but give no figures ARC can apply. ARC's own
  session transcripts hold the evidence: each command, its output, and the time between.

- _Approach:_ derive per-delivery figures from transcripts of real deliveries — ARC calls and repeated calls, output
  size, Owner stops, and wall-clock time split into machine waits and attended time — before and after each right-sizing
  change, so a change shows its effect rather than claiming it.

- _Captured during:_ `seam-delivery-review` draft-design, the prior-art research, 2026-10-15.

### `[ ]` **Correct the adversarial-pass verb's held entry: a pass is one record of its own shape**
- _Shapes:_ `Hold adversarial-pass recording verb to one call: amended D5 shape and derived coordinates`
- _Created:_ `2026-10-19`
- _Id:_ `d9aee54d`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ the held entry restates `spec-storage-contract.md` D5 as shipped: "The records share the review gate's
  record shapes, never its operation machinery." `spec-seam-delivery-review.md` § 13 amends D5 forward: an adversarial
  pass is one `review/adversarial-pass` record of its own shape, a typed header plus the report as prose, rather than
  records sharing the review gate's disposition set, approval, rubric binding, and pass-to-pass lineage, and it holds no
  next-pass authorization (§ 7, § 13 items 3–4). The verb is `arc review adversarial record`, whose CLI derives the
  artifact versions and the pass number (§ 7.2), so the entry's "and lineage" goes too. The one-call bound itself
  stands.

- _Approach:_ when grooming the entry, restate its observation against the amended D5 and that spec's § 7, keeping the
  one-call bound and the measurement.

- _Captured during:_ `seam-delivery-review` create-spec, 2026-10-16, at finalize.

### `[ ]` **Point the review-lane doctrine home at the review family's method instead of minting the pass model**
- _Shapes:_ `Give review-lane doctrine a strategy home: model/method ownership and placement charter`
- _Created:_ `2026-10-19`
- _Id:_ `b91d0368`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ `review-coverage-cadence` put the review-pass model in a method, not a strategy: D7's `review-model`
  holds the model's definitions (pass, fix check, cap, convergence, re-inspection test, cadence) and the review family's
  map, and D10 adds one operation per review type — `planning-review`, `code-review`, `verification-review` — each
  holding its type's defaults at the fire-points that read them. The entry's `_Split:_` line expects that work unit to
  author the pass model's section and mint the strategy that holds it, which no longer happens.

- _Approach:_ when grooming the entry, drop the pass-model split, and if a review-architecture strategy is still minted,
  have it carry rationale and point to `review-model` and the three operations rather than restate them. The placement
  charter and the rest of the doctrine stay with the entry.

- _Captured during:_ `review-coverage-cadence` draft-design, 2026-10-16.

### `[ ]` **Give code review one typed driver across its four site commands**
- _Shapes:_ `Admission, correction-loop, and terminal orchestration: one typed review driver across four sites`
- _Created:_ `2026-10-19`
- _Id:_ `b4c2a732`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ code review runs through four CLI commands, each with its own state vocabulary: `arc review resolve`
  for an Errand, `arc review pre-publication <wu>` before publication, the integration boundary's `nextAction` at
  integration, and `arc review status --target` for a stack member. Their early stops and fix verification differ too.
  `review-coverage-cadence` D10 keeps a thin dispatch per site for that reason (`notes-review-coverage-cadence.md` §
  Review call sites).

- _Approach:_ not pre-decided. One typed driver or agenda that answers "what next for this review" at any site would let
  `code-review`'s per-site dispatch collapse. Check first which differences are locus facts the CLI can carry and which
  are real policy differences.

- _Captured during:_ `review-coverage-cadence` draft-design, 2026-10-16.

### `[ ]` **Record a base-merge review check so it can carry review without a stop**
- _Shapes:_ `Residual coverage policy: stored base-merge check scope and targeted-check choice, after`
- _Created:_ `2026-10-19`
- _Id:_ `2d185d57`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).
  seam-delivery-review

- _Observation:_ `review-coverage-cadence` D6 runs one bounded local check over what a base merge changed in reviewed
  code — the conflict resolution as `git log --remerge-diff` shows it, the residual's files, and dependencies across the
  two sides — at the two applicability stops that already exist, and stores nothing. It informs the Owner's choice:
  `covered` or `review-required` during review (`resolve-review-applicability`), and `covered`, `targeted-check`, or
  `changed` at the final reconcile. Two costs stay. The Owner decides every overlapping merge at a stop, and during
  review the stored selection reads `covered` without naming the check. A merge check that counted without a stop would
  have to mark its scope in a stored record, since without the mark every reader recognizes it only by recomputing
  applicability leg by leg; and a `targeted-check` choice on the review-applicability selection changes that selection's
  stored shape.

- _Approach:_ after `seam-delivery-review` lands, add the stored scope marker and the selection's `targeted-check`
  choice in its records, then decide whether a converged check over a bounded residual may carry review without the
  Owner's stop. The base-movement research in `notes-review-coverage-cadence.md` covers how review hosts treat the same
  case.

- _Captured during:_ `review-coverage-cadence` draft-design, 2026-10-16.

- _Routing update (2026-10-19):_ Wait for seam-delivery-review to land; any future stored review shape amendment remains
  with its record owner. No current active-spec amendment is part of this sweep.

### `[ ]` **Offer a typed base reconcile between review fix rounds for overlapping drift**
- _Shapes:_ `Terminal reconcile timing: optional typed reconcile between fix rounds after measuring occurrence`
- _Created:_ `2026-10-19`
- _Id:_ `7facc33a`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ neither `integrate-work-unit` nor `run-errand` merges base during review: each leaves base mutation to
  its terminal planner after review settles, through one typed path with overlap disclosure, `arc check new-head`, fresh
  applicability, and exact-head approval. That path is right; its timing costs one case. With large overlapping drift
  under `full-final`, merging before the last complete pass would let that pass review the conflict resolution at no
  extra cost, but the last pass is known only once a fix check converges. Under `review-coverage-cadence` D6, a base
  move in the middle of fix rounds, after a fix no pass has checked, sends the lane to a complete pass, so today the
  Owner avoids that pass by not updating the branch from base during fix rounds.

- _Approach:_ not pre-decided. A typed reconcile arm the Owner can take between fix rounds, through the same planner and
  evidence, placed so the complete pass that follows reads the resolution. Check first how often overlapping drift
  arrives during review.

- _Captured during:_ `review-coverage-cadence` draft-design, 2026-10-16.

- _Routing update (2026-10-19):_ Future optional reconcile design must preserve typed planner, disclosed overlap, new-
  head checks, applicability and exact-head authority. No early base mutation is authorized.

### `[ ]` **Mark a held review correction on the delivery continuation's stops**
- _Shapes:_ `Stacked correction control loop: pending-correction signal blocks review and landing`
- _Created:_ `2026-10-19`
- _Id:_ `34b2d81e`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ under `review-coverage-cadence` D6, while a delivery is bound, a fix that the base-merge check prompts
  lands as a correction task in the owning member's section, under a plan revision, through
  `arc delivery review-fix continue -`. It is authored only when the continuation holds no other correction: no
  unsettled approved review response and no pending verification (`inspectDeliveryEntry`,
  `lib/delivery/entry-inspection.ts`). Until it lands, the member takes no pass request (`request-review`) and no
  landing preparation (`member-discharged` or `settled` with `continue-reconcile`). Today's `review-status-required`
  result (`handlers/delivery-execution.ts`) carries no mark of the correction the continuation holds, nor of an approved
  fix not yet authored, and `arc delivery position` reads neither a pending response nor a pending verification, so only
  the agent holds the member out.

- _Approach:_ a typed mark on the continuation's stops naming a held correction, and a way for the continuation to learn
  of an approved fix the check produced, since the check itself stores nothing; then status and position can refuse the
  pass request and landing preparation themselves.

- _Captured during:_ `review-coverage-cadence` draft-design, 2026-10-16.

### `[ ]` **Decide whether a review fix may land before the Owner's choice at a bound applicability stop**
- _Shapes:_ `Stacked correction control loop: ordering the approved fix before applicability selection`
- _Created:_ `2026-10-19`
- _Id:_ `1042abaa`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ under `review-coverage-cadence` D6, outside a bound delivery a fix that the base-merge check prompts
  lands first, and the Owner chooses once over the fixed head. While a delivery is bound, the fix takes the delivery's
  correction route, so the Owner chooses first, and that choice governs only until the fix lands. The correction's
  commit then raises a fresh stop over the fixed head, because a stored applicability selection binds its projection and
  residual (`projectionDigest`, `residualDigest`, `review-applicability-resolution.ts`) and an earlier one is found by
  the current head (`earlier-review-applicability.ts`), so the Owner is asked twice. Letting the first choice govern
  past the fix would need a stored link from it to the fix.

- _Approach:_ if the continuation can author and land an approved fix before the applicability choice, a bound stop asks
  once, as outside a delivery. Check it against the correction route's ordering and what the continuation admits while
  an applicability selection is pending.

- _Captured during:_ `review-coverage-cadence` draft-design, 2026-10-16.

### `[ ]` **Bound adversarial review effort and detect verification scale before the first pass**
- _Shapes:_ `Review effort, bounded orchestration, cross-pass reuse, and measurement; consume PR1037 safeguards as`
- _Created:_ `2026-10-19`
- _Id:_ `cac81d52`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).
  baseline

- _Observation:_ `seam-locus` verification Pass 5 consumed nearly 16 hours without a final aggregate or disposition
  report. All 513 changed files and 1,732 hunks had local coverage about four hours in, but source seams and recursive
  evidence-account audits grew the plan to 113 contexts and 22 manifests. The interval included 96 agent launches
  (scouts/retries included), 26 parent compactions, per-reviewer preread/GO handshakes, and temporary review controls
  with their own fixture suite. Earlier whole-target passes disclosed incomplete coverage; chunking began only after the
  Owner intervened. At the incident, ordinary flat-criteria verification had no pre-launch scale-attention resolution,
  although Candidate preparation already had one. The selected carrier's blanket serial rule also increased elapsed
  time; the Owner had not requested serialization and explicitly permits concurrent independent reviewers.

- _Initial approach (historical):_ check scale and select a capable review scope before the first criteria reviewer;
  reuse shared sizing policy while correctly binding staged/working-tree subjects. Schedule independent scopes
  concurrently, bound effort and recursive expansion within each logical pass, keep parent summaries bounded, preserve
  completed unchanged coverage, and report substantive residuals separately from bookkeeping. Prevent an ordinary pass
  from growing a bespoke review controller or repeated audits of attention ledgers. Effort exhaustion must yield an
  honest incomplete report, never fabricated clean coverage or a waived criterion. Preserve exact targets, evaluator
  separation, source verification of findings, and the distinction between criteria evidence and satisfying standard
  review.

- _Interim completion:_ **Partially addressed** by [PR #1037](https://github.com/andrewRCr/arc-framework/pull/1037),
  merged 2026-10-18 as `94d0ee7e187026a9bddc8a695f50a5e1b11af9d1`. The `guard-verification-review` Errand fulfilled the
  urgent interim extraction request; do not schedule those same guards again. The broader WU capture stays open.

- _Shipped safeguards:_ member and work-unit verification now invoke `arc review changeset resolve` directly before the
  criteria walk, including correctly bound index/working-tree snapshots. Ready independent chunk reviewers may run
  concurrently. Review orchestration preserves completed unchanged coverage within a pass, uses bounded parent summaries
  and targeted seam questions, and returns an honest partial report when decomposition stops reducing attention burden.
  Recursive attention-ledger audits, preread/GO interlocks, and private controller/schema/fixture machinery cannot
  become ordinary review prerequisites. Verification assignments stay focused on criteria and the governing spec
  contract; concrete incidental defects still enter the ordinary findings and approval protocol.

- _Settled scope decision:_ this was an isolated observed incident after substantial normal use. Prefer scope and
  capacity signals over arbitrary elapsed-time limits or numeric effort budgets. Mechanical enforcement is not needed on
  this evidence; reconsider it if recurrence establishes a pattern. Within-pass reuse does not replace independent
  repair checks, an authorized successor pass, or the later standard-review obligation.

- _Remaining for the WU:_ consolidate the final shared contract across verification, preparation, integration, and other
  review entry points; settle correction-loop and cross-pass evidence reuse without inventing clearance; measure
  successful normal-path cost and test whether the interim guidance prevents recurrence. Consume the shipped guards as
  the baseline rather than redesigning or re-executing them by default. Genuinely new authority or design decisions
  remain with the WU; stronger enforcement needs fresh evidence.

- _Analysis:_ `analysis-seam-locus-verification-expansion-2026-10-18.md`. This historical user document, kept outside
  the repository, preserves the timeline, transcript identity, exact target, concrete temporary-control examples,
  workflow gaps, interim candidates, longer-term design, and standard-review implications.

- _Files:_ `verify-work-unit.md`, `validate-criteria.md`, `adversarial-review.md`, `review-chunking.md`, preparation and
  integration review entry, delivery-member criteria closing, shared changeset sizing policy/input contract, and
  shipped/self-hosted framework mirrors where changed.

- _Captured during:_ Owner-requested analysis of `verification.SL` in the `seam-locus` worktree, 2026-10-18. The active
  verification session and its implementation were left undisturbed; this capture does not authorize executing fixes.

- _Updated during:_ Owner-requested completion reconciliation after PR #1037; original incident and proposed approach
  retained as history, shipped safeguards and remaining scope distinguished explicitly.

- _Routing update (2026-10-19):_ PR1037 already shipped the urgent verification safeguards. Route only the remaining
  shared-contract and evidence-reuse design, retaining historical incident detail as history.

### `[ ]` **Size every whole-target review read before it runs, and reopen the effort-bound decision on recurrence**
- _Shapes:_ `the draft's "Bound adversarial review effort and detect verification scale before the first pass" entry —`
- _Created:_ `2026-10-24`
- _Id:_ `a06df87c`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24).

  its settled scope decision ("mechanical enforcement is not needed on this evidence; reconsider it if recurrence
  establishes a pattern") and its remaining shared pre-review attention contract.

- _Observation:_ `storage-ref-backend`'s verification (53k changed lines, no Delivery Plan) met three gaps in that
  contract. `verify-work-unit` Step 1 runs code review's author check over `git diff {parent}...HEAD` before Step 2
  invokes `arc review changeset resolve`, so the first whole-target read is unsized. Of the seam-locus post-mortem's
  seven guards, the in-pass effort circuit breaker never landed and progress-as-remaining-work landed only through the
  report-incomplete rule, so the session set its effort budget by hand. And the resolver measures and recommends chunks
  but derives none: drawing them took an ad hoc import-graph script, where direct-import majority misplaced tests
  (nearly every test imports the contract) and phase-tagged `Context:` footers placed tests most reliably.

- _Observation:_ pre-publication repeats the pattern. `prepare-work-unit` sends the first `arc review pre-publication`
  call before the chunk gate runs, and that call settled `storage-ref-backend`'s Candidate boundary at whole-target
  scope with a hosted reservation; the chunked call that followed refused, offering only re-entry, which publishes. The
  command could refuse to settle a hosted reservation for a target the chunk gate would flag, or let a later call
  replace its own unconsumed judgment; the workflow reorder ships as its own Errand (PR #1119). Evidence:
  `envelope-1.json`, `envelope-2.json`, and both `boundary-*.json` under `storage-ref-backend`'s review and measurement
  evidence (kept outside the repository), `verification/prepublication/`.

- _Verb gap (2026-10-24):_ the workflow reorder landed (Errand `prepublication-chunk-gate-order`), but no command
  returns pre-publication's exact target before its first call, so `prepare-work-unit` spells out its three parts:
  `branch.base`, the sole merge base of `refs/heads/<branch.base>` and `HEAD`, and `HEAD` (`observeTarget` in
  `policy/pre-publication-composition.ts`). A sizing read that composes it belongs with the command side above.

- _Recurrence:_ seam-locus Pass 5 overran without an effort bound; this verification avoided that only by setting one by
  hand. Weigh that against the settled scope decision rather than reading the decision as closing the question.

- _Evidence:_ `process-lessons.md`, `review-partition.py`, and `review-partition.md` under
  `.arc/user/andrew/storage-ref-backend/` in that work unit's checkout. They are checkout-local and leave at its
  teardown.

- _Captured during:_ triage of `storage-ref-backend`'s process lessons, 2026-10-22.

### `[ ]` **Give a chunked-scale disposition report a grouped view for approval**
- _Shapes:_ `§ Scope: a ceremony reduction that keeps the exact-head lock — approving a chunked-scale disposition set.`
- _Created:_ `2026-10-24`
- _Id:_ `56906d2a`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24).


- _Observation:_ `storage-ref-backend`'s chunked standard pass attested 81 findings, and `arc review respond -` rendered
  a 64,416-character, 1,061-line disposition report that `review-triage` has the approver read in full, with no summary
  in its place. The table at the top is the only overview, similar fixes cannot be grouped, and changing one disposition
  means re-proposing and re-reading the whole set.

- _Approach:_ at chunked scale, approve through a grouped view, per chunk or per fix area, with per-group dispositions,
  while the bound canonical set stays whole.

- _Evidence:_ `standard-pass-1/disposition-report-1.md` under `storage-ref-backend`'s review and measurement evidence
  (kept outside the repository), `verification/prepublication/`.

- _Captured during:_ triage of `storage-ref-backend`'s process lessons, 2026-10-24.

### `[ ]` **Give a shipped work unit's review records a retention rule, so they go with teardown**
- _Shapes:_ `"Define terminal ownership and collection for review evidence". It would reverse shipped`
- _Created:_ `2026-11-10`
- _Id:_ `914da12d`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

  `seam-delivery-review` § 10.4, which keeps an archived work item's records readable from its quarter's archive ref;
  this unit's owner decides.

- _Observation:_ from the flip, a work item's review records ride its ref; archive moves them under
  `refs/arc/history/work/<uid>`, readable from the quarter's archive ref, and keeps them indefinitely; only abandonment
  and a cut remove an ended item's records. Adversarial pass records become store records then, so they stop going
  with teardown as the personal pass files do today. The machine-local hosted-request owner index (`identity/`) also
  keeps growing. Per `seam-delivery-review` (2026-10-31), nothing reads a shipped item's review facts to decide; the
  Candidate and boundary are read around landing and during corrections (the checkpoint, merge, readiness and landing
  link under `with-integration`; `attest --new-root` on a Shipped work unit; the Candidate history read of an ended
  item; an applicability selection on an archived one), and nothing needs them once the work unit is merged and torn
  down. The Owner's view (2026-10-31): a work unit's review records have no value after it ships and should go with
  teardown, as adversarial pass records do today. No work unit owns this.

- _Approach:_ at teardown after landing, remove the ended item's review records, adversarial passes included, and its
  Candidate and boundary once landing completes, reusing the removal abandonment and a cut already perform; give the
  hosted-request owner index a pruning rule keyed to ended items. A capture with the same aim for Candidates,
  "Retire a work unit's internal Candidate records when it archives", left `USER-INBOX` on 2026-09-28; find where it
  went before shaping this. After the deadline, under "everything else waits".

- _Captured during:_ PM follow-up on the import trial, answered by `seam-delivery-review`, 2026-10-31.

### `[ ]` **Give an Errand's material-fix review loop a stop rule and a same-class recurrence valve**
- _Shapes:_ `` "Conserve Errand scope across successive review corrections" — the remainder after `review-model` § Trend ``
- _Created:_ `2026-11-10`
- _Id:_ `b572603d`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

  gained its three-look `sustained non-convergence` stop (`ec1b7dcf21`): a stop agreed before the second look, and a
  valve at the first same-class recurrence.

- _Observation:_ PR #1202 (Codex Errand "Accept a wrapped bold title in a working-memory entry", 2026-10-30 to 10-31)
  ran one complete hosted review, then five separately authorized local fix checks, with majors 1, 1, 1, 1, 2. Each
  round fixed its exact examples while a sibling of the same class failed, because every finding's correction boundary
  required wrapped titles to parse exactly as one-line ones for any interior, a standard an executable ambiguity proof
  later showed unsatisfiable. Nothing in the Errand's review path returned the loop to the Owner: no stop rule was
  agreed up front, each round's disposition accepted the reviewer's framing rather than testing the finding against the
  capture's scope, and `adversarial-review`'s sustained non-convergence reading (with fold verification on) was never
  reached on this path. The Owner stopped it by hand after round five. The investigation's records are kept outside the
  repository.

- _Approach:_ give the Errand review path the work-unit loops' controls in proportion: a stop rule agreed before the
  second look (the program's practice since `storage-ref-backend`), and a valve that returns the loop to the Owner when
  a fix check's material finding recurs in the class an earlier round fixed, before another round is authorized. Name
  "out of scope: refuse this input" as a disposition to weigh when a finding's correction boundary outruns the
  capture's own Approach. Candidate homes to test at drain: `review-orchestration-right-sizing` (the gate's
  orchestration ceremony) and `adversarial-review`'s non-convergence reading; neither is settled. After the deadline
  unless it recurs.

- _Captured during:_ PM assessment of PR #1202 for the Owner, 2026-10-31.

### `[ ]` **Decide whether an `incremental` review lane offers a complete pass after a high-yield first pass**
- _Shapes:_ `"Collapse approved review correction into one resumable action", its interim-extraction line on review`
- _Created:_ `2026-11-10`
- _Id:_ `1b34b29e`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

  retrigger authority.

- _Observation:_ review routing sends a work unit's code to `retrigger: incremental` when the change set is known,
  the risk call is `routine`, and the surface is `ordinary` (`routing.ts`; `Class` adds terminal-aggregate assurance
  but never promotes the retrigger, and this repository configures no project promotion). Under `incremental`, a
  proved converged fix-check chain closes the standard lane, and `code-review`'s successor decision fires only under
  `full-final`, so no step weighs the last complete pass's count. A first complete pass that finds ten majors,
  followed by converged fix checks, closes with no recommendation and no second complete pass unless the Owner
  thinks to elect one. `review-model` § Successor passes (Errand "keep recommending complete passes until one
  converges", 2026-11-02) now states the review's bar as a complete pass that finds no critical or major finding;
  `incremental` closure departs from that bar by policy. Here most work routes `sensitive` (`full-final`), but most
  CineXplorer product work would route `incremental`.

- _Approach:_ decide whether, under `incremental`, a high-yield complete pass makes the converged chain offer the
  Owner a further complete pass instead of closing silently, and what counts as high yield without a fixed threshold
  (the successor guidance reads the complete-pass series rather than a number). Engage the recorded rationale for
  `incremental` closure first. Owner direction: settle it before CineXplorer migrates onto ARC.

- _Captured during:_ the `successor-pass-yield` Errand, 2026-11-02.

### `[ ]` **Settle a Candidate's applicability as `covered` when a clean fix check reviewed exactly its residual**
- _Shapes:_ `"Retire a retained attempt when a later clean pass proves complete residual coverage", and "Make settled`
- _Created:_ `2026-11-10`
- _Id:_ `ac017017`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

  singleton integration a short, measurable path to merge".

- _Observation:_ the residual `seam-delivery-review`'s refusal named (three paths between the verified target
  `f56ba89ab` and `d5c7fb18b`) was the correction range of a clean fix check at that head, where the Owner had just
  accepted the review stop. Recorded state determined `covered`, yet the CLI asked. It recurs whenever fix checks
  follow verification, so the storage cutover does not remove it (unlike the landing bridge's record-commit re-asks
  in `WORKING-MEMORY`).

- _Approach:_ when the bounded residual lies within a settled clean correction review's range at the current head,
  record `covered` (or `targeted-check` citing that review) with its evidence and no stop; ask as now otherwise.
  Candidate homes: `review-source-authority`, `review-activity-contracts`.

- _Evidence:_ the records of `seam-delivery-review`'s 2026-11-02 landing, kept outside the repository.

- _Captured during:_ `project-manager.ARC`, a process review of `seam-delivery-review`'s landing, 2026-11-02.

### `[ ]` **Give ARC a verb that opens the change request `review change-request resolve` says to create**
- _Shapes:_ `"Make settled singleton integration a short, measurable path to merge".`
- _Created:_ `2026-11-10`
- _Id:_ `5e92a50b`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).


- _Observation:_ `resolve` answers `nextAction: create-change-request`, and no verb performs it. In
  `seam-delivery-review`'s landing (2026-11-02) the agent read the merge-lock schema, composed the `merge lock resolve`
  input by hand, wrote the title and body, ran `gh pr create`, and resolved again to bind the result: three `resolve`
  calls, three `merge lock` calls including help and schema, about ten minutes.

- _Approach:_ one verb that takes a title file and a body file, applies the merge lock, opens the pull request
  through the provider path ARC already uses for merges (`gh` or the GitHub API), binds and records it, and answers
  "reuse" on a retry. The agent supplies only the judgment content. Own it in the CLI rather than through harness
  tools (Owner question, 2026-11-02): the stacked-change CLIs ARC follows own pull-request creation, harness tools are
  not portable across agents, and a pull request opened outside ARC is what made it resolve again. Engage any recorded
  rationale for leaving the provider write with the agent before changing it. Candidate homes: the delivery and
  integration surface, `review-orchestration-right-sizing`.

- _Evidence:_ the change-request, merge-lock and pull-request creation results from `seam-delivery-review`'s 2026-11-02
  landing, kept outside the repository.

- _Captured during:_ `project-manager.ARC`, a process review of `seam-delivery-review`'s landing, 2026-11-02.

### `[ ]` **Decide how cancelling an unused conditional review admission affects consumed permission**
- _Shapes:_ `"Define terminal ownership and collection for review evidence" (held for the storage seam, which has`
- _Created:_ `2026-11-10`
- _Id:_ `982cfcf5`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

  shipped).

- _Observation:_ `bindConditionalPendingAdmission` in `review-gate/lane-progress-conditional.ts` consumes a bound
  next-pass authorization atomically when it publishes the pending admission, before the provider run starts.
  The withdrawal path refuses consumed authority, and consumed retries require the original attempt to survive.
  Deleting an unrun admission would leave its consumed permission pointing at a missing attempt; resetting that
  permission could revive a stale ready response or silently authorize another review.

- _Approach:_ Decide whether unused conditional permission stays spent, can authorize a replacement under the
  same contract, or requires renewed approval, and define cancellation/supersession and stale-response rejection
  together. Coordinate durable representation with `seam-delivery-review`; this is a policy decision, not a general
  cleanup command or a reason to reset review evidence. The ordinary-admission Errand preserves this special case
  and returns an explicit diagnostic instead of changing consumed authority.

- _Captured during:_ Errand `frontline-unrun-admission`, 2026-10-15; separate policy treatment accepted after
  explaining the reservation-versus-execution distinction.

### `[ ]` **Restore a reachable retry for a frontline run interrupted before its outcome is recorded**
- _Shapes:_ `"Define terminal ownership and collection for review evidence" (held for the storage seam, which has`
- _Created:_ `2026-11-10`
- _Id:_ `70ed5312`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

  shipped).

- _Observation:_ A started frontline run with pending operation state and no durable outcome is retained by
  ordinary resolve, which returns its original admission. `executeFrontlineRun` then refuses replay with
  `uncertain-provider-execution` and asks for an explicit `retryOfOperationId`. `assertFreshRetryAdmission` refuses
  that retry against the original admission because it requires a different operation identity and a higher retry
  generation; ordinary resolve never supplies one while the original lane attempt stays pending. The advertised
  retry therefore has no reachable fresh-admission path for this interrupted case.

- _Approach:_ Define an explicit operator-approved retry continuation that preserves the uncertain original run
  and its evidence, provides a fresh admission under the correct pass allowance, and prevents duplicate provider
  execution from ordinary replay. Coordinate with conditional next-pass authority, without treating a started run
  as an unused reservation or silently clearing pending records.

- _Captured during:_ Errand `frontline-unrun-admission`, 2026-10-15; source investigation requested by its origin
  capture, with the separate follow-up accepted at the increment approval.

### `[ ]` **Give an unbound or out-of-order Errand review response a typed recovery**
- _Shapes:_ `"Collapse approved review correction into one resumable action".`
- _Created:_ `2026-11-10`
- _Id:_ `46bbfc5a`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-11-10). The two refusals run as an Errand; this is the
  recovery half.


- _Observation:_ on PR #1297 the fix was committed before the findings response was recorded, and the first
  `arc review respond -` call returned `stale-target / prepare-current-target`, which reads as "re-run at the current
  target" while the round needs the response recorded against the reviewed head. A detached-head workaround followed:
  `resolveActiveErrand` (`respond-composition.ts`) matches the Errand record's branch against
  `git rev-parse --abbrev-ref HEAD`, which reads `HEAD` when detached, so `respond` wrote the approved record with
  `errand: null` and a fix authorization. Back on the branch, the verified-fix replay refused, and no review verb
  rebinds or withdraws an approved record, so the Errand was re-run under a new claim, spending another frontline run
  and Codex pass.

- _Approach:_ two designs to weigh, beside the Errand that makes both refusals explicit. Rebind a record written
  unbound to the producer's Errand claim when the claim, branch and producer lineage agree, or withdraw an unperformed
  approval so the round can restart. And decide whether to accept a proposal and approval for the producer's reviewed
  target while the Errand branch has advanced by the commits the response will claim. Either changes the approved
  disposition record's contract or relaxes an exact-target authority rule.

- _Files:_ `src/scripts/review-gate/runtime/respond-composition.ts` (`resolveActiveErrand`) and `respond-command.ts`
  (the approval record build, `persistErrandResponse`, and the stale-target arm) under `packages/arc-framework/`.

- _Captured during:_ `repeat-review-guard` Errand, PR #1297's first findings round, 2026-11-07.

### `[ ]` **Make each review round on a large change cheaper, at the same rigor**
- _Shapes:_ `§ Scope, beside the buffered "Let a Candidate fix's verified-fix record defer its approved suite to`
- _Created:_ `2026-11-16`
- _Id:_ `767b88d8`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-16).

  convergence".

- _Observation:_ `projection-worktrees` (about 27,000 changed lines, 382 files) ran three independent criteria passes
  (3, 25 and 16 findings) with six fix checks, then three complete standard passes with five, between verification
  start (2026-11-12 10:40 pm CT) and publication (11-16 9:26 am). The Owner judged that count, and the balance of
  complete passes to fix checks, right for the change: stopping earlier ships code likelier to carry major issues
  (2026-11-16). The cost to cut is each round's. In standard review about 12 hours fell inside the eight operations
  (start to approval) and about 10 daytime hours between them, mostly after the complete passes (4 h 46 m after pass
  1, 3 h 5 m after pass 3; pass 2's fixes ran overnight). Each complete pass's approved set fixed nearly all of its
  43–49 findings, nearly all minor (3, 2 and 0 major), over 58–79 files (+1,238/−369, +1,459/−247, +1,599/−376), all
  at `full` verification scope, so each set ran the forced merge gate (see the Errand "Find why one check runs
  several times on identical content…"); fix checks' findings named recurrences ("recurs: A26", "a propagation
  gap"). The elapsed times mix review, fix work, checks and Owner waits.

- _Approach:_ first split the time between operations into fix authoring, checks and Owner waits, from the session
  logs. Then weigh, against prior art: the verification scope minor repairs are approved at (`full` forces the merge
  gate; `focused`, for a bounded interaction, the push gate over the range); how a large fix set is authored (serially
  in one session, or split by chunk); and whether fixes breed the next pass's findings, which pass 3's findings
  sitting in lines the earlier fix sets touched would show. Minor findings stay fixed in the unit: the Owner reads
  deferring them as the change dodging its own responsibility (2026-11-16), and any change to their default
  disposition waits on an idiom research pass (how teams treat minor review comments on a large change).

- _Evidence:_ the unit's review-gate records, and the post-implementation summary kept outside the repository.

- _Captured during:_ `project-manager.ARC`'s review of `projection-worktrees`' post-implementation time, at the
  Owner's request, 2026-11-16.

### `[ ]` **Keep a Candidate applicability selection when `main` moves without touching its residual**
- _Shapes:_ `whether the carry needs a stored link from the new binding to the Owner's selection, or changes what a`
- _Created:_ `2026-12-02`
- _Id:_ `0ec3c87a`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ at 3:00 pm CT 2026-11-30 the Owner selected `targeted-check` for `projection-team-scale`'s seven-path
  residual at head `5672de90c4` over base `62ebc321b8`. `arc candidate applicability resolve` then refused it as
  `stale-bound-input / reclassify` (`current-base-changed`): #1411 had merged at 2:54 pm, touching only
  `src/handlers/start-store.ts` and `__tests__/e2e/command-input-no-input.e2e.test.ts`, neither in the residual.
  Reclassifying over `610f07bc56` gave the same seven paths and verdict but new projection and residual digests, so the
  Owner had to select again (3:03 pm). A selection binds its `projectionDigest` and `residualDigest`
  (`review-applicability-resolution.ts`), and any base move changes them. While Errands land one after another, every
  landing invalidates each pending selection elsewhere and asks the Owner again.

- _Approach:_ carry a selection forward when the base moved disjointly from the residual: same residual paths, the
  same content at each, and base movement that touches none of them. Reuse the disjoint-drift test that code-review's
  accepted-risk stop already reads (`arc base drift`, `movement: disjoint`), and record the carry on the selection so a
  reader can see which base it was made over. A move that touches a residual path still asks again.

  selection binds beyond rebinding its digests. If it does, it is a review-gate design question for
  `review-orchestration-right-sizing`, beside "Decide whether a review fix may land before the Owner's choice at a bound
  applicability stop" (`1042abaa`), which has the same cause by another trigger; otherwise it is an Errand.

- _Related:_ "Keep the fix-check chain when an author-check fix lands after a review response" (`6da719f1`), where a
  settled `targeted-check` selection also fails to carry.

- _Sequencing:_ early among the post-window Errands (`project-manager.ARC`, 2026-11-30): the post-canary batch lands
  about a dozen Errands while `projection-team-scale` and the follow-ons integrate, so each landing would cost the Owner
  another selection.

- _Captured during:_ `projection-team-scale`'s integration as canary 2 (Owner, 3:03 pm CT 2026-11-30: "we should also
  capture … making this less restrictive. if the movement main has no bearing, it shouldn't invalidate"; relayed by
  `integration.PTS`, triaged by `project-manager.ARC`).

### `[ ]` **Start the right-sizing design from what verification through integration must keep**
- _Shapes:_ `§ Scope (provisional) and the order of the Inbound Buffer's entries`
- _Created:_ `2026-12-03`
- _Id:_ `1cfca760`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation (Owner's impression, not measured, 2026-11-25):_ ARC's strict process after implementation, verification
  through integration, seems heavier, more rigid and more verbose than stronger models need. It helps weaker models
  stay on track, and gets in stronger ones' way to some degree. A specific, repeatable, structured process is still
  wanted. Planning through implementation holds up better, apart from `process-task-loop`'s known autonomy and
  delegation tweaks.

- _Measured (text and buffer only, at `855b111238`):_ the verify, prepare, integrate and archive workflows with every
  method they can reach come to 47,873 words; draft-design, create-spec, generate-tasks and process-task-loop come to
  44,246. These are reachable text, not what a session loads, and the two sets share 22,644 words of methods. The flip's
  branch is at 47,208, so it does not slim this text, though it removes record commits and the two-PR archive. The
  buffer holds 49 entries, of which about a fifth, by title, cut or merge anything. The unit's scope is review
  orchestration only, while the concern runs from verification on.

- _Approach:_
    - Re-scope to verification through integration. First write the throughline: the few approvals and checks that must
      hold, and the decisions only the agent can make. Everything else moves into the CLI or into detail loaded when it
      is needed, and what is left over goes.
    - Then re-sort the buffer against that throughline: close what the new shape removes, and route the rest.
    - Measure first: time the first few integrations after the flip, separating procedure, review rounds and waiting,
      and the cost of records the flip removes from the rest ("Measure review and integration cost from session
      transcripts").
    - Judge the stripped version on more than one model tier, which is `workflow-eval-harness`'s job.

- _Open, for the unit's design:_ how much detail, and who chooses it. The project manager suggested one throughline
  with detail a weaker model loads. The Owner is unsure (not against): a model would have to know whether it needs the
  detail, and self-assessment looks unreliable. Candidates: one text a little fuller than the strongest models need
  (the Owner's lean); one text whose detail arrives from the CLI at the step or refusal that needs it, with nothing to
  choose; or a setting. The Owner also notes that many serious users now keep stronger models orchestrating and weaker
  ones doing bounded work, so fewer weaker models navigate ARC directly, though not for everyone.

- _Coordination:_ `composable-workflows` owns how the slimmer text is authored; `autonomy-levels` and the delegation
  Errand own the autonomy side, so nothing about them belongs here.

- _Sequencing:_ after `cutover-flip` lands, and after the first integrations are measured. The Owner moved the design
  half ahead of the review protocol chain (2026-11-25, RELEASE-GATES `review-exit`); the build stays the closing pass.

- _Captured during:_ the Owner's discussion with the project manager, 2026-11-25.

### `[ ]` **Decide what look the standard lane offers after a fix round approved at the focused scope**
- _Shapes:_ `§ Scope (provisional)`
- _Created:_ `2026-12-03`
- _Id:_ `8a307cd4`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ After complete pass 33's minor fixes were approved at the `focused` verification scope and their
  response recorded, `arc review lane read -` returned `nextLooks` with `incremental: null` and `completePass:
  ceiling-decision`: the lane offers a fix check only for minor fixes approved at the `full` scope. The Owner wanted the
  repairs checked without spending a complete pass, so three fix checks ran outside the lane's record. They found
  material defects in the repairs twice, none of it visible to the lane, and each fix commit they caused was an
  unexplained delta needing an applicability selection, with no disposition set or `verifiedFix` on record.
  `projection-team-scale`, 2026-11-24 to 11-25. The Errand capture "Keep the fix-check chain when an author-check fix
  lands after a review response" is a neighbor on the same chain proof.

- _Approach:_ a review-model decision with alternatives to record: offer the local fix check after any approved fix
  round and let the Owner decline it, or let an Owner-directed fix check be admitted and recorded at the ceiling
  without counting as a complete pass. Either way its findings round should produce the ordinary response record.

- _Captured during:_ `projection-team-scale` pre-publication review, after complete pass 33.

### `[ ]` **Add a read verb for stored planning review passes**
- _Shapes:_ `§ Scope (provisional), beside its held adversarial-pass recording entries`
- _Created:_ `2026-12-03`
- _Id:_ `bdcccc8f`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ `arc review adversarial record` writes a pass, and nothing lists or shows one, so a resuming session
  cannot take its history from the stored records as `planning-review.md` says. The flip corrects the method's text to
  name what can be read.

- _Approach:_ a new read verb (new capability); then restore the method's text.

- _Captured during:_ `cutover-flip`'s review sweep, `S5__planning-pass-history` (Owner, disposition set, 2:17 pm CT
  2026-11-25); placed by `project-manager.ARC`.

### `[ ]` **Let a fix check name what it re-examines, and let a deferred finding recur under its own ID**
- _Shapes:_ `§ Scope (provisional)`
- _Created:_ `2026-12-03`
- _Id:_ `76e6fd86`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ friction (factual), from `cutover-flip`'s pre-publication review on 2026-11-27. The incremental fix
  check after a disposition set of 41 material findings (12 fixed, 29 deferred to named destinations) re-examined all
  41: the reviewer's instructions gave it every earlier material finding, and the 29 deferred ones lie in files outside
  the 324-line fix range, so it re-reported all 29. Of its 33 findings, 29 were those re-reports, 3 were incomplete
  repairs and 1 was new. Attesting that report then failed until each recurring finding was renamed
  `fix-check-1/<id>`, because the gate refuses a finding that recurs from itself. The second disposition set deferred
  the same 29 again, each needing its full typed disposition.

- _Approach:_ two questions for the review lane. Should a fix check's scope exclude findings whose disposition is
  defer, or carry them as already-dispositioned context the reviewer does not re-report? And should the report
  contract accept a finding that recurs under its own ID, carrying its earlier disposition forward, so no renaming is
  needed?

- _Captured during:_ `cutover-flip`'s pre-publication review (2026-11-27).

### `[ ]` **Move agent review before publication, keep the PR for humans, and add an opt-in owner-review class**
- _Created:_ `2026-12-03`
- _Id:_ `160d770a`

- _Observation:_ on 2026-12-03 CodeRabbit's new review-body layout stopped PR #1433's hosted pass
  (`provider-supplemental-marker-unattributed`), and the Owner dropped CodeRabbit from this repository's review sources.
  The Owner then proposed a general posture: hosted review is for humans, and agent review happens entirely before
  publication. Without a hosted pass after publication, the frontline lane loses its meaning: it becomes one more review
  pass, at most a slot for a different model. The Owner also wants an opt-in risk class that requires human sign-off,
  meaning "I read this diff and have feedback, or none", distinct from approving the merge; in a solo repository the
  Owner signs it as owner review.
- _Evidence:_ research on December 2026 norms (three passes, not independently verified) found no norm either way on
  placement: vendors offer both local and PR review, and increasingly hand hosted findings to coding agents. The
  consistent pattern is to configure review activity apart from merge authorization, which the forge enforces. No
  standard risk taxonomy for AI-authored changes has emerged; OWASP and OpenSSF guidance asks an accountable human to
  approve security-relevant changes. GitHub never lets a PR's author approve it, so a solo owner's sign-off has to live
  outside GitHub's approvals: a record bound to the exact revision, lapsing when the head moves, named owner review
  rather than independent review (SLSA Source Level 4 needs two trusted people). A signed commit or a DCO sign-off is
  not a review attestation, and in-toto has no vetted review predicate yet.
- _Approach:_ make review placement configurable. This repository's default becomes pre-publication agent review, with
  hosted sources kept optional for adopters whose humans use them. Fold frontline into one pre-publication lane and
  express reviewer diversity as a pass rule (for example, a sensitive class needs complete passes from two model
  families). Add an owner-review obligation to the routing reasons, core and `project:` classes alike, met by a
  revision-bound record of the Owner's read and its feedback, separate from the merge approval; on a team ARC records
  the confirmation and the forge enforces who may give it. Measure what dropping hosted review costs and saves against
  the integration timings before setting the default.
- _Boundary:_ related, not absorbed: `c15b2509` in `autonomy-levels` (a team's human-review policy before the merge
  prompt), `bda801cf` (an Owner waiver of a recommended pass), `565d2303` (review cost from transcripts), ADR-034 (ARC
  governs agentic review only), and the ARC flexibility pair `6632024a` and `483bd6b4`, offered with this unit at the
  next design-slot choice.
- _Captured during:_ project-manager.ARC, 2026-12-03, from the Owner's 8:49 to 9:05 am CT remarks on PR #1433's
  CodeRabbit stop.

### `[ ]` **Let a review lane end without another Owner decision once its last pass leaves only approved minor fixes**
- _Created:_ `2026-12-03`
- _Id:_ `85478006`

- _Observation:_ on 2026-12-03 two integrations ended standard review by an Owner-accepted stop. On PR #1433 the second
  complete pass found five minor findings; the Owner approved four fixes and one deferral, and the fixes landed
  (`859d051308`). At the fixed head ARC returned `approval-required / obtain-ceiling-override`, admitted no fix check,
  and asked the Owner again: a third complete pass, or an accepted stop. The stop is composed by hand as
  `lanes.standard.terminus` in `owner-accepted` mode on the pre-publication input, and ARC drops it at the next
  Candidate advance, so it must be supplied again after the base merge (working-memory `438cc21a`; the terminus
  defects are recorded in `review-source-authority`'s draft). That decision came on top of two complete passes, a
  findings round, and the Candidate-applicability and pre-publication re-entry stops (`83aaa373`, `b9194562`,
  `8923de3e`, `7d2ad8e4`). The `planning-inbound-checks` Errand (#1441) ended the same way: two complete passes (five,
  then six major findings), then an accepted stop at the ceiling. The Owner, 1:25 pm CT: "this needs to be way more
  flexible / ergonomic in ARC; as a user encountering all this I'd just abandon using it outright rather than deal
  with all this".

- _Approach:_ count the Owner decisions a lane needs to end as a design measure, beside passes and waits. A lane whose
  last pass leaves only minor findings with approved dispositions settles once their fixes are verified, with no
  ceiling override; an accepted stop is a typed command rather than a hand-composed input, and it survives a Candidate
  advance. Apply the default-with-override rule (`6632024a`, `483bd6b4`). Decide whether this unit absorbs
  `review-source-authority`'s terminus defects or waits for them, and measure against the post-flip integration
  timings (#1433's included).

- _Captured during:_ `cutover-documentation`'s integration (Owner, 1:25 pm CT 2026-12-03, relayed by
  `integration.CD`); routed by `project-manager.ARC`.

### `[ ]` **Carry the applicability and ceiling choices in the findings round's ask, so no working-memory workaround stands in for ARC**
- _Created:_ `2026-12-03`
- _Id:_ `0c9a1d94`

- _Observation:_ since 2026-12-03 two working-memory entries have sessions do by hand what ARC should do itself.
  `6f4872a6` puts the ceiling choice in a last allowed pass's dispositions ask. The entry the Owner approved at 5:22 pm
  CT puts the applicability choice for after approved fixes in the findings round's ask, and the session records that
  answer as the selection when the stop comes, naming the Owner in `selectedBy`. ARC itself still raises each choice as
  a separate stop: #1433's integration stopped three times for applicability after approved fixes (waits of 69 min,
  4 h 3 min and 7 min) and once at the ceiling. A rule kept in one person's working memory hides the defect from
  adopters and from ARC's own record. The Owner, 5:22 pm CT: "we want to make sure ARC as product catches up to these
  kinds of workarounds, else we're blind to them as product defects".

- _Approach:_ have the findings round's ask carry the applicability choice, and at a lane's last allowed pass the
  ceiling choice, each with the session's recommendation. Record the answer as the selection when the stop comes,
  linked to the approval that gave it (the asked-twice case in `1042abaa`), and raise the stop again only when the
  movement check finds a fix outside the findings' scope, a fix grows past what was approved, or a new finding
  appears. Done when both working-memory entries can be removed. Read with `85478006` and `1042abaa`; the terminus
  entry `438cc21a` stays with `review-source-authority`. CD's integration table (33 Owner asks, about 20 at the review
  gate) is the measure.

- _Captured during:_ `cutover-documentation`'s integration and the Owner's 5:22 pm CT ruling on 2026-12-03; routed by
  `project-manager.ARC`.

### `[ ]` **Keep the trend count from resetting when one cause keeps recurring under approved fixes**
- _Shapes:_ `` `review-model.md` § Trend; `adversarial-review.md` § Sustained non-convergence. ``
- _Created:_ `2026-12-04`
- _Id:_ `16043aec`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ `review-model.md` § Trend restarts the count of looks on a cause at each Owner decision on it, and
  `adversarial-review.md` § Sustained non-convergence raises its "the loop is stuck" signal only when one cause recurs
  across three looks. In `naming-conventions`' third task-list loop (2026-12-03), one cause, the spec's description of a
  rebuild with incomplete evidence, drew a finding in six consecutive looks: pass 1 (F2), fix-check rounds 1 and 2
  (R1-F3, R2-F2), pass 2 (F1) and pass 2's round 1 (R1-F1, R1-F2). Each was an Owner-approved local correction, so the
  count restarted every time and the signal never fired. Each repair made an over-specified description of existing
  behavior more precise and overshot by one step; the loop closed only when the last fix cut the claim back to what the
  code does. The Owner rates it high priority.

- _Approach:_ Count looks on a cause across Owner decisions that approved local corrections to it, or make "recurring
  despite approved fixes" its own trigger, so the design question reaches the Owner by the third look. Pair the offer
  with a "say less" option: when per-site repairs keep overshooting, propose cutting the over-specified text back rather
  than refining it again.


- _Candidate homes:_ `review-orchestration-right-sizing` or `review-source-authority`, both planned; neither checked
  for coupling yet.

- _Captured during:_ `naming-conventions` task generation, third review loop.

### `[ ]` **Recover a published applicability selection's two-record write through every interruption**
- _Created:_ `2026-12-04`
- _Id:_ `3f6e71a0`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ resolving a `covered` or `targeted-check` Candidate applicability selection on a published singleton
  unit writes two records: the Candidate selection, then the integration boundary rebound to the new subject (with its
  staging on the in-repository backend). Three consecutive review looks on `candidate-advance-review` each found an
  interruption window between them: a failed boundary write before a later subject-neutral selection; a boundary
  written ahead of an interrupted selection, stranded once HEAD moved; and an interrupted `git add` of the rebound
  boundary, never retried after a later selection because the resolver recognizes an exact replay only at the
  record's tail. The first two were repaired (the rebind now finishes from the latest recorded selection); the third
  was deferred here (Owner, 2026-12-03), since another per-site repair would stand in for the design.

- _Approach:_ decide one recovery model for a record pair written by one command: an atomic multi-record write in the
  store, or a typed repair verb that finishes a recorded transition's dependent writes (including staging), with
  exact replay recognized through subject-neutral appends. Either touches the storage seam.

- _Files:_ `packages/arc-framework/src/scripts/review-gate/runtime/singleton-publication-applicability.ts`,
  `packages/arc-framework/src/lib/work-unit/candidate-applicability-resolution.ts` (exact replay at the tail).

- _Captured during:_ `candidate-advance-review` (rank 2), fix check round 2, 2026-12-03.

### `[ ]` **Two more interruptions of a published applicability selection's two-record write**
- _Created:_ `2026-12-04`
- _Id:_ `44d27cc6`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ read with `3f6e71a0` (the same two-record write). (1) After the Candidate write succeeds and the
  boundary write fails, a later review-applicability entry makes every retry of the recorded selection return
  `version-conflict / rerun`: exact replay compares only the literal last transition, while the rebind skips
  review-applicability entries, and a current Candidate offers no fresh selection. (2) A boundary that names the
  selection's current subject is staged whole on every successful resolution, so replaying a committed selection stages
  any later same-subject edit to the boundary file and reports `commit-selection`; staging only what the call wrote
  would strand a boundary written before an interruption.

- _Approach:_ complete the recorded selection's retry when only review-applicability entries follow it, reaching
  `commit-selection` with both records staged; stage only the boundary change the selection or its repair made,
  verified by replaying a committed selection beside an independent same-subject edit.

- _Files:_ `packages/arc-framework/src/scripts/review-gate/runtime/singleton-publication-applicability.ts`,
  `packages/arc-framework/src/lib/work-unit/candidate-applicability-resolution.ts`,
  `packages/arc-framework/src/handlers/candidate.ts`.

- _Captured during:_ `candidate-advance-review` (rank 2), complete pass 3, deferred by the Owner (2026-12-04).

### `[ ]` **Decide how a work unit's design reaches its reviewers, so the review copy can be turned off**
- _Created:_ `2026-12-07`
- _Id:_ `cb1a25b2`

- _Observation:_ the Owner put this repository's review copy off on ARC's Errand queue (5:15 pm CT 2026-12-03),
  `storage.track_design_docs: none`, once nothing reads the copy. `primary.ARC` found (2026-12-07) that no code reads
  the exported `.arc/specs/<slug>/spec-<slug>.md`, but reviewers do: it is the only way the design reaches one. A
  local pass reviews a plain detached `git worktree add` at the head with no ARC projection
  (`review-gate/hosts/local/review-materialization.ts`); a hosted review sees the diff plus pull-request-format's
  pinned "full design" link to the copy. The review guidance says only "governing project context", and nothing
  passes the stored spec to either reviewer, so under `none` a unit's reviewers would not see its spec.
- _Where the copy lives now:_ `exportWorkUnitSpec` writes and stages it at a Candidate's attest
  (`handlers/lifecycle-delivery-review.ts:407`) and after a performed Candidate response
  (`review-gate/runtime/respond-composition.ts:851`); the evidence path treatment marks it evidence-neutral, and the
  response-head continuation accepts a change to only that file. The workflows commit it (verify, prepare, the
  code-review method) and remove it at `integrate-work-unit` Step 7, before ship. Which member of a stack carries it
  is not established (delivery's first stack, CNR, needs the answer).
- _Decision for the draft:_ how each reviewer, local and hosted, receives the governing design (for example, the
  local prepare brief supplying the stored spec, and a hosted equivalent), or that reviews go without it. Either
  settles whether the copy, its lifecycle and the spec-copy question for stacks remain. Read with `995cf79a` (a
  layered PRD/RFC design gets no copy at all), routed here beside this entry.

- _Captured during:_ `primary.ARC`'s check of the `storage.track_design_docs: none` Errand's precondition,
  2026-12-07; routed by `project-manager.ARC`.

### `[ ]` **Export a layered PRD and RFC design for review, not only a single-file spec**
- _Created:_ `2026-12-07`
- _Id:_ `995cf79a`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ With `storage.track_design_docs: specs`, `exportWorkUnitSpec` (`lib/work-unit/design-export.ts`)
  reads only the `work-item/spec` record and returns without exporting when it is absent. A layered design stores its
  PRD and RFC as `work-item/companion` records (`spec-prd`, `spec-rfc`), so it reaches review with no copy at all. The
  pull-request-format method still tells authors to link both review copies of a layered pair, which nothing produces.

- _Approach:_ Either export both halves and teach the review-copy lifecycle about the pair (the Candidate response's
  export, the evidence-neutral path treatment, and integration's removal and pre-checkpoint checks, which name only
  `spec-{name}.md`), or drop the pair from the pull-request-format method. `strategy-state-storage.md` now says a
  layered pair is not exported; change it with the fix.

- _Captured during:_ `cutover-documentation`'s integration review, standard pass 2.

### `[ ]` **Dispose of planning-review findings by whether they change the work, as the Owner ruled for CDR's task list**
- _Created:_ `2026-12-07`
- _Id:_ `0f143119`

- _Observation:_ `cutover-decompose-removal`'s task-list review ended pass 2 (cap 2) with 11 major findings. Before
  an over-cap pass 3, the Owner set its disposition rule (2026-12-07, 1:15 pm CT): "anything that is implementation
  detail that doesn't actually impact anything during said impl - would be a minor local correction - isn't worth
  spending time on. anything that changes the kind of work (or correctness of it, or prevents it from missing things
  it would otherwise in impl itself), etc, is". As applied:
  - Fix a finding only if it changes the kind of work, its correctness, or what the build would otherwise miss: what
    gets deleted or kept, behavior a user or another unit sees, what a durable record says, whether a required check
    runs.
  - Fix an error the step's own commit gate would catch only when the fix is a line or two; it never triggers a
    fix-check round by itself.
  - Cut a bookkeeping or trivia claim (counts, wording, descriptions of current behavior that change nothing built)
    rather than correct it.
  - Run a fix-check round only when a fix under the first rule changes a step of the plan.
  - The reviewer's brief and rubric stay unchanged. The rule governs dispositions only: every finding still goes to the
    Owner, and dismissing one stays the Owner's call.
  - If a pass again finds many first-rule findings in new places, cut the plan back to its rules instead of running
    another pass.

  Pass 3 returned 7 findings: 5 fixed, and 2 left as they were by the Owner's decision. Its one fix-check round found
  only three overstated claims in the notes, which were cut, and the loop closed about an hour after the rule was set.
  The record is `arc review adversarial` pass 3 for `cutover-decompose-removal` (activity `task-generation`), with its
  notes' § Task-list review. Until this unit lands a disposition rule, working memory carries it for reviews of
  drafts, specs and task lists.

- _Approach:_ fold it into the throughline as the disposition test the findings ask carries (fix, cut, or gate-caught
  and small). Read it with `16043aec` (the trend count), `0c9a1d94` (what the findings ask carries), `85478006`
  (ending a lane once only approved minor fixes remain) and `a7c8e31a` (one material finding per cause). Decide whether
  it extends to code review and verification, where "the build" is the change under review.

- _Captured during:_ `project-manager.ARC`, from `generate-tasks.CDR`'s handoff. The Owner, 2026-12-07, 4:16 pm CT:
  "pass it to the PM (the proposd entry) - it may be worth adding to WM or otherwise integrating, but let them route it
  and decide".

### `[ ]` **Weigh how many movement checks a command needs: each reads fresh, and they are review's largest Git repeat**
- _Created:_ `2026-12-08`
- _Id:_ `2093f48b`

- _Observation:_ `git-read-reuse`'s create-spec (2026-12-07) found that the movement checks (`observeEndpoints`, run
  before and after the applicability decision, and elsewhere) make 906 of the 916 repeats of its third reader fix in
  `review-status-base-movement`, at `main` `00c64171`. Its review then showed they must read fresh. A shared
  merge-base answer let the final check reuse the initial one: fresh reads caught `base-moved`, reuse returned
  `applicable`. That unit therefore cut sharing back so that every movement check and every read under a held review
  lock reads fresh. The review suites keep that cost; Windows times them out nightly.

- _Approach:_ when the throughline names which checks must hold, decide how many movement checks each command needs
  and where they sit. Fewer checks, each fresh, is a lever no read-reuse work can take. Measure with `git-read-reuse`'s
  counter.

- _Captured during:_ `project-manager.ARC`, from `create-spec.GRR`'s scoped fix check, 2026-12-07.

### `[ ]` **Decide whether a hosted-only singleton lane's clean result still needs `arc review resolve -`**
- _Created:_ `2026-12-07`
- _Id:_ `35e0a2b8`

- _Observation:_ `integrate-work-unit.md` Step 2's `clean / complete` arm has an ordinary singleton feed the hosted
  await's `attempt` to `arc review resolve -`, whose request needs the routed `standardReview` projection. Where the
  lane has routed a local pass, status and respond carry that projection: `integration.CTSR` (2026-12-07, 5:17 pm CT)
  took it from `arc review status --target`'s `action.standardReview` and `routedObligation.singletonLocalAction`,
  sent it unchanged with the `attempt` and `completedPasses: 4`, got `pass-complete`, and status then read `settled`.
  Where the lane's only pass is hosted, nothing carries it: in `adopter-install-authority`'s integration (#1466),
  status offered only the hosted request action (`target`, `provider`, `coverage`), so the call could not be composed.
  Status nevertheless read the routed obligation as `settled` ("Hosted source `codex-pr`") from the lane progress
  `arc review hosted await` had stored, and Phase 2 and the integration checkpoint passed without the call.
- _Open cases:_ before cutting or narrowing the arm for hosted-only lanes, check whether resolve writes anything status
  or the checkpoint reads for a singleton in a fix-check chain, and under `full-final` after findings, where a clean
  look follows approved fixes.
- _Approach:_ for a hosted-only lane, either drop the call where the hosted await already settles the lane or have
  status carry the projection there too. For callers that still need resolve without a carried projection,
  `review-request-contracts`' `D4.4` is the contract fix (derive the projection from `routingFacts`); this is another
  instance of it, not new scope there.

- _Captured during:_ `adopter-install-authority` integration, 2026-12-07 (Owner-requested routing, placed by the PM).

### `[ ]` **Move review procedure from prose into command results and checks (guidance audit, review slice)**
- _Created:_ `2026-12-08`
- _Id:_ `d5bc5ad7`

- _Observation:_ The guidance audit classed every line of the review methods and the verification-to-integration
  workflows: 16 files and the review block of `AGENTS.md`, 257,686 bytes at `3803f2b580`. By class: 28% is procedure a
  session carries out by hand that a command could perform or print (71.0 KB); 19% restates what a command already
  prints, performs or refuses (50.0 KB); 6% repeats a rule another passage states (15.4 KB); 4% a check or typed refusal
  could own (11.1 KB); 30% is judgment that needs a model's reading (77.7 KB); the rest is structure and approval
  callouts. `integrate-work-unit` is 85% the first two classes.

  Two facts from 56 session transcripts (10-20 to 12-08) shape the list:
  - 98% of 5,450 runs of the review, integration, Candidate and delivery commands were piped through a filter or
    redirected to a file, including all 406 runs of `arc review status`. Sessions write a script to pull out the state,
    the action name and the payload, then another to feed the payload to the next command.
  - In every result a session read whole, `nextAction` was a bare name. `arc review status` returns
    `review-hosted-request` and a payload; only the workflow says which command takes it. The checkpoint's and the
    merge's remedies, `arc delivery entry inspect`, `arc attest`, `arc publish` and refusals do name a runnable
    continuation.

- _Approach:_ sort the design's text moves into three groups.

  **Cut once the design says so; the command already carries it (65 KB):**
  - `integrate-work-unit` § 10's checkpoint, merge and retry arms (10.0 KB): each result carries `remedy.text` and
    `remedy.argv`, or `attestArgv`. Parsed checkpoint results showed six of the 33 state and action pairs § 10 names.
  - The release-notes format rules, which the readiness facts already refuse as `malformed-release-notes`; § 11's
    account of what `arc teardown` does; § 3's settled-review check. `review-settled` is in the workflow three times
    and in no source file.
  - `review-triage`'s account of what `arc review respond` copies, renders and binds (5.2 KB), and `review-response`'s
    planner states (4.7 KB).
  - `code-review-standard` and `code-review-frontline`, whose defaults the typed `standard-review/v1` contract renders.
  - Duplicates: convergence and "a complete pass never replaces a fix check" in five places (home `review-model`
    § Convergence and permission); severity and gating in three (home `review-triage` § 2); chunked carrier mode in
    three; the pass caps in four, and in no source constant. `review-model` § Review family is a 4.9 KB table of links
    that every review method loads.

  **Needs CLI work first (82 KB):**
  - Every review result names its continuation as a command line with its input, as the checkpoint's remedies do, or
    one driver walks the chain (`b4c2a732`). This carries 22.3 KB: `integrate-work-unit` § 2, `prepare-work-unit`'s
    state list, `code-review`'s local, hosted-await and settlement sections, `review-response`'s leaves.
  - One verb opens the singleton change request: exact-head validation, the lock, creation, the host template and the
    pinned design link (8.9 KB of `integrate-work-unit` § 1, plus 1.9 KB of `pull-request-format`).
  - One verb owns the review copy's export, commit and removal, now hand steps in four files (`cb1a25b2`, `995cf79a`).
  - The checkpoint runs the reconcile and shows the host's review in its ready evidence (`3338762c`); the merge calls
    closeout and the configured archive (`b838cc68`).
  - `arc review pre-publication` keeps its own continuation and sizes its own target; each carrier measures its own
    target instead of a separate chunk gate (`a06df87c`, `cac81d52`).
  - The findings round becomes one resumable action (`6b83a3b1`); `respond` prints the fix commit message and returns
    the lane's earlier rejections; an offer carries the lane's counts and the looks it admits (`0c9a1d94`).
  - `arc review hosted await` returns the check state with its pending result, replacing a fixed diagnostic call.
  - Adversarial review has one command, `record`. Its prompt, report schema, fix-check prompt, kept reviewed versions,
    kept prompts and report layout are 12.0 KB carried by hand (`438f2bfe`, `bdcccc8f`, `11aa9224`).
  - Checks and refusals: the verified-fix replay refuses without gate evidence at the approved scope (the mapping is
    written four times); `arc attest` refuses on a pending capture, missing member-close evidence, no merge gate at the
    head, an unmet criterion or changed criterion text; a durable Owner-accepted terminus for an exact Errand target
    replaces a conversational one (`df71b130`); the record verb refuses a pass whose named approval is missing or spent;
    a title check under `merge.strategy: squash`.

  **Stays as prose (78 KB):** shared causes, successor passes, the re-inspection test and the trend readings
  (`review-model`); the adversarial identity contract, exit-gate judgment, fold grounding and context provisioning;
  the rubrics (`spec-review`, `code-review-author`); verifying a finding against source and grading it; the risk call;
  what a pull request says; the criteria walk and its marking; alignment and completion notes. The successor-pass
  judgment is written in three files and one home would serve.

  For the output itself: print a short reading first (the state, what to do next, the exact command, any approval
  text) and keep the JSON behind a flag.

- _Captured during:_ the guidance audit's review slice (`audit.ARC`, 2026-12-08), an investigation that changes no file.
  The method text was present in every session that ran these commands, so the transcripts do not show whether a
  session manages without it; the audit's pilot tests that.

### `[ ]` **Three more review-procedure moves from the guidance audit, beyond its review slice**
- _Created:_ `2026-12-08`
- _Id:_ `2ee5a63e`

- _Observation:_ The rest of the guidance audit found three passages outside the review slice that belong to this
  unit's design. They add to entry `d5bc5ad7`.
  - **`run-errand` § Ship — full protection, 26.6 KB (L198–555 at `3803f2b580`),** is a third hand-written dispatch
    over the same review and merge commands as `integrate-work-unit` § 2 and `prepare-work-unit` § 2. It names 47
    distinct state and action pairs and 17 commands; 25 of the pairs and 13 of the commands are also in those two
    workflows. In 56 transcripts it was read 410 times in 16 sessions, 19 of them whole, as sessions returned to it by
    line range to find each arm.
  - **The `arc review changeset resolve` dispatch is written five times:** twice in `process-task-loop` (3.3 KB), and
    in `verify-work-unit` Step 2, `code-review` § Chunk gate and `integrate-work-unit`.
  - **`DEV-RULES.PROJECT` § Hosted CI before verification attests, 1.0 KB, always loaded,** named in 22 of 56
    sessions: verification attests only on a passing run at the pushed head with no diagnostic input set.
  - Eight of working memory's ten interim entries (10.6 KB together, loaded at every start and compaction) are
    review workarounds; each names the unit that retires it.
  - A stricter recount of how sessions consume `arc review` output (standard output only, a redirect of standard
    error alone not counted) gives the same share as `d5bc5ad7`: 98% of 6,941 runs were piped or sent to a file.

- _Approach:_ the driver or named-continuation convention from `d5bc5ad7` retires the Errand dispatch with the other
  two; each carrier sizing its own target retires the five `changeset resolve` copies; `arc attest` checks for the
  passing run itself.

- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), an investigation that changes no file.

### `[ ]` **Build the head-bound review model's Git reads without the repeats the Candidate paths measured**
- _Shapes:_ `§ Direction So Far — the head-bound review model's readers.`
- _Created:_ `2026-12-08`
- _Id:_ `30b7936f`

- _Observation:_ `git-read-reuse` measured repeated Git reads in the review and Candidate commands at `00c64171`. A
  start that repeats an identical successful read made earlier in the same invocation is 44.6% of
  `pre-publication-delta.test.ts`'s starts and 55.0% of `review-status-base-movement.test.ts`'s; reads a command-scoped
  memo could serve are 24.8% and 26.7% (25.9% in `pre-publication-correction-proof.test.ts`). The contribution
  coordinate reads (`verifyCoordinate` and `readContributionCoordinate`, the same `rev-parse --verify <oid>^{commit}`
  and `rev-parse <oid>^{tree}` pair) make 48% and 76% of those servable repeats; the Candidate subject's merge base and
  file listing (`collectGitCandidateSubject`), `readMergeBases` and `privateCandidateGitProof` make most of the rest.
  All of them sit on the Candidate code this unit deletes, so `git-read-reuse` took those readers out of its scope
  (Owner, 2026-12-08, 9:03 am CT) and leaves their reads to the design that replaces them.

- _Approach:_ A design input, not a decision. When the head-bound model's readers are designed, read each exact-head
  fact once per command and pass it down. What `git-read-reuse`'s task-list review established about reusing such
  reads: key an answer on full object IDs and the exact argument list; while a review lock is held, serve no answer
  read before the lock was taken and keep none read under it; bind each composition's review ports to its own work
  item; and a command's own fetch can change a commit's `^{tree}` when a configured refspec maps a fetched ref into
  `refs/replace/` (reproduced), so an object answer is not stable across a fetch the command makes. The
  `prepareMovedCandidate` fixture (39.7% of `pre-publication-delta.test.ts`'s starts) was left per case for the same
  reason, for this unit's rewrite of that suite.


- _Captured during:_ `git-read-reuse`'s task-list review.

