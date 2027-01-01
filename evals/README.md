# ARC workflow evaluations

Use the harness to see what one part of ARC does, how often it does it, and what it costs. It runs only when a person
starts it. It never runs in CI or uses an API key. These words are used throughout:

- A **scenario** is a job for an agent, with the versions of ARC or of a plain agent that do it. Its **mark** says what
  is read from a trial and what a good one looks like. Its **rule** says what the results decide.
- A **trial** is one version's try at the job. A **run** is all the trials of one scenario, or of one of its cases. A
  **batch** is the runs started together.
- A trial is **void** when something other than the agent spoiled it, such as a slip by the simulated person. It is
  tried once more. A trial void twice is **missing**.
- A result read as **counts only** says what happened and decides nothing.

## Before a run

Work from the repository root. The work folder is `$ARC_EVALS_HOME` if set, otherwise `$XDG_STATE_HOME/arc-evals`
or `~/.local/state/arc-evals`. Set `ARC_EVALS_HOME` to use a different folder. Use the same folder when you resume.
The harness refuses a work folder inside the repository. It keeps tools, builds, prepared projects and batches there.

- Use Linux on an unprivileged account. Install bubblewrap (`bwrap`) and `socat`. Linux must allow nested
  unprivileged user namespaces so bubblewrap can put one sandbox inside another. The harness says
  `Missing bubblewrap (bwrap)`, `Missing socat` or `Nested bubblewrap could not start` with the error in parentheses.
  As root it says `The sandbox requires an unprivileged account`. There is no separate OS check.
- Use Python 3.13 or later, with `venv` and pip available for installation. Use Node 24 or later, npm and Git 2.53
  or later to build this checkout's ARC. The harness has no version check for these programs. If Python cannot start
  or import the harness, its launcher or interpreter reports the error. Missing npm or Node shows up in a build step
  or project command error. A failed build step names the step and its log under `builds/`.
- Install the locked tool set with `python3 -m evals.harness install`. It puts Coder Eval, the Claude Agent SDK with
  its bundled Claude Code, and their pinned dependencies in `tools/venv`. A missing install says
  `Tool installation is incomplete or was made with a different lock`. A damaged install names the failed check and
  gives the install command again.
- A run builds ARC from the commit it is given. `python3 -m evals.harness build <commit>` makes that build ahead of time
  and prints where it is. The `coverage` command below builds the last commit that changed the package. **All three run
  the commit's own build scripts on this machine,** outside the sandbox and with your rights. Build only a commit that
  you trust.
- Get a trial subscription token with `claude setup-token`. Save it as a regular file outside the repository, owned by
  you and readable only by you. Export its path as `ARC_EVALS_TOKEN_FILE`. The harness says what is wrong with it:
    - not set: `Set ARC_EVALS_TOKEN_FILE to the trial token file`
    - missing or unreadable: `Cannot open the trial token file`
    - open to others: `Other users can read or write the trial token file`. Use `chmod 600 "$ARC_EVALS_TOKEN_FILE"`.
- Put the whole batch under a Linux cgroup memory limit. If there is none, the harness says `No cgroup memory limit`
  and prints a repair command. Its prefix is `systemd-run --user --scope -p MemoryMax=4G -p MemorySwapMax=0 --`.
  Put it before the full run or resume command.

A sandbox gives the agent, simulated person, reply checker and text judge their own homes and limits writes to trial
space. It hides personal homes and settings. Files outside homes can still be readable. The trial, reply check and
judge reach only the model hosts through a proxy. Project preparation and scoring commands run offline without the
token. Keep the token out of any project, command line, shell profile or settings file. It takes the place of the saved
sign-in wherever Claude Code finds it, so in a profile it would switch every session on the machine.

## Check, run and stop

Check program versions and the sandbox and tool installation without starting a trial. A failed check raises an
error with the cause and a repair. Installing tools and building ARC can download dependencies.

```sh
python3 --version
node --version
npm --version
git --version
python3 -m evals.harness --help
python3 -c 'from evals.harness import sandbox, toolset; sandbox.check(); toolset.check()'
```

Every real trial, including a rehearsal, spends a person's subscription usage. Get their yes to each start or
resume and its token cap first. The cap is checked before attempts start. Work in flight, checks of the person's
replies and scoring can take the total over the cap. Usage that never reached a session record can be missing from it.

