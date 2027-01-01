# Autonomy

`terms.ts` is the one list of the terms a person's answer to a grant covers. Each has a name, its value in a grant, and
what a change to it does. What the person is shown, what is compared later and what a start carries over all read this
list. Every member a grant stores is either read by a term or named in `GRANT_MEMBERS_NO_TERM`.

`log-reading.ts` is the one reader of what a run's log says: the stops with no answer, the provisional decisions still
owed, each reversal with what was done about it, the grants that have ended, and whether the work ever had one. It reads
no time and no order of entries, so two clones that hold the same entries read the same. Where the log holds an entry
this build does not know, its result says that nothing is released.

`level-rule.ts` says of each kind of stop and each act whether the level in force releases it, what holds it where it
doesn't, or that no level ever releases it. It takes the level, the project's ceiling and the commit and push settings,
each already read, and reads nothing itself. While `arc release commit` or `arc release push` is not always on, a setting
nobody chose holds that act too, and one value for each command says which applies. It also gives the words for a level
that every surface shows.

The stored records and their codecs are in `src/lib/store/kinds/autonomy/` and `src/lib/store/kinds/autonomy-log/`.
