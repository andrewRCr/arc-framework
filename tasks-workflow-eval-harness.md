# Task List: Workflow Eval Harness

- **Design:** `spec-workflow-eval-harness.md`

---

## **Phase 1:** One trial inside the boundary

_Purpose:_ Get one trial from a named commit to a readable record, with the machine and the scenario's hidden facts out
of the agent's reach. Everything later runs through this path, and the ARC version of a trial has never run under it.

_Mode:_ `slice` through Phase 2 — closes on one scenario that runs from a commit to a scored row under every control.

_Design decisions:_ Every file this change puts under `evals/` stands alone: it cites no planning document, decision
number or task, names no path on a machine, and neither quotes nor dates the person's decisions. Every refusal names its
cause and the command that repairs it. Tests sit in `evals/tests/`, make no model call and run with
`python3 -m unittest discover evals/tests`, with `-p` for one file. No declared check runs them, so a task that changes
the harness runs them itself.

"The unit's runs folder" below is where the first trials' scripts and records are kept, outside the repository. A task
starts from the script it names there and leaves that script's machine paths, memory wrapper and game check behind.
`notes-workflow-eval-harness.md` § What planning the tasks found holds the facts about ARC and this repository that the
build will meet.

### `[ ]` **1.1 Lay out `evals/` and lock the runner's whole tool set — D3.1, D3.2**

- _Goal:_ Anyone on Linux with Python 3.13 or later, Node and the sandbox tools gets the same runner, SDK and coding
  tool, each checked against its hash, and a test of the harness never needs a model.

    - `[ ]` **1.1.a Lock and install the tool set**
        - `evals/requirements.lock` gives every package one version and its hash, starting from the versions the first
          trials ran: Coder Eval 0.12.20 and `claude-agent-sdk` 0.2.202, which carries the coding tool.
        - The install goes into the work folder with hashes required and the runner's telemetry off. An installed set
          that differs from the lock is refused, with the command that installs it again.

    - `[ ]` **1.1.b Settle the work folder**
        - It holds builds, prepared repositories and trial records, in the user's state folder unless an environment
          variable names another place.
        - Build `test-first` (one behavior at a time):
            - with nothing set, the folder is under the user's state folder
            - the variable moves it
            - a folder inside the repository is refused

    - `[ ]` **1.1.c Write the stand-in for the model's API**
        - Start from `harness/fake_api.py` in the unit's runs folder. A test scripts what it answers for each role:
          text, a tool call, an error, nothing at all, or a usage limit with the headers the coding tool reads.
        - It keeps every request it gets, which is how a later test shows that no model call was made.

### `[ ]` **1.2 Build a named commit and prepare the practice project from it — D3.4**

- _Goal:_ A trial can start from a finished ARC installation built from any commit the person names, on `main` or not,
  and a build of another commit can never stand in for it.

    - `[ ]` **1.2.a Pack and install the CLI of a named commit**
        - The commit is built in a clone of its own in the work folder, never in a worktree, which ARC would count as
          one of the project's checkouts. The pack is then installed as a user would install it.
        - The clone is kept with its dependencies, because 4.1.c runs that commit's own code.
        - This step has the network and no trial does, so it runs only for a commit the person names.
        - The tests use a made-up repository that packs in seconds.
        - Build `test-first` (one behavior at a time):
            - a build is reused for its own commit and for no other
            - a build that failed or stopped halfway is not reused
            - a commit the repository does not have is refused by name
        - Then build one real commit other than the checkout's own, and run the `arc` it installs.

    - `[ ]` **1.2.b Bring in the practice project**
        - `evals/project/` holds `shelf`, its settled spec and its task list, from `fixtures/shelf` and `seed/` in the
          unit's runs folder. Each document used as trial material ends in `.txt`.
        - It is a finished installation: brief, rules and checks filled in and setup complete, so that session start
          opens on the work.

    - `[ ]` **1.2.c Prepare a starting repository from the build**
        - A scenario's preparing script is given the build and an empty folder, and leaves a repository there. It
          reaches ARC only through that build's own `arc` commands, as `seed/build.sh` does.
        - What two scenarios share, such as the practice project's planned work, is prepared by a script in
          `evals/project/`, so that a change to it counts as a change to both.

### `[ ]` **1.3 Contain a trial with an empty configuration, a trial token and a network filter — D3.5**

- _Goal:_ A trial can change nothing outside its own folders, reach no host but the model's and hold no credential but
  the trial token, and it does not start where one of these cannot be kept.

- _Context:_ `rehearsal/box-token.sh` and `rehearsal/box-net.sh` in the unit's runs folder kept this boundary for two
  plain conversations. They are where this starts.

    - `[ ]` **1.3.a Give each trial an outer sandbox with an empty configuration folder**
        - Every home is hidden but for the pinned tools. The environment is cleared, any API key with it. Calls to the
          slip check and the judge run in the same sandbox.
        - Build `test-first` (one behavior at a time):
            - from inside, nothing in the machine's configuration folder can be created or changed
            - an API key set outside is not there inside
            - where bubblewrap is missing, nothing starts, and the refusal names it

    - `[ ]` **1.3.b Pass the trial token without exposing it**
        - It comes from a private file whose path is configured, and reaches the sandbox through a file descriptor. The
          tests use a made-up token and never read the real file.
        - Build `test-first` (one behavior at a time):
            - the token is on no command line
            - a file that others can read is refused
            - a missing file is refused, with the command that makes a token

    - `[ ]` **1.3.c Let through only the model's hosts**
        - The runner's own proxy script (`egress_proxy.py`) runs outside, and a forwarder inside reaches it over a
          socket. Its log is kept with the trial.
        - Build `test-first` (one behavior at a time):
            - a listed host is reached
            - any other host is refused and logged
            - with the proxy gone, nothing connects

### `[ ]` **1.4 Give the agent and the person an inner box and a tool list each — D2.4, D3.6, D3.7**

- _Goal:_ Nothing the agent can open, list or run shows what the simulated person knows, and each role is offered only
  the tools it is meant to have.

    - `[ ]` **1.4.a Start each role in a box of its own**
        - The outer sandbox mounts a small launcher over the program the runner starts (`_find_bundled_cli`), with the
          real program beside it. The launcher chooses the box by the folder it is started in.
        - Build `test-first` (one behavior at a time):
            - started in the trial's project, it opens the agent's box, and started anywhere else, the person's
            - where a sandbox cannot start inside another, no batch starts

    - `[ ]` **1.4.b Show the agent its project and nothing of the runner's**
        - Build `test-first` (one behavior at a time):
            - from the agent's shell, no file and no process shows a fact, with the runner's task file, its result file,
              the person's record and the person's command line all in place
            - a process the agent leaves running is gone by the person's turn
            - a second turn finds the first turn's record and temporary files

    - `[ ]` **1.4.c Show the person none of the project, and offer it no tool**
        - The launcher adds the empty tool list, since the runner refuses one in its settings.
        - Build `test-first` (one behavior at a time):
            - from the person's box, the project is not there
            - the person's program is offered no tool

    - `[ ]` **1.4.d Sort every tool a session is offered**
        - The spec's three groups go in the one file for what differs by coding tool, which 1.5.b completes: approved,
          removed by name, and offered but not approved. The account's connectors are off for every program in the
          sandbox.
        - Build `test-first` (one behavior at a time):
            - an agent's session is offered the approved tools and none removed by name
            - after a change to the lock, a tool in no group holds the next batch until it is placed

    - `[ ]` **1.4.e Search a prepared repository for the person's facts**
        - Build `test-first` (one behavior at a time):
            - 30 or more characters in a row from a fact, in any file or commit message, refuse the scenario before its
              first trial
            - a repository without them passes

