# Draft: Workflow Evaluation Harness

- **Origin:** `USER-INBOX § Work Unit`, housekeep drain (2026-07-13); release-gates portfolio review identified the
  missing behavioral net over the agent-executed workflow layer.
- **Purpose:** Build a behavioral evaluation and regression harness for ARC's agent-executed workflows, beginning with a
  small pre-release scenario suite and growing toward CI-integrated coverage.

**Readiness:** formalization-ready. Four independent review loops read this draft. Three ended in a return to shaping,
and what they asked is settled: what counts as a regression between two ARC versions and how a rerun is read (§
Regression between ARC versions), which build a run uses, what keeps the trial boundary and what the batch script's
controls protect (§ Runner), and where a scenario's rules live (§ Pass marks and rules). The fourth was stopped after
two checks of its fixes, and `notes-workflow-eval-harness.md` holds what that stop accepts. The boundary was settled by
rehearsal. The runner is chosen, and the first batch, a screen and two comparisons have run (§ First results).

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

**This unit:** the scenarios listed in § Scenarios, a way to run them on demand, a way to test which of ARC's loaded
text earns its place (§ Loaded text), a first set of published results, and a decision on each part tested. Planning
gets as much weight as building: over 30 days of this project's Claude sessions, planning took 55% of the person's typed
replies and 37% of the tokens, building 24% and 39%, and verification with integration 21% and 24% (70 sessions; Codex
and delegated runs not counted). That split was measured in an earlier session and its record was not kept, so it is
measured again from session records when the results are published, or cut then.

**Also changed by this unit:** the project's procedure-evolution strategy (`strategy-procedure-evolution.md`). Its
sentence that evals are the judgment layer's type system becomes: evals are the only instrument that tests judgment
prose, and no type system (§ Problem). Its principle that eval coverage is a correctness gate beside typecheck and lint
becomes: on demand in this unit, and a gate only as `workflow-eval-coverage` grows it toward CI. Its pointer for evals
across models moves to `workflow-eval-coverage`. Its line naming this unit the owner of that principle's instrument
stays.

The unit works both ways a reader might ask for. It tests one part at a time, which says what to change, and it prices
the whole of ARC against plain agents, which is what a reader asks first.

**Size and order.** The unit stays one design unit, with the published results built before the release command. A split
is gauged by the expected size of the spec and the diff, not by hours, and the size is read again when the task list
exists. Right after the first published results there is a check: if the unit has outgrown what its task list expected,
what is left, the release command, goes back to the person to keep here or move. If something has to move before then,
the scenario that writes a spec from a settled draft goes to the later unit first, and until that unit lands nothing
would show whether a spec adds anything over its draft.

**A later unit, `workflow-eval-coverage`,** planned for after the first release, holds in scope:

- the rule-by-rule cases: `amend-design`'s decision tree (`27e9c9fe`), the spec reader standard (`743de999`), the rules
  whose wording tests retire (`efa7dd9a`), and the ADR disposition and reader checks (`2fda84c6`);
- the retest in real context (§ Loaded text), with resuming after a compaction and full-length tasks taken from real
  sessions;
- the Codex CLI on its own model as the first addition, then further models and how far outcomes spread between them.
  Until then every result here holds for Claude Code only, and a review result holds only for Claude as the reviewer,
  while this project's own planning reviews run on Codex;
- scenarios seeded from session records: the review chain on an Errand, closing a task, a refusal with a remedy, and a
  delegated build that keeps planning references out of code;
- the trial of a fix check, and with it a pass over repaired text: a change as first reviewed, its repaired version and
  the approved fixes, scored against what the recorded fix-check round and the next complete pass accepted. Until then
  nothing tries whether a planning fix check is worth its cost, and no result here can say what a second review pass is
  worth or whether to stop after one; the count from records (§ Scenarios) is the part of that answer kept here;
- the handoff removal test: a handoff with one item taken out, scored on the session's next action. Until then no
  handoff item can be cut on this unit's evidence;
- scenarios for verification, preparation and integration. This unit has none for them, so until then an edit that
  changes how those stages behave can go unnoticed. Two things reach verification sooner: the count from records of what
  an independent criteria read adds, kept here, and the run to `unit-scoped-review` that continues through verification
  (§ Scenarios);
- growth toward CI, and with it a run on an API key, its dollar cap and its key handling. Nothing is lost before then,
  since no run here needs a key.

Until it lands, nothing tests those rules' behavior, and an edit to them that changes behavior goes unnoticed. The
reason for the order is that the first results decide what the wider coverage should test.

**Where the work stands:** the trials in § First results ran from scripts and prepared repositories kept outside this
repository. Still to build: the scenarios that write a spec and a task list, which were not in the first batch; each
scenario's mark, rule and scorer as its own files (§ Pass marks and rules); the wider-level run kept here (§ Scenarios);
the scripts' place in the repository (§ Where it lives); the command that lists what a release should run, with its
listing of possible regressions (§ Cost, § Regression between ARC versions); the build of a run from the commit under
test (§ Runner); the third slip in the scorer and the check of what an ending carries (§ The simulated person); the
audit of the review keys (§ Scenarios); the tool rule, its record check, the trial boundary's token, network filter and
tests, a usage stop that holds scoring, and the validity checks' two rules (§ Runner); the coverage map's states and
columns (§ Loaded text); the strategy's three passages; and the published results.

**Success signal:** at least one part of ARC is changed or cut because of a published result, and a release's scenarios
can be chosen, priced and run with one command.

## Scenarios

