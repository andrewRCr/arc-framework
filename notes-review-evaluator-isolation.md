# Notes: review-evaluator-isolation

## Contents

- Build and design reference
    - [Build context](#build-context)
    - [Disclosure shape](#disclosure-shape)
- [Planning review](#planning-review)
    - [Design review](#design-review)
    - [Shaping after the re-entry](#shaping-after-the-re-entry)
    - [Shaping after the second re-entry](#shaping-after-the-second-re-entry)
    - [Shaping after the third re-entry](#shaping-after-the-third-re-entry)
    - [Fourth loop](#fourth-loop)
    - [Spec review](#spec-review)
    - [Task-list review](#task-list-review)
    - [Inbound entry settled at the task-list stage](#inbound-entry-settled-at-the-task-list-stage)
- [Verification](#verification)

## Build context

Supplemental context from the retired draft and from rules made after the spec settled. The spec holds the design.

- **A register row.** Under the stored-records rule of 2026-12-10 (the per-record format row in the register of
  `cohort-state-storage.md`), each change adds the shapes it keeps and the kinds it replaces as its own row there. This
  build keeps one shape, a `review-receipt` with no disclosure member, and replaces no kind. The spec's D10 and L6
  already state the rest of what that rule asks of an addition.
- **Size, as the draft estimated it:** about 850 to 1,400 changed lines. The surfaces:
    - the result, receipt and attest schemas;
    - the label, the three stops, the digest, the acceptance and the three chunked checks at attest;
    - the rendered line in attest, resume and reduce;
    - prepare's instruction text and the location-only pointers;
    - root recognition and the refusal in the CLI's `preAction` hook, and the one-flag change to a root's release;
    - their tests, with end-to-end runs of each stop, an acceptance, both reruns and a delivery member's stop;
    - the text in both copies of `code-review.md`, `code-review-standard.md`, `review-chunking.md`,
      `adversarial-review.md` and `review-triage.md`, and one line of `session-recover.md`;
    - the ADR.
- **What one rerun costs:** 7 to 15 minutes for a whole-target evaluator run at this project's review effort, from ten
  runs of this unit's design review. Tokens not measured.
- **How the recovery probes ran:** the hook scripts were driven with payloads on throwaway projects; no real compaction
  ran.
- **A wrong ordinal in the spec,** found in the last consistency read and left as approved: Alternatives says "attest's
  second chunked check" where it means the third in D4's list, the writer match. Nothing built depends on it.
- **Platform evidence for Task 3.5,** approved on 2026-12-11 at 8:06 am CT, after the project manager's read:
    - Two `candidate-lineage-settlement.e2e` cases time out at 30 s on hosted macOS at `main` as well (nightly
      48753718503) and pass natively in 11.2 and 8.5 s. They are hosted timing, homed with the capture `6bd28353`,
      limits unchanged; a timeout of theirs in Phases 2 and 3's dispatch (48798968079) does not stop the work.
    - On hosted Windows `arc review local prepare` fails with Git's "Filename too long" where a fixture's paths run deep
      (on `main` too), which leaves the release of a root holding a worktree unshown there (`source-sweep.test.ts`); a
      plain root's release and one holding a repository pass. It belongs to the held Errand `8840001d`, ranked to run
      after this unit lands and before `local-review-default` changes the shipped default. Task 3.5 closes with that
      release recorded as not shown; it is shown when that Errand's proof runs `source-sweep.test.ts` and
      `review-evaluator-disclosure.e2e` on hosted Windows, or by rerunning them at this unit's verification if the
      Errand has landed by then.
- **Platform evidence for Phases 2 and 3's remaining targeted files,** dispatch 48817072338 at `aa3223e1`, approved on
  2026-12-11 at 12:28 pm CT:
    - macOS passed. On Windows, three cases timed out in both attempts: `review-fan-out-lifecycle`'s "settles a verified
      member fix and scopes the required local correction" at 120 s, and two `review-member-full-final` cases at 180 s.
      `main`'s nightlies time out on them at the same limits (48514273673 on all three, 48753718503 on two), and this
      unit changes neither file. They are hosted timing, homed with the capture `6bd28353`, limits unchanged. A fourth,
      `review-status-errand-correction`'s "offers an authorized additional hosted pass" at 30 s, passed on the rerun.
    - The other 93 Windows failures carry the signatures of `main`'s nightly 48514273673: 46 with the same text, 31
      temp-file `ENOENT`s in `review-status-errand-base-movement` that match once the temp folder names are set aside,
      and 16 with `GH_TOKEN` unset. The two of those files this unit changed only add a `disclosure` to the complete
      results their setup records.

## Disclosure shape

The spec says what a disclosure holds; these are the names it is returned and stored under. They are settled here
because the receipt keeps them, and a stored value can later be added but not narrowed. The evaluator's result and the
receipt both name the member `disclosure`.

| Field          | Holds                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------- |
| `statements`   | The evaluator's own five statements, below                                                  |
| `contributors` | Chunked review only: each contributor's `reviewRunId` and its `statements`                  |
| `label`        | Receipt only: `independent` or `separation-failure`; an author's run is never recorded      |
| `acceptance`   | Receipt only, with `separation-failure` only: `acceptedBy`, `acceptedAt` and `resultDigest` |

| Statement        | Answer                                                                             |
| ---------------- | ---------------------------------------------------------------------------------- |
| `sessionFiles`   | List of `name`, `origins`, and `note` where an origin is `caller`                  |
| `otherReviews`   | The same, with `samePassRunId` on a report of this pass                            |
| `workedIn`       | List of paths, with `review-root` for the root                                     |
| `given`          | List of `kind`, and `note` on the four excluded kinds; an empty list means nothing |
| `workedOnChange` | `true` or `false`                                                                  |

- **`cannot-say`** may stand in place of any statement's answer. In the evaluator's result a statement may also be
  absent, so that attest answers `disclosure-missing` and not a schema error. The receipt's form requires all five.
- **Origins:** `found`, `harness`, `assigned`, `caller`; at least one for each name.
- **Kinds:** `procedure-assigned`, `method-text`, the four neutral pointers (`review-scope`, `governing-documents`,
  `partition-and-coverage`, `fix-locations`) and the four excluded ids the rubric uses (`author-conclusions`,
  `preferred-fixes`, `self-verification-claims`, `suspected-weak-spots`). The neutral pointers are four kinds and not
  one because the line shows a pointer only by its kind.
- **`samePassRunId`** is how attest tells a report of this pass from an earlier one's, which D1 has the evaluator name
  as it knows it. An earlier report never carries it, even where its run id is known, or the writer match would stop a
  successor pass.
- **A contributor's report** carries its disclosure in the form `contributors` keeps, its own `reviewRunId` beside its
  `statements`, so a report with no findings still names its run. Its summary section gives the same id, since a seam is
  handed only that section.
- **The request's acceptance** has the receipt's three fields. A digest that does not match is no acceptance, so attest
  stops again as `separation-failure`; an acceptor who is not the active local identity is invalid input.

## Planning review

### Design review

#### Pass 1 of 2 (2026-12-08), ended as re-entered

- **Artifact:** `draft-review-evaluator-isolation.md`, sha256
  `09b40e970caa3a2441c39a51bac5a22075e0741b25627690ebd27ac00325a71a`.
- **Look:** one fresh whole-target reviewer, headless Codex on the registry's review route, on a push-disabled
  disposable clone detached at fc3d5274b3. It was given the draft, the cohort record, a neutral key-file list and the
  two briefs, and no author reasoning. It reported loading no personal or session files. 408 s.
- **Rubric:** `assess-draft-readiness`, `assess-design-proportionality`, `design-audit` and `source-grounding` at
  artifact scope; digest `sha256:0f81b73fe523b4f576e8f20cae077869342d4d06216fd9b94c4688fd2e243264`, the four method
  files in that order at fc3d5274b3.
- **Look files,** in the unit's scratch folder under `adversarial-review/`: prompt
  `6826ed4919bbff74c5dc372edc247d299113d7c50e8b5d88398c65c3053fa884.md`; report
  `0b464997ed41def696a468d629fbc4f1032fa59a3c7d149627a67d78e6a47649.md`.
- **Result:** 13 findings, verified at source as 5 critical, 6 major and 2 minor, each at its reviewer's grade; none
  unsupported. Two shared causes: a run's standing held in the lane with no contract across its consumers (F4, F7, F8),
  and the disclosure kept outside the receipt (F3, F9).
- **Approval:** the complete set, 13 fixes, approved on 2026-12-08 at 3:12 pm CT, with five design decisions (no lane
  state; a status of its own for the audit; a fifth statement and a widened fourth; per-contributor disclosures in a
  chunked pass; the disclosure inside the receipt) and the return to shaping.
- **Stop reason:** re-entered. The stage re-entered at `high` from `medium`. No fix check ran in this loop. The pass is
  recorded (`arc review adversarial record`, activity `draft-readiness`, pass 1).

Dispositions, each `fix`:

- **F1.** Verified critical. New design. Origin: the original artifact. `resolveLocalReviewVehicle` derives the author
  from ownership and `resolveLocalReviewAuthority` takes only the evaluator's identifier from the caller, so distinct
  identifiers do not show who worked on the change; the four parts had no statement of authorship or of reasoning
  inherited outside the brief. Fix: a fifth statement (worked on the change, or inherited a conversation that did),
  which attest refuses outright; the fourth part widened to author reasoning by any channel; the draft's claim that all
  three identities are the caller's words corrected.
- **F2.** Verified critical. New design. Origin: the original artifact. `code-review-standard.md` § Chunked
  local-carrier mode runs a fresh evaluator per chunk and seam and has the aggregate consume their reports;
  `code-review.md` attests only the aggregate. Fix: each chunk and seam report carries its evaluator's disclosure, the
  attested disclosure lists every contributor's, assigned reports are inputs and not exposure, and the worst label
  governs.
- **F3.** Verified critical. Local correction. Origin: the original artifact. `bindReviewFamilyPorts` returns an in-repo
  mode that stores the receipt with no outcome record; `localResultDigest` and `reviewOutcomeResultDigest` are separate
  preimages that both cover `receipt`; only `createLocalReviewReceipt` calls `createReviewReceipt`. Fix: the disclosure
  is an optional member of the receipt, so both routes store it and both digests bind it.
- **F4.** Verified critical. New design. Origin: the original artifact. `reduceLocalReceipt` completes a clean receipt
  and asks a response for findings, `local-resume-command.ts` rebuilds those actions, and `deriveVerifiedTerminalSignal`
  returns a provisional signal under `allowUnapprovedFindings`, which the draft's claim about the terminal signal
  missed. Fix at the cause: no standing is held in the lane. Attest refuses a separation-failure result without the
  Owner's recorded acceptance and the review stays prepared; a void is the Owner's existing stored additional-pass
  decision.
- **F5.** Verified critical. New design. Origin: the original artifact. `RecoverAuditReportSchema` rejects `ready`
  without a seed summary, a recovery envelope and a matching locus comparison; `readyPage` and `resumeTarget` have no
  review case. Fix: a verdict status of its own that needs no seed, decided by the directory the audit runs in.
- **F6.** Verified major. Local correction. Origin: the original artifact. `pre-compact-seed.mjs` writes a fallback
  pending marker when the seed command does not report a written seed, and the Codex injection hooks exit when they
  claim no marker. Fix: the hook scripts are unchanged; in a root the seed command writes no seed, the existing fallback
  arms recovery, and the audit's answer tells the evaluator to continue.
- **F7.** Verified major. New design, the same fold as F4. Origin: the original artifact. `ceilingPassCount` reads
  `completePasses` and `code-review.md` § Convergence keeps incremental looks outside the ceiling, so 'every set-aside
  run counts' had two readings. Fix: with no lane state the existing accounting is unchanged.
- **F8.** Verified major. New design, the same fold as F4. Origin: the original artifact. `invalidAdditionalPassReason`
  binds the grant to the latest terminal producer at the current target, and `resolveCoverageChain` reads earlier
  producers as a later look's basis. Fix: a void is available only while the run is the lane's latest look at the
  current head, which the existing authorization enforces.
- **F9.** Verified major. Local correction, settled by F3's fold. Origin: the original artifact. three comparisons in
  `local-attest-command.ts` and one in `publishLocalReviewReceipt` compare canonical receipts. Fix: with the disclosure
  inside the receipt, a retry carrying a different disclosure is a conflicting replay.
- **F10.** Verified major. Local correction. Origin: the original artifact. `replayReadyLocalAdmission` returns the
  stored `reviewerInstructions`, and `attestLocalReviewCommand` parses the request before it reads the operation. Fix: a
  review prepared before the change is cancelled and prepared again, attest's refusal names that remedy, and a result
  attested before the change shows its disclosure as not recorded.
- **F11.** Verified major. Local correction. Origin: the original artifact. `arc-config.yml` ships
  `review.standard_sources: []` and the config schema registers the same default at the reviewed commit. Fix: the
  motivation states the 2026-12-08 decision and the shipped state.
- **F12.** Verified minor. Local correction. Origin: the original artifact. four hook scripts exit on an `agentId`;
  `clear-codex-recovery-pending.mjs` does not check it. Fix: the claim is qualified to the seeding and injection hooks.
- **F13.** Verified minor. Local correction. Origin: the original artifact. `createLocalReviewSourceDescriptor` builds
  ref names and `ensurePins`, called from `ensureLocalReviewSourceMaterialized`, writes them. Fix: the sentence is
  corrected here and in `draft-review-root-placement.md`.

### Shaping after the re-entry

- The reshape carried out the 13 approved fixes as approved (2026-12-08, after 3:12 pm CT). It rewrote the draft's
  Decisions, Design, Size, Alternatives, Unknowns, Scope boundary and Coordination sections, corrected three passages in
  the Entry Read and one in the Problem, and corrected the pins sentence in `draft-review-root-placement.md`.
- Other approved changes in the same reshape: the cancelled-review rule's owner corrected from `local-review-default` to
  `review-orchestration-right-sizing`; a note that a checkout built before the disclosure member exists fails on a newer
  receipt until it merges base.
- Author grounding at fold scope: every symbol the reshaped sections name exists at fc3d5274b3; the rejected-findings
  convergence the void rests on reads `fixesMaterialFinding` in `review-policy-evidence.ts`; the fallback marker the
  recovery design rests on is read in `pre-compact-seed.mjs` and `buildRecoveryInstructions`, not run. The stored
  route holds the lane open while an additional-pass decision is live (`resolveNativeStatusPassJudgment`); the in-repo
  route does not, which the draft's Unknowns names.
- `guidance.ARC` answered on 2026-12-08 at 3:11 pm CT that none of its queued recovery changes adds or removes an audit
  status or relaxes `ready`.

#### Fresh loop, pass 1 of 2 (2026-12-08), ended as re-entered

- **Artifact:** `draft-review-evaluator-isolation.md`, sha256
  `0306b086889e1b440794fe2e7da22e46a66a4ea922fb5d22800a87e8eac3572f`.
- **Look:** one fresh whole-target reviewer, headless Codex on the registry's review route, on a rebuilt push-disabled
  disposable clone detached at fc3d5274b3. Given the reshaped draft, the cohort record, the same neutral key-file list
  and the first loop's 13 findings as context only. It reported loading no author-side session files. 483 s.
- **Rubric:** unchanged; digest `sha256:0f81b73fe523b4f576e8f20cae077869342d4d06216fd9b94c4688fd2e243264`.
- **Look files,** in the unit's scratch folder under `adversarial-review/`: prompt
  `09cb283a9c5d4a8ebc915de6ec23010cfc3341b173c608c844d06c181b748e78.md`; report
  `9ddcd0dddd0beddbbc3214342667544119777f143d61551ce8c8ffbb8aa834a5.md`.
- **Result:** 13 findings, verified at source as 3 critical, 9 major and 1 minor; none unsupported. 12 originate in the
  reshape's folds, 5 of them in the refusal at attest (F2, F7, F8, F9, F11).
- **Approval:** the author first recommended cutting the refusal to method text and routing F4 away (3:36 pm CT). The
  Owner asked what cutting solves (3:38 pm) and approved keeping the refusal and completing it at every command (3:40
  pm, "yes, agreed"). The complete set, 13 fixes as revised after a trace of every command that touches a local result,
  was approved at 3:50 pm CT with: the fourth statement narrowed; a void concerning coverage; the void made to hold in
  this unit; a new planned unit for an evaluator ARC launches; sandboxing decided out; and the return to shaping.
- **Stop reason:** re-entered, on the method's sustained non-convergence signal: most material findings came from an
  earlier look's new-design folds and their fixes were new design again. The fix check was declined because the reshape
  supersedes the folds. Stored record: `draft-readiness` number 2, version
  `sha256:02f8c84cd5cd738e67cc7e1ff00d3288699918b3daefe214b0c6f28bc94e7cb5`.

Dispositions, each `fix`:

- **F1.** Verified critical. New design. Origin: the reshape's recovery fold (no hook change, the seed command writes
  nothing). `buildRecoveryInstructions` sends a fallback marker's session to `arc status --session-init
  --write-compaction-seed --json`, and `handleSessionInitStatus` prints the whole session-init result, whose load set
  `resolveLoadSetManifest` fills with working memory. Fix: every form of session-init answers for a review root with no
  load set and reports the seed skipped for that reason.
- **F2.** Verified critical. New design. Origin: the reshape's refusal at attest. `replayRequestFromState` keeps the
  prepared evaluator identity and `createLocalReviewReceipt` rejects any other. Fix: the refusal stays; an evaluator
  identity names a kind and `reviewRunId` the run, so a fresh evaluator of the same kind attests on the same prepared
  review through prepare's replay, and a different kind is cancel and prepare again.
- **F3.** Verified critical. New design. Origin: the reshape's void fold. `review-triage.md` allows `reject` only for an
  invalid, conflicting or out-of-scope finding. Fix: a void concerns a run's coverage; its findings are dispositioned on
  their merits and the additional pass follows once that look converges. Changes the Owner's 2:45 pm wording, approved
  at 3:50 pm CT.
- **F4.** Verified major. New design. Origin: the reshape's void fold. `readRoutedObligation` discards
  `composeNativePublishedStatusGrants`' judgment and `readUnreservedObligation` reports a publish-ready Candidate
  settled; `persistPrePublicationOutcome` writes no boundary for an earlier locus. Fix: the void is made to hold in this
  unit after the Candidate is marked ready to publish (the Owner, 3:50 pm CT); the path is traced in shaping and brought
  back before the fresh loop.
- **F5.** Verified major. Local correction. Origin: the reshape's widened fourth statement. `source-grounding.md` §
  Runner counts a run that loaded an author-side file itself. Fix: the fourth statement covers only what the caller
  supplied; self-loaded files stay in the first. Narrows the 3:12 pm widening, approved at 3:50 pm CT.
- **F6.** Verified major. Local correction. Origin: the reshape's second statement. Fix: the second statement names
  every other review's report or record the evaluator read; only the current pass's chunk and seam reports, listed as
  contributors with their own disclosures, are inputs.
- **F7.** Verified major. New design. Origin: the reshape's acceptance. Fix: the refusal returns a digest of the
  submitted result and the acceptance must carry it; the acceptor is checked as a disposition approver is
  (`validateActors`).
- **F8.** Verified major. Local correction. Origin: the reshape's chunked-pass rule. Fix: the session reads each
  contributor's disclosure as its report returns; a rerun replaces that contributor and every report that read it, and
  unaffected chunks stand (`adversarial-review.md` § Bounded orchestration and reuse).
- **F9.** Verified major. Local correction. Origin: the reshape's required member. Fix: the disclosure is optional in
  the request and enforced only when a complete result is first recorded, after the failed, unavailable and partial
  branches of `attestLocalReviewFromWorkingState`.
- **F10.** Verified major. Local correction. Origin: the original artifact (the line on attest's response only).
  `resumeEndedLocalReview` and `reduceLocalReceipt` return a receipt reference and findings. Fix: both also return the
  disclosure line from the receipt.
- **F11.** Verified major. Local correction. Origin: the reshape's required member. Fix: the same placement as F9, after
  both comparisons against a recorded receipt (`replayEndedLocalAttestation` and the `existing` branch), so a retry of a
  recorded attest is never refused.
- **F12.** Verified major. Local correction. Origin: the reshape's rule that the invocation directory decides.
  `session-recover.md` says an explicit seed path binds the audit wherever it runs. Fix: the draft names both workflow
  passages for the rule files' lane.
- **F13.** Verified minor. Local correction. Origin: the reshape. `emitCompactionSeed` already returns `skipped` or
  `failed`. Fix: the sentence is corrected.

### Shaping after the second re-entry

- The reshape (2026-12-08, after 3:50 pm CT) rewrote Decisions, Design, Size, Alternatives, Unknowns, Scope boundary and
  Coordination. Design now states, command by command, what a disclosure, a stop and an acceptance do.
- Author grounding at fold scope, each read at fc3d5274b3: an evaluator identity is a kind and `reviewRunId` the run;
  attest's check point follows both receipt comparisons; `validateActors` requires the active local identity; cancel
  consumes no pass; `deriveReviewReadinessBinding` hashes only approved-fix pass decisions;
  `readAdvancedPrePublicationReentry` recomposes when progress changed; `prepare-work-unit.md` stops before publication;
  `pre-compact-seed.mjs` reads `compactionSeedWrite.status`; the in-repo store is selected only by an environment
  override. Read at source and not run: the fallback marker path in a review root, and `arc publish`'s refusal after a
  binding change.
- Proportionality, re-read over the settled design: each mechanism traces to the unit's goal or a verified finding (the
  three stops and the digest to "a reviewer is never the author" and the trust boundary at attest; the binding change to
  the Owner's void; session-init's answer to the observed exposure). No mechanism was added for symmetry.
- Scope calls under the 3:47 pm rule that every routed item lands in a unit that holds it: `review-evaluator-launch`
  minted (planned, `Heavy`, `P2`, depending on this unit and `local-review-default`; the project manager read no edge to
  `frontline-lane-removal`); sandboxing decided out; the second-reviewer non-goal cited to the Owner's decision in
  `local-review-default`'s planning.
- `review-orchestration-right-sizing`'s session answered at 3:53 pm CT: make the readiness-binding change here, and it
  can hold a void after the pull request is open as an inbound entry.

#### Third loop, pass 1 of 2 (2026-12-08)

- **Artifact:** `draft-review-evaluator-isolation.md`, sha256
  `be1af440288323076f09d998bc3b12ba0e8d253737ed002df6fe3588a0027a8a`; `notes-review-evaluator-isolation.md`, sha256
  `8c2a3f308b6664f893f8b3858d70ea5620103473c204866013d1fd570416058d`.
- **Look:** one fresh whole-target reviewer, headless Codex on the registry's review route, on a rebuilt push-disabled
  disposable clone detached at fc3d5274b3. Given the draft, the cohort record, a neutral key-file list widened to the
  commands the draft now names, and both earlier loops' findings as context only. It reported loading no author-side
  session files. 553 s.
- **Rubric:** unchanged; digest `sha256:0f81b73fe523b4f576e8f20cae077869342d4d06216fd9b94c4688fd2e243264`.
- **Look files,** in the unit's scratch folder under `adversarial-review/`: prompt
  `b2995ba4324d62c5520adbc3f610ce4851f32f6ea138c63d0fe76668c16d3284.md`; report
  `374cb2bff33e5dc18d4668ab2d5f14b96d55e5e22d5f664f35de3066d79e005a.md`.
- **Result:** 12 findings, verified at source as 6 critical and 6 major; none unsupported. Five are on the void (F2, F3,
  F4, F5, F10), which has now drawn material findings in three consecutive looks.
- **Approval:** the complete set, 12 fixes, approved on 2026-12-08 at 4:13 pm CT ("ok, agreed"), with the void's design
  question settled: a void is the existing Owner-directed additional pass and nothing more, and directing that pass from
  the publish-ready mark onward is `review-orchestration-right-sizing`'s (entries `5d49a058` and `9021e687`). This
  reverses the 3:50 and 3:57 pm answers, which rested on the author's claim that one change to the readiness binding
  would hold a void up to publication. A fix check of the folds was approved with it.
- **Stored record:** `draft-readiness` number 3, stop reason not yet set, version
  `sha256:c493f1fb648e7d220ab9f932634c78e1138af886843b77f3b5e2f0e290a1f0b7`.

Dispositions, each `fix`:

- **F1.** Verified critical. New design. Origin: the second reshape's narrowed fourth statement. `source-grounding.md` §
  Runner makes reasoning carried by the caller's inputs a separation failure and a file the evaluator loaded itself
  incidental. Fix: each named file or report says whether the evaluator found it or the caller directed it there, at
  launch or later; caller-directed exposure is a separation failure.
- **F2.** Verified critical. Local correction. Origin: the second reshape's void. `reaches` selects an additional-pass
  decision only at its own head and pass count. Fix: a void asked at the findings ask is recorded once the fixes' check
  has converged, as `code-review.md` § Convergence requires of each later complete pass; under `full-final` a complete
  pass follows anyway.
- **F3.** Verified critical. Local correction (the mechanism is withdrawn). Origin: the second reshape's
  readiness-binding change. `readAdvancedPrePublicationReentry` refuses a fresh judgment at an unchanged ready boundary
  before anything is recorded. Fix: the void is the existing Owner-directed additional pass and nothing more; directing
  that pass from the publish-ready mark onward is routed to `review-orchestration-right-sizing` (the Owner, 4:13 pm CT,
  reversing 3:50 and 3:57 pm).
- **F4.** Verified critical. Local correction (the mechanism is withdrawn). Origin: the same fold. `isSettledStandard`
  counts `awaiting-change-request` and `owner-accepted` as settled for publication. Fix: as F3; the fact goes with the
  routed entry.
- **F5.** Verified critical. Local correction (the mechanism is withdrawn). Origin: the same fold.
  `readReviewReadinessBinding` supplies a `candidate` subject owner while a private member's decision carries a
  `delivery-member` lineage. Fix: as F3; the fact goes with the routed entry.
- **F6.** Verified critical. New design. Origin: the second reshape's session-init answer. `handleAgenda` calls
  `composeSessionInitStatus` and `compileUniversalReads` emits a working-memory read; `handleRecoverStatus` prints a
  load set. Fix: the root check moves to where a load set is built: `resolveLoadSetManifest`, whose six call sites must
  each say whether they are in a review root.
- **F7.** Verified major. Local correction. Origin: the second reshape's acceptance digest. `LocalAttestRequestSchema`
  keeps `operationId` outside `result`, and the result's bindings are optional. Fix: the digest covers the prepared
  review's id and the normalized result.
- **F8.** Verified major. Local correction. Origin: the first reshape's refusal. `resolveLocalSource` in
  `respond-command.ts` needs an attested producer. Fix: a stopped run's findings are verified and presented as a
  standalone non-producer report, the route `code-review.md` § Author check defines.
- **F9.** Verified major. Local correction. Origin: the second reshape's acceptance. `source-grounding.md` § Runner
  requires an acceptance note naming what author reasoning reached the reviewer. Fix: each excluded kind in the fourth
  statement carries a one-line description, kept with the acceptance in the receipt.
- **F10.** Verified major. Local correction (the mechanism is withdrawn). Origin: the second reshape's void reach.
  `integrate-work-unit.md` treats `Integrating` with no pull request as a resumable state. Fix: as F3; the fact goes
  with the routed entry.
- **F11.** Verified major. Local correction. Origin: the second reshape's expiry sentence. Resume compares the clock
  with `cleanupTtlMs`; attest answers `expired` only when the materialization is gone. Fix: the draft states that.
- **F12.** Verified major. Local correction. Origin: the original compaction scenario. `01_verify-and-configure.md` says
  Codex silently skips untrusted or modified hook definitions. Fix: the scenario is scoped to active hooks, and the
  draft states what happens when none fire.

- **Folds, written at 4:20 pm CT:** Design's The disclosure, What attest does, A rerun, A void, Recovery in a review
  root, the command list and the scenarios; Decisions (three entries); Boundary; Size; Alternatives; Unknowns; Scope
  boundary; Grooming Status.
- **Author grounding at fold scope:** `resolveLoadSetManifest`'s six call sites; `session-init.md` runs `arc agenda
  session-init`; `reaches` binds an additional-pass decision to one head and pass count; attest's `expired` reads the
  materialization and resume reads the clock; § Author check's standalone-report route. Two sentences were corrected in
  grounding: a replaying prepare can supply a new time limit, where the fold had said it restarts the clock; and the
  inactive-hooks case cites the probes' observation, where the fold had called it the usual case.
- **Proportionality** for the two new-design folds: both remove a per-site rule in favour of one cut. F1 replaces "the
  brief's content" with the runner rule's own cut between what the caller carried and what the evaluator found; F6
  replaces per-command checks with one required field where every load set is built.

##### Fix check, round 1 since pass 1 (2026-12-08)

- **Span:** the draft as the pass read it (`be1af440288323076f09d998bc3b12ba0e8d253737ed002df6fe3588a0027a8a`) to the
  draft with the pass's fixes (`e56b1d9b04f478ea7629bca77e7d63c45e86d9732d2674043e170e136507280e`); the notes at that
  launch were `583618d5dce3d7090cdca22aad9a8515a78e19be417d87673aa3d394abed3aa8`.
- **Look:** one fresh reviewer, headless Codex on the registry's review route, on a rebuilt disposable clone at
  fc3d5274b3, given both draft versions, the cohort record and the account. Runner: independent, no author-side session
  files loaded. 612 s. Look files: prompt `84800166b98626bfe8f51a8f1e877b9a3431a8aae4cfdbfcfe716caaa509936d.md`; report
  `d129f643df3ffa9ceb19f60c0ce0ccab03771730b73b51543a53f168a89ce316.md`.
- **Result:** 12 findings, verified at source as 1 critical, 10 major and 1 minor.
- **Approval:** the complete set, approved on 2026-12-08 at 4:49 pm CT ("ok, agreed"): six fixes and six cuts of text
  the build does not need, with location-only pointers, the four-command recovery guarantee, a third entry routed to
  `review-orchestration-right-sizing`, and a second fix-check round.

Dispositions, by verified grade and then the report's order:

- **F1** (critical; `fix`). The audit returns before any root check. `handleRecoverAudit` resolves identity and the seed
  first and returns on a missing seed. Fix: the root question is the first step of each of the four commands.
- **F2** (major (reported critical); `fix`). ARC prints author-written titles. `projectFixedFindingPointers` copies the
  disposition title and `localReviewerInstructions` prints it. Graded major: the title is capped at 160 characters and
  designed as a defect label. Fix: the pointers carry the location only (the Owner, 4:49 pm CT).
- **F3** (major; `fix`). No note for a caller-directed report. Fix: each caller-directed name carries one line saying
  what the evaluator read there, kept with the acceptance.
- **F4** (major; `fix`). A seam's assigned child reports. Fix: a fourth origin, assigned by the review procedure, for
  the aggregate's reports and a seam's child summaries.
- **F5** (major; `fix`). Findings routed before the choice is known. Fix: an accepted run's findings go from its
  receipt; a discarded run's, a replaced chunk's included, go to the Owner as a standalone report.
- **F6** (major; `cut and route`). A void asked at the findings ask is not stored. The sentence describing a delayed
  recording is cut; the limit is routed to `review-orchestration-right-sizing` as `8a9f78da`.
- **F7** (major; `cut`). A voided findings run with no fixes. Cut with F6's sentence.
- **F8** (major; `cut`). A decision before the mark can be met by a hosted reservation or an accepted stop. The
  sentences on where the existing pass holds are cut.
- **F9** (major; `cut`). The new-head-only instruction overstates the limit. The instruction and its scenario are cut.
- **F10** (major; `fix`). `arc locus --json` and the handoff status print author paths. Fix: the guarantee covers the
  four commands ARC's recovery text and session entry name; the others are named as outside it, and the design that
  asked the question where a load set is built is withdrawn (the Owner, 4:49 pm CT).
- **F11** (major; `cut`). Attest's `expired` reads pins as well as the checkout. The expiry sentences are cut to: if the
  review has expired, it is prepared again.
- **F12** (minor; `cut`). Session-init's seed write is conditional. The sentence describing today's behaviour is cut.

- **Author grounding of the repairs:** `handleRecoverAudit`'s order of reads; `projectFixedFindingPointers` and
  `DispositionTitleSchema`; `review-chunking.md` on a higher seam's child summaries; `arc locus --json` and
  `composeHandoffPathSet` as the two outputs named outside the guarantee.

##### Fix check, round 2 since pass 1 (2026-12-08)

- **Span:** the draft as round 1 read it (`e56b1d9b04f478ea7629bca77e7d63c45e86d9732d2674043e170e136507280e`) to the
  draft with round 1's fixes and cuts (`4c5153626c73b732a5e8d590934baaf1f3d69ca8435ef5fb65313c9f3411fc2b`); the notes at
  that launch were `652562be228abf3485f7921fbc865361eff392744e30a6750fc0fa326a4a7bef`.
- **Look:** one fresh reviewer, headless Codex on the registry's review route, on a rebuilt disposable clone at
  fc3d5274b3. Runner: independent, no author-side session files loaded. 399 s. Look files: prompt
  `8918534ede547da66ed77090ac64b360d9ce33f52b08ad766d27a33ffc0e1476.md`; report
  `f5af310b40afb1d8238d8e637d5124d617614af49cbcbc79f298844d4f65e282.md`.
- **Result:** 10 findings, verified at source as 9 major and 1 minor.
- **Approval:** the complete set, approved on 2026-12-08 at 5:01 pm CT ("yes - agreed"): the 10 fixes; one check where
  every command starts, in place of the per-command recovery answers; a capture of the rubric concern for the project
  manager to place; and pass 2 of the loop after the fixes.
- **The single check** is a new-design fold, not a repair of one finding. The Owner's route-out rule of 4:54 pm CT
  requires a cut or narrowing to say what the project loses and when it gets it back; the four-command guarantee
  approved at 4:49 pm had no return. The project manager checked the replacement before it reached the Owner and set two
  conditions, both in the draft: no added cost outside a root, and the allowed list as a project setting.

Dispositions, in the report's order:

- **F1** (major (reported critical); `fix`). A review prepared before this unit replays stored instructions that carry
  titles (`replayReadyLocalAdmission`). Graded major: it needs a review prepared before the upgrade and attested after
  it, on a pre-release product. Fix: the prepared review records that its instructions asked for a disclosure; attest
  refuses one that did not, whatever it discloses, and the remedy is cancel and prepare again.
- **F2** (major; `fix the claim; scope call`). The project rubric is read from the preparing checkout and printed
  verbatim, so a change that edits its rubric can steer its own review. The draft's claim that ARC's printed text
  carries nothing of the author's is corrected to name the three parts of that text. The rubric concern is a scope call
  the Owner decided as a home elsewhere: personal inbox entry `50d529f5`, for the project manager to place.
- **F3** (major; `fix`). The locus is free text and the instruction still names listed defect classes. Fix: the sentence
  beside the pointers is reworded to ask for a sweep for siblings of whatever was fixed at those locations; the locus
  stays, as the earlier evaluator's own text.
- **F4** (major; `fix`). Procedure-assigned material has no answer in the fourth statement. Fix: the fourth statement's
  kinds gain what the review procedure assigned, the aggregate's coverage facts included.
- **F5** (major; `fix`). An acceptance after the head moved records nothing (`stale-target`). Fix: findings go by
  whether a receipt was recorded.
- **F6** (major; `fix`). The cited standalone route labels its report author self-review. Fix: the standalone report
  names the run or chunk that produced it and why it has no receipt, and is not labelled author self-review.
- **F7** (major; `fix`). The void section's "stored nowhere until the fixes land" is wrong: a supplied decision is
  recorded at the ask's head and count and stops applying when a fix moves either. The claim is removed. The receiving
  unit's session was sent the correction to entry `8a9f78da`.
- **F8** (major; `fix`). Alternatives still said a decision cannot be recorded at a ready Candidate. The claim is
  removed; the correction to entry `5d49a058` went to the receiving unit's session.
- **F9** (major; `fix`). Under Codex the pre-compaction hook can select another registered checkout
  (`resolveCodexExecutionCheckout`). The design states the guarantee as by the directory a command runs in and names
  that case as working outside the root.
- **F10** (minor; `fix`). Not every roster row carries a load set. The sentence went with the per-command design.

- **Author grounding of the repairs:** `cli.ts`'s program-level `preAction` hook and `runDevBuildGuard`;
  `writeMarkerFromResult` in `pre-compact-seed.mjs` for a seed command that exits non-zero; `markerClearCommand` in
  `codex-recovery-marker.mjs` (a `node` script); `review-materialization.ts` (Git from the author's checkout, no ARC
  command in the root); `arc-config.yml` as a tracked file; `resolveNativeExtraPassJudgment` and
  `createNativeLocalPassJudgmentResolver` for the two corrected entries. Not traced, and listed under Unknowns: whether
  attest run from inside a root resolves the same authority.

#### Third loop, pass 2 of 2 (2026-12-08; limit reached, not converged)

- **Version reviewed:** draft `e9868ed1842923888f94b53d01bd5fe6fe3fff65ab54e8aef2e4269cb02d597c`; notes
  `6042982007e49ba93f016234c34b273f519717d30b76e1a9f43f8b8b6e19b394`.
- **Look:** one fresh reviewer, headless Codex on the registry's review route, on a rebuilt disposable clone at
  fc3d5274b3, given this loop's earlier findings and fixes. Runner: independent, no author-side session files loaded.
  553 s. Look files: prompt `e310b8b2c9564a5c580c9f74000076ee01e8781020cbcff25a178c1e355ba4bf.md`; report
  `55bf645a4ab90d16294456b8006325a6a4e00266628e47e99682e80995a9a5e5.md`.
- **Result:** 13 findings, verified at source as 1 critical, 10 major and 2 minor (reported: 3, 8, 2).
- **Signal, apart from the cap:** sustained non-convergence. Critical and major findings per look: 11, 12, 12, 11, 9,
  11. Four causes each drew findings in three consecutive looks: author text in what ARC prints; findings from a run
  with no receipt; what counts as assigned by the procedure; recovery in a root. Most of this pass's findings landed on
  design written in earlier fixes. The return to shaping was offered with the recommendation to settle the four as
  design questions in the same ask instead.
- **Approval:** the complete set, approved on 2026-12-08 at 6:08 pm CT ("yes, agreed. though I kind of lean towards
  another full pass after these repairs"): the 13 dispositions; a review root with no allowed ARC command and the
  setting returning with `review-request-contracts`; no marker for reviews prepared before this unit; the earlier
  evaluator's location text kept as printed; and the fold of inbound entry `fde5ef7d`. The project manager checked the
  two narrowings before they reached the Owner (the 4:54 pm route-out rule). Whether one more pass runs is asked
  separately.

Dispositions, by verified grade and then the report's order:

- **F1** (critical; `fix`). The change under review can widen its own allowed-command list: the root's `arc-config.yml`
  is the reviewed head's (`readConfigSettings`). The setting is withdrawn; it returns with `review-request-contracts`
  (`cf6a71da`).
- **F2** (major (reported critical); `fix`). Attest cannot run from a detached root: `readLocalReviewLiveContext`
  selects by the current branch. It leaves the root; the authoring session attests as today.
- **F3** (major; `fix`). Attest allowed in a root could end another review. Moot once attest is not run from a root.
- **F4** (major (reported critical); `fix the text`). The printed location is the earlier evaluator's free text, in the
  successor's pointers and in an incremental correction's findings. The Owner kept it as printed; the draft says it is
  passed through unedited.
- **F5** (major; `fix`). The acceptance binds to the aggregate's result, which does not exist when a chunk returns. The
  session reruns a failing contributor without asking; the acceptance is asked at attest.
- **F6** (major; `fix`). A successor pass run through `adversarial-review` is given earlier findings. "Assigned" becomes
  a rule: what the method in force directs the caller to hand that role, as another evaluator returned it; an account of
  where fixes were made is a neutral pointer.
- **F7** (major; `fix`). The recovery text says to keep the marker when recovery stops; the refusal said to clear it.
  The refusal is a state of its own, not a recovery stop, and the line for `session-recover.md` says the same.
- **F8** (major; `fix`). A compacted evaluator may not be able to disclose. It answers "cannot say"; attest treats that
  as a missing disclosure and the run is repeated.
- **F9** (major; `fix by removal`). Prepare could launch a review prepared before this unit that attest would refuse.
  The marker and its stop are withdrawn under the pre-release posture; pending local reviews are cancelled and prepared
  again at landing.
- **F10** (major; `fix`). A session arriving at the stop before publication cannot fetch the line. `arc review lane
  read` returns the line of the lane's last result.
- **F11** (major; `fix`). A refused author's run would be reported as a separate evaluator's. A standalone report
  carries its run's real label.
- **F12** (minor; `fix by removal`). The rubric digest was credited to the receipt. The clause is removed.
- **F13** (minor; `fix by removal`). ARC does run Git inside the root. The sentence now says ARC's handling of a root is
  Git, not the ARC CLI.

- **Inbound entry `fde5ef7d`** (from `local-review-default`'s spec review; routed at the Owner's word, 6:04 pm CT):
  `fold`, shaping In a chunked pass and The disclosure. A report goes from one evaluator to another as returned; the
  session writes no summary; attest checks that an assigned report belongs to a contributor. What no disclosure shows, a
  report altered under its evaluator's name, is `review-evaluator-launch`'s.
- **Author grounding of the repairs:** `readLocalReviewLiveContext` (branch match on both arms);
  `buildRecoveryInstructions`' marker sentence; `localReviewerInstructions`' two renderers; `readResolvedLane` reading
  the terminal result; `adversarial-review.md` § Context provisioning and `code-review-standard.md` § Carrier delivery
  boundary for the successor's inputs; `review-chunking.md` on child summaries, which names no writer.

#### Third loop, pass 3 (2026-12-08; over limit; ended as re-entered)

- **Version reviewed:** draft `ca85db3f59ebf1c57e91057db5eec21e1aa1f1a9af1f31ff82b276eb82646d99`; notes
  `7de23deae633d54691ec9897ada5ae21d1f7096bdf16ff70062358a6c3ec2636`. The Owner approved the pass over the limit at 6:25
  pm CT ("yes, go ahead").
- **Look:** one fresh reviewer, headless Codex on the registry's review route, on a rebuilt disposable clone at
  fc3d5274b3. Runner: independent, no author-side session files loaded. 608 s. Look files: prompt
  `f1ab015e609b280455f08c3ca9645df77a9fecfac410e68aa9d50e5069a04aad.md`; report
  `b844b8cd28c65021dd5255f10d092d7c4355caf36355a1bb04256d0a8a25f10b.md`.
- **Result:** 13 findings, verified at source as 1 critical, 11 major and 1 minor, as reported.
- **Signal:** sustained non-convergence. Critical and major findings per look: 11, 12, 12, 11, 9, 11, 12. Twelve of the
  13 land on text written in the 5:01 and 6:08 pm repairs. The author's claim at 5:20 pm that that ask's decisions were
  the shaping did not hold.
- **Approval and stop:** the Owner accepted the return to shaping on 2026-12-08 at 6:47 pm CT ("yes"): build two tables
  and answer all 13 findings from them, none deferred or cut; remember a stop on the pending review; keep the
  chunked-pass rules in this unit (the split to `chunk-scope-binding` was offered and not recommended). The loop ends as
  re-entered.

Findings, in the report's order, each with where it is answered:

- **F1** (critical). A report named as assigned whose run has no disclosure in the list is classed a separation failure,
  which the Owner can accept; an author's run could count that way. Chunk table. Origin: the 6:08 pm check that an
  assigned report belongs to a contributor.
- **F2** (major). A successor can read author reasoning in a printed location and be labelled independent. The limit is
  to be stated where the label is defined. Origin: the 6:08 pm decision to print the location as written.
- **F3** (major). The general rule admits an earlier recorded result of the lane; the chunked rule requires a current
  contributor. Chunk table. Origin: the 6:08 pm rule defining assigned.
- **F4** (major). `adversarial-review.md`'s report shape (findings, withstood, verdict) has no place for either. Chunk
  table. Origin: the five statements in each report, and the 6:08 pm child-written summary.
- **F5** (major). Prepare already recorded a pending attempt, so resume waits and a repeated prepare relaunches. The
  Owner's direction: the pending review remembers a stop. Run table. Origin: the stop that writes nothing (3:12 and 3:40
  pm).
- **F6** (major). A result recorded just before the head moved has a receipt and no ordinary response at the new head.
  Run table. Origin: the 5:01 pm rule routing findings by receipt.
- **F7** (major). A successful chunk's report has no receipt of its own; read literally its findings are triaged twice.
  Run table. Origin: the 5:01 pm rule routing findings by receipt.
- **F8** (major). A run that never answered the fifth statement has no truthful runner label. Run table. Origin: the
  6:08 pm "cannot say" answer and standalone label.
- **F9** (major). A contributor's "cannot say" is not met when the contributor returns. Chunk table. Origin: the 6:08 pm
  "cannot say" answer.
- **F10** (major). A `--schema` request runs inside the action, after the projection hook has read the store. The
  exception narrows to what Commander serves before any hook. Origin: the root check's exception for schema output (5:01
  and 6:08 pm).
- **F11** (major). With the primary checkout read-only the fallback marker cannot be written and Codex injects nothing.
  The printed instruction must carry the continuation. Origin: the 5:01 pm post-compaction account.
- **F12** (major). A Candidate can be ready to publish with no terminal local result; `readNextContext` returns before
  reading one. Run table. Origin: the 6:08 pm lane-read line.
- **F13** (minor). No ADR disposition for the upgrade decision. Origin: the 6:08 pm withdrawal of the marker.

### Shaping after the third re-entry

- **The two tables** the shaping builds: every way a run can end against every command that then reads it; and, for a
  chunked pass, each role, what it is handed and who can vouch for it.

- **The Owner's decisions in shaping** (2026-12-08, 6:52 pm CT, "yes - agreed", to an ask that showed both tables): the
  tables frame the design; every stop is remembered on the pending review; a rerun after a separation failure is
  controlled by method text, with no recorded decision and no refusal of cancel; a head that moved follows the lane's
  existing route, with no standalone report.
- **Where each finding of the third loop's last pass is answered:** F1, the missing-disclosure stop and its row in the
  chunk section's attest rule; F2, the paragraph on what the label covers; F3, the one rule for a successor's earlier
  findings; F4, the report's shape; F5, the remembered stop and the resume and prepare cells; F6, the "then the head
  moves" row; F7, the standalone report's scope; F8, the "runner not established" label; F9, the contributor-return
  step; F10, what runs in a root; F11, the continuation in the printed instruction; F12, the "no local run" row; F13,
  the ADR disposition.
- **Traced for the tables:** `resumeLocalReviewFromWorkingState`'s order (target, source, expiry, wait);
  `replayPendingLocalAdmission` and `replayReadyLocalAdmission` (target, authority, liveness republish through
  `publishOperation`, launch); `readNextContext`'s early return with no terminal producer; `registerProjectionHooks`;
  `readLocalReviewLiveContext`. A delegated lookup mapped the four local commands across seven states and could not
  establish the six downstream commands; those cells rest on the author's reading that they read receipts and lane
  attempts only.
- **Not verified:** that Commander answers `--help` and `--version` before any `preAction` hook; it is stated as an
  assumption and a first-run scenario.

### Fourth loop

#### Pass 1 of 2 (2026-12-08)

- **Version reviewed:** draft `bd1c02236ba04cb6545216b59575c5ef093a04115d4db4358050cc303afd3f42`; notes
  `b52bf7e4ac1fa0ee427d1df8f864d87895d124924f116b99ef1b577ba53760f8`. The Owner approved the fresh loop at 6:57 pm CT
  ("yes").
- **Look:** one fresh reviewer, headless Codex on the registry's review route, on a rebuilt disposable clone at
  fc3d5274b3, given the ended third loop's findings as context. Runner: independent, no author-side session files
  loaded. 922 s. Look files: prompt `e27edbe1c4aa96a3facd7786ab09f26e73ff4c54a61bbd2d3b21e663327930f2.md`; report
  `ae312a910f4575295b85eb6ac7e29dcb7a03a5e0acbee9eb465ccccb436d8ace.md`.
- **Result:** 15 findings, verified at source as 1 critical, 11 major and 3 minor. By cause: where a stopped run lives
  (5), chunk contributors (3), what an acceptance is bound to (1), the line at publication (1), recognising a review
  root (1), delivery members (2), corrections (2).
- **The author's readiness claim before this pass rested on lint and searches, not a full read;** four of the 15 were
  inconsistencies a full read would have caught. The whole draft was read end to end after this pass's answers went in,
  and that read changed the Decisions list, the ADR dispositions and two scenarios.
- **Review bar:** the Owner's of 7:21 pm CT, relayed by the project manager and confirmed in its binding file: a wrong
  claim about today's code is material only where a decision would change; a trend counts causes; a rule that would have
  to hold across a race stops and redoes, with its frequency and cost stated.
- **Approval:** the complete set, approved on 2026-12-08 at 7:26 pm CT ("ok, agreed"): the fixes; a stop writes nothing,
  undoing the stored stop of 6:47 pm, with inbound entry `2ab1e147` in `review-evaluator-launch`; delivery members
  unchanged, with inbound entry `71f74dd2` in `delivery-rebuild-continuity`; pass 2 after a full read. The project
  manager checked the two narrowings first (the 4:54 pm route-out rule).

Dispositions, in the report's order:

- **F1** (critical; `fix`; Chunk contributors). The prepared state records `scopeMode` (`ReviewScopeModeSchema`), so a
  chunked result that lists no contributor disclosure is stopped as a missing disclosure. The draft's entry read wrongly
  said the prepare request has no chunk field.
- **F2** (major; `fix`; What an acceptance is bound to). `createLocalReviewAdmission`'s operation-id preimage has no
  native work-item UID. The acceptance digest also covers the work item the operation reference resolves to.
- **F3** (major; `fix`; Where a stopped run lives). A rerun in flight left the first stop on re-entry. Dissolved: a stop
  writes nothing (the Owner, 7:26 pm CT, undoing the stored stop of 6:47 pm).
- **F4** (major; `fix`; Where a stopped run lives). The stored stop against the root's expiry and a rematerializing
  prepare. Dissolved with the stored stop.
- **F5** (major; `fix`; Chunk contributors). A successor's earlier findings were checked two ways. One rule: checked
  against the lane's recorded results only; the missing-disclosure rule applies to this pass's contributors.
- **F6** (major; `fix`; Where a stopped run lives). A moved head retired the attempt holding the stop. Dissolved with
  the stored stop.
- **F7** (major; `route`; Delivery members). `confirmLocalReviewTarget` verifies a member's pins and does not rederive
  its head. Delivery members are unchanged and not designed here; routed to `delivery-rebuild-continuity` as inbound
  `71f74dd2`. The draft's claim that every moved head reads `stale-target` is corrected to work units and Errands.
- **F8** (major; `route`; Delivery members). The lane read cannot select a private member's receipt. Routed with F7 as
  `71f74dd2`.
- **F9** (major; `fix`; The line at publication). `readNextContext` takes the last terminal standard attempt across
  current and inherited owners. The lane read returns the line of the last local result in the lane's history, with the
  head it reviewed.
- **F10** (major; `fix`; Chunk contributors). Two remedies for one omitted answer. One rule: the same evaluator supplies
  it; a rerun is for an answer it cannot give.
- **F11** (major; `fix`; Where a stopped run lives). A standalone approval before the rerun could repeat. The discarded
  run's findings are compared after the rerun and go to the Owner in the rerun's own ask.
- **F12** (major; `fix`; Recognising a review root). A checkout whose path only looks like a root. The match is
  confirmed against the repository's Git common directory.
- **F13** (minor; `fix`; Correction). The seed's checkout and the audit's directory are described separately.
- **F14** (minor; `fix`; Where a stopped run lives). No ADR disposition for the stored stop. Dissolved with it.
- **F15** (minor; `fix`; Correction). The frontline path's removal is `frontline-lane-removal`'s, not
  `local-review-default`'s.

- **Author grounding of the repairs:** `scopeMode` in `LocalReviewStateSchema` and in the operation id's preimage
  (`createLocalReviewAdmission`), which has no work-item UID; `LocalPrepareRequestSchema`'s fields;
  `LaneAttemptSchema`'s `headSha`, `terminalProducer`, `sourceId` and optional `local`; `resolveRepoRoot` returning the
  first registered worktree; Commander 15.0.0 answering help before `preAction` hooks and version on its option event;
  `resumeLocalReviewFromWorkingState` and `replayReadyLocalAdmission` for a pending review.

#### Pass 2 of 2 (2026-12-08; limit reached, not converged)

- **Version reviewed:** draft `d34f76a3a4b36417e87c2e4807428bc169a67e631d9d776b18e4a43dbe6757e6`; notes
  `4c6b033ac38ebfc9c9f364714e7d2cbb16cfab6551c8bd9ed98547dacbb427a8`.
- **Look:** one fresh reviewer on the same route, on a rebuilt clone, given pass 1's findings as reported and the
  approved actions by locus, with the Owner's review bar of 7:21 pm CT as its grading bar. Runner: independent, no
  author-side session files loaded. 609 s. Look files: prompt
  `a13cabc4f3d8a546ae2b7814c81d1768a48731b23fc1fc390145c8a2140a57f9.md`; report
  `7f8cf3bc521d8851f39a9194af94d83c71ba9441118cb0fbc2890680485ce2ec.md`.
- **Result:** 11 findings, each verified at source: 8 major, 1 minor and 2 corrections no decision rests on. The
  reviewer graded the first critical; verified major, since the case admits no author reasoning and today's attest
  checks nothing about a chunked pass (`EvaluatorOwnedLocalReviewResultShape` has no chunk field).
- **Withstood:** the acceptance bound to the operation, the work item and the normalized result; the disclosure inside
  the receipt under both result digests; the stop kept out of ARC's pending state.
- **By cause (7):** what attest's chunk and successor checks establish (F1, F6; fourth look running); findings of a run
  that was not recorded (F3, F4; fourth look running); where the line is read at the publication stop (F2; third of the
  last four looks); delivery members (F5; second look); writers on an older CLI (F7); the cost of each redo (F8); what a
  completed prepare returns (F9). Of pass 1's causes, the stored stop, the acceptance's binding and root recognition
  closed. Six of the nine material findings are on text written for the 7:26 pm fixes, each a rule stated for its
  success case only.

Findings as verified:

- **F1** (major). A chunked result whose list holds every contributor's disclosure, with an aggregate that names no
  report as assigned, would count.
- **F2** (major). At the stop before publication the review copy is staged and stays uncommitted
  (`prepare-work-unit.md`, after the convergence attestation). `arc review lane read` derives its target from the
  checkout (`deriveFromCheckout`) and refuses a dirty one. Wider than reported: `arc review local resume` and `arc
  review reduce` confirm their target the same way (`confirmLocalReviewTarget`) and refuse too. `arc review
  pre-publication` pins the Candidate commit (`deriveImmutableTarget`) and is the one read that runs there.
- **F3** (major). A clean replacement has no findings ask (`reduceLocalReceipt` returns `advisory-complete / none` and
  rejects a disposition), so "in the same ask" has nowhere to go.
- **F4** (major). Nothing ties the kept report to its prepared review: `adversarial-review.md` names kept files by
  content hash and its pass record covers planning and verification activities only.
- **F5** (major). `attestLocalReviewFromWorkingState` resolves a delivery member's authority separately and then joins
  the one path to the guidance check and the receipt, so "unchanged" and "the last step before the receipt" disagree for
  a member.
- **F6** (major). The successor check names no reference and no outcome for a report it cannot find. Producers are keyed
  by attempt id (`readReviewLaneHistory`); a local attempt's id is its operation id
  (`replayCompletedNativeLocalAdmission`); `reviewRunId` is unique only with its request id.
- **F7** (major). A checkout on a CLI from before this unit still attests with no disclosure after the one-time
  cancellation. Checked: today's attest records a complete result with no disclosure. Not checked: how an installed CLI
  is shared across a project's checkouts.
- **F8** (major). The redo costs give no frequency, and a contributor's missing answer caught at attest costs more than
  one caught when it returns (`review-chunking.md` allows seams of seams).
- **F9** (minor). The table promises the line from a completed prepare; the command list does not, and
  `replayCompletedNativeLocalAdmission` returns `review-complete / reduce`.
- **F10** (correction). The no-extra-Git scenario and Coordination still cover a checkout whose path looks like a
  root's.
- **F11** (correction). A failed marker write silences Codex only; `session-start-compact.mjs` injects with no marker.

Dispositions, the complete set approved on 2026-12-08 at 8:03 pm CT ("yes"), with three decisions (what attest's
chunked checks are for; the line on the publish-ready result; every vehicle at attest) and one fix-check round before
the capture ask:

- **F1** (major; `fix`; What attest's chunk and successor checks establish). The Owner decided what attest's chunked
  checks are for: that every report which fed the result has its evaluator's disclosure. Two checks: in a chunked review
  the aggregate names at least one report as assigned, and every report named as assigned from this pass has its
  writer's disclosure in the list. Whether every chunk ran and every report was read stays with `chunk-scope-binding`
  (`6e3cb941`, `84e06486`; the project manager read both as holding it), on method text until that unit lands. Graded
  major, not critical: the case admits no author reasoning.
- **F2** (major; `fix`; Where the line is read at the publication stop). The publish-ready result of `arc review
  pre-publication` carries the line (the Owner's decision, reversing "nothing at the publication boundary"). Wider than
  reported: resume and reduce refuse a checkout with staged changes too. The lane read keeps the line for a clean
  checkout.
- **F3** (major; `fix`; Findings of a run that was not recorded). A finding only an unrecorded run reported goes to the
  Owner as a standalone non-producer report (`code-review.md` § Author check, `review-triage.md`), whether or not the
  replacement is clean; `review-triage.md` names what the report is.
- **F4** (major; `fix`; Findings of a run that was not recorded). The session keeps the attest request it sent as a file
  named by the operation id and looks for it before a launch; the cost of a forgotten stop now includes a lost finding
  where the file is out of reach.
- **F5** (major; `fix`; Delivery members). The Owner decided the disclosure and the three stops apply to every vehicle
  at attest, a delivery member included. Its line at publication and stale route stay on `71f74dd2`.
- **F6** (major; `fix`; What attest's chunk and successor checks establish). An earlier report is named by producer id
  and looked up among the terminal producers of the lane's history; one not found counts as caller-directed and stops as
  a separation failure.
- **F7** (major; `fix`; Writers on an older CLI). The draft says when the guarantee starts: per checkout, once it runs a
  CLI with this unit. The project manager has live checkouts merge base before their next attest at landing; until a
  checkout does, a review it attests records no disclosure.
- **F8** (major; `fix`; The cost of each redo). Each redo's cost is stated by when it is caught, with what it takes to
  happen; frequency is not measured.
- **F9** (minor; `fix`; What a completed prepare returns). The table and the command list agree: resume returns the
  line; a completed prepare answers as today.
- **F10** (minor; `fix`; Correction). No decision rests on it. The no-extra-Git scenario and Coordination now except a
  checkout whose path has a root's shape.
- **F11** (minor; `fix`; Correction). No decision rests on it. A failed marker write silences Codex only; Claude Code's
  hook injects with no marker.

- **The project manager's check** (7:57 pm CT): `chunk-scope-binding`'s two entries hold what attest does not check, and
  timing the base merge at landing is its own.
- **Author grounding of the repairs:** `deriveFromCheckout` and `confirmLocalReviewTarget` refusing a dirty checkout,
  bound into resume and reduce (`local-resume-composition.ts`, `reduce-composition.ts`); `deriveImmutableTarget` pinning
  the Candidate commit; `readLaneProgressAcrossLineage` and `readCandidateInheritedLaneProgress` in the pre-publication
  composition; `readReviewLaneHistory` already called from the prepare composition that attest's is built on; producers
  keyed by attempt id, a local attempt's id being its operation id; `LocalReviewStateSchema`'s `lineage`, `vehicle` and
  `scopeMode`; the operation id in a replayed prepare's payload; attest's shared path after a member's authority;
  `reduceLocalReceipt`'s clean branch; `code-review.md` § Author check and `review-triage.md` on the non-producer
  report.
- **Read:** the changed sections were read through after the edit, which corrected one sentence on when the kept file is
  removed and one scenario's wording.

#### Fix check after pass 2 (2026-12-08; not clean)

- **Version reviewed:** draft `c5cdee5d8acc898e4565d0121d868ccea09819fd7ae9c82e7f2836061065aa0e`, against the draft pass
  2 read (`d34f76a3…`); notes `fd70013e1a72999fcf89535f15694dd9c2d6ec399c754f05af7cf554ab4f06c0`.
- **Look:** one fresh reviewer on the same route, on a rebuilt clone holding both versions, given pass 2's findings as
  reported and the approved actions by locus, on the four fix-check axes with the Owner's review bar. Runner:
  independent, no author-side session files loaded. 502 s. Look files: prompt
  `134593cc80575ad9922e40e44d9f1c2938a28be7f38094d3dae0b83a3e83249b.md`; report
  `a2f5a31f21f017203a29575ca11b51062d324d27a2ccc44e06a6293c039d75ef.md`.
- **Result:** 12 findings, each verified at source: 10 material (the reviewer graded one critical) and 2 corrections.
  Four causes, all named before: attest's chunk and successor checks (F1, F2, F3; fifth look running); the session-held
  stop and its findings (F4, F5, F8, F9; fifth look running); where the line is read (F6, F7); the cost of a redo (F10,
  and part of F9). No new cause.
- **Withstood:** the direct approval route for a finding only a discarded run reported; the writer cutoff stated per
  attesting CLI; the hook correction.
- **What it shows:** the repairs that stated a fact or pointed at a route that exists held. Every repair that added a
  mechanism drew findings: the kept-file protocol (F4, F5, F9), the lane-history lookup (F2, F3), the minimum-one check
  (F1), and the read named for the publish-ready line (F6). The author's three-question check on each fix did not
  prevent it.

Findings as verified:

- **F1** (major; graded critical by the reviewer). The minimum-one check accepts a report from an earlier pass, so a
  chunked aggregate with no report from this pass can count.
- **F2** (major). A same-kind rerun is attested on the same prepared review, so the stopped run and its replacement
  share an operation id, which is the attempt id (`replayReadyLocalAdmission`, `recordLocalReceiptConclusion`). Once the
  replacement is recorded the lookup finds the stopped run's name.
- **F3** (major). A name attest reclassifies as caller-directed carries no line saying what the evaluator read, so an
  acceptance could be offered without the account `source-grounding` § Runner requires.
- **F4** (major). `prepare-work-unit.md` and `run-errand.md` send an interrupted session to `arc review local resume`,
  which answers `suspended / wait`; the kept file is looked for only before a launch.
- **F5** (major). A second stop on the same prepared review needs the same file name, and a cancel to change the kind of
  evaluator removes the file before the replacement runs.
- **F6** (major). `readLaneProgressAcrossLineage` returns the current head's attempts, and one historical attempt only
  when the head has none (`selectHistoricalOwnerAttempt`); `readLaneProgress` in the pre-publication composition adds
  inherited counts without attempts. An unchanged ready re-entry is answered from the saved boundary
  (`readAdvancedPrePublicationReentry`, `advancedContinuation`) and never reaches the composition. The complete owners
  are what `readReviewLaneHistory` reads (`readLaneProgressOwner`, `readCandidateInheritedLaneProgress`).
- **F7** (major). `run-errand.md`'s merge stop reads `arc review status` and lists what to present; neither includes the
  line, and the draft did not list that workflow among its text changes. The lane read does resolve an Errand's checkout
  (`createLocalReviewSubjectResolver`).
- **F8** (major). A fix approved through the standalone route can move the head while the replacement's own findings
  response is outstanding (`respondToResolvedReviewCommand` confirms the target first).
- **F9** (major). The lost-file cost is one evaluator run only for a whole-target review; a chunked pass whose reports
  are gone costs the pass. The contributor estimate named compaction as the only cause.
- **F10** (major). The target's identity includes its merge base (`deriveFromCheckout`), so an acceptance can go stale
  when base moves and the branch does not.
- **F11** (correction). A rebuilt delivery member can be refused at attest before the append (`authenticateMember`,
  `stateMemberMatches`), so "records against the pinned head" overstates.
- **F12** (correction). Resume returns `respond-to-findings / respond` for a recorded result with findings and no
  approved disposition; the table says "complete".

Dispositions, the complete set approved on 2026-12-08 at 8:29 pm CT ("ok, agreed"), with one more fix check on the
changed text:

- **F1** (major; `fix`). The report the aggregate must name is one of its own pass.
- **F2** (major; `withdraw`). The lookup in the lane's history is withdrawn (a narrowing; the project manager's check
  passed). Earlier findings handed to a successor are assigned on the evaluator's statement and attest checks nothing
  about them. Routed as `ceddf895` to `review-evaluator-launch`.
- **F3** (major; `withdraw`). Answered with F2: with no lookup, nothing is reclassified at attest.
- **F4** (major; `withdraw`). The rules for the session's kept file are withdrawn under the review bar's stop-and-redo
  rule (the project manager read it so, on condition that the frequency carries an estimate with its basis). The loss is
  stated with cost by kind of review and that estimate. `2ab1e147` holds what brings it back.
- **F5** (major; `withdraw`). Answered with F4.
- **F6** (major; `fix`). `arc review pre-publication` adds the line each time it writes a publish-ready result, composed
  or repeated from the saved boundary, reading the lane's complete owners as `readReviewLaneHistory` does, and stores
  nothing (the Owner's decision; storing it on the boundary was the alternative).
- **F7** (major; `fix`). `run-errand.md` has the session read the line from the lane read at the merge stop and present
  it.
- **F8** (major; `fix`). No fix from a standalone report is committed while a response to the recorded result is
  outstanding at that head.
- **F9** (major; `fix`). The lost-stop cost is stated by kind of review; the contributor cost names two ways an answer
  is lost and claims no only cause.
- **F10** (major; `fix`). A target also moves when base moves; that redo's frequency is stated as not measured.
- **F11** (minor; `fix`). Correction. A rebuilt member can be refused where attest resolves its authority.
- **F12** (minor; `fix`). Correction. Resume keeps the state and action it returns today and adds the line.

- **The project manager's check** (8:21 pm CT): withdrawing the file rules is the review bar's stop-and-redo rule, given
  an estimated frequency; withdrawing the lookup is a narrowing that passes with an entry whose `_Shapes:_` names the
  receiving unit's scope.
- **Route:** `hold review-evaluator-launch`, entry `ceddf895`, `_Shapes:_` "Scope boundary — In: the inputs ARC hands a
  launched evaluator, a successor's prior findings among them". The target is planned, its scope window open, no horizon
  advisory reported, no live session.
- **Author grounding of the repairs:** `readAdvancedPrePublicationReentry` answering an unchanged ready Candidate from
  the saved boundary; `readLaneProgressAcrossLineage` keeping the current head's attempts; `readReviewLaneHistory`
  reading each lane's inherited and current owners; `resolveResponsePosition` refusing a first response once the
  Candidate's subject is no longer current; `authenticateMember` and `stateMemberMatches`; `adversarial-review.md`'s
  `prior-findings` input as the one place a method hands a successor earlier findings;
  `createLocalReviewSubjectResolver` resolving an Errand's claim.

#### Second fix check (2026-12-08; not clean)

- **Version reviewed:** draft `488c19985aeb618cfc7402b6da9052be8411d0c087cb367faadf22846a372bef`, against the draft the
  first fix check read (`c5cdee5d…`); notes `9876f3dbcd5dd3cb297cb3af128f557a3b67450367c500254f846a0f8f9bf629`.
- **Look:** one fresh reviewer on the same route, on a rebuilt clone holding both versions, given the first fix check's
  findings as reported and the approved actions by locus. Runner: independent, no author-side session files loaded. 569
  s. Its brief carried the review bar as worded at 7:21 pm CT; the Owner's narrowing of the third rule (8:29 pm CT,
  relayed by the project manager at 8:36 pm and read in its binding file) arrived after launch. Look files: prompt
  `ffd2c361e2708ef8174ef03b3e6f0fb2f3dc5a6bbd2d77085344db16ce8d61b3.md`; report
  `72c5034bcea71036be957750ba65ede492c1394e724fb250e93ed358f5c04c58.md`.
- **Result:** 8 findings, verified at source: 7 material and 1 correction. Three causes, none new: where the line is
  read (F1, F2; five of the last six looks), the chunk checks (F3; sixth look running), the session-held stop and its
  costs (F4 to F7; sixth look running). Causes by look in this loop: 6, 7, 4, 3.
- **Withstood:** the aggregate's minimum no longer met by a historical report, and the lookup's withdrawal; the two ways
  the publish-ready result is written, both able to carry a line that is not stored; the stale-acceptance correction,
  the member authority correction and resume's action.

Findings as verified:

- **F1** (major). On the off-branch store `inheritedCandidateOwner` drops a superseded Candidate's attempts whose
  outcome is `findings`, `partial` or `ambiguous-delivery`, so `readReviewLaneHistory`'s inherited owners can omit the
  last local result. Holds on that store only.
- **F2** (major). On the repository-backed path `readRepositoryIdentity` reads a record local to the clone; where it is
  absent `readResolvedLane` uses empty progress, so an Errand resumed on another machine reads as having no local
  review. Holds on that path only; the off-branch store uses the project identity.
- **F3** (major). The purpose sentence says every report of the pass that fed the result has its writer's disclosure;
  the two checks cover reports named as assigned. A sibling report an evaluator found itself, whose writer is not in the
  list, passes both. The draft's own answer to that case is that it is disclosed as found, shows in the line and counts.
- **F4** (major). The ordering sentence bars a commit; an applied, uncommitted standalone fix dirties the checkout, and
  a response confirms its target from the checkout first (`confirmResponseTarget`, through `confirmTarget`).
- **F5** (major). With every report kept, an aggregate-only rerun inherits a contributor's separation failure; that case
  costs the chunk, its seams and the aggregate.
- **F6** (major). A session that follows resume's `suspended / wait` waits out the pending review's lifetime
  (`cleanupTtlMs`; `DEFAULT_LOCAL_REVIEW_FRESHNESS_MS` is 24 hours) unless it repeats prepare.
- **F7** (major). The loss window runs past the Owner's answer: after a rerun is chosen the discarded report can still
  be lost before its findings are compared, and nothing prompts the comparison.
- **F8** (correction). The attestation stages a review copy only when design documents are tracked and a stored spec
  exists (`exportWorkUnitSpec`); "can hold a staged copy" is the true statement.
- **Author grounding of the findings:** `confirmResponseTarget` calls `confirmTarget`, which the response composition
  binds to the prepare composition's (F4); `resumeLocalReviewFromWorkingState` answers `suspended / wait` for a pending
  review with no receipt until `updatedAt + cleanupTtlMs`, then `expired / rerun-review` (F6); `readResolvedLane` uses
  empty progress where `readRepositoryIdentity` returns null (F2).
- **The project manager's check** (8:46 pm CT), before any of this reached the Owner: moving the line at a work unit's
  publication ask and an Errand's merge ask to `review-orchestration-right-sizing` passes the route-out line where its
  reason is merit (that unit removes the result this one would build on, and designs the asks), with a stated frequency
  and a routed hold entry carrying the traced facts; keeping the chunk checks here is right, since
  `local-review-default`'s change of the default takes "the non-author boundary across chunking" from this unit and
  would otherwise wait on `chunk-scope-binding`.

Dispositions, the complete set approved on 2026-12-08 at 8:57 pm CT ("ok, agreed"), with a third fix check on the
changed text and no repair round proposed after it:

- **F1** (major; `withdraw`). The disclosure line on the publish-ready result of `arc review pre-publication` and on
  `arc review lane read` is withdrawn, reversing the 8:03 and 8:29 pm answers. Showing the line at a work unit's
  publication ask and an Errand's merge ask is `review-orchestration-right-sizing`'s, routed as `9fb29599`. Holds where
  state is stored off-branch.
- **F2** (major; `withdraw`). Answered with F1. Holds on the repository-backed path.
- **F3** (major; `fix`). The sentence on what the two chunked checks establish is narrowed to reports an evaluator names
  as handed to it. The checks are unchanged and stay in this unit. Widening the second check to found reports was
  weighed and not taken.
- **F4** (major; `fix`). The ordering sentence added at 8:29 pm is replaced: a discarded run's report is taken up only
  when no review is in flight, and before another pass is prepared.
- **F5** (major; `fix`). The lost-stop cost for a chunked review distinguishes a stop on the aggregate's own disclosure
  from one on a contributor's.
- **F6** (major; `fix`). The wait a session meets through resume is stated beside the rerun's cost.
- **F7** (major; `fix`). The loss window is stated as running until the discarded findings are presented, with a
  frequency basis for the part after a rerun is chosen.
- **F8** (minor; `fix`). Correction. The checkout can hold a staged review copy.

- **Recurrence named in the ask** (working memory `c61e28de`): each of the three causes had drawn findings in five or
  six of the last six looks, so the ask recommended settling the question or cutting text for each, not another repair.
- **Route:** `hold review-orchestration-right-sizing`, entry `9fb29599`, `_Shapes:_` "The sequence up to publication —
  the publication ask reads and shows the disclosure line; an Errand's merge ask too". The target is in planning at
  `create-spec`, its scope window open, no horizon advisory reported; its session was messaged with the entry id at 8:58
  pm CT. The loss was put to the Owner more broadly than to the project manager: the line is not repeated at either ask
  until that unit lands, whether or not the session still holds it.
- **Not as said at 8:29 pm:** the chunk checks were not recommended for a move to `chunk-scope-binding`. The reviewer
  marked both checks as holding, and `local-review-default`'s change of the default takes the chunked boundary from this
  unit.
- **Author grounding of the repairs:** the response command's own `confirmTarget` is the prepare composition's (the
  second binding in that file serves the policy step, with the target already confirmed); `exportWorkUnitSpec` returns
  before staging unless state is off-branch, design documents are tracked as specs and a spec is stored;
  `code-review.md` § Findings round names the verified-fix replay as the performed response and § Author check the
  standalone route.

#### Third fix check (2026-12-08; not clean)

- **Version reviewed:** draft `ad8311b669cd2eb5ec30cb367a0a950f174bd2b15f569beb9ea483c7ebd29f4b`, against the draft the
  second fix check read (`488c1998…`); notes `f3e567a90191120627cf0d6957b864a0b99b5f1d2d979b175f1088506ab0275a`.
- **Look:** one fresh reviewer on the same route, on a rebuilt clone holding both versions, given the second fix check's
  findings as reported and the approved actions by locus. Its brief carried the review bar with the third rule as
  narrowed at 8:29 pm CT. Runner: independent, no author-side session files loaded. 539 s. Look files: prompt
  `68b8175da4c5d6a67e1d91e38e6ad7d1dd4a6495b7e4efe940fcd4c2eeb06911.md`; report
  `f2f435651cc24851c752848f4abbce13595f450a1991aca3359188c4bc48ad28.md`.
- **Result:** 9 findings, each checked at the symbol it names: 6 material and 3 corrections. Causes, none new: the chunk
  checks' purpose sentence (F1); the stopped or discarded result the session holds, and its costs (F2 to F5); where the
  line is shown (F6). Material findings by fix check: 10, 7, 6.
- **Withstood:** the withdrawal of the line from both publication-facing reads; deferring a standalone report through
  the response, the fix commit and its replay, for an ordinary replacement with findings; the stated wait for a pending
  review with no receipt.

Findings as verified:

- **F1** (major). The narrowed sentence says "names as handed to it"; the two checks cover a report named as assigned
  from this pass. A sibling report the caller hands a chunk outside the procedure is caller-directed: a separation
  failure the Owner can accept, with no writer match required.
- **F2** (major). The cost of a contributor's missing answer leaves out a sibling that read its report in the shared
  root before the writer returned (`adversarial-review.md` runs ready scopes concurrently).
- **F3** (major). The three points at which a discarded run's report is taken up leave out a replacement that ends
  without a receipt: attest records a failed result as `terminal-failure`, and cancel answers `terminal-operation` for
  an attempt already ended.
- **F4** (major). A chunk the session replaces when it returns reaches no stop, so the loss statement, which starts at
  an attest stop, does not cover its findings; a report left only in the root is removed when attest releases it (`git
  clean -fdx`).
- **F5** (major). The wait and the rerun apply before the Owner answers; after a replacement is recorded, resume answers
  `review-complete / reduce` and the loss is the comparison alone. Asks that were not dropped do not bound how often a
  report is lost.
- **F6** (major). A result attest records as the head moves is returned as `stale-target / prepare-current-target` with
  the receipt recorded; neither a findings ask nor a clean report follows, so "once for each local result" claims too
  much.
- **F7** (correction). Rereading the line through resume or reduce needs the operation's record, which another clone
  lacks on the repository-backed path.
- **F8** (correction). The review copy's export also requires off-branch storage.
- **F9** (correction). A superseding response accepts its expected dirty paths (`confirmLocalReviewCorrectionTarget`);
  the clean-checkout requirement is the ordinary response's and the replay's.

Dispositions, the complete set approved on 2026-12-08 at 9:13 pm CT ("ok, agreed"), with the review's end:

- **F1 to F6** (major; `defer`). Listed in the draft under Carried to the spec, each with what the spec states. The
  draft's other text stays as the third fix check read it.
- **F7, F8, F9** (minor; `fix`). Corrections, one clause each: the operation record a reread needs, the off-branch
  condition on the review copy, and the paths a superseding response accepts.

- **The fourth loop's stop reason: Owner-accepted** (9:13 pm CT), an accepted-risk terminus and not a converged result.
  The ask named the choice as agreed at 8:57 pm: accept the end with the findings listed for the spec, or return to
  shaping on the stopped-run design. Named apart from the stop reason: four of the six findings sit on the stopped or
  discarded result the session holds, which drew findings in seven looks.
- **Author checks at the stage gate:** readiness returned `ready` on its four criteria (decisions made; the first-run
  scenarios as the success signal; the inbound list's pending count zero; an ADR disposition for every decision, with
  the 8:57 pm boundary added to the `none` list). Grounding covered every passage changed since the whole-draft read at
  8:58 pm CT, each claim at the symbol it names.
- **Pass record:** the stop reason and the three fix-check rounds are stored as entry 8 of the `draft-readiness` records
  (`sha256:217b442fc81fc56bbf069bca58da1076fca0d7056384f818abffb114e45a3705`). The command appends, so entry 7 remains
  as the same pass at its first approval, with no stop reason. The kept reviewed copies and the review clone were
  removed once it was recorded; the look files stay.
- **The project manager's check at readiness** (9:18 pm CT): each route-out's receiver holds its item in scope, read
  against that unit's inbound list or draft (`9fb29599`, `8a9f78da`, `5d49a058` and `9021e687` folded in
  `review-orchestration-right-sizing`'s draft; `2ab1e147` and `ceddf895`; `6e3cb941` and `84e06486`; `cf6a71da`;
  `71f74dd2`, which still needs its unit's re-scope to admit it). One condition, met in the carried list: the rate at
  which a session loses a stopped result has a named measurer, the project manager.

### Spec review

#### Pass 1 of 2 (2026-12-09)

- **Artifact:** `spec-review-evaluator-isolation.md`, sha256
  `d9333cf1e64c794493f8ffa16588c192932164b696008f55d10cfc49290ea187`, with its upstream
  `draft-review-evaluator-isolation.md`, sha256 `6ebcadf47aa83628c8d6a2275f5b5ced99fd25210a926606d190fc6eebcf1469`;
  notes `f4f21a2ea450bd2ddd6103a78a5382b8caa6366739477eb7a79d3ca8fbff2385`.
- **Look:** one fresh whole-target reviewer, headless Codex on the registry's review route, on a push-disabled
  disposable clone detached at a51edea99e. Given the spec, the draft, a neutral key-file list and the Owner's review
  bar. Rubric: `spec-review` at the `detailed` form, with `source-grounding` at `artifact` scope;
  `assess-design-proportionality`; `design-audit`. Runner: independent; it loaded no author-side session files, and its
  harness loaded the host's global instruction file (its verdict addresses the Owner by name). 1,013 s. Look files, in
  the unit's scratch folder under `adversarial-review/`: prompt
  `0a233f7fb80c7c55ad199eae2f6ee85bf104ec85ed963ec13751034479e5b942.md`; report
  `6141eaebbf5a1bff09d6464ff37f9db225376e3775e5f97e0e44d638996bab67.md`.
- **Result:** 17 findings, each checked at the symbol it names: 12 major and 5 minor as verified (the reviewer graded
  one critical, fifteen major and one minor). All take their origin from the spec as first written. One cause recurs
  from the draft's loops: the stopped or discarded result the session holds (F11), which drew findings in seven looks
  there; it was cut back to its rule, as the meta asks.
- **Withstood:** the work item in the acceptance digest (an operation id can be admitted under two work items); the
  receipt as sufficient storage for the disclosure.

Findings as verified, numbered as presented (the report's order: F1, F13, F2, F3, F4, F5, F6, F7, F8, F14, F15, F9,
F10, F11, F12, F16, F17), with their approved actions:

- **F1** (major; the reviewer's critical; `fix`, local correction). Root recognition missed a directory inside a root,
  Windows separators and linked paths. Recognition matches the path's segments with either separator, compares real
  paths, and states L10 for a root reached through a link someone else made.
- **F2** (major; `fix`, local correction). The refusal is the CLI's that runs in the root; here the hooks run `npx arc`,
  which resolves the primary checkout's build. D10 states when the refusal starts; Rollout rebuilds the primary.
- **F3** (major; `fix`, new design). The refusal's output was delegated to the held `cli-output-contract`. D9 states it:
  non-zero exit, `error:` on stderr, nothing on stdout.
- **F4** (major; `fix`, local correction). An acceptance is the session's account of the Owner's answer. L8 states it,
  with no route; L1 is narrowed to the result and the disclosure.
- **F5** (major; `fix`, local correction). An honest evaluator can forget an exposure (L9); L5's loss is coverage of the
  target, not the guarantee.
- **F6** (major; `fix`, new design). Two contributors could share one `reviewRunId`. Each run reports a unique id, and a
  third chunked check stops a repeat as a missing disclosure; L2 takes the case the list cannot show.
- **F7** (major; `fix`, new design). A report whose reading of a replaced one cannot be told is rerun with it; one
  stop-and-redo entry.
- **F8** (major; `fix`, new design). The method's own prompt text is a neutral kind of the fourth statement; the
  harness's global instruction files are named among the first statement's files.
- **F9** (major; `fix`, local correction). `code-review.md` § Local operation has the evaluator submit to attest; D11
  and criterion 16 now have the caller submit it from its own checkout.
- **F10** (major; `fix`, local correction). L6 said nothing is written; attest publishes its receipt before the
  release step's sweep, so an older attest that stops there has recorded its receipt.
- **F11** (major; `fix`, local correction). L4 missed a report lost while its replacement runs; L4 is cut back to the
  rule over the whole span.
- **F12** (major; `fix`, local correction). Criterion 15 would have rejected the command-schema changes D5 and D7 make;
  it is scoped to stored records.
- **F13** (minor; the reviewer's major; `fix`, local correction). The marker-clear command runs the reviewed head's
  script; the review continues whether or not the clear succeeds.
- **F14** (minor; the reviewer's major; `fix`, local correction). Neutral pointers render by kind in the line.
- **F15** (minor; the reviewer's major; `reject`). Canonical JSON normalizes names to NFC; no decision changes.
- **F16** (minor; `fix`, correction). Criterion 1 runs `arc check increment`, not bare `arc check`.
- **F17** (minor; `fix`, correction). L4's second resume state; dropped with F11's cut-back.

- **Dispositions:** the complete set approved on 2026-12-09 at 8:38 am CT ("yes, agreed"): 16 fixes and 1 reject, with
  the recommended fix check before pass 2, and L8 stated with no route.
- **Folds,** each inside its approved action: the Trust boundary sentence on the acceptance (F4); Rollout's landing
  step and its `cli-output-contract` line (F2, F3); the Testing line's chunked checks and recognition cases (F1, F6);
  the Assumptions' list of limits (F4, F5); criterion 9's repeated run id case (F6); criterion 10's wording (F14).
- **Author grounding** of the folds, at the symbols they name: `runDevBuildGuard`, `writeMarkerFromResult`,
  `markerClearCommand`, `publishAttestReceipt` and `releaseMaterialization` (whose release step runs
  `createNativeLocalSourceSweepRecords`), `validateActors`, `createLocalReviewSourceDescriptor`, and
  `ARC_HOOK_ARC_COMMAND` in both harnesses' project hook settings. ARC creates links only in temporary directories
  (the check runner's frozen sources, the test-cost reference), none under the Git common directory.

##### Fix check, round 1 since pass 1 (2026-12-09)

- **Artifact:** from the version pass 1 reviewed (`d9333cf1…`) to `spec-review-evaluator-isolation.md`, sha256
  `29637f29b538535ef5396c66e3da9162d2febbc12d4e63cb372fbd7b8148d01a`; the draft unchanged; notes at launch
  `d7c7fe28…`.
- **Look:** one fresh reviewer, headless Codex on the registry's fix-check route, on a push-disabled disposable clone
  detached at a51edea99e. Given both versions, the draft, pass 1's findings as reported with their approved actions, and
  the Owner's review bar. Runner: independent; it names no author-side session file. 501 s. Look files, in the unit's
  scratch folder under `adversarial-review/`: prompt
  `134113f04f189a928c97e181f738c5a1a1c6d39491b4bf0987bc438bf890f6f7.md`; report
  `57f8c7505377872cd164ac26c3403041e2774ff08f397e4e53b7ca06d37e7e34.md`.
- **Result:** 10 findings, 8 major and 2 minor, each checked at the symbol it names. Each major one sits on a pass 1
  fix, and each cause is on its second look.
- **Withstood:** the refusal's output contract; L8's split of the result binding from the Owner's answer; neutral
  pointers shown by kind; L4 as cut back.

Findings, in the report's order, with their approved actions:

- **C1** (major; `fix`, local correction). In this repository `npx arc` in a root picks the primary checkout's build at
  the top level, and the reviewed head's own from its package directory or once dependencies are installed there. D10
  states when the refusal holds for both; L7 takes the unmerged branch; Rollout checks both once.
- **C2** (major; `fix`, new design). One disclosure could name two reports under one run id with one disclosure in the
  list. The uniqueness check gains one clause; L2 keeps only the case spread across disclosures.
- **C3** (major; `fix`, local correction). D11's line for the chunking methods carries D4's rule for a report whose
  reading cannot be told.
- **C4** (major; `fix`, local correction). "Continue whether or not the clear succeeds" reaches D9's Codex walkthrough,
  D11's `session-recover.md` line and criterion 3. A failed clear leaves the marker claimed; the recovery text does not
  repeat until a later compaction writes the marker again.
- **C5** (major; `fix`, local correction). L6: the base merge that restores the reader also moves the target, so a
  retried attest costs one review.
- **C6** (major; `fix`, local correction). Criterion 15 names both stored records that embed the receipt.
- **C7** (major; `fix`, local correction). L9 covers any forgotten exposure, author reasoning the caller gave included.
- **C8** (major; `fix`, local correction). Governing documents, such as a method's fixed orientation, are neutral
  pointers.
- **C9** (minor; `fix`, correction). L10 is bounded to a root whose real path lacks the matched segments.
- **C10** (minor; `reject`). The seed hook also writes its fallback marker after a zero exit with a bad envelope; D9's
  sentence is accurate and no decision rests on the other path.

- **Dispositions:** the complete set approved on 2026-12-10 at 7:23 am CT ("yes, agreed"): 9 fixes and 1 reject, then
  fix check round 2. Pass 2 was not yet decided.
- **Folds and grounding corrections,** each inside its approved action: D1's second statement names an assigned report
  once, so a repeated reference does not trip the new clause (C2); criterion 9's case for it (C2); D4's scope row names
  governing documents (C8); L9 is stated as one rule over every statement, and its route no longer says a sandbox would
  witness reads (C7); the reviewed head's CLI loads only where it has been built in the root, since `dist` is not
  tracked, which D10, L7 and the landing check now say (C1).
- **Author grounding** of the folds: an `npx` probe in a linked worktree under a primary checkout's Git directory (npm
  11.20.0), `bin/arc.js` with no `dist`, `claimPendingInjection`, `writeFallbackPendingMarker`, `markerClearCommand`,
  `attestLocalReviewFromWorkingState` and the ended replay's two `stale-target` results, and every use of
  `ReviewReceiptV2Schema`.

##### Fix check, round 2 since pass 1 (2026-12-10)

- **Artifact:** from the version round 1 reviewed (`29637f29…`) to `spec-review-evaluator-isolation.md`, sha256
  `559881afff39a81f3728b0346679de95309a17cffedd467f494098ff746f0bd4`; the draft unchanged; notes at launch
  `cda97d62…`.
- **Look:** one fresh reviewer, headless Codex on the registry's fix-check route, on a push-disabled disposable clone
  detached at a51edea99e, given what round 1's was, with round 1's findings and approved actions. Runner: independent;
  no session files loaded. 457 s. Look files: prompt
  `87d67884f3725c20d87b222b087d9aba908b2483e67a70981e065831da10bd99.md`; report
  `0d8650b03d47996bbc35a12007d18e77df9a1d7e467439f1bbc6bf561d1fcfce.md`.
- **Result:** 5 findings, 2 major and 3 minor as verified (the reviewer graded all five major). The fixes of C3, C4 and
  C6 to C9 held.
- **Signal:** sustained non-convergence. Two causes drew a material finding in all three looks: which CLI runs in a root
  (pass 1 F2, C1, here F1) and two writers on one run id (pass 1 F6, C2, here F2). L6 drew a finding in all three, minor
  here.

Findings, as presented (the report's order: F3, F1, F4, F2, F5), with their approved actions:

- **F1** (major; `fix`, local correction). A delivery member is reviewed at its recorded head, which a checkout's base
  merge does not move, so L7's frequency was wrong. L7 is one rule over the attesting checkout, the reviewed head and
  the primary checkout.
- **F2** (major; `fix`, local correction). Naming an assigned report once, added while carrying out C2, could hide that
  the caller also pointed to it. That sentence, C2's clause in D4's second check and its case in criterion 9 are
  removed.
- **F3** (minor; `fix`, local correction). The reviewed head's CLI can fail to load, so no refusal is shown. D10 is cut
  to the rule, with the printed instructions as the continuation; the landing check is the top level's only.
- **F4** (minor; `fix`, local correction). A run id can repeat across two disclosures. Report names are free text, so
  ARC cannot tell two reports from two mentions of one; L2 states the whole case.
- **F5** (minor; `fix`, local correction). Attest also releases after a failed or unavailable result, which has no
  receipt. L6 is cut to its rule.

- **Dispositions:** the complete set approved on 2026-12-10 at 7:40 am CT ("yes"): 5 fixes; both recurring causes
  accepted as stated limits (L7 and L2) instead of returned to design; then fix check round 3; then pass 2, only if
  round 3 finds nothing. The count of looks on both causes starts again from this decision.
- **Author grounding** of the folds: `confirmLocalReviewTarget`, the delivery refresh's answer to a moved base,
  `bin/arc.js` with no `dist`, and the failed and unavailable branch of `attestLocalReviewFromWorkingState`.

##### Fix check, round 3 since pass 1 (2026-12-10)

- **Artifact:** from the version round 2 reviewed (`559881af…`) to `spec-review-evaluator-isolation.md`, sha256
  `34f9aaef72fb23b7c25f57aad4882db8fb575c26ab95c8108e7b62aa9cec701a`; the draft unchanged; notes at launch
  `aee78cfe…`.
- **Look:** one fresh reviewer, headless Codex on the registry's fix-check route, on a push-disabled disposable clone
  detached at a51edea99e, given what round 2's was, with round 2's findings and approved actions. Runner: independent;
  no session files loaded. 345 s. Look files: prompt
  `5bfba188c8c5e536d68b174172e2e2a0459c4b8b4a4497de7ff2f3231da3e034.md`; report
  `8f5d0cfede4e7d05a82baf6835bdc91fdfc317ea5c2ee3525ed7c75e2a96afe7.md`.
- **Result:** 2 findings, 1 major and 1 minor as verified (the reviewer graded both major). L7, L2, L6 and the cuts to
  D4 and criterion 9 held.

Findings, as presented (the report's order: F2, F1), with their approved actions:

- **F1** (major; `fix`, local correction). D1 gave each name one origin, so a report both assigned and caller-directed
  could lose the caller-directed one. A name carries every origin by which it reached the evaluator; D7 and criterion 5
  follow.
- **F2** (minor; `fix`, local correction). D11's `session-recover.md` line excused a refused command, not one that
  failed. It now says recovery does not apply in a root, whether the command was refused or failed.

- **Dispositions:** the complete set approved on 2026-12-10 at 7:55 am CT ("yes"): 2 fixes, with round 4 declined on
  working-memory `d7a97cf9` (neither fix changes a step of the plan) and pass 2 approved once the fixes were in and
  checked.
- **Author grounding** of the folds: `session-recover.md`'s paragraph on an agent given a delegated task and its stop
  section; every passage of the spec that names an origin.

#### Pass 2 of 2 (2026-12-10; limit reached, not converged)

- **Artifact:** `spec-review-evaluator-isolation.md`, sha256
  `6fa9715b567a35a7923397754e968dcddfa9caf0a45460dea349fcdca48c1024`; the draft unchanged; notes at launch
  `2accb74c…`.
- **Look:** one fresh whole-target reviewer, headless Codex on the registry's review route, on a push-disabled
  disposable clone detached at 3dfb9b3491. Given what pass 1's was, with every earlier look's findings and approved
  actions as context. Rubric as in pass 1. Runner: independent; no session files loaded. 1,022 s. Look files: prompt
  `1aaa8689ac8284352864737cdf4c095b2bbbb34d2119ca89a3bcc0ffe07deeb8.md`; report
  `d990fa40794e774531c43628fffbee1916bff0a064bfa68227afd28d4f119fc6.md`.
- **Result:** 12 findings, 4 major and 8 minor as verified (the reviewer graded eight major and four minor).
- **Signal:** sustained non-convergence. D11 leaving out rules stated elsewhere drew major findings in three looks (pass
  1, its fix check round 1, here F2). F2 fixes it at the cause, and a return to design was not recommended.
- **Withstood:** a report both assigned and caller-directed; both result digests covering the receipt; a stop kept on
  the pending attempt.

Findings, numbered as presented (the report's order: F1, F5, F2, F6, F3, F4, F7, F8, F9, F10, F11, F12), with their
approved actions:

- **F1** (major; `fix`, local correction). A worktree of the same repository made inside a root escaped the refusal.
  Recognition compares the common directory with the root's path, still in one Git call.
- **F2** (major; `fix`, local correction). D11 left out what the caller does when a contributor returns. D11 now points
  to every rule D4 gives the caller, and criterion 16 checks them.
- **F3** (major; `fix`, new design). A recorded finding's report can sit in the root attest removes. A returned report
  leaves the root and is kept while its findings are unanswered (D4, D11).
- **F4** (major; `fix`, new design). A replacement could read the report it replaces. F3's rule removes it first; a
  replacement that still read it is rerun.
- **F5** (minor; `reject`, accept). The clear command runs the reviewed head's script; the evaluator reads that change
  anyway.
- **F6** (minor; `fix`, local correction). Rollout orders the base merge before the cancel and the new prepare.
- **F7** (minor; `reject`, accept). An evaluator can answer wrongly while remembering. The trust boundary says the
  disclosure is its own account; a longer L9 would describe the loss and not prevent it.
- **F8** (minor; `fix`, local correction). The third statement names every place the evaluator worked.
- **F9** (minor; `reject`, accept). The introduction describes one storage layout; nothing is built from it.
- **F10** (minor; `reject`, leave to the build). Off-branch, another clone can show the line again; a test covers it.
- **F11** (minor; `reject`, leave to the build). Argument errors print before the refusal, and the command never runs.
- **F12** (minor; `reject`, accept). L2 understates when a left-out report shows in the line.

- **Dispositions:** the complete set approved on 2026-12-10 at 8:41 am CT ("yes, agreed"): 6 fixes and 6 rejects under
  the findings rule in force from 8:39 am CT, then one fix check, then the review ends with no third pass.
- **Other approved changes:** L6's route is the base merge alone, since `frontline-lane-removal`'s boundary handles a
  raised format number and this design raises none; the purpose as first chartered stands beside the current one.
- **Proportionality** of the new-design folds: one method rule and no mechanism, traced to the August failure and to the
  charter's report storage.
- **Author grounding** of the folds: `releaseWithinLock`, `ensureCheckout`, `verifyCheckout`, the finding schema,
  `review-triage.md` on the `Fails:` line, and a five-case probe of the recognition rule. A grounding correction: the
  new D11 line avoids "until", which criterion 16 bars from the shipped text.

##### Fix check, round 1 since pass 2 (2026-12-10)

- **Artifact:** from the version pass 2 reviewed (`6fa9715b…`) to `spec-review-evaluator-isolation.md`, sha256
  `ea39197b75659a900a6d0880a385c870862ce64232110b99970bd65c9d46e7a1`; the draft unchanged; notes at launch `b42eea9f…`.
- **Look:** one fresh reviewer, headless Codex on the registry's fix-check route, on a push-disabled disposable clone
  detached at 3dfb9b3491, given both versions, the draft, and pass 2's findings with their approved actions and the
  other approved changes. Runner: independent; no session files loaded. 385 s. Look files: prompt
  `9350a30703d75080d4d10bc051673111aae8909d72c4b1dfc49eb498d8be0218.md`; report
  `4a005f533b3423a63498d46509b77c4a7a1ecb3ec4d3f2289f321c2e6e065056.md`.
- **Result:** 5 findings, 2 major and 3 minor as verified (the reviewer graded four major and one minor).
- **Signal:** sustained non-convergence. How ARC recognises a root drew a major finding in three looks (pass 1 F1, pass
  2 F1, here F1). F1 settles the rule, everything inside a root is refused, instead of repairing another case.
- **Withstood:** D11 and criterion 16 carrying D4's rules; the rollout's order; several work locations in the third
  statement.

Findings, as presented (the report's order), with their approved actions:

- **F1** (major; `fix`, local correction). A separate repository inside a root was allowed, and ARC looks for its
  project past a Git boundary, so a command there could read the author's working memory. Everything inside a root is
  refused, from one Git call made at the root itself (D9, criteria 1 and 2, Testing).
- **F2** (major; `fix`, new design). A repository or worktree left inside a root makes its release fail after attest has
  recorded. An existing defect, added to this build: the release cleans with `-ffdx` (D9, L4, criterion 13).
- **F3** (minor; the reviewer's major; `fix`, new design). Moving a report out of the root could strand a finding's
  reference. A finding refers to its report by the run's `reviewRunId`, and the caller keeps the report where that id
  finds it (D3, D4, D11, criterion 4).
- **F4** (minor; the reviewer's major; `fix`, local correction). The stop-and-redo entry for a replacement that read its
  predecessor misstated its cost and frequency. It is cut to the rule.
- **F5** (minor; `fix`, local correction). Attest can defer a release, so it "can remove" what is in the root.

- **Dispositions:** the complete set approved on 2026-12-10 at 10:37 am CT ("yes, agreed"): 5 fixes, F2's addition to
  the build included, and the spec review ends there.
- **Stop reason: Owner-accepted,** an accepted-risk terminus and not a converged result. Pass 2 was the last the cap
  allows, and no third pass and no further round runs. Named at the ask: no independent reviewer checks these last five
  fixes; the author's final consistency read covers them, and the task list's review reads the spec against source.
- **Proportionality** of the new-design folds: one flag on an existing command and one naming rule over an existing
  free-text field; no new mechanism and no stored shape.
- **Author grounding** of the folds: `resolveArcRoot`, `releaseWithinLock` and its callers, `ReviewFindingContentSchema`
  and `ReviewIdentifierSchema` at d7ba1f2d66, and probes of six paths against the recognition rule and of both clean
  flags. Two corrections: the kept report is found by its run id whatever the file is named, since
  `adversarial-review.md` names a kept report by its content hash and a run id may hold characters a file name cannot;
  and the decision record gives the folds' tactical choices an ADR disposition of `none`.
- **Settled spec** after these fixes and the final consistency read: sha256
  `7530d356addfec90dad35f25844971c7fcdb61905596cd919ef917af96ec45ca`.

### Task-list review

#### Pass 1 of 2 (2026-12-10)

- **Artifact:** `tasks-review-evaluator-isolation.md`, sha256
  `467f7cd63ee47b009dc6a5cae2779406f9ba99eb185f05f3594c219803f62b49`, with the settled spec (`7530d356…`) and §
  Disclosure shape; notes at launch `b63995ad…`.
- **Look:** one fresh whole-target reviewer, headless Codex on the registry's review route, on a push-disabled
  disposable clone detached at 6effef5dda. Rubric: `task-audit` at full depth, `source-grounding` at artifact scope.
  Runner: independent; no session files loaded, and its harness loaded the host's global instruction file (its verdict
  addresses the Owner by name). 904 s. Look files: prompt
  `40cbacd7871f51eeb861aeed9351a4064cc1e22d62c477d657d06afbf18f4ef2.md`; report
  `0938e2e037657b8ca5a2009baaa17c0fb39fc73300cad8d848558e6b9abd491c.md`.
- **Result:** 15 findings, 3 major and 12 minor as verified (the reviewer graded twelve major and three minor). Every
  finding originates in the original task list.
- **Shared cause:** F2, F3 and F11 are one cause, end-to-end evidence with no task that produces it, fixed by giving the
  scenarios tasks of their own.
- **Withstood:** the excluded kinds and an unanswered statement's precedence; D8's route to the existing additional
  pass; the phases' modes and the verification pointer.

Findings, numbered as presented (the report's order: F4, F5, F6, F1, F7, F8, F9, F10, F11, F2, F3, F12, F13, F14, F15),
with their approved actions; every fix is a local correction:

- **F1** (major; `fix`). A chunk report with no findings had no stated place for its run id. Task 4.2 and § Disclosure
  shape put it in the report's disclosure part.
- **F2** (major; `fix`). Criterion 8's refusals had no end-to-end test. Task 1.5 gains them.
- **F3** (major; `fix`). The segment verifiers requested a check that does not run the evidence for their exit criteria.
  Tasks 1.5 and 2.4 write the scenarios, 3.4 gains the closing attest, and the verifiers run those files.
- **F4** (minor; the reviewer's major; `fix`). Task 3.3 said a leftover worktree's registration stops no command; a
  branch checked out there stays in use until a prune. The sentence is corrected and the behavior accepted.
- **F5** (minor; the reviewer's major; `reject`, accept). Two names that differ only in Unicode form compare as equal,
  as in every record ARC compares.
- **F6** (minor; the reviewer's major; `reject`, leave to the build). How an incomplete retry is told from a retry with
  no disclosure; Task 1.4 already requires it to reach the comparison and differ.
- **F7** (minor; the reviewer's major; `reject`, accept). Reduce's retry result gets no line; no shipped command records
  the receipt that leads to it.
- **F8** (minor; the reviewer's major; `fix`). Existing chunked tests need a contributor once Task 2.1 lands.
- **F9** (minor; the reviewer's major; `reject`, accept). Prepare's text names the refusal two phases before it exists;
  the phases merge together.
- **F10** (minor; the reviewer's major; `fix`). Task 1.4's subtasks are ordered so that each can land alone.
- **F11** (minor; the reviewer's major; `fix`). The delivery member's case attests through the built CLI and is
  registered as end-to-end.
- **F12** (minor; the reviewer's major; `fix`). Phase 4's copy rule is limited to methods and workflows; the ADR has no
  package copy.
- **F13** (minor; `fix`). Task 1.3's goal is narrowed to what D3 delivers.
- **F14** (minor; `fix`). Task 4.3's coordination note is removed; the spec's rollout section holds it.
- **F15** (minor; `fix`). Task 4.2 names the one file it edits that holds the pinned phrase.

- **Dispositions:** the complete set approved on 2026-12-10 at 12:50 pm CT ("yes, agreed"): 11 fixes and 4 rejects, then
  one fix check. No second pass was approved; stopping after the fix check was recommended unless it finds something
  major.
- **Author grounding** of the folds: `normalizeLocalReviewResult`, `selectRequestChecks`, the two functions named
  `runArcWithStdin`, `E2E_CASES`, `init-recipe.json` and a probe of a branch held by a removed worktree, at 6effef5dda.
  No correction beyond the approved actions.

##### Task-list fix check, round 1 since pass 1 (2026-12-10)

- **Artifact:** from the version pass 1 reviewed (`467f7cd6…`) to `tasks-review-evaluator-isolation.md`, sha256
  `4a35baa9de568e6593b1f7fc9688c59f428465b825afa6d329f4c51cd3d01fd6`, and § Disclosure shape in both versions; the spec
  unchanged; notes at launch `5947bfb8…`.
- **Look:** one fresh reviewer, headless Codex on the registry's fix-check route, on a push-disabled disposable clone
  detached at 6effef5dda, given both versions, the spec, and pass 1's findings with their approved actions. Runner:
  independent; no session files loaded. 449 s. Look files: prompt
  `e868db6584ae2752725df840fe08e7225cda53f84f24d0a3b0a0f4f56b30cac5.md`; report
  `feaeed3fcd06d28005b15e76c2e54500bf90c04555778bd532ddd698a4d0cb8f.md`.
- **Result:** 5 findings, 1 major and 4 minor as verified (the reviewer graded all five major). Each originates in a fix
  of pass 1: here F1 in its F1, F2 in its F10, F3 in its F2, F4 in its F3, F5 in its F4.
- **Shared cause:** F3 and F4 are siblings of pass 1's F2 and F3: the scenarios said what happens and not all that each
  test proves. Task 1.5 now takes its assertions from the spec's criteria.
- **Withstood:** the contributor fixtures landing with the check that needs them; the delivery member's two mechanisms;
  Tasks 2.4 and 3.4 ahead of their verifiers; Phase 4's package boundary.

Findings, numbered as presented (the report's order: F2, F3, F4, F5, F1), with their approved actions; every fix is a
local correction:

- **F1** (major; `fix`). A seam is handed only the summary section, which lacked the run id. The evaluator writes the id
  in both parts (Task 4.2, § Disclosure shape).
- **F2** (minor; the reviewer's major; `fix`). The stop offered an acceptance one subtask before the request took one.
  The two are one subtask, 1.4.c.
- **F3** (minor; the reviewer's major; `fix`). The case of an acceptance sent against another review could pass on
  another mismatch. Only the operation now differs, and the case names the stop and its digest.
- **F4** (minor; the reviewer's major; `fix`). The end-to-end stops did not assert that nothing is written. Task 1.5
  does.
- **F5** (minor; the reviewer's major; `fix`). Task 3.3's sentence on the leftover registration left out the prune a
  repeated release makes. The sentence is removed; the leftover stays accepted.

- **Dispositions:** the complete set approved on 2026-12-10 at 1:05 pm CT ("yes, agreed"): 5 fixes, with the two spec
  changes below.
- **Stop reason: Owner-accepted,** an accepted-risk terminus and not a converged result. No second pass and no further
  round runs. Named at the ask: only the author's final read covers these five fixes and the L6 text.
- **Author grounding** of the folds: `LocalAttestRequestSchema`, `createLocalReviewAdmission`,
  `nextLocalRetryGeneration` and `releaseWithinLock` at 6effef5dda.

### Inbound entry settled at the task-list stage

- **`5700445b`** (correct L6; from `frontline-lane-removal`'s design review): `fold`, approved with the set above. L6's
  frequency and route are corrected, and Rollout gains the step for an abandoned branch. Landing the receipt's reader
  first was the alternative: a separate pull request with its own review and merge, which helps a checkout only once it
  has merged that `main`. It was declined for a rare stop that one command ends. The case is narrower than the entry
  says, since attest records and releases under the lock the other checkout's sweep takes.
- **The version boundary** that the spec review's pass 2 named under its other approved changes was dropped on
  2026-12-10 at 8:13 am CT. The stored-records rule in `cohort-state-storage.md`'s register replaced it, and the
  corrected L6 does not rest on it.
- **Spec after this change:** sha256 `d98f6ddeb6c9377a1bb06eefb1583a773793b873966e4afa2f404b5e7814f7df`. The author's
  `spec-review` of the changed passages covered both reader checks, coherence and grounding; it added the choice to the
  decision record's `none` dispositions.

## Verification

**Independent pass 1 of 2** over the change at `fd3fd9b710`, recorded with `arc review adversarial record` under
`verification`, with two fix-check rounds; stop `converged`. No finding was critical or major after source verification.
Dispositions were approved on 2026-12-14 at 9:18 am, 10:20 am and 10:46 am CT:

- **Pass 1** (headless Codex `gpt-6.2-sol` at `xhigh` in the checkout, writes refused; given the spec, the task list
  with its criteria unmarked, the diff, a neutral key-file list and the two briefs; 435 s). Seven findings, two graded
  major by the reviewer. Fixed: a lookalike ancestor hiding a genuine review root (`8161728e05`), one continuation for
  four chunked gaps (`83cf38b8e1`), chunked cases tested only below the integration tier (`bf76d2c3ce`), and two method
  sentences, a seam's child summaries and the report's optional fields (`434250b403`). Accepted: reduce's retry state
  carries no line, since no ARC path writes a failed or unavailable local receipt. Rejected as not supported: the
  registry test, since the registry registers the receipt schema object itself.
- **Fix-check round 1** (disposable clone at `434250b403`, 302 s; five minor). Fixed: overlapping root shapes
  (`a423d07689`), the chunked continuations (`fce3fadaa5`) and `code-review.md`'s route for a chunked accounting stop
  (`950f151461`). Accepted: a checkout path with two root shapes starts one confirming Git process per shape.
- **Fix-check round 2** (disposable clone at `950f151461`, 185 s; two minor, the continuation text's third consecutive
  look). The continuations were cut back to the spec's form for this stop (`eac803011c`), with no further look.
- **Look files,** in the unit's scratch folder under `adversarial-review/`: pass 1 prompt
  `02be66d46c2d90e988b21dec3a4587f9ee9b8d14e5225a9f1778d1d8fbebd16a.md`, report
  `19c6f2389ec44c9129404552426fb6e089f34b82f6d82a9f08ad19f2c05a768e.md`; round 1 prompt
  `4d963af1e8e5a43bdcd271fba5fdd7e6958dee1369035a8ed2ad8940c88f6cbe.md`, report
  `8d873f2c53ee911a53eb12e7443061f8b88729587180641a15c8c37dc9d6b314.md`; round 2 prompt
  `549c8ceaebeb3b76cd9402bb0749a208c17df1c9dd17a2db7cb7b098fc7f833c.md`, report
  `a69bf51a1a79fefa558a769cef78a620e796301d1a1a572b3ea5817a228bb2f7.md`.

**Criteria report** at design-unit scope, over the flat Success Criteria (no Delivery Plan). Span: the diff
`002ddff2d9..eac803011c` and the complete design-unit tree at `eac803011c`, with no boundary-order deviation. Sizing at
that head: `below-threshold`, 3,664 lines in 81 files, target
`sha256:53db4f85520b11410732bcde68081f350af92256c4556dda1baccf1e72d96702`. Each entry gives its locus, digest and state:

1. `Success Criteria > 1`, `sha256:6fe2c9af8a7c11cf10a9b2b8bb4a0f89b65b445b567b185390c6867431427853`, `[x]`.
   `cli-review-root.test.ts` runs ten commands at four places, the root, a subdirectory, a worktree and a separate
   repository inside it: each exits 1 with the refusal and its continuation on stderr, nothing on stdout, and only the
   one confirming Git call, so no store read; help and version answer with no probe. `local-review-root.test.ts` (unit)
   recognises a genuine root beneath a lookalike ancestor, inside a lookalike directory an evaluator made, and where its
   path overlaps a lookalike place.
2. `Success Criteria > 2`, `sha256:9d501b92d5ef2f65434e8d25b90ac6ce61189b10c219db5ec5daa43e85e83091`, `[x]`.
   `cli-review-root.test.ts`: an ordinary checkout makes no confirming call, and a checkout under one lookalike path
   makes exactly one and runs. **Deviation:** a path with two or more root shapes starts one confirming Git process per
   shape, accepted at fix-check round 1 below; a path with one shape starts exactly one.
3. `Success Criteria > 3`, `sha256:0e430f48089d95c97494ed8d221b99900adc656d4df1102a75325c3274af9186`, `[x]`.
   `pre-compact-seed.test.ts` and `session-start-compact.test.ts` drive both harnesses' hooks with payloads in a root:
   each command they name is refused with the continuation and no author file is named, and the three Codex cases end as
   the spec's third criterion states. Both pass after `main`'s change to the Codex pre-compaction hook.
4. `Success Criteria > 4`, `sha256:fd4de31b18a7beb57f210e261accf86535a18592526bac2eda11258d8b49e683`, `[x]`.
   `local-prepare.test.ts`: the instructions name the review root, the disclosure, the reference from each finding to
   its run and the continuation after a compaction, and a complete successor's pointers carry locations only.
5. `Success Criteria > 5`, `sha256:6829818ecf4f6e1d35b8a0fbd34b1674058c554b756707779f974ace934830b2`, `[x]`.
   `evaluator-disclosure.test.ts` walks the label rules in order: the first rule that applies decides, the worst
   contributor governs, and any missing or "cannot say" answer gives no label.
6. `Success Criteria > 6`, `sha256:810569c5f4dac89c083251997b5a14cefde6c21a74d7b5abc04fcf08228b7906`, `[x]`.
   `review-evaluator-disclosure.e2e` records an independent result naming a found report and one naming a harness-loaded
   file, on both storage routes, with the disclosure and label in the receipt and the file named in the line.
7. `Success Criteria > 7`, `sha256:6bdc6e886fe63137d460b7679c94d4d3b81551bac830aba9d6f24f10a921567b`, `[x]`. The same
   end-to-end file and `local-attest-disclosure.test.ts` (integration): each of the three stops leaves the records and
   the root as prepare left them, with no receipt, no state change and no lane attempt beyond the pending one; only
   `separation-failure` offers an acceptance.
8. `Success Criteria > 8`, `sha256:21e5642fccfcec8863057fdbaf87c37d112a9bd72d9c6d38e0979c2919c28e77`, `[x]`.
   `review-evaluator-disclosure.e2e`: the acceptance records the result it was given for, on its prepared review, and
   its findings reach the findings ask from the receipt; another review, another acceptor and a target moved by a commit
   or by base are each turned away.
9. `Success Criteria > 9`, `sha256:416c52a6bf2dec64b0b1fd83b9adce8eecc25608d52c7bb44d50180e34a88f8e`, `[x]`.
   `local-attest-disclosure.test.ts` (integration) runs a review prepared as chunked on both storage routes: a missing
   writer, an aggregate that names none and a repeated run each stop with the records unchanged; a contributor's
   separation failure shows every contributor; a seam given its children's summaries and a found sibling are recorded.
   The unit cases assert each gap's continuations: D5's two for this stop, attest again once the disclosure is corrected
   or rerun where it cannot be, with D4's rule that a rerun takes every report that read the rerun one.
10. `Success Criteria > 10`, `sha256:169d942c0723f3447251d7a379fce32c2396da7c1c846e6340481ff8ceb2e75b`, `[x]`.
    `local-attest-disclosure.test.ts` (integration), whole-target and chunked: a complete successor given earlier
    findings as reported and a list of fix locations counts, and its line shows both.
11. `Success Criteria > 11`, `sha256:7ecb020efa63bb49744e2b05db7c90d456c3fbfd46ae1694a886e4464674068a`, `[x]`.
    `review-evaluator-disclosure.e2e`: after a stop, the same kind of evaluator attests under a new `reviewRunId`, and
    another kind is refused until the review is cancelled and prepared again.
12. `Success Criteria > 12`, `sha256:59ce3206765ac72381f2ec67e630dc08dc335b8972f947792a6ca5891782d6b9`, `[x]`.
    `delivery-position-suite.ts` stops a delivery member's review whose brief carried a preferred fix at attest, as a
    work unit's stops.
13. `Success Criteria > 13`, `sha256:d03e446b10bc345c08f23fd9e32b277dc3677a9d4ca898c1f8f7ce6fa59d5523`, `[x]`.
    `local-attest-disclosure.test.ts` (integration) and `source-sweep.test.ts`: a repeated attest replays its receipt, a
    different disclosure is a conflicting replay, an evaluator that never returned is attested as unavailable, and a
    root holding a leftover worktree or repository is removed. Releasing a root that holds a worktree is not shown on
    hosted Windows, where Git refuses the deep path (held Errand `8840001d`), as approved at Task 3.5 (§ Build context,
    Platform evidence for Task 3.5).
14. `Success Criteria > 14`, `sha256:fbcf02a819ab1b56e1109a178deca82a98a8f074012893aedcd78669ac8e8bb2`, `[x]`.
    `local-resume-command.test.ts` and `reduce-command.test.ts` return the line, and "disclosure not recorded" for a
    receipt without one, and a frontline reduction returns none; no lane-read or pre-publication test changed, and both
    pass.
15. `Success Criteria > 15`, `sha256:4d3ab4ba176097cee4dc1d55118d18c593bfa49239c836820202cc3e0532a243`, `[x]`.
    `result.test.ts` keeps both digests of a receipt recorded without a disclosure and covers the disclosure, its label
    and its acceptance with both; the only stored-schema change is that member.
16. `Success Criteria > 16`, `sha256:72cbf4ffc52e04895afdcf2e89cf48e0f85f9316c26f51aa3883d53cd53436bd`, `[x]`. Both
    copies of `code-review.md`, `code-review-standard.md`, `review-chunking.md`, `adversarial-review.md`,
    `review-triage.md` and `session-recover.md` hold each point D11 lists and each rule D4 gives the caller, byte for
    byte; the package-project sync check passes; none names a work unit, a planned change or "until".
17. `Success Criteria > 17`, `sha256:c508cd6abbb79586f3f67a39f6d39b182478bd450f482ed5e7a7a21c54e7e024`, `[x]`. ADR-045,
    `Accepted (2026-12-14)`, records D12's decision and everything it covers, citing ADR-036 and ADR-029.
18. `Success Criteria > 18`, `sha256:5593b9f1ac7e795d091c38cf2074ed0f1542f562232da3a19ee68e48905a962c`, `[x]`. The
    forced merge gate at `eac803011c` passed 23 checks, leaving 5 to CI. CI run `49342583763` at that head, dispatched
    with no diagnostic inputs, passed.
19. `Success Criteria > 19`, `sha256:6e3400fca90dcb0c0f525a97a0a95374806d40ee0e68fea7e2323786a1b6f82f`, `[x]`. The
    criteria above hold and every gate passed. The next merge of `main` conflicts on the install manifest's
    `pristine_hash` for `review-triage` and `adversarial-review` (from #1521); recomputing both from the merged package
    copies settles it at integration.

Summary: 19 met, two through a named deviation (2 and 13); none superseded, no gap.

**Delivery integrity.** `review-evaluator-disclosure.e2e` fails when a local review records without its disclosure,
records a stop, or takes an acceptance the Owner did not give, and `cli-review-root.test.ts` fails when a command runs
inside a review root. Both are proven by tests on both storage routes, not yet live: a real local review first exercises
them after this lands. Each deferred part of the original intent has an owning design unit: `review-root-placement` and
`review-evaluator-launch` (planned), `chunk-scope-binding`, `review-orchestration-right-sizing` and
`delivery-rebuild-continuity` (in planning), and `review-request-contracts` and `review-activity-contracts` (planned).

---
