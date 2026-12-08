# Draft: Review Evaluator Isolation

- **Origin:** `USER-INBOX § Work Unit`, housekeep drain (2026-08-20).
- **Cohort:** `review-right-sizing`
- **Purpose:** Keep a local review's evaluator a non-author: say what it may read, have it disclose what it loaded,
  class a run by that disclosure, and stop ARC's own recovery from handing it the author's notes.
- **State:** Draft — reshaped after its first design review (2026-12-08); a fresh review loop and approval ahead.

---

## Grooming Status

- **Readiness:** formalization-ready by the author's check, after the reshape: every decision is settled, the inbound
  list is empty, each decision has an ADR disposition, and the first-run scenarios state what success looks like.
- **Depth and Class:** `high`, re-entered from `medium` on 2026-12-08 at 3:12 pm CT: the first design review found five
  critical gaps whose fixes were new design. `Heavy` on the derivation trigger at this unit's entry read, confirmed by
  the Owner (2:31 pm CT) and written at the draft's capture. The meta's `Light` was set before any read. The design
  composes existing pieces, so not `Novel`. The code surface is small.
- **Boundary fit:** `stays one WU` (confirmed, 2:31 pm CT). The disclosure, what attest does with it and the recovery
  fix are one concern: what an evaluator may have loaded and how that counts. The review root's placement is a separate
  concern found in this read; it left as the planned unit `review-root-placement` (Boundary).
- **Resolved:** everything under Decisions, each with the Owner's words or the time of the ask it answered.
- **Open:** nothing.
- **Review:** the first loop ended as re-entered after pass 1 of 2 (13 findings, all fixed in this reshape; the notes
  keep the record). A fresh loop, with a fresh limit of two passes, is the Owner's call.
- **Next:** the fresh review loop if the Owner takes it, then the capture.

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
    - Goes: here. The audit and the seed command recognise a review root.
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

Each decided by the Owner in this unit's pass. Four were reshaped at 3:12 pm CT, when the Owner approved the first
design review's dispositions; Alternatives names what was withdrawn.

- **The framing: ARC prevents what it places and has the rest disclosed** (2:31 pm CT: "yes, agreed on all"). An
  evaluator's context has three layers. ARC places the first: the root, what sits beside it, the refs it exposes, ARC's
  own hooks, the instructions, and where a report goes. The harness loads the second by itself: global instruction
  files, memory, a forked conversation. The third is whatever the process can open by absolute path. ARC can close the
  first, can only instruct and ask about the second, and could close the third only by launching the evaluator inside a
  sandbox. So ARC prevents in the first layer, has exposure in the second disclosed, and states the third as a
  launcher's job. Sealing further would also outrun the lane: while the authoring session relays the result, a sealed
  evaluator still reports through the author.
