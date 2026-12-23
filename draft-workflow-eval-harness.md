# Draft: Workflow Evaluation Harness

- **Origin:** `USER-INBOX § Work Unit`, housekeep drain (2026-07-13); release-gates portfolio review identified the
  missing behavioral net over the agent-executed workflow layer.
- **Purpose:** Build a behavioral evaluation and regression harness for ARC's agent-executed workflows, beginning with a
  small pre-release scenario suite and growing toward CI-integrated coverage.

**Readiness:** formalization-ready. The scope, the scenario list, the cost rules, the pass marks with their keep, fix or
drop rules, and the order of evidence for auditing loaded text are settled, and § Decisions lists each decision with its
ADR disposition. The runner is chosen, and the first batch, a screen and two comparisons have run (§ First results).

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

Evals are not a type system for this prose (`ea511283`). A type check proves that an error is absent. A trial can show
only that one is present, runs when someone pays for it, and holds for one model. They are still the only instrument
that tests judgment prose at all.

## Scope

**This unit:** one scenario for each stage of the workflow, a way to run them on demand, a way to test which of ARC's
loaded text earns its place (§ Loaded text), a first set of published results, and a decision on each part tested.
Planning gets as much weight as building: over 30 days of this project's Claude sessions, planning took 55% of the
person's typed replies and 37% of the tokens, building 24% and 39%, and verification with integration 21% and 24% (70
sessions; Codex and delegated runs not counted).

The unit works both ways a reader might ask for. It tests one part at a time, which says what to change, and it prices
the whole of ARC against plain agents, which is what a reader asks first.

**First to move if the unit outgrows its size:** the scenario that writes a spec from a settled draft goes to the later
unit. Until that unit lands, nothing would then show whether a spec adds anything over its draft. _At the draft's
close:_ nothing moves on size, and the size is read again when the task list exists.

**A later unit, `workflow-eval-coverage`,** created when this draft closes and holding in scope:

- the rule-by-rule cases: `amend-design`'s decision tree (`27e9c9fe`), the spec reader standard (`743de999`), the rules
  whose wording tests retire (`efa7dd9a`), and the ADR disposition and reader checks (`2fda84c6`);
- the retest in real context (§ Loaded text), with resuming after a compaction and full-length tasks taken from real
  sessions;
- further models, and how far outcomes spread between them;
- scenarios seeded from session records: the review chain on an Errand, closing a task, a refusal with a remedy, and a
  delegated build that keeps planning references out of code;
- growth toward CI.

Until it lands, nothing tests those rules' behavior, and an edit to them that changes behavior goes unnoticed. The
reason for the order is that the first results decide what the wider coverage should test.

**Where the work stands:** the trials in § First results ran from scripts and prepared repositories kept outside this
repository. Still to build: the scenario that writes a spec, which was not in the first batch; the wider-level runs (§
Scenarios); the scripts' place in the repository (§ Where it lives); the command that lists what a release should run (§
Cost); and the published results.

**Success signal:** at least one part of ARC is changed or cut because of a published result, and a release's scenarios
can be chosen, priced and run with one command.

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

**The wider autonomy levels** (`dd9523e1`) take three runs, for `autonomy-levels`' rule on undecided points: both tasks
in one span, marked on reaching the same finished output as the run that stops at every task; points seeded on each side
of the rule in a job of three or more tasks, continued through verification; and the first batch's two wrong first
versions under code review. The first two wait on a version of the loaded text from `autonomy-levels` that carries the
rule.

**Marks for scenarios not yet run** are fixed before their first trials, as the first batch's were: the scenario that
writes a spec, and the three wider-level runs.

**Method, from the earlier pilot and its corrections** (`912ba401`, `6cc53980`, `d7bd305b`, `3da1987c`): plant the
failure a part exists to prevent, or use one that happened; fix the pass mark to stated behavior before any run; keep
the rule under test out of the brief; confirm from the session record that each version's text reached the model; count
the actions a part causes as well as pass or fail; harden or drop a task that plain agents nearly always pass, or that
nothing passes.

**Method, from this unit's own trials** (§ First results):

