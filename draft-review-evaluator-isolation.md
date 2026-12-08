# Draft: Review Evaluator Isolation

- **Origin:** `USER-INBOX § Work Unit`, housekeep drain (2026-08-20).
- **Cohort:** `review-right-sizing`
- **Purpose:** Keep a local review's evaluator a non-author: say what it may read, have it disclose what it loaded,
  refuse a run the disclosure shows is the author's, and stop ARC's own recovery from handing it the author's notes.
- **State:** Draft — formalization-ready by the author's check (2026-12-08); its third design review's fixes are in.

---

## Grooming Status

- **Readiness:** formalization-ready by the author's check: every decision is settled and traced to the commands it
  touches, the inbound list is empty, each decision has an ADR disposition, each item that leaves names where it lands,
  and the first-run scenarios state what success looks like.
- **Depth and Class:** `high`, re-entered from `medium` at 3:12 pm CT and returned to shaping at 3:50 pm CT, when the
  second design review's findings came mostly from design written in the first review's fixes. `Heavy` on the derivation
  trigger at this unit's entry read, confirmed by the Owner (2:31 pm CT) and written at the draft's capture. The meta's
  `Light` was set before any read. The design composes existing pieces, so not `Novel`.
- **Boundary fit:** `stays one WU` (confirmed, 2:31 pm CT). The disclosure, what attest does with it and the recovery
  fix are one concern: what an evaluator may have loaded and how that counts. Two separate concerns left as planned
  units: `review-root-placement` and `review-evaluator-launch` (Boundary).
- **Resolved:** everything under Decisions, each with the Owner's words or the time of the ask it answered.
- **Open:** nothing.
- **Review:** two loops ended as re-entered, each after one pass of 13 findings. The third loop's first pass found 12;
  their fixes are in, and a fix check of them is next. The notes keep all three records.
- **Next:** the fix check, the Owner's call on a second pass, then the capture.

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
    - Goes: here. The audit and session-init recognise a review root.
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
  evaluator's context has three layers. ARC places the first: the root, what sits beside it, the refs it exposes, ARC's
  own hooks and commands, the instructions, and where a report goes. The harness loads the second by itself: global
  instruction files, memory, a forked conversation. The third is whatever the process can open by absolute path. ARC
  closes the first, instructs and asks about the second, and could close the third only inside a sandbox.
- **An exposed run is disclosed at attest and counts by default; the Owner may void it** (1:17 pm CT: "in practice you
  rarely want to void and rerun here, that's a huge waste of tokens. it's more of a standard to try and hit to begin
  with … though the option to void should be there"). This is `source-grounding` § Runner's rule for incidental
  exposure, applied to code review: the run stays independent, names what it loaded, and nothing those files assert
  counts as verified. The August draft's "classify the run ineligible" was the alternative; it spends a complete review
  to repair an exposure the Owner can weigh in one line.
- **The disclosure is a named list of five statements, all made by the evaluator** (four confirmed at 2:31 pm CT; the
  evaluator as their author at 2:57 pm; the fifth added at 3:12 pm; the fourth widened at 3:12 pm and narrowed back to
  what the caller supplied at 3:50 pm; at 4:13 pm, each named file or report also says whether the evaluator found it or
  the caller directed it there). Exposure classes that ARC computes from the account were the alternative; a class would
  claim more than an evaluator's own account supports.
- **Attest refuses an author's run, and refuses a run that received the author's reasoning unless the Owner accepts it**
  (2:45 and 3:12 pm CT; kept at 3:40 pm CT, to be completed at every command that touches a local result, when the
  alternative on the table was to cut the refusal to method text). A run by the change's author never counts, and that
  is not a default: the session cannot judge whether a check applies to its own work. The acceptance is
  `source-grounding` § Runner's rule for a separation failure, applied to code review.
- **A void is the Owner requiring a rerun; it concerns the run's coverage, not its findings, and it is the lane's
  existing Owner-directed additional pass and nothing more** (2:45 pm CT; "coverage, not findings" at 3:50 pm, changing
  the 2:45 pm wording that a voided run's findings are not the pass's; "nothing more" at 4:13 pm). This unit builds no
  mechanism for it.
- **Directing that pass from the publish-ready mark onward is `review-orchestration-right-sizing`'s** (4:13 pm CT,
  reversing the 3:50 and 3:57 pm answers that put a void's hold up to publication in this unit). Those answers rested on
  the author's claim that one change to the readiness binding would do it; the third design review showed four limits of
  the existing pass at that boundary, which that unit is redesigning.
- **In a chunked pass the attested disclosure lists every contributing evaluator's, and the worst label governs** (3:12
  pm CT).
