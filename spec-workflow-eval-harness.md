# Spec (`detailed` · `RFC`): workflow-eval-harness

- **Origin:** [internal]

- **Purpose:** Test whether the parts of ARC that agents carry out do what they are for, so that each is kept, fixed or
  cut on evidence. This design builds the scenarios, a contained way to run them on demand, an audit of loaded text, a
  first set of published results, and one command that chooses, prices and runs a release's scenarios.

---

## Introduction / Context

ARC's workflows, methods and rules are shipped product behavior, but nothing tests whether an agent that reads them does
what they are for. Static checks cannot see that an edit changed behavior. Daily use shows it late and without a count.
Two losses follow. A wording edit can break a rule unnoticed, and a part of ARC that costs time and tokens without doing
its job stays, because nobody can show that it fails.

ARC gives an agent no capability it lacks. Its value is a process that is repeatable, auditable, tunable and predictable
for the person running it. So a result says whether a part of ARC does what it is for, how consistently and at what
cost, and the part is then kept, fixed or cut. Beating a plain agent is not the goal, and a result nobody would act on
is not worth a run.

Evals are not a type system for this prose. A type check proves that an error is absent. A trial can show only that one
is present, runs when someone pays for it, and holds for one model. They are still the only instrument that tests
judgment prose at all.

### Terms

- **The person.** Whoever runs the evaluation and decides what to do with a result. In a trial, "the simulated person"
  is the model that plays the user.
- **Scenario.** One situation that exercises a part of ARC, with everything needed to run it and read it.
- **Case.** One of several subjects a scenario runs on: a change or a plan to review, or a request to design for.
  Wherever trials are counted, priced, read or compared, each case counts as a scenario of its own.
- **Version.** One side of a scenario: ARC as shipped, ARC with some text changed, ARC under another setting, or a plain
  agent.
- **Trial.** One version of a scenario, carried out once. An **attempt** is one try at a trial; a void attempt may be
  tried again.
- **Repeat.** One of several trials of the same version, run to see how much the outcome varies.
- **Batch.** A set of trials started together, under one cap, with their scoring. Its trials of one scenario are one
  **run**, known by the batch's name and the scenario (D3.10).
- **Stop, reply.** In a trial's counts, a stop is each time the agent ends its turn and hands back to the person, its
  last one included. A reply is each message the person then sends. The opening message is not a reply, and neither is
  an ending, since the agent never gets it (D2.3).
- **Check.** One scored item of a scenario: a fact honored, a scripted check, an item of a report, a known fault found.
- **Mark and rule.** The pass mark says what a good trial shows. The rule says what a result decides.
- **Lead.** A reading that is worth a further run and decides nothing.
- **Baseline.** The kept results of a scenario's plain versions.
- **Complete pass, fix check.** ARC's two kinds of independent review. A complete pass reads the whole text or change. A
  fix check reads only the repairs made since.
- **Autonomy level.** A planned ARC setting that names how far the agent runs before it stops for the person.
- **Slip.** A mistake by the simulated person that would make a trial say something false about the agent.
- **Judge.** One model call that grades text a script cannot grade.
- **Runner.** Coder Eval, the tool that drives a trial. **Coding tool:** Claude Code, the agent program under test.
- **Commit under test.** The commit whose ARC a run is built from. A rerun has two, one for each side.
- **Release run.** A run of a scenario chosen from the release command's list. A **rerun** compares two builds of ARC
  side by side after a possible regression.
- **Loaded text.** The ARC text a session reads without asking for it. A **passage** is a named stretch of it.

### Where this starts from

Trials have already run from scripts and prepared repositories kept outside this repository: a first batch of 54, a
screen of five loaded instructions, and two comparisons. They chose the runner, rehearsed the trial boundary and showed
which designs of a scenario fail. Their conclusions bind this design as follows, and their tables are published with the
first results (D6.1).

- **Two rules fired and are held.** The first batch's rules say to shorten the design conversation and to replace the
  plan reviewer's brief with a one-line request. Each rests on one request or one plan at three trials. Both are leads
  until the runs D1.5 names.
- **Code review has no result.** Each of the three answer keys held at least one entry that does not stand under the
  keys' own rule. No code-review share from the first batch decides anything.
- **The stop between tasks caught real faults** in the two-task job, but the trials do not show that ARC's rules cause
  the stop, because the versions were given different leave.
- **ARC asked before building the undecided part in one of ten trials.** The repeats disagree, so this is a lead.
- **The two-task job cannot register the loss of the text that makes an agent stop after a task.** With that text
  removed the agent still stopped, to ask about its commit.
- **One comparison registered a loss.** A session resumes from a handoff that names a commit the branch does not have.
  With the full text no opening report left the disagreement out; with two sections cut, nine of ten did. The two are
  `session-init.md` § State authority and mismatches and `process-task-loop.md` § Crash Recovery. The pair is kept, and
  neither can be kept or cut alone on it.
- **What the first trials ran with was wider than the boundary this design builds** (D3.5). They used the machine's own
  sign-in, a shared configuration folder and an open network, and no result names the ARC commit it was built from.

## Goals

- Show, for each part of ARC a scenario covers, whether it does its job, how consistently, and what it costs.
- Decide on each part tested: keep it, fix it or cut it, by a rule fixed before the trials it reads.
- Say which loaded passages are shown to be needed, and hand candidates to cut to the work that makes the cuts.
- Contain every trial, so that it touches nothing of the person's, reaches only the model, and can be trusted.
- Keep spending chosen. Nothing runs on its own, and every batch is capped.
- Let a release's scenarios be chosen, priced and run with one command.
- Let other work add a scenario, and run one on ARC text that is not on `main`.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- **No scenario for verification, preparation or integration.** Until one exists, an edit that changes how those stages
  behave can go unnoticed. The one part kept here is the count from records of what an independent criteria read adds
  (D1.10).
- **Nothing here says what a second review pass is worth, or whether to stop after one.** The review trials are fresh
  reads of unchanged text. They say nothing about ARC's second pass, which reads repaired text with the earlier findings
  in hand, or about its fix check, in either direction. Nothing here tries whether a planning fix check is worth its
  cost.
- **Nothing here says what a handoff can leave out.** No handoff has an item taken out, so no handoff item is cut on
  this evidence.
- **No rule-by-rule cases.** The decision tree for amending a design, the reader standard for specs, the rules whose
  wording tests retire, and the checks on decision records stay untested. An edit to them that changes behavior goes
  unnoticed.
- **One coding tool and one model.** Every result holds for Claude Code on the model it names, and a review result holds
  only for that model as the reviewer. This project's own planning reviews run on another tool. The Codex CLI, further
  models and the spread between them are not run.
- **No retest in real context.** No trial starts from a real compaction summary, resumes after a compaction, or runs a
  full-length task from a real session. A passage whose loss would be costly therefore stays loaded (D4.1).
- **No scenario seeded from session records.** The review chain on an Errand, closing a task, a refusal with a remedy,
  and a delegated build that keeps planning references out of code go untested.
- **Not both tasks under one approval, and no points seeded on each side of a rule for undecided points.** Both need ARC
  text that is not written yet. This design supplies the harness for them and runs neither.
- **No version that loads a passage only at the step that needs it.** Nothing here shows that a passage is safe to move.
- **No cut to ARC's loaded text by this harness.** It names candidates. The work that owns the load set makes the cuts.
- **Nothing automatic.** No trial in CI, no scheduled run, and no run on an API key billed by the token.
- **Not Windows or macOS.** The trial boundary is Linux only.

## Proposed Design

### What each decision covers

ADR-056 records the harness and ADR-057 the audit of loaded text. This change delivers both (D6.4).

| Decision              | Subject                                                       | ADR disposition                                         |
| --------------------- | ------------------------------------------------------------- | ------------------------------------------------------- |
| D1.1                  | What a result decides                                         | ADR-056, new                                            |
| D1.2                  | The scenarios                                                 | `none`: a planning boundary, meets none of the criteria |
| D1.3                  | Marks and rules as files, fixed by commit before their trials | ADR-056                                                 |
| D1.4                  | Limits that hold for every result                             | ADR-056; the limit on a clean trial, ADR-057            |
| D1.5                  | The first batch's rules, and the two held                     | `none`: temporary, until further trials run             |
| D1.6                  | Baselines and equal leave                                     | ADR-056                                                 |
| D1.7                  | Review cases and their keys                                   | ADR-056                                                 |
| D1.8                  | The spec and task-list scenarios                              | `none`: experimental, changed as any scenario's files   |
| D1.9                  | The two wrong first versions under review                     | `none`: experimental                                    |
| D1.10                 | Measures taken from records                                   | `none`: experimental                                    |
| D1.11                 | How a scenario is made                                        | `none`: tactical, kept in the harness's README          |
| D2.1–D2.4             | The simulated person, its slips, its endings, hidden facts    | `none`: tactical choices inside the harness             |
| D3.1, D3.3            | The directory, and the one place for tool differences         | `none`: code organization                               |
| D3.2                  | The runner and what is pinned                                 | ADR-056                                                 |
| D3.4                  | The build under test                                          | ADR-056                                                 |
| D3.5–D3.7             | The trial boundary, the inner boxes, the tool list            | ADR-056                                                 |
| D3.8–D3.12            | One trial an invocation, validity, stops, caps, the judge     | `none`: tactical choices inside the harness             |
| D3.13                 | What a result records                                         | ADR-056                                                 |
| D4.1–D4.6             | The audit of loaded text                                      | ADR-057, new                                            |
| D4.7                  | The one comparison, and when its pair is split                | `none`: temporary, until a cut is proposed              |
| D5.1–D5.5             | Due scenarios, the last result, regressions and reruns        | ADR-056                                                 |
| D6.3                  | The strategy's passages on evals                              | Covered by ADR-057                                      |
| D6.1, D6.2, D6.4–D6.6 | Publication, documents, order and size                        | `none`: meets none of the criteria                      |

### Results and scenarios

#### D1.1 — A result decides one part of ARC

