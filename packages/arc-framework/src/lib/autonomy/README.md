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

`read-standing.ts` answers whether an Errand's grant is in force, and every surface asks it. `standing.ts` ranks the
answer and `coordinates.ts` names what changed, both from values already read. A caller acts only under `release`, which
is null wherever the grant releases nothing in this clone. An unanswered stop is in `owed` and still holds an act. Two
clones that hold the same records and the same project settings read the same state, and only the one the grant names
runs the Errand.

What suspends a grant is every term in `terms.ts` whose change is `suspends`, with the project's ceiling and its branch
protection. `AUTONOMY_COORDINATES` names them all, and a logged suspension takes no other name. A new term of that kind
needs a live reading in `coordinates.ts`. A suspension in the log stands until a `resumed` change names it, also once
everything is back as it was.

`span.ts` reads what a stop asks about: the commits since the last answered stop, the grant's starting commit or the
place review starts the change, and the uncommitted work apart. Only the last of those fetches the base. The answered
stop is the one whose head is nearest in the branch's history, since neither an entry's time nor its place says which
came last.

`stop-report.ts` is pure and gives that span, the log and the caller's own facts as the text for the person: whole for a
stop, or as the part above an ask composed elsewhere. It shows log entries past the last answered stop only where one
clone alone has written the log. Elsewhere it shows them all, since a sync can put an unseen entry before a stop. Text
from commits, files and the log is set so that it can't read as the report's own.

The stored records and their codecs are in `src/lib/store/kinds/autonomy/` and `src/lib/store/kinds/autonomy-log/`.