Set `COMMIT` to the full hash of the ARC commit to test. Use the first command to get the hash for the current commit.
The harness looks up the original name again when it resumes. A branch that moved ends work on that run because its
terms changed. Changed scenario files, models or locked tool versions also hold a run.

```sh
COMMIT=$(git rev-parse HEAD)
python3 -m evals.harness run two-tasks --commit "$COMMIT" --cap 1000000 --time-limit 1500 --name practice \
  --rehearsal --first-trial
python3 -m evals.harness run two-tasks --commit "$COMMIT" --cap 1000000 --time-limit 1500 --name measured
python3 -m evals.harness show practice
python3 -m evals.harness resume practice
python3 -m evals.harness drop practice two-tasks --reason 'The scenario needs a different starting state'
```

- Rehearse with `--rehearsal`. It allows uncommitted scenario files and an unwritten mark or rule.
  For a run that counts, commit the scenario's own files and the tool lock. Use a new batch name for a new start.
  Ignored files and symbolic links are refused under the scenario's own paths, except compiled Python in `__pycache__`.
  A comparison needs a passed gate on its own terms before a counting run starts.
  `--time-limit` limits each trial in seconds. `--parallel` sets how many attempts can run at once and defaults to one.
- To stop for inspection, start with `--first-trial`. It runs the first trial of each run, using an ARC version first if
  there is one, then pauses before further trials. The batch also stops admitting attempts at the cap, on a usage limit
  or after three void attempts in a row. Three unanswered judge calls in a row stop scoring. Already running trials
  normally finish. To stop at once, press Ctrl-C in the batch's terminal. No trial starts after that, and the running
  ones are cut short. When only the harness gets the signal, as from `kill -INT`, they finish first. A restart by name
  goes on from there.
- Use `show` to see the recorded usage, cap, stop reason and run status. Resume by batch name after a stop.
  A valid trial keeps its attempt. Unfinished checks or scoring can continue from the record. Two void attempts
  leave a trial missing. A missing judge answer leaves a valid trial unscored for a future resume.
  Use `--cap` on `resume` to raise the cap when approved.
- Drop an incomplete run by batch name and run selector, with a reason. A dropped run is counts only.
  Finish or drop every unfinished batch before replacing the token used for it.
  A selector is the scenario folder name, or `scenario/case` for a named case. A scenario name alone runs all its cases.

## Add a scenario

1. Make a folder under `evals/scenarios/` with a unique name. Start with [the two-task settings][example].
   Names for scenarios, cases and versions start with a letter or digit and may also contain dots, dashes and
   underscores. Put trial documents in `.txt` files. Name all inputs the scenario needs. There is no registry to edit.
   If a version runs an ARC workflow, read that workflow first, in `packages/arc-framework/arc/system/workflows/arc/`.
   It says where the agent stops to ask, which decides what the person or the scripted messages have to answer.
