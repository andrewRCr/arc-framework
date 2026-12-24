# Notes: review-orchestration-right-sizing

## Planning review

### Design review

#### Pass 1 of 2 (2026-12-08), ended as re-entered

- **Artifact:** `draft-review-orchestration-right-sizing.md`, sha256
  `783ce7df8158bc46e1251da5a39a10d7ca8230d74cf3d30f2b7577a90fad936f`, kept as `draft-reviewed-pass-1.md`.
- **Look:** one fresh whole-target reviewer, Codex gpt-6.2-astra (xhigh), headless on a push-disabled disposable clone
  detached at `a6cb1bece0`; 620 s. Given the draft, the cohort record, five ADRs, both rule files, three strategies, a
  neutral key-file list and the two briefs. It loaded no session files and could not read the store.
- **Rubric:** `assess-draft-readiness`, `assess-design-proportionality`, `design-audit` and `source-grounding` at
  artifact scope. Fold verification on.
- **Look files,** in the work unit's run folder under `look-files/`, each named by its content hash: the prompt
  `1eb0ba0dc7e37461256cd84c2a556db50815722ef8fddee0e6bee9fc37e7dfef.md` and the report
  `0c93b42ea3a6282ec2e2d8d0c4aabd241b912a317a169b0261fdcdffe05188f4.md`.
- **Stored record:** `review/adversarial-pass`, activity `draft-readiness`, number 1, version
  `sha256:e58642b0975f6e3ee1cf13346c1b2ba15384f076b460bf1235a7215b0c7a5d81`. Written at the approval and before any
  fix, so it names the draft version that was reviewed.
- **Result:** 23 findings, verified at source at the reviewer's grades: 6 critical, 14 major, 3 minor; none
  unsupported. F1, F2 and F5 were reproduced in a scratch repository with the contribution proof's own Git arguments.
- **Dispositions:** all 23 approved as fixes (the Owner, 1:18 pm CT, "ok - agreed on both"): eight local corrections
  applied in place, fifteen new-design fixes made through shaping.
- **Stop reason:** re-entered. The return to shaping was offered with a recommendation to accept, against folding all
  23 inside the loop, and the Owner accepted it in the same answer. No fix check was offered and no next-pass decision
  was given. A fresh loop follows readiness, with a fresh cap; its first pass takes these findings as context and not
  their folds.

Findings, with each verified grade, fix tag and account. Every finding originates in the original artifact.

- **F1** (critical, new design). The carry proof can accept the loss of a reviewed change. Confirmed at source and by
  probe. `comparisonBase` in `git-review-contribution-applicability.ts` takes merge-base(priorHead, currentBase) when
  the head changed. In a scratch repository where base fast-forwarded to the first reviewed commit and then reverted
  it, the proof's own Git arguments accept the final head from that recomputed base, and report the lost path from the
  reviewed base. The rule must measure from the base and head as read.
- **F2** (critical, new design). An unrelated commit can hide reviewed work lost through a clean merge. Confirmed by
  probe. With base adopting and then reverting the reviewed edit and one unrelated branch commit after, the end-to-end
  comparison reports two differing paths, the branch's own commits touch one, and both merges' remerge diffs are empty,
  so a reader given commits and merge departures never sees the loss, and the empty-range fallback does not fire. The
  read's subject must be the full difference from the expected tree.
- **F3** (critical, new design). Exact-head verification loses its witness when the criteria read is off. Confirmed in
  the draft's own text and the cohort record. Ground rules let a project set the criteria read to `none`, and the
  posture skips it where no subagent can run, while The head-bound model names that read's pass record as what says
  which head was verified. No exact-head witness exists on that path.
- **F4** (critical, new design). A stored criteria pass can name a head or design the evaluator never read. Confirmed
  at source. `recordApprovedAdversarialPass` reads the checkout HEAD and the stored artifact versions when it records,
  with no expected head in the request, and advance approval lets fixes start before the ask. `readArtifactVersions`
  requires one `work-item/spec` for a criteria pass, which a layered design lacks.
- **F5** (critical, new design). An approved fix followed by a disjoint base merge both preserves and expires the same
  stop. Confirmed by probe. Measured from the acceptance head, an approved fix followed by a disjoint base merge
  differs by the fix's file; measured from the fix's head nothing differs. The two rules in The Owner-accepted stop
  give opposite results for that movement.
- **F6** (critical, new design). A direct push to base has no later exact-head integration interlock. Confirmed in
  `run-errand` § Ship — partial protection, `settlePartialErrandAtRuntime` and ADR-042 item 6: the push to base is the
  landing, with no pull request and no later merge step, so a check or approval after publication protects nothing
  there. The draft says the sequence holds unchanged.
- **F7** (major, new design). A disabled fix read also removes the proposed verification of affected criteria.
  Confirmed in the draft: the fix's read is the only step that names the criteria a fix touches, and an accepted stop
  given with the fix declines that read. The inbound table also calls the verification stop the same stop that Design
  treats as separate.
- **F8** (major, new design). Hosted-only routing cannot deliver the promised private code pass. Confirmed at source:
  `sourceDiagnostic` returns `source-awaits-change-request` for a source that requires a pull request when none exists.
  A project with only hosted sources has no read before publication, and a partial Errand never opens a pull request.
  The code-review off value is also unaddressed in the sequence.
- **F9** (major, local correction). The formal author check and advance approval still conflict with the commit
  invariant. Confirmed in three shipped passages: the mutation guard lists the author check among formal passes, the
  Review-Increment Invariant makes complete-set approval the commit gate for a finding-driven fix, and `review-triage`
  forbids applying an individual fix early. The draft named one sentence as changing and did not say what the advance
  word releases.
- **F10** (major, new design). The combined findings ask has no rule for a material criteria finding beside clean code
  review. Confirmed: `verification-review` § Independent companion gives criteria evidence no lane progress, and the
  draft's bar counts critical and major findings in a combined ask without naming their source.
- **F11** (major, new design). Matching headSha does not qualify this project's hosted verification. Confirmed in
  `DEV-RULES.PROJECT` § Hosted CI before verification attests: only a run at the pushed verified head with no
  diagnostic input set attests, recorded by run ID. The draft names any hosted run at the head and places the push
  after the publication ask.
- **F12** (major, new design). Merge-before-archive leaves the default lifecycle checkpoint permanently incomplete.
  Confirmed at source: `readLifecycleSummary` requires Shipped and completed before merge under `archive.cadence:
  with-integration`, the schema's default, and Integrating and active under `manual`. The throughline's step 6 puts the
  archive after the merge.
- **F13** (major, local correction). Path treatment depends on the owning work unit and projection. Confirmed at
  source: `classifyPathTreatment` returns `evidence-neutral` for the spec export only when its context names the owning
  work unit, and consults the supplied projection paths. The draft said twice that it reads the path alone.
- **F14** (major, new design). A failed proof is treated as an inspectable change. Confirmed at source: the proof's
  result schema includes `contribution-endpoints-unverified`, `git-failure` and `merge-tree-write-tree-unsupported`,
  and the producer also returns missing and ambiguous merge bases and moved endpoints. The rule sends any refusal to a
  range read.
- **F15** (major, local correction). The proposed ADR-029 amendment changes a decision it labels unchanged. Confirmed
  in ADR-029's Decision text and the ADR strategy's tier table: item 2 gives the agent the bounded applicability and
  review-strength judgment, and the rule gives the carry and the range to the CLI at a moved head. The disposition
  called the item unchanged. Fixed as a disposition: the new ADR displaces item 2 at a moved head, with a note on
  ADR-029.
- **F16** (major, new design). Review teardown assumes the pre-flip storage owner for portable evidence. Confirmed at
  source: `bindReviewFamilyPorts` binds outcome, evidence and decision ports to the work item on the stored backend,
  `copyArchiveEntries` copies the item's entries to the archive, and the adversarial-pass check refuses removal. Only
  repository-common in-flight state would go at teardown.
- **F17** (major, new design). One immutable pass written at first approval cannot contain later fix-check rounds.
  Confirmed at source: `registry.ts` registers `review/adversarial-pass` as create-only, the method attaches later
  rounds to the same pass, and the draft offers two timings without choosing one.
- **F18** (major, new design). Three review-policy choices explicitly remain open inside the declared build. Confirmed
  in the draft: `7d37c13d` and `160d770a` are marked open inside Design, and `982cfcf5` lists three exclusive outcomes
  while the inbound table calls it decided.
- **F19** (major, local correction). Later hosted findings can invalidate completion content after its final authoring
  point. Confirmed: the draft admits later hosted findings and their fixes while saying nothing is authored after
  review; `code-review` § Hosted settlement already requires the description update after a pushed fix.
- **F20** (major, local correction). The detached-Errand example omits the guard on the current response path.
  Confirmed at source: `requireResponseErrand` throws before a response is proposed or persisted when no active claim
  matches, so a detached head no longer writes an approved record with a null binding. What remains true is that no
  verb repairs a record written earlier.
- **F21** (minor, local correction). The two applicability selections share a public command still required by stacks.
  Confirmed at source: `arc candidate applicability resolve` dispatches both selections and a delivery member's through
  one handler in `handlers/candidate.ts`.
- **F22** (minor, local correction). The new common-directory plumbing targets a reader that no longer constructs a
  publisher. Confirmed at source: `readReviewCheckoutErrandSelection` reads a checkout marker and the supplied store
  and builds no publisher.
- **F23** (minor, local correction). The initial attestation and a convergence attestation check different evidence.
  Confirmed at source: the reuse refusal in `runAttest` sits on the pending-convergence path over a supplied fresh
  reference; the initial attestation does not perform it.

Local corrections applied to the draft on 2026-12-08:

- **F9:** The sequence up to publication and Looks, findings and the ask name the shipped passages that change and what
  the advance word releases (applying and committing; a push and hosted settlement wait for the ask).
- **F13:** After the head moves (two places) and The sequence up to publication say that path treatment needs the
  owning work unit and the projected paths.
- **F15:** ADR dispositions record the new ADR as displacing ADR-029's second item at a moved head, with the amendment
  noting it; applicability by head movement is no longer listed as decided in another unit.
- **F19:** nothing is authored after review on a clean landing only; a fix after publication that changes a shipped
  outcome or adds a deferral refreshes the release notes and the description and counts as a deviation.
- **F20:** entry `46bbfc5a` keeps only the missing repair verb.
- **F21:** the selections' removal is stated at the request and the vehicle; the shared command stays for a stack
  member. The Delivery Boundary says so too.
- **F22:** the site list is cut; the objective and its counting test stay.
- **F23:** the reuse refusal is credited to the convergence attestation only.

### Shaping after the re-entry

The draft holds each decision, by subject. Settled so far:

- **F1, F2, F14** (the Owner, 2026-12-08, 1:45 pm CT, "yes, agreed"): the rule for a moved head is restated under After
  the head moves. It is measured from the last read's recorded base and head, one comparison gives the difference a
  read takes, a loss through base is read and owes no new look, and a proof that could not run is a retry. The cohort
  record's Coordination paragraph says so, and the shipped `comparisonBase` defect is captured as a deferred Errand.
- **F5, F3, F4, F7** (the Owner, 2026-12-08, 2:06 pm CT, "yes - agreed"): an accepted stop is measured from the head
  its approved fixes were made at (The Owner-accepted stop); the CLI binds the head at the reads' launch and with the
  criteria marks, with no new record (The head-bound model); the marks carry with the comparison, are re-marked where a
  read names them, are all re-marked where no read runs, and stay unconfirmed under a stop given with fixes, which the
  ask says (After the head moves). Entry `2b684c4c` is folded under The Owner-accepted stop and left the inbound list.
  The Owner was told that the F19 correction adds a trigger to the "only on a deviation" decision.
- **F6, F8, F11, F12** (the Owner, 2026-12-08, 2:29 pm CT, "yes, agreed"): a partial Errand's landing takes no new stop
  (The head-bound model); a code pass that cannot run before publication has three stated cases, and an accepted stop
  may be given at zero passes at any obligation level (The sequence up to publication, The Owner-accepted stop); the
  pull request's run is the hosted witness, read at the merge (The head-bound model); the archive keeps its place under
  each cadence (Merge and after). Five throughline lines were reworded with these. Entry `86c2932a` is folded under The
  head-bound model and left the inbound list.
- **F10, F16, F17, F18** (the Owner, 2026-12-08, 2:34 pm CT, "yes - agreed as recommended"): each read counts its own
  findings, and a cancelled local review that never ran blocks nothing and keeps its approval for one same-terms
  replacement (Looks, findings and the ask); stored review records archive as today and only in-flight state goes at
  teardown (The head-bound model); one planning record per look (Pass records); hosted CI in place of the local
  new-head check and the owner-review record are non-goals. Added as open from this work: the record cutover, with
  entry `dc02b5e4`.
- **The record cutover and `dc02b5e4`** (the Owner, 2026-12-08, 2:45 pm CT, "yes - agreed"): stored review shapes only
  gain, so there is no cutover (The head-bound model); dropping the frontline shapes is a non-goal and left this unit
  as a personal capture for the pre-release reset. Item 4 of what must hold was corrected to name the push interlock,
  and two stale lines in the cohort record were corrected. A delegated source inventory of review record readers
  returned partial; its report and `local-review-default`'s three review reports are the basis, with the cleanup sweep
  read directly.
- **Readiness after shaping** (2026-12-08, 2:57 pm CT). The author's re-check softened two claims (which writes carry a
  code head; what the pull request's CI run covers) and left the cross-owner reader list attributed to
  `local-review-default`'s review. Entry `7facc33a` became a non-goal (the Owner, "yes"). The stage verbs' owner is
  settled outside this unit (`chunk-scope-binding`). The inbound table's last column was rewritten as pointers.
  Readiness: all four criteria clear by the author's assessment; proportionality re-read `proportionate`. The Owner
  approved a fresh review loop in the same answer.

#### Fresh loop, pass 1 of 2 (2026-12-08)

- Launched at 3:01 pm CT on the draft as saved at 2:57 pm CT (sha256
  `8f00b290fc4f1e3c33ad57e89c08b0f378622eef1c59f62b0cdb9e602f7a454a`), one whole-draft reviewer, the same four rubrics,
  the ended loop's findings as context and no account of their fixes. Prompt look file
  `8b83e97727a365c54ff8f33941ebede23c1f898424fda80e40ff517484738475.md`.
- For the draft's Coordination once the pass returns, since the draft is frozen while it is read:
  `review-evaluator-isolation` changes no lane reading (the Owner, 3:12 pm CT, in that unit's session, after its design
  review; an earlier set-aside standing was withdrawn). A local result arrives with one rendered disclosure line, which
  this unit's findings ask shows. `arc review local attest` refuses a run whose evaluator received the author's
  reasoning, as a typed stop the session takes to the Owner as accept or rerun; nothing is written or cancelled on that
  refusal, so the cancel mark is not involved. A void of a run that counted is the lane's existing additional-pass
  decision. So this unit's ask carries one new stop and one new line, and the two units share no seam in the policy
  driver.
- Returned at 3:19 pm CT: 5 critical, 20 major and 3 minor findings, verdict not formalization-ready. Report look file
  `3c0ff19be3c02c80dd67c74f8965345a02510de60b1113866c66a6d081201d25.md`. The reviewer could not read the store, so the
  inbound-empty claim, stored approvals and other units' drafts are ungraded.
