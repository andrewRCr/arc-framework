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
came last. It also says when a merge is in progress, since the uncommitted work then holds the base's changes too.

`stop-report.ts` is pure and gives that span, the log and the caller's own facts as the text for the person: whole for a
stop, or as the part above an ask composed elsewhere. It shows log entries past the last answered stop only where one
clone alone has written the log. Elsewhere it shows them all, since a sync can put an unseen entry before a stop. Text
from commits, files and the log is set so that it can't read as the report's own.

`confirmation.ts` composes what a person answers to give a run: the text, the terms it shows, and an ID over both and
over each grant the answer would replace. It reads nothing itself, and takes either an open Errand or named queue
entries. Each term in `terms.ts` has words of its own in `TERM_WORDS`, and a new one does not compile without them.
Words that a person or a record supplied go through `quoted.ts`, so that none can pass for the text around them.

`raise.ts` gives an open Errand its grant. It reads what the text needs, compares the ID the person answered with the
one of the text as it is now, and writes only where they match. Nothing pending is stored. Where a record changed before
the write, it asks again and never repeats the write. `errand-in-hand.ts` finds the Errand that a checkout holds.

`preflight.ts` names what could halt a run before its next stop: the commands the harness has to run with no prompt, and
the settings ARC can't use. It is shown beside the text, the ID does not cover it, and it refuses nothing. A command
that a run comes to call needs a line there. What only a person's own answer starts stays out. A run of queued entries
has the commands that open the next one as well.

`end.ts` ends a run. It reads the grant and the log and nothing else, so no setting, branch or owner can keep a run
going. In a clone the grant does not name it writes the log alone. An end in the log holds whichever version of the
grant a sync keeps.

`resume.ts` lets a suspended run go on under the same grant, with no new confirmation, once everything is as it was. It
takes the person's words, which answer each stop that showed the suspension. Where something is still changed, only
`raise.ts` can go on, with a new text that names it.

`raise.ts` also moves a run to the clone that asks with `--move`. That is a new grant, and its text names both clones. A
new grant keeps the starting commit of the one given before for the same claim, standing or ended. So the next stop
shows every commit since the last answered stop, whichever run made it.

`entry-grants.ts` gives a grant to each of several queue entries on one answer, and takes grants back. All the grants
land in one batch, which also holds to the queue as it was read. The text names each entry that has an approval already,
and the ID covers that approval's version. Taking back asks nothing, reads no setting and never touches the queue. Both
`raise.ts` and this file read the project's settings through `readRunSettings` and `readRun`, so a setting that refuses
one refuses the other in the same words.

`start-grant.ts` decides what a start does with its entry's approval, inside the plan of the claim's own batch. It
compares the approval as an open Errand's grant is compared, with the entry as it stands in its inbox. Where nothing has
changed, the Errand takes the grant as given, with its own claim, this clone and a new generation. Otherwise it takes
none. Either way the entry's grant goes with the entry. `start-report.ts` puts the outcome in the open's result and,
where a yes could still give a run, composes the question for the open Errand through `raise.ts`. A start that is undone
ends its run through `run-end.ts`, in the write that returns the entry. The entry is back with no approval, and the
result says how to approve it again.

`start-ask.ts` puts the one question of a start that nobody was asked about and that could not use its entry's approval.
It asks about the entry in the queue, in the checkout that starts, so the same ID answers it. Neither answer leads to
another question. `started-errand.ts` finds the Errand that an earlier run of that start made, by its slug and by the
entry, version and giver in its grant.

`run-end.ts` plans what the end of an Errand writes of its run: the end of the grant that stands, then the `close`
entry. The plan joins the batch that retires the claim, and no earlier write. A record this build can't read never holds
an end up. It stays as it is, and the result says so. An Errand that never had a grant costs one read and gets nothing.
`listUnshownConcerns` in `stop-report.ts` picks the concerns an end still has to give. Where the log can't show that an
ask gave a concern, it is given again.

