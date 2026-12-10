# Task List: Review Evaluator Isolation

- **Design:** `spec-review-evaluator-isolation.md`

---

## **Phase 1:** A disclosed review by one evaluator

_Purpose:_ Build the disclosure, its label and everything `arc review local attest` does with them, for a review one
evaluator runs. It comes first because the receipt's new member is stored and every later phase reads it.

_Mode:_ `slice` — closes on a local review prepared, stopped, accepted, rerun and recorded through the built CLI.

_Exit criterion:_ Through the built CLI, one prepared review is stopped as `disclosure-missing`, as `author-run` and as
`separation-failure` with nothing recorded, and is then recorded with the Owner's acceptance of the last; a second is
stopped and then recorded from a fresh evaluator's run under a new `reviewRunId`.

### `[ ]` **1.1 The disclosure's shape and its label — D1, D2**

- _Goal:_ The same disclosure always gives the same label, and one that lacks an answer gives none.

- **Additional Context:** `notes-review-evaluator-isolation.md` § Disclosure shape

    - New `core/evaluator-disclosure.ts` under `scripts/review-gate/`: the schema an evaluator returns, in which a
      statement may be absent; the complete schema a receipt keeps; and the label derivation
    - `EvaluatorOwnedLocalReviewResultShape` gains the optional `disclosure` member, so
      `LocalReviewEvaluatorResultSchema` and `NormalizedLocalReviewResultSchema` both carry it and
      `normalizeLocalReviewResult` passes it through unchanged
    - The kinds are the disclosure's own closed list, since a receipt stores them and a later rubric edit must not
      narrow it; a test holds that the list covers every id in
      `STANDARD_REVIEW_BASELINE_CONTRACT.evaluatorBoundary.excludedContext`

    - Build `test-first` (one behavior at a time):
        - With every statement answered, a fifth of yes gives `author-run`, whatever the other answers are
        - Each excluded kind gives `separation-failure`; so does a caller-directed name in either of the first two
          statements, including one that is also listed as assigned
        - Names found, harness-loaded or assigned, the method's text and every neutral pointer give `independent`
        - A statement left out or answered "cannot say" gives no label, by the evaluator or by any contributor, even
          where another statement alone would give one
        - With contributors, the worst label across all of them governs
        - A caller-directed name or an excluded kind without its one-line note is refused as invalid input

### `[ ]` **1.2 The receipt keeps the disclosure — D10**

- _Goal:_ A recorded result carries its disclosure, label and any acceptance on both storage routes, and every receipt
  written before this change reads and digests as it did.

    - One optional `disclosure` member on `ReviewReceiptFieldsSchema` and `ReviewReceiptCreationInputSchema`, passed
      through by `createReviewReceipt` and `createLocalReviewReceipt`. The label it stores is `independent` or
      `separation-failure`; an acceptance is present exactly when the label is `separation-failure`
    - No other stored schema changes: `ForwardReceiptLedgerRecordSchema` and `LocalOutcomeBindingSchema` gain the member
      only through the receipt they embed

    - Build `test-first` (one behavior at a time):
        - A receipt without the member keeps its `localResultDigest` and `reviewOutcomeResultDigest`, pinned as literal
          digests taken before the schema changes
        - With the member, both digests cover the disclosure, the label and the acceptance
        - The ledger and the `review/outcome` record each round-trip a receipt that has the member and one that lacks it
        - Publishing a receipt whose disclosure differs from the recorded one is a conflicting replay on both routes

### `[ ]` **1.3 What `arc review local prepare` prints — D3**

