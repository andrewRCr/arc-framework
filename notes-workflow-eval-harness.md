# Notes: workflow-eval-harness

## Draft review

### Pass 1 of 2

- **Reviewed:** `draft-workflow-eval-harness.md`, kept version sha256
  `c01935ff544b2d15fb7c717634a1a2e299787ba39237e60d76f538d80b604711`, against draft readiness, proportionality, the
  design audit and source grounding. One independent reviewer on a disposable clone at `03ae737e69`, given the draft,
  the rubric methods and the trial records. It loaded no session files.
- **Look files,** in `adversarial-review/` under the unit's scratch folder, each named by its content hash: prompt
  `1b77dd95ff75bd5aa4a743f807343e7955e44ce92c426b5628428e69d29ac768.md`, report
  `80388f9ff752be91705793bc5bcdda6b9071d7385d3f345967db9016e68477ed.md`.
- **Result:** 18 findings, none refuted. Verified 2 critical, 12 major and 4 minor, against the reviewer's 5 critical
  and 13 major. Ten causes when findings that share one are counted once. Every finding's origin is the draft as
  reviewed.
- **Approved:** all 18 as fixes, 16 local corrections and 2 new design (F3, F4), with five decisions settled in the same
  approval and no return to shaping.

| Finding | Verified                    | Cause                       | Account                                                                                                                                                                         |
| ------- | --------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1      | major (reported critical)   | `review-pass-measure`       | The keys' rule stated as built, with a rule for what counts in the change as first reviewed. Read again, #1475's key goes from five entries to three and the other two stand.   |
| F2      | major (reported critical)   | `review-pass-measure`       | A pass in the trials is a fresh read of unchanged text. The reading that says to stop after one is held as a lead. The trial of a fix check moves to `workflow-eval-coverage`.  |
| F3      | critical, new design        |                             | The three wider-level marks restored from the entry that asked for the runs; two had been dropped in folding it. The spec scenario compares what a fresh reader gets right.     |
| F4      | critical, new design        |                             | Each scenario names the paths it depends on, and the release command lists what is due and why. A baseline outlives a change of the tool's version, shown with it.              |
| F5      | major (reported critical)   |                             | The resuming row decides whether a handoff's contents reach the opening report. The removal test moves to `workflow-eval-coverage`.                                             |
| F6      | major                       | `review-pass-measure`       | The shares are pooled over cases and averaged over order, and by case #1475 disagrees. The objections half of the mark was not exercised.                                       |
| F7      | major                       |                             | The order of the screen's and the comparison's rules stated, with three outcomes at three bars and a reading for fewer than ten counted trials.                                 |
| F8      | major                       | `results-overstate-records` | The map's 21% is an assignment. Each row takes a state, and the rows the first trials settled are named.                                                                        |
| F9      | minor (reported major)      | `results-overstate-records` | Job 1's claim narrowed to what its mark could catch.                                                                                                                            |
| F10     | major                       |                             | A fact withheld when its trigger was met is a third slip.                                                                                                                       |
| F11     | major                       | `paid-key-route`            | The token cap admits trials and is not a ceiling. The dollar accounting moves with the run on a key.                                                                            |
| F12     | major                       | `paid-key-route`            | The run on a key moves to `workflow-eval-coverage` with growth toward CI. The guard that clears a key from the environment stays.                                               |
| F13     | major                       |                             | The sandbox described with its limit. Tools that act on the account are removed by name, and a call outside the approved list voids the trial.                                  |
| F14     | minor (reported major)      | `results-overstate-records` | The control reported as one trial and three. The screen's fixed messages and its written finding stated.                                                                        |
| F15     | major                       | `results-overstate-records` | The code-review cost given by tokens and by list price. The range across repeats added to each row, and the batch total explained.                                              |
| F16     | major                       |                             | The procedure-evolution strategy named as a surface this unit changes, with what each of its three passages becomes.                                                            |
| F17     | minor (reported major)      |                             | The first ADR also records the trial boundary.                                                                                                                                  |
| F18     | minor (reported major)      | `results-overstate-records` | Two figures with no kept record marked for measuring again. The runner's version named, and the claims about other runners dated to its choice.                                 |

