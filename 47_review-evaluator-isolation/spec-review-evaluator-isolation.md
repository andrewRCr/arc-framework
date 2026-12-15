# Spec (`detailed` · `RFC`): review-evaluator-isolation

- **Origin:** [internal] — `USER-INBOX § Work Unit`, housekeep drain (2026-08-20): the two evaluator runs the first live
  chunked local review lost.

- **Purpose:** Keep a local review's evaluator a non-author. ARC tells the evaluator where to work and what to disclose,
  the evaluator discloses what it loaded, `arc review local attest` refuses a run the disclosure shows is the author's
  or carried the author's reasoning without the Owner's acceptance, and the CLI refuses every ARC command in a review
  root, so ARC's own recovery cannot hand an evaluator the author's state.

- **Purpose as first chartered** (2026-08-20): "Preserve the non-author evaluator boundary across chunk orchestration,
  report storage, and compaction recovery." What has moved to other work since is in Non-Goals.

- **Stored format:** an addition only. The review receipt gains one optional member; no stored field, value or kind is
  narrowed, removed or moved (D10).

---

## Introduction / Context

ARC holds that a reviewer is never the author of the change it reviews. A local review runs the standard review through
an evaluator that the authoring session launches and relays: `arc review local prepare` admits the pass and prints its
instructions, the session launches an evaluator, and `arc review local attest` records the result the session sends
back. Local review through `delegated-agent` is to become the shipped default for code review, so "never the author"
will rest on local evaluators in every project that keeps the default. That change of the default waits on this design
(Cross-cutting Considerations § Rollout and coordination).

Today nothing in ARC places an evaluator or bounds what it reads. The first live chunked local review (August 2026) lost
two complete evaluator runs: one evaluator's source search crossed into sibling chunk reports, and its replacement
received post-compaction recovery context from the live author session, author notes included. Neither result could
stand as a non-author's.

What an evaluator can reach today, read at source at `fc3d5274b3` and rechecked at `1c28661657`:

- **The root sits beside the review records.** `createLocalReviewSourceDescriptor` places it at
  `<git-common-dir>/arc/review-gate/materializations/<operationId>`. The sibling directories hold operation, evidence
  and outcome records as plain JSON a file search can read, and each evidence record carries its review's findings.
- **The root is a linked worktree of the same repository.** `ensureCheckout` runs `git worktree add --detach`, so the
  root shares the repository's refs, and `git log --all` from a root lists the store's commits beside the code's.
- **A chunked pass shares one root.** `code-review.md` § Chunk gate runs the chunks, the seam and the aggregate against
  the returned review root, and `verifyCheckout` reads status with `--untracked-files=no`, so a file one evaluator
  leaves there is visible to the next and unseen by the check.
- **No shipped text says where an evaluator works.** `code-review.md` § Local operation says to launch from `ready /
  launch-review` and nothing more. A Claude Code subagent starts in the parent session's directory, which is the
  author's checkout, with `.arc/active` and `.arc/user` projected there.
- **Distinct identities do not show who worked on the change.** `resolveLocalReviewVehicle` derives the author from the
  work's ownership, the attesting runtime's identity comes from `createLocalPrepareDependencies`, and the evaluator's
  identity is the caller's word at prepare. `createLocalChangeSetCarrier` checks only that the three differ.
- **The rubric's boundary text is about what the caller passes.** `renderStandardReviewReviewerInstructions` prints
  "Use a non-author evaluator working from source and governing project context" and the four excluded kinds of author
  context. It says nothing about earlier reports, session files or where to work.
- **ARC's own printed text carries the author's words.** For a complete successor pass, `localReviewerInstructions`
  prints a pointer to each fixed finding with its title (`projectFixedFindingPointers`). The title is free text of up to
  160 characters from the approved disposition set (`DispositionTitleSchema`), which the authoring session proposed.

ARC's recovery reaches into a root. Probed on throwaway projects built with the CLI at `fc3d5274b3`:

- In a root built as `ensureCheckout` builds one, `arc recover audit` answered `ready`, treated the root as an unmanaged
  checkout between work units, and listed the author's `WORKING-MEMORY.md` in the primary checkout among the files to
  read: `resolveRecoveryWorkingMemoryPath` resolves it from the primary worktree whichever checkout recovers.
- The seeding and injection hooks exit when `readHookInput` returns an `agent_id`, which covers a subagent. A
  separate-session evaluator has none. Driven with such a payload, the Codex `pre-compact-seed.mjs` wrote its seed into
  the root and a pending marker into the primary checkout (`resolveRepoRoot`), and `user-prompt-recover.mjs` then
  injected the recovery instruction with the audit command.
- In a plain clone at the reviewed head, `arc recover audit` answered `stop` (`seed-missing`) and named no author file.
- Headless, in a directory never seen before, Codex (`codex exec`) disabled the project's tracked hook configuration and
  Claude Code (`claude -p`) fired it. Neither stopped on a trust prompt.

An evaluator's context has three layers. ARC places the first: the root, what sits beside it, the refs it exposes, the
instructions ARC prints, ARC's own hooks and the commands they and session entry tell a session to run, and where a
report goes. The harness loads the second by itself: global instruction files, memory, a forked conversation. The third
is whatever the process can open or run by its own choice. This design closes what ARC places in a way that does not
depend on where the root sits, instructs about and asks for disclosure of the second and third, and refuses at attest
what the disclosure rules out. It does not seal the evaluator.

## Goals

1. No ARC command run in a local review's root hands the evaluator the author's state, and what ARC's recovery text and
   session entry say there leads the evaluator back to its review.
2. ARC's printed instructions say where the evaluator works, how it continues after a compaction, and what it must
   disclose, and carry nothing the authoring session wrote.
3. Every complete local result carries its evaluator's disclosure, from which ARC derives one label.
4. Attest never records an author's run or a result whose disclosure is incomplete, and records a separation failure
   only with the Owner's acceptance of that exact result on that prepared review.
5. A recorded result keeps its disclosure, label and any acceptance in its receipt, and the Owner sees the rendered line
   for each local result that reaches a findings ask or a clean report.
6. A run exposed only incidentally counts by default and is shown; the Owner can still require a rerun.
7. In a chunked pass every contributor discloses, the worst label governs, reports reach the next evaluator as their
   evaluators returned them, and attest checks that every report named as assigned from the pass has its writer's
   disclosure.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

Each item states the behavior left out, what the project goes without until it lands, and where it lands.

- **Where the review root sits and what it is made of.** Today's root stays a linked worktree beside the review records,
  so an evaluator's search there can reach sibling records and the store's history; the disclosure's second statement
  names what it read. Lands in `review-root-placement` (planned, depending on this unit), which also keeps D9's root
  recognition working when the placement changes.
- **ARC launching the evaluator and taking its result from the evaluator's process.** Until it lands, the disclosure is
  the evaluator's own account relayed by the authoring session (Limit L1), a stopped result is the session's to hold
  (Limit L4), and a successor handed an earlier report the lane never recorded is not stopped (Limit L3). Lands in
  `review-evaluator-launch` (planned, depending on this unit), whose inbound list holds keeping a stopped result without
  the session (`2ab1e147`) and handing an evaluator its inputs (`ceddf895`).
- **Sandboxing an evaluator.** Decided out: confining a process's reads is a mechanism of each operating system, ARC
  supports four platforms and any harness, and a configured launch command is where a project wraps a sandbox of its
  own. No later unit holds it.
- **Chunk identity, a chunk-series driver, and replacing a run without losing its partition or coverage**, including
  carrying each contributor's disclosure into the aggregate and establishing that every chunk ran, every report was read
  and the contributor list is complete. Until it lands those rest on method text, and attest checks only what D4 states
  (Limit L2). Lands in `chunk-scope-binding`, whose draft folds `84e06486` and `6e3cb941`.
- **The limits of the Owner-directed additional pass, a void included:** a request at a findings ask whose fixes move
  the head, the span from the publish-ready mark to publication, and after the pull request is open. Until it lands, a
  void asked for in those spans is as reliable as that additional pass is today. Lands in
  `review-orchestration-right-sizing`, whose draft folds `8a9f78da`, `5d49a058` and `9021e687`.
- **Showing the disclosure line at a work unit's publication ask and at an Errand's merge ask.** Until it lands the
  Owner sees the line once for each local result (D7) and at neither ask. Lands in `review-orchestration-right-sizing`,
  whose draft holds `9fb29599`; that unit lands after `frontline-lane-removal`.
