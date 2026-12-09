# Task List: local-review-default

- **Design:** `spec-local-review-default.md`

---

## **Phase 1:** The shipped default

_Purpose:_ Flip the catalog default and the packaged config to `[delegated-agent]`, bring every test that relied on
the old empty default onto an explicit setting or the local path, and exercise the default end to end. It comes first
because tests that reach local prepare or Errand status on an unset list keep working across the flip.

_Mode:_ `slice` — closes on local review running by default on an `arc init` project, with no source configured.

_Exit criterion:_ On an `arc init` project with an origin and nothing else configured, `arc review pre-publication`
returns `ready / local-prepare` for a verified work unit, `arc review resolve` returns `ready / local-prepare` for a
changed `full`-protection Errand and `arc review local prepare` admits its pass, and `publication-spine.e2e.test.ts`
passes with its source-list rewrite removed.

### `[ ]` **1.1 The shipped default is `[delegated-agent]` — D1, D6**

- _Goal:_ A config without `review.standard_sources` and a new install both get local review, an explicit `[]` still
  reads as `[]`, and every existing test keeps asserting what it was written to assert.

- _Rationale:_ The flip and the test sweep land as one commit: the flip changes what many existing tests observe, so
  it cannot pass its commit gate alone.

- **Additional Context:** `notes-local-review-default.md` § Task generation, Default-dependent tests

    - `[ ]` **1.1.a Flip the catalog default and the packaged config**
        - Build `test-first` (one behavior at a time):
            - with the key absent, `arc config status` reports `review.standard_sources` as `[delegated-agent]`
            - the packaged `arc-config.yml` writes `review.standard_sources: [delegated-agent]`
            - an explicit `review.standard_sources: []` still reads as `[]`
            - on an `arc init` project with an origin and nothing else configured, a verified, attested work unit
              whose author check has settled gets `ready / local-prepare` for the standard lane from
              `arc review pre-publication`
            - on such a project with `branch.protection: full`, `arc review resolve` for a changed Errand returns
              `ready / local-prepare`, and `arc review local prepare` then admits a complete pass
        - `registryIdListField("review.standard_sources", …)` in `schema.ts` takes `[delegated-agent]` as its default;
          `schema.test.ts` and `status-reader.test.ts` assert it.
        - The work-unit and Errand cases need an origin that names a repository and a `gh` that answers both of the
          change-request lookup's queries (`listByHead`, `searchByHeadSha`): use `publication-spine.e2e.test.ts`'s
          `attachOriginWithoutPr`, whose stub answers `[]` to every query, for both. The Errand suite's own stub
          answers only its merge queries.
        - This repository's `.arc/system/arc-config.yml` keeps `[codex-pr,delegated-agent]`; its comments change in
          5.2.

    - `[ ]` **1.1.b Bring default-dependent tests and fixtures onto the new default**
        - Find every writer of `review.standard_sources` in tests and fixtures by search, whether or not it fails
          after the flip, and run every tier after the flip. Classify each writer and each failure by what the test
          was written to assert, never by what makes it pass:
            - it asserted the old default itself: expect `[delegated-agent]`;
            - its subject is not standard review, including a test that isolates another review behavior such as the
              author self-review, and it relied on owing no standard review: set `review.standard_sources: []` in its
              fixture;
            - its subject is standard review, and its helper rewrote the packaged `[]` to `[delegated-agent]`: remove
              the rewrite, which the flip leaves dead or failing, and let the default supply it;
            - its helper replaces the literal `review.standard_sources: []` with another list: match the key, not the
              old value;
            - its subject is a private delivery member, which now meets local review before publication: set `[]`, or a
              hosted source ahead of `delegated-agent` with whole-target review.
        - A failure that fits none of these is a finding for the approval gate, not a fixture edit.

    - `[ ]` **1.1.c The end-to-end helpers run on the shipped default**
        - `publication-spine.e2e.test.ts`'s `createAtCapPublicationRepo` and `errand.e2e.test.ts`'s
          `setDelegatedStandardReview` call drop their rewrite of the installed list; both suites pass.