- **Moved to `workflow-eval-coverage`, with what is lost until it runs:** the trial of a fix check (nothing tries
  whether a planning fix check is worth its cost), the handoff removal test (no handoff item can be cut on this unit's
  evidence), and the run on an API key (nothing lost; no run here needs one). That unit's draft holds all three in
  scope.
- **Corrections made while folding,** each carrying out its approved action: the keys' re-read kept five of seven
  later-pass entries, so the code shares are restated out of 18 faults; with the shorter key a second review adds a
  third of #1475's key, more than the fifth first reported; the batch total counts the judge's and the slip check's
  calls, and the rows the trials alone; connectors are switched off by a setting, not by name.
- **Added after the pass, as its own approved change:** a count from stored review records of how often a planning fix
  check found something critical or major, and how often the repair had caused it (§ Scenarios, from records). It keeps
  here part of what the fix-check trial's move defers.
- **Approved next, at the time:** fix check round 1 on these changes, and a second complete pass once the rounds
  converged. The round ran (below). The loop then ended on a return to shaping, so that second pass did not run and its
  approval lapsed with the loop.

### Fix check, round 1 since pass 1

- **Reviewed:** both versions of each record the pass's fixes changed. `draft-workflow-eval-harness.md`: kept version
  sha256 `7427513d714eec70edd38ab6c0b1949a08f3c03a7630357b327e8fa518275cea`, against the pass's
  `c01935ff544b2d15fb7c717634a1a2e299787ba39237e60d76f538d80b604711`. `draft-workflow-eval-coverage.md`: kept
  `b363ac2348affd6c54965490fe31a993177d17663a53600689257af20a574fc2`, against
  `dfa8f1ab4e836eb9f451551047ef153db6a992aed66951b9de1fd7ae987bbf66`. `notes-workflow-eval-harness.md`: kept
  `814c31a373e38aca3fbf0b335ffecceb6aa765ee84df2386334ce4f17213d1e4`, a new record. One independent reviewer on a
  disposable clone at `03ae737e69`, reading only, given the account of the changes and the trial records. It loaded no
  session files.
- **Look files,** in the same folder as the pass's: prompt
  `616f9cd3147b597adfe17ed131f35cd59adebf27bd2d96a1b8ceeb364eff03bb.md`, report
  `8d923af4c56d8015d4854caf026e838b62a985bf5fc519ab9a692d95f03cde4b.md`.
- **Result:** 14 findings, none refuted. Verified 2 critical, 7 major and 5 minor, against the reviewer's 2 critical and
  12 major. Seven causes when findings that share one are counted once, against ten at the pass. Thirteen findings
  originate in the pass's fixes, and one (F13) in the count from records added between the reviews.
- **Approved:** all 14 as fixes, 12 local corrections and 2 new design (F2, F3), with F2 and F10 named as cuts. Approved
  with them: a return to shaping for the rules later batches are read against and for the spec scenario's measure, one
  set of rules for later batches with the first batch's kept as written, the review rule running one way only, and
  planted gaps as the spec scenario's measure.