- **An exposed run is disclosed at attest and counts by default; the Owner may void it** (1:17 pm CT: "in practice you
  rarely want to void and rerun here, that's a huge waste of tokens. it's more of a standard to try and hit to begin
  with … though the option to void should be there"). This is `source-grounding` § Runner's rule for incidental
  exposure, applied to code review: the run stays independent, names what it loaded, and nothing those files assert
  counts as verified. The August draft's "classify the run ineligible" was the alternative; it spends a complete review
  to repair an exposure the Owner can weigh in one line.
- **The disclosure is a named list of five statements, all made by the evaluator** (four confirmed at 2:31 pm CT; the
  evaluator as their author at 2:57 pm; the fourth widened and the fifth added at 3:12 pm): the author-side files it
  loaded, other reviews it read, where it worked, the author's reasoning that reached it by any channel, and whether it
  worked on the change. Exposure classes that ARC computes from the account were the alternative; a class would claim
  more than an evaluator's own account supports, and the list is what `source-grounding` § Runner already asks an
  exposed runner to give.
- **The build splits** (1:26 pm CT, on the project manager's read). `local-review-default`'s change of the shipped
  default needs the disclosure and what attest does with it, not a clean root. This unit lands ahead of that change, or
  with it. The root's placement lands when it is proven.
- **Recovery recognises a review root, in this unit** (1:26 pm CT; narrowed at 3:12 pm to the audit and the seed
  command, with the hook scripts unchanged). It is the August failure, shown live in the probes, and its fix does not
  depend on where the root sits: Claude Code runs a never-trusted folder's tracked hooks, so a clone does not remove it.
- **In a review root the audit answers with a status of its own** (3:12 pm CT, reversing the `ready` chosen at 2:57 pm).
  `ready` cannot be answered without a seed.
- **An evaluator launched by ARC is a named alternative with no plan** (1:12 pm CT: "named later alternative but not yet
  planned … tabled"). A configured command that ARC spawns would set the working directory and environment, and ARC
  would relay the result itself. It is the kind of process machinery `local-review-default` is deleting with the
  frontline lane, it rules out harness subagents, and it stops absolute-path reads only inside a per-platform sandbox.
- **The review root's placement left as the planned unit `review-root-placement`, and `review-checkout-lifecycle`
  retires** (2:31 and 2:45 pm CT; Boundary).
- **A void is the Owner requiring a rerun** (2:45 pm CT; its mechanism settled at 3:12 pm). It is the lane's existing
  additional-pass decision, which is stored and names the run. A voided findings run has its findings rejected as a set.
  The lane's accounting is unchanged.
- **A run whose evaluator received the author's reasoning counts only when the Owner accepts it** (2:45 pm CT; its
  mechanism settled at 3:12 pm). This is `source-grounding` § Runner's rule for a separation failure, applied to code
  review. `arc review local attest` refuses such a result without the Owner's recorded acceptance, so nothing closes on
  it without the Owner's recorded word, and no standing is held in the lane.
- **What stays fixed** (2:45 pm CT; enforced at attest from 3:12 pm). A run by the change's author never counts, and
  that is not a default: the session cannot judge whether a check applies to its own work. Attest refuses a run whose
  evaluator worked on the change, with no acceptance. Counting an exposed run is a default with the Owner's override, in
  line with the project's lean toward strong defaults over new invariants.
- **In a chunked pass the attested disclosure lists every contributing evaluator's** (3:12 pm CT), and the worst label
  governs.
- **The disclosure is a member of the receipt** (3:12 pm CT).
- **The unit moves to the `review-right-sizing` cohort** (2:45 pm CT). Its order is bound to `local-review-default`, and
  "a reviewer is never the author" is that cohort's line.
- **One new ADR records this unit's decision** (2:57 pm CT). An amendment to ADR-036 was the alternative.

### ADR dispositions

- **A new ADR, delivered by this unit,** records one decision: a local review's evaluator is kept a non-author by what
  ARC places and by disclosure, not by sealing it. It covers the framing, the five-statement disclosure and who makes
  it, an exposed run counting by default, the void, the refusal of a separation failure without the Owner's acceptance
  and of an author's run outright, the chunked pass's rule, recovery's answer in a review root, the disclosure's place
  in the receipt, and the tabled alternative of an evaluator ARC launches. It cites ADR-036, whose tenth point and
  2026-12-01 amendment record the runner rule for planning reviews, and ADR-029's division of review authority. ADR-036
  is about planning reviews, and an amendment adds information where this is a decision with its own alternatives.
- **`none`** for the build's split, the review root leaving as its own unit, `review-checkout-lifecycle`'s retirement,
  the cohort move and the inbound entry's routing: planning order, which meets none of the five criteria.
- **`none`** for appending the instruction in `localReviewerInstructions`: a tactical choice of where text is printed.

## Design

What this unit builds.

### Disclosure at attest

The evaluator's result gains a statement of what it loaded beyond the reviewed source and the instructions ARC printed.
`arc review local attest` records it in the receipt and returns it as one rendered line, which `code-review.md` has the
session show with the result: in the findings ask, or beside a clean result.

- The five statements, each required even when empty, so silence is never read as "nothing":
    - the author-side files it loaded, such as session context, working memory or the reads of a recovery page: a list
      of names as the evaluator gives them;
    - any report or record of another review that it read and was not assigned: a list of names;
    - where it worked: the review root, or elsewhere with the path;
    - the author's reasoning that reached it, by any channel: its brief, a conversation it inherited, or the harness's
      memory. A closed list of kinds: none, neutral pointers (files or scope to read), and the four the rubric's
      boundary text already excludes: author conclusions, preferred fixes, self-verification claims and suspected weak
      spots;
    - whether it worked on the change under review, or continues a conversation that did: yes or no. A fork of the
      authoring session answers yes.
- The evaluator makes all five. ARC's instructions are one printed text, so anything else in the brief is the caller's,
  and the instruction asks the evaluator to name its kind. A caller stating the fourth would be the author attesting its
  own conduct.
- ARC derives the run's label from the list, taking the first case that applies, as `source-grounding` § Runner orders
  them. A yes to the fifth is an author's run. Any of the four excluded kinds in the fourth is a separation failure.
  Otherwise the run is independent, and a non-empty first or second statement is that rule's incidental exposure: the
  line names what was loaded, and nothing those files assert counts as verified.
- A subagent cannot be kept from the author's checkout by placement, since it starts there. For that evaluator the
  disclosure is the only cover.
- The instruction to disclose is appended by `localReviewerInstructions`, beside the `Fails:` line it already appends
  outside the rubric's projection. The typed `evaluatorBoundary` contract was the other place; it would change the
  rubric digest and the hosted guidance blocks `review-activity-contracts` trims, for an instruction a hosted reviewer
  has no use for.
- The same appended text, and `code-review.md` § Local operation, say where an evaluator works: a separate session
  starts in the review root `prepare` returned. No shipped text says so today.
- In a chunked pass only the aggregate is attested (`code-review.md`), and the aggregate evaluator consumes the chunk
  and seam reports (`code-review-standard.md` § Chunked local-carrier mode). So each chunk and seam evaluator makes the
  same five statements in its report, and the attested disclosure lists every contributor's beside the aggregate's own.
  The reports the procedure assigns to the aggregate are its inputs, not the second statement's exposure. The label is
  the worst across contributors. Today the session's orchestration carries this by that method's text; the driver that
  will carry it is `chunk-scope-binding`'s.

### What attest does with the label

- An independent run is recorded and counts, exposed or not.
- A separation failure is refused unless the request carries the Owner's acceptance, with who accepted and when. The
  refusal is a typed stop that carries the disclosure and both continuations: attest again with the acceptance, or run a
  fresh evaluator. An accepted run is recorded with its disclosure and the acceptance, and keeps its label.
- An author's run is refused, with no acceptance to offer. Its continuation is a fresh evaluator.
- A refusal writes nothing: no receipt and no working state, so `arc review local resume` and `arc review reduce` have
  nothing of that run to act on. The review stays prepared, and `replayReadyLocalAdmission` hands the same instructions
  to the fresh evaluator. No cancel is needed, and no lane record changes.
- `code-review.md` has the session take a separation failure to the Owner as accept or rerun, and never choose between
  them itself.

### A void

The Owner's option on a run that counted: at the findings ask, or after a clean result.

- It is the lane's existing additional-pass decision. `ReviewAdditionalPassAuthorizationSchema` binds one more standard
  pass to the same head and the preceding run; `native-extra-pass.ts` stores it as the Owner's decision; and the same
  decision covers a ceiling override. This unit adds no record, verb or lane reading for it, only `code-review.md`'s
  text that a void is asked for this way.
- A voided clean run is admitted as the code stands. A voided findings run is admitted once its findings are rejected as
  a set, which is the Owner's disposition of a run they set aside: `invalidAdditionalPassReason` admits the pass after a
  converged look, and rejected findings converge.
- A void is available while the run is the lane's latest look at the current head, which is what that authorization
  binds to. After a later look, the Owner directs a pass on that look instead.
- On the stored route a live decision holds the lane open by itself. `resolveNativeStatusPassJudgment` lists the stored
  decisions on a status call that supplies none and projects the authorization into the policy request, and
  `resolveReviewPolicy` returns `pass-complete` for a terminal look only when none is present. So a voided clean result
  stops closing the lane when the decision is recorded. On the in-repo route that function returns the caller's judgment
  unchanged, so there the decision holds the lane open only while the caller supplies it.
- The accounting is the lane's own. A voided complete pass is a completed pass; a voided fix check sits outside the
  ceiling as any fix check does; the rerun is a complete pass.

### Recovery in a review root

`arc recover audit` and the seed command behind `arc status --session-init --write-compaction-seed` recognise a review
root. The audit answers that there is nothing to recover: the evaluator continues from the instructions it was given,
and no file of the author's is named.

- ARC recognises a root by its path: `createLocalReviewSourceDescriptor` places every root under one directory of the
  Git common directory, and a checkout whose top level sits there is a root. `review-root-placement` keeps that working
  when the placement changes.
- The audit's answer is a verdict status of its own, beside `ready` and `stop`. `RecoverAuditReportSchema` makes `ready`
  require a seed summary, a recovery envelope and a matching locus comparison, and a root has none of them. The
  directory the audit runs in decides it, whatever seed path the command was given. Per `DEV-RULES.PROJECT` §
  Recovery-complete refusals its page names the condition and the continuation, including clearing the pending marker,
  and does not leave the evaluator with "resume no project work".
- In a root the seed command writes no seed and reports that it wrote none. The probes showed one written today.
- The hook scripts do not change. `pre-compact-seed.mjs` already writes a fallback pending marker when the seed command
  reports no written seed, and the injection hooks then tell the session to run the seed command and the audit
  (`buildRecoveryInstructions`). That text is read at source, not run: today's seed command always writes, so the
  fallback cannot be exercised in a root until this change.
- ARC's projection pass writes no work-unit record into a root. In the probe root, after the audit and an `arc status
  --json`, the only untracked or ignored file was the seed, while the project's primary checkout held its work unit's
  projected meta.
- Which evaluators this reaches: one working in the root `prepare` returned, which the launch text names as where a
  separate session starts. A subagent in the author's checkout is covered by the `agent_id` exit of the seeding and
  injection hooks. A separate session started in the author's checkout would get the author's full recovery page; only
  the launch text and the disclosure cover it. A clone the caller made is the launcher's affair: the audit there
  answered `stop` and named no author file. A lead, not traced: a fresh `arc init` installed no recovery hook
  configuration, so the hooks reach only projects that install them.
- `guidance.ARC` owns `session-recover.md` and has three changes queued in `handlers/recover.ts`. None adds or removes a
  verdict status or relaxes `ready` (its answer, 2026-12-08, 3:11 pm CT), so the overlap is textual, in that file and
  `page.ts`, and whichever lands second merges. One of them makes every compaction write a fresh seed; the fallback
  marker above has to survive it. If `session-recover.md` needs a line, it is the paragraph that says an agent spawned
  for a delegated task never runs recovery, and the edit goes through that lane.

### Stored records

- The disclosure, and an acceptance when there is one, are an optional member of the receipt (`ReviewReceiptV2Schema`).
  Only local review creates receipts (`createLocalReviewReceipt`). Both storage routes that `bindReviewFamilyPorts`
  selects keep the receipt, both result digests (`localResultDigest` and `reviewOutcomeResultDigest`) cover it, and
  every replay comparison in `local-attest-command.ts` and `publishLocalReviewReceipt` compares it. So a disposition set
  stays bound to the result the Owner saw, and a retry carrying a different disclosure is a conflicting replay.
- The member is required in the attest request (`LocalReviewEvaluatorResultSchema`) and optional in the receipt, so
  receipts written before this unit still parse and keep their digests. Such a result shows its disclosure as not
  recorded.
- The receipt is registered `strict-current`, and the project's pre-release posture changes it in place with no
  migration reader. A checkout built before the member exists stops on a newer receipt with a malformed-record error
  until it merges base, as with any addition to a stored review shape.
- A review prepared before this unit carries instructions that never asked for a disclosure (`replayReadyLocalAdmission`
  returns the stored text). Attest refuses its result with a remedy that says to cancel it and prepare again.

### First-run scenarios

- A separate-session evaluator compacts mid-review in a review root, under Codex and under Claude Code: the audit names
  no author file and tells the evaluator to continue its review.
- An evaluator's search reaches an earlier report: its result discloses it, and the findings ask shows the line.
- A brief carries the author's preferred fix: attest refuses the result. With the Owner's acceptance it is recorded and
  keeps its label; otherwise a fresh evaluator runs on the same prepared review and its result is attested.
- A fork of the authoring session reviews the change: attest refuses, and offers no acceptance.
- One chunk's brief carried author conclusions: the aggregate's attested disclosure lists it, and the result is refused
  as a separation failure.
- The Owner voids a clean exposed run: `arc review resolve` admits one more complete pass at the same head under the
  Owner's decision.
- The Owner voids a findings run: its findings are rejected as a set, and the same additional pass is admitted.
- An attest is retried with a different disclosure: it is refused as a conflicting replay.

## Boundary

- **This unit:** the disclosure, what attest does with it, the void's text, and recovery's recognition of a review root.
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

- **This unit:** about 500 to 900 changed lines: the result, attest and receipt schemas, the label and the two refusals
  at attest, the rendered line, recovery's status in the audit and its page, the seed command, their tests, and the
  two-copy text in `code-review.md` and `code-review-standard.md`. It changes no hook script, no policy driver and no
  lane record. Under the project's size marks.
- **`review-root-placement`:** not sized here. It changes `review-materialization.ts` and the release and sweep path,
  and its proof list is longer than its code.

## Alternatives

- **Class an exposed run ineligible and replace it** (the August draft). Rejected under Decisions.
- **ARC launches the evaluator.** Tabled under Decisions.
- **Choose the root's placement now, in this unit.** Rejected: its proof is unfinished, and `local-review-default` does
  not need it.
- **Hold a run's standing in the lane**, with a decision record for the void and the acceptance (approved at 2:57 pm CT,
  withdrawn at 3:12 pm). The first design review showed its reach: `reduceLocalReceipt`, the resume command, the
  pre-publication route's provisional signal, the coverage chain a later look reads, and both ceiling counts would each
  need to know a run was set aside. Refusing at attest keeps the Owner's word as the gate with none of that. It gives up
  a stored trace of a refused run.
- **Leave a separation failure to method text.** The run would count from attest and the session's ask would carry
  accept-or-rerun. Rejected: that session is the author whose reasoning reached the evaluator.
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
- **Keep the chunk-series verbs here.** They need chunk scopes to have identities in ARC, which `chunk-scope-binding`
  adds. See Inbound.

## Unknowns and Assumptions

- Assumed: a harness reports a subagent with `agent_id`. The hooks' own comment records that as verified on Claude Code
  2.1.294 and Codex 0.160.1.
- On the in-repo storage route a voided clean result reads as the lane's result unless the caller supplies the Owner's
  additional-pass decision, until the rerun is attested. Running the rerun there rests on the session carrying out the
  Owner's decision. Not traced: the Errand status path on either route.
- Unknown: whether another project's evaluator depends on running tests in the root. Nothing on this project does.
- Unknown: how `agy` and harnesses beyond the two tested treat a directory never seen before.
- A disclosure is the evaluator's own account, relayed by the authoring session. It is as strong as the lane's result,
  which travels the same way, and no stronger.

## Scope boundary (Won't Do)

- Where the review root sits and what it is made of (`review-root-placement`).
- Launching or sandboxing an evaluator. Local tooling may do both; ARC's `delegated-agent` contract assumes neither.
- Any state for a run's standing in the lane, the policy driver or the stored lane records.
- Chunk identity, the chunk-series driver, and replacing a run without losing its partition or coverage
  (`chunk-scope-binding`).
- The audit activity keys and the hosted guidance trim (`review-activity-contracts`).
- A second reviewer or model-family rule (`local-review-default`'s non-goal).

## Coordination

- `local-review-default` waits on this unit for its change of the shipped default only.
- `review-orchestration-right-sizing` owns the throughline, the continuation shape, and the rule for a cancelled review
  that never ran. Its findings ask shows the disclosure line and, for a refused separation failure, the Owner's
  accept-or-rerun choice. This unit changes no lane reading, so the two do not meet in the policy driver.
- `review-activity-contracts` owns the audit settings and is re-read after `local-review-default` lands. Its inbound
  entry `65b7747f` (state what each activity's evaluator needs, so reviewers spawn without ambient instructions) is this
  unit's disclosure seen from the launch side; the two are read together when that unit is planned.
- `chunk-scope-binding` plans on 2026-12-09 and builds after this unit: its driver keeps reports, launches evaluators
  under this unit's contract, and carries each contributor's disclosure into the aggregate.
- `guidance.ARC` owns the rule files and `session-recover.md` until `naming-conventions` activates, and its queued
  recovery changes overlap this unit's in `handlers/recover.ts` and `page.ts`.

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
