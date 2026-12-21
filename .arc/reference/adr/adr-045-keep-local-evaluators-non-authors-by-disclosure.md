# ADR-045: Keep a Local Evaluator a Non-Author by Disclosure, Not Sealing

## Status

Accepted (2026-12-14)

## Context

ARC holds that a reviewer is never the author of the change it reviews. A local review runs the standard review through
an evaluator that the authoring session launches and relays: `arc review local prepare` admits the pass and prints the
evaluator's instructions, the session launches an evaluator, and `arc review local attest` records the result the
session sends back. Where a project reviews locally, the rule rests on that evaluator.

Nothing in ARC placed an evaluator or bounded what it read. A chunked local review lost two complete runs: one
evaluator's source search crossed into sibling chunk reports, and its replacement received post-compaction recovery
context from the live author session, the author's notes among it. ARC's own surfaces reached the evaluator. In a review
root, `arc recover audit` answered `ready` and listed the author's working memory among the files to read. The root sits
beside the review records and shares the repository's refs. The pointers a complete successor pass printed to fixed
findings carried their titles, text the authoring session wrote.

An evaluator's context has three layers. ARC places the first: the review root and what sits beside it, the instructions
ARC prints, ARC's own hooks and the commands they and session entry tell a session to run, and where a report goes. The
harness loads the second by itself: global instruction files, memory, a forked conversation. The third is whatever the
evaluator opens or runs by its own choice. ARC can close the first and can only ask about the other two.

[ADR-036][adr-036]'s tenth point labels a planning review's report `independent` only when its agent never loaded the
author's reasoning, and its 2026-12-01 amendment has a reviewer that loads author-side files itself take its label by
`source-grounding`'s runner rule: reasoning the caller passed is a separation failure, and a file the reviewer loaded
itself is incidental exposure. Code review had no such rule. [ADR-029][adr-029] divides review authority: the CLI owns
deterministic mechanics, the operating agent owns bounded judgment, and the Owner keeps commitment authority.

Alternatives considered:

- **Seal the evaluator by sandboxing it.** Confining a process's reads is a mechanism of each operating system, ARC
  supports four platforms and any harness, and a configured launch command is where a project wraps a sandbox of its
  own.
- **Have ARC launch the evaluator and take its result from the evaluator's process.** A separate decision with its own
  questions: whether the default launches, how a result returns, what trust a configured command gets. It would also
  rule out harness subagents.
- **Class an exposed run ineligible and replace it.** It spends a complete review to repair an exposure the Owner can
  weigh in one line.
- **Exposure classes ARC computes from an account it builds.** A class would claim more than an evaluator's own account
  supports.
- **Leave an author's run and a separation failure to method text.** The run would count at attest, and the session that
  asks accept or rerun would be the author whose reasoning reached the evaluator.
- **Hold a run's standing in the lane, with records for a void and an acceptance.** Every reader of the lane (reduce,
  resume, the coverage chain a later look reads, both ceiling counts) would need to know a run was set aside, where
  refusing at attest needs none of that.
- **Answer recovery command by command in a review root.** Each list missed a command that hands out the author's state;
  one check where every command starts covers all.
- **Choose the root's placement first.** Its proof is unfinished across platforms and repository sizes, and neither the
  refusal nor the disclosure depends on it.

## Decision

We will keep a local review's evaluator a non-author by what ARC places, by the evaluator's disclosure, and by attest
refusing what the disclosure rules out, and not by sealing the evaluator.

1. **ARC closes what it places.** In a local review's root the CLI refuses every ARC command, help and version output
   aside, before any hook reads the store, with a refusal that sends the evaluator back to its review and says how to
   clear a pending recovery marker. Recognising a root costs no Git process and no store read where the path lacks a
   root's shape, and the refusal does not depend on where the root sits. The instructions prepare prints say where the
   evaluator works, what it discloses and how it continues after a compaction. Pointers to fixed findings carry their
   locations only.
2. **The evaluator discloses what it loaded.** A complete result carries five statements: the author-side session files
   it or its harness loaded, the other reviews it read, where it worked, the kinds of what it was given beyond ARC's
   printed instructions, and whether it worked on the change. Each is required and may be answered "cannot say". Each
   named file or report carries how it arrived: found by the evaluator, loaded by its harness, assigned by the review
   procedure, or directed by the caller. The evaluator makes every statement, since a caller stating what it gave would
   be the author attesting its own conduct.
