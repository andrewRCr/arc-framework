# Notes: local-review-default

## Contents

- [Design review](#design-review)
    - [Loop 1 — ended as re-entered (2026-12-08)](#loop-1--ended-as-re-entered-2026-12-08)
    - [Loop 2 — ended as re-entered (2026-12-08)](#loop-2--ended-as-re-entered-2026-12-08)
    - [Loop 3 — ended as re-entered (2026-12-08)](#loop-3--ended-as-re-entered-2026-12-08)
    - [Probes kept from the review](#probes-kept-from-the-review)
- [Spec review](#spec-review)
    - [Pass 1 (limit reached)](#pass-1-limit-reached)
    - [Pass 2](#pass-2)
    - [Test inventory from the spec review](#test-inventory-from-the-spec-review)
- [Task plan decisions](#task-plan-decisions)
    - [Order, landing condition and refusal shapes (the Owner, 2026-12-09, 8:00 am CT)](#order-landing-condition-and-refusal-shapes-the-owner-2026-12-09-800-am-ct)
    - [Default-dependent tests](#default-dependent-tests)
    - [Brought up to date with main (2026-12-21)](#brought-up-to-date-with-main-2026-12-21)
- [Task-list review](#task-list-review)
    - [Pass 1](#pass-1)
    - [Pass 2 (limit reached)](#pass-2-limit-reached)
- [Design context from the draft](#design-context-from-the-draft)
    - [Code traced during design](#code-traced-during-design)
    - [The design walk (2026-12-08)](#the-design-walk-2026-12-08)
    - [Inbound entries settled during design](#inbound-entries-settled-during-design)
- [Verification](#verification)
    - [The verification walk (2026-12-21)](#the-verification-walk-2026-12-21)
    - [Criteria report (2026-12-21)](#criteria-report-2026-12-21)
    - [Independent criteria pass (2026-12-21)](#independent-criteria-pass-2026-12-21)
    - [Windows and macOS (2026-12-21)](#windows-and-macos-2026-12-21)
    - [Code review (2026-12-21)](#code-review-2026-12-21)

## Design review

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

## Spec review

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
- **The findings response with `[]` (criterion 7).** Use a proposal that carries a material fix, or for an Errand any
  fix; a record-only response projects no fix and misses the case.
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

## Task plan decisions

### Order, landing condition and refusal shapes (the Owner, 2026-12-09, 8:00 am CT)

- **The flip comes first.** About 45 test files reach `arc review local prepare` and about 16 assert Errand status's
  `review-required` or `approval-required` without setting the list. With the off value built first, each would break
  in its phases and need an explicit `[delegated-agent]` that the flip then makes redundant; with the flip first they
  keep working. Tests that relied on an unset list owing no review break once in either order.
- **D7's landing condition is met.** The isolation contract has been on the base branch since 2026-12-15 (#1534,
  ADR-045), so no task checks it and `Depends On` stays `[none]`. The three cases D7 leaves open stay limits.

- **Local prepare's refusals are plain `invalid-input` errors** (the Owner, 2026-12-21, 11:06 am CT, replacing the
  2026-12-09, 9:48 am choice of a remedial error whose command re-runs prepare): review off in 2.2, and the
  change-request lookup's blocked and ambiguous results in 4.1. The message states the condition and the choices, and no
  command comes back. The two choices, repairing host access or changing the setting, need different continuations, and
  a committed setting change moves the head, where a request bound to the old one is refused.

- **Pre-publication's delivery-member refusal gets its own code** (the Owner, 8:39 am CT): `delivery-member-local-review`,
  with its remedy in the pre-publication remedy table. That code set is pre-publication's own, so no other command's
  error set changes, and a caller can tell this stop from bad input. The alternative set aside was `invalid-input` with
  a tailored remedy, as the routing-mismatch refusal uses.

- **The findings response's no-successor case is a new consequence kind, `review-off`** (the Owner, 9:48 am CT).
  `ProvisionalPassAssessmentSchema` requires a material fix to be followed by a pass or a ceiling decision, so
  `lane-closes` cannot carry it. The refinement admits `review-off` with a material fix, and `lane-closes` keeps
  rejecting one. The kind lives in the respond command's envelope; no stored record carries it.

### Default-dependent tests

A partial inventory from a lookup at `a6cb1bece0`, read at source in the task-list review; ten more files under
`__tests__` name the list at `90c0efa2ec`. 1.1.b finds every writer of the list by search and classifies the suite's
actual failures after the flip; this list is where it starts.

- **The default itself:** `schema.test.ts` (catalog default) and `status-reader.test.ts` (defaults map, missing file).
- **Helpers that rewrite the packaged `[]` to `[delegated-agent]`:** `setDelegatedStandardReview` (`errand.e2e.test.ts`)
  throws once the literal is gone. `createAtCapPublicationRepo` (`publication-spine.e2e.test.ts`), `createReviewRepo`
  (`publication-post-ready-pass.e2e.test.ts`) and the `fixture` helper in `review-candidate-supersession.e2e.test.ts`
  use a plain `.replace` and go silently dead, so no failure points to them. The `candidate` helper in
  `pre-publication-policy-replay.test.ts` matches the key and keeps working.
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

### Brought up to date with main (2026-12-21)

The plan was written at `a6cb1bece0` and brought up to `90c0efa2ec` (the Owner, 2026-12-21, 11:06 am CT). The changes
that reached it:

- the frontline lane's removal (#1548, ADR-046), which takes the lane out of D2 to D4, the scope boundary and Tasks 3.2,
  4.1, 4.2 and 5.2;
- the isolation contract (#1534, ADR-045), which meets D7 and retires Task 5.4;
- the renames (#1511), "design unit" and `verify-design-unit.md` among them;
- the setup texts, which now offer two choices, the review sources and the merge lock;
- the new ADR's number, 052, assigned while parallel branches each add one.

`review-orchestration-right-sizing`'s branch changes eight source files this plan also edits, `resolveReviewPolicy`'s
empty-list branch among them: there, an accepted stop bound to the head is honored on an empty list. Both rules owe no
pass, so Task 2.1 changes only the list checks and leaves that branch as the base has it. Both units also change
`validateConfiguredAttempts` and the change-request lookup's refusal in `resolveLocalPolicyTarget` (Task 4.1), where
that branch already carries the lookup's detail in a bare `Error`: whichever lands second re-reads the other's version.
That unit will also keep an Errand closed while a review is open at its head after the list empties; Task 3.1.a says
what follows if it lands first.

**Inbound entries at this stage:**

| Entry      | Outcome | Location                                               | Reason                                            |
| ---------- | ------- | ------------------------------------------------------ | ------------------------------------------------- |
| `20954b7d` | fold    | D2 to D4, D8, Scope boundary; Tasks 3.2, 4.1, 4.2, 5.2 | The lane's removal landed first.                  |
| `230bcee6` | fold    | Task 6.1, and "design unit" through both documents     | The renames landed.                               |
| `7394c70a` | hold    | `review-request-contracts` inbound                     | No configuration reaches routing today; D2 holds. |

## Task-list review

Class `Heavy` (cap 2). Each look is an independent Codex run on a disposable clone at `a6cb1bece0` with the spec, task
list and notes copied in, given the artifacts and none of the session's reasoning. Prompts and reports are kept by content
hash in the identity's scratch folder for this unit, under `adversarial-review/`; reviewed versions are kept locally by
hash in the identity's internal reviewed-versions folder for this unit.

### Pass 1

- Prompt `03125003…`, report `a989408d…`; reviewed task list `4a0b7807…`, notes `7ba2ced0…`, spec `0b197320…`. Codex
  (xhigh), 856 s. 1 critical, 11 major, 2 minor.
- **Approved** (the Owner, 2026-12-09, 9:48 am CT): 14 fixes.
    - F1 (new design): the `review-off` consequence kind, 3.2.
    - F6: the shape of local prepare's refusals, 2.2 and 4.1.
    - F2 to F5 and F7 to F14 (local corrections): 1.1.a's `gh` stub, 1.1.b's search and categories, 2.1's list checks
      and cases, 2.2's reservation read, 3.1.a's wrapper, 3.1.c's reasons, 3.3's routes, 4.2's placement, the landing
      check, D3's `run-errand` sentence and D4's sixth limit.

**Fix check, round 1.** Prompt `56585f9b…`, report `c256384d…`; reviewed task list `dca47ceb…`, notes `9f9961f6…`, spec
`d5fafabe…`. Codex (xhigh), 854 s. 1 critical, 7 major, 3 minor as reported.

- **Runner:** `separation-failure`, accepted by the Owner (2026-12-21, 11:06 am CT) with this note: the notes, as the
  reviewer read them, held the author's reading of pass 1's findings and fixes.
- **Approved** (the same time): 8 fixes, 3 rejects.
    - FIX F1 (new design) and F2: local prepare's refusals carry no command, and the review step runs again: D3, D4,
      criteria 5 and 9; 2.2 and 4.1.
    - FIX F4: the replay after an upgrade: D4's sixth limit; 3.3.
    - FIX F5: the racing-prepare cases leave 3.3 and the test inventory.
    - FIX F7 and F8: § Test discipline and its pointers are removed.
    - FIX F9: 1.1.b's category for a list set on purpose.
    - FIX F11: the D7 record, and Task 5.4 with its exit criterion.
    - REJECT F3 and F6 (won't fix), F10 (left to the build).
- **Approved beside it:** bringing the plan up to date with main, as § Brought up to date with main lists.
- **Grounding corrections:** 2.2 and 4.1 name the error's `code`, since `LocalPrepareCommandError` reports
  `corrupt-state` and a bare `Error` `unexpected-failure`; D3, 2.2 and 3.3 say that a committed list change on a
  verified design unit first meets pre-publication's Candidate refusal; 2.1's goal names the check that stays; D4 quotes
  the current "No single work item" refusal.

**Fix check, round 2.** Prompt `044be6b6…`, report `c5b41a96…`; reviewed task list `ca9daedf…`, spec `0517f0ed…`, notes
`1c8518cf…`. Codex (xhigh), 677 s. 3 major, 1 minor as reported.

- **Runner:** `separation-failure`, accepted by the Owner (2026-12-21, 11:29 am CT) with this note: both versions of the
  notes the reviewer was given held the author's conclusions from earlier reviews.
- **Approved** (the same time): 3 fixes, 1 reject, and no third round.
    - FIX F1: criteria 5 and 9 say what a refusal reports and records, and no longer what follows a repair; 4.1's repair
      case is a host error with no pull request open, and the refusal carries the lookup's own remedy text (D4).
    - FIX F2: 4.2's `[]` case starts from the refusal, and the refusal says to prepare the members again (D4).
    - FIX F3: the review-under-way cases that Task 3.3 states leave the test inventory.
    - REJECT F4 (won't fix): D4's origin sentence also covers a saved readiness replay, which does not read the origin.
- **Approved beside it:** D3 names the commands behind "the review step".

### Pass 2 (limit reached)

- Approved by the Owner, 2026-12-21, 11:32 am CT. Prompt `1336c816…`, report `842d1142…`; reviewed task list
  `455b56b0…`, spec `a2857154…`, notes `4602830a…`, given to the reviewer as a copy without the review records. Codex
  (xhigh), 932 s. 8 major, 3 minor as reported.
- **Runner:** `independent`.
- **Approved** (the Owner, 2026-12-21, 12:42 pm CT): 6 fixes, 5 rejects, one fix check, and no third pass.
    - FIX F1: 2.1's note and D3's sentence on the empty-list branch.
    - FIX F4 and F5: 4.2's pending-response case becomes the author-review case, and its reservation case starts from a
      pending boundary.
    - FIX F7: 3.2's Goal covers every fix that projects a pass or a ceiling decision, with an Errand's minor-only case.
    - FIX F8: 3.3 follows a pending findings response through to its release.
    - FIX F11: 3.1.b, 4.1 and 4.2 name the code.
    - REJECT F2, F3 and F9 (left to the build): `spine-refusal.test.ts`'s count of refusal codes, 10, which 4.2 raises;
      the `gh` stub of 1.1.a, a shell script on a colon-separated path, so no Windows evidence from it; and a lookup
      that matches two pull requests, which carries no remedy text.
    - REJECT F6 and F10 (won't fix): a case isolating the source-eligibility check that 2.1 keeps; and 2.2's count of
      the replay reads, a third of which runs under the admission lock.

**Fix check, round 1 since pass 2.** Prompt `09014c0b…`, report `923c4758…`; reviewed task list `c1ee018d…`, spec
`c25175c6…`, notes `ed8c7bc2…`, given as a copy without the review records. Codex (xhigh), 608 s. 1 major as reported.

- **Runner:** `independent`.
- **Approved** (the Owner, 2026-12-21, 12:55 pm CT): 1 fix, and the review ends here, at its limit of 2 passes.
    - FIX F1: 3.2's Errand case names focused verification.
- **Approved beside it:** 3.1.a's note on the other landing order, and the shared code named in § Brought up to date
  with main.

## Design context from the draft

Moved from `draft-local-review-default.md` when the spec was finalized (2026-12-09). These are supplemental: what the
design stage read at source and ran for real. The spec holds every decision and boundary; where a later spec decision
differs from what is described here, the spec governs.

### Code traced during design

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

### The design walk (2026-12-08)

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

### Inbound entries settled during design

| Entry      | Outcome | Location                                    | Reason                                      |
| ---------- | ------- | ------------------------------------------- | ------------------------------------------- |
| `2b684c4c` | hold    | `review-orchestration-right-sizing` inbound | Design, The cancel rule is not this unit's. |

## Verification

### The verification walk (2026-12-21)

The recorded walk the third success criterion asks for. The CLI was packed from the build at `2afd699cfc` and installed
from the tarball. The project was made by `arc init --yes --name example` with an origin naming `arc-framework/example`,
and its config was left as installed: `branch.protection: partial`, `review.standard_sources: [delegated-agent]`. Only
public commands were used, and a host stand-in answered every pull-request lookup with an empty list.

| Step                | Command                                         | Result                                          |
| ------------------- | ----------------------------------------------- | ----------------------------------------------- |
| Plan and build      | `arc start`, `activate`, `save`, `task close`   | a design unit with its one change verified      |
| Pull request lookup | `arc review change-request resolve`             | `none`                                          |
| Attest              | `arc attest example`                            | `attested`                                      |
| Pre-publication     | `arc review pre-publication`, self-review set   | `ready / local-prepare` on `delegated-agent`    |
| Prepare pass 1      | `arc review local prepare -`                    | `ready / launch-review`                         |
| Evaluator 1         | headless Codex, run `9e2357f1`                  | 3 major findings, all reproduced from source    |
| Attest and reduce   | `arc review local attest -`, `arc review reduce`| `attested-current`, then `findings / respond`   |
| Pre-publication     | `arc review pre-publication`                    | `candidate-fix-pending`                         |
| Propose, approve    | `arc review respond -`                          | `awaiting-approval`, then `ready-to-fix`        |
| Fix and respond     | a commit, then `arc review respond -`           | `candidate-advanced / continue-review`          |
| Pull request lookup | `arc review change-request resolve`             | `none`                                          |
| Pre-publication     | `arc review pre-publication` with `--lanes`     | `ready / local-prepare`, pass 2 of 2            |
| Prepare fix check   | `arc review local prepare -`                    | `coverage-required`; incremental chosen, `ready`|
| Evaluator 2         | headless Codex, run `d976751d`                  | the 3 fixes checked; 1 new finding              |
| Respond             | `arc review respond -`, finding declined        | `settled`, head unchanged                       |
| Pre-publication     | `arc review pre-publication`                    | `candidate-convergence-verification-pending`    |
| Focused attest      | `arc attest example --scope focused`            | `attested`                                      |
| Pre-publication     | `arc review pre-publication`                    | `candidate-publish-ready`, no reservation       |
| Pull request lookup | `arc review change-request resolve`             | `none`                                          |

- **Evaluators.** Each was its own headless Codex run started in the review root ARC prepared, given only the prepared
  instructions, the commit range and a report shape. Both disclosed that they had not worked on the change, had read no
  other review and had worked only in the review root; each loaded an instruction file or two. Neither is the author.
- **No pull request at any step.** The three lookups returned `none`, every host call in the walk was a pull-request
  list that came back empty, and the work branch was never pushed.
- **Approvals are fixture data.** The project's own identity, `walker`, stands as approver of both disposition sets. No
  person approved anything on the throwaway project.
- **The declined finding.** Evaluator 2 found that totals within a few cents of JavaScript's safe-integer limit can lose
  a cent. It reproduces, and was declined as contrived.
- **An earlier try was discarded.** Its approval was refused because the request carried routing reasons from before the
  frontline lane's removal, and the script went on to commit the fix unapproved. The walk above is a fresh project.
- **Refused once, then followed.** After the fix, pre-publication refused without a `--lanes` judgment and printed the
  command to run; that command worked.

### Criteria report (2026-12-21)

- **Slice:** Success Criteria, flat, 13 entries; each digest is the first 12 characters of the criterion text's SHA-256.
- **Span:** `37012f09ce..0506742325`, 62 files and 3,008 lines, below the review-scope threshold; the complete tree at
  `0506742325`. No boundary-order deviation.

| #  | Digest         | State | Evidence                                                                                                                                                                                                    |
| -- | -------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1  | `b261372a9eaf` | `[x]` | `arc config status` with the key deleted, on an installed package; `config.test.ts`, `schema.test.ts`                                                                                                       |
| 2  | `dec0f1ac48a4` | `[x]` | the walk's pre-publication step; `publication-spine.e2e.test.ts`, both stores                                                                                                                               |
| 3  | `12b5a1a5f461` | `[x]` | § The verification walk; `publication-spine.e2e.test.ts` in CI                                                                                                                                              |
| 4  | `5c1efeb86fe5` | `[x]` | `errand-standard-review-default.e2e.test.ts` in CI                                                                                                                                                          |
| 5  | `45f5f62dfcfc` | `[x]` | `review-local-prepare-empty-sources.test.ts`, `review-status-errand-correction.test.ts`                                                                                                                     |
| 6  | `3438aa0baf49` | `[x]` | `review-status-errand-review-off.test.ts`, `review-status-unreserved-review-off.test.ts`, `pre-publication-empty-sources.test.ts`, `review-under-way-empty-sources.test.ts`, and the case `3bf730421f` adds |
| 7  | `583ed11b9557` | `[x]` | `review-resolve-empty-sources.test.ts`, `respond-review-off.test.ts`, `pre-publication-empty-sources.test.ts`                                                                                               |
| 8  | `e5ff09a6b4da` | `[x]` | `prepublication-delivery-review-policy.test.ts`                                                                                                                                                             |
| 9  | `5b9614e71065` | `[x]` | `review-local-prepare-change-request.test.ts`                                                                                                                                                               |
| 10 | `bcb17d302fc4` | `[x]` | the closing note read in `arc init` output; the comments, setup passages and workflows read in both copies; `review-gate-workflows.test.ts`                                                                 |
| 11 | `ac535b4d5b22` | `[x]` | ADR-052 read against D8                                                                                                                                                                                     |
| 12 | `5593b9f1ac7e` | `[x]` | Task 6.1, _Quality gates_                                                                                                                                                                                   |
| 13 | `6e3400fca90d` | `[x]` | every criterion above                                                                                                                                                                                       |

### Independent criteria pass (2026-12-21)

One pass of the two the unit's `Class` allows (the Owner, 6:57 pm CT), over the thirteen criteria at `a4ecd974ee`:
headless Codex `gpt-6.3-astra` on a disposable clone, given the spec, the criteria without marks, the change and the
walk's record. It was given neither the author walk nor these notes, and it named no author-side file. Its report says
the other in-scope criteria held, with 12 and 13 waiting on the gate and CI.

| Finding                                                                 | Grade | Action | Account                          |
| ----------------------------------------------------------------------- | ----- | ------ | -------------------------------- |
| With review off, an earlier head's override still blocks Errand status  | major | fix    | `3bf730421f`, with its test      |
| `review.standard_sources: ""` reads as off to prepare and not to status | minor | reject | an invalid value; `arc config`   |
|                                                                         |       |        | `validate` reports it as such    |

- **Approved** (the Owner, 7:26 pm CT, "yes"): both actions, and stopping after this pass.
- **The gap.** Criterion 6 in the spec says that where the policy runs first, a mismatched override settles. The task
  list's shorter criterion leaves that case out, so the build did not cover it and the author walk marked it met. The
  test fails without the fix. The design is unchanged, so no amendment is recorded.
- **The second finding** repeats one declined in the spec review's first pass.

### Windows and macOS (2026-12-21)

Hosted run `50933529788` ran Phases 1 to 5's files at `2afd699cfc`: 218 failing cases on Windows and 2 on macOS.

- **This unit's: one.** "keeps pre-publication closed through approval of a findings response until the response is
  performed" passed its 30-second limit on hosted Windows. On a slower Windows machine "readies the reverified
  Candidate without a reservation after cancelling the pending pass" did too. Both have 60 seconds since `0506742325`.
  Hosted run `50954532248` passed both on Windows and macOS at that head, the first in 45 seconds on Windows.
- **The rest fail on `main` too,** each in at least two of its nightly runs `50469876954`, `50606616566` and
  `50769072205`. The verdict script left them unattributed because error texts differ by random names, by this unit's
  clearer lookup refusal, or by a timeout on `main` where the case here reached its assertion.
- The two macOS cases, in `candidate-lineage-settlement.e2e.test.ts`, passed in about 12 seconds each on a native Mac.

### Code review (2026-12-21)

The first complete pass of the two allowed ran at `2b5510c995`, before publication: headless Codex `gpt-6.3-astra` in a prepared
review root. The saved plan put hosted Codex first; the review ran locally instead (the Owner, 9:10 pm CT), and the
completed pass discharged the hosted slot.

| Finding                                                                  | Grade | Action | Account                            |
| ------------------------------------------------------------------------ | ----- | ------ | ---------------------------------- |
| Removing the source setting mid-review blocks answering hosted findings  | major | defer  | `review-source-authority`,         |
|                                                                          |       |        | inbound entry `a5a53f8e`           |
| `review.standard_sources: ""` reads as off to some commands, not to      | minor | reject | invalid, and reported as such;     |
| Errand status (the reviewer graded it major)                             |       |        | declined twice before              |

- **Approved** (the Owner, 9:26 pm CT, "yes, agreed"): both actions, as disposition set
  `sha256:d4274587b60ddcb777e777a291b43410bb789f15fb7c230f7be04632d5dbbfaa`. No fix, so the head did not move.
- **The deferred finding reproduces.** With the source line dropped from "settles a verified member fix and scopes the
  required local correction", the test fails here. It fails the same way at the merge base when the list is changed to
  `[delegated-agent]`, so a changed list already did this; the new default adds a missing line as a second way in.
- **Separation.** The brief named `AGENTS.md`, `DEV-RULES.PROJECT.md` and `DEV-RULES.ARC.md`, which the disclosure check
  reads as the author steering the reviewer. The result was accepted as it stood (the Owner, 9:24 pm CT).

#### Second pass (2026-12-22)

- **Why it ran.** The first pass discharged the hosted slot only at the head it read. Removing the spec's review copy
  moved the head to `03fcd8f003`, and the checkpoint asked for `codex-pr` again (`2b342927`). The Owner first turned a
  second pass down and asked for the fix as soon as possible (7:22 am CT), then approved the pass so this work did not
  wait on it (7:29 am CT, "yes, agreed"). Recording the first pass as an accepted stop was tried with writes turned off,
  and ARC refused it: a settled boundary cannot replace its saved judgment.
- **What it read.** `add95a9f3e`, after `main` was merged in at `03ae737e69`. This work's added and removed lines matched
  the first pass's target exactly, apart from the spec's review copy. A fresh headless Codex `gpt-6.3-astra` ran it, with
  no separation failure.
- **Result.** One finding, graded major by the reviewer and minor once verified: with review off, Errand status blocks
  when a source is named. The code before this work does the same. Deferred to the Errand capture `2df40b5e` (the Owner,
  7:50 am CT, "yes"), as disposition set `sha256:605ba3795974b2f63b8713a846f23cbbddec642d3eb5204f89ac43e8446be2cf`. No
  fix and no third pass.

---