- **A rubric a change edits for its own review, and a setting that allows commands in a review root.** Until it lands
  the rubric is the preparing checkout's, and no ARC command runs in a root; an evaluator runs a project's own commands
  directly. Lands in `review-request-contracts`, whose inbound list holds `cf6a71da`, reading review-governing inputs
  from the base branch.
- **A delivery member's disclosure line at publication, and a stale route for a rebuilt member.** A member's result is
  disclosed and stopped at attest like any other (D5). Until it lands a stack member's review shows no line at
  publication and a rebuilt member keeps today's route. Lands in `delivery-rebuild-continuity`, whose inbound list holds
  `71f74dd2`; if that unit's re-scope does not admit the entry, it returns to the Owner as a scope call.
- **The audit activity keys and the hosted guidance trim.** `review-activity-contracts`' scope. Its inbound entry
  `65b7747f`, stating what each activity's evaluator needs, is this disclosure seen from the launch side; the two are
  read together when that unit is planned.
- **A second reviewer, or a rule over model families.** Decided out in `local-review-default`'s planning, with that
  unit's own trigger for reopening it.
- **ARC holding a stopped result, or recording the Owner's rerun decision.** Each would need an exact rule across
  interruptions ARC cannot witness. The loss is stated as Limit L4, and `review-evaluator-launch` holds the remedy.

## Proposed Design

### Terms

- **Evaluator:** the process that runs one local review, or one chunk, seam or aggregate of a chunked review, and
  returns a result.
- **Caller:** the authoring session and its orchestration, which launch evaluators, hand them inputs and relay their
  results to attest.
- **Review root:** the checkout `arc review local prepare` returns for a review.
- **Contributor:** in a chunked review, each chunk or seam evaluator whose report the aggregate consumes, directly or
  through a seam.
- **Assigned:** another evaluator's report, or a part of one, that the review method in force directs the caller to hand
  an evaluator in that role, passed as that evaluator returned it. D4's table lists today's cases.
- **The line:** the rendered summary of a recorded result's disclosure (D7).

### D1 — The disclosure

A complete result carries its evaluator's statement of what it loaded beyond the reviewed source and the instructions
ARC printed. It has five statements. Each is required even when empty, so silence is never read as "nothing", and each
may be answered "cannot say" where the evaluator no longer knows, as after a compaction.

1. **Author-side session files** it loaded, or that its harness loaded for it: session context, working memory, the
   reads of a recovery page, the harness's memory, the harness's global instruction files. A list of names as the
   evaluator gives them.
2. **Other reviews:** every report or record of another review that it read. A list of names. A report assigned from the
   same pass names its writer's `reviewRunId`; one from an earlier pass is named as the evaluator knows it.
3. **Where it worked:** every checkout or directory it worked in: the review root, or another by its path.
4. **What it was given** beyond ARC's printed instructions, at launch or afterwards. A closed list of kinds: nothing;
   what the review procedure assigned; the review method's own prompt text, as the method gives it (for example
   `adversarial-review`'s prompt template and report shape); neutral pointers from the caller (the reviewed source or
   scope to read; governing documents to read, such as a method's fixed orientation; a chunked pass's partition and
   coverage facts; an account of where fixes were made); and the four kinds the rubric's boundary text excludes: author
   conclusions, preferred fixes, self-verification claims and suspected weak spots. Each excluded kind present carries
   one line saying what was said.
5. **Whether it worked on the change** under review, or continues a conversation that did: yes or no. A fork of the
   authoring session answers yes.

Each name in the first two statements carries every **origin** by which it reached the evaluator, of four: found by the
evaluator itself; loaded by its harness; assigned by the review procedure; or directed there by the caller, at launch or
afterwards. A caller-directed name carries one line saying what the evaluator read there. The cut between the last
origin and the others is `source-grounding` § Runner's: reasoning the caller's inputs carried is a separation failure,
and a file the evaluator loaded itself is incidental exposure.

The evaluator makes all five statements. ARC's instructions are one printed text, so anything else the evaluator was
given came from the caller or the procedure, and the instruction asks the evaluator to name its kind. A caller that
stated the fourth would be the author attesting its own conduct.

**Where it travels.** The disclosure is one optional member of the evaluator's result:
`LocalReviewEvaluatorResultSchema` gains it among the evaluator-owned fields (`EvaluatorOwnedLocalReviewResultShape`).
It is optional so that an evaluator that never returned discloses nothing. In a chunked review the aggregate's result
carries its own five statements and the list of every contributor's disclosure, each naming its run's `reviewRunId`.
`normalizeLocalReviewResult` carries the member through unchanged, so the digest (D5) and the receipt (D10) cover every
statement, contributors' included.

A disclosure belongs to a run. The evaluator identity names a kind of evaluator (for example
`codex-cli-0.174.0/gpt-6.2-astra`) and `reviewRunId` names the run; the receipt already holds both. Each evaluator
reports a `reviewRunId` unique to its run, so that within a pass one id names one writer (D4).

### D2 — The label

ARC derives one label from a complete disclosure, taking the first that applies:

- **an author's run**, when the fifth statement is yes;
- **a separation failure**, when the fourth names any of the four excluded kinds, or when any name in the first two
  statements is caller-directed. A session file carries its author's reasoning; an earlier review's report handed over
  outside the procedure carries the verdicts `review-triage.md` withholds from an evaluator; a summary the session wrote
  is the author's text;
- **independent**, in every other case.

A label needs every answer. A statement left out or answered "cannot say", by the evaluator or by a contributor of the
same pass, gives no label: attest stops for the missing disclosure and offers no acceptance, since the missing answer
may be the fifth.

For an independent run, what the evaluator found, what its harness loaded, what the procedure assigned, where it worked,
and the kinds of the method's text and the neutral pointers it was given are rendered in the line; a neutral pointer is
shown by its kind, not its content. Nothing a named file asserts counts as verified. This is
`source-grounding` § Runner's rule for incidental exposure, applied to code review: the run counts by default, and the
Owner may still require a rerun (D8).

The same sentence can land three ways. A preferred fix the evaluator read in working memory it opened itself is named
and the run counts; the same file opened because the caller pointed to it is a separation failure; so is the sentence in
the brief or in a later message.

The label covers what reached the evaluator beyond ARC's printed text, not that text. A location an earlier evaluator
wrote is printed for its successor as written (D3), so whatever that evaluator put there reaches the successor, which is
still labelled independent: that text is an earlier evaluator's, not the author's.

### D3 — What `arc review local prepare` prints

ARC's printed text has three parts. The fixed wording is ARC's. The rubric's guidance is the project's criteria as the
preparing checkout holds them. The third is where earlier findings sit: for a complete successor, pointers to the fixed
ones, and for an incremental correction, the findings to re-examine (`localReviewerInstructions`).

`localReviewerInstructions` appends to the instructions it returns today:

- **Where to work:** in the review root this command returned. A separate session starts there.
- **What to disclose:** D1's five statements with their origins and one-line notes, each required, and "cannot say"
  where the evaluator no longer knows; and a `reviewRunId` unique to the run, by which each finding refers to the report
  that explains it (D4).
- **After a compaction:** continue from these instructions; in the review root every ARC command is refused; a pending
  recovery marker is cleared with the command the recovery text printed, and the review continues whether or not that
  succeeds.

**Fixed-finding pointers carry the location only.** `projectFixedFindingPointers` keeps a finding's `locus` and drops
its `title`, and the pointer line prints the locus alone. The sentence beside the pointers, which today asks the
successor to sweep for siblings of "the listed defect classes", asks instead for a sweep for siblings of whatever was
fixed at those locations. A locus is free text the earlier evaluator wrote (`ReviewFindingLocusSchema`), printed
unedited in both places.

Called again on a pending review, prepare replays it with its stored instructions (`replayReadyLocalAdmission`), as
today.

### D4 — In a chunked pass

Only the aggregate is attested (`code-review.md` § Local operation), and it consumes the chunk and seam reports
(`code-review-standard.md` § Chunked local-carrier mode). ARC prints one instruction text for the review and keeps no
record of a chunk, so the caller hands every evaluator its inputs.