| Finding | Verified                 | Cause                       | Account                                                                                                                                                                              |
| ------- | ------------------------ | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F1      | major                    | `review-pass-measure`       | The keys' rule gains its missing clause: an entry is the fault against what merged, and one whose fix a later fix reversed is dropped. First-batch code shares are leads.            |
| F2      | major, new design, a cut | `fixed-rule-left-standing`  | For later batches the review rule runs one way only: the trials can show that a second pass is worth paying for and never that one is enough.                                        |
| F3      | critical, new design     |                             | The spec scenario plants the points a draft leaves out, and its questions and answers come from the project and the person, so the measure can register what a spec adds.            |
| F4      | critical                 |                             | A scenario's own files (prepared repository, key, scorer, pass mark, harness scripts) are among the paths that make it due and end its baseline.                                     |
| F5      | major                    | `fixed-rule-left-standing`  | For later batches a dropped item is a fault in session start's report, since the handoff is prepared and holds every item.                                                           |
| F6      | major                    | `fixed-rule-left-standing`  | The comparison's rules are one table for later comparisons, each cell from the fixed sentences. The paraphrase that dropped a condition is gone.                                     |
| F7      | major                    | `results-overstate-records` | The map's state for the stop rows is "could not register", the handoff sections are shown to fail without as a pair, and no state proposes a cut.                                    |
| F8      | minor (reported major)   | `results-overstate-records` | The screen's job 1 is a weak reading: its mark could not tell a suspected cause from one stated as fact.                                                                             |
| F9      | minor (reported major)   | `cap-accounting`            | Scoring is counted in a batch's total and not admitted by the cap, which is set with room for it.                                                                                    |
| F10     | minor, a cut of text     | `cap-accounting`            | The later unit's scope names the two cases its dollar cap must settle, in place of a sentence that stated a mechanism nobody has designed.                                           |
| F11     | major                    |                             | The trial boundary is stated apart from what the first trials ran with, and a batch does not start on a name in the configuration folder that the sandbox does not know.             |
| F12     | minor (reported major)   | `results-overstate-records` | The first batch's table gives the range of tool calls and counts the agent's replies, as the cost reading does.                                                                      |
| F13     | major                    |                             | Every measure taken from records has its population and counting unit written down before it is counted.                                                                             |
| F14     | minor (reported major)   | `results-overstate-records` | Each result records the runner's version, and the claims about other runners are read again before an ADR cites them.                                                                |

- **Cut this round, with what is lost:** no result from this unit can say to stop after one review pass. That question
  goes to `workflow-eval-coverage` with the trial of a fix check, as a pass over repaired text, and that unit's draft
  holds it. F10 cut a sentence in that draft and no behavior.
- **Corrections made while folding,** each carrying out its approved action: #1562's key is said to show no reversal on
  a first check, with all three keys audited in full, where the approved text said it stands; and the trial boundary
  says a trial can also write the sign-in, which the coding tool refreshes.
- **Trend:** discovering. The pass found many, and all but one of the round's findings land on its repairs. Three causes
  are at their second look: the review-pass measure, results stated beyond their records, and the cap's accounting. If a
  fresh pass finds results overstated again, the recommendation is to cut § First results back to its conclusions.
- **Loop ended:** re-entered, on an accepted return to shaping. Round 2 did not run: the fresh loop's complete pass
  reads every repair. The draft's readiness is assessed again, and a fresh review loop with its own limit is offered
  after it. The ended loop's findings go to that loop's first pass as context.

### Loop 2, pass 1 of 2

- **Reviewed:** `draft-workflow-eval-harness.md` as reshaped after the first loop, kept version sha256
  `93321412377ab64d4938ad3de47241e79f9ffe344c70cd483de299b831bc1dba`, with this file
  (`069307a49cfbfcf45bf0d83f661f77271ec2a015d0baad925d88899e2d55e7a0`) and `draft-workflow-eval-coverage.md`
  (`7888676953c6577f105ffb009aab8b27ad2a4bcb02b93a425adad06c9b9dfeb7`) kept beside it. The same four rubrics. One
  independent reviewer on a disposable clone at `03ae737e69`, given the drafts, the rubric methods, the trial records
  and scripts, and the ended loop's findings as labelled context. It loaded no session files.
- **Look files,** in `adversarial-review/` under the unit's scratch folder, each named by its content hash: prompt
  `1ac784e831151e77cf2d4556fef8111414ccf9199c08b2d1a756e455ca9a4d94.md`, report
  `2ae81d6144e21a0a919a76db33720fbdce61a227750cc1a053ac6f05851ad196.md`.
- **Result:** not ready. 23 findings, none refuted. Verified 4 critical, 12 major and 7 minor, against the reviewer's 6
  critical, 16 major and 1 minor. Ten of the 23 land on sentences that the first loop's fixes, or the addition approved
  between its looks, put in.