2. Write `scenario.toml` using these settings. All listed numbers in this file are positive integers.

   | Setting         | Meaning                                                                                   |
   | --------------- | ----------------------------------------------------------------------------------------- |
   | `trials`        | Repeats per version in each run.                                                          |
   | `seconds`       | Seconds per trial. The batch time limit can make it shorter.                              |
   | `turn_seconds`  | Seconds per turn, at least 10.                                                            |
   | `steps`         | The runner's maximum coding tool steps per turn.                                          |
   | `allowed_stops` | List of endings that can count. See below.                                                |
   | `source`        | List of ARC source paths the scenario exercises, including both CLI code and loaded text. |
   | `own_files`     | List of extra files or folders to track, such as shared project inputs.                   |
   | `cases`         | Optional list of unique case names. Each case gets its own run.                           |
   | `review`        | Case file pattern, such as `evals/reviews/cases/{case}.toml`, in place of `prepare`.      |
   | `requests`      | Optional table of one text per case. `{request}` in an opening stands for the case's own. |
   | `kind`          | Optional `screen`, `gate` or `comparison`.                                                |
   | `gate`          | For a comparison, the earlier gate run as `batch:scenario` or `batch:scenario/case`.      |
   | `misses`        | For a comparison, a sentence saying what could have slipped past it.                      |
   | `versions`      | One or more named tables such as `[versions.arc]`, with the fields below.                 |

   Each version has `opening`, the first message, or a list of scripted turns if there is no simulated person.
   `state` selects the starting repository to prepare. `arc` is `true` to mount the built ARC for the agent and
   `false` to leave it out. Use `{case}` in an opening or state for the case name. All versions name the same build,
   even a plain version with ARC left out. Give every version the same job and permission to act.
   A version with `solo = true` has no simulated person, though the scenario has one. `opening_file` names a file
   that holds the opening. `reader = ["<version>", "<file>"]` starts a second session once the first has ended:
   a session of the named `solo` version, given that file from the first one's project as `DOCUMENT.md`. The two
   make one trial and each has its own attempts, those of the second under `reader/` in the trial's folder. The first
   can count and leave no such file, or an empty one, and nothing follows. The second session's project is a new
   repository that holds `DOCUMENT.md` and `QUESTIONS.md` and nothing else. Leave `QUESTIONS.md` at the root of the
   named version's prepared project, since a batch is refused without it. That version has no ARC and no `cut`, `keep`
   or `reader` of its own. Use `cut` or `keep` to name a repository-relative TOML list under `evals/texts/`, such as
   [handoff.toml](texts/handoff.toml). Each `[[passages]]` entry has a unique `name`, a project-relative `file` and
   unique `first` and `last` anchors, both included in the cut. The shared preparer applies the list before the ARC
   installation commit. `show` reports long cut lines still present in other Markdown.
   A trial can count only when it ended in one of `allowed_stops`. An unfinished task can fail the mark and still count.

   | Ending             | When a trial ends so                                            |
   | ------------------ | --------------------------------------------------------------- |
   | `single_message`   | No person, and `opening` is one message. The agent answered it. |
   | `script_exhausted` | No person, and `opening` is a list. Its last turn was answered. |
   | `stop_token`       | The simulated person ended the conversation.                    |
   | `max_turns`        | The simulated person reached `turn_limit`.                      |

   The harness tracks the scenario folder, the files named below and `evals/harness/` automatically. Add other inputs
   to `own_files`. Use repository-relative paths for this list and for any file overrides.

3. Write `prepare.py` or set `prepare` to a shared script. The harness gives the script two arguments, the state
   and an empty destination folder, which is also its working directory. It runs offline with built ARC on
   `PATH` and the shared project at `ARC_EVAL_PROJECT`. Leave a Git repository in the destination.
   [The shared script][prepare] prepares the practice project, a small command-line program called `shelf` that keeps
   a list of books and who has borrowed them. It can leave it in any of these states:

   | State        | What the repository holds                                                                     |
   | ------------ | --------------------------------------------------------------------------------------------- |
   | `bare`       | The program alone.                                                                            |
   | `plain`      | The program and `PLAN.md`, a plan of two tasks.                                               |
   | `installed`  | The program with ARC installed and set up, and no work begun.                                 |
   | `planned`    | ARC, with a started design unit: its settled spec, its task list, and the first task current. |
   | `handed-off` | `planned`, with the first task built, committed and closed, and a handoff written.            |
   | `spec`       | ARC, with a started design unit that has a draft and no spec. Pass the file as `draft=`.      |

   The texts these use are in `evals/project/plan/`, the settled spec among them, and any version can be given one. To
   build on a state, load the script with `runpy` and call its `prepare(state, folder)`, as
   [this one](scenarios/prepare-screen.py) does. The script's own steps show how each state is reached with `arc`
   commands. ARC adds a first line, `<!-- arc-base: ... -->`, to each record it keeps in `.arc/`, so leave that line out
   when you compare one with its source.

   A review uses one version with `brief = "evals/reviews/brief.py"` and may add another with a one-line `opening`. Use
   `{target}` for the case's paths or commit range. Omit `state` and `arc`. The versions use the same repository with
   project settings and ARC disabled. The harness tracks case files, the script and its shipped inputs.

   A code case contains full `base` and `head` commit IDs. A plan case contains the reviewed `commit` and `[spec]` and
   `[draft]` tables, each with the design unit's `uid`, `name` and unstamped text's `sha256`, or a `commit` and `path`
   for a document in Git history. The documents appear as `plan/spec.md` and `plan/draft.md`. Add up to eight
   project-relative files and neutral descriptions in `[pointers]`.

   A code case can instead name a sibling Python script with `prepare = "prepare.py"`. It receives the case name and
   an empty project folder, offline with no ARC installed. Leave the base at `main` and the reviewed commit checked out.
   When both `plan/spec.md` and `plan/tasks.md` are present, the standard brief names them as context.

