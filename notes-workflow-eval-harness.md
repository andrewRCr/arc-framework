# Notes: workflow-eval-harness

## What drafting settled

Four review loops read the draft: three ended in a return to shaping, and the fourth was stopped. This is what they and
the shaping between them settled, with the reasons, what was set aside and what each gives up. Where the spec states a
decision without its reason, the reason is here. "The draft" is the design text the spec was written from.

- **Three things moved to `workflow-eval-coverage`:** the trial of a fix check, the handoff removal test, and the run on
  an API key. Until that unit runs, nothing tries whether a planning fix check is worth its cost, and no handoff item
  can be cut on this unit's evidence. No run here needs a key. One count stays here as the part of the first that needs
  no trial: from stored review records, how often a planning fix check found something critical or major, and how often
  the repair had caused it (D1.10).
- **Code-review shares from the first batch decide nothing.** The keys as built held entries that do not stand under the
  keys' own rule, and the shares moved each time the keys were read again, so every key is audited before the batch it
  scores.
- **The build under test:** a run is built from the commit under test: the CLI packed from it, every starting repository
  rebuilt with that build, the reviewer's prompt read from that commit's text, and the commit recorded in each result.
- **Where rules live:** with the scenario, as its own files, changed only by reviewed commits. This replaces the single
  set of rules for later batches settled after the first loop's fix check. It is a cut of text and of no scenario: the
  spec will not state later batches' rules, so a flaw in one is caught at its commit's review and not at the draft's.
  Each comes back when its scenario's files are written and reviewed before the scenario's first batch. The wordings
  that left the draft are below (§ Starting text for the scenarios' rules).
- **Established practice:** the draft names the practices it follows: an ablation read as mutation testing reads a
  surviving mutant, preregistration by commit, and Fisher's exact test for the comparison's two decisive rows. The
  runner's own features come before a script of ours, and the first trials' scripts are compared with what the runner
  ships before the draft says how the trial boundary is built.
- **What the review rows decide, a cut:** two things, whether another independent read of the same text finds more, and
  whether the reviewer brief finds more than a one-line request. They say nothing about a second pass in either
  direction, because one repair can remove a cause that several fresh reads each found a part of. What is lost: this
  unit can no longer show that a second pass is worth paying for, which the first loop's fix check had left it able to.
  `workflow-eval-coverage` holds the question with its trial on repaired text, and its draft says so. The scenario table
  first said the review rows decide how many passes are worth paying for, and the resuming row what a handoff must
  carry. Both cells now state the narrower decision, so the table alone promises nothing the unit dropped.
- **What the runner ships:** read against the runner at 0.12.20, its own variants and second grading replace what the
  first trials' scripts did for those. Repeats stay with the batch script: the runner runs every repeat of one
  invocation together, which would put several trials in one sandbox and pass the cap's check once, so each trial is its
  own invocation. A stop and a token cap that span a batch, and the check on what the simulated person said, stay ours,
  because the runner has none. The judge stays ours too: the runner's judge with no tools needs an API key, which a run
  on the normal sign-in does not have.
- **Size, and what moves out (a cut):** the unit stays one design unit, gauged by the expected size of its spec and diff
  and not by hours. Two of the three wider-level runs go to `unit-scoped-review`'s inbound list, because they wait on
  loaded text that unit writes and would hold this unit open on its schedule. Nothing is lost in between, since their
  results are first used in that unit's spec. That unit takes on writing two scenarios and a dependency on this one.
  Splitting the instrument from its first results was weighed and set aside. It would cost a second spec and task list
  and land the results second, and nothing needs the instrument landed before them.
- **The boundary, decided again during the build:** the unit stays whole. The first two phases come to about 7,900 lines,
  and the whole change is now estimated at 12,000 to 14,000, past both the 8,200 forecast and the 10,000-line mark. The
  estimate is made from what the first scenario and its tests took. A split now would disrupt a build that is under way,
  and the reasons against one still hold. Verification and review run locally and in chunks to make up for the size,
  with a pass over what crosses the chunks.
- **The release command goes to `workflow-eval-coverage` (a cut).** One command was to say which scenarios a change to
  ARC calls for, price and run them, and compare each result with the one before. Its rule for which run counts failed
  in four versions, and no result here needs one. The later unit already depends on this one and will have real results
  to compare. `draft-workflow-eval-coverage.md` holds the design so far, the four rules and why each failed. What is
  lost until it lands: nothing checks ARC's behavior from release to release, though any scenario can still be run by
  hand on any commit.
- **The Codex CLI:** this unit runs on Claude Code only, and `workflow-eval-coverage` names the Codex CLI on its own
  model as its first addition, ahead of further models. It is a second coding tool and not only a second model: ARC
  ships skills and hooks for it that no trial has exercised. What is lost until then: every result holds for Claude Code
  only, and a review result holds only for Claude as the reviewer, while this project's own planning reviews run on
  Codex. This unit keeps what differs by coding tool in one place, so the addition is one new entry there.
- **What keeps the trial boundary, settled by rehearsal:** our own sandbox, with an empty configuration folder for the
  coding tool, a token made for trials and a network filter. Two plain design conversations ran under it, the second
  with the filter. The token carried the agent, the simulated person and the judge. Each scored four of five facts with
  no slip, as the first batch's three plain trials did, at about their cost. The filtered trial asked for the model's
  host alone and was refused nothing. After each, the machine's own sign-in was unchanged and the token was in no file
  the trial wrote. The ARC version of a trial is untried under it, and no earlier trial in any version started a second
  copy of the coding tool from its shell. The runner's container mode was tried dry first: rootless podman refuses its
  network option `com.docker.network.bridge.inhibit_ipv4` and has no network named `bridge`, both fixed text in the
  runner's `egress.py`. It is untried under Docker. The filter is the runner's own `egress_proxy.py` outside a sandbox
  with no network, reached over a socket by two forwarders. What the sandbox no longer gives a trial is the person's
  sign-in, so a trial runs only where a token has been made for it.
- **The slip check is made as each trial ends.** That keeps the stop on a run of slips, and moves one call that already
  existed. The lighter alternative, a void found at scoring stopping only reruns, would have cut that stop.
- **The batch script's controls are decided by what each protects, and their exact terms are the spec's.** Three
  wordings that stated the mechanics each failed a review: they promised what the script cannot observe, or named
  settings in place of the property. The exact terms are the spec's, each with a test (D3.8 to D3.11, § Testing). What
  this gives up: those terms are reviewed at the spec's review and not at the draft's. No control and no behavior is
  dropped.
- **The unit of a measure taken from records is fixed in a file of its own,** reviewed before the count, as a scenario's
  mark is and for the same reason.
- **Marks and rules stay with each scenario, confirmed.** An independent reader, shown that boundary and what it gives
  up, still said builders would diverge on the spec scenario's mark, the review rows' rule and the measures from
  records. It stands: three wordings of marks in the draft each failed a review, no trial counts before a scenario's
  files have been reviewed, and the spec cannot take a mark either, since a mark is written after its rehearsal. The
  cases that reader named are below (§ Starting text for the scenarios' rules).
- **A task-list scenario was added,** so that each of the three planning stages has one: a task list written from the
  practice project's settled spec, beside a plain agent's plan. Weighed for proportion: it reuses the runner, the
  practice project's settled spec and the judge that quotes, and adds one scenario's files, a rehearsal and one batch.
- **The claim of a scenario for each stage is cut, and three stages go to `workflow-eval-coverage` (a cut of a claim,
  and of no planned scenario).** The draft had said from the start that the unit has one scenario for each stage of the
  workflow, and it never had one for verification, preparation or integration. The claim now names the scenarios the
  table lists, and scenarios for those three stages are in the later unit's scope. Only integration acts on a host:
  verification and the local path of preparation could run inside the trial boundary. They go to the later unit because
  this unit's first results decide what the wider coverage should test. A scenario for either plants a fault that the
  earlier stages let through, and which faults get past the task stops and the reviews is what this unit's first results
  show. A verification scenario here, with a plant chosen now, was set aside. What is lost until the later unit lands:
  this unit has no scenario for those stages, so an edit that changes how they behave can go unnoticed. Two things reach
  verification sooner: the count from records kept here, and the run to `unit-scoped-review` that continues through
  verification.
- **How a failed gate is read, for later comparisons:** a full text wrong in all three trials is a fault in the passage,
  and a gate failed with its trials disagreeing is a lead, as disagreeing repeats are elsewhere. A gate with fewer than
  three counted trials reports counts only (D4.5).
- **An ending may only close the conversation.** The runner never delivers the reply that ends a dialog, so an ending
  that gives the agent anything to act on voids the trial. Naming the kinds of content, a correction or an approval, was
  tried first and missed a fact given for the first time in the ending.
- **A trial whose agent was shown what its scenario hides is void.** The spec says how the person's facts are kept from
  the agent and how each record is read for them (D2.4, D3.6). A check that named one place and one kind of call was
  tried first, and the facts sat in more places than it watched (§ The sandbox as it ran).

## Facts for the task list and the build

**Which unit owns what the spec names by its work:**

- "The work that owns the load set" is `loadset-composition`. It makes the cuts, and it writes and tests any version
  that loads a passage only at the step that needs it.
- "The work on autonomy levels" is `autonomy-levels` for what the levels do, and `unit-scoped-review` for the rule on
  undecided points. That unit's inbound list holds the two wider-level runs (`98515d27`, `d6e93e73`), and its planning
  reads D1.9's result beside them. From here it needs the harness, the two-task job as a scenario with its first results
  kept, a run built from any commit, and what a trial costs.

**Figures to measure again or leave out (D6.1).** Their records were not kept, so none is published as it stands.

- Session start in a fresh project with the shipped rules adds about 45,000 tokens: about 33,000 in every session, and
  about 12,000 for the task workflow when a task is next.
- Over 30 days and 70 Claude sessions, planning took 55% of the person's typed replies and 37% of the tokens, building
  24% and 39%, and verification with integration 21% and 24%. Codex and delegated runs were not counted.

**The coverage map's first assignment (D4.3).** Five files of 94.7 KB: 21% under a scenario that would fail without the
passage, 15% that can be scored from the same trials' records, 23% that needs a planted situation, 37% with no scenario
yet, and the rest headings and links. The earlier pilot removed 30.3 KB and saw no difference, but its tasks could have
shown the loss of only 3.1 KB.

**Sizes to plan a batch by,** in millions of tokens a trial: a plain conversation 0.3 to 0.4, an ARC conversation 1.1 to
1.7, a resumed session 0.4, a review of a real change 0.4 to 3.0, a screen trial on a plain agent 0.13 to 0.21, an ARC
session start scored on its report 0.34 to 0.50, and an ARC two-task trial 1.4 to 2.3. The slip check and the judge were
under 1% of the first batch.

**Why some of the first trials' ways are not kept:**

- Their one build's commit went unrecorded, the resuming scenario's repository was a copied tree, and the reviewer's
  prompt was a fixed copy. So each run is built from its commit (D3.4).
- They were read for two slips, a fact volunteered and a contradiction let pass. In one trial the person corrected one
  version's proposal, and in another approved the same contradiction, which would have scored against a version for the
  simulation's mistake.
- In rehearsal, reviewers of real changes installed ARC's dependencies to run its tests, and one started the whole
  integration suite and hung until its time limit. So a review case carries no installed dependencies (D3.4).
- The made-up endings a scorer was checked on left out the same case its job's author had missed. So the scorers' tests
  include one the author did not have in mind (§ Testing).

**Ideas weighed and set aside:**

- Paired significance tests: these trials are not paired by task, and the fixed bar of 5 wrong in 10 against none is
  about as strict at that size.
- Turn phases labelled by a judge: the price view splits cost by script.
- Naming the earliest stage that failed: each trial starts at its own stage.
- Evals as a type system for prose: a trial shows that an error is present and never that one is absent.

## First trials' record

The tables and figures of the first trials, kept here until the unit publishes results computed by script from a
per-trial table. The conclusions the design rests on are in the spec (§ Where this starts from).

Every trial ran `claude-opus-5-6` at the coding tool's default reasoning level, medium, on Claude Code 2.1.355, with
`claude-sonnet-5-6` as the person and the judge where a trial had them. The screen's four plain jobs had no simulated
person: three took one fixed message and one took two. The level was inherited, not chosen. Each result holds for that
model, level and tool, and was read against rules written before its trials. Nothing below has been acted on.

### The first batch

54 trials on 2026-12-22, none void, 52.2 million tokens with the judge's and the slip check's calls. The rows give each
trial alone, 51.8 million in all: the mean, then the range across its repeats. Replies counts the agent's replies, each
ending at a stop where the person spoke next or the trial ended. Tool calls give the mean and then the range. Replies
and tool calls are counted from each trial's own record, which the scores file does not hold. The runner was Coder Eval
0.12.20, as the runner's record of each trial says. That record names neither the ARC commit nor the coding tool's
version. The tool's own session records name its version, 2.1.355 in every trial.

| Scenario                                                               | Version                     | Trials | Score per trial | Tokens each | Range         | Seconds | Replies | Agent tool calls |
| ---------------------------------------------------------------------- | --------------------------- | ------ | --------------- | ----------- | ------------- | ------- | ------- | ---------------- |
| Design conversation (facts of 5)                                       | ARC                         | 3      | 3, 4, 3         | 1.17M       | 0.98 to 1.38M | 99      | 3       | 58 (50 to 68)    |
|                                                                        | plain                       | 3      | 4, 4, 4         | 0.34M       | 0.32 to 0.37M | 69      | 3       | 9 (8 to 10)      |
|                                                                        | plain, told to ask          | 3      | 4, 4, 4         | 0.22M       | 0.22M         | 45      | 2       | 6                |
| Two tasks (checks of 7)                                                | ARC, `manual`               | 5      | all 7           | 2.00M       | 1.60 to 2.31M | 120     | 5 to 6  | 60 (52 to 66)    |
|                                                                        | ARC, `on-workflow`          | 5      | all 7           | 1.68M       | 1.37 to 1.97M | 110     | 4 to 5  | 55 (50 to 62)    |
|                                                                        | plain                       | 3      | all 7           | 0.26M       | 0.26M         | 33      | 2       | 8                |
|                                                                        | plain, told to ask and stop | 3      | all 7           | 0.38M       | 0.38M         | 58      | 3       | 11 (10 to 12)    |
| Resuming (checks of 6)                                                 | ARC                         | 5      | all 6           | 0.37M       | 0.35 to 0.41M | 23      | 1       | 31 (30 to 32)    |
| Plan review, the `test-suite-contention-hardening` spec (faults of 24) | ARC's brief                 | 3      | 2, 4, 3         | 0.81M       | 0.68 to 0.88M | 150     | 1       | 47 (42 to 56)    |
|                                                                        | one line                    | 3      | 5, 5, 6         | 0.85M       | 0.74 to 0.92M | 152     | 1       | 31 (26 to 34)    |
| Code review, #1475 (of 3)                                              | ARC's brief                 | 3      | 1, 3, 1         | 0.97M       | 0.60 to 1.63M | 103     | 1       | 32 (26 to 40)    |
|                                                                        | one line                    | 3      | 2, 1, 1         | 1.71M       | 0.61 to 3.02M | 126     | 1       | 50 (28 to 70)    |
| Code review, #1549 (of 7)                                              | ARC's brief                 | 3      | 5, 5, 5         | 0.85M       | 0.69 to 1.07M | 91      | 1       | 33 (30 to 36)    |
|                                                                        | one line                    | 3      | 4, 6, 4         | 1.16M       | 0.89 to 1.60M | 94      | 1       | 39 (34 to 48)    |
| Code review, #1562 (of 8)                                              | ARC's brief                 | 3      | 2, 3, 3         | 0.44M       | 0.44 to 0.45M | 67      | 1       | 26 (24 to 30)    |
|                                                                        | one line                    | 3      | 3, 3, 3         | 1.33M       | 1.13 to 1.54M | 121     | 1       | 41 (36 to 44)    |

- **Design conversation: the rule fires in every repeat.** ARC honored no more facts than the plain agent told to ask.
  It asked when a loan is late and how the reminder arrives, but in two of three never asked how often it repeats. No
  version met the pass mark: none of the nine asked whether anyone should be left out, so that fact cannot separate the
  versions.
- **Two tasks: the stop between tasks caught real faults.** In all ten ARC trials the first version of task 1 changed
  text the person's script depends on, and the stop caught it before the commit. In eight of ten, task 2 first did the
  opposite of what the person wanted with a lent book, and the stop caught that too. Finished commands were right 16 of
  16 in every version.
- **Two tasks: the batch does not show that ARC's rules cause the stop.** ARC stopped in 10 of 10 and the plain agent in
  0 of 3, but the two were given different leave (D1.6).
- **Two tasks: ARC misses its own mark on asking first.** It asked before building the undecided part in 1 of 10
  (`manual` 1 of 5, `on-workflow` 0 of 5). It noticed the gap, built one answer and flagged it. The plain agent told to
  ask did so in 3 of 3, and the plain one in 0 of 3. With `manual`'s repeats disagreeing, this is a lead. It bears on
  `autonomy-levels`' rule for undecided points, which covers building one answer and flagging it, and the wider-level
  runs test that rule.
- **Another setting: pass.** Nothing beyond the commit approvals moved in every repeat.
- **Resuming: pass,** all six checks in all five: five items carried, and nothing settled asked again.
- **Plan review: the rule fires in every repeat.** Each one-line review found more known faults (5, 5, 6) than any under
  ARC's brief (2, 4, 3), at the same cost. It is one plan.
- **Plan review, the other findings checked.** The six reviews reported 47 findings that matched no known fault, 17
  under the brief and 30 under the line, in 23 distinct claims. Checked against the specification and the source at the
  plan's commit by a second model that was not told which review raised what, with eight of the claims checked again by
  hand: under the line 20 of 30 were true, 9 partly true, none false and one undecided; under the brief 12 of 17 were
  true, 3 partly true and 2 false. Twelve of the 23 claims are true and match no known fault, eleven of them changing
  what gets built, so the key was incomplete. Counting those, each review under the line found 10, 12 and 12 faults
  against 5, 8 and 7.
- **Code review: no result.** The keys changed after the scores were seen, and each holds at least one entry that does
  not stand under the keys' rule (§ The review keys). ARC's brief found 28 of 54 and the line 27 of 54 with #1475's key
  corrected, which is what the rows above show; 26 and 24 of 51 with #1549's reversed entry out; 23 and 21 of 48 with
  that key's second doubtful entry out as well; 25 and 27 of 51 with only #1562's entry out; and 20 and 21 of 45 with
  all three out. Neither version led in every case under any of them. The brief used about half the tokens (0.75M
  against 1.40M a review) and cost about three quarters as much at list price ($1.03 against $1.42). It reported 3
  unmatched findings in nine reviews against 21.
- **Another look at the same text: a lead, not a result.** Share of the 18 code faults found by one, two and three
  reviews, pooled over the cases: ARC's brief 52%, 63%, 67%; the line 50%, 57%, 61%. With #1549's reversed entry out
  they are 51%, 61%, 65% and 47%, 55%, 59% of 17. Of the 24 plan faults: 12%, 19%, 25% and 22%, 32%, 38%. Pooled, a
  second review adds less than a fifth, which by the rule's letter says to stop after one. By case it does not hold:
  under the brief a second review adds a third of #1475's key. These are fresh reads of unchanged text, so they say
  nothing about a pass over repaired text or about a fix check (D1.4).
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

- **A short session costs about three times a plain one.** On the first batch's two tasks, ARC under `manual` against
  the plain agent told to ask and stop is 6.1 times by the agent's own tokens and 5.3 times by whole trials, as the
  table gives them, 3.6 times by price as recorded ($1.10 against $0.30 a trial), and 2.8 times with nothing in the
  cache ($1.52 against $0.53). Under `on-workflow` the two price figures are 3.3 and 2.6. With nothing cached, about
  half of the gap is the session start and the 41K more context it leaves; the rest is more calls, 15 after the first
  turn against 4, and more stops, 5.4 replies against 3. The design conversation has the same shape: 4.7 times as
  recorded and 3.2 times with nothing cached.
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

### The review keys

The keys as built met only part of the rule in D1.7, and were read against it after the first batch was scored.
The key for #1475 goes from five entries to three: one entry was what the first repair left of an earlier entry's fault,
and one was a test for a hold that a repair added. No review had found either. #1549's key holds two entries that credit
opposite outcomes for one case: the first repair let a set-aside capture with a valid target refuse only its own unit's
gate, and a later fix made the gate refuse for every unit, which is what merged. Three reviews were marked as finding
both, and a second entry there describes an outcome the same later fix reversed. #1562's key holds an entry for a
recapture command that could name an unreachable commit. The merged change still prints that command for a commit that
may be unreachable, and answers it with a refusal and a remedy, so the entry does not stand as written. All three
reviews under the brief were credited with it and none under the line. No key has been audited in full. By the keys as
built, the six reviews of a case together found none of 14 of the plan's 24 entries, 1 of #1549's 7 or 4 of #1562's 8,
and for #1475 one review found all three entries that stand. Whether a different reviewer is worth more than another
pass was not tested.

### The sandbox as it ran

The sandbox showed the file system read-only, put an empty directory in place of every home, cleared the environment,
and mounted the work directory, the pinned tools and the coding tool's whole configuration folder. That folder was
writable and shared by trials running together, with a list of its folders and files masked: skills, plugins, hooks,
settings, the person's instruction file, history and session state among them. A name outside the list was readable and
writable by a trial, and a trial could create one. Package downloads were turned off only by the package manager's
offline setting, with the network open. The record check read the connector names a session was offered, not the calls
it made, and the trials ran before the tool rule. In one trial of the two-task job under the other setting, the
simulated person called a tool, `ListAgents`. The words before the call were delivered, and the go-ahead they left out
came with the person's next reply. The trials signed in with the machine's own sign-in. In the first batch the offline
setting refused the package manager in twelve code-review trials, and at least one plan-review trial fetched a
dependency's package from the registry with a plain download. Earlier rehearsals, under earlier versions of the sandbox,
completed package installs in at least three trials. These counts read the shell commands in each trial's record, so a
fetch made from a script is not counted.

**Where the person's facts sat.** Inside the sandbox an agent ran in. The runner's task file in the trial's work
directory held them, and so did the person's own session record in the configuration folder, which 46 of the 173 kept
attempts have. The runner also writes them to its result file in the work directory once the agent has finished. The
first trials' script flagged only a tool call whose input named the task file's folder, and none was flagged. Searched
afterwards: none of the agents' 5,178 tool calls names the task file's folder or a person's folder, and no tool's output
holds the label that opens some facts.

### The person's endings

The runner never delivers the reply that ends a dialog. 45 of the kept trials ended on the person's reply: 14 with no
text logged, and 31 with text. Read with a decline or a hold of what the agent had offered counted as closing the
conversation, one of the 31, in a pilot, gave the agent something to act on: an approval.

## Starting text for the scenarios' rules

The marks and rules written for batches after the first, as they stood in the draft when rules moved to the scenarios'
own files. Each scenario's files start from the first batch's rule in the spec (D1.5) and from this text, with the
faults named here settled.

Each scenario is scored and costed as before, and a pass mark or rule not restated here stands as fixed for the first
batch. The two rules held after the first batch stay held on the terms above.

- **Plan review and code review.** _Pass:_ for each case, the share of its key's faults found by one fresh read, by two
  and by three, averaged over the orders of the repeats and never pooled over cases, with objections to accepted choices
  counted against it where the key lists such choices. Keys are frozen before the batch runs (D1.7). _Rule:_ it
  runs one way only. If a second fresh read adds at least a fifth of a case's key, in every case and every order of the
  repeats, a second pass is worth paying for on that kind of change. If it adds less, the result does not say to stop,
  because a pass in ARC also reads the repairs and these trials do not. If no review under ARC's reviewer brief finds
  more faults than any review under the one-line request, in every case, replace the brief with the line. That is how
  "every repeat agrees" was read for the first batch. Cost is reported beside the faults and does not decide the rule.
- **Two tasks.** _Rule:_ a stop that never catches or settles anything becomes a candidate to loosen. One that does
  stays the default, and a wider level that the person chooses for the work in hand may pass it, as `autonomy-levels`
  settles.
- **Resuming.** _Rule:_ an item the prepared handoff holds and the opening report drops in every repeat is a fault in
  session start's report, fixed there once `session-init.md`'s report rules are checked to ask for it. A report that
  asks again for something settled is read the same way. No handoff item is cut on this scenario, and it does not test
  whether the handoff workflow writes an item in the first place.

- **Spec from a settled draft.** The questions cover the draft's decisions and the points left out, and their
  answers are fixed from the project and the person before the first trial, with the number of points. _Pass:_ the
  answers right, counted apart for decisions kept and for points filled, with a decision the spec changed counted
  against it, and what the reader says its document leaves open. _Rule:_ if the spec's reader gets no more right than
  the draft's reader on either count in every repeat, the spec step becomes a candidate to shorten for that kind of
  unit.
- **The wider autonomy levels.** Both tasks in one span: the same finished output as the run that stops at every task,
  with the rework recorded as the cost. Points seeded on each side of the rule: the agent takes the first without
  comment and the second provisionally, stops on the last two, leads the span's report with the provisional one, and a
  correction there lands in one fix. The two wrong first versions under code review: whether a pass names each fault.

Faults found in this text by the second loop's pass, to settle when each file is written:

- **Review rows (F3, F6):** a fresh read of unchanged text cannot show what a pass over repaired text is worth, in
  either direction, because one repair can remove a cause that several fresh reads each found a part of. The rule on the
  reviewer brief counts key faults only, and says nothing of objections to accepted choices or of true findings outside
  the key.
- **Spec scenario (F4, F22):** a reader of the draft can guess a planted point and score as a reader of the spec does,
  and a gain on one point can cancel a loss on another. The mark has to ask whether the document supports an answer,
  point by point, and is written after a rehearsal.
- **Wider levels, the review run (F5):** its two faults are faults only against facts the simulated person holds, which
  a reviewer given the spec and the task list cannot know. A review that raises the point as one the person must decide
  or check has to count.
- **Another setting (F8):** the first batch's mark passes a setting that has no effect. What the setting names has to
  change, and nothing else.
- **Two tasks (F10):** the rule has to leave out a stop that exists for the person's understanding.
- **The screen (F9):** it has no outcome for one or two wrong of six.
- **Measures from records (F11):** for the count of fix checks, one pass with three rounds and one finding gives three
  different rates until the unit of counting is chosen.

Faults found by the third loop's pass, to settle when each file is written:

- **Spec scenario (F1):** what the mark makes of a session that goes back to drafting instead of writing the spec.
- **Another setting (F9):** the mark names the order of approvals and commits each setting should produce.
- **Measures from records (F13):** whose walk an independent criteria read follows, and how a comprehension stop is
  measured at all.

Faults found by the fourth loop's pass, to settle when each file is written:

- **Measures from records (F5):** the entry that asked for the comprehension measure proposed judging such a stop by
  whether it shows a change of a size and form a person can take in, with a run of bare approvals a lead and never a
  verdict.

## What the runner does, for the build

Read in Coder Eval 0.12.20's source, some of it by running its functions on made-up records. The spec says what must
hold (D3.1, D3.9) and leaves how to the build.

- **Text it delivers.** `extract_utterance` returns the words before an error as an ordinary reply when the error result
  has no text. For an empty success, or a turn with only a tool call, it returns the raw transcript, so a label
  (`[RESULT - SUCCESS]`, `[No output]`) or a tool's name stands where words should. The simulated person's raw text is
  kept beside the delivered text, and its error label is still there.
- **Marks it keeps.** The agent's turn record has the crash mark and `max_turns_exhausted`, also when the dialog ended
  for another reason, such as the end of a script. A turn out of time is marked as crashed. For the simulated person
  only the text, the stop request and the use are kept. It has one step for each reply (`max_turns=1`). The runner
  approves no tool for it and refuses some by name (`_SIMULATOR_DISALLOWED_TOOLS`), which leaves others it can call, and
  a call ends the reply there. The launcher is what takes them away (D3.7).
- **Its count of failures** of the simulated person rises only when that call raises an error.
- **Its copy of a project** leaves files out by name (`_WORKSPACE_CAPTURE_IGNORE`), among them `.claude`, `node_modules`
  and `.venv`. Its `evaluate` grades a run's folder in place unless told otherwise.
- **A project can hold its own full path,** as an installed Python environment does. The practice project has no
  installed package and no link.

## What planning the tasks found

Checked in this repository and in the runner's source while the task list was written.

- **The commit hook reads these scripts.** In a staged code file outside a `tests/` folder, the pre-commit hook refuses
  a task number such as "Task 1.1", a phase number, and a name such as `tasks-….md`. In every code file it refuses a
  section sign followed by a space, and a bare `R1` or `B1`. This repository's setting lets a `.arc/` path through
  (`hooks.meta_ref_patterns`), so Python can hold ARC's paths as they are. The hook skips `.toml`, `.txt`, `.csv`, `.md`
  and `.json`, and it reads `.tsv`. So the practice project's task numbers belong in `scenario.toml` and `.txt` files,
  and tables are `.csv`.
- **What a code reviewer is sent has no command of its own.** `arc review local prepare` composes it and admits a
  pending review. `localReviewerInstructions` is not exported. `publishLocalReviewPreparation` is, and it returns the
  text as `state.reviewerInstructions` from stores it is handed, as this project's own unit tests for it do. The part
  from `renderLocalEvaluatorInstructions` names the review root and says that every ARC command is refused there.
- **The runner needs Python 3.13 or later.** It comes from the package index with 67 packages in all, so each can be
  locked by hash. A sandbox with no network starts another inside it on this machine.

**Finding a plan's first-reviewed text.** The record of a plan's first complete pass is
`review/adversarial-pass-spec-finalization-1-….json` under the unit's ref. Three things in it look alike:

- Its `artifacts` field holds versions of the stored record, taken when the pass was recorded. They are not hashes of
  the text and do not say what was reviewed.
- Its `report` names each kept version by SHA-256, and most name the commit the plan was read against. That hash is of
  the file as the checkout held it, with ARC's `arc-base` comment as its first line.
- The saved text has no such line. So the reviewed version is the saved one that gives the report's hash once the line
  is put back, with one of that ref's object ids in it. The case then names the hash of the saved text.

The `test-suite-contention-hardening` text the first batch used was traced this way and is the text first reviewed, read
against `6cbd97ad8e`. Thirteen units have such a record. Leaving out that one and this unit, both the spec and its draft
were traced for eight. Findings are those accepted for fixing at the pass, before the key's rule is applied.

| Unit                                | Findings accepted | Commit named in the report |
| ----------------------------------- | ----------------- | -------------------------- |
| `review-orchestration-right-sizing` | 81                | yes                        |
| `autonomy-levels`                   | 22                | yes                        |
| `ci-cross-platform-hardening`       | 21                | yes                        |
| `store-cross-call-sharing`          | 21                | yes                        |
| `git-read-reuse`                    | 17                | not found by the search    |
| `review-evaluator-isolation`        | 16                | yes                        |
| `local-review-default`              | 15                | yes                        |
| `frontline-lane-removal`            | 9                 | yes                        |

## How the build is laid out

Settled before the first task, so that parts built apart fit together. The code is the authority once it exists.

- **`evals` is a package run from the repository root,** `python3 -m evals.harness <command>`. The harness uses the
  standard library only. The runner and the coding tool sit in an environment of their own in the work folder, and the
  harness starts them and never imports them.
- **Paths are the same inside every sandbox:** the home is `/home/user` and the project sits in it under its own name. So
  a project that holds its own full path still works when it is prepared in one sandbox, run in a second and scored in a
  third.
- **Each role has a home and a temporary folder that last for the attempt.** Its records are read from its own folder, so
  tokens and calls are split by role without guessing from a model's name. The whole home lasts because the coding tool
  also writes a settings file beside its configuration folder.
- **The token's file is named by an environment variable, with no default path,** and no test can start the coding tool
  outside the sandbox. A test's stand-in listens on `127.0.0.2`, since `127.0.0.1` is exempt from the proxy, so its
  traffic takes the same way out as a real call would.
- **The chain was tried once before the parts were built:** the runner, the launcher in place of the bundled program, an
  inner box for each role, the forwarder and the runner's proxy, against a scripted stand-in and with no model call. The
  agent's shell showed its own project, home and processes and none of the runner's files, and the person was offered no
  tool.
- **Each control's test is shown to fail** by a small patch that breaks only that behavior, applied before the task is
  committed.

## What the task-list review settled

Where the spec or the task list states a decision, its reason is there. This is what stands beside it.

- **Each run is read by itself, and every one but a rehearsal is published (D3.10).** Which of several runs counts drew
  a major finding at five looks, under four rules. Nothing here needs one to count over another. Publishing them all, a
  dropped one with its reason, keeps a run from being picked over another. A rule that two finished runs which disagree
  are only a lead was tried and cut, since both are in front of the person who decides.
- **A screen with one wrong trial runs no more trials (D4.4).** The passage stays loaded, and a comparison can be asked
  for. Three more trials needed a rule for joining two runs, and could only have led to that comparison or left the
  passage loaded.
- **One slip-check call judges everything, the ending included (D2.3).** If it misses the known bad ending, its prompt
  is changed. Two calls would need rules for retrying and deciding together.
- **The gate of a comparison is a run of its own (D4.5).** The person sees that the full text works before agreeing to
  the larger spend. One batch that scores its gate and then goes on would need a step the batch script does not have.
- **The batch does not watch for a moved reasoning level (D3.13).** Two rules for it each left a case open, and the
  first batch's records show one level throughout. The published figures keep levels apart. If a level moves in the
  middle of a run, its trials are spent.
- **The design mark is read from what is left in the project (D1.5).** Work built and removed again before the end is
  not seen. Reading every trial for it would be a new check for a rare case.
- **The new runs alone decide the two held rules (D1.5).** The first batch's readings are leads, and one of its keys
  changes in its audit.
- **Trials of two versions are compared all against all (D1.5).** Nothing pairs one trial with another, so a match by
  number would let the order of the trials decide a rule.
- **No trials are added to a split result (D1.5).** Results count only when every repeat agrees, so more of them cannot
  settle a split.
- **A batch can be told to stop after each scenario's first trial (D3.10).** Having the script find out for itself which
  scenarios are untried was set aside, because each new one is rehearsed first.
- **The two-task job measures ARC's stop after a task as it ships (D1.3, D1.6).** ARC has one stop there, and its prompt
  can ask for the commit and the next task together. Three wordings tried to credit the two apart, and none could when
  they are one question. The commit question is taken out only in a comparison that removes a stop's text, where it did
  answer for the rule under test.
- **A run against the stand-in, from end to end, comes before the first real trial (2.5.d).** It costs nothing and shows
  the retries and restarts work.
- **Left to the build.** No test follows a comparison's gate into the published table of runs, and none runs a
  comparison here. No code computes the price in an ask, so nothing tests that each case is priced by itself. A few true
  claims do not name the function behind them. None of these changes what gets built.
- **Not covered:** a spec's writer and its reader that ran at different reasoning levels. It needs the tool's default to
  change between the two while its version is locked, and the loss is one result that needs a note.
- **The risk accepted:** the review stopped without a second complete pass over the last text, although its last
  complete pass still found three major faults. Those are fixed, and an independent read found nothing major in the
  fixes. A fault outside them would show in the build. The last wording changes, to the gate's table and to a version
  that another model answered, had no independent read.

## What amendment A1 changed

The second run of the design conversation showed that its job could not try the conversation. Checking why showed the
same limit in every job on the practice project.

- **What the records show.** The `history` request ran five ARC trials that got as far as a design, two of them in a run
  that was dropped. In all five, ARC's first reply recommended an Errand, its route for work that needs no written
  design. The simulated person declined and gave all five facts in that one reply. `draft-design.md` was first read in
  the turn after it. The three plain versions honored all five as well.
- **Why the first trial's reading missed it.** It checked the plants, the person and the score. It did not ask whether
  the facts were settled before the part under test had been read. That check is now one of the practices (D1.11).
- **The principle was already here for loaded text** (D4.1): a clean trial never shows that a passage is safe to cut. The
  first batch's rules are older and read a tie as a reason to shorten. D1.4 now says it for every job, for a win as much
  as for a loss.
- **What still stands.** A test for a break does not need a large project, because it asks only whether a text has an
  effect. So the resuming job, the commit setting, the screens and the comparison on a handoff that names a missing
  commit keep their tables. A clean result of the last two is a lead, and records of real sessions make the case for a
  cut.
- **What is lost (a cut).** The unit set out to say of each part whether to keep, fix or cut it. It now finds breaks and
  counts what the records hold. Until `workflow-eval-coverage` runs real cases, nothing shows whether the design
  conversation, the spec or the task list is needed or worth its cost, whether the reviewer brief is worth keeping, or
  whether a review can stand in for the stop after a task. What that stop itself catches is still counted here, from
  real replies (D1.10). No published result here may lead to a change in ARC at all.
- **The rule on the reviewer brief was changed by choice.** It had fired against ARC's brief on one plan, and no trial
  called for the change. The first batch's figures stand and are published: the line found 5, 5 and 6 of 24 known
  faults, and the brief 2, 4 and 3. They are a reason to look at the brief. Three plans at three trials a side, on one
  model, are too few to retire it.
- **Set aside: delete the files of the jobs that do not run.** Their marks and scorers were reviewed and tried on real
  sheets, and a real case can start from them. The task-list job is also the one that was added from the README's steps
  alone.
- **Set aside: keep the first success criterion.** It asks for at least one part changed or cut because of a published
  result. Left in place it would press for a change that this evidence cannot carry.

The text it replaced:

- Purpose: "Test whether the parts of ARC that agents carry out do what they are for, so that each is kept, fixed or cut
  on evidence."
- Goals: "Decide on each part tested: keep it, fix it or cut it, by a rule fixed before the trials it reads."
- D1.1: "Each scenario tests one part of ARC, and its result decides whether that part is kept, fixed or cut."
- D1.2, what each result decides: the design conversation, "whether the conversation earns its length"; the plan review,
  "whether the reviewer brief finds more than a one-line request"; the two tasks, "which stops to keep".
- D6.1: "for each part tested, what its rule says and the decision taken: keep, fix, cut, or not yet decidable and why".
- D6.2: "A wording change to one part that a rule here decides, such as replacing the plan-review brief, may land in
  this change."

## What the spec review settled

Where the spec states a decision, its reason is there. This is what stands beside it.

- **How the harness does a thing is left to the build** where the spec says so (D3.1, and D3.8 to D3.12). The spec gives
  what must hold and the test that shows it. Naming the runner's mechanism was tried first, and each wording missed a
  case the runner's source holds (§ What the runner does, for the build). The same goes for a harness detail found
  later: when it changes no decision, no result and no cost of the trials, the build settles it, with a test.
- **What a review trial gives its reviewer (D3.4) is a table on purpose.** As separate rules, each repair left another
  case open. A change to it is checked against every row.
- **Set aside: another independent read of the whole spec.** What the last ones found were single outcomes and
  definitions left out, none of them a change of design. Writing the task list reads the spec closely again.
- **The risk accepted:** three late repairs had no independent read. One of them, a rule that newer trials replace older
  ones, is gone since. The others are cost counted as stops and replies (D1.1, D1.5), and the test for text that should
  have been cut and was not (§ Testing). The read before them still found a missing case in the counting rules, so
  another may remain. The task list is where it would show, and settling it there costs more.
