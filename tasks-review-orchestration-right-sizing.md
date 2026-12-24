# Task List: Review Orchestration Right-Sizing

- **Design:** `spec-review-orchestration-right-sizing.md`

---

## **Phase 1:** The comparison and its starting points

_Purpose:_ Build the Git layer that decides whether a review carries to a moved head, and the pairs each kind of look
leaves behind, as functions over histories with every acceptance row as a test. It touches no file the frontline
lane's removal changes, so it is built first and does not wait for that removal. It proves the decisions and the
remedy each refusal carries; the commands that act on them are Tasks 2.2 and 2.5 (review entry, hosted settlement)
and 3.1 and 3.2 (the merge, accepted-stop routing).

_Mode:_ `layer` — closes on a settled comparison layer that decides every acceptance history as the design requires.

_Exit criterion:_ Every row of the design's acceptance tables (local reads, accepted stops, hosted reads) passes as a
test over a history built in a scratch repository, each row owned by one subtask, and the replacement-ref check
refuses a clone holding one and passes once it is removed.

### `[x]` **1.1 The comparison and the local-read histories — D1.3, D1.9, D1.10**

- _Goal:_ Given a starting point (a diff base and a head), an observed remote base tip and the current head, the CLI
  returns exactly one verdict — carries, a difference to read, a conflicted re-application with its paths, reconcile
  first, or could not run — derived fresh each time, with no verdict persisted and no new pair made.

    - `[x]` **1.1.a The five verdicts**
        - `compareReviewToHead` (`src/lib/git/review-comparison.ts`) checks history completeness, exact endpoints and
          one merge base, then returns `carries`, `difference` or `conflicted-reapplication` (both trees in order, the
          conflicted paths, both heads), `reconcile-first`, or `could-not-run` with a retry, a named repair or, for a
          caller-confirmed lost starting point, a new look or stop. An uncached probe
          (`readMergeTreeWriteTreeCapability`) tells an unsupported Git from a transient failure.

    - `[x]` **1.1.b The replacement-ref check**
        - `checkReplacementRefs` (`src/lib/git/replacement-refs.ts`) reads the injected command environment and
          lists refs with `git replace --list`, which also names packed and dangling symbolic replacement refs. It
          refuses with the remove or unset remedy, returns a retry for a failed or malformed listing, and passes on
          the next call after the repair. Tasks 2.2 and 3.1 wire it into command entry.

    - `[x]` **1.1.c The local-read verdicts**
        - `review-comparison-local-reads.test.ts` builds 33 scratch-repository histories with explicit pairs: every
          local-read row but the replacement-ref row (1.1.b) and the lagging-branch and base-moves-during-read rows
          (1.3.a), the rewrite row as five cases, and the hop-by-hop case. Each row gives its stated verdict.

- _Outcome:_ The comparison is a pure Git read with no stored verdict. Its read verdicts carry what Tasks 1.2, 2.3,
  3.1 and 5.3 consume: both tree IDs in order (re-applied, then would-land), the conflicted paths apart from them, and
  both heads.

### `[x]` **1.2 What a fresh read is given — D1.8**

- _Goal:_ A read the comparison calls for is given exactly the difference between the two would-land trees, with the
  commits since the last starting point as context and every conflicted path named, and a difference made only of
  never-reviewed paths carries.

    - `[x]` **1.2.a The read's input**
        - `buildReviewDifferenceInput` (`src/lib/git/review-read-input.ts`) gives a read the two trees in order, the
          starting head to the current head as context, and every conflicted path, with no path list.
          `buildLocalCompleteReviewInput` gives a complete pass the whole change from the admitted head's merge base,
          plus that difference where there is one. Every read-naming local-read and accepted-stop history asserts its
          exact name-status; the scratch-history builder moved to `__tests__/helpers/review-history.ts`.

    - `[x]` **1.2.b Never-reviewed paths carry**
        - `compareReviewToHead` takes an optional `treatmentContext`. A clean difference whose every path is exempt
          under `classifyPathTreatment`, listed with `--no-renames`, carries. A conflicted re-application never
          does, and a failed or malformed listing is a retry.

### `[x]` **1.3 The starting points a local read and an accepted stop leave — D1.4, D1.5, D1.10**

- _Goal:_ Each concluded local read and each accepted stop yields one pair whose diff base is the head's merge base
  with the observed remote tip, so the comparison from the latest pair decides the lagging-branch, hand-resolved and
  accepted-stop histories as required.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[x]` **1.3.a A concluded local read's pair**
        - `deriveLocalReadStartingPoint` (`src/lib/git/local-read-starting-point.ts`) credits the admitted head and
          its merge base with the tip observed at admission, only for a concluded code read given the input the
          comparison called for. Otherwise it names why: criteria, not concluded, input mismatch, or admission
          unavailable. `resolveReviewMergeBase` (`review-merge-base.ts`) checks history and endpoints first.

    - `[x]` **1.3.b An accepted stop's pair**
        - `deriveAcceptedStopStartingPoint` (`src/lib/git/accepted-stop-starting-point.ts`) offers the accepted head
          and its merge base with the ask's observed tip, or refuses with the base-merge or confirm-base remedy.
          `applyAcceptedStopFix` moves only the head. `compareAcceptedStopToHead` holds, ends owing a read or a
          complete pass, or ends with a new look or stop for a confirmed lost head; a retryable failure blocks
          without ending it. The proposed answer for a lost head matched the comparison's existing outcome.

### `[x]` **1.4 A hosted read's four conditions and its histories — D1.6, D1.9, D1.10**

- _Goal:_ Given a hosted request's observations and its completion's, the CLI decides not admitted, a refused
  completion, or a starting point by the four conditions, and credits the fourth-limit histories as required
  outcomes.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[x]` **1.4.a The four conditions over two observations**
        - `admitHostedReview` and `completeHostedReview` (`src/lib/git/hosted-review-starting-point.ts`) check
          history completeness, bind both observations to the request's exact head, and credit the request's merge
          base and named head where all four conditions hold. The fourth reuses the comparison with its exempt
          paths; the proposed answer on exempt paths matched the code.

    - `[x]` **1.4.b The three stops and their remedies**
        - The same module returns not admitted (no pass, nothing recorded, with retry, base-merge, confirm-base or
          local-read-or-stop remedies), a refused completion that counts its pass, or a completion not observed that
          keeps the request open. Built in 1.4.a's module, so the two land as one commit.

    - `[x]` **1.4.c The hosted-read histories**
        - `hosted-review-starting-point.test.ts` (integration) builds every hosted-read row from real observations
          at request and completion, the rewind row with and without a topic commit; the fourth-limit rows assert a
          credited pair and the stack-member rows take the admitted base as a parameter. The proposed plain forward
          base edit refuses the completion and blocks the next request, as proposed.

## **Phase 2:** The launch and head-bound review records

_Purpose:_ Bind review to the head through the launch, and take every look's diff base from the observed remote tip.
This phase opens the work that edits review-gate policy and runtime files the frontline lane's removal also edits, so
it starts from a base holding that removal and the launch kind's registration.

_Mode:_ `layer` through Phase 3 — closes on the head-bound records, closure and the comparison in force at
publication, the checkpoint and the merge, beside the Candidate checks Phase 4 removes.

### `[x]` **2.1 Start from the landed removal and the registered launch kind**

- _Goal:_ Phases 2 to 7 are built on a base holding the frontline lane's removal and the launch kind's registration,
  and every task in them names the code it will change as that code stands after the removal.

    - `[x]` **2.1.a Merge `main` holding both**
        - Merged `main` twice by `arc base merge`, as the Owner chose (notes § Execution): `f45e768a37` takes the
          removal (`main` at `8517356bc8`, after #1548), and `337420f130` takes the launch kind's registration (`main`
          at `9882ddf83e`, #1554). `arc check new-head` passed on each merged head.
        - The launch kind is `review/launch`, stored at `review/launch-<key>-<uid>.json`, keyed by the work item's id,
          machine-written, unhomed and create-only.

    - `[x]` **2.1.b Re-ground the remaining phases**
        - Phase 1 ends at `dd8c2e5fbb`. Its comparison API, from `compareReviewToHead` to `completeHostedReview`, is
          called only by its own modules under `src/lib/git/`; no review command calls it yet.
        - The `task-audit` method ran at full depth over each of Phases 2 to 7. Phases 2 and 3's findings, and Phase 4
          to 7's that change what those phases store or how they identify and order it, were folded into their tasks;
          a fix check over the folds cut seven of them back to the design and repaired four. Phases 4 to 7 re-check
          their other findings at entry (`notes-review-orchestration-right-sizing.md` § Task 2.1.b's re-audit and the
          sections after it).
        - Every proposed answer mapped to Phases 2 to 7 was checked; the interrupted launch's was refined.
        - Two findings went through `amend-design`: A1, a design change built in Task 5.R, and the archived owner's
          corrections, folded as derivation gaps.

### `[x]` **2.2 Admission from the observed remote tip, confirmation by the head — D1.4**

- _Goal:_ A local look's target takes its diff base from the remote base tip the admitting command observed, and
  confirming a read checks only the head's commit and tree, so a base move during a read never voids it.

- _Outcome:_ A local look reads the configured remote's base tip once per command from its remote-tracking ref
  (`readLocalReviewBaseTip`: `branch.<base>.remote`, else `origin`), with no fetch on the admission path, and passes it
  to checkout derivation, both pre-publication builders, the pass judgments and the Candidate correction proof; a
  missing ref refuses with a fetch-and-retry remedy. Replay reads the admitted target first, confirmation compares the
  head's commit and tree, and the review commands refuse replacement refs at entry. Response approval keeps a live
  base-context check of its own, which whole-target confirmation used to supply, and the stack's hosted checkout route
  keeps the local base. The e2e and integration fixtures push and fetch their base (`aa4d38dfab`).

### `[x]` **2.3 The launch record — D1.1, D1.2, D1.16**

- _Goal:_ One create-only launch record binds the head, the design parts, the task list's version and each success
  criterion's identity and mark, and names every look it admits and every read it skips with the reason, so nothing
  afterwards reads `HEAD` and a resuming session tells an owed read from a skipped one.

    - `[x]` **2.3.a A singleton's binding**
        - `ReviewEvidenceBindingSchema` gains a singleton binding naming the unit, its storage generation and the head
          (`src/lib/store/kinds/review/launch/binding.ts`), shared with the launch, which binds an Errand's head alone.
          Approval and its readers carry it through the native writer, and admission checks its producer's head,
          vehicle and generation. A performed singleton fix carries the complete fix response, checked as an Errand's
          is. Through Phase 3 a singleton's looks keep the Candidate's lane lineage and response path, and the Git
          common directory's wire shape keeps its fields.

    - `[x]` **2.3.b The launch binds the head and the criteria**
        - `arc review launch [input]` takes the last `arc review changeset resolve` result (with `forLaunch: true` it
          returns a launch basis: the vehicle, the owner's generation, the branch and, on a singleton, the artifact
          versions), a purpose (`criteria-walk` or `follow-up`), the marks and any after-publication fix answers, and
          refuses where the checkout's head or branch moved since, with sizing again or re-marking as the remedy.
        - The `review/launch` record (format 1, a fresh UUID key) holds the binding, the design parts, a layered pair
          included, the task list's version, each criterion's identity (locus, heading path, ordinal and the SHA-256
          of its text) with its mark, evidence pointer and named deviation, and the fix answers, with no publication
          link. Its writer finds the owner by the branch's link, an archived unit included; `listReviewLaunches`
          refuses an incomplete owner listing and orders launches by recorded instant, then key. The looks a launch
          names are Task 2.3.c's.

    - `[x]` **2.3.c Admitted, skipped and owed reads**
        - One allocator (`src/scripts/review-gate/core/review-pass-allocation.ts`, over the owner's claim inventory in
          `src/lib/store/kinds/review/launch/access.ts`) numbers a fresh look above every stored attempt of the owner,
          across lanes, lineages and earlier Candidate IDs, pending local attempts and hosted claims, at retry
          generation zero, and refuses an incomplete listing; a retry or a cancel's replacement keeps its pass and takes
          the next generation. The launch names each admitted look by a request digest of its own, apart from the local
          evaluator's request ID and the hosted admission ID, derived from fields the admission and ended outcome store,
          and records each skipped read with its reason, a code pass owed on the pull request with its sources, a
          criteria read's base tip and merge base, and a criteria fix witness (the pass, the fix IDs, the read's head,
          tip and merge base; one per fix). Local prepare admits under a launch, resumes one by its ID while the
          recorded head and tip hold, and supersedes it otherwise; an Errand with nothing run or owed records none.
        - The sites that convert between a logical pass and the completed count, each now taking the allocator's number
          and the completed count apart: the outcome counts (`counts.ts`, whose count-derived `nextLogicalPass` is
          removed); lane progress, supersession and local in-flight outcomes; local prepare, replay and launch
          admission; the retry contract and set rules; the policy driver and execution admission; policy evidence, the
          next pass and its handler context; the additional-pass and ceiling-override checks; local and hosted coverage
          selection; hosted request admission and the review handler; hosted reservation admission, discharge, support
          and next-pass context; the hosted terminal policy and native pass judgments and grants; status
          (`status-pass-failure.ts`, `status-errand.ts`, native Errand grants); the response
          (`respond-command.ts`, `respond-composition.ts`, the provisional assessment); conditional state validation;
          native conditional and approved-fix admission; native extra-pass input and reach; and the approved-fix
          decision's check and key (`decision/check.ts`, `decision/key.ts`), whose count-relative key reproduces older
          IDs. A delivery member and a record written before the launch keep their count-based reading. The live
          hosted request's wiring, its owner index and replay are Task 2.5's.