- Verified by the author, 3:20 to 3:35 pm CT: all 28 supported. The four Git probes reproduce in scratch repositories
  (a fix read that moves the starting point past content base absorbed and later reverts; a fixed head whose base takes
  the branch's first commit and reverts it; a partial Errand's branch push landing a later unread commit; a partial
  Errand's merge base with its own local base branch being `HEAD`). Each source claim was checked at `5f84d50571`.
- Origins of the 25 critical and major findings: 15 sit in text written in the shaping that answered the first loop
  (the restated rule's chain step, the marks' witness, the hosted witness, the design parts bound at launch, the record
  rule, the hosted-only arm, one record per look, the cancel mark, the zero-pass stop, the archive's place); 10 sit in
  text the first loop also read (the unchanged-head exemption, the partial Errand's push and base, reopening, the fix
  read confirming criteria, the advance word and the manual commit stop, one ask per look, the design reaching a hosted
  reader, the throughline's shipped home, the hosted-request owner index). Reading: sustained non-convergence, since
  most originate in new design the last look drew and need new design again.
- Two statements the author made to the Owner at 2:45 pm CT are refuted by this pass: that no open unit re-runs a look
  under the record rule (findings 11 and 12), and that merging base is the remedy for an older checkout (finding 13,
  before this unit lands).
- At 3:23 pm CT `local-review-default` split: `frontline-lane-removal` (planned, in the cohort) starts with a version
  boundary for stored review state. The Owner approved repointing this unit's `Depends On` to it (3:15 pm CT, relayed
  by that session and the project manager); the move and the reopened record rule go to the Owner here.
- Dispositions (the Owner, 3:39 pm CT, "ok, go ahead"). The author first proposed a cut-back by cluster; the Owner
  declined it at 3:33 pm CT ("it seems the goal is more to satisfy the reviewer than to fulfill the design intent") and
  said at 3:37 pm CT that turning the draft into a spec is not right, with `create-spec` still ahead. Approved with
  scope unchanged: 7 fixes settled with the Owner in five decisions (F1 and F2, the moved-head cases; F5, which CI run
  counts; F9, reopening; F11 and F13, how stored records cross the landing; F15, the look that should not stop); 14
  local corrections (F3, F4, F6, F7, F10, F14, F20, F21, F22, F23, F24, F26, F27, F28); 7 deferrals to the spec, each
  with the reviewer's case (F8, F12, F16, F17, F18, F19, F25; the draft's Carried to the spec). Labels are canonical:
  critical, then major, then minor, each in the report's order. Stored record: `draft-readiness` number 2, pass 1 of 2
  in this loop, stop reason not yet set, version
  `sha256:cacbe4248701680c6b8f5b1944d2b9a98f1b7bf2688e8a64a45c839eaaf9690e`.
- Also approved at 3:39 pm CT: read-only grounding lookups and one adversarial probe of the moved-head rule, run
  alongside; no further whole-draft pass at this stage, a fix check of the fixes instead; and the `Depends On` move to
  `frontline-lane-removal`, made in the meta at 3:44 pm CT by direct edit, since `arc decompose` leaves a started
  unit's edge to its owner and no verb moves one.
- Written at 3:50 pm CT: local corrections for F3, F4, F6, F10, F14, F23, F26, F27 and F28, and the seven deferrals.
  Still to write: F7, F20, F21, F22 and F24, and a table of the cases each core decision designs, leaves as today, or
  leaves to the spec.
- Decided (the Owner, 3:49 pm CT, "ok, agreed"): the pull request's CI run counts as this repository's verification
  run, as it is (F5, with F7's correction); and "stored review shapes only gain" is withdrawn, this unit's record
  changes going behind `frontline-lane-removal`'s version boundary (F11, F13, F24). Written with the corrections for
  F20 and F21. Grounding lookups returned at 3:50 pm CT (four reports in the run folder) and confirmed: overlap is
  measured from the current merge base (`analyzeBaseOverlap`); a pull-request run tests GitHub's merge; a no-task
  reopen returns to `prepare-work-unit` and resets the boundary; a standard-lane stop is honored at zero passes; the
  store keeps a format version per kind.
- Route-out check (the project's rule of 3:47 pm CT, through the project manager): `160d770a` points at
  `autonomy-levels`' inbound `c2ed5f9f`; `dc02b5e4` is `frontline-lane-removal`'s; the Delivery Boundary's five entries
  are in `delivery-rebuild-continuity`'s inbound list; the three "reopen when" non-goals name `project-manager.ARC`'s
  integration timings as measurer (agreed 3:50 pm CT); and a full-protection Errand's push moving behind its review is
  named under The sequence up to publication at the project manager's request.
- Decided (the Owner, 3:56 pm CT, "yes, agreed"): a reopened singleton with no task resumes at the reads and
  publication is asked again, with `prepare-work-unit` kept for a private delivery plan (F9); before publication, a
  look whose findings were all fixed under the advance word, with the lane's bar met, does not stop and the publication
  ask lists the fixes (F15); and the sixth step's wording for the manual cadence (F22). Remaining: the moved-head
  decision (F1, F2), which waits on the probe, and the table of cases.
- Decided (the Owner, 4:14 pm CT, "yes, agreed"): the moved-head rule becomes the would-land comparison (F1, F2), after
  an adversarial probe ran 40 histories (42 decisions; the 1:45 pm restatement wrong on 15, the comparison on the 5
  where Git's own clean merge is wrong). Kept with the unit's review evidence: the probe's report, its script and its
  decision matrix. Entry `9021e687` is folded under After the head moves. The fix check is scoped by the difference
  from the reviewed draft and given the script. Held until the fix check has attacked the rule: the cohort record's
  line that names the 1:45 pm restatement as binding, and the notice to the project manager for the rebuild. Entry
  `5d49a058` arrived at 4:13 pm CT from the same unit and waits for the Owner's fold.
- Author grounding of the folds (4:17 to 4:22 pm CT), after the compaction's recovery. Checked at source:
  `analyzeBaseOverlap` and `comparisonBase` as the four lookups reported them; the folded entry's trace
  (`readRoutedObligation` awaits `composeNativePublishedStatusGrants`, discards the result and returns
  `readUnreservedObligation`, which reads two loci as settled). Corrections that carry out the 4:14 pm decision as
  approved: a read adds the would-land difference it accepted, since a complete pass's own diff omits what base
  absorbed (the author's extra history); the reconcile planner (`composeCheckpointMovementPlan`) is unchanged and the
  comparison is added where it proceeds, which is also why the limit's five cases reach a new head with its own checks;
  the accepted stop's first sentence follows the comparison instead of `movement: disjoint`. Also written:
  `review-evaluator-isolation`'s settled interface and the rule-file routing, in Coordination, and `5d49a058` under
  Open after that unit withdrew its readiness-binding change (4:17 pm CT). Proportionality of the new rule, read
  inline: the kept reviewed change answers finding 1, the tip endpoint answers finding 2 and the unread-file histories,
  the alternative of stating the limit lands unread content, and the merge-tree computation is the proof's own
  (`readMergeTreeComposition`); the new stored state and its conflict case are the cost, carried to the spec.
- Fix check, round 1, launched at 4:23 pm CT: one independent reviewer on a disposable clone at `5f84d50571`, given
  both versions of the draft (the reviewed one, sha256
  `8f00b290fc4f1e3c33ad57e89c08b0f378622eef1c59f62b0cdb9e602f7a454a`, and the current one, sha256
  `f95613ac8a6a129cf1a161965e182c97d6ab9f165b3384c3536c482c7168ff8a`), the pass's report, an account of the change with
  each finding's approved action, `frontline-lane-removal`'s draft, this unit's inbound list, and the moved-head
  probe's script and histories as evidence the draft cites (the Owner, 4:14 pm CT). Rubric: closure, behavioral
  grounding, propagation and completeness, new failure. Prompt look file
  `1ee962ee591284196c862217498e1f6b577aba49557d437d84afc9619eac1e5a.md`. The notes were not given: no reviewed copy of
  them was kept at the pass's launch, and they hold the author's reasoning.
- Fix check, round 1, returned at 4:32 pm CT after 569 seconds: 3 critical, 9 major and 2 minor findings, gate not met,
  runner independent with no session files loaded. Report look file
  `cd77b4a355d96c8ec1ab9be0e6531c43a4b6ebefdfe543b0c2e1fbf452bd0d5f.md`; its history script and results are kept with
  it. Verified by the author, 4:33 to 4:39 pm CT: all 14 supported. Its eight Git histories reproduce. Labels,
  canonical: F1 a clean read of a retained conflict cannot settle the comparison; F2 the merge command recomputes its
  final plan and can bypass the comparison and closure (`readFinalPlan` in `mergeIntegration`); F3 an accepted
  difference that restores a path to its first-base value vanishes from the kept change (critical); F4 an earlier
  pull-request run can be green for a different would-land tree (`testMergeLagsOnlyTheBase`); F5 a partial Errand's
  remote tip can be ahead of its reviewed commit; F6 the overlap planner does not reconcile every limit case, which
  refutes a sentence the author added while grounding; F7 the cohort record still names the 1:45 pm rule and an
  unconditional criteria read; F8 local admission reads the host (`resolveLocalPolicyTarget`), which refutes "consults
  no remote"; F9 `code-review` still orders a hosted dispatch before publication; F10 a base move during a read changes
  the difference recorded as accepted; F11 the partial Errand's close remedy still instructs a branch push; F12 where
  state is kept on the branch the archive is a commit (major); F13 the Evidence sentence on status continuations; F14
  the Errand stop's provider completion is verified (minor). F6, F8 and F12 sit in sentences added during grounding and
  checked by symbol search only. Origins: F1, F3 and F10 in the kept reviewed change, new design at 4:14 pm CT. The
  moved-head rule has now drawn findings in three consecutive looks (`c61e28de`). A variant that keeps no reviewed
  change, each concluded read installing the pair it was admitted on, was run by the author on the probe's histories
  and the fix check's: it settles F1, F3 and F10 and differs from the probe's expected outcome on `K1` and `chain`
  (content base held at the last read and later removed) and on the five cases of the stated limit. Dispositions go to
  the Owner with that question.
- Fix check, round 1, dispositions (the Owner, 4:45 pm CT, "ok, agreed"): 13 fixes and 1 deferral. F1, F3 and F10 are
  settled by the question under the rule, answered no: a review need not catch content base already held at the last
  read and later removes. The kept reviewed change of 4:14 pm CT is dropped; each concluded read installs the diff base
  and head it was admitted on, and the comparison at base's tip stays, at a moved or unmoved head. This declines the
  fresh loop's finding 1 as a stated limit. F4: the pull request's run is read as today, on the head, and a base move
  that merges cleanly does not rerun it. F12: state kept on the branch stays in scope and is carried to the spec. F2,
  F5, F6, F8, F9, F11, F13 and F14 are local corrections; F7 updated the cohort record's rule line and criteria-read
  line. Written and grounded by 4:48 pm CT: each new code claim traced to its source (`mergeIntegration` and
  `readFinalPlan`; `composeErrandFinalPlan`; `confirmLocalReviewTarget`'s `stale-target`; `resolveLocalPolicyTarget`
  and a null pull request; `settlePartialErrandAtRuntime`'s push remedy; `runArchive`'s store path; `ci.yml`'s
  pull-request types; the package copy of `code-review`). The author told the Owner that the 4:23 pm statement
  narrowing the limit was refuted by F6. Not approved yet: a second fix-check round, and the fold of `5d49a058`.
- The Owner, 4:49 pm CT, "yes": fold `5d49a058` beside `9021e687` (an additional pass the Owner directs holds the
  review open at the publication ask, at publication and wherever the merge is decided), route its stack-member part to
  `delivery-rebuild-continuity` (entry `c0af2980`, routed at 4:52 pm CT), correct the cohort record's stale sentence on
  the accepted stop, and run round 2 of the fix check. Two more entries arrived while that was written, each routed to
  this unit on the Owner's word in another session: `28907845` (4:48 pm CT, project manager: a cut-back recommendation
  cuts specification text, never capability) and `8a9f78da` (4:49 pm CT, `review-evaluator-isolation`: the Owner's
  choice of another complete pass is stored at the ask). Both are folded under Looks, findings and the ask without a
  separate ask here, on the fact that the Owner approved each route naming this unit and the fold is reversible in one
  turn; disclosed to the Owner in the next report. The inbound list is empty.
- Fix check, round 2, launched at 4:53 pm CT (the Owner, 4:49 pm CT): one independent reviewer on a disposable clone at
  `5f84d50571`, given the draft as round 1 read it (sha256
  `f95613ac8a6a129cf1a161965e182c97d6ab9f165b3384c3536c482c7168ff8a`) and as it stands (sha256
  `b4d97d6865e21b333d00648f58efda19e089806e663c62017d1068ff4d70c946`), both versions of the cohort record, round 1's
  report, the pass's report as context, an account of the change, and both earlier looks' history scripts. The author's
  own run of the rule on those histories was not given. Prompt look file
  `d978642afc5426ff372850f658afff518b9027867175df8c6de42d3a60c7f068.md`. The project manager was told of `c0af2980`,
  the rule's change and the fold of `28907845`.
- Entry `be708447` arrived at 4:54 pm CT from the project manager (the Owner's word there: put the question to this
  unit): is "a complete pass finds no critical or major finding" a reachable bar for a large draft. The Owner approved
  the fold here at 4:57 pm CT ("yes") with this answer: the bar does not scale with size; what the bar is for, a stage
  closing when the design holds, is stated where a session reads the counts (`review-model` § Successor passes); a
  series is read by origin before it is called "the change itself" (a wrong decision or missing case in text an earlier
  look also read; a defect in text added since; detail the next stage pins), and only the first staying high says the
  design is unsettled; a draft is held to its decisions, with evidence and history in notes and detail in the spec, and
  where a look's findings are mostly the second or third kind the recommendation is to consolidate text, never to
  shrink scope. To be written after fix-check round 2 returns. Also binding from 4:54 pm CT (the project's in-force
  list): every cut, split, narrowing or deferral states what the project loses and when it gets it back; to be applied
  to this draft's eight deferrals, its first limit and its non-goals at readiness.
- `review-evaluator-isolation` corrected two of its entries at 4:59 pm CT, after its own fix check: a requested
  additional-pass decision is recorded at the ask (`resolveNativeExtraPassJudgment`) and only stops applying once a fix
  moves the head or the count; and it is the unchanged pre-publication continuation that refuses a fresh judgment,
  while `arc review local prepare` can record one. Both traced at source by the author and corrected in the two folded
  bullets at 5:01 pm CT. Fix-check round 2 was launched before the correction, so it reads the earlier wording.
- Fix check, round 2, returned at 5:04 pm CT after 699 seconds: 1 critical, 6 major and 3 minor, gate not met, runner
  independent with no session files loaded. Report look file
  `c60d61ff977a84e8cfdc70b661734f5a5b763705bc72004e073cb94f7e37c210.md`; its own check of the rule on all 42 probe
  decisions and on round 1's histories is kept with it and matches the draft's account. Verified by the author: all ten
  supported. Labels: F1 a clean read after a hand merge repeats where the local base lags, because admission takes the
  diff base from the local branch (`deriveFromCheckout`) (critical); F2 a resumed publication and a partial Errand's
  push skip closure and the comparison; F3 a rebase landing's tree can differ from the merge composition compared; F4
  the merged-tree guard can be an older run on a different tree; F5 a directed additional pass has no outcome once the
  head moves; F6 a ready Candidate can still take a recorded decision through local prepare (already corrected at 5:01
  pm CT); F7 marking `chain` carried would skip its last fix (major); F8 the cut-back rule's basis overstates shipped
  guidance; F9 the Evidence sentence names one command of several; F10 Grooming pointed at a folded entry (minor).
  Origins: one of the seven material findings in text an earlier look also read (F3), the rest in text written since
  round 1.
- Dispositions (the Owner, 5:08 pm CT, "yes, agreed"): all ten fixed. F1 and F5 are new design: a read's diff base is
  the head's merge base with the remote base tip the command observes, and confirming a read checks the head only; a
  directed additional pass belongs to the change and holds through any head movement. F4 keeps the pull request's run
  read as today and states the cost: a loss under either limit can reach `main` and be caught there. Round 3 of the fix
  check approved in the same answer. Written with them: `be708447`'s answer (approved at 4:57 pm CT), and, for the
  project's in-force rule of 4:54 pm CT, what the project goes without under each non-goal and that the spec deferrals
  lose nothing. The inbound list is empty.
- Fix check, round 3, launched at 5:12 pm CT (the Owner, 5:08 pm CT): one independent reviewer on a disposable clone at
  `5f84d50571`, given the draft as round 2 read it (sha256
  `b4d97d6865e21b333d00648f58efda19e089806e663c62017d1068ff4d70c946`) and as it stands (sha256
  `59cbeb198749c852d7b98cf5901865eeee5cef7c58ef9071bce0eef0b803e453`), round 2's report, the two earlier reports as
  context, an account of the change, and the three earlier looks' history scripts with round 2's printed results.
  Prompt look file `e94c731a3c9ced45149f66a4c3551f0b5ce16fe339f89d81ce65365f0261fd77.md`.
- Fix check, round 3, returned at 5:20 pm CT after 533 seconds: 0 critical, 8 major and 2 minor, gate not met, runner
  independent with no session files loaded. Report look file
  `71a9835bbb42c3b8f10f5d436534004729f331604f7f898a0c3b3f580da8e16c.md`; its probes and its re-run of the rule on the
  earlier histories are kept with it. Verified by the author, 5:21 to 5:27 pm CT: all ten supported; its probe script
  reproduces its table. Labels: F1 a partial Errand's exact-commit push still lands after the remote tip moved; F2
  under `rebase` a replay conflict leaves the comparison no tree; F3 the accepted stop's starting pair still comes from
  the local base; F4 a hosted receipt names a head and no diff base; F5 the host's merge can differ from local Git's
  where a merge driver is configured locally; F6 a current-base run still tests a merge where the host replays; F7 a
  held additional pass can block a hosted-only unit from publishing again; F8 the `be708447` bullet can send recurring
  new design to consolidation (major); F9 that bullet cites optional notes as a required home; F10 a non-goal's cost
  counts base updates before any approval (minor). Origins: all eight major findings in text written since round 2,
  seven of them in rules round 2's repairs added; F2, F5 and F6 come from the "follows the merge method" bullet the
  author tagged a local correction, which was new design. Reading: the signal `adversarial-review` § Sustained
  non-convergence names. The count went 25, 12, 7, 8; the author's "converging" after round 2 did not hold. Cause as
  the author reads it: each repair landed at one site without a walk of every case its rule governs. Checked before
  proposing repairs: a push conditioned on the observed remote tip (`--force-with-lease=<base>:<observed>` on a
  fast-forward) is refused once the tip moves, in a scratch repository, where the plain exact-commit push lands.
- Dispositions for round 3 (the Owner, 6:05 pm CT, "yes - agreed"): all ten fixed. Three decisions carried them. What
  the comparison promises (F2, F5, F6): review coverage only, as local Git's merge composes it for every merge method;
  round 2's comparison by merge method is withdrawn and a third limit states that the host may land another tree. Which
  base each starting point takes (F3, F4): the accepted stop's as a read's, and a hosted read is a starting point only
  where the head's merge base with the remote tip is the same at request and at completion. Where the last check runs
  (F1, F7): the partial Errand push's window is stated as a residual race, a conditioned push not taken; a held
  additional pass gates only what closure gates for the unit. F8 amends the 4:57 pm answer to `be708447`: findings in
  new text are split into new design and local corrections, and the reading never replaces the shipped non-convergence
  signal. The signal was named to the Owner with the shipped offer of a return to shaping; the Owner took the author's
  recommendation instead: these fixes and one last fix-check round with its stop set ahead. If round 4 finds material
  defects in design these repairs wrote, no further round runs and the Owner chooses a return to shaping the moved-head
  rule or advancing to `create-spec` as an accepted risk with the signal named.
- Fix check, round 4 and last, launched at 6:09 pm CT (the Owner, 6:05 pm CT): one independent reviewer on a disposable
  clone at `5f84d50571`, given the draft as round 3 read it (sha256
  `59cbeb198749c852d7b98cf5901865eeee5cef7c58ef9071bce0eef0b803e453`) and as it stands (sha256
  `90c88abef613270308f93921fcf8eea887a7659a9f9dbc0f9e0e83afa4d978bf`), round 3's report, the three earlier reports as
  context, an account of the change, and the four earlier looks' history scripts with round 3's printed results. Prompt
  look file `4c50cb497f25f22aba1b79d048999b8019cb81865e179a93bd7c8bb31586e401.md`.
- Fix check, round 4 and last, returned at 6:15 pm CT after 433 seconds: 1 critical, 4 major and 1 minor, gate not met,
  runner independent with no session files loaded. Report look file
  `2fd346339f5ed9722dcc2144d832d6e0f86edd23b6706f9c08970e04ac58f9c8.md`; its probes and its run of the rule over the
  earlier histories are kept with it. Verified by the author, 6:16 to 6:18 pm CT: all six supported, and its four fresh
  results reproduce. Labels: F1 two equal merge-base observations do not witness the diff a hosted reviewer read
  (critical); F2 the stop's base, observed when the response is confirmed, absorbs a base move made after the Owner's
  approval; F3 the cohort record still states the carry as what the head would land; F4 a hosted read refused as a
  starting point can leave a hosted-only unit with no reader for the difference; F5 the acceptance cases say the rebase
  histories carry, and one of them reads `A fix` (major); F6 the non-goal's cost still counts intermediate reconcile
  heads (minor). Origins: F1 and F4 in the hosted-read condition round 3's repairs wrote, F2 in that round's repair of
  the stop's base, F3 and F5 propagation the author missed (the cohort line was left on purpose and the account said
  the record had not changed), F6 a reworded sentence. The stop set at 6:05 pm CT has fired: material defects in design
  the round-3 repairs wrote, so no further round runs. Signal, apart from that stop reason: sustained non-convergence
  at the moved-head rule, 25, 12, 7, 8, 5 across the pass and four rounds. One precondition is shared by F1, F2, F4 and
  round 3's finding 4: base takes one of the change's own commits, so the head's merge base with base changes without a
  base merge in the head, while a hosted request, a read or a fix response is in flight. Everything else in the rule
  decided every kept history as written in rounds 3 and 4.
- The project manager's input (asked at the Owner's word, 6:21 pm CT; answered 6:26 pm CT): advance, on conditions; the
  calendar does not separate the paths, since this unit's build waits on `frontline-lane-removal`'s boundary design
  either way. It corrected two of the author's claims, both checked: the open question is on a stack's ordinary path,
  so `delivery-rebuild-continuity`'s re-scope should hold; and a return to shaping is scoped to the named locus with a
  fresh loop offered, not required (`resolve-planning-depth` § Mid-stage re-entry), not the whole-draft pass the author
  had priced. Its conditions: the open question marks both readings undecided; the draft states what the project goes
  without and when it gets it back; the answer gets its own narrow adversarial check, with no task generation or build
  before it.
- Dispositions for round 4 and the loop's end (the Owner, 6:28 pm CT, "ok, agreed"): F1, F2 and F4 deferred as one open
  question, written under After the head moves with both readings marked undecided and the four histories as its cases;
  F3, F5 and F6 fixed, F3 in the cohort record. The Owner advanced to `create-spec` as an accepted risk on the project
  manager's conditions, with `delivery-rebuild-continuity`'s re-scope held until the question is decided and checked.
  Stop reason for the fresh loop: Owner-accepted, an accepted-risk terminus and not a converged result; the fix check
  did not pass. Signal, named apart from the stop reason: sustained non-convergence at the moved-head rule. The stored
  pass record is create-only, so this entry is where the stop reason is kept. Round 4's dispositions were read by no
  reviewer.
- Author correction while writing the open question, 6:31 pm CT: its precondition does not include a local read in
  flight. A local read's reader is given the pair, so a base move during it is measured afterwards, which rounds 2 to 4
  left standing. The question covers a hosted request and an accepted stop's fix response. The ask the Owner answered
  at 6:28 pm CT and the message to the project manager had said "a read" as well; the project manager is told.
- Readiness and the stage's close (the Owner, 6:34 pm CT, "yes, agreed"): `assess-draft-readiness` returned not ready
  on one gap, `needs-design`, the open question; a stateable success signal, an empty inbound list and the ADR
  dispositions clear. `arc check increment`: 3 passed, 19 not selected. The Owner accepted the draft as it stands and
  advanced the unit to `create-spec`. No consolidation rewrite was made, on the author's recommendation: the spec
  formalizes the draft, and a rewrite would be text no reviewer had read. The post-settle reread corrected one
  overstated sentence in the open question and updated Grooming Status.

### Spec stage

#### Entry and the open question (2026-12-08)

- Entry reads (7:00 pm CT). Depth `high`, so a `detailed` spec; `Heavy` holds and nothing calls for `Novel`. Boundary:
  stays one work unit on the Owner's 12:27 pm decision, with no new size evidence since; it returns to the Owner if the
  spec measures the model part far above forecast. Readiness: not ready on the one known gap, the open question.
- Inbound pass (the Owner, 7:09 pm CT, "yes - sounds reasonable to me"). Four entries named this unit: the inbound entry
  `26a42428` and the personal captures `bfd12b39`, `600cd5ae` and `34a93ee9`. Three fold; `34a93ee9` (leave the unit's
  notes out of a fix-check round's supplied artifacts) is Errand-shaped on all four record questions and stays in the
  personal inbox as a deferred Errand capture. `adversarial-review` still supplies the notes to a round. The draft's
  Inbound Sort holds the dispositions table.
- The open question, traced at `3803f2b580` before any answer was worded. The hosted path: `HostedTargetSchema` holds a
  repository, a pull request and a head; `CodexHostedAdapter.request` and `CodeRabbitHostedAdapter.request` call
  `readHead` and post the provider's command; `observeSince` accepts a review or a clean comment that names the head;
  `summaryCompletesHead` keeps the right end of CodeRabbit's reported range and drops the left; `observeHostedReview`
  returns `stale-target` for a moved head. A hosted admission does store a `ReviewTarget` with a diff base
  (`HostedAdmissionPreimageSchema`), which for a singleton comes from the Candidate's attestation
  (`deriveHostedReviewTarget`, `singletonDiffBase`); the provider is given none of it. The response path:
  `confirmResponseTarget` calls `confirmLocalReviewTarget`, which derives the target again from `refs/heads/<base>`
  (`deriveFromCheckout`), and `resolveVerifiedFixTarget` takes the stale reading's current target as the changed target
  that `persistVerifiedReviewFix` stores. `OwnerAcceptedReviewTerminusSchema` holds a lane, who accepted and a pass
  count, and no head or base.
- Candidates scored on Git histories in a scratch repository, hosted readers modeled as in the reviewers' probes. For a
  stop: the local-branch base, the base at confirmation, and the base pinned at the ask. `accepted-stop-base-move`:
  carry, carry, read `D required`. Round 3's lagging-local control: read `gate`, carry, carry. A hand-resolved merge
  made after the ask: read `gate`, carry, read `gate`. For a hosted read: the base at the request, equal bases or
  refusal, and the base at completion with a refusal where the completion's tip does not descend from the request's. On
  every forward-only history the completion base credits nothing the modeled provider was not shown; the request base
  credits `required` unread wherever the provider read after base took it; equal-or-refuse refuses each of them. A
  rewound base that does not return is refused by the completion base alone. On `hosted-move-and-return`, `hosted-pair`
  after its rewind, and a rewind followed by an advance, all three credit `required` unread. The script, its helper and
  its results are kept in the run folder under `open-question/` (script sha256
  `7850fb44bea68f8e2135cf1ad88b5cefa3e634ca06e4dec43470ad717132681a`, results
  `c2b828f7568590cc58b7bc30adafcffe64210a15397605384608fc04dd6f5f9c`).
- Decision (the Owner, 7:09 pm CT, "yes - sounds reasonable to me"): a stop keeps the diff base its ask stated; a hosted
  read is a starting point with the merge base observed at completion, refused where the base tip was observed rewound;
  and a base rewound and returned during a hosted pass is the rule's fourth limit. Told to the Owner with it: a hosted
  read widens the first limit by its window; the rule assumes a provider reads the head against base as it stood at some
  moment in the window; the Errand's hosted admission was traced only as far as `errandFirstPassHostedRequest` sending
  the head alone; GitHub's schema lists `BASE_REF_FORCE_PUSHED_EVENT`, unprobed and not taken. Written into the draft
  (After the head moves; The Owner-accepted stop; the cases table; Carried to the spec; Delivery Boundary; Grooming
  Status) and the cohort record's Coordination paragraph. This is the author's scoring, not an independent verification;
  the narrow adversarial check follows, and no spec text is written before it returns.

#### Narrow check of the answer, and the 7:21 pm review bar (2026-12-08)

- The review bar changed at 7:21 pm CT (the Owner, in the project manager's session; relayed at 7:23 pm CT and read in
  the project's in-force list): (a) a wrong or incomplete claim about today's code is material only where a decision
  would change if it were corrected, and is otherwise a correction, fixed and listed for the spec and build and left out
  of the trend and of readiness; (b) a round's trend counts the distinct causes the triage names; (c) where a rule must
  hold across in-flight races or Git histories ARC cannot witness, the design stops and reads again, and states each
  such stop's expected frequency and cost. Reviewer briefs carry (a) and (c) as the grading bar. Owed to the project
  manager after this unit's next fresh complete pass: material findings, distinct causes, and code-claim corrections no
  decision rests on.
- Narrow check 1 of the answer, launched at 7:17 pm CT and returned at 7:25 pm CT after 458 seconds: one independent
  reviewer, headless Codex (gpt-6.2-sol, xhigh), on a disposable clone at `3803f2b580`. Given: the draft as the stage
  closed (sha256 `5d8498c6529e3f3113ca252a4de01c5a6d3bb5f0302940bbab4ca5872313cb35`, taken from the store's history) and
  as it stood (`b5279f8d12baa5bd774030b63ca8f6aaacaf9370efc1c3454da52e4df57336e4`); the cohort record the same way
  (`06b9119328778fdae940976d2dca838481e8458f59310c8becef890c09d10165`,
  `4c1848d9ddeaa62aa42a849c0be982cf28ca2bf49594ed982218601f0a40836c`); rounds 3 and 4's reports and probe scripts; and
  an account of the change. Not given: these notes, the author's scoring, or its reasoning. The brief predates the 7:21
  pm bar. Prompt look file `60858957b1c425d49a5fdc3f406fb10821606029af1c327ae2d1e49f5e938924.md`; report look file
  `67f178a50c7ba98ac8da0d3beecfe74a138ba9d1a59551cf97c063f316df9eee.md`; its probe script and results are kept with them
  in the run folder under `open-question-check/`.
- Its result: 1 critical and 4 major, gate not met, runner independent with no session files loaded. Verified by the
  author, 7:26 to 7:31 pm CT: all five supported. F1 (critical): a forward-only base advance credits a deletion the
  hosted reader never saw; reproduced with the author's own history, where the head adds `policy` and removes it, the
  request pair reads `D policy` at landing and the completion pair carries. F2: retargeting a pull request and returning
  reproduces the fourth limit with no push, and branch protection can allow a force push (`resolveHostedProgressContext`
  measures against the configured base and keeps no history of the pull request's base). F3: a stop offered after a
  refused hosted pass has no defined base. F4: the refusal does not say what happens to a held additional complete pass
  (`recordHostedAwaitAttempt` sets `consumedPass` for a clean or findings result). F5: the cohort record's restatement
  drops the observed-rewind refusal. It withstood the pinned stop base on all four stop histories and reproduced the ten
  acceptance outcomes.
- Triage under the 7:21 pm bar: five findings from four causes, none a correction no decision rests on. The causes: the
  completion-time base as an exact carry rule (F1); the fourth limit's stated precondition (F2); the standing of a
  hosted completion refused as a starting point (F3, F4); and the cohort record restating the rule, which has now drawn
  a finding in three looks (fix check round 1's seventh, round 4's third, this fifth). Origins: F1 in design written at
  7:09 pm CT; F2 in a claim the author made to the Owner and wrote; F3 and F4 in a gap that text left; F5 in
  propagation. Signal: sustained non-convergence at the hosted read's base, where each exact rule broke at the next look
  (round 3's, round 4's, this). Two statements the author made to the Owner before the 7:09 pm decision are refuted and
  were named in the dispositions ask: that the completion base never credits content the provider was not shown, and
  that a protected base cannot produce the fourth limit.
- Dispositions (the Owner, 7:37 pm CT, "ok, agreed; yes to the narrow check"): all five fixed. F1, new design: a hosted
  read is a starting point only where the head's merge base with the remote base tip is the same at the request and at
  completion and the completion's tip descends from the request's; otherwise it is refused and a fresh read follows. F3
  and F4, new design at one cause: a refused completion is a completed look that gives no coverage; a stop's base is the
  last starting point's, and only where none stands the one its ask's command observes; a held additional pass stays
  held until a complete pass concludes as a starting point or a stop named against it. F2 and F5, local corrections: the
  limit names a rewind or a retarget that returns and claims no host setting against it; the cohort record names the
  rule and no longer restates it. Decided with them: the stop keeps its pinned base, where the project manager's relay
  read the 7:21 pm rule as also ending a stop when base took a commit during the fix response; the hidden window stays a
  stated limit, and reading GitHub's two base events at completion is not taken; and a second narrow check of the
  rewritten answer runs, with its stop set ahead: a material defect in the fail-closed rule itself returns to the Owner
  as a shaping question, not another repair. Proportionality of the new design, read inline: `proportionate`, since it
  removes the completion-time crediting and the wider first limit and adds one equality test over two observations the
  earlier answer already introduced.
- The refusal's expected frequency, measured for the draft: of 700 pull-request landings on `main` from 2026-10-02 to
  2026-12-08, none had a merge base with `main` off `main`'s first-parent line. It is a lower bound, since a branch that
  later merged base is not counted.
- Author grounding of the folds, 7:40 pm CT: `selectDeltaReviewSources` refuses a delta without `delegated-agent`;
  `recordHostedAwaitAttempt` and `consumedPass` as above; `BASE_REF_CHANGED_EVENT` and `BASE_REF_FORCE_PUSHED_EVENT` are
  both in GitHub's timeline enum, read from its schema. The draft and cohort record were searched for the replaced
  wording, and none remains.
- The author's walk of the rewritten answer before the second narrow check, 7:40 to 7:58 pm CT, after ARC's
  post-compaction recovery. Every history Carried to the spec lists reproduces under the rule as worded (script sha256
  `0106c379f44a7496215d094dc5c63fbabce3296cc292b751ff8a4d91ded57325`, results
  `784993e0b0244bd01b67b9bc8e3afb121a071620f40ec788b1ac20c081813d23`, kept in the run folder under
  `open-question-check-2/`). Five corrections folded inline, as carrying out the approved actions: what a request and a
  completion check today (`resolveHostedProgressContext` requires an open pull request that targets the configured base,
  `resolveHostedAwaitResult` accepts a completion only against an acknowledged request, and `observeHostedReview` checks
  the head only), replacing "each step checks the head only"; what a failed observation and a head with no single merge
  base do; the refusal's cost where a local source exists and no earlier read stands; and the refused completion's
  standing stated at closure's chain and at What ends a review lane. Two gaps found that change what the 7:37 pm
  decision says, so they wait on the Owner and are not folded: a pull request retargeted during the pass and left
  retargeted passes both observations of the configured base, and a provider that began reading before the request, as
  an automatic review at the push can, read at a moment the first observation does not bound. `observeHandle`, the
  adapters' observation without a request, has no caller.
- Both gaps decided (the Owner, 8:01 pm CT, "yes, agreed", on the author's ask): the hosted read's rule gains a third
  condition, that the pull request still targets the base its request was admitted against when the completion is
  accepted; and the fourth limit is widened to a read made against a base neither observation saw, with the provider
  that began reading before its request as its third way in. Told to the Owner with that ask: each look's prompt, report
  and kept versions are in the unit's run folder and not in the two folders `adversarial-review` names under the
  identity root; the second check's brief quotes the 7:21 pm bar's (a) and (c) as its grading bar, where the method
  sends its prompt template unchanged; and the increment check's result for the 7:58 pm save was not captured. Author
  grounding of these folds: `readHead` in `GhHostedReviewPort` fetches the pull request and returns `head.sha`;
  `observeSince` in `CodexHostedAdapter` keeps reviews and comments at or after the request's `createdAt`, and
  `CodeRabbitHostedAdapter`'s does the same with its request artifact's time. The walk's script holds both new
  histories: a retarget left in place is refused under three conditions and credited under two, and the early read is a
  starting point crediting `A feature; D policy` to a reader shown `A feature`.
- Received at 8:06 pm CT from `review-evaluator-isolation`'s design session, while the second narrow check ran; not
  folded, and owed to the Owner with that check's dispositions. That unit now builds its disclosure line at the
  publish-ready result of `arc review pre-publication` for a singleton Candidate: the last local result's line among the
  standard lane's attempts, with the head it reviewed, or "no local review in this lane" (relayed as the Owner's "yes"
  at 8:03 pm CT in that session; that unit's own fix check on it was still running). It asks this unit to carry the line
  into whatever replaces the publish-ready mark. This draft's Coordination says that unit "builds nothing at the
  publication boundary" and that the two units share no seam, which that change makes stale; and under The sequence up
  to publication a clean landing has no findings ask, so the line would have to show in the publication ask, which
  already carries both reads' results. Proposed fold, for the Owner: correct Coordination, and have the publication ask
  show that line.
- Narrow check 2 of the answer, launched at 8:05 pm CT and returned at 8:12 pm CT after 431 seconds: one independent
  reviewer, headless Codex (gpt-6.2-sol, xhigh), on a disposable clone at `3803f2b580`. Given: the draft and cohort
  record as check 1 reviewed them and as they stood (draft sha256
  `291a84e57a9c05ff6840c86b73309a40b3fcb9c7fd19e781934be18db9f33780`, cohort
  `e7b13d84b3f88f0e615a1c4fa8b473f296bd86139a5934bd73b0b4ef6f490e2f`; these notes were kept at
  `e006970a8b8fa6046932d7da311f592e35933a010b63778737234290a860dc62` and not given); check 1's report and probes; rounds
  3 and 4's probe scripts; and an account of the change. Its brief quotes the 7:21 pm bar's (a) and (c). Prompt look
  file `a6837d3b173863cd0a0986d8e901a8b3b97f689a9f6d568f594a1a7106201109.md`; report look file
  `be0b92020d5ce2e24525cd3df8324b88701f9efc6cb215957972b49621f7834c.md`; its probe scripts and results are kept in the
  run folder under `open-question-check-2/`.
- Its result: 1 critical, 4 major and 2 minor, gate not met, runner independent with no session files loaded. Verified
  by the author, 8:13 to 8:18 pm CT: all seven supported at source, and its probe results reproduce exactly on a rerun.
  F1 (critical): where the three conditions pass, the rule credits a hosted read though ARC cannot see what base the
  provider read; its histories are the fourth limit's own listed cases, and it grades the kept limit as an exact carry
  rule under (c). F2: a stop offered after a refused pass, given the last read's base, conflicts at the head it was
  accepted at where that read predates a hand-resolved base merge; the merge base the ask observes carries there. F3:
  only one refusal class has a stated frequency and cost, and a head with two merge bases is refused after every pass;
  `deriveFromCheckout` already throws `ambiguous-merge-base` inside hosted admission (`resolveHostedProgressContext`
  calls `deriveLocalReviewTarget`), and 0 of 709 landings on `main` had more than one merge base. F4: after a pull
  request is retargeted and left, the replacement pass cannot be admitted (`classifyCandidates` returns `blocked /
  base-mismatch`). F5: the handoff to the rebuild says a lower member's landing refuses the upper member's hosted read,
  but `deriveDeliveryMaterialization` gives a later member its predecessor's branch as `requestBaseRef`, which the
  landing does not move. F6 and F7, each a correction under (a): only a base move that changes the merge base makes a
  local read stale (`ReviewTargetIdPreimageSchema` holds no tip); and `observeHostedReview` calls `readHead` before
  `observe`, while `readHostedAwaitReplay` observes nothing. It withstood: the three conditions on every supplied
  history, the pinned stop base on the stop histories, the refused completion's standing at closure and the lane's bar,
  and the cohort paragraph.
- Triage under the 7:21 pm bar: five material findings from four causes, and two corrections that are not counted. The
  causes: the limit read as an exact carry rule (F1); the stop's base after a refusal (F2, in the repair of check 1's
  F3); the refusal classes' pricing and exits (F3 and F4, in the 7:37 and 8:01 pm design and one of the author's inline
  corrections); and which base is observed on a stack (F5, in the Delivery Boundary text of 7:09 pm). Signal: sustained
  non-convergence. The hosted read's base has drawn a critical or major finding at four consecutive looks (fix check
  rounds 3 and 4, narrow checks 1 and 2), so the design question it raises goes to the Owner before another round, with
  the method's re-entry offer. Material counts by look: 25, then 12, 7, 8, 5, 5, 5.
- Dispositions for narrow check 2 (the Owner, 8:29 pm CT, "yes, agreed", on an ask that named each): F1 rejected, the
  limit standing, with the ruling the ask recommended recorded in the draft: the 7:21 pm rule's (c) reaches what ARC can
  observe, a hosted receipt is trusted for the pull request's diff where the three observed conditions hold, and what no
  observation can witness stays the stated limit. F2 to F7 fixed, each a local correction: a stop takes the base of a
  starting point standing at the head it is accepted at, and otherwise the merge base its ask observes (F2); each
  refusal class has its frequency and cost, and a head with no single merge base is refused at the request (F3); after a
  retarget that stays, the next pass waits on the pull request's return (F4); the observed base is the one the request
  was admitted against, and the handoff to the rebuild is corrected (F5); two code-claim corrections (F6, F7). Decided
  with them: the question is settled here and not returned to drafting; a third narrow round runs on the corrections;
  `review-evaluator-isolation`'s disclosure line is folded into Coordination and the publication ask; and the probe of a
  provider's stated range is captured to the personal inbox as `a0b86a2b`. Neither narrowing of the limit is built:
  GitHub's base events, and that stated range.
- Author grounding of these folds, 8:13 to 8:35 pm CT: the corrected stop base against check 2's rerun (the base its ask
  observes carries at the head that holds the hand-resolved merge, and an earlier read at the same head carries);
  `deriveLocalReviewTarget` reaches `deriveFromCheckout`, which throws `ambiguous-merge-base` and `no-merge-base`;
  `classifyCandidates` returns `blocked / base-mismatch`; `deriveDeliveryMaterialization` sets a later member's
  `requestBaseRef` to its predecessor's branch; `observeHostedReview` calls `readHead` before `observe`;
  `readHostedAwaitReplay` returns a sealed result. The landings count is corrected to about 700: 701 first-parent merges
  on `main` since 2026-10-02 when recounted at 8:31 pm CT, none with a merge base off the first-parent line and none
  with more than one merge base; the earlier figure of exactly 700 was the script's own limit.
- Received at 8:33 pm CT, while the 8:29 pm dispositions were being performed. From `review-evaluator-isolation`'s
  session, a correction: the disclosure line is a display field `arc review pre-publication` adds each time it writes a
  publish-ready result, and nothing is stored for it (relayed as the Owner's "ok, agreed" at 8:29 pm CT there). Folded
  inline into the Coordination sentence and the publication ask's sentence approved at 8:29 pm CT, since it changes that
  unit's detail and not what this unit decided: the publication ask shows the line. From `local-review-default`'s
  `create-spec` session: inbound entry `037c7786` was routed to this unit (relayed as the Owner's word at 8:31 pm CT
  there and the project manager's agreement at 8:32 pm CT): whether an Errand's open review holds when
  `review.standard_sources` is emptied. It arrived after this stage's inbound entry check and is not folded; it goes to
  the Owner with the third narrow round's result.
- Narrow check 3 of the answer, launched at 8:35 pm CT and returned at 8:42 pm CT after 467 seconds: one independent
  reviewer, headless Codex (gpt-6.2-sol, xhigh), on a disposable clone at `3803f2b580`. Given: the draft and cohort
  record as check 2 reviewed them and as they stood (draft sha256
  `d9e6759a11e43935d4895e5a3a8c1dec56c208a2571f0a4eb166d0fa5170f8dc`, cohort
  `3b0e5d3fa3132bc7b0ca5e4d48c2339d24159434a3a9d5e41ec9c9d65e782802`; these notes were kept at
  `85d3019f96e7f04515a6764bfbd2664ea22fe3d6d0e71a97b9f1d51470e1b226` and not given); the two earlier checks' reports and
  probes; and an account of the change. Its brief quotes the 7:21 pm bar's (a) and (c) and the Owner's 8:29 pm ruling on
  (c)'s reach. Prompt look file `01a72890d4e439505b1f954fdc13a5ff652551fcf48def00284cfae179e6bf91.md`; report look file
  `e73aad9b7f6a52fa0ca492986fed7da790f6396b1cc91abf36b102bbc38997ad.md`; its probes are kept in the run folder under
  `open-question-check-3/`.
- Its result: no critical, 4 major and 1 minor, gate not met, runner independent with no session files loaded. Verified
  by the author, 8:43 to 8:50 pm CT: all five supported, and its probe results reproduce on a rerun. G1: a stop given an
  earlier read's base at the same head still ends at that head where base took the change's prefix and then revised the
  prefix's path; the merge base its ask observes carries. G2: a head with no single merge base is priced as a base merge
  and no pass, which is wrong where it first appears at completion; an unrelated base is not cleared by an ordinary
  merge (`checkpoint.ts` tells `ambiguous` from `unrelated`); a tip that does not descend needs no force push where the
  base branch is deleted and recreated; and a failed observation has no stated frequency. G3: the corrected stack
  handoff over-claims the other way, since admission accepts the configured base or the member's own, a predecessor ref
  can advance, and the shipped teardown retargets the terminal request and deletes the member branch (`deliver-stack`).
  G4: the limit's list of three ways in omits a retarget made before ARC's request, and a provider's stated range is
  extracted on one of CodeRabbit's result paths only. G5, a correction under (a): today's admission derives from the
  local base branch for a change set, and a delivery member's target takes recorded coordinates with no merge-base
  check. It withstood: the three conditions on every history, the observation order and the replay, the precondition on
  a retargeted pull request, the limit's standing under the Owner's ruling, and the publication ask's display line.
- Triage under the 7:21 pm bar: four material findings from four causes, and one correction not counted. Two causes have
  now drawn a material finding at three consecutive looks: the stop's base after a refused pass (check 1's F3, check 2's
  F2, G1) and the fourth limit's statement of how it is entered (check 1's F2, check 2's F1, G4). The other two are at
  their second look: the refusal classes' pricing and exits (G2) and the stack handoff (G3). Material counts by look:
  25, then 12, 7, 8, 5, 5, 5, 4. The author tested one stop rule on every stop history of rounds 3 and 4 and the three
  narrow checks: the pair is the head the stop is accepted at and that head's merge base with the base tip its ask
  observed. It holds when given in each, a hand resolution after the ask ends it, and no stop can be stated at a head
  with two merge bases until base is merged in (script sha256
  `64377f4a0ea442504f18eed90bfecf620dd5104c856a170926111f3d9860a9a0`, results
  `bc5c1f268143ea053244579fb7d98e3ea2b729b3a2ef6ff545a28069380041d2`, kept under `open-question-check-3/`). One outcome
  changes from the 8:29 pm text: check 1's stop after a refused pass ends when base later takes the prefix and removes
  its path.
- Dispositions for narrow check 3 (the Owner, 8:51 pm CT, "yes, agreed", on an ask that named each): all five fixed,
  each a local correction. G1: one rule replaces both arms of the stop's base, changing the 7:09 pm wording: a stop's
  pair is the head it is accepted at and that head's merge base with the base tip its ask observed. G2: the refusal
  classes are cut to two stops, a request not admitted and a completion that gives no coverage. G3: the handoff to the
  rebuild is cut to the rule. G4: the fourth limit is stated by its property with examples and no closed list, and
  capture `a0b86a2b` gains one line on binding a provider's range to the result credited. G5: the citation of today's
  admission is corrected. Decided with them: the narrow rounds stop here and `create-spec` goes on to the spec; and
  inbound entry `037c7786` is folded as "holds" under The sequence up to publication.
- Stop reason for the open question's narrow checks: Owner-stopped after the third round, as an accepted risk with the
  signal named. None of the three rounds met its gate (5, 5 and 4 material findings). The three conditions on a hosted
  read held in rounds 2 and 3 and the pinned stop held in principle in all three; the stop's base after a refused pass
  and the fourth limit's statement each drew a finding at three consecutive looks and were answered at the cause at 8:51
  pm CT. Residual: the 8:51 pm corrections have had no independent read, and the one-rule stop base rests on the
  author's script until the spec's own review. For the measurement the project manager asked for, these were fix-check
  rounds and not a fresh complete pass; the three numbers are owed after the spec's first pass.
- A second outcome changes under the one-rule stop base, found on the author's walk of the applied text (9:05 pm CT) and
  not named in the 8:51 pm ask, which said one outcome changes: where base took one of the change's commits before the
  stop's ask and removes that commit's path afterwards, the stop carries, since that content is base's at the ask (the
  first limit), where an earlier read's base at that head would have read `D required`. A read concluded at that moment
  has the same property. Probe kept under `open-question-check-3/` as `author-stops-2.py` (sha256
  `078ce493b2eeb0fd827a4964bfa5e023ee78ec92b09a304318a9b5988b5ebb12`) with its results
  (`7eabda19bf78de43f2b2341f0d87194d6ac975b8244c6215dad83fac219e4fbb`). The draft states it under An accepted stop's
  base and in the acceptance cases, and it goes to the Owner as a correction to the ask.
- The same walk changed five passages that relied on the stop's earlier base or on the cut lists: the first limit's edge
  (a stop given in between counts as a starting point), The Owner-accepted stop's statement of where a stop is measured
  from, the acceptance cases for a stack member's read (carries where admitted on a predecessor's branch that does not
  move, refused where admitted on the configured base or where that branch advances), the hosted read's two stops (a
  failed observation at completion records nothing), and the cohort record's sentence naming entry `037c7786`, which now
  names the decision.
- Decided at 9:03 pm CT (the Owner, "ok, agreed, and syes to the capture", on an ask naming each): the one-rule stop
  base is kept with its second outcome; inbound entry `9fb29599`, from `review-evaluator-isolation`, is folded, with a
  partial Errand's push ask showing the line too; and the UTC date stamp on captures goes to the personal inbox as a
  friction capture. That entry replaced what its session relayed at 8:06 and 8:33 pm CT: its unit no longer adds the
  disclosure line to `arc review pre-publication` or `arc review lane read`, so this unit's landing asks read it. The
  five facts the entry traced at `fc3d5274b3` are under Carried to the spec as that unit's trace; this session confirmed
  only that the seven functions they name exist at `3803f2b580`.

#### Discovery before the spec (2026-12-08)

- Inbound and hold, 9:03 to 9:10 pm CT. The inbound list is at zero and the personal listing clear after `9fb29599`'s
  fold. The UTC date stamp went to the personal inbox as capture `22b32a27`. The Owner released the hold on
  `delivery-rebuild-continuity`'s re-scope at 9:04 pm CT ("ok, agreed", to the project manager, as its session relayed
  it); the cohort record's order line and the draft's Delivery Boundary say so.
- The grounding head. The draft is grounded at `3803f2b580`; `main` stood 110 commits past it at 9:10 pm CT
  (`85ab361961`). On the surfaces the design names, two changes bear on the spec. #1480 (`2de9a195fd`) shipped the
  hand-resolved merge rule the draft says lands ahead as an Errand: `DEV-RULES.ARC` § Review-Increment Invariant and
  `integrate-work-unit` Step 10 now have a base conflict resolved by hand commit without a prior approval unless the
  resolution is a design question. #1489 (`096b01f456`) has a code-review response carry an optional `cause` key, and a
  look's critical and major count counts a key's instances once (`review-model` § Shared causes and § Trend,
  `review-triage`, `disposition-report`; `respond-command.ts`, `disposition-records.ts`, `next-pass-facts.ts`); design
  and planning reviews record no key. The spec's trend rule is written against that.
- The boundary's measurement, by the author at `3803f2b580` (a delegated lookup returned incomplete, 740 of 752 files
  unclassified, and is not used). Rule: a test file counts as naming Candidate state where a line names `candidateId`, a
  `Candidate*` type, a `candidate-*` state or refusal, an applicability selection, `runAttest` or `arc attest`,
  `--new-root`, `refreshCandidateAuthorization` or a Candidate fixture; it is sorted by whether it also names delivery
  or stack terms. Of the 744 test files that mention the word, 410 name no Candidate state. 164 name it with no delivery
  term (35,057 lines, 1,358 of them naming Candidate state) and 68 name both with Candidate lines in the majority
  (41,227 lines, 1,588 naming it); 57 are delivery-heavy, 37 are delivery tests and 8 test the record's own modules. Of
  those 232, 40 are named for the Candidate, applicability or attest (11,390 lines) and 109 have 5% or more of their
  lines naming Candidate state (21,236 lines). In source, 157 files import a Candidate module or name `candidateId`: 32
  are the record's own (5,964 lines), 16 are delivery-only (13,048 lines), and 109 sit on singleton, Errand or shared
  paths (46,031 lines, 3,163 naming a Candidate). So the model part's floor is about 6,100 lines that name Candidate
  state on paths this unit changes, in about 340 files, before any new code; the rule cannot tell a line that changes
  from one that stays for a stack member.
- Alignment and proportionality, on the mechanism list before any spec text. `PROJECT-PRD`: checked against _Operational
  friction down, judgment friction up_ and _Co-development_, and against Out of Scope's _Throughput optimization_; no
  conflict found, since the stops removed carry no decision and the task interlock is unchanged. `TECHNICAL-OVERVIEW`:
  checked against § 2 Architecture Components (CLI Package; Self-Hosting Review Gate); the design adds no component,
  framework, dependency or infrastructure, and `git merge-tree --write-tree --merge-base` is already used
  (`lib/git/merge-tree.ts`). `assess-design-proportionality`: no finding that removes a mechanism; the act that
  witnesses the criteria marks at a head is to be composed from existing substrate, not a new record.
- The boundary, returned with the measurement (the Owner, 9:19 pm CT, "yes, agreed"): the unit stays one work unit. The
  head-bound model is reviewed as two chunks (the rule, records and accepted stop; then the Candidate's removal from the
  singleton and Errand paths with its tests), so four chunks in all, and the spec is written in three parts, each
  reviewed by its own reader plus one read across the seams. Put to the Owner with it: the author's estimate of 12,000
  to 25,000 changed lines for the model part and 20,000 to 35,000 for the unit, against a forecast of 10,000 to 20,000;
  that a model-only unit would need interim sequence glue this unit then deletes; and that the planning pass records are
  the one clean cut available and were not recommended. `assess-boundary-fit`: stays one work unit, since the model and
  the sequence are one coupled design and size alone is not the trigger.

#### The spec (2026-12-08)

- The spec was written at `detailed` · RFC in eight source parts, one paragraph per line, and wrapped by a script; the
  parts and the script are kept in this unit's run folder under `spec-src`. It was saved after each part.
- What the spec decides beyond the draft, each to be named at Gate 1. Pinned as the draft's Carried to the spec asked: a
  changed criterion voids its mark and the criteria read's result for it, restored by a bounded re-read at the same head
  (D1.2); the disposition set holds no verification scope for an Errand or a singleton, told apart by the vehicle
  binding (D1.17); a hosted-only project's hand-resolved merge is pushed and gets a complete pass on the pull request,
  or a stop (D1.14); a hosted reader is given the pull request only (D2.2); the hosted-request owner index ends at
  teardown (D1.19); where each pair is recorded (D1.4 to D1.6); state on the branch (D1.20); and the disclosure line's
  read (D2.9). Decided while writing: the launch's record is the witness of the criteria marks, and is the one record
  D1.2 adds; a look's identity is stated by the caller and checked by the CLI, and is the stored key, where the draft
  had the CLI derive the pass number (D3.2); a loop's close is a third content shape of the pass-record kind (D3.3); a
  planning loop under way at landing records its remaining looks as a new loop (D3.2); `host-policy-evidence` is
  consumed and not waited on, where the cohort record reads it as preceding this unit; this repository's
  `storage.track_design_docs` changes to `none` with the unit; each rewritten workflow's size bound (D2.12); and that
  only chunk 1A's Git comparison can be built ahead of `frontline-lane-removal`.
- D1.10's rows against the kept results. Local reads are from the round-4 evaluation of the corpus
  (`fix-check-4/round-4-corpus.tsv`, sha256 `a0d0c4b691ebd368…`, built by `fix-check-4/evaluate-round-4-corpus.py`,
  `b34693188ed55888…`, over the probe's histories in `grounding/moved-head-probe.py`, `d7fbb25edd5566ac…`, and the fix
  checks' in `fix-check-2/round-1-histories.sh`, `fix-check-3/round-3-probes.py` and `fix-check-4/round-4-probes.py`).
  By row: `K1`; `chain`; `K2`, `K2m` and `ancestry`; `interior`; `rewind`; `own-revert`; `relocate`, `relocate-m`,
  `union`, `union-m` and `driver-m`; `round-1.absorbed-same-path`; `round-1.retained-conflict` and its `.concluded`;
  `round-1.restore-anchor-value` and its `.concluded`; `round-2.local-base-lag`; `round-1.base-moves-during-review` and
  its `.concluded`; `round-2.fixed-head-window.late`; `rebase` and `round-2.rebase`; `round-3.rebase.unchanged`;
  `round-3.rebase.fixed`; `squash`, `rename`, `duplicate`, `adopt` and `equivalent`; `interior-conflict` and
  `dir-conflict`; `criss`; `round-3.driver`; `round-3.partial-window.late`. Stops are from
  `open-question-check-3/author-stops.tsv` and `author-stops-2.tsv` with the check's own probes
  (`open-question-check-3-probes.tsv`, `5d48e69a51c4eb82…`, from `open-question-check-3-probes.py`,
  `a6bbeefc61873ecb…`): `lagging-local`; `accepted-stop-base-move`; `zero-pass-stop-base-move`; the one-rule stop after
  base removes the path; the stops after a refused pass; `hand-resolution-after-ask`; `crisscross-no-base-for-stop-ask`,
  `unrelated-no-base-for-stop-ask` and `merge-base-repair-for-crisscross`. Hosted reads are from the same probes file,
  by its case names. Every row has a result under the present wording; no row was listed without one.
- Source read for the spec, beyond the draft's own grounding. All 74 code identifiers the spec names are present at
  `3803f2b580` and at `origin/main` `85ab361961`. Read at `origin/main`: `resolveHostedProgressContext` takes a
  non-member's review target from `deriveLocalReviewTarget`, and so from the local base branch, which D1.6 changes;
  `HostedRequestOwnerIndex` has `read`, `reserve` and `markAdmitted` and no delete; `readDurableHostedRequestReplay`
  returns `null` with no entry and `ambiguous-delivery` where the operation is gone or an Errand's claim is no longer
  current; `runArchive` takes `runStoreArchive` only for off-branch state; `recordApprovedAdversarialPass` reads `git
  rev-parse HEAD` and one `work-item/spec`, and keys by `nextPassNumber`; `local-cancel-command.ts` writes
  `terminal-failure` with `consumedPass: false`; `storage.track_design_docs` defaults to `specs`. Other claims about
  shipped behavior are carried from the draft as its rounds grounded them and were not read again at this stage.

#### Spec review, loop 1, pass 1 of 2 (2026-12-08), ended as re-entered

- **Artifact:** `spec-review-orchestration-right-sizing.md`, sha256
  `09f80f4245d218499b2a9deb726b726d620214cc74338da5da073e6e99c4671c`, with the draft as context (sha256
  `e39a2bb33d3069eaf96556fb2aa81510ccb932fb5fc45cccc78e09f073052811`); both kept in this unit's run folder under
  `spec-review-pass-1`.
- **Look:** an authored partition, as the Owner set at 9:19 pm CT: one fresh reader for each of the spec's three parts
  and one for the seams and the aggregate, Codex gpt-6.2-astra (xhigh), headless on a disposable clone. Look files
  under `look-files/`, by content hash: part A `9b2259cbb7b5ca01…` (prompt) and `d9be377b6a6a759f…` (report); part B
  `71646733f27d5e9f…` and `2b0f816ae8637bef…`; part C `8058c235c65cd1ab…` and `a60fa327fb450ac8…`; the seam and
  aggregate `7d6c7472bf82c07c…` and `1e496744dfb2cae6…`. Each brief said "Prior findings and fixes: None".
- **Result:** 99 entries, 85 of them not corrections and 14 corrections of how the spec describes today's code (fails:
  none). 91 are distinct: eight defects were reported twice (A12/C25, A27/C20, B24/C9, A4/B11, A14/B8, A9/C12, A7/B1,
  A16/C26). The reviewers' grades over the 78 distinct defects: 7 critical, 67 major, 4 minor. On the author's check
  A1 and A3 hold as critical; A2, B1, B4, C1 and C3 read as major. Eleven cause groups, 23 counted strictly. Checked
  at source so far: A1, A3, A4/B11, A19, A20, B25, B26, C8, C27 and S2, and B13 among the corrections.
- **A1 is not the declined case.** The first limit (the Owner, 4:45 pm CT) carries the loss where a starting point
  was made between base taking one of the change's commits and reverting it (the fresh loop's finding 1, history
  `chain`), and reads it where none was. A1's history has no read in between, and the draft gives a read at a moved
  head the comparison's whole difference; D1.4 with the fix-range read drops it. The fix restores the draft's rule,
  tested against the corpus first.
- **The Owner's decision** (2026-12-09, 7:10 am CT, "ok, agreed - A, with the PM's refinements"), on the author's
  recommendation and `project-manager.ARC`'s review of it:
    - Part 3 leaves as its own unit through `assess-boundary-fit`'s extraction. Its draft holds Part 3's 12 findings as
      design inputs and takes the design-review half of capture `a6c357f3` (counting causes). Planning pass records
      then arrive after this unit, not with it. D3.4's first rule stays here: a verification or criteria record takes
      its head and design parts from the launch that bound them (D1.2).
    - The advance word goes to `autonomy-levels` as an inbound entry, with the replay's measure: 75 findings in three
      disposition sets, every look holding a deferral, so it removes no ask.
    - Stack members are stated as the boundary already decided: the stack keeps the Candidate record until
      `delivery-rebuild-continuity`'s rebuild. B26, C14 and C15 go to that unit's inbound list as what it inherits.
    - The descriptions of today's code that no decision rests on are cut.
    - The next pass's brief lists the Owner's rulings as stated limits: the first limit's two halves (4:45 pm), the
      third limit and the declined conditioned push (6:05 pm), the fourth limit (7:09 pm), the recurrence rule
      (`c61e28de`, entry `16043aec`) and `56906d2a`.
    - Fixes cut text or point at a route that already exists wherever they can.
    - After the remaining findings are verified, they come to the Owner as one grouped disposition set.
    - At the next loop's cap the spec is accepted with a carried list (the Owner, 7:17 am CT, "the PM's", choosing
      `project-manager.ARC`'s line with the author's two conditions over the author's narrower one). A finding whose
      answer follows from rules the spec states is carried to the chunk whose tests and code review settle it, and
      the moved-head corpus becomes chunk 1A's tests. A finding that needs a new decision goes to the Owner at the cap
      and is settled in that one ask, not by another loop. The carried findings are listed in the spec so task
      generation assigns each, and advancing at the cap is recorded as the Owner's accepted risk, naming that the last
      decisions had no further review.
    - The split (the Owner, 7:17 am CT, "yes"): the new unit is `planning-review-records`, `Heavy`, in this cohort,
      seeded from the draft's Pass records section, depending on `frontline-lane-removal`, with no edge to this unit.