A promotion is the one end that can be refused over the log, since a design unit never asks about the run again.
`../errand/promote-owed.ts` names each thing owed with the command that settles it.

`carry.ts` takes the grant of an Errand that was left to the clone that resumes it. The Errand's transaction plans it
again on each attempt. A grant it can't take along stays as it is, a note says why, and the Errand resumes all the same.

`grant-change.ts` and `run-refusal.ts` hold what these share: the log's entries, and the words for what can't be done.
`act-decision.ts` takes its words for a run in another clone from there too.

`offered-answers.ts` says which answers a stop or a provisional decision takes, with the command for each. What is
printed beside a question and what `arc autonomy answer` admits both come from it. A merge ask takes `go-on` too, for a
reply that wants something else first. It answers the ask and gives no merge.

`run-log.ts` is the one way a note or an answer gets into a run's log. It checks who may write, hands over both records
as they were read, and writes only over those. Where either changed first, everything is read and decided again, once.
`note.ts` and `answer.ts` are its two callers. What gives, moves or ends a grant writes its own entry.

An answer can end a run or let it go on. `answer.ts` logs an end with `logRunEnd` in `grant-change.ts`, as `end.ts`
does, and resumes through `resume.ts`. A suspension's stop can outlive its grant, since a new run settles no stop. Where
the grant in force is not suspended, `resume` answers such a stop alone and writes no grant. A resume that lost a race
is refused and not decided again, since it can hand over authority.

`note-request.ts` holds the two requests of `arc autonomy note` and the entry each becomes. `break-out.ts` composes the
whole ask of a break-out from its entry in the log, so any session can put it again as it was asked.

`show.ts` reads the record of any work item's run, open or finished, and is the only read of another work item's grant.
`log-entries.ts` lists the log with what this build can't read in its place, and `show-text.ts` puts it all into words.
A new term in `terms.ts` does not compile until it has words there too.