### `[x]` **2.4 Criteria pass records bound to their launch — D1.2, D1.16**

- _Goal:_ A criteria read's pass record takes its head, design parts, task-list version and criteria identities from
  the launch that bound them, names that launch, and is written at the first ask after the read returns, or after
  publication when it returns, so an edit or commit after the read is never recorded as read.

- _Outcome:_ A criteria pass record names its launch and takes the head, the design parts, a layered pair included,
  and the task list's version from it; two launches at one head stay apart, replaying the same approved result writes
  one record, and a bounded read of approved criteria fixes names the pass it reads and records under its own key with
  no over-cap approval (`54f71cb42e`). Older records and the recording path without a launch still work. The behaviors
  bound to an ask moved to the tasks that build the asks, which the current sequence does not have: writing the record
  at the look's shared ask, the act requiring it and the unfinished read to Task 5.1.a; the retry across recording,
  the verification task's close and publication, and the archive's refusal, to Task 6.2.b (the Owner, 2026-12-17,
  2:39 pm CT).

### `[x]` **2.5 Hosted request and completion observations — D1.6, D1.16**

- _Goal:_ A hosted request is admitted only on fresh observations that meet the four conditions, its completion is a
  starting point only when observed again after the receipt and still meeting them, and a replayed request on a
  singleton or an Errand is matched by the request ID its launch names.

    - `[x]` **2.5.a The request's observation**
        - `arc review hosted request` takes its launch as local prepare does (`launch` or `launchId`, refused on a
          delivery member; neither keeps today's route with no launch), observes the pull request and the base's
          remote-tracking tip, and derives the admission's diff base from that tip, on a fresh request and a resumed
          reservation alike. `admitHostedReview` runs under the lane and owner locks before anything is written; a
          request it refuses spends no pass and writes no launch entry, reservation or attempt, and returns typed exits
          (`hosted-request-refusal.ts`). The launch's hosted entry holds the admitted request the completion check takes
          (head, admitted base, the earlier pair, the observed tip, merge base and pull-request base) under the look's
          request ID. The earlier pair comes from the latest-standing-starting-point reader
          (`src/lib/store/kinds/review/launch/starting-point.ts`), over launched local reads for now. A lane held by a
          local review names its request and the attest and cancel exits. The unrelated-base remedy moved to
          `src/scripts/integration/spine-refusal.ts`.

    - `[x]` **2.5.b The completion's observation**
        - After the receipt, `arc review hosted await` reads the pull request's live head and base and the base's
          remote-tracking tip under the lane owner's admission lock, and checks them with `completeHostedReview`
          against the admitted request its launch holds (`hosted-completion-observation.ts`). The observations are
          sealed as the optional `completion` member of `HostedSealedResultSchema`, part of its identity, and a replay
          takes them; a result of today's shape, or a look with no launch, completes as before. A refused completion
          keeps its findings for disposal, spends exactly one pass and is charged to the ceiling once after a reload
          (`launch/access.ts`, `outcome/counts.ts`, `lane-progress.ts`), with null effective coverage, so no
          coverage, bar, discharge or new pair; the earlier pair and a held pass stand. One not observed keeps its
          request for an await-only retry. A credited hosted pair joins the starting-point reader.

    - `[x]` **2.5.c The owner index keys on the launch's request ID**
        - On a singleton and an Errand, `hosted-request-owner-index.ts` keys a launched request on its launch's request
          ID; a request with no launch and a delivery member keep the terms digest, and an exact retry replays from the
          launch's stored progress. The launch is written before the owner-index reservation, so an interruption there
          leaves a retry reference: an unreserved launch is reused at the same head and tip, and a moved tip takes a new
          launch. A launch's intent holds its logical pass in allocation (`in-flight-state-store.ts`), and fresh
          capacity reads only attempts a launch names, so a result from an older build neither discharges nor charges
          a launched request. Status, the response, the next policy action, the ceiling and the additional-pass grant
          read the logical pass apart from the completed count (`review-hosted-admission.e2e.test.ts`).

### `[x]` **2.6 What witnesses verification at a head — D1.2**

- _Goal:_ The checkpoint, publication and an Errand's merge read verification from what already exists at the head — the
  merge gate's evidence for the head's tree, the pull request's own checks for the head, and the closed verification
  task — and refuse rather than cite an earlier run or treat an empty check rollup as none required.
    - _Amended in:_ 2.R (A9)
    - _Amended in:_ 2.R2 (A10)

    - `[x]` **2.6.a The merge gate's evidence for the head's tree**
        - The checkpoint and publication run the merge gate at the head through its ordinary invocation, which reuses
          a pass for identical content, and count a passing result only where the checkout is at the head and its tree
          is the head's (`observeHeadMergeGate` in `src/lib/checks/head-merge-gate.ts`); otherwise they refuse, with
          committing or cleaning the checkout and running the gate again as the remedy. A gate with no checks declared,
          a failed gate and an unrun one are reported apart. The check runner loads only when the gate runs.

    - `[x]` **2.6.b The host's checks at the published head**
        - The checkpoint, an Errand's merge ask, its waiter and `arc errand merge` read one observation of the head's
          checks and never take an empty set as none required. The witness: the required-check rollup where it names
          checks, with configured contexts not yet reported read as pending, and named Actions rows bound to their
          linked run; otherwise each workflow's newest eligible run, a `pull_request` run in the repository, for the
          pull request and at its exact head, both in the run and its pull-request association. A push or a dispatch,
          diagnostic or not, never counts. A missing report gets one reread under the wait policy, then stays pending,
          and a clean base-only move keeps the run. A delivery member's review status reads its pull request's head and
          required checks directly, as before (`aa4d38dfab`).

    - `[x]` **2.6.c The closed verification task**
        - Publication and the checkpoint read the singleton's terminal Verification parent from its task-list record,
          the checkpoint through the branch's link so an archived unit's is found. The publication ask projects the
          close, the existing task-close verb performs it, and publication reads the closed record and holds its
          version through the write. A full Errand, and a planned delivery without a reservation, take no verification
          task. The fixtures that publish carry a closed terminal Verification phase (`aa4d38dfab`).

### `[x]` **2.R An empty rollup with no required status check reaches the ask — D1.2 (A9)**

- _Goal:_ Where ARC finds no required status check and no run reports for the head after the one reread, the
  checkpoint and an Errand's merge ask go ahead with a note that ARC found no required status check and this head's
  checks have not reported, and the merge accepts the approval given there at that exact head (A9).

- _Outcome:_ The one reread now ends in its own observation, `unreported / complete`, carrying the note
  (`HEAD_CHECKS_UNREPORTED_NOTE`, `checks-await.ts`): the checkpoint admits it beside `green`, `arc review status`
  settles an Errand's ask with it and the waiter completes on it, and both merges proceed at the approved head, stopping
  on a failed run or a moved head. A configured context that has not reported still reads `pending`, a failed policy read
  stays `unavailable`, and a delivery member never meets the state. The shipped text that dispatches on the waiter's
  states takes it in Tasks 7.2 and 7.3 (`notes-review-orchestration-right-sizing.md` § A9).

### `[x]` **2.R2 A required check counts each row the host lists for it — D1.2 (A10)**

- _Goal:_ Where the required-check rollup names a check, every row the host lists for it counts, whatever its trigger,
  except a row a newer run or attempt of the same workflow and trigger replaced; the check is pending only when no
  counting row is left, and green when every counting row passed (A10).

- _Outcome:_ On the published-head path, `countPublishedRequiredChecks` (`published-head-runs.ts`) counts each row
  the host lists for a required check: a row outside Actions, or one whose run is the newest of its workflow and trigger
  (its job in the newest attempt); a hand dispatch or a replaced row is left out, and an Actions row naming no run at
  the head still holds. One failed counting row fails the check, an unfinished one or none left keeps it pending. The
  empty rollup's fallback still reads only the pull request's own run, and a witness is carried only by that run.

## **Phase 3:** Closure, the accepted stop and the held pass

_Purpose:_ Put the comparison and closure in front of every act that publishes or lands, and give the Owner's two
standing decisions, an accepted stop and another complete pass, records that bind through movement.

_Exit criterion:_ Through the entry points of a singleton's publication, checkpoint and merge commands, and of a full
Errand's `arc review resolve` and `arc errand merge`: closure blocks an unfinished look and passes once it concludes;
the comparison carries a clean base move and orders a read of a base deletion at a fixed head, which reaches the
reviewer as the two-tree difference; an accepted stop given with fixes holds through those fixes and a clean base move
and ends on a difference; and an additional complete pass survives a fix commit and a new session. The Candidate checks
are still in place.

_Note:_ In Phases 2 and 3, a behavior an ask shows ("the ask says", "in the same ask") is built as the fact the ask
will show, stored or returned by its command and tested at the command's result. The ask shows it when the task that
builds that ask runs (Tasks 5.1.a, 5.2.a, 6.2.b and 7.2), which lists the content.

### `[x]` **3.1 Comparison and closure before publication and the merge — D1.3, D1.7**

- _Goal:_ Just before publication, at its ask and when it runs, and before the merge, at the checkpoint and in the
  merge command, the CLI computes the comparison against the tip observed then and reads closure by one rule, so no
  act publishes or lands with a look unfinished or a difference unread, and a read it orders can run.

    - `[x]` **3.1.a Closure by one rule**
        - One closure rule (`runtime/review-closure.ts`) reads only the looks a launch names; disclosure and pass
          numbering still read every stored attempt. It blocks a pending or unfinished look at any head, findings not
          disposed, an approved response not performed (a fix by its performance record, no fix at its approval), an
          approved fix's owed read, an unconsumed additional pass, and a pull-request read at the merge only.
          `review resolve`, pre-publication, `publish`, the checkpoint, `integrate merge` and `errand merge` read it
          and return its blockers and retired looks. A look at a head the change moved off is retired (`stale-target`
          where today's transition writes, by head mismatch for an ambiguous or index-only one), and a criteria read
          is unfinished until its pass record. A local result's confirmation is written by attest and resume after the
          last head check (`launch/local-confirmation.ts`); a head back at a look's commit makes it current again.
          Settlement keeps its existing routes. Test fixtures now name the launches behind the looks they seed; the
          hosted admission e2e's checkout fixture moved to a helper and its Errand conflict cases to their own file.

    - `[x]` **3.1.b The comparison at publication and the merge**
        - On the singleton and Errand paths the comparison (`runtime/standing-review-comparison.ts`, over the credited
          outcome `launch/starting-point.ts` now returns) decides carry and closure where the review proof and
          same-head base overlap did: pre-publication, publication, the checkpoint and merge, earlier-hosted retention,
          Errand status, next-pass admission and the Errand merge. The movement planner, the integration's final plans
          and a stack member's proof keep `analyzeBaseOverlap`. A carried Errand result is the preceding look for the
          driver and hosted admission. Both merge commands keep an approval through a base-only move and observe again
          after a host refusal or currentness requirement; a base deletion at an unmoved head stops the merge with the
          read as its continuation. The verdict is a command fact; no stored shape changed.

    - `[x]` **3.1.c One order for both terminal paths**
        - The checkpoint and the Errand merge return a blocked plan, then the reconcile, and compare and read closure
          only for a direct merge; `mergeIntegration` and `mergeErrand` plan again against the fetched base and
          compare at that plan's head and base before releasing the lock, a difference returning the read with the
          approval kept. An Errand's `arc review resolve` takes a typed `errandAct` (`push` or `merge`) and returns
          closure and the comparison against a freshly fetched base (`runtime/errand-act-closure.ts`); a hosted-only
          read defers at the push. Publication, the checkpoint and both merges refuse a replacement ref or a set
          `GIT_REPLACE_REF_BASE` at entry with the remedy and an exact retry. `composeCheckpointMovementPlan` is
          unchanged.

    - `[x]` **3.1.d The read the comparison orders**
        - A refusal with a code read owed names local prepare, which admits the comparison's order as its own
          next-pass basis, bound to the observed pair and input in the local launch (`runtime/local-ordered-read.ts`,
          `local-launch-admission.ts`), apart from a fix, a commit range or an open pass. The reader gets the
          two-tree difference, the commit endpoints and every conflicted path, a complete pass the whole change too,
          and pending and completed replay keep that input; a complete pass given neither is refused. A credited read
          leaves its admitted pair, a criteria read never does, and a comparison that cannot run blocks with its
          repair. Sizing and next-pass facts measure one union of changed and conflicted paths, a conflict-only path
          counting as one file.

### `[x]` **3.2 The Owner-accepted stop — D1.5, D1.11**

- _Goal:_ The Owner's accepted stop is one typed command and one record on every head-bound vehicle; it holds through
  the fixes it was given with and any movement that leaves what would land unchanged, ends on a difference, and reads
  as accepted risk, never as a clean result.

    - `[x]` **3.2.a The command and its record**
        - `arc review stop` offers the stop and records the Owner's answer as one create-only `accepted-stop` choice
          in `review/decision` (`decision/accepted-stop*.ts`, `runtime/review-stop-command.ts`). The offer binds the
          owner generation, vehicle, branch, observed base tip and its one clean merge base, the head and pass count,
          and the terms (fixes, withdrawals, a held pass); the answer adds what it covers and the reason verbatim and
          any after-publication fix answers. Its pair keeps the offered base and takes its head from a performed
          response or a criteria fix's witnessing launch. It releases review at zero passes through the driver; an
          attested failure at its head still blocks, and exempt or switched-off review is unchanged. On a singleton and
          a full Errand a hand-composed stop is refused with `arc review stop` as its remedy; a stack member keeps
          today's stop, and a boundary saved under an older stop keeps its exact replay. Closure reads the stop at its
          offered coordinates.

    - `[x]` **3.2.b What it survives and what ends it**
        - The stop binds the change's owner and reaches every head of it: each head is compared with its pair, whose
          head moves only by a performed response or a criteria fix's witnessing launch, so it holds through its fixes,
          a clean base move, an edit and its revert, and a Candidate's advance. A difference ends it, a hand-resolved
          base merge and an unmoved head included, with a stable difference key; it holds again where what would land
          matches, until a credited read ending after `decidedAt` replaces it. Its end owes a complete pass where no
          read stood before it, and a comparison that cannot run is a retry. Accepting it retires the exact pending
          look at its head under the lane locks (`review-closure-pending.ts`), a result recorded first standing; the
          driver, closure and the hosted reservation then read the stop, and a later hosted finding is not taken in. A
          hosted request's terminal failure no longer blocks a stop that holds, in resolve and status (Task 5.5's
          bullet for the stop, built here; see the notes).

    - `[x]` **3.2.c What it covers**
        - A fix the stop covers is performed with its read skipped as accepted risk, and the stop's record takes the
          identities of the criteria its fixes' launches bound (`unconfirmedCriteria`); marks are kept and the gates,
          checks and host refusals still hold. An approved fix not withdrawn stays owed. A code-fix withdrawal names
          its whole approved set: a split is refused at offer and accept, naming `arc review respond`'s supersession
          and a fresh offer, and a withdrawn set's performance is refused; a criteria fix is withdrawn per finding. The
          stop, resolve, status, publication, the checkpoint and both merges report accepted risk with the Owner's
          reason and pass count, that a later hosted finding is not taken in, and that another pass can be taken.

### `[x]` **3.3 An additional complete pass held by the change — D1.12**

- _Goal:_ The Owner's choice of another complete pass is stored at the ask that takes it and held by the change across
  heads, so publication and the merge refuse past it until a complete pass concludes at the head then current or a
  stop names it.
    - _Amended in:_ 6.6.R (A11)

- _Outcome:_ The Owner's choice is a `held-additional-pass` choice in `review/decision`
  (`decision/held-additional-pass.ts`), recorded through the existing additional-pass authorization with the basis it
  follows: the latest standing producer, or the accepted stop that closed the lane with none after it, at zero passes
  included. It binds the change's owner, so every head reads it, after a fix commit, a new session and a reopen; a
  repeated choice coalesces into an outstanding hold, and after release a same-basis choice replays it and a newer basis
  starts the next generation. A complete local or hosted launch names it, and only that launch's complete pass
  concluded at the head then current discharges it (a local receipt confirmed at its head, a hosted completion's sealed
  observations), or a stop naming it; a fix's read, another launch, a refused or failed hosted completion, a stale
  attempt and a cancelled dispatch leave it. Closure refuses past it; a pull-request-only hold lets publication and the
  Errand's push go and refuses the merge. Under `incremental` routing the driver takes a complete pass past a proved
  chain, and after a stop retired a pending hosted request, only a review reported at or after the new request concludes
  it. The basis rule is in the notes.

### `[x]` **3.4 Criteria marks across a fix, a moved head and an amended design — D1.2, D1.13**

- _Goal:_ The author re-marks every criterion, each a mark, one evidence pointer and any named deviation, exactly where
  the design calls for it, each re-marking witnessed by a new launch, and an amended design part at a fixed head voids
  exactly the marks and criteria-read results that read its old text.

    - `[x]` **3.4.a Re-marking at a moved head**
        - A launch at a moved head returns and records how the marks stand (`criteriaMarking`), every criterion or
          none: where the comparison carries and no fix's read runs, the marks carry and the gates run at the new head;
          a read of the difference, local or hosted, or a criteria-only fix's bounded read under a code carry binds the
          earlier marks and owes every mark after it; where no read can run, every criterion is re-marked at once. A
          `marks-only` launch witnesses the re-marking (`review-launch-marks.ts`): it checks the head and every
          criterion's mark, evidence pointer and any deviation, admits no look, takes no pass and requests no gate run,
          and resumes the missing step after a restart or a second head move. A stop given with fixes re-marks none and
          says the marks are accepted unconfirmed. An Errand's launch carries no marks.

    - `[x]` **3.4.b An amended design part at a fixed head**
        - A launch at the same head compares the task list and design parts it binds with those the latest prior launch
          bound, by heading path, ordinal, locus and digest plus the amendment log's supersession references, and voids
          the marks and criteria-read slices of each criterion new, changed, moved or superseded
          (`review-launch-amendment.ts`); a missing version or an ambiguous reference refuses. A criteria read bounded to
          that set runs under the new launch; where none can run, the result says the author's marks are the only
          check and the recorder refuses a pass for the skipped read. The code pass and its findings stand, and the
          result names the design versions it was given (`review-launch-earlier-code.ts`). No stored shape changed.

### `[x]` **3.5 A hand-resolved base merge read before its push — D1.14**

- _Goal:_ A base conflict resolved by hand is committed, compared and read with its conflicted paths named before it
  is pushed, and its resolution and the alternatives set aside are disclosed at the stop that follows.

    - `[x]` **3.5.a A local read accepts a head ahead of the remote**
        - A local read accepts a head proven ahead by Git ancestry from the branch's live remote head, or from the
          matching open pull request's head where the remote ref is absent (`change-request.ts`); a visible
          non-ancestor wins over an older pull-request ancestor. `resolveReviewStatus` returns a local-only status with
          no host action (`status-local-read.ts`), an awaiting-merge Errand's claim is selected by branch and
          repository, and `resolveLocalPolicyTarget` admits the advance without a push remedy. A diverged, unrelated or
          foreign head, or another claim, repository or base, is refused naming the mismatch. Hosted admission and
          settlement keep their own head checks. Where the comparison carries, status returns `localReadRequired:
          false`.

    - `[x]` **3.5.b The Errand's conflict continuation**
        - An Errand's base conflict, at planning or in an ordinary reconcile, keeps Git's merge in progress and records
          its exact heads and paths in the worktree's Git directory (`errand-base-reconcile.ts`); the standalone
          `arc base merge` still aborts. The continue takes the commit made by hand once its parents are the Errand head
          and the pinned base, refusing a premature or wrong-parent one with a retry, and compares it with the standing
          pair (`errand-base-review.ts`): a clean carry owes no read, otherwise the local read is given the change, the
          two-tree difference and every conflicted path. With no local reader it returns a push under the interlock, then
          a complete hosted request where admitted, or an accepted-stop offer. The `run-errand` text is Task 7.2's.

### `[x]` **3.6 The head-bound model on the shipped sequence** — validate exit criterion at segment scope

- _Goal:_ The exit criterion is shown on this phase's build through the commands it names.

- _Outcome:_ Shown on both vehicles (`singleton-review-closure.e2e.test.ts`, `errand-review-closure.e2e.test.ts`)
  through a singleton's pre-publication, active and resumed publish, checkpoint and merge, and a full Errand's
  `arc review resolve` (`push`, `merge`) and `arc errand merge`, each act with a positive control and each scenario with
  a falsifying control: closure blocks a pending look and clears once it concludes; a clean base move carries and a base
  deletion at a fixed head orders a read given the two-tree difference holding it; a stop given with a fix holds through
  it and a clean move as accepted risk and ends on the deletion; a held complete pass survives a fix commit and a fresh
  process until its pass concludes; a changed Candidate still refuses publication. Where a singleton's act still refused
  once closure cleared, a Candidate check did: the claim's readiness refresh, and under `full-final` the complete pass
  today's bar takes after a read of the difference (the notes hold the first run's red, read as no amendment, and the
  `incremental` case). `arc check segment`: 10 passed, 5 reused, 8 not selected, beside Phase 2's `arc check pre-push`:
  9 passed, 9 reused, 2 not selected. Chunk 1A's build is the closing commit, `4a30f834c5`.