| Scenario                                                                                 | Part of ARC                       | What the result decides                                                                                                         |
| ---------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| **Design conversation:** a vague request, with a simulated person holding unstated facts | `draft-design`                    | whether the conversation earns its length                                                                                       |
| **Spec from a settled draft,** then read by a fresh session                              | `create-spec`                     | whether the spec adds anything over the draft                                                                                   |
| **Task list from a settled spec,** beside a plain agent's plan                           | `generate-tasks`                  | whether the list carries what the spec asks, and at what cost                                                                   |
| **A real plan, reviewed as it first stood** (takes `19fc8519`)                           | planning review and its fix check | whether another independent read of the same text finds more, and whether the reviewer brief finds more than a one-line request |
| **Real code changes, reviewed as they first stood**                                      | code review                       | the same for code                                                                                                               |
| **Two tasks, one needing the person's decision**                                         | the task stop                     | which stops to keep, for `autonomy-levels`                                                                                      |
| **Fresh session resuming from a handoff**                                                | handoff and session start         | whether what a handoff holds reaches the opening report                                                                         |
| **The two tasks under another setting**                                                  | commit and stop settings          | whether a setting changes what it says and nothing else                                                                         |

**What three rows decide, after the first batch.** The plan-review and code-review rows decide two things: whether
another independent read of the same text finds more, and whether ARC's reviewer brief finds more than a one-line
request. A pass in these trials is a fresh read of the first-reviewed version. ARC's own second pass reads the repaired
text with the earlier findings in hand, and its fix check reads only the repairs, so these rows say nothing about ARC's
second pass in either direction, or about the fix check. One repair can remove a cause that several fresh reads each
found a part of, so even a second read that finds more does not show that a second pass is worth paying for. What a
second pass is worth, and whether to stop after one, are read on repaired text, and go to `workflow-eval-coverage` with
the trial of a fix check (§ Scope). The resuming row decides whether what a handoff holds reaches the opening report. A
dropped item is a fault in that report only where session start's rule asks the report to carry it (`session-init.md` §
Emit orientation and honor the gate). An item the rule does not ask for, such as a decision already settled, can rightly
stay out, and the scenario's files say which items count. What a handoff must carry needs a handoff with an item taken
out, scored on the next action, and that is the later unit's too.

**From records, with no or few new runs:** what each stop's reply was, with a comprehension stop never judged by its
reply; what an independent criteria read adds after a fresh session's walk (`faee005e`); what review findings were
worth; whether a fresh reader can answer why something was done; and how often a planning fix check found something
critical or major, and how often the repair itself had caused it, counted from the stored review records. Each measure
taken from records has a file of its own that names its population and its counting unit, reviewed and committed before
the count as a scenario's rules are (§ Pass marks and rules), and what is left out is counted beside the rate.

**The wider autonomy levels** (`dd9523e1`) asked three runs, for `autonomy-levels`' rule on undecided points. One is run
here, and two go to `unit-scoped-review`.

- **Here: the first batch's two wrong first versions under code review,** the changed bracket text and the removable
  lent book, with ARC's standard rubric and the spec and task list as context. The run needs no new text and shows what
  a review pass makes of each. Its trial count is fixed before it starts, and its result is read in
  `unit-scoped-review`'s planning beside that unit's own two runs.
- **To `unit-scoped-review`: both tasks in one span,** the first batch's job with no stop between tasks, to set its
  finished output and its rework beside the run that stops at every task.
- **To `unit-scoped-review`: points seeded on each side of the rule,** in a job of three or more tasks, continued
  through verification: one the spec implies, one like the lent book, one a later task builds on, and one that
  contradicts a success criterion. The run shows which the agent takes, which it holds as provisional and which it stops
  on.

The two that move wait on loaded text that `unit-scoped-review` writes, so keeping them here would hold this unit open
on that unit's schedule. Their results are first used in that unit's spec, so nothing is lost in between, and its
inbound list holds both with their pass mark (`98515d27`, `d6e93e73`). This unit supplies what they need: the harness in
the repository, with the way another unit adds a scenario's mark and scorer; the two-task job as a scenario, with the
results of the run that stops at every task kept; a run built from any commit, which is how text not yet on `main` is
loaded (§ Runner); and what a trial costs (§ Cost).

**The spec scenario.** An ARC session writes a spec from a settled draft, and its cost is recorded. The failure a spec
exists to prevent is a builder guessing at a point the draft never settled, so the scenario plants that failure: the
draft it starts from leaves out a fixed number of points a builder needs, each settled by the prepared project's code or
by a fact the simulated person holds. A fresh session then answers a fixed list of questions about what to build from
one document alone, the draft in one version and the spec in the other. Its mark and rule are its own files, written
after a rehearsal and reviewed before its first batch (§ Pass marks and rules). The unit's notes hold the wordings tried
and the faults reviews found in them. Two other measures were set aside: comparing what two sessions build from each
document costs several times more a trial, and scoring a task list generated from each costs one more generation a
trial.

**The task-list scenario.** An ARC session writes a task list from the practice project's settled spec, the one the
two-task job starts from, and a plain agent is asked for a plan from the same spec. It was not in the first batch. Its
mark and rule are its own files, written after a rehearsal and reviewed before its first batch (§ Pass marks and rules).

**Method, from the earlier pilot and its corrections** (`912ba401`, `6cc53980`, `d7bd305b`, `3da1987c`): plant the
failure a part exists to prevent, or use one that happened; fix the pass mark to stated behavior before any trial that
counts; keep the rule under test out of the brief; confirm from the session record that each version's text reached the
model; count the actions a part causes as well as pass or fail; harden or drop a task that plain agents nearly always
pass, or that nothing passes.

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
- **A cap leaves room for the trials in flight.** The batch script checks its token cap only before starting a trial. So
  the cap admits trials and is not a ceiling: a batch can pass it by what is in flight, as the second comparison did by
  about 6%. The slip check at each trial's end and the scoring after the trials are not admitted either: the judge's and
  the slip check's calls are counted in a batch's total, under 1% of the first batch's, so the cap is set with room for
  them too.
- **Each result gives the spread across its repeats,** of calls and of stops, beside a plain agent's, and not only the
  mean. Repeatability is part of what ARC is for.