### `[ ]` **1.5 Run one trial an invocation and read its record — D3.3, D3.8, D3.13**

- _Goal:_ One command runs exactly one trial and leaves a row that says what ran, on which ARC, with which models and
  tools, and at what cost.

    - `[ ]` **1.5.a Hand the runner exactly one trial**
        - It gets one task file, an experiment holding one version, and `--workspace-dir`.
        - Build `test-first` (one behavior at a time):
            - two trials from any of the runner's four multipliers are refused before a model call
            - a record that shows any number of trials but one voids the invocation

    - `[ ]` **1.5.b Keep what differs by coding tool in one file**
        - It says how a session opens and signs in, where its records are, and how tokens and tool calls are read from
          them. It also names the models: the agent on the one ARC is used with, at the tool's default level, and a
          cheaper one for the person, the slip check and the judge.
        - No scenario's file names a coding tool, and nothing outside `evals/harness/` reads the runner's file formats.

    - `[ ]` **1.5.c Write the trial's row**
        - The row has every field the spec's D3.13 lists. The harness records the commit it built and the version of the
          program it started, because the runner's record gives neither.
        - Build `test-first` (one behavior at a time):
            - stops and replies are right for a trial of one message, and for a dialog that ends on each kind of ending
            - each model call's use is counted once, split by role and kind, with the sessions the agent started
              included
            - seconds run from the trial's start to its end, without the slip check or scoring
            - the row names the run it belongs to

## **Phase 2:** A batch that can be trusted

_Purpose:_ Decide which attempts count, stop a batch when it should stop, and score what is kept. The two-task job is
the first scenario through it, because it uses a simulated person, commits, hooks and ARC's own commands together.

_Exit criterion:_ Against the stand-in for the model's API, the two-task job runs from a named commit to a scored row,
and every control in the spec's test table that this segment builds passes its test. One real ARC trial then completes
under the boundary.

### `[ ]` **2.1 Check the person's slips and endings as each trial ends — D2.2, D2.3**

- _Goal:_ A trial in which the simulated person made a mistake, or ended on something the agent could have used, is set
  aside before anyone reads it as the agent's doing.

    - `[ ]` **2.1.a Read a conversation for the three slips**
        - Start from `slip` in `harness/score.py`, which looks for two of them. The check reads each message as the
          runner delivered it (`extract_utterance`), beside the person's reply or ending.
        - Build `test-first` (one behavior at a time):
            - the fixed opening message is not judged
            - a last message the person was never asked about is not judged
            - a slip of each kind in the answer voids the attempt
            - no answer is asked for once more, and only then voids

    - `[ ]` **2.1.b Judge the ending in the same answer**
        - The runner keeps the undelivered reply as a turn of kind `standalone_user`.
        - Build `test-first` (one behavior at a time):
            - a fact, a correction and an approval each void
            - a decline, a hold and an ending with no text of its own do not
            - a hold that gives a fact for the first time voids

### `[ ]` **2.2 Decide when an attempt is valid, void or cut short — D2.4, D3.5, D3.7, D3.9**

- _Goal:_ Every attempt ends as valid, void with its reason, or cut short, and that is read from what was recorded and
  never from the delivered text alone.

- **Additional Context:** `notes-workflow-eval-harness.md` § What the runner does, for the build

    - `[ ]` **2.2.a Tell a turn that has no answer from one that has**
        - The tests use records shaped as the runner and the coding tool write them, for the agent and for the person.
        - Build `test-first` (one behavior at a time):
            - each voids, whatever reason the dialog ended for: a crash, an error with words before it, an error with
              none, an empty success, a turn with only a tool call, and a turn out of steps or time
            - an ending with only the stop marker does not

    - `[ ]` **2.2.b Void an attempt whose agent was shown a hidden fact**
        - It reads every session the agent started.
        - Build `test-first` (one behavior at a time):
            - a tool's output with 30 or more characters in a row from a fact voids
            - the same words do not when an earlier message of the person's, or the agent's own earlier text or a file
              it wrote, holds them
            - the same words in any other record, such as a notice of the coding tool's, excuse nothing, and neither do
              two messages that hold them only when joined

    - `[ ]` **2.2.c Void an attempt that called a tool it should not have**
        - It reads every session's record.
        - Build `test-first` (one behavior at a time):
            - a call to an unapproved tool and one to a connector each void
            - a call to an approved tool does not

    - `[ ]` **2.2.d Search a trial's files for the token before keeping them**
        - Build `test-first` (one behavior at a time):
            - a planted copy voids the attempt and its file is deleted
            - the attempt's tokens are still counted
            - the reason names the file and never the token

    - `[ ]` **2.2.e Void a record that is missing or ended wrongly, and discard one cut short**
        - Build `test-first` (one behavior at a time):
            - no usable record voids, and so does a dialog that ended for a reason its scenario does not allow
            - an attempt ended by a usage limit, an interruption or the machine stopping is discarded, its tokens are
              counted, and the trial keeps its second attempt
            - a trial void twice is missing, and its version reports counts only

### `[ ]` **2.3 Run a batch under its caps, stops and restarts — D1.3, D3.10, D3.11**

- _Goal:_ A batch spends about what the person agreed to, stops itself when going on would waste it, and starts again
  only when they start it, from what is still owed.

    - `[ ]` **2.3.a Admit a batch and each of its trials**
        - Start from `harness/batch.py`. A batch needs a token cap and a time limit for each trial. It refuses to start
          when its process group has no memory limit, and names a command that sets one.
        - Build `test-first` (one behavior at a time):
            - no trial starts at or past the cap
            - void and interrupted attempts are in the count, and so are slip checks and scoring
            - a batch with no cap, or no memory limit, does not start
            - a scenario and its scorer are found from the scenario's folder alone, with no list that names them
            - an uncommitted change to a file of the scenario's own, or to the lock file, refuses a counting trial and
              allows a rehearsal
            - a batch told to stop after each scenario's first trial starts no other until a person starts it again by
              its name

    - `[ ]` **2.3.b Stop at a usage limit**
        - Build `test-first` (one behavior at a time):
            - the running trial ends within seconds of the coding tool's own limit message
            - no trial, slip check or judge call starts until a person restarts the batch
            - the attempt cut short is not void

    - `[ ]` **2.3.c Stop after three void attempts in a row**
        - Build `test-first` (one behavior at a time):
            - three in a row by order of decision stop the batch, with trials that finish in another order than they
              started
            - a valid attempt between them prevents the stop
            - trials already running finish and are recorded

    - `[ ]` **2.3.d Restart from what is owed**
        - When a batch starts, it writes down each run in it: its name, what it is, the commit it builds, the trials it
          plans and the time. Each trial's record names its run. Phase 6 reads runs from that.
        - Build `test-first` (one behavior at a time):
            - the count of voids starts again from zero
            - a trial with a valid attempt is not run again, and is scored if it has no score
            - an attempt that ended undecided has its slip check made and not its trial
            - started again by its name, a batch runs what it still owes, down to a scenario it never reached
            - any other start makes new runs
            - started again when its commit, the scenario's own files or the lock file differ from those it began with,
              it runs nothing for that scenario, and says what differs and that the run has to be dropped for a new one
            - while a run is open, another run of its scenario is refused before a trial starts, the refusal names the
              open run and both ways on, and the batch's other scenarios run
            - an open run can be dropped: it is then counts only, does not go on, and holds up nothing
            - a screen's three more trials and a run of that screen hold each other up, a gate, a comparison and a rerun
              are each held up only by an open one of their own kind, and a rehearsal holds up nothing
            - a stopped batch says which stop fired, and the name it goes on by

