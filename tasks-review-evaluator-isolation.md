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

### `[x]` **1.1 The disclosure's shape and its label — D1, D2**

- _Goal:_ The same disclosure always gives the same label, and one that lacks an answer gives none.

- _Outcome:_ `core/evaluator-disclosure.ts` holds the returned schema, the complete one and `deriveEvaluatorLabel`, in
  the shape the notes settle (`notes-review-evaluator-isolation.md` § Disclosure shape). A note is refused anywhere the
  shape does not ask for one, and an evaluator's words are kept as written, since a stored value can be widened later
  and not narrowed.

### `[x]` **1.2 The receipt keeps the disclosure — D10**

- _Goal:_ A recorded result carries its disclosure, label and any acceptance on both storage routes, and every receipt
  written before this change reads and digests as it did.

- _Outcome:_ `RecordedEvaluatorDisclosureSchema` is the receipt's one optional member, and no other stored schema names
  it. The digests of a receipt without it are pinned as literals taken before the schema changed. The row this shape
  needs in the `state-storage` register was already there from planning. The review core bans runner vocabulary, and
  its test now admits `harness` as a disclosed origin alone.

### `[x]` **1.3 What `arc review local prepare` prints — D3**

- _Goal:_ An evaluator holding only ARC's printed text knows where to work, what to disclose and how to continue after a
  compaction, and its pointers to earlier fixes carry locations only.

- _Outcome:_ The three parts are one printed text, `policy/local-evaluator-instructions.ts`, appended to every form
  `localReviewerInstructions` returns. It gives the disclosure under the names attest reads, with a JSON example the
  complete schema accepts, and tells chunk, seam and aggregate evaluators which part of it each returns, since a chunked
  review has one instruction text.

### `[x]` **1.4 Attest stops, or records with the line — D5, D6, D7**

- _Goal:_ No complete result is recorded unless its disclosure is complete, its evaluator is not the author, and any
  separation failure carries the Owner's acceptance of that exact result on that prepared review.

    - `[x]` **1.4.a Existing tests disclose**
        - Every test that attests a complete result, in 21 files, sends `evaluatorDisclosure()` from the shared
          fixture, through `localReviewResult`, the delivery-position, candidate-lineage and fan-out helpers, or its own
          request. A temporary guard refusing an undisclosed complete result found none left in the unit, integration
          and affected end-to-end runs
        - Tests that build a receipt directly, or assert a schema's or envelope's exact shape, are unchanged

    - `[x]` **1.4.b Render the line**
        - `runtime/evaluator-disclosure-line.ts` renders one line for the evaluator and one for each contributor under
          its run, from a receipt or from a stopped result. An unanswered statement reads "not answered", a
          "cannot-say" one "cannot say", and a receipt without the member "disclosure not recorded"
        - `attested-current` carries `disclosureLine` from the first attest and from a replay on both routes; neither
          `stale-target` payload has one

    - `[x]` **1.4.c The three stops and the acceptance**
        - `runtime/local-attest-disclosure.ts` holds the check, the digest and what a receipt may keep; the stops'
          envelopes are `core/local-attest-stop-envelope.ts`. Each stop's payload names its `condition`, its
          `continuations` and the `disclosureLine`, and only `separation-failure` carries `resultDigest`
        - A disclosure the receipt cannot keep composes a receipt no recorded one equals, so a retry differing in it,
          an incomplete or unaccepted one included, is the existing conflicting replay on both routes, and a receipt
          recorded without the member still replays from a retry that sends none
        - An acceptance sent with an independent result is invalid input, as is one from anyone but the active local
          identity, which attest reads from the authority it already resolves

### `[x]` **1.5 One evaluator's review, through the built CLI — D5, D6, D7**

- _Goal:_ Every way a complete result from one evaluator can be recorded, stopped or turned away is shown by a run of
  the built CLI, on both storage routes.

- _Outcome:_ `e2e/review-evaluator-disclosure.e2e.test.ts` runs every scenario on both storage routes, sharing
  review-protocol's seeded work unit and requests through `helpers/review-protocol.ts`. After each stop and refusal it
  compares the operation, lane and receipt records with what prepare left, and checks the root is still there. The two
  reruns are separate cases, since recording one ends the pending review the other needs.

### `[x]` **1.6 One evaluator's review, end to end** — validate exit criterion at segment scope

- _Goal:_ The exit criterion holds through the built CLI on both storage routes.

- _Outcome:_ The exit criterion holds at `eabca6e0d3`, through the built CLI on both storage routes: one prepared review
  stops as `disclosure-missing`, `author-run` and `separation-failure` with nothing recorded, then records with the
  Owner's acceptance of the last stop's digest; another stops, and a fresh evaluator's run records under its own
  `reviewRunId`. The end-to-end file passed through `npm run test:file`, and `arc check segment` passed.