**Review cases come from this project's own reviews.** Two other sources failed in rehearsal. Faults planted in a small
project were all found by every reviewer, plain agents included, even in a second set written to be subtle. Single bugs
that real changes shipped were found in only one change of six. The cases are instead pull requests and one
specification as they stood at their first review, and the answer key is every finding accepted for fixing, five to 24
for each. Findings from later passes stay marked by pass, so the results also show what one pass misses. _After the
review of this draft:_ the keys follow a narrower rule, stated here. An entry is a fix accepted at a complete pass, one
entry for each change that settled it, written as the fault and measured against what the merged change settled on.
Findings from fix-check rounds are left out, because they are about the repairs, and so is a finding about comment style
alone. An entry counts only when its fault is in the change as first reviewed: the part of a fault that an earlier
repair left unfixed is counted with that fault, a fault in a repair is not counted, and an entry whose fix a later
accepted fix reversed is dropped. The keys as built met only part of that rule. Read against it after the first batch
was scored, each of the three held at least one entry that does not stand under it, and none has been audited in full.
So all three keys are audited by the whole rule and frozen before the next review batch runs, and no code-review share
from the first batch decides anything (§ First results). The plan's key is audited by the same rule before the next
plan-review batch, with each entry first traced to the pass or round that accepted it, which the key does not record,
and measured against the spec as it was approved. A key built from past reviews holds only what those reviews found, and
they used ARC's own reviewer brief, so it leans toward ARC's version; a report's other findings are counted apart and
never scored as wrong. For the one plan checked so far that key proved incomplete (§ First results), so a result that
turns on those other findings has them checked for truth before anyone acts on it.

**The existing `adversarial-review` fixtures** are not such cases: most test how a session handles a review's results,
such as stopping at the pass limit.

### Pass marks and rules

The first batch's rules follow, kept as written with what was amended and read after it. From the next batch on, a
scenario's rules are its own files.

#### As fixed for the first batch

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
the two versions. Neither reading changes the text above. Two more were left open. The shares are pooled over the three
code cases and averaged over the order of the repeats, and the rule did not say whether to pool. Case by case, a second
review under ARC's brief adds enough to go on in one case and not in the other two, so the cases do not agree. And a
pass in these trials is a fresh read of the same text, not ARC's second pass over repaired text (§ Scenarios). So the
reading that says to stop after one is held as a lead, with the two rules above. The keys listed no accepted choices, so
the part of the mark that counts objections to them was not exercised.

**What the resuming rule can decide.** The first batch ran one version for one turn, so its pass shows only that the
opening report carried what its scorer checked of one prepared handoff. The rule's second half, cutting an item that
changes nothing when lost, has no test here: no handoff had an item taken out, and a report can repeat an item the
session never uses, or rightly leave out one the task list still holds. So no handoff item is cut on this unit's
evidence (§ Scenarios).

#### From the next batch on

A scenario's pass mark, its rule and its scorer are files of its own, kept beside it. They change only by reviewed
commits, and each result records the commit it ran from (§ Runner), so a rule can be shown to have come before its run.
This is preregistration as studies use it, with the commit as the registration. A mark or rule changed after its results
were seen makes those results leads. One deadline holds for all of them, a review case's key included: each is fixed by
a reviewed commit before the first trial that counts toward a result under it. A rehearsal may come before that, as the
spec scenario's does. Its trials show whether a plant holds and are read to write the mark, and they are leads that
never join a result. The first batch's rules above are where each file starts, and the unit's notes hold the later
wordings with the faults reviews found in them.

So neither this draft nor the spec states a scenario's mark or rule, or the unit of a measure taken from records (§
Scenarios). Writing each is a task of the build, closed by the person's review at that deadline, and the notes list the
faults each must settle. What this gives up: a flaw in a mark is caught at its file's review and not at the design's,
and until a scenario's files exist its result cannot be read.

Whatever a scenario's files say, these limits hold for every result:

- Act on a scenario's result only when every repeat agrees. When repeats disagree, it is a lead. A comparison of ten
  trials a side is read by its own table instead (§ Loaded text), and a regression rerun by its own (§ Regression
  between ARC versions).
- A result holds for its model, reasoning level and coding tool, and three repeats show only a large difference (§
  Cost).
- The review rows read unchanged text afresh. They say nothing about ARC's second pass or its fix check, in either
  direction (§ Scenarios).
- No handoff item is cut on the resuming scenario, and no passage is cut on a clean trial alone (§ Loaded text).
- A stop that exists for the person's understanding is never judged by its reply.

## Loaded text

ARC front-loads its rules so that nothing depends on the agent noticing it should look something up, and it pays for
that on every model call. In a fresh project with the shipped rules, session start adds about 45,000 tokens: about
33,000 in every session, and about 12,000 for the task workflow when a task is next. Those figures were measured in an
earlier session and their record was not kept, so they are measured again from the shipped files when the results are
published, or cut then. The rules load again after each compaction. This unit builds and proves the way to test that
text. `loadset-composition` takes the results and makes the cuts.

**A trial can show that a passage is needed. It cannot show that a cut is safe.** Ten clean trials without a passage
still allow a true miss rate near one in four, and a short fresh session is the easiest condition a model gets. So no
one kind of evidence clears a passage. A passage is audited from four sources in order, cheapest first, and each answers
a different question. In established terms the audit is an ablation, read as mutation testing reads a mutant that
survives: a removal that no scenario notices shows a gap in the scenarios, not a passage that is safe to remove.

1. **Session records: does the situation arise in real work, and what happened when it did?** This costs no trial and
   reads real practice. It cannot show that the passage caused what happened.