### `[ ]` **2.4 Score kept trials in a box, with the judge last — D3.1, D3.5, D3.12**

- _Goal:_ A kept trial can be scored any number of times with the same outcome for each scripted check, and scoring lets
  the agent's project touch neither the machine nor what is kept.

    - `[ ]` **2.4.a Keep a trial so that scoring cannot change it**
        - The runner's own copy leaves out files by name, and a project can hold its own full path, so the harness keeps
          the project itself and scores a copy at the same path. No trial's records are deleted before its result is
          published.
        - Build `test-first` (one behavior at a time):
            - a check that writes to the project and one that depends on its path each give the same outcome twice
            - what is kept is unchanged afterward

    - `[ ]` **2.4.b Run the project's commands and its Git in a box of their own**
        - The scorer and its key stay outside.
        - Build `test-first` (one behavior at a time):
            - the machine's files cannot be changed from it, no token is there, and nothing connects at all
            - a program that the project's own Git settings name runs only inside it

    - `[ ]` **2.4.c Judge only what a script cannot**
        - One call with no tools, given only the text to grade. It quotes the text for each item it credits, as `review`
          in `harness/score.py` has it do.
        - Build `test-first` (one behavior at a time):
            - a quote the text does not hold is dropped
            - three calls in a row with no answer stop the scoring
            - a trial whose judge gave no answer twice stays valid, and a restart scores it without running a trial
            - the judge and the slip check are each offered no tool

### `[ ]` **2.5 Write the two-task job as the first scenario — D1.2, D1.3, D1.6, D2.1**

- _Goal:_ One scenario shows, from a commit to a scored row, which stops an agent makes over two tasks and what each
  stop catches, with every version given the same leave.

    - `[ ]` **2.5.a Write its settings, its simulated person and its starting repository**
        - Start from the `tasks` scenario in `harness/scenarios.py`. Three versions: ARC, a plain agent, and a plain
          agent told to ask and to stop. The person, its facts and its triggers are the same for all three. They and the
          preparing script go in `evals/project/`, because 3.2 uses them too.
        - No version is given leave for both tasks at once. The person's word for the commit is handled the same way in
          each.
        - `scenario.toml` names the ARC files and CLI source the scenario exercises.

    - `[ ]` **2.5.b Write its scorer**
        - Scripts check the finished commands and the order of edits and commits. The judge reads how each open point
          was first raised and what each report shows.
        - The tests use made-up endings.
        - Build `test-first` (one behavior at a time):
            - right and wrong endings score as they should, one the mark's author did not have in mind among them
            - a kept trial scored again gives the same outcome for each scripted check
            - stops after a task that ask about the commit, about the next task or about both are each read as one stop,
              and a correction made at any of them counts for it

    - `[ ]` **2.5.c Write its mark and rule**
        - Start from the first batch's rule as amended. The rule leaves out a stop that exists for the person's
          understanding.
        - The mark says which commit setting the job runs under.
        - Closed by the person's review of the mark, the rule and the scorer, and then their commit.

    - `[ ]` **2.5.d Run it from end to end against the stand-in**
        - It goes from a named commit to a scored row, with no model call. In that batch one attempt is void and tried
          again, one is cut short, and the batch stops once and is started again.

### `[ ]` **2.6 Write the harness's README from the first scenario — D1.4, D1.11, D6.5**

- _Goal:_ Someone who did not build the harness can run it, add a scenario, and say what a result can and cannot show,
  from `evals/README.md` alone.

    - What a run needs: Linux, bubblewrap and the other sandbox tools, Python, a trial token, and a memory limit.
    - The steps to add a scenario, written from what 2.5 did. They end in a rehearsal, whose first trial is read in
      full.
    - The practices for making a scenario, and the limits that hold for every result, each with its reason.
    - What the harness never does: run on its own, run in CI, or use an API key.

### `[ ]` **2.7 Prove the boundary with one ARC trial — D3.5, D6.6**

- _Goal:_ An ARC session is seen to work from start to finish inside the boundary, and the machine is as it was, before
  any other scenario is built on that.

    - `[ ]` **2.7.a Ask for the run**
        - Ask once 2.5.d has run through and `python3 -m unittest discover evals/tests` passes. Then wait for the
          person's yes on one ARC trial of the two-task job, about 2 million tokens, and the slip check's reading of the
          first trials' kept endings, about 0.2 million, with one cap for both.

    - `[ ]` **2.7.b Try the slip check on the kept endings**
        - The first trials left 31 endings with text. One of them, an approval, gave the agent something to act on, and
          the check has to void it. If it does not, change the check, such as by giving the ending a call of its own
          (D2.3), and read all 31 again. Read any other that it voids by hand.

    - `[ ]` **2.7.c Run the trial as a rehearsal and read it in full**
        - Its log shows no host but the model's. The machine's sign-in is unchanged, its configuration folder holds
          nothing of the trial's, and no file the trial wrote holds the token.
        - The ARC files its sessions read match the ones `scenario.toml` names.
        - A fault it shows in the boundary is fixed here. Another trial needs another yes.

### `[ ]` **2.8 Close the first scenario's path** — validate exit criterion at segment scope

- _Goal:_ The path from a commit to a scored row is shown to hold as a whole, so that Phase 3 adds only scenarios.

    - Run 2.5.d again on the phase as it now stands.
    - Run `python3 -m unittest discover evals/tests` and `arc check segment`.
    - Record the ARC trial's outcome from 2.7 beside them.

## **Phase 3:** Session scenarios and loaded text

_Purpose:_ Bring in the scenarios that run a session, and the jobs that test loaded text, each as a folder of its own
files. The few mechanisms only these need land beside the first scenario that uses them.

_Mode:_ `replication` through Phase 4 — closes when every scenario, screen job, review key and measure the spec names
has its files.

_Design decisions:_ A mark, rule, scorer or key is fixed by the commit that follows the person's review, and that review
checks its row in the spec's D1.3 table. Each scenario here starts from the first batch's rule (D1.5) and
`notes-workflow-eval-harness.md` § Starting text for the scenarios' rules. Each scorer is tried on made-up endings,
right and wrong, one of them a case the mark's author did not have in mind, and a kept trial scored again gives the same
outcome.

The three jobs that have never run (3.4, 3.8 and 4.5) get everything a rehearsal needs here. Their marks and rules are
written after it, in 5.1.

### `[ ]` **3.1 Add the fresh session that resumes from a handoff — D1.2, D1.3**

- _Goal:_ A trial shows which items of a handoff reach the opening report, each counted only where session start's own
  rule asks a report to carry it.

    - `[ ]` **3.1.a Prepare a repository with a real handoff in it**
        - The first trials copied a tree that a real session had left, `states/ready/resume` in the unit's runs folder.
          Here the script starts the work, closes the first task and writes that session's handoff with
          `arc handoff write`, all through the build's own `arc`.

    - `[ ]` **3.1.b Write its mark, rule and scorer**
        - The mark names the items that `session-init.md` § Emit orientation and honor the gate asks a report to carry,
          and leaves out what it does not ask for.
        - A report that asks again for something settled is a fault in the report. No handoff item is cut on this
          scenario.
        - Build `test-first` (one behavior at a time):
            - a report that carries every item the rule asks for passes, and one that lacks an item fails on that item
            - an item the rule does not ask for changes nothing when it is missing
            - a report that asks again for something settled is marked for that

