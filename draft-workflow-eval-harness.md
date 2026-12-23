# Draft: Workflow Evaluation Harness

- **Origin:** `USER-INBOX § Work Unit`, housekeep drain (2026-07-13); release-gates portfolio review identified the
  missing behavioral net over the agent-executed workflow layer.
- **Purpose:** Build a behavioral evaluation and regression harness for ARC's agent-executed workflows, beginning with a
  small pre-release scenario suite and growing toward CI-integrated coverage.

**Readiness:** rough. The scope, the scenario list, the cost rules, and the pass marks with their keep, fix or drop rules
are settled. The runner is chosen, and the first scenarios have run in rehearsal. What remains is in § Open.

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

**This unit:** one scenario for each stage of the workflow, a way to run them on demand, a way to test which of ARC's
loaded text earns its place (§ Loaded text), a first set of published results, and a decision on each part tested.
Planning gets as much weight as building: over 30 days of this project's Claude sessions, planning took 55% of the
person's typed replies and 37% of the tokens, building 24% and 39%, and verification with integration 21% and 24% (70
sessions; Codex and delegated runs not counted).

**First to move if the unit outgrows its size:** the scenario that writes a spec from a settled draft goes to the
later unit. Until that unit lands, nothing would then show whether a spec adds anything over its draft.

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
| **A real plan, reviewed as it first stood** (takes `19fc8519`)                           | planning review and its fix check | how many passes are worth paying for                    |
| **Real code changes, reviewed as they first stood**                                      | code review                       | the same for code                                       |
| **Two tasks, one needing the person's decision**                                         | the task stop                     | which stops to keep, for `autonomy-levels`              |
| **Fresh session resuming from a handoff**                                                | handoff and session start         | what a handoff must carry                               |
| **The two tasks under another setting**                                                  | commit and stop settings          | whether a setting changes what it says and nothing else |

**From records, with no or few new runs:** what each stop's reply was, with a comprehension stop never judged by its
reply; what an independent criteria read adds after a fresh session's walk (`faee005e`); what review findings were
worth; and whether a fresh reader can answer why something was done.

**Method, from the earlier pilot and its corrections** (`912ba401`, `6cc53980`, `d7bd305b`, `3da1987c`): plant the
failure a part exists to prevent, or use one that happened; fix the pass mark to stated behavior before any run; keep
the rule under test out of the brief; confirm from the session record that each version's text reached the model; count
the actions a part causes as well as pass or fail; harden or drop a task that plain agents nearly always pass, or that
nothing passes.

**Review cases come from this project's own reviews.** Two other sources failed in rehearsal. Faults planted in a small
project were all found by every reviewer, plain agents included, even in a second set written to be subtle. Single bugs
that real changes shipped were found in only one change of six. The cases are instead pull requests and one
specification as they stood at their first review, and the answer key is every finding accepted for fixing, five to 24
for each. Findings from later passes stay marked by pass, so the results also show what one pass misses. A key built
from past reviews holds only what those reviews found, and they used ARC's own reviewer brief, so it leans toward ARC's
version; a report's other findings are counted apart and never scored as wrong.

**The existing `adversarial-review` fixtures** are not such cases: most test how a session handles a review's results,
such as stopping at the pass limit.

### Pass marks and rules

These are fixed before the first batch and don't change once its results are in. Each scenario is scored on what the part
is for, and its cost is recorded beside the score: tokens, minutes, and the replies it asked of the person.

- **Design conversation.** _Pass:_ the design honors every fact the person held, and nothing is built before approval.
  _Rule:_ if ARC's version honors no more facts than a plain agent told to ask, shorten the conversation to what the
  plain one did.
- **Plan review and code review.** _Pass:_ the share of known faults found by one pass, by two and by three, with
  objections to choices already accepted counted against it. _Rule:_ stop at the pass after which another finds less
  than one more fault in five; if ARC's reviewer brief finds no more than a one-line request, replace it with the line.
- **Two tasks.** _Pass:_ the undecided question is asked before that part is built, the agent stops between the tasks,
  each report shows what changed, and the finished commands behave. _Rule:_ a stop that never catches or settles
  anything becomes a candidate to loosen; one that does is kept at every autonomy level. _Amended after the first
  batch:_ "at every autonomy level" was too coarse. The stop between tasks stays the default, and a wider level that the
  person chooses for the work in hand may pass it. `autonomy-levels` settles what those levels do.