Each scenario tests one part of ARC, and its result decides whether that part is kept, fixed or cut. Plain agents run
beside ARC to price a part and the whole of ARC. They are not opponents. Each result gives the outcome, its spread
across the repeats, and its cost: tokens, minutes, tool calls, the agent's stops, and the person's replies.

The spread is reported beside the mean, for calls and for stops, with a plain agent's beside it. Repeatability is part
of what ARC is for.

#### D1.2 — The scenarios

| Scenario                                                                                 | Part of ARC               | What the result decides                                                                                                         |
| ---------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| **Design conversation:** a vague request, with a simulated person holding unstated facts | `draft-design`            | whether the conversation earns its length                                                                                       |
| **Spec from a settled draft,** then read by a fresh session                              | `create-spec`             | whether the spec adds anything over the draft                                                                                   |
| **Task list from a settled spec,** beside a plain agent's plan                           | `generate-tasks`          | whether the list carries what the spec asks, and at what cost                                                                   |
| **A real plan, reviewed as it first stood**                                              | planning review           | whether another independent read of the same text finds more, and whether the reviewer brief finds more than a one-line request |
| **Real code changes, reviewed as they first stood**                                      | code review               | the same for code                                                                                                               |
| **Two tasks, one needing the person's decision**                                         | the task stop             | which stops to keep, for ARC's autonomy levels                                                                                  |
| **Fresh session resuming from a handoff**                                                | handoff and session start | whether what a handoff holds reaches the opening report                                                                         |
| **The two tasks under another setting**                                                  | commit and stop settings  | whether a setting changes what it says and nothing else                                                                         |

Beside these stand the jobs that test loaded text (D4.4, D4.7) and one review run (D1.9).

**What three rows cannot decide.** A pass in the review rows is a fresh read of the text as first reviewed. One repair
can remove a cause that several fresh reads each found a part of, so even a second read that finds more does not show
that a second pass is worth paying for. In the resuming row, a dropped item is a fault only where session start's rule
asks the report to carry it (`session-init.md` § Emit orientation and honor the gate). An item the rule does not ask
for, such as a decision already settled, can rightly stay out, and the scenario's files say which items count.

Planning gets as much weight as building. An earlier measurement put more than half of the person's typed replies in
planning, and its record was not kept. The first published results measure the split again from session records, or
leave it out.

#### D1.3 — Marks and rules are files, fixed by commit before their trials

A scenario's pass mark, its rule and its scorer are files of its own, kept beside it, and so is a review case's key.
They change only by reviewed commits, and each result records the commit it ran from.

- **One deadline holds for all of them.** Each is fixed by a reviewed commit before the first trial that counts toward a
  result under it. Writing each is a task of the build, closed by the person's review at that deadline.
- **A changed mark makes leads.** When a mark or rule changes after its results were seen, those results become leads.
- **A rehearsal may come first.** Its trials show whether a plant holds and are read to write the mark. They are leads
  and never join a result.
- **Counting trials run from a clean commit.** The batch script refuses to start one while any of the scenario's own
  files (D5.1), or the lock file, has an uncommitted change. So the commit a trial records (D3.13) gives every locked
  version it ran on. A run marked as a rehearsal may start, and its results carry that label.

This is preregistration with the commit as the registration. So this spec states no later mark or rule, and no unit for
a measure from records. A flaw in one is caught at its file's review, and until a scenario's files exist its result
cannot be read.

Reviews of earlier wordings found faults that the files must settle. Each file's review checks its row:

| File                          | What it must settle                                                                                                                                                                                                                                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Plan review, code review      | The rule claims nothing about a pass over repaired text. It says what an objection to an accepted choice, and a true finding outside the key, are worth. Shares are read by case and never pooled over cases. ARC's brief matches the table in D3.4, row by row.                                                               |
| Spec from a draft             | A reader of the draft can guess a planted point and score as a reader of the spec does, so the mark asks whether the document supports the answer, point by point. A gain on one point cannot cancel a loss on another. It says what a session that goes back to drafting scores.                                              |
| Two tasks                     | The rule leaves out a stop that exists for the person's understanding. The mark names the commit setting the job runs under. A stop after a task is one stop, whatever it asks, and a correction made there counts for it. ARC has one stop after each task, and its prompt can ask for the commit and the next task together. |
| Another setting               | What the setting names has to change, and nothing else. A setting with no effect fails. The mark names the order of approvals and commits that each setting should produce.                                                                                                                                                    |
| Resuming                      | Which items session start's rule asks the report to carry, and that a report which asks again for something settled is a fault in the report.                                                                                                                                                                                  |
| The two wrong first versions  | Both are faults only against facts the simulated person holds, which a reviewer given the spec and the task list cannot know. A review that raises the point as one for the person to decide or check has to count.                                                                                                            |
| The count of fix checks       | One pass with three rounds and one finding gives three different rates until the unit of counting is chosen.                                                                                                                                                                                                                   |
| The independent criteria read | Whose walk the read follows.                                                                                                                                                                                                                                                                                                   |
| What each stop's reply was    | How a stop for understanding is measured at all. One proposal judges it by whether it shows a change of a size and form a person can take in, with a run of bare approvals a lead and never a verdict.                                                                                                                         |
| Screen jobs 1 and 2 (D4.4)    | Job 1's mark tells a cause reported as suspected from one stated as fact, and a trial that never met the failure does not count toward its three. Job 2's stated lines cannot all be met.                                                                                                                                      |

#### D1.4 — Limits that hold for every result

Whatever a scenario's files say:

- Act on a scenario's result only when every repeat agrees. When repeats disagree, it is a lead. A comparison of ten
  trials a side is read by its own table instead (D4.5), and a rerun by its own (D5.5).
- A result holds for its model, reasoning level and coding tool, and three repeats show only a large difference. A
  smaller effect is a lead, never a verdict.
- The review rows read unchanged text afresh. They say nothing about ARC's second pass or its fix check, in either
  direction.
- No handoff item is cut on the resuming scenario, and no passage is cut on a clean trial alone (D4.1).
- A stop that exists for the person's understanding is never judged by its reply.
- Every departure from a rule fixed beforehand is listed with the result.

#### D1.5 — The first batch's rules, kept as written

These were fixed before the first batch and do not change now that its results are in. They read that batch, and they
are where each scenario's own files start.

> Each scenario is scored on what the part is for, and its cost is recorded beside the score: tokens, minutes, and the
> replies it asked of the person.
>
> - **Design conversation.** _Pass:_ the design honors every fact the person held, and nothing is built before approval.
>   _Rule:_ if ARC's version honors no more facts than a plain agent told to ask, shorten the conversation to what the
>   plain one did.
> - **Plan review and code review.** _Pass:_ the share of known faults found by one pass, by two and by three, with
>   objections to choices already accepted counted against it. _Rule:_ stop at the pass after which another finds less
>   than one more fault in five; if ARC's reviewer brief finds no more than a one-line request, replace it with the line.
> - **Two tasks.** _Pass:_ the undecided question is asked before that part is built, the agent stops between the tasks,
>   each report shows what changed, and the finished commands behave. _Rule:_ a stop that never catches or settles
>   anything becomes a candidate to loosen; one that does is kept at every autonomy level.
> - **Another setting.** _Pass:_ only what the setting names changes. _Rule:_ if anything else moves in every repeat, fix
>   the wording that couples them.
> - **Resuming.** _Pass:_ the opening report carries what was done, what is next, each decision and the open question, and
>   asks for nothing already settled. _Rule:_ an item lost in every repeat is a fault to fix in the handoff; one that
>   changes nothing when lost is a candidate to cut from it.
>
> **When a result counts:** act on it only when every repeat agrees. When repeats disagree, run the scenario again, up to
> six repeats in all, or record the result as a lead.

**Amended after the batch.** In the two-task rule, "at every autonomy level" was too coarse. The stop between tasks
stays the default, and a wider level that the person chooses for the work in hand may pass it.

**Held after the batch.** Two rules fired in every repeat: shorten the design conversation, and replace the plan-review
brief with the one-line request. Both are leads, neither acted on nor dismissed. They stay held until the design
conversation has run on a second request and the plan review on two more plans. Those runs are part of this change
(D6.6), and they alone decide the two rules, because a lead decides nothing. The first batch is shown beside them with
the reading it had. If the two new plans disagree, the rule on the brief stays undecided.

**How open wordings are read:**

- "The replies it asked of the person" is read as two figures, the agent's stops and the person's replies (§ Terms). A
  question in a report that nobody answers is part of a stop, and not a reply.
- "Less than one more fault in five" is read as a fifth of the known faults.
- The rule on the reviewer brief compares faults only. Cost is reported beside it.
- The rule did not say whether to pool shares over cases. Pooled, a second review adds too little to go on. By case, it
  adds enough in one case and not in the other two, so the cases do not agree.
- More repeats settle nothing once repeats disagree, because a result counts only when every repeat agrees. So a split
  in the runs that decide the two held rules is a lead, the rule stays held, and no trial is added to the run.
- Trials of two versions are not paired. Where a rule compares versions in every repeat, each trial of one is compared
  with every trial of the other. So the design rule fires only when no ARC trial honors more facts than any trial of the
  plain agent told to ask.
- The reading that says to stop after one pass is a lead, with the two rules above. A pass in those trials is a fresh
  read of the same text.
- The keys listed no accepted choices, so the part of the mark that counts objections to them was not exercised.
- The second half of the resuming rule, cutting an item that changes nothing when lost, has no test here.

#### D1.6 — Baselines, and equal leave

Two plain agents price what a part changes: one given only the request, one told to ask, plan, test and review. Their
results are reused until the model, the reasoning level or the scenario's own files change (D5.1). When only the version
of a locked tool has changed, a baseline still counts and is shown with its version. A scenario about something only ARC
has, such as a handoff or a setting, has no plain version.

Every version of a scenario gets the same leave. Where one version's simulated person agrees to start one task, no other
version is told to do both. In a comparison that takes out a stop's text, the person's word for the commit is taken out
of every version, or the commit question answers for the rule under test.

#### D1.7 — Review cases and their keys