4. If a model plays the person, write `person.toml` or set `person` to a shared file such as [the example][person]. Give
   it `persona` (who the person is), `goal` (what they want), `rules` (a list of reply instructions), `turn_limit` (a
   positive integer), and a `facts` table. With `{case}` in the file's name, each case has a person of its own. In each
   `[facts.name]`, set `text` to the private fact and `trigger` to when to say it. Use the same person and facts in
   every version. Have the person answer when a question or proposal touches a fact, correct contradictions and avoid
   hints. Keep facts out of the starting repository, including Git history. A copied stretch of 30 characters after
   folding whitespace can cause refusal. When cutting a stop's text, omit the person's word for the commit in every
   version so it cannot supply the rule. The person ends with `<<<END>>>`. The harness checks for facts volunteered,
   withheld or left contradicted.
5. Write `scorer.py` or set `scorer` to a shared script. If the scorer needs an answer key, put it in `key.toml` or name
   it with `key`. Use `{case}` in the name for a separate key per case. The scorer runs outside the sandbox. Import only
   `scoring` from the harness. Define `score(trial: scoring.Kept) -> scoring.Score`.

   - `trial.row` is the attempt record, such as `trial.row["version"]` for the version's name. `trial.dialog` has
     `turns` and `ending`. A turn has the agent's `text` and the incoming `user` message. The reply to a turn is in
     the next turn. The ending is kept separately. `trial.report(turn)` is a turn's final answer without its progress
     messages, the last turn's by default. Use it when the report is judged, and `text` for what the person was sent.
     `trial.tool_calls` lists calls in order, and `trial.command_outputs` what the agent's shell commands printed.
     `trial.key` is the parsed key or `None`.
   - `trial.states` lists project copies in order, from the start of each agent turn through the final project. Each is
     the folder of a project. Read a file with `trial.text("PLAN.md")`, or with `state=...` for an earlier copy. It
     returns `None` for a missing file and for a link, which could lead to a file outside the trial. Never open a kept
     file yourself. Use `trial.run(argv, state=..., timeout=...)` to run a command against a disposable copy, final by
     default. It returns `returncode`, `stdout` and `stderr`, with output as bytes. Use `trial.session(state=...)` as a
     context manager when several commands must share a copy. Run project commands and Git through these methods.
   - Score by script first. For text that needs a judge, call `trial.judge(text, items)` once. Give it only the text to
     grade and a dictionary of item names to instructions. It returns judgments with `credited` and `quote`. The judge
     has no tools. The harness credits an item only when the text holds its quote in whole words and with its
     punctuation. A quote under 12 characters has to be a whole line or sentence. Check a quote against one message with
     `scoring.judge.supported(quote, message)`, and never credit one that the harness refused. An answer that names an
     unknown item is asked for again. When there is no text to grade, don't ask: give each item
     `scoring.judge.Judgment(False, None)`. Pass `other="..."` with instructions for findings outside the named items.
     This returns `WithOther(named, other)`, with one judgment per returned quote in `other`. Rejected quotes remain
     available with `credited=False` for counting.
   - Return `scoring.Score(checks=..., judged=...)` with separate dictionaries for scripted checks and judgments.
     Keep checks JSON-serializable. If the mark excludes a trial, return its reason in `left_out`. It becomes missing.
   - Optionally define `moved(scores: dict[str, list[dict]]) -> dict`. A complete run with every score present passes
     its saved `score.json` objects grouped by version. `read` prints the named differences before the rule link.

6. Test the scorer on made-up endings in a new test file. Use [the scorer tests][tests] as a fixture pattern.
   Put an `attempt.json` with `dialog` and `tool_calls` beside a `project/<name>/` copy and any `states/`
   copies. Load it with `scoring.keep`. In the test, use `dataclasses.replace(trial, _grade=fake_judge)` to supply
   fixed judgments. Check a good ending, one error at a time, and a different correct solution. Check that scoring
   leaves the kept copy intact. For a plan, check that omitting one item loses only that item and form can vary.