- _Goal:_ An evaluator holding only ARC's printed text knows where to work, what to disclose and how to continue after a
  compaction, and its pointers to earlier fixes carry locations only.

    - `localReviewerInstructions` appends the three parts to every form it returns: a first pass, a complete successor
      and an incremental correction. The disclosure part names the fields and values of § Disclosure shape, so the
      evaluator's answer goes to attest as returned
    - `FixedFindingPointer` loses `title`; the sentence beside the pointers asks for siblings of whatever was fixed at
      those locations
    - A pending review replayed by `replayReadyLocalAdmission` keeps its stored instructions

    - Build `test-first` (one behavior at a time):
        - Each of the three forms names the returned review root as where to work, the five statements with their
          origins and notes, "cannot say", a `reviewRunId` unique to the run by which each finding refers to its report,
          and the continuation after a compaction
        - A complete successor after a fix round lists locations only: no title and no mention of listed defect classes
        - A locus is printed as the earlier evaluator wrote it

### `[ ]` **1.4 Attest stops, or records with the line — D5, D6, D7**

- _Goal:_ No complete result is recorded unless its disclosure is complete, its evaluator is not the author, and any
  separation failure carries the Owner's acceptance of that exact result on that prepared review.

- _Approach:_ The check is its own module called from `attestLocalReviewFromWorkingState` between the guidance
  comparison and `publishAttestReceipt`; that function is already over the size limit. The three stop envelopes go in
  their own file, as `local-cancel-envelope.ts` does for cancel, since `review-command-envelope.ts` is near its limit.

    - `[ ]` **1.4.a Existing tests disclose**
        - Every test that attests a complete result gains a disclosure, while none is required yet. One shared fixture
          supplies an independent one, used by `localReviewResult` in `helpers/in-process-review.ts`, the
          delivery-position and candidate-lineage suites, and the end-to-end, integration and unit tests that build an
          attest request themselves
        - Tests that build a receipt directly stay as they are: they show the member is optional

    - `[ ]` **1.4.b Render the line**
        - One renderer for a recorded disclosure and for a stop: the label, each named file and report with its origins,
          everywhere the evaluator worked, the kinds it was given, the one-line notes, each contributor's disclosure
          under its `reviewRunId`, and the acceptor and time of an acceptance
        - A neutral pointer shows its kind and never its content; a receipt without the member renders "disclosure not
          recorded"
        - `attested-current` returns it as `disclosureLine`, from both the first attest and a replay; a result recorded
          as its target goes stale returns no line

    - `[ ]` **1.4.c The three stops and the acceptance**
        - States and next actions: `disclosure-missing / complete-disclosure`, `author-run / rerun-review` and
          `separation-failure / accept-or-rerun`. Each names its condition and continuations; only the last carries the
          digest and offers an acceptance
        - The digest covers the operation id, the work item the operation reference names where the store keys the
          operation under one, and the normalized result. `LocalAttestDependencies` gains that work item from the same
          invocation `retainReviewOperationReference` reads
        - The request's optional `acceptance` holds who accepted, when, and the digest
        - Attest composes the receipt (`createLocalReviewReceipt`) before it compares one already recorded, on both
          routes, so a disclosure with no label, or a separation failure with no acceptance, has to reach that
          comparison and differ there, not fail while the receipt is composed
        - Build `test-first` (one behavior at a time):
            - Each condition of D5 returns its stop, with no receipt, no state change and no lane attempt beyond the
              pending one, and the root still in place
            - Every refusal attest has today still comes first: failed, unavailable and partial results, an expired
              root, a stale target, and an authority or guidance mismatch
            - A retry of a recorded attest replays its receipt and never meets the check; a retry with a different
              disclosure, an incomplete one included, is a conflicting replay
            - A result from an evaluator that never returned is attested as unavailable with no disclosure
            - The acceptance of the digest a stop carried records the result, with its label and the acceptance
            - The same result and acceptance sent against another prepared review, or another work item's, stop again as
              `separation-failure` with that review's own digest
            - An acceptor who is not the active local identity is refused as invalid input, as `validateActors` refuses
              a disposition's approver
            - An acceptance never turns `disclosure-missing` or `author-run` into a recorded result
            - A target that moved before the acceptance, by a commit or by base moving, answers `stale-target`

### `[ ]` **1.5 One evaluator's review, through the built CLI — D5, D6, D7**