- **Approved:** 22 fixes and one reject, with a return to shaping. Twelve fixes change text now, ten wait on a shaping
  question, and the draft's § First results is cut back to its conclusions with its tables and figures kept here (§
  First trials' record).

| Finding | Verified                  | Cause                 | Origin                                             | Account                                                                                                                                                                                                                                             |
| ------- | ------------------------- | --------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1      | critical                  | `release-selector`    | the draft as first reviewed                        | Waits on shaping: where a release run's ARC text and CLI come from.                                                                                                                                                                                 |
| F2      | critical                  |                       | the draft as first reviewed                        | Waits on shaping: what counts as a regression between two ARC versions, and what happens when one is found.                                                                                                                                         |
| F3      | major (reported critical) | `review-pass-measure` | a fix of round 1, new design                       | Waits on shaping: what the review rows decide, with where a batch's rules are settled. No fourth rule is written on paper.                                                                                                                          |
| F4      | critical                  | `spec-measure`        | a fix of round 1, new design                       | Waits on shaping: where a batch's rules are settled. No fourth mark is written on paper.                                                                                                                                                            |
| F5      | major                     | `rule-text-in-draft`  | the draft as first reviewed                        | Waits on shaping: where a batch's rules are settled.                                                                                                                                                                                                |
| F6      | major                     | `review-pass-measure` | a fix of round 1                                   | Waits on shaping, with F3.                                                                                                                                                                                                                          |
| F7      | major                     | `review-pass-measure` | a fix of round 1                                   | Every code-review share and the claim about #1562's key left the draft. It says each key held an entry that does not stand under the keys' rule, and that no share from the first batch decides anything until all three are audited.               |
| F8      | major                     | `rule-text-in-draft`  | the draft as first reviewed                        | Waits on shaping: where a batch's rules are settled.                                                                                                                                                                                                |
| F9      | major                     | `rule-text-in-draft`  | a fix of round 1                                   | The sentence that no state proposes a cut is removed. The screen's outcomes wait on shaping.                                                                                                                                                        |
| F10     | major                     | `rule-text-in-draft`  | the draft as first reviewed                        | Waits on shaping: where a batch's rules are settled.                                                                                                                                                                                                |
| F11     | major                     | `rule-text-in-draft`  | a change approved between pass 1 and its fix check | Waits on shaping: where a batch's rules are settled.                                                                                                                                                                                                |
| F12     | major (reported critical) | `controls-in-prose`   | the draft as first reviewed                        | The claim that the stop was tested is cut. The draft requires a usage stop to hold every later call, scoring included, and the build fixes the script with a test.                                                                                  |
| F13     | major (reported critical) | `controls-in-prose`   | the draft as first reviewed                        | The draft requires a check with no answer to void its trial and a void found at scoring to count toward the stop. The first batch is unaffected: all 25 trials with a simulated person hold a complete slip answer.                                 |
| F14     | minor (reported major)    | `controls-in-prose`   | the draft as first reviewed                        | Rejected, left to the build: a restart forgets at most the trials in flight, the size of the overrun the cap already allows.                                                                                                                        |
| F15     | critical                  | `controls-in-prose`   | a fix of round 1                                   | The description of the first trials' sandbox and the check of names are cut. The draft keeps the boundary and names two tests the build owes: a trial changes nothing in the configuration folder but the sign-in, and a trial installs no package. |
| F16     | major                     | `controls-in-prose`   | a fix of pass 1                                    | The third slip is a fact withheld when its trigger was met and the agent's message did not already honor it.                                                                                                                                        |
| F17     | minor (reported major)    | `results-in-draft`    | the draft as first reviewed                        | The map is said to cover ARC's own text in five files.                                                                                                                                                                                              |
| F18     | minor (reported major)    | `results-in-draft`    | the draft as first reviewed                        | The plan case is named by its spec in the record below.                                                                                                                                                                                             |
| F19     | minor (reported major)    | `results-in-draft`    | the draft as first reviewed                        | The record below names both bases: 6.1 times by the agent's own tokens, 5.3 times by whole trials.                                                                                                                                                  |
| F20     | major                     | `pilot-claims`        | the draft as first reviewed                        | Session scenarios start with session start, and a review trial is sent the reviewer's prompt alone.                                                                                                                                                 |
| F21     | minor (reported major)    | `results-in-draft`    | fixes of pass 1 and round 1                        | The figures moved to the record below with their source named, and the draft says published figures are computed by script from a per-trial table that ships with them.                                                                             |
| F22     | minor (reported major)    | `spec-measure`        | the draft as first reviewed                        | Waits on shaping, with F4.                                                                                                                                                                                                                          |
| F23     | minor                     |                       | a fix of pass 1                                    | The count is dropped, and the line that names this unit the owner of the principle's instrument is said to stay.                                                                                                                                    |