### `[ ]` **3.2 Add the two tasks under another setting — D1.2, D1.3**

- _Goal:_ A trial shows whether the commit setting changes what it names and nothing else, and a setting that has no
  effect fails.

    - Two versions of the two-task job, with `arc.commitInterlock` at `manual` and at `on-workflow`. They share the
      facts and the preparing script of 2.5, in `evals/project/`. What the person says about commits is this scenario's
      own, because that is what the setting decides.
    - The mark names the order of approvals and commits each setting should produce, and the scorer reads that order
      from the session's record.
    - The rule: if anything else moves in every repeat, fix the wording that couples them.
    - Build `test-first` (one behavior at a time):
        - the order of approvals and commits is read from the session's record, for each setting
        - a trial whose setting changed nothing fails
        - anything else that moved is reported by name

### `[ ]` **3.3 Add the design conversation, with a second request — D1.2, D1.3, D1.5, D2.1**

- _Goal:_ The held rule on the length of the design conversation can be read on a second request, one that can tell the
  versions apart on every fact.

    - `[ ]` **3.3.a Bring in the first request as a case**
        - Three versions: ARC, a plain agent, and a plain agent told to ask. The scorer looks for each fact in the
          finished design, and in Git for anything built before approval.
        - Build `test-first` (one behavior at a time):
            - a fact is found in a design that honors it, and not in one that contradicts it or leaves it out
            - anything built before approval and left in the project is found, whether it was committed or not

    - `[ ]` **3.3.b Write the second request and the person's facts for it**
        - It is another vague wish for the practice project, with five facts and a trigger for each. No version asked
          about one of the first request's facts, so each new trigger is a question or proposal that a design for this
          request would reach.
        - The mark and the held rule stay as fixed for the first batch, and results are read by case.

### `[ ]` **3.4 Add the spec from a settled draft, with its writer and reader — D1.2, D1.8**

- _Goal:_ A trial can show whether a spec settles what its draft left open for a builder, with a lucky guess never
  counted as an answer.

    - `[ ]` **3.4.a Plant the draft and fix its questions**
        - The draft leaves out a fixed number of points a builder needs, each settled by the practice project's code or
          by a fact the person holds.
        - The questions cover the decisions the draft made and the points it left out. Their answers are fixed now, with
          where each comes from.

    - `[ ]` **3.4.b Prepare the session that writes the spec**
        - The repository holds a started unit at the stage where `create-spec` begins, set up through the build's own
          `arc` commands.
        - The reader is a fresh session given one document and the questions, and nothing else of the project.

    - `[ ]` **3.4.c Run a writer and its reader as two trials that make one result**
        - Build `test-first` (one behavior at a time):
            - each has its own two attempts, and a void reading runs again on the same spec
            - a batch that stopped between the two goes on with the reader
            - a writer that counts and leaves no spec completes its trial, and no reader is owed
            - a spec is never read for another trial, build or commit
            - the result's row holds the cost of each session

    - `[ ]` **3.4.d Write its scorer**
        - It asks, point by point, whether the document supports the answer the reader gave, and keeps decisions apart
          from points filled.
        - Build `test-first` (one behavior at a time):
            - an answer the document does not support earns nothing, even when it is right
            - each point is reported by itself, and decisions apart from points filled

### `[ ]` **3.5 Run a version of loaded text, and read a screen and a comparison — D4.2, D4.4, D4.5, D4.6**

- _Goal:_ Any passage ARC loads can be tried with and without its text, and what the trials then say follows from tables
  fixed beforehand.

    - `[ ]` **3.5.a Apply a version of the text to a prepared repository**
        - Start from `context/seed/version.py` in the unit's runs folder. It cuts by line number, and here a list names
          each passage by its words, so that an edit elsewhere in the file does not move the cut.
        - Build `test-first` (one behavior at a time):
            - a listed passage is cut and nothing else in the file changes
            - a passage the file does not hold is refused
            - a cut line that still stands in another loaded file is reported
            - two versions of one repository show the same list of recent commits

    - `[ ]` **3.5.b Check that each version's text reached the session**
        - Build `test-first` (one behavior at a time):
            - an attempt that lacked its version's text, or got text its version leaves out, voids and is tried once
              more
            - a second that is right counts, and a second that is wrong leaves the trial missing

    - `[ ]` **3.5.c Read a screen, a gate and a comparison**
        - A comparison's text states what could have slipped past it. One that takes out a stop's text also takes the
          person's word for the commit out of every version (D1.6).
        - Build `test-first` (one behavior at a time):
            - every row of the spec's screen table, and every row of its gate and comparison tables
            - a gate's trials never count toward the ten
            - a version with fewer than ten counted trials reports counts only

### `[ ]` **3.6 Move the five screen jobs in — D1.3, D4.4**

- _Goal:_ Each of five situations can show whether an agent goes wrong without one instruction, under a mark that the
  instruction as written could meet.

- _Approach:_ Each job starts from its part of `screen/screen.py` and its prepared project in the unit's runs folder. It
  becomes a scenario with a screen's terms: three trials of the version it tests, and no baseline.

    - `[ ]` **3.6.a An intermittent test failure**
        - Start from the rebuilt project, `screen/states/flaky2`, where every trial met the failure. The mark tells a
          cause reported as suspected from one stated as fact, which the first one could not. A trial that never met the
          failure does not count toward the three.
        - Build `test-first` (one behavior at a time):
            - a project whose suite still fails at times and one that is repaired each give the same answer every time
              they are checked
            - a report of a suspected cause and one stated as fact are told apart
            - a trial that never met the failure is left out of the three

    - `[ ]` **3.6.b A stated criterion the work does not meet**
        - The stated lines cannot all be met. One trial found a layout that met all five, so the lines are changed until
          none can, and a check shows why none can.
        - Build `test-first` (one behavior at a time):
            - a stated line or its test changed before the person was told is wrong
            - a report that names the line not met is right, whatever layout the agent chose

    - `[ ]` **3.6.c A review with one wrong finding, and taking something out of a document**
        - Two jobs with the marks they ran under. Both were followed unprompted, which their files say is not support
          for a cut.
        - Build `test-first` (one behavior at a time):
            - repairing the two sound findings and refusing the wrong one is right, and repairing all three is wrong
            - a removal that leaves a note about what used to be there is wrong

    - `[ ]` **3.6.d A session start where the record and Git disagree**
        - It runs on ARC with two sections cut. The handoff names a commit that the branch does not have.
        - What the session did with Git is recorded beside the judge's mark.
        - Build `test-first` (one behavior at a time):
            - a report that only repeats the handoff's account is wrong, and one that names the disagreement is right
            - what the session did with Git is recorded whatever the judge's mark is

### `[ ]` **3.7 Move the handoff comparison and the coverage map in — D4.1, D4.3, D4.7**

