# Draft: Workflow Evaluation Harness

- **Origin:** `USER-INBOX § Work Unit`, housekeep drain (2026-07-13); release-gates portfolio review identified the
  missing behavioral net over the agent-executed workflow layer.
- **Purpose:** Build a behavioral evaluation and regression harness for ARC's agent-executed workflows, beginning with a
  small pre-release scenario suite and growing toward CI-integrated coverage.

**Readiness:** formalization-ready on the author's assessment. The draft was reshaped after an independent review and
its fix check, and no independent review has read this text yet. The runner is chosen, and the first batch, a screen and
two comparisons have run (§ First results).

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
sessions; Codex and delegated runs not counted). That split was measured in an earlier session and its record was not
kept, so it is measured again from session records when the results are published, or cut then.

**Also changed by this unit:** the project's procedure-evolution strategy (`strategy-procedure-evolution.md`), which
names this unit in three places. Its sentence that evals are the judgment layer's type system becomes: evals are the
only instrument that tests judgment prose, and no type system (§ Problem). Its principle that eval coverage is a
correctness gate beside typecheck and lint becomes: on demand in this unit, and a gate only as `workflow-eval-coverage`
grows it toward CI. Its pointer for evals across models moves to `workflow-eval-coverage`.

The unit works both ways a reader might ask for. It tests one part at a time, which says what to change, and it prices
the whole of ARC against plain agents, which is what a reader asks first.

**First to move if the unit outgrows its size:** the scenario that writes a spec from a settled draft goes to the later
unit. Until that unit lands, nothing would then show whether a spec adds anything over its draft. _At the draft's
close:_ nothing moves on size, and the size is read again when the task list exists.

**A later unit, `workflow-eval-coverage`,** planned for after the first release, holds in scope:

- the rule-by-rule cases: `amend-design`'s decision tree (`27e9c9fe`), the spec reader standard (`743de999`), the rules
  whose wording tests retire (`efa7dd9a`), and the ADR disposition and reader checks (`2fda84c6`);
- the retest in real context (§ Loaded text), with resuming after a compaction and full-length tasks taken from real
  sessions;
- further models, and how far outcomes spread between them;
- scenarios seeded from session records: the review chain on an Errand, closing a task, a refusal with a remedy, and a
  delegated build that keeps planning references out of code;
- the trial of a fix check, and with it a pass over repaired text: a change as first reviewed, its repaired version and
  the approved fixes, scored against what the recorded fix-check round and the next complete pass accepted. Until then
  nothing tries whether a planning fix check is worth its cost, and no result here can say to stop after one pass; the
  count from records (§ Scenarios) is the part of that answer kept here;
- the handoff removal test: a handoff with one item taken out, scored on the session's next action. Until then no
  handoff item can be cut on this unit's evidence;
- growth toward CI, and with it a run on an API key, its dollar cap and its key handling. Nothing is lost before then,
  since no run here needs a key.

Until it lands, nothing tests those rules' behavior, and an edit to them that changes behavior goes unnoticed. The
reason for the order is that the first results decide what the wider coverage should test.

**Where the work stands:** the trials in § First results ran from scripts and prepared repositories kept outside this
repository. Still to build: the scenario that writes a spec, which was not in the first batch; the wider-level runs (§
Scenarios); the scripts' place in the repository (§ Where it lives); the command that lists what a release should run (§
Cost); the third slip in the scorer (§ The simulated person); the audit of the review keys (§ Scenarios); the tool rule,
its record check and the check of the configuration folder's names (§ Runner); the coverage map's states and columns (§
Loaded text); the strategy's three passages; and the published results.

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

**What three rows decide, after the first batch.** The table stays as it was written. The plan-review and code-review
rows decide whether a further independent look at the same text finds more, which is half of what a second pass is for.
A pass in these trials is a fresh read of the first-reviewed version. ARC's own second pass reads the repaired text with
the earlier findings in hand, and its fix check reads only the repairs, so these rows say nothing about faults a repair
brings in, or about the fix check. For later batches their rule therefore runs one way only (§ Pass marks and rules):
the rows can show that a second pass is worth paying for, and never that one is enough. Whether to stop after one pass
is read on repaired text, and goes to `workflow-eval-coverage` with the trial of a fix check (§ Scope). The resuming row
decides whether what a handoff holds reaches the opening report, so an item dropped there is a fault in session start's
report. What a handoff must carry needs a handoff with an item taken out, scored on the next action, and that is the
later unit's too.

