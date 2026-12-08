# Inbound

## Inbound

### `[ ]` **Compose chunk-scoped results with RSC's terminal-producer and logical-pass boundary**
- _WU_Target:_ `chunk-scope-binding`
- _Created:_ `2026-09-16`
- _Id:_ `7c67f7a7`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Observation:_ RSC's approved proportionality revision consumes one complete terminal producer per logical pass,
  including the existing aggregate after manual chunk review. It no longer prepays for ordered producer lists,
  per-chunk identity, or multi-producer union validation. Those belong with the carrier that can establish them;
  the existing chunk-scope draft owns scope-aware receipt/reduction but does not yet record this consumer seam.

- _Approach:_ when designing automated chunk scopes, re-ground against `spec-review-signal-convergence.md` and the
  then-landed source. Preserve one logical pass across chunks, retries, and safe fallback; distinguish completed
  logical passes from complete coverage. Compose native source admission/result identity rather than assuming a
  generic RSC execution envelope exists. Decide how carrier-proven complete scope union reaches convergence, binding
  every contributing finding to its immutable producer and approved disposition; partial or duplicate scopes cannot
  manufacture clearance. Keep working manual chunk aggregation available while introducing the automated carrier.

- _Boundary:_ coordination input, not an RSC dependency or a settled chunk-carrier API. RSC retains verified signal,
  response-before-continuation, and cap authority; chunk-scope-binding owns per-chunk transport/identity, scope-aware
  receipts, and union proof. Review this seam in that WU's normal design gates, without copying RSC's old speculative
  `reviewOperationIds` contract as a requirement.

- _Captured during:_ `review-signal-convergence` approved design reduction, 2026-09-07.

### `[ ]` **Concurrent review checkouts need a deliberate cap, and only the chunked path has one**
- _Created:_ `2026-07-26`
- _Id:_ `bbb12236`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-26).

- _Observation:_ How many review checkouts may exist at once is a real question, but only on the chunked path.
  Non-chunked frontline review materializes exactly one checkout and runs sequentially, so it has no concurrency to
  bound. Chunk projection is where several checkouts coexist — the observed case left four surviving a sibling work
  unit's integration — so a cap belongs to the machinery that creates them, not to the shared lifecycle.

- _Observation (adjacent finding):_ the checkouts that were observed all sat at one head with scope carried
  separately, so their count reflected a parallelism choice rather than a requirement. Whatever cap is chosen,
  the count is a knob, not a constraint the design imposes.

- _Approach:_ decide the cap alongside the registration-isolation pattern that `review-checkout-lifecycle` settles
  for the frontline path — an isolated per-review checkout changes what a concurrency limit is protecting against,
  so read that decision before fixing a number.

- _Captured during:_ `review-checkout-lifecycle` drafting, 2026-07-26 — surfaced as an out-of-scope knob while
  stripping speculative machinery from that draft.

### `[ ]` **Keep one finding identity from a chunked aggregate to the commit body**
- _Shapes:_ `binding every contributing finding to its producer and approved disposition.`
- _Created:_ `2026-10-24`
- _Id:_ `5087cd57`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24).


- _Observation:_ `storage-ref-backend`'s aggregate numbered findings `AGG-01`…`AGG-81` by chunk, while the approved set
  and commit bodies use `F1`…`F81` by severity, joined only by a hand-kept map; the CLI's coverage offer cites
  `standard-pass-1/AGG-nn`.

- _Approach:_ one finding identity carried from the aggregate prompt through the approved set to the commit body.

- _Evidence:_ `standard-pass-1/fix-map.md` under `storage-ref-backend`'s review and measurement evidence (kept outside
  the repository), `verification/prepublication/`.

- _Captured during:_ triage of `storage-ref-backend`'s process lessons, 2026-10-24.

### `[ ]` **Qualify finding labels by look, and carry the report's numbering back to the aggregate**
- _Shapes:_ `the entry "Keep one finding identity from a chunked aggregate to the commit body".`
- _Created:_ `2026-10-28`
- _Id:_ `104d9860`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-28).


- _Observation:_ two more instances from `storage-ref-backend`. A disposition report numbers findings F1…Fn per look,
  so a trend rationale citing pass-1 findings by their labels rendered beside this look's own F2 and F8 (caught before
  approval). And the CLI put a carried-forward finding first, so report numbers differ from the aggregate's from F8 on,
  while commit footers cite report numbers.

- _Approach:_ label a reference to an earlier look by that look, and have the respond result carry the map from report
  label to finding.

- _Evidence:_ `fix-check-1/disposition-report-1.txt` against `-2.txt`, and `standard-pass-2/f-map.json`,
  under `storage-ref-backend`'s review and measurement evidence (kept outside the repository),
  `verification/prepublication/`.

- _Captured during:_ triage of `storage-ref-backend`'s process lessons, 2026-10-24 (Owner-approved).

### `[ ]` **Scope resolved-finding context for chunked reviews**
- _Shapes:_ `the per-chunk review source's reviewer instructions: what prior-finding context each chunk, seam and`
- _Created:_ `2026-10-28`
- _Id:_ `c134567b`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-28).

  aggregate review carries.

- _Observation:_ Native fourth-pass reviewer instructions included 242 resolved-finding locus/title pointers in
  every scope, including chunks with no relation to most pointers. The instructions totaled 66,516 characters and
  were repeated across 61 fresh chunk, seam and aggregate contexts. No controlled evidence establishes that this
  caused missed findings; it is a measurable recurring context cost and a potential attention/anchoring issue.

