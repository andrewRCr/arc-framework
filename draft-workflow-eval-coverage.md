# Draft: Workflow Evaluation Coverage

- **Origin:** [internal]
- **Purpose:** Widen ARC's behavioral evaluation from the first scenario suite to rule-by-rule cases, further models and
  a retest in real context, growing toward CI.

**Readiness:** fresh. The scope below is what `workflow-eval-harness` left to this unit when its draft closed. Nothing
here is designed yet.

---

## Problem / Motivation

`workflow-eval-harness` runs one scenario for each stage of the workflow and audits loaded text with short, fresh
sessions on one model. Until this unit lands, nothing tests the behavior of the rules listed below, a result holds for
one model only, and a passage whose loss would be costly cannot be retested in real context, so it stays loaded.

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
- **Further models,** and how far outcomes spread between them, with ARC's steps and with only a goal and criteria.
- **Scenarios seeded from session records.**
- **The trial of a fix check:** a change as first reviewed, its repaired version and the approved fixes, scored against
  what the recorded fix-check round accepted. The first unit's review trials are fresh reads of unchanged text, so they
  say nothing about a fix check or about a pass over repaired text. Cases can come from the fix-check rounds that unit's
  three pull requests recorded.
- **The handoff removal test:** a handoff with one item taken out, scored on the session's next action and not on its
  opening report. The first unit shows only that what a handoff holds reaches the report, so no handoff item can be cut
  on its evidence.
- **Growth toward CI,** and with it a run on an API key. The key is read from a file and goes only to the trial's own
  processes, never to a shell profile, result, log or Git, and each result records which credential was used. Such a run
  is capped in dollars, with the person and the judge included: the sum of the runner's cost for each turn, which
  already subtracts a resumed session's earlier turns (`_turn_usage_slice` in `coder_eval/agents/claude_code_agent.py`),
  with a turn that reports no cost priced from its tokens.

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