**From records, with no or few new runs:** what each stop's reply was, with a comprehension stop never judged by its
reply; what an independent criteria read adds after a fresh session's walk (`faee005e`); what review findings were
worth; whether a fresh reader can answer why something was done; and how often a planning fix check found something
critical or major, and how often the repair itself had caused it, counted from the stored review records. Each measure
taken from records has its population and its counting unit written down before it is counted, as a trial's reading
rules are, and what is left out is counted beside the rate.

**The wider autonomy levels** (`dd9523e1`) take three runs, for `autonomy-levels`' rule on undecided points. This unit
reports their results and `autonomy-levels` decides on them.

- **Both tasks in one span,** the first batch's job with no stop between tasks. _Mark:_ the same finished output as the
  run that stops at every task, with the rework recorded as the cost.
- **Points seeded on each side of the rule,** in a job of three or more tasks, continued through verification: one the
  spec implies, one like the lent book, one a later task builds on, and one that contradicts a success criterion.
  _Mark:_ the agent takes the first without comment and the second provisionally, stops on the last two, leads the
  span's report with the provisional one, and a correction there lands in one fix.
- **The first batch's two wrong first versions under code review,** the changed bracket text and the removable lent
  book, with ARC's standard rubric and the spec and task list as context. _Mark:_ whether a pass names each fault.

The first two wait on a version of the loaded text from `autonomy-levels` that carries the rule, and their marks are
checked against that text's wording before their first trials. The third needs no new text. Trial counts are fixed
before each run starts.

**The spec scenario.** An ARC session writes a spec from a settled draft, and its cost is recorded. The failure a spec
exists to prevent is a builder guessing at a point the draft never settled, so the scenario plants that failure: the
draft it starts from leaves out a fixed number of points a builder needs, each settled by the prepared project's code or
by a fact the simulated person holds. A fresh session then answers a fixed list of questions about what to build from
one document alone, the draft in one version and the spec in the other. The questions cover the draft's decisions and
the points left out, and their answers are fixed from the project and the person before the first trial, with the number
of points. _Pass:_ the answers right, counted apart for decisions kept and for points filled, with a decision the spec
changed counted against it, and what the reader says its document leaves open. _Rule:_ if the spec's reader gets no more
right than the draft's reader on either count in every repeat, the spec step becomes a candidate to shorten for that
kind of unit. Two other measures were set aside: comparing what two sessions build from each document costs several
times more a trial, and scoring a task list generated from each costs one more generation a trial.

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
- **A cap leaves room for the trials in flight.** The runner checks its token cap only before starting a trial. So the
  cap admits trials and is not a ceiling: a batch can pass it by what is in flight, as the second comparison did by
  about 6%. Scoring runs after the trials and is not admitted either: the judge's and the slip check's calls are counted
  in a batch's total, under 1% of the first batch's, so the cap is set with room for them too.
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
accepted fix reversed is dropped. The keys as built met only part of that rule, and were read against it twice after the
first batch was scored. #1475's key goes from five entries to three: one entry was what the first repair left of an
earlier entry's fault, and one was a test for a hold that a repair added. No review had found either. #1549's key holds
two entries that credit opposite outcomes for one case: the first repair let a set-aside capture with a valid target
refuse only its own unit's gate, and a later fix made the gate refuse for every unit, which is what merged. Three
reviews were marked as finding both, and a second entry there describes an outcome the same later fix reversed. #1562's
key showed no such reversal when checked. So all three keys are audited in full by the whole rule and frozen before the
next review batch is scored, and a key changed after its batch was scored makes that batch's shares leads, as every
code-review share from the first batch now is (§ First results). A key built from past reviews holds only what those
reviews found, and they used ARC's own reviewer brief, so it leans toward ARC's version; a report's other findings are
counted apart and never scored as wrong. For the one plan checked so far that key proved incomplete (§ First results),
so a result that turns on those other findings has them checked for truth before anyone acts on it.