| Handed to       | What                                   | Written by                  | Counts as                 | Attest can check                       |
| --------------- | -------------------------------------- | --------------------------- | ------------------------- | -------------------------------------- |
| Every evaluator | ARC's printed instructions and rubric  | ARC, relayed by the session | Not disclosed             | No                                     |
| Every evaluator | Its scope, and governing documents     | The session                 | Neutral pointer           | No                                     |
| Any evaluator   | The review method's own prompt text    | The method, by the session  | The method's text         | No                                     |
| Seam            | Summary sections of child reports      | The child evaluators        | Assigned                  | Its writer's disclosure is in the list |
| Aggregate       | Chunk and seam reports                 | Their evaluators            | Assigned                  | Its writer's disclosure is in the list |
| Aggregate       | Partition and coverage facts           | The session                 | Neutral pointer           | No                                     |
| Successor       | Earlier findings, as reported          | The earlier evaluators      | Assigned                  | No                                     |
| Successor       | Where fixes were made                  | The session                 | Neutral pointer           | No                                     |
| Any evaluator   | A summary the session wrote, or others | The session                 | The caller's, by its kind | Only when the evaluator names it       |

- **Each contributor discloses.** Every chunk and seam evaluator makes the five statements, and the attested disclosure
  lists every contributor's beside the aggregate's own. The label is the worst across them.
- **The report's shape.** A local carrier may run the review through `adversarial-review`, whose report is findings,
  withstood and a verdict. That report gains two optional parts, used by a code review's evaluators: the disclosure, and
  a summary section when a seam will read the report.
- **A report goes on as its evaluator returned it.** The caller writes no summary of a report and edits none: a seam
  reads the summary section its child wrote.
- **A returned report leaves the review root.** In every local review, chunked or not, the caller keeps a returned
  report outside the root for as long as the review's findings are unanswered, where its run's `reviewRunId` finds it
  whatever the file is named, and leaves no copy in the root. A finding refers to the report that explains it by that
  run's `reviewRunId` and not by a path (`evidenceUrlOrId`, which takes any non-empty text), so moving the report does
  not break the reference. The explanation is in that report and not in the receipt, and attest can remove what is in
  the root (`releaseWithinLock`).
- **A successor's earlier findings** reach it as the earlier evaluator reported them, where the method in force directs:
  `adversarial-review.md` gives pass two onward its `prior-findings`. They count as assigned on the evaluator's
  statement and show in the line; attest checks nothing about them (Limit L3). Where ARC itself prints an earlier
  finding's location (D3), that is ARC's text and is not disclosed.
- **When a contributor returns,** the caller reads its disclosure. A missing or "cannot say" answer goes back to that
  evaluator, which supplies it; the contributor is rerun only when it cannot. On an author's run or a separation failure
  the caller reruns the contributor without asking. A rerun takes with it every report that read the contributor's
  report: a seam, the aggregate, and, since ready scopes may run concurrently in one root, a sibling that read it and
  whatever read that sibling. Where the caller cannot tell whether a report read the replaced one, that report is rerun
  with it. A replacement that itself read the report it replaces is rerun too, even where it found that report for
  itself. The other chunks stand.
- **Attest's checks on a chunked review establish one thing:** every report of this pass that an evaluator names as
  assigned has its writer's disclosure. There are three checks, all over what the attest request carries and the
  prepared state:
    - in a review the prepared state records as chunked (`scopeMode` in `LocalReviewStateSchema`), the aggregate names
      at least one report of its own pass as assigned;
    - the list holds at most one disclosure for each `reviewRunId`, and none with the aggregate's;
    - every report that any disclosure in the request names as assigned from this pass has its writer's disclosure in
      the list, matched by `reviewRunId`.

  Any failing is a missing disclosure. A disclosure in the list that no one names counts toward the worst label like
  any other. A report of the pass that reached an evaluator any other way needs no writer match: found by the evaluator
  or loaded by its harness, it shows in the line and the run counts; directed there by the caller, it is a separation
  failure, which the Owner may accept.
- **At attest,** the backstop for a caller that did not look: any check failing stops as a missing disclosure; a
  contributor's author's run stops as an author's run; a contributor's separation failure stops as one. The Owner's
  acceptance exists only here, on the aggregate's result, whose stop shows every contributor's disclosure.

### D5 — What `arc review local attest` does

- **Where the check sits.** In `attestLocalReviewFromWorkingState`, after every refusal attest has today: the branches
  for a failed, unavailable or partial result, the comparison against an already-recorded receipt (the `existing` branch
  there, and `replayEndedLocalAttestation` on the stored route), and the expired, stale-target, authority and guidance
  checks. It is the last step before the receipt is published, so it applies only to a complete result that would
  otherwise be recorded, and a retry of a recorded attest is compared with its receipt and never refused.
- **Three stops.** At that point attest returns one of three typed stops instead of recording, each a state of
  `LocalAttestEnvelopeSchema` beside `not-attestable`, with no receipt recorded:
    - **`disclosure-missing`:** no disclosure; a statement answered "cannot say"; or, in a chunked review, any check
      of D4 failing. Its continuations: attest again once the evaluator has supplied the answers, or rerun where it
      cannot. No acceptance is offered.
    - **`author-run`:** the label is an author's run. Its continuation: a rerun by an evaluator that did not work on the
      change. No acceptance is offered.
    - **`separation-failure`:** the label is a separation failure and no matching acceptance came with the request. The
      stop carries the rendered disclosure, the digest, and both continuations: attest again with the Owner's
      acceptance, or rerun.

  Each stop names the condition and its continuations, as `DEV-RULES.PROJECT` § Recovery-complete refusals requires.
- **A stop writes nothing:** no receipt, no state, and no lane attempt beyond the pending one prepare recorded
  (`recordPreparedLocalAdmission`). The review stays prepared and its root stays in place. The stopped result is the
  session's to hold until the Owner answers and, where a rerun is chosen, until the discarded run's findings have been
  presented (D6). ARC gives the session no rules for holding it (Limit L4).
- **The digest** covers the prepared review's operation id; the work item the operation reference resolves to, where the
  store keys the operation under one (`NativeReviewOperationReferenceSchema`); and the result as
  `normalizeLocalReviewResult` returns it, bindings and disclosure included. Less would not do:
  `LocalAttestRequestSchema` keeps the operation id outside the result, a result may omit every binding, and
  `createLocalReviewAdmission` derives the operation id without the work item, so a digest of less would match the same
  report sent against another prepared review.
- **An acceptance** names who accepted, when, and the digest. It travels in the attest request beside the result. Attest
  recomputes the digest, so an acceptance of one run on one prepared review cannot record another, and it checks the
  acceptor as `validateActors` checks a disposition's approver: the active local identity. The receipt then keeps the
  disclosure, the label and the acceptance. The one-line notes, in the fourth statement and on each caller-directed
  name, are the acceptance's record of what reached the evaluator, which `source-grounding` requires so later readers
  can weigh it.
- **Every vehicle.** The check sits on the path that a work unit's, an Errand's and a delivery member's attest share:
  `attestLocalReviewFromWorkingState` resolves a member's authority separately and then joins it. No vehicle is exempt.
  A member's target is verified and never re-derived (`confirmLocalReviewTarget`), so it does not read as stale; a
  member rebuilt since it was admitted can be refused where attest resolves its authority (`authenticateMember`), ahead
  of this check, as today.
- **Why attest refuses.** An author's run never counts, and that is not a default: the session cannot judge whether a
  check applies to its own work. A separation failure counts only by the Owner's word, because the session that relays
  it is the author whose reasoning reached the evaluator. `code-review.md` has the session take it to the Owner as
  accept or rerun and never choose between them itself.

### D6 — Every way a run ends

Only attest acts on a stop. Every other command sees a stopped run as the pending review it is, exactly as today. A
delivery member's review stops the same way; the two moved-head rows are for a work unit and an Errand.

| How it ends                                        | What is kept                     | Resume, and prepare called again                           | Its findings                                           |
| -------------------------------------------------- | -------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------ |
| Recorded: independent, or accepted by the Owner    | The receipt, with the disclosure | Resume: its action today, with the line. Prepare: as today | The ordinary route, from the receipt                   |
| Recorded, then the head moves                      | The receipt                      | As today: review the current head                          | As today                                               |
| Stopped: separation failure                        | Nothing by ARC                   | As today for a pending review                              | Accepted: from the receipt. Rerun: a standalone report |
| Stopped: author's run                              | Nothing by ARC                   | As today for a pending review                              | A standalone report: an author's run                   |
| Stopped: missing disclosure                        | Nothing by ARC                   | As today for a pending review                              | A standalone report: runner not established            |
| Head moved before attest could record              | Nothing                          | As today: review the current head                          | As today                                               |
| Failed, unavailable, partial, cancelled or expired | As today                         | As today                                                   | As today                                               |