- **The disclosure is a member of the receipt** (3:12 pm CT).
- **Recovery recognises a review root, in this unit** (1:26 pm CT). The audit answers with a status of its own (3:12 pm,
  reversing the `ready` chosen at 2:57 pm), session-init answers for a root in every form (3:50 pm), and the hook
  scripts do not change (3:12 pm). It is the August failure, shown live in the probes, and its fix does not depend on
  where the root sits.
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
  acceptance, the void and its reach, the chunked pass's rule, recovery's answer in a review root, the disclosure's
  place in the receipt, launching as a later unit, and sandboxing decided out. It cites ADR-036, whose tenth point and
  2026-12-01 amendment record the runner rule for planning reviews, and ADR-029's division of review authority.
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
- **What the caller supplied** beyond ARC's printed instructions, at launch or afterwards. A closed list of kinds:
  nothing, neutral pointers (reviewed source or scope to read), and the four the rubric's boundary text excludes: author
  conclusions, preferred fixes, self-verification claims and suspected weak spots. Each excluded kind carries one line
  saying what was said.
- **Whether it worked on the change** under review, or continues a conversation that did: yes or no. A fork of the
  authoring session answers yes.

Each name in the first two statements also says how the evaluator came to it: it found the file itself, its harness
loaded it, or the caller directed it there, at launch or afterwards. That is `source-grounding` § Runner's own cut:
reasoning the caller's inputs carried is a separation failure, and a file the evaluator loaded itself is incidental.

ARC derives one of three labels, taking the first that applies, as that rule orders them:

- **an author's run**, when the fifth is yes;
- **a separation failure**, when the fourth names any of the four excluded kinds, or when any file or report in the
  first two statements was caller-directed. A session file carries its author's reasoning, and an earlier review's
  report carries the verdicts `review-triage.md` withholds from an evaluator;
- **independent**, in every other case: files the evaluator found or its harness loaded, reports its own search reached,
  where it worked, and a brief's neutral pointers. These are rendered in the result's line, and nothing a named file
  asserts counts as verified.

- Two things ARC itself supplies are not the caller's: the pointers to fixed findings that `localReviewerInstructions`
  prints for a complete successor, and, in a chunked pass, the reports the procedure gives the seam and the aggregate.
- The evaluator makes all five. ARC's instructions are one printed text, so anything else it was given is the caller's,
  and the instruction asks the evaluator to name its kind. A caller stating the fourth would be the author attesting its
  own conduct.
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
- The current pass's chunk and seam reports are the aggregate's inputs and appear as contributors, not under its second
  statement. Any other review's report is named there, with how the evaluator came to it.
- The session reads each contributor's disclosure when its report returns, so a separation failure is met before the
  aggregate runs. A rerun replaces that contributor and every report that read its conclusions, a seam and the aggregate
  among them; the other chunks stand (`adversarial-review.md` § Bounded orchestration and reuse). Attest's refusal is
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
    - **no disclosure.** The remedy names both causes: ask the evaluator for it, or, for a review prepared before this
      unit, whose stored instructions never asked, cancel and prepare again;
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
  descriptions in the fourth statement are the acceptance's note of what reached the evaluator, which `source-grounding`
  requires so later readers can weigh it.
- A stop writes nothing: no receipt, no lane attempt, no working state. The review stays prepared and its root stays in
  place.
