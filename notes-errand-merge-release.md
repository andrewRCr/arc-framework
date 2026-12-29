# Notes: Errand Merge Release

## Review history

This heading holds the draft review's state while it runs, and is cut back to its decisions when it ends.

### Draft review, loop 1, pass 1 of 2 (2026-12-29)

- **Reviewer:** independent, a fresh headless run on a disposable clone at `ad585f1856`, with no session files loaded.
  It could not read the live inbound list from that clone; the author's own read shows it empty.
- **Kept files,** under `.arc/user/andrew/scratch/work-unit/errand-merge-release/adversarial-review/`: the prompt,
  `8bf37f4f84fc5392948c02f8d44d47b7e69aa342fb2e63077459a54335766373.md`, and the report,
  `f4fd2fb056cf8e0932b46c0a0b41fea3bee8c72688a8fb047437360fe8e329ee.md`. The reviewed draft is kept as
  `48b7fc4e52db0e61a2724f51ec072144a48c0179e8dc9534a7c8b2c5134b8650.md` under the identity's `reviewed-versions`.
- **Result:** 13 findings, all verified at source, none refuted. Verified grades: 2 critical, 9 major, 2 minor (the
  reviewer graded 6, 6 and 1).
- **Status:** the disposition set is approved and the pass is recorded. The loop ended as `re-entered`: its fixes are
  carried into a return to shaping for how the word is recorded and for the rule that ends it. No fix check ran. A fresh
  loop is offered after shaping and a new readiness check, and its first pass takes these findings as context, not as
  its search frontier. The Success Signal's third line is reworded as F7's disposition approved.

Approved dispositions, every one a fix:

| Finding | Grade    | Cause            | What it found                                                                      | Proposed                               |
| ------- | -------- | ---------------- | ---------------------------------------------------------------------------------- | -------------------------------------- |
| F1      | major    | `word-witness`   | the gate's answer precedes the commit, so nothing binds it to content              | shaping: what a word binds to          |
| F2      | major    | `word-witness`   | a fix record's two heads can span a commit nobody approved                         | shaping, with F1                       |
| F3      | critical | `word-witness`   | a stop that moves no head leaves no trace, so an ended word can still merge        | shaping: how an ending is made durable |
| F4      | major    | `word-ending`    | no rule for a findings ask that carries a ceiling choice, or for a release stop    | shaping: one rule keyed to decisions   |
| F5      | major    | `word-witness`   | the word names no base branch and no host merge policy                             | shaping, with F1                       |
| F6      | major    | `word-placement` | a competing write to the Errand's record can displace a withdrawal                 | shaping: where the word lives          |
| F7      | critical | none             | no launch exists for the 70 replayed merges, so the built review check passes none | the Success Signal's third line        |
| F8      | major    | `word-ending`    | whether a word outlasts a hold was left to the spec                                | shaping, with F4                       |
| F9      | major    | `word-placement` | a field on the Errand's record archives into what a full rebuild reads             | shaping, with F6, and a cost statement |
| F10     | major    | `word-placement` | older builds parse the Errand's record strictly and would reject the whole record  | shaping, with F6                       |
| F11     | major    | none             | the amended-rules list misses `code-review`, ADR-051 and two strategy passages     | name the rule; ADR-055 amends ADR-051  |
| F12     | minor    | none             | the two overlap limits are described too narrowly                                  | correct both descriptions              |
| F13     | minor    | none             | 28 reproduces; the total is 221, not 224                                           | cut the total                          |

Carried into the rewrite beside the findings:

- The replay under the rule as approved passes 42 of the 70, not 43: one merge carried a correction committed at the
  push gate with no ask. The count assumes the word was given again at each of five later asks, and all 70 had hosted
  reviews.
- The first limit is wider than its two examples: a question of another kind that changes nothing also leaves no trace.
- "Ends it for good" and "a later change gate gives a fresh one" conflict where a change gate follows another stop.

Alternatives for where the word lives, to weigh in shaping:

- a field on the Errand's record, as drafted, which F6, F9 and F10 rule out;
- entries on the work item's autonomy log (`work-item/autonomy-log`, registered on the base branch in #1667), one for
  each word and one for each ending. The kind takes any heading entry under `## Log` today (`ENTRY_CONFIGS`), and
  nothing tells entry types apart yet, so the first unit to land defines how an entry states its type. None of
  `spec-autonomy-levels.md`'s six entry types fits a word given with no grant: `change` reads as the sign of a grant
  (D2.5, D3.11), so the word takes a type of its own, which changes that spec. That unit's planning session reports
  three properties to design for, each to be checked at source: entries written in two clones are ordered by ID after a
  merge and not by time, so an ending names the entry it ends; two clones can both write the log of an Errand that has
  no grant; and a write merges with whatever arrived since, so the merge command acts on the version it read;
- a record kind of its own, written once, registered on the base branch before any build writes one;
- a decision recorded as review records an accepted stop, which already binds a person's decision to what would land
  and has its own withdrawal (ADR-051, decision 8).

Every home that archives with the Errand meets one cost question. Two reads still load the whole saved state
(`captureRefViewState`): a full rebuild, and a refresh in `cohort` view or after an incomplete owner listing.
`spec-autonomy-levels.md` § Prerequisites writes no grant or log outside a test store until those two are narrowed,
which waits for `shared-inbox-model`. This unit lands first, so it waits for them too or states the growth and has it
accepted.

### Shaping after loop 1 (2026-12-29)

Five decisions are put for the two places returned to shaping, with these leans:

1. **Where the word lives:** the work item's autonomy log, one entry for each word and one for each ending. It commits a
   seventh entry type in `spec-autonomy-levels.md` (D2.5, D3.11), which that unit brings for approval itself. The two
   whole-state reads become a condition for switching the step on (project inbox `f9354e0e`), not for building it, and
   nothing is written to a log while the step is off.
2. **What a word binds to:** each word stands alone and names what would land, compared with the head that would merge
   by the comparison an accepted stop uses (`compareReviewToHead`). The alternative is the drafted chain of commits.
3. **What witnesses the answer:** the session relays it, and the word names the head committed for that answer, written
   after the commit. The alternative records the content a change gate showed and accepts only a commit that matches.
4. **How an ending is made durable:** the merge command writes it when a condition fails, and the session writes one
   before it shows any other ask about the Errand. The alternative lets an ask that changes nothing leave the word
   standing.
5. **Three named cases:** a release stop neither ends the word nor gives one; a findings ask that carries a ceiling
   choice can give a new word; a hold is a failed condition.

Priced against the replay: the five recorded fixes that span more than one commit are in pull requests outside the 70,
so decisions 2 and 3 move no verdict. Decision 4's lean sends one more of the 70 to an ask (#1560, where the session
asked a question of another kind), for 41.