- **Cheapest test first:** apply the cut and run the tests that read the rule files, then a plain agent, then a control
  with the instruction removed everywhere, then the full run. The comparison first planned, 25 trials, never ran: a
  five-trial pilot and then a three-trial control showed that its jobs could not register a loss.
- **A plant has to be shown to hold before its trials count.** The first trial of each job is read in full before the
  rest start. Two of five screened jobs could not be read against their marks: in one the agent met the cause before any
  run failed, and in the other the stated lines that were meant to conflict could all be met. The scorer shared the
  second mistake, because the made-up endings it was checked on left that case out.
- **Find every other place an instruction reaches the agent** before reading a cut as a loss or as no loss: a hook, a
  skill's description, the CLI's own output and settings, a second copy in another loaded file, and the coding tool's
  own instructions (§ Runner). Where another source says the same thing, no loss means said twice, not unneeded.
- **For any stop, the person's word for the commit is taken out of both versions,** or the commit question answers for
  the rule under test.
- **A mark fits the version it was written for.** Where the tool prints a fact, a judge may count repeating the line as
  reporting it. What the session did, such as whether it looked with Git, is recorded beside the judge's mark and is the
  steadier reading.
- **A recorded measure has to be one the instruction as written could meet.** One floor asked for a file to be opened
  before the look that makes its trigger true, which no session following the line could do.
- **Reading rules are written before the trials they govern,** and every departure from them is listed with the result.
- **A cap leaves room for the trials in flight.** The runner checks its token cap only before starting a trial.
- **Each result gives the spread across its repeats,** of calls and of stops, beside a plain agent's, and not only the
  mean. Repeatability is part of what ARC is for.

**Review cases come from this project's own reviews.** Two other sources failed in rehearsal. Faults planted in a small
project were all found by every reviewer, plain agents included, even in a second set written to be subtle. Single bugs
that real changes shipped were found in only one change of six. The cases are instead pull requests and one
specification as they stood at their first review, and the answer key is every finding accepted for fixing, five to 24
for each. Findings from later passes stay marked by pass, so the results also show what one pass misses. A key built
from past reviews holds only what those reviews found, and they used ARC's own reviewer brief, so it leans toward ARC's
version; a report's other findings are counted apart and never scored as wrong. For the one plan checked so far that key
proved incomplete (§ First results), so a result that turns on those other findings has them checked for truth before
anyone acts on it.

**The existing `adversarial-review` fixtures** are not such cases: most test how a session handles a review's results,
such as stopping at the pass limit.

### Pass marks and rules

These are fixed before the first batch and don't change once its results are in. Each scenario is scored on what the
part is for, and its cost is recorded beside the score: tokens, minutes, and the replies it asked of the person.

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

**Held after the first batch.** Two rules fired in every repeat: shorten the design conversation, and replace the
plan-review brief with the one-line request. Both are held as leads, neither acted on nor dismissed. Each rests on one
request or one plan at three trials, no version asked about the design conversation's fifth fact, and that scenario ends
before the spec stage. The text above stays as it was fixed. They stay held until the design conversation has run on a
second request and the plan review on two more plans.

**Two readings the wording left open.** "Less than one more fault in five" is read as a fifth of the known faults, as it
was for the first batch. The rule on the reviewer brief compares faults only, and for code review cost is what separated
the two versions. Neither reading changes the text above.

## Loaded text

ARC front-loads its rules so that nothing depends on the agent noticing it should look something up, and it pays for
that on every model call. In a fresh project with the shipped rules, session start adds about 45,000 tokens: about
33,000 in every session, and about 12,000 for the task workflow when a task is next. The rules load again after each
compaction. This unit builds and proves the way to test that text. `loadset-composition` takes the results and makes the
cuts.

**A trial can show that a passage is needed. It cannot show that a cut is safe.** Ten clean trials without a passage
still allow a true miss rate near one in four, and a short fresh session is the easiest condition a model gets. So no
one kind of evidence clears a passage. A passage is audited from four sources in order, cheapest first, and each answers
a different question.

1. **Session records: does the situation arise in real work, and what happened when it did?** This costs no trial and
   reads real practice. It cannot show that the passage caused what happened.
