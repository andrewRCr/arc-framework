# Pure concurrency functions

Import the public API from `index.ts`. The library performs no I/O and accepts caller-supplied labels and randomness.

- `splitEntryList` and `rejoinEntryList` retain document bytes while recognizing heading or field-header entries in
  caller-named sections. HTML comments cannot introduce entries. Trailing separators remain distinct from entry bodies.
- `stampEntryIds` adds missing backtick-delimited `_Id:_` fields, reserving existing IDs and redrawing collisions.
- `mergeLineText` merges line arrays with final newline presence handled separately. Conflicting hunks retain current
  text and return labelled conflict records rather than inline markers. GFM table comparisons ignore cell-edge padding
  and delimiter hyphen counts; merged tables inherit alignment from the current table, using raw-source display widths.
  Conflict records retain the original padded lines and base line ranges.
- `mergeEntryText` reconciles whole entries by ID and section. Concurrent edits survive observed removals; insertion
  anchors and ID ordering make disjoint inserts deterministic. Surrounding prose and separators merge independently.
  A list whose headings are its items takes the item merge below.
- `generateRankBetween` implements the classic base-62 fractional rank format. `placeRankedStub` accepts a sorted list
  and an insertion index after removing the moved UID, returning the atomic rank assignments needed to resolve ties.

## Lists whose headings are their items

An outcome is a heading with entries below it. Entries also stand above the first outcome, and in a last list for those
without one. What an item says and where it stands merge apart, so a move in one copy and an edit in the other both hold.
Which copy is called current decides only the version of a clash that the merged document shows.

- `outcome-document.ts` takes a document apart: each item by its kind and ID with the place it stands in, the text above
  the first item, the last list's own text, and the blank lines between. `itemPlaces` gives the order alone.
- `outcome-merge.ts` chooses each item's text and place. A removal wins over a move and gives way to an edit, and an
  outcome that one copy removed comes back whole when an entry ends up under it. Two different texts of one item are one
  conflict over the whole item, never a merge of its lines. The texts around the items merge by lines. Where that would
  cut a comment open, the whole text is one conflict, since every item below an open comment is hidden. When the merged
  document would contain items without distinct IDs, both complete versions are kept in one whole-record conflict.
- `item-order.ts` orders the outcomes, and the entries of each place. Items that neither copy moved hold still, and so does
  one that a copy removed and the other edited, where that copy left it in its place. Each other one follows the item it
  followed in the copy that placed it. Beside one that this copy removed, it keeps the side it had before. Ties go by ID.
- `last-list.ts` puts the last list at the end, wherever its heading was typed.
- `order-confirmation.ts` chooses what the line says that dates a person's last look at the whole order. It reads
  `unconfirmed` when both copies changed the order apart, when a removed item came back, or when one copy already turned
  it so. Otherwise it follows the copy that changed the order, then the later date. `outcome-merge.ts` takes the line
  out before the text around it merges, and puts the choice back. The list's grammar supplies both steps.
- `merge-conflicts.ts` makes the conflict records of both entry merges.

Merge inputs must already have distinct managed IDs. Returned conflicts use the store core's reference and label types.
The `node-diff3` dependency stays behind `line-merge.ts`; its types never enter the public API. Rank arithmetic adapts
rocicorp's CC0 fractional-indexing algorithm without custom alphabets.

The table-padding module alone uses the bundled GFM parser and shared Markdown display-width helper; it performs no I/O.