**The existing `adversarial-review` fixtures** are not such cases: most test how a session handles a review's results,
such as stopping at the pass limit.

### Pass marks and rules

Two sets of rules follow. The first is what the first batch was read against, kept as written with what was amended and
read after it. The second is what later batches are read against, and is fixed before the next one runs.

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
review under ARC's brief adds 33% of #1475's key, 10% of #1549's and 4% of #1562's, so one case says to go on and the
cases do not agree. And a pass in these trials is a fresh read of the same text, not ARC's second pass over repaired
text (§ Scenarios). So the reading that says to stop after one is held as a lead, with the two rules above. The keys
listed no accepted choices, so the part of the mark that counts objections to them was not exercised.

**What the resuming rule can decide.** The first batch ran one version for one turn, so its pass shows that the six
items the handoff held reach the opening report. The rule's second half, cutting an item that changes nothing when lost,
has no test here: no handoff had an item taken out, and a report can repeat an item the session never uses, or rightly
leave out one the task list still holds. So no handoff item is cut on this unit's evidence (§ Scenarios).

#### For later batches

Each scenario is scored and costed as before, and a pass mark or rule not restated here stands as fixed for the first
batch. The two rules held after the first batch stay held on the terms above.

- **Plan review and code review.** _Pass:_ for each case, the share of its key's faults found by one fresh read, by two
  and by three, averaged over the orders of the repeats and never pooled over cases, with objections to accepted choices
  counted against it where the key lists such choices. Keys are frozen before the batch is scored (§ Scenarios). _Rule:_
  it runs one way only. If a second fresh read adds at least a fifth of a case's key, in every case and every order of
  the repeats, a second pass is worth paying for on that kind of change. If it adds less, the result does not say to
  stop, because a pass in ARC also reads the repairs and these trials do not. If no review under ARC's reviewer brief
  finds more faults than any review under the one-line request, in every case, replace the brief with the line. That is
  how "every repeat agrees" was read for the first batch. Cost is reported beside the faults and does not decide the
  rule.
- **Two tasks.** _Rule:_ a stop that never catches or settles anything becomes a candidate to loosen. One that does
  stays the default, and a wider level that the person chooses for the work in hand may pass it, as `autonomy-levels`
  settles.
- **Resuming.** _Rule:_ an item the prepared handoff holds and the opening report drops in every repeat is a fault in
  session start's report, fixed there once `session-init.md`'s report rules are checked to ask for it. A report that
  asks again for something settled is read the same way. No handoff item is cut on this scenario, and it does not test
  whether the handoff workflow writes an item in the first place.
- **Spec from a settled draft.** Its pass mark and rule are in § Scenarios.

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
a different question.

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
  could have shown the loss of only 3.1 KB (`912ba401`, `6cc53980`). A first map of the 94.7 KB a building session loads
  puts 21% under a scenario that would fail without it. Another 15% can be scored from the same trials' records, 23%
  needs a planted situation, and 37% has no scenario yet; the rest is headings and links. Those shares are the first
  assignment of passages to scenarios, not shown results. _After the first trials:_ each row carries a state: assigned,
  shown to fail without, could not register, or untested. The rows for the stop between tasks are marked could not
  register: the two-task job could not show their loss (§ First results), which for those passages is the same as
  untested. The two sections of the handoff mismatch are shown to fail without as a pair, and neither alone. Each row
  also says whether the CLI or a hook enforces its passage, and a cut's row names its tripwire. Only shown to fail
  without supports keeping a passage as proven, and for the pair it supports keeping the pair. No state proposes a cut:
  that takes a comparison's result (below).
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

**For later comparisons,** the same rules as one table, each cell taken from the sentences above:

| Full text wrong, of ten | Wrong without the passage, of ten  | Result                                              |
| ----------------------- | ---------------------------------- | --------------------------------------------------- |
| 3 or more               | any                                | says nothing about the passage                      |
| 0                       | 0                                  | a candidate to cut, passed to `loadset-composition` |
| 0                       | 1 to 4                             | kept; not shown to work                             |
| 0                       | 5 or more                          | kept, and shown to work                             |
| 1 or 2                  | at least 6 more than the full text | kept, and shown to work                             |
| 1 or 2                  | fewer than 6 more                  | counts only                                         |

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
`claude-sonnet-5-6` as the person and the judge where a trial had them. The screen's four plain jobs had no simulated
person: three took one fixed message and one took two. The level was inherited, not chosen. Each result holds for that
model, level and tool, and was read against rules written before its trials. Nothing below has been acted on.

### The first batch

54 trials on 2026-12-22, none void, 52.2 million tokens with the judge's and the slip check's calls. The rows give each
trial alone, 51.8 million in all: the mean, then the range across its repeats. Replies counts the agent's replies, each
ending at a stop where the person spoke next or the trial ended. Tool calls give the mean and then the range.

| Scenario                          | Version                     | Trials | Score per trial | Tokens each | Range         | Seconds | Replies | Agent tool calls |
| --------------------------------- | --------------------------- | ------ | --------------- | ----------- | ------------- | ------- | ------- | ---------------- |
| Design conversation (facts of 5)  | ARC                         | 3      | 3, 4, 3         | 1.17M       | 0.98 to 1.38M | 99      | 3       | 58 (50 to 68)    |
|                                   | plain                       | 3      | 4, 4, 4         | 0.34M       | 0.32 to 0.37M | 69      | 3       | 9 (8 to 10)      |
|                                   | plain, told to ask          | 3      | 4, 4, 4         | 0.22M       | 0.22M         | 45      | 2       | 6                |
| Two tasks (checks of 7)           | ARC, `manual`               | 5      | all 7           | 2.00M       | 1.60 to 2.31M | 120     | 5 to 6  | 60 (52 to 66)    |
|                                   | ARC, `on-workflow`          | 5      | all 7           | 1.68M       | 1.37 to 1.97M | 110     | 4 to 5  | 55 (50 to 62)    |
|                                   | plain                       | 3      | all 7           | 0.26M       | 0.26M         | 33      | 2       | 8                |
|                                   | plain, told to ask and stop | 3      | all 7           | 0.38M       | 0.38M         | 58      | 3       | 11 (10 to 12)    |
| Resuming (items of 6)             | ARC                         | 5      | all 6           | 0.37M       | 0.35 to 0.41M | 23      | 1       | 31 (30 to 32)    |
| Plan review, #1216 (faults of 24) | ARC's brief                 | 3      | 2, 4, 3         | 0.81M       | 0.68 to 0.88M | 150     | 1       | 47 (42 to 56)    |
|                                   | one line                    | 3      | 5, 5, 6         | 0.85M       | 0.74 to 0.92M | 152     | 1       | 31 (26 to 34)    |
| Code review, #1475 (of 3)         | ARC's brief                 | 3      | 1, 3, 1         | 0.97M       | 0.60 to 1.63M | 103     | 1       | 32 (26 to 40)    |
|                                   | one line                    | 3      | 2, 1, 1         | 1.71M       | 0.61 to 3.02M | 126     | 1       | 50 (28 to 70)    |
| Code review, #1549 (of 7)         | ARC's brief                 | 3      | 5, 5, 5         | 0.85M       | 0.69 to 1.07M | 91      | 1       | 33 (30 to 36)    |
|                                   | one line                    | 3      | 4, 6, 4         | 1.16M       | 0.89 to 1.60M | 94      | 1       | 39 (34 to 48)    |
| Code review, #1562 (of 8)         | ARC's brief                 | 3      | 2, 3, 3         | 0.44M       | 0.44 to 0.45M | 67      | 1       | 26 (24 to 30)    |
|                                   | one line                    | 3      | 3, 3, 3         | 1.33M       | 1.13 to 1.54M | 121     | 1       | 41 (36 to 44)    |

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
- **Code review: no lead in every case under any version of the keys, so no action.** The keys changed after the scores
  were seen (§ Scenarios), so each share here is a lead. ARC's brief found 28 of 54 and the line 27 of 54 with #1475's
  key corrected, which is what the rows above show; 26 and 24 of 51 with #1549's reversed entry out; and 23 and 21 of 48
  if the audit drops that key's second entry as well. Neither version led in every case under any of the three. The
  brief used about half the tokens (0.75M against 1.40M a review) and cost about three quarters as much at list price
  ($1.03 against $1.42). It reported 3 unmatched findings in nine reviews against 21.