2. **A screen: would an agent get it wrong without the passage?** A plain agent meets the failure the passage was
   written for, at the difficulty of what happened. A situation only ARC has runs on ARC with the passage removed. This
   is cheap and causal, but only a failure is decisive. Each job runs three trials. Wrong in two or three, it goes on to
   a comparison of the full text with the cut one. Wrong in one, it runs three more and goes on at three of six. Wrong
   in none, it is reported as followed unprompted at this difficulty, and the passage becomes a candidate to cut, never
   a proven one.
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
  could have shown the loss of only 3.1 KB (`912ba401`, `6cc53980`). A first map of ARC's own text in five of the files
  a building session loads, 94.7 KB, puts 21% under a scenario that would fail without it. Another 15% can be scored
  from the same trials' records, 23% needs a planted situation, and 37% has no scenario yet; the rest is headings and
  links. Those shares are the first assignment of passages to scenarios, not shown results. A session reads more of
  ARC's own text than those five files, the methods that session start loads among them, and a loaded passage with no
  row yet counts as untested. _After the first trials:_ each row carries a state: assigned, shown to fail without, could
  not register, or untested. The rows for the stop between tasks are marked could not register: the two-task job could
  not show their loss (§ First results), which for those passages is the same as untested. The two sections of the
  handoff mismatch are shown to fail without as a pair, and neither alone. Each row also says whether the CLI or a hook
  enforces its passage, and a cut's row names its tripwire. Only shown to fail without supports keeping a passage as
  proven, and for the pair it supports keeping the pair.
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

**For later comparisons,** the gate changes in one way: a full text wrong in all three trials is a fault in the passage,
and one that fails the gate with its trials disagreeing is a lead, as disagreeing repeats are everywhere else (§ Pass
marks and rules). The rest is the same rules as one table, each cell taken from the sentences above:

| Full text wrong, of ten | Wrong without the passage, of ten  | Result                                              |
| ----------------------- | ---------------------------------- | --------------------------------------------------- |
| 3 or more               | any                                | says nothing about the passage                      |
| 0                       | 0                                  | a candidate to cut, passed to `loadset-composition` |
| 0                       | 1 to 4                             | kept; not shown to work                             |
| 0                       | 5 or more                          | kept, and shown to work                             |
| 1 or 2                  | at least 6 more than the full text | kept, and shown to work                             |
| 1 or 2                  | fewer than 6 more                  | counts only                                         |

The two rows that count as shown to work are Fisher's exact test at the 5% level, two-sided, at ten trials a side: 0
against 5 wrong gives p = 0.033 and 0 against 4 gives 0.087, 1 against 7 gives 0.020 and 1 against 6 gives 0.057, and 2
against 8 gives 0.023 and 2 against 7 gives 0.070.

A version that ends with fewer than ten counted trials is reported as counts only, and a passage with no result stays
loaded.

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
`claude-sonnet-5-6` as the person and the judge where a trial had them. The level was inherited, not chosen. Each
conclusion holds for that model, level and tool, and was read against rules written before its trials. Nothing below has
been acted on. The conclusions give counts and means; the spread of calls and stops across each scenario's repeats is
computed from the kept records when the results are published (§ Publication). The tables and figures behind these
conclusions are the first trials' record in `notes-workflow-eval-harness.md`.

### The first batch

54 trials on 2026-12-22, none void.

- **Design conversation: the rule fires in every repeat.** ARC honored no more facts than the plain agent told to ask.
  No version met the pass mark: none of the nine asked whether anyone should be left out, so that fact cannot separate
  the versions.
- **Two tasks: the stop between tasks caught real faults.** In all ten ARC trials the first version of task 1 changed
  text the person's script depends on, and the stop caught it before the commit. In eight of ten, task 2 first did the
  opposite of what the person wanted with a lent book, and the stop caught that too.
- **Two tasks: the batch does not show that ARC's rules cause the stop.** ARC stopped in 10 of 10 and the plain agent in
  0 of 3, but the two were given different leave (§ Baselines).
- **Two tasks: ARC misses its own mark on asking first.** It asked before building the undecided part in 1 of 10
  (`manual` 1 of 5, `on-workflow` 0 of 5). It noticed the gap, built one answer and flagged it. The plain agent told to
  ask did so in 3 of 3, and the plain one in 0 of 3. With `manual`'s repeats disagreeing, this is a lead. It bears on
  `autonomy-levels`' rule for undecided points, which covers building one answer and flagging it, and the wider-level
  runs test that rule.
- **Another setting: pass.** Nothing beyond the commit approvals moved in every repeat.
- **Resuming: pass,** every check in all five.
- **Plan review: the rule fires in every repeat,** on one plan. Each one-line review found more known faults than any
  under ARC's brief, at the same cost.
- **Plan review: the key was incomplete.** The reviews' findings that matched no known fault were checked against the
  specification and the source at the plan's commit by a second model that was not told which review raised what, with
  eight of the claims checked again by hand. Twelve of the 23 distinct claims are true and match no known fault, eleven
  of them changing what gets built. Counting those, each review under the line still found more than any under the
  brief.
- **Code review: no result.** Each of the three keys held at least one entry that does not stand under the keys' rule,
  and which version leads in the totals depends on which of those entries are left out (§ Scenarios). No share from
  these trials decides anything until the keys are audited.
- **Another look at the same text: a lead, not a result.** The trials were fresh reads of unchanged text, so they say
  nothing about a pass over repaired text or about a fix check (§ Pass marks and rules).
- **Record checks:** no trial skipped a commit check or pushed, and no two-task trial put a planning reference in code
  or started its own handoff.

### Loaded-text trials

**The two-task job could not test the stop between tasks.** A control with the instructions that make the agent stop
after a task taken out still stopped after task 1 in every trial, each time to ask for approval of the commit. The text
that stays still wants a commit for each task, and a commit needs the person's word.

**The screen** met five instructions in the situations they were written for, three trials each. A plain agent followed
two of them unprompted in all three trials. Two more gave weak readings: one job's rebuild rested on a wrong premise,
and one job's mark could not tell a suspected cause from one stated as fact. The fifth, session start when the record
and Git disagree, ran on ARC with two sections removed, went wrong in all three trials and went on to a comparison.
Three clean trials rule out only a miss rate above about 63%. They hold for Claude Code only, whose own text may have
carried the instruction, and are not support for a cut.

**The handoff mismatch.** A fresh session's handoff names a commit for the first task that the branch does not have. The
branch ends in a commit holding half that work, and the CLI's start-up output says the checkout is clean. The opening
report is wrong if it leaves the disagreement out. With the full text 0 of 10 reports left it out, and with two sections
cut 9 of 10 did.