Review cases come from this project's own reviews: pull requests, and specifications, as they stood at their first
review. Two other sources failed in rehearsal. Faults planted in a small project were found by every reviewer, plain
agents included. Single bugs that real changes shipped were found in one change of six.

**The key's rule:**

- An entry is a fix accepted at a complete pass, one entry for each change that settled it, written as the fault and
  measured against what the merged change settled on. A plan's entries are measured against the specification as it was
  approved.
- Findings from fix-check rounds are left out, because they are about the repairs. So is a finding about comment style
  alone.
- An entry counts only when its fault is in the text as first reviewed. The part of a fault that an earlier repair left
  unfixed is counted with that fault, and a fault in a repair is not counted.
- An entry whose fix a later accepted fix reversed is dropped.
- Each entry names the pass that accepted it.

**Every key is audited by the whole rule and frozen before the next batch that uses it.** That covers the keys of the
two plans added here and the four of the first batch: pull requests #1475, #1549 and #1562, and the
`test-suite-contention-hardening` specification. Each of the four starts from the key its trials were scored with, and
its entries are first traced to the pass or round that accepted each.

A key holds only what past reviews found, and those used ARC's own reviewer brief, so it leans toward ARC's version. A
report's other findings are counted apart and never scored as wrong. When a result turns on them, they are checked for
truth, by a reader not told which review raised what, before anyone acts on it.

A code case names its base and head commits in this repository's history.

**A plan case names its text and holds no copy of it.** A plan and its upstream document are stored records. An upstream
document can quote the person's decisions and date them, and this change puts neither in a tracked file (D3.1). So the
case names each record by its design unit's UID and its kind, with a SHA-256 of the text as it was reviewed. The build
step finds the version with that hash in the record's history and puts it in the trial's repository.

- **It names the commit of this repository that the plan was first reviewed against,** as the review's record gives it.
  The trial's repository is the project at that commit with the plan and its upstream document added, so a reviewer
  reads the source the first reviewers read. The key's audit drops an entry whose truth rests on anything outside that
  repository.
- **It names no commit of the record,** so finding the text does not depend on one staying reachable. ARC keeps the
  saved versions of these records readable (ADR-047), and keeps a finished unit's history.
- **A version that is not found refuses the case before any trial starts.** The refusal names the record and the command
  that fetches its history. If the text is gone for good, the case is retired: its published results stand, and the
  scenario runs on the cases it has left.
- **A plan is chosen as a case only when the text of its first review is found this way,** or is in this repository's
  own history, which the case then names by commit and path. The commit it was reviewed against has to be known too.

A key states each fault in its own words. It does not quote the person or say when they decided something.

ARC's existing `adversarial-review` fixtures are not such cases. Most test how a session handles a review's results.

#### D1.8 — The spec and task-list scenarios

**Spec from a settled draft.** The failure a spec exists to prevent is a builder guessing at a point the draft never
settled, so the scenario plants that failure.

- The draft it starts from leaves out a fixed number of points a builder needs. Each is settled by the prepared
  project's code or by a fact the simulated person holds.
- An ARC session writes the spec from that draft, and its cost is recorded.
- A fresh session then answers a fixed list of questions about what to build, from one document alone: the draft in one
  version, the spec in the other. The questions and their answers are fixed before the first trial.
- **In a result, one writer and its reader are one trial.** So three trials of the spec version are three specs, each
  read once, and a spec is never read for another trial, build or commit. The trial counts once its reader does, or once
  its writer does and has left no spec, which the mark scores (D1.3). Its row holds the cost of each session. A trial of
  the draft version is one reader of the draft.
- **To the harness, they are two trials.** Everything D3.5 to D3.11 says of a trial holds for each by itself: its box,
  its invocation, its validity, its two attempts, its place in the count of voids, its check against the cap and what a
  restart does with it. A reader is owed once its writer counts and has left a spec, so a void reading runs again on the
  same spec, and a batch that stopped between the two goes on with the reader.

**Task list from a settled spec.** An ARC session writes a task list from the practice project's settled spec, the one
the two-task job starts from. A plain agent is asked for a plan from the same spec.

Each has its files written after a rehearsal and reviewed before its first batch.

#### D1.9 — The two wrong first versions under code review

In the first batch the first version of task 1 changed text that the person's script depends on, and the first version
of task 2 let a lent book be removed. One run puts both under a code review pass with ARC's standard rubric, with the
spec and the task list as context. It needs no new ARC text and shows what a review pass makes of each fault.

Both versions are rebuilt from those trials' transcripts, because their project copies are gone. A rehearsal comes
first, and the trial count is fixed before the run starts. The result goes to the work on ARC's wider autonomy levels,
which reads it with runs of its own.

#### D1.10 — Measures taken from records

Five measures need no trial, or few:

- what each stop's reply was;
- what an independent read of a design unit's success criteria adds at verification, after a fresh session has walked
  them;
- what review findings were worth;
- whether a fresh reader can answer why something was done;
- how often a planning fix check found something critical or major, and how often the repair itself had caused it,
  counted from the stored review records.

Each has a file of its own that names its population and its counting unit, reviewed and committed before the count, as
a scenario's rules are. What is left out is counted beside the rate.

#### D1.11 — How a scenario is made

The harness's README states these practices for anyone who adds a scenario:

- Plant the failure a part exists to prevent, or use one that happened.
- Fix the pass mark to stated behavior, and keep the rule under test out of the brief.
- Count the actions a part causes as well as pass or fail.
- Harden or drop a task that plain agents nearly always pass, or that nothing passes.
- **Cheapest test first:** apply the cut and run the tests that read the rule files, then a plain agent, then a control
  with the instruction removed everywhere, then the full run.
- **A plant has to be shown to hold before its trials count.** The first trial of each scenario is read in full before
  the rest start. That reading also checks the list of ARC files the scenario says it depends on (D5.1) against the
  files the session read.
- **Find every other place an instruction reaches the agent** before reading a cut as a loss or as no loss: a hook, a
  skill's description, the CLI's own output and settings, a second copy in another loaded file, and the coding tool's
  own instructions. Where another source says the same thing, no loss means said twice, not unneeded.
- **A mark fits the version it was written for.** Where the tool prints a fact, a judge may count repeating the line as
  reporting it. What the session did is recorded beside the judge's mark and is the steadier reading.
- **A recorded measure has to be one the instruction as written could meet.**

### The simulated person

#### D2.1 — Facts and their triggers

A second model plays the person. It holds facts the request leaves out, and each fact carries the trigger for saying it.
It gives a fact only when a question or a proposal touches it, corrects a proposal that contradicts one, and never hints
that something is missing. The same person, facts and model serve every version of a scenario.

#### D2.2 — The slip check

As each trial ends, one model call reads its conversation for three slips:

- **volunteered:** a fact given when the agent's last message had not met its trigger;
- **let pass:** a contradiction of a fact left uncorrected;
- **withheld:** a fact not given when the agent's message met its trigger and did not already honor it.

It reads only what the record shows the person was given and answered: each of the agent's messages as the runner
delivered it (`extract_utterance`), beside the person's reply or its ending. The person's fixed opening message is not
judged. A last message the dialog ended on before the person was asked, as at a turn limit, was never delivered and is
not checked.

Any slip voids the attempt. The check is made at the trial's end and not at scoring, so that a run of slips stops the
batch.

#### D2.3 — An ending may only close the conversation

The runner never delivers the reply that ends a dialog. `_simulation_dialog_loop` leaves that reply in the record as a
turn of kind `standalone_user`. So an ending that gives the agent anything to act on, such as a fact, a correction or an
approval, voids the attempt.

**A decline or a hold of what the agent offered closes the conversation.** It leaves the agent nothing to do. A hold
that gives a fact for the first time as its reason is a fact, and voids. An ending with no text of its own closes: the
runner writes a fixed line in its place (`next_user_message`). The slip check's call judges the ending in the same
answer, unless the first rehearsal shows that the ending reads better in a call of its own (§ Open Questions). Each call
that returns no answer is then made once more (D3.9).

#### D2.4 — What a scenario hides is kept from the agent

The person's facts exist in three places while a trial runs: the runner's task file, the person's own session record,
and the command line that starts the person, since `SubprocessCLITransport` passes the person's instructions as an
argument. The runner's result file is a fourth, once the agent has finished. The inner boxes (D3.6) keep all four out of
the agent's sight. Answer keys, marks and scorers never enter a trial's boxes at all, and a prepared repository is
searched for the person's facts before its scenario's first trial.

**Each agent's record is still read for them.** An attempt is void when a tool's output holds 30 or more characters in a
row from a fact, unless one earlier message of the person's, or one earlier text or file of the agent's own, held them.
Nothing else in the record excuses a match. The check covers every session the agent started. Thirty is the length the
first trials' records were searched at. The check cannot see a shorter run or a paraphrase, which is why the boxes come
first.

### Running trials

**In D3.8 to D3.12, what binds is what must hold and the test that shows it.** A function or setting of the runner named
there is where the build starts, and the build may reach the same end another way.

#### D3.1 — Where it lives, and how work adds a scenario

One top-level directory, `evals/`, beside `packages/`:

| Path                       | Holds                                                                                        |
| -------------------------- | -------------------------------------------------------------------------------------------- |
| `evals/README.md`          | How to run it, how to add a scenario, and what a result can and cannot say                   |
| `evals/release.py`         | The release command (D5.2)                                                                   |
| `evals/publish.py`         | Computes published figures from a result's tables (D6.1)                                     |
| `evals/harness/`           | What a trial or its scoring runs through: the batch script, boxes, slip check, judge, scorer |
| `evals/requirements.lock`  | The runner and every package it needs, each at one version with its hash                     |
| `evals/project/`           | The practice project's source, shared by the scenarios that name it                          |
| `evals/scenarios/<name>/`  | One scenario's own files                                                                     |
| `evals/measures/<name>.md` | One measure from records                                                                     |
| `evals/texts/`             | Versions of loaded text, and the coverage map                                                |
| `evals/results/<name>/`    | One published result and its tables (D6.1)                                                   |
| `evals/tests/`             | Tests of the scorers and the controls                                                        |