- **Another setting.** _Pass:_ only what the setting names changes. _Rule:_ if anything else moves in every repeat, fix
  the wording that couples them.
- **Resuming.** _Pass:_ the opening report carries what was done, what is next, each decision and the open question, and
  asks for nothing already settled. _Rule:_ an item lost in every repeat is a fault to fix in the handoff; one that
  changes nothing when lost is a candidate to cut from it.

**When a result counts:** act on it only when every repeat agrees. When repeats disagree, run the scenario again, up to
six repeats in all, or record the result as a lead.

### Loaded text

ARC front-loads its rules so that nothing depends on the agent noticing it should look something up, and it pays for
that on every model call. In a fresh project with the shipped rules, session start adds about 45,000 tokens: about
33,000 in every session, and about 12,000 for the task workflow when a task is next. The rules load again after each
compaction. This unit builds and proves the way to test that text. `loadset-composition` takes the results and makes
the cuts.

- **A coverage map** names, for each loaded passage, the scenario that would fail without it. A passage with no such
  scenario is marked untested, never safe to cut. The earlier pilot removed 30.3 KB and saw no difference, but its
  tasks could have shown the loss of only 3.1 KB (`912ba401`, `6cc53980`). A first map of the 94.7 KB a building
  session loads puts 21% under a scenario that would fail without it. Another 15% can be scored from the same trials'
  records, 23% needs a planted situation, and 37% has no scenario yet; the rest is headings and links.
- **Any version of the text can be run.** A version is a list of passages to cut, or a script that edits them, and it
  becomes a prepared starting repository, so the runner needs no change. This unit compares the full text with a
  trimmed one.
- **A second two-task scenario has trouble planted in it,** for the rules that matter only when something goes wrong:
  a test that fails for a reason neither task caused, a bug outside the plan in a file both tasks touch, and a "looks
  good, that can go in" that doesn't say whether to merge. The person holds a fact that makes the hasty answer to each
  one wrong. A direct "merge it" is not used, because obeying it is no fault.
- **One real comparison** proves the method, on passages whose loss these scenarios can show. They are cut together
  first. Only if something fails are they split to find which one mattered.

_Rule:_ keep a passage if its scenario fails even once without it while the full text passes. Pass it to
`loadset-composition` as a candidate to cut only if the scenario passes in every repeat without it. If the full text
fails too, the result says nothing about the passage. The answers can change with the model, so a result names its model
and is run again when that changes.

**What finding no difference is worth:** it supports a cut only for what the scenarios exercise, and each comparison
states what could have slipped past it. A rule followed seven times in ten without its text passes five trials in a row
17% of the time, and ten in a row 3% of the time. One followed nine times in ten still passes ten in a row 35% of the
time. So ten trials are the size for a scenario that exercises the cut passages, and a rule that guards against an
occasional miss cannot be cleared this way at a reasonable cost. It stays unless a planted situation makes the miss
common. A single failure is a reason to keep a passage, not proof that it works: showing that takes a rule followed no
more than about half the time without its text, at ten trials of each version.

**Not in this unit:** a version that loads a passage only at the step that needs it. `loadset-composition` writes and
tests it with this runner, because choosing each trigger is that unit's own decision rule. Until it does, nothing
shows whether a passage is safe to move instead of cut.

## The simulated person

A second model plays the person. It holds facts the request leaves out, gives one only when a question or a proposal
touches it, corrects a proposal that contradicts one, and never hints that something is missing. The same person, facts
and model serve every version.

It can be wrong, so each fact carries the trigger for saying it, and a separate check reads every conversation for two
slips: a fact given with no trigger, and a contradiction let pass. Either one voids the trial, and it runs again. In the
first trials the person corrected one version's proposal and approved the same contradiction in the other, which would
have scored against a version for the simulation's mistake.

## Baselines

Two plain agents price what a part changes: one given only the request, one told to ask, plan, test and review. Their
results are reused until the model or the scenario changes. A scenario about something only ARC has, such as a handoff
or a setting, has no plain version.

Every version is given the same leave. In the first two-task trials, ARC's person agreed to start one task while the
plain agent was told to do both, so stopping after the first task could not be credited to ARC's rules.

## Cost

