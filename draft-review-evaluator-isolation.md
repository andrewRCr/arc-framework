# Draft: Review Evaluator Isolation

- **Origin:** `USER-INBOX § Work Unit`, housekeep drain (2026-08-20).
- **Cohort:** `review-right-sizing`
- **Purpose:** Keep a local review's evaluator a non-author: say what it may read, have it disclose what it loaded,
  refuse a run the disclosure shows is the author's, and stop ARC's own recovery from handing it the author's notes.
- **State:** Draft — maturing (2026-12-08). Its third design review ran three passes, one over its limit, and none
  converged; the last pass's 13 findings are not yet answered in the text.

---

## Grooming Status

- **Readiness:** maturing. The decisions are settled, but three passes of the third design review each found about a
  dozen cases the text does not decide, most of them in repairs made during that review.
- **Depth and Class:** `high`, re-entered from `medium` at 3:12 pm CT and returned to shaping at 3:50 pm CT, when the
  second design review's findings came mostly from design written in the first review's fixes. `Heavy` on the derivation
  trigger at this unit's entry read, confirmed by the Owner (2:31 pm CT) and written at the draft's capture. The meta's
  `Light` was set before any read. The design composes existing pieces, so not `Novel`.
- **Boundary fit:** `stays one WU` (confirmed, 2:31 pm CT). The disclosure, what attest does with it and the recovery
  fix are one concern: what an evaluator may have loaded and how that counts. Two separate concerns left as planned
  units: `review-root-placement` and `review-evaluator-launch` (Boundary).
- **Resolved:** everything under Decisions, each with the Owner's words or the time of the ask it answered.
- **Open:** the 13 findings of the third loop's last pass (the notes); what each command does with a run in each state
  it can end in; and, for a chunked pass, what each role is handed and who can vouch for it.
- **Review:** two loops ended as re-entered, each after one pass of 13 findings. The third loop's first pass found 12,
  two fix-check rounds found 12 and 10, and its second and last pass found 13: it did not converge. Four causes each
  drew findings in three looks in a row (author text in what ARC prints, findings from a run with no receipt, what
  counts as assigned by the procedure, and recovery in a root); the Owner settled each as a design question at 6:08 pm
  CT. Those fixes are in and unreviewed. The notes keep every record.
- **Next:** the Owner's call on a return to shaping.

## Problem / Motivation

The first live chunked local review under the prepublication workflow (August 2026) lost two complete evaluator runs.
One evaluator's source search crossed into sibling chunk reports. Its replacement received post-compaction recovery
context from the live author session, including author notes. Neither result could stand as a non-author's, so both
chunks were reassigned. The capture does not say where the sibling reports were kept.

It matters more now. On 2026-12-08 the Owner decided that local review through `delegated-agent` becomes the shipped
default, with fresh-context review on by default for planning audits, the verification read and code review
(`cohort-review-right-sizing.md` § Shared contracts). That is not shipped: at fc3d5274b3 an unconfigured install has
`review.standard_sources: []`, which disables the standard lane. "A reviewer is never the author" is the second line of
what must hold in `draft-review-orchestration-right-sizing.md` § Throughline. Once local evaluators are every project's
default reviewers, that line rests on what this unit decides, which is why this unit lands ahead of the default's
change.

Today nothing in ARC places an evaluator or bounds what it reads. The boundary holds when the launching session sets
things up carefully, as `local-review-default`'s walk did by hand.

## Entry Read (2026-12-08)

Traced at source by this unit unless marked as a lead.

### The August direction against today's code

- **A per-evaluator source and report namespace.**
    - Today: `ensureCheckout` builds one detached worktree per operation. `LocalReviewerPayloadSchema` names no report
      destination, and `LocalAttestRequestSchema` takes the evaluator's result in the request.
    - Goes: the source half to `review-root-placement`; the report half to the disclosure here and to
      `chunk-scope-binding`.
- **Recovery that cannot import author material.**
    - Today: the seeding and injection hooks exit when `readHookInput` returns an `agent_id` (2e633348ec, 2026-10-08);
      `clear-codex-recovery-pending.mjs` has no such check. `session-recover.md` says a delegated agent never runs
      recovery. A separate-session evaluator has no `agent_id`.
    - Goes: here. The CLI recognises a review root.
- **Class a contaminated run ineligible and replace it, keeping target, partition and coverage.**
    - Today: no such path. `EvaluatorOwnedLocalReviewResultShape` carries `evaluatorIdentity` and `reviewRunId` and
      nothing about context. `LocalPrepareRequestSchema` has no chunk, seam or partition field.
    - Goes: the run's label here, from the disclosure; replacement to `chunk-scope-binding`.
- **Sibling-report discovery and mid-chunk compaction as first-run scenarios.**
    - Today: neither had been run.
    - Goes: run in this read (The probes), and kept as this unit's scenarios.

### What an evaluator can reach today

- **The root sits beside the review records.** `createLocalReviewSourceDescriptor` places it at
  `<git-common-dir>/arc/review-gate/materializations/<operationId>`. In this repository the sibling directories hold
  1,393 operation, 702 evidence and 421 outcome files, as plain JSON a file search can read; each of the 702 evidence
  files has a `findings` key.
- **The root is a linked worktree of the same repository.** `ensureCheckout` runs `git worktree add --detach`, so the
  root shares the repository's refs: `git log --all` from a root lists the store's commits beside the code's.
- **A chunked pass shares one root.** `code-review.md` § Chunk gate runs the chunks, the seam and the aggregate "against
  the returned review root", and `verifyCheckout` reads status with `--untracked-files=no`, so a file one evaluator
  leaves there is visible to the next and unseen by the check.
- **No shipped text says where an evaluator works.** `code-review.md` § Local operation says to launch from `ready /
  launch-review` and nothing more. A Claude Code subagent starts in the parent session's directory (its documentation
  names worktree isolation as the only alternative), which is the author's checkout, with `.arc/active` and `.arc/user`
  projected there.
- **Distinct identities do not show who worked on the change.** `resolveLocalReviewVehicle` derives the author from the
  work's ownership, the attesting runtime's identity comes from `createLocalPrepareDependencies`, and the evaluator's
  identity is the caller's word at prepare. `createLocalChangeSetCarrier` checks only that the three differ. The
  authoring session relays the evaluator's result into `arc review local attest`.