- **Carried out (2026-12-09).** The split landed at 7:41 am CT: `planning-review-records`, `Heavy`, `P2`, in this
  cohort, depending on `frontline-lane-removal` with no edge to this unit, seeded from the draft's Pass records section
  (the extraction map approved at 7:17 am, its cohort placement corrected by revision at 7:20 am, the final batch at
  7:30 and, after two folds rebound it, 7:39 am). The final batch refuses while the origin holds inbound entries, so two
  late arrivals were folded first: `83f64a26` into the spec's Testing (7:31 am) and `chunk-scope-binding`'s `86f00399`
  into D2.5 (7:39 am). Routed at 7:42 am CT: the advance word to `autonomy-levels` as entry `796c4af3`; B26, C14 and
  C15 to `delivery-rebuild-continuity` as `9bc698b3`, with no direct message, since `project-manager.ARC` briefs that
  unit's re-scope; and capture `a6c357f3` split, its counting half to `planning-review-records` as `fc2a1377` and its
  grading half rewritten in place as a personal capture.
- **Stop reason:** re-entered (the boundary offer, accepted).
- **Dispositions** (the Owner, 2026-12-09, 7:53 am CT, "yes, agreed"), after the author verified all 99 entries
  against source: 53 local corrections; four decisions as recommended (A2: a stop ends only on a difference in
  content; B1, A7, S2, S10 and S11: the read-source rule; A12/C25: the partial push's race stays a stated limit, its
  premise corrected, since a pre-push check of the remote tip would close it with no force flag; B24/C9:
  `host-policy-evidence` precedes); 13 corrections cut; 11 deferred to `planning-review-records`, 6 routed, and S6
  left to the Owner's capture `a0b86a2b`. B23 and S15 stayed here and were taken out of entry `796c4af3` in
  `autonomy-levels`' inbound list. The per-finding verification is kept in the run folder under `spec-review-pass-1`
  as `verification.md`.
- **Pass record:** `review/adversarial-pass`, activity `spec-finalization`, number 1, version
  `sha256:a9b5b6384121db46359721452ea8825677d0f91ba428ce41d95659bd4d76132d`. It binds the stored versions after the
  split and the two folds, which its report names as changes the Owner approved between reviews; the reviewed copies
  are named by hash. Rubric `spec-finalization/spec-review+source-grounding+proportionality+design-audit+carry-forward`,
  digest the SHA-256 of those five files at `3803f2b580`, concatenated in that order.
- **A1's rule, tested first.** The round-4 evaluator already gives every read the comparison's whole difference
  (`assess` in `round-4-probes.py`), and all 64 rows hold under that rule; `chain` reads only `A finalfix`. In A1's
  history the narrowed rule hands the fix's read `A correction` only and the loss leaves the next comparison; the
  restored rule hands it `A correction` and `D required`. The answer given to `chunk-scope-binding` (a chunked fix read
  is over whatever range the fix's read is given) needs no correction.
- **A17's investigation.** The moved-head recomputation came in at `34fd9d06c7` (`delivery-native-stack-composition`,
  Task 7.4) for a stack member's rewrite proof; its one test has the recomputed merge base equal to the recorded base,
  where both rules agree. No singleton or Errand case was found; the stack keeps it until the rebuild.
- **Applied** (spec saved at 8:07 am CT): Part 3 removed except D3.4's first rule (now in D1.2); the extraction and the
  reason the rest holds whole (the chunked review) in Boundary and build shape; the advance word removed; stack members
  stated as today until the rebuild; the read-source rule in D2.2; the in-force rule of 7:48 am CT in D1.17 and Rollout;
  and every approved fix and cut. Sources in the run folder under `spec-src`. The author's spec-review of the changed
  footprint grounded each new code claim at source. A second reread, after an advisor check, brought the fix reads in
  D2.6 and D2.7 into line with D1.4 and D2.2, gave a criteria fix both readers where code review runs, held per-group
  approval to the draft's words, worded the pull request's own run as this unit's read (`host-policy-evidence`'s draft
  has no such read), and grounded the hosted-range claim in policy (`hosted-incremental-unsupported`), which sends every
  hosted request at complete coverage whatever an adapter supports. The two predecessor-advance stack rows were run in a
  scratch repository: an unrelated advance keeps the merge base, and taking a member's commit moves it. The fix
  response's changed target (`confirmLocalReviewTarget`'s current target) supplies only the stop's head, so D1.5 is
  unchanged on that path. `review-operation-state-isolation` holds residue isolation through its inbound entries
  `a225ce0c` and `0429c9b8`. The pass record is written at the disposition set's approval. The next look is a fresh
  loop's pass 1 with a fresh cap, given this loop's findings as context.

#### Spec review, loop 2, pass 1 of 2 (2026-12-09)

- **Artifact:** `spec-review-orchestration-right-sizing.md`, sha256
  `32ff5b637e9a22b9e0d873d5e5fd6e4663785786b418530c8562d264fe672dcc`, with the draft as context (sha256
  `a08e48f578ea732575dcc0dad6cb0cb8dc2e9c02962898612630def10e56559a`); both kept in this unit's run folder under
  `spec-review-loop-2-pass-1`, with the four prompts and the launch script.
- **Look:** launched 8:16 am CT. The spec's own partition, as the Owner set it at 9:19 pm CT on 2026-12-08 for the
  first loop: chunk 1A (D1.1 to D1.14), chunk 1B (D1.15 to D1.20) with the frame, and chunk 2 (D2.1 to D2.14), one
  fresh reader each, then one for the seams and the aggregate; Codex gpt-6.2-astra (xhigh), headless on a disposable
  clone at `3803f2b580`. Same rubric as loop 1. Each brief carries the ended loop's 99 findings as raised (title,
  severity, locus and rationale, with no dispositions or destinations) as context, and the Owner's five rulings of
  7:10 am CT as stated limits, the push race's premise corrected. The decisions of 7:53 am CT are not listed, since
  this pass tests them.
- **Cap rule:** at this loop's cap the spec is accepted with a carried list (the Owner, 7:17 am CT).
- **Author correction held for this pass's disposition set** (not applied mid-pass, so the reviewed copy stays the
  stored one): Delivery boundary says a member's fix propagation "has not been read" in `review-fix-continuation.ts`
  and `suffix-rematerialization.ts`. Both were read at source on 2026-12-09: the first imports only the
  `CandidateVerificationApplicability` type and reads no Candidate record, and the second reads none. The sentence
  becomes a statement that neither reads the record (`delivery-rebuild-continuity`'s session read the same at
  `0d68965f6e`).
- **`delivery-rebuild-continuity`'s D1 (8:31 am CT):** this spec states only review's moved-head form in
  `strategy-integration`; that unit writes the general covered-input sentence and sends its wording before either spec
  fixes it. Review's form is the content comparison (D1.3), so base movement alone can end a carry.
- **Result (returned 8:52 am CT).** The seam report holds 75 findings (9 critical, 47 major, 19 minor) and carries all
  58 scoped entries; merging 10 overlaps leaves 65 distinct. Every reviewer probe reproduced when rerun. The
  `frontline-lane-removal` draft was missing from the review clone (it sits under `active/in-flight/`), so the reviewers
  left claims resting on it ungraded; the session checked the three findings that touch it against that draft. Look
  files, by hash: prompts `ffbc50ac9472`, `317fc4480927`, `a048e6fa1db9`, `81673e11637e`; reports `b07452e0f09f`,
  `651a3e85e4b4`, `77d775886c3e`, `56ca2384dff4`; ended-loop findings `9da82d4ac8e9`.
- **Where the material findings land.** Of the 47 distinct critical and major findings, 28 sit on text written by loop
  1's fixes, including 7 of the 8 critical ones; about a quarter of the spec's sentences are new since loop 1. The
  hosted fallback of the read-source rule draws findings in a third consecutive look.
- **Disposition set presented 2026-12-09, 10:03 am CT; approved by the Owner 2026-12-10, 1:19 pm CT ("yes, agreed").**
  It carried 47 fixes, 6 findings carried to the build, 10 rejections and the recommended option of each decision: A1 (a
  hosted pass does not count for a change it was not shown) and B1 (drop the promise that a stack member's records stay
  readable). Decisions the Owner made between the ask and the answer change part of it: no version boundary and older
  records stay readable (12-10, 8:13 am), the Findings, Cuts and Splits rules (8:04 and 8:39 am), and the Candidate
  proof's hole made this unit's (12:53 pm).
- **Applied on that approval** (checkout moved to `5e2698accd` first; every code symbol the spec names was checked there
  again): every approved fix whose facts did not change. A1's local half is in (a local read, a complete pass included,
  is given the comparison's whole difference).
- **Held for a second answer, not applied:** B1 with N7 and N30, since it rested on the dropped boundary; N14, rejected
  for a reason the boundary gave; A1's hosted half with N47, since writing it out showed that a second hosted pass could
  almost never count once base had moved, which the ask had not said; N28 and N37, which rest on state kept on the
  branch; and the six inbound entries. The pass record waits for that answer, since it is create-only.
- **Probe for the hosted half:** nine Git histories in the run folder (`spec-review-loop-2-pass-1/probes/a1-narrow`).
  The test "re-applied onto the tip, the last-read head lands what merging it lands" refuses the four where base's move
  lost or conflicted with reviewed content and passes the five where it did not.
- **Leftover in-flight records, counted 2026-12-10:** 243 in this clone from 96 owners, 94 of them closed.
- **The held items, approved by the Owner 2026-12-10, 1:36 pm CT ("ageed, yes"),** with the four decisions as
  recommended:
    - **A1, narrowed:** a hosted pass counts after a base move unless that move changed something already covered
      (D1.6's fourth condition). N47 follows: closing on the fixes' reads is offered only where they are local.
    - **B, replaced:** older stored records stay readable and no format is raised (Prerequisites, D1.17). N7 and N30 are
      fixed by it, and N14 changes from reject to fix: nothing is added to the in-flight record other checkouts parse.
      The launch is the one new kind, and its registration goes to `main` first as a change of its own.
    - **CUT: state kept on the branch (D1.20).** The shipped CLI refuses such a project, so nothing anyone can run is
      lost, and `cutover-in-repo-removal` removes the arm. N28 and N37 fall away with it.
    - **`664c2c44`:** closed here for a singleton and an Errand, which stop using the Candidate. A stack member's goes
      with the record in `delivery-rebuild-continuity`.
- **The other inbound outcomes** (same approval) are in the draft's table: all six entries folded.
- **Left to the build,** recorded as `reject` under the Findings rule and listed in the spec's Open Questions: N23, N27,
  N66, N67 and N73.
- **Added while writing the approved text, for the fix check and the next ask:**
    - D1.6: a stop given before any pass that has since ended is no earlier starting point, so the complete pass it
      leaves owed is admitted as a first pass is. Without it a project with only hosted sources could never review such
      a change.
    - D1.2: every later read is launched by the same command, since a look counts only where a launch names it.
    - D1.17: a partial Errand's in-flight record needs an owner shape of its own, since `parseCleanupRecord` requires a
      stored owner. The approved text said nothing is added to any look's record. On a project under partial protection,
      an older build in another checkout of the same clone stops its own local review while such a review is pinned.
- **Probe:** today's parser reads a singleton's in-flight record bound to its head, with the request rebuilt by
  `createReviewRequest`, and refuses the same record with one new field (`probes/stored-shapes.mts` in the run folder).
- **Next step, same approval:** the pass record, closing this loop as owner-accepted, then a fix check over every
  section changed since the review. A critical or major problem in the new design is to come back with pass 2
  recommended over carrying it.
- **Pass record:** `review/adversarial-pass`, activity `spec-finalization`, stored number 2 (loop 2's pass 1 of 2),
  version `sha256:2e6bcc6af2a39392bec32afb40431e89e1e73d050a010c7eb4d9989318554fb4`, stop reason owner-accepted. Over
  the 75 entries: 60 fix, 15 reject, none deferred. Neither ask listed fold tags, so the record marks its tags as the
  author's.
- **Fix check, round 1, launched 2026-12-10** on the 1:36 pm CT approval: one fresh reader over every section changed
  since the pass, Codex on a disposable clone at `5e2698accd`, with `frontline-lane-removal`'s and
  `delivery-rebuild-continuity`'s specs and drafts and the stored-records register in the clone. Kept version: sha256
  `d55f288d30771651f4d496c80f1c384b97b8e31d6d430ff59efaee4be50a54e2`; prompt
  `ab81bc28cffc73fc461c180d5b8e21fd3ad63ea11c2043ebef95482c39cfbe87`. Files in the run folder under `spec-fix-check-1`.
- **Fix check, round 1, returned 2:03 pm CT:** 19 findings (1 critical, 15 major, 3 minor), checked at source by the
  author: 18 hold, F1 regraded major (a commit made inside the push command's seconds), and F19 does not hold (under a
  rule requiring a current base the head holds the base tip). F2's correction runs the other way from the reviewer's:
  the narrowed rule stands and the sentences that said every hand-resolved conflict fails it are corrected. Trend: the
  hosted fallback drew findings in a fourth consecutive look (F2, F6, F14) and D1.17's new text drew five (F7, F8, F10,
  F11, F12). Report and proposed set in the run folder under `spec-fix-check-1`.
- **Approved by the Owner 2026-12-10, 2:08 pm CT ("ok, agreed"):** the 18 fixes, F19 accepted, then pass 2 of 2 with the
  pass 1 partition, in place of a second fix-check round. Applied and saved at 2:13 pm CT.
- **Pass 2 of 2, launched 2026-12-10:** four fresh readers as in pass 1, on a disposable clone at `5e2698accd`, each
  given this loop's findings with their approved actions and the Owner's 12-10 decisions as stated limits. Kept version
  and prompts in the run folder under `spec-review-loop-2-pass-2`. At this cap the carried-list rule applies.
- **Pass 2 of 2 returned 2:47 pm CT:** 54 entries (7 critical, 33 major, 14 minor), 52 distinct after two overlaps
  (S7/S17, S6/S30). Checked at source by the author: all hold; S2 and S17 regraded major. Every Git probe reproduced.
  About half sit on text written on 2026-12-10, read as sustained non-convergence.
- **Proposed at 2:51 pm CT, not yet approved:** no further repair round; 50 findings carried in the spec's list with the
  answer the spec's rules give, by chunk, under the cap rule of 2026-12-09, 7:17 am CT; two cuts for the Owner (a stored
  verdict on each re-examined finding, D2.6, draft commitment 9d4c9076; a fix's reader naming criteria, D1.13). Table in
  the run folder under `spec-review-loop-2-pass-2`, `dispositions-proposed.md`.
- **2:54 pm CT:** the Owner asked for `project-manager.ARC`'s input before deciding; the proposal was sent to it for
  review. Nothing is applied and no pass record is written until the Owner answers.
- **2:56 pm CT:** `project-manager.ARC` agreed to carry at the cap with three conditions: stored shapes settled in the
  spec (S24, S41, S23); S48 also in the Delivery boundary; a named test per carried critical. It asked that each cut
  state what it serves and loses, and suggested a trigger to split chunk 2 out if its build review again finds many
  plan-level problems in new places. The revised ask took all of it.
- **The Owner, 3:05 pm CT:** "I approve the cuts but we can absolutely go over the cap", then, on the author's
  recommendation, "yes, write them in and run pass 3". Every answer, both cuts and the PM's conditions go into the
  spec's own sections; pass 3 runs with the same partition, one past the cap. Stop rule set then: a critical in pass 3
  is settled with a fix check of those fixes only; its majors and minors are carried by chunk; no pass 4 unless the
  Owner asks. Cuts: a stored verdict on each finding a fix's read re-examined (D2.6; capture `9d4c9076` from fold to
  part cut); a fix's reader naming the criteria to re-mark (D1.13). Both recorded in Non-Goals.
- **Applied and saved 3:16 pm CT:** 91 edits across the spec's sections; lint clean; projection ready with no files or
  copies; every newly cited symbol present at `5e2698accd`. `arc check increment` selected no check (the spec is a
  stored record outside the tree). Stored spec version `79327032e9c147fe6cbd5dcd28b1ece18adefb59`.
- **Pass record:** pass 2 recorded as `review/adversarial-pass`, activity `spec-finalization`, stored number 3,
  version `sha256:c680f4f2bc670a3a87d7fc286a24ed389b7d5779402c320c67eda33d1f0817d0`; 54 fix, no stop reason. Pass 3's
  record carries the over-limit approval of 3:05 pm CT.
- **Pass 3 (over limit), launched 3:19 pm CT:** four fresh readers, the pass 2 partition, Codex on a disposable clone at
  `5e2698accd`, given pass 2's findings and a change account. Kept copies and prompts in the run folder under
  `spec-review-loop-2-pass-3` (spec sha256 `02174ff4d41631df87c0c3f8f914452a29dfd38e2a194fbfee570b244a9baa6c`).

#### Pass 3's dispositions and the loop's end (2026-12-11)

- **Pass 3 returned 3:51 pm CT on 2026-12-10:** 45 entries (7 critical, 32 major, 6 minor), 41 distinct after four
  overlaps (T13/T2, T8/T24, T17/T25, T27/T10). Checked at source by the author: all hold; the probes reproduced except
  one whose scratch index path failed, whose claim another probe reproduces. Proposal in the run folder under
  `spec-review-loop-2-pass-3`, `dispositions-proposed.md`.
- **The Owner, 8:25 am CT:** approved the fixes but asked to pressure-test advancing with findings still arriving. The
  author's reading, from the three passes' reports: criticals ran 9, 7, 7 and majors 47, 33, 32, so the fall in the
  count was minors; five of pass 3's six distinct criticals sit on text written on 2026-12-10; three causes drew a
  critical in every pass of this loop (the partial Errand's landing push check, credit for content no reader saw after
  a move, the criteria reread after a fix), which working-memory `c61e28de` says to name, and which the 2:51 pm ask of
  2026-12-10 did not. Recommended against a fourth pass and for aimed fixes instead. Fix 2 (the landing's push check)
  was checked at source first: `hooks.pre_push: disabled` stops only the installed hook script, and
  `classifyPushRef` selects a push line whose local ref is the checked-out branch, which a partial Errand's base-branch
  checkout gives.
- **The Owner, 8:45 am CT:** "ok - agreed". Approved: the seven fixes proposed for pass 3 (T1 cut to a refusal, T2/T13,
  T24/T8, T25/T17, T38, T43, T42), plus four findings that fail silently moved from carried to fixed (T3, T7, T14, T15);
  one fix check over those edits and the whole of D1.2; a critical the fix check finds in a fix cuts that mechanism to
  a refusal rather than a second repair, which for the partial Errand's landing moves its review to a unit of its own;
  the other findings carried in the spec with answers marked unreviewed; pass 3 recorded with those as the Owner's
  accepted risk; no fourth pass. T11 (minor) was folded into the T24 rewrite of the same sentence, so 29 are carried.
- **Applied and saved 8:51 am CT:** 35 edits across the spec's sections; lint clean; projection ready with no files and
  no copy for this unit's records; every newly cited symbol present at `5e2698accd`. Stored spec version
  `9ae56db14729ec5d08afabc0cf02b8efd9f3c722`. T1's cut is recorded in Non-Goals.
- **Fix check launched 8:53 am CT:** one fresh reader, Codex on a disposable clone at `5e2698accd`, scoped to the
  change and the whole of D1.2, with the carried list outside it. Kept copies, prompt and change account in the run
  folder under `spec-fix-check-2` (spec sha256 `c4bee653aaa425d3a1b090ecdaf7897cad3cef980224fbf00b407730a4b3b1fb`).
- **Fix check returned 9:12 am CT:** 16 findings (2 critical, 11 major, 3 minor), F1 to F16 in the report's order, all
  held at source at `5e2698accd`; the reviewer's Git probe and its `arc check` probe both reproduced. Both criticals
  share one root: `executeNativeSelectedCheck` runs a native check in the live checkout and reads its declaration there,
  and the result's `tree` names what was selected, not what the check read. F1 hit the partial landing's push checks (a
  deleted working declaration gives "none declared", exit 0); F2 the merge gate (an edit during the gate, or one
  `assume-unchanged` hides, passes with the head's tree). F3 and F10 hit the extended read (a base merge's own
  resolution still credited unread; the rebase arm forced an uncounted complete pass), the fourth look on credit for
  unread content. Proposal in the run folder under `spec-fix-check-2`, `dispositions-proposed.md`.
- **The Owner, 10:38 am CT:** "get the PM's read first, but provisionally: yes (about the cuts/stop rule)".
  project-manager.ARC's read (10:42 am CT): the split passes the route-out and split lines, with the loss stated for
  every new install, since the shipped default is `branch.protection: partial`; the new unit should own commit-bound
  checks in general, which gives the merge gate's limit its route to closing; the guard line names that without required
  pull-request checks base's run is the only guard; the masked case may stand as Accept only with its weighing written
  out, including whether it is worse than today; F11's and F12's shapes go in the stored-shapes table. The Owner settled
  the default in project-manager.ARC at 11:23 am CT ("agreed as recommended, yes"): the prerelease keeps `partial`, so
  `partial-errand-review` stays P2.
- **The Owner, 11:23 am CT:** "yes, agreed". Approved: the partial Errand's review moves to a new planned unit,
  `partial-errand-review` (P2, Heavy, cohort `review-right-sizing`, Depends On this unit, its Purpose widened to
  commit-bound checks the merge gate adopts), with the cohort record's posture line re-pointed; the merge gate's
  remaining window stated as a limit that unit closes; the masked-change read cut back and the case accepted with its
  weighing (worse than today, near never); ten one-line fixes (F4, F5, F6, F7, F9, F11, F12, F13, F15, F16), F11's and
  F12's shapes in the stored-shapes table; F8 moot with the split; pass 3 recorded; then the post-settle reread before
  Gate 1. F7's cost as asked ("a failed run read as cancelled") is the reverse of the probe: the older attester writes
  its own outcome over a marked cancel, so a cancelled look can end as that build's failure; the spec states it that
  way.
- **Applied and saved 11:31 am CT:** 68 edits across the spec's sections, D1.16 removed and D1.17 to D1.19 renumbered
  D1.16 to D1.18, success criterion 12 removed and 13 to 26 renumbered, criterion 2 now holding a partial Errand's
  landing unchanged; lint clean; projection ready with no files or copies; stored spec version
  `881c731a9106756c3faf73419c268df4276b6958`. The split is recorded in Non-Goals, the masked case in D1.9's first limit,
  and the extended read in Alternatives.
- **`partial-errand-review` minted** as planned, P2, Heavy, cohort `review-right-sizing`, Depends On this unit, with a
  seeded draft holding D1.16 as it stood, the partial push's window, the four alternatives, and the refusals, rows,
  named test, success criteria and unreviewed answers that moved (T16, T21); the cohort record's posture line names it,
  with the 11:23 decision beside the 2026-12-08 "not intended", and a member line was added. Saved as store version
  `f600f22239070a263450e23cd23fdee7f425e974`. project-manager.ARC told, to rank it.
- **Pass record:** pass 3 recorded as `review/adversarial-pass`, activity `spec-finalization`, stored number 4, version
  `sha256:b43d74ca61285804145143874210d361174914992369a3dbe99e836ff54cbecf`; over-cap approval of 2026-12-10, 3:05 pm
  CT; stop reason `owner-accepted`; 11 fix, 5 defer (moved to `partial-errand-review`), 29 reject (T3 accepted; 28 IDs,
  26 distinct, left to the build with unreviewed answers). Pass 3 had 40 distinct findings after five overlaps (T6/T39
  too), not the 41 noted above.

#### Gates and finalize (2026-12-11)

- **The Owner, 11:59 am CT:** "ask the PM about sequencing - host policy evidence isn't something it knowsa bout I don't
  think or we'd have started it already, and we laready have a lot active". project-manager.ARC's read (12:01 pm CT):
  option (b), failing closed; `host-policy-evidence` goes into the next batch's admission order rather than this unit's
  Depends On, since it has only a direction and six units are active, and taking only its required-check distinction
  would split one host-read design. The Owner placed it second in that order (12:01 pm CT, in project-manager.ARC, "ok,
  agreed").
- **Gate 1, the Owner, 12:03 pm CT:** "yes, approved - and yes. let's go through gate 2, then handoff for task gen".
  Option (b) applied: until `host-policy-evidence` lands, an empty required-check rollup with no run at the head gets
  one more read, then the ask says the head's checks have not reported, never none required; the limit names that unit
  as its route to closing (D1.2, Prerequisites, D2.12, a stop row and a named case). Saved as stored spec version
  `ec5c9a8e8e74feefc1b04e4cd737a28dc2163e0f`; lint clean; `arc check increment` 3 passed, 22 not selected; projection
  ready with no files or copies. The post-settle reread ran before Gate 1 over the round's edits (one dropped table line
  restored) and again over (b)'s footprint.
- **`naming-conventions` landed at 12:03 pm CT** (#1511, `a66eed069b`): visible text says "design unit" for "work unit",
  and the lifecycle workflows are under `design-unit-lifecycle/` (`integrate-design-unit.md` and the rest). The spec
  still holds 22 "work unit" mentions and 23 old workflow file names. The Owner agreed (12:27 pm CT) to finalize the
  spec as approved and rename at `generate-tasks`, after the checkout is updated to current `main`, where the new names
  can be grounded; stored values and code identifiers keep their spelling.
- **Gate 2, the Owner, 12:27 pm CT:** "yes, agreed". The draft audit found no binding content outside the spec: the ten
  items the draft carried to the spec are each in it, and its design, boundary, delivery boundary and non-goals are
  crystallized there. Its Evidence, Inbound Sort and Provenance are migrated below as supplemental context; its review
  history was already in these notes and its coordination is the cohort record's. No supplemental files fed the draft.

### Task generation

#### Entry and the skeleton (2026-12-11)

- **Before generating.** The checkout moved to `main` at `a66eed069b`. The spec's old names were renamed as agreed at
  Gate 2: 23 visible "work unit" mentions to "design unit", each meaning the heavier type, and 21 lifecycle workflow
  citations to their `design-unit-lifecycle/` names. Two citations name the stored `Current Workflow` value the code
  compares (`sessionTypeAcceptsWorkflow`) or writes (the reopen transition) and read "`prepare-design-unit` (stored as
  `prepare-work-unit`)". Every other document and section the spec cites exists on `main` under its name. Wording
  only, so no spec review ran; saved as store state `57e438b6`. The inbound check was clear.
- **The open dependency, the Owner, 12:55 pm CT:** "yes, agreed" to generating the whole list now although
  `frontline-lane-removal` has not landed. Phase 1, the Git comparison, touches nothing that removal changes and is
  grounded against `main`. Every later phase edits review-gate files the removal also edits, so Task 2.1 merges `main`
  once it holds the removal and re-grounds Phases 2 to 7 against it.
- **Depth and Class.** One scale read: about 6,100 lines naming Candidate state across 341 source and test files, the
  review-gate runtime, and seven workflows and methods' text. Level `high`; `Class` stays `Heavy`.
- **The launch kind's registration, the Owner, 12:59 pm CT:** "ok, agreed" to an Errand ahead of the unit. Registering
  a kind is one create-only `atRef` entry in `src/lib/store/registry.ts`, with no content schema, and a design unit
  lands as one pull request, so the registration cannot be one of its phases. Captured to the personal inbox as
  `11c13ddb`; Task 2.1 starts Phase 2 from a `main` that holds it, and its name is the one the unit uses.
- **Segments.** Phase 1 `layer` (chunk 1A's comparison); Phases 2 to 3 `layer` (chunk 1A's runtime, see § Grounding
  audit); Phase 4 `layer` (chunk 1B); Phases 5 to 7 `slice` (chunk 2). No delivery plan: chunks are review boundaries
  and delivery is paused.
- **Proportionality and boundary fit.** The skeleton composes the spec's settled design and adds no mechanism:
  `proportionate`. The boundary decision recorded at the spec's review stands, with no new evidence against it.

#### Content fill (2026-12-11)

- The four limits' rows sit with the comparison (Task 1.1) and the hosted conditions (Task 1.4), not in a task of
  their own.
- Tests asserting Candidate state are rewritten or deleted in the commit that removes the behavior they cover (Task
  4.1), so each commit's gate passes; there is no separate test sweep. Suite time limits are re-derived once, at Task
  6.6.c, over every review or candidate suite the unit rewrote or added.
- Session start and recovery's routing is its own task (6.4), apart from the workflow text (7.1).
- A clean criteria read returned after publication has its record written when it returns, before the archive (Task
  2.4's writer, Task 6.2.b's ask); the spec states it since the grounding audit.

#### Grounding audit (2026-12-14)

- **Phase 1, the Owner, 7:47 am CT:** "yes, agreed" to all thirteen dispositions as recommended.
- **Phases 2 and 3, the Owner, 8:02 am CT:** "yes - agreed; no notes, agreed as proposed", to all of the following.
- **Phases 2 to 3 are a `layer`.** On Phase 3's build the Candidate still gates publication
  (`publishCandidateWithReviewBoundary`) and the checkpoint (`candidate-missing`), and the asks, fix reads and workflows
  come in Phases 5 to 7, so that build cannot run the shipped sequence end to end. The spec asks for that run only to
  qualify chunk 1A to land alone if the unit is split (§ Boundary and build shape), so Task 3.6 runs it only then. The
  pass-number allocator moved from Task 4.2.a to 2.3.c and the launch-named rule to 3.1.a, the read the comparison
  orders became Task 3.1.d, and Phase 4's exit became a scripted CLI landing, the shipped workflows' landing being
  Phase 7's exit.
- **Three spec corrections, in place.** D1.2's launch records a code pass that routing places on the pull request as
  owed there, so a resuming session and closure at the merge read it, and emptying the source list afterwards does not
  drop it. D1.2's clean criteria read returning after publication has its record written when it returns, before the
  archive, since the writer needs an active unit (`resolveCurrentWorkUnit`) and under `with-integration` the archive
  comes before the checkpoint. D2.6's fix read is worded as D1.8 words it. A spec review of the changed text added two
  follow-ups: an Errand with a code pass owed on the pull request records a launch, and D2.9's write point. The
  proposed answer for the criteria record left Open Questions.
- **Readings confirmed, no spec change.** A stop that ended holds again wherever what would land is once more what it
  accepted, until a later starting point replaces it (D1.3's fresh comparison from D1.4's latest starting point). The
  request ID is computed before admission once the allocator gives a pass above every stored attempt (D1.16). A
  criteria read ends at the ask that writes its record, and the act that ask approves needs the record (D1.2).
- **Phases 4 to 7, the Owner, 9:17 am CT:** "yes - agreed as proposed", to all of the following. "No notes" at 8:02 am
  CT was read as no further comments, so these sections were written.
- **Spec decisions, made in place.**
    - D1.2: the code pass owed on the pull request names the sources routing chose, as a design unit's stored hosted
      reservation keeps its sources today (`reservation.sources`), and runs on them after the list is emptied, or an
      accepted stop ends it.
    - D2.6: promotion accepts a full Errand awaiting its merge, since a hosted pass after publication can draw a fix
      that grows (`promoteOrdinaryErrand` accepts only an open one today); its pull request closes and the promoted
      unit opens its own.
    - D2.7 and D1.16: the Owner's decision on a recurring cause is stored in the approved disposition record beside the
      `cause` key, so a later session reads the restart.
    - D2.8: the cancel mark applies to a singleton and an Errand; a stack member keeps today's cancel until the
      rebuild, as the Delivery boundary and D1.16 have it. The spec review scoped D2.8's opening and success criterion
      13 to match, and the task list's criterion with them.
    - D1.16: an older CLI stopped on a newer record named only restoring it (`decodeStoredReviewRecord`); Errand
      `11c13ddb` adds updating the CLI beside it, and the proposed answer left Open Questions.
    - D2.1: as today, a host failure while the repository is being found gives a local-only target, and one after
      blocks (`resolveLocalPolicyTarget`, `resolveChangeRequest`).
    - Wording: D1.16's scope claim (`projectFixConsequence` reads a `full` scope today), D2.2's closure wording as D1.7
      words it, and the Throughline's step 3 and D1.13 reworded from "the fix's range".
- **Task list.** The Errand's carry moved to Task 3.1.b, which already replaces the proof it calls; Task 4.1.f (4.1.e
  until the task-list review's fixes) keeps the Candidate proof's removal, and Task 4.1.g (then 4.1.f) is the scripted
  landing Phase 4's exit names. A singleton's own verification runs through the new first workflow (Task 7.1.c), since
  it has no `arc attest` after Phase 4.
- **#1521 (merged 9:13 am CT).** project-manager.ARC asked whether D2.5 needs a machine count of accepted findings. It
  does not: an accepted or left-to-the-build finding is a `reject` whose action says which, and D2.13's origin counts
  are the session's reading. `review-triage` and `planning-review` now carry the findings rule, so Task 7.3.b leaves
  their text standing.
- **#1561 (merged 2026-12-18, 10:50 am CT, `fc3ff6405b`).** The finding-trigger rule landed in `review-triage`'s
  "Before proposing a valid finding's disposition" block and its narrative's `recommendation` bullet, and in
  `planning-review` § Findings and pass record. Task 7.3.b edits other parts of `review-triage`: merge this text from
  `main` and leave it standing. Its rule names a contrived finding's `reject` "Won't fix:", meaning never, and a valid
  finding outside the change is deferred to its home rather than marked won't fix (project-manager.ARC, on the Owner's
  word at 7:25 and 7:42 am CT).

#### Held for the re-audit

Detail from the grounding audit of Phases 2 to 7 at `a66eed069b`, on code `frontline-lane-removal` rewrites. Task
2.1.b folds each item into its task against the merged code.

- **The removal's renames and moves.**
    - `resolveConfiguredLanePolicy` loses its `preferences` input and `parseReviewSourceIds` moves into
      `lane-policy-config.ts`, reaching `resolveHostedProgressContext`, hosted admission, local prepare, lane-read
      composition, Errand status and response routing.
    - `resolveReviewPolicy` drops its frontline activation, phase and action branches. `deriveLocalReviewTarget` loses
      its frontline-materialization caller, and `resolveLocalPolicyTarget` its native frontline judgment caller.
    - `readNativeApprovedFixPassJudgment` moves from `native-frontline-window.ts` to
      `runtime/native-approved-fix-pass.ts` for pre-publication owner judgments and saved grants.
    - `composePrePublicationReviewRequest` loses its frontline judgments and branch; `selectDeliveryReviewMember` keeps
      its ordered walk and final-member selection. `FrontlineResponseBindingSchema` becomes
      `DeliveryMemberBindingSchema` with the `responseBinding` wire field kept. `FrontlineResolveRequestSchema` and
      `BoundFrontlineResponseBindingSchema` move behind tolerant readers with the old admission and outcome bindings.
      `composeCandidateResponseConfirmation` and the live confirmation action go, so the lineage-to-closure callers
      change. Task 3.2's bridge is the standard request, and the interim Owner stop stays a standard `--lanes` judgment
      until it lands.
    - `frontlineRetryContract` goes; `consumedRetryContract` (`core/conditional-retry-contract.ts`) and
      `authorizedRetryContract` (`lib/store/kinds/review/outcome/set-rules.ts`) compare local attempts only. Launch,
      replay, closure and held-pass work cites the post-removal rules, with tolerated stored frontline records apart
      from the live reader.
    - Kept as history: the evidence union's `candidate-member` arm with its frontline-bound disposition, the decision
      schema's `lane-skip`, and the operation-state schema's frontline binding. Name which live writer and historical
      decoder each new variant touches, run fixtures through ordinary reads, and refresh `invalidAdditionalPassReason`'s
      lane parameter and callers.
- **Task 2.2's callers.** New admission (local prepare, which can derive from supplied coordinates), explicit-target
  validation (`assertLocalReviewTargetBase`), lane and status reads and response composition, which re-derive
  indirectly (`respond-composition.ts`, `lane-read-composition.ts`), and post-fix proof. Recorded delivery coordinates
  already bypass checkout derivation and stay; a correction target's dirt check is treated apart. Coverage reaches
  prepare, attest and retry, and explicit coordinates.
- **Task 2.4's recorder.** `recordApprovedAdversarialPass` discovers ownership, `HEAD` and artifact versions on each
  call and assigns the next global pass number. Layered parts live in `work-item/companion`, and today's criteria pass
  takes the strict single-spec shape. Define the launch lookup, the single-spec and paired-companion selectors, keep
  legacy and stack shapes, and refuse a cross-owner or wrong-launch reference.
- **Task 2.5's lookup and lock order.** The owner index locks and looks up by request terms before context selection
  (`hosted-request-owner-index.ts`); the admission ID holds runtime facts, the logical pass and the actor included
  (`hostedAdmissionId`). Name the stable retry reference, and say how an immutable launch is replayed or superseded
  when its head or base changed before its first admission. Keep stack and legacy request parsing.
- **Task 2.5's sealed result.** `createHostedSealedResult` builds a strict digest preimage, `readHostedAwaitReplay`
  rebuilds a clean or findings envelope, `recordHostedAwaitAttempt` advances a pending attempt on a terminal outcome,
  and consumers derive lane decisions from clean or findings and effective coverage (`hosted-reservation-discharge.ts`).
  Trace the receipt's outcome, the observation state, metering and coverage apart through each of them.
- **Task 2.6.a's reuse.** The declared check runner skips the lookup for a null key or a forced run and returns the
  invocation's own `tree` and verification summary (`handlers/check/run.ts`). A fresh, unforced merge-gate request may
  reuse eligible matching passes, and the returned verification passes and names the approved head's tree.
- **Task 3.1's proof readers.** `analyzeBaseOverlap` feeds `classifyBaseMovement` (`base-distance.ts`), and the
  integration's final plans consume overlap. The earlier-review proof is read in Candidate selection
  (`handlers/candidate.ts`), delivery execution, Errand status (`status-errand.ts`), correction composition
  (`local-review-coverage-selection.ts`) and the Errand merge (`errand-merge-composition.ts`).
- **Task 3.3's readers.** `liveExtraPasses` selects exact head-and-count grants (`native-extra-pass-reach.ts`), and
  `invalidAdditionalPassReason` also requires a converged predecessor; `laneSubjectOwnerMatches` gives an owner
  independent of the head.
- **Task 3.5's readers.** `status-composition.ts` resolves an exact open request first, `classifyCandidates` tells an
  open pull request at an older head from a reusable exact request (`change-request.ts`), and `matchingOrdinaryErrand`
  validates the repository and branch.
- **Two narrower premises.** `readDurableHostedRequestReplay` returns `null` once progress counts more passes than the
  indexed admission, and ambiguity for some missing or mismatched owners; the old index can replace a completed
  reservation with a higher pass. `consumeOwnerAcceptedTerminus` drops a relayed field, and stored native termination
  has its own reach and withdrawal logic (`native-terminus.ts`). Test the original request's replay after a newer one,
  and the stop's authority after the Candidate advances.
- **Phase 4 against the removal.** Live `candidate-response-confirmation` composition and confirmation go while saved
  plans stay readable (`lineage-review-composition.ts`); `attestCandidate`'s re-root guard becomes standard-only; the
  pre-publication `responseBinding` survives through `DeliveryMemberBindingSchema`, with the ordered delivery walk and
  `savedScopeExamined` kept. Errand status's `resolveConfiguredLanePolicy` call loses `preferences`, and whole-set
  retry validation loses `frontlineRetryContract`. Recount the common-directory lock's callers once frontline
  execution goes (`frontline-run-composition.ts`). In-flight records keep `frontline-run` and an attempt's `frontline`
  binding, evidence its `frontlineBinding` and `candidate-member`, and the published boundary union its two versions,
  as history parsed apart from live dispatch.
- **Task 4.2's inventory.** Where older Candidate lineages enter a singleton's owner-wide inventory for disclosure and
  numbering (`readOperationSnapshot` in `in-flight-state-store.ts`, `readUnreviewedErrandHead`).