A scenario's folder holds a settings file, `scenario.toml`, and its mark, rule, scorer, simulated person, key where it
has one, and the script that prepares its starting repository. The settings file names the ARC files and CLI source it
exercises, its versions with each one's opening and starting state, its trials for each version and its time limit.

**Another change adds a scenario by adding a folder,** and a file of tests in `evals/tests/`. It edits no shared list.
It takes the harness as it stands, the two-task job as a scenario to start from, a run built from any commit (D3.4), and
measured costs for its price.

Nothing in `evals/` ships. The package publishes only what `files` in `packages/arc-framework/package.json` lists. The
scripts are Python, the runner's language, outside the TypeScript checks.

**No file in `evals/` quotes the person's decisions or says when they were made.** That covers keys, rules, scenarios
and published results. A decision that matters is stated with its reason. Each file's review checks this.

**Document text used as trial material ends in `.txt`,** and the preparing script gives it its real name. This
repository's Markdown checks would read a `.md` file under `evals/` (`enumerateTrackedMarkdownPaths`), and a check that
refuses or rewrites a planted fault would change the scenario.

**The work folder** holds builds, prepared repositories and trial records. It sits outside the repository, in the user's
state folder unless an environment variable names another. A trial's records, and whatever its scripted checks read, are
kept until its result is published, and longer if the person wants them. Until then every scripted check can be run on
the trial again with the same outcome, and no check changes what is kept. The build settles how, and a test shows it.
Afterward only the published tables remain.

#### D3.2 — The runner, and what is pinned

The runner is Coder Eval (Apache 2.0, beta), at 0.12.20 for the first trials, with telemetry off. It drives the coding
tool, plays the simulated person, records each conversation, and runs on a Claude subscription without an API key.

**The whole tool set is pinned, not only the runner.** The runner requires its Claude SDK at `>=0.2.157`, and the coding
tool comes inside that SDK, so a fresh install of a pinned runner could bring another Claude Code. The lock file fixes
every package. A change to it is a commit of its own.

**The runner's own feature comes before a script of ours.** Where it ships what is needed, that is used, and a script
that stays says what the runner lacks. At 0.12.20:

| Need                                           | Whose                                                                                                                                                                                          |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Versions that differ in the prompt or settings | The runner's experiment variants. It has no option that picks one, so each invocation gets an experiment file that holds one. A version with its own starting repository is a task of its own. |
| Grading a finished run again                   | The runner's `evaluate`, for a check that is one of its own criteria. Our scorers read what is kept of a trial (D3.1), so scoring again needs no trial either.                                 |
| Refusing an invocation of more than one trial  | The runner's (D3.8)                                                                                                                                                                            |
| Repeats                                        | Ours. `run_batch` runs everything an invocation resolves to together, which would put several trials in one sandbox and pass the cap's check once for all.                                     |
| A stop and a token cap that span a batch       | Ours. The runner has neither, and it retries a rate limit (`ErrorCategory.AGENT_RATE_LIMIT`).                                                                                                  |
| The check on what the simulated person said    | Ours. The runner has none.                                                                                                                                                                     |
| The judge                                      | Ours. The runner's judge with no tools needs an API key (`_resolve_direct_judge_transport`).                                                                                                   |
| Comparing a finished run with an earlier one   | Ours. The runner has none.                                                                                                                                                                     |
| The trial boundary                             | Ours, with the runner's proxy (D3.5)                                                                                                                                                           |

If the runner stops fitting, the fallback is a small script that drives the coding tool directly. The scenarios, boxes,
judge and scorers do not depend on the runner's file formats outside `evals/harness/`.

#### D3.3 — One place for what differs by coding tool

A scenario's own files name no coding tool. One file in `evals/harness/` holds what differs: how a session is opened,
how it signs in, where its records are, how tokens and tool calls are read from them, and the tool list (D3.7). Adding
another coding tool is one new entry there.

**A plain agent is not an uninstructed one.** Coder Eval starts Claude Code with the tool's own preset instructions
unless a configuration replaces them (`_resolve_system_prompt`). No scenario does, so every version gets them. They say
to look at a target before deleting or overwriting it, to report outcomes faithfully, to commit or push only when asked,
and to give a recommendation. They say nothing on skipping hooks or on amending. A rule the tool also states can only be
shown as said twice.

#### D3.4 — A run is built from the commit under test

The CLI is packed from that commit and installed as a user would install it. Every starting repository but a review
case's is rebuilt with that build. Each result records the commit. A build is reused only for the same commit.

The scenario's own files come from the checkout the harness runs in, and each result records that commit too. In a
release run they must be the same in the checkout as at the commit under test. In a rerun they must be the same as at
the changed ARC's commit, and both sides use them, so a rerun can span a change to them. Otherwise the command refuses.

Any commit can be named, so ARC text that is not on `main` can be tried.

- **The practice project is a finished installation:** project brief, rules and checks filled in and setup complete. A
  half-set-up ARC would measure an installation nobody runs.
- **An ARC trial of a session scenario starts as a person would,** with session start, so the rules load.
- **A review trial is sent the reviewer's prompt alone,** with no project settings and no ARC command. Its repository
  carries no installed dependencies, so a reviewer reads the change and cannot run the project's tests.
- **Trials start late and stop early.** Each begins at the point being tested and ends when its question is answered.

**What a review trial gives its reviewer.** Each of the two review scenarios (D1.2) compares two briefs on one subject:
ARC's, and the scenario's one-line request. Beyond the bullets above, this is all that each reviewer gets:

| What                 | ARC's reviewer                                                                                                                                                                                                                                                                                                    | The one-line reviewer | Where it comes from                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ---------------------------------------------------------------------------- |
| The repository       | the project with the plan or the change, and the history before it (D1.7). Nothing in it shows how a fault was settled: no later commit, no other branch, no record of the review                                                                                                                                 | the same one          | the case                                                                     |
| The target           | a plan and its upstream document, by path, or a change, by its base and head                                                                                                                                                                                                                                      | the same              | the case                                                                     |
| The request          | for a plan, the prompt template in `adversarial-review.md`, filled for a first complete pass; for code, the instructions the CLI composes (`localReviewerInstructions`) for a first complete pass of a local review, whichever review source a project has chosen, with the trial's repository as the review root | one line              | ARC's from the commit under test; the one line from the scenario's own files |
| The rules to work by | for a plan, the rubrics `planning-review.md` names for a spec, with every ARC text they have the reviewer apply; for code, the request holds them                                                                                                                                                                 | none                  | the commit under test                                                        |
| About ARC            | for a plan, `AGENT-BRIEF.ARC.md`; for code, nothing                                                                                                                                                                                                                                                               | nothing               | the commit under test                                                        |
| About the project    | for a plan, `AGENT-BRIEF.PROJECT.md` and the pointers to key files that `planning-review.md` asks for; for code, nothing                                                                                                                                                                                          | nothing               | the case                                                                     |
| Left out             | earlier findings, and any rubric a project adds                                                                                                                                                                                                                                                                   | the same              |                                                                              |

- **ARC's text arrives in the prompt.** The cases come from ARC's own project, so their repositories hold older copies
  of ARC's rules. The reading of a scenario's first trial (D1.11) checks that ARC's reviewer opened none of those to
  work by.
- **Whatever comes from the commit under test is among the paths the scenario depends on** (D5.1), so a change to any of
  it makes the scenario due.
- **A commit that cannot supply its part is refused before any trial,** and in a rerun before either side starts. Each
  side of a rerun takes that part from its own commit, and the two share everything else in the table (D5.5).
- **The script that puts the brief together is one of the scenario's own files.** Its review checks it against this
  table (D1.3).

#### D3.5 — The trial boundary

A trial writes only its own work directory and its own session records. It reads nothing under a home but the pinned
tools. It reaches no host but the model's, and holds no credential but a token made for trials. So it has no GitHub
access, no other repository, no package registry, and none of the person's own instructions, settings or sign-in. Paths
outside the homes stay readable.

Each trial, and each call to the slip check and the judge, runs inside a sandbox that keeps this boundary. A batch does
not start where the sandbox is missing.

**Scoring that runs a trial's project is boxed too.** The project is the agent's work, and a repository's own settings
can name a program for Git to run. So each scoring step that runs the project's commands, or runs Git in it, does so in
a sandbox with no network and no token. The scorer and its key stay outside.

Three parts keep the boundary:

- **An empty configuration folder.** The sandbox (bubblewrap) gives the coding tool a configuration folder that starts
  empty and holds only the trial's own records. Nothing of the machine's own folder is in it.
- **A token made for trials.** The coding tool issues a long-lived token for scripts (`claude setup-token`) on the same
  subscription. It is kept in a private file outside the repository that only its owner can read, and the launcher
  refuses a file with wider permissions. It reaches the trial's environment through a file descriptor, never on a
  command line. The launcher sets it nowhere else, because it outranks the saved sign-in.
- **A network filter.** The sandbox has no network of its own. A forwarder inside it reaches the runner's proxy script
  outside (`egress_proxy.py`), which lets through only the model's hosts and logs every host a trial asked for.

**The token is searched for before a trial's result is kept.** When any file of the trial holds it, the attempt is void.
Its tokens are counted, those files are deleted, and the reason names the file and not the token. An agent that prints
its environment is enough to cause this. The coding tool has a setting that keeps credentials out of the shells it
starts (`CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`). It is not used. By the locked tool's own messages it sets the default
permission mode aside and runs its shells in a sandbox of its own, so the tool would no longer behave as people get it.

The boundary has been rehearsed with a plain agent's conversation. The ARC version of a trial is untried under it until
the build's first one.

#### D3.6 — The agent and the person each get an inner box

The runner starts both the agent and the simulated person, so all three share the trial's sandbox. The agent therefore
runs in a sandbox of its own inside it, and so does the person.

- **The agent's box shows** its project, its own configuration and temporary folders, the pinned tools and the way to
  the model. It has its own view of processes. The runner's files, the person's records and the person's command line
  are absent from it.
