# Notes: local-review-default

## Design review (draft-design)

Each look is an independent Codex run on a disposable clone, given the artifacts and none of the session's reasoning.
Prompts and reports are kept by content hash in the identity's scratch folder for this unit, under
`adversarial-review/`; reviewed draft versions are kept by content hash under the identity's reviewed versions.

### Loop 1 — ended as re-entered (2026-12-08)

Recorded as the `draft-readiness` pass 1 record, which carries every finding's action and account.

- **Pass 1** (cap 2). 14 findings, graded after verification 2 critical, 10 major, 2 minor. Approved at 1:23 pm CT:
  13 fix, 1 defer (the two `docs/` pages, staged for `docs-content-sweep` as personal inbox capture `8bff136c`).
  Prompt `7f6f0939…`, report `dd16e02f…`, reviewed draft `a1c9bbbf…`.
- **Fix check round 1.** 10 findings, all verified: 2 critical, 5 major, 3 minor, all in pass 1's fixes. Eight fell on
  four decisions that had drawn material findings in both looks: the landing rule, the cancel mark, explicit prepare
  with review off, and this repository's source-list switch. Prompt `bae8b495…`, report `be945f70…`, draft read
  `f3e16b73…`.
- **Decision** (the Owner, 1:43 pm CT): fix all ten by reshaping those four decisions. That is a return to shaping, so
  the loop ended as re-entered with one of its two passes used, and the approval given for pass 2 does not carry.
    - The landing rule became a quiet cutover.
    - The cancel rule left the unit: `2b684c4c` moved to `review-orchestration-right-sizing`'s inbound list, the home
      confirmed by the project manager.
    - `arc review local prepare` refuses on an empty source list.
    - This repository's source-list switch is timed by hand until `review-source-authority`'s `a5a53f8e` lands.
- **For the fresh loop:** its first pass takes this loop's findings as context, labeled as the ended loop's, and not
  its fixes.

### Loop 2 — ended as re-entered (2026-12-08)