- **Cut this pass, text and no behavior:** the description of how the first trials' sandbox worked, the check of the
  configuration folder's names, the claim that the usage stop was tested for scoring, every code-review share, and §
  First results' tables and figures, which are kept below. No scenario is dropped, and nothing the unit's purpose names.
- **Trend:** the third look found more than either before it: 18, 14, then 23 findings. Five causes are at their third
  look: the spec scenario's measure, the review-pass measure and its keys, the release command, the trial boundary, and
  results stated beyond their records. Repairs at each site did not close them, so their questions go to shaping.
- **Loop ended:** re-entered, on an accepted return to shaping, with no fix check and no second pass. Shaping takes
  three questions in order: what counts as a regression between two ARC versions, and what happens when one is found;
  where a release run's ARC text and CLI come from; and whether each batch's rules are written, read by an independent
  reader and frozen in an approved file just before that batch, in place of rule text for later batches in the draft.
  Source grounding runs over the whole draft before any further review, and a fresh loop is offered after readiness is
  assessed again. The ended loops' findings go to that loop's first pass as context.

### Shaping after loop 2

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
  `workflow-eval-coverage` holds the question with its trial on repaired text, and its draft says so.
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
  runner's `egress.py`, and its image is built from the runner's repository. It is untried under Docker. The filter is
  the runner's own `egress_proxy.py` outside a sandbox with no network, reached over a socket by two forwarders. What
  the sandbox no longer gives a trial is the person's sign-in, so a trial runs only where a token has been made for it.

### Loop 3, pass 1 of 2

- **Reviewed:** `draft-workflow-eval-harness.md` as it stood after shaping, with the trial boundary settled by
  rehearsal, kept version sha256 `09a3001e44931b66303271bb37e375f848002a331c7dffa03ae0f183e49d3a1c`, with this file
  (`17bcdf5e1c6b179a8410c49e92f2aad439de54aceac6b776ed65913476c6dcda`) and `draft-workflow-eval-coverage.md`
  (`6ceddf53687ec09aee1e652ecc1fc35ea73e0165f75e3f3ec6a49bee5dad9d87`) kept beside it. The same four rubrics, with two
  of the project's grading rules stated in the prompt. One independent reviewer on a disposable clone at `03ae737e69`,
  given the drafts, the rubric methods, the trial records and scripts, the two rehearsals' scripts and logs, the
  runner's source, and the two ended loops' findings as labelled context. It loaded no session files.
- **Look files,** in `adversarial-review/` under the unit's scratch folder, each named by its content hash: prompt
  `bc065b0cea22685f031682bf423ef74af521efb7e8cc0c7df03d25f30d312fd1.md`, report
  `50e55e6cfc34279c79600382464088b25424fc59a698bd2864a4c2fa85e806b9.md`.
- **Result:** not ready. 21 findings, none refuted. Verified 1 critical, 12 major and 8 minor, against the reviewer's 4
  critical, 13 major and 4 minor. Counted by cause, the critical and major findings come from seven causes, against ten,
  seven and seven at the three earlier looks.
- **Approved:** 21 fixes, one of them new design (F3). Two causes are settled at the cause and not site by site: where a
  scenario's rules live, and how the draft describes the batch script's controls.