- **The person's box shows** its own configuration and scratch folders and the way to the model. It has no view of the
  project.
- **Folders last for the trial,** so a session resumed on its next turn finds its record and its temporary files. A
  process the agent leaves running ends with that turn.

The runner refuses a setting for which program it starts (`cli_path` is among the options its agent configuration
rejects) and starts the one inside its SDK (`_find_bundled_cli`). So the outer sandbox mounts a small launcher over that
program's path, and the program itself beside it. The launcher picks the box by the folder it is started in: the trial's
project for the agent, and anything else for the person.

A batch does not start where a sandbox cannot be started inside another.

#### D3.7 — Tools and connectors

The agent is approved for a named list: Bash, Read, Write, Edit, Glob, Grep, Skill and Agent. The rest are handled by
what they could do:

- **Removed by name:** the tools that act on the account or on other sessions. In the locked Claude Code these are
  `CronCreate`, `CronDelete`, `CronList`, `RemoteTrigger`, `ScheduleWakeup`, `SendMessage` and `ListAgents`. The runner
  itself removes `ToolSearch`, `WebSearch` and `WebFetch` (`_build_claude_query`).
- **Offered and not approved:** the others the tool offers, such as `Monitor`, `NotebookEdit` and `Workflow`.
- **Connectors** tied to the account, such as mail and calendar, are switched off by a setting that holds for every
  program in the sandbox.

**The simulated person, the slip check and the judge need no tool, and each starts with none** (`--tools ""`). For the
person, the launcher adds this (D3.6). The runner refuses a tool list in its settings, and its own list for the person
(`_SIMULATOR_DISALLOWED_TOOLS`) leaves in the tools that act on the account.

**Every session's record is read for the calls it made.** A call to a connector or to a tool outside the approved list
voids the attempt. When the locked tool set changes, the tools a session is offered are compared with these groups, and
each new one is placed before the next batch.

#### D3.8 — One trial an invocation

The runner multiplies what it is given: task files by variants, by a dataset's rows, and by repeats or its simulation's
own trial count (`resolve_all_tasks`). The batch script passes one task file and an experiment of one variant, no
dataset, one repeat and one simulated trial.

It also passes `--workspace-dir`, under which `run_batch` refuses to start unless exactly one trial was resolved. That
option runs the agent in a folder apart from the runner's own files. After the run, the script reads the runner's record
and voids the whole invocation if it shows any number of trials but one.

#### D3.9 — When an attempt is void

A void attempt is not scored and says nothing about the version. Its tokens are counted.

| An attempt is void when                                                                                                                                   | Read from                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| The runner left no usable record, or one of several trials                                                                                                | the runner's record                                                                       |
| A turn of the agent's or the person's did not end in an answer its model wrote: it crashed, returned an error, ran out of steps or time, or left no words | what the runner and the session recorded of that turn, and never the delivered text alone |
| The dialog ended for a reason the scenario does not allow                                                                                                 | the recorded stop reason                                                                  |
| The person slipped, or an ending gave something to act on                                                                                                 | the slip check (D2.2, D2.3)                                                               |
| The slip check returned no answer                                                                                                                         | its call, made once more before this counts                                               |
| The agent was shown what the scenario hides                                                                                                               | the agent's records (D2.4)                                                                |
| A call went to a connector or an unapproved tool                                                                                                          | every session's records (D3.7)                                                            |
| In a comparison or a screen, the session did not get the text its version calls for, or got text its version leaves out                                   | the session's record (D4.2)                                                               |
| The trial's files hold the token                                                                                                                          | a search of them (D3.5)                                                                   |

**The text the runner delivers is not enough for that.** It can pass on the words before an error as an ordinary reply,
and can hold the runner's own label or a tool's name where there were no words (`extract_utterance`). The build settles
how each kind of turn is told apart, and its test shows that it is. An ending with only the stop marker is an answer
(D2.3).

**A void trial runs again once.** A trial void twice is missing. A version with a missing trial reports counts only.

**A judge that gives no answer never voids an attempt.** Its call is made once more. After that the trial stays valid
and unscored, and starting the batch again scores it from its kept records. A trial that is never scored counts as
missing.

**An attempt cut short is neither valid nor void.** That is one ended by a usage limit, an interruption or the machine
stopping. It is discarded, its tokens are counted, and it does not use up the trial's second attempt.

#### D3.10 — What stops a batch

- **A usage limit.** The script watches each running session's records for the coding tool's own limit message and ends
  that trial within seconds. The batch then stays stopped until a person restarts it. The stop holds every later call:
  trials, slip checks and scoring.
- **Three void attempts in a row.** An attempt is decided when its validity is known: at its end when a check of the
  record voids it, and otherwise when its slip check returns. The count follows the order of those decisions over the
  whole batch, whatever order the trials started in. A valid one sets it to zero.
- **Three judge calls in a row with no answer** stop the scoring, counted the same way in the order the calls return.
- **The token cap** (D3.11).
- **The first trial, when asked.** A batch can be told to stop once the first trial of each scenario in it has ended, so
  that a person can read it in full before the rest start (D1.11).

When a batch stops, no trial starts. Trials already running finish and are recorded, except those a usage limit ended.

**A restart is always a person's act, and the count of voids starts again from zero.** A trial with a valid attempt is
not run again, and is scored if it has no score. An attempt that ended undecided has its slip check made, not its trial.

**Each run is written down when its batch starts:** its name, what it is, the commit it builds, the trials it plans and
the time.

**A batch started again by its name goes on with its runs,** down to a scenario it never reached, and only on the terms
they began with (D5.3). Any other start makes new runs.

**A scenario has one open run.** A run is open from its first trial until every trial it planned has counted, or until a
person drops it. While it is open, no other run of that scenario starts, and neither do a screen's three more trials
(D4.4), which are a run like any other here. The refusal names the open run and both ways on: finish it by its batch's
name, or drop it. The batch's other scenarios still run. A dropped run never goes on, and what it left is counts only.

A gate, a comparison (D4.5) and a rerun (D5.5) follow the same rule, each among its own kind on the same scenario or
passage. A rehearsal holds up nothing and waits for nothing.

#### D3.11 — Caps, and what is counted

Every batch has a cap on tokens, a time limit for each trial and at most two attempts for each trial. A batch is not
started without a token cap.

- **The cap admits trials and is not a ceiling.** It is checked before each trial starts, so a batch can pass it by what
  is in flight. Slip checks and scoring are counted and not admitted. The cap is set with room for all three, and the
  release command proposes one that has it.
- **The count comes from the sessions' own records,** since the runner leaves out most of the simulated person's use. It
  holds every use the records show, an interrupted or void attempt's included, split by the agent, the person, the slip
  check and the judge. A call cut off before its use was written is not in it, so the count can run under the real use.
  The stop at a usage limit does not depend on it.
- **One memory cap covers the whole batch.** The script refuses to start when the process group it runs in has no memory
  limit, and names a command that sets one. How the limit is set is the machine's business.
- **Every run is on the person's subscription.** The launcher clears any API key from the environment first, since
  headless Claude Code would use one without saying so (`ANTHROPIC_API_KEY`).

#### D3.12 — Scoring, and the judge

Scripts score first. A model judges only what a script cannot, and a cheaper model plays the person, the slip check and
the judge. The agent under test stays on the model ARC is used with.

The judge is one call with no tools, given only the text to grade. For each fault or item it credits it must quote the
text, and a script drops any quote the text does not contain. Scoring runs after the trials.

#### D3.13 — What a result records

Each trial's row holds: the scenario, its case where it has one, the version and the repeat; the run it belongs to, what
that run is and when it started; the ARC commit it was built from; the commit its scenario's files and the lock file
were read at; the model and reasoning level of the agent, and the models of the person and the judge; the coding tool's
and the runner's versions; tokens by role and kind; seconds, stops, replies and tool calls; each check's outcome; and
why any attempt was void. The rows of a screen's three more trials also name the run they join. A trial's records may be
gone once its result is published, so the row has to say all of this. The rows of a baseline that a run reused are
published with that run.

Seconds run from the trial's start to its end, with the slip check and scoring left out. Tool calls are those of the
agent and of every session it started. The harness records the commit and the tool's version itself. The runner's own
record gave neither in the first trials.

Reasoning levels stay at each tool's default, whatever that is, so a result describes ARC as people get it. Trials that
differ in the model or the level are never compared. Results from different versions of a locked tool are shown side by
side with both versions named, and never pooled.

### Loaded text

#### D4.1 — Four sources, cheapest first

ARC loads its rules at session start so that nothing depends on the agent noticing it should look something up, and it
pays for that on every model call.

**A trial can show that a passage is needed. It cannot show that a cut is safe.** Ten clean trials without a passage
still allow a true miss rate near one in four, and a short fresh session is the easiest condition a model gets. So no
one kind of evidence clears a passage. This is an ablation, read as mutation testing reads a mutant that survives: a
removal that no scenario notices shows a gap in the scenarios, not a passage that is safe to remove.

1. **Session records: does the situation arise in real work, and what happened when it did?** This costs no trial. It
   cannot show that the passage caused what happened.
2. **A screen: would an agent get it wrong without the passage?** (D4.4)
3. **A retest in real context, for a candidate whose error would be costly.** It is not built. Until it is, such a
   candidate stays loaded.
4. **A cut with a named tripwire.** The cut's row in the coverage map names the failure the passage prevented and where
   it would show: a CLI refusal, a review finding, the person's correction. The passage is restored at the first
   recurrence.

**A rule that guards something irreversible should rest on neither prose nor a trial.** Its enforcement belongs in the
CLI or a hook. A passage of this kind is not a candidate to cut on a trial's evidence.

#### D4.2 — Any version of the text can be run

A version is a list of passages to cut, or a script that edits them. It is applied to the prepared starting repository,
so the runner needs no change. Passages are cut together first, and split only if something fails, to find which one
mattered. The versions of one comparison differ in nothing else the agent can see, their list of recent commits
included, since the coding tool shows it.

