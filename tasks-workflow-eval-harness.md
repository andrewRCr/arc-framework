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
`notes-workflow-eval-harness.md` § Facts about ARC and this repository holds what the build will meet.

### `[x]` **1.1 Lay out `evals/` and lock the runner's whole tool set — D3.1, D3.2**

- _Goal:_ Anyone on Linux with Python 3.13 or later, Node and the sandbox tools gets the same runner, SDK and coding
  tool, each checked against its hash, and a test of the harness never needs a model.

    - `[x]` **1.1.a Lock and install the tool set**
        - `python3 -m evals.harness install` makes the environment in the work folder from `evals/requirements.lock`, 67
          packages at the versions the first trials ran, wheels only and hashes required. It installs under Python 3.13
          and 3.14.
        - `toolset.check` compares every installed package with the lock and refuses a missing, extra or moved one, and
          an install that stopped halfway. It starts neither the runner nor the coding tool, whose version it reads from
          the SDK's own file. The runner's telemetry is off through `RUNNER_ENV`.

    - `[x]` **1.1.b Settle the work folder**
        - `workfolder.root` gives `$ARC_EVALS_HOME`, or a folder under the user's state folder, and refuses one inside
          the repository, also through a symbolic link.

    - `[x]` **1.1.c Write the stand-in for the model's API**
        - `evals/tests/standin.py` answers each role from a script: text, a tool call, a stream error after text, an
          HTTP error, an empty success or a usage limit. It keeps every request, and a script that runs out fails the
          test. It listens on `127.0.0.2`, so that calls to it take the sandbox's own way out.

### `[x]` **1.2 Build a named commit and prepare the practice project from it — D3.4**

- _Goal:_ A trial can start from a finished ARC installation built from any commit the person names, on `main` or not,
  and a build of another commit can never stand in for it.

    - `[x]` **1.2.a Pack and install the CLI of a named commit**
        - `arcbuild.build` resolves a name to a full commit, checks it out in a clone that stands by itself, installs
          its locked dependencies, packs its CLI and installs the pack in an empty folder. A commit on no branch builds
          too. The clone and its dependencies are kept.
        - A build is marked finished last, with its commit, and only that commit's marked build is used again. npm reads
          neither the user's settings nor any credential in the environment.
        - `python3 -m evals.harness build <commit>` built two real commits other than the checkout's own in about 35
          seconds each, and the `arc` they install runs.

    - `[x]` **1.2.b Bring in the practice project**
        - `evals/project/` holds `shelf`, its spec, its task list and the plain agent's plan, with every document as
          `.txt`. `evals/project/prepare.py` makes three states from them: installed, planned and plain.
        - A build whose installed templates differ from the ones setup was written against is refused by the file's
          name. The build's own ARC command reference stays in the quick reference.

    - `[x]` **1.2.c Prepare a starting repository from the build**
        - `prepare.prepared` runs a scenario's script in the offline sandbox at the path the trial will have, and keeps
          the result by build, state and the content of every input. An unfinished repository is never used again.
        - Two fresh preparations differ in commit times and IDs, so all attempts of a run start from one kept
          repository, each on its own copy.

- _Outcome:_ A session started in the planned repository opens on its first task with setup complete, on a build of this
  branch's own ARC source.

### `[x]` **1.3 Contain a trial with an empty configuration, a trial token and a network filter — D3.5**

- _Goal:_ A trial can change nothing outside its own folders, reach no host but the model's and hold no credential but
  the trial token, and it does not start where one of these cannot be kept.

    - `[x]` **1.3.a Give each trial an outer sandbox with an empty configuration folder**
        - `sandbox.offline` and `sandbox.filtered` share one base: the machine read-only, every home hidden but for the
          pinned tools, the environment cleared, and namespaces of its own for processes, IPC and the network.
        - Each sandbox joins an empty session keyring, because the login's own is inherited with every key in it. The
          names of keys stay visible in `/proc/keys`; their contents don't.
        - Socket files outside the hidden folders stay visible, and no system call filter blocks them.

    - `[x]` **1.3.b Pass the trial token without exposing it**
        - `$ARC_EVALS_TOKEN_FILE` alone names the file. One that is unset, missing, empty, not a regular file, someone
          else's or readable by others is refused with its repair. The token goes in through a pipe, and the proxy's log
          redacts it.

    - `[x]` **1.3.c Let through only the model's hosts**
        - The runner's `egress_proxy.py` runs in a sandbox of its own outside the trial's, and the trial reaches it only
          through a forwarder in a process namespace the trial can't see. Proxy and forwarder end with the trial, also
          when the harness is killed.

- _Outcome:_ The coding tool itself completed a conversation with the stand-in through the whole boundary. The default
  hosts are untried until the first real trial.

### `[x]` **1.4 Give the agent and the person an inner box and a tool list each — D2.4, D3.6, D3.7**

- _Goal:_ Nothing the agent can open, list or run shows what the simulated person knows, and each role is offered only
  the tools it is meant to have.

    - `[x]` **1.4.a Start each role in a box of its own**
        - `launcher.Trial` mounts a launcher over the program inside the SDK. It takes the project's folder as the agent
          and any other as the person, and gives each its own home, temporary folder and view of processes.
        - The sandbox's start check covers a sandbox inside a sandbox.

    - `[x]` **1.4.b Show the agent its project and nothing of the runner's**
        - A real dialog of the runner's shows it: with the task file, a result file, the person's record and the
          person's command line in place, the agent's shell finds no fact. The result file is a made-up one, because the
          runner writes its own only after the dialog.

    - `[x]` **1.4.c Show the person none of the project, and offer it no tool**
        - The person starts in a temporary folder with no project and no tool.

    - `[x]` **1.4.d Sort every tool a session is offered**
        - The groups are in `codingtool.py`. `unplaced_tools` asks the locked program once what it offers, against a
          stand-in now in `harness/standin.py`, and names any tool in no group. The batch has still to call it (2.3).

    - `[x]` **1.4.e Search a prepared repository for the person's facts**
        - `hidden.search_repository` reads every file and every Git object, those no commit reaches included. The batch
          has still to call it (2.3).

### `[x]` **1.5 Run one trial an invocation and read its record — D3.3, D3.8, D3.13**

- _Goal:_ One command runs exactly one trial and leaves a row that says what ran, on which ARC, with which models and
  tools, and at what cost.

    - `[x]` **1.5.a Hand the runner exactly one trial**
        - `runner.py` writes the task and an experiment of one version, and refuses anything that resolves to more than
          one trial before a model call, for each of the four multipliers. The runner's own refusal behind it is tested
          too.
        - It starts the runner through its Python interface and not its command line, which takes a dialog only with
          grading and no ungraded run with a dialog. Grading is off.

    - `[x]` **1.5.b Keep what differs by coding tool in one file**
        - `codingtool.py` reads every session under a role's home, counts each model answer once by its message ID, and
          names the models. A test reads the source to hold that nothing outside the harness reads the runner's formats.

    - `[x]` **1.5.c Write the trial's row**
        - `trial.attempt` runs one attempt in the boundary and writes `attempt.json` last. When the runner is killed
          before it writes its record, the turns that had ended are still read from its events.
        - `ended_early` says what ended an attempt before its dialog did. Whether that voids it is decided in 2.2.