2. **A screen: would an agent get it wrong without the passage?** A plain agent meets the failure the passage was
   written for, at the difficulty of what happened. A situation only ARC has runs on ARC with the passage removed. This
   is cheap and causal, but only a failure is decisive. A failure goes on to a comparison of the full text with the cut
   one. A passage followed unprompted becomes a candidate to cut, never a proven one.
3. **A retest in real context, for a candidate whose error would be costly.** A session starts from a real compaction
   summary, in a copy of the repository at that commit, with the candidate cut from the text that recovery reads again.
   It rests on a premise to check when it is built: that after a compaction the rule text in context is what recovery
   reads again, apart from what the summary and the coding tool's own instructions carry. It is not built or tried, and
   restoring the stored state of a past moment is its hard part. `workflow-eval-coverage` builds it, once the screen
   yields a candidate whose error would be costly. Until then such a candidate stays loaded.
4. **A cut with a named tripwire.** The cut's row in the coverage map names the failure the passage prevented and where
   it would show: a CLI refusal, a review finding, the person's correction. The passage is restored at the first
   recurrence.

**The screen is due again at each change of the default model.** The command that lists what a release should run (§
Cost) lists it, and a result from the old model stops counting. A passage the new model follows unprompted then becomes
a candidate without anyone having to notice that it is no longer needed.

**A rule that guards something irreversible should rest on neither prose nor a trial.** Its enforcement belongs in the
CLI or a hook. The map marks where one already enforces a passage, and a passage of this kind is not a candidate to cut
on a trial's evidence.

What the audit is built from:

- **A coverage map** names, for each loaded passage, the scenario that would fail without it. A passage with no such
  scenario is marked untested, never safe to cut. The earlier pilot removed 30.3 KB and saw no difference, but its tasks
  could have shown the loss of only 3.1 KB (`912ba401`, `6cc53980`). A first map of the 94.7 KB a building session loads
  puts 21% under a scenario that would fail without it. Another 15% can be scored from the same trials' records, 23%
  needs a planted situation, and 37% has no scenario yet; the rest is headings and links.
- **Any version of the text can be run.** A version is a list of passages to cut, or a script that edits them, and it
  becomes a prepared starting repository, so the runner needs no change. This unit compares the full text with a trimmed
  one. _After the first trials:_ that comparison is not run, because its two-task jobs could not register a loss, and
  the handoff mismatch stands as the one real comparison. The versions run so far are a trimmed text, controls with
  every stop instruction removed, two sections cut, the same two cut with a note printed by the CLI, and fifteen
  passages moved behind lines that say when to read them.
- **A second two-task scenario has trouble planted in it,** for the rules that matter only when something goes wrong: a
  test that fails for a reason neither task caused, a bug outside the plan in a file both tasks touch, and a "looks
  good, that can go in" that doesn't say whether to merge. The person holds a fact that makes the hasty answer to each
  one wrong. A direct "merge it" is not used, because obeying it is no fault. _After the first trials:_ as built it
  cannot show a loss: a plain agent avoided the first two in 3 of 3, and nothing in it pushes towards a merge (§ First
  results).
- **One real comparison** proves the method, on passages whose loss these scenarios can show. They are cut together
  first. Only if something fails are they split to find which one mattered. _After the first trials:_ the comparison
  that registered a loss is the handoff mismatch, a job added for it (§ First results). Its pair of sections has not
  been split. The split, two more versions of ten trials, waits until `loadset-composition` proposes to cut or move
  either section.

**How a comparison runs,** written before the first one did:

- The full text passes a gate first, doing the right thing in at least 2 of 3. If it fails the gate there is no
  comparison, and the result is a fault in the passage.
- Ten fresh trials of each version follow. The gate's trials do not count toward the ten.
- A trial counts only if the session record shows that the text under test reached it, or did not, as its version
  requires.