## **Phase 2:** Chunked reviews, every vehicle and the line on re-entry

_Purpose:_ Extend the settled contract to a review with several contributors, to the vehicles and later passes that
share attest, and to the two commands that read a recorded result back.

_Mode:_ `slice` — closes on a chunked review whose contributors govern its label, and on the line read back later.

_Exit criterion:_ A chunked review whose seam was handed the session's own summary stops as `separation-failure` showing
every contributor, and once accepted returns the same line from attest, resume and reduce.

### `[x]` **2.1 The three chunked checks — D4**

- _Goal:_ In a chunked review, every report of the pass that an evaluator names as assigned has its writer's disclosure,
  or nothing is recorded.

- _Outcome:_ `samePassDisclosureGaps` in `runtime/local-attest-disclosure.ts` runs once a disclosure has a label, so a
  missing answer still stops first; its failures stop as `disclosure-missing`, naming each one. Existing chunked attests
  send `chunkedEvaluatorDisclosure()`, an aggregate naming one chunk's report with that chunk listed: the fan-out
  harness picks it from the delivery admission's scope, and the extra-pass and delivery-position cases pass it.

### `[x]` **2.2 Resume and reduce return the line — D7**

- _Goal:_ A session that returns to a recorded local review can show the Owner the line without attesting again.

- _Outcome:_ Resume's `review-complete` and `respond-to-findings` require `disclosureLine`; reduce's `findings`,
  `settled` and `advisory-complete` take it as optional, since a frontline reduction shares those states and returns
  none, and every local reduction sets it. Both commands render the receipt's member with the renderer attest uses.

### `[x]` **2.3 A delivery member, a later pass and a retry — D4, D5, D6**

- _Goal:_ The check holds on every path that shares attest, with no vehicle exempt.

- _Outcome:_ A delivery-position e2e case stops a member's review whose brief carried a preferred fix as
  `separation-failure` through the built CLI, with no receipt and the review still pending. A complete successor,
  whole-target and chunked, given the earlier findings as assigned with no `samePassRunId` and `fix-locations`, records
  as independent with both in its line (`integration/local-attest-disclosure.test.ts`). The lost reply's replay on both
  routes is that file's existing replay case.

### `[x]` **2.4 A chunked review, through the built CLI — D4, D7**

- _Goal:_ A chunked review's stop, its acceptance and its line on re-entry are shown by one run of the built CLI.

- _Outcome:_ The scenario runs on both storage routes: two chunks and a seam that disclosed the session's own summary
  stop the aggregate's result as `separation-failure` with all three contributors shown and nothing recorded; with the
  Owner's acceptance it records, and attest, resume and reduce return the identical line. `prepareLocal` gained an
  optional scope for it.

### `[x]` **2.5 A chunked review, end to end** — validate exit criterion at segment scope

- _Goal:_ The exit criterion holds through the built CLI.

- _Outcome:_ The exit criterion holds at `5ad4a52236`, through the built CLI on both storage routes: a chunked review
  whose seam was handed the session's own summary stops as `separation-failure` showing both chunks and the seam, and
  once accepted returns one line from attest, resume and reduce. Both end-to-end files passed through
  `npm run test:file`, and `arc check segment` passed.

## **Phase 3:** The refusal in a review root

_Purpose:_ Stop ARC's own commands from handing an evaluator the author's state, wherever in a root they run. It shares
no code with the earlier phases, and it is the part that depends on the platform's paths and Git.

_Mode:_ `slice` — closes on an evaluator that compacts in a review root and is led back to its review.

_Exit criterion:_ In a root that `arc review local prepare` made, each harness's compaction hooks run with payloads,
every command they name is refused with the continuation, no author file is named, and the review is then attested from
the author's checkout and its root removed.

### `[x]` **3.1 Recognising a review root — D9**

- _Goal:_ A root is recognised from any directory inside it, and a command run elsewhere pays nothing for the check.

- _Outcome:_ `src/lib/local-review-root.ts` holds `LOCAL_REVIEW_ROOT_SEGMENTS` and `isLocalReviewRoot`, which matches
  the segments with either separator, makes its one Git call at the path through the operation id, and compares real
  paths with the drive letter folded. `createLocalReviewSourceDescriptor` and `releaseWithinLock` build the root from
  the same segments, whose first is named `ARC_STATE_DIRECTORY` so the command-surface check does not read them as an
  emitted command.

### `[x]` **3.2 Every command is refused in a root — D9**

- _Goal:_ Nothing an evaluator runs through `arc` in a root reads the store or names the author's files.