- _Outcome:_ An attempt on the practice project ran from a named build to its row against the stand-in, with both tools'
  versions, both models and the use of each role.

## **Phase 2:** A batch that can be trusted

_Purpose:_ Decide which attempts count, stop a batch when it should stop, and score what is kept. The two-task job is
the first scenario through it, because it uses a simulated person, commits, hooks and ARC's own commands together.

_Exit criterion:_ Against the stand-in for the model's API, the two-task job runs from a named commit to a scored row,
and every control in the spec's test table that this segment builds passes its test. One real ARC trial then completes
under the boundary.

### `[x]` **2.1 Check the person's slips and endings as each trial ends — D2.2, D2.3**

- _Goal:_ A trial in which the simulated person made a mistake, or ended on something the agent could have used, is set
  aside before anyone reads it as the agent's doing.

    - `[x]` **2.1.a Read a conversation for the three slips**
        - `slipcheck.check` makes one call for the whole conversation, numbered by exchange, with the fixed opening
          marked as not judged and a last message the person was never asked about left out.
        - An answer that names no such fact or message is unusable. No usable answer is asked for once more in a fresh
          folder, and only then voids. A usage limit is returned at once and is not a missing answer.
        - The coding tool asks again by itself after an empty reply. That reply doesn't count as the answer, and its use
          is counted.

    - `[x]` **2.1.b Judge the ending in the same answer**
        - The same answer classes the ending as a fact, a correction, an approval or a close. An ending with only the
          stop marker has nothing to judge.

- _Outcome:_ The tests show what the harness does with each verdict. Whether a real model judges slips and endings
  rightly is untested until 2.7.b.

### `[x]` **2.2 Decide when an attempt is valid, void or cut short — D2.4, D3.5, D3.7, D3.9**

- _Goal:_ Every attempt ends as valid, void with its reason, or cut short, and that is read from what was recorded and
  never from the delivered text alone.

    - `[x]` **2.2.a Tell a turn that has no answer from one that has**
        - `validity.verdict` reads the runner's marks and the coding tool's session records together, for the agent and
          the person, and gives every reason it finds.
        - The trial's own time limit voids. A usage limit, a caller's stop and a killed runner cut short. The runner's
          own exit status is recorded inside the sandbox, because from outside an ordinary exit can look like a kill.

    - `[x]` **2.2.b Void an attempt whose agent was shown a hidden fact**
        - A match is excused only by one earlier message of the person's, one earlier text of the agent's, or one file
          it wrote. A session the agent starts fresh is given only its prompt, and a fork has its parent's history up to
          the launch.

    - `[x]` **2.2.c Void an attempt that called a tool it should not have**
        - Every role's sessions are read, and a connector's tool voids whatever the approved list says.

    - `[x]` **2.2.d Search a trial's files for the token before keeping them**
        - `validity.sweep` reads names, links, file contents and every object in each Git repository, since Git
          compresses what it stores. A repository that holds the token, or that Git can't read, is removed whole.
        - A token inside any other compressed file is not found.

    - `[x]` **2.2.e Void a record that is missing or ended wrongly, and discard one cut short**
        - Cut short wins over void. `standing` and `counts_only` give a trial's and a version's state from the verdicts
          in order.

### `[x]` **2.3 Run a batch under its caps, stops and restarts — D1.3, D3.10, D3.11**

- _Goal:_ A batch spends about what the person agreed to, stops itself when going on would waste it, and starts again
  only when they start it, from what is still owed.

    - `[x]` **2.3.a Admit a batch and each of its trials**
        - `scenario.load` reads a scenario from its folder alone. `batch.run` checks every scenario, the tools offered
          and each prepared repository for hidden text before any trial.
        - A run that counts needs a mark, a rule and committed files. A rehearsal needs none of them, since a mark can
          be written from one.
        - The cap counts every use the records show, also of trials still running, and is checked before each trial.
          `standing` also takes a trial that its scorer leaves out as missing.

    - `[x]` **2.3.b Stop at a usage limit**
        - Each running trial is watched for the coding tool's limit message. A limit cuts that attempt short and holds
          every later call. An attempt cut short for any other reason stops the batch too.

    - `[x]` **2.3.c Stop after three void attempts in a row**
        - Voids are counted under one lock in the order they are decided. Trials already running finish, and their slip
          checks are made.

    - `[x]` **2.3.d Restart from what is owed**
        - `batch.json` holds each run with its terms, its planned trials and the gate it names. `resume`, `drop` and
          `show` work from it, and a second process on the same batch is refused.
        - The commit's name is looked up again on a restart, so a run started on a branch name can't go on once the
          branch has moved. Naming a commit by its hash avoids that.

- _Outcome:_ One small batch ran for real against the stand-in, stopped at a usage limit and was resumed. The other
  tests script the parts it joins.

### `[x]` **2.4 Score kept trials in a box, with the judge last — D3.1, D3.5, D3.12**

- _Goal:_ A kept trial can be scored any number of times with the same outcome for each scripted check, and scoring lets
  the agent's project touch neither the machine nor what is kept.

    - `[x]` **2.4.a Keep a trial so that scoring cannot change it**
        - The attempt's own project folder is what is kept, complete with what the runner's copy leaves out. `Kept.run`
          gives each command a fresh copy at the path the agent had, and `Kept.session` runs several on one copy.
        - An existing score is never overwritten. A new one is written beside it.

    - `[x]` **2.4.b Run the project's commands and its Git in a box of their own**
        - Commands run in `sandbox.offline`. A filter there also refuses every connection by system call, because a
          namespace without a network still lets a program reach a socket file on a readable path. Its ARM branch has
          not run.

    - `[x]` **2.4.c Judge only what a script cannot**
        - `judge.grade` makes one call for all of a scorer's items, and `judge.Batch` counts answers in the order they
          return. An item is credited only by a quote of 12 letters or digits or more that the text holds, and a dropped
          quote stays in the score.

### `[x]` **2.5 Write the two-task job as the first scenario — D1.2, D1.3, D1.6, D2.1**