### `[ ]` **1.2 The shipped default, exercised end to end** — validate exit criterion at segment scope

- _Goal:_ The phase's exit criterion is shown by the scenarios it names, run at the segment's close.

    - Run the exit criterion's scenarios and `arc check segment`, and record each result.

## **Phase 2:** Off at the policy and at local prepare

_Purpose:_ Make `review.standard_sources: []` mean no standard review is owed or admitted where the list is read
first: the policy driver, `arc review resolve`, pre-publication's composition and `arc review local prepare`.

_Mode:_ `layer` through Phase 3 — closes on the off value settled across every review command that reads the list.

### `[ ]` **2.1 An empty list resolves the standard lane before the list checks — D3**

- _Goal:_ With `[]`, the standard lane resolves `no-op` whatever retained attempts or forced source the request
  carries, so `arc review resolve` and pre-publication's composition settle the lane instead of failing the list
  check, while a malformed attempt sequence is still refused.

- _Approach:_ Only the checks against the list give way to an empty list: in `ReviewPolicyRequestSchema`'s refinement,
  `validateConfiguredAttempts`'s order-and-membership check and the standard force check's two refusals, of a forced
  source the list does not name and of one preceding recorded progress; and the evidence binder's corrected-request
  suggestion (`correctedTerminalRequest`) must not fail an empty list either.
  `validateConfiguredAttempts`'s other two checks, no attempt after a non-fall-through outcome and the source's
  eligibility for its lane, scope and target, still run, as do the policy's other refinements and the evidence check
  in `bindReviewPolicyEvidence`.

- **Additional Context:** `notes-local-review-default.md` § Test inventory from the spec review, and § Task generation,
  Test discipline

    - Build `test-first` (one behavior at a time):
        - an Errand's `arc review resolve` with a recorded attempt that passes the evidence check returns `no-op`
        - an Errand's `arc review resolve` whose caller keeps the Owner's forced source returns `no-op`
        - a request with an attempt after a non-fall-through outcome is still refused with review off
        - a findings result with no approved dispositions keeps today's refusal on the Errand route
        - a work unit's direct `arc review resolve` carrying a forced standard source while it holds a stored hosted
          reservation returns `no-op`
        - a work unit that retains a local attempt reaches `candidate-publish-ready` from `arc review
          pre-publication`, with no reservation
        - a work unit holding a stored hosted reservation, recomposed from a pending boundary, gets an envelope whose
          reservation keeps its sources in order
        - a stored publish-ready boundary replays without composing: `target: null` on the replay, and the resolved
          target when the same work unit recomposes

### `[ ]` **2.2 Local prepare refuses a fresh admission with review off — D3**

- _Goal:_ With `[]`, `arc review local prepare` admits no new pass for a work unit or an Errand and hands back a retry
  that works once the setting turns local review on, while an admitted operation still replays and a work unit's
  stored reservation keeps today's prepare.

- _Approach:_ The refusal is a remedial `invalid-input` error: a typed admission error that `localPrepareAdmissionRemedy`
  maps to a `remedy` whose text says standard review is off and that adding `delegated-agent` to
  `review.standard_sources` turns local review on, and whose `argv` is `arc review local prepare -` with the submitted
  request as its stdin; `code-review.md` § Local operation already dispatches a command error that carries a remedy.
  It falls at fresh admission, after both pending-replay reads. The empty-list fallback to `delegated-agent` in
  `createLocalPolicyRequest` and `validateLocalPolicyAdmission` applies only to a subject the locked admission check
  finds holding a stored reservation (`currentProjection`), passed down to the policy admission, which cannot see it
  today; the earlier unlocked read (`admittedProjection`) can miss a reservation made in between.

- _Note:_ The remedy is shipped text: it names no work unit, planned change or "until".

