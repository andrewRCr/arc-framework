# Notes: Errand Merge Release

## How the word is recorded, and why

The draft's first design held the word as a field on the Errand's own record and followed a chain of commits from the
first word's head to the head that would merge. A review of that draft showed the record side was under-designed, and
five decisions replaced it.

- **The word lives in the work item's autonomy log,** one entry for each word and one for each ending. A field on the
  Errand's record was ruled out on three counts: a competing write to a single-writer record can displace a withdrawal,
  older builds parse that record strictly and would reject it whole, and it archives into what a full rebuild lists. A
  record kind of its own had the same properties as the log but made a second home beside it. A decision among review's
  records, beside the accepted stop, would have put a merge approval among review's evidence, which the cohort keeps
  apart.
- **Each word stands alone and names what would land.** The chain of commits was dropped: it had to trust each recorded
  fix interval, tell a clean base merge from a resolved one, and remember earlier stops. Comparing what two heads would
  land, as an accepted stop does, needs none of that. The cost is that a word given with fixes covers the whole change
  as it then stands, which the ask says.
- **The word names the head committed for its answer,** written after the commit. Recording the content a gate showed
  was the stricter option. It closes the gap between an answer and its commit at a gate only, since at an ask for fixes
  nothing exists yet to record, and it adds a second mechanism and a fresh ask whenever a commit gate changes anything.
  The gap is stated as a limit.
- **An ending is written before the person is asked.** Letting an ask that changes nothing leave the word standing was
  simpler and passed five more of the replayed merges, but it reversed the rule that any other stop ends the word, and
  an ask that moves no head would then leave no trace for the merge command to read.
- **Three cases are named:** a release stop neither ends the word nor gives one; a findings ask that carries a ceiling
  choice can give a new word; a hold is a failed condition.

Priced against the replay of 70 recorded merges: the five recorded fixes that span more than one commit are in pull
requests outside the 70, so the binding decisions move no verdict. Writing an ending before every ask sends five of the
70 to an ask: four asks to approve a further review pass or its route, which an Errand's review no longer makes, and one
question of the session's own. 37 of the 70 merge with no ask, and 41 as review runs today.

Four costs that grow with finished Errands are known: three reads that load every file of every finished item (project
inbox `725e88ea` and `f9354e0e`), and sync's scan of an archive quarter once for each folder (`3f4ee1e2`). The list grew
by one three times, so the draft now states the project's cost rule and lets the build's test decide what breaks it, and
the step is switched on only when that test finds nothing but the names themselves. That is a condition for switching on
and not for building: the step ships switched off and writes no log until then.

The merge's own record is the entry the merge command writes to the log for each attempt, so a merge made this way adds
no second record to the archive. An attempt's entry ends nothing: making it an ending needed an exception for a retry of
the same merge, and then a rule for which later ending barred the retry. Every run now reads the log for an ending and
checks every condition afresh. An older build lays no file for an Errand's log, so no word can be written there by hand.

## Review history

This heading holds the draft review's state while it runs, and is cut back to its decisions when it ends.

### Draft review, loop 1, pass 1 of 2 (2026-12-29)

- **Reviewer:** independent, a fresh headless run on a disposable clone at `ad585f1856`, with no session files loaded.
- **Kept files,** under `.arc/user/andrew/scratch/work-unit/errand-merge-release/adversarial-review/`: the prompt,
  `8bf37f4f84fc5392948c02f8d44d47b7e69aa342fb2e63077459a54335766373.md`, and the report,
  `f4fd2fb056cf8e0932b46c0a0b41fea3bee8c72688a8fb047437360fe8e329ee.md`.
- **Result:** 13 findings, all verified at source, none refuted: 2 critical, 9 major and 2 minor as verified. Every
  disposition was a fix.
- **Status:** recorded, and ended as `re-entered` with no fix check. The fresh loop's first pass took its report as
  context. What settled each finding is under "How the word is recorded, and why" and in the draft.

### Draft review, loop 2, pass 1 of 2 (2026-12-29)

- **Reviewer:** independent, a fresh headless run on a disposable clone at `dc14860f0f`, the base branch's tip, with no
  session files loaded. It was given the draft, its upstream chain, the project inbox and loop 1's report as that
  loop's context. It could not read the live inbound list from that clone; the author's own read shows it empty.
- **Kept files,** in the same folder: the prompt, `a647f0e765a56bf4cc95af74fe23c04366f2e62120dfde4ed39f320f94263cad.md`,
  and the report, `fef76ce222e0c006b78e69841941a6b40c53aef00c637fef647fef6044e98268.md`.
- **Reviewed versions,** kept until the loop ends: the draft,
  `a838c7b5a498756e5312de99e0d649ac4cf6977aa6af8122aa49b4adab50d914`, and these notes,
  `3bf93c5a5d654a9d530eb907f26998acdfed5f3f0bb91f2ffcf4620e628ac3fa`.
- **Result:** 12 findings, all verified at source, none refuted. Verified grades: 9 major and 3 minor (the reviewer
  graded 2 critical, 9 major and 1 minor).
- **Status:** the dispositions are approved, every one a fix tagged as a local correction, with the Success Signal's
  third line reworded and a repository that requires no checks kept out of the merge given ahead. The fixes are folded,
  and round 1 of their fix check is approved and not yet back.

Approved dispositions:

| Finding | Grade | Cause          | What it found                                                                       | Fix                                                         |
| ------- | ----- | -------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| F1      | major | `word-ending`  | a withdrawal published after the merge command's fetch is not seen                  | narrow the claim to the fetch; name the window as a limit   |
| F2      | minor | `word-witness` | the word names no pull request                                                      | say it names the branch and the base branch, and no request |
| F3      | major | `word-ending`  | the scope says a fix with no ask ends the word, and the comparison reads net effect | restate both sentences on net effect                        |
| F4      | major | `word-ending`  | a retry may go on from a record that a later ending should bar                      | an attempt's record ends nothing; every run checks afresh   |
| F5      | major | `word-witness` | a findings answer with no fix releases no commit to name                            | the word names the head the ask was about                   |
| F6      | major | none           | the upstream spec still takes a merge ahead only from the change gate               | name D2.7, D3.11 and § Prerequisites in the amendment       |
| F7      | major | none           | the Success Signal asks the replay for an overlap verdict it cannot give            | reword the third line, as charter text                      |
| F8      | major | none           | sync scans every archived entry once for each folder                                | state the cost rule; the build's test decides the list      |
| F9      | minor | none           | size has two measures in the code                                                   | one line under For the spec                                 |
| F10     | major | none           | no rule for a head whose checks never report                                        | every condition passes only on positive evidence            |
| F11     | major | none           | the overlap read cannot name parked work                                            | cut the promise                                             |
| F12     | minor | none           | no reason given for a `none` disposition                                            | add the reason                                              |