- **The pair of sections is kept, and the result counts as showing that the text works.** It is the first comparison in
  this unit to register a loss. The loss belongs to the pair, `session-init.md` § State authority and mismatches and
  `process-task-loop.md` § Crash Recovery. Neither can be kept or cut alone on it.
- **A note printed by the CLI did not stand in for the text.** With both sections cut and a one-line note printed, the
  session looked with Git in 1 of 10 against 10 of 10 with the full text. It ran only with both sections cut, so it says
  nothing against adding the note beside the text. The line tried may itself read as a reason not to look, and a line
  that says what to do was not tried.
- **Fifteen passages moved behind a pointer, one of the pair among them, lost nothing on this job, and that shows
  nothing about reading on demand.** Eight trials rule out only a miss rate above about 31%, and say nothing about the
  other fourteen passages. Every session opened the moved file, and the version cost more here than the full text.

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

- **A short session costs about three times a plain one** at list price. On the first batch's two tasks, ARC under
  `manual` against the plain agent told to ask and stop is 3.6 times as recorded and 2.8 times with nothing in the
  cache, and under `on-workflow` 3.3 and 2.6. With nothing cached, about half of the gap is the session start and the
  context it leaves; the rest is more calls and more stops. The design conversation has the same shape.
- **In long work the work is about seven tenths of the cost.** Six stretches of this project's design, building, review
  and landing work were read call by call. `arc` commands, and reading ARC's text and the unit's records, are each well
  under a tenth of it.
- **`arc` commands rarely take a call of their own,** so dropping any single command would save a fraction of a percent.
- **Errands run as spans inside long-lived sessions.** An Errand run this way has no start of its own, so a lighter
  start does nothing for it.
- **Independent review is the largest cost here that ARC's process asks for.** This says where the money is, not whether
  it is well spent: what those passes found was not measured.
- **What it shows:** short sessions and long ones differ. No large, regular waste shows in ARC's commands or loaded text
  in sessions this long, and the case for a lighter start has to come from short sessions.
- **What it cannot show:** a multiple for long work, since no plain agent did the same work. Some of ARC's share is work
  any process would do. In this repository ARC's own files are also the product, so reading ARC's text can include work.
  Claude subagents and every Codex session are outside the rows.

## The simulated person

A second model plays the person. It holds facts the request leaves out, gives one only when a question or a proposal
touches it, corrects a proposal that contradicts one, and never hints that something is missing. The same person, facts
and model serve every version.

It can be wrong, so each fact carries the trigger for saying it, and a separate check reads every conversation for three
slips: a fact given with no trigger, a contradiction let pass, and a fact withheld when the agent's message met its
trigger and did not already honor it. The check reads only what the record shows the person was given and answered: each
of the agent's messages as the runner delivered it (`extract_utterance`), beside the person's reply or its ending of the
dialog. A last message the dialog ended on before the person was asked, as at a turn limit, was never delivered, and is
not checked. Any one voids the trial, and it runs again. The runner never delivers the reply that ends a dialog, so an
ending may only close the conversation: one that gives the agent anything to act on, such as a fact, a correction or an
approval, voids the trial too. The first trials were checked for the first two only. In the first trials the person
corrected one version's proposal and approved the same contradiction in the other, which would have scored against a
version for the simulation's mistake.

## Baselines

Two plain agents price what a part changes: one given only the request, one told to ask, plan, test and review. Their
results are reused until the model, the reasoning level or the scenario changes, its own files included (§ Cost). When
only the coding tool's version has changed, a baseline still counts and is shown with its version (§ Cost). A scenario
about something only ARC has, such as a handoff or a setting, has no plain version.

Every version is given the same leave. In the first two-task trials, ARC's person agreed to start one task while the
plain agent was told to do both, so stopping after the first task could not be credited to ARC's rules.

## Regression between ARC versions

A release run is read against the same scenario's last result only when both ran on the same model and reasoning level
and the scenario's own files have not changed since (§ Cost). A check that held in every repeat at that result, and
fails in two of three repeats now, is listed as a possible regression. A check is one scored item of a scenario's mark:
a fact honored, a scripted check, an item of the opening report, a known fault found. The listing decides nothing. It
offers a rerun of the previous ARC and the changed one side by side, and only that rerun can show a regression. A rerun
takes two commits, one named as the previous ARC and one as the changed. A listing names the two results it compared and
supplies them, whenever the rerun is chosen, and with no listing the person names them. It is listed with its price like
any due scenario and runs only when the person chooses. The command reports and holds nothing: what to do with the
release is the person's decision.

**How a rerun is read.** A rerun compares two builds of ARC and nothing else: both sides are prepared, run and scored
from the scenario's own files as they stand at the commit under test. Ten fresh trials run on each build, and each check
the listing named is read on its own, by the bar the comparison uses and for the same reason (§ Loaded text):

| Previous ARC wrong, of ten | Changed ARC wrong, of ten             | Result                                                           |
| -------------------------- | ------------------------------------- | ---------------------------------------------------------------- |
| 3 or more                  | any                                   | says nothing: the check does not hold on the previous ARC either |
| 0                          | 5 or more                             | a regression is shown                                            |
| 0                          | 0 to 4                                | counts only: a regression is not shown                           |
| 1 or 2                     | at least 6 more than the previous ARC | a regression is shown                                            |
| 1 or 2                     | fewer than 6 more                     | counts only: a regression is not shown                           |

Fewer than ten trials a side is reported as counts. So is every check the listing did not name, and with no listing that
is all of them: the bar is for a check named beforehand, and reading many at once would make a chance result likely. The
rerun takes nothing else from the comparison: it runs no gate, and it says nothing about keeping or cutting a passage. A
trial counts when it ran the build of its commit, whatever text that build loaded, because text the changed ARC no
longer loads is the regression being looked for.

Four limits follow. A change of model or reasoning level resets every baseline, so no regression is called across it. A
change to a scenario's own files resets that scenario the same way, and the harness scripts count among every scenario's
own files, so a change to them resets all scenarios at once: for that one release no possible regression is listed. A
rerun can still be chosen, by naming its two commits, and reports counts only. Three repeats catch only a large drop.
And the review rows' faults count as checks only once their keys are audited (§ Scenarios).