| Finding | Verified                  | Cause               | Origin                                             | Account                                                                                                                                                                                                                                                                                                                         |
| ------- | ------------------------- | ------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1      | major (reported critical) | `rules-as-files`    | a change approved between the loops                | One passage in § Pass marks and rules says that neither the draft nor the spec states a scenario's mark or rule, or the unit of a measure from records, that each is a task of the build closed by review before the scenario's first run, and what that gives up. One point joins the list below for the spec scenario's file. |
| F2      | major (reported critical) | `regression-rule`   | a change approved between the loops, new design    | A rerun trial counts when it ran the build of its commit, whatever text that build loaded.                                                                                                                                                                                                                                      |
| F3      | major (reported critical) | `regression-rule`   | a change approved between the loops, new design    | New design. A release run is read against the last result only when the scenario's own files have not changed since, a change to them resets that scenario, and a rerun scores both sides with the files as they now stand. The rule joins the list of a scenario's own files.                                                  |
| F4      | major                     |                     | a change approved between the loops                | The limit that every repeat agrees governs a scenario's result, and a comparison of ten trials a side is read by its own table.                                                                                                                                                                                                 |
| F5      | critical                  | `controls-in-prose` | a change approved between the loops                | Each trial is one invocation of the runner, with one version and one repeat, in its own sandbox and admitted by the cap. Repeats stay with the batch script, and the runner's variants and second grading stay the runner's.                                                                                                    |
| F6      | minor (reported major)    | `controls-in-prose` | the draft as first reviewed                        | The count holds every trial's use, an interrupted or void trial's included. The case joins the build's test cases below.                                                                                                                                                                                                        |
| F7      | minor (reported major)    | `controls-in-prose` | a fix of loop 2's pass                             | The validity checks are stated by what they guarantee, and the number of voids and their order leave the draft for the build to set and test.                                                                                                                                                                                   |
| F8      | major                     | `controls-in-prose` | a fix of pass 1                                    | The slip check reads each of the agent's messages as the person received it.                                                                                                                                                                                                                                                    |
| F9      | major                     | `rules-as-files`    | the draft as first reviewed                        | Answered by the passage under F1. One point joins the list below for the setting scenario's file.                                                                                                                                                                                                                               |
| F10     | major                     |                     | a fix of round 1                                   | A dropped item is a fault in the opening report only where session start's rule asks the report to carry it, and the scenario's files say which items count.                                                                                                                                                                    |
| F11     | major                     | `rules-as-files`    | a fix of round 1                                   | Answered by the passage under F1. The starting text below already reads cases one by one.                                                                                                                                                                                                                                       |
| F12     | major                     |                     | a fix of pass 1                                    | The plan's key is audited by the same rule before the next plan-review batch, each entry traced to the pass or round that accepted it and measured against the spec as approved.                                                                                                                                                |
| F13     | major                     | `rules-as-files`    | a change approved between pass 1 and its fix check | Answered by the passage under F1, which names the measures from records. Two points join the list below.                                                                                                                                                                                                                        |
| F14     | major                     | `rules-as-files`    | the draft as first reviewed                        | Answered by the passage under F1. The list below already holds the fault.                                                                                                                                                                                                                                                       |
| F15     | major                     |                     | a change approved between the loops                | A second entry in `unit-scoped-review`'s inbound list, `d6e93e73`, carries the second moved run's pass mark as first asked, and the draft cites it.                                                                                                                                                                             |
| F16     | minor (reported major)    |                     | the draft as first reviewed                        | The Decisions table gains a row for the spec scenario's measure, `none`, as an experimental choice.                                                                                                                                                                                                                             |
| F17     | minor (reported major)    | `results-in-draft`  | a fix of loop 2's pass                             | The map is said to cover five of the files a building session loads, and a loaded passage with no row counts as untested.                                                                                                                                                                                                       |
| F18     | minor                     | `results-in-draft`  | a fix of round 1                                   | The three code-review shares that loop 2's cut had missed leave the draft.                                                                                                                                                                                                                                                      |
| F19     | minor                     | `results-in-draft`  | the draft as first reviewed                        | The price multiples name `manual`, with the `on-workflow` pair beside them.                                                                                                                                                                                                                                                     |
| F20     | minor                     | `results-in-draft`  | a change approved before this loop                 | The first rehearsal is said to have run with the empty folder and the token, and the second with the network filter added.                                                                                                                                                                                                      |
| F21     | minor                     | `results-in-draft`  | the draft as first reviewed                        | § First results says its conclusions give counts and means, and that the spreads are computed from the kept records at publication.                                                                                                                                                                                             |

