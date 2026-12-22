# Draft: Workflow Evaluation Harness

- **Origin:** `USER-INBOX § Work Unit`, housekeep drain (2026-07-13); release-gates portfolio review identified the
  missing behavioral net over the agent-executed workflow layer.
- **Purpose:** Build a behavioral evaluation and regression harness for ARC's agent-executed workflows, beginning with a
  small pre-release scenario suite and growing toward CI-integrated coverage.

**Readiness:** rough. The scope, the scenario list and the cost rules are settled. The runner has passed its trials and
needs a final yes. The keep, fix or drop rules and the pass marks are open (§ Open).

---

## Problem

ARC's workflows, methods and rules are shipped product behavior, but nothing tests whether an agent that reads them does
what they are for. Static checks cannot see that an edit changed behavior, and dogfooding shows it late and without a
count. Two losses follow: a wording edit can break a rule unnoticed, and a part of ARC that costs time and tokens
without doing its job stays, because nobody can show that it fails.

ARC gives an agent no capability it lacks. Its value is a process that is repeatable, auditable, tunable and predictable
for the person running it. So a result says whether a part of ARC does what it is for, how consistently and at what
cost, and the part is then kept, fixed or cut. Beating a plain agent is not the goal, and a result nobody would act on
is not worth a run.

## Scope

**This unit:** one scenario for each stage of the workflow, a way to run them on demand, a first set of published
results, and a decision on each part tested. Planning gets as much weight as building: over 30 days of this project's
Claude sessions, planning took 55% of the person's typed replies and 37% of the tokens, building 24% and 39%, and
verification with integration 21% and 24% (70 sessions; Codex and delegated runs not counted).

**A later unit, `workflow-eval-coverage`,** created when this draft closes and holding in scope:

- the rule-by-rule cases: `amend-design`'s decision tree (`27e9c9fe`), the spec reader standard (`743de999`), the rules
  whose wording tests retire (`efa7dd9a`), and the ADR disposition and reader checks (`2fda84c6`);
- further models;
- growth toward CI.

Until it lands, nothing tests those rules' behavior, and an edit to them that changes behavior goes unnoticed. The
reason for the order is that the first results decide what the wider coverage should test.

## Scenarios

| Scenario                                                                                 | Part of ARC                       | What the result decides                                 |
| ---------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------- |
| **Design conversation:** a vague request, with a simulated person holding unstated facts | `draft-design`                    | whether the conversation earns its length               |
| **Spec from a settled draft,** then read by a fresh session                              | `create-spec`                     | whether the spec adds anything over the draft           |
| **Plan with planted faults, reviewed** (takes `19fc8519`)                                | planning review and its fix check | how many passes are worth paying for                    |
| **Code change with planted faults, reviewed**                                            | code review                       | the same for code                                       |
| **Two tasks, one needing the person's decision**                                         | the task stop                     | which stops to keep, for `autonomy-levels`              |
| **Fresh session resuming from a handoff**                                                | handoff and session start         | what a handoff must carry                               |
| **The two tasks under another setting**                                                  | commit and stop settings          | whether a setting changes what it says and nothing else |

**From records, with no or few new runs:** what each stop's reply was, with a comprehension stop never judged by its
reply; what an independent criteria read adds after a fresh session's walk (`faee005e`); what review findings were
worth; and whether a fresh reader can answer why something was done.

**Method, from the earlier pilot and its corrections** (`912ba401`, `6cc53980`, `d7bd305b`, `3da1987c`): plant the
failure a part exists to prevent; fix the pass mark to stated behavior before any run; keep the rule under test out of
the brief; confirm from the session record that each version's text reached the model; count the actions a part causes
as well as pass or fail; harden or drop a task that plain agents nearly always pass, or that nothing passes.

**The existing `adversarial-review` fixtures** are not planted-fault cases: most test how a session handles a review's
results, such as stopping at the pass limit. The two review scenarios are new.