## **Phase 4:** The Candidate leaves the singleton and Errand paths

_Purpose:_ Remove the Candidate record, its stored selections and its proof from the singleton and Errand paths,
make older records history, and end in-flight review state with its unit, leaving a stack member as it is.

_Mode:_ `layer` — closes on the head-bound model as the only model a singleton or an Errand uses, with a stack member
unchanged.

_Exit criterion:_ A scripted CLI landing of a singleton and of an Errand creates and reads no Candidate record and runs
no `arc attest`; a stack member's tests pass unmodified; the counting test passes on every vehicle; and teardown or an
Errand's close clears the unit's in-flight review state. The landing through the shipped workflows is Phase 7's exit.

### `[x]` **4.1 Stored selections, Candidate refusals and the Candidate proof leave both paths — D1.15, D1.16**

- _Goal:_ A singleton's and an Errand's paths record no applicability selection, raise no refusal that exists only for
  the Candidate, run no `arc attest` or Candidate pre-publication composition, and use the comparison where the
  Candidate proof was, while a stack member keeps every one of them.

    - `[x]` **4.1.a Inventory the Candidate-naming tests**
        - 352 test files and fixtures name Candidate state at `4a30f834c5`. 106 hold singleton or Errand cases, 90
          mainly and 16 in part; 57 test a stack member or a private delivery plan, 36 the record's own modules, and
          163 name it in passing. Six test shared projections that name no vehicle, and the task that reaches each
          settles it. 11 of the 106 run only on the in-repo store, which keeps its Candidate, so at most 95 files
          change: the build's answer to the design's open question. A file outside the search that named the 352 is
          unclassed, and the build that meets one classifies it first.

    - `[x]` **4.1.b The applicability selections**
        - `arc candidate applicability resolve` refuses a singleton and an Errand before any Candidate read
          (`checkApplicabilityVehicle` in `src/handlers/candidate.ts`): both request families, an owned or a completed
          unit, a reused name, a replay, and a batch with one wrong member, each tested with Candidate reads trapped and
          each remedy run. Status on a singleton shows the comparison and pre-publication where it offered the choices.
          Stack members, units with a private plan and the in-repo store keep the command and its offers.

    - `[x]` **4.1.c A singleton's publication boundary without a Candidate**
        - A singleton's boundary takes version three (`integration-boundary/singleton.ts`), told apart by content: the
          owner, the head and one readiness digest, at `review-pending`, `publication-ready` or `publication-claimed`.
          Pre-publication writes it (`review-pre-publication-singleton.ts`); publication claims and replays it after
          closure and the comparison; the store's write guard derives the same digest (`readiness.ts`) from the
          launches, outcomes, evidence, its selected root, decisions and criteria passes; status, recovery and reopen
          read it. Looks and fixes use the unit's head-bound lineage and binding. An older published or Shipped boundary
          upgrades on a bare pre-publication, and a saved older replay stays until Task 4.1.e. `arc rename` refuses a unit
          with a recorded boundary, as it refused one with a Candidate.

    - `[x]` **4.1.d The checkpoint's refusals**
        - The checkpoint picks the vehicle first and reads no Candidate for a singleton on either route: closure answers
          a moved head or an unread fix, and a stale or older boundary names pre-publication. Its ready result and
          approval bind the head, the base, the credited look, the merge gate's tree and the closed Verification task,
          and the handle, its contents unchanged, is issued only after the boundary's version and the readiness digest
          are read again under the admission lock. Settlement composes from the responses to the looks the unit's
          launches name. The Errand merge decides on closure and the comparison alone, its judgment and fresh-approval
          results gone. A private plan's refresh and the in-repo staged commit are tested as they were.

    - `[x]` **4.1.e A singleton's commands**
        - `arc attest` on a singleton refuses, in all three forms, before it collects a subject, and names
          pre-publication; only a private plan's unit and the in-repo store reach `runAttest`. A singleton's saved
          Candidate-era replay ends here: an older boundary, with or without its token, composes the fresh route,
          nothing it carries binds the new review, and every other command on one names pre-publication. A redo is
          driven through to the merge with the older records still readable. `arc attest` also staged a singleton's
          design review copy, which Task 6.2.a's publication takes over. The shipped workflows still name `arc attest`
          until Tasks 6.4 and 7.1.

    - `[x]` **4.1.f The Candidate proof leaves both paths**
        - `projectGitCandidateApplicability` has two callers left, the selection command and
          `git-candidate-effective-target.ts`, and only a private plan's unit, a stack member or the in-repo store
          reaches either. An Errand's carry is separate from the stored selections, and no Errand ever wrote one:
          off-branch its status, the driver and hosted admission carry by Task 3.1.b's standing comparison, crediting
          the original look at its own head, and an older look with no such comparison does not carry. The older diff
          and overlap proof (`readLegacyCarryProof`) serves the in-repo store alone.

    - `[x]` **4.1.g The scripted landing with no Candidate**
        - A singleton and a full Errand land through the built CLI from local review to the merge, once with no
          Candidate stored and once with an older one, and an older boundary on the singleton, left byte-identical. A
          watcher in each command's process (`watchCandidate` in `__tests__/helpers/review-closure-e2e.ts`) fails the
          test on any store request for a Candidate or any Candidate-only remedy printed. The same scripts drive base
          adopting and reverting reviewed content at an unchanged head, a hand-resolved conflict with a path outside the
          hunks, two carries in a row, findings all declined or deferred, and a clean look at the ceiling. They needed
          no source change.

