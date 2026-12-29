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
  simpler and passed six more of the replayed merges, but it reversed the rule that any other stop ends the word, and an
  ask that moves no head would then leave no trace for the merge command to read.
- **Three cases are named:** a release stop neither ends the word nor gives one; a findings ask that carries a ceiling
  choice can give a new word; a hold is a failed condition.

Priced against the replay of 70 recorded merges: the five recorded fixes that span more than one commit are in pull
requests outside the 70, so the binding decisions move no verdict. Writing an ending before every ask sends six of the
70 to an ask: four asks to approve a further review pass or its route, which an Errand's review no longer makes, one ask
to commit and go on to review, and one question of the session's own. 36 of the 70 merge with no ask, and 40 as review
runs today.

Three known reads still load every file of every finished item, so the step is switched on only once they are narrowed
(project inbox `725e88ea` and `f9354e0e`) and the cost test finds no other. That is a condition for switching on and not
for building: the step ships switched off and writes no log until then.

The merge's own record is the ending the merge command writes to the log as it admits the merge, so a merge made this
way adds no second record to the archive. An older build lays no file for an Errand's log, so no word can be written
there by hand.

## Review history

This heading holds the draft review's state while it runs, and is cut back to its decisions when it ends.

### Draft review, loop 1, pass 1 of 2 (2026-12-29)

- **Reviewer:** independent, a fresh headless run on a disposable clone at `ad585f1856`, with no session files loaded.
  It could not read the live inbound list from that clone; the author's own read shows it empty.
- **Kept files,** under `.arc/user/andrew/scratch/work-unit/errand-merge-release/adversarial-review/`: the prompt,
  `8bf37f4f84fc5392948c02f8d44d47b7e69aa342fb2e63077459a54335766373.md`, and the report,
  `f4fd2fb056cf8e0932b46c0a0b41fea3bee8c72688a8fb047437360fe8e329ee.md`.
- **Result:** 13 findings, all verified at source, none refuted. Verified grades: 2 critical, 9 major, 2 minor (the
  reviewer graded 6, 6 and 1).
- **Status:** the disposition set is approved and the pass is recorded. The loop ended as `re-entered`, with no fix
  check. Shaping settled the two places returned to it, and the draft was rewritten whole. A fresh loop is offered next,
  and its first pass takes these findings as context, not as its search frontier.

Approved dispositions, every one a fix:

| Finding | Grade    | Cause            | What it found                                                                      | Settled by                                            |
| ------- | -------- | ---------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------- |
| F1      | major    | `word-witness`   | the gate's answer precedes the commit, so nothing binds it to content              | the word names the committed head; the gap is a limit |
| F2      | major    | `word-witness`   | a fix record's two heads can span a commit nobody approved                         | no interval is trusted; two heads are compared        |
| F3      | critical | `word-witness`   | a stop that moves no head leaves no trace, so an ended word can still merge        | an ending is written before the ask                   |
| F4      | major    | `word-ending`    | no rule for a findings ask that carries a ceiling choice, or for a release stop    | both cases named                                      |
| F5      | major    | `word-witness`   | the word names no base branch and no host merge policy                             | the word names both                                   |
| F6      | major    | `word-placement` | a competing write to the Errand's record can displace a withdrawal                 | the autonomy log                                      |
| F7      | critical | none             | no launch exists for the 70 replayed merges, so the built review check passes none | the Success Signal's third line, reworded             |
| F8      | major    | `word-ending`    | whether a word outlasts a hold was left to the spec                                | a hold is a failed condition                          |
| F9      | major    | `word-placement` | a field on the Errand's record archives into what a full rebuild reads             | the cost statement and the switch-on condition        |
| F10     | major    | `word-placement` | older builds parse the Errand's record strictly and would reject the whole record  | the Errand's record is unchanged                      |
| F11     | major    | none             | the amended-rules list misses `code-review`, ADR-051 and two strategy passages     | one rule decides the list; ADR-051 is annotated       |
| F12     | minor    | none             | the two overlap limits are described too narrowly                                  | both descriptions corrected                           |
| F13     | minor    | none             | 28 reproduces; the total is 221, not 224                                           | the total is cut                                      |
