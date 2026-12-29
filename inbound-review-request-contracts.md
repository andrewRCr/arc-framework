# Inbound

## Inbound

### `[ ]` **Narrow public review schema discovery to the requested command**
- _WU_Target:_ `review-request-contracts`
- _Created:_ `2026-09-16`
- _Id:_ `44e1da2c`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Interim extraction:_ `USER-INBOX § Errand` **Return only the requested review schema closure** narrows output for
  the three already-discoverable commands. This entry retains the generalized command-registration and caller-input
  redesign, including deriving `standardReview` and `targetId` rather than documenting fabricable inputs.

- _Observation:_ `arc review chunking resolve --schema` emitted roughly 2.8 MB containing the entire registered
  schema bundle when the executing session needed only the small root request contract. The volume was too large for
  the harness result boundary and still forced a source-code search for the actual input shape, turning a routine
  typed invocation into both wall-clock and context overhead.

- _Approach:_ make command-level schema discovery return the selected root schema plus only its reachable
  definitions, or provide a concise request-only projection alongside the full registry bundle. Keep the result
  machine-readable and sufficient to compose the command without source inspection.

- _Additional evidence:_ PR #575 re-entry found `arc review chunking resolve --schema` usable, while both
  `arc review resolve --schema` and `arc review hosted request --schema` rejected the flag. Composing those two
  routine requests therefore required source searches during an already overlong correction cycle.

- _Composition gap:_ the policy driver accepted an explicit Owner-forced `codex-pr` source for an Errand, but the
  hosted-request boundary rejected that same invocation field as delivery-member-only. Naming `provider: codex-pr`
  still produced the correct request, but the submit-ready policy action does not round-trip unchanged across the
  next public boundary. Derive or project the hosted input so one command's typed continuation cannot require the
  caller to remove a field the next command declares invalid.

- _Captured during:_ `hosted-review-ci-failure-surfacing` PR #567 review routing, 2026-09-07.

- _Additional evidence captured during:_ `serialize-subprocess-heavy-local-test-tiers` review correction, PR #575,
  2026-09-08.

### `[ ]` **Consolidate public review command registration metadata**
- _WU_Target:_ `review-request-contracts`
- _Created:_ `2026-09-16`
- _Id:_ `0a28f49a`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Observation:_ adding one schema-discoverable review command required synchronized edits across the CLI tree,
  discoverable-command list, interaction declarations, shared raw-Git command family, request-schema registration,
  envelope registration, three hard-coded schema inventories, and two command-input matrices. Focused command,
  handler, workflow, and schema tests passed while the broad unit suite alone found one omitted family mapping.
  The scattered authority creates source-navigation overhead and makes a locally complete command easy to leave
  globally incomplete.

- _Approach:_ during request-contract design, evaluate one command registration record that composes the public
  path, input/discovery contract, schema IDs, result mode/envelope, and declared infrastructure capabilities, then
  derives the relevant inventories and test matrices. Retain independent generated/audited checks where they prove
  a distinct boundary; remove only duplicate hand-maintained enumerations, not fail-closed coverage.

- _Boundary:_ this is evidence for the generalized request-contract design, not another interim command Errand.
  Preserve the command-input interaction audit and schema-artifact completeness guarantees while reducing manual
  registration fan-out.

- _Captured during:_ `planning-grooming-review-exemption` implementation, 2026-09-07.

### `[ ]` **Distinguish a wrong review-status entry point from an evidence failure**
- _Created:_ `2026-09-16`
- _Id:_ `bbb5b0e0`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-09-16).

- _Observation:_ `arc review status --work-unit <slug>` on a work unit with no self-contained delivery status
  action returns `status-unavailable` carrying the remedy "Review status could not read its repository or host
  evidence. Resolve the operational failure, then re-run ...". No operational failure occurred. `--work-unit`
  resolves the live stacked-delivery review continuation, and the applicable entry point for an Active
  pre-publication work unit is `arc review pre-publication <name>`. The remedy sends the reader to debug evidence
  reading instead of switching commands.

- _Approach:_ separate "this work unit has no delivery status action" from "evidence could not be read", and point
  the first at the applicable entry point rather than at an operational remedy.

- _Note:_ infra smell — this sits on the review-gate status composition surface and may carry a design fork
  between correcting the message and routing a wrong-door invocation to the applicable command. Re-triage at drain.

- _Scope:_ review-status entry-point classification and its remedy text; no change to delivery status authority or
  to the pre-publication procedure.

- _Captured during:_ `candidate-reroot-recovery-frame` planning, 2026-09-11.

### `[ ]` **Bind local review targets to the current protected-base identity**
- _Created:_ `2026-08-20`
- _Id:_ `6933043e`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: review-request-contracts`), housekeep drain (2026-08-20).
- _Concern:_ local review accepted a stale local `main` as authoritative and prepared a 178-commit target for a
  one-commit Errand. Derive or verify the base against the current protected-base identity, while retaining an
  explicit provenance-bearing historical-SHA arm and returning the established base identity in the envelope.

### `[ ]` **Make local dispositions round-trip through public response re-entry**
- _Created:_ `2026-08-20`
- _Id:_ `402e51e1`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: review-request-contracts`), housekeep drain (2026-08-20).
- _Concern:_ the emitted local source reference contains a runtime-only field rejected by `review respond`, and the
  clean-tree/attestation ordering can destroy the reviewed Candidate lineage before response settlement.
- _Fold-in:_ make emitted references directly acceptable at the public boundary and expose one typed next action
  that preserves the reviewed Candidate while composing response, cleanliness, and re-attestation safely.

### `[ ]` **Make review-verb judgment inputs durable and status inputs derivable**
- _Created:_ `2026-08-20`
- _Id:_ `e005a337`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: review-request-contracts`), housekeep drain (2026-08-20).
- _Concern:_ prepublication routing/self-review facts disappear across reinvocation, while `review status` requires
  an opaque target reference derivable from the same head flags its caller already holds.
- _Fold-in:_ persist judgment inputs by Candidate/subject identity, invalidate them on exact movement, move rejected
  fact diagnostics into JSON, and add a head-flag derivation arm for status.

### `[ ]` **Expose a review-owned per-requirement qualification projection**
- _Created:_ `2026-07-28`
- _Id:_ `a4b8f3af`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: review-request-contracts`), housekeep drain (2026-07-28);
  captured during `chunked-delivery` draft-design forward-compatibility pass.
- _Concern:_ Terminal delivery assurance must know whether each review requirement is merge-admissible without
  reconstructing the target → requirement → request → receipt chain. `ForwardGateProjection` exposes one complete
  singleton chain; deferred assurance groups may project several requirements from one receipt. Coupling delivery
  to raw receipt cardinality would force a rewrite when groups land.
- _Fold-in:_ public `RequirementQualificationProjection` over caller-held target/requirement facts — closed
  `qualified | nonblocking | blocked | stale` outcomes preserving required-vs-recommended policy, plus exact
  reasoned routing for the exempt case. Group planning stays in `chunked-delivery`.

