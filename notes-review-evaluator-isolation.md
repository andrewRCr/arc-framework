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

---
