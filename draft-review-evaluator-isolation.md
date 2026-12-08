# Draft: Review Evaluator Isolation

- **Origin:** `USER-INBOX § Work Unit`, housekeep drain (2026-08-20).
- **Cohort:** `review-right-sizing`
- **Purpose:** Keep a local review's evaluator a non-author: say what it may read, have it disclose what it loaded,
  class a run by that disclosure, and stop ARC's own recovery from handing it the author's notes.
- **State:** Draft — maturing (2026-12-08). The decisions are made; four details under Open are proposed.

---

## Grooming Status

- **Readiness:** maturing.
- **Depth and Class:** `medium`; `Heavy` on the derivation trigger at this unit's entry read, confirmed by the Owner
  (2026-12-08, 2:31 pm CT) and written at the draft's capture. The meta's `Light` was set before any read. A design had
  to be authored before work could start (what ARC can prevent, what it can only have disclosed, and how an exposed run
  counts), and it composes existing pieces, so not `Novel`. The code surface is small.
- **Boundary fit:** `stays one WU` (confirmed, 2:31 pm CT). The disclosure, the run's standing and the recovery fix are
  one concern: what an evaluator may have loaded and how that counts. The review root's placement is a separate concern
  found in this read; it left as the planned unit `review-root-placement` (Boundary).
- **Resolved:** everything under Decisions, each with the Owner's words or the time of the ask it answered.
- **Open, each proposed with its lighter alternative, for the Owner:**
    - Who states the fourth part of the disclosure (Design, Disclosure at attest).
    - How a separation failure is held until the Owner accepts it, and with it the fourth part's form (Design, A run's
      standing).
    - What the audit answers in a review root (Design, Recovery in a review root).
    - A new ADR, or an amendment to ADR-036 (Decisions, ADR dispositions).
- **Next:** the Owner's answers on the four; then the readiness check, the independent pass if the Owner takes it, and
  the capture.

## Problem / Motivation

The first live chunked local review under the prepublication workflow (August 2026) lost two complete evaluator runs.
One evaluator's source search crossed into sibling chunk reports. Its replacement received post-compaction recovery
context from the live author session, including author notes. Neither result could stand as a non-author's, so both
chunks were reassigned. The capture does not say where the sibling reports were kept.

It matters more now. On 2026-12-08 local review through `delegated-agent` became the shipped default, with fresh-context
review on by default for planning audits, the verification read and code review (`cohort-review-right-sizing.md` §
Shared contracts). "A reviewer is never the author" is the second line of what must hold in
`draft-review-orchestration-right-sizing.md` § Throughline. With local evaluators as every project's default reviewers,
that line rests on what this unit decides.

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
    - Today: every recovery hook exits when `readHookInput` returns an `agent_id` (2e633348ec, 2026-10-08), and
      `session-recover.md` says a delegated agent never runs recovery. A separate-session evaluator has no `agent_id`.
    - Goes: here. The audit and hooks recognise a review root.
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
- **The identities are the caller's words.** `createLocalChangeSetCarrier` checks only that the evaluator, author and
  attesting-runtime strings differ. The authoring session relays the evaluator's result into `arc review local attest`.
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

Each decided by the Owner in this unit's pass.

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
- **The disclosure is a named list of four parts** (2:31 pm CT): the author-side files the evaluator loaded, other
  reviews it read, where it worked, and whether the caller passed anything beyond ARC's instructions. Exposure classes
  that ARC computes from the account were the alternative; a class would claim more than an evaluator's own account
  supports, and the list is what `source-grounding` § Runner already asks an exposed runner to give.