- **Task 4.4's namespaces.** Native execution filenames encode a UID and an operation (`in-flight-state-store.ts`);
  older operation and evidence files live in their own namespaces (`operation-state-store.ts`,
  `disposition-record-store.ts`); source descriptors are keyed by source identity for reuse (`source-store.ts`).
  Terminal handlers split named teardown from branch and husk cleanup (`handlers/lifecycle.ts`), and a full Errand's
  exits from a partial one's (`handlers/errand.ts`). Name the ownership evidence needed to delete an older record or a
  shared descriptor.
- **Phases 5 and 6 against the removal.** `resolveReviewPolicy` and its request and result union,
  `REVIEW_SOURCE_CAPABILITIES`, `resolveConfiguredLanePolicy`, `bindReviewPolicyEvidence` and the standard Errand
  callers lose their frontline arms, and `run-errand`'s lane orchestration is rewritten; the default `frontlineActive`
  compatibility field stays. `respond-command` loses its frontline binding and projection and changes replay
  comparison. `incrementalBasis`'s module, `buildIncrementalCorrectionScope`, `resolveCoverageChain`,
  `deriveVerifiedTerminalSignal`, `projectHostedReservationDischarge`, `readLaneProgressAcrossLineage`, its pass counter
  and the supersession module around `inheritedCandidateOwner` lose frontline guards. Re-ground the no-task and
  private-plan routes against the surviving lifecycle names.
- **Task 5.2.a's disclosure.** A run refused because its evaluator received the author's reasoning writes nothing and
  is told from a cancel.
- **Task 6.1's inventory.** `changeRequestContinuation` has the caller rebuild the request by vehicle and pass count;
  `respond-command` has distinct proposal, approval, fix and replay inputs; remedies already carry argv, sometimes with
  a payload. Pin stdout and JSON, stale and replay behavior, and a resumable wait apart from a terminal result, and
  keep the exempt Errand entry composed by hand while `review-request-contracts` is absent.
- **Task 6.2.b's readers.** `readLaneProgressAcrossLineage` returns current-head `attempts` and can surface one
  `historicalAttempt`; `inheritedCandidateOwner` filters its three named outcomes only with off-branch state. Test a
  readable earlier receipt, a missing one and unreadable history on the ordinary ask paths.
- **Phase 7 against the removal and `main`.** The removal rewrites `run-errand`, `code-review`, `review-chunking`,
  `review-model`, `review-triage`, `review-response`, `disposition-report` and `adversarial-review`, deletes
  `code-review-frontline`, its registry entry and `coderabbit-cli`, and changes `prepare-design-unit`,
  `integrate-design-unit`, `process-task-loop.template.md` and `strategy-session-operations`. Both `arc-config.yml`
  copies lose `review.frontline_sources` and `review.frontline_max_passes`. #1521 changed `review-triage`,
  `planning-review` and `adversarial-review` after `a66eed069b`, so `adversarial-review`'s recorded size is read again.

#### Proposed answers

The spec carries these to the build as proposed answers (§ Open Questions): each is checked against the code before
its task builds on it, and a correction that changes the design goes through `amend-design`. Task 2.1.b checks those
of Phases 2 to 7 against the merged code.

| Proposed answer                                         | Decision           | Task           |
| ------------------------------------------------------- | ------------------ | -------------- |
| A plain forward base edit that spends a hosted pass     | D1.6               | 1.4.c          |
| A stop whose head can no longer be recovered            | D1.3, D1.11        | 1.3.b          |
| The fourth condition's exempt paths                     | D1.6               | 1.4.a          |
| A launch interrupted before its local attempt exists    | D1.2               | 2.3.c          |
| The Errand in D1.15's inventory                         | D1.15              | 4.1.f          |
| A private delivery plan and D2.4's changed default      | Delivery boundary  | 6.2.a          |
| A criteria fix with no reader after its approval        | D1.2, D1.7         | 5.1.b          |
| Which reader reads a fix on a hosted-first project      | D1.13, D2.2        | 5.1.b          |
| Reuse of the merge gate's pass                          | Performance        | 5.3.b          |
| The throughline's fix read                              | Throughline        | 7.4.b, 7.5.a   |
| ADR-029's item 5                                        | ADRs               | 7.5.b          |
| A promoted full Errand's pull request                   | D2.6, D2.12        | 5.3.c, 6.2.a   |
| A fix after publication beyond an erratum (cut by A7)   | D2.11              | 6.3.c          |
| The minutes of a duplicate new-head check               | D2.14              | 6.5            |
| SC5's fixture                                           | Testing            | 6.6.b          |
| A hosted finding that repeats a local one               | D2.6               | 5.3.a          |
| § Disposition-Approval Release, scoped to the vehicle   | Shipped text       | 7.1.c          |
| What the verification task holds                        | D2.1, D2.2         | 7.1.a          |
| How often an approved reader is lost (not measured)     | D2.5               | 5.2.c          |
| The lifecycle references                                | Shipped text       | 7.1.c          |
| A cancel's two steps                                    | D2.8               | 5.5            |
| The ask after an amendment at a fixed head              | D1.2, D2.2         | 5.2.a          |
| `code-review` § Stop line and § Errand stop             | Shipped text       | 7.3.a          |

Task 2.1.b checked Phases 2 to 7's answers against the merged code (2026-12-17). It refined "A launch interrupted before
its local attempt exists": only an admitting command admits the named request, and only where the base tip and head the
launch recorded are unchanged; otherwise a new launch supersedes it, never admitted. The request ID cannot show that,
since its target holds the merge base and not the tip.

#### Coordination outside the task list

Routing across units is planning work and stays out of the task list.

- **At activation:** add D1.16's stored-shape rows to the `state-storage` cohort's storage-coupling register. Added
  2026-12-16 at Phase 2's entry (the Owner, 2:33 pm CT): twelve rows, one per row of D1.16's table, all `open`.
- **The rule files.** Task 7.4.a's edits to `DEV-RULES.ARC` and `DEV-RULES.PROJECT` go through the owner of their
  rewrite. That owner is unsettled: the only candidate found, `rules-restructure`, is planned and not in flight. Settle
  it at activation. Settled 2026-12-16 (the Owner, 2:33 pm CT): this unit makes the edits itself.
- **At landing:** propose retiring the seven interim working-memory rules the design replaces (`438cc21a`, `6f4872a6`,
  `a5444d78`, `c61e28de`, `d7a97cf9`, `fc589155`, `51581735`).

#### Task-list review, pass 1 of 2 (2026-12-14)

- **`main` first.** At the Owner's word (9:33 am CT, "but let's bring in main first"), the checkout moved from
  `a66eed069b` to `ed04be855a`, eight merged pull requests later, before the reviewer's clone was made. Two touch this
  plan, and Task 2.1.b's re-audit takes both: #1521's text in `review-triage`, `planning-review` and
  `adversarial-review`, and the Errand close and abandon code Task 4.4 cites. The unsaved spec, task list and notes are
  ignored by Git and were not touched.
- **Offer.** The independent pass was recommended at `Heavy` after a clean final suite-coherence pass; the Owner,
  9:33 am CT: "yes, let's run it".
- **Look:** one fresh whole-target reviewer, Codex gpt-6.3-astra (xhigh), headless on a push-disabled disposable clone
  detached at `ed04be855a`, with the spec, task list and notes copied in beside `frontline-lane-removal`'s spec; 929 s.
  It loaded no session files and could not read the store.
- **Rubric:** `task-audit` at full depth over the spec and the finished list, the spec's coverage, the segments'
  sequence, and `strategy-task-list-formatting` with `generate-tasks`' pre-save checklist. Fold verification on.
- **Kept versions,** in the run folder under `tasks-review-pass-1/kept/`: the task list sha256
  `b3601fae2ab83a191962eef952600c5de2f40972626a0f7a902877913a758bcc`, the spec
  `f21a5509a9fedcccb30a0cc2d001cc0814005b4af22d16cf6625c6ded138cce7` and the notes
  `b818d23bd1d5872f76441a5a369b9e463384fcaafbbc4bd7d83bf59af12b2637`. Look files under `look-files/`: the prompt
  `64db7d057e3131d701c28c32dd415c8e5ce59c8f124281a64390477614b23df7.md` and the report
  `49d52e06167e34ed0665cf76178f0587e410187267acf6a0457f3337760e48c9.md`. The reviewer's Git probe for F12 is kept
  under `tasks-review-pass-1/review-probes/`.
- **Result:** 14 major and 5 minor, all 19 supported at source by the author. F1 to F6, F10, F15 and F16 sit in text
  written at the grounding audit's folds.
- **Dispositions:** all 19 fixes, the Owner, 10:16 am CT: "agreed as recommended, and yes, the fix check". F14, a spec
  decision, adds ambiguous hosted delivery during a fix's read to SC3 and D2.5. The ask listed no fold tags, so the
  tags are the author's: F14 new design, proportionate since it aligns the criterion with `DEV-RULES.ARC`
  § Review-Increment Invariant, which already returns a round on ambiguous host state, and adds no mechanism; the rest
  local corrections.
- **Next pass:** the Owner, same answer: "once the fix checks settle I still say let's do another full pass". Pass 2,
  at the cap of 2, is the conditional next-pass decision, pending until the fix check resolves.
- **Pass record:** `review/adversarial-pass`, activity `task-generation`, number 1, version
  `sha256:1a99e47f2be121d2b7b92b0eed903143d87d551ad3a86847638dc441825a2c14`, written at the approval and before any
  fix. It binds the stored versions, which predate the grounding audit's folds, and its report names the kept copies by
  hash. Rubric `task-generation/task-audit+task-list-formatting+generate-tasks-finalize`, digest the SHA-256 of those
  three files at `ed04be855a`, concatenated in that order.
- **Applied:**
    - F1: new Task 4.1.c, a singleton's publication boundary without a Candidate (its version, the claim, the replay,
      the write guard and a Shipped unit's refresh), ahead of the removals; Tasks 4.1.c to 4.1.f became 4.1.d to 4.1.g,
      and Tasks 4.2.c and 6.4 lost what moved.
    - F2: Phase 3's exit and Task 3.6 gate an Errand at `arc review resolve` and `arc errand merge` (Task 3.1.c), and
      Task 6.2.a's verb runs closure and the comparison before it opens the change request.
    - F3: Task 4.2.c tolerates a set without `proposedVerification`; Task 5.3.b switches the writer and every reader
      together.
    - F4: Task 5.3.c keeps the transfer and the retirement; Task 6.2.a opens the promoted unit's change request.
    - F5 to F7: Task 2.3.c. A request never admitted also has no ended outcome; a fresh look or redo takes a new pass
      number while a replacement or retry keeps its pass, and the readers that took the pass for the count read them
      apart; the launch names the criteria fixes it witnesses, and Tasks 1.3.b and 3.2.a take a criteria fix's head
      from it.
    - F8: Task 3.2.b. F9: Task 5.4.a. F10: Tasks 4.1.c, 6.4, 7.1.b and 7.6. F11: Task 3.5's note and Task 7.1.a. F12:
      Task 3.1.d. F13: Tasks 6.3.b and 7.1.b. F14: SC3 in both files, D2.5, and the proposed answer removed from the
      spec and the table above. F15: Task 4.4. F16: Task 4.2.c. F17: Task 3.1.a. F18: Task 3.4.a. F19: Tasks 2.2, 2.4,
      3.3, 3.6, 4.4, 5.5, 6.4, 6.5, 7.2 and 7.6, seven of their bullets rewrapped to 120 columns.
- **Spec review of F14's change** (the author): D2.5, SC3 in both files and Task 5.2.c give the same reasons; the cited
  rule holds the return on ambiguous host state; the stop table and the list of stops at every level name no re-ask
  reasons, so nothing else changes. Clean.
- **Fix check, round 1, launched 10:28 am CT** on the 10:16 am CT approval: one fresh reader, Codex gpt-6.2-sol (xhigh),
  headless on a push-disabled disposable clone at `ed04be855a` holding both versions of the task list, spec and notes,
  pass 1's report and `frontline-lane-removal`'s spec. Settled versions kept under `tasks-fix-check-1/kept/`: the task
  list sha256 `966fcbe7636670f4f5728ad872729a80bc0fb93bb1f052b881c14b277a1c0361`, the spec
  `0103f947f8e12137fdba5e145996da384d0166dc67a7dcb7eec502cf86f9f0e5` and the notes
  `491c8dd4a89c165bb75fb81697ae1c6849919847e3c114e79155499f675c122e`; prompt
  `0f1359e93be6be9ce5d9a310fa5c1a8e7046a300bca668b2218ec7a40a3185f9.md` under `look-files/`.
- **Fix check, round 1, returned 10:36 am CT:** 503 s; 10 major and 3 minor (R1 to R13), all supported at source by the
  author; the report names its runner independent and holds F4, F10, F14 to F16, F18 and F19. Report
  `94a91f26460cb34301ef0f396a87455a333dc3bb8e37b081cce47156221f99fb.md` under `look-files/`. Every finding is a pass-1
  fix left incomplete or overreaching; none raised new design, so the round's answer is another round and not re-entry.
- **Round 1's dispositions,** the Owner, 10:41 am CT, "yes, agreed": 13 fixes as proposed, R7 as recommended, and a
  second round. Tags are the author's: R7 new design, the rest local corrections. R7: the launch at a criteria fix's
  head is the record that ties the fix to it, and the one assertion in D1.5 and § Authority and trust covers that launch
  beside a code fix's response record; the alternative, a performed-response record for criteria fixes, adds a record
  the criteria read has no other use for.
- **Applied:** R1 Task 4.1.c (pre-publication writes the new version's readiness; built before Tasks 4.1.d to 4.1.g); R2
  the Task list entry in § Grounding audit; R3 Tasks 4.1.g and 6.2.a; R4 Tasks 4.2.c and 5.3.b; R5 the spec's proposed
  answer on an interrupted launch; R6 Task 2.3.c; R7 D1.2, D1.5, D1.16's launch row and § Authority and trust; R8 Task
  3.2.b; R9 Task 5.4.a; R10 Tasks 6.4 and 7.1.b; R11 Task 3.1.d; R12 Task 7.1.a; R13 Task 3.1.a.
- **Spec review of R5's and R7's change** (the author): the head's authority reads the same in D1.2, D1.5, § Authority
  and trust and Tasks 1.3.b, 2.3.c and 3.2.a; "it never types a head" holds, since the launch takes its head from the
  sizing and the session names only the fixes; the launch still holds a binding and no result. Clean.
- **Fix check, round 2, launched 10:43 am CT** on the 10:41 am CT approval: Codex gpt-6.2-sol (xhigh) on a fresh
  disposable clone at `ed04be855a` holding round 1's reviewed versions and the settled ones, round 1's report and pass
  1's report as context. Settled versions under `tasks-fix-check-2/kept/`: the task list sha256
  `df8aeadcc1e10514352da879774731c19eae47712840678aeb2fa0fde75d41b7`, the spec
  `8fd1d865b1789e78f36d533910b6729031639ca8340400b4b948db3c55b68a6a` and the notes
  `859869ae6946ed547dab7dffc8c61db403fdfeb59e7e4fa3a83f2c71e5ffce5b`; prompt
  `ad841b8315a7261075bec2be7382426bad617e65e13b12b942b9ab951343bdf3.md` under `look-files/`.
- **Fix check, round 2, returned 10:52 am CT:** 527 s; 4 major and 1 minor (S1 to S5), all supported at source by the
  author. Report `f255491f84e57218e62c214cce5a8421d27805d327ca895d9ed8ded94503d6b2.md` under `look-files/`. Its runner
  is `separation-failure`: the settled notes it was given held the author's spec review of R5 and R7 and the reasons for
  R7.
- **Runner labels, the Owner, 10:57 am CT** ("yes to all - no repeat needed. agreed as recommended"): rounds 1 and 2
  count, accepted with this note. What reached each reviewer: round 2's notes held the author's clean spec review of R5
  and R7 and round 1's disposition reasons; round 1's held the author's clean spec review of F14 and its
  proportionality reasons; pass 1's held the grounding audit's decisions and reasons and the earlier stages' review
  history. Pass 1 and round 1 labeled themselves independent and round 2 separation-failure; by the facts all three had
  author reasoning in view, and the labels stay as given with this note. From round 3 on, every look gets only the
  notes' § Held for the re-audit, § Proposed answers and § Coordination outside the task list, both versions cut the
  same way.
- **Recurring places.** All four majors are the third look at one place each: the scope fields (F3, R4, S2), pass
  numbering (F6, R6, S3), a criteria fix's head (F7, R7, S4) and a stop with a pending look (F8, R8, S5). They went to
  the Owner as a design question before another round. Tag correction: F7 and F8 each added a rule beyond its finding
  and are new design, not the local corrections pass 1's create-only record names; round 1's line that none raised new
  design held only for the others.
- **Round 2's dispositions,** same approval: S1 to S5 as proposed. S4 takes option A: the launch keeps vouching for a
  criteria fix's head, and a later launch takes its head from a sizing at that head, over a performed-response record
  for criteria fixes. The return to shaping for S4's place was offered with a recommendation to decline, and declined.
  A round 3 fix check follows, and pass 2 once a counted round is clean on these four places. Tags are the author's: S4
  new design; S2 and S3 local corrections, an inventory in place of hand-made lists; S5 removes R8's added state and
  returns to the spec's rule; S1 local.
- **Applied:** S1 Task 4.1.c's citation; S2 Tasks 4.2.c (an inventory of eighteen files and the tolerance over every
  singleton and Errand site) and 5.3.b; S3 Task 2.3.c (an inventory of about twenty sites, tested from the command entry
  points); S4 D1.2's later-launch sentence and Task 2.3.b, whose first refusal now names the walk's launch; S5 Task
  3.2.b.
- **Spec review of S4's change** (the author): D1.2's sentence agrees with D1.13's re-marking table, D1.11's acceptance
  of unconfirmed criteria and Task 6.1.b's sizing after a fix. Clean.
- **Fix check, round 3, launched 11:00 am CT** on the 10:57 am CT approval: Codex gpt-6.2-sol (xhigh) on a fresh
  disposable clone at `ed04be855a` holding round 2's reviewed and the settled task list and spec, both versions of the
  notes cut to the three sections, and the three earlier reports as context. Settled versions under
  `tasks-fix-check-3/kept/`: the task list sha256 `c165e39bd102f38cbf1e10c8a51e4582605868ae64c840b6b8f6054c080c4075`,
  the spec `05b94cc8dcaeb4ce920f0dca21e298c9bdfd0f22fc2575880e507e8f5b5d39e2` and the notes
  `5943613b5fa0b1a7e6c44088fcdaed0c9305e34493786dd8ce736bf3ababcf12`, with the cut copies under
  `tasks-fix-check-3/cut/`; prompt `bf216da081f2227ba88d48e5a73d3ae0e28e1f11328c2978701f1fc5fdea59a2.md` under
  `look-files/`.
- **Fix check, round 3, returned 11:07 am CT:** 451 s; runner independent; 5 major (T1 to T5), all supported at source
  by the author. Report `0a5859772226743e524028b2d05fb7b0e44110b74ad3eade032c3cbe8b8c2916.md` under `look-files/`. S1
  held. All five were on the four recurring places again: the scope fields (T1, a remedy in prose the field-name
  inventory misses; T2, a switch too broad for the legacy digest check), pass numbering (T3, a hosted test placed before
  the index change it needs), a criteria fix's head (T4, sizing again could witness a head past the fixes) and a late
  hosted finding after a stop (T5, no route into an ask once the look has ended).
- **Round 3's dispositions,** the Owner, 11:48 am CT, "yes, agreed": T1 to T5 as proposed. T4: the witnessing launch
  binds the fixes' transition as `consumeFixAuthorization` binds a code fix's, once per approval; what remains is the
  code path's own exposure, the one assertion the stop's ask names. T5: D1.11 narrowed, the next ask shows a later
  hosted finding and the Owner takes it into a new look or leaves it accepted under the stop, over an observation look
  that would record it after the fact. The return to shaping for T4's and T5's places was offered with a recommendation
  to decline, and declined again. A fourth round follows, then pass 2 once a counted round is clean on these places.
  Tags are the author's: T5 new design, narrowing the spec; T1 to T4 local corrections.
- **Inbound `eb55ffd7`** (project-manager.ARC, 11:46 am CT; the Owner's direction of 11:44 am CT to follow the
  project's configuration where ARC is stricter by its own choice). Answered to the PM at 11:47 am CT, sorted here:
    - forced local checks: settled for a singleton and an Errand by D2.6 and D1.2; `verify-design-unit`'s
      `arc check gate merge --force` goes with that workflow, and the Owner approved at 11:48 am CT saying so in Task
      7.1.a;
    - complete re-review after fixes: settled by D2.6's fix reads and D2.7's `full-final` rule;
    - where review's obligation and retrigger come from, and whether a `recommended` review no reader can run is owed:
      routing's, outside this charter, routed by the PM (`local-review-default` owns code review's default). Closure
      here reads whatever routing says is owed, so this unit needs no change.
- **Applied:** T1 Tasks 4.2.c (the prose remedies in the inventory, the moved-head remedy in the tolerance and its
  recovery test) and 5.3.b; T2 Task 5.3.b (live policy only; the integrity checks keep reading); T3 Tasks 2.3.c (a local
  redo through `arc review local prepare` and `attest`) and 2.5.c (the hosted redo); T4 D1.2 and Task 2.3.c; T5 D1.11
  and Task 3.2.b; the no-force line in Task 7.1.a.
- **Spec review of T4's and T5's change** (the author): D1.2's binding agrees with D1.5, § Authority and trust and
  `consumeFixAuthorization`'s checks; D1.11 agrees with D2.2's ended look and the stops table, and no success criterion
  or test case states the old route. Clean.
- **Fix check, round 4, launched 11:50 am CT** on the 11:48 am CT approval, as round 3 was set up: round 3's reviewed
  and the settled task list and spec, the notes cut to the three sections, and the four earlier reports as context.
  Settled versions under `tasks-fix-check-4/kept/`: the task list sha256
  `1d2b3f7a1d4bb132f3c99d8ee9168bd0635f30a54ebf03440adc002f8679bbed`, the spec
  `eacaef51dfef1d710ca5f40e69e7fe6f59b7bed21118feb45635ec6367bc6ad6` and the notes
  `4e350cd00fcc8e78ea34b8378ba1930b3ca11c96764f067a64ddc17580234486`; prompt
  `5da8cca8102bb88e4b7d01908636864b89fd86aafe3de9749fc6c534892c33ca.md` under `look-files/`.
- **Fix check, round 4, returned 11:57 am CT:** 399 s; runner independent; 2 major and 1 minor (U1 to U3), all supported
  at source by the author. Report `7f49a719c3da3ee8545d7eabaf0ccbfde08da94156477367da0136d1b724a2bc.md` under
  `look-files/`. T1 to T3 and the no-force line held; the scope fields and pass numbering are closed. U1 and U2 are the
  fifth look at a criteria fix's head and a late hosted finding after a stop.
- **Round 4's dispositions,** the Owner, 12:15 pm CT, "yes, agreed":
    - U1 rejected as the named risk. The case: the session commits unrelated work after an approved fix and before
      its first witnessing launch, most likely after an interruption; the loss: an unread commit lands under the
      Owner's stop. A code fix has the same exposure (`resolveVerifiedFixTarget` takes the checkout's current head),
      and D1.5 and § Authority and trust name it as the one assertion the stop accepts; binding the exact fix commit
      needs a record neither path has.
    - U2 fixed through an existing route: a finding posted on the pull request after a stop reaches no look's
      dispositions; the next ask reads the pull request's reviews and threads since the stop (`observeHandle`) and
      shows each verified, and the Owner approves a fix, made and read as any fix after publication (D2.6, D2.11),
      or leaves it accepted. Over carrying the finding into a new look as its input. New design, narrowing D1.11.
    - U3 fixed: the two redo bullets shortened to two lines each.
    - The return to shaping, offered for the fifth look at U2's place with a recommendation to decline, declined. A
      fifth round follows, then pass 2.
- **Applied:** D1.11; Task 3.2.b's late-finding bullet, now two; Tasks 2.3.c's and 2.5.c's redo bullets, now two each.
- **Spec review of U2's change** (the author): D1.11 agrees with D2.2's ended look, D2.6's fix read and D2.11's fix
  after publication drawn by a hosted reviewer; both adapters offer `observeHandle`. Clean.
- **Fix check, round 5, launched 12:17 pm CT** on the 12:15 pm CT approval, set up as round 4 was. Settled versions
  under `tasks-fix-check-5/kept/`: the task list sha256
  `8a66d2eaea7ccdc78724252188e12d468ce4b4bff437a1e7409cf8d1fda13526`, the spec
  `684eb2459ecd29f22ed1ba64de661e2b75fa8aa7862eac3c924a782e2055df4f` and the notes
  `0a2912f75228869b62e8f841a0e3b5a4621b1144033cf020d228913e35623d1e`; prompt
  `9331011d08543598720a90e1a0ecd4e6bc862740f16819c269ddc31de0f63d9a.md` under `look-files/`.
- **Fix check, round 5, returned 12:22 pm CT:** 289 s; runner independent; 3 major (V1 to V3), all supported at source
  by the author. Report `1fa89a6a0d8d9e4a7c0291a12f508deca0b1c4637c9749272fe5d4d945838264.md` under `look-files/`. U1
  stood unchanged as approved and U3 held. All three findings are at U2's place, its sixth look: the read of the pull
  request without a request carries no posting time, and CodeRabbit keeps only its newest review there, so a later clean
  approval hides an earlier finding (V1); a finding outside every look has no source the response command takes, since
  `resolveHostedSource` needs a findings attempt (V2); and the fix's commit leaves the stop in force where the
  comparison carries it (V3).
- **Round 5's dispositions,** the Owner, 7:39 am CT on 2026-12-15, "yes, agreed as recommended", on the author's ask
  after the round returned:
    - V1 to V3 fixed by dropping the late-finding handling: a finding an opted-in hosted reviewer posts on the pull
      request after a stop does not end it and is not read by ARC; the stop's ask and the merge ask say so, and the
      Owner, who sees it on the pull request, may take another complete pass at the merge ask (D1.12), whose findings
      are disposed as any look's. Over an observed look, which would record the post as a look at the head it reviewed
      and need a read at the review and thread boundary with posting times. New design, narrowing D1.11.
    - The return to shaping, offered for the sixth look at that place with a recommendation to decline, declined. A
      sixth round follows, over this change, then pass 2.
- **Applied:** D1.11; Task 3.2.b's two late-finding bullets, now one; Task 3.2.c gains the asks' statement; Task 3.3's
  case of a pass recorded after the lane closed names a stop. One correction while applying: the asks say that ARC does
  not read the later finding, in place of "later posts fall outside the stop", which could read as not accepted.
- **Spec review of the change** (the author): D1.11 agrees with D1.12, where a held pass can be recorded after a lane
  has closed and closure waits on it, and with D2.7's stop; no success criterion rested on the dropped handling, and
  `observeHandle` still has no caller. Clean.
- **Fix check, round 6, launched 7:44 am CT** on 2026-12-15, on the 7:39 am CT approval, set up as round 5 was.
  Settled versions under `tasks-fix-check-6/kept/`: the task list sha256
  `ac363dddcbc9d54ba9fb0bc0403b16dc4c69c576ee0cef14368415001711c95e`, the spec
  `a2d1030f781935886799e218fac1a6276e41ee139215cf7af45411cfc1d10a3b` and the notes
  `6a150d8ab71ce53f17361aa1aa448fc8b1ef9db6d177a689b7f48eb3ad1a0e14`; prompt
  `ee5454593f6d44b20bd1540f4ca8e7c2aa4ba6421e6c9a2d68fd83da22f89f48.md` under `look-files/`.
- **Fix check, round 6, returned 7:50 am CT:** 347 s; runner independent; 2 major (W1, W2), both supported at source by
  the author. Report `1b262c41b7003ae0380db3e1ff1728e70ddaee245307f1f6e6f58d2956e7ca3b.md` under `look-files/`. V1 to
  V3's removals and the corrected wording held. W1: the rule did not reach the landing text, where `code-review` §
  Errand stop and `run-errand` still return on a new finding under a stop, and a late hosted review can still block the
  merge on the host, whose dismissal reads the pull request's threads (`dismissHostedReview`). W2: a request the stop
  retired can post after the additional pass's request at the same head, and the Codex adapter credits it to the new
  pass (`observeSince` matches by author, head and time), against D1.11's "reads the change afresh". The seventh
  consecutive look at this place; the findings are the last cut's tail.
- **Round 6's dispositions,** the Owner, 7:53 am CT, "yes, agreed":
    - W1 fixed by propagation: D1.11 says ARC does not take a later finding in as a finding, and a review that reviewer
      leaves blocking the merge on the host is the host's own verdict, shown before the merge and not cleared by the
      stop, with dismissal or re-review on the Owner's direction; Tasks 7.2 and 7.3.a carry the rule into `run-errand`
      and `code-review`'s stop sections, and Task 3.2's bullets follow the wording. Local correction with a spec
      refinement.
    - W2 fixed by wording: D1.11 promises a complete pass at the head then current, not a fresh read, with no
      attribution machinery. The credited result is the same provider's complete review of the same head, which the held
      pass owes, and the hosted redo of Task 2.5.c has the same exposure. Local correction.
    - The return to shaping declined again. A seventh round over these edits follows, then the checkout moves to
      current `main` and pass 2 launches.
- **Applied:** D1.11; Tasks 3.2.b, 3.2.c, 7.2 (a new bullet) and 7.3.a.
- **Spec review of the change** (the author): D1.11 agrees with D2.12, which shows the host's review before the merge,
  and with the shipped rule that a stop clears no host blocker; `dismissHostedReview` refuses while that service has an
  unresolved thread; neither a dismissal nor a re-review is a commit, so neither ends the stop. Clean.
- **Fix check, round 7, launched 7:55 am CT,** set up as round 6 was. Settled versions under `tasks-fix-check-7/kept/`:
  the task list sha256 `10b6a4417e7006405a5afa232ab5207b4f2e6db8cc12e529ec8eb49c8fafaed7`, the spec
  `0ff994714f1d9c73e34c8be494b7ac0c1714c32558b7b9f62f0b6a082e712d2b` and the notes
  `546c960f2c39839fc61f35ca1e44255eb013411a7fbfba8c3a180aff9ba0c440`; prompt
  `f05a82b605659911b63fe91db4bd6b4abce10a8163fadce4db4fca10b121e46c.md` under `look-files/`.
- **Fix check, round 7, returned 8:01 am CT:** 377 s; runner independent; 2 major and 1 minor (X1 to X3), all supported
  at source by the author. Report `65531865ffe1e744e034e78dbb697b1c5b0329b2937963d97d1f1aa102b34bf8.md` under
  `look-files/`. X1: `run-errand` § Ship Step 6, the terminal recheck under a stop, also returns on a new finding. X2:
  whether a stopped request's later completion counts on a new pass at the same head was left to the builder. X3: two
  bullets over two lines. The eighth consecutive look at D1.11's place.