- **The rubric's boundary text is about what the caller passes.** `renderStandardReviewReviewerInstructions` prints "Use
  a non-author evaluator working from source and governing project context" and the four excluded kinds of author
  context. It says nothing about earlier reports, session files or where to work.

### The probes

Run on throwaway projects built with this checkout's CLI at fc3d5274b3. The raw results are kept outside the repository.

- **Recovery in a review root.** In a root built as `ensureCheckout` builds one, `arc recover audit` answered `ready`,
  treated the root as an unmanaged checkout between work units, and listed seven files to read. The seventh was the
  author's `WORKING-MEMORY.md` in the primary checkout, by absolute path (`resolveRecoveryWorkingMemoryPath` resolves it
  from the primary worktree whichever checkout recovers). The page also said no work is open in the checkout.
- **The Codex hooks from a separate session.** `pre-compact-seed.mjs`, given a payload with its own `session_id` and no
  `agent_id`, wrote the seed into the root (an ignored file under `.arc/user/<identity>/.internal/`) and a pending
  marker into the primary checkout, where `resolveRepoRoot` points. `user-prompt-recover.mjs` then injected the recovery
  instruction with that audit command. The hooks were driven with payloads; no real compaction ran.
- **A standalone clone.** A plain clone of the project at the reviewed head had one ref, and `git log --all` listed only
  the code's commits. `arc recover audit` there answered `stop` (`seed-missing`) with "resume no project work". The only
  file ARC left in the clone was local state under `.arc/system/.local/`.
- **Headless harnesses in a directory never seen before.** Codex (`codex exec`) ran and disabled the project's tracked
  configuration, so tracked hooks did not fire. Claude Code 2.1.339 (`claude -p`) ran and did fire them, which its
  documentation states for a folder never trusted. Neither stopped on a trust prompt.
- **Dependencies.** Node resolved a module from the author's `node_modules` in today's root and in a clone kept under
  `.git/arc/`, and failed in a clone outside the repository. From a spawned worktree the packages it reaches are the
  primary checkout's.
- **Whether reviewers run tests.** Of 203 kept reviewer logs on this project, none ran the project's tests; four ran
  `npm install` or `npm ci`, probing install behaviour.

### From the neighbouring sessions

- `local-review-default`'s walk ran four Codex evaluators, each in a clone its own tooling made and removed, with a
  brief composed by hand around `reviewerPayload.reviewerInstructions`. None compacted. Each loaded the host's global
  instruction file. The evaluator worked in that clone, not in the root `prepare` returned.
- `review-orchestration-right-sizing`'s dispatch stops at the lane's steps and treats a chunked pass as one launch that
  ends in one attest.

## Decisions (2026-12-08)

Each decided by the Owner in this unit's pass. Where a later answer changed an earlier one, the entry gives both times;
Alternatives names what was withdrawn.

- **The framing: ARC prevents what it places and has the rest disclosed** (2:31 pm CT: "yes, agreed on all"). An
  evaluator's context has three layers. ARC places the first: the root, what sits beside it, the refs it exposes, the
  instructions it prints, ARC's own hooks and the commands they and the session entry tell a session to run, and where a
  report goes. The harness loads the second by itself: global instruction files, memory, a forked conversation. The
  third is whatever the process can open or run by its own choice. ARC closes the first, instructs and asks about the
  second, and could close the third only inside a sandbox.
- **An exposed run is disclosed at attest and counts by default; the Owner may void it** (1:17 pm CT: "in practice you
  rarely want to void and rerun here, that's a huge waste of tokens. it's more of a standard to try and hit to begin
  with … though the option to void should be there"). This is `source-grounding` § Runner's rule for incidental
  exposure, applied to code review: the run stays independent, names what it loaded, and nothing those files assert
  counts as verified. The August draft's "classify the run ineligible" was the alternative; it spends a complete review
  to repair an exposure the Owner can weigh in one line.
- **The disclosure is a named list of five statements, all made by the evaluator** (four confirmed at 2:31 pm CT; the
  evaluator as their author at 2:57 pm; the fifth added at 3:12 pm; the fourth widened at 3:12 pm and narrowed back to
  what the caller supplied at 3:50 pm; at 4:13 pm, each named file or report also says how the evaluator came to it).
  Exposure classes that ARC computes from the account were the alternative; a class would claim more than an evaluator's
  own account supports.
- **The pointers to fixed findings that ARC prints for a successor evaluator carry the location only** (4:49 pm CT).
  Each carried a title the authoring session wrote, and the instructions are something ARC places. The location is the
  earlier evaluator's own text and is printed as that evaluator wrote it (6:08 pm CT; printing nothing was the
  alternative, and the successor would lose its pointer to re-check the fixes).
- **A rubric a change edits for its own review is not this unit's** (5:01 pm CT, a scope call: a home elsewhere). The
  project manager placed it in `review-request-contracts`' inbound list as `cf6a71da`, which reads review-governing
  inputs from the base branch.
- **Attest refuses an author's run, and refuses a run that received the author's reasoning unless the Owner accepts it**
  (2:45 and 3:12 pm CT; kept at 3:40 pm CT, to be completed at every command that touches a local result, when the
  alternative on the table was to cut the refusal to method text). A run by the change's author never counts, and that
  is not a default: the session cannot judge whether a check applies to its own work. The acceptance is
  `source-grounding` § Runner's rule for a separation failure, applied to code review.
- **A void is the Owner requiring a rerun; it concerns the run's coverage, not its findings, and it is the lane's
  existing Owner-directed additional pass and nothing more** (2:45 pm CT; "coverage, not findings" at 3:50 pm, changing
  the 2:45 pm wording that a voided run's findings are not the pass's; "nothing more" at 4:13 pm). This unit builds no
  mechanism for it.