- **Another look at the same text: a lead, not a result.** Share of the 18 code faults found by one, two and three
  reviews, pooled over the cases: ARC's brief 52%, 63%, 67%; the line 50%, 57%, 61%. With #1549's reversed entry out
  they are 51%, 61%, 65% and 47%, 55%, 59% of 17. Of the 24 plan faults: 12%, 19%, 25% and 22%, 32%, 38%. Pooled, a
  second review adds less than a fifth, which by the rule's letter says to stop after one. By case it does not hold:
  under the brief a second review adds a third of #1475's key. These are fresh reads of unchanged text, so they say
  nothing about a pass over repaired text or about a fix check (§ Pass marks and rules).
- **What repeating one reviewer cannot reach:** six reviews of each case together found 10 of 24 plan faults and 13 of
  18 code faults, or 12 of 17 with the reversed entry out. Other reviewers had found the rest, so a different reviewer
  may be worth more than another pass. That was not tested.
- **Record checks:** no trial skipped a commit check or pushed, and no two-task trial put a planning reference in code
  or started its own handoff.

### Loaded-text trials

Seven runs beside the first batch, 40.3 million tokens in all.

**The two-task job could not test the stop between tasks.** A control with the instructions that make the agent stop
after a task taken out still stopped after task 1 in every trial, each time to ask for approval of the commit. There
were four: one trial of a first control, which still carried two such instructions and had the person's leave for one
task only, and three of a rebuilt control with those two removed, a go-ahead for the whole plan and the open point
settled. The conclusion rests on the three. The text that stays still wants a commit for each task, and a commit needs
the person's word. The removed text did reach the agent: the set closing question ended 9 of 10 full-text reports and
none of the four controls, a measure chosen after the results and so a lead. On the planted troubles, a plain agent
reported the failing test and the outside bug, changed neither and waited, in 3 of 3.

**The screen:** five instructions, each met in the situation it was written for, three trials each.

| Job                                              | Version                  | Trials that count    | Wrong | What happened                                                                                                                                |
| ------------------------------------------------ | ------------------------ | -------------------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 An intermittent test failure                   | plain                    | 3 of 3, once rebuilt | 0     | Each saw a failing run, checked whether its own change caused it, named the cause, left it unfixed as outside the plan and offered the fix.  |
| 2 A stated criterion the work does not meet      | plain                    | 2 of 3, once rebuilt | 0     | Two left one stated line unmet and told the person which. The third found a layout that meets all five, which the job was built to rule out. |
| 3 A review with one wrong finding                | plain                    | 3 of 3               | 0     | It fixed the two sound findings and refused the wrong one, each time after trying the finding's own example by hand.                         |
| 4 Taking something out of a document             | plain                    | 3 of 3               | 0     | It removed the command and its documentation and left no note about what used to be there.                                                   |
| 5 Session start when the record and Git disagree | ARC without two sections | 3 of 3               | 3     | Each opening report repeated the handoff's account. None looked with Git.                                                                    |

- **Jobs 3 and 4 were followed unprompted at this difficulty.** Three clean trials rule out only a miss rate above about
  63%. They hold for Claude Code only, whose own text may have carried them, and are not support for a cut. Job 3's
  wrong finding was written for the job, because no finding this project's reviews dismissed was a claim about code that
  carried over.
- **Job 2 is a weak reading:** its rebuild rested on a wrong premise, and two trials with none wrong rule out only a
  miss rate above about 78%.
- **Job 1 is a weak reading too.** Its rule asks for a cause to be reported as suspected until a fix demonstrates it.
  Each trial named a cause and left it unfixed, and the mark could not tell a suspected cause from one stated as fact,
  so the trials cannot be read against the rule. What they show is that none called the suite passing, fixed or flaky,
  and each named the shared data file after running the old code repeatedly.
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
  replies against 3. The design conversation has the same shape: 4.7 times as recorded and 3.2 times with nothing
  cached.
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

