# How the counts from records were made

Each table here follows the measure of the same name in [`evals/measures/`](../../measures/README.md), which says what
is counted, how an item is read and what the count can't show. This page holds what those files left to the one who
counts, and what went wrong on the way. The records were frozen at the end of 28 December 2026, US Central time.

## For every table

- Delegated readers on another vendor's model made the first extraction, with word-for-word quotes that a script checked
  against the record. The session that counted settled the labels that a rate rests on.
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
  A script checked that each quote stands in the version it names and, for a repair, that the version before it lacks
  those words.
- Where a plan was repaired twice between two saves, no version can settle the cause. The record's account does then.
- A record that gives only the number of its findings leaves their causes `unknown`, unless it says that all of them
  came from repairs. In one round, two of four findings were major and three of the four came from a repair. One of the
  two is counted as `repair` and the other as `unknown`.
- Four reviews had been saved twice. The older copy of each is dropped, here and in the next table.
- Two reviews have no row of their own, because the next review's record holds their checks.

## `review-findings.csv`

- Many plan reviews record what was repaired and not what was found. Such a finding is left out as `no text`, and the
  picking went on to the next one until a hundred had been read. The table has a row for each that was passed over, and
  none for those further down that nobody looked at.
- A test that leaves a temporary folder behind is `left open`, because nobody gets a wrong result from it.
- A finding about cost alone, with a right result, has no label in the measure and is `unknown`.
- `undone` is marked only where a reader saw that the protection is gone, so it is a lower bound.
- **The line between `wrong result` and `left open` is not firm, above all for plans.** Most of the second readings that
  differ do so there. The two together are a steadier figure than either.