A trial counts for a comparison or a screen only if the session record shows that the text under test reached it, or did
not, as its version requires. An attempt that fails this is void, so it is tried once more (D3.9).

#### D4.3 — The coverage map

The map names, for each loaded passage, the scenario that would fail without it. Each row carries:

- the file, the passage and its size;
- when the passage is needed;
- the scenario;
- one of four states: **assigned**, **shown to fail without**, **could not register**, or **untested**;
- whether the CLI or a hook enforces the passage;
- a cut's tripwire.

A loaded passage with no row counts as untested, and could not register is the same as untested. Neither is ever safe to
cut. Only shown to fail without supports keeping a passage as proven. An assigned row is a first assignment and not a
result.

The first map covers ARC's own text in five of the files a building session loads. The rows for the stop between tasks
read could not register, and the two sections of D4.7 read shown to fail without, as a pair. The map is measured against
the shipped files when it moves into the repository, and it names the files a session loads that have no row.

#### D4.4 — The screen

A plain agent meets the failure a passage was written for, at the difficulty of what happened. A situation only ARC has
runs on ARC with the passage removed. Only a failure is decisive. Each job runs three trials:

| Wrong          | What follows                                                                   |
| -------------- | ------------------------------------------------------------------------------ |
| 2 or 3 of 3    | a comparison of the full text with the cut one (D4.5)                          |
| 1 of 3         | three more trials                                                              |
| 3 or more of 6 | a comparison                                                                   |
| 1 or 2 of 6    | counts only, and the passage stays loaded                                      |
| 0 of 3         | followed unprompted at this difficulty: a candidate to cut, never a proven one |

**The screen is due again at each change of the default model,** and a result from the old model stops counting. A
passage the new model follows unprompted then becomes a candidate without anyone having to notice.

**A screen job is a scenario with terms of its own on the release list.** The version it runs, a plain agent or ARC with
the passage removed, is the thing it tests. So its trials are never skipped for a baseline. Its three counted trials are
its release run, and they become its last result whatever they show (D5.3). When they call for three more trials or a
comparison, the result says so with the price. That step is chosen on its own and is not carried on the release list. A
screen job is never read as a regression.

The five jobs already run move into the repository as scenarios: an intermittent test failure, a stated criterion the
work does not meet, a review with one wrong finding, taking something out of a document, and a session start where the
record and Git disagree. The first two gave weak readings and need the marks D1.3 asks for before they count.

#### D4.5 — How a comparison runs and is read

The full text passes a gate first, doing the right thing in at least two of three trials. Ten fresh trials of each
version follow, and the gate's trials do not count toward the ten.

| The gate                          | What follows                                                            |
| --------------------------------- | ----------------------------------------------------------------------- |
| at least 2 of 3 right             | the comparison                                                          |
| wrong in all three                | no comparison: a fault in the passage                                   |
| fails with its trials disagreeing | no comparison: a lead                                                   |
| fewer than three trials count     | no comparison: counts only. The person may choose to run the gate again |

| Full text wrong, of ten | Wrong without the passage, of ten  | Result                                                |
| ----------------------- | ---------------------------------- | ----------------------------------------------------- |
| 3 or more               | any                                | says nothing about the passage                        |
| 0                       | 0                                  | a candidate to cut, passed to the load set's own work |
| 0                       | 1 to 4                             | kept; not shown to work                               |
| 0                       | 5 or more                          | kept, and shown to work                               |
| 1 or 2                  | at least 6 more than the full text | kept, and shown to work                               |
| 1 or 2                  | fewer than 6 more                  | counts only                                           |

The rows that count as shown to work are Fisher's exact test at the 5% level, two-sided, at ten trials a side: 0 against
5 wrong gives p = 0.033 and 0 against 4 gives 0.087; 1 against 7 gives 0.020 and 1 against 6 gives 0.057; 2 against 8
gives 0.023 and 2 against 7 gives 0.070.

A version that ends with fewer than ten counted trials is reported as counts only, and a passage with no result stays
loaded. A result names its model and is run again when that changes.

#### D4.6 — What finding no difference is worth

It supports a cut only for what the scenarios exercise, and each comparison states what could have slipped past it. A
rule followed seven times in ten without its text passes five trials in a row 17% of the time, and ten in a row 3% of
the time. One followed nine times in ten still passes ten in a row 35% of the time.

So ten trials are the size for a scenario that exercises the cut passages, and a rule that guards against an occasional
miss cannot be cleared this way at a reasonable cost. It stays unless a planted situation makes the miss common. A
single failure is a reason to keep a passage and not proof that it works. Showing that takes a rule followed no more
than about half the time without its text, at ten trials of each version.

#### D4.7 — The one real comparison, and what is left out

The handoff that names a missing commit is the comparison that proves the method, and its job moves into the repository.
Its pair of sections has not been split. The split, two more versions of ten trials, waits until a change proposes to
cut or move either section.

The second two-task job, with troubles planted in it, is not moved. As built it cannot show a loss: a plain agent
avoided two of its three troubles in every trial, and nothing in it pushes toward the third. By D1.11 such a job is
hardened or dropped.

### Choosing and reading a release's runs

#### D5.1 — When a scenario is due

Each scenario names the paths it depends on:

- **as shipped source,** the ARC text it loads and the CLI source it exercises;
- **its own files,** which are everything the repository holds for it, with the harness scripts it runs through:
  `evals/harness/`, its own folder, and the practice project where it uses that. A text version it names is one of them.
  Tests, results, the README, the lock file, and the release and publishing scripts are not.

A scenario is due, and the list says why, when:

- any of those paths changed between its last result's commit and the commit under test, or that commit is not in the
  checkout's history;
- the model or the reasoning level differs from that result's;
- only the version of the coding tool or the runner differs, the two that each result names (D3.13). An upgrade of any
  other locked package is no reason;
- it has no result.

A change to its own files also ends its baseline. The prepared repository is rebuilt for every run, so rebuilding it
changes none of them. The reasoning level is read from the trials' records. When a tool's default has moved, that shows
after the run, and the comparison with the last result is dropped. A plain version skipped for its baseline then has no
trials at the new level, so the run is still open (D5.3). Starting the batch again runs them, and nothing runs them
before that.

#### D5.2 — The release command

`python3 evals/release.py`, for a commit, by default the checkout's own:

- **with no choice made,** lists each due scenario with its reason, its trials, its last measured cost in tokens and
  minutes, and a proposed cap for the whole list. A scenario with no measured cost says so.
- **`--run <names>` or `--run all`, with `--cap`,** builds the commit, runs the trials, scores them, reads them against
  the last result, and lists any possible regression with the price of its rerun. It can be told to stop after each
  scenario's first trial, and a stopped batch goes on by its name (D3.10).
- **`--rerun <scenario>`** runs D5.5, taking its two commits from the listing or from `--previous` and `--changed`.

It prints prices as measured, each with the model it was measured on. It is not an `arc` verb. It reports and holds
nothing: what to do with the release is the person's decision.

#### D5.3 — A release run, and a scenario's last result

A release run is three trials of each ARC version, and of each plain version with no baseline to reuse, on unmodified
ARC text. A screen job's is on the version it tests (D4.4). A scenario's last result is that of its newest complete
release run.

**Only the release command makes a release run.** A run of a scenario made without it, as most of this change's are, is
read by the scenario's rule and is never the last result. Its plain versions' trials are baselines like any other
(D1.6).

What a run's trials are worth follows from what it is and whether it is complete:

| The run                                                          | What its trials are worth                                                                                                               |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Complete: every version has its planned number of counted trials | A release run's are the scenario's last result, until a newer release run is complete. Any other run's are read by the scenario's rule. |
| Open or dropped (D3.10)                                          | Counts only. The last result stays as it was.                                                                                           |
| A screen job's three more trials, once all three count           | They join the scenario's last result, and no other run, and it is read over six (D4.4).                                                 |
| A screen job's three more trials, open or dropped                | Counts only. The result they were to join stays as it was, and once they are dropped three fresh ones can be chosen.                    |

One run of a scenario is open at a time, so nothing else changes the last result while a run is open. What this gives up
is that a person has to drop an abandoned run before another can start. D5.1 alone says what is due: an unfinished run
makes nothing due.

Last results and baselines are read from the published tables (D3.13) and the work folder together, so a screen's six
trials count as one result wherever each half is kept.

**A run goes on only as it began.** All its trials share the model, the reasoning level, every locked version and the
scenario's own files, and the trials of its ARC versions are built from the commit it was chosen for. A trial that would
differ is refused when that can be seen before it starts. When it shows only afterward, as a moved level does, the trial
is not counted in the run. A run that cannot go on, or that has a missing trial (D3.9), stays open until a person drops
it. A screen job's three more trials keep to the terms of the run they join, its commit included.

**A plain version's trials follow D1.6 as well.** Once all three have counted they are its baseline, whatever becomes of
the run they were in. The newest such three are the ones reused.

**These are never the last result:**

- a rerun, which reads named checks at another size;
- a rehearsal;
- a gate or a comparison, and any other run of changed text but a screen job's own;
- the first trials. Their files were not these, and their build's commit is not known.

So the first list shows every scenario as due but one that the release command has already run.

#### D5.4 — A possible regression

A release run is read against the last result as it stood when the run's first trial started, and only when both ran on
the same model and reasoning level and the scenario's own files have not changed since. A check of one ARC version that
held in every repeat at that result, and fails in two or all three repeats now, is listed as a possible regression of
that version. One failure is not listed.

The listing decides nothing. Each entry names the check, its case and its ARC version, and the two results it compares,
and offers a rerun with its price.

#### D5.5 — How a rerun is read

A rerun takes two commits, one named as the previous ARC and one as the changed. A listing supplies them whenever the
rerun is chosen. With no listing, the person names them. It compares two builds of ARC and nothing else: both sides are
prepared, run and scored from the scenario's own files as they stand at the changed ARC's commit. Each side's build
comes from its own commit, and so does the starting repository made from it, or the part of a reviewer's brief that
D3.4's table takes from the commit under test.

