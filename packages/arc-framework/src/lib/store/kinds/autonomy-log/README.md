# Autonomy log

The log says what happened on a run, in one list for a work item. `index.ts` exposes the entries' schemas and the two
functions over the log's text. The store checks an entry's ID and never its type, so an older build can still add to a
log that holds a newer entry.

- An entry is a heading, its `_Id:_` line and one JSON object on one line, with each `<` stored as `\u003c`. The heading
  names the type and the time for a person, and no rule reads it.
- `entry-schema.ts` holds one strict schema for each `type`. A member an entry does not have is left out.
- `parseAutonomyLog` never throws. An entry with no such object, more than one, or anything beside it, with an unknown
  type, or with a member too many or too few, is given by its ID as one this build does not know.
- `addAutonomyEntry` adds one entry at the end of the `Log` section and changes no byte that was there. It refuses an
  entry over 2,000 characters as stored. It returns the ID it drew, which a grant changed in the same batch takes as its
  generation.

No checkout lays the record as a file. `src/lib/autonomy/log-reading.ts` reads from the log what a person still owes an
answer to.