Recorded as the `draft-readiness` pass 2 record (the fresh loop's pass 1 of 2). Its `pass` field reads 2 of 2 where 1
of 2 was meant; its report text is right, and the record cannot be rewritten.

- **Pass 1.** 14 findings; 4 critical, 6 major, 4 minor after the author's read. Verification was partial: the record's
  accounts say which findings were read at source. Prompt `f7458c61…`, report `39c606b9…`, reviewed draft `7e43853f…`.
- **Recurrence.** The third consecutive look with material findings on four causes: the landing, the delivery member,
  the off value's exits, and this repository's source-list switch. Material findings by look: 12, 7, 10.
- **Decision** (the Owner, 2:28 pm CT): cut back, not repair.
    - No stored review schema changes in this unit, so there is no cutover. The frontline shapes' removal is open in
      `review-orchestration-right-sizing` (`dc02b5e4`), which puts its timing to the Owner.
    - The removal's rule: the CLI behaves as today's does with no frontline source configured.
    - The default's reach is a work unit delivered as one change and a full-protection Errand. Local review of a
      delivery plan's members is `delivery-rebuild-continuity`'s (`7e76ab20`).
    - This repository's source-list switch is the project manager's to time.
- **Withdrawn:** the landing rule and the quiet cutover; the project manager has dropped both from its notes.

### Loop 3 — ended as re-entered (2026-12-08)

Recorded as the `draft-readiness` pass 3 record (the third loop's pass 1 of 2).

- **Pass 1.** 12 findings: 4 critical, 5 major, 3 minor. Verification was partial; the record's accounts say which
  findings were read at source. Prompt `a592e5e8…`, report `f4f5dca7…`, reviewed draft `3cb9202a…`.
- **Recurrence.** The fourth consecutive look with material findings on the lane's removal: 12, 7, 10, 9.
- **Decision** (the Owner, 3:13 pm CT): split. This unit keeps the default; the removal was extracted to
  `frontline-lane-removal`, which starts with a version boundary for stored review state. The cut landed at 3:23 pm
  CT through the decomposition workflow.
- **Carried forward:** the removal's findings from all three loops are evidence in that unit's draft. This unit took
  two fixes of its own: the delivery-plan block with its remedy, and the narrowed off-value claim.

### Probes kept from the review

- With `review.standard_sources: []` on a throwaway full-protection Errand: `arc review local prepare`, `attest` and
  `reduce` succeeded, and `arc review resolve` naming that attempt failed with "attempts must be an ordered unique
  subsequence of configured sources".
- Surviving files import 63 exports from 27 lane-named modules at `a6cb1bece0`, counted from every import of a
  lane-named module by a file that is not lane-named.

## Spec review (create-spec)

Form `outline`, Class `Light` (cap 1). Each look is an independent Codex run on a disposable clone at `a6cb1bece0`,
given the artifacts and none of the session's reasoning. Prompts and reports are kept by content hash in the
identity's scratch folder for this unit, under `adversarial-review/`; reviewed spec versions under the identity's
reviewed versions.

### Pass 1 (limit reached)

- 16 findings; after verification 11 major and 5 minor (the reviewer graded one critical and four more major). Prompt
  `ff2548e5…`, report `56a5ecff…`, reviewed spec `f456293a…`, draft `bbe4232a…`.
- **Approved** (the Owner, 4:57 pm CT, "yes, agreed"): 15 fixes, 1 reject (the quoted empty scalar: the validator
  reports it, and reading it as off matches its evident intent).
    - Question A, what `[]` means: keep D3 and state its rule. `[]` turns standard review off for a subject with no
      standard review recorded; a recorded review behaves as today and belongs to `review-source-authority`'s
      changed-list rule (`a5a53f8e`).
    - Question B, delivery plans: pre-publication refuses for a private delivery member whose standard lane resolves
      to local review, with a remedy naming `[]` or a hosted source ahead of `delegated-agent` with whole-target review.
    - The ADR leaves the lane's removal out; a correction went to `frontline-lane-removal`'s inbound list (`d8f2bc80`).
    - Scope additions: a remedy on the change-request lookup refusal, and a sentence in `code-review.md` § Local
      operation saying the lane is not skipped when no fresh context can run.
    - Fold tags: new design for the lookup remedy, D3's rule, the delivery refusal and the `code-review.md` sentence;
      local correction for the rest.
    - Next: fix check round 1, then one complete pass over the limit, as recommended at the ask.
- **Recurrence named at the ask:** the meaning of `[]` (design loop 1's fix check, design loop 2, pass 1's F6–F7) and
  delivery plans under the local default (design loops 2 and 3, pass 1's F4–F5). Each is settled by stating the rule
  where it is decided, not by cutting behavior.
- **Grounding corrections after the pass:** the Problem's claim that a review started with review off cannot continue
  is limited to before a pull request exists; the Errand status case is a claim, not a head; D4 names the delivery
  GitHub host's `gh pr create`; the Cost line counts changed `full`-protection Errands.
- Fix check round 1: prompt `9991c7b7…`, report `790b1087…`, settled spec `c46bce3b…`. 9 findings, all major, all
  gaps in pass 1's repairs; all 9 fixed as local corrections (the Owner, 5:14 pm CT, "yes, agreed"). The fixes:
    - the lookup remedy applies to `host-failure` only;
    - the frontline sentence leaves the shipped texts;
    - delivery admission needs a status action tied to an open pull request;
    - pre-publication's refusal stops the work-unit workflow only;
    - the delivery remedy has three settings, each reviewed whole-target;
    - a stored reservation counts as recorded review, and history is read before retry filtering;
    - the walk records non-author runs and no pull request;
    - D7 covers the reports an aggregate consumes.
- `arc delivery publish` reads no review outcome for any source list. That is existing behavior and went to
  `delivery-rebuild-continuity`'s inbound list (`3437fad3`).
- Fix check round 2: prompt `add1a615…`, report `9188ef3e…`, settled spec `78de3d3c…`. 7 findings, all major, all in
  earlier repairs.
    - Two causes reached three consecutive looks: the lookup refusal (pass 1's F1, round 1's R1, round 2's S1–S2) and
      D7's contract (F10, R9, S7).
    - The shared cause: each rule was restated in several places, and the copies drifted. The criteria also named
      source internals.
- **Approved** (the Owner, 6:04 pm CT, "yes - agreed"): a cut-back. It removes text only; no behavior is lost.
    - Each rule is stated once, and every other place refers to it.
    - The criteria assert at the public commands.
    - The recorded-review cases moved from the criteria to the test inventory below. Task generation picks them up
      from there.
    - D7 states the property and landing test instead of listing the isolation contract. That reverses F10's action,
      at the Owner's decision; the contract's parts are `review-evaluator-isolation`'s to design.
    - The report-authorship gap went to that unit's inbound list, with a message to its session.
    - Re-entry was declined.
    - Fix check round 3 was approved.
- Fix check round 3: prompt `3eb87d19…`, report `3e3b0007…`, settled spec `7ca5c1a7…`, notes `ad62935b…`. 5 findings,
  all major, all in the cut-back's text. The fixes:
    - D7's property excluded the change itself;
    - the work-unit off check and criterion 1 asserted internal results;
    - criterion 7 missed pre-publication;
    - the hosted delivery check could pass with an unusable reservation;
    - D3's preservation contradicted D4's refusal wording.
- `review-evaluator-isolation`'s session folded `fde5ef7d` (6:08 pm CT). Its contract cannot detect a report or result
  altered under its evaluator's name before the authoring session relays it; `review-evaluator-launch` closes that.
- **Approved** (the Owner, 6:22 pm CT, "yes"): the five fixes, and option (a) for D7. D1 lands on the landing test, with
  the relay case named. `review-evaluator-launch` depends on this unit, so D1 does not wait for it. Fix check round 4
  was approved.
- Fix check round 4: prompt `818a9ef0…`, report `ea2ab4c3…`, settled spec `b68b12cf…`, notes `acbd9be5…`. 2 major
  and 1 minor, all in round 3's repairs. The fixes: review status needs an exact open pull request before it reads an
  obligation; the inventory separates a replayed boundary from a recomposed one; D7's open case is restated, since the
  evaluator submits to attest itself. Approved by the Owner, 6:34 pm CT, with fix check round 5.
- Fix check round 5: prompt `5599e600…`, report `d893295f…`, settled spec `4c26f352…`. One finding, graded minor here
  (the reviewer graded it major): the replay case in the test inventory needed its preconditions. Fixed in the notes
  only (the Owner, 6:48 pm CT). The rounds converged; pass 2, approved over the limit at 4:57 pm, follows.

### Pass 2

- Approved over the limit at 4:57 pm; under `Heavy`, adopted after it, it is within the cap of 2. Prompt `dfa2878f…`,
  report `98b42d27…`, reviewed spec `4c26f352…`, notes `211deba4…`. 1 critical, 10 major, 2 minor, all verified.
- Origins:
    - D3's recorded-review rule from question A: P2, P4, P5, P6.
    - The delivery refusal from question B and R5: P7, P8.
    - The F1 lookup remedy: P9.
    - D7: P1.
    - The F16 cut: P10.
    - Original text: P3, P11, P12, P13.
- D3's cause reached three looks after the 6:04 pm decision, and delivery four after 4:57 pm. The material count
  matched pass 1's.
- Recounted under the Owner's 7:21 pm review bar (`IN-FORCE.md`), which applies from the next triage. P3, P9, P12 and P13
  are corrections to claims about today's code that change no decision: fixed, and left out of the trend. That leaves
  9 material findings across 5 distinct causes: D3's recorded-review test (P2, P4–P6), the delivery remedy (P7, P8), D7
  (P1), the dropped cancellation boundary (P10) and the setup text's installed copy (P11).
- **Approved** (the Owner, 7:12 pm CT, "agreed as recommended, yes"):
    - **D3, option (a).** `[]` turns standard review off at once for every subject, a review under way included,
      except a work unit with a stored hosted reservation. This reverses question A, and P2 and P4–P6 resolve with it.
    - **Delivery.** The refusal stays, with the two settings from question B (R5's hosted-only option is reversed),
      plus P8's criterion.
    - **D7.** It binds to the isolation contract's labels and refusals (P1).
    - **Local corrections.** P3 (origin), P9 (lookup remedy), P10 (cancellation boundaries restored), P11 (the `.arc/`
      copy and parity test), P12 ("changed"), P13 (`mergeFileContents`).
    - **Class `Heavy`.** Persisted at finalize.
    - **Fix check round 1 since pass 2.**
    - Re-entry was declined.
- Fix check round 1 since pass 2: prompt `0f1a40aa…`, report `b6d7414a…`, settled spec `37cf2cda…`. 8 major and 2
  minor. Under the 7:21 pm bar, Q9 and Q10 are corrections. The rest fall under 5 causes:
    - work in flight (Q1, Q4, Q5);
    - the force check (Q2);
    - the reach of the reservation exception (Q3, Q6);
    - D7 (Q7);
    - the installed copies (Q8).
- **Approved** (the Owner, 7:37 pm CT, "yes, agreed"):
    - **The eight fixes.** They include the work-in-flight rule under the Owner's rule (c): it fails closed, arises
      only when a project empties the list during a pass or its response, and costs one operation or response.
      They also cut D7 to the dependency.
    - **The two corrections.**
    - **Outside this unit.** A hold entry in `review-source-authority`'s inbound list, shaping `a5a53f8e`, and a clause
      in the cohort record.
    - **Next look.** Fix check round 2 since pass 2, with the 7:21 pm bar in the brief.
- Fix check round 2 since pass 2: prompt `1982b1a1…`, report `bbd5adca…`, settled spec `6071cf9b…`. 7 major and 1
  minor. W8 is a correction. The rest fall under 3 causes: the work-in-flight rule (W1–W5), D2 and the cohort
  posture (W6), and D7 (W7).
- **Approved** (the Owner, 8:01 pm CT, "yes, agreed"):
    - The work-in-flight rule is cut back to the code's own stops. The list checks yield unconditionally. Errand
      status is the authority: it changes only `review-required` and `approval-required` to `settled`. Admission
      begins when the lane attempt is recorded. The response projects no successor with no stored reservation.
    - D2 points to D3's timing, and the cohort record's posture gets the same qualifier.
    - D7 states the minimum guarantee from the isolation draft: an author's run never counts, a run carrying the
      author's reasoning counts only with the Owner's acceptance, and attest decides from the disclosures.
    - The W8 correction.
    - Re-entry was declined.
    - Fix check round 3 since pass 2.
- Fix check round 3 since pass 2: prompt `5acb86cb…`, report `f5f7281a…`, settled spec `1ee943b9…`. 5 major
  (X1–X5).
    - **Causes:** the Errand's open review when the list empties (X1, X2, X3, X5) and a racing prepare (X4). The
      distinct causes per look since pass 2 ran 5, 5, 3, 2. D3's handling of a review under way drew 3, 5 and 4
      findings across the three looks since the Owner's 7:12 pm decision: sustained non-convergence. The 8:01 pm
      report's "no design question is left open" did not hold.
    - **Put to the Owner:** whether an Errand's open review drops or holds when the list empties.
- **Approved** (the Owner, 8:31 pm CT, "if the PM agrees with the RORS routing, yes - agreed"; project-manager.ARC
  agreed at 8:32 pm CT and asked for the permanent-loss line in the routed entry):
    - **The Errand's open review drops,** stated as a D4 limit with its loss and frequency. A hold entry, `037c7786`,
      was routed to `review-orchestration-right-sizing`'s inbound list, and create-spec.RORS was messaged. If that
      unit decides the review does not hold, the loss becomes permanent and goes to the Owner as that decision.
    - **D3 rewritten shorter.** It names only stops the code already computes, in one list of what stays, with no
      definition of work in flight. The status-authority and `run-errand` claims are gone.
    - **The X3, X4 and X5 corrections.**
    - **Records outside this unit.** Inbound entry `ff3a7670` and the cohort record's two clauses amended to match.
    - **The consistency check** across the spec, the inventory and the cohort record.
    - **Re-entry declined** with Drop. Fix check round 4 since pass 2 is next, with the 7:21 pm bar in the brief.
- Fix check round 4 since pass 2: prompt `a60dc220…`, report `94329276…`, settled spec `c275be09…`. 3 major and 1
  minor, graded under the 7:21 pm bar and its 8:29 pm scoping of rule (c), which reached this session after the round
  started. Y4 is a correction. Y1 to Y3 share one cause: D3's list of existing stops and D4's sixth limit, as
  rewritten at 8:31, do not match the code exactly. Distinct causes since pass 2: 5, 5, 3, 2, 1.
- **Approved** (the Owner, 8:46 pm CT, "yes, agreed"):
    - Y1: D4's sixth limit says an operation admitted before the switch can still run, with nothing added to stop it.
    - Y2: the mismatched-override refusal is narrowed to where the earlier result is unavailable.
    - Y3: the `lane-moved` stop is added to D3's list, with its frequency and cost.
    - Y4: D4's closing note.
    - Fix check round 5 since pass 2, its brief carrying the scoped rule (c).
- Fix check round 5 since pass 2: prompt `c207a094…`, report `64463977…`, settled spec `c529e259…`. 3 major and 1
  minor. Z4 is a correction. Z1 to Z3 are the same cause as Y1 to Y3, D3's per-stop account, which each round corrected
  and extended. Distinct causes since pass 2: 5, 5, 3, 2, 1, 1. D3's handling of a review under way has drawn findings at
  five looks since 7:12 pm.
- **Approved** (the Owner, 8:56 pm CT, "yes, agreed"):
    - **The cut-back, text only, no behavior lost.** D3's "What stays" is one statement: apart from the list checks,
      the change removes no stop the code computes for a review under way, on any backend and whichever read sees it
      first. It names its stops by example and gives one frequency and cost. Errand status keeps every refusal reached
      before the policy runs, and criterion 6 follows. The exact cases moved to this inventory as tests.
    - **Z4:** D4's closing note.
    - **Pass 3 of the spec review, over `Heavy`'s cap of 2.** A fresh complete pass on Codex, its brief carrying the
      7:21 pm bar (a) and the scoped rule (c).
- Pass 3, over the cap of 2 (approved by the Owner, 8:56 pm CT): prompt `ef36f03a…`, report `e57d2621…`, reviewed spec
  `2ed5e469…`, Codex (independent), 1168 s. 7 major and 2 minor. A8 and A9 are corrections. The material findings
  fall under 5 causes:
    - D3's account of a review under way (A2, A3);
    - the meaning of Errand status's `settled` for its consumers (A1, A4);
    - the reservation exception's reach (A6);
    - the default under a failed configuration read (A5);
    - D7's account of the prerequisite (A7).
- **Origins:** six of the seven material findings sit in text written by folds since pass 2. A5 is in the original D1.
- **Reading:** sustained non-convergence. D3's account of a review under way had three looks since the Owner's 8:31 pm
  decision, and D7 three since 6:22 pm. Pass 2 recounted 9 material, 5 causes and 4 corrections; pass 3 has 7, 5 and 2.
  These went to project-manager.ARC as asked.
- **Approved** (the Owner, 9:24 pm CT, "yes, agreed"):
    - **D3, observation rather than guarantee.** No rule carries a review under way. Existing stops apply where they
      observe it, and it drops where none does. Two limits are stated with loss, frequency and route: another clone
      (capture `2018e794`, on project-manager.ARC's recommendation, citing the state-storage register's closed row on
      machine-local state), and a pass admitted under `[]` before the upgrade. Universal claims were removed.
    - **D7 lists three open cases with their closers.** D1 waits for none of them (re-affirmed).
    - **The Errand drop's corrected loss.** An owed host reply stops only for an earlier head's result, and a
      mismatched override only where status refuses first (re-affirmed). `037c7786`, D4's sixth limit and the cohort
      clause were amended.
    - **A5 stated as a consequence,** with no refusal added.
    - **A4 and A6 fixed; A8 and A9 corrected.**
    - **Re-entry declined.** Fix check round 1 since pass 3 is next, then Gate 1.
- Fix check round 1 since pass 3: prompt `e89019f4…`, report `437eef69…`, settled spec `52ebeeed…`. 4 major and 2
  minor. B3 and B6 are corrections. The material findings fall under 2 causes: D3's account of a review under way (B1,
  B2), and the accuracy of the losses accepted at 9:24 pm (B4, B5).
- **Approved** (the Owner, 2026-12-09, 6:56 am CT): "ok, agreed, so long as you don't think any further findings would
  invalidate the design, and that any remaining would likely be implementation detail that could be corrected in place
  during impl".
    - **The condition, answered at the ask.** No finding since pass 2 challenged the core decisions (D1, D2, D3's off
      mechanics, D4's delivery refusal), and recent rounds listed them as withstood. Nearly every finding since 7:12 pm
      was another instance of the emptied-mid-review edge, or a loss stated more broadly than the code bears out. The
      cut-back states that edge as one limit, so a new instance falls under it. The kind not ruled out is a new
      consequence of the default flip, like A5; expected to be a consequence to state or a test to add.
    - **B1 and B2, the cut-back.** D3 states the edge once, as a limit: loss; known places, not a complete list; when;
      frequency unmeasured; routes to closing (`review-orchestration-right-sizing` within one clone, capture `2018e794`
      for another). Recovery cost is stated as possibly more than one re-run.
    - **B4, corrected loss.** The ordinary Errand route does not surface an unresolved host thread.
    - **B5, corrected loss, stated truthfully.** A failed read is silent on review paths, and an Errand pass admitted
      then drops. No warning or refusal is added.
    - **B3 and B6, corrections.**
    - **The rounds stop here.** This round's repairs are the named residual, covered by finalize's post-settle re-read.
      The loop ends at pass 3, over the limit and not converged; every fix is a local correction or a stated limit, so
      the design holds. Next is Gate 1.
- **Loop closed (2026-12-09).** Passes 1 to 3 recorded with `arc review adversarial record` (activity
  `spec-finalization`; pass 3's stop reason `cap-exhausted`, with its over-limit approval). The kept versions and the
  disposable review clone were removed; the kept prompts and reports stay.
- **Author checks before Gate 1 (2026-12-09).**
    - Proportionality: proportionate. Every mechanism traces to the default, the off value or the no-skip rule, and the
      limits are stated in text, not built.
    - Spec-review at the outline form: one inline correction, D4's closing note. This round's cut-back claim that
      `arc publish` holds and releases the Candidate's standard-lane operation lock was checked at source.
    - PROJECT-PRD: checked against the Configurable methodology, open ecosystem principle. It passes: a strong default
      with an off value and hosted sources as opt-ins.
    - TECHNICAL-OVERVIEW § 2 Architecture Components, Self-Hosting Review Gate: passes. `delegated-agent`'s local
      boundary is already there, and the spec adds no new technology.

### Test inventory from the spec review

The cases below were found across the spec review's looks. Success criteria 5 to 9 require tests through the public
commands, not policy helpers; this list is where task generation starts, not a complete one.

- **`arc review local prepare` with `[]` (criterion 5).**
    - A fresh subject is refused, with no pass recorded.
    - A subject with a recorded pass after material fixes is refused. The existing test in
      `review-status-errand-correction.test.ts` ("keeps local prepare's empty-source fallback after material fixes")
      changes to expect the refusal, and a new test reaches the command rather than `validatePolicyAdmission`.
    - With an admitted operation, prepare replays it, so a lost reply stays recoverable. Stable replay runs
      before fresh admission (`resolveStablePendingLocalReplay`, through the lane owner). An interrupted write that
      admitted the operation but never recorded the lane attempt meets the fresh-admission refusal.
    - The off value's main recovery, end to end: a pass prepared under the default list, the list then set to `[]`,
      and the pass cancelled with `arc review local cancel`. The work unit's `arc review pre-publication` then reaches
      `candidate-publish-ready` with no reservation, and an Errand's `arc review resolve` returns `no-op`. The cancelled
      attempt does not hold either one: `resolveReviewPolicy` returns `no-op` for an empty list before it reads any
      attempt (Owner's question at Gate 1, 2026-12-09).
    - An operation admitted before the list emptied can still be run and attested at the head it was admitted for, or
      cancelled. That includes a prepare that read the list before it emptied and recorded its lane attempt
      afterwards. For an Errand this is the D4 limit: the operation can run, and its lane no longer waits on it. A
      list emptied by a commit on the subject's branch moves the head, where attest returns `stale-target` and cancel
      still ends the operation.
    - A singleton work unit holding a stored hosted reservation keeps the empty-list fallback, so its prepare is
      today's. `readReservedWorkUnitObligation` supplies the obligation only, not the sources.
- **Review status with `[]` and an exact open pull request (criterion 6).** Without the open pull request,
  `createReviewStatusPort` reports `blocked` before reading any obligation.
    - An Errand claim with no recorded progress reads `settled`.
    - An Errand claim with recorded progress and zero completed passes at a moved head reads `settled` (today
      `review-required`).
    - An Errand claim at its pass ceiling with no override reads `settled` (today `approval-required`).
    - An Errand claim at its pass ceiling with a mismatched override keeps any refusal reached before the policy runs.
      Test each route, with an exact open pull request at a moved head and the override naming the old head:
        - On the native (off-branch) backend, the pass grants are read first and `validateTarget` refuses the
          override, which status reports as `blocked`, as today.
        - On the in-repo backend with the earlier result unavailable, `missingHistoricalResultObligation` returns
          `blocked`, as today.
        - On the in-repo backend with a readable earlier result whose review does not carry
          (`readCarriedErrandReview` returns none), the empty list resolves `no-op` before the override is checked,
          and the `review-required` fallback reads `settled`. A carried review would settle the claim before the
          policy, so the fixture must not carry.
    - An Errand claim with a terminal result at the current head reads `settled`.
    - An Errand claim whose latest attempt at its head is pending, or has findings not yet answered, reads `settled`
      (today a bare `review-required`). This is the dropped Errand review that D4 states as a limit.
    - A work unit's boundary settled by pre-publication reads `settled`.
    - An Errand claim whose earlier head's result still owes a host reply keeps today's refusal
      (`pendingHostedSettlement`, which `review-status-errand-correction.test.ts` already asserts after a verified fix
      moves the head).
    - An Errand claim whose current-head findings result has an approved defer or reject and an unsettled host thread
      reads `settled`; `arc review respond` still returns `ready-to-settle / settle-hosted` for it. Test the two heads
      apart.
- **`arc review pre-publication` with `[]` (criteria 6 and 7).**
    - With a pending lane review or a pending findings response, pre-publication keeps today's stop
      (`refusePendingLaneReview`, and the pending-response branch of `projectPrePublicationReview`).
    - A racing prepare's lane attempt meets whichever check reads it first.
        - Landing before composition reads lane progress, it meets the pending-review stop in the same call.
        - Landing after that read and before the readiness write, it meets the locked recheck, which refuses with
          `lane-moved` (`persistPrePublicationOutcome`). Admit it after the composition read to exercise this case.
        - Landing after the readiness write, it meets `arc publish`'s comparison of live progress with the saved
          boundary, which refuses and sends the work back to pre-publication, then a publish retry; if the pass is still
          pending, that pre-publication stops on it. This needs a prepare that a publish-ready boundary admits, such as
          an Owner-authorized additional pass.
    - A pass that today's prepare admitted under `[]` through its fallback, before the upgrade, is a review under way
      afterwards: the new CLI's pre-publication stops on it while it is pending (the walk's Errand step 25 records
      today's admission under `[]`).
    - Not tested, stated limits (D3): another clone of the same work unit does not see a pending pass, which stays in
      the admitting clone's execution record; and a pass admitted after `arc publish` released its lane lock, before a
      resumed `integrate-work-unit` opens the pull request, is not seen, since the resume starts at the push.
    - A work unit that retains a local attempt reaches `candidate-publish-ready` with no reservation. Today composition
      rejects the attempt's source in `validateConfiguredAttempts`.
    - A stored hosted reservation restores its own sources when the boundary is composed again: from a pending boundary,
      the newly composed envelope keeps the reservation's sources in order (`applyCarriedStandardReviewReservation`).
    - A stored publish-ready boundary replays without composing (`readAdvancedPrePublicationReentry`); test it as a
      separate case. It replays only with a matching Candidate, unchanged readiness and no fresh judgments, so call
      `arc review pre-publication` that way, and assert `target: null` on the replay and the resolved target on
      recomposition to show which path ran.
- **`arc review resolve` with `[]` (criterion 7).**
    - An Errand with a recorded attempt that passes the evidence check returns `no-op`; today it fails in
      `validateConfiguredAttempts`.
    - So does one whose caller keeps the Owner's forced source, as `run-errand` directs; today the force check in the
      same validation rejects it.
    - A findings result with no approved dispositions keeps today's refusal (`bindReviewPolicyEvidence`). Work-unit
      pre-publication passes `allowUnapprovedFindings` for its pending response, and the Errand route does not.
- **Direct `arc review resolve` for a work unit holding a stored hosted reservation, with `[]` (criterion 7).** It returns
  `no-op`; today a forced standard source fails the list check against the live `[]`.
- **The findings response with `[]` (criterion 7).** Use a proposal that carries a material fix; a record-only
  response projects no fix and misses the case.
    - With no stored reservation, the response projects no successor: no next pass and no ceiling decision. Today
      `delegatedAgentSelectable` is true on an empty list, and `projectFixConsequence` projects a pass or ceiling for a
      material fix even when it is false.
    - With a stored hosted-first reservation whose saved route includes `delegated-agent`, it projects as today.
- **Delivery (criterion 8).**
    - The default list refuses a private member before any local pass.
    - A hosted source ahead of `delegated-agent`, whole-target, reaches `candidate-publish-ready` with a reservation
      bound to the plan; the pass after material fixes keeps `delegated-agent` (`selectMaterialFixReviewSources`).
    - `[]` at chunked scope reaches `candidate-publish-ready` with no reservation.
- **A failed configuration read (Consequences).** With `arc-config.yml` unreadable, `readConfigSettings` warns and
  applies the catalog default `[delegated-agent]`, so resolve asks for a local pass, and neither resolve nor prepare
  reports the read's warning. Once the file reads `[]` again, a pass admitted meanwhile is a review under way: a work
  unit's pre-publication stops on it, and an Errand's resolve returns `no-op` and its status reads `settled`.
- **The change-request lookup (criterion 9).**
    - A blocked result carries `reason` and `detail`; an ambiguous one carries candidate pull requests and no reason.
    - `host-failure` can come back with no bound repository (`targetRef: null`). Prepare then takes a local target, and
      `publication-spine.e2e.test.ts` runs local prepare with no origin.
    - `host-failure` can come from a local `git merge-base` error after `gh` returned the pull request (the GitHub
      port's `isAncestor`; its unit test supplies exit 128, `fatal: bad object`).

## Task generation

### Decisions at the skeleton (the Owner, 2026-12-09, 8:00 am CT)

- **The flip comes first.** About 45 test files reach `arc review local prepare` and about 16 assert Errand status's
  `review-required` or `approval-required` without setting the list. With the off value built first, each would break
  in its phases and need an explicit `[delegated-agent]` that the flip then makes redundant; with the flip first they
  keep working. Tests that relied on an unset list owing no review break once in either order.
- **D7 is a check, not a dependency edge.** Task 5.4 checks the base branch's code for the isolation contract before
  verification and again at integration if the base moved. `Depends On` stays `[none]`, since D2 to D6 and D8 do not
  depend on the contract. `review-evaluator-isolation` was at `create-spec` when the plan was written.

- **Local prepare's refusals are a remedial `invalid-input` error** (the Owner, 9:48 am CT, replacing the 8:19 am
  choice of `unavailable / operator-repair`): review off in 2.2, and the change-request lookup's `host-failure` in 4.1,
  each with a typed `remedy` whose `argv` re-runs local prepare. The 8:19 choice rested on two claims that did not
  hold: that local prepare had no remedy-bearing refusal (every review command but pre-publication has remedial
  `invalid-input` and `corrupt-state` variants), and that the workflows already stop on its `unavailable` and surface
  the diagnostics (their stop line handles pre-publication's policy results; `code-review.md` § Local operation handles
  a command error carrying a remedy). The remedial error needs no new code and no new guidance, and pre-publication's
  `lane-moved` refusal already uses `invalid-input` for a refusal that is not bad input. Set aside: keeping
  `unavailable` with a new dispatch sentence, and a new code in the shared error set.

- **Pre-publication's delivery-member refusal gets its own code** (the Owner, 8:39 am CT): `delivery-member-local-review`,
  with its remedy in the pre-publication remedy table. That code set is pre-publication's own, so no other command's
  error set changes, and a caller can tell this stop from bad input. The alternative set aside was `invalid-input` with
  a tailored remedy, as the routing-mismatch refusal uses.

- **The findings response's no-successor case is a new consequence kind, `review-off`** (the Owner, 9:48 am CT).
  `ProvisionalPassAssessmentSchema` requires a material fix to be followed by a pass or a ceiling decision, so
  `lane-closes` cannot carry it. The refinement admits `review-off` with a material fix on the standard lane only, and
  `lane-closes` keeps rejecting one. The kind lives in the respond command's envelope; no stored record carries it.

### Default-dependent tests

A partial inventory from a lookup at `a6cb1bece0`, read at source in the task-list review. 1.1.b finds every writer of
the list by search and classifies the suite's actual failures after the flip; this list is where it starts.

- **The default itself:** `schema.test.ts` (catalog default) and `status-reader.test.ts` (defaults map, missing file).
- **Helpers that rewrite the packaged `[]` to `[delegated-agent]`:** `setDelegatedStandardReview` (`errand.e2e.test.ts`)
  throws once the literal is gone. `createAtCapPublicationRepo` (`publication-spine.e2e.test.ts`), `createReviewRepo`
  (`publication-post-ready-pass.e2e.test.ts`) and the `fixture` helper in `review-candidate-supersession.e2e.test.ts`
  use a plain `.replace` and go silently dead, so no failure points to them. The `candidate` helper in
  `pre-publication-frontline-policy-skip.test.ts` matches the key and keeps working.
- **A review test with no source setting:** the author self-review resume test in `publication-spine.e2e.test.ts`
  (`createAttestableRepo`, whose config holds only `branch.base`) expects `candidate-publish-ready` and would start owing
  a local pass.
- **Settings objects that state `"review.standard_sources": "[]"`:** in the release, status and config-format unit
  tests; explicit, so unchanged unless built from catalog defaults.
- **Likely relying on an unset list owing no review:** `publication-spine.e2e.test.ts` (configs with only
  `branch.base`, asserting `policy: null`), `review-status-base-movement.test.ts`, `review-pre-publication-store.test.ts`,
  `review-status-errand-base-movement.test.ts` and `review-fan-out-lifecycle.test.ts`. Each needs its fixture read
  before its expectation changes.
- **Text tests:** `review-gate-workflows.test.ts` (the setup workflow's "default off"), and the `buildPostInitMessage`
  tests in `init.test.ts` (unit and integration).

### Test discipline

The rule each test-bearing task in Phases 2 to 4 follows, from the task-list review's shared cause:

- **A regression case fails on today's code.** Give it the precondition that makes it fail without the change, such as
  a forced source on a reserved work unit's direct resolve, which an empty list otherwise settles already. Run work-unit
  and Errand variants separately where their paths differ.
- **A guard case names the path it exercises,** and a case that passes before its change is a finding about the case.
- **A refusal is retried after its repair** through the public command, showing that the refusal recorded nothing and
  the retry admits exactly one pass (`DEV-RULES.PROJECT` § Recovery-complete refusals).
- **A config change at an unchanged head goes through a seam.** The config is tracked: an edit leaves a dirty worktree,
  which target derivation refuses, and a commit moves the head, where attest returns `stale-target`. A same-head case
  changes the config read without moving the target and asserts the same head, target and operation ID across it.
- **A race fixes its event order** and names the call that sees an enabled list or a failed config read, since prepare's
  admission and pre-publication's readiness write take the same lane lock.
- **A refusal asserts its public envelope:** the `error.code` and `remedy` a caller reads, not an internal result.

### What main changed while the unit was parked (read 2026-12-21)

The plan was written at `a6cb1bece0`. This was read at `90c0efa2ec`, 605 commits later. Nothing here has been applied to
the spec or the task list.

- **The frontline lane is gone** (#1548). Inbound `20954b7d` lists the passages it reaches. The standard lane's skip
  refusal now reads "skip invocation cannot be applied to the standard lane" (`STANDARD_LANE_SKIP_MESSAGE`), which D2
  quotes in its old form. The non-goal "The frontline review lane stays" and the shared-file risk have lapsed. In the
  task list: 3.2's frontline case, the frontline caller in 4.1, the frontline stop in 4.2, and 5.2's note to re-read
  that change.
- **The isolation contract is on `main`** (#1534). `checkLocalAttestDisclosure` refuses an author's run with no
  acceptance possible, and records a separation failure only with the Owner's acceptance of that exact result. That is
  D7's landing condition and what 5.4 checks.
- **Names** (#1511). 6.1 points to `verify-work-unit.md`, now `verify-design-unit.md` (inbound `230bcee6`). Shipped text
  says "design unit".
- **The ADR's number is 052**, assigned while parallel branches each add one. 5.3 says the next free number.
- **The test sweep is wider.** Uses of `review.standard_sources` under `__tests__` went from 85 lines to 102, in new
  files among them `update.test.ts`, `config.test.ts` and three `store-*` review suites.
  `pre-publication-frontline-policy-skip.test.ts` is now `pre-publication-policy-replay.test.ts`.
- **The setup texts shrank.** `01_verify-and-configure.md` now offers two choices, the review sources and the merge
  lock, under "default off", and the packaged config has one list and one ceiling.
- **Unchanged at source:** the empty-list branch of `resolveReviewPolicy`, `validateConfiguredAttempts`, prepare's
  empty-list fallback, `readRespondProvisionalPassFacts`' selectability test, `readErrandRoutedObligation`'s callers,
  `applyCarriedStandardReviewReservation`, the private-member selection and the change-request lookup's refusal.
- **Overlap.** `review-orchestration-right-sizing`'s branch changes eight files this plan edits, `resolveReviewPolicy`'s
  empty-list branch among them: there an accepted stop bound to the head is honored on an empty list.
- **The project's say over routing (inbound `7394c70a`).** `resolveReviewRouting` takes a `projectPolicy`, and none of its
  three production callers passes one, so no configuration reaches routing today, to raise an obligation or lower it.
  An Errand's `arc review resolve` does not call routing: the caller supplies the projection.

## Task-list review (generate-tasks)

Class `Heavy` (cap 2). Each look is an independent Codex run on a disposable clone at `a6cb1bece0` with the spec, task
list and notes copied in, given the artifacts and none of the session's reasoning. Prompts and reports are kept by content
hash in the identity's scratch folder for this unit, under `adversarial-review/`; reviewed versions are kept locally by
hash in the identity's internal reviewed-versions folder for this unit.

### Pass 1

- Prompt `03125003…`, report `a989408d…`, reviewed task list `4a0b7807…`, notes `7ba2ced0…`, spec `0b197320…`. Codex
  (xhigh), 856 s. 1 critical, 11 major, 2 minor, all verified at source; none unsupported.
- **Shared causes.** A result shape chosen without tracing its consumers (F1, F6, part of F11); a decision bound to an
  early read rather than the state in force when it acts (F7, F11); test cases without the precondition that makes them
  fail before the change (F5, F8, F9, F10). Each was fixed at its cause: consumers named in 2.2, 3.2, 4.1 and 4.2, the
  effective state named in 2.2 and 4.2, and § Task generation, Test discipline, cited from each test-bearing task.
- **Origins.** Pass 2's content fill and Pass 3's grounding folds: F1 and F6 reverse two of the session's own claims,
  that `lane-closes` needed no new kind and that the workflows already handled local prepare's `unavailable`.
- **Approved** (the Owner, 9:48 am CT, "yes, agreed as recommended"): 14 fixes.
    - F1 (new design): the `review-off` consequence kind.
    - F6: local prepare's refusals become a remedial `invalid-input` error, replacing the 8:19 am choice.
    - F2 to F5 and F7 to F14 (local corrections): the Errand fixture's `gh` stub, the sweep's missing category and
      search, the narrow reading of D3's list checks (integrity checks stay), the discriminating preconditions, the
      locked reservation read, same-head routes, retry after repair, the race's order and recovery, the delivery
      refusal's placement after restoration and earlier stops, the co-landing check, the `settled` reasons, and the
      wrapper that keeps `readErrandRoutedObligation` the owner of the mapping (its size-gate clause cut).
    - Spec corrections in place: D3's `run-errand` sentence gains review converged at that head (F13), and D4's sixth
      limit says an operation can be run and attested at the head it was admitted for, a committed switch leaving it
      `stale-target` and cancellable (F8). Criterion 10 cites D3's reading and needs no edit.
    - Fold grounding: 2.1's force-check wording names the standard force check's two refusals; 2.2 and 4.1 name
      `localPrepareAdmissionRemedy` as the seam mapping the refusal to its remedy, `arc review local prepare -` with
      the submitted request as stdin.
    - Next: fix check round 1; pass 2, the last within the cap, is decided once the rounds converge.

## Design context from the draft

Moved from `draft-local-review-default.md` when the spec was finalized (2026-12-09). These are supplemental: what the
design stage read at source and ran for real. The spec holds every decision and boundary; where a later spec decision
differs from what is described here, the spec governs.

### Traced

What this unit read at source on 2026-12-08.

- **Sources.** `REVIEW_SOURCE_CAPABILITIES` declares `coderabbit-cli` for the frontline lane alone, `coderabbit-pr` and
  `codex-pr` for the standard lane with a pull request required, and `delegated-agent` for the standard lane,
  whole-target or chunked, with none required. A search of the local review and outcome schemas found no field naming a
  model.
- **Empty default, work-unit path.** `resolveReviewPolicy` returns `no-op` for the standard lane when the source list is
  empty or the routed obligation is exempt.
- **Empty default, Errand path.** `readErrandRoutedObligation` returns `review-required` for a head with no recorded
  review, with no empty-list check before it. `errand-merge.ts` does not read that result; the readiness `mergeErrand`'s
  lock reads (`evaluateReviewReadiness`) is the vehicle's lifecycle state, not review policy.
- **No standard-lane skip.** `validatePolicyCommandInput` refuses `invocation: { mode: "skip" }` on the standard lane
  ("frontline invocation override cannot be applied to the standard lane").
- **A changed source list.** `validateConfiguredAttempts` requires a request's attempts to be an ordered subsequence of
  its sources, so an attempt from a source the list no longer names fails that check. On the work-unit path
  `policyAttempts` keeps the latest logical pass's attempts whatever the list now says, `bindReviewPolicyEvidence`
  parses them against the current list, and `evidenceCompositionRefusal` rethrows the failure, so pre-publication throws
  with no typed refusal. On the Errand path `resolveErrandLaneAtHead` binds a settled review against its own source
  placed ahead of the current list, and selects the next source from the current list alone. The response path uses
  recorded sources only when the configured list is empty (`respond-composition.ts`), and
  `applyCarriedStandardReviewReservation` restores a reservation's saved list.
- **A cancelled review.** `cancelLocalReviewCommand` records the attempt as `terminal-failure` with `consumedPass:
  false`, and so does the `failed` branch of the attest command, which returns before any receipt is written.
  `isSafeUnavailable` admits only `rate-limited` and `transient-unavailable`, so `isBlockingReviewOutcome` holds for
  both and the driver returns `blocked / stop`.
- **Configuration.** The packaged config writes `review.standard_sources: []` and `review.frontline_sources: []`, and
  `schema.ts` registers `[]` as each key's catalog default. `readConfigSettings` reads only the catalogued keys and
  fills an absent one from that default, so an unknown key is ignored at load, and `validateConfigFile` warns "Unknown
  key … (possible typo?)". `renderFrontlineSources` and `renderStandardSources` each hard-code the three standard source
  IDs.
- **This repository's lane today.** `review.frontline_sources` is `[]` here and no frontline pass runs; sessions still
  send `lanes.frontline.invocation: { mode: "skip" }`.

### The Walk (2026-12-08)

The local-only path run for real, on throwaway projects built with this checkout's CLI at `a6cb1bece0`: `arc init`,
`review.standard_sources: [delegated-agent]`, no frontline source, and an origin with no pull request. Four evaluator
runs, each a fresh context of another model. The raw command results and the evaluator reports are kept outside the
repository.

**Work-unit half.** A verified work unit with one small change that carried two deliberate defects.

| Step                        | Command                                  | Result                                 |
| --------------------------- | ---------------------------------------- | -------------------------------------- |
| Verification attested       | `arc attest`                             | `candidate-review-pending`             |
| Author check settled        | `arc review pre-publication`             | `ready / local-prepare`, pass 1 of 2   |
| Complete pass prepared      | `arc review local prepare`               | `ready / launch-review`                |
| Evaluator, a fresh context  | outside ARC                              | 2 major and 2 minor findings           |
| Result recorded             | `arc review local attest`, then `reduce` | `findings / respond`                   |
| Dispositions approved       | `arc review respond`, twice              | `ready-to-fix / apply-fix`             |
| Fixes committed, verified   | `arc review respond` with `verifiedFix`  | `candidate-advanced / continue-review` |
| Fix check prepared          | `arc review local prepare`, incremental  | `ready / launch-review`                |
| Evaluator, a second context | outside ARC                              | both majors resolved; 3 new findings   |
| Deferrals approved          | `arc review respond`, twice              | `settled`, lane `pass-complete`        |
| Convergence attested        | `arc attest --scope focused`             | `candidate-review-pending`             |
| Ready to publish            | `arc review pre-publication`             | `candidate-publish-ready`              |

The second evaluator's new findings (1 major, 2 minor) came from the repair of a minor finding.

Nothing on the path needed a pull request, a hosted source or a frontline source: the frontline lane resolved as skipped
at every call, and `--lanes` was accepted naming the standard lane alone.

**Errand half.** A second throwaway project, the same settings with `branch.protection: full`, and an Errand on its own
branch with one small change that carried one deliberate defect.

| Step                        | Command                                 | Result                               |
| --------------------------- | --------------------------------------- | ------------------------------------ |
| Errand opened               | `arc errand open --type fix`            | its own branch and claim             |
| Complete pass prepared      | `arc review local prepare`              | `ready / launch-review`              |
| Evaluator, a fresh context  | outside ARC                             | 1 major and 1 minor finding          |
| Result recorded             | `arc review local attest`, `reduce`     | `findings / respond`                 |
| Dispositions approved       | `arc review respond`, twice             | `ready-to-fix / apply-fix`           |
| Fix committed, verified     | `arc review respond` with `verifiedFix` | `errand-advanced / continue-review`  |
| Fix check prepared          | `arc review local prepare`, incremental | `ready / launch-review`              |
| Evaluator, a second context | outside ARC                             | clean; the major resolved            |
| Result recorded             | `arc review local attest`, `reduce`     | `advisory-complete / none`           |
| Lane resolved               | `arc review resolve`                    | `pass-complete / none`               |

The lane settled before any pull request existed. `arc review status` and `arc errand merge` need a change request on a
host, which a throwaway project has none of, so the Errand's merge side is not walked.

Three things the Errand half showed:

- **Under the shipped `branch.protection: partial`, an Errand has no review.** On a third throwaway project, `arc errand
  open` occupied the primary on the base branch with no branch and no claim, `arc review local prepare` refused for want
  of an active work unit or Errand, and `run-errand`'s Ship steps for partial protection push and close with no review
  step.
- **A `terminal-failure` attempt blocks the accepted stop.** On a new head, `arc review local prepare` then `arc review
  local cancel` returned `cancelled / rerun-review`. An `arc review resolve` request naming that source's attempt as
  `terminal-failure`, which is what `cancelLocalReviewCommand` records, returned `blocked / stop`
  (`source-outcome-terminal-failure`), and the same request carrying an Owner-accepted terminus returned the same
  (`2b684c4c`). The request was composed by hand, so this shows the policy's order and not the cancel carried end to
  end.
- **The off value is not off for `arc review local prepare`.** With `review.standard_sources: []`, `arc review resolve`
  returned `no-op / none`, and `arc review local prepare` returned `ready / launch-review`. Attesting a clean result and
  reducing it succeeded; `arc review resolve` naming that attempt then failed (`unexpected-failure`, "attempts must be
  an ordered unique subsequence of configured sources"). The walk had no pull request, so it does not show what Errand
  status does with that pass once one is open.

**Seen in the walk, not this unit's.**

- On the walk's path no command returned the `standardReview` projection the approving `arc review respond` call must
  carry; the walk derived it from the recorded review with a test helper (`review-request-contracts`' `D4.4`).
- The fix check counted as pass 2 of 2 in the lane's result (`pass: 2`, `completedPasses: 2`), which
  `review-orchestration-right-sizing` lists among the lane's three counters.
- A first call without `--change-set` routed as an unknown change set and the later call refused with its remedy; a call
  after the verified fix refused until `--lanes` was supplied. Both refusals named a working continuation.
- The evaluator ran on a clone made by the caller's own tooling, not in the review root `prepare` materialized; the two
  are independent, and ARC's contract names only the root.

### Inbound dispositions at the design stage

| Entry      | Outcome | Location                                    | Reason                                      |
| ---------- | ------- | ------------------------------------------- | ------------------------------------------- |
| `2b684c4c` | hold    | `review-orchestration-right-sizing` inbound | Design, The cancel rule is not this unit's. |

---