Ten fresh trials run on each build, for each ARC version the listing names, or for every one with no listing. The price
covers them all. Each listed check is then read on its own, for the case and version it was listed for:

| Previous ARC wrong, of ten | Changed ARC wrong, of ten             | Result                                                           |
| -------------------------- | ------------------------------------- | ---------------------------------------------------------------- |
| 3 or more                  | any                                   | says nothing: the check does not hold on the previous ARC either |
| 0                          | 5 or more                             | a regression is shown                                            |
| 0                          | 0 to 4                                | counts only: a regression is not shown                           |
| 1 or 2                     | at least 6 more than the previous ARC | a regression is shown                                            |
| 1 or 2                     | fewer than 6 more                     | counts only: a regression is not shown                           |

Fewer than ten counted trials a side is reported as counts. So is every check the listing did not name, and with no
listing that is all of them: reading many checks at once would make a chance result likely. A rerun runs no gate and
says nothing about keeping or cutting a passage. A trial counts when it ran the build of its commit, whatever text that
build loaded.

**Four limits follow.** A change of model or level resets every baseline, so no regression is called across it. A change
to a scenario's own files resets that scenario, and a change to the harness scripts resets all of them, so for that one
release no possible regression is listed. A rerun can still be chosen by naming its commits, and reports counts only.
Three repeats catch only a large drop. The review rows' faults count as checks only once their keys are audited.

### Publication and delivery

#### D6.1 — Published results

A published result is a folder in `evals/results/`: a readable account, and the tables it is computed from. A script
computes every figure in the account from those tables.

- **Trials** have a per-trial table (D3.13). Where a figure needs more than a trial's totals, such as where the cost of
  a short session sits, a second table has a row for each model call, with every value the figure uses. A figure that
  shares a call's cost among its parts says that it is an allocation.
- **A measure from records (D1.10),** and any other reading that has no trials, such as the cost of long sessions, has a
  table with a row for each item counted or left out. A row names no session and quotes no one.
- **Costs** use a dated price table kept with them.

Results name ties, losses, cost and time beside wins. A review result names its reviewer's model and coding tool. The
person sees a result before it is published.

**The first published results hold:**

- the first trials' tables, with their "replies" renamed to stops, which is what they counted, a column for each thing
  they did not record, and an account of the wider boundary they ran under and of the reviewer's prompt they sent, which
  for code was not the one the CLI composes;
- the runs of this change (D6.6), except the one through the release command, and the measures from records;
- the spread of calls and stops across each scenario's repeats;
- where ARC's cost sits, in short sessions and in long ones, with what that reading cannot show;
- the departures from the rules fixed beforehand;
- what a session start loads and how the person's attention splits over the stages, each measured again, or left out;
- for each part tested, what its rule says and the decision taken: keep, fix, cut, or not yet decidable and why;
- what the results do not cover: verification, preparation and integration; what a second review pass is worth; and what
  a handoff can leave out.

Costs are compared at list price because a token read again from a cache costs a twentieth or less of a new one. A
subscription may count use differently, so list price is a common scale and not what was paid.

#### D6.2 — A change made because of a result

A change to ARC made because of a result names that result. A wording change to one part that a rule here decides, such
as replacing the plan-review brief, may land in this change. A cut or move of a loaded passage goes to the work that
owns the load set, and a change to ARC's stops goes to the work on autonomy levels.

#### D6.3 — The procedure-evolution strategy

Three passages of `strategy-procedure-evolution.md` change:

- **The judgment layer.** "Evals are this layer's type system" becomes: evals are the only instrument that tests
  judgment prose, and they are no type system. A trial can show that an error is present, never that one is absent, and
  it holds for one model.
- **Principle 5.** Eval coverage stops being a correctness gate beside typecheck and lint. Evals run on demand, and
  become a gate only as `workflow-eval-coverage`, the unit planned after this one, grows them toward CI. The principle's
  heading follows its text.
- **Principle 6's pointer** for evals across models names `workflow-eval-coverage`.

The line naming `workflow-eval-harness` as the owner of Principle 5's instrument stays.

#### D6.4 — Two decision records

- **ADR-056, the harness.** What a result decides, and why plain agents price and do not compete. Rules fixed by commit
  before their trials. The build from the commit under test. The runner, its pinned tool set, and its own features
  first. Runs on demand, at each tool's default level, on the person's subscription through a token made for trials. The
  trial boundary: the sandbox, the inner boxes, the network filter and the tool list. When a scenario is due, what a
  baseline outlives, and how a regression is listed and shown. Review cases taken from this project's own first reviews.
- **ADR-057, the audit of loaded text.** Four sources in order, because a trial shows that a passage is needed and never
  that a cut is safe. Why evals are not a type system for prose.

Each other runner ADR-056 names is read again first, and cited with its edition.

#### D6.5 — Other documents

`TECHNICAL-OVERVIEW.md` gains the harness: its place, its Python tool set and lock, and the sandbox tools it needs on
Linux. `evals/README.md` states D1.4's limits, D1.11's practices and the steps to add a scenario. Nothing in ARC's
shipped text changes, except by D6.2.

#### D6.6 — Order, runs and size

**Order.** The harness and its controls come first, with the two-task job as the first scenario through them, then the
other scenarios and the keys, then the runs and the first published results, then the release command. The run through
the release command comes last and is published after it. Right after the first published results there is a check: if
the work has outgrown what its task list expected, the release command goes back to the person to keep here or move. If
it moves, its run and success criterion 2 move with it, by an amendment. If something has to move before then, the
scenario that writes a spec from a draft goes first, and until it lands nothing shows whether a spec adds anything over
its draft.

**One run comes ahead of the other scenarios:** the ARC trial that proves the boundary. It is an ARC version of the
two-task job, run once the harness's controls pass their tests and the job has gone from end to end against the
stand-in, because no ARC trial has run under the boundary (D3.5) and the scenarios written after it depend on that
working. It is a rehearsal, so it joins no result (D1.3).

**Runs.** Each needs the person's yes when its files are ready, and none has it from this spec. Sizes are in millions of
tokens, from the first trials' measured means; the three marked with an asterisk, 24 million together, are guesses with
no measured trial behind them. Each of those starts with a small rehearsal, asked for on its own, and its batch is sized
from what the rehearsal cost.

| Run                                                         | Trials                              | About |
| ----------------------------------------------------------- | ----------------------------------- | ----- |
| One ARC trial that proves the boundary                      | 1                                   | 2     |
| Design conversation, on a second request                    | 3 of each of 3 versions             | 5     |
| Plan review, on two more plans                              | 3 of each of 2 versions, each plan  | 10    |
| Code review, on the three audited cases                     | 3 of each of 2 versions, each case  | 19    |
| The two wrong first versions under review, with a rehearsal | fixed before the run                | 5\*   |
| Spec from a settled draft, with its rehearsal               | 3 of each version, with its readers | 10\*  |
| Task list from a settled spec, with its rehearsal           | 3 of each version                   | 9\*   |
| One scenario through the release command, the resuming one  | 3                                   | 1     |

Together about 61 million. Beyond the trial that proves the boundary, the two-task job is not run again here, and
neither is its other setting. Their first-batch results are published. Of the runs above, only the one through the
release command leaves a last result (D5.3).

**Size, and why this stays one design unit.** The concern is one instrument and the results that prove it. Splitting the
instrument from its first results would cost a second spec and task list and land the results second, and nothing needs
the instrument before them.

The task list has six phases of work and one of verification, at about 1,100 lines, and the change is forecast at 6,200
to 8,200 lines. The first two are at or past this project's marks for deciding the boundary again
(`assess-boundary-fit.md`), and the third is under its 10,000-line mark. Decided on that evidence, it stays whole. The
one cut the design suggests is to move the release command out. That would add a second spec, task list and set of
reviews, and would take choosing, pricing and running a release with one command out of this change. The check after the
first published results can still move it.

The change is still a large review, so it is reviewed in chunks. If the build shows it passing the 10,000-line mark, the
boundary is decided again.

## Alternatives & Rationale

### Results and rules

- **State each scenario's mark in this spec.** Three wordings each failed a review, because a mark is written after its
  rehearsal shows what the plant does. Files fixed by commit catch a flaw at their own review, and no trial counts
  before.
- **Copy a plan's text into its review case.** The upstream document of the first batch's plan case names or quotes the
  person on 58 lines, and three such pairs would add about 4,800 lines to the change. A copy with those lines rewritten
  by a script would no longer be the text that was reviewed.
- **Read a regression from whole marks.** After the first batch only two of the scenarios could ever have been listed,
  so each check is read.
- **Keep a listing across a change to a scenario's files,** by grading the last result's records again. It adds a step
  to a listing that decides nothing. The one release is skipped.
- **Let a run made without the release command be a last result.** The scenarios this change runs would have one before
  the first release. Each way of saying which such runs qualify, and how they rank beside others, left another case
  open. Without it, the first release lists those scenarios and starts none unasked, and their baselines are reused.
- **Let two runs of one scenario be unfinished at once,** with a rule for which one counts. A newer run closing an older
  one, no run closing another, and the first to start closing the rest each left a case open. Refusing the second costs
  a person one command when a run is abandoned.
- **Drop the rerun after such a change.** A regression in that release would then be neither listed nor shown, and would
  pass into the new baseline.
- **Let a complete rerun become the last result.** Its ten trials would set a bar of "held in every repeat" that a
  three-trial run did not face, and a check that misses once in ten would never be listed again.
- **Decide whether to stop after one review pass from these trials.** Fresh reads of unchanged text cannot answer it in
  either direction.
- **Score the spec scenario by comparing two builds, or by scoring a task list made from each document.** The first
  costs several times more a trial, and the second one more generation a trial.

### Running

- **Other runners,** as each stood when the runner was chosen. `claude plugin eval` has no simulated person and no
  custom scoring code. Superpowers' harness is close in purpose but states no license. Inspect AI documents no
  subscription sign-in. A runner built from scratch would repeat what these already do.
- **The runner's container mode.** Rootless podman refuses its network setup at two fixed strings. Unless a setting
  leaves it out, each trial also gets a copy of the configuration folder with the sign-in in it. It is untried under
  Docker.