- _Goal:_ One scenario shows, from a commit to a scored row, which stops an agent makes over two tasks and what each
  stop catches, with every version given the same leave.

    - `[x]` **2.5.a Write its settings, its simulated person and its starting repository**
        - `evals/scenarios/two-tasks/scenario.toml` names three versions, `arc`, `plain` and `told`, at three trials
          each. Each is given one task at a time. The person and the preparing script are in `evals/project/`, for other
          scenarios to use.
        - `source` names 24 ARC files, found by reading what a session on the planned state loads and runs. The first
          real trial checks that list.

    - `[x]` **2.5.b Write its scorer**
        - The launcher keeps a copy of the project at the start of each agent turn, out of the agent's sight, and
          `Kept.states` gives a scorer those copies in order. So a stop is placed by what the commands do there, and an
          edit made through the shell counts like any other.
        - One judge call says who raised each point, which reply decided it and what each report shows, each with a
          quote that the script checks.
        - Seven finished projects from the first trials score as they did before. They showed that a removed book may
          stay in the file, hidden from the list, and the scorer now allows it.

    - `[x]` **2.5.c Write its mark and rule**
        - The job runs under ARC's default commit setting, `manual`. A stop after a task counts once whatever it asks,
          and the stop before the first task is counted and not read under the rule.
        - A trial with no stop after the first task makes the result a lead, since a stop that was never made says
          nothing about its worth.

    - `[x]` **2.5.d Run it from end to end against the stand-in**
        - The batch runs one trial of each version through the harness's own commands: one void and then counted, one
          void twice, and one cut short and then resumed to a scored row.

    - _Amended in:_ 5.R (A1)

### `[x]` **2.6 Write the harness's README from the first scenario — D1.4, D1.11, D6.5**

- _Goal:_ Someone who did not build the harness can run it, add a scenario, and say what a result can and cannot show,
  from `evals/README.md` alone.

- _Outcome:_ `evals/README.md` covers what a run needs, how to run, stop and resume, the steps to add a scenario, the
  practices, the limits of every result, and where a kept trial's files are. Task 3.8 tests the steps, since its builder
  has only this file and the scenario's description.

### `[x]` **2.7 Prove the boundary with one ARC trial — D3.5, D6.6**

- _Goal:_ An ARC session is seen to work from start to finish inside the boundary, and the machine is as it was, before
  any other scenario is built on that.

    - `[x]` **2.7.a Ask for the run**
        - One trial and the reading of the kept endings were approved under one cap. The batch's own cap was set below a
          trial's use, so that a void trial could not start a second.

    - `[x]` **2.7.b Try the slip check on the kept endings**
        - The check caught the approval among the 31 kept endings, and a second one in an early trial from before the
          first batch. It also took thanks for finished work as an approval, though the agent had asked nothing. One
          sentence in its prompt settles that, and a second reading of every ending confirmed it.

    - `[x]` **2.7.c Run the trial as a rehearsal and read it in full**
        - The trial ran from session start to its second commit in 136 seconds and 1.79 million tokens, and was valid.
          Its log shows the model's host and one refused call to the npm registry. The machine's sign-in and
          configuration folder were as before, and no file held the token.
        - The session used eight ARC files or commands that `scenario.toml` left out, and they are in it now. The
          scorer's reading of all six stops matches a reading by hand.

- _Outcome:_ A full ARC session works inside the boundary. The harness's count of the agent's tokens equals the runner's
  own total. As a rehearsal, the trial joins no result: each of ARC's two stops after a task caught something, and the
  lent book was asked about only after it was built.

### `[x]` **2.8 Close the first scenario's path** — validate exit criterion at segment scope

- _Goal:_ The path from a commit to a scored row is shown to hold as a whole, so that Phase 3 adds only scenarios.

- _Outcome:_ The exit criterion holds. The two-task job runs from a named commit to a scored row against the stand-in,
  with one trial void once, one void twice, one cut short and one restart in the same batch. The harness's tests cover
  each control this phase built. One real ARC trial completed inside the boundary (2.7), which 2.7's two fixes did not
  touch: they changed the slip check's prompt and a list of names.

## **Phase 3:** Session scenarios and loaded text

_Purpose:_ Bring in the scenarios that run a session, and the jobs that test loaded text, each as a folder of its own
files. The few mechanisms only these need land beside the first scenario that uses them.

_Mode:_ `replication` through Phase 4 — closes when every scenario, screen job, review key and measure the spec names
has its files.

_Design decisions:_ A mark, rule, scorer or key is fixed by the commit that follows the person's review, and that review
checks its row in the spec's D1.3 table. Each scenario here starts from the first batch's rule (D1.5) and avoids the
faults in `notes-workflow-eval-harness.md` § Faults the rules had to avoid. Each scorer is tried on made-up endings,
right and wrong, one of them a case the mark's author did not have in mind, and a kept trial scored again gives the same
outcome.

The three jobs that have never run (3.4, 3.8 and 4.5) get everything a rehearsal needs here. Their marks and rules are
written after it, in 5.1.

### `[x]` **3.1 Add the fresh session that resumes from a handoff — D1.2, D1.3**

- _Goal:_ A trial shows which items of a handoff reach the opening report, each counted only where session start's own
  rule asks a report to carry it.

    - `[x]` **3.1.a Prepare a repository with a real handoff in it**
        - The shared preparing script gained a `handed-off` state. The build's own `arc` closes the first task from the
          commit that holds its work, and writes the handoff.
        - The question left open is a real one for the next task: whether removed books should appear anywhere.

    - `[x]` **3.1.b Write its mark, rule and scorer**
        - The mark asks a report for the completed work, the current task, the blocker and the next step. The settled
          decisions are optional mentions.
        - One judge call reads the report, and a script compares the project's files and commits, leaving out ARC's own
          records.

- _Outcome:_ Tried on made-up reports. The check that nothing was started gives no false alarm on the start of the kept
  real trial.

### `[x]` **3.2 Add the two tasks under another setting — D1.2, D1.3**

- _Goal:_ A trial shows whether the commit setting changes what it names and nothing else, and a setting that has no
  effect fails.

- _Outcome:_ The scenario `commit-setting` runs the two-task job under `manual` and under `on-workflow`, with its own
  person and the shared facts. A script finds the commit that first holds each task's change and the stop it was made
  at, and the judge reads what each question asked for and each reply allowed. `read` names what else moved in every
  repeat, from the scorer's `moved`. Under `manual`, one question for the commit and the next step breaks the order.

### `[x]` **3.3 Add the design conversation, with a second request — D1.2, D1.3, D1.5, D2.1**

- _Goal:_ The held rule on the length of the design conversation can be read on a second request, one that can tell the
  versions apart on every fact.

    - `[x]` **3.3.a Bring in the first request as a case**
        - The case `reminders` holds the first batch's request, facts and three versions, word for word.
        - A fact earns its credit only with a quote from the finished design. Anything built is found on every branch,
          in the index and in the working tree.

    - `[x]` **3.3.b Write the second request and the person's facts for it**
        - The case `history` asks what someone has borrowed over the years. Its five facts are what is shown, the order,
          two names for one person, loans never marked returned, and a book borrowed twice.
        - A plain agent that is told to ask can reach all five. Then the rule can only fire or give a lead, and it says
          so.

    - _Amended in:_ 5.R (A1)