3. **ARC derives one label.** A run is the author's when its evaluator worked on the change; a separation failure when
   it was given any of the four kinds of author context the rubric excludes, or the caller directed it to a named file
   or report; and independent otherwise. A run whose evaluator found or was loaded a session file or another report is
   independent: it counts by default and is shown. This is ADR-036's runner rule applied to code review.
4. **Attest refuses what the label rules out.** A missing disclosure or a "cannot say" stops with no acceptance offered.
   An author's run stops and never counts. A separation failure stops until the Owner accepts exactly that result. A
   stop writes nothing, no receipt, no state and no lane attempt beyond the one prepare recorded, so every other command
   sees a stopped run as the pending review it is.
5. **The Owner's acceptance binds one result.** It names who accepted, when, and a digest over the prepared review's
   operation, the work item the store keys it under, and the normalized result with its disclosure. Attest recomputes
   the digest and checks the acceptor as the active local identity. The session takes accept or rerun to the Owner and
   never chooses.
6. **A void is the existing additional pass.** The Owner may set aside a run that counted, for what its disclosure
   shows, by directing the additional complete pass code review already defines. It concerns coverage: the voided run's
   findings are still verified and dispositioned.
7. **A chunked pass discloses throughout.** Every chunk and seam evaluator discloses, the aggregate lists each
   contributor's disclosure, and the label is the worst across them. Reports go on as their evaluators returned them, a
   seam reads the summaries its children wrote, and a replaced report takes with it every report that read it. Attest
   checks that every report of the pass named as assigned has its writer's disclosure, and the Owner's acceptance exists
   only on the aggregate's result.
8. **The receipt keeps it.** The disclosure, the label and any acceptance are one optional member of the review receipt,
   so both result digests and every replay comparison cover them, and a receipt without the member renders "disclosure
   not recorded". Attest, and resume and reduce for an ended review, return the rendered line, which the Owner sees at
   the findings ask and beside a clean result.
9. **Launching is later, and sealing is out.** ARC launching the evaluator and taking its result from the evaluator's
   process is left to a later decision. Sandboxing is decided out; a project that wants one wraps its own launch
   command.

Authority falls as ADR-029 divides it: the CLI computes the label and refuses, the session relays, reruns and asks, and
the Owner alone accepts a separation failure or directs a void.

## Consequences

### Positive

- No ARC command an evaluator runs in a review root hands it the author's state, wherever the root sits.
- An author's run cannot be recorded, and the author cannot decide alone that its own reasoning reaching an evaluator is
  acceptable.
- An incidentally exposed run is kept and shown rather than spent and repeated.
- A later reader of a receipt sees what reached its evaluator.

### Negative

- The disclosure is the evaluator's own account, relayed by the authoring session: as strong as the result it travels
  with and no stronger. A session that misrelays is not caught.
- A stopped result is the session's to hold until the Owner answers. ARC keeps no record of it, so a session that loses
  it loses the run's findings.
- A successor handed an earlier report outside the procedure is labelled only by what it says.
- A project's tests cannot run ARC commands in a repository they create inside a root.
- An evaluator whose context a compaction cut answers "cannot say", and its run is repeated.
- A build from before this decision stops with a malformed-record error on a receipt that carries the member.

### Risks

- Harnesses other than Claude Code and Codex may treat an unfamiliar directory differently. Where the hooks do not fire,
  nothing of ARC's fires after a compaction, and the printed instructions carry the continuation.
- A result is checked by the CLI that attests it, so a checkout still on an older build records results with no
  disclosure.

### Amendments

**Amendment (2026-12-18):** Decisions 3 and 8 show the Owner every recorded disclosure in full. In practice the files
evaluators listed were instruction files, such as a global `AGENTS.md`, so the line at each findings ask gave the Owner
nothing to weigh. Attest, resume and reduce now return one plain sentence when an evaluator read something it was not
assigned that may hold the author's notes, or another review, and nothing otherwise. The evaluator marks each
instruction file it lists. An unmarked file is shown unless it is named `AGENTS.md` or `CLAUDE.md`, so a missed mark
shows too much rather than too little; notes an evaluator wrongly marked as instructions would not be shown. The receipt
still keeps the whole disclosure for an Owner who asks, the stops in decision 4 still show it, an accepted separation
failure still says what reached the evaluator and who accepted it, and a receipt without the member still renders
"disclosure not recorded".

---

[adr-029]: adr-029-right-size-review-authority.md
[adr-036]: adr-036-ground-planning-claims-then-review-adversarially.md