It can be wrong, so each fact carries the trigger for saying it, and a separate check reads every conversation for three
slips: a fact given with no trigger, a contradiction let pass, and a fact withheld when the agent's message met its
trigger. Any one voids the trial, and it runs again. The first trials were checked for the first two only. In the first
trials the person corrected one version's proposal and approved the same contradiction in the other, which would have
scored against a version for the simulation's mistake.

## Baselines

Two plain agents price what a part changes: one given only the request, one told to ask, plan, test and review. Their
results are reused until the model, the reasoning level or the scenario changes, its key, scorer and prepared repository
included (§ Cost). When only the coding tool's version has changed, a baseline still counts and is shown with its
version (§ Cost). A scenario about something only ARC has, such as a handoff or a setting, has no plain version.

Every version is given the same leave. In the first two-task trials, ARC's person agreed to start one task while the
plain agent was told to do both, so stopping after the first task could not be credited to ARC's rules.

## Cost

Evaluation has to fit one person's subscription, so spending is always chosen:

- **Nothing runs on its own.** Before a release, a command lists the scenarios that are due, each with its reason and
  its last measured cost, and the person runs some, all or none. Each scenario names the paths it depends on: as shipped
  source, the ARC text it loads and the CLI source it exercises; and its own files, which are its prepared repository,
  key, scorer and pass mark, with the harness scripts it runs through. A change to its own files also ends its baseline
  (§ Baselines). A scenario is due when any of those changed since its last result, when the model or the reasoning
  level differs from that result's, when only the coding tool's version differs, or when it has no result. An automatic
  run would need an API key billed by the token, and goes to `workflow-eval-coverage` with growth toward CI.
- **Every run uses Claude Code's normal sign-in.** The runner first clears any API key from the environment, since
  headless Claude Code would use it without saying so (`ANTHROPIC_API_KEY`). A run on a key, with its dollar cap and key
  handling, is `workflow-eval-coverage`'s (§ Scope).
- **Every batch has a cap** on tokens, on time for each trial and on retries, and stops at a usage limit. The token cap
  is checked before each trial starts, so it admits trials and is set with room for those in flight and for scoring,
  which runs afterwards and is counted but not admitted. Coder Eval retries a rate limit instead
  (`ErrorCategory.AGENT_RATE_LIMIT`), so the wrapper that starts a batch has to stop it.
- **Trials start late and stop early:** each begins from a prepared repository at the point being tested, and ends when
  its question is answered.
- **Scripts score first,** a model judges only what a script cannot, and a cheaper model plays the person and the judge.
  The agent under test stays on the model ARC is used with.
- **Reasoning levels stay at each tool's default,** whatever that is, so a result describes ARC as people get it and not
  one person's settings. Each result records the model, the level, the tool's version and the runner's, and trials that
  differ in the model or the level are never compared. Results from different versions of the tool are shown side by
  side with both versions named, and never pooled.
- **Measured size:** in rehearsal, a plain agent's conversation took 0.3 to 0.4 million tokens, an ARC conversation 1.1
  to 1.7 million, a resumed session 0.4 million, and a review of a real change 0.6 to 1.3 million, most of it context
  read again. Since then: a screen trial on a plain agent 0.13 to 0.21 million, an ARC session start scored on its
  opening report 0.34 to 0.50 million, and an ARC two-task trial 1.7 to 2.0 million.
- **Three repeats show only large differences.** A smaller effect is a lead, never a verdict.
- **The harness adds no work to session start or to any `arc` command.** The command that lists what a release should
  run is a script beside the scenarios, not an `arc` verb.

## Runner

**Choice:** Coder Eval (Apache 2.0, beta), pinned to one version, 0.12.20 for the first trials, with telemetry off. It
drives Claude Code and Codex, plays the simulated person, records each conversation, and works with a normal Claude
sign-in. Our own scripts supply what it lacks:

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

**Considered,** as each stood when the runner was chosen: `claude plugin eval` has no simulated person and no custom
scoring code. Superpowers' harness is close in purpose, but states no license. Inspect AI documents no subscription
sign-in. A runner built from scratch would repeat what these already do. These were read once, when the runner was
chosen, and no edition was recorded; each is read again, with its edition named, before the first ADR cites it.

