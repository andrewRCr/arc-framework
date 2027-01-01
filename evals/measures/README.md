# Measures taken from records

Each file here fixes one count that needs no trial, or few: what it takes in, what one item is, how an item is read,
and the columns of its table. A file is committed before anyone counts, so that nobody can fit it to its number.

| File                                              | The question                                                    |
| ------------------------------------------------- | --------------------------------------------------------------- |
| [stop-replies](stop-replies.md)                   | What did the person answer at each stop?                        |
| [criteria-read](criteria-read.md)                 | What does a second read of the success criteria find?           |
| [review-findings](review-findings.md)             | What would each review finding have led to?                     |
| [why-answerable](why-answerable.md)               | Can a fresh reader say why something was done?                  |
| [planning-fix-check](planning-fix-check.md)       | How often does a check of repairs to a plan find something bad? |
| [review-extra-findings](review-extra-findings.md) | Are the findings outside a plan review's key true?              |

## Rules that hold for all of them

- **The records are frozen first.** Before anything is read, the count lists its sources as they stood at the end of
  the day before its file was committed, in US Central time: the tip of each stored record, and each session file.
  Later changes don't enter. A unit that has both a live and a finished record is read from the finished one.
- **A unit finished** on the day its change was merged, and a review ended on the day its own record gives. One without
  such a day is left out.
- **An item has a key:** the unit's UID, the record's file name and the item's own name in it, joined by `/`. Where a
  file says that items are picked, or read twice, they are the ones whose keys have the lowest SHA-256, a share rounded
  up.
- **What the records don't settle is `unknown`.** It is never guessed, and its number stands beside each rate.
- **An item that is left out has a row** that gives the reason, and enters no rate. Where the items themselves can't be
  told, such as the stops of a session that is gone, there is one row for what they belonged to, marked `items
  unknown`.
- **A second reading** is made by a fresh reader who hasn't seen the first one's labels. The table holds both, the
  first one stands, and the share of items with the same label is published.
- **A table names no unit, session, day or person, and holds nobody's words.** Its rows are sorted by their labels, so
  their order says nothing. The list that ties rows to keys is not published.
- **A file that turns out wrong is changed by a commit of its own,** and its count starts again.