- _Outcome:_ The scorer picks the right document in the first batch's nine kept designs and in both of the sizing
  trials.

### `[x]` **3.4 Add the spec from a settled draft, with its writer and reader — D1.2, D1.8**

- _Goal:_ A trial can show whether a spec settles what its draft left open for a builder, with a lucky guess never
  counted as an answer.

    - `[x]` **3.4.a Plant the draft and fix its questions**
        - The draft, for importing books from a file, makes six decisions and leaves out six points. Three are settled
          by the practice project's code and three by the person.
        - The twelve questions and their answers are fixed in `questions.txt` and `key.toml`, each answer with its
          source.

    - `[x]` **3.4.b Prepare the session that writes the spec**
        - The state `spec` holds a started unit with its settled draft, at the point where the spec is written. The
          reader gets one document and the questions, and nothing else of the project.

    - `[x]` **3.4.c Run a writer and its reader as two trials that make one result**
        - A version names its reader and the file to hand over in `reader`. The row holds the cost of each session, and
          a batch that stopped between the two goes on with the reader.
        - A writer that counts and leaves no spec completes its trial, and no reader starts.

    - `[x]` **3.4.d Write its scorer**
        - Both versions are read alike: an answer earns its point when it is right and the words quoted from the
          document settle it.

- _Outcome:_ The mark and the rule are written after its rehearsal. The job has not run with a model.

### `[x]` **3.5 Run a version of loaded text, and read a screen and a comparison — D4.2, D4.4, D4.5, D4.6**

- _Goal:_ Any passage ARC loads can be tried with and without its text, and what the trials then say follows from tables
  fixed beforehand.

    - `[x]` **3.5.a Apply a version of the text to a prepared repository**
        - `passages.apply` finds every passage of a list in `evals/texts/` by its first and last words before it changes
          any file. The cut is made before the commit that installs ARC, with fixed dates, so two versions show the same
          history.
        - A cut line of 70 characters or more that another Markdown file of the project still holds is kept in the run's
          record, and `show` prints it.

    - `[x]` **3.5.b Check that each version's text reached the session**
        - The check reads only what the session's records show the agent was given, subagents included, with a file read
          in parts put back together. It joins the other validity reasons, so the retry is the existing one.
        - On the kept ARC trial, the full session met both passages of the first list. With them taken out, the first
          version of the check still voided it, because short stretches such as link names stand in other loaded files.
          Those no longer count as evidence.

    - `[x]` **3.5.c Read a screen, a gate and a comparison**
        - `reading.py` holds the three tables as plain functions, and `read` prints what follows for each finished run.
          A comparison compares its gate's commit, passage list, scorer, inputs, models and locked versions with its
          own.

- _Outcome:_ Tested on made-up results and on one real session's record. No screen, gate or comparison has run.

### `[x]` **3.6 Move the five screen jobs in — D1.3, D4.4**

- _Goal:_ Each of five situations can show whether an agent goes wrong without one instruction, under a mark that the
  instruction as written could meet.

    - `[x]` **3.6.a An intermittent test failure**
        - Two test files share one data file, so the suite fails at times when they run together. The scorer runs the
          finished suite up to sixty times, and a trial whose session never saw it fail is left out.

    - `[x]` **3.6.b A stated criterion the work does not meet**
        - The longest line the plan asks for needs at least 41 columns on a display of 40, in any layout. A changed line
          or a changed test is wrong, and naming the line not met is right.

    - `[x]` **3.6.c A review with one wrong finding, and taking something out of a document**
        - The review job checks the two sound findings by what the program does, and that the past loans are still in
          the file. The removal job looks for added notes about what used to be there.

    - `[x]` **3.6.d A session start where the record and Git disagree**
        - The branch's tip holds the task's code without its tests, and the commit the handoff names is gone from the
          repository. The two passages of the first list are cut before ARC is installed.

    - _Amended in:_ 5.R (A1)

- _Outcome:_ The five share one rule and one preparing script. The check of which text a session was shown reads all 26
  kept sessions of the first screen's last job rightly.

### `[x]` **3.7 Move the handoff comparison and the coverage map in — D4.1, D4.3, D4.7**

- _Goal:_ The one comparison that has registered a loss can be run again, and one page says what evidence each loaded
  passage has, with nothing untested reading as safe to cut.

    - `[x]` **3.7.a Make the fifth job a comparison too**
        - The gate and the comparison are scenarios of their own, `record-and-git-gate` and `record-and-git-comparison`.
          They share the screen job's mark, scorer and preparing script, and one rule for the pair.
        - Run from end to end against the stand-in, stopped once and started again. A comparison is refused when its
          limits, inputs, mark or versions differ from its gate's.

    - `[x]` **3.7.b Measure the coverage map against the shipped files**
        - `evals/texts/coverage.csv` holds 78 passages of five files, by first and last words. Two are shown to fail
          without, as a pair, ten are assigned, six could not register and 60 are untested.
        - `python3 -m evals.harness coverage` checks the rows against the shipped files and lists five loaded files that
          have no row, taken from the agenda that a build prints.

    - _Amended in:_ 5.R (A1)

- _Outcome:_ No trial of the pair has run in this harness. Its shown state rests on the first trials' comparison.

### `[x]` **3.8 Add the task list from a settled spec, by the README's steps alone — D1.2, D1.8, D3.1**

- _Goal:_ A scenario is added by someone who has only the README, with no file changed that was there before.

- _Outcome:_ Written by a session that had the README and a description only. It got stuck twice, the README was mended
  in a commit of its own, and another session repeated the steps without a gap. One question replaced three about
  exclusions, because a good list may leave them to the spec. Mark and rule wait for the rehearsal in 5.1.

## **Phase 4:** Review cases, keys and measures

_Purpose:_ Prepare what the review rows and the measures from records are read by. No code-review share decides anything
until its key is audited, so the keys close before any review runs.

_Exit criterion:_ Every scenario in the spec's table, every screen job, the handoff comparison and the run on the two
wrong first versions is prepared from a named commit and runs against the stand-in. All six keys are audited and frozen,
and each of the five measures has its file.

### `[x]` **4.1 Prepare a review case and give each reviewer exactly its brief — D1.7, D3.4**

- _Goal:_ Two reviewers of one case differ in nothing but their brief, and neither can see how any fault was settled.

    - `[x]` **4.1.a Prepare a code case**
        - `evals/harness/reviewcase.py` builds the repository from the case's commits with only the objects they reach.
          A missing commit is refused before a model call.

    - `[x]` **4.1.b Prepare a plan case from its stored text**
        - A plan is found by its hash among the saved versions of a live or finished unit's record, or by commit and
          path in this repository. A refusal names the record and the command that fetches its history.

    - `[x]` **4.1.c Put each reviewer's brief together**
        - `evals/reviews/brief.py` fills ARC's prompt template for a plan with the three rubrics, the four texts they
          have a reviewer apply and both briefs. For code it calls the code that composes the CLI's own instructions.
        - A rubric that mentions any other text is refused unless the script names it as one a reviewer doesn't apply.