- A stopped run's report may still hold a real finding. The session verifies each one and presents them as a standalone
  report with no producer, by the route `code-review.md` § Author check already defines for a report outside the lane:
  `review-triage`, the Owner's approval of the complete set, and no receipt or lane result made for them. Whether a run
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
  counts against no ceiling. An acceptance has no deadline of its own. It is good while the review's root exists: attest
  answers `expired` only once `inspectMaterialization` finds the root gone, and it does not read the clock. `arc review
  local resume` does: it answers `expired` once the review's time limit has passed, 24 hours unless prepare was given
  `freshnessMs`, which a replaying prepare can also supply. Either way the remedy is to prepare again.

### Where the line is shown

- `arc review local attest` returns the rendered line with a recorded result. So do `arc review local resume`, for an
  ended review, and `arc review reduce`, which today return a receipt reference and the findings
  (`resumeEndedLocalReview`, `reduceLocalReceipt`). A session that picks a review up later reads the same line. A
  receipt written before this unit renders as "disclosure not recorded".
- `code-review.md` has the session show the line in the findings ask and beside a clean result, and
  `prepare-work-unit.md` has it in what the session surfaces at the stop before publication, which is where the Owner
  meets a clean result.

### A void

The Owner's option on a run that counted. It is the Owner-directed additional complete pass that `code-review.md` §
Convergence already defines, asked for a different reason. This unit adds no record, verb or check for it, only that
method's text.

- It concerns coverage. The voided run's findings are verified and dispositioned as `review-triage.md` requires.
- Asked at the findings ask, it takes effect after the fixes. The lane's decision binds to one head and one count of
  completed passes (`reaches`), and the fixes move both, so the session records it once the fixes' check has converged,
  naming that check as the preceding run, which is what the method already requires of each later complete pass. The
  Owner's answer in the findings ask is that decision's approval, and the session does not ask again. Under the
  `full-final` policy a complete pass follows a converged fix check anyway.
- The accounting is the lane's own: a voided complete pass is a completed pass, and the rerun is another.
- Where the lane is still open, the stored decision holds it open by itself: the pre-publication step resolves it
  (`resolveExtraPassJudgment` in `createPrePublicationOwnerJudgments`), and status reads it back for a work unit
  (`resolveNativeStatusPassJudgment`) and for an Errand (`readErrandStatusPassGrants`).
- From the moment a Candidate is marked ready to publish, the existing pass has no route, and this unit builds none.
  Four limits, each read at fc3d5274b3: `readAdvancedPrePublicationReentry` refuses a fresh judgment at a ready
  Candidate before anything is recorded; `isSettledStandard` lets a re-marked Candidate publish while a hosted source or
  an accepted stop stands in for the pass; `readReviewReadinessBinding` reads the Candidate's decisions and not a stack
  member's; and `integrate-work-unit.md` has a published state with no pull request yet.
  `review-orchestration-right-sizing` holds both halves as inbound entries `5d49a058` and `9021e687`.
- Until that unit lands, the Owner meets a clean result at the stop before publication, after the mark, and the only
  route to another review there is a new head. `code-review.md` has the session say so, as § Convergence already has a
  scope that admits no additional pass report that limit.

### Recovery in a review root

One function says whether the current checkout is a review root. It is asked where a load set is built, so every command
that prints one answers for a root.

- **Recognising a root.** `createLocalReviewSourceDescriptor` places every root under one directory of the Git common
  directory, and a checkout whose top level sits there is a root. `review-root-placement` keeps that working when the
  placement changes.
- **Where it is asked.** `resolveLoadSetManifest` builds every load set, and it is what adds the working-memory entry.
  It has six call sites at fc3d5274b3: the session-init composition (`commands/status/run.ts`), the agenda's context and
  its read steps (`commands/agenda/context.ts`, `reads.ts`), the recovery locus (`lib/recover/locus-context.ts`), the
  seed emitter (`lib/compaction-seed/emitter.ts`) and the subject meta (`lib/locus/subject-meta.ts`). Its input gains a
  required field saying whether the checkout is a review root, so the compiler names every caller, today's and later
  ones. In a root it returns no identity-global and no work-unit entries.
