# Draft: Review Evaluator Isolation

- **Origin:** `USER-INBOX § Work Unit`, housekeep drain (2026-08-20).
- **Cohort:** `review-protocol-alignment`
- **Purpose:** Keep a local review's evaluator a non-author: say what it may read, have it disclose what it loaded,
  class a run by that disclosure, and stop ARC's own recovery from handing it the author's notes.
- **State:** Draft — maturing (2026-12-08). The shape is decided; the details under Open are not.

---

## Grooming Status

- **Readiness:** maturing.
- **Depth and Class:** `medium`; `Heavy` proposed on the derivation trigger at this unit's entry read (2026-12-08), not
  yet confirmed. The meta's `Light` was set before any read. A design had to be authored before work could start (what
  ARC can prevent, what it can only have disclosed, and how an exposed run counts), and it composes existing pieces, so
  not `Novel`. The code surface is small.
- **Boundary fit:** `stays one WU` proposed, not yet confirmed. The disclosure, the classing and the recovery fix are
  one concern: what an evaluator may have loaded and how that counts. The review root's placement is a separate concern
  found in this read; it routes out as a new planned unit (Boundary).
- **Resolved (2026-12-08, each under Decisions):**
    - An exposed run is disclosed at attest and counts by default; the Owner may void it.
    - The build splits: this unit lands ahead of `local-review-default`'s change of the shipped default, and the root's
      placement lands when proven.
    - The recovery audit and hooks recognise a review root, in this unit.
    - An evaluator launched by ARC is a named alternative with no plan.
- **Open:**
    - The Owner's confirmation of the framing under Decisions: ARC prevents what it places and has the rest disclosed.
    - What the disclosure carries, and who states each part.
    - What a void does to the lane, beside `local-review-default`'s rule for a cancelled review that never ran.
    - Whether a run whose caller passed author conclusions counts only when the Owner accepts it, as `source-grounding`
      § Runner has it.
    - Where the instruction to disclose is written.
    - What the audit answers in a review root, and what else ARC declines to do there.
    - Whether attest notices a file an evaluator left in the root.
    - What a new field does to stored review records and their digests for units already in review.
    - Which evaluators recovery's recognition of a review root reaches, and what covers the rest.
    - An ADR disposition for each decision.
    - Whether the unit moves to the `review-right-sizing` cohort.
- **Next:** the Owner's confirmation of the framing, the new unit and the inbound entry's routing, then the Open items
  in order.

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
    - Goes: the source half to the review root's unit; the report half to the disclosure here and to
      `chunk-scope-binding`.
- **Recovery that cannot import author material.**
    - Today: every recovery hook exits when `readHookInput` returns an `agent_id` (2e633348ec, 2026-10-08), and
      `session-recover.md` says a delegated agent never runs recovery. A separate-session evaluator has no `agent_id`.
    - Goes: here. The audit and hooks recognise a review root.
- **Class a contaminated run ineligible and replace it, keeping target, partition and coverage.**
    - Today: no such path. `EvaluatorOwnedLocalReviewResultShape` carries `evaluatorIdentity` and `reviewRunId` and
      nothing about context. `LocalPrepareRequestSchema` has no chunk, seam or partition field.
    - Goes: classing here, as disclosure; replacement to `chunk-scope-binding`.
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
  the code's commits. `arc recover audit` there answered `stop` (`seed-missing`) with "resume no project work", and ARC
  wrote projection files into the clone.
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

Each decided by the Owner in this unit's pass, except the first: it is the framing the others rest on, proposed and not
yet confirmed.

- **The framing (proposed): ARC prevents what it places and has the rest disclosed.** An evaluator's context has three
  layers. ARC places the first: the root, what sits beside it, the refs it exposes, ARC's own hooks, the instructions,
  and where a report goes. The harness loads the second by itself: global instruction files, memory, a forked
  conversation. The third is whatever the process can open by absolute path. ARC can close the first, can only instruct
  and ask about the second, and could close the third only by launching the evaluator inside a sandbox. So ARC prevents
  in the first layer, has exposure in the second disclosed, and states the third as a launcher's job. Sealing further
  would also outrun the lane: while the authoring session relays the result, a sealed evaluator still reports through
  the author.