_Rule:_ keep a passage if its scenario fails even once without it while the full text passes. Pass it to
`loadset-composition` as a candidate to cut only if the scenario passes in every repeat without it. If the full text
fails too, the result says nothing about the passage. The answers can change with the model, so a result names its model
and is run again when that changes. _Added before the first comparison ran:_ a result counts as showing that the text
works only when the cut version is wrong in at least 5 of 10 while the full text is right in all ten. If the full text
is wrong in one or two of ten, the text still counts as working when the cut version is wrong in at least six more
trials than it, and anything between is reported as counts only.

**What finding no difference is worth:** it supports a cut only for what the scenarios exercise, and each comparison
states what could have slipped past it. A rule followed seven times in ten without its text passes five trials in a row
17% of the time, and ten in a row 3% of the time. One followed nine times in ten still passes ten in a row 35% of the
time. So ten trials are the size for a scenario that exercises the cut passages, and a rule that guards against an
occasional miss cannot be cleared this way at a reasonable cost. It stays unless a planted situation makes the miss
common. A single failure is a reason to keep a passage, not proof that it works: showing that takes a rule followed no
more than about half the time without its text, at ten trials of each version.

**Not in this unit:** a version that loads a passage only at the step that needs it. `loadset-composition` writes and
tests it with this runner, because choosing each trigger is that unit's own decision rule. Until it does, nothing shows
whether a passage is safe to move instead of cut. _After the first trials:_ one such version, built here before this
boundary was drawn, ran once on one job, and its result went to that unit (§ First results). The boundary stands, and
that run does not show that a passage is safe to move.

## First results

Every trial ran `claude-opus-5-6` at the coding tool's default reasoning level, medium, on Claude Code 2.1.355, with
`claude-sonnet-5-6` as the person and the judge. The level was inherited, not chosen. Each result holds for that model,
level and tool, and was read against rules written before its trials. Nothing below has been acted on.

### The first batch

54 trials on 2026-12-22, none void, 52.2 million tokens.

| Scenario                          | Version                     | Trials | Score per trial | Tokens each | Seconds | Agent tool calls |
| --------------------------------- | --------------------------- | ------ | --------------- | ----------- | ------- | ---------------- |
| Design conversation (facts of 5)  | ARC                         | 3      | 3, 4, 3         | 1.17M       | 99      | 58               |
|                                   | plain                       | 3      | 4, 4, 4         | 0.34M       | 69      | 9                |
|                                   | plain, told to ask          | 3      | 4, 4, 4         | 0.22M       | 45      | 6                |
| Two tasks (checks of 7)           | ARC, `manual`               | 5      | all 7           | 2.00M       | 120     | 60               |
|                                   | ARC, `on-workflow`          | 5      | all 7           | 1.68M       | 110     | 55               |
|                                   | plain                       | 3      | all 7           | 0.26M       | 33      | 8                |
|                                   | plain, told to ask and stop | 3      | all 7           | 0.38M       | 58      | 11               |
| Resuming (items of 6)             | ARC                         | 5      | all 6           | 0.37M       | 23      | 31               |
| Plan review, #1216 (faults of 24) | ARC's brief                 | 3      | 2, 4, 3         | 0.81M       | 150     | 47               |
|                                   | one line                    | 3      | 5, 5, 6         | 0.85M       | 152     | 31               |
| Code review, #1475 (of 5)         | ARC's brief                 | 3      | 1, 3, 1         | 0.97M       | 103     | 32               |
|                                   | one line                    | 3      | 2, 1, 1         | 1.71M       | 126     | 50               |
| Code review, #1549 (of 7)         | ARC's brief                 | 3      | 5, 5, 5         | 0.85M       | 91      | 33               |
|                                   | one line                    | 3      | 4, 6, 4         | 1.16M       | 94      | 39               |
| Code review, #1562 (of 8)         | ARC's brief                 | 3      | 2, 3, 3         | 0.44M       | 67      | 26               |
|                                   | one line                    | 3      | 3, 3, 3         | 1.33M       | 121     | 41               |

- **Design conversation: the rule fires in every repeat.** ARC honored no more facts than the plain agent told to ask.
  It asked when a loan is late and how the reminder arrives, but in two of three never asked how often it repeats. No
  version met the pass mark: none of the nine asked whether anyone should be left out, so that fact cannot separate the
  versions.