- **Round 7's dispositions,** the Owner, 8:05 am CT ("overall agree") and 8:11 am CT ("yes - agreed as recommended"):
    - The Owner asked whether Step 6's recheck is warranted, given that ARC had lately been found stricter than host
      rules. The author's answer: not as workflow prose. `mergeErrand` binds the approved head (`target-moved`), plans
      again and reads base movement, review applicability, admission and checks, and D1.7 has the merge command compute
      the comparison and read closure, so Steps 5 and 6's rechecks duplicate the verb. X1 is fixed by a rule in place of
      a patch: D2.12 gains "a workflow restates no check its command makes", and Tasks 7.1.a, 7.1.b, 7.2 and 7.3.a
      start by listing the prose rechecks and stops in the texts they replace, each classed as CLI-enforced (dropped),
      host-enforced (kept as the host's) or the Owner's authority (kept). New design, small.
    - X2 fixed by citing an existing rule: D1.11 says a stopped request's completion reported after a later pass's
      request, at the same head, is that pass's, since D1.9's fourth limit accepts a completion by when it was reported;
      Task 3.3 tests it. "Fresh read" in D1.6 and Task 5.4.a stays, departing from the approved rewording, because it is
      the spec's defined term for a new read and its inputs (D1.8) and says nothing about a result's origin; told to the
      Owner at 8:08 am CT. Local correction.
    - X3 fixed: the new bullets are at most two lines.
    - The return to shaping declined again. The Owner judged the number of rounds on one place concerning and asked
      for the project manager's read; the author asked project-manager.ARC at 8:08 am CT for its view on stopping the
      rounds against an eighth, and on other places this design keeps ARC stricter than the host or its own CLI. A
      broader sweep for such places waits on that read, possibly run independently (the Owner, 8:11 am CT). The eighth
      round waits too.
- **Applied:** D1.11 and D2.12; Tasks 3.3 (one bullet), 7.1 (heading, and a bullet each in 7.1.a and 7.1.b), 7.2
  (heading, and two bullets in place of one), and 7.3 (heading, and 7.3.a's stop bullet split out).
- **Spec reviews** (the author): D1.11's sentence agrees with D1.9's fourth limit (`observeSince`); D2.12's line agrees
  with D1.7, where both merge commands plan again (`mergeIntegration`, `mergeErrand`), and keeps exact-head merge
  authorization with the Owner. Clean.
- **Inbound, 7:55 am CT:** the drain added `896c87cd` (a fix-check round that only adds a member to a list a rule
  governs) and `2018e794` (a pending local review visible to another clone), routed after this stage's entry check;
  both wait for activation's inbound pass.
- **The project manager's read,** asked at 8:08 am CT: at 8:13 am CT, skip round 8; corrected at 8:36 am CT, after two
  independent headless reads of the plan (one against the charter, one of the loop; its synthesis sits in the shared
  run folder for this check-in), to run one counted round 8 over round 7's edits, then move to current `main` and run
  pass 2. Material causes per look, grouped by cause: 11, 9, 4, 4, 2, 1, 2, 2. Its points, each checked at source by the
  author: X2 needs a stated limit, with ARC promising a new request and not a second evaluation; the late-finding cut
  needs its loss recorded; a clean full Errand may gain a publication ask; SC21 forces only about a 7% cut; Task 7.6
  walks no full Errand; both merge verbs void an approval when base moves while a host refusal or currentness
  requirement is classified (`base-moved` in `merge.ts` and `errand-merge.ts`), against D1.7. The strictness sweep is
  covered: every other stricter-than-host case the charter read found is homed in `host-policy-evidence`, the Codex
  queue or `local-review-default`, and `eb55ffd7`'s sorting stands.
- **The Owner, 9:28 am CT, "yes - agreed as proposed":**
    - Round 7's edits finished: X2's stated limit in D1.11, and the late-finding cut in the spec's out-of-scope list
      with its loss and route back.
    - Round 8, counted, over round 7's edits and these two; its reader derives each changed rule from the diff and
      follows it through every caller, with the Owner's rulings given as stated limits.
    - Spec amendments, applied while round 8 runs and read by pass 2: a clean full Errand's change gate releases its
      publication, so it asks twice; three new success criteria (that count, no step rechecking what a command
      validated, no forced run of a check whose inputs passed); a full Errand run in Task 7.6; and Task 3.1 covering
      both merge verbs' classification branches.
    - Then the checkout moves to current `main` and pass 2 launches.
- **Applied (round 7's edits):** D1.11 and the out-of-scope list. One correction while applying, found by the author
  checking the text against source: X2's limit holds for the Codex adapter only; the CodeRabbit adapter bounds each
  request by the next command and refuses one made before an earlier request settled (`nextRequestBoundary`), so there
  the new request fails as `provider-request-generation-overlap`. D1.11 and Task 3.3's test say so.
- **Spec review of those edits** (the author): grounded in `observeSince`, `nextRequestBoundary` and `observeHandle`;
  agrees with D1.9 and D1.12. Clean.
- **Fix check, round 8, launched 9:30 am CT,** counted, over round 7's edits and the two above. Settled versions under
  `tasks-fix-check-8/kept/`: the task list sha256 `cc634d769e5fca7af3b5c2a95e318af5db92bd17547b005a0f01a2888ea24dae`,
  the spec `e63e26cb651f8fbc8a23dfdf74d6bc77c251a7c2ea5e51f8b647113686531d1b` and the notes
  `391449250ad037880dcad509fc0839cd66e86025b5bc2f36aba6b7f064eda6b7`; prompt
  `908d9b8868402755d0b92153d0022faf26a3df04deccefbd00cd41df18cc7f2e.md` under `look-files/`. Its brief has the reader
  derive each changed rule from the diff and follow it through every caller, and gives the Owner's three rulings as
  stated limits.
- **Spec amendments applied while round 8 ran** (the Owner, 9:28 am CT), for pass 2 to read:
    - (a) D2.1's Errand paragraph: the change gate releases a clean publication, so a clean full Errand asks twice, at
      its change gate and its merge, as today; a look with findings carries publication in its one ask. Task 7.2's Goal
      and a new bullet follow. New design.
    - (b) Success Criteria 26 to 28 under a new group, The landing's weight: the full Errand's two asks; no workflow
      step rechecking what a command checks (D2.12); no forced run of a check whose inputs passed (D2.6). The task
      list's criteria follow. New pre-commitment criteria, the Owner's.
    - (c) Task 7.6: a clean full Errand run, and one under a stop with a non-blocking post before and after the merge
      approval.
    - (d) D1.7: a base move while a host refusal or currentness requirement is classified no longer voids a merge
      approval; the commands observe again (today `drift-reconcile` in `mergeIntegration`, `base-moved` in
      `mergeErrand`). Task 3.1 tests it. `host-policy-evidence`'s `fcf559e4` overlaps; the project manager routes it.
- **Spec review of the amendments** (the author): (a) fits the Errand's order, where the change gate precedes the author
  check and the local read; (b) each criterion has its tasks; (d) agrees with D1.3, its reason names corrected against
  `merge.ts` while reviewing. Clean.
- **Round 8 returned** about 9:38 am CT (470 s; runner independent): 4 major and 1 minor, each checked at source by the
  author, all holding. Report `a49290ec339f99d4c1bc71decdd65b6fbdf7dcef7b92fbae6b7faae3727ac507.md` under `look-files/`.
  X3 held, and X1 reached the original late-finding retry.
    - Y1 (major): Task 7.2 gave Step 5's recheck, which comes before the merge approval, to `mergeErrand`, which runs
      after it; nothing typed gave the merge ask closure and the comparison.
    - Y2 (major): the CodeRabbit adapter can credit the retired request's completion to a later request, since its
      settled test reads the reply's current body (`earlierRequestGenerationsSettled`); "fails instead" overclaimed.
    - Y3 (major): an overlap terminal failure leaves a held pass no way forward at that head, since
      `resolveReviewPolicy` blocks on it before it reaches a stop.
    - Y4 (minor): `observeSince` accepts a completion reported at or after the request, not only after.
    - Y5 (major): the late-finding cut overstated what thread resolution protects; a Codex finding in a review's body
      has no thread (`parseCodexReviewBody`).
    - Recurrence: Y2 to Y4 are the third consecutive look on the hosted attribution after a stop (W2, X2, then Y2 to
      Y4), so the ask recommended cutting back.
- **The Owner, 10:36 am CT, "Yes, agreed":**
    - Y1 fixed: Step 5 reads closure and the comparison from `arc review resolve` at the merge ask. D1.7 names an
      Errand's merge ask as its checkpoint, Task 3.1.c extends the gate to the merge ask, and Task 7.2's bullet follows;
      Step 6 stays `mergeErrand`'s. Local correction.
    - Y5 fixed in the cut's loss: a finding in a review thread still blocks where the host requires resolution, and one
      in a review's body can land unread. Local correction.
    - Y2 to Y4 cut back: D1.11's adapter-specific sentences become one stated limit naming no adapter's outcome. After a
      stop retires a pending hosted request, a pass at that head can be concluded by the retired request's review,
      reported at or after the new request, or end as a terminal failure; ARC promises a new request and not a second
      evaluation; a terminal failure blocks at that head as today, the held pass runs at the next head, and a stop
      reachable past a hosted terminal failure, as D2.8 gives a cancelled local review, is the route to closing it. Task
      3.3's test covers both outcomes and the next head.
    - The return to shaping declined again; the cut-back removes text.
    - The fix-check rounds end here, after eight: these fixes go to pass 2 as the named residual, then to the
      post-settle reread. Then the checkout moves to current `main` and pass 2 launches.
- **Applied:** D1.7, D1.11 and the out-of-scope list; Tasks 3.1.c, 3.3 and 7.2, one bullet each.
- **Spec review of those edits** (the author): D1.7's merge ask agrees with D2.12, where a recheck is the command's;
  D1.11's limit is grounded in `observeSince`, `nextRequestBoundary` and `resolveReviewPolicy` and agrees with D1.12 and
  D2.8; the cut's wording in `parseCodexReviewBody`. Clean.

#### Task-list review, pass 2 of 2 (2026-12-15)

- **Before the pass:** the checkout moved from `ed04be855a` to `main` at `45bf8f9f3a`, 12 merges later, among them
  `review-evaluator-isolation` (#1534), which the spec names under Prerequisites; `frontline-lane-removal` is still in
  its verification phase. The disposable clone was rebuilt at that commit with the spec and task list as they stand, the
  notes' three cut sections, every earlier report, and the prior findings through round 8 with the Owner's four
  amendments and the three stated limits.
- **Launched 10:41 am CT,** pass 2 of 2, runner independent (headless Codex by the host's review route). Kept versions
  under `tasks-review-pass-2/kept/`: the task list sha256
  `ad60fe52b0da2818a12826a699631ab692bda10af630dd558ade8835e645b85c`, the spec
  `3d7d8e87e49183f6b936dc4fb9008c1809534d919459eef457d45595272e7543`, the notes
  `59a5bd42cfbdb7d22fb2eac912605ee26f85e1f377aca0ebe83688fd12573b7f`, the notes cut
  `96411541264fd81c036988d453e32ba57814407fcc6702b5d2f8dad02f096338` and the prior findings
  `4b72b04c86b86da7a6fcc0c152916c64e6d614142fce635e66c1e51f3848cff5`; prompt
  `112c34669e3fc730fecfbd0919abb9c780160fa15b8172d64ac517c4f5f452e8.md` under `look-files/`.
- **Returned 10:55 am CT** (824 s): 11 major and 2 minor, G1 to G13 in the report's order; report
  `cabe10086705984a56f8b84acdf767af2909c66832f0af4506d51d4d279fbe6d.md` under `look-files/`, the reviewer's Git probes
  under `tasks-review-pass-2/review-probes/`. Verdict: not ready to save. Each finding checked at source by the author;
  all hold, G4 and G7 in part (the launch records the base tip a criteria read's diff base needs, and D1.12 already
  discharges a held pass only at the head current at the act). G8 is the fourth consecutive look on the hosted
  attribution after a stop (W2, X2, Y2 to Y4), and pass 2 is the last the cap allows.
- **Dispositions,** the Owner, 12:07 pm CT, "yes to all": G1 to G4, G6, G7 and G9 to G12 fixed as proposed, G5 cut to
  the local code read's disclosure line, and G13 rejected as presentation that changes nothing built. G8, the
  recurrence, was put as a design question and settled: a hosted terminal failure no longer blocks an accepted stop, and
  D1.11 is cut back to a general limit. The return to shaping was declined. The loop ends after pass 2: one fix check
  over these fixes, its findings settled once with no further round, then the post-settle reread and Finalize. Two
  captures go to the personal inbox: the CodeRabbit adapter's overlap failure across a pull request, and the aside
  copies other sessions' saves leave.
- **Why no third pass** (the Owner asked whether the cap set it): the disposition rule, since pass 2 again found many
  first-rule findings in new places (19, then 13); pass 2's findings being mostly gaps a code review sees; and the
  chunked build reviews with their split check, which G11's fix schedules. A third pass in place of the fix check was
  offered.
- **Tags** (the author's; the ask listed none): G1, G2, G8 and G10 new design; the rest local corrections.
- **Applied:**
    - G1, G2: SC3 in both files, D2.5 and Task 5.2.c gain two reasons: a refused hosted fix read whose replacement
      would pass the ceiling, and a fix's local read refused because its evaluator received the author's reasoning.
    - G3: Tasks 2.3.b and 2.3.c test the witness on seeded records; the stop across an interrupted criteria fix moves
      to Task 3.2.a.
    - G4: D1.2 and Task 2.3.c: a criteria read's launch records its base tip and merge base, and the witness takes its
      diff base from there.
    - G5: D2.5 and Tasks 5.2 and 5.2.a show a local code read's line only; the Prerequisites' elapsed fallback and the
      notes cut's criteria line go.
    - G6: D1.18 and Task 4.4: a terminal act ends a local operation its owner published and never admitted.
    - G7: Task 3.3: a stale result already recorded is a completed look and discharges nothing.
    - G8: D1.11 cut back; D2.8; Tasks 3.3 and 5.5.
    - G9: D1.2 and Task 2.6: an Errand's merge ask and merge read an empty rollup as the checkpoint does.
    - G10: D2.11, D1.11's record and D1.13; Tasks 2.3.b, 3.2.a, 6.3.b and 7.3.c.
    - G11: Tasks 3.6 and 8.1. G12: D1.6 § How often.
- **Corrections while applying:** G4's fix needed a base tip that D1.2 recorded only for a look with a lane request, so
  the launch now records one for a criteria read. G10's answer for a fix after publication lives in the re-marking D1.13
  makes at its head, or in the stop's record where a stop given with the fix leaves none, since a fix a failed CI run
  drew has no disposition record.
- **Spec review of those edits** (the author): SC3, D2.5 and Task 5.2.c give the same seven reasons, and the new
  symbols hold at source (`checkLocalAttestDisclosure`, `aggregateChecks`, `earlierRequestGenerationsSettled`). Four
  corrections folded: D1.11 names the CodeRabbit adapter, D2.8's "only exit" holds only where no local source can run,
  D1.18's clause is reworded, and D1.13's re-marking carries the named deviation D2.11 reads.
- **Fix check, launched 12:20 pm CT** on the 12:07 pm CT approval: one fresh reader, Codex gpt-6.2-sol (xhigh),
  headless on the push-disabled clone at `45bf8f9f3a`, given pass 2's kept versions and the settled ones. Settled
  versions kept under `tasks-pass-2-fix-check/kept/`: the task list sha256
  `5f6d3c655d338e33ecb2c83ffca11ebb9d73458cb5ac51d0f45e0f90a8c33661`, the spec
  `14c3a01f8da459fdd02fdcfeb701de7a63f5c849ee5ac6ee6998fdc6f35583e9`, the notes
  `1e2a2e4ed49007e0937fa19fbd69766881eb93e045bb5bce1636bfa1d05f9332` and the notes cut
  `6eafe6a2e799602fcfba0cd1ee4a7460e4ca5309c90ae230ae5c7615efc9fa46`; prompt
  `3440fff8befe65282e60677002bc84087a1089bdfa5dd5a8bbbce500685393e6.md` under `look-files/`.
- **Returned 12:30 pm CT** (595 s): 6 major and 2 minor, H1 to H8 in the report's order; report
  `50177df50753a27806f4fc2481460e7dee5f2ee35d1c9c7bff619d5627708cbf.md` under `look-files/`, the reviewer's probes
  under `tasks-pass-2-fix-check/review-probes/`. All supported at source by the author, each in a pass-2 fix. H3 is
  the fifth consecutive look on the hosted attribution after a stop; its fix cuts the text back to what the adapter
  does.
- **The round's dispositions,** the Owner, 12:37 pm CT, "yes, agreed": H1 to H7 fixed, and H8 rejected as
  presentation, as G13 was. Tags (the author's): H1 and H5 new design, the rest local corrections.
- **Applied:**
    - H1: D1.12, D1.16 and Task 3.3: a local result discharges a held pass only once confirmed at its head after its
      receipt is written, a confirmation the CLI records as a new choice in `review/decision`.
    - H2: D1.7 and Tasks 3.1.a and 3.3: a local result recorded at a head that moved before its last head check is
      retired, its findings not taken in, as today.
    - H3: D1.11 and D2.8: later requests on the pull request can fail too.
    - H4: D1.2 and Task 2.6.b: the Errand's status, waiter and merge, tested in that order.
    - H5: D2.11, D2.3 and D1.16; Tasks 2.3.b, 5.2.a, 6.3.b and 7.1.a: a fix's answer after publication is the
      launch's, and readiness reads every such answer since publication.
    - H6: Task 6.6.b. H7: D1.6 § How often.
- **Spec review of those edits** (the author): D1.12's confirmation agrees with D1.4, D1.6's sealed completion and
  SC11; D1.16's table gains the confirmation and the launch's and stop's new fields; the cited symbols hold at source
  (`publishAttestReceipt`, `confirmTarget`, `reduceLocal`, `commandReplyCompleted`, `aggregateChecks`). Clean.
- **Captures:** `b0f3ef64` (the CodeRabbit adapter's overlap failure across a pull request) and `b9f57d78` (the aside
  copies), both Errands in the personal inbox.
- **Stop reason:** owner-accepted. Pass 2 reported `cap-exhausted` with new-design folds; the Owner ended the loop with
  this one fix-check round settled and no further round, and declined the return to shaping, so the round's repairs
  go to the post-settle reread unattacked.
- **Pass record:** `review/adversarial-pass`, activity `task-generation`, number 2, version
  `sha256:e3598f8706370ab190dc8ac16cda1b90b50d405f21a89acb8a8a6ea9098da9f9`, written after the fix check so it carries
  the round's set and the stop reason; it binds the same stored versions, since nothing is saved before Finalize.
  Rubric digest over the same three files at `45bf8f9f3a`.
- **Post-settle reread** (the author): the suite-coherence pass over every change since pass 2, with sweeps of the whole
  suite for unresolved task and decision references and for wording the round replaced. Two corrections: Task 3.4's
  Goal carries the named deviation, and D1.11's last clause no longer says every later request. Four underwrapped lines
  from earlier rounds were reflowed, after which `arc check increment` passed (3 checks, 22 not selected) and the
  pre-save checklist held.

### Activation

#### Inbound pass (confirmed by the Owner, 2026-12-15, 1:14 pm CT)

Three entries waited in this unit's inbound list (`review-orchestration-right-sizing`, list version
`sha256:55f9546379b1da62ee53d971e8252e8a4962597b2e814df78e290dd3eb81caa9`); no personal capture named the unit.

| Entry      | Version               | Outcome                           | Where its substance sits           |
| ---------- | --------------------- | --------------------------------- | ---------------------------------- |
| `eb55ffd7` | `v1:7759e42b79bdc821` | fold, own-work coverage           | D2.6 and D2.7 settle both claims   |
| `896c87cd` | `v1:18fe7337aebd746e` | fold                              | D2.13's fourth bullet; Task 7.3.b  |
| `2018e794` | `v1:d8ed4f5381b5b62c` | split: limit folded, fix captured | Open Questions; capture `530bb698` |

- **`eb55ffd7`** (two claims from the host-strictness audit of `main` at `2e79aaaa37`). Forced local checks: D2.6
  approves no verification scope per fix, `arc check` selects what a fix's content needs, and the merge gate runs only
  where a head is published and at the checkpoint, never forced, so a pass for identical inputs is reused. Review and
  complete re-review from ARC's routing: `resolveReviewRouting` raises standard review to required and the retrigger to
  `full-final` for constitutional and unverifiable surfaces, and a project policy can only raise them
  (`applyProjectPromotion`). Under this design that level adds no metered full re-review: fix reads and the bar replace
  it (D2.6, D2.7), and a review that cannot run ends at one ask, with the Owner's accepted stop at zero passes. The
  project's off value (`review.standard_sources: []`) still owes no review at any level. Nothing widens the charter.
- **`896c87cd`**: our own task-list review ran into it, with eight fix-check rounds in pass 1.
- **`2018e794`**: the limit is this unit's, since its rule for an interrupted launch reads a look pending in another
  clone as having no pending attempt; the fix makes pending state a synced fact, which reverses the state-storage
  register's machine-local decision and is outside this design. It went back to the personal inbox as `530bb698`
  (`WU_Target: TBD`), ranked with the team-scale items as on 2026-12-08.
- **Spec review** (the author, over the changed footprint): two corrections. The new D2.13 bullet defines the list's
  rule without the entry's "census", and the section's lead says each change is to a recommendation, since the rounds
  and approvals stay as they are. Nothing else changed.

### Execution

#### Standing authorizations for the build (2026-12-16)

- **Deferred review over Phases 1 to 7** (the Owner, 2:27 pm CT): "batch all non-verification phases under deferred
  review, as per the protocol, with atomic commits as you go". Each task commits and closes on completion (`arc release
  commit --close=<id>`); the range stops early only on a stop condition (a design question, a gate failure with no
  in-scope fix, a blocking dependency, or scope well past the task's).
- **The review boundaries replace that range** (the Owner, 2026-12-17, 7:50 am CT): "replace my 2:27 pm deferred
  review over Phases 1–7 with one review after 3.6 and one after 7.6". Tasks still commit and close as they finish;
  the range stops for review after Task 3.6 and after Task 7.6, and earlier only on a stop condition.
- **Push and platform dispatch at each phase close** (the Owner, 2:35 pm CT, "yes, that's fine"): push the branch and
  dispatch the phase's `portability_files` run without stopping, and report the result at the next report.
- **Builds are delegated** under the project's execution relaxation ("use /delegate wherever applicable"); every
  judgment, gate and commit stays with the session.

#### Task 2.1.a merges `main` twice (2026-12-16)

Task 2.1.a merges `main` once it holds both `frontline-lane-removal` and the launch kind's registration. At Phase 2's
entry the removal had landed (#1548) and the registration had not: Errand `11c13ddb` was still held. The Owner chose to
merge `main` now and start Task 2.1.b's re-check, and to merge `main` a second time once `11c13ddb` lands, before any
task writes a launch record (the Owner, 2026-12-16, 3:55 pm CT, through project-manager.ARC, confirmed in this session
at 4:03 pm CT). The 2026-12-11 term holds, since the re-check writes no launch. The first merge is `f45e768a37`
(`main` at `8517356bc8`), made with `arc base merge`. The launch kind's name and path are read from the merged registry
at the second merge.

The second merge is `337420f130` (`main` at `9882ddf83e`, #1554, merged 2026-12-16, 4:22 pm CT), made with `arc base
merge` on 2026-12-17; `arc check new-head --from f45e768a37` passed (11 passed, 9 not selected). The merged registry
names the launch kind `review/launch`, at `review/launch-<key>-<uid>.json` with `writerRule: "create-only"`, keyed by
the work item's id in the catalog. The same registration changed the review kinds' shared unreadable-record remedy to
name a newer ARC build first.

#### Phase 2's build order (2026-12-17)

Phase 2 builds out of its listed order where a task needs a later one's record; no task's content moves.

- **2.6 beside 2.2.** They touch separate code and built in parallel; 2.6.b and 2.6.c were built again on 2.2, whose
  `handlers/review.ts` their first patch conflicted with.
- **2.3.c after 2.4.** A criteria fix's witness needs the launch behind its criteria pass, and only 2.4 gives a
  criteria pass record a link to its launch; matching on head and artifact versions could pick another launch, since
  several share a head. 2.3.a and 2.3.b committed first.
- **2.5.b before 2.5.a.** 2.5.a records the request's observation with its launch, which needs 2.3.c's look entries;
  2.5.b needs nothing from the launch. 2.5.a and 2.5.c follow 2.3.c, and the hosted request's own launch wiring is
  theirs.
- **The launch verb's name.** The spec calls the launch a command and names none; the build named it
  `arc review launch`, taking the last `arc review changeset resolve` result, until Task 6.1.b makes it size itself.
- **2.5.a before 2.5.b, both after 2.3.c.** 2.5.b's completion check needs the request-time tip that 2.5.a records with
  the launch (`completeHostedReview` takes an admitted request), and the hosted request still derives its base from the
  local branch until 2.5.a.
- **2.5.a records the admitted request with the launch and builds the starting-point reader.** For each hosted look it
  admits, the launch holds the `AdmittedHostedReviewRequest` the completion check takes (head, admitted base, the
  earlier pair checked, the observed tip, merge base and pull request base), found by the look's request ID. The hosted
  request takes its launch as local prepare does (`launch`, `launchId`, `retryOfLaunchId`, none of them leaving
  today's route with no launch). The reader of the latest standing starting point, which the fourth condition needs at
  the request, moves forward from Task 3.1.a: 2.5.a builds it over launched local reads, 2.5.b adds sealed hosted
  completions, Task 3.2 an accepted stop's pair, and Task 3.1 builds closure and the comparison on it.
- **Phase 2's tier fallout (2026-12-17).** The increment check selects no e2e test for source-only changes, and each
  task's checks ran its unit and integration files, so 2.2 and 2.6 left 18 e2e and integration files failing (123
  tests; all pass at `337420f130`): fixtures with no remote-tracking base ref, or no closed terminal Verification
  phase, and a delivery member's `review-fix continue` making a `gh repo view` call. One fix commit gives the fixtures
  what the outcomes require and restores the member's path; from here the e2e and integration tiers run before each
  commit that changes review or landing behavior, and before Phase 2's push.
- **Phase 2's close (2026-12-17, 8:00 pm CT).** A whole `test:unit` run before the push found two inventory tests that
  read source as text, which no changed-file selection reaches, failing since Tasks 2.3.b and 2.5.a: fixed in
  `f466e15a05` and `5232b8b212`, captured as inbox entry `4aac5d71`. Pushed `dd8c2e5fbb..0fc70063ba`; its `arc check
  pre-push` passed 9 checks, reused 9 and did not select 2 (`lint:md:underwrap`, `test:retirement-release`). The Windows
  and macOS dispatch (`portability_files`, run `50205788667`) took 240 files: `vitest list --changed` selected 2,122 of
  about 3,100, so it names the phase's changed test files, the tests of its changed modules and the tests importing its
  changed helpers and fixtures, leaving the whole suite to `main`'s nightly run.
- **Phase 2's platform dispatch (run `50205788667`).** macOS: 3 of 3,922 cases timed out at 30 s in both attempts. Two,
  in `candidate-lineage-settlement.e2e`, time out the same way in `main`'s nightly (`50019012247`); the third,
  `integrate-base-movement.e2e`'s re-root case, passed natively on the m4 mini in 16.2 s (arc-offload run
  `4ec18bd04f3a426d8ae16cab165f8504`), so it reads as contention in the one 240-file shard. Windows: the job was
  cancelled at the 60-minute shard limit in both attempts. Most failing files fail the same way in `main`'s nightly
  (ENOENT fixture paths, EBUSY cleanup, timeouts, `gh pr: nonzero-exit`; the latent Windows failures recorded under
  `0d976dd5`). Three fail only on the branch (`review-hosted-admission.e2e`, `candidate-lineage-currentness.e2e`,
  `pre-publication-policy-replay`), and a desktop Windows run gives them the fake `gh` on the fixture's path not
  resolving there (`'gh' is not recognized`), which the hosted request's new `gh pr` observation reaches in more tests.
  Run `50223867473` dispatches the 214 files not already failing in `main`'s nightly.
- **The reduced dispatch (run `50223867473`).** macOS passed all 214 files. Windows passed 211 and failed 3: 41 cases in
  `review-hosted-admission.e2e`, the branch's own file, whose fake `gh` Windows could not run, so the runner's real `gh`
  answered (fixed in `d12267242f` with the `.cmd` shim the hosted checkpoint tests use; all 53 cases then passed on the
  desktop's Windows side); one time-out in `candidate-lineage-currentness.e2e`; and `pre-publication-policy-replay`'s
  in-repo design-authority case, with the next case reading the stalled one's state. The same test's ref case timed out
  in a desktop Windows run. Read at first as one case failing twice; they are two cases (§ Phase 4's entry re-check, the
  near-limit case).
- **Phase 3's lanes.** 3.1.a and 3.5.a build in parallel from `0fc70063ba`; 3.5.a keeps to the local-read readers.
- **3.1.a's patch merged by hand.** Built from the tree before 3.4.b and 3.5.b, its patch conflicted in two test files:
  `review-hosted-admission.e2e` and `review-launch.test.ts`, each with two insertions at one spot, kept as a union
  instead of a rebuild from the new head. The checks on the merged tree then failed: Git's three-way apply had also kept
  three imports both sides added, and the two tasks' additions together took the e2e file to 1,622 counted lines, over
  the test-file limit of 1,500, which neither build saw. Fixed in the commit (`07a649d233`): the duplicates removed, the
  e2e file's checkout fixture moved to `__tests__/helpers/hosted-admission-e2e.ts` and its Errand conflict cases to
  `errand-base-conflict.e2e.test.ts`; all three tiers then passed. A later lane whose patch no longer applies is resumed
  by its builder on the new head, not merged by hand.
- **3.2.a's stop, settled by the design.** The first run stopped at a singleton's saved publication boundaries (ready or
  pending) written under the older stop: their replay bypasses lane composition, and neither the older stop nor a new
  one changes the readiness digest. D1.11 says the stop is a typed command and never a hand-composed lane judgment, and
  D1.16 says an older stop holds no pair and does not bind, which Task 4.2.a builds (4.2.b ends a unit mid-review in
  place). So on a singleton and a full Errand a hand-composed stop judgment is refused with `arc review stop` as its
  remedy; a stack member keeps today's stop (the vehicle table); a boundary already saved under an older stop keeps its
  exact replay until Task 4.2, with no migration here; a boundary composed under the new stop names its decision
  reference, and closure is read on its replay. Task 4.2 owns ending that saved replay.
- **Lanes resumed on `07a649d233`.** 3.1.b was stopped after about 30 minutes, since its base held the oversized e2e
  file; 3.2.a stopped on its question above. Each lane's draft was carried onto the committed 3.1.a (one import conflict
  in 3.1.b's, resolved to its own imports) and resumed from its first report.
- **One lane from 3.1.b on.** Both resumed lanes finished green, and 3.1.b's patch applied exactly. 3.2.a's then
  conflicted in four files 3.1.b also changed (`handlers/review.ts`, `starting-point.ts`, `review-closure.ts` and the
  publication e2e), so its builder resumed it on 3.1.b's tree. Every remaining Phase 3 task changes the same closure,
  driver and resolve modules, so the rest run one at a time, each from the last committed tree: the delegation rule
  builds in parallel only parts that touch separate files.
- **3.2.b built 5.5's hosted-failure bullet for the stop.** Under a head-bound stop that holds, a hosted request's
  terminal failure no longer blocks resolve (`resolveReviewPolicy`) or status (`status-pass-failure.ts`), as D1.11 and
  D2.8 state. 5.5 keeps the rest: a stop naming a held pass ending it there, and the adapter failing later requests.
- **3.2.c stopped on a withdrawal that splits a set.** 3.2.a's stop takes withdrawals by finding, so it can cover fix A
  and withdraw fix B of one approved code-fix set, but a code fix's response consumes the whole set's authorization
  and its performance record is checked against that set (`fix-authorization.ts`, `evidence/performance.ts`): no
  record can say A alone was performed. D1.11 lets the Owner withdraw fixes in the stop's ask without fixing the
  granularity, and D1.16's table has no row for a performance narrower than its approval. The derivation, if
  `review respond`'s supersession route re-disposes an approved, unperformed set on a singleton and a full Errand: a
  stop withdraws a code-fix set whole, a split is refused at offer and accept with that route as its remedy, and the
  stop is offered again naming the successor set, so the Owner's word in one ask records two things. Set aside: the stop
  authorizing A alone, which needs a narrower performance record no table row admits and weakens the check that a
  performed fix is never narrower than its approval. The resumed build checked the route first: re-disposing an
  approved, unperformed set passed on a singleton and a full Errand, before a stop was offered and after one was
  recorded, and a fresh stop naming the successor set was then offered and accepted on each. Its first red showed the
  committed 3.2.a stop accepting a split and `review respond` then recording a performance of the withdrawn fix; the
  refusal closes that before it reaches stored work (launch and stop records exist only on this branch).
- **3.3 stopped on what a held pass follows.** The additional-pass input requires a preceding producer, but after a stop
  at zero passes, or one that retired the only pending request, none exists, and the same input could not tell a fresh
  choice after release from a replay at the same head and count. Settled as a derivation (D1.11 lets the Owner take
  another pass after a stop; D1.12 stores it at the ask): the hold records the basis it follows, the latest standing
  producer or the stop that closed the lane, through the existing authorization input. An outstanding hold coalesces a
  repeated choice; otherwise the same basis replays the latest hold and a newer basis starts the next generation, and
  a released hold is always followed by a newer basis. Set aside: a separate recording action for the stop case, a
  second path to the same decision.
- **3.6's first scenario run went red at a singleton's resumed publication; the gate read it as no amendment.** A base
  deletion at a fixed head ordered a read, the reader was given the two-tree difference holding the deletion, and the
  read was attested, but `publish` still refused: the publication claim's readiness binding
  (`publicationProgressFailure`) is invalidated by any review evidence written after the claim, and pre-publication then
  returned `coverage-required`, since under `full-final` `deriveVerifiedTerminalSignal` accepts only complete coverage.
  Entry gate step 1: closure and the lane's bar are separate questions (D1.7), the criterion covers closure and the
  comparison's order, and both later checks are planned (the bar after a read of the difference is D2.7's, Task 5.4; the
  claim's binding goes with the Candidate, Tasks 4.1.c, 4.1.e and 4.1.g). The scenarios assert closure on its own, then
  today's continuation to the act: pre-publication again and, under `full-final`, the offered complete pass. The first
  run's brief had added "the refused act then passes"; the criterion does not say it. Until Task 5.4, a `full-final`
  change whose base removes reviewed content at an unchanged head takes a complete pass before it publishes or lands.
- **3.6's resumed run, for the Phase 4 and 5 re-checks.** Closure cleared on both vehicles once each look or read
  concluded. On the singleton the act then still took the Candidate's readiness refresh, and under `full-final` the
  complete pass the lane's bar asks for today. An Errand's asks and merge needed no complete pass after the ordered
  read. Under `incremental` routing, after the ordered read the singleton's pre-publication still returned
  `coverage-required` while local prepare returned `pass-complete`, and publication went through only on an
  additional-pass choice, an Owner decision. D2.7's bar (the latest complete pass and the reads concluded since) meets
  it under either routing; check at Task 5.4's start that its bullets reach the `incremental` case, which they name only
  for fix reads. At the fix head the singleton's checkpoint and merge refuse on the Candidate's stale publication and
  the approval's head before closure is read, which Task 4.1.d's removals change; the hold still shows at
  pre-publication and publication there. The bare `arc review pre-publication <unit>` remedy that publication returns
  refuses for want of the change-set facts, as before this unit: Task 6.1's continuations cover it.
- **3.1.a builds the local result's confirmation.** Closure retires a local result whose head moved before its last
  head check and keeps one confirmed at its head (D1.7), but today the last check (`confirmTarget` after
  `publishAttestReceipt`) changes only the command's result, so after a move both histories store the same receipt and
  outcome. D1.12's confirmation, a new choice in `review/decision` written by the command that confirms it (D1.16's
  table), is the record that tells them apart; 3.3 lists it for the held pass. 3.1.a builds it, its writers (the
  attest's last check, a replay at an unmoved head) and the resume that finds none, and 3.3 reads it for the hold.
  Building 3.3 first fails, since the hold is read through closure, and leaving the case to 3.3 leaves closure unable
  to tell the histories apart.
- **A look ended ambiguous is retired by its head, with no write.** 3.1.a's second run stopped because a hosted send
  that ends `ambiguous-delivery` already holds the admission's create-only outcome, so today's `stale-target` transition
  and the store both refuse it (`lane-progress.ts`, `outcome/set-rules.ts`). Closure treats a launched look ended
  ambiguous at a head the change moved off as retired: it holds nothing open, its read is owed again where the
  comparison calls for one, and the driver already reads only the current target's attempts; an exact retry still
  replays it without dispatching. `stale-target` is written only where today's transition can. If the head returns to
  that exact commit the look is current again and keeps closure open, which fails closed; a retirement record would add
  a stored field beyond D1.16's table. Reported at Task 3.6's review.
- **A head back at a look's commit makes the look current again.** 3.1.a's third run stopped on a local receipt whose
  last check saw another head, replayed once the head is back at its commit. D1.12's resume rule confirms it there, so
  it is credited for the tree it read; the phase audit's G5 asked for the retirement to survive, and it was left to the
  build at low likelihood. One rule now covers every such case, the ambiguous hosted look and a reservation with no lane
  admission included: no record of an observed move is stored, which would be a field beyond D1.16's table. Reported at
  Task 3.6's review.
- **A host action's exactness stays as built.** 3.5.a's first run stopped on the brief, which named settlement among
  the host actions needing the branch's live head: settlement checks the pull request's reported head, with local
  ancestry for registration lag (`hosted/settle.ts`). The task asks only that a head accepted locally confers no host
  action, so each keeps the check it has.

#### Asks built after the facts they show (2026-12-17)

Approved by the Owner, 2026-12-17, 2:39 pm CT ("yes, agreed as proposed/recommended"). Task 2.4's build stopped
because the record is to be written at the look's ask and the act the ask approves needs it, while today's
verification closes its task before the Candidate exists and the asks come after; a read-only lookup over Phases 2 and
3 then found fourteen more behaviors of that kind, each needing an ask built in Task 5.1.a, 5.2.a, 6.2.b or 7.2.

- **The rule** (Phase 3's preamble): in Phases 2 and 3 a behavior an ask shows is built as the fact the ask will show,
  stored or returned by its command and tested at the command's result; the ask shows it when its own task builds the
  ask, which lists that content. The lookup's rows, each with its fact buildable now: 3.1.a's owed-read and retired look
  in the ask and its bounded criteria read after sources are emptied (5.2.a, 5.1.b); 3.1.b's owed code pass in the
  publication ask (6.2.b); 3.1.c's resolve as the Errand's gate before its push (7.2); 3.2.a's fix answer and its stop
  in the same ask; 3.2.c's withdrawal in the stop's ask, where splitting an approved code-fix set carries its successor
  disposition's approval and the stop naming that set, and the later-findings disclosure (5.2.a, 6.2.b); 3.3's stop
  ending a held pass in its ask; 3.4.a's no re-marking under a stop; 3.4.b's marks as the only check and the standing
  code pass's design text (5.1.a, 5.2.a, 6.2.b). 3.6's scenarios run through today's commands; its shipped sequence
  applies only where Task 8.1 splits the unit.
- **Task 2.4** closes on its recorder (`54f71cb42e`). Writing the record at the shared ask, the act requiring it and
  the unfinished read go to 5.1.a; the retry across recording, closing the verification task and publishing, and the
  archive's refusal, go to 6.2.b.
- **Fix 6 corrected** (from Task 2.1.b's fix check): the approved text said a refused hosted completion records no
  effective coverage so the readers charge it to the ceiling, but the ceiling reads complete-coverage passes
  (`ceilingPassCount` reads `completePasses`), so that would hand the pass back. 2.5.b now states the outcome: charged
  to the ceiling once, after a reload too, credited to no coverage, bar or discharge, whose readers take the refusal
  from its sealed observations, with no stored field beyond them.

#### Task 2.1.b's re-audit (2026-12-16)

- **Look:** six headless Codex reviewers (gpt-6.3-astra, xhigh), one per phase from 2 to 7, each on a push-disabled
  disposable clone detached at `f45e768a37`, with the spec, task list and notes copied beside it; about 21 minutes
  each, runner independent, no session files loaded. Rubric: `task-audit` at full depth with `source-grounding` at
  `artifact` scope, the held items re-grounded, and each phase's proposed answers checked. Reports in the unit's run
  folder under `audit/phase-<n>.report.md`.
- **Returned:** about 165 findings, all but a few graded `major` and tagged "fix before starting" despite the brief's
  weighing rule; one `critical` design finding (Task 5.5: a cancel's mark beside a receiptless failure cannot tell an
  older build's failed attempt from a finished cancel). Every proposed answer was reported supported or not
  contradicted. Phase 2's G1 (the deleted `assertLocalReviewTargetBase`, `2c2d5ff917`) and G2's stale-target retirement
  checked at source by the author; the rest are unverified leads until disposed.
- **Trend:** the task list's two review passes ended at the cap with findings in new places (pass 2: 11 major); this
  pass finds many more in new places against the merged code. Working memory `d7a97cf9` and `c61e28de` apply.
- **How far the findings fold now** (the Owner, 2026-12-17, 7:50 am CT, answering the 4:32 pm CT ask): enter
  `amend-design`'s gate now for the two design findings (Task 5.5's cancel mark; Tasks 6.2 to 6.4's criteria record
  owed after archive). Dispose Phases 2 and 3's findings for the Owner's approval, and in that set also every Phase 4
  to 7 finding that changes what Phases 2 and 3 store or how they identify and order it: launch fields, launch order
  and its publication link, pass numbering, per-fix answers, the singleton's performance record shape. Re-check
  Phases 4 to 7's other findings against the code as each phase starts, with no new full-depth audit. This departs
  from Task 2.1.b's text, which folds all six phases at once.
- **The gate's answers** (approved by the Owner, 2026-12-17, 10:08 am CT: "yes, agreed"). Phase 5's G1 is a design
  amendment, recorded as A1 below. Phase 6's G2 and D2 are derivation gaps on the task arm (gate step 2), with no row:
  no criteria pass record is owed after the archive, since the criteria read runs before publication (D2.2) and D1.2
  requires its record before the archive; what follows the archive is D1.13's re-marking, witnessed by a launch that
  D1.2 owns "as the vehicle's other review records are", and those reach an archived owner through the branch link
  (`readReviewWorkUnitByRef`), which the archive keeps (it clears the meta's Branch field only). D2.11 already sends a
  post-archive fix to an erratum or the merge ask's choice; the checkpoint's `lifecycle-incomplete` refusal comes first
  (`checkpoint.ts`), so that ask is never reached. Their corrections join the Phases 2 and 3 disposition set: Task 2.3's
  launch writer finds its owner by the branch link, archived units included; Task 2.4's archive refuses while a
  criteria read is pending or unrecorded; Task 6.2.b's read after the archive is a code read whose re-marking launch
  binds to the archived unit; Tasks 6.3.b and 6.3.c send a post-archive fix's outcome answer to the merge ask's choice
  instead of blocking readiness before it.

#### A1 — a cancel's mark decides a receiptless failure beside it (2026-12-17)

- **Finding:** Task 2.1.b's re-audit, Phase 5 G1 (critical), checked at source by the author. A cancel
  (`cancelLocalReviewCommand`) and a failed attestation (`attestLocalReviewWithinLocalReviewLock`) write the same
  record: `terminal-failure`, `consumedPass: false`, no receipt, and the `local` value admission stored
  (`recordLocalPendingAttempt`). Nothing in it tells the writers apart, so the mark rule reads both as cancelled, and
  the build could not produce D1.16's one-window bullet.
- **Superseded text** (D1.16, the one-window bullet): "The older attester reads no decision
  (`attestLocalReviewWithinLocalReviewLock`), so it writes its own outcome, a failure where it holds no receipt, and
  the look ends as that build attested it and not as cancelled. Where that is a failure, the head stays closed to
  another source and a stop until it moves, as a failed run's is today."
- **Gate:** design arm (step 4, a settled statement changes); depth `low`, a determinate correction with no new
  mechanism. Taken: the mark decides. Set aside: distinguishable evidence. The outcome cannot gain a field, since an
  older build's sweep stops on one it does not know, and a third write after the outcome still leaves a cancel
  interrupted after its outcome write ambiguous: it narrows the window without closing it, at the cost of a write and
  its recovery. The cost taken: in that window an older build's failed run blocks neither another source nor a stop at
  that head; a failed run says nothing about the change, and the cancel was the decision made first.
- **Written:** D1.16's bullet revised in place; swept to match, D2.8's cancel bullet and § Testing's "Records from an
  older build"; criterion 29 appended to the spec's Success Criteria and to the task list's; the row under
  § Amendments; Task 5.R after Task 5.5. Task 5.5's Goal and SC13 are unchanged: "an attestation after a cancel's mark
  is refused" holds for this build's attester, as it did before A1, and 5.R covers the older one. Unaffected, checked:
  § Recovery's row for an attestation after a cancel's mark, and § Open Questions' "A cancel's two steps".
- **Capture checks:** spec-review's common reader checks, coherence and grounding over that footprint, no findings;
  `attestLocalReviewWithinLocalReviewLock`, `recordLaneAttempt` and `readLocalReviewReceipts` exist as cited, and a
  cancel re-run leaves an outcome with a receipt unwritten (`cancelLocalReviewCommand`). Task-audit at grounding-only
  depth over 5.R, no findings. The independent pass is omitted at depth `low`, so no pass folded anything and no
  post-settle reread is owed.

#### Task 2.1.b's dispositions for Phases 2 and 3 (2026-12-17)

Approved by the Owner, 2026-12-17, 10:49 am CT ("ok, agreed"), as recommended. The set covers Phases 2 and 3's
findings and the Phase 4 to 7 findings that change what those phases store or how they identify and order it. Every fix
is a derivation gap or a change of how (gate steps 1 and 2): no amendment row, no spec edit, no stored field beyond
D1.16's table, and no register row added or widened. IDs name the report, then the reviewer's own ID (P2 G1 is Phase
2's G1); the reports are in the unit's run folder under `audit/`. "Verified" means the author read the deciding claim at
source on `337420f130`.

- **Phase 1's handoff.** Phase 1 ends at `dd8c2e5fbb`. Its comparison API is `compareReviewToHead`,
  `buildReviewDifferenceInput`, `buildLocalCompleteReviewInput`, `checkReplacementRefs`, `resolveReviewMergeBase`,
  `deriveLocalReadStartingPoint`, `deriveAcceptedStopStartingPoint`, `applyAcceptedStopFix`,
  `compareAcceptedStopToHead`, `admitHostedReview` and `completeHostedReview`. On the merged head its modules call only
  one another; no review command calls them yet (traced by the author).
- **Choice 1, how a look is retired** (P4 O3, P3 A2): today's `stale-target` ending at a moved head, which blocks
  nothing at the new head (`isBlockingReviewOutcome` and the driver read only the current target's attempts), and at a
  stop's own head the stop's own retirement of the pending attempt (revised by the fix check, below). Set aside: moving
  D2.8's mark into 3.1.a, which would change D1.16's mark row, open A1's older-build window in Phase 3 and widen A1.
  Folded into 3.1.a and 3.2.b.
- **Choice 2, a singleton's lane lineage** (P2 O1; `resolveLineage` gives a work unit the Candidate's lineage): keep it
  through Phase 3, with the new records naming the unit; 4.1.c moves it with the boundary's new version. Set aside:
  moving it in 2.3.a, where the Candidate boundary's readiness, which binds Candidate evidence, could fail until 4.1.c.
- **Fixes, each folded into its task:** 2.2's sites (P2 G1, G2, P3 G8, G9; verified); launch order by recorded time (P2
  I1; the replay reuse and publication link were cut by the fix check); launch after prechecks and a named request
  admitted only on an unchanged observation (P2 M1, O4, S2; verified); launch request ID from stored facts (P2 I3;
  verified); numbering across every lineage of the owner (P2 O2, P4 A1, P3 A1; verified); the approved-fix check and key
  against the allocated pass, no field added (P2 G4, R1; verified); a singleton's fix performance (P2 I2, P4 I2, P5 I4;
  revised by the fix check); the refused hosted completion's credit (P2 I5, I6, P5 I7; revised by the fix check); a
  bounded criteria fix read never over the cap (P5 U1; verified); a launch for a post-publication fix's answer (P5 A3);
  the stop and hold reaching every head (P3 C2, D2; verified); disposal after the head moved (P3 G10; verified);
  performed meaning the performance record (P3 O3; revised by the fix check); the archived owner, from the gate's answer
  (P6 G2, D2, P2 A3, P3 T3); a passing gate result (P2 T3); the segment range (P3 M1; replaced by the fix check's Choice
  B).
- **Covered by the task as written:** P2 T1, O3, A2, R3; P3 G1, S2, M2; P3 O2 (4.1.c); P6 U2.
- **Left to the build**, case · likelihood · loss if the build misses it. Each builder is given its phase's report.
    - Base and target: P2 U1, a tip missing locally or a non-default remote · low · 2.2's failed-read test fails
      first. P2 S1, a stack route re-sourcing from HEAD · low · stack tests catch it. P3 S3, a retained ancestor
      proving a head ahead · low · 3.5.a's refusals. P3 I2, projected-path context omitted · medium · a needless read
      after a regenerated spec. P3 I1, read input dropped on replay · low · 3.1.d's input test. P3 I3, conflict-only
      paths in chunk metrics · low · 3.1.d's sizing bullet.
    - Allocation and lanes: P2 G3, a redo caught as a retry · medium · 2.3.c's redo test. P2 I4, two request IDs past
      the lane lock · low · 2.3.c's concurrency test. P2 G5, an owed pull-request pass refused after emptying · low ·
      2.3.c's emptied-list test. P3 G4, emptied sources failing before the no-op · low · 3.1.a's emptied-list case.
    - Hosted: P2 G6, the original not replayed after a newer success · medium · 2.5.c's replay test. P3 G7, a late
      review on a retired head · low · 3.3's bullet. P3 A2's rest, replay racing retirement · low · 2.5.c's tests.
    - Criteria and launch: P2 I1's rest, the sizing handoff · low · 6.1.b owns it. P2 I7, recording twice · medium ·
      2.4's one-record test. P2 T2, digest vectors · low · 2.3.b. P3 I7, a superseded criterion with unchanged text ·
      low · 3.4.b. P3 T3's rest, a marks-only witness · low · 3.4.a.
    - Binding: P2 I2's rest, a binding lost on reconstruction · low · 2.3.a's round trip. P2 O1's rest, binding tests
      before a launch exists · low · seeded fixtures.
    - Closure and acts: P3 G2, the Errand merge's own clearance · medium · 3.1.c's compare-again tests. P3 G3, a
      carried producer as a current attempt · low · 3.1.b. P3 G5, three stale-receipt paths · low · 3.3. P3 G6,
      next-pass checks refusing an ordered read · medium · 3.1.d's base-deletion test. P3 S1, no act discriminator on
      resolve · low · 3.1.c. P3 I4, a merge result not resumable · low · 3.1.b. P3 O1, tests before their writers ·
      low · seeded fixtures and 3.6. P3 T1, one refusal hiding another · low · 3.6. P3 C1, a filter erasing the
      retired-work refusal · low · stack and saved-plan tests.
    - Stop and hold: P3 D1, the command's shape · low · 3.2.a. P3 D2's rest, a fresh hold after a stop released one at
      the same head and count deduplicates · very low · that hold is lost. P3 I5, a stop adopting an unlinked head ·
      low · 3.2.b. P3 I6, a hold filtered with grants · low · 3.3. P3 T2, a stop changing gates · low · 3.2.c.
    - Others: P3 I8, conflict exits · low · 3.5.b. P2 A1, which run counts · low · 2.6.b settles it. P2 C1, a refused
      evaluator result left admitted · low · 5.2.a. P2 R2 and P3's three minors: wording.
    - Left to their phase's entry: P4 T2 (4.2.c), P5 I3 (one witness per approval), P5 I9 (5.5).
- **Read and ruled out of this set:** P4 D1, O2, S1, I3; P5 G2, I1, D3; P6 G1, D1, I1; P7 G4. Phase 4 to 7's other
  findings were read by title and are re-checked as each phase starts.
- **A stale citation:** D1.4 says `assertLocalReviewTargetBase` requires the local base branch; `2c2d5ff917` deleted it
  with the frontline lane. The design holds; Task 2.2 names the sites that remain.
- **Trend** (working memory `c61e28de`): the task list's third look drew many major findings in new places, so only the
  fixes above were folded and no further audit of Phases 2 and 3 runs. A narrow fix check reads the edited tasks.

#### Task 2.1.b's fix check (2026-12-17)

One fix check over the folds above, the change from the task list as reviewed to the task list as settled, by a headless
reviewer (gpt-6.2-sol, xhigh effort) on a disposable clone at `337420f130`, 585 s. It returned eleven major findings
and the verdict that the folds left failures; each was verified at source by the author. Seven traced to text the folds
added, so the text was cut back rather than repaired. Approved by the Owner, 2026-12-17, 11:14 am CT ("ok, agreed on
all, yes"), with no second fix check and the segment-range friction captured to the inbox.

- **Choice A, a stop given while a look is pending at its own head** (revises Choice 1 there): the folded rule read an
  ending at or after the stop's `decidedAt` as the stop's, which would hide a failed run attested after the stop; D2.8
  keeps that blocking. Now the stop retires the exact attempt under the lane lock with `stale-target`, through a call of
  its own (`retireStalePendingAdmission` retires nothing at an unchanged target), and the driver stops blocking on a
  `stale-target` at the current target (`isBlockingReviewOutcome` blocks it, `lastEligibleAttempt` takes the current
  target's last attempt). Attest already refuses a complete result on a receiptless `stale-target` attempt. Set aside:
  D2.8's mark in Phase 3, a design change widening A1. Task 3.2.b.
- **Choice B, the segment check:** `arc check segment` takes no range (`arc check run --range [base]` does), so after
  Phase 2's push it covers Phase 3's commits; Phase 2's took `arc check pre-push` at that push, and 3.6 records both.
  Set aside: an added `arc check run --range` from Phase 2's start.
- **Fixed:** the Candidate correction proof reads the admission's observed tip for its merge base and the subjects it
  compares (2.2); replay reads the admitted target before a fresh tip read (2.2); "an unchanged observation" is the
  launch's recorded base tip and head, since the request ID holds the merge base (2.3.c, and § Proposed answers);
  through Phase 3 a singleton's fixes keep the Candidate response path and 4.1.c switches them (2.3.a, 4.1.c); a refused
  hosted completion records no effective coverage when written, so readers stay as they are (2.5.b); a response with no
  fix is performed at its approval (3.1.a). The correction proof and the response path are what keeping the Candidate's
  lineage through Phase 3 costs (Choice 2).
- **Cut:** launches equal but for their time are no longer one replayed launch, since D1.2 lets several criteria
  launches share a head; the publication record names no launches, which would have added a stored field D1.16's table
  lacks, since a launch recording a fix's after-publication answer is post-publication by that answer.
- **Left to the build**, case · likelihood · loss: an interrupted criteria launch left with no record · low · an orphan
  launch until the read's rerun, which D1.2 prescribes, replaces it. A stop and a read recorded at the same instant ·
  very low · the starting point decided by key order. Withdrawal then republication counting an earlier
  after-publication answer · low · one needless alignment check (Phase 6's entry).
- **Deferred to Phase 6's entry:** a fix after the archive. `lifecycle-record.ts` sets `complete` only with no artifact
  fact, and `checkpoint.ts` and `merge.ts` both block on it, so `missing-completion-notes` would refuse before the merge
  ask offers the erratum or new unit; Task 7.1.b still asks for the alignment check without the archived branch. Phase
  6's and 7's builders get the report.

#### Phase 4's entry re-check (2026-12-18)

The Phase 4 findings the re-audit left to this phase's entry, re-checked at `4a30f834c5` by a headless reviewer
(gpt-6.2-sol, xhigh effort) on a disposable clone, 576 s: 22 findings, 4 holding as written, 15 in a changed form, 3
covered by the task text. The author verified the deciding claims of those recommended for a fix at source. Approved by
the Owner, 2026-12-18, 12:29 pm CT ("yes, agreed - approved"), as recommended. Every fix makes a task produce what the
spec already states (gate steps 1 and 2): no amendment row, no spec edit, no stored field beyond D1.16's table.

- **Fixed in 4.1:** Candidate readers outside the named paths, and `arc attest` on a singleton (G2: 4.1.e, 4.1.g); the
  checkpoint's ready result and handle (G3: 4.1.d); the status projection's and reopen's boundary readers (O1's first
  part: 4.1.c); the two remaining Errand merge refusals, state and reason named apart (G4, minor 1: 4.1.d); two base
  moves keeping the original producer (G5: 4.1.g); one readiness derivation over what closure and verification read (I1:
  4.1.c); the store axis (T1: 4.1.a, 4.1.d); what the acceptance cases assert (M1: 4.1.g).
- **Fixed in 4.2 and 4.3:** text asserting a full approved scope and an absent scope read as full (G6: 4.2.c); a retired
  frontline member record (C1: 4.2.d); older decisions at the same owner, head and count (T3: 4.2.a); a derived answer
  keyed on every input or not reused (I5: 4.3.b, the smallest fail-closed fix, since a wrong reuse could land unread
  content).
- **4.4 cut back to one rule.** D2, S2, S3, I6, I7 and I8 all come from a removal not shown to be allowed, so the task
  states one rule (proof of the exact owner and of the record's ending, under the lock that admits to it; shared records
  never edited for one owner; run in `runStoreTeardown`) instead of six repairs. Its replay bullet takes D1.18's full
  wording.
- **Won't fix:** O1's second part, unusable continuations between Phase 4's own commits, since those commits never ship
  alone.
- **Covered as written:** G1 (4.1.b), I4 (4.3.b), minor 2 (4.2.a, 4.4). § Proposed answers' answer for 4.1.f is
  supported. P4 T2 is settled at 4.2.c's entry. Each Phase 4 builder gets the re-check report.
- **The Windows near-limit case: no change here and nothing routed.** The two time-outs of
  `pre-publication-policy-replay`'s design-authority case were different cases, and neither is the branch's. In hosted
  run `50223867473` the in-repo case timed out (31.0 s; `main` takes 13.2 s) while both ref cases passed at about 22 s;
  cases beside it in files this branch does not change slowed over the same stretch, so a slow runner is the suspected
  cause. On the desktop's Windows side the ref case timed out. That one sits near its 30 s limit on either tree:
  measured alone with the limit lifted, 26.6 s at the merge base `9882ddf83e` and 26.1 s at `4a30f834c5`; Linux takes
  1.7 s at both. The branch adds about 13 Git calls and no `gh` call, with no measurable cost. project-manager.ARC,
  asked on the Owner's word (2026-12-18, 12:29 pm CT), answered that `test-suite-contention-hardening` already sizes
  every case's limit from `main`'s nightly samples with a Windows factor (its Task 5.5), this file's included, so it
  needs no entry. The case stays tight on Windows until those limits land, and a time-out there in a later dispatch is
  read against this.
- **Phase 4's build order.** Task 4.1.c and the singleton half of 4.1.d are one build and one commit. Traced on one
  approved fix before the checkpoint: once 4.1.c writes a singleton's fixes through its own binding, the Candidate
  records no approved response, so the checkpoint's `candidate-unexplained-delta` arm refuses the moved head, and the
  only way on is a new root. Set aside: a bridge keeping the Candidate arms alive between the two commits, which 4.1.d
  would then delete, since Phase 4's commits never ship alone. The Errand merge's half of 4.1.d shares no file with the
  boundary and is built first. This is build order; no task text, criterion or design statement changes.
- **The Errand merge's removed results and the shipped text.** `run-errand`'s passage on
  `applicability-judgment-required` and the tests that read it stay until Task 7.2, which owns that text; from 4.1.d no
  command returns the state, so the passage is never reached.
- **For Task 4.3: what one local prepare reads, and the branch's own Windows limits.** `errand-base-conflict.e2e`'s
  "compares the committed resolution and supplies its conflicted paths before any push" fails on Windows in both a
  hosted run (`50349971013`) and a desktop run: one CLI call passes the test helper's 20 s limit. It is slow, not hung.
  On Linux that call, `arc review local prepare` with complete coverage, takes about 1 s and starts 215 Git processes,
  among them 67 `cat-file`, 39 `for-each-ref`, 37 `rev-parse` and 30 `config`; the prepare before it, refused for a
  coverage choice, starts 130. 4.3.b's counting test covers this command. The new e2e cases of `errand-review-closure`,
  `errand-review-comparison`, `review-accepted-stop` and `publication-post-ready-pass` that stopped at their 60 s or 120
  s limits ran on one overloaded hosted shard. Once 4.3 closes, run these files on Windows again and give any case still
  past its limit a measured one, since they are this unit's own tests.
- **The checkpoint's handle keeps its contents.** The combined 4.1.c and 4.1.d build stopped on 4.1.d's line that the
  handle binds the base, closure and verification: its stored composition holds none of them, and it never held the
  Candidate's version, which is a guard read before it is written. The Owner approved the ready result binding them; the
  handle was added in folding that into the task, and the line is corrected to what was approved. Nothing is lost: the
  merge reads closure again at the live base, and the handle already pins the head and the lifecycle version, which the
  merge gate's evidence and the closed verification task belong to. Set aside: a new member on the composition record,
  or a proof in the handle's syntax, which the merge would compare with nothing, and which a base-only move that keeps
  the approval (Task 3.1.b) would contradict. The design holds (gate step 1).
- **Phase 3's platform dispatch (runs `50349971013` and `50362880790`, both at `4a30f834c5`).** The first was cut off at
  the 60-minute job limit on both platforms: its 325 files were planned as one shard each, the fault the inbox already
  holds. Before that, macOS finished 90 files with two failing cases and Windows 23 files with 94, most of them failing
  in `main`'s nightly too (`50019012247`, `50264924094`) or new cases at their limits. The second ran the files that had
  not run, less 25 already failing on `main`'s Windows nightly: macOS passed all of them. On Windows both attempts
  failed only on the 30 s limit, 13 cases both times: 12 in `pre-publication-delta` and one in
  `store-lifecycle-consumers-differential`. `main`'s nightly takes 18 to 31 s for the same cases. The verdict script
  calls ten the branch's because they passed on `main`; the count of Git processes does not support that. Over those two
  files and `respond-errand-context` the branch starts 16,074 against the merge base's 16,317, and each case that failed
  twice is within 6% of its count on `main`. No macOS result from this branch covers the 12 of those 25 files that macOS
  had not reached.
- **Phase 3's Windows result is closed: near-limit time-outs not caused by the branch.** Decided by the Owner
  (2026-12-18, 2:08 pm CT: "let's get the PM's input, but if they agree, yes"); project-manager.ARC agreed at 2:09 pm CT
  from the raw reports of both attempts and `main`'s last five nightlies. All 12 `pre-publication-delta` cases timed out
  on `main` itself in nightly `49507402249` (2026-12-15), which this session confirmed; the verdict script reads only
  the newest nightly, where the file ran fast. The 13th case passed on all five nights at 22.5 to 29.4 s. Against
  nightly `50019012247` the file ran at 1.39 times where the run's median was 1.35, so the gap first seen against the
  newer nightly is within its spread. Limits unchanged and no further rerun; `test-suite-contention-hardening` sizes
  both files from the nightly samples.
- **Not yet run on macOS from this branch, for the rerun after Task 4.3 and to be named in the phase report:** in
  `__tests__/integration/`, `review-fan-out-lifecycle`, `review-status-base-movement`,
  `review-status-errand-base-movement`, `review-status-errand-correction`, `review-status-errand-fallback`,
  `review-status-native-defaults`, `spawn-rollback-ownership` and `store-lifecycle-storage`; in `__tests__/unit/`,
  `handlers/lifecycle-collaboration`, `handlers/lifecycle-verbs`, `scripts/review-gate/status-composition` and
  `work-unit/store-read-consumers`.
- **Briefs for later review, fix-check and verify runs** (from 2026-12-18, 2:08 pm CT; the Owner's decision of 12-17,
  3:55 pm CT, as project-manager.ARC relayed it). Such a run can no longer write outside its clone, and a refused
  command is not retried. Its brief has it keep a working report in `review-probes/` and give the finished report as its
  final message; if it stops early, the working copy is taken from there. Host calls, pushes and writes elsewhere are
  this session's. Build briefs do not change.
- **Before Task 5.2 (from project-manager.ARC, 2026-12-18, 2:28 pm CT).** Two of `queue.ARC`'s Errands reach Phase 5. 4b
  gives `arc review respond`'s report a required trigger class per finding and labels findings by their own IDs, which
  overlaps Task 5.2.b's first bullet, and turns the disclosure line into one sentence shown only when the reviewer read
  the author's notes or a review it was not assigned. `queue.ARC` tells this session when it merges: merge `main` then,
  before 5.2 is built, and re-read 5.2.a and 5.2.b against it. 4c adds a command that renders planning and verification
  reports, registered in `src/cli.ts`'s `reviewCmd` block, apart from this unit's lines.
- **4b landed (#1564, `cdb4fe860e`; from queue.ARC, 2026-12-18, 8:23 pm CT).** `main` is merged here once Phase 4 closes
  and before Phase 5 builds. What it changes for 5.2 and for this branch's tests: `arc review respond`'s first call
  requires `report.triggers`, one `{ findingId, class }` for each finding verified at source and none for another, with
  class `seen`, `normal-use`, `unusual` or `contrived`, and stores none of it; a finding's label is the number ending
  its own ID, and the whole set falls back to the reported order where one has none or two share one; the
  `awaiting-approval` payload gains a required `showReportWhole`; `disclosureLine` is null unless the evaluator read
  something that may hold the author's notes or a review it was not assigned, with the receipt unchanged; an instruction
  file an evaluator lists ends in a space and `(instructions)`. 5.2.b's labels are therefore partly built: re-read it
  against that, with 5.2.a.
- **A rename after pre-publication, fixed in the combined 4.1.c and 4.1.d commit.** `arc rename` refused a unit once a
  Candidate was stored. A singleton has none now, so the rename would have passed and left a boundary naming the former
  slug, which no command can read. `checkRenamePublication` refuses on a recorded boundary too, whatever its version:
  today's refusal kept, no new rule. The in-repo command already checked both records.
- **Task 4.1.b's refusal does not cover the in-repo store.** That store keeps its Candidate (§ Non-Goals, State kept on
  the branch), so its checkpoint still needs `arc attest` and the selections, and refusing either would strand it. The
  same holds for 4.1.e and 4.1.f. No task text changes.
- **Tasks 4.1.b, 4.1.e and 4.1.f are one build and one commit.** First briefed as three snapshots; the builder stopped
  after 29 minutes, since each depends on the others. 4.1.f also ends an off-branch Errand's older carry proof
  (`readLegacyCarryProof`), which D1.15 replaces with the comparison. 4.1.g follows as a run of its own, since it tests
  what the three leave.
- **A singleton's saved Candidate-era replay ends in 4.1.e, not in Task 4.2.** § Phase 2's build order left it to 4.2.
  Kept past 4.1.e it contradicts both of these tasks: its continuation can offer the selection 4.1.b refuses, and its
  convergence step runs the scoped `arc attest` 4.1.e refuses. 4.1.e's text already has a singleton's landing read no
  Candidate record, and D1.16 has a unit in the middle of its review redo it. So any older boundary on a singleton, with
  or without its saved token, composes the fresh route, and nothing it carries binds the new review. Task 4.2 keeps the
  rest: which older looks, stops and approvals count, and what the first ask says about them. Build order only; no task
  text, criterion or design statement changes.
- **A test misclassified in 4.1.a's inventory:** the first case of `store-ref-candidate-slug-reuse.test.ts` (listed C)
  runs the selection command on completed units with no delivery plan, so it is a singleton case and takes the new
  refusal.
- **A delivery plan is found by name, not by UID: routed, no change here.** Found by the 4.1.b build, which reproduced
  it. `DeliveryPlanV1Schema` stores `workUnitId` as a slug, and a slug is free again once its holder is archived
  (`checkCreationAdmission`), so an archived unit not yet merged, whose name a live unit with a private plan has reused,
  reads as having that plan and takes the Candidate route. The gap predates this unit. This session recommended won't
  fix; the Owner said no (2026-12-18, 5:00 pm CT, through project-manager.ARC): it is covered by `64e10f25`, which
  `delivery-rebuild-continuity` owns (its draft § Stored formats and criterion 27, the authoring unit's UID on plans).
  Routed there as `63677e36` on the Owner's approval in this session (5:01 pm CT), naming the lookup this unit adds
  (`readSingletonPublicationOwner`). This unit adds no rule, second selector, stored field or test for it.
- **Between Tasks 4.1.e and 6.2.a nothing stages a singleton's review copy.** Under `storage.track_design_docs: specs`,
  `arc attest` exported and staged it (`exportWorkUnitSpec`). 6.2.a already has publication export and commit it before
  the push. Phase 4's commits never ship alone, so the gap is inside this branch.
- **Added to 4.1.g's list (gate step 2, a derivation gap; no row).** Eight off-branch cases of `publication-spine.e2e`
  ended with the Candidate route, and their in-repo halves stay. Two of the behaviors they covered still hold on a
  singleton and no singleton test drives them: findings all declined or deferred need no further pass, and a clean look
  at the ceiling publishes. 4.1.g drives both.
- **For Task 4.4:** the build did not run `arc abandon` or `arc teardown` on a singleton whose stored boundary is an
  older version. 4.4's fixtures include one.
- **Tasks 4.2.a, 4.2.b and 4.2.d are one build; 4.2.c is one run with no product code.** The fields for a fix's approved
  scope and every reader of them change together in Task 5.3.b, with 4.2.c's inventory and tests moved there: a stage
  whose readers accept both while every writer still writes them serves a rollout this repository does not need. No
  stated outcome changes (gate step 1).
- **P4 T2, approved by the Owner (8:00 pm CT, "yes, agreed", with "see dev-rules.project wrt pre-release status").** One
  run of `main`'s own build against records this branch writes, one new kind at a time, with the results recorded here:
  no product code and no permanent test. It is rerun if a stored format changes before the landing.
- **What a leftover older review does on the new build, read in the code.** A pending one, local or hosted, stops every
  new look with "finish or cancel it" (`pendingReviewPassBlocker`, `assertHostedLaneAvailable`).
  `arc review local cancel` ends a local one. A hosted one has no cancel: `arc review hosted await` ends it once the
  reviewer answers or the pull request's head moves, and needs no launch (`observeHostedCompletion`); with no answer and
  no new head it stays, as today.
- **The PM's conditions (8:08 pm CT).** (1) Test the cancel the notice will cause: made on the older build, so a
  `terminal-failure` with no mark. After the upgrade a fresh look at the same head is admitted from the same source and
  from another, and so is an accepted stop; a cancel on the new build is a second case. (2) Test the leftover hosted
  one. (3) D2.6's promotion list of approved fixes not yet made is permanent and stays; Task 5.3.c already builds it.
  (4) The amendment is a CUT that names who holds such records and what they lose (ADR-047 rule 5); it also supersedes §
  Rollout's sentence on the review terms and the matching clause of Task 4.2's goal.
- **Task 4.2.c's run (2026-12-18).** `main` at `cdb4fe860e` read records written through the real commands by this
  branch with Task 4.1.g applied (tree `a165b3b9f9`). One scratch repository per case, each with a second checkout
  holding a unit of its own, and every result compared with a control that stored nothing new. The cases: a launch with
  its look pending, a confirmed local result, a singleton's first approval evidence, an accepted stop, a held additional
  pass, and a boundary ready and published.
- **Another unit's older checkout is unaffected in every case:** session start, `arc status` with and without
  `--project`, save, sync, the Errand list, its own `arc attest` and its own local review. Only `arc status <slug>`
  naming the unit with a new boundary refuses, with updating the CLI as the remedy.
- **The sweep reads the new in-flight record.** With an unknown field put into that record the older build refuses; as
  written, it reads it, leaves it unchanged, and this branch's build then attests the look.
- **The unit's own checkout put back on the older build.** A launch is read and the projection is ready. A new boundary
  refuses with the CLI update as the remedy. A new decision choice or a singleton's evidence also stops it, at
  `arc review local prepare` and pre-publication, but the listing (`fact-access.ts`) says "Repair the stored entry at …,
  then retry" and never names the update, so D1.16's sentence and Task 4.2.c's expectation are wrong there. It takes a
  unit that has new records and is then run on an older build: contrived. Won't fix, with the sentence corrected (A4;
  the Owner, 8:58 pm CT: "yes, agreed").
- **The scripts are kept for the repeat** over Phase 5's shapes. Not covered here: a hosted completion's observations
  and a criteria pass record's launch, which the repeat adds.
- **Task 4.2 as built (2026-12-18).** The build found two gaps beyond the listed cases: an older additional-pass
  decision at the same head and count still reached the policy as live authority, and a hosted settlement given an older
  approval posted its reply and resolved the thread. Both are gated. One change was made after the build: its refusal
  for a pending local look offered only the cancel, which would have told a session whose reviewer was still running to
  throw that look away, so the attest is named first.
- **One pending case no command ends at its head.** A hosted request whose process died after it was recorded as
  admitted and before its provider answered has no saved handle. The await needs one, and repeating the request stops
  with `ambiguous-delivery`. It takes a crash in that window, on an older build, in a unit still mid-review when it
  merges `main`. Class: contrived. Won't fix (the Owner, 2026-12-21).
- **Task 4.3 measured before it is built (2026-12-18, at `7163462d69`).** Every Git process that each command of a
  singleton's and an Errand's clean landing starts, traced (`GIT_TRACE2_EVENT`). Starts, then exact repeats: local
  prepare 154 and 104, attest 132 and 94, pre-publication 207 and 167, publish 201 and 159, a resumed publish 160 and
  125, checkpoint 200 and 152, merge 168 and 121; an Errand's prepare 155 and 104, attest 142 and 104, push ask 77 and
  52, merge ask 83 and 53, merge 156 and 118.
- **Where the 1,530 repeats are.** The store's object readers 34%, its `refs/arc/` listings 22%, the identity's `config`
  read 14%; the test's own GitHub double 7%; the common directory 3%, `git --version` 2%, and the rest, mostly facts of
  the exact head, about 17%. So passing one publisher down, the part D1.17 names first, removes 40 of them.
- **Task 4.4 is built before Task 4.3.** `store-cross-call-sharing` builds the read session those store repeats would
  use and leaves the review commands' reads out (its Non-Goals). It is in verification. 4.3 is built once it is on
  `main` and merged here, over its session rather than a second one, and the trace is run again before and after. If it
  has not landed when 4.4 closes, 4.3 is settled then.
- **Task 4.3 under ADR-048 (2026-12-21).** `store-cross-call-sharing` landed (#1567, `90c0efa2ec`) and is merged here; it
  replaced ADR-043 with ADR-048, whose rule 3 has every object read under a review lock take fresh evidence. D1.17 allows
  one read per lock scope and the ADR is the stricter, so no store capture is shared inside a review lock: the command's
  read session is suspended there, and a fact a locked step needs twice is read once and passed down, which is what the
  counting test asks. Neither text changes. Measured on the merged tree over both landings: of 1,530 repeated Git
  starts, 946 fall outside every review lock, 519 repeat one under the same lock (117 of them identity, version and
  common directory, which the command may keep) and 65 are first under a new lock. The merge alone removed none, since
  no review command opens a session yet.
- **Task 4.3 as built (2026-12-21).** Traced on one base with the projection on: 2,092 Git starts to 1,310, and 1,530
  repeats to 740. Outside a review lock 946 became 259; under the same lock 519 became 432, nearly all store reads,
  which ADR-048 keeps live. Identity, common-directory and Git version repeats are gone. Per command, starts before and
  after: local prepare 154 and 127, attest 132 and 103, pre-publication 207 and 75, publish 201 and 154, checkpoint 200
  and 100, merge 168 and 112; an Errand's status 119 and 53, merge ask 83 and 41, merge 156 and 91.
- **Where 4.3 went past its brief, and why it stands.** Five sites held one base tip for a whole command; two of them
  could serve a tip read before a lock under it, which D1.17 rules out. All five now read it at each use, and the
  measured commands read it no more often than before. Pre-publication keeps one observation, because an existing test
  asserts it; only a stack member's path reaches that reader, which this unit leaves as it is.
- **What a stack member's checkpoint now repeats.** It held its computed Candidate target for the command. No derived
  answer is kept now, so it is computed at each of up to three uses, over Git answers that are.
- **What this clone's review state holds (2026-12-18).** Written since the storage cutover of 2026-11-30: `in-flight`
  (370 records, 361 of archived or removed owners), the hosted-request entries in `identity`, and `sources`. Not written
  since 2026-11-27 or earlier, and naming no UID: `operations`, `evidence`, `outcomes`, `retired` and `quarantine`,
  about 3,100 files. Task 4.4's rule takes a record only on proof of its exact owner, so no terminal act could remove
  those; D1.18 still names them. Proposed to the Owner (A5): the removal covers the first three only, and these are
  cleared once by hand, on the Owner's word, after this unit lands.
- **Task 4.4 as built (2026-12-18).** It removes the three current kinds only (A5). A source descriptor names no owner,
  so it goes with the last in-flight record that names it. Of this clone's hosted-request entries 134 name an owner and
  695 don't, and of its 483 sources 299 are named by no in-flight record; those are kept.
- **Tried on a copy of this clone's real review state.** The copy was mounted at the clone's own path, since a source
  records where its checkout sits and one at another path is refused. The first run took 24 s and removed 359 of 370
  in-flight records, 133 hosted-request entries and 177 sources; the second took 0.2 s and removed nothing. It kept
  every record of the three live units, and the one pending look of an archived unit with the record beside it. The
  older directories were unchanged.
- **A limit at `arc abandon` and `arc decompose`, for the Owner.** Both move a design unit's records into history before
  teardown runs, and the store accepts no new outcome there, so the unit's own pending look can't be ended and its
  record and source stay, with a notice. Ended ones go. It takes abandoning a unit with a review still running; what
  stays blocks nothing, and the general sweep releases the source's checkout once it expires. Class: unusual. Won't fix
  (the Owner, 2026-12-21). The other way was a store rule that admits one kind of write after retirement.
- **The PM's notice at this unit's merge** asks each live session, before it merges `main`, to finish or cancel pending
  reviews, settle findings already shown, make approved fixes and answer open hosted threads, and carries the review
  terms for units past the gate that shows them. This unit sends the PM those terms, as shipped, before its merge ask.
  Likely mid-review then: `test-suite-contention-hardening`, perhaps `ci-cross-platform-hardening`, and one or two
  Errands; no project outside this repository.

- **Phase 4's close (2026-12-21, 1:11 pm CT).** Pushed `4a30f834c5..f85ec472ce`; its `arc check pre-push` passed 10
  checks, reused 9 and did not select 1 (`lint:md:underwrap`). The Windows and macOS files are the phase's own changed
  tests, the tests of its changed modules, those importing its changed fixtures and the reruns owed, 298 in all, sent as
  three dispatches in turn. The planner has recorded times for few of them and would put them all in one shard. Eleven
  more import a changed fixture only and already fail on `main`'s Windows nightly (`50769072205`): left to it.
- **The first of the runs (`50877732282`).** macOS ran all 74 files and failed four cases, all in
  `store-lifecycle-storage`, with the text of `main`'s nightly `50769072205`. Windows was cut off at 60 minutes with 33
  files reported. The planner had weighed the 74 files at 3.9 minutes; those 33 alone held 135. Three of this branch's own
  cases passed their limits: one in `errand-review-comparison` (60 s) and two in `errand-review-closure` (120 s), at
  about 5.5 times their Linux time. Three more files failed that also fail on `main`'s nightly. "reroutes changed
  reviewable content…" passed. The rest is repacked by nightly durations into four runs of about 89 minutes of file time
  each, with the two files whose limits changed run again.
- **Tonight's first two runs tested one file each (`50930087932`, `50935553271`).** The batch files listed one path per
  line, and the targeted job reads only the first line, while the planner counts every word, so its "65 files" hid it.
  Earlier batches were space-separated. The one file, `errand.e2e`, failed two cases on Windows with the text of
  `main`'s nightly (a real `gh` call without a token). The four runs were started again with the paths on one line.
- **Tonight's first three batches at `f0130cb443` (runs `50944173372`, `50951445919`, `50957566439`).** Each ran as one
  Windows shard of 65 to 67 files, since the planner has few recorded times. macOS: one batch clean; the four
  `store-lifecycle-storage` cases fail with `main`'s nightly text (`50769072205`); and the case below. Windows, 145
  failures. Compared with the nightly, temp-directory names set aside: 30 match its text and 30 differ only in detail
  within the same failure (ENOENT under the runner's temp folder, a local prepare's `unexpected-failure`, `gh` with no
  token), and 27 are cases the nightly never reached in files that fail there; these are `main`'s. The branch's own:
    - `store-ref-review-root-selection-snapshot`, "refuses publication when its readiness read meets competing frontline
      roots", fails on every platform, Linux included: its fixture writes a Candidate-backed boundary, which Phase 4
      made the older shape, so publication stops on the boundary before it reaches the frontline refusal. The store
      suites run only in `test:store`, which the per-task checks leave out, so it went unseen since Phase 4. The full
      store run at the 5.3.c growth tree (470 files, the full-run-only conformance sets left out) found one more of the
      kind, `store-ref-checkout-layout`'s Candidate read through the primary checkout's store, now `null` for a single
      change, and `store-ref-inbox-cli`'s inbound age, a test that reads today in UTC and fails every evening on `main`
      too (captured, `4d30e307`). The two Phase 4 cases and `active-review-access` are fixed in tests only
      (`00e0a1b6e5`): the twelve suites they reach pass on macOS, and the three files on Linux.
    - `active-review-access` (four cases, Windows only): Phase 4's singleton check reads the configuration from the
      test's fake `/bound` and `/unavailable` paths, which Windows does not take as a root. A test fix.
    - 25 time-outs, 7 of them in this branch's `review-accepted-stop.e2e`. The fourth batch (`50964207151`): macOS
      clean; Windows 39 cases with `main`'s text and 5 more time-outs. The twelve files with a time-out ran again at
      the same head as `50969712732`, still one Windows shard: macOS clean; Windows 99 failures, 70 with `main`'s
      text or its kind, and 29 from load. `errand.e2e` traded its 10 time-outs for 18 seeding failures (a missing
      project identity, inbox or owner right after setup) and 3 time-outs, where alone at the same head (the
      mistaken one-file run, `50930087932`) it failed only `main`'s two cases; 10 more time-outs in four files. Of
      `review-accepted-stop.e2e`'s seven, one remained: "supersedes an unperformed errand fix approval after a stop",
      60 s at that head, 25 s on Linux now. Windows ran the file at three to six times its Linux time, and two more
      cases passed within 6 s of 60 s: its cases now take 180 s and its three multi-step groups 360 s (`c3b3a0e1ae`),
      the margin Phase 4's three files took. A one-shard dispatch of heavy files loads a Windows runner past what
      `main`'s seven-shard nightly does, so the rest is left to the nightly after the merge.
- **Windows and macOS runs start after 5 pm CT until Wednesday night, 2026-12-23** (the Owner, 2026-12-21, 2:00 pm CT, to
  project-manager.ARC: "yes, I agree with your proposal here overall"). It covers a phase's selection; a run of one or
  two files is fine at any time. The four that remain start this evening, after
  `test-suite-contention-hardening`'s.

#### Phase 5's entry re-check (2026-12-21)

The 20 Phase 5 findings the re-audit left to this phase's entry, re-checked at `35191d13f0` by a headless reviewer
(gpt-6.2-sol, xhigh effort) on a disposable clone. The author verified the deciding claim of each fix at source.
Approved by the Owner, 2026-12-21, 10:08 am CT ("yes, agreed"), as proposed. Every fix makes a task produce what the
spec already states (gate steps 1 and 2): no amendment row, no spec edit, no stored field beyond D1.16's table.

- **Fixed, each reached by an ordinary landing:** a promoted Errand's old looks counting as the unit's (D1: 5.3.c);
  which pull request a promotion closes, and its resume (D2: 5.3.c); growth found after the fix is recorded (S1:
  5.3.c); one performance and one read per approved code set (I3: 5.3.b); a fix's check result bound to the fix's tree
  (I5: 5.3.b); the brief naming the fixed findings, minor ones included (I6: 5.3.a); a verified major finding deferred
  or rejected below the ceiling (A1: 5.4.a); the criteria a stop leaves unconfirmed, shown before the answer (A2:
  5.2.a); one scenario over both reads (V1: 5.2.b); the build order (O1).
- **Fixed, seen in Task 3.6's scenarios:** the bar takes a clean read of a difference under `incremental` as under
  `full-final` (5.4.a). The comparison's evidence is already there under both; the readiness decision did not use it.
- **Smaller fixes, each unusual, all in 5.5:** a new approval after the one replacement is cancelled too (I9); an
  attestation of a marked look names the cancel to finish (V3); status names the accepted stop after a hosted failure
  (V4).
- **The build order:** 5.1, 5.3, 5.4, 5.5 with 5.R, then 5.2. The rule of § Asks built after the facts they show holds in
  Phase 5 too: a bullet that names an ask is built as the fact the ask will show, and 5.2 shows it.
- **Cut, already built:** 5.2.b's labels (#1564 labels a finding by its own number, and otherwise by the reviewer's
  order, each mapped back by identity); 5.5's rules that a hosted failure blocks no accepted stop (Task 3.2.b) and that
  a stop naming a held pass ends it (Task 3.3).
- **Won't fix (the Owner, 2026-12-21).** A guard on withdrawing a cancel's mark by hand (V3's rest): contrived.
  Old attempts resubmitted once the source list is emptied are refused as invalid input (G3's rest): unusual, and
  the same request without them passes.
- **Covered as written:** G3 (5.1.c), U2 (5.1.a, 5.1.b, 5.4.a), U3 (5.1.a, 5.2.a), I2 (5.2.b), I8 (5.4.b), V2 (5.2.c),
  M1 (wording). § Proposed answers' Phase 5 rows are supported; how often an approved reader is lost stays unmeasured.
  Each Phase 5 builder gets the re-check report.
- **`local-review-default` meets Phase 5 in three places (2026-12-21).** Whichever lands second re-reads the other's.
  Its Task 3.1.a has an Errand's status read `settled` on an empty source list even with a look pending or unanswered at
  the head, against D2.2 and Task 5.1.c, which hold that look open; told so today. Its Task 2.1 accepts old attempts on
  an empty list, so no test here asserts their refusal. Its Task 4.1 gives `resolveLocalPolicyTarget`'s refusal a typed
  code on top of this unit's text.
- **Task 5.R under the pre-release rule:** no code of its own, so nothing to cut; it stays as three tests over seeded
  records in 5.5's commit, and criterion 29 rests on them.

- **Task 5.3 is built in four parts.** Promoting an Errand whose pull request is open or awaiting its merge (5.3.c's
  pull-request bullets) shares no file with Task 5.1 and builds beside it. The rest follow 5.1 in turn: 5.3.b, 5.3.a, then
  5.3.c's review side: whose looks count after a promotion, growth after a fix is recorded, and fixes not yet made.
- **Phase 5's close (2026-12-22, 9:30 am CT).** Commits `e8f04319d0` (Tasks 5.5, 5.R), `5cd296a6c5` (Task 5.R2) and
  `397342b2dd` (Task 5.2), each after its own checks; pushed `50c1e04f58..397342b2dd`. The platform run takes the
  phase's changed test files and the tests importing its changed modules and fixtures directly, 342 files, since
  `vitest list --changed f0130cb443` selected 2,216 of 3,173; with the four files still owed on macOS from Phase 4
  (`spawn-rollback-ownership`, `store-lifecycle-storage`, `lifecycle-collaboration`, `store-read-consumers`), 346. It
  starts after 5 pm CT. Phase 6's entry re-check runs meanwhile at `397342b2dd`.
- **Phase 5's platform run (2026-12-22, from 5:05 pm CT, all at `397342b2dd`).** The 346 files weigh about 270 minutes
  on Windows by the nightly's durations (23 new files estimated), so they went as three batches of about 90 minutes,
  each started once the one before finished: `51193543183`, `51201790001`, `51212919197`. Read with
  `portability:verdict` against `main`'s nightly `50769072205`, the first two:
    - macOS: clean, except `store-lifecycle-storage`'s four cases with the nightly's text.
    - Windows, `main`'s kind (text equal once temporary-folder names are set aside, or the same failure in more detail):
      `base-advance.ts`'s `arrangeBranchSide` failing ENOENT on `branch-only-surface.ts`, which also takes the 19
      cases `review-status-errand-base-movement` added; a real `gh` call with no token, which this branch reports with
      the host's error where `main` says "Local review could not resolve exact change-request authority", in
      `review-status-errand-correction`, `review-status-native-defaults`, `pre-publication-correction-proof` and
      `review-fan-out-lifecycle`; and the nightly's own cases in `lifecycle-verbs`, `spawn-rollback-ownership`,
      `store-read-consumers`, `lifecycle-collaboration`, `checkpoint-native-publication` and `publication-spine`.
    - The branch's: `review-invocation`'s "preserves the supplied Store's refusal…" hands the handler the fake root
      `/unavailable`, which Windows does not take as a root ("Invalid materialization root"); a test fix, as
      `active-review-access`'s was.
    - Time-outs, to run again once the third batch is done: `errand-base-conflict.e2e`'s binary-conflict case at its
      60 s limit and `review-accepted-stop.e2e`'s cancelled-dispatches case (its CLI call's 20 s limit), both this
      branch's files, and ten in `pre-publication-correction-proof`, `review-extra-pass-continuation`,
      `review-status-errand-correction`, `review-fan-out-lifecycle` and `errand.e2e`.
    - The third (`51212919197`): macOS clean. Windows, `main`'s kind only: `review-status-base-movement`'s five new
      cases fail as its twelve that fail on the nightly do, `review-status-errand-fallback`'s four are the no-token
      `gh` call in more detail, and `status-composition`'s four carry the nightly's text.
    - The reruns at `88e8628c16`, which carries the `review-invocation` fix. `51226133419`: `review-invocation`,
      `errand-base-conflict.e2e` (16 of 16) and `review-extra-pass-continuation` pass. What fails is `main`'s:
      `pre-publication-correction-proof`'s two 30 s time-outs, which both nightlies of 12-18 and 12-21 also fail, and
      the no-token `gh` call, there and in `review-status-errand-correction`'s 29 cases. `51230105861`: macOS clean.
      Windows, `main`'s: `review-fan-out-lifecycle`'s 19 (17 with the nightly's text; one time-out; the case this
      branch renamed to "admits a second same-head Errand pass…", the no-token call; and "admits a moved-head
      Candidate request…", which the nightly fails at an earlier assertion), and `errand.e2e`'s six (four time-outs,
      two no-token). In `review-accepted-stop.e2e`, the cancelled-dispatches cases pass (84 s and 156 s), and
      "supersedes an unperformed singleton fix approval after a stop" hit its CLI call's 20 s limit. Run again alone
      (`51246223271`), the file passes on Windows and macOS; the limit is unchanged.
- **Task 5.2, first round (2026-12-22).** Built in a lane on 5.5's staged tree, where its full tiers passed.
  `arc review respond`'s first call is the ask. It carries the criteria read's dispositions beside the code read's,
  counted apart; each code fix's reader (`provisionalPassAssessment.fixReader`); closure's `cancelled` and `codeBar`;
  the stop's offer (`stopOffer`, or `stopUnavailable`); the post-publication questions for each fix; the local
  result's existing disclosure line; `earlierCodePasses` and `reviewCopyInDiff` after a same-head amendment; and a
  refused hosted completion with its ceiling choice. The ask has `reference`, `revision` and `groups`, each finding by
  its stable ID; it takes a one-disposition edit and refuses a reply to an earlier revision. A joint reply records the
  criteria read first, then the code approval, and releases the fixes once, recovering after either write. A code-only
  reply is refused while the look's criteria result awaits its record, so three tests in `review-local-native-defaults`
  now launch the code-only route with the criteria reader unavailable, their assertions unchanged. A separation
  failure is accepted or rerun through respond (`pendingLocalAttestation`). No stored shape changed. The revision is
  derived from the offer and stores nothing, so a reply sent with the earlier draft it answered is not caught.
    - The second round (4:20 to 5:02 am CT) built the rest, its full tiers passing. A mixed ask shows
      `stopUnconfirmedCriteria`, by the rule stop acceptance uses, and `stopPreview` while the criteria pass has no
      number; the stop records the same criteria after a resume. A look whose only findings are the criteria read's is
      a respond source (`source.kind: "criteria"`) with the same ask, recorded through the existing recorder and
      released once. New tests show the ask coming back when a fix's local reader is lost and the replacement is a
      complete hosted pass or a stop, none for the one replacement on the same terms, and a stale reply after a
      ceiling option changes. No command returned the review terms whole before a look, so a third round (5:10 to
      5:47 am CT) added `reviewTerms` to `arc review resolve -`: the configured sources in order, the Class-derived
      `standardReview` terms, which reads a look gets (an Errand's `criteria: false`), and a fresh read for each
      approved fix; the ceiling stays in `passBudget`. `--schema` on resolve now also prints its result schema. An
      unchanged `test-cost-native` case failed once in round 2's integration shard and passed on retry: captured as
      `915879d9`.
    - Both questions held at 5.5 are prepared in a lane on the recommended answer, applied only once the Owner
      answers: the streak change (a fix's read that does not draw a cause leaves its streak; one new test, red without
      it) and the renewal's removal (built 5:50 to 6:38 am CT, full tiers passing in the lane: both refusals name the
      accepted stop at that head or a new head, and a test takes each). Task 5.2 is rebased over both, its one
      conflict resolved, with typecheck, lint and 166 focused files passing.
    - The subtask snapshots do not pass the tiers alone (the closure and correction-path repairs came after them), so
      5.2 lands as one commit, rebased over Task 5.5's renewal removal (one conflict, where 5.2 had moved the request
      schema that held it).
    - 5.2.c's reasons that already raised an ask keep their tests: growth past approval in `singleton-review-closure`'s
      growth-removal cases and `errand-review-closure`'s "performs the wider Errand successor"; an unresolved finding
      in "closes two disjoint repair reads"; ambiguous hosted delivery in `review-hosted-admission`'s await-only retry
      and `review-fix-reader`'s held Errand completion; nothing else raising one in "closes at the ceiling after a major
      criteria gap" beside the new replacement cases.
- **Two questions for the Owner, held at 5.5's commit (2026-12-22, 2:10 am CT).** Both enter `amend-design`'s gate.
  Answered 7:38 am CT ("yes, agreed as recommended"): the renewal goes, and both refusals after the second cancel name
  an Owner-accepted stop at that head or a new head, where a fresh approval has its own key (gate step 1: Task 5.5's
  Goal holds, so not an amendment; this replaces the entry re-check's smaller fix for I9); and a fix's read that does
  not draw a cause leaves its streak standing (A6, Task 5.R2).
    - The renewal (I9). The entry re-check's disposition said no stored field beyond D1.16's table, and classed I9
      unusual; but a new approval needs a new decision key, and the key comes from content without time, so any fresh
      key needs a stored member. 5.5 adds `precondition.renewal` to an approved-fix decision (gate step 3: D1.16's
      table gains a row). The smaller fix the findings rule gives an unusual case stores nothing: after both cancels,
      the refusal names the accepted stop at that head, or a new head, where a new approval has its own key. 5.5 and
      5.R stay open and uncommitted until the answer, staged at tree `4ef67f77`, whose full checks passed; `main`'s
      build reads beside the renewed decision as beside the other new choices.
    - Fix reads in the recurrence count. D2.7 counts "three consecutive looks", a look includes a fix's read, and as
      built a clean fix read ends a cause's streak; so pass, fix, clean read, pass, repeated, never stops, though D2.7
      says approving a repair does not restart the count and fix reads are bounded by the stop. Leaving a streak
      standing across a fix read that does not draw the cause, and ending it only on a complete pass without it, stops
      the third such pass. Either answer keeps `recurrenceStops`' shape, so 5.2 builds meanwhile.
- **Task 5.5 as built (2026-12-22).** The mark is a `local-dispatch-cancelled` choice keyed by content and bound to
  the exact launch (operation, repository and request, so the logical pass and retry generation), written under the
  local review lock before the outcome, which keeps its shape. The cancel's result now separates the outcome
  (`recorded`, `already-ended`) from the source release (`released`, `retained`, `retry-cancel` with a remedy), and a
  replay of an ended cancel returns `cancelled / rerun-review` where it returned `terminal-operation`; three existing
  tests asserted the old replay. A marked pending look routes resume, reduce, prepare, status and hosted admission back
  to the cancel, and the sweep keeps an expired source while its mark awaits the outcome. Hosted admission now refuses a
  fresh hosted launch beside an unmarked failed local look at its head and names the local retry, so an attested
  failure blocks another source on both vehicles. After both cancels nothing renews the spent approval: the decision
  key comes from content, so a resent approval replays the spent key, and both refusals name an Owner-accepted stop at
  that head or a new head instead (the Owner, 7:38 am CT); a renewal built first, with a stored `precondition.renewal`,
  was removed before the commit. `main`'s build at `9d965e4ea4`, run over the tree that still held it:
    - beside cancelled looks, a seeded mark-blind ending and a renewed approval, a neighbor checkout's whole battery
      (status, attest, local prepare with its sweep, save) exits as in the control, and its sweep releases a cancelled
      pin beside a pending look; in the same checkout this unit's own review commands stop on the new decision
      choices, as at Task 4.2.c;
    - beside a hosted completion's observations and a criteria pass record's launch, every neighbor command exits as in
      a control taken before them (that fixture's neighbor cannot prepare or save in either, for fixture reasons); the
      older decoders refuse both records read directly, and this unit's named status stops on its version-three
      boundary and names updating the CLI;
    - the older sweep parses only in-flight records named for a pinned local operation, and a lane-progress record, the
      only one holding a hosted sealed result, is named for the lane's owner digest, so no sweep reads `completion`.
- **Task 5.4.b as built (2026-12-22).** The counter shown is complete passes a launch names, against the ceiling;
  fix reads sit under their pass uncounted, a refused hosted completion that charged a pass shows its ordinal without
  counting as an adequate look, and older unlaunched looks on a singleton or an Errand supply neither a look nor a count.
  The policy driver still decides on its own count, kept apart from the displayed one: returning the displayed count
  as the driver's changed an older Errand's additional-pass routing from approval-required to ready, which an existing
  test caught. Resolve's output drops `completedPasses` and the ready result's `maxPasses`; the shipped workflows read
  the driver's input from `pass` and respond's `approvalPolicyBinding`, which keep theirs. The restart is one optional
  `restartCause` on the approval, so one ask restarts one cause; two causes recurring at once take an ask each. The
  build let a look whose findings carried no `cause` key leave a streak standing, so looks 1, 3 and 4 stopped with look
  2 between them. The spec has the CLI count by the key and the session count what carries none, and a lone finding
  usually carries none, so that look now ends the streak, as any look without the cause does.
- **Task 5.4.a as built (2026-12-21).** The facts Task 5.2 shows: `arc review respond`'s
  `payload.provisionalPassAssessment.laneOffer` and `arc review resolve`'s `laneOffer` (verified critical and major
  counts, the complete sources that can run with whether each needs the one-pass override, whether an accepted stop is
  offered, whether closing on the fixes' local reads is), and closure's `codeBar` (the complete pass and the read the
  chain runs through, with the code grades). A `full-final` lane no longer completes on a verified major that was
  deferred or rejected; six existing tests that asserted that completion now assert the further pass or stop, and three
  fan-out cases that used a deferred or rejected major to settle a lane now use a minor.
- **The promotion test's intermittent failure (2026-12-21).** 5.4.a's first full end-to-end run failed once on desktop
  WSL: the refused `arc errand promote --json` call's output began with a `projection: … fan-out median … exceeds`
  line. The anchored shell the test runs promotion through returns stderr merged into its output (a pseudo-terminal, or
  an explicit merge on Windows), and the notice fires once a checkout's nine-sample median passes its bound, which
  hosted Windows would reach routinely. Reproduced every time with Linux's bounds set to zero; the test now drops
  lines starting `projection:` before reading the JSON, and passes with the notice forced. Every other anchored test
  that parses JSON is exposed the same way; captured as an Errand.
- **The rest of Phase 5's builds (2026-12-21, 7:40 pm CT).** 5.3.c's growth answers and Task 5.4.a build side by side
  on 5.3.b, 5.3.a and the promotion's review side: 5.4.a reads no growth answer, and its brief keeps it off the fix's
  read and response files the growth build changes. 5.4.b follows the growth build in its lane, then 5.5 with 5.R and
  5.2 in the approved order. For the growth answers the build takes the task's settled-forward rule as written: after
  the fix is recorded, the approval and its one performed response stand, rejected or deferred growth comes out in a
  further commit, the next read covers it, and approving the wider fix then records nothing.
- **Task 5.1 as built (2026-12-21).** The facts Task 5.2 will show, each a typed member of the command that returns it:
    - the two launch reads, their shared head and skips, and what the walk confirmed: `review launch`'s
      `payload.launch.criteriaRead`, `codeRead`, `binding` and `payload.criteriaMarks`; a hosted read owed,
      `payload.launch.owedCodeRead`;
    - a chunked pass that cannot run: `payload.chunkedCodeRead` (hosted whole-target sources, a recovered local
      reader, an accepted stop);
    - a criteria read unfinished: closure's `criteria-read-unfinished` blocker until `review adversarial record`
      stores it; a criteria fix made without a reader: `payload.launch.criteriaFixWitness` with the read's skip;
    - the next reader: `review resolve`'s `laterRead`, and `laterRead` on closure blockers, `review local prepare`,
      `review lane read`'s `nextLooks` and `review status`'s `routedObligation`;
    - the three hosted endings: `review hosted request`'s `reason` and `exits`; `review hosted await`'s
      `nextAction: await`; a terminal `completion.kind: refused-completion`;
    - the design copy in a hosted look's diff: `review hosted await`'s `reviewCopyInDiff`, and
      `earlierCodePasses[].reviewCopyInDiff` at the criteria record;
    - an Errand's open look with the list emptied: `review status`'s `routedObligation.openLook`.
  Built past the brief, kept: a published singleton whose first pass was local derives its hosted terms from the
  credited producer when a later read falls to a hosted pass, since it holds no hosted reservation; and resolve binds
  a stored complete-pass grant once the hosted route is typed, which two existing replay tests caught.
- **Owed before Task 7.1: one amendment step carrying two changes (2026-12-21).** (1) Inbound `4cd02f36`: the
  verification text Tasks 7.1 to 7.3 write names each check by what the session did, with `source-grounding`'s runner
  labels (author-run, separation failure, incidental exposure, independent), keeps "author" only for the side
  accountable for the work, and never implies with "implementer" or "author" that the verifying session wrote the
  change. Wording only; a smaller code check for a non-builder and the criteria read after a fresh walk stay with
  `verification-falsification-contract` and `workflow-eval-harness`. The Owner agreed to send it, 7:02 pm CT, to
  project-manager.ARC: "ok, agreed - yeah, whatever makes this the most clear / accurate". (2) The new archive order of
  #1571 ("ship a design unit only once its merge is confirmed"), once it merges. The exact rows go to the Owner before
  anything is written.
- **The promotion's review side as built (2026-12-21).** Which vehicle a UID is now is read from its primary record (a
  removed primary: its newest retained role), and one selection (`live-vehicle.ts`) governs launches, pass claims and
  numbering, decisions, starting points, closure, status and publication readiness; exact replay, result recovery and
  cleanup keep reading the original binding, so a late result for an Errand's look is recorded on it and changes nothing
  for the unit. Promotion stops before its role write on approved code fixes not yet made, listing each (ID, title,
  location, producer), and takes `--keep-fixes` and `--withdraw-fixes` as JSON arrays of finding IDs, since an ID can
  hold punctuation; the stop prints the exact retry. The result carries `keptFixes` and `withdrawnFixes`, read on a
  resumed promotion from the role write's Next Action. An Errand has no approved criteria fix to list: the store admits
  a launched criteria read only on a design unit.
- **Tasks 5.3.b and 5.3.a as built (2026-12-21).** `arc check --json` gains `request` (`form`, `dryRun`, `scoped`), so a
  fix's evidence can show it came from an automatic request. `arc review local prepare` for a performed fix returns
  `ready` on the first request where it used to ask for coverage, with `payload.reviewerPayload.correctionScope
  .requiredFindings[]` naming that read's repairs. The facts the later ask takes: the approved code set's findings,
  `review respond`'s `payload.fixAuthorization.authorizedFindingIds`; a code fix's read owed and its reader, closure's
  `code-fix-read-owed` blocker with `laterRead`; a stop that declines it, `closure.skippedCodeFixReads[]`.
    - Left as built, contrived: a fix proof refuses a check result that selected nothing, which is what an `arc check
      increment` after the commit returns. A project whose declared checks match no file at all could never prove a
      fix. `new-head` runs a file check over every matching file in the tree, not only the range, so it never selects
      nothing while any declared check has files to read (tried by hand at the 5.3.b tree).
    - Shipped text that still names a fix's scope, for Task 7.3: `methods/disposition-report.md` (the approval release
      and header), `methods/review-response.md` (proposed and authorized scope, performed applicability),
      `methods/review-model.md` (full scope as a behavioral fix), `methods/review-triage.md`, `methods/code-review.md`
      (the next read, the proposal, fix checks, the response input; also its full-change sweep and original-locus
      prompts for a fix check), `prepare-design-unit.md`, `integrate-design-unit.md` and `run-errand.md` (fix rounds'
      check and the response's check JSON).
- **A pull request merged after the promotion's role write (for the Owner, contrived).** The promotion had already
  confirmed it closed, so someone has to reopen and merge it before the interrupted promotion is run again. The rerun
  then stops, as Task 5.3.c says, with nothing lost, but no command finishes the promotion from there: the Errand is
  already a design unit, so `arc errand close` refuses it. Recommended: let that one rerun complete, since a merged pull
  request is no longer a second live one; about three lines. Fixed in Task 6.2.a (the Owner, 2026-12-22, 11:12 am CT).
- **What a promotion stores for its pull request.** The re-entry and role writes name the pull request they confirmed
  closed in their commit provenance (`Arc-Promotion-Pull`), which is what an interrupted promotion checks against when it
  resumes. An older build skips the line.
- **A promotion with approved fixes not yet made (decided for the build).** It stops before writing, lists them, and
  offers `--keep-fixes` and `--withdraw-fixes`, which together name each once. No approval carries over: a kept fix is
  named in the promoted unit's Next Action as work, and a withdrawn one is dropped. Set aside: listing them only in the
  result, after the Owner had already approved the promotion.
- **Whose looks count after a promotion (decided for the build).** Launches, stops, holds and grants already name their
  vehicle, so live review for an owner is the records of the vehicle it is now, through one function, with no stored
  marker. A design unit never becomes an Errand again, so nothing has to come back.
- **Who closes a promoted Errand's pull request.** The command never does: it stops before writing anything with the
  close command and its own retry, and the session closes it, as reopening and deactivating a unit already do. Set
  aside: a host write inside the promotion, which would add a half-done state to recover from.

#### Phase 6's entry re-check (2026-12-22)

The 24 Phase 6 findings the re-audit left to this phase's entry, re-checked at `397342b2dd` by a headless reviewer
(gpt-6.3-astra, xhigh effort) on a disposable clone: 6 hold, 17 hold changed, and T1 no longer arises. The author
verified the deciding claim of each fix at source. Approved by the Owner, 2026-12-22, 11:12 am CT ("yes, agreed as
proposed"). Every fix makes a task produce what the spec already states (gate step 1): no amendment row, no spec edit,
and no stored field beyond D1.16's table, since a launch and an accepted stop both hold `postPublicationFixes` today.

- **Fixed, each reached by an ordinary landing:**
    - a performed fix's two answers after publication, which `arc review respond` returns and nothing writes, reach the
      next launch holding the fix, or the stop where no launch follows (Q2: 6.1.c);
    - every result in the inventory reads first as text, the checkpoint and the merges included, which refuse `--json`
      today (C2: 6.1.d);
    - the publication verb answers each route to the pull request (the hosted wait's `open-change-request`, the
      singleton's reservation and the Errand's push, as well as `create-change-request`) and carries the reserved
      sources to the first hosted request (G4: 6.2.a);
    - it applies the live merge lock, and finds the exact pull request again after host lag or an unclear create or
      reopen reply (C1: 6.2.a);
    - both fresh local reads get the design, and a hosted read gets the pull request with `reviewCopyInDiff` (S1: 6.2.a);
    - the mapping sends a unit whose verification stays open through the reads to the first workflow, keyed on state and
      not on a rendered command (O1: 6.4);
    - the completion-content case uses a tracked path, so the two trees differ (T3: 6.6.a);
    - "each applicable history covers", and the hosted-only clean singleton takes the condition that verification
      changed no tracked file (T2 and the fifth proposed-answer row: 6.6.b).
- **Smaller fixes, each unusual:** another branch's merged pull request found by SHA counts only when this branch's
  refs are gone (G3: 6.2.a); only `reconcile-first` routes to the reconcile, and a conflicted reapplication goes to its
  read (O4: 6.4); the `lifecycle-incomplete` remedy archives only an Integrating unit not yet archived, and malformed
  records keep their own repair (U1: 6.3.c, superseded the same day by A7, under which the remedy never archives); a
  replayed reopen finishes a close or draft whose result was lost, and an unknown host state still refuses (O2's second
  half: 6.3.a).
- **Cut:** 6.2.a's private-plan bullet, a rollout premise no test can check, replaced by the absent key, `none` and
  `specs` through the settings read (U3); 6.1.c's older-head disposal, already built, kept only as a regression test
  through the new reference (I1's first part); T1, gone with A2.
- **Read as written, no text change:** "since publication" in 6.3.b counts from the first publication. A withdrawal and
  republication resets nothing, since a fix made under the earlier publication is still in the change (Q3, I3).
- **Won't fix (the Owner, 2026-12-22).** A reply sent with the old draft it answered releases that earlier revision
  (I1's rest): that is what the Owner approved in it, and catching it would need a stored ask record D1.16 does not list.
- **The promotion case, fixed although contrived (the Owner, 2026-12-22),** under DEV-RULES.PROJECT § Recovery-complete
  refusals: a promotion interrupted after its role write, whose closed pull request was then reopened and merged,
  completes on its rerun (6.2.a). Gate step 1: D2.6's closed pull request and the unit's own still hold.
- **Covered as written:** D1, O3, S2, I2, I4, I5, Q1 (6.3.c's last bullet with the errata convention, cut by A7 the
  same day), Minor 1–3, and the other four proposed-answer rows. Each Phase 6 builder gets the re-check report.

#### Phase 7's entry re-check (2026-12-24)

- **What it was.** A headless Codex reviewer re-checked Phase 7's 30 findings against the code with Phase 6 built
  through Task 6.5, at `5c6fb1aba3`: 6 hold, 19 hold in a changed form, 3 are covered as written and 2 no longer arise.
  The author read each fix's deciding claim at its source.
- **Taken as task text in 7.1 to 7.6,** none of it an amendment, since the spec already states each outcome:
    - results print text, so a step that reads fields asks for `--json`;
    - `integrate-design-unit` is the second workflow, since Task 6.4 kept the files. It is 13,283 bytes over the limit
      and carries the private route as well, so its size is the phase's hardest limit;
    - both workflows are rewritten in place, because a private delivery plan still runs through the same files;
    - verification's commits, captures and completion facts, the landing's measures, and the merge's own closeout;
    - which failure needs a new decision, the hosted-only setup text, and what the segment check must record;
    - smaller fixes for rare cases: judging ordinary movement, a late criteria read with findings, a partial scope, the
      order around a hand-resolved merge, chunk coverage, the list rule's second home, and the deletion case.
- **Not taken.** A handoff's push before publication is deferred, with `arc sync`'s branch push, to its own capture. An
  exempt projection with no routing facts is won't fix: nothing produces it.
- **Held until Task 6.6.R lands.** The re-check took Task 6.6 to add tests only. These are re-checked at that head:
    - the design copy, now with a commit stop: `strategy-state-storage` and the configuration text say publication
      commits the one copy where a project opts in, and the blanket re-export instruction goes (Task 7.4.b);
    - a code read owed on the pull request: the whole printed action is run with its input, and the checkpoint's first
      stop is `review-closure-open` with `code-read-owed` (Tasks 7.1.b, 7.2 and 7.3.a);
    - the list of what each command now returns, which goes to each builder.

#### `main` merged before Phase 6's build (2026-12-22)

`main` at `549e998efe` is merged before Task 6.1, so the Phase 6 build reads #1571's archive order (A7) and
`local-review-default`'s #1577. Twenty-three files conflicted (38 regions), mostly where #1577 meets Phase 5's asks and
fix reads; the places the two units meet keep the 12-21 rule (§ Phase 5's entry re-check): an Errand's pending or
unanswered look at the head stays open on an empty source list, old attempts on an empty list are accepted, and
`resolveLocalPolicyTarget`'s refusal takes main's typed code with this unit's text.

- **One design question (the Owner, 2026-12-22, 11:38 am CT: "agreed as recommended, yes").** Main's case "prepares a
  local target when a failed lookup never binds a repository" removes `origin`, and preparation reaches a local target;
  this unit's fresh admission reads the remote-tracking base tip and refuses without it (D1.4,
  `readLocalReviewBaseTip`). D1.4 stands: a repository with no remote cannot start a fresh local review, and its refusal
  names the remote configuration and the fetch. Main's case keeps its assertion with `origin` pointed at a URL that names
  no host repository, so the lookup still binds none while the tracking ref stays. Set aside: the local base branch where
  no remote exists, which amends D1.4 for a repository that cannot publish a pull request anyway.
- **Main's tests set up on a removed route.** #1577's review-off and empty-source tests that set up a Candidate on a
  singleton's or an Errand's path are ported to the head-bound route, each keeping what it asserts.
- **The merge (`34976d2f24`).** Its tree passed every tier on this checkout (unit 1,763 files, end-to-end 103 and 102,
  integration 369 and 367 with one skipped), lint and typecheck; `arc check new-head --from 397342b2dd` passed (9 passed,
  9 reused). The increment's local end-to-end run timed out once in a hook of `store-cli-counts.e2e.test.ts` (360 s)
  while the tiers loaded this machine; the file passed alone on the runner pool, 13 of 13 in 383 s, and in both
  offloaded shards. Main moved on to `7113bd1c9c` meanwhile; those commits come with a later merge.

#### Task 6.2.a's verb (decided for the build, 2026-12-22)

- **A closed request reopened under a draft lock.** GitHub has no reopen-as-draft, so the verb reopens this branch's
  closed, unmerged request, converts it to draft at once and reads it again; the moment between is disclosed as a
  residual race (DEV-RULES.PROJECT § Engineering Standards, the external-seam test). A failed conversion stops with the
  request's number, URL and state and names `gh pr ready --undo <number>`. Set aside: leaving it closed, which strands
  the publication, and opening a second draft, which leaves the closed request and its review history behind.
- **The verb never pushes.** Pushes stay under the push interlock; where the exact head is not on the remote, the verb
  runs closure and the comparison and names the push when they pass.

#### Task 6.2.a's design half and Task 6.1.a, as built (2026-12-22)

- **A ready singleton no launch reached copies nothing under `specs`.** No command reaches that state; eight seeded tests
  do (`store-publication-reuse`, `review-status-base-movement`). Set aside: refusing, or copying the design as stored,
  either of which changes those tests for a reason the task does not give, and no read was given a design to copy.
- **A staged change beyond the copy refuses at publication,** naming `git stash push --staged` with a named entry, as
  the commit check's partial-staging remedy names a stash. Set aside: `git restore --staged`, which leaves the file in
  the working tree for the merge gate to refuse.
- **6.1.a's kept arms.** The inventory pins, each with its reason, the arms no single command advances: respond's
  `ready-to-settle` (one settle per hosted finding), `settled | already-settled / continue-review` and the fix-round
  re-entries (the next look's entry at a head the response does not name), `actor-mismatch | missing-record`, resolve's
  `findings / respond`, hosted `try-next-source`, `merged-stale-head / reconcile-head`, base merge's `skipped-clean /
  continue-reconcile`, and the checkpoint's Candidate arms. Task 6.1.c's reference continues the fix-round ones.
- **Shipped text for Task 7.1.** A singleton's printed `nextAction` is now the shared name, and its command is in
  `continuation.argv`. `prepare-design-unit.md` and `integrate-design-unit.md` still read `nextAction.command` and
  `nextAction.kind`; the rewrite reads `continuation`.
- **Combined, the two builds needed one change:** 6.2.a's new cases in `review-local-native-defaults.test.ts` parse with
  the printed prepare schema 6.1.a introduced.

#### Task 6.4, as built (2026-12-23)

- **The names.** The first workflow is `verify-design-unit.md` (`verify-work-unit`), the second
  `integrate-design-unit.md` (`integrate-work-unit`); nothing is renamed, and Task 7.1 rewrites their text. A unit
  with a private delivery plan keeps `prepare-work-unit`.
- **Before the boundary exists.** A singleton's open verification leaf stays in the task loop until its first
  pre-publication writes the boundary, as every unit's does today: telling a singleton from a private plan there needs
  `hasSingletonReviewAuthority`, which enumerates every delivery-plan file, and DEV-RULES.PROJECT § Cost at scale bars
  that at session start and in `arc status`. The task loop's verification phase loads the first workflow anyway. A seed
  taken there and recovered after that first write drifts to `verify-design-unit.md` where it drifted to
  `prepare-design-unit.md` before; no test covers it.
- **The session type after a reopened task closes** reads `prepublication` with `verify-work-unit` where it read
  `execution` with the same workflow; the old value held only through the literal-command check the mapping replaces
  (`session-init.e2e`, "reopens substantial integration work to an exact task…").
- **For Task 7.1.a: "publication asked again" after a reconcile before the push.** At the CLI, the push refuses with
  `publication-owed` and names `arc review pre-publication`. After the read it calls for, pre-publication settles
  `publication-claimed` at the new head with no second `arc publish`, since the meta is already Integrating (Task 3.5's
  behavior). Whether the Owner's publication ask comes again before that push, or the resolution is disclosed at the
  next stop (D1.14), is settled when the workflow text is written.
- **The first step** is in the mapping (`WorkUnitRoute.step`) and its unit table, not in status output; putting it in
  the strict derived-context schema would change about 46 tests' exact assertions.

#### Task 6.1.c, as built (2026-12-23)

- **The answers travel in the reference** until the next launch or the accepted stop writes them, since no record holds
  them before (D1.16 lists no ask record). A restart that still has the reference writes them once; one that lost it
  replays the approving reply, which prints the same reference.
- **The fix head's entry** carries no attempts and keeps the completed pass count; a scope selection, a ceiling
  override and an extra-pass grant move with the target, since they authorize the read the fix owes.
- **A criteria-only round sent to `arc review respond`** refuses with `arc review launch -` and the round as its remedy.

#### Task 6.3.a, as built (2026-12-23)

- **A replayed reopen is recognized without a stored field.** `arc reopen` on an Active unit reads the meta record's
  history, and finishes the withdrawal only when the write that made the unit Active was a reopen; any other Active
  unit still refuses. Only `arc reopen` reads that history.
- **A kept draft goes back before people.** Under `merge.lock: none`, the shipped default, nothing marked a kept draft
  ready after a `--keep-pr` reopen and a new publication, and the host refuses to merge a draft. The change-request
  verb now marks it ready once the publication claim holds, and a second lookup decides the result. Found on the
  first build's report, fixed in the same task.
- **Not built:** O2's first half, a withdrawal between the claim and the first pull request, which the entry re-check's
  dispositions did not take.

#### Task 6.2.b, as built (2026-12-23)

- **The record and the publication ask.** D1.2 has the record written at the first ask after the read returns, by
  the ask that ends it, and the act that ask approves needs the record. A pass record carries its approval, so the
  first publication ask shows the returned clean result as `returned`, checked against its launch, and the approved
  act writes the record. Set aside: writing it when the ask is composed, which records an approval not yet given.
- **What the CLI cannot check:** that the approval a post-publication record is written under is the one that called
  for the read; the caller supplies it, as the recorder always took it.
- **`--criteria-result` on a unit with a private delivery plan** is ignored, not refused; the read stays unfinished, so
  closure still refuses.
- **Applied with one layout change:** `command-surface-documentation.test.ts` pins `handlers/lifecycle.ts` by line
  number. The build had put the new option on existing lines to keep that line; it now has its own lines, and the test
  names the moved line.

#### Task 6.3.b, as built (2026-12-23)

- **The interval needs no timestamp.** The two questions after publication are asked only where a pull request exists,
  and a singleton's opens only under its publication claim, so every answer its launches and stops hold falls since
  its first publication; a reopen keeps the generation and its records, so nothing resets.
- **Evidence is read only when the section is absent,** so a unit whose notes exist reads nothing more and the count
  tests do not move. The consequence: a qualifying fix after publication on a unit whose notes were already composed is
  not named by readiness. For Task 6.3.c: the checkpoint states the qualifying fixes, with their IDs, whether or not the
  section exists, so the alignment check and the refresh run before the merge.
- **An answer passed on a follow-up launch before publication** is counted too; it can only make the notes owed.

#### Task 6.3.c, as built, first pass (2026-12-23)

- **The reconcile.** The checkpoint runs a singleton's planned reconcile and never pushes: a merge returns
  `reconciled / run-quality-gates` (the new-head check, then the read before the push, then the checkpoint again); a
  moved base, a clean skip or a contained head replans once, a second move refuses; a conflict stops with the hand
  merge. A merge left unpushed is recognized from Git on the rerun. A regenerable plan's old argv named a retired
  flag; it now stops as a conflict.
- **The facts and host reads.** `reviewFacts` on every checkpoint result: closure, the verdict, any held pass, the
  host's own review apart from the hosted reservation, and the qualifying fixes after publication whether or not the
  notes exist; a fact an earlier exit left unread says so. Required checks and the host's review are read together,
  shared with `arc review status`, one request each per checkpoint.
- **The merge.** A design unit's merge writes the landing link, then delivery closeout (shared with `arc delivery
  closeout`); a confirmed merge stays merged whatever closeout meets. Under `with-integration`, `merged / archive`
  names `arc archive <unit> --pr-url <url>`.
- **The Errand's close inside its merge (second pass).** The close takes the merge's confirmed answer and reads through
  the merge's bindings, guarded to the merged generation; a close that cannot finish leaves the merge `merged` with
  `close: blocked` and a remedy that reruns the merge. Measured on the Errand landing fixture: `arc errand close` alone
  makes 10 store listings; the merge with the close inside makes 4, the old bound 2 plus the store pull the close's
  identity read needs, a live sync the snapshot cannot serve. That one bound rose to 4. A replay now confirms the merge
  commit with one host call. The fixture's close stops before its writes, so the bound covers it only to there.
- **In-repo storage under `with-integration` is unchanged.** It still needs Shipped before the checkpoint, so only an
  archive clears it. State kept on the branch gets only what it shares with the store's code until its removal
  (Non-Goals), so this stays.

#### Task 6.1.d's first half, as built (2026-12-23)

- **The obligation level.** Every owed status (`review-required`, `approval-required`, `coverage-required`) states
  `obligationLevel` from the terms its route already read: `required`, `recommended`, or `unbound` where the route read
  none. A status owing nothing states none. Local-ahead routing still routes `run-review`.
- **The waits.** `arc review hosted await` reads the required checks and the host's review on every call, outside the
  seal, so a replay never shows old checks. Its pending results carry a `wait`: owner, pull request, head, an absolute
  deadline carried in the returned action (no stored field), progress, and how it is resumed or extended. Only the
  explicit extension moves the deadline. `arc check` has no handle, so the machine wait is the hosted one.
- **Typed pauses.** A continuation that waits on the Owner says `awaits: "owner-decision"`, names the judgment in
  `supply` and the ask by `reference`. `arc review stop`'s accept takes `offerReference` and the judgment, and a moved
  offer refuses with the offer command for the same terms.
- **Decided: three pauses keep their carried input.** The response approval and the separation reply carry the
  response request and the unrecorded local result in the continuation's stdin, and the ceiling override carries its
  consequence. The caller adds only the judgment; the CLI checks the ask's revision, so an altered input refuses. Packing
  each into a reference would add mechanism and churn across the policy request's shape for no harm it removes.

#### The checkpoint's remedy for an owed hosted review (for 6.1.d)

- **The finding.** The checkpoint's `hosted-reservation-pending` remedy tells a singleton to run
  `arc review pre-publication <unit>`. Once the unit is published and nothing has moved, that command returns the saved
  boundary and requests nothing (`ready` where the closure owes the pass on the pull request), so a session following
  the remedy loops. Trigger: a published singleton reaching the checkpoint before its hosted pass concludes. Class:
  normal use (6.6.b's hosted-only singleton).
- **Approved as proposed:** in 6.1.d's second half, the remedy names the command that moves the review, the hosted
  request with its input where none was made and the hosted wait with its handle where one is pending, tested by
  running the remedy to a verdict and the checkpoint again.

#### Task 6.1.d's second half, as built, and the owed hosted read (2026-12-23)

- **As built (first pass, at `574fe3c4ac`):** without `--json`, every inventory command prints a short reading from one
  renderer: state and meaning, the command's own facts, `Next:`, what the Owner decides or the caller adds, and the
  runnable line, stdin inlined. A refusal or stop goes to stderr, success to stdout, the exit status the same in both
  modes. 24 commands read first, the checkpoint and both merges and the base merge included; four stay JSON-only.
  `review change-request open` refused its own `--json`, now fixed. Thirteen shipped workflow and method files read
  these results; Phase 7 adds `--json` there.
- **The owed hosted read: the locus moved, the admission did not.** The approved remedy named
  `arc review hosted request -`, but run as printed on the fixture it looped, since a request without a launch binds
  nothing. Binding the owed launch inside the request was built and reverted: it refused launch-less requests that 15
  tests admit, an admission change nobody approved. And with the owed launch recorded, the real order, the checkpoint
  stops first at `review-closure-open` (`code-read-owed`), whose remedy reruns the checkpoint; a singleton's
  reservation is minted only from that owed read, so `hosted-reservation-pending` is reached only in fixtures. The fix
  goes to the closure arm instead: it names the hosted request carrying the owed launch's `launchId`, or the await with
  its handle once requested, through one composer shared with publication and status. That is Task 6.1's own goal; a
  change to what the request admits or to the checkpoint's order would come back to the Owner.
- **What the probes found (round 3).** A `launchId` naming the owed launch does not bind (the admission takes only a
  launch with a hosted `codeRead`), and publication's own first hosted request, through status's printed action, loops
  too: it writes no launch, so the owed read is never discharged, on every hosted-only singleton. The same request with
  the existing `launch` input set to a code-only follow-up (`purpose: "follow-up"`, no marks) discharges it, since a
  follow-up at the owed launch's head carries that launch's criteria. Decided: one composer gives that request, at the
  owed head only, to status's singleton action (and so to publication) and to the checkpoint's closure arm; at a moved
  head it composes nothing and the arm falls back. No admission rule, check order or stored record changes.
- **As built (`owed-hosted-read-request.ts`).** Status's singleton action and the checkpoint's `code-read-owed` arm
  both name that request; the arm takes the repository and pull request from the observed change request, and falls
  back to rerunning the checkpoint wherever the composer gives none. Two walks run every printed step in a fresh process
  and end past closure, from publication's `change-request open` and from the checkpoint; both failed before the
  composer. No existing status test changed. Left as it is: the `code-read-pending` arm names no await, since its
  blocker carries no handle (status names the await, and the owed request is not named again while one is pending);
  the Candidate-record status path, which reads no closure; and a follow-up at a moved head.

#### Task 6.5, second pass, and its stops (2026-12-23)

- **As built.** The checkpoint's own reconcile counts the overlap from the plan it merged by. `arc check new-head`
  states its time and tree and no match; the checkpoint's `statusSummary.hostRuns` states each witnessed run's tree,
  the head's where the run's pull-request entry names a base the head contains, so a report joins them by tree. The
  host's run record does carry `base.sha`. The count between rounds reads the stored launches through each command's
  bindings, so a restart gives the same count.
- **Decided for a third pass:**
    - a singleton's re-ask is counted at the merge: a merge run with an approved handle that refuses because the head
      must change counts 1 under that handle, once across retries; the checkpoint, which cannot tell whether an
      approval named the head it moved, leaves it to the merge;
    - the base merges are counted between every two looks, not only at a launch carrying a fix round, since a
      code-only round before publication and an Errand round never write into a launch;
    - the Errand states host-run trees only where its merge's check read already returns the runs, adding no request.

#### Task 6.5: first pass held for a second (2026-12-23)

- **Held, not applied.** The first pass carries the new-head check's time, the merge approval asked again and the
  Errand's overlapping reconcile. A design unit's reconcile counts need the checkpoint to run its own reconcile, which
  is Task 6.3.c, so 6.5 is finished on 6.3.c's head instead of landing twice.
- **Base merges between fix rounds, decided:** counted at each launch that carries a fix round, over the previous
  look's base tip to its own, where the change's paths overlap; launches already store a base tip, so no stored field
  is needed. Unavailable where a launch has none. Consecutive ranges do not overlap, so each merge counts once.
- **The host-run match, decided:** split between the two results that see its halves. `arc check new-head` states its
  time and tree; the checkpoint states the tree each host run exercised (the head's, where the run's base is
  contained in the head), and the landing report joins them by tree. If the run's record names no base revision,
  this goes to the amend-design gate.
- **Stays unavailable:** a bare `arc base merge`, and the Errand's overlap across a hand-resolved conflict.

#### Task 6.1.c: an Errand's answers after publication (held for the Owner, 2026-12-23)

- **What the build found.** The respond ask puts the two questions after publication (does the fix change a shipped
  outcome, does it add a deferral) to any vehicle with a pull request (`postPublicationFixQuestions` in
  `response-report.ts`), an Errand's included. The answers' readers are a design unit's (D2.11: readiness, completion
  notes, the alignment check), and an Errand's launch record has no field for them, so an Errand's round carries none
  and its answers are written nowhere, as before this task. D1.11's stop record holds them "for every vehicle".
- **Trigger and class.** Every fix after publication on a full Errand: normal use. The harm is an ask carrying two
  questions whose answers nothing reads, not a wrong result.
- **Proposed:** ask the two questions only of a design unit, so an Errand's ask drops them; set aside writing them into
  an Errand's stop, which no reader consumes, and into its launch, which needs a stored field D1.16 does not list.

#### Task 6.6's walks, and the gaps they found (2026-12-24)

- **Run as printed, end to end.** The landing driver runs every printed step in a fresh process and counts each ask
  by kind and each release stop. Where no result names a step, the driver enters it by hand, and each such entry is
  named. 6.6.a's six cases each ask twice, publication and merge.
- **Fixed in 6.6.b, each settled by the design:**
    - the `criteria-read-unfinished` remedy reran `arc review pre-publication` and returned the same refusal. Before
      publication it now names `--criteria-result -` with what the caller supplies; after publication, `arc review
      adversarial record -` with the approval fields;
    - status's `settled / continue-reconcile` names `arc integrate checkpoint` on a design unit's own branch;
    - the marks: `markLaunches` kept a launch's marks only while every artifact version matched, so closing the
      verification task voided them all, and a hosted-only singleton's follow-up request looped on "marks must cover
      every criterion". Marks now stand by criterion identity (locus, heading path, ordinal, text digest), as the spec
      identifies a criterion;
    - a clean returned bounded criteria read clears its fix read at publication with no further ask (SC3, D1.7), and
      the checkpoint names the same record remedy;
    - under a `manual` commit interlock, publication's design-copy commit keeps its own release stop (D2.4, SC1),
      returned as the commit with a retry, as the opening's push is.
- **Left as they are, for the review after Task 7.6:** the publication and merge asks are not typed as Owner decisions
  (`awaits`), so the driver keys them on the next action; status's payload actions name no argv, and status is outside
  the continuation inventory (19 of its arms would class as uncontinued). Local preparation, first left here too, is
  named by Task 6.6.R.

#### A11 — a landing's printed steps run on every vehicle and source setting (2026-12-24)

- **What the matrix showed.** 12 of its 17 cells pass. Five fail on four gaps, and about ten more printed steps are
  refused as printed or named only in prose. Each was traced to its cause in the source before any fix was proposed.
- **The gate's read: step 2, the task arm.** D2.12 (a command line with its input), D2.2's rows, D1.7, D1.11, D1.12,
  SC5, SC10, SC11 and § Testing's vehicle matrix already require each outcome, and the settled design would have
  produced it. Tasks 6.1 to 6.3 did not derive these paths. No statement in the spec changes.
- **The four that change what a command accepts, stores or holds:** a hosted-only singleton's fix after publication (its
  claim and reservation still name the old head); an unavailable local reader beside a hosted one at pre-publication; an
  additional pass chosen at a singleton's publication ask, replayed over before it is stored; and an Errand's held pass
  sent to a reader that cannot run. The first one's order is read from the source, not run, so the build probes it first
  and stops if it needs a new record or field.
- **The printed steps** are listed in the task. Naming a singleton's local read or launch was first left for the review
  after Task 7.6, since it changes what the re-entry means; it is taken now, with the re-entry kept as the return.
- **Left as they are:** another pass at an Errand's merge ask, which `run-errand` names and which records; one sizing
  call before the walk; and a bounded criteria read returned at an older head, which can clear its fix read at the
  publication ask but not at the checkpoint, which still wants a read at the fix head.
- **Still held:** whether an Errand is asked the two answers after publication at all (§ Task 6.1.c). Until then the
  printed reply names what the command requires.
- **Phase 7.** Its entry re-check took Task 6.6 to add tests only. The design copy, the owed read and the list of what
  each command now returns are re-checked at the head after Task 6.6.R.

#### The merges of `main` at `4be5266c65` and `43e4dcda7b` (2026-12-23)

- **Before it:** `main`'s new `lint:import-cycles` check (#1601) found a loop this branch made (the lane's pass count
  read a Candidate's ancestors through local preparation's composition, which reaches the status composition and back).
  Broken in `72f20422fe` by giving the Candidate reader its own module; the record is pruned after the merge.
- **The first, `6380938223`.** Resolved: `errand-merge.test.ts`'s imports; `manualBaseReconcile` no longer requires
  complete integration evidence, with a case for each; two of `main`'s expectations take this branch's Errand
  reconcile command and `main`'s new currentness reason; `main`'s base-movement case expects the checkpoint's own merge
  on the store. `arc check new-head --from 72f20422fe` passed on its retry (the first try's runner closed early).
- **The second** takes #1603's Windows and macOS hardening. Its ten conflicts, all tests and helpers, carry `main`'s
  hardening (real `git` first, `writeFakeProgram`, `runWithPath`) onto this branch's cases as they stand; cases the
  branch deleted stay deleted, and no test of `main`'s needed fitting. `review change-request open`, added by this
  branch, joins the test transport's piped commands, since under a pseudo-terminal a stderr notice could reach its JSON.
- **Decided: older records keep today's review, by whether the owner has a launch.** `main`'s new
  `hosted-discharge-moved-local-review` cases (a Candidate owner with no launch) failed because the discharge reader
  turned on its launch-only reads for any stored target without a delivery vehicle. Lineage cannot be the test: the
  branch's fan-out case is a Candidate owner the branch seeds with launches, which carries by the head comparison. So
  the reader keys its launch-only reads and its head comparison on the owner having a launch; an owner with none keeps
  its own applicability projection, as on `main`. Set aside: keying on a delivery plan, which reverses the spec's rule
  that a stack member keeps today's review.
- **As built:** only a Candidate owner with no live launch keeps today's review. A singleton with no launch keeps this
  branch's reads, since an unlaunched look is history on a singleton (D1.16); "has a launch" alone failed two of the
  branch's singleton tests. The discharge file split into `policy/hosted-reservation-launched.ts`. For an owner with no
  launch, `pre-publication-composition.ts` and the respond path's `usesLaunchedReviewAuthority` still answer
  differently from the reader (respond reads a Candidate unit without a delivery plan as launched); left as they are,
  for the review after Task 7.6.

#### At the next merge of `main` (planned, 2026-12-22)

- **Drop `integrationEvidenceComplete` from `manualBaseReconcile`** (`errand-merge.ts`, Task 3.5's Errand arm), as
  project inbox `26d7facd` drops it from `composeCheckpointMovementPlan`'s reconcile arms and `reconcileAuthorized` on
  `main` (draft-design.HPE, 2:10 pm CT). The condition is false whenever base holds a squashed or directly pushed
  commit, which partial-protection Errands make, so the hand-merge remedy is withheld on a conflict a person could
  resolve. The field stays in the observation as a reported fact. Taken at the merge after that Errand lands, its tests
  rechecked. It landed first, as #1596 (`37158444c0`; queue2.ARC, 6:50 pm CT): a trial merge conflicts only in
  `errand-merge.test.ts`, and both merge commands now give the plan's recorded reason when a host requires the current
  base and ARC cannot merge it in, listing possible causes only when there is none.
- **#1580 (`401f0fdb30`, 2:45 pm CT; primary.ARC).** It changes `hosted-reservation-discharge.ts` (a converged local
  review of the default or `delegated-agent` source answers alone, after open work on any source; every other plan keeps
  main's earlier order, which `delivery-position.e2e`'s registered-correction case relies on and only the end-to-end tier
  shows), adds `retainedLocalTerminalAttempt` to `hosted-reservation-support.ts`, and passes the unit's own spec copy
  path through `earlier-review-applicability.ts`. Its spec-copy handling (`headLacksReviewCopy`, the carry and the
  authority) becomes redundant where every never-reviewed path is exempt, and can go then. No stored format changes.

#### A2 — the landing asks show no disclosure line (2026-12-18)

- **The decision.** The Owner, to project-manager.ARC at 2:27 pm CT: "yes, agreed on both errands and the RORS change";
  then in this session, on the row and its consequence, at 2:30 pm CT: "yes". The line is noise at those asks: ARC
  already stops where the author's reasoning was passed to the evaluator, and otherwise it leaves nothing to decide.
- **The read.** Gate step 4: D2.9's settled text and criterion 19 change. Depth `low`, a removal, so no independent pass
  is offered and no corrective parent is made. Criterion 3 still carries the refused run. Criterion 19 keeps its text in
  the spec and the task list and is `[~]` at verification; the goals of Tasks 5.2 and 6.2 keep theirs, with a note each.
- **The consequence the Owner accepted.** An evaluator that finds the author's notes by itself is labelled `independent`
  (`deriveEvaluatorLabel` counts only what the caller passed), so attestation does not stop, and a clean look has no
  ask. Nothing shows that case but its receipt.
- **Superseded text, D2.9:**

> **The disclosure line.** A design unit's publication ask and an Errand's landing ask, its merge ask, show the
> disclosure line of the change's last local review, with the head it reviewed. Each ask reads the line itself, from the
> receipt of the last local look in the change's head-bound review progress, since no command result carries it to those
> stops. It is shown and stored nowhere.
>
> | What the ask found                                         | What it shows                         |
> | ---------------------------------------------------------- | ------------------------------------- |
> | A last local look, with a disclosure on its receipt        | The line, and the head it reviewed    |
> | No disclosure to read: no receipt, or one that predates it | "disclosure not recorded"             |
> | A history it could not read                                | That the history could not be read    |
>
> The read rests on the head-bound progress and on none of four paths that fail at those stops today. Commands that derive
> their target from the checkout refuse a checkout holding a staged spec copy (`deriveFromCheckout`). `arc review
> pre-publication` answers an unchanged ready Candidate from a saved boundary without composing
> (`readAdvancedPrePublicationReentry`). `readLaneProgressAcrossLineage` returns only the current head's attempts. And
> `inheritedCandidateOwner` drops a superseded Candidate's attempts whose outcome is `findings`, `partial` or
> `ambiguous-delivery`. A criteria read leaves no receipt in that progress, so "not recorded" never says there was no
> review.

#### A3 — no list of what an older build's review left open (2026-12-18)

- **The decision.** The Owner, approving P4 T2 at 8:00 pm CT, pointed to `DEV-RULES.PROJECT` on pre-release status; on
  the cut that follows from it, 8:06 pm CT: "get the PM's input but I think I agree as proposed"; on the final row with
  the PM's changes, 8:10 pm CT: "ok, agreed".
- **The read.** Gate step 4: D1.16's paragraph, a testing line and § Rollout change. Depth `low`, a removal, so no
  independent pass is offered and no corrective parent is made. No criterion states the list. Task 4.2's goal keeps its
  text, with a note.
- **Why.** Before the public release the project adds no migration aids, and ADR-047 asks that work in progress and
  history stay readable, which they do. 4.2.a stays: an older approval or stop must not let a change land unread. D2.6's
  list at an Errand's promotion is permanent behavior and stays (Task 5.3.c).
- **The same rule is applied at Task 4.4 and Task 5.R** when each starts, to what they add for older builds.
- **Superseded text, D1.16:**

> **A unit in the middle of its review redoes it,** with its older records in place. A review still pending is ended by
> the next review command, in place, and named in the next ask, as one whose head moved off is (D1.7). That ask also lists
> any older look left with findings not disposed or an approved fix not made, so nothing the Owner was shown is dropped
> unseen. A reply still owed on a hosted thread is made by hand. Its review terms were shown at a gate it has already
> passed, so its first ask after the upgrade shows them, before any fix read relies on them (D2.5).

- **Superseded text, Task 4.2.b:**

> **4.2.b A unit mid-review when this lands**
>
> - Build `test-first` (one behavior at a time):
>     - a pending review is ended in place by the next review command and named in the next ask
>     - that ask lists each older look with findings not disposed or an approved fix not made
>     - its first ask shows the review terms before any fix read relies on them
>     - an upgrade fixture with an older hosted thread still unanswered and an approved fix not yet made: the
>       first ask names both, with the review terms

#### A4 — an older build's advice on a new decision or evidence (2026-12-18)

- **The read.** Gate step 4: a sentence of D1.16 described the older build wrongly, as Task 4.2.c's run showed. Depth
  `low`, so no independent pass is offered and no corrective parent is made. The decision and its reason are in § Phase
  4's entry re-check.
- **Superseded text, D1.16:** "An older checkout holding that change stops on a newer build's published integration or
  new decision choices with updating its CLI as the remedy; one without it reads the restore remedy alone."

#### A5 — a terminal act removes in-flight state only (2026-12-18)

- **The read.** Gate step 4: D1.18 named operation, evidence and outcome records, which were last written before the
  store cutover and name no UID, so the task's own rule, proof of the exact owner, could never remove one. Depth `low`,
  so no independent pass is offered and no corrective parent is made. What the clone holds is in § Phase 4's entry
  re-check.
- **Approved** by the Owner on 2026-12-21, 7:04 am CT ("yes, agreed as proposed"), with "Won't fix" for two cases: a
  hosted request whose process died after it was admitted and before its provider answered (Task 4.2), and a review
  still pending when its design unit is abandoned or decomposed (Task 4.4). Clearing the older files by hand stays a
  separate question for the Owner, after this unit lands.
- **Superseded text, D1.18:** "Its operation, evidence, outcome, source and in-flight records for a unit are removed at
  `arc teardown` for a design unit and at `arc errand close` or `abandon` for an Errand."

#### A6 — a fix's read that does not draw a cause leaves its streak standing (2026-12-22)

- **The read.** Gate step 2: D2.7 already counts "a cause's looks across approved fixes" and bounds fix reads by the
  recurrence stop, but as built in Task 5.4.b a clean fix read ended the streak (`projectReviewCauseHistory` took every
  look as breaking it), so pass, fix, clean read, repeated, never stopped. The settled design produces the stop; the
  derivation missed it. Depth `low`, so no independent pass is offered; the corrective parent is Task 5.R2, and the
  spec's body is unchanged.
- **Approved** by the Owner on 2026-12-22, 7:38 am CT ("yes, agreed as recommended"), with the renewal's removal below.

#### A7 — the archive follows the confirmed merge (2026-12-22)

- **The decision.** The Owner, 2026-12-22, 11:26 am CT, on the drafted rows: "yes, agreed". Asked for by
  project-manager.ARC (11:16 am CT) and primary.ARC (11:20 am CT; inbound `c42399ca`) once #1571 merged at 11:12 am CT
  (`399a47394b`): under `archive.cadence: with-integration` the archive now runs only once the merge is confirmed.
- **The read.** Gate step 4: § Throughline item 6, D1.2's reason for the late criteria record, D1.18's "Archived is not
  landed", D2.1's order, D2.11's fix after publication and The archive's place, and D2.12's closeout line stated the old
  order. Depth `low`: the order is `main`'s, and the one choice reads off D2.12's rule. No independent pass, no
  corrective parent; the open tasks' bullets carry it.
- **The choice.** The merge's result names the archive as its continuation, `arc archive <unit> --pr-url <url>`, which
  asks nothing once the merge is recorded. Set aside: the merge running the archive itself, which puts a store write that
  can fail inside the merge's result and a second recovery path beside session start's `merged-needs-archival`.
- **What goes.** The erratum-or-new-unit choice at the merge ask (the unit is not archived before its merge, so a late fix
  refreshes the release notes and the description as any fix after publication does); the archive's refusal while a
  criteria read is pending or unrecorded (the merge before it already refuses there, `criteria-read-unfinished`);
  6.2.b's re-marking launch binding an archived unit; the morning's U1 smaller fix in 6.3.c; and the carried answer on a
  fix beyond an erratum.
- **The sweep.** Folded: 6.2.b, 6.3.b, 6.3.c, 6.4 (a merged unit not yet archived resumes in the second workflow at the
  archive), 7.1.b, 7.3.c and 7.3.d. Unaffected, checked: 7.4 (it states what the spec says), criteria 15 and 18, the
  Testing section's late-reread case (still true), and every finished task: Phases 1 to 5 never archive, and Task 4.4's
  teardown keeps its rule for archived owners.
- **Superseded text.** § Throughline item 6: "The merge of the exact head, and the archive: before the merge, adding no
  approval of its own, under `archive.cadence: with-integration`; after it, on its own invocation, under `manual`."
  D2.11: "Under `archive.cadence: with-integration` the unit is already archived when the checkpoint's read draws such a
  fix, so its release notes take it under `archive-design-unit` § Post-`Shipped` errata convention; where it is more than
  an erratum, the merge ask names it, and the Owner chooses between an erratum and a new unit linked to this one, as that
  convention has it." and "Under `archive.cadence: with-integration`, the default, the unit is archived before the merge,
  the checkpoint requires it, and it adds no approval of its own." D2.12: "The merge calls closeout. Under
  `with-integration` the archive comes before the checkpoint, which requires it (`lifecycle-incomplete`), and the
  checkpoint's remedy runs it."

#### A8 — each check named by what the session did (2026-12-22)

- **The decision.** The Owner, 2026-12-22, 11:26 am CT, with A7: "yes, agreed". Inbound `4cd02f36`, relayed by
  project-manager.ARC on 2026-12-21 as the Owner's (wording only, through one amendment step before 7.1, rows to the
  Owner first).
- **The read.** Gate step 3: no statement requires the shipped verification text to attribute its checks accurately,
  and the text this unit writes is inside its Goals. D2.3 gains a paragraph and criterion 30 is appended. Depth `low`.
  Task 7.R carries the work, built with Tasks 7.1 to 7.3's text.
- **The inbound entries.** `c42399ca` (`v1:7a4aeee36e63908b`) folds into A7 and `4cd02f36` (`v1:7158eeb46420ff67`) into
  A8; both leave the inbound list.

#### A9 — an empty rollup with no required status check reaches the ask (2026-12-22)

- **The decision.** The Owner, 2026-12-22, 2:18 pm CT: "yes - if you don't disagree". Reported by draft-design.HPE
  (1:37 pm CT, corrected at 1:42 pm CT), checked at source at `34976d2f24`.
- **The read.** Gate step 2: D1.2 says the checkpoint reads once more "and then its ask says this head's checks have not
  reported"; Task 2.6.b built a refusal that stays pending, so `checkpointIntegration` refuses anything but green and
  `arc integrate merge` and `arc errand merge` return `awaiting-checks / retry` with no exit. Normal use for a project
  with no CI, CI only on push, CI outside GitHub Actions, or a path filter that skips the change; arc-framework itself
  requires `ci-ok`. Depth `low`, task arm: the row and 2.R, with 2.6 pointing forward.
- **What the note may say.** `readGhRequiredStatusPolicy` reads required status checks only, from classic protection
  and rulesets; GitHub's workflow, code-scanning, deployment and other merge rules are not read (host-policy-evidence's
  to design). So the note says ARC found no required status check, never that nothing is required, and the host's own
  rules still decide the merge itself.
- **As built (2.R).** A new observation state, `unreported / complete`, reached only on the one reread and carrying the
  note; a configured context that has not reported still reads `pending`, and a failed policy read stays `unavailable`.
  The checkpoint admits it beside `green`, `arc review status` settles an Errand's ask with it, the waiter completes on
  it, and both merges proceed at the approved head, stopping on a failed run (`checks-failed`) or a moved head. A
  delivery member never meets it.
- **Shipped text for Tasks 7.2 and 7.3.** `run-errand.md` Step 6 dispatches the waiter only on `green | not-required /
  complete`, and its merge step proceeds only after "green or not-required"; `code-review.md` lists the waiter's
  completing states. Each takes `unreported`, and the Errand's integration interlock shows the note from `arc review
  status`'s `requiredChecksDetail`. Until then the shipped text has no dispatch for `unreported`.

#### A10 — a required check counts each row the host lists for it (2026-12-22)

- **The decision.** The Owner, 2026-12-22, 4:56 pm CT: "yes, agreed", on the revised row. Reported by draft-design.HPE
  (3:54 pm CT, revised at 4:12 pm CT), reproduced there with this branch's `createGhRequiredChecksPort` and a fake host,
  and checked here at source (`ownsRun` accepts only `pull_request`; `coalesceCheckRows` reads green beside pending as
  pending).
- **The read.** Gate step 2: D1.2 says "Where the required-check rollup names checks, the checkpoint reads them"; the
  pull request's own run is the empty rollup's fallback. Task 2.6.b bound every named Actions row to a `pull_request`
  run, so a check reported by both a push run and a pull request run, or by a push run only, waits forever. GitHub counts
  push, `pull_request`, `pull_request_target`, review and deployment runs toward a required check, and leaves hand
  dispatches out of the pull request's rollup. The same names under both events showed on 4 of 13 public repositories
  HPE checked; arc-framework itself is not affected. Depth `low`, task arm.
- **Set aside:** leaving out every row that is not the pull request's own run, which still strands a check that runs
  only on push.
- **Design arm (the Owner, 2026-12-22, 5:33 pm CT: "yes").** D1.2's bullet opened "The run that counts is the pull
  request's own run for that head", which read as general, so A10 supersedes it and the sentence saying
  `host-policy-evidence`'s shape "tells the two apart". draft-design.HPE (5:24 pm CT): the Owner has settled that GitHub's
  own merge state decides whether a merge may proceed and ARC reads the checks only to explain a stop, so that unit
  carries no rule for which results count; this one is the stopgap until it lands. Where the branch requires a check it
  closes the empty rollup's question; where it requires none, A9's ask and note stay.
- **As built (2.R2), with one residual for the Owner at the review stop.** The replacement key is workflow and trigger,
  so where one commit heads two pull requests, or is pushed to two branches, and the rollup lists only the older run's
  row, that check stays pending. Proposed: won't fix (unusual; it fails safe by waiting; `host-policy-evidence`
  replaces this read). An Actions row naming no run at the head still holds its check, as before.
- **Pointers only, no record change.** The non-goal "A merge approval that carries to a later head" now has its own
  planned unit, `merge-approval-carry`, which takes the repeated-approval counts and the later edit to `DEV-RULES.ARC`
  § Review-Increment Invariant; `host-policy-evidence` no longer edits that section.

## From the draft

Supplemental context migrated from `draft-review-orchestration-right-sizing.md` at `create-spec`'s finalize
(2026-12-11). The spec is the binding design; these sections are kept for task generation and execution, as written
then.

### Evidence

- **Owner stops.** A clean singleton landing has three marked always-stops: the verification report
  (`verify-work-unit.md` Step 3), publication (`prepare-work-unit.md` § 3) and merge (`integrate-work-unit.md`
  Step 10). The timed landings had about 33 asks (`cutover-documentation`) and about 17 from prepare to merge
  (`cutover-tracked-state-removal`). Sorted by kind, most were finding dispositions, applicability after the head or
  base moved, the choice of the next look, scale and chunking choices, and machinery defects. None of the three timed
  landings is representative: a window day, a review source since dropped, and a 47,650-line chunked change.
- **Text.** The guidance audit's review slice (inbound `d5bc5ad7`, measured at `3803f2b580`) classes 258 KB across 16
  files: 65 KB can be cut now because a command or another passage already says it, 82 KB needs CLI work first, and
  78 KB stays as judgment prose.
- **Results name an action, not a command.** `arc review status` returns an action name and a payload, and only the
  workflow says which command takes it; the checkpoint's and merge's remedies do carry a runnable continuation, as do
  the refusals of `arc review status` that offer a retry (`reviewStatusRetryRemedy`) and the continuations it forwards
  from a pending boundary (`readUnreservedObligation`). The gap is the other ordinary next actions.
- **Sessions do not read results.** 98% of 5,450 command runs were filtered or redirected.
- **A replay of one landing's disposition sets** (`cutover-tracked-state-removal`, 2026-12-07, from its recorded
  proposals and approvals). Of the complete pass's 62 findings, 37 were fixes that agreed with the reviewer's grade
  and were tagged local corrections; 25 were of kinds that stay the Owner's (11 deferrals, 3 rejections, 10 new-design
  fixes, 1 regrade). The two fix checks had 3 of 8 and 1 of 5 in the first class. No disposition or verified severity
  differs between proposal and approval in any of the three sets. Every look held at least one deferral, so approval
  by exception would have shortened each ask and let fixes start sooner, and removed none. One landing, large and
  chunked; the tags are the session's own reading.
- **The lane after minor-only fixes.** `projectFixConsequence` returns `decided-at-fixed-head` for a singleton whose
  approved fixes are all minor, so a pass that meets `review-model`'s bar does not by itself close the lane; what
  decides at the fixed head is not yet traced (`85478006`).
- **The review copy moves the head.** On a clean singleton the only commit after review is the review copy's removal
  (`integrate-work-unit.md` Steps 7 and 9); completion notes and the archive go to the store.

### Inbound Sort (confirmed by the Owner, 2026-12-08)

All 68 entries, read in full and sorted against the throughline. `fold` means this design answers the entry. No entry
is dismissed: none is fully resolved in the current tree, and the two expected to be moot after the storage flip are
not, because review operation, outcome and evidence records still live in the Git common directory. A folded entry
stays in the inbound list until the draft carries its substance; the list empties at the pass that makes the draft
ready. Groups are the seams the boundary decision will weigh. The last column of each folded row names the section that
now holds the entry's substance; it was rewritten after shaping on 2026-12-08, and the sort itself stands as confirmed.

**The throughline and its measures**

| Entry      | Outcome | Where its substance sits                                                                   |
| ---------- | ------- | ------------------------------------------------------------------------------------------ |
| `1cfca760` | fold    | Throughline; What the CLI carries                                                          |
| `dc028077` | fold    | Throughline; Measures                                                                      |
| `565d2303` | fold    | Measures                                                                                   |
| `160d770a` | fold    | Non-goals; The sequence up to publication                                                  |

**One head-bound model, applicability and records**

| Entry      | Outcome | Where its substance sits                                                                   |
| ---------- | ------- | ------------------------------------------------------------------------------------------ |
| `62d67220` | fold    | After the head moves                                                                       |
| `b838cc68` | fold    | The head-bound model                                                                       |
| `0ec3c87a` | fold    | After the head moves                                                                       |
| `ac017017` | fold    | After the head moves                                                                       |
| `cb00f1db` | fold    | After the head moves                                                                       |
| `2d185d57` | fold    | After the head moves                                                                       |
| `32793de1` | fold    | The head-bound model                                                                       |
| `b6355673` | fold    | The Owner-accepted stop                                                                    |
| `df71b130` | fold    | The Owner-accepted stop                                                                    |
| `30d46b61` | fold    | The head-bound model                                                                       |
| `3f6e71a0` | fold    | The head-bound model                                                                       |
| `44d27cc6` | fold    | The head-bound model                                                                       |
| `f56a55af` | fold    | The head-bound model                                                                       |
| `2093f48b` | fold    | The head-bound model                                                                       |
| `30b7936f` | fold    | The head-bound model                                                                       |
| `cd677b05` | fold    | The head-bound model                                                                       |
| `7facc33a` | fold    | Non-goals                                                                                  |
| `7d37c13d` | fold    | Non-goals                                                                                  |
| `0151bc32` | fold    | The head-bound model                                                                       |
| `914da12d` | fold    | The head-bound model                                                                       |
| `0811a49e` | fold    | Stale responses retire by rule; the frontline lane it names is removed.                    |

**Looks, findings and the ask**

| Entry      | Outcome | Where its substance sits                                                                   |
| ---------- | ------- | ------------------------------------------------------------------------------------------ |
| `0c9a1d94` | fold    | Looks, findings and the ask                                                                |
| `85478006` | fold    | Looks, findings and the ask                                                                |
| `16043aec` | fold    | Looks, findings and the ask                                                                |
| `0f143119` | fold    | Looks, findings and the ask                                                                |
| `8a307cd4` | fold    | Looks, findings and the ask                                                                |
| `1b34b29e` | fold    | Looks, findings and the ask                                                                |
| `9d4c9076` | fold    | Looks, findings and the ask                                                                |
| `76e6fd86` | fold    | Looks, findings and the ask                                                                |
| `56906d2a` | fold    | Looks, findings and the ask                                                                |
| `b572603d` | fold    | Looks, findings and the ask                                                                |
| `a86947b2` | fold    | Looks, findings and the ask                                                                |
| `767b88d8` | fold    | Looks, findings and the ask                                                                |
| `bda801cf` | fold    | Looks, findings and the ask                                                                |
| `cac81d52` | fold    | Looks, findings and the ask                                                                |
| `a06df87c` | fold    | Looks, findings and the ask                                                                |

**What the CLI carries**

| Entry      | Outcome | Where its substance sits                                                                   |
| ---------- | ------- | ------------------------------------------------------------------------------------------ |
| `b4c2a732` | fold    | What the CLI carries, and the text that remains                                            |
| `6b83a3b1` | fold    | What the CLI carries, and the text that remains                                            |
| `d6c611ab` | fold    | What the CLI carries, and the text that remains                                            |
| `5e92a50b` | fold    | What the CLI carries, and the text that remains                                            |
| `46bbfc5a` | fold    | What the CLI carries, and the text that remains                                            |
| `5d1d57d6` | fold    | What the CLI carries, and the text that remains                                            |
| `35e0a2b8` | fold    | What the CLI carries, and the text that remains                                            |
| `d5bc5ad7` | fold    | What the CLI carries, and the text that remains                                            |
| `2ee5a63e` | fold    | What the CLI carries, and the text that remains                                            |
| `cb1a25b2` | fold    | What the CLI carries, and the text that remains                                            |
| `995cf79a` | fold    | What the CLI carries, and the text that remains                                            |
| `70ed5312` | fold    | The frontline run it names is removed with the lane.                                       |
| `982cfcf5` | fold    | What the CLI carries, and the text that remains                                            |

**Pass records and the doctrine's home**

| Entry      | Outcome | Where its substance sits                                                                   |
| ---------- | ------- | ------------------------------------------------------------------------------------------ |
| `86a2b659` | fold    | Pass records                                                                               |
| `d9aee54d` | fold    | Pass records                                                                               |
| `438f2bfe` | fold    | Pass records                                                                               |
| `11aa9224` | fold    | Pass records                                                                               |
| `bdcccc8f` | fold    | Pass records                                                                               |
| `bb743704` | fold    | Boundary                                                                                   |
| `b91d0368` | fold    | Corrects `bb743704`: the pass model is in `review-model`; a strategy carries rationale.    |

**Routed out, or waiting to be**

| Entry      | Outcome                    | Reason                                                                |
| ---------- | -------------------------- | --------------------------------------------------------------------- |
| `1d2e3836` | moved to its new home      | `host-policy-evidence`, Direction: the required-check read.           |
| `e7486ae8` | moved, deferred Errand     | A directory rename, after the cuts shrink the module.                 |
| `b082df4c` | moved to the stack's unit  | Stack member admission; its review rule (size every read) folds here. |
| `fc876e9d` | moved to the stack's unit  | Stack review-fix admission; a fix's range is read, not path-matched.  |
| `efacf5ba` | moved to the stack's unit  | The stack's correction loop; the singleton form is `6b83a3b1`.        |
| `34b2d81e` | moved to the stack's unit  | The delivery continuation's stops.                                    |
| `1042abaa` | moved to the stack's unit  | Its bound-delivery ordering; the singleton half is answered.          |
| `5796e031` | moved to the doctrine      | When a Delivery Plan is warranted is `decomposition-doctrine`'s.      |
| `3338762c` | moved to source authority  | A provider's stale review blocks only where a hosted reviewer runs.   |

**Taken from `review-source-authority`**

| Entry      | Outcome | Where its substance sits                                                                   |
| ---------- | ------- | ------------------------------------------------------------------------------------------ |
| `923cc4e6` | fold    | The Owner-accepted stop                                                                    |
| `885a69d7` | fold    | The Owner-accepted stop                                                                    |
| `20148486` | fold    | The Owner-accepted stop                                                                    |
| `f0e57a7a` | fold    | The Owner-accepted stop                                                                    |
| `230c2f0b` | fold    | Non-goals                                                                                  |

The five stack entries went to `delivery-rebuild-continuity` with this draft's delivery boundary, and a pointer entry
there (`ffb58c84`) starts its re-scope from it; its present scope text excludes two of them, which the re-scope must
admit. `5796e031` went to `decomposition-doctrine`. Both units are paused. `3338762c` went to
`review-source-authority`, beside its two host-blocker entries (`a1ad620a`, `6b2e3859`): a provider's
`CHANGES_REQUESTED` review arises only where a hosted reviewer is used, which that unit owns. `cd677b05` arrived
after the sort was confirmed and is folded beside `30b7936f`.

Five entries came from `review-source-authority`'s inbound list and are folded: the accepted stop this unit absorbs
(`923cc4e6`, `885a69d7`, `20148486`, `f0e57a7a`) and a merge approval carried to a later head (`230c2f0b`), which is
now a non-goal. The inbound list is empty; Design holds each entry's substance, by subject. `c968060e` arrived after
the sort (2026-12-08, from `local-review-default`) and is folded under The head-bound model. `86c2932a` arrived the
same day from `store-cross-call-sharing` and is folded there too. `dc02b5e4` arrived at 2:29 pm CT from
`local-review-default` and is `frontline-lane-removal`'s (Non-goals). `9021e687` (3:58 pm CT) and `5d49a058` (4:13 pm
CT) arrived from `review-evaluator-isolation` and are folded under After the head moves; the second's stack-member part
went to `delivery-rebuild-continuity` as `c0af2980`. `28907845` and `be708447` (4:48 and 4:54 pm CT, from the project
manager) and `8a9f78da` (4:49 pm CT, from `review-evaluator-isolation`) are folded under Looks, findings and the ask.
`2b684c4c` arrived the same day from that unit (the Owner, 1:43 pm CT there, confirmed here at 2:06 pm CT) and is
folded under The Owner-accepted stop.

The owner-review class in `160d770a` is left out as a non-goal (the Owner, 2:34 pm CT).

#### At `create-spec`'s entry (confirmed by the Owner, 2026-12-08, 7:09 pm CT)

The inbound entry and the three personal captures that named this unit when the spec stage opened, and two entries
routed here during it. `83f64a26` and `86f00399` were routed after the spec's first review and folded at the
split. The last six were routed on 2026-12-10 and settled with the second review's findings. No entry stays held.

| Entry      | Outcome                 | Where its substance sits, or the reason                                |
| ---------- | ----------------------- | ---------------------------------------------------------------------- |
| `26a42428` | fold                    | Carried to the spec, What a pass record cannot hold when it is written |
| `bfd12b39` | fold                    | Carried to the spec, What identifies a look                            |
| `600cd5ae` | fold, own-work coverage | After the head moves: both stored selections go                        |
| `34a93ee9` | deferred Errand capture | Errand-shaped on all four record questions; personal inbox             |
| `037c7786` | fold (8:51 pm CT)       | The sequence up to publication: an open review holds on an empty list  |
| `9fb29599` | fold (9:03 pm CT)       | The sequence up to publication: the landing asks read the line         |
| `83f64a26` | fold (12-09 7:31 am CT) | The spec, Testing: suites this unit rewrites re-derive time limits     |
| `86f00399` | fold (12-09 7:39 am CT) | The spec, D2.5: findings shown by stable identity, looks qualified     |
| `921a3d52` | fold (12-10 1:36 pm CT) | The spec, D1.19 and SC16: teardown also clears closed owners' records  |
| `32ad6597` | fold (12-10 1:36 pm CT) | The spec, Prerequisites and D1.17; D1.20 is cut to a Non-Goal          |
| `b4362619` | fold (12-10 1:36 pm CT) | The spec, D1.17: older looks, stops and approvals are history          |
| `f030a74a` | fold (12-10 1:36 pm CT) | The spec, D2.5: the Findings rule; accepted findings under `reject`    |
| `6583b79a` | fold (12-10 1:36 pm CT) | The spec, D1.3 and Alternatives; this draft retires at finalize        |
| `664c2c44` | fold (12-10 1:36 pm CT) | The spec, D1.15; a stack member's goes with the record at its rebuild  |

### Provenance

The July capture's "do not start concurrent with the live review-protocol stack" non-goal is dropped: the design half
was moved ahead of that chain on 2026-11-25 (`1cfca760`). Its scale note, that the concern is plausibly larger than
one work unit, is carried in Grooming Status as the boundary question. Its reference to a provisional
`retrospective-right-sizing` wrapper is dropped as no longer bearing on this unit's start.