- **An exposed run is disclosed at attest and counts by default; the Owner may void it** (1:17 pm CT: "in practice you
  rarely want to void and rerun here, that's a huge waste of tokens. it's more of a standard to try and hit to begin
  with … though the option to void should be there"). This is `source-grounding` § Runner's rule for incidental
  exposure, applied to code review: the run stays independent, names what it loaded, and nothing those files assert
  counts as verified. The August draft's "classify the run ineligible" was the alternative; it spends a complete review
  to repair an exposure the Owner can weigh in one line.
- **The build splits** (1:26 pm CT, on the project manager's read). `local-review-default`'s change of the shipped
  default needs the disclosure and the classing, not a clean root. This unit lands ahead of that change, or with it. The
  root's placement lands when it is proven.
- **The recovery audit and hooks recognise a review root, in this unit** (1:26 pm CT). It is the August failure, shown
  live in the probes, and its fix does not depend on where the root sits: Claude Code runs a never-trusted folder's
  tracked hooks, so a clone does not remove it.
- **An evaluator launched by ARC is a named alternative with no plan** (1:12 pm CT: "named later alternative but not yet
  planned … tabled"). A configured command that ARC spawns would set the working directory and environment, and ARC
  would relay the result itself. It is the kind of process machinery `local-review-default` is deleting with the
  frontline lane, it rules out harness subagents, and it stops absolute-path reads only inside a per-platform sandbox.

- **What stays fixed (proposed).** A run by the change's author never counts, and that is not a default: the session
  cannot judge whether a check applies to its own work. Counting an exposed run is a default with the Owner's override,
  in line with the project's lean toward strong defaults over new invariants.

## Design

What this unit builds, as far as it is shaped. Each part names what is still open.

### Disclosure at attest

The evaluator's result gains a statement of what it loaded beyond the reviewed source and the instructions ARC printed.
`arc review local attest` records it with the result, and the result that reaches the findings ask shows it in a line,
where the Owner can void the run.

- A subagent cannot be kept from the author's checkout by placement, since it starts there. For that evaluator the
  disclosure is the only cover.
- Open: what it carries. Candidates are the session and instruction files the evaluator loaded, any report or record of
  another review it read, and whether it worked outside the root. The caller has its own part: what it passed beyond
  ARC's instructions, which is the fact `source-grounding` § Runner calls a separation failure.
- Open: whether a separation failure counts only when the Owner accepts it, as that rule has it for planning reviews.
- Open: where the instruction to disclose is written. `localReviewerInstructions` already appends local-carrier text
  (the `Fails:` line) outside the rubric's projection; the typed `evaluatorBoundary` contract is the other place, and it
  changes the rubric digest and the hosted guidance blocks `review-activity-contracts` trims.

### A void

The Owner's option to set an attested run aside.

- Open: what it does to the lane. `local-review-default` decided that a cancelled review that never ran reads as a run
  that never happened; its walk showed today's cancel ending as `terminal-failure`, with the driver answering `blocked /
  stop`. A voided run did happen. Whether it spends a pass, and whether it blocks another source or an accepted stop,
  has to be settled beside that rule.

### Recovery in a review root

`arc recover audit`, the seed command behind `arc status --session-init --write-compaction-seed`, and the recovery hooks
recognise a review root and answer that there is nothing to recover: the evaluator continues from the instructions it
was given, and no file of the author's is named.

- ARC knows its own roots: the source descriptor's `materializationRef` is the path. How a root is recognised once the
  root's placement changes is the review root unit's to keep working.
- Per `DEV-RULES.PROJECT` § Recovery-complete refusals, the answer names the condition and the continuation; it is not a
  stop that leaves the evaluator with "resume no project work".
- Open: what else ARC declines to do in a root. The probes showed it writing a seed and projection files there.
- Open: which evaluators this reaches. It covers an evaluator working in the root `prepare` returned. Every evaluator on
  record worked in a clone its caller made, where the audit answered `stop` with "resume no project work"; a subagent in
  the author's checkout is covered by the `agent_id` exit; a separate session started in the author's checkout would get
  the author's full recovery page, and only the launch instruction and the disclosure cover it. A lead, not traced: a
  fresh `arc init` installed no recovery hook configuration, so the hooks reach only projects that install them.
- `guidance.ARC` owns `session-recover.md` and is changing the recovery result in `handlers/recover.ts` (its queue item
  `beb51aa2`). This unit designs against that result as it lands. If `session-recover.md` needs a line, it is the
  paragraph that says an agent spawned for a delegated task never runs recovery, and the edit goes through that lane.

### Stored records

- Open: `LocalReviewEvaluatorResultSchema` and `LocalAttestRequestSchema` are strict objects, and
  `local-review-default`'s read found review records parsed strictly per owner. What a new field does to the records and
  digests of units already in review is not yet traced.

### A file left in the root

- Open: whether `arc review local attest` checks the root for untracked files, so a report an evaluator wrote there is
  noticed before the next one reads it. `verifyCheckout` could read them at no new cost. It guards the chunked case,
  where one root serves many evaluators.

### First-run scenarios

- A separate-session evaluator compacts mid-review in a review root: no recovery instruction names an author file, and
  the evaluator is told to continue its review.
- An evaluator's search reaches an earlier report: its result discloses it, and the findings ask shows the disclosure.

## Boundary

- **This unit:** the disclosure, the classing, the void, and recovery's recognition of a review root.
- **The review root's placement routes out as a new planned unit** (proposed; the project manager's read, 2026-12-08). A
  work unit lands as one pull request, so the root cannot wait for its proof inside this unit without holding the part
  `local-review-default` needs. The August draft asked for a namespace that prevents sibling-report discovery; moving
  the root is a means this read found, so it leaves as discovered work with its own design, not as a cut of settled
  sections. The new unit carries today's evidence:
    - Three placements: today's worktree moved away from the records; a clone under `.git/arc/`, which hides the store's
      history and still reaches the author's packages; a clone outside the repository, which hides both.
    - What is not yet proven: a subagent's read of a directory outside the workspace (prompted under Claude Code's
      default permission mode; allowed once with an added directory or a read rule); LFS objects, which a linked
      worktree shares and a clone must fetch; the cost of a clone on a large repository; macOS and Windows; where a
      sandboxed session lets ARC create the clone (under Claude Code's sandbox, the temp directory by default and
      anywhere else by setting).
    - The pins it can fetch: `createLocalReviewSourceDescriptor` already pins the head at
      `refs/arc/review/local/<operationId>`, with predecessor and basis pins for a correction scope.
- **`review-checkout-lifecycle` retires** (proposed; the Owner's call, carried out from that unit's own checkout). Its
  live half, where a review checkout sits and the worktree it leaves registered after a crash, goes to the review root's
  unit. Its diagnostics half serves the CodeRabbit CLI frontline path that `local-review-default` removes.

## Size (estimate)

- **This unit:** about 600 to 1,200 changed lines: the result and attest schemas with their stored record, the line in
  the findings ask, the void, recovery's recognition in the audit, the seed command and four hook scripts, their tests,
  and the two-copy text in `code-review.md` and `code-review-standard.md`. Well under the project's size marks. The void
  and the stored-record question could move it.
- **The review root's unit:** not sized here. It changes `review-materialization.ts` and the release and sweep path, and
  its proof list is longer than its code.

## Alternatives

- **Class an exposed run ineligible and replace it** (the August draft). Rejected under Decisions.
- **ARC launches the evaluator.** Tabled under Decisions.
- **Choose the root's placement now, in this unit.** Rejected: its proof is unfinished, and `local-review-default` does
  not need it.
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

- Where the review root sits and what it is made of (the review root's unit).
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

Proposed for the Owner's pass.

| Entry      | Outcome                    |
| ---------- | -------------------------- |
| `84e06486` | `hold chunk-scope-binding` |

- `84e06486`: give a chunked local review's evaluator and report stages the verbs agents now script per round. It sits
  beside `f5b2bdc9` there, as one chunk-series driver built to `review-orchestration-right-sizing`'s continuation shape,
  with run replacement. The verbs act on chunk scopes, which have no identity in ARC until that unit adds one, and
  `review-orchestration-right-sizing` takes none of them.

---
