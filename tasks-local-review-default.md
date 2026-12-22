# Task List: local-review-default

- **Design:** `spec-local-review-default.md`

---

## **Phase 1:** The shipped default

_Purpose:_ Flip the catalog default and the packaged config to `[delegated-agent]`, bring every test that relied on
the old empty default onto an explicit setting or the local path, and exercise the default end to end. It comes first
because tests that reach local prepare or Errand status on an unset list keep working across the flip.

_Mode:_ `slice` — closes on local review running by default on an `arc init` project, with no source configured.

_Exit criterion:_ On an `arc init` project with an origin and nothing else configured, `arc review pre-publication`
returns `ready / local-prepare` for a verified design unit, `arc review resolve` returns `ready / local-prepare` for a
changed `full`-protection Errand and `arc review local prepare` admits its pass, and `publication-spine.e2e.test.ts`
passes with its source-list rewrite removed.

### `[x]` **1.1 The shipped default is `[delegated-agent]` — D1, D6**

- _Goal:_ A config without `review.standard_sources` and a new install both get local review, an explicit `[]` still
  reads as `[]`, and every existing test keeps asserting what it was written to assert.

    - `[x]` **1.1.a Flip the catalog default and the packaged config**
        - `schema.ts` and the packaged `arc-config.yml` name `[delegated-agent]`; an explicit `[]` still reads as
          `[]`. `config.test.ts` and `schema.test.ts` cover the setting, and on `arc init` projects with nothing else
          configured `publication-spine.e2e.test.ts` and `errand-standard-review-default.e2e.test.ts` cover the design
          unit's and the Errand's local pass.

    - `[x]` **1.1.b Bring default-dependent tests and fixtures onto the new default**
        - Fixtures whose subject is not a review the default owes state `[]`, and those that only restated the new
          default lost their rewrite, `review-candidate-supersession` and `publication-post-ready-pass` among them.
        - Three failures fit none of the listed classes and were changed on approval. Each records a hosted review
          whose source its config never named, and each fails before the flip under an explicit `[delegated-agent]`.
          The delivery-member fix case in `review-fan-out-lifecycle.test.ts` and the hosted-fix convergence case in
          `candidate-lineage-suite.ts` now name their sources, with nothing else changed.
        - The third, the Errand carry case in `review-status-errand-base-movement.test.ts`, names its source and
          expects `blocked` in place of `review-required`: any configured list refuses an extra-pass grant at a
          freshly reconciled head, and only an empty list skipped that check.

    - `[x]` **1.1.c The end-to-end helpers run on the shipped default**
        - `createAtCapPublicationRepo` and `errand.e2e.test.ts` use the installed list as it ships. The origin helper
          both end-to-end suites need moved to `origin-without-pr.ts`.

- _Outcome:_ A config without the key and a new install both get local review, and every existing test keeps its
  subject.

### `[x]` **1.2 The shipped default, exercised end to end** — validate exit criterion at segment scope

- _Goal:_ The phase's exit criterion is shown by the scenarios it names, run at the segment's close.

- _Outcome:_ The exit criterion holds at `5581383a7b`. With nothing configured, `publication-spine.e2e.test.ts` takes
  an attested design unit to `ready / local-prepare` in both store arms, and
  `errand-standard-review-default.e2e.test.ts` takes a changed `full`-protection Errand through resolve to an admitted
  complete pass. The first suite passes whole with its rewrite of the installed list removed.

## **Phase 2:** Off at the policy and at local prepare

_Purpose:_ Make `review.standard_sources: []` mean no standard review is owed or admitted where the list is read
first: the policy driver, `arc review resolve`, pre-publication's composition and `arc review local prepare`.

_Mode:_ `layer` through Phase 3 — closes on the off value settled across every review command that reads the list.

### `[x]` **2.1 An empty list resolves the standard lane before the list checks — D3**

- _Goal:_ With `[]`, the standard lane resolves `no-op` whatever retained attempts or forced source the request carries,
  so `arc review resolve` and pre-publication's composition settle the lane instead of failing the list check, while an
  attempt after a non-fall-through outcome is still refused.

- _Outcome:_ The order-and-membership check in `validateConfiguredAttempts` and the standard force check's two refusals
  give way when the source list is empty; the non-fall-through, eligibility and evidence checks still run.
  `correctedTerminalRequest` takes the attempts' own order as the source order there, so its suggestion keeps every
  fallback attempt. Covered through the commands by `review-resolve-empty-sources.test.ts` and
  `pre-publication-empty-sources.test.ts`.

