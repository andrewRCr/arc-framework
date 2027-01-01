# Autonomy log

The log says what happened on a run, in one list for a work item. This build knows the entries that record a merge.
`index.ts` exposes the entries' schemas and the two functions over the log's text. The store checks an entry's ID and
never its type, so an older build can still add to a log that holds a newer entry.

- An entry is a heading, its `_Id:_` line and one JSON object on one line, with each `<` stored as `\u003c`. The heading
  says what the entry is, or what its writer gives for a title, and the time. It is for a person, and no rule reads it.
- `merge-entries.ts` holds one strict schema for each form: a person's approval of one head (a word), an ending, which
  stops every word that does not list it, a merge admitted on a word or in a granted run, and a landing. It imports
  nothing from a grant, so whatever reads a grant can take its repository, base branch and clone forms from here.
- `entry-schema.ts` gives the schema for each `type`. What else a granted run logs, such as a stop or an answer, is not
  among them, so this build reads it as unknown.
- `parseAutonomyLog` never throws. An entry with no such object, more than one, or anything beside it, with an unknown
  type, or with a member too many or too few, is given by its ID as one this build does not know.
- `addAutonomyEntry` adds one entry at the end of the `Log` section and changes no byte that was there. It refuses an
  entry over 2,000 characters as stored, its title included. A title is stored on one line, and a caller passes only
  text ARC composed.

No checkout lays the record as a file. `src/lib/merge-word/` reads an Errand's log for what it can't read as well, and
adds to the stored one.