### `[ ]` **Bind delivery assurance subjects into exact-target review requirements**
- _Created:_ `2026-07-28`
- _Id:_ `4c970974`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: review-request-contracts`), housekeep drain (2026-07-28);
  captured during `chunked-delivery` draft-design assurance-record pass.
- _Concern:_ Cross-deliverable seam coverage without assurance groups needs the ordinary review requirement to
  name what it covered. Scheduling a seam on its latest incident deliverable is not evidence.
- _Fold-in:_ public `ReviewCoverageBinding` derivation binding exact target, plan revision, member/seam subjects,
  incident generations, and reviewer-guidance digest into requirement identity. Named seams are required assurance
  dimensions (cannot route exempt). Not `chunk-scope-binding` partial-scope algebra or multi-target assurance
  groups.

### `[ ]` **Bound hosted-review result transport and retain concluded outcomes**
- _Created:_ `2026-09-07`
- _Id:_ `691e49b4`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: review-request-contracts`), housekeep drain (2026-09-07);
  captured during `delivery-native-stack-composition` dogfooding.
- _Concern:_ large hosted results can exceed the command transport boundary, while a concluded provider outcome
  can become unreachable after the transient response channel closes.
- _Fold-in:_ expose a bounded durable result reference and retrieval contract tied to the exact request and target.
  Continuation-input readiness is extracted as an immediate Errand; this item owns the durable transport design.

### `[ ]` **Make review request shapes discoverable and their projections derivable**
- _WU_Target:_ `review-request-contracts`
- _Created:_ `2026-09-19`
- _Id:_ `350cf8c4`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-19).


- _Observation:_ the WU's stated purpose — "make every review request shape discoverable and derivable from
  caller-held facts, eliminating hand-authored projections" — has two concrete field instances from the
  `delivery-request-identity` errand:

    - **Discoverability.** Only `review-chunking-resolve`, `review-planning-grooming-resolve`, and
      `review-frontline-run` are registered in `ReviewPublicRequestSchemaId`, so only those three expose
      `--schema`. `review resolve`, `hosted request`, `hosted await`, `respond`, `reduce`, and `errand merge` are
      recoverable only by reading Zod sources or mining validator errors — and error-mining cannot reveal an
      optional field.

    - **Derivation.** `run-errand.md` § Ship instructs the agent to supply "the routed `standardReview`
      projection", but `resolveReviewRouting` and `projectStandardReviewObligation` are library-only; there is no
      CLI. Composing it honestly here meant running both through `tsx` against source. The alternative an agent
      under pressure takes is hand-authoring `{obligation, reasons, rubricVersion, rubricDigest, retrigger}` and
      handing fabricated routing evidence to a verb that treats it as derived. Compounding it, of the nine
      `ReviewRoutingFacts` only five are caller judgments; `changeSetState`, `assurance.*`, and `activity.*` are
      repo and config state the caller must nonetheless supply. `activity` was guessed in this errand and
      happened to match.

- _Approach:_ an `arc review routing resolve -` taking only the five caller-owned judgments and deriving the rest
  from repo and config state would close the derivation hole; registering the remaining request schemas closes the
  discoverability hole. Both are this WU's stated purpose rather than additions to it.

- _Interim:_ an Errand (§ Errand, "Publish the `errandMergeRequest` skeleton agents must hand-compose") documents
  the one envelope still lacking a machine-readable source; it is superseded wholesale by the typed work here. It
  covered three envelopes when written and was reduced on 2026-09-19, once `--schema` reached the other two.

- _Update (2026-09-18):_ the discoverability half above is now discharged for five of its six verbs — `review
  resolve`, `hosted request`, `hosted await`, `respond`, and `reduce` each expose `--schema` against a registered
  strict-current root, per `D4.1`'s identity convention. `errand merge` is untouched: it is an integration-domain
  schema with no counterpart to `handleReviewRequestSchema`, left to its owner. The derivation half is unaffected,
  and a sibling entry records that a registered schema can still be looser than the validator it stands for.

- _Captured during:_ the `delivery-request-identity` errand, 2026-09-18.

### `[ ]` **Let hosted await re-derive its action instead of requiring verbatim round-trip**
- _WU_Target:_ `review-request-contracts`
- _Created:_ `2026-09-19`
- _Id:_ `f67974b1`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-19).


- _Observation:_ `arc review hosted request -` returns an `action` that `arc review hosted await -` requires
  **unchanged**. In a terminal session that means transcribing a deeply nested object — handle, target, artifact
  IDs, full vehicle including the whole `standardReview` projection — out of command output and back into a file,
  once per await, and again on every `pending / await` continuation. This is the WU's "opaque target identities"
  concern in its sharpest form.

- _Severity:_ this is correctness-shaped, not ergonomic. A transcription slip does not fail loudly — it produces a
  well-formed await bound to slightly wrong coordinates. Nothing in the envelope is human-checkable at a glance,
  and the round-trip repeats under exactly the condition that invites haste, a long pending wait.

- _Approach:_ let `hosted await` re-derive the action from `{repository, pullRequest, headSha}` plus the operation
  the request already persists, or accept that operation's ID. The verbatim-action contract can remain the
  fallback rather than the only path.

- _Captured during:_ the `delivery-request-identity` errand, 2026-09-18.

### `[ ]` **Make a hosted review request idempotent for its exact target**
- _WU_Target:_ `review-request-contracts`
- _Created:_ `2026-09-19`
- _Id:_ `4bd55c00`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-19).


- _Observation:_ invoking `arc review hosted request` twice for the same provider, repository, pull request, and
  head posted two `@coderabbitai full review` comments six seconds apart on PR #652. The command carries every
  fact needed to recognize the repeat — it already returns a `handle` naming the exact artifact it created — and
  the policy driver still reported `pass: 1` with `consumedPass: false`, so the second provider run was spent
  outside the accounting entirely.

- _Why the accounting gap is the real cost:_ the duplicate produced a **second, distinct review** with its own
  Major finding that the first review did not report. Two reviews existed against one head while the lane
  believed no pass had been spent, and the second was nearly missed because nothing in the typed state named it.
  Unmetered spend is the visible symptom; an un-enumerated review artifact is the one that loses findings.

- _Why it belongs here:_ the cohort's stated purpose is making every review request derivable from caller-held
  facts. Whether a request is the _same_ request is exactly such a fact, and today it is nowhere expressed: the
  verb has no notion of an outstanding request for a target, so an interrupted or retried workflow arm cannot
  tell resume from re-request.

- _Design question this WU owns:_ what identity closes a request. Provider plus target plus head is the obvious
  floor, but it needs a stated answer for a stale outstanding request, for a re-request the Owner genuinely
  intends after a provider failure, and for whether the second call reuses the first handle or refuses.

- _Captured during:_ the `noop-json-flag-retirement` errand, PR #652, 2026-09-18.

### `[ ]` **A registered request schema is looser than the validator it stands for**
- _WU_Target:_ `review-request-contracts`
- _Created:_ `2026-09-19`
- _Id:_ `4bea20d6`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-19).


- _Observation:_ `D4.4` records that shape is not obtainability — the schema can demand a field whose value the
  caller cannot produce. The converse is also live and is not yet recorded: the schema can omit a constraint the
  command enforces, so a request that validates against the published shape is still refused at parse time.
  `RespondRequestSchema` is the worked case. It is a `z.union`, so it emits as `anyOf`, and its approved arm
  carries a `superRefine` — a settlement replay cannot also submit a verified fix. JSON Schema cannot express
  that, so `--schema` presents `verifiedFix` and `settledFixTarget` as independently optional, and a caller
  composing from the bundle can produce a request the verb rejects.