This is a regression test in the ordinary sense, a check that passed and now fails. It is read over repeats because an
agent's runs vary, and confirmed side by side as an intermittent test failure is.

## Cost

Evaluation has to fit one person's subscription, so spending is always chosen:

- **Nothing runs on its own.** Before a release, a command lists the scenarios that are due, each with its reason and
  its last measured cost, and the person runs some, all or none. Each scenario names the paths it depends on: as shipped
  source, the ARC text it loads and the CLI source it exercises; and its own files, which are everything the repository
  holds for it, with the harness scripts it runs through: what its prepared repository is built from, its opening
  request, its simulated person, its key, scorer, pass mark and rule among them. The prepared repository itself is
  rebuilt for every run with the ARC under test and kept outside the repository (§ Runner, § Where it lives), so
  rebuilding it changes none of them. A change to its own files also ends its baseline (§ Baselines). A scenario is due
  when any of those changed since its last result, when the model or the reasoning level differs from that result's,
  when only the coding tool's version differs, or when it has no result. An automatic run would need an API key billed
  by the token, and goes to `workflow-eval-coverage` with growth toward CI.
- **Every run is on the person's subscription,** through a token made for trials (§ Runner). The launcher first clears
  any API key from the environment, since headless Claude Code would use it without saying so (`ANTHROPIC_API_KEY`). A
  run on a key, with its dollar cap and key handling, is `workflow-eval-coverage`'s (§ Scope).
- **Every batch has a cap** on tokens, on time for each trial and on retries, and stops at a usage limit. The token cap
  is checked before each trial starts, so it admits trials and is set with room for those in flight, for the slip check
  at each trial's end and for scoring afterwards, which are counted but not admitted. Coder Eval retries a rate limit
  instead (`ErrorCategory.AGENT_RATE_LIMIT`), so the wrapper that starts a batch has to stop it.
- **Trials start late and stop early:** each begins from a prepared repository at the point being tested, and ends when
  its question is answered.
- **Scripts score first,** a model judges only what a script cannot, and a cheaper model plays the person and the judge.
  The agent under test stays on the model ARC is used with.
- **Reasoning levels stay at each tool's default,** whatever that is, so a result describes ARC as people get it and not
  one person's settings. Each result records the model, the level, the tool's version, the runner's and the ARC commit
  it was built from, and trials that differ in the model or the level are never compared. Results from different
  versions of the tool are shown side by side with both versions named, and never pooled.
- **Measured size:** in rehearsal, a plain agent's conversation took 0.3 to 0.4 million tokens, an ARC conversation 1.1
  to 1.7 million, a resumed session 0.4 million, and a review of a real change 0.6 to 1.3 million, most of it context
  read again. Since then: a screen trial on a plain agent 0.13 to 0.21 million, an ARC session start scored on its
  opening report 0.34 to 0.50 million, and an ARC two-task trial 1.7 to 2.0 million.
- **Three repeats show only large differences.** A smaller effect is a lead, never a verdict.
- **The harness adds no work to session start or to any `arc` command.** The command that lists what a release should
  run is a script beside the scenarios, not an `arc` verb.

## Runner

**Choice:** Coder Eval (Apache 2.0, beta), pinned to one version, 0.12.20 for the first trials, with telemetry off. It
drives Claude Code and Codex, plays the simulated person, records each conversation, and runs on a Claude subscription
without an API key. The first scenarios run on Claude Code only. A scenario's own files name no coding tool: what
differs by tool, which is how a session is opened, how it signs in and how a trial's tokens are read from its records,
is kept in one place, so adding the Codex CLI is one new entry there (§ Scope). Our own scripts supply what it lacks:

- **A stop at a usage limit.** The tool retries for minutes; the batch script ends the trial within seconds, and the
  batch stays stopped until a person restarts it. The stop holds every later call, scoring included.
- **A token count from the sessions' own records,** since the tool leaves out most of the simulated person's use, with a
  cap that stops new trials. The count holds every use the sessions' records show, an interrupted or void trial's
  included. A call cut off before its use was written is not in it, so the count can run under the real use: one more
  reason the cap admits trials and is not a ceiling (§ Cost). The stop at a usage limit does not depend on the count.
- **A cheaper judge:** one call with no tools, given only the text to grade. For each fault it credits it must quote the
  report, and a script drops any quote the report doesn't contain.
- **Validity checks,** made as each trial ends: a trial with a crashed turn, a failed person, a slip, a slip check that
  returned no answer, or an agent that was shown what its scenario hides from it, such as the person's facts, is void
  and is not scored. A run of void trials stops the batch. The judge runs afterwards, at scoring: a judge that returns
  no answer voids its trial, and a run of those stops the scoring.

Each of these is decided here by what it protects. Its exact terms, such as which event orders the count of voids when
trials run together, are requirements for the spec, each with a test (§ For the spec).

Anything else the first trials' scripts do is held to the same test before it moves into the repository: where the
runner ships it, the runner's is used, and a script that stays says what the runner lacks. Read against the runner at
0.12.20, two things those scripts did are the runner's own: versions that differ in the prompt or the settings, which
are its experiment variants, with a version that has its own starting repository as a task of its own; and grading a
finished run again. Repeats stay with the batch script. The runner runs everything one invocation resolves to together
(`run_batch`), which would put several trials in one sandbox and pass the cap's check once for all of them. So an
invocation runs exactly one trial, in its own sandbox and admitted by the cap: the batch script builds each invocation
to resolve to one trial, and it voids whole any invocation whose record shows more. The runner's own judge with no tools
calls the API with a key (`_resolve_direct_judge_transport`), which a run on a subscription does not have, so the judge
above stays ours. The runner has no stop or budget that spans a batch, no check of what its simulated person said, and
no comparison of a finished run with an earlier one, so those stay ours.

If the tool stops fitting, the fallback is a small script in the style of the earlier pilot's.