- **A rerun** by a fresh evaluator of the same kind: `arc review local prepare`, called again, returns the pending
  review with its stored instructions (`replayReadyLocalAdmission`). The new run reports the prepared evaluator identity
  and its own `reviewRunId`, and its result is attested on the same prepared review. By a different kind of evaluator:
  cancel and prepare again, as today (`replayRequestFromState` keeps the prepared identity, and
  `createLocalReviewReceipt` rejects any other).
- **While a stopped review waits** it holds off a hosted request at that head and counts against no ceiling, as any
  pending review does. An acceptance has no deadline of its own; if the root has expired by then, attest and prepare
  answer as they do today for an expired review.
- **Findings of a run that was not recorded** (a stopped run that was rerun, or a chunk or seam the caller replaced
  before attest) are no producer's, and the project's rule for an observed defect still holds for them (`DEV-RULES.ARC`
  § Discovered Work Routing). The session holds the report and takes it up once no review is in flight and no further
  pass is yet prepared. It then verifies each finding at source as the head then stands and presents what the recorded
  result did not also report, by the route `code-review.md` § Author check uses for findings with no producer: a
  standalone report through `review-triage.md`, approved as a complete set, with no response command. It waits because
  a work unit's or an Errand's ordinary response and its verified-fix replay confirm their target from the checkout and
  refuse one with uncommitted changes (`confirmResponseTarget`; a superseding response accepts its own expected fix
  paths and no others, `confirmLocalReviewCorrectionTarget`), and a commit under a pending review moves its target. A
  child report the recorded aggregate incorporated is triaged once, through the aggregate. Whether a run counts and
  whether its findings are true are separate questions. What losing such a report costs is Limit L4.
- **A head that moved,** for a work unit or an Errand, takes the lane's existing route on either side of the append:
  `stale-target`, and a review of the current head. A finding only the stale run saw is the session's to raise as
  discovered work.

### D7 — Where the line is shown

The line renders a recorded result's label, each named file and report with its origins, everywhere the evaluator
worked, the kinds of what it was given, with the one-line notes D1 requires, and, for an accepted separation failure,
the acceptor and time. A receipt with no disclosure member renders "disclosure not recorded".

- `arc review local attest` returns the line with a recorded result. `arc review local resume`, for an ended review, and
  `arc review reduce` keep the state and action they return today and add the line, read from that review's receipt
  (`resumeEndedLocalReview`, `reduceLocalReceipt`). For a work unit and an Errand all three confirm their target from
  the checkout (`confirmLocalReviewTarget`) and refuse one with uncommitted changes, as today.
- `code-review.md` has the session show the line in the findings ask and beside a clean result. Both follow an attest or
  a reduce on a clean checkout, so the Owner sees the line once for each local result that reaches a findings ask or a
  clean report. A result attest records as its target goes stale returns `stale-target / prepare-current-target` with
  its receipt recorded and reaches neither, so its line is not shown.
- At a work unit's publication ask and an Errand's merge ask this design shows nothing (Non-Goals). A session that wants
  the line again reads it from resume or reduce, on a clean checkout that holds the review's operation record; on the
  in-repository path another clone does not hold it (`LocalReviewOperationStateStore.readOperation`). At a work unit's
  publication stop the checkout can hold a staged review copy, which both refuse: the convergence attestation stages one
  where state is stored off-branch, the project tracks design documents as specs and a spec is stored
  (`exportWorkUnitSpec`), and `prepare-work-unit.md` commits nothing until `integrate-work-unit.md` Step 1.

### D8 — A void

A void is the Owner's option on a run that counted: the Owner-directed additional complete pass that `code-review.md` §
Convergence already defines, asked for a different reason. That procedure governs it unchanged, and this design adds no
record, verb or check for it.

- It concerns coverage, not findings. The voided run's findings are verified and dispositioned as `review-triage.md`
  requires, which allows `reject` only for a finding that is invalid, against governing standards or outside the change.
- What this design adds is the reason to ask: the line, at the findings ask and beside a clean result.

### D9 — A review root and the CLI

In a local review's root the CLI refuses every ARC command, so no ARC command run there hands an evaluator the author's
state. The hook scripts and the recovery handlers do not change.

- **Where the check sits.** `cli.ts` has one `program`, and its program-level `preAction` hooks run before every
  command: the dev-build guard (`runDevBuildGuard`) and the projection hook (`registerProjectionHooks`), which reads the
  store. The root check is registered ahead of both and reads no command option, so `--skip-projection` does not pass
  it.
- **Recognising a root, at no cost elsewhere.** `createLocalReviewSourceDescriptor` places every root at
  `arc/review-gate/materializations/<operation id>` under the Git common directory. The check first tests whether the
  working directory's path contains those segments, separated by either `/` or `\`, so a directory anywhere inside a
  root matches. That is a string comparison with no Git process and no store read. Only on a match does it ask Git for
  the common directory, in one call made at the path up to and including the operation id and not at the working
  directory. It is a root when that path is the operation's path under the common directory, compared after resolving
  each to its real path. So everything inside a root is refused, a worktree or a separate repository made there
  included: ARC looks upward for its project past a Git boundary (`resolveArcRoot`), so a command in a nested repository
  with no `.arc` of its own would read the root's project and, through it, the author's state. The cost is that a
  project's tests cannot run ARC commands in a repository they create inside the root. A command run from any path the
  comparison excludes pays nothing more; a checkout whose path only looks like a root pays the one call and is not
  refused. ARC makes no link at or below `arc/` in the Git common directory; a root whose real path lacks those
  segments, because someone else made a link there, is not recognised (Limit L10).
- **What runs in a root:** only what the CLI serves before any hook runs, which is help and version output: Commander 15
  answers both while parsing, before it calls `preAction` hooks. A `--schema` request is handled inside its command's
  action, so it is refused like any command. No setting adds a command: a setting would be read from the root's own
  `arc-config.yml` (`readConfigSettings`), which is the change under review, so its value would govern a review before
  anyone approved it. An evaluator runs a project's own commands directly.
- **Attest is not run from a root.** `readLocalReviewLiveContext` finds the work unit, or the Errand's record, by the
  current branch, and a root is detached. The authoring session attests from its own checkout, as today.
- **The refusal** names the condition and the continuation: this checkout is a local review's root; recovery and session
  entry do not apply here; continue the review from the instructions you were given; if a recovery marker is pending,
  clear it with the command the recovery text printed, and continue whether or not that succeeds. The clear command runs
  the clear script from the checkout's top level (`markerClearCommand`), which in a root is the reviewed head's copy;
  where a change removes or renames that script the clear fails, the marker stays claimed, and the recovery text is not
  injected again until a later compaction writes the marker anew (`claimPendingInjection`). The refusal is a state of
  its own, not a recovery stop, since the recovery text says to keep a marker when recovery stops
  (`buildRecoveryInstructions`). The review itself stays reachable, as `DEV-RULES.PROJECT` § Recovery-complete refusals
  requires.
- **The refusal's output.** The command exits with a non-zero status, writes the refusal on stderr prefixed `error:`,
  as the stale-build refusal does (`runDevBuildGuard`), and writes nothing on stdout, a command asked for JSON included.
  The Codex seed hook depends on the non-zero status: `writeMarkerFromResult` writes its fallback marker for a seed
  command that failed. Where `cli-output-contract` later gives refusals composed in this hook a typed verdict, that
  verdict replaces the text and keeps the non-zero status.
- **What that covers:** `arc recover audit`, `arc status --session-init` (with or without `--write-compaction-seed`),
  `arc agenda session-init` and `arc status --recover`, which ARC's recovery text, hooks and session entry tell a
  session to run, and equally `arc locus`, `arc view`, `arc inbox`, `arc check` and every other command.
- **ARC's own handling of a root** goes through Git, not the ARC CLI (`review-materialization.ts`), so the refusal does
  not reach it. Releasing a root cleans it with `git clean -ffdx` in place of today's `-fdx` (`releaseWithinLock`). A
  repository or worktree left inside a root survives `-fdx` and makes `git worktree remove` fail, after attest has
  recorded its result and again on every retry.

What an evaluator in a root meets after a compaction, where the hooks are active:

- **Claude Code:** `session-start-compact.mjs` first runs `arc status --session-init --write-compaction-seed` in the
  session's project directory, then injects an instruction naming `arc recover audit`. In a root both are refused. The
  hook injects whether or not its seed write succeeds, so the evaluator gets the audit instruction, then the refusal and
  its continuation.