- _Observation:_ this is systemic rather than one schema's quirk. Refinements occur in five of the seven modules
  owning the currently registered request roots, including `frontline-run-command-schema.ts`, which was
  discoverable before this errand — so the gap already shipped and is not introduced by widening registration.

- _Approach:_ decide what the published bundle owes a caller, given that `D4.2` is deliberately a
  lookup-and-print over the registry and must not become a second place shapes are described. Options worth
  weighing: emit the expressible part and state the residue in the verb's help rather than dropping it silently;
  move genuinely structural exclusivity into the type so it survives generation (a discriminated union in place
  of a refinement); or accept parse-time-only enforcement and say so, on the ground that the schema is a
  composition aid and the verb remains the authority. Pairs with `D4.4` — same family, opposite direction.

- _Sharpening (2026-09-19), and it splits the approach in two:_ the refinements divide into two classes that want
  different fixes, and conflating them is why the approach above reads as one undifferentiated menu.
    - **Redundancy checks** — the request carries a field fully computable from other fields it also carries, and
      the refinement exists only to verify the caller computed it correctly. `errandMergeRequest` is entirely this
      class: `identity.generation` must equal `errand-v1/<slug>/<claimId>`, and `identity.branch` must equal
      `approvedTarget.headRef`, with both siblings already supplied. The durable fix is **not requiring the
      field** — derive it. The refinement then does not exist, and the emitted schema is faithful because there is
      nothing left to be unfaithful about. This is `D4.4`'s principle one step over: `D4.4` says do not demand a
      field the caller cannot produce; this says do not demand one the request already determines.
    - **Semantic constraints** — a genuine rule over two independently valid shapes, which removing a field cannot
      fix. `RespondRequestSchema`'s "a settlement replay cannot also submit a verified fix" is this class. Only
      here do the original options apply: express it structurally as a discriminated union, or state the residue
      in help and accept parse-time enforcement. Classify each refinement before choosing a remedy; the redundancy class
  closes by simplifying the request, not by improving generation.

- _Sequencing consequence:_ do not wire a `--schema` equivalent for `arc errand merge` before this decision. Both
  its refinements are redundancy-class, so the derivability fix changes the envelope's field set — a discovery
  surface built now would be built against a known-provisional shape, in a domain that needs a new handler path
  rather than a replication of the review pattern. The interim `errandMergeRequest` skeleton (§ Errand) is
  deliberately the cheap, supersedable option in the meantime.