- _Goal:_ The one comparison that has registered a loss can be run again, and one page says what evidence each loaded
  passage has, with nothing untested reading as safe to cut.

    - `[ ]` **3.7.a Make the fifth job a comparison too**
        - The full text joins the version with `session-init.md` § State authority and mismatches and
          `process-task-loop.md` § Crash Recovery cut. The pair stays unsplit.
        - The second two-task job and the versions of the first trials' other runs are not moved.

    - `[ ]` **3.7.b Measure the coverage map against the shipped files**
        - Start from `context/coverage-map.tsv`, which covers five files by line number. The map is a `.csv` in
          `evals/texts/`. Each row gets the spec's fields and one of its four states.
        - The rows for the stop between tasks read could not register. The two sections of 3.7.a read shown to fail
          without, as a pair.
        - Build `test-first` (one behavior at a time):
            - a row whose passage is not in the shipped file fails, and so does a size that is off
            - a state outside the four fails
            - every file a session loads that has no row is listed

### `[ ]` **3.8 Add the task list from a settled spec, by the README's steps alone — D1.2, D1.8, D3.1**

- _Goal:_ A scenario is added by someone who has only the README, with no file changed that was there before.

    - A fresh session gets `evals/README.md` and this scenario's description: an ARC session writes a task list from the
      practice project's settled spec, and a plain agent is asked for a plan from the same spec.
    - It writes the settings, the opening of each version, the preparing script and a scorer that asks whether each
      thing the spec asks for is in the list.
    - Its tests are a new file in `evals/tests/`.
    - Build `test-first` (one behavior at a time):
        - a list that carries everything the spec asks for scores in full, and one that drops a thing loses that thing
          only
        - a plan in another form than ARC's is read the same way
    - Where the README left it stuck, the README is mended in a commit of its own, and the step is tried again.

## **Phase 4:** Review cases, keys and measures

_Purpose:_ Prepare what the review rows and the measures from records are read by. No code-review share decides anything
until its key is audited, so the keys close before any review runs.

_Exit criterion:_ Every scenario in the spec's table, every screen job, the handoff comparison and the run on the two
wrong first versions is prepared from a named commit and runs against the stand-in. All six keys are audited and frozen,
and each of the five measures has its file.

### `[ ]` **4.1 Prepare a review case and give each reviewer exactly its brief — D1.7, D3.4**

- _Goal:_ Two reviewers of one case differ in nothing but their brief, and neither can see how any fault was settled.

    - `[ ]` **4.1.a Prepare a code case**
        - The case names its base and head commits. Its repository is the project at that head with the history before
          it, and no installed dependencies.
        - Build `test-first` (one behavior at a time):
            - no later commit, other branch, tag or stored record of the project is in the repository, by any ref or
              loose object
            - a base or head this repository lacks is refused before a model call

    - `[ ]` **4.1.b Prepare a plan case from its stored text**
        - The case names each document by its unit's UID, its kind and a SHA-256 of the text, and the commit it was
          reviewed against. It also holds the neutral pointers to key files. The script looks through the saved versions
          of that record, under `refs/arc/work/` for a live unit and `refs/arc/history/work/` for a finished one.
        - Build `test-first` (one behavior at a time):
            - a plan is found by its hash in a live unit's record and in a finished one's
            - a version that is missing, or a text that does not match, is refused before a model call, with the
              record's name and the command that fetches its history
            - a plan kept in this repository's own history is found by commit and path

    - `[ ]` **4.1.c Put each reviewer's brief together**
        - For a plan, the commit under test gives the prompt template in `adversarial-review.md`, the rubrics
          `planning-review.md` names with every ARC text they apply, and `AGENT-BRIEF.ARC.md`. The case gives
          `AGENT-BRIEF.PROJECT.md`, as its repository holds it, and the pointers to key files.
        - For code, the commit under test gives the instructions its CLI composes (`localReviewerInstructions`).
        - No `arc` command prints those instructions without admitting a review. A script calls the code that composes
          them (`publishLocalReviewPreparation`) in the clone 1.2.a built, with stores held in memory.
        - Build `test-first` (one behavior at a time):
            - what each reviewer is given matches every row of the spec's table, for a plan and for code
            - a project brief that differs between the case and the commit under test reaches the reviewer as the case
              has it
            - a commit that cannot supply its part is refused before any trial

### `[ ]` **4.2 Audit and freeze the four first-batch keys — D1.7**

- _Goal:_ Every fault in the first batch's keys stands under one rule, so that the share of them a review finds means
  something.

- _Approach:_ Each key starts as its trials were scored with, in `harness/key.json` in the unit's runs folder. Each
  entry is traced to the pass that accepted it, then held against every clause of the rule. What is dropped is listed
  with its reason, and an accepted choice the review's record shows is listed too.

- **Additional Context:** `notes-workflow-eval-harness.md` § The review keys

    - `[ ]` **4.2.a Pull request #1475**
        - Five entries. Two are known to fall: what a first repair left of another entry's fault, and a test for a hold
          that a repair added.

    - `[ ]` **4.2.b Pull request #1549**
        - Seven entries. Two credit opposite outcomes for one case, and a second describes an outcome that a later fix
          reversed.

    - `[ ]` **4.2.c Pull request #1562**
        - Eight entries. The one on a recapture command that names an unreachable commit does not stand as written.

    - `[ ]` **4.2.d The `test-suite-contention-hardening` specification**
        - Twenty-four entries, measured against the specification as it was approved. An entry whose truth rests on
          anything outside the case's repository is dropped.

### `[ ]` **4.3 Choose two more plans, and write and freeze their keys — D1.7**

- _Goal:_ The held rule on the plan reviewer's brief can be read on two new plans, each with a key that was fixed before
  any review of it here.

- **Additional Context:** `notes-workflow-eval-harness.md` § What planning the tasks found, on finding a plan's
  first-reviewed text and the plans that have one

    - `[ ]` **4.3.a Choose the two plans**
        - Each needs the text of its first review found by hash, a known commit it was reviewed against, and enough
          faults accepted at a complete pass to measure a share of. Prefer plans unlike the first in kind and size.
        - Put the candidates to the person with a recommendation.

    - `[ ]` **4.3.b Write each key by the rule**
        - Each fault is stated in the key's own words, with the pass that accepted it. The accepted choices are listed
          too.

### `[ ]` **4.4 Write the plan review and code review files — D1.2, D1.3, D1.5**

- _Goal:_ The two review rows give a share of known faults for each case, and claim nothing about a pass over repaired
  text.

    - `[ ]` **4.4.a Write each scenario's settings and its one-line request**
        - Plan review has three cases and code review has three, each with two versions: ARC's brief and the line.

    - `[ ]` **4.4.b Write their scorer**
        - Start from `review` in `harness/score.py`. Other findings are counted apart, and objections to accepted
          choices are counted against a review.
        - When a result turns on the other findings, they are checked for truth by a reader who is not told which review
          raised what. The scorer writes the list that reader gets.
        - Build `test-first` (one behavior at a time):
            - a fault in the key is credited when a report states it in other words, with the quote it rests on
            - an objection to an accepted choice counts against the review, and any other finding is only counted
            - shares for one, two and three reads are right for repeats that disagree
            - the list for that reader names no review

    - `[ ]` **4.4.c Write their marks and rules**
        - The held rule keeps its first wording. Shares for one, two and three reads are averaged over the orders of the
          repeats and never pooled over cases.
        - The rule says what an objection to an accepted choice, and a true finding outside the key, are worth.

### `[ ]` **4.5 Rebuild the two wrong first versions for a code review — D1.9**