7. Test the whole path in a new test using the [stand-in example][tests]. It drives the tool with local scripted
   replies. Set `ARC_EVALS_TOKEN_FILE` to a made-up token in a private file made for the test. Use `support.serve` with
   scripted answers for the agent and any person, reply check and judge. An answer is the text to reply with, or
   `support.ToolCall("Bash", {"command": ...})` to have the agent run something. `markers` names a phrase that a role's
   prompt holds, and a request with none of them is the agent's, answered from the script named `default`. The judge
   answers with JSON, `{"found": {"<item>": "<quote>"}}`, and leaves out what it does not credit. `support.head_build()`
   gives the build to test with. Use `codingtool.Endpoint` with the server URL and a tuple holding only its host and
   port. Pass that as `endpoint` to `batch.run` and any `batch.resume` so the filtered sandbox reaches only the
   stand-in. Use the new test's filename in this command.

   ```sh
   python3 -m unittest discover evals/tests -p test_two_tasks.py
   ```

8. Write `mark.md` for what passes and `rule.md` for what the result decides, including what happens when trials
   disagree. The default files may follow a rehearsal. If you set `mark` or `rule` to override a path, that file
   must exist. Fix both before a run that counts. See [the example mark][mark] and [the example rule][rule].
9. Rehearse with `--first-trial` as above, using your scenario name and an approved cap. Read the full first trial
   before resuming. Follow the dialog, tool calls, project snapshots and session records. Check that it starts and
   ends at the right points, the planted problem is present, and the person reveals only the facts each turn calls
   for. Compare the ARC files the session read with `source`, including other routes by which instructions reached it.
   Check that the scoring evidence matches what happened. Repair and rehearse again if the setup missed its target.

## Make the scenario tell you something

- Check that the part under test did the work. ARC, left to choose, has to take that path, and has to read that part's
  text before the thing you mark is settled. Find the turn where each happened in the first trial. Rehearse the plain
  version too, and replace a case that it can't fail.
- Reuse a real failure or plant the one the part should prevent. This gives the trial a chance to show the part working.
- Mark behavior you can see and keep the rule under test out of the brief. Giving away the rule can supply the behavior.
- Count actions as well as passes, including tool calls, stops and replies. They show the work a pass took.
- Harden or drop a task that plain agents almost always pass or that every version fails. It leaves little to compare.
- Try the cheapest test first. Apply the cut and run tests that read the rules, try a plain agent, try a version with
  the instruction removed everywhere, then do the full run. Each step can expose a problem before more trials.
- Check hooks, skill descriptions, CLI output and settings, other loaded files and the coding tool's instructions
  for copies of a removed instruction. If behavior holds with a copy still present, the copy can explain it.
- Fit the mark to the version. A judge may credit an agent for repeating a tool's output. Record what the agent
  actually did alongside the mark. Measure only behavior the instruction could produce as written.

## Read a result

Read the scenario's mark and rule with its kept scores. Use the attempt records for usage, time and actions.

- `python3 -m evals.harness read <batch>` reads each complete screen, gate or comparison for its recorded model.
  Return `checks["pass"] = True` on a right trial. A screen runs one version three times and prices a gate and
  comparison if a trial goes wrong. A gate keeps the text for three trials. A comparison needs a matching passed
  gate and runs ten fresh trials each with the text kept and cut on the same list. Follow `rule.md` for other runs.
- Act on a result only when every repeat agrees. A screen, a gate and a comparison each have a rule of their own, and
  `read` applies it. A gate passes with two right trials of three, for one.
  A result applies to its model, reasoning level and coding tool. Three repeats can show only a large difference.
  A smaller effect is a lead. A version with a missing trial gives counts only, since a planned outcome is unknown.
- The practice project can show that a part of ARC is broken. It has under 60 lines of code and one user, so it
  can't show that a part isn't needed or isn't worth its cost, or that it works on real work. Fix what fails in every
  trial. Never cut, shorten or skip a part because of a tie, a loss or a clean result there.
- A review of a real plan or change can improve ARC's reviewer brief and never retires it. A few cases at three trials a
  side, on one model, are too few for that.