- _Outcome:_ `refuseLocalReviewRootCommand` is the first program-level `preAction` hook in `cli.ts`, so it runs before
  the dev-build guard, projection and every subcommand's own hooks, and reads no option. Its stderr text gives the
  condition and D9's continuation and never says the build is stale.

### `[x]` **3.3 Releasing a root removes what an evaluator left — D9**

- _Goal:_ A repository or worktree left inside a root never blocks the root's removal after attest has recorded.

- _Outcome:_ `releaseWithinLock` cleans with `git clean -ffdx`, so a repository or a worktree an evaluator left in the
  root no longer stops its removal; with either left there, attest through the built CLI records and the root is gone.
  The handler tests' scripted Git expects the new arguments.

### `[x]` **3.4 A compaction inside a root, through the hook scripts — D9**

- _Goal:_ ARC's unchanged hooks, run in a root, end with the evaluator told to continue its review.

- _Outcome:_ `session-start-compact.test.ts` (Claude Code) and `pre-compact-seed.test.ts` (Codex) drive the shipped
  scripts in a root the built CLI prepared, sharing `helpers/prepared-local-review.ts`; every case ends by attesting
  from the author's checkout and finding the root removed. The read-only case skips on Windows and when run as root.

### `[x]` **3.5 The refusal, end to end** — validate exit criterion at segment scope