### `[x]` **2.2 Local prepare refuses a fresh admission with review off — D3**

- _Goal:_ With `[]`, `arc review local prepare` admits no new pass for a design unit or an Errand and says how to turn
  local review on, and the review step run again follows the setting as it then stands, while an admitted operation
  still replays and a design unit's stored reservation keeps today's prepare.

- _Outcome:_ With an empty list and no stored reservation, `validateLocalPolicyAdmission` throws
  `LocalPrepareInputError` before any attempt, operation or source is written and after both pending-replay reads. The
  locked admission check passes it whether the subject holds a reservation, and only then does the empty list stand
  for `delegated-agent`. Covered through the command by `review-local-prepare-empty-sources.test.ts`; the Errand
  correction case that asserted the old fallback now asserts the refusal.

## **Phase 3:** Off for Errand status, the findings response and a review under way

_Purpose:_ Finish the off value on the consumers that read a lane's progress rather than admit to it, and show that a
review under way keeps every stop that observes it.

_Exit criterion:_ With `review.standard_sources: []`, the spec's success criteria 5 to 7 hold through the public
commands, and a pass prepared under a non-empty list, then cancelled after the list empties, holds neither a design
unit's pre-publication nor an Errand's resolve.

### `[x]` **3.1 Errand status settles with review off, and `run-errand` reads it so — D3**

- _Goal:_ With `[]` and an exact pull request open at the head, review status reports a `full`-protection Errand claim
  `settled`, with a detail saying standard review is off, wherever it would report `review-required` or
  `approval-required`; every refusal reached before the policy runs stays as it is.

    - `[x]` **3.1.a Errand status maps its review obligations to `settled` when the list is empty**
        - `readErrandRoutedObligation` wraps the unchanged reader, now `readClaimedErrandObligation`, and turns only
          `review-required` and `approval-required` into `settled`. A malformed list does not count as off. Covered by
          `review-status-errand-review-off.test.ts`, the refusals that stay included.

    - `[x]` **3.1.b A design unit's status reads `settled` once pre-publication settled it with review off**
        - Covered by `review-status-unreserved-review-off.test.ts`, with no change to the status code.

    - `[x]` **3.1.c `run-errand` follows a `settled` result after a base reconcile and gives its reason**
        - Both copies name the three reasons a `settled` detail can give: carried, converged, or review off.

### `[x]` **3.2 The findings response projects no successor with review off — D3**

- _Goal:_ With `[]` and no stored reservation, a findings response whose fix would otherwise project a next pass or a
  ceiling decision projects neither, and `arc review respond` returns it; with a stored hosted-first reservation it
  projects as today.

- _Outcome:_ `projectFixConsequence` returns the new kind `review-off` ahead of its next-pass and ceiling branches
  when the configured list is empty and the boundary holds no reservation, a fact `readRespondProvisionalPassFacts`
  reports as `standardReviewOff`. The envelope admits it with a material fix, still rejects `lane-closes` with one,
  and both response texts say standard review is off. The kind stays out of stored records.

### `[x]` **3.3 A review under way keeps the stops that observe it — D3**

- _Goal:_ Emptying the list removes no stop the code computes for a review under way, apart from the list checks:
  where a stop observes the review it fails closed with its recovery, and cancelling the pending pass frees the
  subject.

- _Outcome:_ `review-under-way-empty-sources.test.ts` guards each listed stop through the public commands, and every
  guard was shown to fail when the behavior it protects is broken. No guard failed on the finished source, so none is
  a finding. Both same-head routes, a failed config read and the older `[]` fallback, are admitted through the real
  command before the list changes. The two stated limits stay untested. The suites for local prepare and Errand status
  with review off now share its fixtures.

## **Phase 4:** The refusals the local default reaches

_Purpose:_ Give the two refusals the default makes reachable before publication a typed result and a remedy: the
change-request lookup at local prepare, and a private delivery member at pre-publication.

_Mode:_ `layer` — closes on both refusals reporting what they observed and naming a setting that works.

_Exit criterion:_ The spec's success criteria 8 and 9 hold through `arc review pre-publication` and
`arc review local prepare`.