- **What each command then says in a root:**
    - `arc recover audit` answers with a verdict status of its own, beside `ready` and `stop`.
      `RecoverAuditReportSchema` makes `ready` require a seed summary, a recovery envelope and a matching locus
      comparison, and a root has none. The directory the audit runs in decides it, whatever seed path the command was
      given. Per `DEV-RULES.PROJECT` § Recovery-complete refusals its page names the condition and the continuation:
      continue the review from the instructions you were given, and clear any pending marker;
    - `arc status --session-init`, with or without `--write-compaction-seed`, composes no session, and reports the seed
      as skipped with a reason of its own, beside the reasons `emitCompactionSeed` already has. Today
      `handleSessionInitStatus` prints the whole result and writes a seed;
    - `arc agenda session-init`, which `session-init.md` runs and which calls `composeSessionInitStatus`, returns an
      agenda that says this is a review root and carries no read step. Today `compileUniversalReads` emits a step to
      read working memory;
    - `arc status --recover`, whose `handleRecoverStatus` prints a load set, gives the same answer as the audit.
- **Plain `arc status --json`** prints no load set and no working-memory path, and no recovery text names it. It does
  not change.
- **The hook scripts do not change.** What an evaluator in a root is told after a compaction, where the hooks are
  active:
    - Claude Code: `session-start-compact.mjs` names `arc recover audit` alone. The evaluator gets the root's answer.
    - Codex: `pre-compact-seed.mjs` runs the seed command in a child process whose output the evaluator never sees. It
      reads `compactionSeedWrite.status`, finds the seed not written, and writes its fallback pending marker with the
      reason. `buildRecoveryInstructions` then tells the evaluator to run the session-init seed command and the audit.
      Both now give the root's answer, and the audit's page says to clear the marker.
- **Where the hooks are not active**, nothing of ARC's fires after a compaction: no marker, no instruction, and no
  author file named. Codex skips an untrusted or modified hook definition silently, in non-interactive runs too
  (`01_verify-and-configure.md`), and in the probes a headless Codex run in a directory it had never seen fired none.
  The evaluator then continues from its harness's own summary, and if it runs ARC's session entry by itself, the
  answers above are what it gets.
- **Which evaluators this reaches:** one working in the root `prepare` returned, which the launch text names as where a
  separate session starts. A subagent in the author's checkout is covered by the `agent_id` exit of the seeding and
  injection hooks. A separate session started in the author's checkout would get the author's full recovery page; the
  launch text and the disclosure's first and third statements cover it. A clone the caller made is the launcher's
  affair: the audit there answered `stop` and named no author file.
- **`session-recover.md`** needs three passages changed, through `guidance.ARC`'s lane: the rule that a `--seed-path`
  binds the audit to its checkout wherever it runs, which a review root overrides; the paragraph that interprets the
  audit's outcomes, which gains the root's status; and, if needed, the paragraph that says a delegated agent never runs
  recovery.

### Stored records

- The disclosure, the label and an acceptance are one optional member of the receipt (`ReviewReceiptV2Schema`), passed
  through `createReviewReceipt`, which builds a receipt from a fixed list of fields. Only local review creates receipts
  (`createLocalReviewReceipt`). Both storage routes keep the receipt, both result digests (`localResultDigest` and
  `reviewOutcomeResultDigest`) cover it, and every replay comparison compares it. So a disposition set stays bound to
  the result the Owner saw, and a retry carrying a different disclosure is a conflicting replay.
- An absent member leaves an older receipt's digests unchanged. The receipt is registered `strict-current`, and the
  project's pre-release posture changes it in place with no migration reader: a checkout built before the member exists
  stops on a newer receipt with a malformed-record error until it merges base.
- `arc review respond`, `arc review status`, the pre-publication step and `arc review lane read` need no change for the
  disclosure: they read receipts and lane attempts, and a stopped run has neither.

### What each command does, in one place