- **Additional Context:** `notes-local-review-default.md` § Test inventory from the spec review, and § Task generation,
  Test discipline

    - Build `test-first` (one behavior at a time):
        - a fresh work unit gets the remedial `invalid-input` error, records no pass, and its remedy names
          `review.standard_sources`
        - a fresh full-protection Errand is refused the same way
        - an unreserved work unit with a recorded pass after material fixes is refused, with no new attempt recorded
        - an Errand with a recorded pass after material fixes is refused the same way, through the command:
          `review-status-errand-correction.test.ts`'s "keeps local prepare's empty-source fallback after material
          fixes" changes to expect the refusal
        - after a refusal, adding `delegated-agent` and running the remedy's `argv` admits exactly one pass
        - an admitted operation whose lane attempt is recorded replays as today
        - an operation record with no lane attempt, as an interrupted write leaves, meets the refusal
        - a singleton work unit holding a stored hosted reservation prepares as today, including one whose matching
          reservation appears between the unlocked read and the locked admission check

## **Phase 3:** Off for Errand status, the findings response and a review under way

_Purpose:_ Finish the off value on the consumers that read a lane's progress rather than admit to it, and show that a
review under way keeps every stop that observes it.

_Exit criterion:_ With `review.standard_sources: []`, the spec's success criteria 5 to 7 hold through the public
commands, and a pass prepared under a non-empty list, then cancelled after the list empties, holds neither a work unit's
pre-publication nor an Errand's resolve.

### `[ ]` **3.1 Errand status settles with review off, and `run-errand` reads it so — D3**

- _Goal:_ With `[]` and an exact pull request open at the head, review status reports a `full`-protection Errand claim
  `settled`, with a detail saying standard review is off, wherever it would report `review-required` or
  `approval-required`; every refusal reached before the policy runs stays as it is.

- **Additional Context:** `notes-local-review-default.md` § Test inventory from the spec review, and § Task generation,
  Test discipline

    - `[ ]` **3.1.a Errand status maps its review obligations to `settled` when the list is empty**
        - `readErrandRoutedObligation` owns the mapping, so its direct callers and review status agree: it becomes a
          thin wrapper that reads the configured list and maps the result of today's body, which moves unchanged into
          an inner function. `blocked` results, and `null` for a branch no Errand claims, pass through unchanged.
        - Build `test-first` (one behavior at a time):
            - a claim with no recorded progress reads `settled`, its detail saying standard review is off
            - a claim with recorded passes and none completed at a moved head reads `settled`
            - a claim at its pass ceiling with no override reads `settled`
            - a claim with a terminal result at its head reads `settled`
            - a claim whose latest attempt at its head is pending, or has findings not yet answered, reads `settled`
            - a claim whose current-head findings result has an approved defer or reject and an unsettled host thread
              reads `settled`, while `arc review respond` still returns `ready-to-settle / settle-hosted` for it
            - a claim whose earlier head's result still owes a host reply keeps today's refusal
            - a claim at its ceiling with a mismatched override naming the old head: `blocked` on the native backend
              and on the in-repo backend with the earlier result unavailable, as today, and `settled` on the in-repo
              backend with a readable earlier result whose review does not carry
            - without an exact open pull request, review status reports `blocked` before reading any obligation

    - `[ ]` **3.1.b A work unit's status reads `settled` once pre-publication settled it with review off**
        - A work unit with no stored reservation, including one that retains a local attempt, reads `settled` once its
          pull request is open; covered by a test, with no change to the status code expected.

    - `[ ]` **3.1.c `run-errand` follows a `settled` result after a base reconcile and gives its reason**
        - In the package source, then the same edit in the `.arc/` copy: after an approved base reconcile, a `settled`
          routed obligation completes the standard lane at that head, for the reason its detail gives: review carried
          from an earlier reviewed head, review converged at that head, or standard review off. Shipped text.

### `[ ]` **3.2 The findings response projects no successor with review off — D3**