- `spec`, `task-list` and `first-versions` have been rehearsed and haven't run, and the result of `design` was set aside.
  Each needs a case from finished work before its result can say what the part is worth. Their files are the start for
  one, and each `rule.md` says more.
- Fresh reviews of unchanged text tell you about that first reading. A second pass or a review of fixes has
  different evidence. A resuming trial gives too little basis to cut a handoff item. One clean trial likewise
  gives too little basis to cut a passage.
- For a complete plan or code review case, `read` shows per-trial scores and mean shares by number of reads. The
  comparison matrices show brief minus line, with brief trials down the rows and line trials across the columns. A
  sensitivity matrix is null when the original pairs disagree about which version trails. To check other findings, use
  `python3 -m evals.harness review-findings <batch> <scenario/case> <new-folder>`. The list hides which version raised a
  finding, but a finding's own words can show it. So write each one again in `findings.csv` as a plain sentence, all in
  one style, and leave its `id` as it is. Give the reader only that file and keep `sources.json` private. Run the same
  command with `--true <file>`, using the existing folder and a text file of whitespace-separated IDs for the findings
  the reader confirmed, to print the comparison again.
- A reply cannot measure what a person understood from a stop. List every departure from the rule fixed beforehand
  alongside the result so a reader can see what changed.

## Publish a result

A result is a folder in `evals/results/`. Its `account.txt` is the account as written, in Markdown with each figure in
braces. `README.md` is the same account with the figures filled in, and is never edited by hand. Every figure comes from
a table in the folder, so a reader can work it out again.

```sh
python3 -m evals.publish collect <result> <batch> ...
python3 -m evals.publish fill <result>
python3 -m evals.publish check <result>
```

- `collect` writes a row for each ended trial to `trials.csv` and one for each run to `runs.csv`, in place of the rows
  that these batches had. Other rows stay. It refuses a rehearsal, and a run that is neither complete nor dropped. `set`
  is the batch's name. A trial's usage is that of the attempt that counted, and `uncounted_tokens` is what its other
  attempts used. A missing trial has neither usage nor checks. Sentences in a check are replaced by their number.
  `judged` says for each item whether the judge credited it, without the words it rests on. When a second session read
  the first one's document, `writer` holds what the first one used, and the trial's own columns hold both together. A
  run's `tokens` are those of every attempt, with the ones in trials that never ended. Its `counts_only` says why its
  published result gives counts and no rate. Every screen, gate and comparison is published so, and `read` still says
  what its rule decides. For any other run it is empty, unless something rules a rate out. A complete run with a trial
  that can't be read is refused, and the message names the file. `python3 -m evals.harness resume <batch>` makes a kept
  trial's score again when it is damaged or gone. An attempt's own record comes back only from a copy.
- `fill` writes `README.md` and lines up its tables. `check` fails when `README.md` is not what the account and the
  tables give, or when the number of trials that a run says have ended isn't the number of its rows.
- Any other `*.csv` in the folder is read as it is. A column whose name starts with `allocated_` holds a share that was
  worked out and not measured, and each figure from it says `an allocation`. A column `left_out` gives the reason why a
  row enters no rate. Each figure from such a table has to say which rows it takes: `left_out=` for those that count,
  `left_out!=` for the others, or `left_out=@left_out` for all. In a share that stands after `of`.
- `prices.toml` holds a `date`, and for each model a table such as `[models.claude-opus-5-6]` with the list price in
  dollars of a million tokens of each kind: `new_input`, `cache_write_5m`, `cache_write_1h`, `cache_write_other`,
  `cache_read` and `output`.

| Figure                                          | What it prints                                                 |
| ----------------------------------------------- | -------------------------------------------------------------- |
| `{count trials set=a version=arc}`              | The number of rows. Only `count?` may print a zero.            |
| `{share stops reply=bare of left_out=}`         | `638 of 824 (77%)`. The filters after `of` pick the whole.     |
| `{sum runs ended}`, `{millions trials tokens}`  | The sum of a column.                                           |
| `{percent calls allocated_work of cost}`        | One column's sum as a part of another's.                       |
| `{mean trials stops version=arc}`               | The mean, always with the lowest and the highest.              |
| `{list trials checks.score version=arc}`        | The value of each row in turn.                                 |
| `{cost trials tokens version=arc}`              | The cost at list price. `agent_tokens` leaves out other roles. |
| `{table trials checks.score scenario=a case=b}` | A table with a row for each version, on a line of its own.     |
| `{as-is 28 December 2026}`                      | A number that is no figure, as it stands.                      |

