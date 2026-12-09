# Draft: Review Evaluator Isolation

- **Origin:** `USER-INBOX § Work Unit`, housekeep drain (2026-08-20).
- **Cohort:** `review-right-sizing`
- **Purpose:** Keep a local review's evaluator a non-author: say what it may read, have it disclose what it loaded,
  refuse a run the disclosure shows is the author's, and stop ARC's own recovery from handing it the author's notes.
- **State:** Draft — formalization-ready (2026-12-08), by the Owner's acceptance of the fourth design review's end at
  9:13 pm CT. That review did not converge; what it left is under Carried to the spec.

---

## Grooming Status

- **Readiness:** formalization-ready. Every decision is made, the first-run scenarios are the success signal, the
  inbound list is empty, and each decision has its ADR disposition. Six statements of a limit or a cost are carried to
  the spec with what it must say (Carried to the spec).
- **Depth and Class:** `high`, re-entered from `medium` at 3:12 pm CT and returned to shaping three times: at 3:50 pm,
  3:57 pm and 6:47 pm CT, each time because a review's findings came mostly from design written in the previous review's
  fixes. `Heavy` on the derivation trigger at this unit's entry read, confirmed by the Owner (2:31 pm CT) and written at
  the draft's capture. The meta's `Light` was set before any read. The design composes existing pieces, so not `Novel`.
- **Boundary fit:** `stays one WU` (confirmed, 2:31 pm CT). The disclosure, what attest does with it and the recovery
  fix are one concern: what an evaluator may have loaded and how that counts. Two separate concerns left as planned
  units: `review-root-placement` and `review-evaluator-launch` (Boundary).
- **Resolved:** everything under Decisions, each with the Owner's words or the time of the ask it answered.
- **Open:** nothing the Owner has not decided. Six statements are carried to the spec.
- **Review:** three loops ended as re-entered: one pass of 13 findings each in the first two; three passes (12, 13, 13)
  and two fix-check rounds (12, 10) in the third. The fourth loop's two passes found 15 and 11. Under the review bar of
  7:21 pm CT (a wrong claim about today's code is material only where a decision would change; a trend counts causes; a
  rule that would have to hold across a race stops and redoes instead) the second was 9 material findings from 7 causes
  and 2 corrections, answered at 8:03 pm CT. A fix check on those answers found 12: 10 material from 4 causes, none new,
  and 2 corrections; the Owner approved the answers at 8:29 pm CT, withdrawing two mechanisms. A second fix check found
  8: 7 material from 3 causes, none new, and 1 correction. Both withdrawals held. The Owner approved the answers at 8:57
  pm CT: the line at the publication ask and an Errand's merge ask went to `review-orchestration-right-sizing`, one
  sentence was narrowed, one rule replaced, and the cost statements completed. A third fix check found 9: 6 material and
  3 corrections, with its three structural changes holding. The fourth loop ended as Owner-accepted at 9:13 pm CT, with
  the corrections made and the six listed for the spec. Across the checks the repairs that stated a fact or used a route
  that exists held, and those that added a mechanism or a rule drew findings. The notes keep every record.
- **Next:** capture, then `create-spec`.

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
      nothing about context. `LocalPrepareRequestSchema` has no chunk, seam or partition field; the prepared state
      records only whether the review is whole-target or chunked (`scopeMode` in `LocalReviewStateSchema`).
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
  `source-grounding` § Runner's rule for a separation failure, applied to code review. A result with an answer missing
  is not recorded either (3:12 pm; "cannot say" at 6:08 pm; a chunked result whose aggregate names no report of its own
  pass, at 7:26, 8:03 and 8:29 pm).
- **A stop writes nothing** (3:12 pm CT; changed at 6:47 pm to a stop remembered on the pending review, and restored at
  7:26 pm). Remembered, a stop had to be defined at six places for each kind of review, and the fourth design review
  found five cases among them in one pass. Nor does ARC give the session rules for holding a stopped result (8:29 pm CT,
  withdrawing the file rules the 8:03 pm answers added, in which one check found three cases). What a stop loses when
  the session loses it is stated with its cost and frequency (Design: Every way a run ends), and
  `review-evaluator-launch` holds what brings it back, as inbound entry `2ab1e147`. A rerun after a separation failure
  is controlled by method text, with no recorded decision (6:52 pm): the session asks the Owner and never chooses
  itself.
- **A delivery member's review discloses and stops at attest like any other; its line at publication and its stale route
  are not designed here** (7:26 pm CT as "unchanged"; made exact at 8:03 pm, since attest is one path for every
  vehicle). Delivery is paused. What a member still needs went to `delivery-rebuild-continuity` as inbound entry
  `71f74dd2`.
- **A head that moved follows the lane's existing route** (6:52 pm CT, dropping the standalone report the 5:01 pm fix
  added for it): the lane asks for a review of the current head.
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
  seam or aggregate was given anything else about the chunks** (6:08 pm CT, folding inbound entry `fde5ef7d`). The
  chunked-pass rules stay in this unit (6:47 pm CT; moving them to `chunk-scope-binding` was offered then and again at
  8:29 pm). **Attest's checks on a chunked pass establish one thing, that every report of that pass an evaluator names
  as handed to it has its writer's disclosure** (8:03 pm CT, after four reviews running each found another case in an
  exact rule; narrowed at 8:57 pm from "every report which fed the result", which claimed more than the two checks do).
  A report an evaluator found for itself shows in the line, and attest does not require its writer's disclosure. Whether
  every chunk ran, every report was read and the list holds every contributor is `chunk-scope-binding`'s. **Earlier
  findings handed to a successor are assigned on the evaluator's word, and attest checks nothing about them** (8:29 pm
  CT, withdrawing the lookup in the lane's history added at 7:26 and 8:03 pm, which could check a name the caller
  supplies and not the text handed over). `review-evaluator-launch` holds ARC handing an evaluator its inputs, as
  inbound entry `ceddf895`.