- **Codex:** `pre-compact-seed.mjs` runs the seed command in a child process whose output the evaluator never sees. The
  command is refused, and `writeMarkerFromResult` writes its fallback pending marker for a seed command that failed.
  `buildRecoveryInstructions` then tells the evaluator to run the seed command and the audit; both give the refusal,
  which says to clear the marker. The marker is cleared by a `node` script, not an ARC command, so the refusal does not
  block it, and the review continues whether or not it succeeds.

Where the hooks are not active, or under Codex cannot write, nothing of ARC's fires after a compaction: no marker, no
instruction, and no author file named. Codex skips an untrusted or modified hook definition silently, in
non-interactive runs too, and `writeFallbackPendingMarker` writes under the primary checkout (`resolveRepoRoot`), with
`pre-compact-seed.mjs` exiting quietly when that fails. The instruction prepare prints (D3) carries the continuation for
that case.

- **After a compaction the disclosure may be out of reach.** A summary can keep a preferred fix and lose where it came
  from. The evaluator answers "cannot say", attest stops for the missing disclosure, and the run is repeated.
- **The guarantee is by the directory a command runs in.** Under Codex, `resolveCodexExecutionCheckout` runs the
  pre-compaction seed command in the most recent command's checkout when that is a registered, ready transient, and
  `buildRecoveryInstructions` then prints an audit command naming that seed by path. Run from the root, that audit is
  refused. Run from the other checkout it recovers there, which is working outside the root, and the disclosure's third
  statement names it.
- **Which evaluators this reaches:** one working in the root prepare returned, which the instructions name as where a
  separate session starts. A subagent in the author's checkout is covered by the `agent_id` exit of the seeding and
  injection hooks. A separate session started in the author's checkout would get the author's full recovery page; the
  instructions and the disclosure's first and third statements cover it. A clone the caller made is the caller's
  affair: recovery there answered `stop` and named no author file.

### D10 — Stored records

- **One optional member of the receipt.** The disclosure, the label and an acceptance are one optional member of
  `ReviewReceiptV2Schema` (registered as `review-receipt`, version 2), passed through `createReviewReceipt`, which
  builds a receipt from a fixed list of fields. Only local review creates receipts (`createLocalReviewReceipt`). This is
  an addition: no field, value or kind is narrowed, removed or moved, and no record an older build's sweep reads moves.
- **Both storage routes keep it.** Where state is stored off-branch, the receipt lives in the work item's
  `review/outcome` record (`local.receipt`); on the in-repository route it is appended to the repository-shared receipt
  ledger (`ForwardReceiptLedgerRecordSchema`). Both result digests (`localResultDigest` and `reviewOutcomeResultDigest`)
  cover it, and every replay comparison compares it (`publishLocalReviewReceipt` refuses a differing receipt as
  `conflicting-replay`). So a disposition set stays bound to the result the Owner saw, and a retry carrying a different
  disclosure is a conflicting replay.
- **An absent member leaves an older receipt's digests unchanged.** The receipt is registered `strict-current`, and the
  project's pre-release posture changes it in place with no migration reader. A build from before this design that reads
  a receipt carrying the member stops with a malformed-record error (Limit L6).
- **No other stored shape changes.** The evaluator's result and the acceptance are attest request inputs. The prepared
  state, lane attempts, lane reads and configuration do not change. `arc review respond`, `arc review status`,
  `arc review resolve`, `arc review lane read`, `arc review pre-publication` and `arc review local resume` for a pending
  review need no change: they read receipts and lane attempts, and a stopped run has no receipt and only the pending
  attempt prepare recorded.
- **A review prepared before this design.** No reader tells a review prepared before it from one prepared after it. Its
  stored instructions lack D3's additions, so its evaluator would not know to disclose and attest would stop it for the
  missing disclosure. Under the pre-release posture, which clears development state instead of adding readers for it,
  pending local reviews are cancelled and prepared again at landing (Rollout and coordination).
- **When the guarantee starts.** A result is checked by the CLI that attests it. A CLI from before this design still
  records a complete result with no disclosure, and that receipt renders "disclosure not recorded". Where one installed
  CLI serves every checkout, the upgrade starts the guarantee for all of them. In this repository each checkout runs the
  CLI built from its own branch, so it starts for a checkout when its branch has merged a base that holds this design
  (Limit L7).
- **When the refusal starts.** The refusal is the CLI's that runs in the root. Where one installed CLI serves the
  project, it starts at the upgrade. In this repository `npx arc` in a root can run the primary checkout's build or the
  reviewed head's, so the refusal holds once both come from a base that holds this design (Rollout and coordination,
  Limit L7). Where the CLI that runs has no refusal or cannot load, the instructions prepare printed (D3) carry the
  continuation.

### D11 — Shipped method text

Each change is made in the package source and its `.arc/` copy, and names no work unit or planned change.

- **`code-review.md`:**
    - § Local operation: a separate-session evaluator starts in the returned review root; the evaluator returns its
      result and disclosure to the caller, and the caller submits them to `arc review local attest` from its own
      checkout, on every outcome, in place of today's sentence that the evaluator submits to attest; each finding refers
      to its report by the run's `reviewRunId`, and the caller keeps a returned report outside the review root, where
      that id finds it, for as long as its findings are unanswered, and leaves no copy in the root (D4); the session
      reads each returned disclosure; on `disclosure-missing` it asks the evaluator for the answers and reruns only
      where it cannot; on `author-run` it reruns with an evaluator that did not work on the change; on
      `separation-failure` it takes accept or rerun to the Owner, never chooses itself, and sends an acceptance with the
      same result.
    - The findings round and the clean report: show the line (D7).
    - Findings of a run that was not recorded: the standalone-report route and when it is taken up (D6).
    - § Convergence: a void is the Owner-directed additional complete pass, asked because of the line (D8).
- **`code-review-standard.md` § Chunked local-carrier mode and `review-chunking.md`:** between them, every rule D4 gives
  the caller, what it does when a contributor returns included.
- **`adversarial-review.md`:** the report's two optional parts, and that `prior-findings` are handed as reported (D4).
- **`review-triage.md`:** a standalone report from a run that was not recorded says what it is (an author's run, a run
  whose runner was not established, a separation failure that was not accepted, or a replaced chunk or seam report) in
  place of today's wording as author self-review.
- **`session-recover.md`:** one line: recovery does not apply in a local review's root, where every ARC command is
  refused; whether the command was refused or failed, clear a pending marker, and continue the review whether or not
  that succeeds.

### D12 — The new ADR

A new ADR under `.arc/reference/adr/`, written with the implementation and delivered in the change that completes this
work, records one decision: a local review's evaluator is kept a non-author by what ARC places, by disclosure, and by
attest refusing what the disclosure rules out, not by sealing it. It covers the three layers of an evaluator's context,
the five statements and who makes them, an exposed run counting by default, the three stops and that a stop writes
nothing, the Owner's acceptance and its digest, the void as the existing additional pass, the chunked pass's rules, the
location-only pointers, the CLI's refusal in a review root, the disclosure's place in the receipt, launching as later
work, and sandboxing decided out. It cites ADR-036, whose tenth point and 2026-12-01 amendment record the runner rule
for planning reviews, and ADR-029's division of review authority.

### D13 — What each command does

- `arc review local prepare`: prints where to work, the instruction to disclose and how to continue after a compaction,
  and fixed-finding pointers as locations only; called again, replays a pending review, as today.
- `arc review local attest`: records the disclosure, label and any acceptance in the receipt, or returns one of the
  three stops; takes an acceptance.
- `arc review local cancel`: unchanged; needed only to change the kind of evaluator.
- `arc review local resume`, for an ended review, and `arc review reduce`: return the line, on a clean checkout as
  today.
- Every command, in a review root: refused, help and version output aside.
- Unchanged outside a root: `arc review respond`, `arc review status`, `arc review resolve`, `arc review lane read`,
  `arc review pre-publication`, `arc publish`, `arc recover audit`, the session-init commands, the hosted commands and
  the hook scripts.

### Decision record

**ADR dispositions:**

- **A new ADR (D12)** for the decision it records and everything it covers.
- **`none`** for the planning order and routing: this design landing ahead of the change of the shipped default, the
  two planned units for root placement and launching, the retirement of the earlier review-checkout lifecycle work, the
  cohort, the inbound routing, and leaving the line at the publication and merge asks, delivery members and a moved head
  to the lane's existing behavior. They meet none of the five criteria.