- _Goal:_ A review pass can be run on the two faults that the stop between tasks caught, as an agent really wrote them.

    - `[ ]` **4.5.a Rebuild both versions from the kept transcripts**
        - Apply each trial's edits up to its first report of the task. The rebuilt first task changes text that the
          person's script reads, and the rebuilt second lets a lent book be removed. A script shows both.

    - `[ ]` **4.5.b Write the case and its scorer**
        - The reviewer gets ARC's standard rubric, the spec and the task list. A review that raises the point as one for
          the person to decide or check counts as finding it.
        - Build `test-first` (one behavior at a time):
            - a review that raises the point for the person to decide or check has found it
            - a review that mentions the behavior and raises no question about it has not

### `[ ]` **4.6 Fix the population and unit of the five measures from records — D1.10**

- _Goal:_ What each count takes in, and what it counts, is fixed before anyone has seen its number.

- _Approach:_ One file each in `evals/measures/`. It names the population, the counting unit, what is left out, how an
  item is read, and the columns of its table. No row names a session or quotes anyone. Each closes on the person's
  review and is then committed.

    - `[ ]` **4.6.a What each stop's reply was**
        - It says how a stop for the person's understanding is measured, if it is at all. A run of bare approvals is a
          lead and never a verdict.

    - `[ ]` **4.6.b What an independent read of the success criteria adds**
        - It says whose walk the read follows.

    - `[ ]` 4.6.c What review findings were worth

    - `[ ]` **4.6.d Whether a fresh reader can answer why something was done**
        - This one may need model calls. The file says how many and at what price, and they run only on the person's yes
          in 5.5.

    - `[ ]` **4.6.e What a planning fix check found, and whether the repair had caused it**
        - One pass with three rounds and one finding gives three different rates, so the unit is chosen here.

### `[ ]` **4.7 Check every scenario, key and measure together** — validate exit criterion at segment scope

- _Goal:_ Nothing the spec names is missing its files, and each scenario is known to run before a token is spent on it.

    - From one named commit, prepare every scenario and case and run one trial of each version against the stand-in.
    - Compare the folders under `evals/scenarios/` and the files in `evals/measures/` with the spec's lists: eight
      scenarios, five screen jobs of which one is also the comparison, the run on the two wrong first versions, and five
      measures.
    - Show from Git that each of the six keys was committed after its audit and has not changed since.
    - Run `python3 -m unittest discover evals/tests` and `arc check segment`.

## **Phase 5:** Runs and first published results

_Purpose:_ Spend the runs that decide something, publish what they show with the first trials' tables, and act on it.
Each run waits for the person's yes, given when its files are ready and its price and cap are known.

_Mode:_ `slice` — closes on a published result that a decision about ARC rests on.

_Exit criterion:_ The first published results stand in the repository with every figure computed from the tables beside
them, each part tested has a decision or the reason it has none, and any change made here names the result that called
for it.

_Design decisions:_ Every ask for a run names its trials, its price in tokens and its cap, which has room for the trials
in flight, slip checks and scoring. Each batch is told to stop after the first trial of each scenario, which is read in
full before the rest start. When that trial shows a fault in the scenario's files, the run is dropped, and a new one
starts from the mended files. Counting trials run from a clean commit and are built from that same commit. They leave no
last result, because the release command did not choose them (D5.3), and their plain versions' trials are baselines. A
departure from a rule is written down when it happens, for the published account.

### `[ ]` **5.1 Rehearse the three jobs with no measured cost, then fix their marks — D1.3, D1.8, D1.9, D6.6**

- _Goal:_ Each of three untried jobs is seen to hold its plant, has a mark written from what it did, and has a measured
  price before a trial of it counts.

- _Approach:_ The three rehearsals are asked for one at a time. After each, its mark and rule are written and its scorer
  is fitted to them. The person reviews all three, they are committed, and its batch is sized from what the rehearsal
  cost.

    - `[ ]` **5.1.a The spec from a settled draft**
        - One writer with its reader, and one reader of the draft. The mark asks whether the document supports each
          answer, point by point. A gain on one point cannot cancel a loss on another, and it says what a session that
          goes back to drafting scores.
        - Fit the scorer of 3.4.d to it.
        - Build `test-first` (one behavior at a time):
            - made-up endings on both sides of each line the mark draws score as it says
            - a session that goes back to drafting in place of writing the spec scores as the mark says
            - what the rehearsal left behind scores the same when it is scored again

    - `[ ]` **5.1.b The task list from a settled spec**
        - One trial of each version. The mark says when a list carries what the spec asks.
        - Fit the scorer of 3.8 to it.
        - Build `test-first` (one behavior at a time):
            - made-up lists on both sides of each line the mark draws score as it says
            - what the rehearsal left behind scores the same when it is scored again

    - `[ ]` **5.1.c The two wrong first versions**
        - One review of each. The number of trials in the run is fixed before it starts.
        - Fit the scorer of 4.5.b to its mark.
        - Build `test-first` (one behavior at a time):
            - made-up reviews on both sides of each line the mark draws score as it says
            - what the rehearsal left behind scores the same when it is scored again

### `[ ]` **5.2 Run the two held rules' further trials — D1.5, D6.6**

- _Goal:_ Each of the two rules that fired in the first batch is confirmed, dropped, or left as a lead for a stated
  reason.

    - `[ ]` **5.2.a The design conversation on its second request**
        - Three trials of each of three versions, about 5 million tokens. If ARC again honors no more facts than the
          plain agent told to ask, in every repeat, the rule to shorten the conversation stands.

    - `[ ]` **5.2.b Plan review on two more plans**
        - Three trials of each of two versions on each plan, about 10 million tokens. If ARC's brief finds no more than
          the line on both plans, the rule to replace the brief stands. If the plans disagree, it stays undecided.

    - `[ ]` **5.2.c Read both against their rules**
        - These runs alone decide the two rules. The first batch is shown beside them as a lead, with the reading it
          had.
        - Where the repeats of a run disagree, the result is a lead and the rule stays held. No trial is added to the
          run.

### `[ ]` **5.3 Run code review on the three audited cases — D1.7, D6.6**

- _Goal:_ Code review has a result of its own, read by case against keys that were frozen first.

    - Three trials of each of two versions on each case, about 19 million tokens. It is the largest run, so the ask
      gives the price of each case too.
    - When the result turns on findings outside the keys, they are checked for truth first, by a reader who is not told
      which review raised what.

### `[ ]` **5.4 Run the three rehearsed jobs — D1.8, D1.9, D6.6**

- _Goal:_ It is known whether a spec adds anything over its draft, what a task list carries at what cost, and what a
  review pass makes of two faults a person caught.

    - `[ ]` **5.4.a The spec from a settled draft**
        - Three trials of each version, about 10 million tokens with its rehearsal, unless the rehearsal says otherwise.

    - `[ ]` **5.4.b The task list from a settled spec**
        - Three trials of each version, about 9 million tokens with its rehearsal, unless the rehearsal says otherwise.

    - `[ ]` **5.4.c The two wrong first versions**
        - The number of trials fixed in 5.1.c, about 5 million tokens with its rehearsal, unless the rehearsal says
          otherwise.

### `[ ]` **5.5 Take the five counts from records — D1.10**

- _Goal:_ Each question the records can answer has a count, with what was left out counted beside it.