- _Goal:_ The exit criterion holds on Linux, and recognition and release hold on Windows and macOS.

    - The hook cases from 3.4 and the root tests pass at `c4447164b8`, so the exit criterion holds on Linux.
    - `arc check segment` passed at `c4447164b8`.
    - On hosted macOS every recognition, refusal, release and hook test passes (dispatches 48798968079 and 48810968976).
      On hosted Windows recognition holds (the unit tests and the CLI's refusal in a root), and so does the release of a
      plain root (both hook tests) and of a root holding a repository. A root holding a worktree failed in `arc review
      local prepare` with Git's "Filename too long", the held Errand `8840001d`, also on `main`, so that release is not
      shown on Windows. Closed so, as approved on 2026-12-11; that Errand's proof shows it.

## **Phase 4:** The method text and the decision record

_Purpose:_ Tell the sessions that run local reviews what the commands now expect of them, and record the decision. Last,
so the text describes built behavior and is written once over the vocabulary `main` then uses.

_Mode:_ `layer` — closes on shipped text that gives the caller every rule the design assigns to it.

_Exit criterion:_ Each point D11 lists and each rule D4 gives the caller is found in both copies of the named passages,
and the ADR covers everything D12 lists.

_Design decisions:_ Each edit to a method or workflow is made in the package source and synced to `.arc/`, and none of
that text names a work unit, a planned change or "until". The ADR has no package copy.

### `[x]` **4.1 `code-review.md` — D6, D7, D8, D11**

- _Goal:_ A session following `code-review.md` relays every result itself, never settles a separation failure alone, and
  shows the Owner the line.

    - § Local operation: the evaluator starts in the returned root and returns its result and disclosure to the caller,
      which attests from its own checkout whatever the outcome; reports stay outside the root, found by `reviewRunId`;
      each of the three stops has its action, and a separation failure goes to the Owner as accept or rerun
    - The line is shown in the findings round, where `respond`'s report is emitted, and beside a clean result
    - Findings of a run that was not recorded take § Author check's standalone-report route once no review is in flight
      and no further pass is prepared
    - § Convergence: the Owner voids a run that counted, for what its line shows, by the additional complete pass

### `[x]` **4.2 The chunked pass and the report's shape — D4, D11**

- _Goal:_ A caller running a chunked review hands on reports as written, reruns exactly what a discarded report reached,
  and gives the aggregate every contributor's disclosure.

    - `code-review-standard.md` § Chunked local-carrier mode holds every contributor's disclosure, reports kept as
      `code-review` keeps any, and what the caller does when a contributor returns; `review-chunking.md` § Completeness
      and the seam holds unedited reports, the child-written summary sections a seam reads, and which reports a
      replaced report takes with it
    - `adversarial-review.md` gives a code review's report its optional `disclosure` and `summary` parts, each naming
      the run's `reviewRunId`, and hands `prior-findings` as reported. The file is over the read budget and may not
      grow, so § Exit gate's restatement of when `prior-findings` starts, which § Context provisioning holds, made room
    - "fresh non-author aggregate context" stays as `pr-lifecycle.test.ts` pins it

### `[x]` **4.3 `review-triage.md` and `session-recover.md` — D6, D9, D11**

- _Goal:_ A standalone report says which kind of unrecorded run it came from, and a session that reads the recovery
  workflow in a review root is sent back to its review.

    - `review-triage.md` names a standalone report as author self-review or one of the four kinds of unrecorded run,
      and any standalone report takes the author check's `(code review)` footer
    - `session-recover.md` carries the line after "report that and stop the same way", where a refused or failed audit
      leads; cleared through `naming-conventions`' session, which owns that file until its sweep lands

### `[x]` **4.4 The decision record — D12**

- _Goal:_ A later reader can learn from one ADR why a local review's evaluator is kept a non-author by placement,
  disclosure and refusal, and not by sealing it.

    - `adr-045-keep-local-evaluators-non-authors-by-disclosure.md`, `Proposed`, in `.arc/reference/adr/` only;
      ADR-044 is held by `naming-conventions`
    - Covers each point D12 lists, with the rejected alternatives in its Context, and cites ADR-036's tenth point with
      its 2026-12-01 amendment and ADR-029's division of review authority

## **Phase 5:** Verification

### `[ ]` **5.1 Complete verification** — load and follow `verify-design-unit.md`

- _Quality gates:_ The forced merge gate at `eac803011c` passed 23 checks, leaving 5 to CI. CI run `49342583763` at that
  head, dispatched with no diagnostic inputs, passed. The increment check passed.
- _Success criteria:_ 19 criteria: 19 met, criteria 2 and 13 with a Deviation note; the walk is in
  `notes-review-evaluator-isolation.md` § Verification. The independent pass, 1 of 2, and its two fix-check rounds found
  no critical or major finding: pass 1 had 5 fixed, 1 accepted and 1 rejected; round 1 had 4 fixed and 1 accepted; round
  2's 2 were fixed by cutting the text back, with no second pass.

---

## Success Criteria

- `[x]` In a review root, and in a directory, a worktree and a separate repository inside it, every command the spec's
  first criterion lists exits non-zero with the refusal and its continuation on stderr, nothing on stdout and no store
  read, while help and version output answer

- `[x]` A command outside a root's path shape starts no added Git process, and one in a checkout that only looks like a
  root starts exactly one and runs
    - **Deviation:** A path with two or more root shapes starts one confirming Git process per shape, so a genuine root
      beneath or overlapping a lookalike place is still found; a path with one shape starts exactly one
      (`notes-review-evaluator-isolation.md` § Verification, fix-check round 1).

- `[x]` With either harness's hooks driven by payloads in a root, every command they name is refused with the
  continuation and no author file is named; the Codex cases for a cleared marker, a missing clear script and a read-only
  primary checkout end as the spec's third criterion states

- `[x]` Prepare's instructions name the review root, the disclosure, the reference from each finding to its run and the
  continuation after a compaction, and a complete successor's pointers carry locations only

- `[x]` The label follows the first rule that applies, the worst contributor governs, and any missing or "cannot say"
  answer gives no label

- `[x]` An independent result that names a found report or a harness-loaded file is recorded with its disclosure and
  label, and the line names the file

- `[x]` `disclosure-missing`, `author-run` and `separation-failure` each leave no receipt, no state change and no lane
  attempt beyond the pending one, and only the last offers an acceptance

- `[x]` The Owner's acceptance records exactly the result it was given for, on the prepared review it was given for, and
  its findings reach the findings ask from the receipt; another review, another acceptor and a moved target are each
  turned away as the spec's eighth criterion states

- `[x]` A chunked review is recorded only when every report named as assigned from its pass has its writer's disclosure,
  and each chunked case of the spec's ninth criterion ends as stated

- `[x]` A later pass given earlier findings as reported and a list of fix locations counts, and its line shows both

- `[x]` After a stop, the same kind of evaluator attests on the same prepared review under a new `reviewRunId`, and
  another kind is refused until the review is cancelled and prepared again

- `[x]` A delivery member's separation failure stops at attest as a work unit's does

- `[x]` A repeated attest replays its receipt, a different disclosure is a conflicting replay, an evaluator that never
  returned is attested as unavailable, and a root holding a leftover worktree or repository is removed
    - **Deviation:** Shown on Linux and macOS. On hosted Windows, the release of a root holding a worktree is not shown:
      Git refuses the test fixture's deep path (held Errand `8840001d`), as approved at Task 3.5
      (`notes-review-evaluator-isolation.md` § Build context).

- `[x]` Resume for an ended review and reduce return the line, "disclosure not recorded" where the receipt has no
  disclosure, and `arc review lane read` and `arc review pre-publication` return what they did

- `[x]` A receipt without the member keeps both its digests, and no stored schema changes except through that member

- `[x]` Both copies of the passages D11 names hold each point it lists and each rule D4 gives the caller, the
  package-project sync check passes, and none names a work unit, a planned change or "until"

- `[x]` A new ADR records D12's decision and everything it covers

- `[x]` All quality gates pass (tests, linting, type checking)

- `[x]` Ready for integration

---
