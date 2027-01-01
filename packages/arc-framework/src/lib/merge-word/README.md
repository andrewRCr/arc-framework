# Merge word

A merge word is a person's approval of one exact head of an Errand, given before the merge is ready. It is stored in the
Errand's autonomy log with the endings that stop it, the merges it admits and the landing. `store/kinds/autonomy-log/`
holds those entries and their one parser. This folder reads and writes the log for the commands that go by it.

- `errand-log-read.ts` reads the log's text. It tells apart a log it can't read at all, an entry that is malformed and
  an entry this build does not know, and it still gives every entry it can read. The entry list finds the first two, and
  the parser finds the third. Two entries that share an ID are both unknown. Beside a malformed entry, a repeated ID
  makes the whole log unreadable, and so does a comment outside the entries anywhere, since it can hide one.
- `standing-word.ts` decides from a log alone whether a word stands for one merge. It answers with that word, with every
  part of the rule that failed, or, for a log it can't read whole, with each cause and the word that is still possible.
- `errand-log-append.ts` adds one entry to the stored log. Given the log's version and conflicts as its caller read
  them, or that there was no log, it writes only if that still holds, and answers `version-conflict` otherwise. Given
  neither, it lets the store merge in an entry that landed since its own read. A word whose list of endings no longer
  fits is refused as `endings-do-not-fit`, and any later word would have to list at least as many. Its read and the write
  it prepares can also be called apart. The close of an Errand does so, to store the landing in the batch that retires the
  claim (`lib/errand/close-landing-entry.ts`).
- `offer.ts` says whether an approval can be offered for an Errand here and, where it can't, the one reason why. Its
  seven reads run in a fixed order and stop at the first that fails, so the host is asked last. An offer carries all that
  storing an approval takes.
- `ask.ts` records that a person is being asked about an Errand, and offers the approval with the ask where that ask can
  give it. The ending is stored before the offer is returned, against the log as the offer read it, so the list of
  endings in the offer is exact. An ask that offers nothing still leaves an ending in a log that holds an approval, an
  earlier ending or anything this build can't read.
- `ending.ts` adds an ending for whoever asks or takes an approval back. Where it isn't stored, the answer says so, and
  says whether an approval given before it still stands.
- `give-step.ts` holds the input an offer prints, the step that carries it, and the entry it becomes. An approval that
  would be too long to store is found here before its ask is recorded, and is not offered.
- `give.ts` stores the approval once its answer is carried out, at the head the branch is at by then. One ask gives one
  approval: a second run gives the first back at the same head, and writes nothing at a later one. It writes only
  against the log it checked, so of two runs that overlap one is refused. It stores nothing that would count for
  nothing, such as an approval whose list misses an ending.
- `withdraw.ts` takes back every approval this clone has read, by adding an ending. It says where a merge was already
  sent on an approval and may still land, and where another copy of the repository may hold the approval that was meant.
  It reads the settings only for a log that holds nothing to end yet.
- `offer-text.ts` is the text a person is shown with an offer. It speaks of the merge, and never of how the approval is
  kept.
- `command-lines.ts` holds the commands' lines as a step or a repair prints them.