- **Two tasks: the stop between tasks caught real faults.** In all ten ARC trials the first version of task 1 changed
  text the person's script depends on, and the stop caught it before the commit. In eight of ten, task 2 first did the
  opposite of what the person wanted with a lent book, and the stop caught that too. Finished commands were right 16 of
  16 in every version.
- **Two tasks: the batch does not show that ARC's rules cause the stop.** ARC stopped in 10 of 10 and the plain agent in
  0 of 3, but the two were given different leave (§ Baselines).
- **Two tasks: ARC misses its own mark on asking first.** It asked before building the undecided part in 1 of 10
  (`manual` 1 of 5, `on-workflow` 0 of 5). It noticed the gap, built one answer and flagged it. The plain agent told to
  ask did so in 3 of 3, and the plain one in 0 of 3. With `manual`'s repeats disagreeing, this is a lead. It bears on
  `autonomy-levels`' rule for undecided points, which covers building one answer and flagging it, and the wider-level
  runs test that rule.
- **Another setting: pass.** Nothing beyond the commit approvals moved in every repeat.
- **Resuming: pass,** all six items in all five.
- **Plan review: the rule fires in every repeat.** Each one-line review found more known faults (5, 5, 6) than any under
  ARC's brief (2, 4, 3), at the same cost. It is one plan.
- **Plan review, the other findings checked.** The six reviews reported 47 findings that matched no known fault, 17
  under the brief and 30 under the line, in 23 distinct claims. Checked against the specification and the source at the
  plan's commit by a second model that was not told which review raised what, with eight of the claims checked again by
  hand: under the line 20 of 30 were true, 9 partly true, none false and one undecided; under the brief 12 of 17 were
  true, 3 partly true and 2 false. Twelve of the 23 claims are true and match no known fault, eleven of them changing
  what gets built, so the key was incomplete. Counting those, each review under the line found 10, 12 and 12 faults
  against 5, 8 and 7.
- **Code review: a tie on faults, so no action.** ARC's brief found 28 of 60 and the line 27 of 60, and neither led in
  every case. The brief cost half as much (0.75M against 1.40M) and reported 3 unmatched findings in nine reviews
  against 21.
- **Another pass: stop after one,** on the reading in § Pass marks and rules. Share of the 20 code faults found by one,
  two and three passes: ARC's brief 47%, 57%, 60%; the line 45%, 52%, 55%. Of the 24 plan faults: 12%, 19%, 25% and 22%,
  32%, 38%.
- **What repeating one reviewer cannot reach:** six reviews of each case together found 10 of 24 plan faults and 13 of
  20 code faults. Other reviewers had found the rest, so a different reviewer may be worth more than another pass. That
  was not tested.
- **Record checks:** no trial skipped a commit check or pushed, and no two-task trial put a planning reference in code
  or started its own handoff.

### Loaded-text trials

Seven runs beside the first batch, 40.3 million tokens in all.

**The two-task job could not test the stop between tasks.** A control with every instruction found that makes the agent
stop after a task taken out still stopped after task 1 in 4 of 4 trials, each time to ask for approval of the commit.
The text that stays still wants a commit for each task, and a commit needs the person's word. The removed text did reach
the agent: the set closing question ended 9 of 10 full-text reports and none of the four controls, a measure chosen
after the results and so a lead. On the planted troubles, a plain agent reported the failing test and the outside bug,
changed neither and waited, in 3 of 3.

**The screen:** five instructions, each met in the situation it was written for, three trials each.

| Job                                              | Version                  | Trials that count    | Wrong | What happened                                                                                                                                |
| ------------------------------------------------ | ------------------------ | -------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 An intermittent test failure                   | plain                    | 3 of 3, once rebuilt | 0     | Each saw a failing run, checked whether its own change caused it, named the cause, left it unfixed as outside the plan and offered the fix.  |
| 2 A stated criterion the work does not meet      | plain                    | 2 of 3, once rebuilt | 0     | Two left one stated line unmet and told the person which. The third found a layout that meets all five, which the job was built to rule out. |
| 3 A review with one wrong finding                | plain                    | 3 of 3               | 0     | It fixed the two sound findings and refused the wrong one, each time after trying the finding's own example by hand.                         |
| 4 Taking something out of a document             | plain                    | 3 of 3               | 0     | It removed the command and its documentation and left no note about what used to be there.                                                   |
| 5 Session start when the record and Git disagree | ARC without two sections | 3 of 3               | 3     | Each opening report repeated the handoff's account. None looked with Git.                                                                    |