A review is checked and entered by the commands that launch it, `arc review local prepare` and `arc review hosted
request`, through `review-act.ts` in the review gate. `review-run.ts` beside it reads the run once for each review
command. The cap on complete passes is applied there and nowhere else, and it holds until the run ends.
`run-break-out.ts` logs a stop where review's own answer asks for a person, with the code that `arc autonomy note
--break-out` uses. That includes a complete pass that the lane offers where nothing at the head owes one.
`owed-complete-pass.ts` says whether the policy still owes it.

A run's next step after an answer that is short of ready is decided in `scripts/integration/run-step.ts` from the
answer's type, and logged by `run-step-log.ts` in the review gate. A new result needs its step there, and does not
compile without one. An answer that the grant does not cover stops the run.

The push and merge answers of review tell an Errand that was ever handed over to give the whole result to its boundary
first. `boundaryFirst` in `errand-act-closure.ts` changes the text alone, since `boundary-act.ts` reads the command and
its input from that same result.

`errand-base-run.ts` checks and logs the base merge that a merge result names. A conflict stops the run with its merge
in progress, and both ways on from it wait for that stop's answer. The push of a resolution goes to a change request
that is open already, so `checkPush` takes it to the shared check wherever no grant is in force here. A base merge the
session makes by hand is the session's to raise with `arc autonomy note --break-out`, before its commit.

`publication.ts` keeps the change request that a run opened as the grant's own, which changes neither its ID nor its
generation. It also logs the suspension where the host shows another request, or a merge is of another than the grant
names. No record in a clone holds that, so only a command that has asked the host can find it.

A command that publishes logs the act before it asks the host to open anything. The number follows in the next write to
the records, or in the same one where the request was open already. `publish-act.ts` in the review gate binds both to
the command.

`boundary.ts` answers a session at `commit`, `publish` and `merge`: go on, stop for a person, or break out. It asks the
log first, then the grant, then the one check every acting command makes, and nothing of the host. A stop is composed
before it is logged and logged before it is returned. Where a record changed before its write, all of it is read and
answered again.

`boundary-ask.ts` composes a stop's text from its entry in the log, so that any session can put it again. What only the
first call knew, such as the checks, is in the text only where a call brings it. A new kind of stop needs its question
there.

`commit-approval.ts` says how far a person's yes to a held commit reaches. It goes from the head its stop shows over
each confirmed decision's own commit, which the log's act names, and then over the change's one commit. The boundary,
the act check and the ask all read it. A repeated call on one head names the same decision again.

`merge-ask.ts` composes the ask for a run's merge, and is pure. What needs the person's word comes first, then the run,
then the exact merge. A new part of the ask goes there. `merge-ask-facts.ts` reads what it shows, and `merge-review.ts`
review's own answer and looks. Neither writes, and neither takes the session's word for what the CLI can read.
`merge-request-check.ts` compares the result a session passed with what this clone says of the same merge.

`boundary-cover.ts` says which answers cover a commit, a review or a publication where no grant releases it. A change
gate, and a look's ask whose yes released its fixes, cover the change at the head they were shown at and at the one
commit on top of it. A merge ask does too where the reply reversed a decision, whatever the ask itself was answered. An
approval of a publication alone covers no review. What the log can't say is asked again.

`correction-cover.ts` says which merge asks those are, by the log alone: the decision rode on the ask, the reversal came
before the next stop, and nothing else was asked at that head since. It goes by each entry's place, so it covers nothing
in a log that shows a second clone at work. What the ask promises and what the check finds both come from it.

`merge-release.ts` says what holds one exact merge: a decision with no answer, a reversal with no correction, or no
approval of that very request. It reads the log alone, and holds whatever has become of the grant. The act check, the
boundary and an answer's next step all go by it. What comes to release a merge in another way goes there.
`errand-merge-run.ts` in `scripts/integration` checks an approved merge on its run twice: before the host is asked more,
and right before the draft lock comes off, where it logs the act. Work that never had a grant merges with no write.

`run-overlap.ts` reads which other work in flight changes a path of this change, from this clone alone. What it can't
read is in its answer. Its Git boundary must be held to no checkout, since it reads the checkouts of other work too.

`overlap-stop.ts` is pure and says which of that a person has not answered for, by the log: the same path in the same
work is asked about once. Work is the same by its UID, since a name goes to other work once its holder has finished.
`identify-work.ts` finds that UID for work known by name.

`run-summary.ts` puts a run in short: the level with what is held, the grant's state where it can't be used, and what
is owed, as text and as the same facts in data. It is pure. Session start, recovery and `arc status` all print what it
gives, and it gives nothing where no grant stands and nothing is owed. The first two add `REQUIRED_RUN_READ` below it. A
recovery page that would grow past one preview takes `briefRun` in its place.

`read-run-summary.ts` reads that for the one open Errand a checkout's own claim names. It finds the Errand among open
work, since a lookup of the claim would read every finished item too. It never throws: what can't be read is named in
the summary, which then releases nothing.

`act-check.ts` is the one step an acting command takes. `checkAutonomyAct` reads the grant, the log and the settings,
writes nothing, and gives an admission or a refusal with the boundary to ask. `enterAutonomyAct` takes only that
admission and logs the act, where the command makes it or finds it already made. It writes over the two records as they
were checked, and refuses where either has changed. With no grant standing and no generation given, the act is left to
the person's own approval, and no act is logged. Once a run has ended, a review and a publication also need an approval
that covers them at their head, and are refused with the boundary that asks for it. An Errand that never had a grant
meets no such check.

Each act brings its exact target to the check, but for a review, which names the head it reads. A review is checked
before its launch is stored or found, so its command gives the launch's ID with the entry. The types refuse a review
entered without one and any other act entered with one.

`act-decision.ts` holds that decision and reads nothing. It asks in one order: an entry this build doesn't know, an
unanswered stop, what a merge owes, the standing, the generation, whether the grant lists the act, and the level rule.
An act that a setting holds goes ahead on the logged approval of its own stop, shown at the same head.

The stored records and their codecs are in `src/lib/store/kinds/autonomy/` and `src/lib/store/kinds/autonomy-log/`.