- _Outcome:_ On a singleton and an Errand no command asks the store for a Candidate, prints a remedy that needs one or
  runs `arc attest`; a stack member, a unit with a private plan and the in-repo store keep it whole. The store's general
  listings still load every record they pass over, an older Candidate included, before they narrow by kind.

### `[x]` **4.2 Older records read as history — D1.16**

- _Goal:_ On a singleton and an Errand only looks a launch names count, older passes, stops, approvals and
  additional-pass decisions bind nothing, a unit mid-review redoes its review with nothing it was shown dropped
  unseen, and a stack member reads and writes every shape it does today.

    - `[x]` **4.2.a A look counts only where a launch names it**
        - One gate, `usesLaunchedReviewAuthority`, says whether a change takes its review authority from launches: a
          singleton and a full Errand do, a stack member and an in-repository store don't. Behind it an older
          additional-pass decision no longer sets the next pass, by lookup or by key; `respond` and hosted settlement
          refuse an older approval and name a fresh review; a stop offer names only a current held pass; and an older
          hosted failure no longer blocks status.

    - `[x]` **4.2.b A unit mid-review when this lands**
        - An older cancelled look blocks nothing, and nothing needed ending in place. The refusal for a pending look now
          gives the command that ends it and its input: for a local one the attest, or the cancel with its exact
          operation; for a hosted one the await.

    - `[x]` **4.2.c The changed shapes read by an older build**
        - `main`'s build at `cdb4fe860e` read each new shape, written through the real commands. Another unit's older
          checkout is unaffected, its sweep reads a singleton's new in-flight record and leaves it alone, and a launch
          is read with the projection ready. A new boundary refuses with updating the CLI as the remedy. A new decision
          choice or a singleton's evidence stops the unit's own review commands with advice to repair the entry, which
          stays (A4). Method and results: `notes-review-orchestration-right-sizing.md` § Phase 4's entry re-check. Task
          5.5 repeats the run over Phase 5's shapes, a hosted completion's observations and a criteria pass record's
          launch.

    - `[x]` **4.2.d A stack member across the upgrade**
        - No change was needed. The scoped settlement, the retired frontline record's original digest and its refusal as
          live work were already tested; the normal response is now refused on that record too.

- _Outcome:_ The 24 new cases drive the built CLI (`review-older-history.e2e.test.ts`). One case is left and untested:
  an older hosted request whose process died after it was admitted and before its provider answered has no handle for
  the await its refusal names. See `notes-review-orchestration-right-sizing.md` § Phase 4's entry re-check.

### `[x]` **4.3 Readers that read each fact once — D1.17**

- _Goal:_ Every command on every vehicle resolves the Git common directory once and reads each exact-head fact once
  within a lock scope and between fetches, and reads afresh the base tip, the head and the hosted observations the
  design depends on.

    - `[x]` **4.3.a List the common-directory sites**
        - Every review and landing site takes the common directory from the command's one publisher for that checkout:
          sizing, the local and hosted verbs, both lock helpers, source materialization and release, delivery lookups,
          publication, the checkpoint and both merges. Two keep their own: the cleanup at teardown and at an Errand's
          close or abandon, and the import seal's probe for a writer with no checkout path.
        - Launch, outcome, evidence and decision listings go through the command's store. In-flight records, receipts,
          source descriptors and hosted-request entries are files in the common directory and are always read live.

    - `[x]` **4.3.b One read per fact**
        - `ReviewCommandReads` (`src/scripts/review-gate/runtime/command-reads.ts`) gives each checkout a command touches
          one store handle, publisher, identity and Git reader, and closes them on every exit. Both review lock helpers
          and a fetch end what was read before and keep reads live until they settle.
        - `ReviewGitReadSession` (`src/lib/git/review-read-session.ts`) reuses only a question whose every object is a
          full ID, keyed on the repository, the arguments, the options and the environment, with the Git version, the
          common directory and the identity. A failed answer, a diff, a `merge-tree` or a moving ref is never kept.
        - `arc review resolve`, `respond`, `lane read` and the discharge reader held one base tip for the whole command,
          so a tip read before a lock was served under it. They read it at each use now. Preparation, and
          pre-publication for a stack member, keep one observation.

- _Outcome:_ A singleton's and an Errand's clean landing start 1,310 Git processes instead of 2,092, and 740 repeat an
  earlier one instead of 1,530. The rest are live reads under a lock, movement checks, and the projection's own.

    - `review-read-counts.e2e.test.ts` counts them over a singleton, an Errand and a stack member from linked worktrees.
      It runs the commands with `--skip-projection`, whose reads belong to no review command.

### `[x]` **4.4 In-flight review state ends with its unit — D1.18**

- _Goal:_ At `arc teardown` and an Errand's `arc errand close` or `abandon`, the unit's in-flight review state and its
  hosted-request owner entries leave the clone's Git common directory, as do archived owners' ended records, without
  taking another owner's pending look, a live or unreadable owner's records, or a source another live review holds.

- _Outcome:_ `cleanTerminalReview` runs after the last refusal in `runStoreTeardown`, so abandon and decompose take it,
  after a full Errand's retirement at close or abandon, and on both of a partial Errand's successful exits. It ends the
  unit's own pending looks, then removes its in-flight records, hosted-request entries and the sources only they name,
  and every archived owner's ended ones. A5 leaves out the formats unused since the store cutover.

    - Each removal needs the exact owner and a durable ending, or no admission at all, read under the lock that admits
      to the record; anything else stays, and the unit's own is reported in one line. A failure never changes the
      terminal act.
    - Abandoning or decomposing a design unit leaves its own pending look, since the store takes no new outcome once the
      unit's records are history (won't fix).
    - On a copy of this clone's state the first run removed 359 of 370 in-flight records in 24 s and the next took 0.2
      s: `notes-review-orchestration-right-sizing.md` § Phase 4's entry re-check.

## **Phase 5:** One ask per look and a lane that ends by itself

_Purpose:_ Give the review lane its new behavior: both reads by default, the read-source rule for every read, one ask
per look carrying everything after the fixes, a fresh read per fix, and a lane that ends on its bar. Each change to
code a stack member shares states the singleton's and the full Errand's behavior and keeps the stack's branch.

_Mode:_ `slice` through Phase 7 — closes on a landing that runs end to end on each vehicle through the two workflows,
with the CLI carrying every step between asks.

### `[x]` **5.1 The reads and the read-source rule — D2.2**