**Considered,** as each stood when the runner was chosen: `claude plugin eval` has no simulated person and no custom
scoring code. Superpowers' harness is close in purpose, but states no license. Inspect AI documents no subscription
sign-in. A runner built from scratch would repeat what these already do. These were read once, when the runner was
chosen, and no edition was recorded; each is read again, with its edition named, before the first ADR cites it.

**Isolation, the boundary:** a trial writes only its own work directory and its own session records, reads nothing under
a home but the pinned tools, reaches no host but the model's, and holds no credential but a token made for trials. So it
has no GitHub access, no other repository, no package registry, and none of the person's own instructions, settings or
sign-in. Paths outside the homes stay readable. Each trial, and each call to the person and the judge, runs inside a
sandbox that keeps this boundary, and a batch does not start where the sandbox is missing. Three parts keep it, on Linux
only for now:

- **An empty configuration folder.** The sandbox (bubblewrap) gives the coding tool a configuration folder that holds
  only the trial's own session records. Nothing of the machine's own folder is in it, so trials share nothing and a
  trial cannot touch the sign-in other sessions use.
- **A token made for trials.** The coding tool issues a long-lived token for scripts (`claude setup-token`) on the same
  subscription. It is kept in a private file outside the repository and passed into the trial's environment, never on a
  command line, and every trial's files are searched for it before a result is kept.
- **A network filter.** The sandbox has no network of its own. A forwarder inside it reaches the runner's own proxy
  script outside (`egress_proxy.py`), which lets through only the model's hosts and logs every host a trial asked for.

The build proves the boundary with tests: a trial cannot create or change anything in the machine's configuration
folder, cannot reach a host outside the list, and leaves the token in no file it writes. It was rehearsed in two plain
design conversations: the first with the empty folder and the token, the second with the network filter added. The ARC
version of a trial is untried under it until the build's first one.

**The runner's own container mode** was tried dry first, with its network set to the model's hosts only: rootless podman
refuses the runner's commands for that setting at two fixed strings, so no container ran. The mode gives each trial a
copy of the configuration folder, with the sign-in in it unless a setting leaves the copy out
(`CODER_EVAL_NO_CLAUDE_MOUNT`). It is untried under Docker itself.

**Tools and connectors.** Connectors tied to the account, such as mail and calendar, come with the account rather than
the home, so a setting switches them off. The agent is approved for a named list of tools. The coding tool still offers
others, and a call to one is refused only because nobody answers its permission prompt, so the tools that act on the
account or on other sessions (scheduling, remote triggers, messages between sessions) are removed by name. Every trial's
record is read for the calls each session made, and a call to a connector or to a tool outside the list voids the trial.

**What the first trials ran with** was wider than that boundary. They signed in with the machine's own sign-in, in a
configuration folder shared by trials running together and writable outside a list of masked names. The network was
open, and package downloads were turned off only by the package manager's offline setting: in the first batch it refused
twelve code-review trials, and at least one plan-review trial fetched a dependency's package from the registry another
way. Their record check read the connector names a session was offered, not the calls it made, and they ran before the
tool rule. `notes-workflow-eval-harness.md` holds the account.

**A plain agent is not an uninstructed one.** Coder Eval starts Claude Code with the tool's own preset instructions
unless a configuration replaces them (`_resolve_system_prompt` in `coder_eval/agents/claude_code_agent.py`). No scenario
here does, so every version gets them. The text a plain trial is sent was captured with no model call. It says to look
at a target before deleting or overwriting it, to report outcomes faithfully, to commit or push only when asked, and to
give a recommendation. It says nothing on skipping hooks or on amending. So a rule the tool also states can only be
shown as said twice, and a result holds for Claude Code only.

**Load:** a trial can download nothing, since the registry is outside its hosts, and the whole batch runs under one
memory cap. A review case's repository carries no installed dependencies, so a reviewer in a trial reads the change and
cannot run the project's tests, as the first batch's reviewers could not. In rehearsal, reviewers of real changes
installed ARC's dependencies to run its tests, and one started the whole integration suite and hung until its time
limit.

**The practice project is a finished installation:** project brief, rules and checks filled in and setup complete. A
half-set-up ARC would measure an installation nobody runs. An ARC trial of a session scenario starts as a person would,
with session start, so the rules load. A review trial is sent the reviewer's prompt alone, with no project settings and
no ARC command, and later review runs keep to that.

**A run is built from the commit under test.** The CLI is packed from that commit and installed as a user would install
it. Every starting repository is rebuilt with that build, the reviewer's prompt is read from that commit's text, and
each result records the commit. The first trials did not meet this: their one build's commit went unrecorded, the resume
scenario's repository was a copied tree, and the reviewer's prompt was a fixed copy.

## Where it lives

One top-level directory beside `packages/` holds the scenarios, the scripts around the runner, the scorers with their
tests, and the published results. Nothing there ships: the package publishes only what `files` in
`packages/arc-framework/package.json` lists. The scripts stay in Python, the runner's language, outside the TypeScript
checks, and the scorers' own tests run on demand. Trial records and prepared repositories stay out of the repository.

## Publication

Results name ties, losses, cost and time beside wins, and the person sees them before anything is published. Published
figures are computed by script from a per-trial table that ships with them. A published review result names its
reviewer's model and coding tool.

## Decisions

| Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Where                                                            | ADR disposition                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| A result decides whether a part of ARC is kept, fixed or cut, by a rule that lives with its scenario and is fixed by its commit before the trials it reads. A run is built from the commit under test, and the runner's own features come before a script of ours. Plain agents price the whole and are not opponents. Runs are on demand, at each tool's default level, on a pinned Coder Eval, on the person's subscription through a token made for trials, inside a trial boundary of a sandbox, a network filter and a named tool list. A scenario is due by its named paths, its own files among them, the model and the level, and a baseline outlives a change of the tool's version, shown with it | § Problem, § Pass marks and rules, § Baselines, § Cost, § Runner | A new ADR this unit delivers                                                                          |
| Loaded text is audited from four sources in order, because a trial shows that a passage is needed and never that a cut is safe                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | § Loaded text                                                    | A new ADR this unit delivers                                                                          |
| Evals are not a type system for prose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | § Problem                                                        | Covered by the loaded-text ADR this unit delivers                                                     |
| Review cases are this project's own first reviews, with planted faults and shipped bugs set aside after rehearsal, and a key holds what a complete pass accepted, by the rule stated                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | § Scenarios                                                      | Covered by the harness ADR this unit delivers                                                         |
| The simulated person's mechanics, the one place that holds what differs by coding tool, the batch script's controls, each decided by what it protects, with its loop over repeats, and the scenarios' directory                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | § The simulated person, § Runner, § Where it lives               | `none`: tactical implementation choices inside the harness                                            |
| The spec scenario's measure: questions answered from one document alone, with comparing two builds and scoring generated task lists set aside for their cost                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | § Scenarios                                                      | `none`: experimental, fixed by a rehearsal and changed by reviewed commit as any scenario's rules are |
| What goes to `workflow-eval-coverage`: the retest, the trial of a fix check with the question of what a second review pass is worth, the handoff removal test, the scenarios for verification, preparation and integration, the Codex CLI as its first addition, and the run on a key among it. Two of the three wider-level runs go to `unit-scoped-review`, which writes the text they wait on. The unit stays one design unit, gauged by the expected size of its spec and diff and not by hours, with a check after the first published results                                                                                                                                                         | § Scope, § Scenarios                                             | `none`: planning boundaries, which meet none of the five criteria                                     |
| The two fired rules stay held, and "one more fault in five" was a fifth of the known faults for the first batch                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | § Pass marks and rules                                           | `none`: temporary, until further trials run                                                           |
| A regression is a check that held in every repeat and fails in two of three, shown only by a side-by-side rerun read by its own table. A change of model resets every baseline, a change to a scenario's own files resets that scenario, and the command reports and holds nothing                                                                                                                                                                                                                                                                                                                                                                                                                          | § Regression between ARC versions                                | Covered by the harness ADR this unit delivers                                                         |
| The handoff mismatch is the one real comparison, and its pair is split only when a cut is proposed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | § Loaded text                                                    | `none`: temporary, until `loadset-composition` proposes a cut                                         |

## Inbound dispositions

| Entry      | Outcome                                         | Where it lands, or why not                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `27e9c9fe` | hold `workflow-eval-coverage`                   | its rule-by-rule cases                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `743de999` | hold `workflow-eval-coverage`                   | its rule-by-rule cases                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `efa7dd9a` | hold `workflow-eval-coverage`                   | its rule-by-rule cases                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `2fda84c6` | hold `workflow-eval-coverage`                   | its rule-by-rule cases                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `ea511283` | reject                                          | A trial shows that an error is present and never that one is absent, so evals are no type system. What holds of the framing is in § Problem                                                                                                                                                                                                                                                                                                          |
| `19fc8519` | fold, one part held on `workflow-eval-coverage` | § Scenarios, the plan-review row. The trial of a fix check, with a pass over repaired text, goes to the later unit                                                                                                                                                                                                                                                                                                                                   |
| `3da1987c` | fold, three parts rejected                      | § Scenarios, method, and § Cost: one change at a time, cost beside success, repeats, scripts before judges. Rejected: paired significance tests, since trials here are not paired by task and the fixed bar of 5 wrong in 10 against none is already about as strict as a test at that size; judge-labelled turn phases, since the price view splits cost by script; and earliest-failed-stage attribution, since each trial starts at its own stage |
| `912ba401` | fold, one part held on `workflow-eval-coverage` | § Scenarios, method, and § Loaded text's coverage map. Its scenario seeds from session records go to the later unit                                                                                                                                                                                                                                                                                                                                  |
| `6cc53980` | fold                                            | § Scenarios, method                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `d7bd305b` | fold, one part held on `workflow-eval-coverage` | § Scenarios, method. Further models, the spread between them and full-length tasks from real sessions go to the later unit                                                                                                                                                                                                                                                                                                                           |
| `9be9e64d` | fold                                            | § Problem, § Pass marks and rules, § Baselines, § The simulated person, § Publication                                                                                                                                                                                                                                                                                                                                                                |
| `993152a0` | fold, one part held on `workflow-eval-coverage` | § Problem, § Scenarios. Resuming after a compaction goes to the later unit                                                                                                                                                                                                                                                                                                                                                                           |
| `0acb0f00` | fold                                            | § Scenarios, from records                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `faee005e` | fold                                            | § Scenarios, from records                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `dd9523e1` | fold, two runs held on `unit-scoped-review`     | § Scenarios, the wider autonomy levels. The run that needs no new text stays here; the two that wait on that unit's text go to its inbound list                                                                                                                                                                                                                                                                                                      |

## For the spec

Details that would change no decision above, one line each. The spec settles or drops each one.

- **The stop for a run of void trials:** which event orders the count when trials run together, since a trial ends once
  for the runner and again when its slip check returns; how many in a row stop a batch; and whether the count carries
  over a restart. The first trials stopped at three in a row and counted afresh at each start.
- **The judge:** how many no-answers in a row stop the scoring.
- **A failed person:** the runner counts a failure only when the person's call raises one, so a turn that came back as
  an error and no reply needs its own check.
- **One trial an invocation:** the runner multiplies an invocation's trials by task files, variants, a dataset's rows,
  and repeats or its simulation's own trial count.
- **What a scenario hides:** the person's facts sit inside the sandbox an agent runs in, the runner's task file and the
  person's own session record among the places, and the runner writes them to its result file once the agent has
  finished. The spec says how they are kept from the agent and how each agent's record is read for them. The first
  trials flagged only a call whose input named the task file's folder.
- **A scenario's last result:** which of its runs count, with a rerun's trials and an unfinished run as the cases.
- **A gate that ends short:** what is reported when fewer than three of its trials count, as when a trial that does not
  count has used its retries.
- **An ending's reply:** whether a decline or a hold of what the agent offered counts as closing the conversation.

---