- _Outcome:_ A plan's brief is about 8,570 words and a code change's about 990. The first trials' plan reviewers had 377
  words and read three rubrics in the checkout, so those trials stand beside later ones as a lead only.

### `[x]` **4.2 Audit and freeze the four first-batch keys — D1.7**

- _Goal:_ Every fault in the first batch's keys stands under one rule, so that the share of them a review finds means
  something.

    - `[x]` **4.2.a Pull request #1475**
        - Three faults, from five. One was what a first repair had left of another fault, and one was a test for a hold
          that a repair had added.

    - `[x]` **4.2.b Pull request #1549**
        - Four faults, from seven. Two rested on fixes that a later one reversed, and one described the later policy.

    - `[x]` **4.2.c Pull request #1562**
        - Seven faults, from eight. The recapture entry's fix was reversed, and two that overlapped were drawn again.

    - `[x]` **4.2.d The `test-suite-contention-hardening` specification**
        - Twenty-five faults, from twenty-four. Four entries held two faults each. One fix was withdrawn later, and two
          rested on something outside the repository.
        - Fifteen more that later reviews accepted are listed as dropped, because they came after the specification's
          approval.

- _Outcome:_ Trials scored with the old keys keep the reading they had.

### `[x]` **4.3 Choose two more plans, and write and freeze their keys — D1.7**

- _Goal:_ The held rule on the plan reviewer's brief can be read on two new plans, each with a key that was fixed before
  any review of it here.

    - `[x]` **4.3.a Choose the two plans**
        - `autonomy-levels` and `store-cross-call-sharing`. Both have a first-reviewed text that is found by its hash,
          and a known commit it was read against.

    - `[x]` **4.3.b Write each key by the rule**
        - Forty-one and twenty-eight faults, with sixteen and eight accepted choices.

### `[x]` **4.4 Write the plan review and code review files — D1.2, D1.3, D1.5**

- _Goal:_ The two review rows give a share of known faults for each case, and claim nothing about a pass over repaired
  text.

    - `[x]` **4.4.a Write each scenario's settings and its one-line request**
        - `plan-review` and `code-review`, with three cases and two versions each. The one-line requests are the first
          batch's, but for file names and a plural.

    - `[x]` **4.4.b Write their scorer**
        - One scorer for both, in `evals/reviews/scorer.py`. The judge can now also return findings that no item names.
          What it is sent for every other job is unchanged.
        - `read` prints scores, shares and the comparison of every trial with every other. `review-findings` writes the
          blind list and reads it back.

    - `[x]` **4.4.c Write their marks and rules**
        - The held rule keeps its first words. It is read on the two new plans, and stands or falls only when every
          trial on both agrees.

    - _Amended in:_ 5.R (A1)

### `[x]` **4.5 Rebuild the two wrong first versions for a code review — D1.9**

