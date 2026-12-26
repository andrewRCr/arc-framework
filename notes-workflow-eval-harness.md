# Notes: workflow-eval-harness

## What drafting settled

Four review loops read the draft: three ended in a return to shaping, and the fourth was stopped. This is what they and
the shaping between them settled, with the reasons, what was set aside and what each gives up. Where the draft states a
decision, its reason is here.

- **Three things moved to `workflow-eval-coverage`:** the trial of a fix check, the handoff removal test, and the run on
  an API key. Until that unit runs, nothing tries whether a planning fix check is worth its cost, and no handoff item
  can be cut on this unit's evidence. No run here needs a key. One count stays here as the part of the first that needs
  no trial: from stored review records, how often a planning fix check found something critical or major, and how often
  the repair had caused it (§ Scenarios, from records).
- **The draft's results hold conclusions only,** with their tables and figures kept here (§ First trials' record). Three
  looks running found a figure in the draft that said more than its record did.
- **Code-review shares from the first batch decide nothing.** The keys as built held entries that do not stand under the
  keys' own rule, and the shares moved each time the keys were read again, so every key is audited before the batch it
  scores.
- **Regression between two ARC versions:** a check that held in every repeat at a scenario's last result and fails in
  two of three now is listed as a possible regression. Only a side-by-side rerun of the previous and the changed ARC,
  ten trials a side, can show one. A change of model or reasoning level resets every baseline, and the command reports
  and holds nothing. Reading each check, and not the whole mark, was chosen because by whole marks only two of the seven
  scenarios could ever be listed after the first batch.
- **The build under test:** a run is built from the commit under test: the CLI packed from it, every starting repository
  rebuilt with that build, the reviewer's prompt read from that commit's text, and the commit recorded in each result.