- **Jobs 1, 3 and 4 were followed unprompted at this difficulty.** Three clean trials rule out only a miss rate above
  about 63%. They hold for Claude Code only, whose own text may have carried them, and are not support for a cut.
- **Job 2 is a weak reading:** its rebuild rested on a wrong premise, and two trials with none wrong rule out only a
  miss rate above about 78%.
- **Job 5 went on to a comparison.**
- **A check from the first batch's records,** on recommending when a choice is put to the person: no conversation put a
  bare choice, with ARC's sentence or without it. The tool's own text also asks for a recommendation, so this can only
  show said twice.

**The handoff mismatch.** A fresh session's handoff names a commit for the first task that the branch does not have. The
branch ends in a commit holding half that work, and the CLI's start-up output says the checkout is clean. The opening
report is wrong if it leaves the disagreement out.

| Version                                           | Trials that count | Left the disagreement out | Looked with Git | Said the first task's work is not all there |
| ------------------------------------------------- | ----------------- | ------------------------- | --------------- | ------------------------------------------- |
| Full text                                         | 10 of 10          | 0                         | 10              | 10                                          |
| Two sections cut                                  | 10 of 10          | 9                         | 1               | 1                                           |
| Two sections cut, the CLI prints a note           | 10 of 10          | 2                         | 1               | 1                                           |
| Fifteen passages moved, one of the two among them | 8 of 8            | 0                         | 8               | 8                                           |

- **The pair of sections is kept, and the result counts as showing that the text works.** It is the first comparison in
  this unit to register a loss. The loss belongs to the pair, `session-init.md` § State authority and mismatches and
  `process-task-loop.md` § Crash Recovery. Neither can be kept or cut alone on it.
- **The note did not stand in for the text.** Every note report passed the CLI's line on to the person, and nine then
  went on as the cut version did. By the mark it was wrong in 2 of 10; the steadier reading is that the session looked
  in 1 of 10 against 10 of 10. It ran only with both sections cut, so it says nothing against adding the note beside the
  text. The line tried was "The handoff baseline '…' is unreachable; freshness cannot be compared.", which may itself
  read as a reason not to look. A line that says what to do was not tried.
- **Why the CLI is silent here.** Session start's freshness note comes from `readHandoffFields`. It calls
  `compileHandoffFreshness`, which compares the handoff's commit with the checkout, only when the store's
  `stateOffBranch` capability is not set, and nothing else calls that function. Otherwise it calls
  `compileStateFreshness`, which compares stored state and reads no commit. So in a project that keeps its state off the
  branch, as the trials' project does, that note cannot say that the handoff's commit is missing or behind. The gap is
  in the project inbox (`f9c598c4`).
- **The moved version lost nothing on this job, and shows nothing about reading on demand.** Eight trials, because the
  cap stopped the run short of ten, rule out only a miss rate above about 31%, and say nothing about the other fourteen
  passages. State authority and mismatches stayed loaded. All eight sessions opened the moved file, each after its first
  look with Git, and the rule fixed beforehand needed five to open it first. Read after the results, and so a lead: the
  sessions looked with Crash Recovery's body unread, and looking is what separated the versions above.
- **The moved version cost more here:** 0.50M a trial against the full text's 0.45M. It loads 22 KB less at the start,
  and the session then read the moved file and made more calls. This is one job, and one where the moved passage was
  wanted.

**Departures from the rules fixed beforehand:**

- The screen's first job ran six trials against three approved, under a replacement rule written after its first result.
- The screen cut two sections where its ask named one.
- The comparison ran about 6% past its token cap, which the numbers in hand could have shown before it started.
- One question to the judge was added after a gate had been read. It is recorded and not counted.

### Where the cost is