- _Goal:_ Every way a complete result from one evaluator can be recorded, stopped or turned away is shown by a run of
  the built CLI, on both storage routes.

    - An end-to-end file of its own beside `review-protocol.e2e.test.ts`, reusing its setup. Each scenario asserts
      everything its success criterion states, the spec's 6, 7, 8 or 11. After each stop, the receipts, the operation's
      state and the lane attempts are as prepare left them
    - Scenarios:
        - a search that reached an earlier report, named as found: recorded, and the line names the report
        - working memory stating a preferred fix, loaded by the harness, with ARC's text as the only brief: recorded,
          and the line names the file
        - a later message pointing the evaluator at the author's session notes, and a brief carrying a preferred fix:
          each stops as `separation-failure` and shows its note
        - a fork of the authoring session, and a statement answered "cannot say": each stops with no acceptance offered
        - one prepared review stopped as `disclosure-missing`, `author-run` and `separation-failure` in turn, then
          recorded with the Owner's acceptance, its findings reaching `arc review respond` from the receipt
        - a stopped review's report and its acceptance, sent after a cancel against the review prepared again at the
          same head for the same evaluator, so that only the operation differs: stops as `separation-failure` with that
          review's own digest
        - an acceptor who is not the active local identity: refused
        - a target that moved before the acceptance, once by a commit and once by base moving: `stale-target`
        - a rerun by the same kind of evaluator on the same prepared review, and one by another kind, refused until the
          review is cancelled and prepared again

### `[ ]` **1.6 One evaluator's review, end to end** — validate exit criterion at segment scope

- _Goal:_ The exit criterion holds through the built CLI on both storage routes.

    - Run the end-to-end file from 1.5 with `npm run test:file`, since `arc check segment` does not run it
    - Request `arc check segment`

## **Phase 2:** Chunked reviews, every vehicle and the line on re-entry

_Purpose:_ Extend the settled contract to a review with several contributors, to the vehicles and later passes that
share attest, and to the two commands that read a recorded result back.

_Mode:_ `slice` — closes on a chunked review whose contributors govern its label, and on the line read back later.

_Exit criterion:_ A chunked review whose seam was handed the session's own summary stops as `separation-failure` showing
every contributor, and once accepted returns the same line from attest, resume and reduce.

### `[ ]` **2.1 The three chunked checks — D4**

- _Goal:_ In a chunked review, every report of the pass that an evaluator names as assigned has its writer's disclosure,
  or nothing is recorded.

    - The checks run over the request and the prepared state's `scopeMode`, inside the module from 1.4; each failure is
      `disclosure-missing`
    - The first check applies only to a review prepared as chunked. A report belongs to this pass when its entry carries
      `samePassRunId`
    - Existing tests that attest a chunked review, such as those in `review-extra-pass-continuation.test.ts` and the
      delivery-position suite, gain a contributor whose report the aggregate names as assigned

    - Build `test-first` (one behavior at a time):
        - The aggregate names A and B as assigned and the list holds only A's disclosure: stopped
        - A chunked review whose aggregate names no report of its own pass: stopped, whatever the list holds
        - Two disclosures with one `reviewRunId`, or one with the aggregate's: stopped
        - A seam that names its children's summary sections as assigned, each child listed: the label is unchanged
        - A sibling's report found in the shared root: named as found, recorded, shown in the line, and its writer's
          disclosure not required
        - A contributor's separation failure, the session's own summary handed to a seam included: stopped as
          `separation-failure`, showing every contributor's disclosure
        - A listed disclosure no one names still counts toward the worst label

### `[ ]` **2.2 Resume and reduce return the line — D7**