- **Showing the line at a work unit's publication ask and at an Errand's merge ask is
  `review-orchestration-right-sizing`'s** (8:57 pm CT, reversing the 8:03 and 8:29 pm answers that had `arc review
  pre-publication` add the line to its publish-ready result, and withdrawing the line on `arc review lane read`). That
  unit removes the publish-ready result for a single Candidate and designs both asks, so the read would be built on what
  it removes. It holds the read as inbound entry `9fb29599`. This unit puts the line on the commands that return one
  review's result, and the Owner sees it with each local result.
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
  framing, the five statements and who makes them, an exposed run counting by default, the three stops, that a stop
  writes nothing, the Owner's acceptance, the void as the existing additional pass, the chunked pass's rules, the
  location-only pointers, the CLI's refusal in a review root, the disclosure's place in the receipt, launching as a
  later unit, and sandboxing decided out. It cites ADR-036, whose tenth point and 2026-12-01 amendment record the runner
  rule for planning reviews, and ADR-029's division of review authority.
- **`none`** for the build's split, the two units that left, `review-checkout-lifecycle`'s retirement, the cohort move,
  the inbound routing, leaving the line at the publication ask and an Errand's merge ask to
  `review-orchestration-right-sizing`, the rubric's scope call, and leaving delivery members and a moved head to the
  lane's existing behaviour: planning order or no change, which meets none of the five criteria.
- **`none`** for appending the instruction in `localReviewerInstructions`, and for which command returns the line at
  each stop: tactical choices of where text is printed.
- **`none`** for cancelling pending local reviews at landing instead of reading them: a temporary choice under the
  pre-release posture.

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
  what the review procedure assigned (below); neutral pointers from the caller (reviewed source or scope to read, a
  chunked pass's partition and coverage facts, an account of where fixes were made); and the four the rubric's boundary
  text excludes: author conclusions, preferred fixes, self-verification claims and suspected weak spots. Each excluded
  kind carries one line saying what was said.
- **Whether it worked on the change** under review, or continues a conversation that did: yes or no. A fork of the
  authoring session answers yes.

Each name in the first two statements also says how the evaluator came to it, one of four: it found the file itself; its
harness loaded it; the review procedure assigned it; or the caller directed it there, at launch or afterwards. A
caller-directed name carries one line saying what the evaluator read there. The cut between the last origin and the
others is `source-grounding` § Runner's own: reasoning the caller's inputs carried is a separation failure, and a file
the evaluator loaded itself is incidental.

"Assigned" is a rule, not a list: another evaluator's report, or a part of one, that the review method in force directs
the caller to hand an evaluator in that role, as that evaluator returned it. The table under In a chunked pass lists
today's cases. An assigned report from the same pass names its writer's `reviewRunId`; one from an earlier pass is named
as the evaluator knows it.

ARC derives one of three labels, taking the first that applies, as that rule orders them:

- **an author's run**, when the fifth is yes;
- **a separation failure**, when the fourth names any of the four excluded kinds, or when any file or report in the
  first two statements was caller-directed. A session file carries its author's reasoning, an earlier review's report
  handed over outside the procedure carries the verdicts `review-triage.md` withholds from an evaluator, and a summary
  the session wrote is the author's text;
- **independent**, in every other case. What the evaluator found, what its harness loaded, what the procedure assigned,
  where it worked and a brief's neutral pointers are rendered in the result's line, and nothing a named file asserts
  counts as verified.

A label needs every answer. A statement left out or answered "cannot say", by the evaluator or by a contributor of the
same pass (In a chunked pass), gives no label: attest stops for the missing disclosure, and no acceptance is offered,
since the missing answer may be the fifth. An evaluator answers "cannot say" where it no longer knows, as after a
compaction.

The label covers what the evaluator was given beyond ARC's printed text. It does not cover that text: a location an
earlier evaluator wrote is printed for its successor as written (below), so reasoning quoted there reaches a successor
that is still labelled independent.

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
- The same sentence can land three ways: a preferred fix the evaluator read in working memory it opened itself is named
  and the run counts; the same file opened because the caller pointed to it is a separation failure; so is the sentence
  in the brief or in a later message.
- A subagent cannot be kept from the author's checkout by placement, since it starts there. For that evaluator the
  disclosure is the only cover.
- A disclosure belongs to a run. An evaluator identity names a kind of evaluator (`codex-cli-0.174.0/gpt-6.2-astra` in
  this project's reviews) and `reviewRunId` names the run (`LocalReviewEvaluatorResultSchema`); both are already in the
  receipt.

### In a chunked pass

Only the aggregate is attested (`code-review.md` § Local operation), and it consumes the chunk and seam reports
(`code-review-standard.md` § Chunked local-carrier mode). ARC prints one instruction text for the review and has no
record of a chunk until `chunk-scope-binding` adds one, so the session's orchestration hands every evaluator its inputs.
The table says what each is handed, who wrote it, how it counts in that evaluator's disclosure, and what attest can
check.

| Handed to       | What                                   | Written by                  | Counts as                 | Attest can check                       |
| --------------- | -------------------------------------- | --------------------------- | ------------------------- | -------------------------------------- |
| Every evaluator | ARC's printed instructions and rubric  | ARC, relayed by the session | Not disclosed             | No                                     |
| Every evaluator | Its scope                              | The session                 | Neutral pointer           | No                                     |
| Seam            | Summary sections of child reports      | The child evaluators        | Assigned                  | Its writer's disclosure is in the list |
| Aggregate       | Chunk and seam reports                 | Their evaluators            | Assigned                  | Its writer's disclosure is in the list |
| Aggregate       | Partition and coverage facts           | The session                 | Neutral pointer           | No                                     |
| Successor       | Earlier findings, as reported          | The earlier evaluators      | Assigned                  | No                                     |
| Successor       | Where fixes were made                  | The session                 | Neutral pointer           | No                                     |
| Any evaluator   | A summary the session wrote, or others | The session                 | The caller's, by its kind | Only when the evaluator names it       |

- **Each contributor discloses.** Every chunk and seam evaluator makes the same five statements, and the attested
  disclosure lists every contributor's beside the aggregate's own. The label is the worst across them.
- **What attest's checks establish:** one thing, that every report of this pass an evaluator names as handed to it has
  its writer's disclosure. There are two, both over what the attest request carries and the prepared state. In a chunked
  review, which the prepared state records (`scopeMode`), the aggregate names at least one report of its own pass as
  assigned. And every report that any disclosure in the request names as assigned from this pass has its writer's
  disclosure in the list. Either failing is a missing disclosure. A disclosure in the list that no one names counts
  toward the worst label like any other. A report of this pass that an evaluator found for itself, as in the shared root
  (Entry Read), is named in its second statement as found and shows in the line; it is named as the evaluator gives it,
  with no writer's run id for attest to match, so attest does not require its writer's disclosure. The checks do not
  establish that every chunk ran, that every report was read, or that the list holds every contributor: ARC has no
  record of a chunk. `chunk-scope-binding`'s driver supplies the complete list and holds a seam and the aggregate until
  what they read is audited (its inbound entries `6e3cb941` and `84e06486`); until it lands, all three rest on method
  text.
- **The report's shape.** A local carrier may run the review through `adversarial-review` (`code-review-standard.md` §
  Carrier delivery boundary), whose report is findings, withstood and a verdict. That method's report gains two optional
  parts, used by a code review's evaluators: the disclosure, and a summary section when a seam will read the report.
- **A report goes on as its evaluator returned it.** The session writes no summary of a report and edits none: a seam
  reads the summary section its child wrote. `review-chunking.md` and `code-review-standard.md` say so.
- **A successor's earlier findings** reach it as the earlier evaluator reported them where the method in force directs
  it: `adversarial-review.md` gives pass two onward its `prior-findings`, and a local carrier may run the standard
  through that method (`code-review-standard.md` § Carrier delivery boundary). They count as assigned on the evaluator's
  statement and show in the line. Attest checks nothing about them. A lookup in the lane's history would check a name
  the caller supplies and not the text handed over, and a same-kind rerun shares its operation id, which is its attempt
  id, with the run it replaced (`replayReadyLocalAdmission`). So attest does not stop a later pass that was handed, in
  that place, a report the lane never recorded. `review-evaluator-launch` holds ARC handing an evaluator its inputs
  itself (its inbound entry `ceddf895`). Where ARC itself prints an earlier finding's location (The disclosure), that is
  ARC's text and is not disclosed.
- **When a contributor returns,** the session reads its disclosure. A missing or "cannot say" answer goes back to that
  evaluator, which supplies it; the contributor is rerun only when it cannot. On an author's run or a separation failure
  the session reruns the contributor without asking. A rerun takes with it every report that read the contributor's
  conclusions, a seam and the aggregate among them; the other chunks stand (`adversarial-review.md` § Bounded
  orchestration and reuse). The replaced reports' findings go to the Owner (Every way a run ends).
- **At attest,** which is the backstop for a session that did not look: either check above failing stops as a missing
  disclosure; a contributor's author's run stops as an author's run; a contributor's separation failure stops as one,
  and the Owner's acceptance exists only here, on the aggregate's result, whose stop shows every contributor's
  disclosure.
- **What attest cannot see:** a contributor left out of the list by a session whose evaluators do not name its report as
  handed to them, a chunk that never ran, a report the aggregate was handed and did not read, and a report altered under
  its evaluator's name. No disclosure shows the last three, for a chunk's report or for the final result; the first
  shows in the line only where an evaluator names that report as found. `chunk-scope-binding` gives chunks an identity
  and a driver, and `review-evaluator-launch` removes the relay (its draft lists launching chunk, seam and aggregate
  evaluators).

### What attest does

- **Where the check sits.** In `attestLocalReviewFromWorkingState`, after every refusal attest has today: the branches
  for a failed, unavailable or partial result, the comparison against an already-recorded receipt (the `existing` branch
  there, and `replayEndedLocalAttestation` on the stored route), and the expired, stale-target, authority and guidance
  checks. It is the last step before the receipt is published, so it applies only to a complete result that would
  otherwise be recorded, and a retry of a recorded attest is compared with its receipt and never refused. The disclosure
  is optional in the request schema: an evaluator that never returned discloses nothing.
- **Three stops.** At that point attest returns one of three typed stops instead of recording, each a state of
  `LocalAttestEnvelopeSchema` beside `not-attestable`:
    - **a missing disclosure:** none; a statement answered "cannot say"; or, in a chunked review, either check of In a
      chunked pass failing. The continuations are attest again once the evaluator has supplied the answers, or a rerun
      where it cannot. No acceptance is offered;
    - **an author's run.** The continuation is a rerun by an evaluator that did not work on the change. No acceptance is
      offered;
    - **a separation failure** with no matching acceptance. The stop carries the rendered disclosure, a digest, and both
      continuations: attest again with the Owner's acceptance, or rerun.
- **A stop writes nothing:** no receipt, no state, and no lane attempt beyond the pending one prepare recorded
  (`recordPreparedLocalAdmission`). The review stays prepared and its root stays in place. The stopped result is the
  session's to hold: until the Owner answers, since an acceptance is sent with the same result, and after a rerun is
  chosen, until that run's findings have been presented. ARC gives the session no rules for holding it; what losing it
  costs is stated under Every way a run ends. `review-evaluator-launch` is where ARC comes to hold it (its inbound entry
  `2ab1e147`).
- **The digest** covers three things: the prepared review's operation id; the work item the operation reference resolves
  to, where the store keys the operation under one (`NativeReviewOperationReferenceSchema`); and the result as
  `normalizeLocalReviewResult` returns it, with the target, source and guidance bindings filled in from that review.
  `LocalAttestRequestSchema` keeps the operation id outside the result, a result may omit every binding, and
  `createLocalReviewAdmission` derives the operation id without the work item, so a digest of less would match the same
  report sent against another prepared review.
- **An acceptance** names who accepted, when, and that digest. Attest recomputes the digest, so an acceptance of one run
  on one prepared review cannot record another, and it checks the acceptor as `validateActors` checks a disposition's
  approver: the active local identity. The receipt then keeps the disclosure, the label and the acceptance. The one-line
  descriptions, in the fourth statement and on each caller-directed name, are the acceptance's note of what reached the
  evaluator, which `source-grounding` requires so later readers can weigh it.
- `code-review.md` has the session take a separation failure to the Owner as accept or rerun, and never choose between
  them itself.
- **Every vehicle.** The check sits on the path that a work unit's, an Errand's and a delivery member's attest share:
  `attestLocalReviewFromWorkingState` resolves a member's authority separately and then joins it. No vehicle is exempt.
  A member's target is verified and never re-derived (`confirmLocalReviewTarget`), so it does not read as stale; a
  member rebuilt since it was admitted can be refused where attest resolves its authority (`authenticateMember`), ahead
  of this check, as today (Scope boundary).

### Every way a run ends

Only attest acts on a stop. Every other command sees a stopped run as the pending review it is, exactly as today. The
table gives each ending, what is kept, what resume and a repeated prepare return, and where the run's findings go. A
delivery member's review stops the same way; the two moved-head rows are for a work unit and an Errand (Scope boundary).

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
  cancel and prepare again, as today (`replayRequestFromState` keeps the prepared identity and
  `createLocalReviewReceipt` rejects any other).
- **While a stopped review waits** it holds off a hosted request at that head and counts against no ceiling, as any
  pending review does. An acceptance has no deadline of its own; if the root has expired by then, attest and prepare
  answer as they do today for an expired review.
- **Findings of a run that was not recorded** are not a producer's, and the project's rule for an observed defect still
  holds for them (`DEV-RULES.ARC` § Discovered Work Routing). They go to the Owner by the route `code-review.md` §
  Author check already uses for findings with no producer: a standalone report through `review-triage.md`, approved as a
  complete set, with no response command. The report is taken up only when no review is in flight, and before another
  pass is prepared: beside a clean replacement's result; after the recorded result's response is performed, which is the
  approved `arc review respond` call and, where it approved a fix, the commit and its verified-fix replay
  (`code-review.md` § Findings round); or once the review is cancelled, where no replacement will run. The session then
  verifies each finding at source as the head then stands, and presents what the recorded result did not also report. It
  waits because a work unit's or an Errand's ordinary response and its verified-fix replay confirm their target from the
  checkout and refuse one with uncommitted changes (`confirmResponseTarget`; a superseding response accepts its own
  expected fix paths and no others, `confirmLocalReviewCorrectionTarget`), and a commit under a pending review moves its
  target. `review-triage.md` words that report as author self-review today; this unit has it say what the report is: an
  author's run, a run whose runner was not established, a separation failure that was not accepted, or a replaced chunk
  or seam report. A child report the recorded aggregate incorporated is triaged once, through the aggregate. Whether a
  run counts and whether its findings are true are separate questions.
- **A head that moved,** for a work unit or an Errand, takes the lane's existing route on either side of the append:
  `stale-target`, and a review of the current head. A finding only the stale run saw is the session's to raise as
  discovered work.

Three of these stop and redo, or stand as a stated limit, where an exact rule would have to hold across a race or across
a history ARC does not record. Each one's cost and expected frequency:

- **A stopped result the session loses.** ARC holds nothing, and the session holds the result from the stop until the
  Owner answers and, where a rerun is chosen, until the discarded run's findings are presented (above). Lost before the
  answer, the Owner's accept-or-rerun choice becomes a rerun. Lost anywhere in that span, a finding the stopped run
  alone reported is gone unless the replacement reports it, and nothing prompts the comparison.
    - **The rerun:** one evaluator run for a whole-target review, 7 to 15 minutes at this project's review effort by the
      ten runs of this unit's own design review. For a chunked review whose chunk and seam reports are still kept
      (`adversarial-review.md` § Kept prompts and reports), the aggregate's run where the stop was on the aggregate's
      own disclosure; where it was on a contributor's, that contributor, every report that read it and the aggregate,
      since a fresh aggregate over the same reports stops the same way. The whole pass where the reports are not kept.
      Tokens not measured.
    - **The wait:** a session that re-enters through resume, as `prepare-work-unit.md` and `run-errand.md` direct after
      an interruption, is answered `suspended / wait` until the pending review's lifetime ends, 24 hours unless the
      prepare request set another, and `expired / rerun-review` after it (`resumeLocalReviewFromWorkingState`,
      `DEFAULT_LOCAL_REVIEW_FRESHNESS_MS`). Prepare called again answers launch at once (`replayReadyLocalAdmission`).
      Nothing tells that session its evaluator already returned.
    - **Frequency:** it takes a disclosure that is not independent, then a session that loses the result in that span.
      While the Owner's answer is pending the session is idle: in this unit's planning session none of over a dozen asks
      was dropped across at least five compactions, which bounds that part near one in five and shows nothing lower; the
      expectation is well under it. After a rerun is chosen the session is working, through one evaluator run and any
      response round. That planning session compacted about once in an hour and a half of work, so a span of 15 minutes
      holds a compaction about one time in six, and a compaction loses the result only where its summary drops it and
      the returned report is not on disk.
- **An acceptance that arrives after the target moved.** It is refused as `stale-target` and the current target is
  reviewed: one full review. A target moves with a commit on the branch, and also when base moves so that the merge base
  changes with no commit on the branch (`deriveFromCheckout`). Frequency not measured: it is the rate at which either
  happens while one answer is pending. A delivery member does not read as moved (What attest does).
- **A contributor that cannot supply a missing answer.** Caught when the contributor returns, as the method requires, it
  costs one chunk's run, with nothing downstream yet run. Caught at attest, by a session that did not look, it costs
  that contributor, every seam above it (`review-chunking.md` allows seams of seams) and the aggregate. Frequency not
  measured. Two ways it happens: an evaluator that compacted during a chunk's review, and a separate evaluator session
  that ended after returning an incomplete disclosure.

### Where the line is shown

- `arc review local attest` returns the rendered line with a recorded result. `arc review local resume`, for an ended
  review, and `arc review reduce` keep the state and action they return today and add the line
  (`resumeEndedLocalReview`, `reduceLocalReceipt`). Each reads the line from that review's receipt. For a work unit and
  an Errand all three confirm their target from the checkout (`confirmLocalReviewTarget`) and refuse one with
  uncommitted changes, as today. A receipt written before this unit renders as "disclosure not recorded".
- `code-review.md` has the session show the line in the findings ask and beside a clean result. Both follow an attest or
  a reduce, on a clean checkout. So the Owner sees the line once for each local result.
- **At a work unit's publication ask and an Errand's merge ask** this unit shows nothing. Reading a lane's last local
  result there is `review-orchestration-right-sizing`'s (Decisions; its inbound entry `9fb29599`), and until that unit
  lands the line is not repeated at either ask. A session that wants it again reads it from resume or reduce, on a clean
  checkout that holds the review's operation record; on the repository-backed path another clone does not
  (`LocalReviewOperationStateStore.readOperation`). At a work unit's publication stop the checkout can hold a staged
  review copy, which both refuse: the convergence attestation stages one where state is stored off-branch, the project
  tracks design documents as specs and a spec is stored (`exportWorkUnitSpec`), and `prepare-work-unit.md` has nothing
  committed until `integrate-work-unit.md` Step 1.

### A void

The Owner's option on a run that counted. It is the Owner-directed additional complete pass that `code-review.md` §
Convergence already defines, asked for a different reason, and that method's procedure governs it unchanged. This unit
adds no record, verb or check for it.

- It concerns coverage. The voided run's findings are verified and dispositioned as `review-triage.md` requires.
- What this unit adds is that the Owner can see the reason to ask: the disclosure line, at the findings ask and beside a
  clean result.
- That pass has limits this unit does not repair, at a findings ask whose fixes move the head and from the moment a
  Candidate is marked ready to publish. `review-orchestration-right-sizing` holds them as inbound entries `8a9f78da`,
  `5d49a058` and `9021e687`.

### A review root and the CLI

In a local review's root the CLI refuses every ARC command, so none run there hands an evaluator the author's state.

- **Where the check sits.** `cli.ts` has one `program`, and its `preAction` hooks run before every command: the
  dev-build guard (`runDevBuildGuard`) and the projection hook (`registerProjectionHooks`), which reads the store. The
  root check is registered ahead of both.
- **Recognising a root, at no cost elsewhere.** `createLocalReviewSourceDescriptor` places every root at
  `arc/review-gate/materializations/<operation id>` under the Git common directory. The check first tests the working
  directory's path for that shape, a string comparison with no Git process and no store read. Only on a match does it
  ask Git, in one call, for the checkout's top level and the repository's common directory, and it is a root when the
  first is that path under the second. A command run from any path the comparison excludes pays nothing more; a checkout
  whose path only looks like a root pays the one call and is not refused. `review-root-placement` keeps the recognition
  working when the placement changes.
- **What runs in a root:** only what the CLI serves before any hook runs, which is help and version output: Commander
  15.0.0 answers both while parsing, before it calls `preAction` hooks. A `--schema` request is handled inside its
  command's action, after the projection hook has read the store (`registerProjectionHooks`), so it is refused like any
  command. This unit has no setting to add a command. A setting would be read from the root's own `arc-config.yml`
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
- **Where the hooks are not active, or under Codex cannot write,** nothing of ARC's fires after a compaction: no marker,
  no instruction, and no author file named. Codex skips an untrusted or modified hook definition silently, in
  non-interactive runs too (`01_verify-and-configure.md`), and in the probes a headless Codex run in a directory it had
  never seen fired none. The same holds under Codex when the fallback marker cannot be written:
  `writeFallbackPendingMarker` writes under the primary checkout (`resolveRepoRoot`), and `pre-compact-seed.mjs` exits
  quietly when that fails. Claude Code's hook needs no marker (`session-start-compact.mjs` injects at once), so there
  the evaluator still gets the audit instruction and then the refusal. So the instruction `prepare` prints carries the
  continuation itself: after a compaction, continue from these instructions, and in the review root ARC commands are
  refused. An ARC command the evaluator runs there anyway is refused.
- **After a compaction the disclosure may be out of reach.** A summary can keep a preferred fix and lose where it came
  from. The instruction covers it: the evaluator answers "cannot say", attest stops for the missing disclosure, and the
  run is repeated (The disclosure; What attest does).
- **The guarantee is by the directory a command runs in.** Under Codex, `resolveCodexExecutionCheckout` runs the
  pre-compaction seed command in the most recent command's checkout when that is a registered, ready transient, and
  `buildRecoveryInstructions` then prints an audit command naming that seed by path. Run from the root, that audit is
  refused like any other. Run from the other checkout it recovers there, which is working outside the root, and the
  disclosure's third statement names it.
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
- `arc review respond`, `arc review status`, `arc review resolve`, `arc review lane read`, `arc review pre-publication`
  and `arc review local resume` for a pending review need no change: they read receipts and lane attempts, and a stopped
  run has no receipt and only the pending attempt prepare recorded.
- **When the guarantee starts.** A result is checked by the CLI that attests it. A checkout running a CLI from before
  this unit still records a complete result with no disclosure, and that receipt renders "disclosure not recorded"
  wherever the line is shown. Where one installed CLI serves every checkout, the upgrade is the start for all of them.
  In this repository each checkout runs the CLI built from its own branch, so the guarantee starts for a checkout when
  its branch has merged a base that holds this unit (Coordination).

### What each command does, in one place

- `arc review local prepare`: prints the instruction to disclose, where to work and how to continue after a compaction,
  and fixed-finding pointers as locations only; called again, replays a pending review, as today.
- `arc review local attest`: records the disclosure, or returns one of three stops; takes an acceptance.
- `arc review local cancel`: unchanged; needed only to change the kind of evaluator.
- `arc review local resume`, for an ended review, and `arc review reduce`: return the disclosure line, on a clean
  checkout as today.
- Every command, in a review root: refused.
- Unchanged outside a root: `arc review respond`, `arc review status`, `arc review resolve`, `arc review lane read`,
  `arc review pre-publication`, `arc publish`, `arc recover audit`, the session-init commands, the hosted commands and
  the hook scripts.

### First-run scenarios

- A separate-session evaluator compacts mid-review in a review root with active hooks, under Codex and under Claude
  Code: the commands the recovery text names are refused, no author file is named, and the evaluator is told to continue
  its review.
- `arc recover audit` runs in a root that has no seed, and again with the seed path of the author's checkout; `arc locus
  --json` and `arc view draft` run there too: each gives the refusal.
- Any command runs in a checkout whose path does not have a root's shape: it starts no Git process it did not start
  before. In a checkout elsewhere whose path does have that shape, it makes the one confirming call and runs.
- An evaluator runs `arc check` in a root, and `arc review local attest --schema`: both refused, and neither reads the
  store. `arc --help` and `arc --version` answer.
- Under Codex an evaluator compacts in a root: the refusal tells it to clear the pending marker, it does, and no further
  recovery text is injected. With the primary checkout read-only no marker is written and nothing is injected; the
  evaluator continues by the line in its printed instructions.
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
  the target moved before the acceptance, by a commit or by base moving, attest answers `stale-target` and the current
  target is reviewed.
- The session loses that stop before the Owner answers: `arc review local resume` says to wait, for as long as the
  pending review lives, and `arc review local prepare`, called again, says to launch, as for any pending review. The
  review is rerun, and a finding the stopped run alone reported is not carried.
- The same stop, rerun: a fresh evaluator of the same kind attests on the same prepared review under a new run id. A
  real defect that only the discarded run reported is verified and goes to the Owner as a standalone report naming the
  discarded run: beside the rerun's clean result, or once the rerun's findings have had their response performed. A
  session that loses the discarded report before then presents nothing from it.
- A contributor's separation failure stops a chunked review's aggregate at attest, and the session loses the stop with
  every report kept: a fresh aggregate over the same reports stops the same way, and the rerun is that contributor, what
  read it and the aggregate.
- An evaluator's harness loaded working memory that states a preferred fix, and its brief was ARC's text alone: the run
  counts, with the file named.
- One chunk's brief carried author conclusions: the session replaces that chunk, the seam that read it and the aggregate
  without asking, and a finding only a replaced report held goes to the Owner as a standalone report; if it does not
  replace them, the aggregate's result is stopped as a separation failure.
- The session hands a seam its own summary of two chunk reports: the seam names it as given by the caller, and the
  aggregate's result is stopped as a separation failure.
- The aggregate names reports A and B as assigned and the attested list holds only A's disclosure: attest stops for a
  missing disclosure and offers no acceptance. A chunked review whose aggregate names no report of its own pass stops
  the same way, whether or not the list holds disclosures and whatever earlier report it names.
- A chunk evaluator's search reaches a sibling chunk's report in the shared root: it names the report as found, the run
  counts and the line shows it. Attest requires that sibling's disclosure only where an evaluator names its report as
  handed to it.
- A chunk evaluator leaves out where it worked: the session asks it, it answers, and nothing is rerun. One that answers
  "cannot say" is rerun before the seam or the aggregate runs.
- A seam reads the summary sections of its child evaluators' reports: they are named as assigned, each belongs to a
  listed contributor, and the label is unchanged.
- A successor pass, chunked or not, is given the earlier pass's findings as reported and a list of where fixes were
  made: the first is assigned, the second a neutral pointer, the run counts, and the line names both. Attest checks
  nothing about the earlier report.
- A complete successor is prepared after a fix round: its instructions list the fixed findings' locations, no titles,
  and no mention of listed defect classes.
- A fork of the authoring session reviews the change and reports a real defect: attest stops and offers no acceptance,
  nothing is recorded, and after the rerun the finding goes to the Owner as a standalone report saying it came from an
  author's run, unless the rerun reported it too. An evaluator that returned a finding and never answered the fifth
  statement: its report says the runner was not established.
- An evaluator never returns: the result is attested as unavailable with no disclosure, as today.
- A result is attested, the reply is lost, and the same request is sent again, before or after the upgrade: it replays
  the recorded receipt.
- A session resumes an ended review on a clean checkout: resume and reduce carry the disclosure line. At a work unit's
  publication ask and an Errand's merge ask this unit shows no line.
- A delivery member's evaluator reports a preferred fix its brief carried: attest stops as a separation failure, as for
  a work unit.
- A checkout that has not merged base attests a review after this unit lands: the receipt has no disclosure and renders
  "disclosure not recorded".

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
  diagnostics half serves the CodeRabbit CLI frontline path, which `frontline-lane-removal` deletes.

## Size (estimate)

- **This unit:** about 850 to 1,400 changed lines: the result, receipt and attest schemas; the label, the three stops,
  the digest and the acceptance at attest, with the two chunked checks; the rendered line in attest, resume and reduce;
  the instruction text at prepare and the location-only pointers; root recognition and the refusal in the CLI's
  `preAction` hook; their tests, including end-to-end runs of each stop, an acceptance, both reruns and a delivery
  member's stop; and the two-copy text in `code-review.md`, `code-review-standard.md`, `review-chunking.md`,
  `adversarial-review.md`, `review-triage.md` and one line of `session-recover.md`. It changes no hook script, no policy
  driver, no lane record, no lane read, no prepared state, no configuration, nothing at the publication boundary and
  nothing in the recovery handlers. Under the project's size marks.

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
- **Remember a stop on the pending review** (approved at 6:47 pm CT, withdrawn at 7:26 pm). Prepare has already recorded
  a pending attempt, so a session that forgets a stop is told to wait or to launch; remembering the stop answered that.
  It then had to be defined at attest, resume, a replaying prepare, cancel, stale retirement
  (`retireStalePendingAdmission`) and the expiry sweep, for a work unit, an Errand and a delivery member, and the fourth
  design review found five cases among those in one pass. `review-evaluator-launch` holds what it would have given.
- **Record the Owner's rerun decision at attest and refuse cancel until it is made.** Not taken (6:52 pm CT): it guards
  against a session that hides a stop, which is dishonest relaying, and `review-evaluator-launch` is what closes that.
- **Classify a named contributor with no disclosure as a separation failure** (the 6:08 pm text). Withdrawn: the Owner
  could then accept a run whose authorship answer was never given.
- **Have attest check the root for files an evaluator left.** Dropped. A chunked pass runs its chunks, seam and
  aggregate against one root and ends in one attest, so a check at attest runs after every evaluator that could have
  read the file. Where a chunked pass keeps its reports is `chunk-scope-binding`'s driver to decide, and reading one is
  the disclosure's second statement.
- **Check an exact match between the contributor list and every report read** (weighed at 8:03 pm CT). Not taken: with
  seams of seams it has to follow who read whom from the aggregate down, over chunks ARC has no record of, and four
  reviews running each found another case in rules of that kind. `chunk-scope-binding`'s driver supplies the complete
  list.
- **Read the line at the publication stop from `arc review lane read`** (the design from 6:08 pm CT, withdrawn at 8:03
  pm). That read needs a clean checkout, and the stop can hold a staged review copy.
- **Exempt a delivery member from the check at attest.** Not taken: it needs a branch on the vehicle and would let an
  author's run count for a member.
- **Give the session rules for holding a stopped result: a file named by the operation id, looked for before a launch**
  (approved at 8:03 pm CT, withdrawn at 8:29 pm). One fix check found three cases in it: a same-kind rerun reuses the
  operation id, an interrupted session re-enters through resume and never launches, and a cancel to change evaluators
  removes the file early. The loss is stated instead, under the review bar's stop-and-redo rule.
- **Look an earlier report up in the lane's history at attest** (7:26 and 8:03 pm CT, withdrawn at 8:29 pm). It checks a
  name the caller supplies and not the text handed over, and a rerun shares its operation id with the run it replaced.
- **Add the line to the publish-ready result of `arc review pre-publication` and to `arc review lane read`** (approved
  at 8:03 and 8:29 pm CT, withdrawn at 8:57 pm; storing it on the saved boundary was weighed at 8:29 pm and not taken).
  Three looks running each found more about reading a lane's last local result there: the command answers an unchanged
  ready Candidate from its saved boundary without composing (`readAdvancedPrePublicationReentry`); its progress read
  returns the current head's attempts (`readLaneProgressAcrossLineage`); with state stored off-branch a superseded
  Candidate's `findings` attempts are dropped from the inherited owners (`inheritedCandidateOwner`); and on the
  repository-backed path a clone with no repository identity record reads an empty lane (`readResolvedLane`).
  `review-orchestration-right-sizing` removes that result for a single Candidate and designs both asks.
- **Widen attest's second chunked check to a report an evaluator found for itself** (weighed at 8:57 pm CT). Not taken:
  a found report is named as the evaluator gives it, with no writer's run id for attest to match.
- **Order a standalone report's fixes against an outstanding response by a rule on the commit** (the 8:29 pm text,
  replaced at 8:57 pm). An applied, uncommitted fix already blocks the ordinary response and its replay, which confirm
  their target from a clean checkout. The report now waits until no review is in flight.

## Unknowns and Assumptions

- Assumed: a harness reports a subagent with `agent_id`. The hooks' own comment records that as verified on Claude Code
  2.1.294 and Codex 0.160.1.
- `review-orchestration-right-sizing` replaces the publish-ready mark for an Errand and a single pull request, and lands
  well after this unit; a stack member keeps it (that unit's session, 2026-12-08, 3:53 pm CT).
- Unknown: how `agy` and harnesses beyond the two tested treat a directory never seen before.
- Not measured: how often a stop will occur, and what a rerun costs in tokens.
- Not checked: how one installed CLI is shared across a project's checkouts. The design takes the package's global
  install as given.
- A disclosure is the evaluator's own account, relayed by the authoring session. It is as strong as the lane's result,
  which travels the same way, and no stronger. The stops protect against a session that relays honestly and then skips
  the ask. `review-evaluator-launch` is what removes the relay.

## Carried to the spec

The fourth review loop ended by the Owner's acceptance (2026-12-08, 9:13 pm CT), not by converging. Its third fix check
left six findings on this text, each checked at the code it names. None changes a decision above. The spec states each
as given here, in place of the passage named.

- **The chunked checks' purpose** (Decisions; In a chunked pass; First-run scenarios). The text says the checks cover
  every report an evaluator "names as handed to it". They cover a report named as assigned from this pass, which is the
  defined term. A report of the pass that reached an evaluator any other way needs no writer match: found by the
  evaluator or loaded by its harness, it shows in the line and the run counts; directed there by the caller, it is a
  separation failure, which the Owner may accept.
- **The cost of a contributor that cannot supply a missing answer** (Every way a run ends). One chunk's run holds where
  no other evaluator has read that contributor's report. Ready scopes may run concurrently in one root
  (`adversarial-review.md` § Bounded chunk-series carrier mode; `code-review.md` § Chunk gate), so a sibling that read
  the report, and what read the sibling, are replaced with it.
- **When a discarded run's report is taken up** (Every way a run ends). The rule is that no review is in flight and no
  further pass is yet prepared; the three points listed are not the whole of it. A replacement that ends without a
  receipt, with no further run pending, is one more: attest records a failed result as `terminal-failure`
  (`attestLocalReviewFromWorkingState`), and cancel answers `terminal-operation` for an attempt already ended
  (`cancelLocalReviewCommand`).
- **Findings of a chunk or seam the session replaces before attest** (In a chunked pass, When a contributor returns;
  Every way a run ends). That replacement reaches no stop. The session holds the replaced report from the replacement
  until its findings are presented, and the stated loss covers that span too. A report left only in the review root is
  removed when attest releases the root (`releaseWithinLock` runs `git clean -fdx`), and no record keeps a replaced
  child's findings.
- **The cost and frequency of losing a stopped result** (Every way a run ends; Scope boundary). Two cases, priced apart.
  Lost before the Owner answers: the wait and the rerun, as stated. Lost after a replacement is recorded: resume answers
  `review-complete / reduce` and nothing is rerun, so the loss is the comparison and any finding the discarded run alone
  reported. How often a session loses a report it holds is not measured: asks that survived compactions do not bound it.
  The project manager keeps the count once this unit lands, from what sessions report of a stopped or discarded result
  they lost, since ARC records nothing of a stop, and brings `review-evaluator-launch` forward to the Owner if it is
  more than occasional.
- **"Once for each local result"** (Decisions; Where the line is shown; Scope boundary). The line is shown for a local
  result that reaches a findings ask or a clean report. A result attest records as its target goes stale is returned as
  `stale-target / prepare-current-target` with its receipt recorded and reaches neither, so its line is not shown.

Three corrections from the same check are made in the text: what a reread through resume or reduce needs, the storage
condition on the review copy, and the paths a superseding response accepts.

## Scope boundary (Won't Do)

Each item names where it lands, or the decision that put it out.

- Where the review root sits and what it is made of: `review-root-placement`, which holds it in scope.
- Launching an evaluator: `review-evaluator-launch`, which holds it in scope.
- Sandboxing an evaluator: decided out (the Owner, 3:50 pm CT; Decisions).
- Chunk identity, the chunk-series driver, and replacing a run without losing its partition or coverage:
  `chunk-scope-binding`, in its inbound list as `84e06486`. Carrying each contributor's disclosure into the aggregate is
  that driver's too: its inbound entry `6e3cb941` (the Owner, 3:57 pm CT). So is whether every chunk ran, every report
  was read and the list holds every contributor, under the same two entries (the Owner, 8:03 pm CT; the project manager
  read both entries as holding it). Until that unit lands, which plans on 2026-12-09 and builds after this one,
  completeness and procedure rest on method text.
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
- Keeping a stopped run's result and the Owner's unanswered accept-or-rerun question without the session:
  `review-evaluator-launch`, in its inbound list as `2ab1e147` (the Owner, 7:26 pm CT). Until it lands, a stopped result
  the session loses costs a rerun and a wait, and may lose a finding (Design: Every way a run ends).
- Showing the disclosure line at a work unit's publication ask and at an Errand's merge ask:
  `review-orchestration-right-sizing`, in its inbound list as `9fb29599` (the Owner, 8:57 pm CT; the project manager
  read that unit's scope as admitting it). Until it lands, which is after `frontline-lane-removal`, the Owner sees the
  line once for each local result, at the findings ask or beside the clean result, and at neither of those two asks.
- Checking that what a successor is handed as earlier findings is what the lane recorded: `review-evaluator-launch`, in
  its inbound list as `ceddf895` (the Owner, 8:29 pm CT; the project manager read that unit's scope as admitting it),
  where ARC hands a launched evaluator its inputs. Until it lands, attest does not stop a later pass that was handed a
  report the lane never recorded; the evaluator's line names what it was handed. A chunk's required prior findings stay
  `chunk-scope-binding`'s (`84e06486`).
- A delivery member's disclosure line at publication, and a stale route for a rebuilt member:
  `delivery-rebuild-continuity`, in its inbound list as `71f74dd2` (the Owner, 7:26 pm CT). Its scope excludes review
  today; if its re-scope does not admit the entry, the entry returns to the Owner as a scope call. A member's result is
  disclosed and stopped at attest like any other. Until that unit's rebuild, which waits behind the release gate's
  required work, a stack member's review shows no disclosure line at publication and a rebuilt member keeps today's
  route.
- The audit activity keys and the hosted guidance trim: `review-activity-contracts`, whose scope they are.
- A second reviewer or a rule over model families: decided out in `local-review-default`'s planning (the Owner,
  2026-12-08: the same model family is acceptable), with that unit's own trigger for reopening it.

## Coordination

- `local-review-default` waits on this unit for its change of the shipped default only. Its landing condition asks that
  nothing the author wrote, altered or reasoned reaches a contributing evaluator, and that attest refuses a run whose
  disclosures show otherwise. This unit meets the test; "altered" under an evaluator's name is met only by
  `review-evaluator-launch`.
- At landing, local reviews pending on ARC's own projects are cancelled and prepared again, once, and every live
  checkout with a local review in flight merges base before its next attest. The project manager times both with this
  repository's switch of `review.standard_sources`. Between this unit's landing and a checkout's base merge, a review
  that checkout attests records no disclosure.
- `review-orchestration-right-sizing` owns the throughline, the continuation shape, the rule for a cancelled review that
  never ran, and the publication boundary's redesign. Its findings ask shows the disclosure line and carries one new
  stop, attest's accept-or-rerun. Reading and showing the line at the publication ask and at an Errand's merge ask is
  that unit's (its inbound entry `9fb29599`); this unit changes nothing `arc review lane read` or `arc review
  pre-publication` returns.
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
  no Git start in a checkout whose path lacks a root's shape, and one where it has it; the second to land re-reads.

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