- _Goal:_ With `[]` and no stored reservation, a findings response proposing a material fix projects neither a next
  pass nor a ceiling decision, and `arc review respond` returns it; with a stored hosted-first reservation it
  projects as today.

- _Approach:_ A new fix-consequence kind, `review-off`: the fixed head needs no pass because standard review is off.
  The provisional pass facts (`readRespondProvisionalPassFacts`) report when no source can take a next pass, an empty
  configured list with no stored reservation, and `projectFixConsequence` returns `review-off` for it ahead of its
  next-pass and ceiling branches. Its consumers change with it: `ProvisionalPassAssessmentSchema`'s refinement admits
  `review-off` with a material fix on the standard lane while `lane-closes` still rejects one, and
  `fixConsequenceText` and `nextActivityText` describe it.

- _Note:_ The response itself still resolves against the recorded attempts' sources on an empty list
  (`resolveRespondPolicy`'s `retainedSources`), so a response to a review under way can be approved and performed;
  this task changes the projection only. The kind lives in the command envelope alone; no stored record carries it.

- **Additional Context:** `notes-local-review-default.md` § Task generation, Test discipline

    - Build `test-first` (one behavior at a time):
        - with no stored reservation, `arc review respond` for a result admitted before the list emptied, its proposal
          carrying a material fix, returns the projection `review-off`: no next pass and no ceiling decision
        - the envelope schema admits `review-off` with a material fix on the standard lane, and still rejects
          `lane-closes` with one and `review-off` on the frontline lane
        - with a stored hosted-first reservation whose saved route includes `delegated-agent`, the same response
          projects as today

### `[ ]` **3.3 A review under way keeps the stops that observe it — D3**

- _Goal:_ Emptying the list removes no stop the code computes for a review under way, apart from the list checks:
  where a stop observes the review it fails closed with its recovery, and cancelling the pending pass frees the
  subject.

- _Context:_ These are guard tests of behavior the change keeps; each should pass once Phase 2 lands. A case that fails
  is a finding about the change, not a test to adjust.

- **Additional Context:** `notes-local-review-default.md` § Test inventory from the spec review, and § Task generation,
  Test discipline

    - The off value's main recovery, end to end: a pass prepared under `[delegated-agent]`, the list then set to `[]`,
      and the pass cancelled with `arc review local cancel`; the work unit's `arc review pre-publication` then reaches
      `candidate-publish-ready` with no reservation, and an Errand's `arc review resolve` returns `no-op`.
    - With a pending lane review or a pending findings response, pre-publication keeps today's stop.
    - A racing prepare's lane attempt meets whichever check reads it first. Each route fixes its event order and names
      the call that sees an enabled list or a failed config read, since prepare's admission and the readiness write
      take the same lane lock:
        - landing before composition reads lane progress, it meets the pending-review stop in the same call;
        - landing after that read and before the readiness write, it meets the locked recheck, whose public refusal is
          `invalid-input` with a remedy that re-enters pre-publication;
        - landing after the readiness write, through an Owner-authorized additional pass that a publish-ready boundary
          admits, it meets `arc publish`'s comparison with the saved boundary;
        - each route asserts the public refusal and its remedy, then re-enters pre-publication and shows it stops on the
          still-pending pass.
    - The two routes that leave a pass under way at its own head once the list reads `[]`, each changing the config
      read without moving the target and asserting the same head, target and operation ID across the change:
        - a pass admitted on a failed config read, while the file says `[]`;
        - a pass admitted under today's `[]` fallback before the upgrade.
    - Each such pass stops a work unit's pre-publication while pending, and can still be run and attested, or
      cancelled; an Errand's lane no longer waits on it, its resolve returning `no-op` and its status reading
      `settled`.
    - The ordinary route, the list emptied by a commit on the subject's branch, moves the head: attest of the earlier
      pass returns `stale-target`, and `arc review local cancel` still ends it.
    - With `arc-config.yml` unreadable, the catalog default applies: resolve asks for a local pass, and neither resolve
      nor prepare reports the read's warning.
    - Not tested, stated limits: a pending pass in another clone of the same work unit, and a pass admitted after
      `arc publish` released its lane lock and before a resumed `integrate-work-unit` opens the pull request.

## **Phase 4:** The refusals the local default reaches

_Purpose:_ Give the two refusals the default makes reachable before publication a typed result and a remedy: the
change-request lookup at local prepare, and a private delivery member at pre-publication.

_Mode:_ `layer` — closes on both refusals reporting what they observed and naming a setting that works.

_Exit criterion:_ The spec's success criteria 8 and 9 hold through `arc review pre-publication` and
`arc review local prepare`.

### `[ ]` **4.1 The change-request lookup refusal reports its result and a host-failure remedy — D4**

- _Goal:_ When the lookup has bound a repository and comes back blocked or ambiguous, local prepare's refusal says what
  the lookup returned, and a `host-failure` refusal also lists what to check, without claiming which one failed, and
  hands back a retry.

- _Approach:_ A `host-failure` refusal is a remedial `invalid-input` error through the same `localPrepareAdmissionRemedy`
  mapping as 2.2, its `remedy` text listing what to check and its `argv` re-running local prepare with the submitted
  request; any other blocked or ambiguous result is a plain error whose message carries what the lookup returned.
  Prepare returns them so wherever it meets the lookup, its pass-judgment step ahead of replay included.
  `resolveLocalPolicyTarget`'s other callers, the native frontline pass judgments and the lane read, get the richer
  message and keep their own handling.

- _Note:_ The remedy is shipped text: an authenticated `gh`, a reachable origin, and the commits the detail names in
  the local repository; or turning standard review off with `review.standard_sources: []`, which does not end a
  review under way where a stop observes it, nor a stored hosted reservation.

- **Additional Context:** `notes-local-review-default.md` § Task generation, Test discipline

    - Build `test-first` (one behavior at a time):
        - a `host-failure` from the host reports the lookup's detail and carries the remedy
        - a `host-failure` from a local `git merge-base` error, after `gh` returned the pull request, reports and
          carries the same
        - after a `host-failure` refusal, repairing the failing condition and running the remedy's `argv` admits
          exactly one pass, the refusal having recorded none
        - any other blocked result reports its reason and detail, without the remedy
        - an ambiguous result reports its candidate pull requests, without the remedy
        - a lookup that binds no repository, `host-failure` included, leaves prepare on a local target as today

### `[ ]` **4.2 Pre-publication refuses a private delivery member bound for local review — D4**

- _Goal:_ A work unit whose selected target is a private delivery member stops at `arc review pre-publication` before
  any local pass is prepared, with a remedy naming the two settings that work, instead of reviewing the root Candidate
  while the member stays pending, and without pre-empting a carried reservation or an earlier stop.

- _Approach:_ A new pre-publication refusal code, `delivery-member-local-review`, with its entry in the pre-publication
  remedy table. It binds to the standard lane's effective `ready / local-prepare` for a private member: after a
  carried reservation is restored and after the author review, frontline and pending-response stops that take
  precedence, not at composition's first read of the live list. The code passes through the composition refusal's
  type and the handler's emitter, which today let only some codes reach the public envelope.

- _Note:_ The remedy is shipped text naming `review.standard_sources` and two settings: `[]`, at any review scope; or a
  hosted source listed ahead of `delegated-agent`, with the review run whole-target. `arc delivery publish` is not
  changed.

- **Additional Context:** `notes-local-review-default.md` § Task generation, Test discipline

    - Build `test-first` (one behavior at a time):
        - under the default list, a private member's pre-publication refuses before any local pass is prepared, with
          the public `error.code` `delivery-member-local-review` and a remedy naming `review.standard_sources` and both
          settings
        - with a pending findings response, the response's stop wins over the refusal
        - with a carried hosted reservation and different live settings, the reservation's route wins and no refusal
          is raised
        - with a hosted source ahead of `delegated-agent` and whole-target review, the selected member reaches
          `candidate-publish-ready` with a reservation for that hosted source bound to the delivery plan, in the
          envelope and in the stored boundary, and the stored reservation keeps the whole list, `delegated-agent`
          included, which the pass after material fixes selects (`selectMaterialFixReviewSources`)
        - with `[]` and chunked review, a fresh private member reaches `candidate-publish-ready` with no reservation

## **Phase 5:** What the shipped texts say, the ADR and the landing condition

_Purpose:_ State the posture where a project meets it, as information, in every shipped copy; record the decisions in
a new ADR; and hold the default's landing to the evaluator's isolation contract.

_Mode:_ `layer` — closes on the texts, the ADR and the landing condition settled.

_Exit criterion:_ The spec's success criteria 10 and 11 hold, and the isolation contract is in the revision that will
land.

### `[ ]` **5.1 `arc init`'s closing note states the posture — D5**

- _Goal:_ A new install learns from `arc init`'s output that code review runs locally by default, what it reaches,
  how to turn it off, how hosted review is added, the delivery-plan settings and the origin and host access it needs,
  without being asked a question.

    - Build `test-first` (one behavior at a time):
        - `buildPostInitMessage`'s output states each of the six points, and the existing init message tests still
          pass

### `[ ]` **5.2 The shipped Markdown states the posture — D2, D5**

- _Goal:_ Every shipped text a project reads about review sources states the same six points, and
  `code-review.md` § Local operation says the lane is not skipped when no fresh context can run the evaluator.

- _Note:_ These texts and the remedies in 2.2, 4.1 and 4.2 describe current behavior only: no work-unit name, planned
  change or "until". `frontline-lane-removal` also changes `arc-config.yml` and the setup workflow's review-sources
  text: re-read its change on the base branch when this task starts, and again before integration if it has landed
  since.

    - `[ ]` **5.2.a The config comments on `review.standard_sources`**
        - In the package source, then the same comment edit in `.arc/system/arc-config.yml`, which keeps its own
          value; a configurable file takes targeted edits in each copy, never a copy.

    - `[ ]` **5.2.b Both review-sources passages of the setup workflow**
        - In `01_verify-and-configure.md`, package source then the identical `.arc/` copy: the initial-setup passage
          and the review of an existing configuration each state the six points, and "default off" becomes standard
          review on by default with the other choices off.
        - `review-gate-workflows.test.ts`'s "offers review-source and merge-lock setup as independent default-off
          choices" asserts the new wording against both copies.

    - `[ ]` **5.2.c `code-review.md` § Local operation**
        - Package source, then the identical `.arc/` copy: when no fresh context can run the evaluator, the lane is not
          skipped, and the session reports that it could not run.

### `[ ]` **5.3 A new ADR records local review by default — D8**

- _Goal:_ The decisions D8 lists have a durable home: local review before publication by a non-author evaluator by
  default, hosted review as an opt-in, no session skip with the off value as the way out, and the off value's reach,
  with a review under way keeping its stops and a stored hosted reservation its sources.

    - A new ADR under `.arc/reference/adr/` at the next free number when written, following
      `strategy-adr-methodology.md`: written `Proposed` and accepted in the change that merges this work. It leaves out
      the frontline lane's removal.

### `[ ]` **5.4 The default lands with the evaluator's isolation contract — D7**

- _Goal:_ The default reaches the base branch only in a revision that also holds the contract keeping a local review's
  evaluator a non-author.

- _Rationale:_ D2 to D6 and D8 do not depend on the contract, so the work unit's `Depends On` stays `[none]` and this
  check holds only the landing.

    - Check the code of the revision that will land, not a status read: the base branch when the contract has landed
      there, or the combined change when the two land together. In it, `arc review local attest` refuses an evaluator
      run whose disclosure shows it is the author's, and counts one whose caller supplied the author's reasoning only
      with the Owner's acceptance.
    - If neither holds the contract, stop for the Owner's choice between waiting for it and landing the two together.
      Repeat the check at the integration interlock when the revision that will land has changed since.

## **Phase 6:** Verification

### `[ ]` **6.1 Complete verification** — load and follow `verify-work-unit.md`

---

## Success Criteria

- `[ ]` With the key absent, `arc config status` reports `review.standard_sources` as `[delegated-agent]`, and the
  packaged `arc-config.yml` writes `review.standard_sources: [delegated-agent]`.

- `[ ]` On an `arc init` project with an origin naming a repository and nothing else configured, a verified, attested
  work unit whose author check has settled gets `ready / local-prepare` for the standard lane from
  `arc review pre-publication`.

- `[ ]` `publication-spine.e2e.test.ts` passes with its source-list rewrite removed, and a walk recorded at
  verification, which needs evaluator runs then, takes a verified work unit on such a project through a complete local
  pass with findings, an approved fix and a fix check to `candidate-publish-ready`, recording that each evaluator run
  was a fresh context that is not the author and that no pull request existed at any step.

- `[ ]` On a project with an origin and `branch.protection: full` and nothing else configured, `arc review resolve`
  for a changed Errand returns `ready / local-prepare`, and `arc review local prepare` then admits a complete pass.

- `[ ]` With `review.standard_sources: []`, `arc review local prepare` refuses a fresh admission for a work unit and an
  Errand, fresh or with a recorded pass after material fixes, records no pass and names `review.standard_sources`; it
  replays an admitted operation whose lane attempt is recorded, refuses an operation record with no lane attempt, and
  behaves as today for a work unit holding a stored standard-review reservation.

- `[ ]` With `review.standard_sources: []` and an exact pull request open at the head, review status reads `settled`
  for a `full`-protection Errand claim in each case that read `review-required` or `approval-required`, and keeps the
  owed-host-reply refusal and any refusal reached before the policy runs; a work unit with no stored reservation,
  including one that retains a local attempt, reaches `candidate-publish-ready` with no reservation and reads `settled`
  once its pull request is open, and a pending findings response keeps pre-publication's stop.

- `[ ]` With `review.standard_sources: []`, an Errand's `arc review resolve` returns `no-op` with a recorded attempt
  that passes the evidence check and with the Owner's forced source, and a findings result with no approved
  dispositions keeps today's refusal; a findings response proposing a material fix projects no successor without a
  stored reservation and projects as today with a stored hosted-first one; a work unit holding a stored hosted
  reservation recomposes with its sources in order, and its direct `arc review resolve` returns `no-op`.

- `[ ]` Under the default list, `arc review pre-publication` for a private delivery member refuses before any local
  pass is prepared, naming `review.standard_sources` and the two working settings; a hosted source ahead of
  `delegated-agent` with whole-target review reaches `candidate-publish-ready` with a plan-bound reservation in the
  envelope and the stored boundary, and `[]` with chunked review reaches it with no reservation.

- `[ ]` When a bound change-request lookup returns `host-failure`, from the host or from a local `git merge-base`
  error, local prepare's refusal reports the lookup's detail and carries the remedy; other blocked or ambiguous results
  report what the lookup returned without it, and a lookup that binds no repository leaves prepare on a local target.

- `[ ]` `arc init`'s closing note, the config comments and both setup-workflow passages, in the package and `.arc/`
  copies, state the six points; `code-review.md` § Local operation and `run-errand`'s instruction after a base
  reconcile, in both copies, state the no-skip sentence and the reading of `settled`; `review-gate-workflows.test.ts`
  passes asserting standard review on by default and the other choices off; and none of these texts, nor the
  refusals' remedies, names a work unit, a planned change or "until".

- `[ ]` A new ADR under `.arc/reference/adr/` records the decisions D8 lists, checked by reading it.

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