- _Goal:_ After the launch, the criteria read and the code pass read the same head and share one ask; each later
  read goes to a local source that can run, else a complete hosted pass where the vehicle has a pull request and its
  request is admitted, else only an accepted stop; and a review under way when the source list is emptied holds.

    - `[x]` **5.1.a Where the code pass runs**
        - Most of it stood from Tasks 2.3 to 3.4: the criteria read by default with its skip and the walk named as the
          only check, code review off, a hosted first pass on the pull request, a routed review with no reader held for
          an accepted stop, and an unrecorded criteria read kept open. Added: a hosted look's await and replay say
          whether its admitted comparison held the design copy (`reviewCopyInDiff`: held, not held, could not be read);
          a chunked pass that cannot run names its exits (`chunkedCodeRead`) instead of falling to a hosted source; host
          discovery pinned at the local target.

    - `[x]` **5.1.b Which reader performs each read**
        - One rule picks every later read's reader on a singleton and a full Errand (`selectLaterReviewSource`): a local
          source that can run, else a whole-target complete hosted pass where there is a pull request, else only an
          accepted stop. It ignores which source ran first and the list's order, and the session states a local reader
          that cannot run (`--local-code-reader-unavailable`, as at a launch). Resolve, local prepare, the lane read,
          status, closure, hosted admission (re-checked under its lock) and the Errand conflict review all use it; the
          refusals for a missing local source stay on stack paths only.

    - `[x]` **5.1.c A review under way when the source list is emptied**
        - Closure and both Errand acts already read launches, not the list. Added: an Errand's status reports a look open
          at the exact head (`routedObligation.openLook`: pending, undisposed or unperformed) apart from review owed, and
          stops there instead of running review.

- _Outcome:_ Each fact Task 5.2 will show is a typed member of the command that returns it, listed in
  `notes-review-orchestration-right-sizing.md` § Task 5.1 as built. `validateConfiguredAttempts` and the empty-list
  branch are untouched, so `local-review-default` needs no word.

### `[x]` **5.2 One ask per look — D2.5**

- _Goal:_ Each look that leaves something to decide ends in one ask carrying its dispositions, what follows the fixes,
  any stop's base and cost, each cancel and each local code read's disclosure line, and a later ask arises only on the
  reasons the design names.

    - `[x]` **5.2.a What the ask carries**
        - `arc review respond`'s first call is the look's ask. Beside the code read's dispositions it carries the
          criteria read's (`criteria`), counted apart; each code fix's reader (`provisionalPassAssessment.fixReader`),
          `laneOffer` and the ceiling choice; closure's `cancelled` and `codeBar`; the stop's offer with its base and
          foregone reads, and for proposed criteria fixes `stopUnconfirmedCriteria` and `stopPreview`; the questions
          after publication for each fix; the local result's existing disclosure line, and a separation failure to
          accept or rerun (`pendingLocalAttestation`); and after a same-head amendment `earlierCodePasses` and
          `reviewCopyInDiff`, naming what the code pass was given and never a design handout.

    - `[x]` **5.2.b Identities and grouping**
        - The ask has `reference`, `revision` and `groups`, each finding by its stable ID and read, and cites an earlier
          look's finding by its producer (`earlierFindings`). A one-disposition edit revises it; a reply to an earlier
          revision, or after a ceiling option changes, is refused and the reissued ask answers. A joint reply answers
          every group, records the criteria read through its recorder and then the code approval, and releases the
          fixes once, recovering after either write; a look whose only findings are the criteria read's is a source
          of its own (`source.kind: "criteria"`).

    - `[x]` **5.2.c When an ask is raised again**
        - A refused hosted completion carries its ceiling choice across a resume. A lost fix reader reopens the ask
          only when its replacement is a complete hosted pass or a stop (`laterRead`), and the one replacement on the
          same terms raises none. Growth past approval, an unresolved finding, a new finding and ambiguous hosted
          delivery keep the tests that already showed them.

    - `[x]` **5.2.d The review terms shown once**
        - `arc review resolve -` returns `reviewTerms`: the configured sources in order, the Class's standard review
          terms, the reads a look gets and a fresh read for each approved fix, with the ceiling in `passBudget`.

- _Outcome:_ A code-only reply is refused while the look's criteria result awaits its record. The revision is derived
  from the offer and stores nothing, so a reply sent with the earlier draft it answered is not caught. No stored shape
  changed (`notes-review-orchestration-right-sizing.md` § Task 5.2, first round).

### `[x]` **5.3 Fixes and their reads — D2.6**

- _Goal:_ Every approved fix gets the read the comparison calls for under the review terms, with no verification
  scope per fix, a performed fix keeps its approved target's diff base, and a fix that grows stops with the Owner's
  four choices.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[x]` **5.3.a The fix's read**
        - A performed fix's local read is admitted at once under the review terms: it is given the comparison's two
          trees, and its brief names only the approved repairs it covers, minor ones with their own IDs, and asks for
          findings on what it was given. Each earlier read in the chain still has to be proved exactly, so a missing or
          mismatched middle read refuses. A repair that did not hold is a new finding citing the original through the
          response's existing `verificationRefs`. Shown on a full Errand: a minor-only fix under `full-final`, two
          disjoint repairs closing on the original complete pass, a code fix base already holds carrying.

    - `[x]` **5.3.b Scope and base of a performed fix**
        - No scope is proposed or approved for a fix on a singleton or a full Errand; one sent is refused. The verified
          fix carries the JSON `arc check` printed (`verifiedFix.checkResult`), accepted only from an automatic request,
          not a dry run or a named one, for the fix head's exact tree, with every enforcement check passed, reused or
          not applying, and stored as one reference naming the form and the tree. The remedy for a missing, failed or
          other tree's result is `arc check new-head --from <approved head> --json`, then the same response. The
          performed target keeps the approved diff base; one code set has one performance however many commits it took.
          Older records and stack members keep the scope: a type narrowing only in the two delivery consumers.

    - `[x]` **5.3.c A fix that grows**
        - Each answer to a fix that grows past its approval has a route. Before the fix is recorded, the wider fix is
          approved by supersession, which carries no grant of the earlier set, and rejected or deferred growth is taken
          out before the commit. After it, the approval and its one performed response stand: the growth comes out in
          a further commit, a fix's read whose comparison starts at the fix's producer counts at that later head, and a
          read that already ran over the grown tree leaves the further commit to the next look. `arc errand promote`
          now takes a full Errand whose pull request is open or merging: it reads that pull request first, stops on
          an open one with its close command and the retry, and names the one it found closed. Promotion ends the
          Errand's review: the unit reads only its own records, and fixes approved but not made are each kept as the
          unit's work or withdrawn (`--keep-fixes`, `--withdraw-fixes`).

### `[x]` **5.4 What ends a review lane — D2.7**

- _Goal:_ A lane ends by itself when a complete pass has no critical or major code finding and its fixes' reads are
  clean; at the last allowed pass the ask offers only what can run and count; the Owner sees one counter; and one
  cause drawing findings in three consecutive looks stops.
    - _Amended in:_ 5.R2 (A6)

    - `[x]` **5.4.a The bar and the ceiling**
        - The bar is the code pass's critical and major findings as verified at source, on the latest credited complete
          pass and the reads concluded since, a clean ordered read of a difference included; criteria findings never
          count. A met bar ends the lane at any ceiling position, and the earlier complete pass stands at the moved
          head, so a singleton publishes and an Errand's acts release with no further pass or coverage ask. Under
          `full-final` a verified major missed below the ceiling, fixed, deferred or rejected, offers another complete
          pass or a stop. The offer is typed on the proposal and on resolve (`laneOffer`: counts, runnable complete
          sources with any override, the stop, closing on local fix reads), with closure's `codeBar`. A refused hosted
          completion goes to a fresh read or the ceiling choice, never `select-coverage`.

    - `[x]` **5.4.b One counter and the recurrence stop**
        - One counter, complete passes a launch names against the ceiling: respond's position and forecast,
          `review lane read`'s facts (a charged look adds `completePassOrdinal`), resolve's `passBudget` and status's
          `completePasses` and `passCeiling`. Resolve and status drop the separate concluded-look count from their
          output; the driver's inputs, approval bindings and stored boundaries keep their numbers. The next-pass facts
          add `recurrenceStops` (the cause, its three looks and their verified findings) and `materialOccurrences`, and
          the proposal's assessment carries the stops at the third look's own ask. The Owner's restart is the
          approval's optional `restartCause`, read across superseded approvals. A look in which a cause carries no key
          ends its streak, and the session counts what it recognizes there (`notes-review-orchestration-right-sizing.md`
          § Task 5.4.b as built).

### `[x]` **5.5 A local review cancelled before a result — D2.8**

- _Goal:_ A cancel marks its attempt with a decision written before the ended outcome, so the attempt blocks neither
  another source nor an accepted stop, its approval stays good for one replacement on unchanged terms, and any
  attestation after the mark is refused, while an attested `failed` run still blocks and a hosted terminal failure
  no longer blocks a stop.

- _Outcome:_ A cancel writes a `local-dispatch-cancelled` choice in `review/decision` for the exact launch before the
  ended outcome, which keeps its shape; on a singleton and an Errand the policy driver, closure, the accepted stop and
  status read it, and a stack member keeps today's cancel. Attest, prepare, resume and reduce refuse a marked look and
  name the cancel to finish; cancel reports its outcome and the source release apart (`finish-cancel` when the release
  is left). The approval admits one replacement on the terms `conditional-retry-contract.ts` compares; once that is
  cancelled too, both refusals name an Owner-accepted stop at that head, or a new head where a fresh approval has its
  own key, and nothing renews the spent approval. After a hosted terminal failure, status offers the accepted stop
  (`stopRemedy`) beside the new-head remedy, with a held pass by its key (`notes-review-orchestration-right-sizing.md`
  § Task 5.5 as built).

### `[x]` **5.R A cancel's mark decides a look that ended with no receipt — D1.16, D2.8**

- _Goal:_ A cancel's mark decides a look that ended with no receipt, whichever build wrote its outcome, and a look with
  a recorded receipt ends as attested (A1), so an older build's attester writing between Task 5.5's mark and outcome
  leaves the look cancelled rather than failed.

- _Outcome:_ Built in Task 5.5's commit over seeded records. A mark-blind failed ending written between the mark and the
  outcome reads as cancelled on a singleton and an Errand, switches source and takes the stop, and running the cancel
  again leaves the stored ending as it was; an ending with a recorded receipt ends as attested, ahead of the mark; an
  unmarked receiptless failure still blocks another source and a stop at that head.

### `[x]` **5.R2 A fix's read that does not draw a cause leaves its streak standing — D2.7**

- _Goal:_ A cause's looks are counted across approved fixes (A6): a fix's read that does not draw the cause leaves its
  streak standing and only a complete pass without it ends the streak, so a cause drawn at three complete passes with
  clean fix reads between them stops at the third.

- _Outcome:_ `projectReviewCauseHistory` takes each look's kind from its coverage in `deriveNextPassFacts`: a fix check
  that does not draw a cause carries its streak forward, and a complete pass without it ends the streak.

## **Phase 6:** The landing carried by the CLI

_Purpose:_ Move dispatch, publication and the landing's bookkeeping into the CLI, so every result names its
continuation, session start follows the split, and the asks read what they show from records.

### `[x]` **6.1 Every result names its continuation — D2.12**

- _Goal:_ Every review result on a singleton's or an Errand's path names its continuation as a command line with its
  input, in one vocabulary for both vehicles, and the CLI carries a fix round from fixing to re-entry with the caller
  supplying judgments only.

    - `[x]` **6.1.a One vocabulary for the head-bound vehicles**
        - Every printed review result whose next action is not terminal carries `continuation`
          (`review-continuation.ts`): the remedies' argv and exact stdin, the members only the caller supplies, and an
          opaque reference with its lifetime for the singleton's resume token and the checkpoint handle. Inner envelopes
          and stored records keep their shape. The Errand and the singleton share `closure-open / finish-review`,
          `act-ready / push` and `act-ready / request-approval`; the singleton's publish and the Errand's merge gate
          keep their own arms, and a stack member's names are unchanged. The inventory test pins every continued arm
          and the arms kept with a reason, and an end-to-end walk runs each emitted continuation in a fresh CLI process.
        - _Amended in:_ 6.6.R (A11)

    - `[x]` **6.1.b The launch sizes its own target**
        - The launch request carries no sizing envelope: the launch derives and sizes its own target
          (`review-launch-sizing.ts`) and takes its expected head from `sizedAt`, which `arc review changeset resolve -`
          with `forLaunch: true` returns before the criteria walk; a moved head refuses with re-marking as the remedy,
          and `previousSizing` still serves a marks-only launch. Before it writes, it refuses a personal capture naming
          the unit, a pending inbound entry, and an unmet or changed criterion, each with its remedy
          (`review-launch-captures.ts`, `review-launch-criteria.ts`), and it requests no gate run.

    - `[x]` **6.1.c The fix round carried by one reference**
        - An approving response prints a `fixRound` reference (`review-fix-round.ts`) and the fix's commit message. The
          reference locates the approval in existing records and carries the Owner's answers after publication. Given
          the reference, `arc review respond` rebuilds the approved request from the stored approval and names the
          next look. Any launch at a head holding the recorded fix, or the accepted stop, writes the answers once,
          and a finding fixed by both reads is refused before either records. The reference ends once that launch or
          stop records the round, or the set is withdrawn. The proposal shows the lane's `earlierRejections`. An
          Errand's round carries no answers (notes § Task 6.1.c). The older-head disposal runs through the reference.

    - `[x]` **6.1.d Waits, pauses and readings**
        - A status that says review is owed states its obligation level; a hosted wait returns the check state, and a
          machine wait a handle with a deadline and progress (`hosted/await-checks.ts`); an Owner decision is an
          `owner-decision` pause answered by the offer's reference. Every result in 6.1.a's inventory, the checkpoint
          and the merges included, prints a short reading first (`command-result-reading.ts`), with its JSON behind
          `--json` on the same exit status. A singleton's code read owed on its pull request is named, by status and by
          the checkpoint's closure arm, as a code-only follow-up hosted request from one composer
          (`owed-hosted-read-request.ts`; notes § Task 6.1.d's second half). An Errand's entry request is composed as
          now until `review-request-contracts` lands.

- _Outcome:_ A head-bound review result names what runs next as a command line with its input, reads first as text,
  and carries a fix round by one reference. Publication's first hosted request on a singleton read only by a hosted
  source, which looped before, now discharges the read it owes.

### `[x]` **6.2 Publication, the change request and the landing asks — D1.2, D2.4, D2.9, D2.12**

- _Goal:_ One verb opens the change request, the design reaches both fresh reads through the brief with no committed
  copy by default, and the publication ask and an Errand's merge ask show the last local review's disclosure line from
  its receipt in each of its three renderings.

- _Note:_ A2 drops the last clause of this goal: neither ask shows the disclosure line, and criterion 19 closes as
  superseded at verification.

- _Note:_ A7: the archive follows the confirmed merge, so a late criteria read and a fix after publication find the unit
  active and Integrating.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[x]` **6.2.a The change request and the design**
        - `arc review change-request open` opens, reopens or reuses the pull request for an exact branch and head from
          a title file and a body file, wherever a result calls for one. It finds the request by head branch, reads
          the live merge lock, runs closure and the comparison against the tip it observes, and finds the exact
          request again after any write, so an unclear reply never creates a second one.
        - Both fresh local reads get the design versions the launch bound, as text: `payload.design` on a recorded
          launch and `reviewerPayload.design` from `arc review local prepare`, both halves of a layered design
          included. A missing, conflicted or changed part refuses with its remedy, and a hosted read is unchanged.
          `storage.track_design_docs` defaults to `none`. Under `specs`, publication commits one copy of the bound
          design on the reviewed head (`singleton-publication-copy.ts`) and claims that commit once it adds only the
          copy. A ready singleton that no launch reached copies nothing.
        - _Amended in:_ 6.6.R (A11)

    - `[x]` **6.2.b The publication ask and the landing asks**
        - The publication ask and the singleton's merge ask carry `landingReads` (`landing-reads.ts`): the last
          launch's marks, the criteria read's result, the code pass's result, or the code pass still owed on the pull
          request. They come from records, never a receipt, so no disclosure reaches an ask. A clean criteria read that
          returns before publication shows as `returned` (`arc review pre-publication --criteria-result`), and the
          approved `arc publish --criteria-result` writes its record, closes verification and publishes, each once on a
          retry. One returned after publication is recorded when it returns, and the merge ask shows it.

