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