- **A narrowing this pass:** a scenario's regression listing is not made across a change to its own files, the harness
  scripts among them. What is lost: one release's listing each time. It returns at the next release, read against the
  new result, and the side-by-side rerun can still be chosen.
- **Text cut, and no behavior:** the number of voids that stops a batch and the order they are counted in, which the
  build sets and tests; and the three code-review shares that the last loop's cut had missed.
- **Repeats stay with the batch script.** This takes back part of what shaping said the runner replaces: the runner
  cannot give each repeat its own sandbox and its own check against the cap.
- **Corrections made while grounding the fixes:** § Runner says the runner has no option that runs one variant of an
  experiment alone, so each version is an experiment of one variant; without that sentence the fix of F5 left a batch
  free to put several versions in one invocation. The Decisions table's tactical row names the batch script's controls
  and its loop over repeats.
- **The new rule of F3, weighed for proportion:** it adds one condition to a reset the listing already had, and no
  record or step of its own. Keeping a listing across such a change would mean grading the last result's records again
  under the new files, a step added to a listing that decides nothing.
- **Where the review stands:** the count by cause has not fallen in four looks. One cause was at its third and fourth
  look after approved repairs, the batch script's controls, and five findings asked again where a scenario's rules are
  settled. Both are settled at the cause in this set. A fix check of these fixes follows. No second complete pass
  follows it unless it finds a critical or major fault in the two cause passages or in the new rule of F3.

### Loop 3, fix check, round 1 since pass 1

- **Reviewed:** the change from the versions pass 1 read to the draft as its fixes left it, kept version sha256
  `125dd68e1aa3ef6ffced47f646f114b573ec8d0cea2ca4ccbfec8c6eb62db17e`, and this file,
  `33d826584571d957afb62c9f7c5c645e12633e842a27b4bcd7e732d30ba2cc44`. `draft-workflow-eval-coverage.md` was unchanged
  (`6ceddf53687ec09aee1e652ecc1fc35ea73e0165f75e3f3ec6a49bee5dad9d87`). The four fix-check axes, with the same two
  grading rules. One independent reviewer on a disposable clone, given both versions of each file, the account of the
  fixes and the same evidence. It loaded no session files.
- **Look files,** in the same folder: prompt `aaeda052d270b2559e656e2fa176d49bd2dfb5a0341dfd5b8d343a7fd46fca59.md`,
  report `9693a031fb22898b460ca86a6d896327798002e9620b0f26b59541ecf41edb50.md`.
- **Result:** the fixes did not hold. 10 findings, none refuted. Verified 7 major and 3 minor, against the reviewer's 8
  and 2. The major ones come from three causes: the regression rule, the batch script's controls, and when a mark or key
  is fixed.
- **Approved:** 10 fixes, one of them new design (F4).