### `[x]` **6.3 Reopen, the archive and the merge's closeout — D2.10, D2.11, D2.12**

- _Goal:_ A singleton reopened with no task resumes at the reads with nothing reset and asks publication again,
  completion notes are required only on a deviation, the checkpoint runs the reconcile it plans and states the review
  facts, and the merge calls closeout.

- _Note:_ Its proposed answer, a fix after publication beyond an erratum, is superseded by A7: the archive follows the
  confirmed merge, so the case arises only for a Shipped unit, under the errata convention as today.

    - `[x]` **6.3.a Reopen**
        - A singleton's no-task reopen stores `verify-work-unit` with the boundary at `review-pending` and its review
          records untouched; a task reopen and a private plan's are unchanged. `arc review change-request open`
          checks the publication claim before it reuses a kept pull request. Under `merge.lock: none` it marks a kept
          draft ready again, and confirms that by a second lookup. A reopen run again on a unit a reopen made Active
          finishes the lost close or draft and writes nothing; a merge state it cannot read refuses with the retry.

    - `[x]` **6.3.b Completion content on a deviation only**
        - Both stored readiness callers read through `readiness-completion.ts`. An absent section is owed only for
          a singleton whose last launch marks a criterion other than met as planned, or whose launches or stops hold
          a fix that changes a shipped outcome or adds a deferral. Every stop counts, not only the newest. A present
          section is validated as written and reads no evidence; malformed content and a private delivery plan keep
          today's rule, and unreadable evidence leaves the requirement undecided. The fact for a qualifying fix names
          it, with the alignment check and the refresh, before the merge; the archive reads no section.

    - `[x]` **6.3.c The checkpoint and the merge**
        - The checkpoint runs a singleton's planned reconcile and never pushes: a merge continues through the
          new-head check and the read before the push to a fresh checkpoint, a moved or contained base replans once,
          a conflict stops with the hand merge, and a merge left unpushed is recognized on the rerun. Every result
          states closure, the verdict, any held pass, the host's own review and the qualifying fixes after
          publication, or says a fact went unread; the host reads are shared with `arc review status`. A design
          unit's merge writes the landing link and runs delivery closeout, and an Errand's runs its exact-generation
          close on the merge's own answer, both safe to retry after the host merged. Under `with-integration` the
          merge names `arc archive <unit> --pr-url <url>`; `lifecycle-incomplete` runs no archive.
        - _Amended in:_ 6.6.R (A11)

### `[x]` **6.4 Session start and recovery follow the split — D2.1**

- _Goal:_ For a singleton, session start and recovery select the first workflow until publication is approved, as the
  integration boundary records it, and the second after, so an interruption between the approval and the push
  resumes at the push; neither asks for a Candidate, and a unit with a private delivery plan keeps today's route.

- _Outcome:_ The two workflows keep today's files and stored values: the first is `verify-design-unit`
  (`verify-work-unit`), which now runs through the reads to the publication ask, and the second `integrate-design-unit`
  (`integrate-work-unit`). One pure mapping (`src/lib/load-set/workflow-route.ts`), keyed on the session phase, the
  boundary's version and locus, the task cursor and the landing commit, gives the workflow, its document and its first
  step to session start, subject resolution, the load set, the status check, recovery and the agenda. The first step
  stays off the wire. A singleton's open verification leaf reaches the first workflow once pre-publication writes the
  boundary; before that it stays in the task loop, as for every unit. Notes: § Task 6.4, as built.

### `[x]` **6.5 Measures from command results — D2.14**

- _Goal:_ The command results that already know them carry D2.14's counts — a merge approval asked again, an
  overlapping reconcile, the elapsed time of a local new-head check on a tree the host's CI also ran, and the
  overlapping base merges between two fix rounds — so a landing report copies them instead of reconstructing them.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - Every count takes one frame: producer, event, units and an identity from what it was taken over, with a value
      or the reason it is unavailable. `arc check new-head` states its time, base, tree and outcome; the checkpoint and
      the Errand merge state the tree each witnessed host run exercised, so a report joins them by tree. A merge run
      with an approved handle that refuses because the head must change counts the re-ask once; the checkpoint's and
      an Errand's reconcile count the overlap from the plan they merged by; every look after the first counts the
      overlapping base merges since the previous look, from stored base tips, the same after a restart.

### `[x]` **6.6 Landings end to end on each vehicle**