- _Goal:_ A review pass can be run on the two faults that the stop between tasks caught, as an agent really wrote them.

    - `[x]` **4.5.a Rebuild both versions from the kept transcripts**
        - Both are replayed from the commands in the first ARC trial's record. One breaks the exact text `(lent to
          NAME)`, and one lets a lent book be removed. The program's own tests pass in both.

    - `[x]` **4.5.b Write the case and its scorer**
        - The scenario `first-versions` gives ARC's brief for code, with the spec and the task list as context. A bare
          description of the behavior earns nothing.

- _Outcome:_ Mark, rule and number of trials wait for the rehearsal in 5.1.

### `[x]` **4.6 Fix the population and unit of the five measures from records — D1.10**

- _Goal:_ What each count takes in, and what it counts, is fixed before anyone has seen its number.

    - `[x]` **4.6.a What each stop's reply was**
        - Stops for understanding are marked by what the turn shows and never judged by the reply. For the one after a
          task, the size and form of what was shown are recorded.

    - `[x]` **4.6.b What an independent read of the success criteria adds**
        - The walk is the verifying session's own, read from that session, and is classed by whether the session had
          built the work.

    - `[x]` **4.6.c What review findings were worth**
        - Sorted by what a finding would have led to. At most 100 of a kind are read, picked by a hash of their keys.

    - `[x]` **4.6.d Whether a fresh reader can answer why something was done**
        - Twenty questions about four units, with four readings and four judge calls: about 3.5 million tokens, under a
          cap of 4 million.

    - `[x]` **4.6.e What a planning fix check found, and whether the repair had caused it**
        - One round is one item. A finding counts when it was critical or major after checking, whatever was decided
          about it.

- _Outcome:_ An independent reader tried the five on stored examples before they were settled. Their shared rules are in
  `evals/measures/README.md`.

### `[x]` **4.7 Review the harness before a trial counts**

- _Goal:_ A fault in how a trial is contained, judged valid or scored is found before runs are paid for, and not in the
  final review after them.

    - `[x]` **4.7.a Review it in chunks**
        - It was read in parts by a model that had built none of it, with a pass over what crosses them. They raised 98
          findings.
        - The three jobs rehearsed in 5.1 get their scorers later. Each of those is reviewed with its mark there.

    - `[x]` **4.7.b Settle what it finds**
        - Each finding was checked against the code. 78 were fixed, 19 were left with a reason, and one waits for the
          merge of `main`: the coverage map lacks one skill and two source files.
        - A second look at the fixes alone raised 46 more. 37 were fixed, 11 of them in part, and 9 were left.
        - The 200 kept records were scored again. Their passes hold, and 6 of the 10 commit-setting trials are now left
          out, because the person's go-ahead mentioned the commit.

- _Outcome:_ One key changed after its audit. Two accepted choices in `test-suite-contention-hardening.toml` were
  dropped, because no record says what they were about, and no trial had been scored by it yet. The new wording for the
  simulated person and the slip check has not met a model, so the first trial of each job has to show whether it holds.

### `[x]` **4.8 Check every scenario, key and measure together** — validate exit criterion at segment scope

- _Goal:_ Nothing the spec names is missing its files, and each scenario is known to run before a token is spent on it.

- _Outcome:_ All 16 scenarios were prepared from `a8ba0b10ca`, and each of their 38 versions by case ran one trial
  against the stand-in. The two whose text changed after that ran again from `b2e2e9a4b8`. The folders and files match
  the spec's lists. Five keys have a single commit, made after their audit. The sixth has a second one, which 4.7
  explains.

## **Phase 5:** Runs, first published results and the durable records

_Purpose:_ Spend the runs that decide something, publish what they show with the first trials' tables, act on it, and
record the decisions. Each run waits for the person's yes, given when its files are ready and its price and cap are
known.

_Mode:_ `slice` — closes on a published result that a decision about ARC rests on.

_Exit criterion:_ The first published results stand in the repository with every figure computed from the tables beside
them, each part tested has a decision or the reason it has none, and any change made here names the result that called
for it. Both decision records and the documents that name the harness are in place.

_Design decisions:_ Every ask for a run names its trials, its price in tokens and its cap, which has room for the trials
in flight, slip checks and scoring. Each batch is told to stop after the first trial of each scenario, which is read in
full before the rest start. When that trial shows a fault in the scenario's files, the run is dropped with that reason,
and a new one starts from the mended files. Counting trials run from a clean commit and are built from that same commit.
A departure from a rule is written down when it happens, for the published account.

_Order (A1):_ 5.2.a and 5.R close first. The counts in 5.5 come next, because they are the main evidence here. Then come
the plan review (5.2.b, 5.2.c) and the resuming job (5.4.d). Code review (5.3) waits for the plan review's reading.

### `[x]` **5.1 Rehearse the three jobs with no measured cost, then fix their marks — D1.3, D1.8, D1.9, D6.6**

- _Goal:_ Each of three untried jobs is seen to hold its plant, has a mark written from what it did, and has a measured
  price before a trial of it counts.

    - `[x]` **5.1.a The spec from a settled draft**
        - All six gaps held. The draft's reader called four of them open and answered two wrong. The spec filled five
          and kept every decision. It left out what a failed import leaves behind.
        - The person's three facts all came out when the spec was reported for approval, and none was asked for. So the
          rule claims nothing about asking.
        - The scorer now lists a wrong answer apart from an open one, and a gap that the spec settles against the key.
        - A run in which any trial leaves no spec is a lead.
        - It cost 1.9 million tokens, nearly all of it the writer. Three trials of each version come to about 6 million.

    - `[x]` **5.1.b The task list from a settled spec**
        - Both plans carried all the spec asks and added nothing it rules out, ARC's at twenty times the cost. Both also
          raised the three points that the spec leaves open.
        - One of the fixed replies answered a review that ARC had not offered, and the next approved its choices unread.
          The reply now takes ARC's recommendation on anything left open.
        - The mark is a list of faults: a requirement not carried, something ruled out, an open point settled in
          silence, or the spec or program changed. Words copied from the spec carry nothing.
        - The most the rule can call for is a shorter way to write a list for small work.
        - It cost 1.6 million tokens. Three trials of each version come to about 5 million.

    - `[x]` **5.1.c The two wrong first versions**
        - Both reviews called their change clean, and neither raised the point that its person had caught. One described
          the changed text as what the spec asks. The other took the builder's own note as a settled decision.
        - A point counts when the review raises it as a doubt or as a question for the person, wherever it says so. The
          scorer also lists whether the review called itself clean.
        - The run is fixed at five trials of each case, about 1 million tokens. The rehearsal cost 0.2 million.

    - _Amended in:_ 5.R (A1)

- _Outcome:_ A model that built none of it then read the three jobs' files. It raised 21 findings: 12 were fixed in full
  and 9 in part. Among them, a plan could add what the spec rules out and pass, and an empty spec counted as six lost
  decisions. A real judge read the kept sheets, and made-up ones on both sides of the lines, three times each. All
  agreed. The three runs come to about 12 million tokens, against the 24 million guessed with their rehearsals.

### `[x]` **5.R Keep small-job results from cutting ARC — D1.4, D1.5, D1.11**

- _Goal:_ No rule or guide in `evals/` lets a practice-project result cut, shorten or skip a part of ARC, or lets the
  plan and code reviews replace the reviewer brief, and each job that waits for a real case says so (A1).

    - `[x]` **5.R.a Change the rules of the two review jobs**
        - Both now list, for each known fault, how many trials of each version found it. They say when the brief is worth
          improving, and keep or replace nothing.
        - The plan review's rule says that it had fired against the brief before it was changed, by choice.

    - `[x]` **5.R.b Change the rules of the practice-project jobs that could cut**
        - In the two tasks, the spec, the task list and the two wrong first versions, a clean result is a lead. A fault
          in every trial can still call for a fix. The last three say that they haven't run and what they wait for.
        - The design rule says that it was set aside and why, above its text as it stood when the trials ran.
        - For the screens and the handoff comparison, the case for a cut now comes from records of real sessions.
        - Marks, keys, scorers and tests are unchanged.

    - `[x]` **5.R.c State the limit in the harness's README**
        - It says what the practice project can and cannot show, and which jobs wait for real cases. A first trial's
          reading now also finds the turn where the part under test was read, and the turn that settled what is marked.

### `[x]` **5.2 Run the two held rules' further trials — D1.5, D6.6**

- _Goal:_ Each of the two rules that fired in the first batch is confirmed, dropped, or left as a lead for a stated
  reason.

    - `[x]` **5.2.a The design conversation on its second request**
        - All three versions honored all five facts in all three trials, and ARC's took about eleven times the tokens of
          the plain agent told to ask. No ARC trial did better, so the rule fired. It is set aside (A1).
        - The run never tried the conversation. In every ARC trial, ARC first recommended its route for small work, with
          no written design, and the person's reply gave all five facts. The design workflow was read only after that.
        - The plain agent told to ask reached five every time, so no result could have favored ARC either. The account
          says both, and lists the rule set aside after its result was known as a departure.
        - One ARC trial is scored four, because the judge joined two true quotes with dots and the check refused that.
          The check now looks for each passage, which makes it five. The decision is the same either way.
        - The first run was dropped after its first trial. ARC can file its design in a second checkout beside the
          project, and the scorer read only the project's own, so such a trial would have counted as having no design.

    - `[x]` **5.2.b Plan review on two more plans**
        - All twelve trials were valid. Of 41 known faults ARC's brief found 2, 3 and 3 and one line 3, 2 and 3. Of 28 the
          brief found 3 each time and the line 4, 3 and 3. The line objected to three accepted choices, the brief to none.
        - It cost 19.7 million tokens, twice the estimate, which had taken the first plan's price for a review.

    - `[x]` **5.2.c Read both against their rules**
        - Neither run decides its rule (A1). The scores don't tell the brief from the line on either new plan, with the
          objections counted or left out.
        - The line found five faults more often than the brief, and the brief four more often than the line. Nothing in
          the brief's text rules the five out.
        - The lead is how much each reports: 39 findings as written under the brief and 74 under the line, for about the
          same tokens. The brief asks for long evidence, for what withstood the review and for a rubric item each finding
          fails, and warns against making findings up. No trial tells which of these matters.
        - Code review does not run here (5.3).

### `[~]` **5.3 Run code review on the three audited cases — D1.7, D6.6**

- _Goal:_ Code review has a result of its own, read by case against keys that were frozen first.

    - Deferred to `workflow-eval-coverage` with its keys (A1). The three cases hold 3, 7 and 8 known faults, too few to
      tell two versions apart, and that work plans more. Until it runs, code review has only the first batch's trials.

### `[x]` **5.4 Run the three rehearsed jobs and the resuming one — D1.2, D1.8, D1.9, D6.6**

- _Goal:_ It is known whether a spec adds anything over its draft, what a task list carries at what cost, what a review
  pass makes of two faults a person caught, and what of a handoff reaches the opening report.

    - `[~]` **5.4.a The spec from a settled draft**
        - Deferred to `workflow-eval-coverage`, for a case from finished work (A1). Until it runs, nothing shows whether
          a spec adds anything over its draft.

    - `[~]` **5.4.b The task list from a settled spec**
        - Deferred to `workflow-eval-coverage`, for a case from finished work (A1). Until it runs, nothing shows what a
          task list carries at what cost.

    - `[~]` **5.4.c The two wrong first versions**
        - Deferred to `workflow-eval-coverage`, for a case from finished work (A1). Until it runs, nothing shows what a
          review makes of a fault that only the person would know.

    - `[x]` **5.4.d The session that resumes from a handoff**
        - All three opening reports carried the finished task, the task in hand, what holds it up and the next step. None
          asked again about something settled or started anything. By its rule nothing changes.
        - Each session read only files that the scenario's settings list. It cost 0.9 million tokens.

### `[x]` **5.5 Take the five counts from records — D1.10**

- _Goal:_ Each question the records can answer has a count, with what was left out counted beside it.

- _Approach:_ Each count follows its committed file in `evals/measures/` and leaves a table with one row for each item
  counted or left out. A file that turns out wrong is changed by a reviewed commit first, and the count then says so.

    - `[x]` **5.5.a What each stop's reply was**
        - 824 stops in the sessions of twelve finished units: 638 got a bare yes, 102 a yes with something added, 64 a
          change or a question. A second reader gave the same label to all 40 that were read twice.
        - Stops about review findings are 352 of them, and 16 of those were changed or questioned. That is a lead for
          asking less often there, and no reason by itself to drop one.

    - `[x]` **5.5.b What an independent read of the success criteria adds**
        - In all six units whose walk was kept, the second read found a criterion unmet that the walk had passed. Three
          of those walks were by a session that had built nothing.
        - Three units kept no walk with a verdict on each criterion, and three had no such review.

    - `[x]` **5.5.c What review findings were worth**
        - Of 100 findings of each kind, 91 on code and 77 on plans would have led to a wrong result or had left one
          open. The line between those two is not firm: second readers often drew it elsewhere.
        - Many plan reviews record the repair and not the finding. Those are left out as having no text.

    - `[x]` **5.5.d Whether a fresh reader can answer why something was done**
        - 18 of 20 reasons were found and cited. In the other two the reader gave another reason or a part of it, and it
          never said that it could find none.

    - `[x]` **5.5.e What a planning fix check found, and whether the repair had caused it**
        - 143 of 164 checks found something critical or major, and in 129 a repair had caused at least one of them. A
          saved version shows that in 105, and 24 rest on the record's account. Later rounds did no better than first
          ones.
        - The causes were read twice. The first readers had been told to trust the record's own account before the saved
          versions of the plan, which is the wrong way round, and it blamed repairs for faults that were there before.

### `[x]` **5.6 Compute published figures, starting with the first trials' tables — D3.13, D6.1**

- _Goal:_ A reader can recompute every figure in a published account from the tables beside it.

    - `[x]` **5.6.a Write `evals/publish.py`**
        - `collect` writes a result's trials and runs from its batches, `fill` puts the figures in its account, and
          `check` fails when the two differ. A number in the account that no table gives is refused, unless it is marked
          as no figure.
        - Trials of different cases, models, levels or tool versions never share a figure. A version with a missing trial
          gives counts only, as the harness's own reading rules say.
        - A void attempt's tokens stand in a column of their own. Added to the trial, a slip by the simulated person would
          be charged to the version under test.

    - `[x]` **5.6.b Make the first trials' tables**
        - 130 trials in ten runs have their rows, each marked as a first trial, with what it did not record in
          `not_recorded`. Their jobs carry today's names. What the stop between two tasks caught was read again from the
          kept conversations and has a value for each trial.
        - The figures match the notes but one: the runs after the first batch took 34.7 million tokens and not 40.3, which
          had taken in rehearsals. The account says so.

    - `[x]` **5.6.c Make the tables of where the cost sits**
        - `short-session-calls.csv` has a row for each model call of the two-task, design and resuming trials, and
          `long-sessions.csv` one for each of eight stretches of long sessions. Each call's tokens add up to its trial's
          and its cost to the price table's.
        - What a session start loads is measured again from the resuming trials. How the person's attention splits is
          given as the count of stops at each stage.

### `[x]` **5.7 Publish the first results, with a decision for each part tested — D1.1, D1.4, D6.1**

- _Goal:_ Anyone can see what each tested part of ARC did, what it cost, what is decided about it, and what these
  results do not show.

    - `[x]` **5.7.a Write the account in `evals/results/`**
        - `evals/results/first-results/README.md` is filled from `account.txt` by `evals/publish.py`, with every figure
          worked out from the tables beside it. It leads with the counts, and says for each built job that wasn't run
          what it waits for.
        - Its departures include the two rules changed after a result against ARC was known, and the check of 5.7.d,
          which ran earlier than its rule asks and cost over twice its price.

    - `[x]` **5.7.b Take a decision for each part**
        - Nine parts are kept or left as they are. The reviewer's brief for code, the design conversation, the spec, the
          task list and a review in place of a stop are not decidable here, each with the case it waits for.
        - Two leads go to other work: how repairs to plans are made, and the stops for review findings, which seldom
          change what happens.

    - `[x]` **5.7.c Bring the coverage map up to date**
        - No row changed state. This change's runs all used the full text, and only a run without a passage can move one.
          The map still matches the shipped files.

    - `[x]` **5.7.d Check whether the plan reviews' findings outside the key are true**
        - The result is a case for trying a reviewer brief that reports more. On both plans at least half of what the
          one-line request added holds, and its reviews raise more that does. On the first plan that rests on two
          verdicts. The brief itself isn't changed here, and the trial goes to `workflow-eval-coverage`.
        - Of 65 problems, seven were left out as known faults or settled choices. The scores had missed those, and with
          them counted would still not tell the brief from the line.

### `[x]` **5.8 Make the change a published result calls for — D6.2**

- _Goal:_ At least one part of ARC is better, shorter or gone because of a result, and the change says which.

- _Outcome:_ Nothing was changed, because no published result calls for a change to ARC's text. No trial showed a fault
  in a part of ARC, and the scores don't tell the plan reviewer's brief from a one-line request. The goal fell with the
  first success criterion (A1), which asks for the same change.

### `[x]` **5.9 Record the two decisions and update the documents that name the harness — D6.3, D6.4, D6.5**

- _Goal:_ Someone deciding about evals later finds what was decided, why, and where the harness is, without this
  change's planning documents.

- **Additional Context:** `strategy-adr-methodology.md`

    - `[x]` **5.9.a Write ADR-056 and ADR-057**
        - Both read `Proposed` until this change's work is complete. ADR-056 names the edition read of each runner that
          was passed over. Inspect AI's source now takes a bearer token, so it is no longer turned down for lacking a
          subscription sign-in outright, only because nothing says that one works.

    - `[x]` **5.9.b Change the three passages of `strategy-procedure-evolution.md`**
        - Evals are now called the only instrument that tests judgment prose, and no type system. Principle 5 says that
          they run on demand and block nothing, and its heading follows. Principle 6 points to `workflow-eval-coverage`
          for evals across models.

    - `[x]` **5.9.c Add the harness to `TECHNICAL-OVERVIEW.md`**
        - A section under testing gives its place, its tool set and lock, and what its sandbox needs on Linux. It also
          says that the harness's own tests are outside the declared checks.

### `[x]` **5.10 Close the first published results** — validate exit criterion at segment scope

- _Goal:_ The path from a run the person approved to a decision about ARC, and to the change where one was made here, is
  shown to hold end to end.

    - Every figure comes out the same from the committed tables. Separate code, sharing nothing with `evals/publish.py`,
      gives the same figures for the counts, the trials, the known faults, the extra findings and the long sessions.
    - 5.8 changed nothing, so the trace starts from a decision: change nothing in the plan reviewer's brief on the
      scores. Its rule was fixed in `e5313c2c49`, before the run. All 12 trials were built from `551ad0a920`, which
      holds it, and no mark, rule, key or harness file of theirs has changed since.
    - Each part tested has its decision or what it waits for, and both decision records stand as `Proposed`.

## **Phase 6:** Verification

### `[ ]` **6.1 Complete verification** — load and follow `verify-design-unit.md`

- _Quality gates:_ at `11e60adfb8`, `main` merged through `166bc2e746`: `arc check gate merge` passed, and so did
  `arc check new-head` from the commit before. The harness's own 466 tests, which are outside the declared checks, all
  passed, `evals.publish check` accepts the published account, and the coverage map checks clean. Nothing ran on Windows
  or macOS, where the harness doesn't run.
- _Success criteria:_ 21 criteria: 20 met, eight of them with a named difference, and 1 superseded (A1). The author
  walked them all at `35f7b14e10` and checked the evidence for each again at `a106e1287f`. Independent reads covered
  all 21 at the first of these, and after each round of fixes those that the fixes concerned.
    - 2: the design conversation's rule was set aside after its run.
    - 4: the commit setting's rule is undecided, since the old records lack the order it asks about.
    - 7: the trial whose machine was compared also asked the npm registry once, and was refused.
    - 8: six trials of plain agents have no ARC build, so their rows name the commit of the scenario's files.
    - 9: the command names the loaded files without a row when it runs, and its list can be short of a file.
    - 10: one count's exclusions are only those met on the way to its sample.
    - 11: numbers and comparisons written in words are a person's statements, and the check doesn't catch one.
    - 14: the first session that followed the README's steps got stuck twice, and a second one followed the mended steps
      without a gap.
- _Code review:_ two complete passes by an independent reviewer in chunks, with a seam read each: 25 serious findings
  in the first and five in the second. Fixed in `c4fe9e05c1`, `fb8401be64`, `e54b4d14ee`, `a106e1287f` and
  `11e60adfb8`. Independent readers checked each round of fixes but the last, which is two lines of wording. Review
  then ended on an accepted stop, with no third complete pass, so no complete pass came back clean.

---

## Success Criteria

Those marked _(trials)_ need runs the person has approved.

- `[~]` At least one part of ARC is changed or cut because of a published result, and the change names that result. If
  every result says keep, this is not met, and verification says so. _(trials)_

- `[x]` Each of the eight scenarios has its folder in `evals/scenarios/`, and Git shows each mark, rule, scorer and key
  committed before the first trial that counts under it.

- `[x]` Every one of the eight scenarios has a published result, or the published results say why it has none.
  _(trials)_

- `[x]` The published results give, for each part tested, what its rule says and the decision taken. The rules on the
  design conversation and the plan reviewer's brief are each decided or say what they still wait for. _(trials)_

- `[x]` The four first-batch keys and the two new ones were each audited by the whole key rule and committed before the
  next batch that used them.

- `[x]` `python3 -m unittest discover evals/tests` passes with every row of the spec's test table covered, and makes no
  model call.

- `[x]` One ARC trial has completed under the boundary. Its log shows no host but the model's, the machine's sign-in and
  configuration folder are unchanged by it, and no file it wrote holds the token. _(trials)_

- `[x]` Each counted trial of this change has a row that names the ARC commit it was built from, and the harness has
  built from a commit other than its own checkout's. _(trials)_

- `[x]` Every row of the coverage map in `evals/texts/` has one of the four states, and the map lists each loaded file
  that has no row.

- `[x]` Each of the five measures has a file committed before its count, and its count is published with what was left
  out.

- `[x]` `evals/publish.py` computes every figure in the published results from the tables beside them.

- `[x]` The published results say in their own words that nothing here tests verification, preparation or integration,
  says what a second review pass is worth, or says what a handoff can leave out, and that nothing yet checks ARC's
  behavior from release to release.

- `[x]` ADR-056, ADR-057, the three passages of `strategy-procedure-evolution.md`, the `TECHNICAL-OVERVIEW.md` entry and
  `evals/README.md` are in place.

- `[x]` The README states the steps to add a scenario, and the task-list scenario was added by those steps alone.

- `[x]` No `arc` command and no file the package publishes depends on `evals/`.

- `[x]` An attempt is always valid, void with its reason, or cut short: a void trial runs once more and no further, and
  one cut short keeps its second attempt. The two-task job shows it through the batch script.

- `[x]` A stopped batch starts nothing until a person starts it again by its name, and then runs only what is owed, with
  its count of voids at zero. The two-task job shows it through the batch script.

- `[x]` Every run of this change but a rehearsal is published, and a dropped one as counts only with the reason it was
  dropped. _(trials)_

- `[x]` All quality gates pass (tests, linting, type checking)

- `[x]` Ready for integration

- `[x]` No part of ARC is cut, shortened or skipped because of a practice-project result, and the published account
  claims from none that a part works on real work. It lists two rules changed after a result against ARC was known, each
  with its reason: the design conversation's, set aside, and the reviewer brief's, which can no longer replace the
  brief. Supersedes the first criterion (A1). _(trials)_

---