- **The existing pass's limits are `review-orchestration-right-sizing`'s** (4:13 pm CT, reversing the 3:50 and 3:57 pm
  answers that put a void's hold up to publication in this unit; a third limit at 4:49 pm). Those answers rested on the
  author's claim that one change to the readiness binding would do it; the third design review showed otherwise, and
  that unit is redesigning the boundary.
- **In a chunked pass the attested disclosure lists every contributing evaluator's, and the worst label governs** (3:12
  pm CT). **A report goes from one evaluator to another as its evaluator returned it, and attest refuses a run whose
  seam or aggregate was given anything else about the chunks** (6:08 pm CT, folding inbound entry `fde5ef7d`).
- **The disclosure is a member of the receipt** (3:12 pm CT).
- **In a review root the CLI refuses every ARC command** (1:26 pm CT, recovery recognises a root in this unit; at 5:01
  pm, one check where every command starts, in place of a status of its own for the audit, chosen at 3:12 pm, and of the
  four-command guarantee, chosen at 4:49 pm, which left other commands printing the author's state with no unit to close
  them; at 6:08 pm, no command is allowed, in place of the 5:01 pm list of `arc review local attest` and a project
  setting). The hook scripts do not change (3:12 pm). It is the August failure, shown live in the probes, and its fix
  does not depend on where the root sits.
- **No reader tells a review prepared before this unit from one prepared after it** (6:08 pm CT, reversing the 5:01 pm
  marker). `DEV-RULES.PROJECT`'s pre-release posture clears development state instead of adding readers for it: pending
  local reviews are cancelled and prepared again when this unit lands.
- **The build splits** (1:26 pm CT, on the project manager's read). `local-review-default`'s change of the shipped
  default needs the disclosure and what attest does with it, not a clean root. This unit lands ahead of that change, or
  with it.
- **The review root's placement left as the planned unit `review-root-placement`, and `review-checkout-lifecycle`
  retires** (2:31 and 2:45 pm CT; Boundary).
- **An evaluator that ARC launches is the planned unit `review-evaluator-launch`** (3:50 pm CT, replacing the 1:12 pm
  answer that tabled it with no plan; Boundary). **Sandboxing an evaluator is decided out** (3:50 pm CT): confining a
  process's reads is a mechanism of each operating system, ARC supports four platforms and any harness, and the
  configured launch command is where a project wraps a sandbox of its own.
- **The unit moves to the `review-right-sizing` cohort** (2:45 pm CT). Its order is bound to `local-review-default`, and
  "a reviewer is never the author" is that cohort's line.
- **One new ADR records this unit's decision** (2:57 pm CT). An amendment to ADR-036 was the alternative.

### ADR dispositions

- **A new ADR, delivered by this unit,** records one decision: a local review's evaluator is kept a non-author by what
  ARC places, by disclosure, and by attest refusing what the disclosure rules out, not by sealing it. It covers the
  framing, the five statements and who makes them, an exposed run counting by default, the two refusals and the Owner's
  acceptance, the void as the existing additional pass, the chunked pass's rule, the CLI's refusal in a review root, the
  disclosure's place in the receipt, launching as a later unit, and
  sandboxing decided out. It cites ADR-036, whose tenth point and 2026-12-01 amendment record the runner rule for
  planning reviews, and ADR-029's division of review authority.
- **`none`** for the build's split, the two units that left, `review-checkout-lifecycle`'s retirement, the cohort move
  and the inbound routing: planning order, which meets none of the five criteria.
- **`none`** for appending the instruction in `localReviewerInstructions`: a tactical choice of where text is printed.

## Design

What this unit builds, then what each command does with it.

### The disclosure

A complete result carries the evaluator's statement of what it loaded beyond the reviewed source and the instructions
ARC printed. There are five statements, each required even when empty, so silence is never read as "nothing".

- **Author-side session files** it loaded, or that its harness loaded for it: session context, working memory, the reads
  of a recovery page, the harness's memory. A list of names as the evaluator gives them.
- **Other reviews:** every report or record of another review that it read. A list of names.
- **Where it worked:** the review root, or elsewhere with the path.
- **What it was given** beyond ARC's printed instructions, at launch or afterwards. A closed list of kinds: nothing;
  what the review procedure assigned (below); neutral pointers from the caller (reviewed source or scope to read, an
  account of where fixes were made included); and the four the rubric's boundary text excludes: author conclusions,
  preferred fixes, self-verification claims and suspected weak spots. Each excluded kind carries one line saying what
  was said.
- **Whether it worked on the change** under review, or continues a conversation that did: yes or no. A fork of the
  authoring session answers yes.

Each name in the first two statements also says how the evaluator came to it, one of four: it found the file itself; its
harness loaded it; the review procedure assigned it; or the caller directed it there, at launch or afterwards. A
caller-directed name carries one line saying what the evaluator read there. The cut between the last origin and the
others is `source-grounding` § Runner's own: reasoning the caller's inputs carried is a separation failure, and a file
the evaluator loaded itself is incidental.

"Assigned" is a rule, not a list: whatever the review method in force directs the caller to hand an evaluator in that
role, as another evaluator returned it. Today that is the aggregate's chunk and seam reports with its partition and
coverage facts (`code-review-standard.md` § Chunked local-carrier mode), a seam's child summaries
(`review-chunking.md`), and a successor pass's earlier findings when the carrier is `adversarial-review` (its § Context
provisioning). An assigned report names the run that wrote it: a contributor of this pass, or an earlier recorded result
of the lane.

ARC derives one of three labels, taking the first that applies, as that rule orders them:

- **an author's run**, when the fifth is yes;
- **a separation failure**, when the fourth names any of the four excluded kinds; when any file or report in the first
  two statements was caller-directed; or when a report named as assigned belongs to no contributor in the attested list
  and to no recorded result of the lane. A session file carries its author's reasoning, an earlier review's report
  handed over outside the procedure carries the verdicts `review-triage.md` withholds from an evaluator, and a summary
  the session wrote is the author's text;
- **independent**, in every other case. What the evaluator found, what its harness loaded, what the procedure assigned,
  where it worked and a brief's neutral pointers are rendered in the result's line, and nothing a named file asserts
  counts as verified.

- The evaluator makes all five. ARC's instructions are one printed text, so anything else it was given came from the
  caller or the procedure, and the instruction asks the evaluator to name its kind. A caller stating the fourth would be
  the author attesting its own conduct.
