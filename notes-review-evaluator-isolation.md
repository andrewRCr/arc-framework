# Notes: review-evaluator-isolation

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

---