- **`none`** for appending the instruction in `localReviewerInstructions`, for which command returns the line at each
  stop, and for how a finding refers to its report, where the caller keeps it and how a release cleans a root: tactical
  choices.
- **`none`** for cancelling pending local reviews at landing instead of reading them, and for stating Limit L6 and its
  way out instead of landing the receipt's reader first: temporary choices under the pre-release posture.

**Boundary fit:** `stays one WU`. The disclosure, what attest does with it and the refusal in a review root are one
concern: what an evaluator may have loaded and how that counts. Where the root sits and ARC launching the evaluator are
separate concerns with their own design questions, each a planned unit depending on this one. The evidence: about 850
to 1,400 changed lines and a spec well under 1,500 lines, below the project's size marks for returning the boundary to
the Owner.

**Class:** `Heavy`, on the derivation trigger. The design composes existing ARC patterns (the runner rule of
`source-grounding`, typed attest states, the receipt, the CLI's `preAction` hooks), so not `Novel`.

## Alternatives & Rationale

- **Class an exposed run ineligible and replace it** (the August direction). Rejected: it spends a complete review to
  repair an exposure the Owner can weigh in one line. A rerun is the Owner's option instead (D8).
- **Seal the evaluator here, by launching or sandboxing it.** Launching is a separate concern with its own design
  questions (whether the default launches, how a result returns, what trust a configured command gets) and rules out
  harness subagents; it is planned work. Sandboxing is decided out (Non-Goals).
- **Choose the root's placement now.** Rejected: its proof is unfinished (a subagent's read outside the workspace, LFS
  objects, a clone's cost on a large repository, macOS and Windows, sandboxed sessions), and the change of the shipped
  default needs the disclosure and attest's use of it, not a clean root. The refusal in D9 does not depend on placement.
- **Exposure classes that ARC computes from the account.** Rejected: a class would claim more than an evaluator's own
  account supports. The evaluator makes the statements, and the label reads only what they say.
- **Leave a separation failure and an author's run to method text.** Rejected: the run would count from attest and the
  session's ask would carry accept or rerun, but that session is the author whose reasoning reached the evaluator, and
  the design would then enforce nothing.
- **Hold a run's standing in the lane, with a decision record for the void and the acceptance.** Rejected: the reduce,
  the resume command, the pre-publication route's provisional signal, the coverage chain a later look reads and both
  ceiling counts would each need to know a run was set aside. Refusing at attest keeps the Owner's word as the gate with
  none of that. It gives up a stored trace of a refused run.
- **Have a void reject the run's findings as a set.** Rejected: `review-triage.md` allows `reject` only for a finding
  that is invalid, against governing standards or outside the change, and an exposed evaluator can report a real
  defect.
- **Make a void hold past the publish-ready mark here, by adding the Owner's additional-pass decisions to the readiness
  binding.** Rejected: it was not one change, and the publication boundary is being redesigned elsewhere (Non-Goals).
- **Count a file the evaluator loaded itself as a separation failure.** Rejected: it contradicts the runner rule the
  design applies, under which a file loaded by the evaluator is incidental exposure.
- **Answer `ready` in a review root, or answer for a root command by command** (a status of the audit's own, the
  question asked where a load set is built, or a list of named commands). Rejected: `ready` requires a seed, an envelope
  and a locus comparison, and each list missed a command that hands out the author's state (`arc agenda session-init`,
  `arc status --recover`, `arc locus --json`, the handoff status). One check where every command starts covers all.
- **Stop the hooks writing a pending marker in a root.** Rejected: with no seed and no marker, no Codex hook fires after
  compaction, and the evaluator is told nothing.
- **Allow `arc review local attest` in a root by default, with a project setting for more.** Rejected: attest cannot
  resolve its work unit from a detached root, and the setting would be read from the change under review.
- **Leave the fixed-finding titles as shipped.** Rejected: the instructions are something ARC places, and the titles are
  the author's text. Printing nothing was weighed too: the successor would lose its pointer to re-check the fixes.
- **Mark each prepared review with whether its instructions asked for a disclosure, and refuse the unmarked.**
  Rejected: it is a reader for development state, which the pre-release posture rules out.
- **Store the disclosure beside the receipt, in the local outcome.** Rejected: one of the two storage routes keeps no
  outcome record, and replay compares receipts.
- **Remember a stop on the pending review.** Rejected: it then had to be defined at attest, resume, a replaying prepare,
  cancel, stale retirement (`retireStalePendingAdmission`) and the expiry sweep, for a work unit, an Errand and a
  delivery member, each an exact rule across interruptions. Prepare already records a pending attempt, so a session that
  forgets a stop is told to wait or to launch.
- **Record the Owner's rerun decision at attest and refuse cancel until it is made.** Rejected: it guards against a
  session that hides a stop, which is dishonest relaying, and taking the result from the evaluator's process is what
  closes that.
- **Give the session rules for holding a stopped result: a file named by the operation id, looked for before a launch.**
  Rejected: a same-kind rerun reuses the operation id, an interrupted session re-enters through resume and never
  launches, and a cancel to change evaluators removes the file early. The loss is stated instead (Limit L4).
- **Have the Owner accept a chunk's separation failure when the chunk returns.** Rejected: the acceptance binds to the
  result attest records, which does not exist yet.
- **Classify a named contributor with no disclosure as a separation failure.** Rejected: the Owner could then accept a
  run whose authorship answer was never given.
- **Have attest check the root for files an evaluator left.** Rejected: a chunked pass runs its chunks, seam and
  aggregate against one root and ends in one attest, so a check at attest runs after every evaluator that could have
  read the file. Reading one is the disclosure's second statement.
- **Check an exact match between the contributor list and every report read.** Rejected: with seams of seams it has to
  follow who read whom from the aggregate down, over chunks ARC has no record of. The chunk-series driver supplies the
  complete list (Non-Goals).
- **Widen attest's second chunked check to a report an evaluator found for itself.** Rejected: a found report is named
  as the evaluator gives it, with no writer's run id for attest to match.
- **Look an earlier report up in the lane's history at attest.** Rejected: it checks a name the caller supplies and not
  the text handed over, and a same-kind rerun shares its operation id with the run it replaced
  (`replayReadyLocalAdmission`).
- **Add the line to the publish-ready result of `arc review pre-publication` and to `arc review lane read`.** Rejected:
  the command answers an unchanged ready Candidate from its saved boundary without composing
  (`readAdvancedPrePublicationReentry`); its progress read returns the current head's attempts
  (`readLaneProgressAcrossLineage`); with state stored off-branch a superseded Candidate's `findings` attempts are
  dropped from the inherited owners (`inheritedCandidateOwner`); on the in-repository path a clone with no repository
  identity record reads an empty lane (`readResolvedLane`); and that publish-ready result is being removed for a single
  Candidate (Non-Goals).
- **Exempt a delivery member from the check at attest.** Rejected: it needs a branch on the vehicle and would let an
  author's run count for a member.
- **Order a standalone report's fixes against an outstanding response by a rule on the commit.** Rejected: an applied,
  uncommitted fix already blocks the ordinary response and its replay, which confirm their target from a clean checkout,
  so the report waits until no review is in flight (D6).

## Cross-cutting Considerations

### Trust boundary

The disclosure is the evaluator's own account, relayed by the authoring session. It is as strong as the lane's result,
which travels the same way, and no stronger. The stops protect against a session that relays honestly and then skips the
ask; a session that misrelays is Limit L1. The acceptance is bound by digest to one result on one prepared review, and
its acceptor is checked as the active local identity; that the Owner gave it rests on the session's word, as every
relayed approval in ARC does (Limit L8). No setting read from the change under review governs it.

### Performance

The root check adds no Git process and no store read where the working directory's path lacks a root's shape, and one
Git call where it has it. `store-cross-call-sharing` counts Git starts at command start and fails when they grow, and
Errand `407e5efd` runs the tracked-state check once per command at the same point; whichever lands second re-reads the
other.

### Testing

- **Unit:** label derivation over every origin and kind; the digest's inputs; the three chunked checks; the pointer
  projection; root-path recognition, including a directory, a worktree and a separate repository inside a root, either
  separator, and a path that only looks like a root.
- **Integration:** each command D9 names, refused in a root without reading the store; the hook scripts driven with
  payloads in a root, as the existing harness-hook tests drive them; replay of a recorded attest.
- **End to end:** each stop, an acceptance, both reruns, and a delivery member's stop.
- **Platform:** root recognition compares paths and invokes Git, so its tests run on Windows and macOS at phase close,
  as `DEV-RULES.PROJECT` § Platform feedback at phase close describes.