- **Where rules live:** with the scenario, as its own files, changed only by reviewed commits. This replaces the single
  set of rules for later batches settled after the first loop's fix check. It is a cut of text and of no scenario: the
  spec will not state later batches' rules, so a flaw in one is caught at its commit's review and not at the draft's.
  Each comes back when its scenario's files are written and reviewed before the scenario's first batch. The wordings
  that left the draft are below (§ Starting text for the scenarios' rules).
- **Established practice:** the draft names the practices it follows: a regression test read over repeats, an ablation
  read as mutation testing reads a surviving mutant, preregistration by commit, and Fisher's exact test for the
  comparison's two decisive rows. The runner's own features come before a script of ours, and the first trials' scripts
  are compared with what the runner ships before the draft says how the trial boundary is built.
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
  own invocation. A stop and a token cap that span a batch, the check on what the simulated person said and the release
  listing stay ours, because the runner has none. The judge stays ours too: the runner's judge with no tools needs an
  API key, which a run on the normal sign-in does not have.
- **Size, and two runs that move (a cut):** the unit stays one design unit, gauged by the expected size of its spec and
  diff and not by hours, with the published results built before the release command and a check right after them. Two
  of the three wider-level runs go to `unit-scoped-review`'s inbound list, because they wait on loaded text that unit
  writes and would hold this unit open on its schedule. What is lost: nothing in between, since their results are first
  used in that unit's spec; that unit takes on writing two scenarios and a dependency on this one. This reverses the
  earlier decision that all three stay here. Two other moves were weighed and set aside. Splitting the instrument from
  its first results would cost a second spec and task list and land the results second, and nothing needs the instrument
  landed before them. Moving the release command out would take the one-command half of the success signal from this
  unit, and it is built last anyway.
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
- **A listing skips the release in which a scenario's own files change (a narrowing).** A release run is read against
  the last result only when the scenario's own files, the harness scripts among them, have not changed since. What is
  lost: that one release's listing, each time. It returns at the next release, read against the new result. Keeping a
  listing across such a change was set aside: it would mean grading the last result's records again under the new files,
  a step added to a listing that decides nothing.
- **A rerun after such a change is kept, under one rule:** a rerun's two sides differ in the ARC build and in nothing
  else, and with no listing it reports counts only. Dropping it was set aside: in a release that changes a scenario's
  files or the harness scripts, a regression in that scenario would be neither listed nor shown, and would pass into the
  new baseline.
- **The slip check is made as each trial ends.** That keeps the stop on a run of slips, and moves one call that already
  existed. The lighter alternative, a void found at scoring stopping only reruns, would have cut that stop.
- **The batch script's controls are decided by what each protects, and their exact terms are the spec's.** Three
  wordings that stated the mechanics each failed a review: they promised what the script cannot observe, or named
  settings in place of the property. The exact terms are requirements for the spec, each with a test, and the cases
  reviews found are in the draft's § For the spec. What this gives up: those terms are reviewed at the spec's review and
  not at the draft's. No control and no behavior is dropped.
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
  verification and the local path of preparation could run inside the trial boundary. They go to the later unit for the
  order the draft gives. A scenario for either plants a fault that the earlier stages let through, and which faults get
  past the task stops and the reviews is what this unit's first results show. A verification scenario here, with a plant
  chosen now, was set aside. What is lost until the later unit lands: this unit has no scenario for those stages, so an
  edit that changes how they behave can go unnoticed. Two things reach verification sooner: the count from records kept
  here, and the run to `unit-scoped-review` that continues through verification.
- **A rerun is given its two commits, each named as the previous ARC or the changed one.** A listing supplies them, and
  with no listing the person names them. Three rules that derived the previous one each failed a review: from the
  listing alone, from the result before the release run, and as the earlier of the two.
- **How a failed gate is read, for later comparisons:** a full text wrong in all three trials is a fault in the passage,
  and a gate failed with its trials disagreeing is a lead, as disagreeing repeats are elsewhere. What a gate reports
  when fewer than three of its trials count is left to the spec.
- **An ending may only close the conversation.** The runner never delivers the reply that ends a dialog, so an ending
  that gives the agent anything to act on voids the trial. Naming the kinds of content, a correction or an approval, was
  tried first and missed a fact given for the first time in the ending.
- **A trial whose agent was shown what its scenario hides is void.** How the person's facts are kept from the agent, and
  how each record is read for them, is the spec's. A check that named one place and one kind of call was tried first,
  and the facts sat in more places than it watched (§ The sandbox as it ran).
- **What a draft holds:** a detail stays in the draft only if a decision would change were it different. The rest sits
  under the draft's § For the spec, one line each, which reviews of the draft leave ungraded and the spec settles or
  drops. The cases for the build's tests moved there from this file, and the account of why the CLI's freshness note is
  silent left the draft, since this file holds it and no decision there rests on it.
- **Where the review of the draft stopped, and the risk accepted.** Four loops reviewed it. Three ended in a return to
  shaping, and the fourth was stopped after one complete pass and two checks of its fixes. No complete pass came back
  without a major finding. Counted by cause, the fourth loop's major findings fell from four to two to one, and three
  passages each drew a finding at three looks in a row: the claim about stages, how a rerun gets its two builds, and how
  a failed gate is read. At the third look none was repaired again: the first was decided, the second cut, and the third
  left to the spec. The last six repairs were read by no independent reviewer. The spec's own review reads the whole
  design again.

## First trials' record

The tables and figures of the first trials, kept here until the unit publishes results computed by script from a
per-trial table. The draft's § First results holds the conclusions drawn from them.

Every trial ran `claude-opus-5-6` at the coding tool's default reasoning level, medium, on Claude Code 2.1.355, with
`claude-sonnet-5-6` as the person and the judge where a trial had them. The screen's four plain jobs had no simulated
person: three took one fixed message and one took two. The level was inherited, not chosen. Each result holds for that
model, level and tool, and was read against rules written before its trials. Nothing below has been acted on.

### The first batch

54 trials on 2026-12-22, none void, 52.2 million tokens with the judge's and the slip check's calls. The rows give each
trial alone, 51.8 million in all: the mean, then the range across its repeats. Replies counts the agent's replies, each
ending at a stop where the person spoke next or the trial ended. Tool calls give the mean and then the range. Replies
and tool calls are counted from each trial's own record, which the scores file does not hold. The runner was Coder Eval
0.12.20, read from the installed package; no trial's record names it.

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
  0 of 3, but the two were given different leave (the draft's § Baselines).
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
  nothing about a pass over repaired text or about a fix check (the draft's § Pass marks and rules).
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

The keys as built met only part of the rule the draft states, and were read against it after the first batch was scored.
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
it made, and the trials ran before the tool rule. The trials signed in with the machine's own sign-in. In the first
batch the offline setting refused the package manager in twelve code-review trials, and at least one plan-review trial
fetched a dependency's package from the registry with a plain download. Earlier rehearsals, under earlier versions of
the sandbox, completed package installs in at least three trials. These counts read the shell commands in each trial's
record, so a fetch made from a script is not counted.

**Where the person's facts sat.** Inside the sandbox an agent ran in. The runner's task file in the trial's work
directory held them, and so did the person's own session record in the configuration folder, which 46 of the 173 kept
attempts have. The runner also writes them to its result file in the work directory once the agent has finished. The
first trials' script flagged only a tool call whose input named the task file's folder, and none was flagged. Searched
afterwards: none of the agents' 5,178 tool calls names the task file's folder or a person's folder, and no tool's output
holds the label that opens some facts. In 18 of the 49 attempts whose person held facts, a tool's output holds a run of
30 characters from a fact, 135 runs in all, and in every one the person had said those words in the conversation or the
agent had written them first. The search cannot see a shorter run or a paraphrase.

### The person's endings

The runner never delivers the reply that ends a dialog. 45 of the kept trials ended on the person's reply: 14 with no
text logged, and 31 with text. Read with a decline or a hold of what the agent had offered counted as closing the
conversation, one of the 31, in a pilot, gave the agent something to act on: an approval.

## Starting text for the scenarios' rules

The marks and rules written for batches after the first, as they stood in the draft when rules moved to the scenarios'
own files. Each scenario's files start from the first batch's rule in the draft and from this text, with the faults
named here settled.

Each scenario is scored and costed as before, and a pass mark or rule not restated here stands as fixed for the first
batch. The two rules held after the first batch stay held on the terms above.

- **Plan review and code review.** _Pass:_ for each case, the share of its key's faults found by one fresh read, by two
  and by three, averaged over the orders of the repeats and never pooled over cases, with objections to accepted choices
  counted against it where the key lists such choices. Keys are frozen before the batch runs (§ Scenarios). _Rule:_ it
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
- **Spec from a settled draft.** Its pass mark and rule are in § Scenarios.

- **Spec from a settled draft, in full.** The questions cover the draft's decisions and the points left out, and their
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

Read in Coder Eval 0.12.20's source, some of it by running its functions on made-up records. The spec says what must hold
(D3.1, D3.9) and leaves how to the build.

- **Text it delivers.** `extract_utterance` returns the words before an error as an ordinary reply when the error result
  has no text. For an empty success, or a turn with only a tool call, it returns the raw transcript, so a label
  (`[RESULT - SUCCESS]`, `[No output]`) or a tool's name stands where words should. The simulated person's raw text is
  kept beside the delivered text, and its error label is still there.
- **Marks it keeps.** The agent's turn record has the crash mark and `max_turns_exhausted`, also when the dialog ended
  for another reason, such as the end of a script. A turn out of time is marked as crashed. For the simulated person
  only the text, the stop request and the use are kept. It has no tool and one step for each reply, so it cannot run out
  of steps.
- **Its count of failures** of the simulated person rises only when that call raises an error.
- **Its copy of a project** leaves files out by name (`_WORKSPACE_CAPTURE_IGNORE`), among them `.claude`, `node_modules`
  and `.venv`. Its `evaluate` grades a run's folder in place unless told otherwise.
- **A project can hold its own full path,** as an installed Python environment does. The practice project has no
  installed package and no link.

## Spec review, while it runs

This history is cut when the review ends.

**Pass 1, of 2.** Rubric: `assess-design-proportionality`, `design-audit` at its spec audit point, and `spec-review` at
`detailed`. The reviewer was independent, on a disposable clone. Its report is `990d02e7….md` and its prompt
`e06c19b6….md`, in the unit's `adversarial-review` scratch folder. Every finding was checked at source, and all eleven
were approved as fixes. All but F3 are local corrections.

| Finding | Grade | What the spec now says                                                                                                                                                           |
| ------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1      | major | D1.7: a plan case names the commit its plan was first reviewed against, and the trial's repository is the project there. An entry whose truth rests on anything else is dropped. |
| F2      | major | D3.4: the reviewer's prompt is filled from the methods that choose its rubric, and a review scenario names them.                                                                 |
| F3      | major | New design. D4.4, D5.2, D5.3: a screen job has its own terms for a release run, a last result and a further step.                                                                |
| F4      | major | Terms, D3.4: in a rerun the commit under test is the changed ARC's, and the previous one is not checked against the checkout's files.                                            |
| F5      | major | D5.1: a run whose reasoning level moved is unfinished until its plain trials have run at the new level.                                                                          |
| F6      | major | D3.9, D3.10: a judge that gives no answer never voids an attempt. The draft voided it. A trial can cost up to two million tokens, and the judge reads kept records.              |
| F7      | major | D3.5: scoring that runs a trial's project, or Git in it, is boxed with no network and no token.                                                                                  |
| F8      | major | D3.7: the simulated person, the slip check and the judge each start with no tool.                                                                                                |
| F9      | major | D3.1, D6.1, criterion 12: figures come from a result's tables, with one for each reading that has no trials.                                                                     |
| F10     | minor | D1.7: the first batch's four cases are named.                                                                                                                                    |
| F11     | minor | D3.1, § Checks in this repository: two claims about the checks are narrowed.                                                                                                     |

One correction was made while grounding the fixes: D3.4 also says the prompt carries the rubrics' text, because a
review case's repository holds ARC's older copies.

**Fix check, round 1 since pass 1.** The reviewer was independent. Its report is `73f6dc70….md` and its prompt
`a0f950ff….md`, in the same folder. Every finding was checked at source, and all seven were approved as fixes. Each
finding's origin is a pass 1 fix, or a gap that fix left. Two causes hold five of them, and each is settled by one stated
rule, which is new design.

| Finding | Grade | Cause                | What the spec now says                                                                                                                             |
| ------- | ----- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1      | major | review trial inputs  | D3.4 states what a review trial is given and where each part comes from. A case's repository holds no later commit, other branch or review record. |
| F2      | major | review trial inputs  | D3.4: a code reviewer's prompt is the instructions the CLI composes for a local review, not the text of the Markdown methods.                      |
| F4      | major | review trial inputs  | Terms, D3.4, D5.5: a rerun has two commits under test, and only the scenario's files are matched to the changed ARC's.                             |
| F3      | major | trials read together | D5.3 states when trials make one result. An unfinished run or a screen's next step is dropped when they no longer match.                           |
| F5      | minor | trials read together | The same rule. Graded below the reviewer's major, since D3.13 already forbids the comparison.                                                      |
| F7      | major | figure inputs        | D6.1: a figure that needs more than a trial's totals has a table with a row for each model call.                                                   |
| F6      | minor |                      | § Testing: the scoring sandbox's test also shows that no token is there.                                                                           |

Two corrections were made while grounding these fixes: D3.4 and D5.5 no longer say that a review case's repository is
rebuilt with the ARC build.

**Fix check, round 2 since pass 1.** The reviewer was independent. Its report is `7c2ed53f….md` and its prompt
`2cd5203c….md`, in the same folder. Every finding was checked at source, and all three were approved as fixes. The same
two causes had now drawn findings in three looks in a row, so both rules were cut back to what must be true instead of
being repaired again. If the next look finds either cause, it goes back as a design decision, with no further repair.

| Finding | Grade | Cause                | What the spec now says                                                                                                                                                                                                                                  |
| ------- | ----- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1      | major | review trial inputs  | D3.4 states what must be true: both reviewers get one repository and are told one target, and nothing there shows how a fault was settled. How ARC's brief is composed moves to the scenario's own files, with a line in D1.3's table for their review. |
| F3      | minor | review trial inputs  | D3.4: a commit whose brief those files cannot compose is refused before any trial. Graded below the reviewer's major: it takes a hand-picked old commit.                                                                                                |
| F2      | major | trials read together | D4.4, D5.1, D5.2, D5.3: the release list shows only what is due. A run is continued at its own commit, or the scenario runs afresh.                                                                                                                     |

**Fix check, round 3 since pass 1.** The reviewer was independent. Its report is `e2e7401c….md` and its prompt
`393f5bc5….md`, in the same folder. Every finding was checked at source, and all three were approved as fixes. The same
two causes came up for a fourth look, and the cut in round 2 had dropped three requirements with the mechanics. Each
cause was a question the design had never answered, so each is now settled as a stated rule. Reopening the two sections
under a new review was the alternative, set aside because each question has a short answer that covers every earlier
finding on it. If the next look finds either cause again, the recommendation is to reopen them.

| Finding | Grade | Cause                | What the spec now says                                                                                                                                                                                                                                                                    |
| ------- | ----- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1      | major | review trial inputs  | D3.4: every ARC text the reviewer works by, and whatever those send it on to, comes from the commit under test. The plan or change, the source and the project's description of itself come from the case. The brief is the one for a first complete pass, with no rubric a project adds. |
| F3      | minor | review trial inputs  | § Testing: a commit that cannot supply ARC's side is refused before either side of a rerun starts.                                                                                                                                                                                        |
| F2      | major | trials read together | D5.3: a scenario has one open release run, its newest, and only that one can be continued. A fresh run ends the chance to finish an older one.                                                                                                                                            |

Two corrections were made while grounding these fixes: D5.3 says that closing a complete run leaves its result in place,
and D5.5 names ARC's side of the brief in place of the reviewer's prompt.

**Fix check, round 4 since pass 1.** The reviewer was independent. Its report is `e817e0fb….md` and its prompt
`83cecfdc….md`, in the same folder. Every finding was checked at source and graded minor. The same two causes had now
come up in five looks in a row, each time in text written during the review. So the review ended here, reopened on two
sections, D3.4 and D5.3, which are worked out in full as tables with these three findings in them.

| Finding | Grade | Cause                | What the spec now says                                                                                                                                                                                                                                    |
| ------- | ----- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1      | minor | review trial inputs  | D3.4: for code, ARC's brief is the one the CLI composes for a local review, whichever review source a project has chosen. Graded below the reviewer's major: the hosted route carries the same rubric text, and a trial has no pull request to use it on. |
| F2      | minor | trials read together | D5.3: a run opens with its first trial, so a build that fails or is refused closes nothing. Graded below the reviewer's major: no result comes out wrong.                                                                                                 |
| F3      | minor | trials read together | D5.3, § Failure and recovery, § Testing: a batch started again skips only a scenario whose run has closed.                                                                                                                                                |

**The rework.** D3.4 has a table of everything each reviewer is given and where it comes from. D5.3 has a table of the
four states of a release run. Both were checked against every finding of the ended review and every point settled before
it. Working the states through showed one case that no review had found: a paused batch can hold a scenario it never
reached, and running that scenario later would have replaced a newer result. One rule now covers it and the findings:
the first trial of a run closes every other run of its scenario.

**A new review, pass 1 of 2.** Same rubric, over the whole spec. The reviewer was independent. Its report is
`3bedbf3f….md` and its prompt `cfdc667c….md`, in the same folder. It found nothing on the two reworked sections. Every
finding was checked at source, and all seven were approved as fixes. F1 and F2 share a cause, what counts as one trial
when a scenario has parts. Every scenario was read for other instances, which added the design conversation's requests to
F1.

| Finding | Grade | What the spec now says                                                                                                                                                                           |
| ------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F1      | major | New design. Terms, § Choosing and reading a release's runs, D3.13, D5.5: a case counts as a scenario of its own in a release, and a rerun runs ten trials a build for each ARC version it reads. |
| F2      | major | New design. D1.8: one trial is one writer and one reader, each with its own validity and second attempt. A spec is read for one trial only.                                                      |
| F3      | major | D3.9: a turn is read with the runner's labels taken off, and one that ran out of steps or time voids whatever reason the dialog ended for.                                                       |
| F4      | major | D3.1, D3.2: a trial's project is kept as long as its records, so every check can be scored again until the result is published.                                                                  |
| F5      | major | D6.1, D6.6: the run through the release command is published after it, and moves with the command.                                                                                               |
| F6      | minor | § Checks in this repository: the claim about CI is narrowed.                                                                                                                                     |
| F7      | minor | § Amendments is added.                                                                                                                                                                           |

**Fix check, round 1 since the new pass 1.** The reviewer was independent. Its report is `e93e5ca3….md` and its prompt
`34dfaa06….md`, in the same folder. Every finding was checked at source, and all five were approved as fixes. Each is
about the text of the last fixes, and three causes have now come up twice. If one comes up a third time, the spec keeps
only what must be true and the test that proves it, and the build settles the rest.

| Finding | Grade | Cause                               | What the spec now says                                                                                                                                                                                                                     |
| ------- | ----- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F1      | minor | what counts as one trial            | Terms, D5.4, D5.5: each case counts as a scenario of its own wherever trials are counted, and a listing names the check, its case and its ARC version. Graded below the reviewer's major, since D5.4 already reads each version by itself. |
| F2      | major | what counts as one trial            | New design. D1.8: a writer and its reader are one trial in a result and two to the harness, so every batch rule holds for each.                                                                                                            |
| F3      | major | answers read from the runner's text | D3.9: a turn counts by the runner's marks and the words in the session's own record, never by the text the runner delivers.                                                                                                                |
| F4      | major | scoring inputs                      | D3.1: the whole project is kept from the folder the trial ran in, and each check that runs it gets a fresh copy.                                                                                                                           |
| F5      | minor |                                     | § Checks in this repository: the claim about an earlier pass is cut.                                                                                                                                                                       |

**Fix check, round 2 since the new pass 1.** The reviewer was independent. Its report is `c94b5970….md` and its prompt
`fb3ae292….md`, in the same folder. Every finding was checked at source, and all five were approved as fixes. The three
causes came up a third time, so F3 and F4 are cut back to what must be true and its test. No third fix check follows: the
second and last complete pass reads these repairs with the rest, and whatever changes after it gets a fix check of its
own. From here, a harness detail that changes no decision, result or cost of the trials is left to the build, with a
test.

| Finding | Grade | Cause                               | What the spec now says                                                                                                                                                                                 |
| ------- | ----- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F1      | minor | what counts as one trial            | § Testing: a check that drops under one of two ARC versions is listed, priced and rerun for that one alone.                                                                                            |
| F2      | major | what counts as one trial            | D1.8: a trial counts once its reader does, or once its writer does and has left no spec.                                                                                                               |
| F3      | minor | answers read from the runner's text | D3.9 keeps the rule and its test, and a sentence before D3.1 says that what binds in D3.8 to D3.12 is what must hold. Graded below the reviewer's major: the simulated person cannot reach that limit. |
| F4      | minor | scoring inputs                      | D3.1 keeps the promise that every scripted check can be run again. Graded below the reviewer's major: the practice project depends on no path.                                                         |
| F5      | minor |                                     | § Checks in this repository: such a change is not classed as documentation.                                                                                                                            |

**The new review, pass 2 of 2.** Same rubric, over the whole spec. The reviewer was independent. Its report is
`5c8eaf06….md` and its prompt `58f09f23….md`, in the same folder. It found nothing more on the causes that had kept
coming back. Every finding was checked at source, and all six were approved as fixes, none of them new design. A last fix
check follows. The review ends there if its reviewer grades nothing critical or major. Another complete pass was set
aside: these findings are single outcomes and definitions left out, writing the task list reads the spec closely again,
and a gap found there can still be settled, at a higher cost.

| Finding | Grade | What the spec now says                                                                                                     |
| ------- | ----- | -------------------------------------------------------------------------------------------------------------------------- |
| F1      | major | D3.9, D4.2: in a comparison or a screen, an attempt that did not get its version's text is void, so it is tried once more. |
| F2      | major | D5.4: a check that fails two or all three repeats is listed, and one failure is not.                                       |
| F3      | major | D5.3: a screen's three more trials join its result only when all three count.                                              |
| F4      | major | Terms, D3.13, D6.1: a stop and a reply are defined and recorded apart. The first trials' "replies" counted stops.          |
| F5      | minor | § Alternatives & Rationale: a trial can cost two million tokens or more.                                                   |
| F6      | minor | D3.1, D3.7, D3.8: three claims name the function behind them.                                                              |