- _Approach:_ Assess whether prior-finding guidance can be scoped without losing exact source binding,
  complete coverage or needed regression context.

- _Files:_ `packages/arc-framework/src/scripts/review-gate/local-prepare.ts`; `standard-pass-4/progress.json`
  records the context disclosure and exact review inputs, in `storage-ref-backend`'s private verification
  directory (checkout-local).

- _Scope:_ Native review context composition; deferred design work.

- _Captured during:_ storage-ref-backend fourth complete review, 2026-10-26; Owner requested capture.

### `[ ]` **Replace a chunked review's per-round scope scripts with verbs**
- _Shapes:_ `Purpose — a per-chunk review driven by tooling rather than hand-assembled on each run; this scope stage is`
- _Created:_ `2026-10-30`
- _Id:_ `f5b2bdc9`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-30).

  that hand assembly.

- _Observation:_ `storage-ref-backend`'s review accumulated 323 per-round scripts, about 40k lines, across 47 round
  directories, each round's set rewritten with its scope IDs hard-coded; a copy without its repository clones is
  kept outside the repository. Most of it translates between ARC's own outputs and inputs and carries no judgment.
  The stage this entry covers:

  1. Scope: inventorying the range by path treatment, checking a partition's closure, coverage union, and seam
     derivation (`guard-partition`, `build-scopes`, `build-seams`), and freezing the review inputs and hashing the
     context projection so a report can be bound to what its evaluator saw (`freeze-inputs`, `original-sources`).

  The judgment is small by comparison: partition boundaries, which earlier findings each chunk must resolve, and
  triage.

- _Approach:_ close the verb gaps rather than ship scripts. ARC already owns the schemas and the guidance renderer,
  so shipped scripts would be a second, untested copy of that contract; verbs keep it in one place. Let the agent
  supply judgment as declarative input (a partition with each chunk's required priors) that the verbs consume.

- _Siblings:_ the evaluator and report stages went to `review-evaluator-isolation`, and the response stage's request
  composition and evidence capture to two `review-request-contracts` entries.

- _Captured during:_ `storage-ref-backend` pre-publication review, pass 8 and its fix checks, 2026-10-29.

### `[ ]` **Give a chunked local review's evaluator and report stages the verbs agents now script per round**
- _Shapes:_ `Purpose — a per-chunk review driven by tooling: the evaluator and report stages, with run replacement`
- _Created:_ `2026-12-08`
- _Id:_ `84e06486`
- _Routed from:_ cf71d44e-9905-4947-8944-20a77b55260a § Inbound

- _Observation:_ `storage-ref-backend`'s review accumulated 323 per-round scripts, about 40k lines, across 47 round
  directories, each round's set rewritten with its scope IDs hard-coded; a copy without its repository clones is
  kept outside the repository. Most of it translates between ARC's own outputs and inputs and carries no judgment.
  The stages this entry covers:

  2. Evaluators: rendering reviewer prompts, by importing the private `renderStandardReviewReviewerInstructions` from
     `src/scripts/review-gate/policy/`; recording launches and the concurrency queue; holding the seam and aggregate
     until the chunk reports they read are audited (`check-ready`); retiring a dead evaluator without losing its
     scope; and composing follow-up prompts for an incomplete report.
  3. Reports: auditing each report against the report schema and its required prior findings, building the
     aggregate's context, verifying what the aggregate was given, and normalizing the aggregate into the attest
     request.

  The judgment is small by comparison: partition boundaries, which earlier findings each chunk must resolve, and
  triage.

- _Approach:_ close the verb gaps rather than ship scripts. ARC already owns the schemas and the guidance renderer,
  so shipped scripts would be a second, untested copy of that contract; verbs keep it in one place. Let the agent
  supply judgment as declarative input (a partition with each chunk's required priors) that the verbs consume.

- _Siblings:_ the scope stage went to `chunk-scope-binding`, and the response stage's request composition and evidence
  capture to two `review-request-contracts` entries.

- _Captured during:_ `storage-ref-backend` pre-publication review, pass 8 and its fix checks, 2026-10-29.

### `[ ]` **Carry each contributing evaluator's disclosure into a chunked review's attested aggregate**
- _Shapes:_ `Purpose — a per-chunk review driven by tooling: the evaluator and report stages`
- _Created:_ `2026-12-08`
- _Id:_ `6e3cb941`

- _Observation:_ `review-evaluator-isolation` has every local evaluator state what it loaded, and has
  `arc review local attest` refuse an author's run or one whose brief carried the author's reasoning. In a chunked
  pass only the aggregate is attested, so each chunk and seam evaluator makes the same statements in its report, the
  attested disclosure lists every contributor's beside the aggregate's own, and the worst label governs
  (`review-evaluator-isolation`, Design, In a chunked pass). Until chunks have identities, ARC cannot check that the
  list of contributors is complete, and the session's orchestration carries it by method text.

- _Approach:_ The chunk-series driver collects each contributor's disclosure with its report, binds it to the chunk's
  identity, and supplies the complete list at attest. When a contributor is replaced, the driver replaces every report
  that read its conclusions.

- _Captured during:_ `review-evaluator-isolation`'s draft design, 2026-12-08; route confirmed by the Owner at 3:57 pm CT.