- `arc review local prepare`: prints the instruction to disclose and where to work; replays a pending review for a
  rerun.
- `arc review local attest`: records the disclosure, or returns one of three stops; takes an acceptance.
- `arc review local cancel`: unchanged; needed only to change the kind of evaluator.
- `arc review local resume` and `arc review reduce`: return the disclosure line.
- `arc recover audit`, `arc status --session-init`, `arc agenda session-init` and `arc status --recover`: answer for a
  review root, through the one place a load set is built.
- Unchanged: `arc review respond`, `arc review status`, `arc review resolve`, `arc review pre-publication`, `arc review
  lane read`, `arc publish`, the hosted commands and the hook scripts.

### First-run scenarios

- A separate-session evaluator compacts mid-review in a review root with active hooks, under Codex and under Claude
  Code: neither the audit nor session-init names an author file, and the evaluator is told to continue its review.
- The same under Codex with the root's hooks untrusted: no ARC text reaches the evaluator, and running the session entry
  workflow there yields an agenda with no author file to read.
- An evaluator's search reaches an earlier report: its result names it as found by itself, the run counts, and the
  findings ask shows the line.
- The caller's brief is ARC's text, and a later message points the evaluator at the author's session notes: the result
  names the file as caller-directed, and attest stops as a separation failure.
- A brief carries the author's preferred fix: attest stops, and the stop shows the one line saying what the fix was.
  With the Owner's acceptance of that digest the result is recorded and keeps its label. The same report and acceptance
  sent against a different prepared review are refused.
- The same stop, rerun: a fresh evaluator of the same kind attests on the same prepared review under a new run id. A
  real defect that only the stopped run reported is verified and goes to the Owner as a standalone finding.
- A fork of the authoring session reviews the change: attest stops and offers no acceptance.
- An evaluator's harness loaded working memory that states a preferred fix, and its brief was ARC's text alone: the run
  counts, with the file named.
- One chunk's brief carried author conclusions: the session replaces that chunk, the seam that read it and the
  aggregate; if it does not, the aggregate's result is stopped as a separation failure.
- An evaluator never returns: the result is attested as unavailable with no disclosure, as today.
- A result is attested, the reply is lost, and the same request is sent again, before or after the upgrade: it replays
  the recorded receipt.
- A session resumes an ended review: resume and reduce carry the disclosure line.
- The Owner voids a findings run under the `incremental` policy: its findings are dispositioned on their merits, and
  after the fixes' check converges the session records the Owner's decision at that head and a complete pass runs.
- The Owner asks to void a clean run at the stop before publication: the session reports that no pass can be directed
  there and that a new head is the route.

## Boundary

- **This unit:** the disclosure, what attest does with it, the void's method text, and recovery's recognition of a
  review root.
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
  the digest and the acceptance at attest; the rendered line in attest, resume and reduce; the instruction text at
  prepare; root recognition and the load set's required field at its six call sites; the audit's status and page, and
  the answers of session-init, the agenda and recovery status; the seed's skip reason; their tests, including end-to-end
  runs of each stop, an acceptance and both reruns; and the two-copy text in `code-review.md`, `code-review-standard.md`
  and `prepare-work-unit.md`. It changes no hook script, no policy driver, no lane record and nothing at the publication
  boundary. Under the project's size marks.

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
  pm). The third design review showed the decision cannot be recorded at a ready Candidate, can be satisfied by a hosted
  reservation or an accepted stop, misses a stack member's lineage, and leaves the interval before the pull request
  opens. Those are the existing pass's limits at a boundary `review-orchestration-right-sizing` is redesigning, and that
  unit holds them.
- **Count a file the evaluator loaded itself as a separation failure** (the fourth statement as widened at 3:12 pm CT,
  narrowed at 3:50 pm). It contradicts the runner rule the design applies.
- **Answer `ready` in a review root** (chosen at 2:57 pm CT, reversed at 3:12 pm). `ready` requires a seed, an envelope
  and a locus comparison.
- **Store the disclosure beside the receipt, in the local outcome.** Withdrawn: one of the two storage routes keeps no
  outcome record, and replay compares receipts.
