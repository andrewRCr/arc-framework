# Draft: Workflow Evaluation Coverage

- **Origin:** [internal]
- **Purpose:** Check ARC's behavior from release to release with one command, and widen its behavioral evaluation from
  the first scenario suite to rule-by-rule cases, further models and a retest in real context, growing toward CI.

**Readiness:** fresh. The scope below is what `workflow-eval-harness` left to this unit. Only the release command has
design behind it, and its hard part is open (§ The release command so far).

---

## Problem / Motivation

`workflow-eval-harness` runs a first suite of scenarios that stops before verification, and audits loaded text with
short, fresh sessions on one model. Until this unit lands, nothing checks ARC's behavior from one release to the next,
nothing tests the behavior of the rules listed below, that suite has no scenario for verification, preparation or
integration, a result holds for one model only, and a passage whose loss would be costly cannot be retested in real
context, so it stays loaded.

The first unit's results decide what this one tests first.

## Scope

- **The release command, first.** For one commit of ARC, a single command says which scenarios the changes call for and
  why, prices them, runs the ones a person chooses under a cap, and compares each result with the scenario's last one. A
  check that used to hold and now fails is listed as a possible regression, with the price of finding out. It starts
  nothing unasked and decides nothing. Until it lands, no command lists the scenarios a change calls for, prices or runs
  a release, or compares it with the one before, so a change that makes ARC behave worse goes unnoticed unless someone
  runs the scenario that would show it. Any scenario can still be run by hand on any commit.
- **Rule-by-rule cases:** `amend-design`'s decision tree, the spec reader standard, the rules whose wording tests
  retire, and the ADR disposition and reader checks. The inbound list holds one entry for each.
- **A retest in real context,** the third source of the first unit's audit of loaded text. A session starts from a real
  compaction summary, in a copy of the repository at that commit, with the candidate cut from the text that recovery
  reads again. Its premise is still to check: that after a compaction the rule text in context is what recovery reads
  again, apart from what the summary and the coding tool's own instructions carry. Restoring the stored state of a past
  moment is its hard part. It is built once the first unit's screen yields a candidate whose error would be costly. With
  it come resuming after a compaction, and full-length tasks taken from real sessions.
- **The Codex CLI, then further models.** The Codex CLI on its own model is the first of these, since ARC ships skills
  and hooks for it that no trial has exercised. Then further models, and how far outcomes spread between them, with
  ARC's steps and with only a goal and criteria. Until then every result of the first unit holds for Claude Code only,
  and its review results hold only for Claude as the reviewer, while this project's own planning reviews run on Codex.
  The first unit keeps what differs by coding tool in one place, so the addition is one new entry there. A Codex run's
  sign-in is traced before its first trial, as the Claude one was.
- **Scenarios seeded from session records.**
- **The trial of a fix check, and of a pass over repaired text:** a change as first reviewed, its repaired version and
  the approved fixes, scored against what the recorded fix-check round and the next complete pass accepted. The first
  unit's review trials are fresh reads of unchanged text and say nothing about a second pass in either direction, so
  what a second pass is worth, and whether to stop after one, are decided here. Cases can come from the rounds and
  passes that unit's three pull requests recorded.
- **The handoff removal test:** a handoff with one item taken out, scored on the session's next action and not on its
  opening report. The first unit shows only that the opening report carried what its scorer checked of one prepared
  handoff, so no handoff item can be cut on its evidence.
- **Verification, preparation and integration.** The first unit has no scenario for these stages. Until this lands, an
  edit that changes how they behave can go unnoticed, except where the run that `unit-scoped-review` continues through
  verification would show it.
- **Growth toward CI,** and with it a run on an API key. The key is read from a file and goes only to the trial's own
  processes, never to a shell profile, result, log or Git, and each result records which credential was used. Such a run
  is capped in dollars, with the person and the judge included. How the cap counts is this unit's to design, and two
  cases are known to need a rule: a resumed attempt whose earlier turns the runner cannot subtract, and a turn that
  leaves no usage to price.

## The release command so far

`workflow-eval-harness` designed this command and moved it here before building any of it. Four versions of one rule
failed review, and none of that unit's results needed it. The full wording is in `spec-workflow-eval-harness.md` as
saved at `9327bd9ecf`, D1.6, D3.10 and D5.1 to D5.5. The tasks drawn from it are Phase 6 of
`tasks-workflow-eval-harness.md` as saved at `75a059170d`.

**What the first unit supplies.** Each scenario's settings file names the ARC files it depends on and what counts as its
own files. Each trial's row names its run, what that run is, when it started, its commit, its model and its versions.
Every run but a rehearsal is published, a dropped one as counts only with the reason it was dropped.

**What held up in review,** to start from:

- **A scenario is due** when a file it depends on or one of its own changed since its last result, when the model, the
  reasoning level, the coding tool or the runner differs from that result's, or when it has none. An upgrade of any
  other locked package is no reason.
- **A possible regression** is a check of one ARC version that held in every repeat at the last result and fails in two
  or three of three now. Checks are read one by one, because by whole marks only two scenarios could have been listed
  after the first batch. A change of model, of level or of the scenario's own files means no listing for that release.
- **Only a rerun shows one:** the previous and the changed ARC side by side, ten trials each, on the same scenario
  files. The first unit's comparison table has the thresholds. A listing or the person names both commits. Three rules
  that worked out the previous one each failed a review.
- **Some runs are never a last result:** a rerun, a rehearsal, a gate, a comparison, and the first trials.
- **Plain agents' results can be reused** until the model, the level or the scenario's own files change, which saves
  their trials. The first unit runs them afresh each time.

**The rule that failed** says which run gives a scenario's last result when some runs overlap, stop partway or are added
to:

1. **A newer run closes an older one.** Unclear: whether a gate closes a run, how runs that never started are ordered,
   what an unfinished run makes due, when going on counts as starting over, and when a run made without the command
   counts.
2. **No run closes another, and complete runs rank by when they started.** Two sets of a screen's extra trials could
   both count and disagree. Runs that overlapped had no fixed predecessor, and two sets of plain results could both be
   the one to reuse.
3. **The first to start closes the rest, and only this command gives a last result.** A newer unfinished run left a
   screen's extra trials stranded, and two passages disagreed on which run closes which.
4. **One run is open at a time, and a second is refused until the first is finished or dropped.** Two sets of extra
   trials planned early could still run one after the other against one result, nine trials where the rule reads six.
   The first three questions below come from it too.

**Still to settle:**

- Whether the newest run is the one planned last, started last or finished last.
- Whether a dropped run's plain trials can be reused. One rule said they were counts only, and another that they could
  be.
- What an upgrade of an unrelated locked package does to a follow-up already offered. The list says nothing is due, and
  the follow-up is refused because it needs the old versions.
- Whether trials may ever be added to a finished run, and what then stops a second set. The first unit adds none: a
  screen with one wrong trial keeps its passage loaded, and the person can ask for a comparison.
- Whether the first unit's published runs can serve as the first last results.
- Which decision record holds this. The first unit's, ADR-056, leaves it out.

## Unknowns and Assumptions

- What the first unit's published results say the wider coverage should test first.
- Whether stored state can be restored to a past moment cheaply enough for the retest.
- How an automatic run is paid for. The first unit runs nothing on its own, because an automatic run needs an API key
  billed by the token.

## Scope boundary (Won't Do)

The runner, the first scenario suite, the audit method for loaded text and the first results are
`workflow-eval-harness`'s. Deciding which passages are cut or moved is `loadset-composition`'s.

Depends on `workflow-eval-harness`.

---