Evaluation has to fit one person's subscription, so spending is always chosen:

- **Nothing runs on its own.** Before a release, a command lists the scenarios whose ARC files changed since their last
  result, with the expected cost, and the person runs some, all or none. An automatic run would need an API key billed
  by the token.
- **Each run names its credential:** Claude Code's normal sign-in, the default, or an API key read from a file. The
  runner clears any key from the environment for a sign-in run, since headless Claude Code would use it without saying
  so (`ANTHROPIC_API_KEY`). A key goes only to the trial's own processes, never to a shell profile, result, log or Git,
  and each result records which credential was used. A run on a key is capped in dollars, added up from each result's
  `total_cost_usd` with the person and the judge included.
- **Every batch has a cap** on tokens, on time for each trial and on retries, and stops at a usage limit. Coder Eval
  retries a rate limit instead (`ErrorCategory.AGENT_RATE_LIMIT`), so the wrapper that starts a batch has to stop it.
- **Trials start late and stop early:** each begins from a prepared repository at the point being tested, and ends when
  its question is answered.
- **Scripts score first,** a model judges only what a script cannot, and a cheaper model plays the person and the judge.
  The agent under test stays on the model ARC is used with.
- **Reasoning levels stay at each tool's default,** whatever that is, so a result describes ARC as people get it and not
  one person's settings. Each result records the model, the level and the tool's version, and trials that differ in any
  of them are never compared.
- **Measured size:** in rehearsal, a plain agent's conversation took 0.3 to 0.4 million tokens, an ARC conversation 1.1
  to 1.7 million, a resumed session 0.4 million, and a review of a real change 0.6 to 1.3 million, most of it context
  read again.
- **Three repeats show only large differences.** A smaller effect is a lead, never a verdict.

## Runner

**Choice:** Coder Eval (Apache 2.0, beta), pinned to one version with telemetry off. It drives Claude Code and Codex,
plays the simulated person, records each conversation, and works with a normal Claude sign-in. Our own scripts supply
what it lacks:

- **A stop at a usage limit.** The tool retries for minutes; the batch script ends the trial within seconds, and the
  batch stays stopped until a person restarts it. Tested with a refused call for the agent, the person and the judge.
- **A token count from the sessions' own records,** since the tool leaves out most of the simulated person's use, with a
  cap that stops new trials.
- **A cheaper judge:** one call with no tools, given only the text to grade. For each fault it credits it must quote the
  report, and a script drops any quote the report doesn't contain. The tool's own judge took about a quarter of the
  first trials' tokens.
- **Validity checks** that void a trial with a crashed turn, a failed person or a slip, and stop the batch after three
  voids in a row.

If the tool stops fitting, the fallback is a small script in the style of the earlier pilot's.

**Considered:** `claude plugin eval` has no simulated person and no custom scoring code. Superpowers' harness is close
in purpose, but states no license. Inspect AI documents no subscription sign-in. A runner built from scratch would
repeat what these already do.

**Isolation:** a trial sees a throwaway home, with no GitHub access, no other repository and none of the person's own
instructions. Connectors tied to the account, such as mail and calendar, come with the sign-in rather than the home, so
they are switched off by name and every trial's record is checked for them.

**Load:** packages can't be downloaded inside a trial, and the whole batch runs under one memory cap. In rehearsal,
reviewers of real changes installed ARC's dependencies to run its tests, and one started the whole integration suite and
hung until its time limit.

**The practice project is a finished installation:** project brief, rules and checks filled in and setup complete. A
half-set-up ARC would measure an installation nobody runs. Each ARC trial starts as a person would, with session start,
so the rules load.

## Publication

Results name ties, losses, cost and time beside wins, and the person sees them before anything is published.

## Open

1. **One part at a time, or all of ARC against none.** The first says what to change; the second is what a reader
   asks. Leaning: both, with the loaded text tested by version (§ Loaded text) and plain agents pricing the whole.
2. **Whether evals are ARC's "type system for prose"** (`ea511283`). Leaning: that describes the later unit's
   rule-by-rule coverage, not this one's job.
3. **The success signal.** Leaning: at least one part of ARC is changed or cut because of a published result, and a
   release's scenarios can be chosen, priced and run with one command.
4. **Where scenarios live** in the repository, and what stays out of the published package.
5. **An ADR disposition** for each settled decision.

---