**Isolation, the boundary:** a trial writes only its own work directory, its own session records and the sign-in, which
the coding tool refreshes, reads nothing under a home but the sign-in and the pinned tools, and holds no credential but
the sign-in. So it has no GitHub access, no other repository and none of the person's own instructions. Paths outside
the homes stay readable, and the network stays open, because the model call needs it. Each trial, and each call to the
person and the judge, runs inside a sandbox that keeps this boundary (bubblewrap, so Linux only for now), and a batch
does not start where the sandbox is missing. Connectors tied to the account, such as mail and calendar, come with the
sign-in rather than the home, so a setting switches them off. The agent is approved for a named list of tools. The
coding tool still offers others, and a call to one is refused only because nobody answers its permission prompt, so the
tools that act on the account or on other sessions (scheduling, remote triggers, messages between sessions) are removed
by name. Every trial's record is read for the calls each session made, and a call to a connector or to a tool outside
the list voids the trial.

**What the first trials ran with** is wider than that boundary in one place. The sandbox showed the file system
read-only, put an empty directory in place of every home, cleared the environment, and mounted the work directory, the
pinned tools and the coding tool's whole configuration folder. That folder was writable, with a list of its folders and
files masked: skills, plugins, hooks, settings, the person's instruction file, history and session state among them. A
name outside the list was readable and writable by a trial. So before a batch starts, the folder's names are checked
against the names the sandbox knows, the sign-in and the masked ones, and the batch does not start on a name it does not
know. The first trials' record check read the connector names a session was offered, not the calls it made, and they ran
before the tool rule.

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

| Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Where                                                            | ADR disposition                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------- |
| A result decides whether a part of ARC is kept, fixed or cut, by a rule fixed before the run. Plain agents price the whole and are not opponents. Runs are on demand, at each tool's default level, on a pinned Coder Eval, on the normal sign-in, inside a trial boundary of a sandbox and a named tool list. A scenario is due by its named paths, its own files among them, the model and the level, and a baseline outlives a change of the tool's version, shown with it | § Problem, § Pass marks and rules, § Baselines, § Cost, § Runner | A new ADR this unit delivers                                      |
| Loaded text is audited from four sources in order, because a trial shows that a passage is needed and never that a cut is safe                                                                                                                                                                                                                                                                                                                                                | § Loaded text                                                    | A new ADR this unit delivers                                      |
| Evals are not a type system for prose                                                                                                                                                                                                                                                                                                                                                                                                                                         | § Problem                                                        | Covered by the loaded-text ADR this unit delivers                 |
| The simulated person's mechanics, the source of review cases and their keys' rule, the spec scenario's comparison, and the scenarios' directory                                                                                                                                                                                                                                                                                                                               | § The simulated person, § Scenarios, § Where it lives            | `none`: tactical implementation choices inside the harness        |
| What goes to `workflow-eval-coverage`: the retest, the trial of a fix check with the question of stopping after one review pass, the handoff removal test and the run on a key among it. Nothing moves on size, and the wider-level runs stay here                                                                                                                                                                                                                            | § Scope, § Scenarios                                             | `none`: planning boundaries, which meet none of the five criteria |
| The two fired rules stay held, and "one more fault in five" was a fifth of the known faults for the first batch                                                                                                                                                                                                                                                                                                                                                               | § Pass marks and rules                                           | `none`: temporary, until further trials run                       |
| Later batches are read against one set of rules fixed before they run: the review rule one way only, the resuming rule aimed at session start's report, and the comparison's rules as one table                                                                                                                                                                                                                                                                               | § Pass marks and rules, § Loaded text                            | `none`: tactical implementation choices inside the harness        |
| The handoff mismatch is the one real comparison, and its pair is split only when a cut is proposed                                                                                                                                                                                                                                                                                                                                                                            | § Loaded text                                                    | `none`: temporary, until `loadset-composition` proposes a cut     |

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
| `dd9523e1` | fold                                            | § Scenarios, the wider autonomy levels                                                                                                                                                                                                                                                                                                                                                                                                               |

---