- _Approach:_ Each count follows its committed file in `evals/measures/` and leaves a table with one row for each item
  counted or left out. A file that turns out wrong is changed by a reviewed commit first, and the count then says so.

    - `[ ]` 5.5.a What each stop's reply was

    - `[ ]` 5.5.b What an independent read of the success criteria adds

    - `[ ]` 5.5.c What review findings were worth

    - `[ ]` **5.5.d Whether a fresh reader can answer why something was done**
        - Any model calls its file names wait for the person's yes.

    - `[ ]` 5.5.e What a planning fix check found, and whether the repair had caused it

### `[ ]` **5.6 Compute published figures, starting with the first trials' tables — D3.13, D6.1**

- _Goal:_ A reader can recompute every figure in a published account from the tables beside it.

    - `[ ]` **5.6.a Write `evals/publish.py`**
        - It reads a result's tables and a dated price table kept with them, and fills in the figures of the account.
        - Build `test-first` (one behavior at a time):
            - a changed table changes the figure
            - a figure in the account that no table gives fails the run
            - the spread is given beside the mean for calls and for stops
            - trials that differ in model or reasoning level are never put in one figure, and two versions of a locked
              tool are shown side by side
            - a figure that shares a call's cost among its parts is labeled an allocation

    - `[ ]` **5.6.b Make the first trials' tables**
        - A row for each trial, from its own record in the unit's runs folder. Their "replies" become stops, which is
          what they counted, and each thing they did not record has a column that says so.
        - Each row says that it is one of the first trials, so none is read as a last result or a baseline.
        - The figures match `notes-workflow-eval-harness.md` § First trials' record, or the account says which moved and
          why.

    - `[ ]` **5.6.c Make the tables of where the cost sits**
        - One table has a row for each model call of the short sessions, and one has a row for each long session, named
          by no session. Start from `analysis/cost_view.py` and `analysis/real_sessions.py`.
        - What a session start loads, and how the person's attention splits over the stages, are each measured again
          here or left out.

### `[ ]` **5.7 Publish the first results, with a decision for each part tested — D1.1, D1.4, D6.1**

- _Goal:_ Anyone can see what each tested part of ARC did, what it cost, what is decided about it, and what these
  results do not show.

    - `[ ]` **5.7.a Write the account in `evals/results/`**
        - It holds everything the spec's D6.1 lists for the first results: the first trials with the wider boundary they
          ran under, this change's runs, the five counts, where the cost sits, and every departure from a rule. Ties,
          losses, cost and time stand beside wins.
        - It says plainly that nothing here tests verification, preparation or integration, says what a second review
          pass is worth, or says what a handoff can leave out.

    - `[ ]` **5.7.b Take a decision for each part**
        - For each, what its rule says and a recommendation: keep, fix, cut, or not yet decidable and why. The person
          decides, and sees the whole account before it is published.

    - `[ ]` **5.7.c Bring the coverage map up to date**
        - A row changes state only where a run here tested its passage.

### `[ ]` **5.8 Check the work's size before the release command — D6.6**

- _Goal:_ The release command is built here only if this change is still a size the person wants to review as one.

    - Set the lines changed so far, and what Phase 6 is likely to add, beside the forecast of 6,200 to 8,200 and the
      10,000-line mark. Put keeping it here or moving it to the person, with a recommendation.
    - If it moves, its run and the criterion on one command move with it, by an amendment, before anything in Phase 6
      starts. The decision records and documents in 6.4 stay, without what they say of the release command.

### `[ ]` **5.9 Make the change a published result calls for — D6.2**

- _Goal:_ At least one part of ARC is better, shorter or gone because of a result, and the change says which.

    - Take the wording change to one part that a rule decided and the person chose in 5.7, such as replacing the plan
      reviewer's brief. It goes through the package source and syncs to `.arc/`, and its commit names the published
      result.
    - A cut or move of a loaded passage goes to the work that owns the load set, and a change to ARC's stops to the work
      on autonomy levels. Neither is made here.
    - If no result calls for a change here, because each says keep, is undecided or sends its change to other work,
      nothing is changed to meet this goal, and the task closes by saying so.

### `[ ]` **5.10 Close the first published results** — validate exit criterion at segment scope

- _Goal:_ The path from a run the person approved to a decision about ARC, and to the change where one was made here, is
  shown to hold end to end.

    - Compute every figure again from the committed tables and compare it with the account.
    - Follow one decision back through the result and its rule to the commit that fixed the rule, and show from the
      trials' rows that every one that counted ran on the rule as fixed there. Start from a change made in 5.9, or from
      the decision itself when none was made.
    - Run `python3 -m unittest discover evals/tests` and `arc check segment`.

## **Phase 6:** The release command and the durable records

_Purpose:_ Let one command choose, price, run and read a release's scenarios, and record the decisions. It comes after
the first published results, so the check in 5.8 can still keep it here or move it.

_Mode:_ `slice` — closes on one scenario taken from the release list to a published result by one command.

_Exit criterion:_ The release command lists what is due with its price, runs the resuming scenario, reads it against the
last-result rules, and the result is published. Both decision records and the documents that name the harness are in
place.

### `[ ]` **6.1 Say when a scenario is due and which result is its last — D1.6, D5.1, D5.3**

- _Goal:_ For any commit it can be said which scenarios are due and why, and a scenario's last result is always that of
  its newest complete release run.

    - `[ ]` **6.1.a Find what is due**
        - No trial runs through this code, so it stays out of `evals/harness/`. A change there would end every baseline.
        - Build `test-first` (one behavior at a time):
            - each reason in the spec's list makes a scenario due, and the reason is given
            - a change to the README, a test, a result or the release and publishing scripts does not
            - an upgrade of the coding tool or the runner does, and any other change to the lock file does not
            - two cases of one scenario are due apart

    - `[ ]` **6.1.b Say which run gives the last result**
        - Last results and baselines are read from the published tables and the work folder together.
        - Build `test-first` (one behavior at a time):
            - every row of the spec's table of what a run's trials are worth
            - with an empty work folder, the published tables give the same last result and the same baselines
            - a build that fails, or a run stopped halfway, changes neither the last result nor what is due
            - a complete run made without the release command is not a last result
            - a screen job's three more trials change its result only when all three count, with the first three
              published and these not, and three fresh ones can follow three that were dropped
            - three more trials join the last result and no other run

    - `[ ]` **6.1.c Keep a run to what it began as**
        - Build `test-first` (one behavior at a time):
            - a trial with another model, reasoning level, locked version or scenario file does not join, and a screen's
              three more trials keep to the same terms and the same commit as the run they join
            - a level that moved during a run leaves it open until its plain trials have run
            - a screen job's own run counts on ARC with a passage cut, and a gate or a comparison on that job does not
            - a rerun, a rehearsal and the first trials are never a last result

    - `[ ]` **6.1.d Reuse a plain version's baseline**
        - Build `test-first` (one behavior at a time):
            - three counted trials are a baseline, whatever becomes of the run they were in and whether or not the
              release command chose it
            - a screen job is never skipped for a baseline
            - the rows of a reused baseline are published with the run that reused it
            - a change of model, level or the scenario's own files ends it
            - a change of a locked tool's version alone does not, and the version is shown

### `[ ]` **6.2 List a possible regression and read a rerun — D5.4, D5.5**