| Finding | Verified               | Cause               | Origin                                                           | Account                                                                                                                                                                                                                                                                                                                 |
| ------- | ---------------------- | ------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1      | major                  | `regression-rule`   | this pass's fix of F3                                            | A scenario's own files are those the repository holds for it, defined in § Cost and used in § Baselines and § Regression, and rebuilding its prepared repository changes none of them. A rerun scores both sides with those files as they stand at the commit under test and records two commits for the previous side. |
| F2      | major                  | `regression-rule`   | this pass's fix of F2, on a change approved between the loops    | The rerun has its own reading in § Regression, by the comparison's bar, with no gate and nothing said about a passage. It is no longer read by the comparison's rules with an exception.                                                                                                                                |
| F3      | major                  | `controls-in-prose` | this pass's fix of F5 and the correction made while grounding it | An invocation runs exactly one trial: the batch script builds each to resolve to one and voids whole any whose record shows more. The sentences naming one version, one repeat and one variant are gone.                                                                                                                |
| F4      | major                  | `controls-in-prose` | this pass's fix of F7                                            | New design. The slip check is made as each trial ends, before another is admitted, so a run of void trials, in the order trials end, stops the batch. The judge runs afterwards, and a run of no-answers from it stops the scoring. § Cost and the method's line on the cap say the same.                               |
| F5      | minor (reported major) | `controls-in-prose` | this pass's fix of F6                                            | The count holds every use the sessions' records show. A call cut off before its use was written is a stated limit, bounded by the calls in flight, and the cap is set with room for it.                                                                                                                                 |
| F6      | major                  | `controls-in-prose` | this pass's fix of F8                                            | The slip check reads only what the record shows the person was given and answered, and not a last message the dialog ended on before the person was asked.                                                                                                                                                              |
| F7      | major                  | `freeze-deadline`   | this pass's fix of F1                                            | One deadline in § Pass marks and rules for every mark, rule, scorer and key: fixed by a reviewed commit before the first trial that counts toward a result under it. A rehearsal's trials are leads that never join a result. The other statements of the deadline follow it.                                           |
| F8      | major                  | `freeze-deadline`   | a fix of the first loop's pass, beside this pass's fix of F12    | The code keys are frozen before the next review batch runs, as the plan's key is, and the starting text below says the same.                                                                                                                                                                                            |
| F9      | minor                  |                     | this pass's fix of F10                                           | `draft-workflow-eval-coverage.md` says the first unit shows only that the items session start's rule asks its report to carry reach the report.                                                                                                                                                                         |
| F10     | minor                  |                     | this pass's fix of F19                                           | The first trials' record below names `manual` for the short-session multiples and gives the `on-workflow` pair.                                                                                                                                                                                                         |

- **Where the slip check runs (F4), a choice:** as each trial ends. It keeps the stop on a run of slips that the second
  loop's pass asked for, and moves one call that already exists. Weighed for proportion: no call, record or state is
  added, and the lighter alternative, a void found at scoring stopping only reruns, would have cut that stop.
- **The controls, stated by what they guarantee:** all four sentences written under that approach at pass 1 failed this
  check, three by promising what the script cannot observe or do and one by naming settings in place of the property.
  The approach stands. Each sentence now names what is observed and what happens when it cannot be.
- **Where the review stands:** the stop set after pass 1 depended on this check finding nothing critical or major in the
  two cause passages or in the rule of F3, and it found such faults in all three, so that stop did not apply. A second
  fix check of these repairs follows, and a second complete pass once the rounds converge. § Regression has been
  rewritten twice since a complete pass read it.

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
| Resuming (items of 6)                                                  | ARC                         | 5      | all 6           | 0.37M       | 0.35 to 0.41M | 23      | 1       | 31 (30 to 32)    |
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
reviews under the brief were credited with it and none under the line. No key has been audited in full.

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

Cases for the build's tests of the batch script's controls, from the reviews:

- a usage stop holds every later call, scoring included;
- a check that returns no answer voids its trial;
- an interrupted or void trial's recorded tokens stay in the batch's total when the trial runs again, and a call cut off
  before its use was written is the one thing the count misses, which adds up over a batch's interruptions;
- the stop for a run of void trials, with the slip check made at each trial's end, and after a restart; when trials run
  together a trial ends once for the runner and again when its slip check returns, and the spec says which event orders
  the count;
- a run of no-answers from the judge stops the scoring;
- the slip check reads each message as the runner delivered it, beside the person's answer, and skips a last message the
  dialog ended on before the person was asked;
- one trial for each invocation of the runner, in its own sandbox and admitted by the cap, with an invocation whose
  record shows more than one void whole; the runner multiplies an invocation's trials by task files, variants, a
  dataset's rows, and repeats or its simulation's own trial count;
- a person's turn that came back as an error and no reply voids the trial, though the runner counts a failure only when
  the person's call raises one.
