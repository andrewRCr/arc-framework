# Draft: Workflow Evaluation Coverage

- **Origin:** [internal]
- **Purpose:** Widen ARC's behavioral evaluation from the first scenario suite to rule-by-rule cases, further models and
  a retest in real context, growing toward CI.

**Readiness:** fresh. The scope below is what `workflow-eval-harness` left to this unit when its draft closed. Nothing
here is designed yet.

---

## Problem / Motivation

`workflow-eval-harness` runs a first suite of scenarios that stops before verification, and audits loaded text with
short, fresh sessions on one model. Until this unit lands, nothing tests the behavior of the rules listed below, no
scenario exercises verification, preparation or integration, a result holds for one model only, and a passage whose loss
would be costly cannot be retested in real context, so it stays loaded.

The first unit's results decide what this one tests first.

## Scope

- **Rule-by-rule cases:** `amend-design`'s decision tree, the spec reader standard, the rules whose wording tests
  retire, and the ADR disposition and reader checks. The inbound list holds one entry for each.
- **A retest in real context,** the third source of the first unit's audit of loaded text. A session starts from a real
  compaction summary, in a copy of the repository at that commit, with the candidate cut from the text that recovery
  reads again. Its premise is still to check: that after a compaction the rule text in context is what recovery reads
  again, apart from what the summary and the coding tool's own instructions carry. Restoring the stored state of a past
  moment is its hard part. It is built once the first unit's screen yields a candidate whose error would be costly. With
  it come resuming after a compaction, and full-length tasks taken from real sessions.
- **The Codex CLI, then further models.** The Codex CLI on its own model is the first addition, since ARC ships skills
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
- **Verification, preparation and integration.** The first unit has no scenario for these stages. Preparation and
  integration act on a host that the first unit's trial boundary shuts out, so they need a stand-in for it;
  verification's workflow names none. Until this lands, no scenario exercises those stages, and an edit that changes how
  they behave goes unnoticed.
- **Growth toward CI,** and with it a run on an API key. The key is read from a file and goes only to the trial's own
  processes, never to a shell profile, result, log or Git, and each result records which credential was used. Such a run
  is capped in dollars, with the person and the judge included. How the cap counts is this unit's to design, and two
  cases are known to need a rule: a resumed attempt whose earlier turns the runner cannot subtract, and a turn that
  leaves no usage to price.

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