- _Goal:_ Scripted landings show the sequence end to end on each vehicle and source configuration, and the
  review suites this unit rewrote or added hold time limits derived from their measured durations.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[x]` **6.6.a The six landing cases**
        - `singleton-landing-cases.e2e.test.ts` runs each case through a landing driver (`helpers/landing-driver.ts`)
          that runs every printed step in a fresh process and records each ask by kind and each release stop. Every
          case asks twice, publication and merge, at the head that lands. The removed review copy carries by path
          treatment, a stored record leaves the head, a disjoint base advance carries, a reviewable change takes a read
          of exactly the difference, and an interruption before the push or before the merge resumes from the printed
          command. Each case was also run against a history that should fail it.

    - `[x]` **6.6.R The printed path on each vehicle (A11)**
        - Four paths change what a command accepts, stores or holds. A hosted-only singleton's fix after publication
          names a launch at the fix head, then pre-publication's re-entry, which moves the claim and its reservation
          there under the approved terms (`review-launch-continuations.ts`). Pre-publication selects from the sources the
          launch at its head owes on the pull request. An additional pass chosen at a singleton's publication ask is
          stored before the saved result is replayed, with the clean criteria read that ask showed. A held pass on either
          vehicle is classed by the sources that can run.
        - A result that can name a step other than its own re-run names it, with the re-run as `retry`
          (`review-pre-publication-step.ts`, `review-resolve-continuations.ts`): the joint response's criteria record, an
          Errand's hosted requests, the answers after publication, the accepted stop's offer, a singleton's local read or
          launch, a held pass, and the response that carries criteria findings.
        - The caller's judgment that the local reader cannot run reaches the ask, the fix round, the resolve and the
          launch; a reader lost after the approval returns the decision to the approver. With code review off, a design
          unit that never launched is not offered publication, so one missing its spec or criteria is told what to restore.
        - The matrix enters by hand only a workflow's own start, sizing, an Owner's choice, status's actions, and what
          only the session knows.

    - `[x]` **6.6.b The vehicle matrix**
        - A singleton and a full Errand each land under a local source, hosted sources only, a local source that cannot
          run beside a hosted one, code review off, and no reader able to run (`landing-grid-singleton.e2e.test.ts`,
          `landing-grid-errand.e2e.test.ts`). Each runs the histories that apply to it: a fix's read by the read-source
          rule, a criteria fix's read with code review off, and an additional pass held through a fix and a new session.
          An Errand's cells assert that no criteria read exists.
        - The named cases have their own files (`landing-criteria-scenarios.e2e.test.ts`,
          `landing-named-scenarios.e2e.test.ts`): code review turned off after a criteria fix was approved, a layered
          design's two parts, a tracked spec copy under both commit interlocks, a hosted-only singleton with two clean
          reads, and a partial Errand that never reaches review dispatch.
        - Every scenario asserts the count and kind of its asks and its release stops, runs each printed step in a fresh
          process, and was run once against a history that should fail it. The six paths found first were fixed here;
          Task 6.6.R carries the rest.

    - `[x]` **6.6.c Suite time limits**
        - `test-suite-contention-hardening` has not landed and has derived no margin yet, so the limits here are this
          unit's own. Each case of a review or candidate suite this unit added or largely rewrote (96 files) has a limit
          at least four times its slowest logged Linux duration, across every full run of the build: three for Windows,
          as `nestedRunLimit` allows it, and the rest for the spread between runs. Thirteen cases in four end-to-end files
          moved up, each to a value already in use; the tightest had taken 16 of its 30 seconds. That unit converts these
          values to its classes when the two meet.

- _Outcome:_ Both vehicles land by running each printed step in a fresh process, under every source setting, with the
  count and kind of the asks asserted: two for a clean singleton. Walking them found the paths Task 6.6.R fixed.

## **Phase 7:** The two workflows and the shipped text

_Purpose:_ Rewrite the workflows and methods around the CLI's carried sequence, state the throughline and its limits
where integration doctrine lives, and deliver the ADR changes.

_Exit criterion:_ The landing cases and vehicle matrix pass on the unit's build, a clean singleton reaches its merge
through the two workflows with two review decisions, a partial Errand lands as today, and each of the two workflows is
under 39,000 bytes.

### `[ ]` **7.1 Two workflows split at publication — D2.1, D2.3, D2.12, D2.14**

- _Goal:_ A singleton runs one workflow to the publication ask and one after it, each under 39,000 bytes with no
  dispatch table, while `prepare-design-unit` keeps only the private-delivery-plan route until the rebuild.

- _Note:_ Phase 7's findings were re-checked and disposed: `notes-review-orchestration-right-sizing.md` § Phase 7's
  entry re-check. Each builder gets the current list of what every command returns.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[ ]` **7.1.a The workflow to the publication ask**
        - First list the prose rechecks and stops in the texts it replaces, each classed as CLI-enforced (dropped; the
          verb's result governs), host-enforced (kept as the host's) or the Owner's authority (kept) (D2.12).
        - The gates, the author's check on the in-scope path, the criteria walk as a mark, one evidence pointer and any
          named deviation per criterion with an unmet criterion stopping there, the launch and both reads, the look's
          ask, and the fixes with their reads.
        - The verification task holds the reads owed before publication and their fixes' reads, and closes at the
          publication ask; a hosted code pass and its fixes belong to the workflow after publication. The verification
          report is not a stop; verification that changed tracked files keeps its approval before the reads.
        - Verification's own commits are committed on that approval without closing the task. The publication act that
          records a clean returned read closes it, a read already recorded or skipped leaves the close explicit, and
          either way `arc task close <id> --commit <sha>` captures those commits once, a retry included.
        - The verification record keeps capture routing from both inboxes, held entries included, with `_Captures:_`
          reasons saved before a removal and a fold taken through an amendment; the cleanup; the intent check; and a
          save before the close. Only the report's own approval and the second walk go.
        - Sizing, then the marks, then the launch: the unmet-criterion stop comes before admission, and a head moved
          after the marks takes the launch's re-marking remedy.
        - The publication act is run as offered. At `commit-required` the design copy is staged and publication is not yet
          claimed: under its own release the session runs the printed commit for that path alone, then the printed retry.
        - Release notes and completion content are composed before publication. Where the criteria walk recorded a
          deviation, a supersession or a deferral, the alignment check runs first and completion notes are required
          (D2.11), tested apart from a fix after publication (Task 7.1.b) and a Shipped unit's erratum.
        - The gates run through `arc check` with no forced run, so a pass for identical content counts (D2.6);
          `verify-design-unit`'s `arc check gate merge --force` is not carried over.
        - A base conflict before the first publication ask: the resolution and the alternatives set aside go to the
          Owner before its commit, then the comparison, the read it calls for, and the publication ask again (Task
          3.5).
        - Rewrites the singleton's steps in place in `verify-design-unit`, with a private delivery plan's entry, return,
          correction and terminal steps kept, and takes over the singleton's part of `prepare-design-unit`.

    - `[ ]` **7.1.b The workflow after publication**
        - First list the prose rechecks and stops in `integrate-design-unit`, classed as in Task 7.1.a.
        - The push and the pull request, the checks on the published head, the merge and then the archive (A7), and a
          hand-resolved base merge read before its push where a read is owed and can run, otherwise by the hosted route
          or a stop (D1.14).
        - A code read owed on the pull request: the opening's status names the hosted request, and a checkpoint reached
          first stops at `review-closure-open` with `code-read-owed` and the same request. Either is sent whole, with its
          input. A fix whose read needs the pull request takes the printed launch at the fix head, its pre-publication
          re-entry and the interlocked push first. After the verdict and any response, status is read again. A held pass
          the checkpoint names only in its text is read through current status.
        - After review the tracked design copy alone is removed, committed and pushed under the interlocks; the removal
          owes no read.
        - The landing's measures come from the transcript and command results: save each result as it comes, count each
          measure's identity once, keep an unavailable reason, and join check time to the trees the host's runs name.
        - A resumed push starts from the publication command, which runs closure and the comparison again, never
          from a bare push. A conflict it finds before the first push takes Task 7.1.a's route: the resolution and
          the alternatives set aside go to the Owner before its commit, then any owed read, and the publication ask
          again.
        - A fix after publication that changes a shipped outcome or adds a deferral runs the alignment check and
          refreshes the release notes and the pull request's description (D2.11). The fixes come from the checkpoint's
          `reviewFacts.landingFixes`, even where completion notes already exist.
        - After the merge, its `closeout` and `close` effects and their remedies are followed, with no second closeout or
          close call.
        - Rewrites `integrate-design-unit` in place for a singleton, with the private route's steps kept, and lands it
          under 39,000 bytes with its read-budget exception dropped. `deliver-stack` has a few bytes of room, so a flag
          added there is paid for there.

    - `[ ]` **7.1.c The routes into them**
        - `process-task-loop`'s route after the last task, with the review terms at its approval.
        - `session-init`, `session-recover` and `strategy-session-operations`: the route to the two workflows with no
          Candidate, and § Disposition-Approval Release scoped to the vehicle: on these vehicles an approved push waits
          for its release at publication, and a stack member keeps today's rule.
        - In every text Tasks 7.1 to 7.3 write, a step that reads a result's fields runs its command with `--json`,
          retries, printed commands and the private route's steps included, since review and landing results print text.
        - Each rewrite in Tasks 7.1 to 7.4 runs and updates the tests that read its text, split by vehicle, before
          Task 7.6.
        - `strategy-work-organization`'s state table and the QUICK-REFERENCE template's lifecycle lines point a
          singleton to its publication workflow.
        - Every reference to the workflows they replace and their step anchors, in templates, stage generation,
          lifecycle workflows, methods and handoff, resolves after staging. The task template's verification task and
          this list's Phase 8 point to the singleton's first workflow, since a singleton has no `arc attest` after
          Phase 4.
        - The read budget is checked from the staged tree: each new workflow is under 39,000 bytes, asserted on its
          own, and the budget record's entries are reconciled for files that move.

### `[ ]` **7.2 The Errand's review before publication — D2.1, D2.12**

- _Goal:_ A full Errand's push moves behind its review, with the code pass reading its local head and the push and
  pull request coming at publication, which the change gate releases after a clean look and a look's ask carries
  after findings, while § Ship — partial protection is unchanged.

    - `run-errand` § Ship — full protection, and `code-review` § Errand stop; `run-errand` lands no larger than its
      recorded size.

    - A full Errand's routes: a local read before the push, a hosted pass after the pull request opens, review off, and
      a zero-pass accepted stop, with a pending review and a held pass owed at the acts that owe them. The review terms
      come at the change gate.

    - A hand-resolved base merge follows Task 3.5.b; the early-exit checkpoint push stays under the push interlock; the
      landing report gives the landing's measures.

    - First list the prose rechecks and stops in § Ship — full protection, classed as in Task 7.1.a.

    - Step 5's recheck under an accepted stop is the closure and comparison `arc review resolve` states at the merge
      ask (Task 3.1.c), and Step 6's is the merge verb's (`mergeErrand`, D1.7); host blockers stay.

    - A clean full Errand publishes on its change gate's approval with no ask of its own; a look with findings carries
      publication in its one ask. Its gates run through `arc check` with no forced run, as in Task 7.1.a.

    - The hosted request comes whole from `arc review resolve` or the performed fix, with its vehicle and launch, and the
      session pushes the named head under the push interlock before sending it. Another pass chosen at the merge ask is
      recorded with status's `--additional-pass` and held at the act that owes it, or named in a stop.

    - Its first request is still composed whole before the publication push, until `review-request-contracts` lands. An
      author fix is committed on its approval before its read, and pushed at publication.

    - `unreported / complete` with its note is a finished check state; a configured check that has not reported stays
      pending. The merge's `close` effect is followed, with no second close, and measures are taken as in Task 7.1.b.

### `[ ]` **7.3 The review methods — D1.2, D1.8, D2.2, D2.3, D2.5, D2.6, D2.7, D2.12, D2.13**

- _Goal:_ Each review method says what the design says and leaves to the CLI what it carries, so the text that
  remains is judgment.

- _Approach:_ Scope each change to the vehicle or activity it governs; a stack member's instructions and planning
  review's rounds and approvals stay.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[ ]` **7.3.a The code-review family**
        - `code-review`: the findings round's one ask and the hand dispatch removed (a private delivery plan keeping
          it); § Author check on the in-scope path; § Chunk gate sized and bound by the comparison's difference and
          each conflicted path.
        - `code-review` § Stop line and § Errand stop: their prose rechecks and stops listed and classed as in Task
          7.1.a; the accepted stop replaces them, and a finding posted later on the pull request no longer voids it.
        - `code-review-author`, `review-chunking` § Completeness and the seam, and `pull-request-format`: local gates,
          not CI, precede publication.
        - `code-review-standard`: the fix read for these vehicles in place of the predecessor range.
        - A printed command runs with its entire input and the judgments it asks for; a hosted request or await action is
          sent whole, never cut to a bare request or the owing launch's ID. A receipt alone discharges nothing.
        - The in-scope path applies to the author check in `code-review-author`, `code-review` and `review-triage` on a
          singleton; an Errand's keeps its approval.
        - The chunk gate and `review-chunking` read the same two trees and every conflicted path in selection, briefs,
          seam and aggregate, and refuse an omission.
        - `assess-evidence-applicability` and its callers no longer offer to judge ordinary head movement; a stack
          member's typed judgment stays.
        - `classify-review-risk` and the convergence text left in `code-review` follow the lane the CLI reports, and
          `unreported / complete` reads as a finished check state.

    - `[ ]` **7.3.b The review model and its rounds**
        - `review-model`: fix reads, the lane's end, the recurrence count beside § Trend, and § Successor passes on
          reading a planning review's counts (cut-back, a bar that does not scale, counts read by origin).
        - `adversarial-review` § Fold verification: a finding that only adds a member to a list a stated rule
          governs is fixed by naming the rule or completing the list from it, and the recommendation is to stop, in
          `review-model`'s recommendation too.
        - `review-triage` (one ask, fix reads under the review terms), `review-response` (no verification scope per
          fix, a fix that grows) and `disposition-report` (the next look and the ceiling choice): one combined report
          for both reads, answered by reference, with no second criteria prompt.
        - `review-triage` and `planning-review` already carry the findings rule and how an accepted or
          left-to-the-build finding is recorded; their text stands.

    - `[ ]` **7.3.c The criteria read**
        - `verification-review` and `validate-criteria`: the criteria read by default, the identity digest the
          launch computes, and each entry's named deviation, or none.
        - `adversarial-review` § Pass record: a criteria record is written at the first ask after its read returns,
          or after publication when it returns, before the merge ask, with its launch as its identity; one with
          findings is recorded at its dispositions ask whenever it returns. It lands no larger than its recorded size.
        - Re-entry follows the launch's `criteriaMarking` and an amendment's scope: every criterion after an ordered or
          bounded fix read, and only the changed ones at a fixed head. `amend-design`'s per-fix scope lines change with
          it.

    - `[ ]` **7.3.d The lifecycle methods**
        - `archive-design-unit`: completion notes only on a deviation (A7 leaves its errata convention as it is).
        - `reopen-design-unit`: a no-task reopen resumes at the reads.
        - `deactivate-design-unit`: a partial-scope deferral is resolved before the same route is taken.