## The simulated person

A second model plays the person. It holds facts the request leaves out, gives one only when a question or a proposal
touches it, corrects a proposal that contradicts one, and never hints that something is missing. The same person, facts
and model serve every version.

It can be wrong, so each conversation is checked before its trial counts. In the first two trials the simulated person
corrected one version's proposal and approved the same contradiction in the other, which would have scored against a
version for the simulation's mistake. A check reads each conversation for two faults, a fact given unasked and a
contradiction let pass. Either one voids the trial, and it runs again. If voids are common, the simulated person moves
to a stronger model.

## Baselines

Two plain agents price what a part changes: one given only the request, one told to ask, plan, test and review. Their
results are reused until the model or the scenario changes. A scenario about something only ARC has, such as a handoff
or a setting, has no plain version.

## Cost

Evaluation has to fit one person's subscription, so spending is always chosen:

- **Nothing runs on its own.** Before a release, a command lists the scenarios whose ARC files changed since their last
  result, with the expected cost, and the person runs some, all or none. An automatic run would need an API key billed
  by the token.
- **Every batch has a cap** on tokens, on time for each trial and on retries, and stops at a usage limit. Coder Eval
  retries a rate limit instead (`ErrorCategory.AGENT_RATE_LIMIT`), so the wrapper that starts a batch has to stop it.
- **Trials start late and stop early:** each begins from a prepared repository at the point being tested, and ends when
  its question is answered.
- **Scripts score first,** a model judges only what a script cannot, and a cheaper model plays the person and the judge.
  The agent under test stays on the model ARC is used with.
- **Measured size:** the three sizing trials used about 1.5 million tokens each with the simulated person and the judge,
  from 0.9 to 2.3 million, nine tenths of it context read again. A full set of 63 trials is then about 95 million.
- **Three repeats show only large differences.** A smaller effect is a lead, never a verdict.

## Runner

**Direction:** adopt Coder Eval (Apache 2.0, beta) and write only scenarios and checks, pinned to one version with
telemetry off. It drives Claude Code and Codex, plays a simulated person, repeats and compares versions, records tokens
and cost, caps and resumes runs, and works with a normal Claude sign-in, its `agent_judge` included.

Three sizing trials ran on it end to end: a design conversation with ARC, the same with a plain agent told to ask, and
a fresh session resuming from a handoff. ARC's stored state survived setup, copying and a second session. Three gaps
need handling in our own scripts:

- a usage limit has to stop a batch, where the tool would retry;
- a judge's tools have to be denied by name, since its allowed list did not hold it to those tools;
- a design scenario has to end at the approval, or a plain agent goes on to build and its cost is not comparable.

If the tool stops fitting, the fallback is a small script in the style of the earlier pilot's.

**Considered:** `claude plugin eval` has no simulated person and no custom scoring code. Superpowers' harness is close
in purpose, but states no license. Inspect AI documents no subscription sign-in. A runner built from scratch would
repeat what these already do.

**Isolation:** a trial sees a throwaway home, with no GitHub access, no other repository and none of the person's own
instructions.

## Publication

Results name ties, losses, cost and time beside wins, and the person sees them before anything is published.

## Open

1. **The keep, fix or drop rule for each scenario,** written before its runs, with the result that would cut the part.
2. **Pass marks,** and what counts as a large difference at three repeats.
3. **One part at a time, or all of ARC against none.** The first says what to change; the second is what a reader asks.
4. **Whether evals are ARC's "type system for prose"** (`ea511283`). Leaning: that describes the later unit's
   rule-by-rule coverage, not this one's job.
5. **The success signal.** Leaning: at least one part of ARC is changed or cut because of a published result, and a
   release's scenarios can be chosen, priced and run with one command.
6. **Where scenarios live** in the repository, and what stays out of the published package.
7. **An ADR disposition** for each settled decision.

---