- ARC's own printed text has three parts. Its fixed wording is ARC's. The rubric's guidance is the project's criteria as
  the preparing checkout holds them; a change that edits its own rubric is outside this unit (Decisions). The third is
  where earlier findings sit: for a complete successor, pointers to the fixed ones, and for an incremental correction,
  the findings to re-examine (`localReviewerInstructions`). The pointers today carry a location and a title, and the
  title is free text of up to 160 characters from the approved disposition set, which the authoring session proposed
  (`projectFixedFindingPointers`, `DispositionTitleSchema`). This unit prints the location alone and rewords the
  sentence beside the pointers, which today asks the successor to sweep for siblings of "the listed defect classes": it
  asks for a sweep for siblings of whatever was fixed at those locations. A location is free text the earlier evaluator
  wrote (`ReviewFindingLocusSchema`), printed unedited in both places, so anything that evaluator put there reaches its
  successor.
- An evaluator that cannot answer a statement from what it still knows, as after a compaction, answers "cannot say".
  Attest treats that as a missing disclosure (What attest does).
- The same sentence can land three ways: a preferred fix the evaluator read in working memory it opened itself is named
  and the run counts; the same file opened because the caller pointed to it is a separation failure; so is the sentence
  in the brief or in a later message.
- A subagent cannot be kept from the author's checkout by placement, since it starts there. For that evaluator the
  disclosure is the only cover.