- _Observation (`D4.3`'s premise moved):_ the completeness anchor iterates `REVIEW_JSON_COMMAND_PATHS` as "the
  canonical fourteen-verb list". That list is now the residue rather than the census: a path registered for
  `--schema` must leave it, because appearing in both it and `REVIEW_PUBLIC_REQUEST_SCHEMA_PATHS` registers the
  verb twice and fails the projection tests. Three verbs had already moved before this errand and five more moved
  during it, so the anchor has to iterate the union of the two lists to mean what `D4.3` intends.

- _Observation (`D4.1`'s count is stale):_ it reads "of the fourteen verbs, exactly one request shape is
  registered". Eight are now: `chunking resolve`, `planning-grooming resolve`, and `frontline run` predate this
  errand, and `resolve`, `hosted await`, `reduce`, `respond`, and `hosted request` were added by it. The seven
  still unregistered are `readiness`, `frontline resolve`, `hosted settle`, `local prepare`, `local attest`,
  `local resume`, and `terminus accept`; none has a capture of its own, so `D4.1` remains their sole owner. The
  cost is still live — composing this errand's own frontline pass meant hand-reading
  `FrontlineCommandRequestSchema`, exactly the failure `D4.1` exists to end.

- _Captured during:_ the `register-review-request-schemas` errand, 2026-09-18.

### `[ ]` **Settle the review family's `--schema` flags against `arc schema get`**

- _Shapes:_ `` its D4.2 per-verb `--schema`, and its inbound-buffer entries "Narrow public review schema discovery to the requested command" and "Make review request shapes discoverable and their projections derivable". ``
- _Created:_ `2026-10-09`
- _Id:_ `a1581638`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).

- _Observation:_ `schema-introspection-layer` ships `arc schema get <id>` over `createProductionSchemaRegistry()`,
  returning one self-contained document (`$defs` only, `$id` `urn:arc:schema:<id>`) projected on the input side for
  roots registered `authored: "request"`. It marks all fifteen `REVIEW_PUBLIC_REQUEST_SCHEMA_PATHS` roots `request`, and
  changes `handleReviewRequestSchema` to compose the production registry and return that one document, keeping
  `{rootId, schemas}` with a URN `rootId`. The projection fix ends the multi-megabyte closures. This work unit's
  identity convention derives fourteen of the fifteen ids from the command path; the exception,
  `review changeset resolve` → `review-chunking-resolve-request`, means callers cannot rely on derivation alone.

- _Approach (lean):_ retire the per-verb flags for `arc schema get`, with each verb's `--help` naming its id; keeping
  them means thin wrappers over `schema-introspection-layer`'s shared lookup. The decision is this work unit's.

- _Also (decided at `schema-introspection-layer`'s create-spec, 2026-10-07):_ the build stops generating and shipping
  `dist/schemas/kernel.json`, and `arc schema` becomes the registry's publication surface. This draft's D4.1 rests on
  "a review-domain JSON Schema bundle already ships" (the `onSuccess` hook in `tsup.config.ts`); that work unit has
  since shipped, so the premise no longer holds: registering the request schemas publishes them through
  `arc schema get`, not a packaged bundle.

- _Captured during:_ `schema-introspection-layer` draft close, 2026-10-07.

### `[ ]` **Rebind Errand review obligations when an approved fix changes routing risk**
- _Shapes:_ `the existing durable review-judgment and obligation-derivation contracts, including their Errand arm.`
- _Created:_ `2026-10-11`
- _Id:_ `15fe006a`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: review-request-contracts`), housekeep drain (2026-10-11).


- _Observation:_ PR #853 began with routine atomic review routing (`recommended`, `incremental`). An approved
  review fix advanced the retained measurement format, changing the risk to sensitive (`required`, `full-final`).
  The new-head policy resolver admitted pass 2 under that updated projection, but `review status` and hosted admission
  retained the claim's original `standardReview`. The complete hosted Codex pass returned clean; reducing it against
  the updated policy failed with "review producer policy or rubric does not match the policy request". Status
  nevertheless reported settled under the old binding. Completion required explicit Owner approval to reduce the
  genuine complete clean result using its original producer binding.

- _Evidence:_ original head `a956ac6401e8a7a8fdfd3f42927d51617a3d67cd`, corrected head
  `c9b7b03d3068f64cb211eac50d47abf4820fb81f`; hosted pass-2 result:
  <https://github.com/andrewRCr/arc-framework/pull/853#issuecomment-6091750220>.
  `hosted/request.ts` resolves an Errand binding by exact obligation equality; `policy/review-policy-evidence.ts`
  likewise requires the terminal producer requirement to equal the caller's projection.

- _Approach:_ derive and bind the current target's obligation from its current routing judgments before admitting
  the next pass, preserving prior producer requirements and cumulative pass counts as history. Make status, hosted
  admission, and result reduction agree on that current binding; cover routine-to-sensitive movement after a fix
  and successful clean-result reduction. Do not relabel the earlier receipt or weaken exact policy matching.

- _Boundary:_ review request and obligation binding across target movement, not provider selection, native review
  scope, or Owner-accepted termini. Additional evidence for the existing work unit; no standalone implementation.

- _Captured during:_ `warm-test-cost-runs` Errand, PR #853, 2026-10-09.

### `[ ]` **Answer a review offer by reference rather than echoing it whole**
- _Shapes:_ `Hosted await re-derivation: answer decisions by offer reference while preserving version guards`
- _Created:_ `2026-10-19`
- _Id:_ `f69d0531`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-19).

- _Observation:_ the review gate's decisions answer an offer the CLI emitted by echoing it back whole — an applicability
  selection offer, a terminus offer, a hosted action — so an agent copies nested objects out of output and into a
  request, where a slip yields a well-formed request bound to wrong coordinates. An offer already carries the version it
  was computed from (`expectedRecordVersion`, `expectedBoundaryVersion`), and an answer against a moved version refuses
  while an exact replay passes (`lib/work-unit/candidate-applicability-resolution.ts`), as a reused idempotency key with
  different parameters does (Stripe). `seam-delivery-review` keeps that guard and stores no offer identity: a decision
  is keyed by a digest of its own content.

- _Approach:_ let a decision name its offer by a reference the CLI can re-derive from current state — a digest of the
  offer, say — refusing a mismatch, and keep the whole echo only where a caller still needs it. No stored record
  changes: the reference is resolved at the call.

- _Captured during:_ `seam-delivery-review` draft-design close, 2026-10-15.

### `[ ]` **Derive `frontline resolve`'s routing facts rather than demand them**
- _Shapes:_ `` `D4.4` — the third instance its rule exists to prevent. ``
- _Created:_ `2026-10-20`
- _Id:_ `4b719c9c`

- _Routed from:_ Errand `integration-friction-evidence`, 2026-10-20.

- _Observation:_ `D4.4` names two requests that demand a field the caller cannot produce, and says stating the rule is
  what keeps a third from landing. A third has landed: `arc review frontline resolve -` takes `changeSet`, which its
  registered schema publishes as `{}` (`z.unknown()` in `frontline-command-schema.ts`), while the handler passes it
  straight to `resolveReviewRouting` (`frontline-command.ts`). The caller therefore supplies full `ReviewRoutingFacts`,
  including `changeSetState`, `assurance`, and `activity`, the three `D4.4` says no caller can produce. Unlike
  `standardReview`, the published shape does not even name what is owed; only the handler shows it.

- _Recurrence:_ the derivation half of "Make review request shapes discoverable and their projections derivable"
  recurred unchanged in Errand `disposition-report-trim` (2026-10-20). Composing frontline and standard review for an
  ordinary Errand meant running `resolveReviewRouting` and `projectStandardReviewObligation` through a scratch `tsx`
  script, with the Errand assurance and method activity copied from `handlers/review.ts`.

- _Approach:_ likely `D4.4`'s own shape — `frontline resolve` accepts `LocalReviewRoutingInput`, as `local prepare`
  does, and derives the rest, under the same single-input sequencing.

### `[ ]` **Derive a disposition approval's policy request instead of demanding hidden values**
- _Shapes:_ `` `D4.4` — the approval call of `arc review respond -` is a fourth instance. ``
- _Created:_ `2026-10-21`
- _Id:_ `104156e8`

- _Routed from:_ Errand `test-cost-diagnosis-method` (PR #1087), 2026-10-21.

- _Observation:_ approving a disposition set takes a `policyRequest` the caller composes, and its validation
  (`validateApprovedResponsePolicyBinding`, `runtime/respond-command.ts`) holds two values no published surface states.
  For a local-review source, the target and scope must carry `pullRequest: null` even while the Errand's PR is open,
  because `approvedPolicyVehicleMatches` accepts a PR number only for a hosted source or a delivery admission. And
  `completedPasses` must equal the producer's logical pass, which after a fix check is the fix check's ordinal (3 on
  PR #1087), not the complete-pass count. The resolve results the caller holds name the PR, the proposal call's
  `awaiting-approval` payload returns no `policyRequest`, and the refusal ("must name the exact findings producer,
  lane, pass, scope, and target") names neither field, so composing the approval meant reading source.

- _Approach:_ likely `D4.4`'s own shape — the proposal result returns the exact approval `policyRequest`, as the
  `ready-to-fix` result already does, or the approval call derives it from the source it is given; failing that, the
  refusal names the mismatched field and its expected value.

- _Additional evidence:_ `storage-ref-backend`'s first findings-response approval, 2026-10-27 (routed from
  `USER-INBOX § Work Unit`, housekeep drain, 2026-10-28). Neither the first proposal result, the pending-response
  pre-publication envelope nor `review lane read` exposes the complete `policyRequest`, so the session composed it
  by calling `composePrePublicationReviewRequest(...).request.standard` from a private script and applying only
  its typed producer-binding correction. An exposed request must not grant a successor pass. Sites:
  `runtime/respond-command.ts`, `policy/pre-publication-request.ts` and `pre-publication-procedure.ts`.

- _Additional evidence:_ `storage-ref-backend`'s chunked review scripted this composition every round, among 323
  per-round scripts (about 40k lines; a copy is kept outside the repository), alongside the findings
  proposal and the respond calls, the verified-fix replay, the staged Candidate commit, and re-entry with the resume
  token after the push (routed from `USER-INBOX § Work Unit`, housekeep drain, 2026-10-30; its scope, evaluator and
  report stages went to `chunk-scope-binding` and `review-evaluator-isolation`).

- _Additional evidence:_ the same two values recurred on Errand `trend-first-pass` (PR #1313), 2026-11-10 (routed
  from `USER-INBOX § Work Unit`, housekeep drain, 2026-11-10). Approving the disposition set from a local fix check on
  the open PR refused twice with the same message, and was accepted only once the target and scope carried
  `pullRequest: null` and `completedPasses` was 2, the fix check's logical pass. Composing the approval again meant
  reading `approvedPolicyVehicleMatches` in `runtime/respond-command.ts`.

- _Additional evidence:_ `projection-worktrees`' standard review passes 1–3, 2026-11-16 (routed from
  `USER-INBOX § Errand`, housekeep drain, 2026-11-16). The first `arc review respond -` result,
  `awaiting-approval / obtain-approval`, returns `operationId`, `proposal`, the disposition report texts and
  `provisionalPassAssessment`, but the approval request it asks for must also carry the `policyRequest` (target, lane,
  `standardReview`, `completedPasses`, `attempts`) and the disposition set's digest, which each pass rebuilt by hand
  from earlier envelopes. Returning the exact approval request, or at least those two, would leave approval adding only
  the Owner's decision.

### `[ ]` **Give a fix's verification evidence a typed reference the CLI can check**
- _Shapes:_ `D4.4, and the entry "A registered request schema is looser than the validator".`
- _Created:_ `2026-10-24`
- _Id:_ `644ac745`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24).


- _Observation:_ `arc review respond -`'s `verifiedFix.verificationEvidenceRefs` takes free strings, and
  `arc check gate merge --force --json` returns per-check logs and the tree but no reference to bind, so
  `storage-ref-backend`'s replay carried prose plus a log path and nothing ties the response to the gate run that
  verified it.

- _Approach:_ the gate emits an evidence identity (head, tree, checks, outcome) the replay cites and the CLI checks.

- _Evidence:_ `fix-round-1/final-merge-gate.json` and `fix-round-1/respond-verified-fix-request.json` under
  `storage-ref-backend`'s review and measurement evidence (kept outside the repository), `verification/prepublication/`.

- _Captured during:_ triage of `storage-ref-backend`'s process lessons, 2026-10-24.

- _Additional evidence:_ the same review's later rounds scripted the capture of the forced gate's head, tree, exit,
  and log as each fix's verification evidence, round by round (routed from `USER-INBOX § Work Unit`, housekeep drain,
  2026-10-30, with the chunked-review verb gaps).

### `[ ]` **Make status agree with the typed continuation after a Candidate advance**

- _Shapes:_ `the entry "Make review-verb judgment inputs durable and status inputs derivable": a status read without the resume token.`
- _Created:_ `2026-10-24`
- _Id:_ `96b25924`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24).

- _Observation:_ after `storage-ref-backend`'s fix round pushed, `arc status --json` projected `run-self-review` with a
  null policy, while the retained pre-publication resume returned `ready / local-prepare` for the fix check. Status
  without the resume token names an author check the procedure does not ask for.

- _Approach:_ without a resume token, status says a typed continuation is needed rather than naming a step.

- _Evidence:_ `fix-round-1/status-after-push.json` and `fix-round-1/envelope-after-fix.json` under
  `storage-ref-backend`'s review and measurement evidence (kept outside the repository), `verification/prepublication/`.

- _Captured during:_ triage of `storage-ref-backend`'s process lessons, 2026-10-24.

### `[ ]` **Retire an acknowledged hosted review request before changing providers**

- _Shapes:_ `the entry "Make a hosted review request idempotent for its exact target": what identity closes a request, how stale outstanding requests end, and when an intentional replacement is admitted.`
- _Created:_ `2026-10-28`
- _Id:_ `b944111a`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-28).

- _Observation:_ PR #1124 requested hosted Codex review of `adb72aad09c28ce83f2a94548ec2e22f3ffaf64b` at
  2026-10-24T20:19:12Z. Codex acknowledged it and kept its exact-head summary at Running for more than 25 minutes,
  despite a two-file, 24-line addition and green CI. The preceding PR #1121 completed its Codex review in 76 seconds.
  ARC reached `pending / inspect-or-extend`; a separately approved two-minute extension remained pending.

- _Verified gap:_ `arc review hosted` has request, await, and settle, with no cancel, retire, or supersede verb.
  `lane-progress-hosted-request.ts` holds a pass while any hosted attempt is pending or ambiguous, even at another
  head. A read-only replay of the actual pending state with `coderabbit-pr` selected returned `ambiguous-delivery`
  before capacity authorization or any write. Automatic fallback admits only observed safe unavailability, and
  the Errand Owner-stop protocol also refuses while a request is pending. An operator cannot safely declare the
  request null and select another provider through the current protocol.

- _Approach:_ specify an Owner-directed retirement or supersession for an already-dispatched hosted request.
  Preserve the request and the Owner decision as distinct provenance; do not invent a provider failure, successful
  review, or completed pass. Bind it to the exact request, target, and owner; release the held admission so another
  source can review the same head. Define idempotent re-entry and late-result handling so an obsolete request cannot
  silently settle or block the replacement, and material findings are not silently discarded. Distinguish ARC
  retirement from cancellation at the provider, which may not be available or acknowledged.

- _Existing related work:_ the held "Let a prepared, unlaunched local review be withdrawn or superseded" capture
  covers reviews that provably never started. This case was dispatched and acknowledged, so that narrow withdrawal
  rule does not cover it. `review-source-authority` also requires operator choices to remain separate from observed
  provider outcomes; retain that boundary here.

- _Evidence:_ <https://github.com/andrewRCr/arc-framework/pull/1124#issuecomment-6389066279> (request),
  <https://github.com/andrewRCr/arc-framework/pull/1124#issuecomment-6389068470> (provider summary), and the
  `review-look-artifacts-2026-10-24` investigation's `diagnosis-stalled-request/`, kept outside the repository.

- _Observed recovery:_ an Owner-authorized second `@codex review` at the same head was posted at 2026-10-24T21:47:28Z
  (<https://github.com/andrewRCr/arc-framework/pull/1124#issuecomment-6389939984>). A fresh clean receipt arrived 61
  seconds later, at 21:48:29Z, naming `adb72aad09`
  (<https://github.com/andrewRCr/arc-framework/pull/1124#issuecomment-6389949474>); the shared summary changed to
  Completed. `arc review hosted await` accepted it through the original handle, and normal policy reduction closed
  standard pass 1 with zero findings. This recovered the occurrence by retrying the same provider; it exercised no ARC
  request-retirement or provider-switch transition, and exposed no proof of how the provider handled its old job.

- _Captured during:_ `review-look-artifacts` Errand review, 2026-10-24; Owner requested this recovery case be captured
  if the review cohort did not already specify it.

### `[ ]` **Align known change-set routing between pre-publication and local review**

- _Shapes:_ `` D4.4 — the CLI derives `changeSetState`, `assurance` and `activity` instead of taking them from the caller; this is a concrete case of the two public paths composing `changeSetState` differently. ``
- _Created:_ `2026-10-28`
- _Id:_ `a535bba4`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-28).

- _Observation:_ A completed, attested local review cannot resume its pre-publication findings response when the
  caller supplied the five documented routing facts without `changeSetState`. Local prepare adds `known`, while
  pre-publication leaves the field absent and routing defaults it to `unknown`. Comparing the complete standard
  projection then rejects `unknown-change-set` against the producer's `sensitive-change-set`, reporting
  `review producer policy or rubric does not match the policy request` despite matching policy and rubric digests.
  Both the opaque continuation and its bare public remedy repeat the refusal.

- _Approach:_ Align change-set-state composition across these public paths and retain it through continuation.
  Preserve honest unknown/unavailable routing and rejection of genuinely different policies, targets or rubrics.
  Verify a successful prepared-review-to-findings-response round trip from the documented caller facts.

- _Workaround:_ A fresh public pre-publication invocation with the original facts plus
  `changeSetState: known`, the existing authorized lane judgments, and no old resume token returns
  `candidate-fix-pending` / `arc review respond -`. Keep the newly returned opaque continuation. No review is
  repeated, and no native records are edited.

- _Files:_ `pre-publication-request.ts` routing composition, `local-prepare.ts` known-state composition,
  `routing.ts` unknown defaults, `review-policy-evidence.ts` projection comparison, and public continuation tests.

- _Evidence:_ `standard-pass-7/prepub-after-review.json`, `prepub-after-review-remedy.json`,
  `prepub-after-review-explicit-corrected.json`, `prepub-after-review-known.json`, and
  `response-continuation-diagnosis.json`, under `storage-ref-backend`'s review and measurement evidence (kept outside
  the repository), `verification/prepublication/`. Source head `9c34e7fdce79e8b3611e68608380af903dd06786`; local
  logical attempt 25 remained current throughout.

- _Captured during:_ storage-ref-backend prepublication, 2026-10-27; explicitly requested for a later separate
  Errand, outside this work unit. The public input correction restored the authorized fix route.

### `[ ]` **Keep the coordinated hosted-request retirement slice ready for a deliberate pull-forward**

- _Shapes:_ `` "Retire an acknowledged hosted review request before changing providers" — the bounded pull-forward slice; its coordination partner `seam-delivery-review` has shipped, so the slice re-plans without it. ``
- _Created:_ `2026-11-10`
- _Id:_ `6538aa54`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

- _Direction (Owner, 2026-10-29):_ do not start this work now. If it is deliberately pulled forward, use the bounded
  approach below, with the scope decisions recorded before implementation. Otherwise the concern and this evidence
  stay with the original target, `review-request-contracts`, for its normal planning iteration.

- _Observation:_ maintenance-lock PR #1172 requested hosted Codex review of
  `cf79316bdd7405c8a558cb5167e44016562b9958`; the acknowledged request remained pending past ARC's attention window
  and an approved retry/extension. ARC exposes no retirement verb, and forced delegated preparation failed because
  one logical pass can have only one pending source attempt. A separate independent advisory review was clean,
  but was never an admitted ARC evaluator operation. The Owner subsequently reported that another provider-side
  request cleared the old job and returned clean. That recovery does not exercise ARC retirement or replacement.

- _If pulled forward:_ implement a dedicated narrow work-unit contribution from a fresh base, preserving
  `review-request-contracts` as the semantic home and agreeing the shared contract with the live
  `seam-delivery-review` session before landing. This is not a shape-free Errand. The four record answers were
  No / No / Yes / Yes: mapped steps; exclusions fit the intent; durable authority is costly to unwind; the
  authority, publication, replay and import decisions need more than one explanatory line.

- _Authority and effect:_ use one shared typed retirement payload/identity and a distinct, non-consuming retired
  attempt carrying its decision key and original acknowledgment/admission. Bind project/work-item lineage, exact
  admission and acknowledged handle, original host repository/PR/head and review-target digest, standard lane,
  and a resolved non-null authorizer. Decision existence alone releases nothing; only committed retirement does.
  Preserve request history and the public handle. Create no evaluator receipt, sealed result, findings or
  completed pass. Do not overload withdrawal, terminus, safe-unavailable, terminal-failure, or reason strings.

- _Replacement and observation:_ permit only an explicitly authorized configured delegated-agent complete review
  of the unchanged target at the same uncompleted logical pass, retaining normal rubric, evaluator and grant
  checks. Perform a final ordinary provider observation: only positively pending permits retirement; observed
  terminal results follow normal settlement, while read errors, ambiguity and malformed findings refuse retirement.
  An already-committed terminal result defeats stale retirement. After fresh positive pending observation, the
  first successful conditional canonical commit wins; do not promise priority over an uncommitted provider
  observation, cancellation at the provider, or automatic ingestion of future unobserved public posts.

- _Before/after the storage flip:_ before the flip, publish typed authority and retirement effect together in one
  expected-version legacy lane-owner transition. The active seam's ordinary decision ports are selected only when
  `stateOffBranch=true`, so extending the native decision enum alone cannot unblock a current request. Use the same
  shared payload in SDR's mapping to `review/decision` plus a typed administrative `review/outcome` linked to it
  (field names remain provisional); retain key, actor, target, original admission and count. Native publication
  must be atomic and compete with canonical completion. A seventh record kind appears unnecessary, subject to
  approved design. Retirement is irreversible request closure; generic decision withdrawal must not resurrect it.

- _Whole-path contract:_ pending holds, await and late settlement, admission, history validation, policy reduction,
  counts, local preparation, replay and import must consume the same retirement. A retired request cannot remain
  pending in the legacy import, whose current mapping refuses live pending attempts.

- _Scope prerequisites:_ Owner must choose the bounded publication vehicle and explicitly elect SDR admission
  through a spec amendment with an appended criterion and revision task. The proposed SDR sections are 4/4.7,
  5.1/5.2/5.10 and 11.2. `RELEASE-GATES` needs a named exception to its post-seam timing and new-record-shape
  restrictions. Coordination was read-only; no adoption, amendment, exception or implementation was approved.
  Keep general provider-failure fallback, hosted-to-hosted switching and broader review-cohort work out of this slice.

- _Verification:_ real-Git cases must cover positive pending retirement through complete local review; canonical
  completion committed before retirement; rejection of late canonical settlement after retirement; observation
  errors/ambiguity/malformed findings; duplicate or mismatched authority and idempotent re-entry; and pre-flip
  import preserving retirement identity, actor, target and pass count. Include the actual failed local preparation:
  its source/materialization and local operation are preparation artifacts, not admission or evaluator evidence.
  Replay ordinary deterministic prepare at the unchanged claim/head, prove reuse/repair admits exactly one complete
  local attempt, then run an actual admitted independent review. Do not attest the prior advisory clean, hand-edit
  review state, or treat cleanup as authority.

- _Evidence:_ the 2026-10-28 maintenance-lock investigation's records (hosted-retirement viability, its coordination
  with `seam-delivery-review` and the recommendation, and the source-switch blocker), kept outside the repository. The
  qualified-primary CLI bootstrap was proved against the unchanged Errand head, so a landed fix need not enter PR
  #1172's reviewed delta before use. An advisor consultation completed once; its advice is preserved in the viability
  record and confers no authorization.

- _Captured during:_ isolated Errand batch, maintenance-lock PR #1172; coordinated with Codex session
  `process-task-loop.SDR` (`01a15422-c53b-7bf3-9b69-97c96174ec4e`). Owner deferred the proposed start.

### `[ ]` **Decide whether `arc delivery plan inventory schema` stays beside `arc schema get`**

- _Shapes:_ `` "Settle the review family's `--schema` flags against `arc schema get`" (`delivery-rebuild-continuity`'s design does not take it). ``
- _Created:_ `2026-11-10`
- _Id:_ `7428414c`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

- _Observation:_ `schema-introspection-layer` routes `handleDeliveryPlanInventorySchema` through its shared lookup over
  `createProductionSchemaRegistry()`: the verb keeps its envelope but takes `schema` and `version` from the registry
  instead of a delivery-only bundle and a version constant, which ends today's dangling `slug.schema.json` reference
  (an e2e test asserts no external `$ref`). It marks `delivery-design-inventory-input` `authored: "request"`, so the
  document reads on the input side.

- _Approach:_ keep the verb as a thin wrapper, or retire it for `arc schema get delivery-design-inventory-input`.

- _Captured during:_ `schema-introspection-layer` draft close, 2026-10-07.

### `[ ]` **Release a hosted review pass whose request never reached the host**

- _Shapes:_ `the buffered "Retire an acknowledged hosted review request before changing providers" and "Make a hosted review request idempotent for its exact target": what a request that never reached the host leaves held.`
- _Created:_ `2026-11-16`
- _Id:_ `620cde92`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-16).

- _Observation:_ a hosted review request whose `gh api` comment write fails with anything other than an HTTP 4xx or a
  rate limit is recorded `ambiguous-delivery` (`writeFailure` in `hosted/gh-process.ts`), which is right while the
  comment might exist. But nothing ever checks the host afterwards. The attempt holds that logical pass against every
  hosted source (`hostedPassHold` in `lane-progress-hosted-request.ts`), and `arc review local prepare` refuses the
  forced `delegated-agent` source too (`source-outcome-ambiguous-delivery`), so the lane has no route to the review a
  sensitive change requires. No verb verifies the host and releases the pass.

- _Evidence:_ PR #1336 at `eba5db55a7` (2026-11-12). The hosted request for `coderabbit-pr` returned
  `ambiguous-delivery / stop` with empty stderr; the pull request had no comments afterwards, so nothing was
  delivered. The recorded attempt has no handle and `requestFailureReason: null`; `arc review status` still reported
  `review-required / run-review`. An empty commit moved the head to `9937e7dfd3`, and the request there returned
  `ambiguous-delivery` again without recording a new attempt, so the hold spans heads within one Errand claim. The
  original failure's cause is unrecoverable: `requestHostedReview` wraps `adapter.request` in a bare
  `catch { ambiguous-delivery }` (`hosted/request.ts` ~677), and `writeFailure` keeps no detail. Afterwards the
  pre-write reads (`readHead`, `currentActorIdentity`) succeeded, and a probe POST to a missing issue returned HTTP 404
  in 0.25 s, so the write path works.

- _Also:_ that bare catch also classifies exceptions thrown before the write (a failed or malformed `readHead` or
  actor read) as ambiguous, though nothing was sent; those should conclude as transient or terminal. Record the
  failure detail on the attempt either way.

- _Approach:_ a typed reconcile for an ambiguous attempt: read the pull request's comments for one matching the
  request body and actor after the attempt's admission, bind it as the handle when found, and otherwise record the
  attempt undelivered so the pass is released. Never replay without that read.

- _Captured during:_ the `dev-rules-project-condense` Errand's hosted review (Owner-approved capture, 2026-11-12).

### `[ ]` **Carry the work unit's identity in a frontline replay request**
- _Shapes:_ `§ Reachable Request Contracts`
- _Created:_ `2026-12-03`
- _Id:_ `2259aa3e`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ a replay carried from a sibling checkout whose unit is attested at the same head exits 0 and opens an
  admission owned by the sibling. The flip strengthens the test to assert the original admission is neither consumed
  nor replaced.

- _Approach:_ refusing across checkouts changes the request contract, which is this unit's subject.

- _Captured during:_ `cutover-flip`'s review sweep, `3.4b__frontline-sibling-refusal` (Owner, 7:24 pm CT
  2026-11-25); placed by `project-manager.ARC`.

### `[ ]` **Read review-governing inputs from base, so a change cannot steer its own local review**
- _Created:_ `2026-12-08`
- _Id:_ `cf6a71da`

- _Folds:_ personal § Work Unit `50d529f5` ("A change that edits its own review rubric can steer its own local review")

- _Decision:_ the Owner, 5:01 pm CT 2026-12-08, in `draft-design.REI` ("yes - agreed"), to a scope call asking that
  this be captured for `project-manager.ARC` to place. Placed here because this unit already extracts the
  evaluator-independent seam that composes assurance from "the active meta, installed method files, and rubric
  binding" (its draft, the routed obligation projection), which is where the source of those inputs is decided.

- _Observation:_ local review reads the rubric from the preparing checkout (`createLocalReviewRubricBindingPort`) and
  prints a project dimension's instruction text verbatim, so a change that edits its rubric can put its own conclusion
  into ARC's printed instructions. The same class, stated as a limit in `review-evaluator-isolation`'s draft: inside a
  review root the new setting `review.root_commands` (the commands an evaluator may run there) is read from the
  reviewed head's `arc-config.yml`, so a change can widen its own list. The method files' activity flags are read the
  same way. Each edit shows in the reviewed diff, but nothing stops it taking effect in that change's own review.

- _Approach:_ decide which review-governing inputs bind from the base (or the last reviewed state) rather than from the
  change under review, as a forge reads branch protection and CODEOWNERS from the target branch: at least the rubric,
  `review.root_commands` and method activity. A change to them takes effect for the next change, and the review of
  the change that edits them names the edit. State it as a strong default with an explicit override the user or code
  owner approves (the ARC flexibility line), and agree the seam with `review-evaluator-isolation` and
  `review-evaluator-launch`.

- _Captured during:_ `project-manager.ARC`, placing `draft-design.REI`'s capture, 2026-12-08.

### `[ ]` **Read the chunk guard's declaration from the base branch with the other review-governing inputs**
- _Shapes:_ `cf6a71da's Approach: which review-governing inputs bind from the base`
- _Created:_ `2026-12-09`
- _Id:_ `8b383867`

- _Observation:_ `chunk-scope-binding` adds `review.chunk_guard`, an optional setting naming a command that checks a
  chunked review's partition for closure: a changed consumer whose changed declaration sits in another chunk without an
  annotation refuses the partition. Read from the preparing checkout's `arc-config.yml`, a change that edits the
  setting governs its own review's closure check, the class `cf6a71da` names for the rubric, `review.root_commands` and
  method activity. The edit shows in the reviewed diff.
- _Approach:_ add `review.chunk_guard` to the inputs `cf6a71da` binds from the base branch, under the same default and
  override.
- _Captured during:_ `chunk-scope-binding`'s draft design, 2026-12-09, routed at the Owner's pass (7:36 am CT).

### `[ ]` **Bind the code a chunk guard runs, not only its declaration, to the base branch**
- _Shapes:_ `cf6a71da's Approach: which review-governing inputs bind from the base`
- _Created:_ `2026-12-09`
- _Id:_ `8f59c7c2`

- _Observation:_ Inbound `8b383867` binds `review.chunk_guard`'s declaration from the base branch. The command it names
  runs in the prepared review's root, the tree under review, so a change can leave the declaration untouched and still
  change what the guard does by editing the guard's script or something it imports. Its closure check is then governed
  by the change it checks. `review.root_commands`, which `cf6a71da` also names, has the same shape: a command executed
  in the root.
- _Approach:_ decide, with `review.root_commands`, whether a review-governing command runs from the base branch's tree,
  or stays a stated limit. Until then `chunk-scope-binding` states it as one, with its loss and frequency: only a change
  that touches the guard's own files, which a chunk of that review reads.
- _Captured during:_ `chunk-scope-binding`'s draft design, 2026-12-09, from its independent review's pass 1 (finding
  F12), routed on the Owner's approval (8:13 am CT).

### `[ ]` **Drop the parts of this design that rest on the frontline lane**
- _Shapes:_ `D4.4 and D4.5`
- _Created:_ `2026-12-10`
- _Id:_ `7c4cb291`

- _Observation:_ `frontline-lane-removal` removes the frontline review lane: `arc review frontline`, its settings and
  the `coderabbit-cli` source (the Owner, 2026-12-08, 11:15 am CT; its draft was finished on 2026-12-10). The lane field
  stays, with `standard` the one value written. Old frontline records stay readable, and nothing acts on them.
- _Approach:_ At the next planning pass: D4.4's `targetId` case keeps `arc review chunking resolve` and loses `arc
  review frontline run`. D4.5's two schemas still share a name, with one user fewer. Moot: `4b719c9c`, whose note on
  deriving the standard projection D4.4 already covers, and `2259aa3e`. `4bea20d6` and `350cf8c4` stand without their
  frontline examples.
- _Captured during:_ `frontline-lane-removal`'s readiness check by `project-manager.ARC`, 2026-12-10

### `[ ]` **Let `arc review respond` return the approval record ready to sign**
- _Shapes:_ `§ Reachable Request Contracts`
- _Created:_ `2026-12-15`
- _Id:_ `98a87ad3`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ Approving a disposition set takes a second `arc review respond -` call whose `dispositions` must
  carry `state: "approved"` and an `approval` record (`schemaVersion`, `semanticsVersion`, `targetId`,
  `dispositionSetId`, `approvedBy`, `approvedAt`). The first call returns the proposal and `approvalPolicyBinding` but
  not that record, so every findings round assembles it by hand from fields nested in `proposal.dispositionSet`, and a
  missing field surfaces only as a union validation error. It cost three extra calls in one standard pass.

- _Approach:_ Return the approval record, less the approver and time, beside the proposal, or take the approver and
  time as options; either way, name the fields the approved form adds in `--schema` and in the refusal.

- _Captured during:_ `cutover-notes-removal`'s pre-publication review, standard pass 2.

### `[ ]` **Let the project's configuration set standard review's obligation and retrigger, not only raise them (host-strictness audit)**

- _Shapes:_ `D4.4, where arc review resolve takes routingFacts and derives the routed obligation: the project's say over when a standard review is owed, how it is retriggered, and what a recommended review no reader can run reports`
- _Created:_ `2026-12-21`
- _Id:_ `7394c70a`
- _Routed from:_ 2ec064c0-4c0b-4134-b03a-22cd5cace6da § Inbound

- _Observation:_ audit of `main` at `2e79aaaa37` (2026-12-14), audit claim, unverified: standard review's obligation
  and retrigger mode come from ARC's risk routing (`review-gate/policy/routing.ts`, about 216–245), where a project's
  promotions can only raise them, so the project's configuration cannot lower an obligation ARC chose; and a
  `recommended` review that no reader can run still stops progress. `review-orchestration-right-sizing` checked the
  entry against its spec (2026-12-14): it settles forced local checks and complete re-review after fixes, takes the
  review terms as routing gives them, and exits an owed review no reader can run through an accepted stop at zero
  passes; these two parts are routing's, and the cohort record names this unit as owner of code review's default.
- _Approach:_ the Owner (2026-12-14, 11:44 am CT, "as recommended on all, agreed"): follow the project's configuration
  where ARC is stricter only by its own choice. Let the project specify the obligation and retrigger by change
  category, keeping this repository's chosen non-author review; and report a recommended review that cannot run as
  incomplete, without inventing a clean one, rather than stopping. If routing stops owing it, right-sizing follows with
  no change.
- _Captured during:_ `project-manager.ARC`, the host-strictness audit, 2026-12-14. Moved from `local-review-default`'s
  inbound list at its task generation (the Owner, 2026-12-21, 11:06 am CT). Read at `90c0efa2ec`: `resolveReviewRouting`
  takes a `projectPolicy` that no production caller passes, so no configuration reaches routing today, to raise an
  obligation or lower it. An Errand's `arc review resolve` takes the caller's projection and does not call routing until
  D4.4. `local-review-default`'s D2 gives code review no session skip, which the recommended-review part has to be squared
  with.

### `[ ]` **Let a new hosted launch replace one that can't be resumed because the base moved**

- _Shapes:_ `` the entry "Retire an acknowledged hosted review request before changing providers" (`b944111a`): how a stale outstanding request ends, and when a replacement is admitted ``
- _Created:_ `2026-12-28`
- _Id:_ `ba66a68d`

- _Observation:_ an Errand launches a hosted review, is left with it pending, and is resumed in another clone after the
  base has moved with the head unchanged. The clone has the launch, which is synced, but not its progress. Then:
    - `readPendingLook` (`runtime/review-closure-pending.ts`) blocks with `code-read-pending` and says to resume the
      exact launch;
    - `assertHostedLaunchObservation` (`runtime/hosted-launch-admission.ts`) refuses that launch, because the base
      moved, and says to launch the hosted read again;
    - the new launch records no `supersedes`: `prepareHostedLaunch` passes only the target and the code read. A local
      review does record it. So the old launch still blocks at that head, and the second review is spent for nothing.
  Only a new head or an accepted stop clears it. Nothing is lost. Read in the code at `c347b88f4a`; the first two steps
  were also probed on extracted functions. Not run end to end, so reproduce it first.
- _Approach:_ settle it with the three entries here on ending a hosted request. A new hosted launch at the same head
  could name the one it replaces, as a local launch does, once the old one can no longer be resumed. If that waits,
  correct the refusal's advice first, so it names a step that clears the block.
- _Captured during:_ the fix check on `autonomy-levels`' amended spec (finding F3).

### `[ ]` **Make every printed review step one its command accepts**

- _Shapes:_ `D4.4, no request may require a field the caller cannot produce`
- _Created:_ `2026-12-29`
- _Id:_ `7a3ba662`

- _Observation:_ a few review results print a next step that its command refuses, or that leaves out what it needs. Each
  needs an unusual sequence, nothing is lost, and another way on exists. Found in `review-orchestration-right-sizing`'s
  second complete review (F numbers are that review's):
    - F29: settling threads after every code finding was declined prints no step for an approved criteria fix.
    - F30: after a stop on a published unit saves a criteria fix's answers, the printed launch for that fix is refused.
      A launch with `criteriaFixWitness` and no `fixRound` is accepted.
    - F37: the printed publish leaves out a clean criteria result when a later launch skipped its own criteria read.
    - F42: a merge stopped by an open review prints only itself. The workflow says to finish the review first.
    - F46: a conflict resolved on an Errand that never had a review prints a prepare with no launch.
    - F51: a retry at a new head carries sizing, a launch or attempts bound to the old one.
    - F52: a stored failed result prints a step that asks for a new result under the same operation, which is refused.
    - F62: a GitHub failure while an Errand's request is opened prints a retry without its input.
- _Approach:_ one test that feeds each printed step back to its command, then fix each case at the shared builder.
- _Captured during:_ `review-orchestration-right-sizing`'s verification.

### `[ ]` **Correct the review commands' remaining wrong or missing next steps after #1664**

- _Shapes:_ `§ Reachable Request Contracts`
- _Created:_ `2026-12-29`
- _Id:_ `4b121363`

- _Observation:_ earlier findings about review commands were checked again at `c8cdf18f03`. These are still true. Each
  leaves an agent with no usable next step, or with the wrong one. None lets unreviewed code merge.
    - **A hosted finding that was only deferred or rejected can't be settled once the head moves.** `arc review hosted
      settle` answers `stale-target / stop` with no remedy. Posting the reply and resolving the thread by hand, then
      running settle again, works. Reproduced.
    - **A hosted request interrupted before its handle is stored** makes the request, the wait and a new local review
      refuse, without naming what ends it: a checkpoint after the head moves, or an accepted stop at the same head.
      Reproduced.
    - **One change can record a whole set of approved fixes as made.** The next review does read every finding in the
      set. Reproduced with two minor findings and one fix.
    - **A result that stopped midway can't hand over the findings it has** (`local-review-result.ts`).
    - **`expired / rerun-review`** asks for a new review where preparing again at the same head restores the root and
      the result can still be recorded.
    - **After a CLI update changes the delivered guidance,** recording a result fails with no remedy. Cancel and prepare
      a new read.
    - **A ceiling grant given early** is stored before it is judged, so later resolves answer `invalid-override / stop`
      until the count moves. No command lists or withdraws an ordinary grant.
    - **Findings without approved answers, on the direct policy route,** still exit as `unexpected-failure`.
    - **A store refusal whose remedy is text only** is replaced by "run status again".
    - **No workflow says how to change to a local review** when a hosted reviewer never answers.

- _Approach:_ take them together with `7a3ba662`, which holds the printed steps that ARC then refuses.

- _Captured during:_ a recheck of earlier review findings after #1664.
