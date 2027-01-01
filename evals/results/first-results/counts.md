# How the counts from records were made

Each table here but the last follows the measure of the same name in [`evals/measures/`](../../measures/README.md),
which says what is counted, how an item is read and what the count can't show. This page holds what those files left to
the one who counts, and what went wrong on the way. The records were frozen at the end of 28 December 2026, US Central
time. The last two sections are the exception: their records are this change's own plan reviews.

## For every table

- Delegated readers on another vendor's model made the first extraction for every table but `why-answerable.csv`, with
  word-for-word quotes that a script checked against the record. The session that counted settled the labels for stops,
  criteria and code findings. The labels for plan findings, and all but a few of the causes in the fix checks, stand as
  the readers gave them.
- The one who counted works on ARC, with ARC. These are ARC's own records, about work on ARC itself by one person.

## `stop-replies.csv`

- A session belongs to a design unit when it is filed under that unit's own checkout. Two sessions in another coding
  tool don't say who typed a message, so each is one row marked `items unknown`.
- The readers who described what a stop asked never saw its reply. The replies were read afterwards.
- An answer to something that the stop itself asked is `bare`, as is picking the option that was recommended. An
  instruction that it didn't ask about, or a condition on the approval, is `added`. So is a yes that wants a handoff
  first. A reply that waits for someone else's view is `other`.
- A turn that ended in an error of the service is no stop.

## `criteria-read.csv`

- A walk counts when it gave a verdict on every criterion before the review's report came back. One that says how many
  were met, but not which, is `no walk`. `Pending` is a verdict, and a criterion with it can't be overturned.

## `planning-fix-check.csv`

- **The first readers' brief had the order wrong.** It put the record's own account of a fault's cause before the saved
  versions of the plan, where the measure puts the versions first. All of the causes were read again from the versions.
  Where a cause rests on a version, a script checked that the quote stands in it and, for a repair, that the version
  before lacks those words. Two failed. One is now `unknown`. The other stays `repair`, because a later repair had made
  a line of the first draft untrue.
- Where a plan was repaired twice between two saves, no version can settle the cause. The record's account does then.
  `repair_seen_in` says for each round that a repair had caused which of the two shows it: `saved version`, or `record`
  where only the record's account does. The measure names no column for this. That account is the one that had blamed
  repairs too often, so the share caused by repairs may be too high. The repair that failed the check counts as
  `record`.
- A record that gives only the number of its findings leaves their causes `unknown`, unless it says that all of them
  came from repairs. In one round, two of four findings were major and three of the four came from a repair. One of the
  two is counted as `repair` and the other as `unknown`.
- Three reviews had been saved more than once, which made four extra copies. Only the newest of each is counted, here
  and in the next table.
- Two reviews have no row of their own, because the next review's record holds their checks.

## `review-findings.csv`

- Many plan reviews record what was repaired and not what was found. Such a finding is left out as `no text`, and the
  picking went on to the next one until a hundred had been read. The table has a row for each that was passed over, and
  none for those further down that nobody looked at.
- A test that leaves a temporary folder behind is `left open`, because nobody gets a wrong result from it.
- A finding about cost alone, with a right result, has no label in the measure and is `unknown`.
- `undone` is marked only where a reader saw that the protection is gone, so it is a lower bound. A finding that was
  declined had no repair, and is never marked.
- The second readings were first drawn as every fifth finding. The shared rules say the lowest keys, so twenty of each
  kind were drawn again that way, and only those are in the table. The two draws agreed with the first reading about
  equally often.
- **The line between `wrong result` and `left open` is not firm, above all for plans.** Most of the second readings that
  differ do so there. The two together are a steadier figure than either.

## `why-answerable.csv`

- The person saw the questions, the kept reasons and both prompts before any reader started, and nothing was changed.
- No reading and no judge call failed, so each unit was read once and judged once.
- All eight places kept for choices that no heading of the specification names were filled, two for each unit.
- The judge's verdicts stand as given. The one who counted read both `wrong` ones against the kept reasons and agrees.
  In one the reader gave another reason, and in the other only a part of it.
- `found_in` is the first place that a reader cited. Most cited several.

## `review-extra-findings.csv`

- Plan `A` is the spec of `autonomy-levels` and plan `B` that of `store-cross-call-sharing`.
- A finding that held several problems was split, and entries that said the same were merged. The twelve reports gave
  112 entries and 65 problems. One of the merges was made by hand, and so was one problem that the readers had passed
  over. The problems, their order and the ones read twice were fixed before any verdict.
- The judges saw each problem as one plain sentence, in random order, and neither which version had raised it nor how
  often.
- **The rule names no column for the second reader's `changes_build`.** `second_changes_build` was added, because the
  second verdict alone doesn't say whether that reader thinks the problem holds.
- No verdict was `unknown`, and a script found every quote in its file. The verdicts stand as the readers gave them.
- **`review-extra-counts.csv`** gives the count by review that the measure asks for. It comes from the list that ties
  problems to reviews, which isn't published. A problem that two reviews raised counts for both, so a version's three
  rows add up to the sum of `brief_reviews` or `line_reviews`.
- **The result on plan `A` rests on two verdicts.** The one who counted checked the 16 problems of the line that hold
  there against the plan, and two of them can be argued with. One is that the spec lets a grant override a push setting
  that nobody chose and doesn't say that this is new. The other is that settling a conflict can bring back a grant that
  had ended, though a person picks the side that stands. Without both, the line would have 14 of 30.

## `plan-review-shares.csv`

- The share of a plan's key that one review found, and that two and three found together, as the plan review's mark
  defines it. The job's own scorer works it out from the faults and the objections in `trials.csv`.
- The trials of `test-suite-contention-hardening` recorded no objections, so its shares are of the faults found alone.