### Rollout and coordination

- **Order.** This design lands ahead of `local-review-default`'s change of the shipped default, or with it. That unit's
  landing condition asks that a run that is the author's own never counts, that a run whose caller supplied the author's
  reasoning counts only with the Owner's acceptance, and that `arc review local attest` decides both from the
  evaluators' disclosures. D2 and D5 meet all three; the cases it leaves open are Limits L1 to L3, L8 and L9.
- **At landing.** The primary checkout moves to a base that holds this design and is rebuilt, since a command in a root
  can run that build (D10). Each live checkout on ARC's own projects merges base before its next local prepare or
  attest, and a local review pending there is cancelled and prepared again after that merge, once. The refusal is then
  checked once at a prepared root's top level. The project manager times these with this repository's switch of
  `review.standard_sources`.
- **An abandoned branch.** Before removing the checkout of a branch that ran a local review on this design and will not
  land, run `arc review local resume` there for its last review. It first releases every finished review still pinned
  (`sweepLocalReviewSources`), which an older build cannot do for a receipt it cannot read (Limit L6).
- **Rule files.** The `session-recover.md` line goes through the project manager to the session that owns the rule
  files, `naming-conventions`' session since its activation.
- **`cli-output-contract`** (held) composes the stale-build refusal as a typed verdict in the same `preAction` hook.
  Until it lands this refusal's output is D9's; whichever lands second re-reads the other.
- **`review-orchestration-right-sizing`** owns the throughline, the continuation shape and the publication boundary's
  redesign. Its findings ask shows the line and carries attest's accept-or-rerun stop. This design changes nothing
  `arc review lane read` or `arc review pre-publication` returns.
- **`chunk-scope-binding`** builds after this design: its driver keeps reports, launches evaluators under this contract,
  and carries each contributor's disclosure into the aggregate.
- **`review-evaluator-launch` and `review-root-placement`** build on this design.

### Assumptions

- A harness reports a subagent with `agent_id`. The hooks' own comment records that as verified on Claude Code 2.1.294
  and Codex 0.160.1.
- How harnesses beyond the two tested treat a directory never seen before is unknown. Where one fires the hooks, D9's
  refusal applies; where it does not, nothing of ARC's fires.
- The design takes one globally installed CLI per project as the ordinary case; how one installed CLI is shared across
  a project's checkouts was not checked.

### Stop-and-redo cases

Where an exact rule would have to hold across a race, the design stops and redoes instead. Each case's cost and
expected frequency:

- **An acceptance that arrives after the target moved.** Refused as `stale-target`, and the current target is reviewed:
  one full review. A target moves with a commit on the branch, and also when base moves so that the merge base changes
  with no commit on the branch (`deriveFromCheckout`). A delivery member does not read as moved. Frequency not measured:
  it is the rate at which either happens while one answer is pending.
- **A contributor that cannot supply a missing answer.** Caught when it returns, as the method requires, it costs that
  contributor's run where no other evaluator has read its report; since ready scopes may run concurrently in one root, a
  sibling that read it, and whatever read that sibling, are rerun with it. Caught at attest, by a caller that did not
  look, it costs that contributor, everything that read it, every seam above it (`review-chunking.md` allows seams of
  seams) and the aggregate. Frequency not measured. It happens when an evaluator compacted during its chunk, or when a
  separate evaluator session ended after returning an incomplete disclosure.
- **An evaluator that lost where something came from.** After a compaction it answers "cannot say", and the run is
  repeated: one evaluator run, or for a contributor the costs above. Frequency not measured.
- **A report whose reading of a replaced one cannot be told.** It is rerun with the replaced report (D4): one more
  contributor run, and whatever read it. Frequency not measured; it takes concurrent scopes in one root and a found
  report named without a writer's run id.
- **A replacement that read the report it replaces.** It is rerun with whatever read it (D4), at the costs above for a
  contributor. Frequency not measured.

### Stated limits

What no observation ARC makes can witness, with each limit's loss, frequency and route to closing:

- **L1 — The disclosure is relayed by the author.** Loss: a report or result altered under its evaluator's name before
  attest, or a disclosure the session misrelays, is not detected. Frequency: not measured; it takes a session that
  relays dishonestly. Route: `review-evaluator-launch`, which takes the result and its disclosure from the evaluator's
  process. It does not reach an acceptance (L8).
- **L2 — A chunked review's completeness.** Attest cannot see a contributor left out of the list by a caller whose
  evaluators do not name its report as assigned, a chunk that never ran, or a report the aggregate was handed and did
  not read; the first shows in the line only where an evaluator names that report as found. Nor can it tell apart two
  writers that reported one `reviewRunId` when the list holds only one of their disclosures, since report names are the
  evaluators' own; where it holds both, D4 stops it. Loss: a chunked review can count with a contributor missing or a
  scope unreviewed. Frequency: not measured. Route: `chunk-scope-binding`'s driver, which supplies the complete list and
  holds a seam and the aggregate until what they read is audited.
- **L3 — A successor's earlier findings are taken on the evaluator's word.** Loss: a later pass handed a report the lane
  never recorded is not stopped; its line names what it was handed. Frequency: not measured. Route:
  `review-evaluator-launch`, where ARC hands a launched evaluator its inputs.
- **L4 — A stopped or discarded result the session loses.** ARC holds nothing of a stop. The session holds a stopped
  result until the Owner answers and, where a rerun is chosen, until the discarded run's findings have been presented,
  and it holds a chunk or seam report it replaced the same way. A report left only in the review root is removed when
  attest releases the root (`releaseWithinLock`), and no record keeps a replaced report's findings. Loss: lost anywhere
  in that span, a finding only the discarded run reported is gone unless its replacement reports it, and nothing prompts
  the comparison. Lost before the Owner answers, the accept-or-rerun choice also becomes a rerun: one evaluator run for
  a whole-target review; for a chunked review whose chunk and seam reports are kept (`adversarial-review.md` § Kept
  prompts and reports), the aggregate's run, or, where the stop was on a contributor's disclosure, that contributor,
  everything that read it and the aggregate; the whole pass where the reports are not kept. Meanwhile a session that
  re-enters through resume is answered `suspended / wait` until the pending review's lifetime ends (24 hours unless the
  prepare request set another; `resumeLocalReviewFromWorkingState`, `DEFAULT_LOCAL_REVIEW_FRESHNESS_MS`), while prepare
  called again answers launch at once. Frequency: not measured; asks that survived compactions do not bound it. Once
  this design lands the project manager keeps the count, from what sessions report of a stopped or discarded result they
  lost, since ARC records nothing of a stop, and brings `review-evaluator-launch` forward to the Owner if it is more
  than occasional. Route: `review-evaluator-launch`.
- **L5 — Reach outside the root.** An evaluator can open any path its process can read, including another registered
  checkout. An author-side session file or another review it opens is named by the first two statements, and a
  directory it works in by the third. A source file it reads from another checkout while working in the root is named
  by none: it carries no author reasoning, but the review may then have read code other than its target. Loss:
  coverage of the target, not the non-author guarantee. Frequency: not measured. Route: `review-root-placement` narrows
  what sits beside the root, and `review-evaluator-launch` sets a launched evaluator's reach.
- **L6 — An older build meets a newer receipt.** `ReviewReceiptFieldsSchema` is a strict object, so a CLI built before
  this design rejects a receipt carrying the member as malformed. In this repository each checkout runs the CLI built
  from its own branch, so these receipts exist from the first local review run on a build that holds this design,
  including this unit's own branch before it lands. An older checkout reads another work item's outcome only to decide
  whether a pinned review's sources can be released (`createNativeLocalSourceSweepRecords`), under the lock in which
  attest records its receipt and releases the review (`withRepositoryLocalReviewLock`). It therefore meets one only if
  attest recorded it without releasing the review: attest was interrupted, the release failed, or another work item's
  unfinished review shares the operation. On the in-repository route, which this repository does not use, the ledger is
  one record for the repository, so every ledger read fails once one newer receipt is in it, and only merging base ends
  that. Loss: that command stops with the malformed-record error until the checkout merges base or the review is
  released. Whatever it had recorded stays recorded. For an attest, that merge also moves a work unit's or an Errand's
  target, so the current target is then reviewed: one review. Frequency: not measured; it takes one of those three cases
  before the checkout merges base, and where one installed CLI serves every checkout no older build remains after the
  upgrade. Route: merging base, or releasing the review from a build that holds this design. If the writing branch never
  lands, only the second works (Rollout and coordination).