- _Goal:_ A session that returns to a recorded local review can show the Owner the line without attesting again.

    - `disclosureLine` joins the `review-complete` and `respond-to-findings` results of `arc review local resume`, on
      the stored route (`resumeEndedLocalReview`) and the in-repository one (`resumeLocalReviewFromWorkingState`, where
      a receipt exists), and the `findings`, `settled` and `advisory-complete` results of `reduceLocalReceipt`
    - A pending review's resume, a frontline reduction, and what `arc review lane read` and `arc review pre-publication`
      return stay as they are, their existing tests unaltered

    - Build `test-first` (one behavior at a time):
        - Each of those results keeps today's state and next action and adds the line from that review's receipt
        - A receipt without the member renders "disclosure not recorded" from both commands

### `[ ]` **2.3 A delivery member, a later pass and a retry — D4, D5, D6**

- _Goal:_ The check holds on every path that shares attest, with no vehicle exempt.

    - A delivery member whose evaluator reports a preferred fix from its brief stops as `separation-failure`. The case
      is in the delivery-position suite, listed in its `E2E_CASES`, and attests through `runArcWithStdin` from
      `e2e/helpers.ts`; the suite's own function of that name calls the handler
    - A complete successor, chunked and whole-target, given the earlier findings as reported and a list of where fixes
      were made: the first is named as assigned without `samePassRunId`, the second shows by its kind, and the run
      counts
    - An attest whose reply was lost, sent again unchanged, replays the recorded receipt on both storage routes

### `[ ]` **2.4 A chunked review, through the built CLI — D4, D7**

- _Goal:_ A chunked review's stop, its acceptance and its line on re-entry are shown by one run of the built CLI.

    - A scenario in the end-to-end file from 1.5: a review prepared as chunked, with two chunk evaluators, a seam handed
      the session's own summary of their reports, and an aggregate. Attest stops as `separation-failure` and shows every
      contributor; with the Owner's acceptance it records; attest, `arc review local resume` and `arc review reduce`
      return the same line

### `[ ]` **2.5 A chunked review, end to end** — validate exit criterion at segment scope

- _Goal:_ The exit criterion holds through the built CLI.

    - Run the end-to-end file from 1.5 and the delivery-position end-to-end file with `npm run test:file`
    - Request `arc check segment`

## **Phase 3:** The refusal in a review root

_Purpose:_ Stop ARC's own commands from handing an evaluator the author's state, wherever in a root they run. It shares
no code with the earlier phases, and it is the part that depends on the platform's paths and Git.

_Mode:_ `slice` — closes on an evaluator that compacts in a review root and is led back to its review.

_Exit criterion:_ In a root that `arc review local prepare` made, each harness's compaction hooks run with payloads,
every command they name is refused with the continuation, no author file is named, and the review is then attested from
the author's checkout and its root removed.

### `[ ]` **3.1 Recognising a review root — D9**