- **The build splits** (1:26 pm CT, on the project manager's read). `local-review-default`'s change of the shipped
  default needs the disclosure and the run's standing, not a clean root. This unit lands ahead of that change, or with
  it. The root's placement lands when it is proven.
- **The recovery audit and hooks recognise a review root, in this unit** (1:26 pm CT). It is the August failure, shown
  live in the probes, and its fix does not depend on where the root sits: Claude Code runs a never-trusted folder's
  tracked hooks, so a clone does not remove it.
- **An evaluator launched by ARC is a named alternative with no plan** (1:12 pm CT: "named later alternative but not yet
  planned … tabled"). A configured command that ARC spawns would set the working directory and environment, and ARC
  would relay the result itself. It is the kind of process machinery `local-review-default` is deleting with the
  frontline lane, it rules out harness subagents, and it stops absolute-path reads only inside a per-platform sandbox.
- **The review root's placement left as the planned unit `review-root-placement`, and `review-checkout-lifecycle`
  retires** (2:31 and 2:45 pm CT; Boundary).
- **A void is the Owner requiring a rerun** (2:45 pm CT: "yes, agreed"). It is recorded against the run. A voided run
  satisfies nothing: its clean result closes no lane, and its findings are not the pass's findings. The next step is the
  Owner-authorized additional pass the lane already has. The voided run still counts against the ceiling, because it
  ran.
- **A run whose brief carried the author's reasoning counts only when the Owner accepts it** (2:45 pm CT). This is
  `source-grounding` § Runner's rule for a separation failure, applied to code review. The 1:17 pm decision was about
  exposure and did not cover it.
- **What stays fixed** (2:45 pm CT). A run by the change's author never counts, and that is not a default: the session
  cannot judge whether a check applies to its own work. Counting an exposed run is a default with the Owner's override,
  in line with the project's lean toward strong defaults over new invariants.
- **The unit moves to the `review-right-sizing` cohort** (2:45 pm CT). Its order is bound to `local-review-default`, and
  "a reviewer is never the author" is that cohort's line.

### ADR dispositions (proposed)

- **A new ADR, delivered by this unit,** records one decision: a local review's evaluator is kept a non-author by what
  ARC places and by disclosure, not by sealing it. It covers the framing, the four-part disclosure, an exposed run
  counting by default, the void, the separation failure's acceptance, what stays fixed, recovery's answer in a review
  root, the disclosure's place beside the receipt, and the tabled alternative of an evaluator ARC launches. It cites
  ADR-036, whose tenth point and 2026-12-01 amendment record the runner rule for planning reviews, and ADR-029's
  division of review authority. The alternative is an amendment to ADR-036; that record is about planning reviews, and
  an amendment adds information where this is a decision with its own alternatives.
- **`none`** for the build's split, the review root leaving as its own unit, `review-checkout-lifecycle`'s retirement,
  the cohort move and the inbound entry's routing: planning order, which meets none of the five criteria.
- **`none`** for appending the instruction in `localReviewerInstructions`: a tactical choice of where text is printed.

## Design

What this unit builds.

### Disclosure at attest

The evaluator's result gains a statement of what it loaded beyond the reviewed source and the instructions ARC printed.
`arc review local attest` records it with the result and returns it as one rendered line, which `code-review.md` has the
session show with the result: in the findings ask, or beside a clean result.

- The four parts, each required even when empty, so silence is never read as "nothing":
    - the author-side files it loaded, such as session context, working memory or the reads of a recovery page: a list
      of names as the evaluator gives them;
    - any report or record of another review it read: a list of names;
    - where it worked: the review root, or elsewhere with the path;
    - what its brief carried beyond ARC's instructions. Proposed form: a closed list of kinds, which are none, neutral
      pointers (files or scope to read), and the four the rubric's boundary text already excludes: author conclusions,
      preferred fixes, self-verification claims and suspected weak spots.
- Proposed: the evaluator states all four. The confirmed list had the caller state the fourth, and a caller stating it
  would be the author attesting its own conduct. ARC's instructions are one printed text, so anything else in the brief
  is the caller's, and the instruction asks the evaluator to name its kind. The alternative keeps the fourth part the
  caller's statement at attest.
- Proposed with that form: ARC derives the run's label from the list by `source-grounding` § Runner. Any of the four
  excluded kinds in the fourth part makes it a separation failure. Otherwise the run is independent, and a non-empty
  first or second part is that rule's incidental exposure: the line names what was loaded, and nothing those files
  assert counts as verified. The alternative leaves the fourth part as free text, and the session reads the label from
  it.
- A subagent cannot be kept from the author's checkout by placement, since it starts there. For that evaluator the
  disclosure is the only cover.
- The instruction to disclose is appended by `localReviewerInstructions`, beside the `Fails:` line it already appends
  outside the rubric's projection. The typed `evaluatorBoundary` contract was the other place; it would change the
  rubric digest and the hosted guidance blocks `review-activity-contracts` trims, for an instruction a hosted reviewer
  has no use for.
- The same appended text, and `code-review.md` § Local operation, say where an evaluator works: a separate session
  starts in the review root `prepare` returned. No shipped text says so today.

### A run's standing

An attested run either counts or is set aside, and only the Owner moves it between the two. One record holds the Owner's
decision on a run, with who decided and when.

- An independent run counts from attest, exposed or not. The Owner may void it, at the findings ask or after a clean
  result.
- A run that is set aside satisfies nothing: its clean result closes no lane, its findings are not the pass's findings,
  and no response to them is due.
- The rerun uses the lane's Owner-authorized additional pass. `ReviewAdditionalPassAuthorizationSchema` binds one more
  standard pass to the same head and the preceding run, and the same decision covers a ceiling override. Today
  `invalidAdditionalPassReason` admits it only after a converged result, and `resolveReviewPolicy`'s terminal branch
  requires a verified terminal signal, which a findings run has only once its dispositions are approved. So a voided
  clean run is admitted as the code stands, and a voided findings run is not: this unit extends the admission to a run
  that is set aside, with no signal and no response.
- A set-aside run still counts as a completed pass against the ceiling. It ran, and the ceiling bounds spending.
- Proposed, for a separation failure: the run is set aside from attest, on the label ARC derives. The Owner's acceptance
  is a second outcome of the same decision record; an accepted run counts and keeps its label. Until then the lane reads
  it as it reads a voided run, so nothing closes on it without the Owner's recorded word.
- The lighter alternative: a separation-failure run counts from attest like any other, `code-review.md` has the
  session's ask carry accept-or-rerun, and a void is the only record. It needs no typed fourth part and no derived
  label. It leaves "counts only when the Owner accepts it" to the session's conduct, and that session is the author
  whose brief carried the reasoning.
- This rests on nothing in `local-review-default`'s rule for a cancelled review that never ran: that run reads as one
  that never happened, and a set-aside run happened. Both change how the lane reads an ended run, so the two builds are
  sequenced where they meet.

### Recovery in a review root

`arc recover audit`, the seed command behind `arc status --session-init --write-compaction-seed`, and the recovery hooks
recognise a review root and answer that there is nothing to recover: the evaluator continues from the instructions it
was given, and no file of the author's is named.

- ARC recognises a root by its path: `createLocalReviewSourceDescriptor` places every root under one directory of the
  Git common directory, and a checkout whose top level sits there is a root. `review-root-placement` keeps that working
  when the placement changes.
- Proposed: the audit answers `ready` with no file to read and a resume line that names the review, so the hooks and
  `session-recover.md` need no new case and the result `guidance.ARC` is changing gains no new kind. The alternative is
  a result of its own kind, neither `ready` nor `stop`. Either way, per `DEV-RULES.PROJECT` § Recovery-complete
  refusals, it names the condition and the continuation and does not leave the evaluator with "resume no project work".
- In a root the seed command writes no seed, and the hooks write no pending marker into the primary checkout. The probes
  showed both written today.
- ARC's projection pass writes no work-unit record into a root. In the probe root, after the audit and an `arc status
  --json`, the only untracked or ignored file was the seed, while the project's primary checkout held its work unit's
  projected meta. So the seed and the marker are the two writes this unit stops.
- Which evaluators this reaches: one working in the root `prepare` returned, which the launch text now names as where a
  separate session starts. A subagent in the author's checkout is covered by the `agent_id` exit. A separate session
  started in the author's checkout would get the author's full recovery page; only the launch text and the disclosure
  cover it. A clone the caller made is the launcher's affair: the audit there answered `stop` and named no author file.
  A lead, not traced: a fresh `arc init` installed no recovery hook configuration, so the hooks reach only projects that
  install them.
- `guidance.ARC` owns `session-recover.md` and is changing the recovery result in `handlers/recover.ts` (its queue item
  `beb51aa2`). This unit designs against that result as it lands. If `session-recover.md` needs a line, it is the
  paragraph that says an agent spawned for a delegated task never runs recovery, and the edit goes through that lane.

### Stored records

- The disclosure is stored beside the receipt in the local outcome (`LocalOutcomeBindingSchema`), not inside
  `ReviewReceiptV2Schema`. The receipt is a registered gate-contract record with its own identity; the local outcome is
  where the facts of one local run already sit (`attestation`, `sourceDigest`, `guidanceDigest`).
- It is required in the attest request (`LocalReviewEvaluatorResultSchema`) and optional in the stored outcome, as
  `receipt` already is there, so the outcomes that units in review hold still parse and nothing is cleared or
  regenerated.
- `localResultDigest` covers the disclosure when one is present, so a disposition set stays bound to the result the
  Owner saw, and a result attested before this unit keeps its digest.
- The Owner's decision on a run is a record of its own beside the outcome, written by a verb the spec names. An outcome
  is an immutable fact and is not rewritten to hold it.

### First-run scenarios

- A separate-session evaluator compacts mid-review in a review root: no recovery instruction names an author file, and
  the evaluator is told to continue its review.
- An evaluator's search reaches an earlier report: its result discloses it, and the findings ask shows the disclosure.
- A brief carries the author's preferred fix: the run is attested as a separation failure and closes nothing until the
  Owner accepts it or a rerun replaces it.
- The Owner voids a clean exposed run: the lane does not close, and `arc review resolve` admits one more complete pass
  at the same head under the Owner's authorization.
- The Owner voids a findings run before any disposition: no response is due, and the same additional pass is admitted.

## Boundary

- **This unit:** the disclosure, a run's standing with the Owner's void and acceptance, and recovery's recognition of a
  review root.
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
    - The pins it can fetch: `createLocalReviewSourceDescriptor` already pins the head at
      `refs/arc/review/local/<operationId>`, with predecessor and basis pins for a correction scope.
    - What `review-checkout-lifecycle`'s draft found, read before that unit retires. On the frontline path it rejected a
      clone: that run re-derives its target from inside the checkout, repository identity resolves through the
      checkout's own Git common directory, base resolution needs a local branch ref, and a local clone hardlinks only on
      one filesystem. Whether the local path re-derives the same way is unproven. Its lease-and-reap design for a
      worktree a killed review leaves registered is carried over as written.
- **`review-checkout-lifecycle` retires** (the Owner, 2:31 pm CT; carried out from the primary checkout). Its live half,
  where a review checkout sits and the worktree it leaves registered after a crash, went to `review-root-placement`. Its
  diagnostics half serves the CodeRabbit CLI frontline path that `local-review-default` removes.

## Size (estimate)

- **This unit:** about 800 to 1,500 changed lines with the standing held in the lane, and about 600 to 1,200 with the
  lighter alternative: the result and attest schemas with their stored record, the rendered line, the Owner's decision
  record with its verb, the lane's reading of a set-aside run and its admission of the rerun, recovery's recognition in
  the audit, the seed command and the recovery hook scripts, their tests, and the two-copy text in `code-review.md` and
  `code-review-standard.md`. Under the project's size marks either way.
- **`review-root-placement`:** not sized here. It changes `review-materialization.ts` and the release and sweep path, and
  its proof list is longer than its code.

## Alternatives

- **Class an exposed run ineligible and replace it** (the August draft). Rejected under Decisions.
- **ARC launches the evaluator.** Tabled under Decisions.
- **Choose the root's placement now, in this unit.** Rejected: its proof is unfinished, and `local-review-default` does
  not need it.
- **Have attest check the root for files an evaluator left.** Dropped. A chunked pass runs its chunks, seam and
  aggregate against one root and ends in one attest, so a check at attest runs after every evaluator that could have
  read the file. Where a chunked pass keeps its reports is `chunk-scope-binding`'s driver to decide, and reading one is
  the disclosure's second part.
- **Keep the chunk-series verbs here.** They need chunk scopes to have identities in ARC, which `chunk-scope-binding`
  adds. See Inbound.

## Unknowns and Assumptions

- Assumed: a harness reports a subagent with `agent_id`. The hooks' own comment records that as verified on Claude Code
  2.1.294 and Codex 0.160.1.
- Unknown: whether another project's evaluator depends on running tests in the root. Nothing on this project does.
- Unknown: how `agy` and harnesses beyond the two tested treat a directory never seen before.
- A disclosure is the evaluator's own account, relayed by the authoring session. It is as strong as the lane's result,
  which travels the same way, and no stronger.

## Scope boundary (Won't Do)

- Where the review root sits and what it is made of (`review-root-placement`).
- Launching or sandboxing an evaluator. Local tooling may do both; ARC's `delegated-agent` contract assumes neither.
- Chunk identity, the chunk-series driver, and replacing a run without losing its partition or coverage
  (`chunk-scope-binding`).
- The audit activity keys and the hosted guidance trim (`review-activity-contracts`).
- A second reviewer or model-family rule (`local-review-default`'s non-goal).

## Coordination

- `local-review-default` waits on this unit for its change of the shipped default only. Its rule for a cancelled, unrun
  review is the neighbour of this unit's void.
- `review-activity-contracts` owns the audit settings and is re-read after `local-review-default` lands. Its inbound
  entry `65b7747f` (state what each activity's evaluator needs, so reviewers spawn without ambient instructions) is this
  unit's disclosure seen from the launch side; the two are read together when that unit is planned.
- `chunk-scope-binding` plans on 2026-12-09 and builds after this unit: its driver keeps reports and launches evaluators
  under this unit's contract.
- `review-orchestration-right-sizing` owns the throughline and the continuation shape. A disclosure line in the findings
  ask is part of the ask it designs.
- `guidance.ARC` owns the rule files and `session-recover.md` until `naming-conventions` activates.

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