- **Stop the hooks writing a pending marker in a root.** Withdrawn: with no seed and no marker, no Codex hook fires
  after compaction, and the evaluator is told nothing.
- **Have attest check the root for files an evaluator left.** Dropped. A chunked pass runs its chunks, seam and
  aggregate against one root and ends in one attest, so a check at attest runs after every evaluator that could have
  read the file. Where a chunked pass keeps its reports is `chunk-scope-binding`'s driver to decide, and reading one is
  the disclosure's second statement.

## Unknowns and Assumptions

- Assumed: a harness reports a subagent with `agent_id`. The hooks' own comment records that as verified on Claude Code
  2.1.294 and Codex 0.160.1.
- Until `review-orchestration-right-sizing` lands, a clean run past the publish-ready mark is re-reviewed only at a new
  head.
- `review-orchestration-right-sizing` replaces the publish-ready mark for an Errand and a single pull request, and lands
  well after this unit; a stack member keeps it (that unit's session, 2026-12-08, 3:53 pm CT).
- A stored decision crosses `frontline-lane-removal`'s version boundary as any stored review record does: one written
  before that landing can read as absent after it, and a unit then mid-review redoes its review.
- Under the in-repo storage override, which only an environment setting selects (`selectStore`), no decision is stored,
  so a void holds only while the caller supplies it.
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
- Directing an additional pass from the publish-ready mark onward, a void included: `review-orchestration-right-sizing`,
  in its inbound list as `5d49a058` (the mark to publication) and `9021e687` (after the pull request is open) (the
  Owner, 3:57 and 4:13 pm CT).
- The audit activity keys and the hosted guidance trim: `review-activity-contracts`, whose scope they are.
- A second reviewer or a rule over model families: decided out in `local-review-default`'s planning (the Owner,
  2026-12-08: the same model family is acceptable), with that unit's own trigger for reopening it.

## Coordination

- `local-review-default` waits on this unit for its change of the shipped default only.
- `review-orchestration-right-sizing` owns the throughline, the continuation shape, the rule for a cancelled review that
  never ran, and the publication boundary's redesign. Its findings ask shows the disclosure line and carries one new
  stop, attest's accept-or-rerun. This unit changes no lane reading.
- `review-activity-contracts` owns the audit settings and is re-read after `local-review-default` lands. Its inbound
  entry `65b7747f` (state what each activity's evaluator needs, so reviewers spawn without ambient instructions) is this
  unit's disclosure seen from the launch side; the two are read together when that unit is planned.
- `chunk-scope-binding` plans on 2026-12-09 and builds after this unit: its driver keeps reports, launches evaluators
  under this unit's contract, and carries each contributor's disclosure into the aggregate.
- `review-evaluator-launch` and `review-root-placement` both build on this unit.
- `guidance.ARC` owns the rule files and `session-recover.md` until `naming-conventions` activates. Its three queued
  changes in `handlers/recover.ts` add or remove no verdict status and do not relax `ready` (its answer, 2026-12-08,
  3:11 pm CT), so the overlap is textual, there and in `page.ts`. One of them makes every compaction write a fresh seed;
  it keeps the fallback marker this design relies on (its answer, 3:17 pm CT).

## Inbound

Disposed at the Owner's pass (2026-12-08, 2:31 pm CT) and routed at 2:33 pm CT.

| Entry      | Outcome                    |
| ---------- | -------------------------- |
| `84e06486` | `hold chunk-scope-binding` |

- `84e06486`: give a chunked local review's evaluator and report stages the verbs agents now script per round. It sits
  beside `f5b2bdc9` there, as one chunk-series driver built to `review-orchestration-right-sizing`'s continuation shape,
  with run replacement. The verbs act on chunk scopes, which have no identity in ARC until that unit adds one, and
  `review-orchestration-right-sizing` takes none of them. Its `_Shapes:_` as routed: "Purpose — a per-chunk review
  driven by tooling: the evaluator and report stages, with run replacement".

---