### `[x]` **4.1 The change-request lookup refusal reports its result and a host-failure remedy — D4**

- _Goal:_ When the lookup has bound a repository and comes back blocked or ambiguous, local prepare's refusal says what
  the lookup returned, and a `host-failure` refusal also lists what to check, without claiming which one failed.

- _Outcome:_ `resolveLocalPolicyTarget` throws the new `LocalPrepareInputError` (`invalid-input`, no remedy field)
  with the lookup's reason and detail or its candidate pull requests, and the lookup's own remedy text. A
  `host-failure` also lists the checks and the `[]` alternative. Fresh prepare and the pass-judgment step ahead of
  replay both return it; the lane read keeps its own code and carries the detail. Covered by
  `review-local-prepare-change-request.test.ts`.

### `[x]` **4.2 Pre-publication refuses a private delivery member bound for local review — D4**

- _Goal:_ A design unit whose selected target is a private delivery member stops at `arc review pre-publication` before
  any local pass is prepared, with a remedy naming the two settings that work, instead of reviewing the root Candidate
  while the member stays pending, and without pre-empting a carried reservation or an earlier stop.

- _Outcome:_ `handleReviewPrePublication` refuses with `delivery-member-local-review` when the projected envelope
  selects `ready / local-prepare` for a private member, before anything is saved. The effective policy first exists
  there, with a carried reservation restored and the author-review stop already ahead of it, so
  `PrePublicationComposition` needed no new code. The remedy names both settings and preparing the members again.
  Covered by `prepublication-delivery-review-policy.test.ts`, its last two cases through the real delivery preparation
  commands.

## **Phase 5:** What the shipped texts say and the ADR

_Purpose:_ State the posture where a project meets it, as information, in every shipped copy, and record the decisions
in a new ADR.

_Mode:_ `layer` — closes on the texts and the ADR settled.

_Exit criterion:_ The spec's success criteria 10 and 11 hold.

### `[x]` **5.1 `arc init`'s closing note states the posture — D5**

- _Goal:_ A new install learns from `arc init`'s output that code review runs locally by default, what it reaches,
  how to turn it off, how hosted review is added, the delivery-plan settings and the origin and host access it needs,
  without being asked a question.

- _Outcome:_ `buildPostInitMessage` ends with a code-review section stating the six points, after the next step and
  the team note. One test per point in `init.test.ts`.

### `[x]` **5.2 The shipped Markdown states the posture — D2, D5**

- _Goal:_ Every shipped text a project reads about review sources states the same six points, and
  `code-review.md` § Local operation says the lane is not skipped when no fresh context can run the evaluator.

    - `[x]` **5.2.a The config comments on `review.standard_sources`**
        - Both copies carry the same comment stating the six points; this repository's copy keeps its own value.

    - `[x]` **5.2.b Both review-sources passages of the setup workflow**
        - Both passages state the six points and say standard review is on by default with the merge lock off.
          `review-gate-workflows.test.ts` asserts that wording in both copies.

    - `[x]` **5.2.c `code-review.md` § Local operation**
        - Both copies say the lane is not skipped when no fresh context can run the evaluator, and that only the project
          turns standard review off.

### `[x]` **5.3 A new ADR records local review by default — D8**

- _Goal:_ The decisions D8 lists have a durable home: local review before publication by a non-author evaluator by
  default, hosted review as an opt-in, no session skip with the off value as the way out, and the off value's reach,
  with a review under way keeping its stops and a stored hosted reservation its sources.

- _Outcome:_ `adr-052-review-code-locally-by-default.md`, written `Proposed`, records the four decisions with the
  alternatives set aside. It is accepted in the change that merges this work.

## **Phase 6:** Verification

### `[ ]` **6.1 Complete verification** — load and follow `verify-design-unit.md`

- _Quality gates:_ Full CI passed at `0506742325` with no diagnostic input (run `50949506907`): lint, type checks,
  unit, integration, end-to-end, store and Linux portability. The forced local merge gate at that head passed 22 of 23
  checks. `test:store` failed on six cases in two files this work did not change, one from the UTC date in a test and
  five from this host's long process list (captured as `ca6058c8` and `f04dbc1d`). CI's store run, which covers every
  suite the local check selected, was approved to stand for it. At `a4ecd974ee` the forced gate (23 checks) and full CI
  (run `50942232525`) had both passed. The Windows and macOS run of Phases 1 to 5 (`50933529788`) was red: one case was
  this work's, a time limit raised in `0506742325` and passing on Windows in run `50954532248`; the rest also fail on `main`.