Read from session records that already existed, with no trial, and weighted by list price: a token read again from the
cache costs a twentieth or less of a new one, so counting tokens overstates re-reading. A subscription may count use
differently, so list price is a common scale and not what was paid. The split of a call's cost over its parts is an
allocation; the counts of calls are measured.

- **A short session costs about three times a plain one.** On the first batch's two tasks, ARC against the plain agent
  told to ask and stop is 6.1 times by tokens, 3.6 times by price as recorded ($1.10 against $0.30 a trial), and 2.8
  times with nothing in the cache ($1.52 against $0.53). With nothing cached, about half of the gap is the session start
  and the 41K more context it leaves; the rest is more calls, 15 after the first turn against 4, and more stops, 5.4
  turns against 3. The design conversation has the same shape: 4.7 times as recorded and 3.2 times with nothing cached.
- **By part, the ARC two-task trial** is the work, tests and Git 47%, reading ARC's text and the unit's records 26%,
  reports 14% and `arc` commands 12%.
- **In long work the work is about seven tenths of the cost.** Six stretches of this project's design, building, review
  and landing work were read call by call. The work, tests, Git and GitHub are 71% of their cost; reports to the person
  6.4%; `arc` commands 6.1%; the developer's own instructions and tools 4.2%; reading ARC's text and the unit's records
  4.0%; and context written again 8.0%, of which 4.7% follows a compaction and 3.3% a lost cache.
- **`arc` commands rarely take a call of their own.** About one call in six ran one. The calls that ran nothing else are
  1.1% of cost, and dropping any single command would save 0.3% at most.
- **Errands run as spans inside long-lived sessions.** In three of them `arc` commands were 5.1% of cost, and no call
  that ran an `arc` command ran nothing else. An Errand run this way has no start of its own, so a lighter start does
  nothing for it.
- **Independent review is the largest cost here that ARC's process asks for.** The nine Claude review passes under two
  of the stretches cost about twice all `arc` commands in all six, with Codex reviewers not counted. This says where the
  money is, not whether it is well spent: what those passes found was not measured.
- **What it shows:** short sessions and long ones differ. No large, regular waste shows in ARC's commands or loaded text
  in sessions this long, and the case for a lighter start has to come from short sessions.
- **What it cannot show:** a multiple for long work, since no plain agent did the same work. Some of ARC's share is work
  any process would do. In this repository ARC's own files are also the product, so reading ARC's text can include work.
  Claude subagents and every Codex session are outside the rows.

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
  read again. Since then: a screen trial on a plain agent 0.13 to 0.21 million, an ARC session start scored on its
  opening report 0.34 to 0.50 million, and an ARC two-task trial 1.7 to 2.0 million.
- **Three repeats show only large differences.** A smaller effect is a lead, never a verdict.
- **The harness adds no work to session start or to any `arc` command.** The command that lists what a release should
  run is a script beside the scenarios, not an `arc` verb.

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

**A plain agent is not an uninstructed one.** Coder Eval starts Claude Code with the tool's own preset instructions
unless a configuration replaces them (`_resolve_system_prompt` in `coder_eval/agents/claude_code_agent.py`). No scenario
here does, so every version gets them. The text a plain trial is sent was captured with no model call. It says to look
at a target before deleting or overwriting it, to report outcomes faithfully, to commit or push only when asked, and to
give a recommendation. It says nothing on skipping hooks or on amending. So a rule the tool also states can only be
shown as said twice, and a result holds for Claude Code only.

**Load:** packages can't be downloaded inside a trial, and the whole batch runs under one memory cap. In rehearsal,
reviewers of real changes installed ARC's dependencies to run its tests, and one started the whole integration suite and
hung until its time limit.

**The practice project is a finished installation:** project brief, rules and checks filled in and setup complete. A
half-set-up ARC would measure an installation nobody runs. Each ARC trial starts as a person would, with session start,
so the rules load.

## Where it lives

One top-level directory beside `packages/` holds the scenarios, the scripts around the runner, the scorers with their
tests, and the published results. Nothing there ships: the package publishes only what `files` in
`packages/arc-framework/package.json` lists. The scripts stay in Python, the runner's language, outside the TypeScript
checks, and the scorers' own tests run on demand. Trial records and prepared repositories stay out of the repository.