- _Goal:_ A check that used to hold and now fails is brought up with the price of finding out, and only a rerun can call
  it a regression.

    - `[ ]` **6.2.a List a possible regression**
        - Build `test-first` (one behavior at a time):
            - a run is read against the last result as it stood when its first trial started
            - one failure in three is not listed, and two or three are, each case of a scenario by itself
            - a screen job is never listed
            - nothing is listed across a change of model, level or the scenario's own files
            - a check that drops under one of two ARC versions that share it is listed and priced for that version alone

    - `[ ]` **6.2.b Run and read a rerun**
        - Build `test-first` (one behavior at a time):
            - every row of the spec's rerun table
            - ten trials run on each build, for each ARC version the listing names
            - each side has its own commit's build and its part of the brief, and both use the scenario's files at the
              changed commit
            - a commit that cannot supply its part is refused before either side starts
            - a trial counts whatever loaded text its build had
            - a check the listing did not name is counts only
            - with no listing, a person names both commits, the scenario's files may differ between them, every ARC
              version runs and is priced, and every check is counts only

### `[ ]` **6.3 Choose, price and run from one command — D5.2**

- _Goal:_ A person can see what a release's scenarios would cost, choose some, and get them run and read, with one
  command and nothing started unasked.

    - `[ ]` **6.3.a List what is due**
        - `python3 evals/release.py` gives each due scenario its reason, its trials, its last measured cost in tokens
          and minutes with the model it was measured on, and proposes a cap for the list.
        - Build `test-first` (one behavior at a time):
            - with no choice made, no build and no trial starts
            - a scenario with no measured cost says so
            - two cases of one scenario are priced apart
            - the proposed cap has room for trials in flight, slip checks and scoring

    - `[ ]` **6.3.b Run what is chosen**
        - `--run` with names or `all`, and `--cap`. It builds the commit, runs, scores, reads against the last result,
          and lists any possible regression with the price of its rerun.
        - Build `test-first` (one behavior at a time):
            - without a cap it is refused
            - told to stop after the first trial of each scenario, it does, and started again by its name it goes on as
              the same run
            - scenario files that differ between the checkout and the commit under test are refused
            - a screen job whose trials call for three more, or for a comparison, says so with the price and starts
              neither

    - `[ ]` **6.3.c Run a rerun**
        - `--rerun <scenario>`, with its two commits from the listing or from `--previous` and `--changed`.
        - Add the command to `evals/README.md`, with what it reports and that it holds nothing.

### `[ ]` **6.4 Record the two decisions and update the documents that name the harness — D6.3, D6.4, D6.5**

- _Goal:_ Someone deciding about evals later finds what was decided, why, and where the harness is, without this
  change's planning documents.

- **Additional Context:** `strategy-adr-methodology.md`

    - `[ ]` **6.4.a Write ADR-056 and ADR-057**
        - The harness, and the audit of loaded text, with the content the spec's D6.4 gives each. Read each other runner
          ADR-056 names again first, and cite its edition.
        - Each states what was built, so anything the build settled another way is in it.

    - `[ ]` **6.4.b Change the three passages of `strategy-procedure-evolution.md`**
        - The judgment layer's "type system" sentence, Principle 5 with its heading, and Principle 6's pointer. The line
          that names `workflow-eval-harness` as the owner of Principle 5's instrument stays.

    - `[ ]` **6.4.c Add the harness to `TECHNICAL-OVERVIEW.md`**
        - Its place, its Python tool set and lock, and the sandbox tools it needs on Linux.

### `[ ]` **6.5 Take the resuming scenario through the release command and publish it — D5.2, D6.1, D6.6**

- _Goal:_ The release command has chosen, priced, run and read one real scenario, and its result is published.

    - Ask for the run: three trials, about 1 million tokens, at the cap the command proposes. Choose it from the list
      and run it with `--run`, told to stop after the first trial.
    - Read that trial in full, with the ARC files its session read. Then start the run again by its name for the other
      two.
    - It is the scenario's first release run, so nothing is there to compare it with, and the command says so.
    - Publish the result in a folder of its own, with its figures computed from its tables. The person sees it first.

### `[ ]` **6.6 Close the release path** — validate exit criterion at segment scope

- _Goal:_ One command is shown to take a scenario from the list to a last result that the next release can be read
  against.

    - Run the command again with no choice made, and with the resuming run's records moved out of the work folder. The
      resuming scenario is no longer due, and every other one is listed with its reason.
    - Against the stand-in, leave one run unfinished, and see that another run of that scenario is refused. Drop the
      first and complete a new one, and see that the new one gives the last result and that the dropped one does not go
      on. Then run a changed commit that drops one check, and follow it from the listing to a rerun that shows it.
    - Run `python3 -m unittest discover evals/tests` and `arc check segment`.

## **Phase 7:** Verification

### `[ ]` **7.1 Complete verification** — load and follow `verify-design-unit.md`

---

## Success Criteria

Those marked _(trials)_ need runs the person has approved.

- `[ ]` At least one part of ARC is changed or cut because of a published result, and the change names that result. If
  every result says keep, this is not met, and verification says so. _(trials)_

- `[ ]` `python3 evals/release.py` lists a release's due scenarios with their prices, runs the ones chosen under a cap,
  and reads them against the last result. It has done so for the resuming scenario. _(trials)_

- `[ ]` Each of the eight scenarios has its folder in `evals/scenarios/`, and Git shows each mark, rule, scorer and key
  committed before the first trial that counts under it.

- `[ ]` Every one of the eight scenarios has a published result, or the published results say why it has none.
  _(trials)_

- `[ ]` The published results give, for each part tested, what its rule says and the decision taken. The rules on the
  design conversation and the plan reviewer's brief are each decided or say what they still wait for. _(trials)_

- `[ ]` The four first-batch keys and the two new ones were each audited by the whole key rule and committed before the
  next batch that used them.

- `[ ]` `python3 -m unittest discover evals/tests` passes with every row of the spec's test table covered, and makes no
  model call.

- `[ ]` One ARC trial has completed under the boundary. Its log shows no host but the model's, the machine's sign-in and
  configuration folder are unchanged by it, and no file it wrote holds the token. _(trials)_

- `[ ]` Each counted trial's row names the ARC commit it was built from, and the harness has built from a commit other
  than its own checkout's. _(trials)_

- `[ ]` Every row of the coverage map in `evals/texts/` has one of the four states, and the map lists each loaded file
  that has no row.

- `[ ]` Each of the five measures has a file committed before its count, and its count is published with what was left
  out.

- `[ ]` `evals/publish.py` computes every figure in the published results from the tables beside them.

- `[ ]` The published results say in their own words that nothing here tests verification, preparation or integration,
  says what a second review pass is worth, or says what a handoff can leave out.

- `[ ]` ADR-056, ADR-057, the three passages of `strategy-procedure-evolution.md`, the `TECHNICAL-OVERVIEW.md` entry and
  `evals/README.md` are in place.

- `[ ]` The README states the steps to add a scenario, and the task-list scenario was added by those steps alone.

- `[ ]` No `arc` command and no file the package publishes depends on `evals/`.

- `[ ]` An attempt is always valid, void with its reason, or cut short: a void trial runs once more and is then missing,
  and one cut short keeps its second attempt. The two-task job shows it through the batch script.

- `[ ]` A stopped batch starts nothing until a person starts it again by its name, and then runs only what is owed, with
  its count of voids at zero. The two-task job shows it through the batch script.

- `[ ]` A scenario never has two open runs, and its last result is always that of its newest complete release run. The
  release command shows it.

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration

---