- _Success criteria:_ 13 criteria: 13 met, one of them (quality gates) through a noted deviation. The criteria report,
  the recorded walk that criterion 3 asks for and the independent pass are in `notes-local-review-default.md`
  § Verification. The independent pass (1 of at most 2) found one gap, in criterion 6, fixed in `3bf730421f` with its
  test; it stopped there on approval.

---

## Success Criteria

- `[x]` With the key absent, `arc config status` reports `review.standard_sources` as `[delegated-agent]`, and the
  packaged `arc-config.yml` writes `review.standard_sources: [delegated-agent]`.

- `[x]` On an `arc init` project with an origin naming a repository and nothing else configured, a verified, attested
  design unit whose author check has settled gets `ready / local-prepare` for the standard lane from
  `arc review pre-publication`.

- `[x]` `publication-spine.e2e.test.ts` passes with its source-list rewrite removed, and a walk recorded at
  verification, which needs evaluator runs then, takes a verified design unit on such a project through a complete local
  pass with findings, an approved fix and a fix check to `candidate-publish-ready`, recording that each evaluator run
  was a fresh context that is not the author and that no pull request existed at any step.

- `[x]` On a project with an origin and `branch.protection: full` and nothing else configured, `arc review resolve`
  for a changed Errand returns `ready / local-prepare`, and `arc review local prepare` then admits a complete pass.

- `[x]` With `review.standard_sources: []`, `arc review local prepare` refuses a fresh admission for a design unit and
  an Errand, fresh or with a recorded pass after material fixes, records no pass and names `review.standard_sources`; it
  replays an admitted operation whose lane attempt is recorded, refuses an operation record with no lane attempt, and
  behaves as today for a design unit holding a stored standard-review reservation.

- `[x]` With `review.standard_sources: []` and an exact pull request open at the head, review status reads `settled`
  for a `full`-protection Errand claim in each case that read `review-required` or `approval-required`, and keeps the
  owed-host-reply refusal and any refusal reached before the policy runs; a design unit with no stored reservation,
  including one that retains a local attempt, reaches `candidate-publish-ready` with no reservation and reads `settled`
  once its pull request is open, and a pending findings response keeps pre-publication's stop.

- `[x]` With `review.standard_sources: []`, an Errand's `arc review resolve` returns `no-op` with a recorded attempt
  that passes the evidence check and with the Owner's forced source, and a findings result with no approved
  dispositions keeps today's refusal; a findings response proposing a material fix projects no successor without a
  stored reservation and projects as today with a stored hosted-first one; a design unit holding a stored hosted
  reservation recomposes with its sources in order, and its direct `arc review resolve` returns `no-op`.

- `[x]` Under the default list, `arc review pre-publication` for a private delivery member refuses before any local
  pass is prepared, naming `review.standard_sources` and the two working settings; a hosted source ahead of
  `delegated-agent` with whole-target review reaches `candidate-publish-ready` with a plan-bound reservation in the
  envelope and the stored boundary, and `[]` with chunked review reaches it with no reservation.

- `[x]` When a bound change-request lookup returns `host-failure`, from the host or from a local `git merge-base` error,
  local prepare's refusal reports the lookup's detail and carries the remedy; other blocked or ambiguous results report
  what the lookup returned without it, and a lookup that binds no repository leaves prepare on a local target.

- `[x]` `arc init`'s closing note, the config comments and both setup-workflow passages, in the package and `.arc/`
  copies, state the six points; `code-review.md` § Local operation and `run-errand`'s instruction after a base
  reconcile, in both copies, state the no-skip sentence and the reading of `settled`; `review-gate-workflows.test.ts`
  passes asserting standard review on by default and the merge lock off; and none of these texts, nor the
  refusals' remedies, names a design unit, a planned change or "until".

- `[x]` A new ADR under `.arc/reference/adr/` records the decisions D8 lists, checked by reading it.

- `[x]` All quality gates pass (tests, linting, type checking)
    - **Deviation:** the store suites pass in full CI at the verified head. The local merge gate's store check failed
      there on two tests this work did not change; Task 6.1 records both results.

- `[x]` Ready for integration
