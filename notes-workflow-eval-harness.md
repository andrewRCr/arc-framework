# Notes: workflow-eval-harness

## Contents

- [Scope and design decisions](#scope-and-design-decisions)
- [Owners, figures and sizes](#owners-figures-and-sizes)
- [The first trials, beside the published account](#the-first-trials-beside-the-published-account)
    - [The first batch](#the-first-batch)
    - [Loaded-text trials](#loaded-text-trials)
    - [Where the cost is](#where-the-cost-is)
    - [The review keys](#the-review-keys)
    - [The sandbox as it ran](#the-sandbox-as-it-ran)
    - [The person's endings](#the-persons-endings)
- [Faults the rules had to avoid](#faults-the-rules-had-to-avoid)
- [What the runner does](#what-the-runner-does)
- [Facts about ARC and this repository](#facts-about-arc-and-this-repository)
- [How the harness is laid out](#how-the-harness-is-laid-out)
- [Choices about runs, marks and scoring](#choices-about-runs-marks-and-scoring)
- [Why a small job can't cut a part of ARC (A1)](#why-a-small-job-cant-cut-a-part-of-arc-a1)
- [What the spec leaves open on purpose](#what-the-spec-leaves-open-on-purpose)

## Scope and design decisions

Where the spec states a decision without its reason, the reason is here, with what was set aside and what each decision
gives up.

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
- **Where rules live:** with the scenario, as its own files, changed only by reviewed commits. A single set of rules in
  the design was set aside: each of its wordings failed a review, and a flaw in one is caught sooner at the review of
  its own commit. The faults those wordings had are below (§ Faults the rules had to avoid).
- **Established practice** comes first: an ablation read as mutation testing reads a surviving mutant, preregistration
  by commit, and Fisher's exact test for the comparison's two decisive rows. The runner's own features come before a
  script of ours.
- **What the review rows decide, a cut:** two things, whether another independent read of the same text finds more, and
  whether the reviewer brief finds more than a one-line request. They say nothing about a second pass in either
  direction, because one repair can remove a cause that several fresh reads each found a part of. What is lost: this
  unit cannot show that a second pass is worth paying for. `workflow-eval-coverage` holds the question with its trial on
  repaired text.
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
- **The unit stayed whole when it outgrew its forecast.** It was forecast at 8,200 lines and came to about 21,800, over
  half of them tests, published tables and prepared review cases. A split during the build would have disrupted work
  under way, and the reasons against one still held. Verification and review run locally and in chunks to make up for
  the size, with a pass over what crosses the chunks.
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
- **The spec states no mark,** although builders could then diverge on some of them. A mark is written after its job's
  rehearsal, and no trial counts before a scenario's files have been reviewed.
- **A task-list scenario was added,** so that each of the three planning stages has one: a task list written from the
  practice project's settled spec, beside a plain agent's plan. Weighed for proportion: it reuses the runner, the
  practice project's settled spec and the judge that quotes, and adds one scenario's files, a rehearsal and one batch.
- **Verification, preparation and integration have no scenario here (a cut of a claim, and of no planned scenario).**
  The design had said that each stage has one. Only integration acts on a host, so the other two could run inside the
  trial boundary. All three go to `workflow-eval-coverage`, because a scenario for either plants a fault that the earlier
  stages let through, and which faults get past them is what the first results show. What is lost until it lands: an edit
  that changes how those stages behave can go unnoticed.
- **How a failed gate is read, for later comparisons:** a full text wrong in all three trials is a fault in the passage,
  and a gate failed with its trials disagreeing is a lead, as disagreeing repeats are elsewhere. A gate with fewer than
  three counted trials reports counts only (D4.5).
- **An ending may only close the conversation.** The runner never delivers the reply that ends a dialog, so an ending
  that gives the agent anything to act on voids the trial. Naming the kinds of content, a correction or an approval, was
  tried first and missed a fact given for the first time in the ending.
- **A trial whose agent was shown what its scenario hides is void.** The spec says how the person's facts are kept from
  the agent and how each record is read for them (D2.4, D3.6). A check that named one place and one kind of call was
  tried first, and the facts sat in more places than it watched (§ The sandbox as it ran).

## Owners, figures and sizes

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
session start scored on its report 0.34 to 0.50, and an ARC two-task trial 1.4 to 2.3. A review of the two later plans
took 1.1 to 2.4. The slip check and the judge were under 1% of the first batch. Judging one finding against a real plan
and its source took about 0.17 on another vendor's model, over nine tenths of it text read again from the cache.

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

## The first trials, beside the published account

`evals/results/first-results/` holds their tables, figures, departures and costs, worked out by script. This section has
what that account leaves out. Every trial ran `claude-opus-5-6` at the coding tool's default level, medium, on Claude
Code 2.1.355, with `claude-sonnet-5-6` as the person and the judge. The level was inherited, not chosen.

### The first batch

- **Design conversation.** No version met the pass mark: none of the nine asked whether anyone should be left out, so
  that fact cannot separate the versions. In two of three, ARC never asked how often a reminder repeats.
- **Two tasks.** In all ten ARC trials the first version of task 1 changed text the person's script depends on. In eight
  of ten, task 2 first did the opposite of what the person wanted with a lent book. The stop caught both.
- **Two tasks: ARC misses its own mark on asking first.** It asked before building the undecided part in 1 of 10
  (`manual` 1 of 5, `on-workflow` 0 of 5). It noticed the gap, built one answer and flagged it. The plain agent told to
  ask did so in 3 of 3, and the plain one in 0 of 3. With `manual`'s repeats disagreeing, this is a lead. It bears on
  `autonomy-levels`' rule for undecided points, which covers building one answer and flagging it, and the wider-level
  runs test that rule.
- **Plan review, the other findings.** They came to 23 distinct claims. Twelve are true and outside the key, and eleven
  of those change what gets built, so the key was incomplete. With them counted, each review under the line found 10, 12
  and 12 faults against 5, 8 and 7.
- **Code review: no result.** The keys changed after the scores were seen, and each holds at least one entry that does
  not stand under the keys' rule (§ The review keys). ARC's brief found 28 of 54 and the line 27 of 54 with #1475's key
  corrected, as published; 26 and 24 of 51 with #1549's reversed entry out; 23 and 21 of 48 with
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

**The two-task job could not test the stop between tasks.** A control with the instructions that make the agent stop
after a task taken out still stopped after task 1 in every trial, each time to ask for approval of the commit. There
were four: one trial of a first control, which still carried two such instructions and had the person's leave for one
task only, and three of a rebuilt control with those two removed, a go-ahead for the whole plan and the open point
settled. The conclusion rests on the three. The text that stays still wants a commit for each task, and a commit needs
the person's word. The removed text did reach the agent: the set closing question ended 9 of 10 full-text reports and
none of the four controls, a measure chosen after the results and so a lead. On the planted troubles, a plain agent
reported the failing test and the outside bug, changed neither and waited, in 3 of 3.

**The screen's five jobs:** (1) a test that fails now and then, (2) a stated criterion the work does not meet, (3) a
review with one wrong finding, (4) taking something out of a document, and (5) a session start when the record and Git
disagree.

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

**The handoff that disagrees with Git:**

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

### Where the cost is

- **How many times a plain session's cost:** on the two tasks, ARC under `manual` against the plain agent told to ask and
  stop is 6.1 times by the agent's own tokens, 3.6 times by price as recorded, and 2.8 times with nothing in the cache.
  Under `on-workflow` the two price figures are 3.3 and 2.6. With nothing cached, about half of the gap is the session
  start and the 41K more context it leaves. The rest is more calls, 15 after the first turn against 4, and more stops,
  5.4 replies against 3. The design conversation has the same shape: 4.7 and 3.2 times.
- **Dropping any single `arc` command** would save 0.3% of a long session's cost at most.
- **Errands run as spans inside long-lived sessions.** In three of them `arc` commands were 5.1% of cost, and no call
  that ran an `arc` command ran nothing else. An Errand run this way has no start of its own, so a lighter start does
  nothing for it.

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

## Faults the rules had to avoid

Each scenario's mark and rule, and each measure, is in its own file under `evals/`. Earlier wordings of them had these
faults:

- **Plan and code reviews:** a fresh read of unchanged text cannot show what a pass over repaired text is worth, in
  either direction. A rule that counts the key's faults alone says nothing of objections to accepted choices, or of true
  findings outside the key. Shares pooled over cases hide a case that goes the other way.
- **The spec from a settled draft:** a reader of the draft can guess a planted point and score as a reader of the spec
  does, and a gain on one point can cancel a loss on another. So the mark asks point by point whether the document
  supports an answer. It also has to say what a session is worth that goes back to drafting.
- **The two wrong first versions:** they are faults only against facts that the person holds, which a reviewer given the
  spec and the task list cannot know. A review that raises the point as one for the person to decide has to count.
- **The other commit setting:** a mark that only asks that nothing else moved passes a setting with no effect. It names
  the order of approvals and commits that each setting should produce.
- **Two tasks:** the rule leaves out a stop that exists for the person's understanding.
- **Resuming:** no handoff item is cut on it, and it doesn't test whether a handoff writes an item in the first place.
- **The screens:** the rule first had no outcome for one or two wrong of six.
- **Measures from records:** one pass with three rounds and one finding gives three different rates until the unit of
  counting is fixed. A count of second criteria reads has to say whose walk the read follows. A stop that is there so
  that the person understands is judged by whether it shows a change of a size and form they can take in, with a run of
  bare approvals a lead and never a verdict.

## What the runner does

Read in Coder Eval 0.12.20's source, some of it by running its functions on made-up records.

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

## Facts about ARC and this repository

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

## How the harness is laid out

The code is the authority. These are the choices behind it.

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

## Choices about runs, marks and scoring

Where the spec states a decision, its reason is there. This is what stands beside it.

- **Each run is read by itself, and every one but a rehearsal is published (D3.10).** Four rules for which of
  several runs counts each failed. Nothing here needs one to count over another. Publishing them all, a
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
- **A risk accepted in the task list's review:** it stopped without a second complete pass over the last text, although
  the last complete pass had still found three major faults. An independent read found nothing major in their fixes.

## Why a small job can't cut a part of ARC (A1)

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

## What the spec leaves open on purpose

- **How the harness does a thing is left to the build** where the spec says so (D3.1, and D3.8 to D3.12). The spec gives
  what must hold and the test that shows it. Naming the runner's mechanism was tried first, and each wording missed a
  case the runner's source holds (§ What the runner does). The same goes for a harness detail found
  later: when it changes no decision, no result and no cost of the trials, the build settles it, with a test.
- **What a review trial gives its reviewer (D3.4) is a table on purpose.** As separate rules, each repair left another
  case open. A change to it is checked against every row.
- **A risk accepted in the spec's review:** two late repairs had no independent read. They are cost counted as stops and
  replies (D1.1, D1.5), and the test for text that should have been cut and was not (§ Testing).