- A disclosure belongs to a run. An evaluator identity names a kind of evaluator (`codex-cli-0.174.0/gpt-6.2-astra` in
  this project's reviews) and `reviewRunId` names the run (`LocalReviewEvaluatorResultSchema`); both are already in the
  receipt.

### In a chunked pass

- Only the aggregate is attested (`code-review.md` § Local operation), and it consumes the chunk and seam reports
  (`code-review-standard.md` § Chunked local-carrier mode). Each chunk and seam evaluator makes the same five statements
  in its report, and the attested disclosure lists every contributor's beside the aggregate's own. The label is the
  worst across them.
- A report goes on as its evaluator returned it. The session writes no summary of a report and edits none: a summary a
  higher seam needs is a section of the child evaluator's own report. `review-chunking.md` and `code-review-standard.md`
  say so in their text. Anything else the session hands a seam or the aggregate about the chunks is the caller's, and
  its evaluator names it in the fourth statement.
- Attest checks what it can: every report a seam or the aggregate names as assigned belongs to a contributor in the
  list, and a report that does not is a separation failure. It cannot see a report altered under its evaluator's name;
  no disclosure shows that, for a chunk's report or for the final result. `review-evaluator-launch` removes the relay
  for both (its draft lists launching chunk, seam and aggregate evaluators).
- The session reads each contributor's disclosure when its report returns. On an author's run or a separation failure
  there it reruns that contributor without asking, and every report that read its conclusions, a seam and the aggregate
  among them; the other chunks stand (`adversarial-review.md` § Bounded orchestration and reuse). The Owner's acceptance
  exists only at attest, on the aggregate's result, whose stop shows every contributor's disclosure. Attest's refusal is
  the backstop for a session that did not look.
- ARC cannot check that the list of contributors is complete: a chunk has no identity in ARC until `chunk-scope-binding`
  adds one. Until then the session's orchestration carries the list by that method's text.

### What attest does

- The check sits at one point in `attestLocalReviewFromWorkingState`: after the branches for a failed, unavailable or
  partial result, and after the comparison against an already-recorded receipt (the `existing` branch there, and
  `replayEndedLocalAttestation` on the stored route). So it applies only when a complete result is first recorded. The
  disclosure is optional in the request schema: an evaluator that never returned discloses nothing, and a retry of an
  attest that was already recorded is compared with its receipt and never refused.
- At that point attest returns one of three typed stops instead of recording, each a state of
  `LocalAttestEnvelopeSchema` beside `not-attestable`:
    - **no disclosure**, or a statement answered "cannot say". The remedy is to ask the evaluator for a missing one, and
      to rerun where it cannot say;
    - **an author's run.** The continuation is a rerun by an evaluator that did not work on the change. No acceptance is
      offered;
    - **a separation failure** with no matching acceptance. The stop carries the rendered disclosure, a digest, and both
      continuations: attest again with the Owner's acceptance, or rerun.
- The digest covers the prepared review's operation id and the result as `normalizeLocalReviewResult` returns it, with
  the target, source and guidance bindings filled in from that review. `LocalAttestRequestSchema` keeps the operation id
  outside the result, and a result may omit every binding, so a digest of the submitted result alone would match the
  same report sent against another prepared review.
- An acceptance names who accepted, when, and that digest. Attest recomputes the digest, so an acceptance of one run on
  one prepared review cannot record another, and it checks the acceptor as `validateActors` checks a disposition's
  approver: the active local identity. The receipt then keeps the disclosure, the label and the acceptance. The one-line
  descriptions, in the fourth statement and on each caller-directed name, are the acceptance's note of what reached the
  evaluator, which `source-grounding` requires so later readers can weigh it.
- A stop writes nothing: no receipt, no lane attempt, no working state. The review stays prepared and its root stays in
  place.
- A report's findings go by whether a receipt was recorded for it. With a receipt, an accepted run's included, they take
  the ordinary route from it. Without one, the session verifies each finding against current source and takes them to
  the Owner as a standalone report: a run discarded for a rerun, a chunk or seam report replaced before the aggregate
  runs, and a run the Owner accepted after the head had moved, which attest answers `stale-target` without recording.
  That report names the run or chunk that produced it, why it has no receipt, and the label its disclosure gave: an
  author's run is reported as author self-review, as `review-triage.md` requires of that path, and any other as the
  separate evaluator's it was. It reuses `review-triage`'s source verification and complete-set approval. Whether a run
  counts and whether its findings are true are separate questions.
- `code-review.md` has the session take a separation failure to the Owner as accept or rerun, and never choose between
  them itself.

### A rerun

- By a fresh evaluator of the same kind: `arc review local prepare`, called again, returns the pending review with its
  stored instructions (`replayReadyLocalAdmission`). The new run reports the prepared evaluator identity and its own
  `reviewRunId`, and its result is attested on the same prepared review. Nothing is cancelled.
- By a different kind of evaluator: cancel and prepare again, as today (`replayRequestFromState` keeps the prepared
  identity and `createLocalReviewReceipt` rejects any other). `arc review local cancel` ends the review with no pass
  consumed, and a fresh prepare at the same target is admitted.
- While a stopped review waits it is a pending review like any other: it holds off a hosted request at that head and
  counts against no ceiling. An acceptance has no deadline of its own; if the review has expired by then, it is prepared
  again.

### Where the line is shown

- `arc review local attest` returns the rendered line with a recorded result. So do `arc review local resume`, for an
  ended review, and `arc review reduce`, which today return a receipt reference and the findings
  (`resumeEndedLocalReview`, `reduceLocalReceipt`). A session that picks a review up later reads the same line. A
  receipt written before this unit renders as "disclosure not recorded".
- `code-review.md` has the session show the line in the findings ask and beside a clean result, and
  `prepare-work-unit.md` has it in what the session surfaces at the stop before publication, which is where the Owner
  meets a clean result. A session that arrives at that stop without the review in hand gets the line from `arc review
  lane read`, which already reads the lane's last result (`readResolvedLane`) and returns its line with the lane's
  facts.

### A void

The Owner's option on a run that counted. It is the Owner-directed additional complete pass that `code-review.md` §
Convergence already defines, asked for a different reason, and that method's procedure governs it unchanged. This unit
adds no record, verb or check for it.

- It concerns coverage. The voided run's findings are verified and dispositioned as `review-triage.md` requires.
- What this unit adds is that the Owner can see the reason to ask: the disclosure line, at the findings ask and at the
  stop before publication.
- That pass has limits this unit does not repair, at a findings ask whose fixes move the head and from the moment a
  Candidate is marked ready to publish. `review-orchestration-right-sizing` holds them as inbound entries `8a9f78da`,
  `5d49a058` and `9021e687`.

### A review root and the CLI

In a local review's root the CLI refuses every ARC command, so none run there hands an evaluator the author's state.

- **Where the check sits.** `cli.ts` has one `program`, and its `preAction` hook runs before every command; it already
  hosts the dev-build guard (`runDevBuildGuard`). The root check runs there, ahead of that guard.
- **Recognising a root, at no cost elsewhere.** `createLocalReviewSourceDescriptor` places every root at
  `arc/review-gate/materializations/<operation id>` under the Git common directory. The check first tests the working
  directory's path for that shape, a string comparison with no Git process and no store read. Only on a match does it
  ask Git to confirm the checkout's top level. A command run anywhere else pays the comparison and nothing more.
  `review-root-placement` keeps the recognition working when the placement changes.
- **What runs in a root:** help, version and schema output, which read nothing of the project's. Nothing else, and this
  unit has no setting to add a command. A setting would be read from the root's own `arc-config.yml`
  (`readConfigSettings`), which is the change under review, so its value would govern a review before anyone approved
  it. The setting returns with `review-request-contracts`, whose inbound entry `cf6a71da` reads review-governing inputs
  from the base branch and names this one. Until then an evaluator runs a project's own commands directly.
- **Attest is not run from a root.** `readLocalReviewLiveContext` finds the work unit, or the Errand's record, by the
  current branch, and a root is detached. The authoring session attests from its own checkout, as today.
- **The refusal** names the condition and the continuation: this checkout is a local review's root; recovery and session
  entry do not apply here; continue the review from the instructions you were given; if a recovery marker is pending,
  clear it with the command the recovery text printed. It is a state of its own, not a recovery stop: the recovery text
  says to keep a marker when recovery stops (`buildRecoveryInstructions`) and sends a stopped session to
  `session-recover.md`, whose new line says the same as the refusal. Per `DEV-RULES.PROJECT` § Recovery-complete
  refusals the review itself stays reachable. It follows `cli-output-contract`'s shape for a refusal composed in this
  hook.
- **What that covers.** `arc recover audit`, `arc status --session-init`, `arc agenda session-init` and `arc status
  --recover`, which ARC's recovery text and session entry tell a session to run, and equally `arc locus`, the handoff
  status, `arc view`, `arc inbox`, `arc check` and the rest. The audit's report schema and `handlers/recover.ts` do not
  change.
- **ARC's own handling of a root** is Git, not the ARC CLI (`review-materialization.ts`), so the refusal does not reach
  it.
- **The hook scripts do not change.** What an evaluator in a root meets after a compaction, where the hooks are active:
    - Claude Code: `session-start-compact.mjs` names `arc recover audit` alone. The evaluator gets the refusal and its
      continuation.
    - Codex: `pre-compact-seed.mjs` runs the seed command in a child process whose output the evaluator never sees. The
      command is refused, and `writeMarkerFromResult` writes its fallback pending marker for a seed command that failed.
      `buildRecoveryInstructions` then tells the evaluator to run the seed command and the audit; both give the refusal,
      which says to clear the marker. The marker is cleared by a `node` script, not an ARC command, so that still runs.
      `guidance.ARC`'s queued change to the seed path keeps this fallback (its answer, 2026-12-08, 3:17 pm CT).
- **Where the hooks are not active**, nothing of ARC's fires after a compaction: no marker, no instruction, and no
  author file named. Codex skips an untrusted or modified hook definition silently, in non-interactive runs too
  (`01_verify-and-configure.md`), and in the probes a headless Codex run in a directory it had never seen fired none.
  The evaluator then continues from its harness's own summary, and an ARC command it runs by itself is refused.
- **After a compaction the disclosure may be out of reach.** A summary can keep a preferred fix and lose where it came
  from. The instruction covers it: an evaluator answers "cannot say" where it cannot, the result is not recorded, and
  the run is repeated (The disclosure; What attest does).
- **The guarantee is by the directory a command runs in.** Under Codex, `resolveCodexExecutionCheckout` points the
  pre-compaction hook at the most recent command's checkout when that is a registered, ready transient. An evaluator
  that ran a command in such a checkout is seeded and recovered there. That is working outside the root, which the
  disclosure's third statement names.
- **Which evaluators this reaches:** one working in the root `prepare` returned, which the launch text names as where a
  separate session starts. A subagent in the author's checkout is covered by the `agent_id` exit of the seeding and
  injection hooks. A separate session started in the author's checkout would get the author's full recovery page; the
  launch text and the disclosure's first and third statements cover it. A clone the caller made is the launcher's
  affair: the audit there answered `stop` and named no author file.
- **`session-recover.md`** gains one line, through the project manager to `guidance.ARC`'s lane: in a local review's
  root every ARC command is refused; that is not a recovery stop; clear a pending marker and continue the review.

### Stored records

- The disclosure, the label and an acceptance are one optional member of the receipt (`ReviewReceiptV2Schema`), passed
  through `createReviewReceipt`, which builds a receipt from a fixed list of fields. Only local review creates receipts
  (`createLocalReviewReceipt`). Both storage routes keep the receipt, both result digests (`localResultDigest` and
  `reviewOutcomeResultDigest`) cover it, and every replay comparison compares it. So a disposition set stays bound to
  the result the Owner saw, and a retry carrying a different disclosure is a conflicting replay.
- An absent member leaves an older receipt's digests unchanged. The receipt is registered `strict-current`, and the
  project's pre-release posture changes it in place with no migration reader: a checkout built before the member exists
  stops on a newer receipt with a malformed-record error until it merges base.
- `arc review respond`, `arc review status` and the pre-publication step need no change for the disclosure: they read
  receipts and lane attempts, and a stopped run has neither. `arc review lane read` gains the one line.

### What each command does, in one place

- `arc review local prepare`: prints the instruction to disclose and where to work, and fixed-finding pointers as
  locations only; replays a pending review for a rerun.
- `arc review local attest`: records the disclosure, or returns one of three stops; takes an acceptance.
- `arc review local cancel`: unchanged; needed only to change the kind of evaluator.
- `arc review local resume`, `arc review reduce` and `arc review lane read`: return the disclosure line.
- Every command, in a review root: refused.
- Unchanged outside a root: `arc review respond`, `arc review status`, `arc review resolve`, `arc review
  pre-publication`, `arc publish`, `arc recover audit`, the session-init commands, the hosted commands and the hook
  scripts.

### First-run scenarios

- A separate-session evaluator compacts mid-review in a review root with active hooks, under Codex and under Claude
  Code: the commands the recovery text names are refused, no author file is named, and the evaluator is told to continue
  its review.
- `arc recover audit` runs in a root that has no seed, and again with the seed path of the author's checkout; `arc locus
  --json` and `arc view draft` run there too: each gives the refusal.
- Any command runs in an ordinary checkout: it starts no Git process it did not start before.
- An evaluator runs `arc check` in a root: refused, and the project's own test command runs.
- Under Codex an evaluator compacts in a root: the refusal tells it to clear the pending marker, it does, and no further
  recovery text is injected.
- An evaluator compacts and can no longer say where a preferred fix it remembers came from: it answers "cannot say",
  attest records nothing, and a fresh evaluator repeats the run.
- Under Codex with the root's hooks untrusted: no ARC text reaches the evaluator, and running the session entry workflow
  there is refused.
- An evaluator's search reaches an earlier report: its result names it as found by itself, the run counts, and the
  findings ask shows the line.
- The caller's brief is ARC's text, and a later message points the evaluator at the author's session notes: the result
  names the file as caller-directed with a line on what it read, and attest stops as a separation failure.
- A brief carries the author's preferred fix: attest stops, and the stop shows the one line saying what the fix was.
  With the Owner's acceptance of that digest the result is recorded, keeps its label, and its findings go to the
  findings ask from the receipt. The same report and acceptance sent against a different prepared review are refused. If
  the head moved before the acceptance, nothing is recorded and the findings go to the Owner as a standalone report.
- The same stop, rerun: a fresh evaluator of the same kind attests on the same prepared review under a new run id. A
  real defect that only the discarded run reported is verified and goes to the Owner as a standalone finding.
- A fork of the authoring session reviews the change: attest stops and offers no acceptance.
- An evaluator's harness loaded working memory that states a preferred fix, and its brief was ARC's text alone: the run
  counts, with the file named.
- One chunk's brief carried author conclusions: the session replaces that chunk, the seam that read it and the aggregate
  without asking, and takes the replaced reports' findings to the Owner as standalone; if it does not, the aggregate's
  result is stopped as a separation failure.
- The session hands a seam its own summary of two chunk reports: the seam names it as given by the caller, and the
  aggregate's result is stopped as a separation failure.
- A seam reads the summary sections of its child evaluators' reports: they are named as assigned, each belongs to a
  listed contributor, and the label is unchanged.
- A successor pass is given the earlier pass's findings as reported and a list of where fixes were made: the first is
  assigned, the second a neutral pointer, and the run counts.
- A complete successor is prepared after a fix round: its instructions list the fixed findings' locations, no titles,
  and no mention of listed defect classes.
- A fork of the authoring session reviews the change and reports a real defect: nothing is recorded, and the finding
  goes to the Owner in a standalone report labelled author self-review.
- An evaluator never returns: the result is attested as unavailable with no disclosure, as today.
- A result is attested, the reply is lost, and the same request is sent again, before or after the upgrade: it replays
  the recorded receipt.
- A session resumes an ended review: resume and reduce carry the disclosure line. A session that arrives at the stop
  before publication with no review in hand reads the line from `arc review lane read`.

## Boundary

- **This unit:** the disclosure, what attest does with it, the void's method text, and the CLI's refusal in a review
  root.
- **Launching an evaluator left as the planned unit `review-evaluator-launch`** (the Owner, 3:50 pm CT): ARC runs a
  configured evaluator command in the review root and takes the result from that process, so the authoring session
  relays neither the result nor the disclosure. It is the one thing that closes what this unit leaves: a disclosure is
  the evaluator's own account, relayed by the author. It is a separate concern with its own design questions (whether
  the default launches, how a result returns, what trust a configured command gets), it rules out harness subagents, and
  it is designed against the lane as `local-review-default` leaves it, whose change of the default waits on this unit.
- **The review root's placement left as the planned unit `review-root-placement`** (the Owner, 2:31 and 2:45 pm CT, on
  the project manager's read). A work unit lands as one pull request, so the root cannot wait for its proof inside this
  unit without holding the part `local-review-default` needs. The August draft asked for a namespace that prevents
  sibling-report discovery; moving the root is a means this read found, so it left as discovered work with its own
  design, not as a cut of settled sections. Its draft carries today's evidence:
    - Three placements: today's worktree moved away from the records; a clone under `.git/arc/`, which hides the store's
      history and still reaches the author's packages; a clone outside the repository, which hides both.
    - What is not yet proven: a subagent's read of a directory outside the workspace (prompted under Claude Code's
      default permission mode; allowed once with an added directory or a read rule); LFS objects, which a linked
      worktree shares and a clone must fetch; the cost of a clone on a large repository; macOS and Windows; where a
      sandboxed session lets ARC create the clone (under Claude Code's sandbox, the temp directory by default and
      anywhere else by setting).
    - The pins it can fetch: `createLocalReviewSourceDescriptor` names the head's pin as
      `refs/arc/review/local/<operationId>`, with predecessor and basis pins for a correction scope, and `ensurePins`
      writes them when the source is materialized.
    - What `review-checkout-lifecycle`'s draft found, read before that unit retires. On the frontline path it rejected a
      clone: that run re-derives its target from inside the checkout, repository identity resolves through the
      checkout's own Git common directory, base resolution needs a local branch ref, and a local clone hardlinks only on
      one filesystem. Whether the local path re-derives the same way is unproven. Its lease-and-reap design for a
      worktree a killed review leaves registered is carried over as written.
- **`review-checkout-lifecycle` retires** (the Owner, 2:31 pm CT; carried out from the primary checkout). Its live half,
  where a review checkout sits and the worktree it leaves registered after a crash, went to `review-root-placement`. Its
  diagnostics half serves the CodeRabbit CLI frontline path that `local-review-default` removes.

## Size (estimate)

- **This unit:** about 800 to 1,300 changed lines: the result, receipt and attest schemas; the label, the three stops,
  the digest and the acceptance at attest, with the check that an assigned report belongs to a contributor; the rendered
  line in attest, resume, reduce and the lane read; the instruction text at prepare and the location-only pointers; root
  recognition and the refusal in the CLI's `preAction` hook; their tests, including end-to-end runs of each stop, an
  acceptance and both reruns; and the two-copy text in `code-review.md`, `code-review-standard.md`,
  `review-chunking.md`, `prepare-work-unit.md` and one line of `session-recover.md`. It changes no hook script, no
  policy driver, no lane record, no configuration, nothing at the publication boundary and nothing in the recovery
  handlers. Under the project's size marks.

## Alternatives

- **Class an exposed run ineligible and replace it** (the August draft). Rejected under Decisions.
- **Seal the evaluator in this unit, by launching or sandboxing it.** Launching is `review-evaluator-launch`; sandboxing
  is decided out. Both under Decisions.
- **Choose the root's placement now, in this unit.** Rejected: its proof is unfinished, and `local-review-default` does
  not need it.
- **Hold a run's standing in the lane**, with a decision record for the void and the acceptance (approved at 2:57 pm CT,
  withdrawn at 3:12 pm). The first design review showed its reach: `reduceLocalReceipt`, the resume command, the
  pre-publication route's provisional signal, the coverage chain a later look reads, and both ceiling counts would each
  need to know a run was set aside. Refusing at attest keeps the Owner's word as the gate with none of that. It gives up
  a stored trace of a refused run.
- **Leave a separation failure and an author's run to method text** (recommended by the author after the second review,
  rejected at 3:40 pm CT). The run would count from attest and the session's ask would carry accept-or-rerun. That
  session is the author whose reasoning reached the evaluator, and the unit would then enforce nothing.
- **Have a void reject the run's findings as a set** (approved at 3:12 pm CT, withdrawn at 3:50 pm). `review-triage.md`
  allows `reject` only for a finding that is invalid, against governing standards or outside the change, and an exposed
  evaluator can report a real defect.
- **Make a void hold past the publish-ready mark in this unit, by adding the Owner's additional-pass decisions to the
  readiness binding** (approved at 3:50 and 3:57 pm CT on the author's claim that it was one change; withdrawn at 4:13
  pm). The third design review found four problems with it at that boundary, which `review-orchestration-right-sizing`
  is redesigning; they are in that unit's inbound entries.
- **Count a file the evaluator loaded itself as a separation failure** (the fourth statement as widened at 3:12 pm CT,
  narrowed at 3:50 pm). It contradicts the runner rule the design applies.
- **Answer `ready` in a review root** (chosen at 2:57 pm CT, reversed at 3:12 pm). `ready` requires a seed, an envelope
  and a locus comparison.
- **Store the disclosure beside the receipt, in the local outcome.** Withdrawn: one of the two storage routes keeps no
  outcome record, and replay compares receipts.
- **Stop the hooks writing a pending marker in a root.** Withdrawn: with no seed and no marker, no Codex hook fires
  after compaction, and the evaluator is told nothing.
- **Answer for a root command by command**: a status of its own in the audit (chosen at 3:12 pm CT), the question asked
  where a load set is built (4:13 pm), then four named commands (4:49 pm); all withdrawn at 5:01 pm. Each look found a
  command the list missed (`arc agenda session-init`, `arc status --recover`, `arc locus --json`, the handoff status),
  and the four-command version left the rest printing the author's state with no unit to close them.
- **Leave the fixed-finding titles as shipped and name them.** Rejected at 4:49 pm CT: the instructions are something
  ARC places.
- **Allow commands in a root: `arc review local attest` by default and a project setting for more** (approved at 5:01 pm
  CT, withdrawn at 6:08 pm). Attest cannot resolve its work unit from a detached root, and the setting would be read
  from the change under review.
- **Mark each prepared review with whether its instructions asked for a disclosure, and refuse the unmarked** (approved
  at 5:01 pm CT, withdrawn at 6:08 pm). It is a reader for development state, which the pre-release posture rules out.
- **Have the Owner accept a chunk's separation failure when the chunk returns.** Not taken: the acceptance binds to the
  result attest records, which does not exist yet.
- **Have attest check the root for files an evaluator left.** Dropped. A chunked pass runs its chunks, seam and
  aggregate against one root and ends in one attest, so a check at attest runs after every evaluator that could have
  read the file. Where a chunked pass keeps its reports is `chunk-scope-binding`'s driver to decide, and reading one is
  the disclosure's second statement.

## Unknowns and Assumptions

- Assumed: a harness reports a subagent with `agent_id`. The hooks' own comment records that as verified on Claude Code
  2.1.294 and Codex 0.160.1.
- `review-orchestration-right-sizing` replaces the publish-ready mark for an Errand and a single pull request, and lands
  well after this unit; a stack member keeps it (that unit's session, 2026-12-08, 3:53 pm CT).
- Unknown: how `agy` and harnesses beyond the two tested treat a directory never seen before.
- A disclosure is the evaluator's own account, relayed by the authoring session. It is as strong as the lane's result,
  which travels the same way, and no stronger. The stops protect against a session that relays honestly and then skips
  the ask. `review-evaluator-launch` is what removes the relay.

## Scope boundary (Won't Do)

Each item names where it lands, or the decision that put it out.

- Where the review root sits and what it is made of: `review-root-placement`, which holds it in scope.
- Launching an evaluator: `review-evaluator-launch`, which holds it in scope.
- Sandboxing an evaluator: decided out (the Owner, 3:50 pm CT; Decisions).
- Chunk identity, the chunk-series driver, and replacing a run without losing its partition or coverage:
  `chunk-scope-binding`, in its inbound list as `84e06486`. Carrying each contributor's disclosure into the aggregate is
  that driver's too: its inbound entry `6e3cb941` (the Owner, 3:57 pm CT).
- The limits of the Owner-directed additional pass, a void included: `review-orchestration-right-sizing`, in its inbound
  list as `8a9f78da` (a request made at a findings ask), `5d49a058` (the publish-ready mark to publication) and
  `9021e687` (after the pull request is open) (the Owner, 3:57, 4:13 and 4:49 pm CT).
- What an evaluator does outside the root, in another registered checkout or by opening a path: the disclosure names it,
  by the framing (Decisions); `review-evaluator-launch` is where a launched evaluator's reach is set.
- A rubric a change edits for its own review, and a setting for commands allowed in a review root:
  `review-request-contracts`, in its inbound list as `cf6a71da`, which names both (the Owner, 5:01 and 6:08 pm CT). It
  plans after `local-review-default` lands; until then no ARC command runs in a root.
- A report or result altered under its evaluator's name before it is relayed: `review-evaluator-launch`, which takes
  results from the evaluator's process (the Owner, 6:08 pm CT).
- The audit activity keys and the hosted guidance trim: `review-activity-contracts`, whose scope they are.
- A second reviewer or a rule over model families: decided out in `local-review-default`'s planning (the Owner,
  2026-12-08: the same model family is acceptable), with that unit's own trigger for reopening it.

## Coordination

- `local-review-default` waits on this unit for its change of the shipped default only. Its landing condition asks that
  nothing the author wrote, altered or reasoned reaches a contributing evaluator, and that attest refuses a run whose
  disclosures show otherwise. This unit meets the test; "altered" under an evaluator's name is met only by
  `review-evaluator-launch`.
- At landing, local reviews pending on ARC's own projects are cancelled and prepared again, once. The
  project manager times it with this repository's switch of `review.standard_sources`.
- `review-orchestration-right-sizing` owns the throughline, the continuation shape, the rule for a cancelled review that
  never ran, and the publication boundary's redesign. Its findings ask shows the disclosure line and carries one new
  stop, attest's accept-or-rerun. This unit adds the line to the lane read and changes nothing else it returns.
- `review-activity-contracts` owns the audit settings and is re-read after `local-review-default` lands. Its inbound
  entry `65b7747f` (state what each activity's evaluator needs, so reviewers spawn without ambient instructions) is this
  unit's disclosure seen from the launch side; the two are read together when that unit is planned.
- `chunk-scope-binding` plans on 2026-12-09 and builds after this unit: its driver keeps reports, launches evaluators
  under this unit's contract, and carries each contributor's disclosure into the aggregate.
- `review-evaluator-launch` and `review-root-placement` both build on this unit.
- `guidance.ARC` owns the rule files and `session-recover.md` until `naming-conventions` activates. This unit no longer
  edits `handlers/recover.ts`, so its queued changes there do not overlap. One of them makes every compaction write a
  fresh seed; it keeps the fallback marker this design relies on. The one line for `session-recover.md` goes through the
  project manager.
- `cli-output-contract` (held) composes the stale-build refusal as a typed verdict in the same `preAction` hook. This
  unit's refusal uses its vocabulary, and whichever lands second re-reads the other.
- `store-cross-call-sharing` counts Git starts at command start and fails when they grow (its Command start and
  fan-out), and Errand `407e5efd` runs the tracked-state check once per command at the same point. The root check adds
  no Git start outside a root; the second to land re-reads.

## Inbound

Disposed at the Owner's pass (2026-12-08): `84e06486` at 2:31 pm CT, routed at 2:33 pm; `fde5ef7d` at 6:08 pm CT.

| Entry      | Outcome                    |
| ---------- | -------------------------- |
| `84e06486` | `hold chunk-scope-binding` |
| `fde5ef7d` | `fold` (In a chunked pass) |

- `84e06486`: give a chunked local review's evaluator and report stages the verbs agents now script per round. It sits
  beside `f5b2bdc9` there, as one chunk-series driver built to `review-orchestration-right-sizing`'s continuation shape,
  with run replacement. The verbs act on chunk scopes, which have no identity in ARC until that unit adds one, and
  `review-orchestration-right-sizing` takes none of them. Its `_Shapes:_` as routed: "Purpose — a per-chunk review
  driven by tooling: the evaluator and report stages, with run replacement".
- `fde5ef7d`: keep author-written or author-altered content out of the reports a seam or aggregate evaluator reads (from
  `local-review-default`'s spec review). Folded as the rule that a report goes on as its evaluator returned it, with
  attest's check that an assigned report belongs to a contributor. The part no disclosure can show, a report altered
  under its evaluator's name, is `review-evaluator-launch`'s (Scope boundary).

---