- _Goal:_ A root is recognised from any directory inside it, and a command run elsewhere pays nothing for the check.

    - One small module under `src/lib/` holds the root's path segments and the recognition.
      `createLocalReviewSourceDescriptor` and `releaseWithinLock` build their paths from the same segments, so placement
      and recognition cannot drift
    - The module loads at every command start, so it imports nothing from `scripts/review-gate/`

    - Build `test-first` (one behavior at a time):
        - The root, a directory inside it, a worktree of the same repository made inside it and a separate repository
          made inside it are all recognised, with `/` and with `\` separators
        - A path without the segments is answered from the string alone, with no Git process
        - A path that only looks like a root costs one Git call, made at the path up to the operation id, and is not a
          root
        - Both sides are compared as real paths, so a symlinked temporary directory does not hide a root

### `[ ]` **3.2 Every command is refused in a root — D9**

- _Goal:_ Nothing an evaluator runs through `arc` in a root reads the store or names the author's files.

    - Registered in `cli.ts` as the first program-level `preAction` hook, ahead of `runDevBuildGuard` and
      `registerProjectionHooks`, and reading no command option
    - The refusal goes to stderr prefixed `error:`, with nothing on stdout and exit status 1. Its text gives the
      condition and the continuation D9 states, and avoids the phrase "arc dev build is stale", on which the Codex seed
      hook starts a rebuild (`hasStaleBuildWarning`)

    - Build `test-first` (one behavior at a time):
        - Each command the spec's first success criterion lists is refused at the root, in a directory inside it, and in
          a worktree and a separate repository with no `.arc` made inside it, starting no Git process beyond the
          confirming call
        - `arc --help`, a subcommand's `--help` and `arc --version` answer in a root
        - A command in an ordinary checkout starts no Git process for the check, and the same command in a checkout
          whose path only looks like a root starts exactly one more and runs

### `[ ]` **3.3 Releasing a root removes what an evaluator left — D9**

- _Goal:_ A repository or worktree left inside a root never blocks the root's removal after attest has recorded.

    - `releaseWithinLock` cleans with `git clean -ffdx`
    - Build `test-first` (one behavior at a time):
        - With a separate repository left inside the root, and with a worktree left there, attest returns its recorded
          result and the root is gone

### `[ ]` **3.4 A compaction inside a root, through the hook scripts — D9**

- _Goal:_ ARC's unchanged hooks, run in a root, end with the evaluator told to continue its review.

    - Cases beside the existing ones in `integration/harness-hooks/`, driving the shipped scripts with a payload that
      has no `agent_id`, the built CLI as `ARC_HOOK_ARC_COMMAND` and a root that `arc review local prepare` made as the
      project directory
    - Claude Code: the boundary seed write is refused, the injection follows, and the audit it names is refused with the
      continuation
    - Codex: the seed command is refused and the fallback marker written; the commands the injected text names are
      refused; after the printed clear command, nothing more is injected
    - Codex with the clear script missing from the root: the clear fails, and nothing is injected until a later
      compaction. With the primary checkout read-only, a POSIX-only case: no marker and no injection
    - For each harness, the review is then attested from the author's checkout: it is recorded, and the root is removed

### `[ ]` **3.5 The refusal, end to end** — validate exit criterion at segment scope

- _Goal:_ The exit criterion holds on Linux, and recognition and release hold on Windows and macOS.

    - Run the hook cases from 3.4 with `npm run test:file`
    - Request `arc check segment`
    - Dispatch this phase's recognition, refusal, release and hook tests on Windows and macOS, a run of its own
      (`DEV-RULES.PROJECT` § Platform feedback at phase close)

## **Phase 4:** The method text and the decision record

_Purpose:_ Tell the sessions that run local reviews what the commands now expect of them, and record the decision. Last,
so the text describes built behavior and is written once over the vocabulary `main` then uses.

_Mode:_ `layer` — closes on shipped text that gives the caller every rule the design assigns to it.

_Exit criterion:_ Each point D11 lists and each rule D4 gives the caller is found in both copies of the named passages,
and the ADR covers everything D12 lists.

_Design decisions:_ Each edit to a method or workflow is made in the package source and synced to `.arc/`, and none of
that text names a work unit, a planned change or "until". The ADR has no package copy.

### `[ ]` **4.1 `code-review.md` — D6, D7, D8, D11**

- _Goal:_ A session following `code-review.md` relays every result itself, never settles a separation failure alone, and
  shows the Owner the line.

    - § Local operation: where a separate session starts; the caller, not the evaluator, submits to attest, from its own
      checkout, on every outcome; where a returned report is kept and how a finding refers to it; what the session does
      on each of the three stops
    - § Findings round, and wherever the method reports a clean result: show the line
    - Findings of a run that was not recorded: the standalone-report route of § Author check, taken up once no review is
      in flight and no further pass is prepared
    - § Convergence: a void is the Owner-directed additional complete pass, asked because of the line

### `[ ]` **4.2 The chunked pass and the report's shape — D4, D11**

- _Goal:_ A caller running a chunked review hands on reports as written, reruns exactly what a discarded report reached,
  and gives the aggregate every contributor's disclosure.

    - `code-review-standard.md` § Chunked local-carrier mode and `review-chunking.md` hold D4's caller rules between
      them, each rule in one place: disclosure by every contributor, unedited reports, summary sections written by the
      child, reports kept outside the root, and what happens when a contributor returns
    - `adversarial-review.md`: the report's two optional parts, the disclosure and the summary section, and
      `prior-findings` handed as reported. The evaluator writes its run's `reviewRunId` in both parts: a report with no
      findings names its run nowhere else, and a seam is handed only the summary section
    - `pr-lifecycle.test.ts` pins "fresh non-author aggregate context" in `code-review-standard.md`; keep the phrase

### `[ ]` **4.3 `review-triage.md` and `session-recover.md` — D6, D9, D11**

- _Goal:_ A standalone report says which kind of unrecorded run it came from, and a session that reads the recovery
  workflow in a review root is sent back to its review.

    - `review-triage.md`: the four descriptions D11 gives, beside author self-review, which keeps its wording
    - `session-recover.md`: the one line D11 gives, placed where a refused or failed audit command leads

### `[ ]` **4.4 The decision record — D12**

- _Goal:_ A later reader can learn from one ADR why a local review's evaluator is kept a non-author by placement,
  disclosure and refusal, and not by sealing it.

    - In `.arc/reference/adr/` only, since an ADR in the package would ship
    - The next free ADR number when it is written; another branch already holds ADR-044
    - It covers each point D12 lists and cites ADR-036 and ADR-029

## **Phase 5:** Verification

### `[ ]` **5.1 Complete verification** — load and follow `verify-work-unit.md`

---

## Success Criteria

- `[ ]` In a review root, and in a directory, a worktree and a separate repository inside it, every command the spec's
  first criterion lists exits non-zero with the refusal and its continuation on stderr, nothing on stdout and no store
  read, while help and version output answer

- `[ ]` A command outside a root's path shape starts no added Git process, and one in a checkout that only looks like a
  root starts exactly one and runs

- `[ ]` With either harness's hooks driven by payloads in a root, every command they name is refused with the
  continuation and no author file is named; the Codex cases for a cleared marker, a missing clear script and a read-only
  primary checkout end as the spec's third criterion states

- `[ ]` Prepare's instructions name the review root, the disclosure, the reference from each finding to its run and the
  continuation after a compaction, and a complete successor's pointers carry locations only

- `[ ]` The label follows the first rule that applies, the worst contributor governs, and any missing or "cannot say"
  answer gives no label

- `[ ]` An independent result that names a found report or a harness-loaded file is recorded with its disclosure and
  label, and the line names the file

- `[ ]` `disclosure-missing`, `author-run` and `separation-failure` each leave no receipt, no state change and no lane
  attempt beyond the pending one, and only the last offers an acceptance

- `[ ]` The Owner's acceptance records exactly the result it was given for, on the prepared review it was given for, and
  its findings reach the findings ask from the receipt; another review, another acceptor and a moved target are each
  turned away as the spec's eighth criterion states

- `[ ]` A chunked review is recorded only when every report named as assigned from its pass has its writer's disclosure,
  and each chunked case of the spec's ninth criterion ends as stated

- `[ ]` A later pass given earlier findings as reported and a list of fix locations counts, and its line shows both

- `[ ]` After a stop, the same kind of evaluator attests on the same prepared review under a new `reviewRunId`, and
  another kind is refused until the review is cancelled and prepared again

- `[ ]` A delivery member's separation failure stops at attest as a work unit's does

- `[ ]` A repeated attest replays its receipt, a different disclosure is a conflicting replay, an evaluator that never
  returned is attested as unavailable, and a root holding a leftover worktree or repository is removed

- `[ ]` Resume for an ended review and reduce return the line, "disclosure not recorded" where the receipt has no
  disclosure, and `arc review lane read` and `arc review pre-publication` return what they did

- `[ ]` A receipt without the member keeps both its digests, and no stored schema changes except through that member

- `[ ]` Both copies of the passages D11 names hold each point it lists and each rule D4 gives the caller, the
  package-project sync check passes, and none names a work unit, a planned change or "until"

- `[ ]` A new ADR records D12's decision and everything it covers

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration

---