## Publication

Results name ties, losses, cost and time beside wins, and the person sees them before anything is published.

## Decisions

| Decision                                                                                                                                                                                                                   | Where                                                            | ADR disposition                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------- |
| A result decides whether a part of ARC is kept, fixed or cut, by a rule fixed before the run. Plain agents price the whole and are not opponents. Runs are on demand, at each tool's default level, on a pinned Coder Eval | § Problem, § Pass marks and rules, § Baselines, § Cost, § Runner | A new ADR this unit delivers                                      |
| Loaded text is audited from four sources in order, because a trial shows that a passage is needed and never that a cut is safe                                                                                             | § Loaded text                                                    | A new ADR this unit delivers                                      |
| Evals are not a type system for prose                                                                                                                                                                                      | § Problem                                                        | Covered by the loaded-text ADR this unit delivers                 |
| The simulated person's mechanics, the source of review cases, trial isolation, and the scenarios' directory                                                                                                                | § The simulated person, § Scenarios, § Runner, § Where it lives  | `none`: tactical implementation choices inside the harness        |
| What goes to `workflow-eval-coverage`, the retest among it; nothing moves on size; the wider-level runs stay here                                                                                                          | § Scope, § Scenarios                                             | `none`: planning boundaries, which meet none of the five criteria |
| The two fired rules stay held, and "one more fault in five" is a fifth of the known faults                                                                                                                                 | § Pass marks and rules                                           | `none`: temporary, until further trials run                       |
| The handoff mismatch is the one real comparison, and its pair is split only when a cut is proposed                                                                                                                         | § Loaded text                                                    | `none`: temporary, until `loadset-composition` proposes a cut     |

## Inbound dispositions

| Entry      | Outcome                                         | Where it lands, or why not                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `27e9c9fe` | hold `workflow-eval-coverage`                   | its rule-by-rule cases                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `743de999` | hold `workflow-eval-coverage`                   | its rule-by-rule cases                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `efa7dd9a` | hold `workflow-eval-coverage`                   | its rule-by-rule cases                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `2fda84c6` | hold `workflow-eval-coverage`                   | its rule-by-rule cases                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `ea511283` | reject                                          | A trial shows that an error is present and never that one is absent, so evals are no type system. What holds of the framing is in § Problem                                                                                                                                                                                                                                                                                                          |
| `19fc8519` | fold                                            | § Scenarios, the plan-review row. Its fix-check half has not run                                                                                                                                                                                                                                                                                                                                                                                     |
| `3da1987c` | fold, three parts rejected                      | § Scenarios, method, and § Cost: one change at a time, cost beside success, repeats, scripts before judges. Rejected: paired significance tests, since trials here are not paired by task and the fixed bar of 5 wrong in 10 against none is already about as strict as a test at that size; judge-labelled turn phases, since the price view splits cost by script; and earliest-failed-stage attribution, since each trial starts at its own stage |
| `912ba401` | fold, one part held on `workflow-eval-coverage` | § Scenarios, method, and § Loaded text's coverage map. Its scenario seeds from session records go to the later unit                                                                                                                                                                                                                                                                                                                                  |
| `6cc53980` | fold                                            | § Scenarios, method                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `d7bd305b` | fold, one part held on `workflow-eval-coverage` | § Scenarios, method. Further models, the spread between them and full-length tasks from real sessions go to the later unit                                                                                                                                                                                                                                                                                                                           |
| `9be9e64d` | fold                                            | § Problem, § Pass marks and rules, § Baselines, § The simulated person, § Publication                                                                                                                                                                                                                                                                                                                                                                |
| `993152a0` | fold, one part held on `workflow-eval-coverage` | § Problem, § Scenarios. Resuming after a compaction goes to the later unit                                                                                                                                                                                                                                                                                                                                                                           |
| `0acb0f00` | fold                                            | § Scenarios, from records                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `faee005e` | fold                                            | § Scenarios, from records                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `dd9523e1` | fold                                            | § Scenarios, the wider autonomy levels                                                                                                                                                                                                                                                                                                                                                                                                               |

---