A filter is `column=value`, `column!=value` or `column>number`. An empty value matches an empty cell. Put quotes around
a value with a space. `critical+major>0` adds two columns, and `second=@reply` matches where the two columns hold the
same. `checks.score` is a check inside the `checks` cell, and `judged` and `writer` are read in the same way. A list
there counts as its length, and `=` finds a value in it. Any other digit in the account is refused, except in code,
where a link leads, in a heading's own number such as `2.` and in a list's. A number in words is not caught.

One figure never puts together trials that differ in scenario, case, set, agent model, reasoning level or tool version.
A total over runs comes from `runs`. Only the table form shows two tool versions, with a row for each. A version gives
counts only when one of its trials is missing, another model answered in one, or their levels differ. So does a run that
says why under `counts_only`, such as a dropped one, or any screen, gate or comparison. Write nine right trials of ten
as two counts. The counts of a dropped run give the reason.

## See what evidence each loaded passage has

The [coverage map](texts/coverage.csv) has a row for each passage of ARC's text in five of the files a building session
loads. `python3 -m evals.harness coverage` checks it against the shipped files, in `packages/arc-framework/arc/`. It
prints the number and size of the passages in each state. It also names files with no row that a session loads at its
start, and that list can be short of a file. A file that ARC doesn't ship is marked as the project's own record, or with
the template it is made from. The command exits 1 when a passage has moved out of its row or a size is off, so mend the
map with the text.

| State                   | Meaning                                                                        |
| ----------------------- | ------------------------------------------------------------------------------ |
| `assigned`              | A scenario meets the situation the passage is for. It is no result.            |
| `shown to fail without` | A comparison registered a loss without it, or without the pair it belongs to.  |
| `could not register`    | A scenario ran and could not have shown a loss. Read it as untested.           |
| `untested`              | Nothing is known, and the same holds for a file with no row.                   |

Only `shown to fail without` supports keeping a passage as proven. No state says that a passage is safe to cut.
`enforced` names the command or hook that also holds the passage's rule. `tripwire` is for a passage that was cut: the
failure it prevented and where that would show.

## Find a kept trial

Look under `batches/<batch>/trials/<selector>/<trial>/try-<number>/` in the work folder. A case selector has two
path parts. The batch's `batch.json` records terms, plans and stops. A sibling `try-<number>.json` keeps usage and
the names of files removed by the token sweep. Inside an attempt:

- `attempt.json` holds the translated dialog, version, commits, usage, time, calls, stops, replies and validity.
- `project/<name>/` is the final project. `states/` keeps the project at the start of each agent turn.
- `agent/` and `person/` hold each role's home and temporary files. Read `home/.claude/projects/**/*.jsonl`
  for the session records, including sessions the agent started.
- `attempt.task.yaml` and `experiment.yaml` are runner inputs. `run/` holds its raw output. `progress.jsonl` records
  progress, `runner.log` holds process output and `egress.log` records network requests. `runner-exit` records exit
  status. `runner-refused` and `snapshot-fault` can appear on failed attempts.
- `bundle/` holds the sandbox launcher. `no-arc/` is the empty mount used when the version leaves ARC out.
- `slip-pass-*/` holds the reply check, including any retry. `judge/` and any `judge-call-*/` hold grading calls.
  `score.json` holds the scripted checks, judgments, judge usage and any reason the mark left the trial out.

**The harness trusts the files it wrote.** It refuses one that it can't read where it needs it. It doesn't notice one
that someone removed, moved or edited. Tokens can then go uncounted, a trial can be read wrongly, and a copy of the
trial token can stay in the folder. So leave a batch's files as they are, and work on a copy.

---

[example]: scenarios/two-tasks/scenario.toml
[mark]: scenarios/two-tasks/mark.md
[person]: project/person.toml
[prepare]: project/prepare.py
[rule]: scenarios/two-tasks/rule.md
[tests]: tests/test_two_tasks.py