### `[ ]` **7.4 Rules, strategies and the throughline's shipped home — D1.2, D1.7, D1.9, D1.14, D2.3, D2.4**

- _Goal:_ The rules and strategies state what the design says in both copies where the package ships them, and
  `strategy-integration` carries the throughline, the rule for a moved head, its four limits and the two residual races
  without depending on the ADR.

- _Note:_ Workflows, methods and framework rules change in the package source and reach this repository's copy by the
  sync, covering the source or template, its rendered copy and the manifest, with project overrides kept;
  `DEV-RULES.PROJECT` changes in this repository's copy only.

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[ ]` **7.4.a The rule files**
        - `DEV-RULES.ARC` § Review finding mutation guard (the author check takes the in-scope path) and
          § Review-Increment Invariant (a hand-resolved merge read before its push where D1.14 owes one that can run).
          The invariant's return on a gate failure takes § Quality gate failure's in-scope test: only a red gate with no
          in-scope fix is a stop.
        - `DEV-RULES.PROJECT` § Hosted CI before verification attests: the hand dispatch goes, except for a unit with
          a private delivery plan.
        - They land with the workflow cutover, before the first run of the new workflows; the Errand's author check
          keeps its disposition approval, and the settled-design-unit exception and the Owner's gate for a design
          question stay.

    - `[ ]` **7.4.b The strategies and the configuration**
        - `strategy-integration`: the throughline, each fix getting the read the comparison calls for; the rule for a
          moved head with its four limits and the two residual races; the statement that head movement does not by
          itself void prior coverage and the stop discipline where integration runs, each with its regression case.
        - `strategy-state-storage` and `arc-config.yml`: `storage.track_design_docs` defaults to `none`; this
          repository's setting changes from `specs` to `none`. The runtime default comes from Task 6.2.a's schema
          change, checked three ways: an absent key resolves to `none`, an explicit `specs` stays, and this repository
          sets `none`.
        - The strategy and the configuration text say who writes the design copy: with `none` the design stays in the store,
          and with `specs` publication writes and stages one review copy from the launch's bound design, committing it
          before the push or stopping for that commit. The attestation, re-export and no-layered-copy instructions go for
          this route. Both shipped and local settings change from `specs`.
        - The configuration comment and both setup prompts state a hosted-only lane's later-read rule in place of
          "stops after a pass approves material fixes".
        - The coverage statement's regression case is a carried moved head, and the stop discipline's a late
          reviewable difference at the same head whose continuation refuses the merge.

### `[ ]` **7.5 The throughline ADR and the ADR-029 and ADR-034 amendments**

- _Goal:_ The new ADR records the throughline and the decisions the design lists for it, and the two amendments record
  how the agent's and the human's authority is exercised under it, each delivered with the change that completes the
  unit.

- **Additional Context:** `strategy-adr-methodology.md`

- _Note:_ Holds a proposed answer to check against the code before building on it:
  `notes-review-orchestration-right-sizing.md` § Proposed answers.

    - `[ ]` **7.5.a The throughline ADR**
        - What must hold, the sequence for one change, and who decides, with the alternatives turned down, and each
          decision the design lists for it; a fix's read is the read the comparison calls for.

    - `[ ]` **7.5.b The amendments**
        - ADR-029: the author check's path and a lane that ends by itself under its third item; the hand-resolved
          merge's terms, with D1.14's condition on its read; the displacement of its second item's bounded
          applicability judgment, and of item 5's exclusion of a fix-carry proof, for an Errand and a singleton; why the
          delivery design held an unproved residual for the Owner's `covered` selection, and that a mandatory read of an
          unproved difference meets the same concern.
        - ADR-034: its 2026-09-10 amendment's per-fix verification scope, displaced for an Errand and a singleton.

### `[ ]` **7.R The verification text names each check by what the session did — D2.3 (A8)**

- _Goal:_ The text Tasks 7.1 to 7.3 write names each check by what the session did, with `source-grounding`'s runner
  labels, and says "author" only of the side accountable for the work (A8).

- Built with those tasks' text: no check is called the implementer's pass, and none says the verifying session wrote
  the change; the author check keeps its name. Whether a non-builder's code check shrinks is not this task's.

### `[ ]` **7.6 A landing through the two workflows** — validate exit criterion at segment scope

- _Goal:_ The exit criterion is shown on the unit's build through the two workflows, not only by scripted CLI runs.

    - Cite or rerun Task 6.6's scenarios and vehicle matrix on the exact build, and record that build, its installed
      revision and the effective configuration.

    - Run a clean singleton through the two workflows to its merge on a scratch project, resuming a session between the
      publication approval and the push, and a partial Errand through `run-errand`; record the asks raised, the two
      clean review decisions, release stops counted apart, the landing measures and each workflow's size.

    - The clean singleton runs under full protection with a local reader and no tracked verification edit. Read a private
      delivery plan's entry, return, correction and terminal steps in the installed copy.

    - Run a clean full Errand through `run-errand` to its merge, with a local reader and a change that is not exempt, and
      record its two asks, the change gate and the merge.

    - Run a full Errand under an accepted stop with a non-blocking post on its pull request before the merge approval
      and another after it; neither returns it for a new offer.

    - Resume a singleton between the publication approval and the push after base removed content its reads covered:
      the resumed push routes the difference to its read before it pushes. The reads start before the topic's commit,
      and base takes that commit and then reverts it after the approval.

    - Request `arc check segment` from the unit's checkout on its intended range, and record its range, base, tree,
      selections, skips and result. Run by name the tests that read the rewritten texts.

## **Phase 8:** Verification

### `[ ]` **8.1 Complete verification** — load and follow `verify-design-unit.md`

- _Note:_ The build's review follows `spec-review-orchestration-right-sizing.md` § Boundary and build shape: chunks 1A,
  1B and 2 by design decision, a seam read across them, and where chunk 2's review again finds many plan-level problems
  in new places, the split check on Task 3.6's recorded commit.

---

## Success Criteria

- `[ ]` A clean singleton landing with a local review source, where verification changed no tracked file, reaches its
  merge on an end-to-end run with two review decisions, publication and merge; under a `manual` commit or push
  interlock each release keeps its own stop, counted apart.

- `[ ]` A partial Errand lands as today on an end-to-end run, pushing and closing with no review step and no ask
  beyond its project's push interlock.

- `[ ]` A look with findings ends in one disposition ask, and no further review ask is raised through the fixes'
  reads except for a fix outside the findings' scope or grown past approval, a fix's read finding its finding
  unresolved, a new finding, a lost approved reader whose replacement is a complete hosted pass or a stop, a hosted
  fix read whose delivery is ambiguous, a refused hosted fix read whose replacement would pass the ceiling, or a fix's
  local read refused because its evaluator received the author's reasoning.

- `[ ]` A lane whose last allowed pass met the bar ends with no ceiling ask, and under `incremental` routing the last
  allowed pass's ask also offers closing on the fixes' local reads.

- `[ ]` With hosted sources only, a singleton landing on which neither read finds anything asks twice, publication and
  merge, and each read that leaves something to decide adds one ask of its own.

- `[ ]` A singleton's and an Errand's landing create and read no Candidate record, and `arc attest` is not part of
  either.

- `[ ]` Every row of the design's acceptance tables passes as a test.

- `[ ]` `arc candidate applicability resolve` refuses a singleton and an Errand and serves a stack member, and nobody
  is asked whether a review still covers a moved head on those vehicles.

- `[ ]` An accepted stop given with fixes holds through them and through a base move that lands the same content, on a
  singleton and a full Errand, holds through an edit and its revert, ends where the comparison finds a difference, and
  no result or report renders it as a clean review.

- `[ ]` An Errand whose first source cannot run can be given an accepted stop at zero passes, and the session cannot
  skip that review any other way.

- `[ ]` An additional complete pass the Owner chose survives a fix commit and a new session; publication and merge
  refuse past it until it concludes or a stop names it, only the merge where it can run only on the pull request; and
  cancelling a dispatch of it does not release it.

- `[ ]` With `storage.track_design_docs: none`, the head a singleton's reads covered is the head that merges on a clean
  landing, or one the comparison carries after a clean base reconcile.

- `[ ]` On a singleton and an Errand, a local review cancelled before a result blocks neither another source nor an
  accepted stop at that head, an attested `failed` run still blocks, and an attestation after a cancel's mark is
  refused.

- `[ ]` A review under way when the source list is emptied keeps an Errand's publication and merge closed until it
  finishes, is cancelled or is stopped, and a look pending at a head the change moved off is retired and named.

- `[ ]` After teardown or an Errand's close in the clone that ran the review, the unit's in-flight review state and
  hosted-request owner entries are gone from that clone's Git common directory, except a source another live review
  holds, and so are the in-flight records of every archived owner, except another owner's pending look.

- `[ ]` A stack member's tests pass unmodified.

- `[ ]` Every review result on a singleton's or an Errand's path names its continuation as a command line with its
  input, and neither of the two workflows carries a dispatch table.

- `[ ]` One verb opens the change request, the checkpoint runs the reconcile it plans, and the merge calls closeout.

- `[ ]` The publication ask and each Errand landing ask show the disclosure line in each of its three renderings.

- `[ ]` One cause drawing findings in three consecutive looks stops, minor findings included and with approved fixes
  between, and the shipped trend rule still fires as today.

- `[ ]` Each of the two workflows is under 39,000 bytes, and `integrate-design-unit`, `run-errand` and
  `adversarial-review` are no larger than their recorded sizes.

- `[ ]` The counting test passes on every vehicle.

- `[ ]` Each landing reports the design's landing measures, each from the source the design assigns it.

- `[ ]` The throughline stands in `strategy-integration` without the ADR, and the new ADR and the ADR-029 and ADR-034
  amendments are delivered with the change.

- `[ ]` Each shipped text the design lists as changing says what the design says, in both copies where the package
  ships it.

- `[ ]` A clean full Errand landing asks twice, at its change gate and its merge, beyond any release stop under a
  `manual` interlock, and a look with findings carries its publication in one ask.

- `[ ]` No step of the two workflows, `run-errand` § Ship — full protection, or `code-review` § Stop line and § Errand
  stop rechecks what a command checks before it acts; each listed recheck is dropped, or kept as the host's or Owner's.

- `[ ]` No landing forces a run of a check whose inputs already passed.

- `[ ]` A cancel's mark decides a look that ended with no receipt, whichever build wrote its outcome, and a look with
  a recorded receipt ends as attested (A1).

- `[ ]` The verification text the two workflows and the review methods ship names each check by what the session did,
  with `source-grounding`'s runner labels, and says "author" only of the side accountable for the work (A8).

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