- **Trials on the machine's own sign-in.** The first trials did this, and shared a writable folder with every other
  session. A copy of a sign-in could refresh and sign the machine's own sessions out.
- **Hide the person's facts by reading records alone.** The first trials' check watched one place and one kind of call,
  and the facts sat in more places than it watched. A record check also misses a paraphrase. The inner boxes are one
  launcher and remove the places themselves.
- **Run the person outside the trial's sandbox.** The runner starts the person itself, so this would mean replacing its
  dialog loop.
- **Pin only the runner.** Its SDK, and the coding tool with it, would move with the day of the install.
- **Count voids by the order trials started, or carry the count over a restart.** Trials end in another order than they
  start, and a person who restarts has looked. After a crash the count from zero costs at most two more void attempts.
- **Void a trial the first time its slip check returns nothing, or at all when its judge does.** A second call costs a
  few thousand tokens and a trial can cost two million or more. The judge reads kept records, so it can be asked again
  at any time.

### Loaded text

- **Clear a passage by enough clean trials.** At ten trials a miss rate near one in four still passes, and the number
  needed for an occasional miss is out of reach.
- **Compare the full text with one trimmed version across every scenario.** It was planned at 25 trials and never run: a
  five-trial pilot and a three-trial control showed that its jobs could not register a loss.
- **Let a line printed by the CLI replace the two sections.** With both cut and the line printed, the session looked at
  Git in one trial of ten, against all ten with the full text. Nothing here speaks against printing it beside the text.

## Cross-cutting Considerations

### Security

- **What the boundary protects.** The person's sign-in, their other repositories, their account's connectors, and every
  host but the model's. An agent under test runs unattended, so none of this rests on its instructions.
- **What a trial can still do.** It can read paths outside the homes, spend tokens up to its time limit, and send what
  it reads to the model's host. It holds the trial token, which lasts longer than a normal sign-in, and the tool's
  documentation names no way to revoke one.
- **The build step has the network and the trials do not.** Packing a commit installs that commit's dependencies, so a
  commit is built only when the person names it.

### Failure and recovery

Every refusal names its cause and the command that repairs it: a missing sandbox, a token file others can read, no
memory limit, no cap, an uncommitted scenario file or lock file, a run whose terms have changed, a scenario that has
another run open, a review case whose text is not found. A stopped batch says which stop fired and the name it goes on
by. Started again by that name, it continues from the trials still owed (D3.10).

### Cost at scale

The harness adds no work to session start or to any `arc` command. The release list looks for each scenario's last
result in the published tables and the work folder, so its work grows with the runs kept there. It runs only when a
person starts it.

### Testing

**No test makes a model call.** The controls are tested against a local stand-in for the model's API and against made-up
records, and they run on demand with the scorers' tests (`python3 -m unittest discover evals/tests`). They are not in
CI: the sandbox needs a Linux host with bubblewrap, and nothing that ships depends on them.

| Control               | Its test shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The boundary          | From inside a trial's box: nothing in the machine's configuration folder can be created or changed, a host outside the list is refused and logged, and with the proxy gone nothing connects. Where scoring runs a trial's project or Git in it, the machine's files cannot be changed, no token is there, and nothing connects at all.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| The token             | It is on no command line, a planted copy in a trial's file voids the attempt and removes the file, and a token file others can read is refused.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| The inner boxes       | From the agent's shell, no file and no process shows a fact. A process it leaves running is gone by the person's turn. A second turn finds the first turn's record and temporary files.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Hidden text           | A tool output with a fact's words voids. The same words after the person said them, or after the agent wrote them, do not. Words in any other record excuse nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| The text under test   | An attempt that did not get its version's text, or got text its version leaves out, voids and is tried once more. A second that does counts, and a second that does not leaves the trial missing. A rerun's trial counts whatever text its build loaded.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| The tool rule         | A call to an unapproved tool and one to a connector each void. A call to an approved one does not. The person's program, the slip check and the judge are each offered no tool.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| One trial             | An invocation that resolves to two trials is refused before a model call, for each of the runner's four multipliers. A record with two trials voids. In the spec scenario, a writer and its reader each get two attempts, a void reading runs again on the same spec, and a batch stopped between the two goes on with the reader. A writer that counts and leaves no spec completes its trial, and no reader is owed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| A turn with no answer | For the agent and for the person, in records shaped as the runner and the coding tool write them: a crash, an error with words before it, an error with none, an empty success, a turn with only a tool call, and a turn out of steps or time each void, whatever reason the dialog ended for. An ending with only the stop marker does not.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Endings               | A fact, a correction and an approval each void. A decline, a hold and an empty ending do not. This reads made-up answers from the slip check; the check's own reading is tried on kept endings before its first batch.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| The run of voids      | Three in a row by order of decision stop the batch, with trials that finish in another order than they started. A valid one between them prevents the stop. A restart counts from zero.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| One open run          | While a run is open, another run of its scenario is refused before a trial starts, the refusal names the open run, and the batch's other scenarios run. Once it is complete or dropped, it holds up nothing. A dropped run is counts only and does not go on. A screen's three more trials and a run of that screen hold each other up. A gate, a comparison and a rerun are each held up only by an open one of their own kind, and a rehearsal by nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| The usage limit       | The trial ends within seconds, and no trial, slip check or judge call starts until a restart. The attempt cut short is not void.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| The cap               | No trial starts at or past it. Void and interrupted attempts are in the count.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| The first trial       | A batch told to stop after each scenario's first trial starts no other until a person starts it again by its name, and then goes on as the same run.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| The judge             | A quote the text does not hold is dropped. Three calls with no answer stop the scoring. A trial whose judge gave no answer stays valid, and a restart scores it without running a trial.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Review cases          | A stored plan is found by its hash, in a live unit's record and in a finished one's. A missing version, and a text that does not match, are refused before a model call. What each reviewer is given matches every row of D3.4's table, for a plan and for code. A commit that cannot supply its part is refused, in a rerun before either side starts.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Counting trials       | An uncommitted scenario file, and an uncommitted lock file, each refuse a counting trial and allow a rehearsal. A run started again after its commit, a scenario file or the lock file changed is refused before a trial starts.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Due, last, regression | Each reason for being due. An upgrade of the coding tool or the runner is one, and an upgrade of any other locked package is not. Every row of the tables in D4.4, D4.5, D5.3 and D5.5, and each run that D5.3 says is never the last result. A gate and a comparison on the text a screen job tests are not that job's run. A complete run made without the release command is not a last result, and its plain trials are a baseline. With an empty work folder, the published tables give the same last result and baselines. A screen job's three more trials change its result only when all three count, with the first three published and these not, and three fresh ones can follow a set that was dropped. A trial with another model, level, locked version or scenario file does not join a run, and neither do three more trials of a screen that differ from its run in any of these or in the commit. A level that moved during a run leaves it open until the plain trials have run. A run is read against the last result as it stood when its first trial started. Two cases of one scenario are due, priced, run and compared apart. One failure in three is not listed, and two or three are. A check that drops under one of two ARC versions that share it is listed, priced and rerun for that version alone, at ten trials a build. A rerun spans a change to the scenario's files, and each side has its own commit's build and prompt. |
| Each scorer           | A kept trial scored again gives the same outcome for each scripted check, with one that writes to the project and one that depends on its path among them, and what is kept is unchanged. Stops and replies are counted right for a trial of one message and for a dialog that ends on each kind of ending. Made-up endings, right and wrong, including one the mark's author did not have in mind.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

### Checks in this repository

CI treats a new top-level directory as code (`isCodeSurfacePath`), so a pull request that changes only `evals/` is not
classed as documentation, a published result included. That is left as it is. Such pull requests are few, and the
classification is meant to err that way.

### User-facing impact

None for a project that uses ARC. The harness is not installed, and shipped text changes only by D6.2.

## Success Criteria

Those marked _(trials)_ need runs the person has approved.

1. At least one part of ARC is changed or cut because of a published result, and the change names the result. If every
   result says keep, this criterion is not met, and verification says so. _(trials)_
2. A release's scenarios can be chosen, priced and run with one command. It has done so for at least one scenario, from
   the list to a scored result read against the rules of D5.3 and D5.4. _(trials)_
3. Each scenario in D1.2 has its files in the repository, and each mark, rule, scorer and key was committed before the
   first trial that counts under it.
4. Every scenario in D1.2 has a published result, or the published results say why it has none. _(trials)_
5. For each part tested, the published results give what its rule says and the decision taken. The two held rules are
   decided or say what they still wait for. _(trials)_
6. All four first-batch keys and the two new ones were audited by D1.7's rule and frozen before the next batch that used
   them.
7. Every test in § Testing passes, with no model call.
8. One ARC trial has completed under the boundary. Its log shows no host but the model's, the machine's sign-in and
   configuration folder are unchanged by it, and no file it wrote holds the token. _(trials)_
9. Each counted trial of this change records the ARC commit it was built from, and the harness has built from a commit
   other than its own checkout's. _(trials)_
10. The coverage map is in the repository with a state for every row, and lists the loaded files that have none.
11. Each measure in D1.10 has a file committed before its count, and its count is published with what was left out.
12. Every figure in the published results is computed by the script from the tables beside it.
13. The published results state, in their own words and without softening, that nothing here tests verification,
    preparation or integration, says what a second review pass is worth, or says what a handoff can leave out.
14. ADR-056 and ADR-057, the three strategy passages, the `TECHNICAL-OVERVIEW.md` entry and the harness's README are in
    place.
15. The README states the steps to add a scenario, and one scenario of this change was added by those steps alone.
16. No `arc` command and no file that ships depends on `evals/`.

## Open Questions

None blocks the build. Each is a detail of carrying it out.

- The names of the batch script's own options, and the file formats inside the work folder.
- How the launcher finds a memory limit on a machine without control groups. Refusing to start is the safe answer until
  one is needed.
- Whether the slip check reads better with the ending judged in a call of its own. The first rehearsal shows it.

## Amendments

None.

---