- **L7 — A CLI from before this design.** Where the checkout that attests has not merged base, its CLI applies none of
  the stops, and its receipt has no disclosure and renders "disclosure not recorded". Where the reviewed head or the
  primary checkout has not, the CLI that runs in the root can lack the refusal, so recovery there can name the author's
  files; the disclosure's first statement names what the evaluator read. Loss: the review counts without the stops, or
  its evaluator worked without the refusal. Frequency: not measured; only where a project builds the CLI from its own
  checkouts, as this repository does, and until each of the three is on a base that holds this design. Route: that
  merge.
- **L8 — An acceptance is relayed.** Attest checks that the acceptor is the active local identity (`validateActors`)
  and binds the acceptance to one result by its digest, but nothing witnesses that the Owner gave it. Loss: a session
  can record an acceptance the Owner never gave, and the receipt reads as accepted. Frequency: not measured; it takes a
  session that relays dishonestly. Route: none planned. It is the trust every relayed approval in ARC carries, a
  disposition set's approval included, and launching the evaluator does not reach it.
- **L9 — An exposure the evaluator does not remember.** A compaction can drop the memory of an exposure itself,
  whichever statement it belongs to, and not only where it came from; the evaluator then answers every statement, and an
  answer is wrong. Loss: a file or report it read, or author reasoning the caller gave it, goes unnamed, and a run that
  would have been stopped, or have needed the Owner's acceptance, counts as independent. Frequency: not measured. Route:
  `review-evaluator-launch` witnesses what ARC hands a launched evaluator; nothing planned witnesses what an evaluator
  opens itself, and a sandbox, which would bound it, is decided out.
- **L10 — A root whose real path a link changes.** Recognition reads the working directory's path (D9). ARC makes no
  link at or below `arc/` in the Git common directory, but where someone else made one and the root's real path lacks
  the segments D9 matches, the root is not recognised, and ARC commands run in it as in any checkout. Loss: the refusal,
  for that root. Frequency: not measured; it takes a link made by hand. Route: `review-root-placement`, which keeps
  recognition working wherever the root sits.

## Success Criteria

Each criterion names how it is checked.

1. **The root refusal.** In a review root, `arc recover audit` (with no seed, and with the seed path of the author's
   checkout), `arc status --session-init`, `arc status --session-init --write-compaction-seed --skip-projection`,
   `arc agenda session-init`, `arc status --recover`, `arc locus --json`, `arc view draft`, `arc check increment` and
   `arc review local attest --schema`, run at the root, from a directory inside it, and from a worktree of the same
   repository and a separate repository with no `.arc` made inside it, each exit non-zero with the refusal and its
   continuation on stderr and nothing on stdout, and none reads the store; `arc --help` and `arc --version` answer.
   Integration tests.
2. **Recognition cost.** A command run in a checkout whose path lacks a root's shape starts no Git process it did not
   start before; in a checkout elsewhere whose path has that shape, it makes one confirming Git call and runs.
   Integration test counting Git starts.
3. **The hooks in a root,** driven with payloads. Claude Code: the boundary seed write is refused, the injection
   follows, and the audit it names is refused with the continuation, with no author file named. Codex: the seed command
   is refused, the fallback marker is written, the commands the injected instruction names are refused, the refusal says
   to clear the marker and to continue whether or not that succeeds, and once it is cleared no further recovery text is
   injected; with the clear script absent from the root, the clear fails and no recovery text is injected until a later
   compaction; with the primary checkout read-only no marker is written and nothing is injected. Integration tests over
   the hook scripts.
4. **Prepare's instructions** name the review root as where to work and carry the disclosure instruction, the
   instruction that each finding refers to its report by `reviewRunId`, and the after-compaction continuation. A
   complete successor prepared after a fix round lists the fixed findings' locations with no titles and no mention of
   listed defect classes. Unit tests over `localReviewerInstructions` and `projectFixedFindingPointers`.
5. **The label.** A table-driven unit test: a fifth statement of yes gives an author's run; an excluded kind, or a
   caller-directed name, one also listed as assigned included, gives a separation failure; names found, harness-loaded
   or assigned, and neutral pointers, give independent; any statement missing or answered "cannot say", by the evaluator
   or a contributor, gives no label.
6. **Attest on an independent result.** An evaluator's search reaches an earlier report: the result names it as found,
   it is recorded, the receipt carries the disclosure and label, and the line names the report. An evaluator whose
   harness loaded working memory stating a preferred fix, with ARC's text as its only brief, is recorded with the file
   named. End-to-end tests.
7. **Attest's stops.** End-to-end tests, each asserting no receipt, no state and no lane attempt beyond the pending one:
    - a later message points the evaluator at the author's session notes: the name is caller-directed with a line on
      what it read, and attest returns `separation-failure`;
    - a brief carries the author's preferred fix: `separation-failure`, showing the one line saying what the fix was;
    - a fork of the authoring session: `author-run`, with no acceptance offered;
    - a statement missing or answered "cannot say": `disclosure-missing`, with no acceptance offered.
8. **The acceptance.** With the Owner's acceptance of the digest the stop carried, the result is recorded, keeps its
   label and acceptance, and its findings reach the findings ask from the receipt. The same report and acceptance sent
   against a different prepared review are refused; an acceptor that is not the active local identity is refused; if
   the target moved before the acceptance, by a commit or by base moving, attest answers `stale-target`. End-to-end
   tests.
9. **A chunked review.** Integration or end-to-end tests:
    - the aggregate names reports A and B as assigned and the list holds only A's disclosure: `disclosure-missing`, no
      acceptance offered; a chunked review whose aggregate names no report of its own pass stops the same way, whatever
      the list holds;
    - a contributor's separation failure stops the aggregate's result as `separation-failure`, and the stop shows every
      contributor's disclosure;
    - a seam names its children's summary sections as assigned, each belongs to a listed contributor, and the label is
      unchanged;
    - a chunk evaluator's search reaches a sibling's report in the shared root: it is named as found, the run counts,
      the line shows it, and attest does not require the sibling's disclosure;
    - the caller hands a seam its own summary of two chunk reports: the seam names it as caller-directed, and the
      aggregate's result stops as `separation-failure`;
    - two disclosures in the list carry one `reviewRunId`: `disclosure-missing`, no acceptance offered.
10. **A successor pass,** chunked or not, given the earlier pass's findings as reported and a list of where fixes were
    made: the first is named as assigned, the second as a neutral pointer, the run counts, and the line names the
    report and shows the second by its kind. Integration test.
11. **Reruns.** After a stop, a fresh evaluator of the same kind attests on the same prepared review under a new
    `reviewRunId`; an evaluator of another kind is refused until the review is cancelled and prepared again. End-to-end
    tests.
12. **Every vehicle.** A delivery member's evaluator reports a preferred fix its brief carried: attest returns
    `separation-failure`, as for a work unit. End-to-end test.
13. **Replay, release and the unreturned evaluator.** A result is attested, the reply is lost, and the same request is
    sent again: it replays the recorded receipt; a retry carrying a different disclosure is a conflicting replay. With a
    worktree or a separate repository left inside the root, attest returns its recorded result and the root is removed.
    An evaluator that never returns is attested as unavailable with no disclosure, as today. Integration tests.
14. **The line.** `arc review local resume` for an ended review and `arc review reduce`, on a clean checkout, carry the
    line; a receipt without the member renders "disclosure not recorded"; what `arc review lane read` and
    `arc review pre-publication` return is unchanged, their existing tests passing unaltered. Integration tests.
15. **The stored shape.** The receipt member is optional, and a receipt without it has the same `localResultDigest` and
    `reviewOutcomeResultDigest` as before. The two stored records that embed the receipt, the receipt ledger and
    `review/outcome` (`local.receipt`), gain the same member through it; no other stored schema changes. The attest
    request and the attest, resume and reduce responses change only as D5 and D7 state. Unit tests over the digests and
    the schema registry.
16. **The method text.** A read of the passages D11 names, in the package and in the `.arc/` copies, finds each point it
    lists, including that the caller, not the evaluator, submits the result to attest, and, in the two chunking methods,
    each rule D4 gives the caller; the package-project sync check passes; and none of those passages names a work unit,
    a planned change, or "until".
17. **The ADR.** A new ADR under `.arc/reference/adr/` records D12's decision and everything it covers. Checked by
    reading it.

## Open Questions

None.

## Amendments

None.

---
