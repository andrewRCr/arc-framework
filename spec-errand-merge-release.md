# Spec (`detailed` · `RFC`): errand-merge-release

- **Origin:** [internal]

- **Purpose:** Let a person give an Errand's merge approval ahead of time, at an ask they already answer. The CLI then
  checks fixed conditions at the exact head, and it either merges with no further ask or brings today's merge ask with
  the failed condition named.

---

## Introduction / Context

Under `branch.protection: full` an Errand asks the person at least twice: at its change gate, before the commit, and at
its merge. In this project's record the second answer changed nothing. Of 72 recorded merge asks over 70 pull requests,
every one was answered yes. No run of CI on the base branch failed after those merges, and no later fault has been
traced to one.

The merge still has to be the person's own decision. What can change is when they make it. Today it can only come last,
after review and checks have finished, so an Errand that needs nothing more from anyone still waits for someone to come
back to it.

Nobody is looking when a merge given ahead runs. So the conditions a person would glance at have to be read by the CLI
at the head that lands, and each has to pass on a result it read, never on the absence of a complaint. The session that
did the work judges none of them.

**What this builds on.** The merge command for an Errand, `arc errand merge`, already refuses a moved head, a changed
merge method, a conflict and an open review, and a failed required check unless the host allows the merge beside it
(`runErrandMerge`). The store already registers the list this design writes to (`work-item/autonomy-log`), and no build
writes to it yet. A sibling design, `autonomy-levels`, defines that list's format and adds a second way to give a merge
ahead, with a queue's approval.

## Goals

- A person can give an Errand's merge at an ask they already answer, and is then not asked again when every condition
  holds.
- Nothing merges on that approval unless every condition passed on a result the CLI read at the exact head.
- Where a condition fails, the person gets today's merge ask and is told which condition failed.
- Where a condition cannot be read yet, nothing merges, the approval stands and the result says what to repair.
- A project chooses whether to use it, and a person can take the approval back.
- An Errand that does not use it behaves and costs as it does today.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- A merge approval supplied by a level or an agent. A person gives theirs early, and nothing else changes.
- Anything but an Errand under `branch.protection: full`. A design unit's merge is unchanged. Under `partial` an Errand
  is a commit on the base branch, with no merge to approve.
- Use where the base branch requires no check, or in a clone that fetches ARC's state from anywhere but its own
  publisher.
- The merge given with a queue's approval. It is built with `autonomy-levels`' grant, and moves here only as the
  fallback D12 states.
- One answer for a list of merges. Whether to build it depends on a count of merges made after this lands (capture
  `41e9d70b`).
- Giving the merge at any ask but the three D4 names, or a record of what a session asked and whether it was answered.
- A record of the content a gate showed. An approval names the head its answer left.
- An approval kept across clones, or across a merge of the base. The second is `merge-approval-carry`'s.
- Review rounds that run with no ask, which are `errand-review-release`'s.
- A hold that takes effect without a merge to the base branch, or a switch of a person's own.
- A read of a pull request's conversations.

## Proposed Design

### D1. Terms

- **Word:** a person's merge approval for one Errand, given ahead at one of its asks and stored as an entry in the
  Errand's log. It covers one exact head.
- **Ending:** an entry saying that the person is being asked something, or took their approval back. Every ending stops
  every word that does not list it.
- **Log:** the work item's autonomy log, `work-item/autonomy-log`.
- **Grant:** the record that a person handed a run of work to the agent without its usual asks. `autonomy-levels` adds
  it. No build writes one yet.
- **Clone:** the ID ARC keeps for one identity in one clone (`getOrCreateMachineId`). Linked worktrees share it. A
  second identity working in the same directory has another.
- **The path without a word:** whatever a merge of this Errand takes when no word stands. Today that is the merge act of
  `arc review resolve`, then the merge ask in `run-errand.md`.

### D2. Settings

Three settings join `merge.strategy` in `arc-config.yml` and in `ARC_CONFIG_FIELDS`:

| Setting                            | Default   | Meaning                                                     |
| ---------------------------------- | --------- | ----------------------------------------------------------- |
| `merge.given_ahead`                | `false`   | The switch. It covers both ways to give a merge ahead (D12) |
| `merge.given_ahead_excluded_paths` | not named | The paths a merge given ahead never takes                   |
| `merge.given_ahead_max_lines`      | `400`     | The most changed lines a merge given ahead takes            |

- **It is on only where the switch is `true` and the list is named.** A project that wants no path excluded writes `[]`.
  ARC ships the list unnamed, since it cannot know which paths another project holds sensitive.
- **Absent and empty differ.** `parseArcConfig` drops a bare empty value, so an unnamed list is a missing key. A list
  counts as named only in the bracket form that `review.standard_sources` uses. Any other value leaves the step off, and
  `arc config validate` reports it. The same holds for a line limit that is set to anything but a whole number of at
  least 1, as `positiveSafeIntegerField` reads one.
- **A pattern is matched against the whole path from the repository root,** with `/` separators and in its exact case.
  `*` stands for any run of characters, `/` and a leading dot included, and nothing else is special. A pattern cannot
  hold a comma. The function reused is `matchesGlob` in `change-facts.ts`, with `?` escaped as well: today it leaves
  that character working as a regular-expression operator, so a pattern holding one would miss the path it names. No
  list that function serves today holds one. Node's own `matchesGlob` was tried and set aside: its wildcards skip
  folders whose names start with a dot, so a list meant to cover `.arc/` or `.github/` would silently miss them.
- **The merge reads them from the base branch's copy,** at the base commit its final plan read from the remote
  (`readFinalPlan`), where it reads its other settings from the checkout (`readConfigSettings`). So whoever may merge to
  the base branch decides them, every clone reads the same copy, and no change loosens them for its own merge. That plan
  fetches the branch the checkout's `branch.base` names and takes the merge's target from the pull request, and the
  merge command does not compare the two today. So the Settings condition also fails where the branch it fetched is not
  the word's base branch.
- **The terms digest** is a `canonicalDigest` over the parsed list and the line limit. A word holds the digest its ask
  went by, so a later change to either, looser or stricter, brings the merge ask. Two Unicode spellings of one text
  share a digest.
- **A person stops a merge given ahead** by taking their word back (D4). A project stops all of them by turning the
  switch off, which takes a merge to the base branch. Nothing here stops them all at once without that merge, short of
  the host's own controls on the base branch, which hold every merge.

### D3. Where a word can be offered

A word is offered only where all of these hold. They are read in this order, and the first that fails ends the read:

1. The checkout holds this Errand's active claim on its own branch, under `branch.protection: full`, and the store keeps
   its state off the branch (`store.capabilities.stateOffBranch`).
2. The step is on, by the base branch's copy at the clone's remote-tracking ref. This read makes no fetch.
3. The clone fetches ARC's state from nowhere but its own publisher, or has neither a publisher nor a read source
   (`readRefDesignation`, `statePublisher`).
4. The log is readable, holds nothing this build does not know, holds no grant, and holds no word or ending of another
   clone.
5. Review is on for the project (D8).
6. The change passes the path and size conditions.
7. The base branch requires at least one check (`readGhRequiredStatusPolicy`), and the merge method resolves
   (`resolveMergeMethod`).

One read of the change serves the sixth at all three asks: the working tree against the merge base of the Errand's
branch and the base branch. It takes in tracked changes, committed or not, and untracked files that Git does not ignore.
The offer decides nothing. The merge reads every condition again at the head.

A host or a base copy that cannot be read here means no offer, with the reason given.

### D4. The asks and the commands

**Three asks can give a word:** the change gate (`run-errand.md`, § Execute), the findings ask (`code-review.md`,
§ Findings round) and the author check's ask (`code-review.md`, § Author check). No other ask gives one: a base conflict
resolved by hand, direction on a host's review, a ceiling choice asked alone, a question of the session's own, or a
report other than the author check's. After one of those the merge is asked for as today. A findings ask that also
carries the ceiling choice (`code-review.md`, § Ceiling override) can give a word like any other, and an accepted stop
chosen in the same answer then fails the Review condition.

One command group writes the log, `arc errand merge-word`:

| Command                                                                     | When the session runs it                                                             | What it writes |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------- |
| `ask <slug> --at <change-gate \| findings \| author-check \| other> --json` | before it shows any ask about the Errand, or a result that stops for the person (D7) | an ending      |
| `give <slug> <input \| -> --json`                                           | once an answer that gives the merge is carried out                                   | a word         |
| `withdraw <slug> --json`                                                    | when the person takes the merge back                                                 | an ending      |

**`ask`** answers `offered` or `not-offered`.

- At one of the three asks it makes D3's reads. Where the word can be offered it writes an ending and returns `offered`,
  with the text to show (`offerText`) and the `give` step to run later.
- Otherwise it returns `not-offered` with the reason. It still writes an ending where the log already holds a word or an
  ending, and writes nothing where it holds neither.
- So endings start with the first ask that offers the word, and from then on every ask leaves one.
- Where the log shows a grant it writes nothing and offers nothing. No word counts there, and a granted run logs its own
  asks.
- A commit or push that the project's settings hold for the person is a release and no decision about the change
  (`strategy-integration.md`, § Where Integration Stops). The session runs no `ask` for it, so it writes no ending and
  gives no word.

**The text shown.** The session shows `offerText` with the ask, unchanged. It says how to give the merge, that this may
be the last ask for the Errand unless the branch gains a commit, and what has to hold for the merge to go ahead. At the
findings ask and the author check's ask it adds three things:

- the word covers the whole change with these fixes in, and anything committed since the last gate;
- the person has seen the proposed fixes and not the fixed change; and
- review still has to settle at the head the fixes leave.

**A word is never assumed.** The gate's own question is unchanged, and a plain yes answers only that. The offer names an
answer of its own, `yes, and merge`. Only an answer that gives the merge in words leads to `give`.

**`give`** is a printed step, run like any other (`code-review.md`, § Following a printed step). Its input names the
ask, for the word's title, and holds what that ask went by: the claim, the base branch, the merge method and the host's
policy fingerprint, the terms digest, and the ID of every ending in the log when the ask was shown, that ask's own
included. `give` adds the branch's current head and this clone's ID, and writes the word. Its text says when to run it:

- after the commit the answer released, whether the gate's or the last of the approved fixes. Where the answer released
  none, it covers the head the ask was about;
- after storing any further review pass the same answer chose, so that review's own record holds the pass before a word
  exists. Where the answer approves a fix, the approval itself carries the choice. Where every finding was declined, the
  command that review's report names records it (`completePass.authorizationCommand`). If the choice cannot be stored,
  `give` is not run: there is no word, and the merge is asked for.

It writes nothing and answers `not-written`, with the reason, where the step is now off, or where the log now shows a
grant, holds an ending the input does not list, or holds an entry of another clone. In the last three the word would be
ended from the start. If the session ends before `give` runs, there is no word.

**One ask gives one word.** Every ask that offers a word writes its own ending first, so no two asks list the same
endings. Where the log already holds a word with the input's list, `give` writes no second one. It returns that word
where the branch is still at the word's head, and answers `not-written` at any other. `give` makes its write against the
version of the log it checked, as the act entry is made (D7), since the store merges an ordinary late write to this log
in and does not refuse it (`mergeCapturedStaleWrite`). If the log has changed, nothing is written and the answer says to
run the step again, which then finds the other word or the new ending. So once an answer has its word, a further run of
the step, later or at the same time, cannot carry that answer to a later commit.

**`withdraw`** writes an ending, and says that every word this clone has read is ended. Where the log shows a merge
admitted on such a word (D10) and no landing, it adds that this merge may still land, and that a revert is then the
remedy. Where the log holds a word of another clone, or none, it also says to take the word back in the copy of the
repository that holds it, since an ending reaches another clone only through a publisher both use.

**The first entry waits for the switch.** A log that holds no word and no ending takes its first only while the base
branch's copy has the step on (D3's second read). Where it does not, `withdraw` writes nothing and says there is nothing
to take back. Once the log holds one, `ask` and `withdraw` write whatever the switch says, so a word can still be taken
back after the step is turned off.

Each command is a local write and publishes nothing. `ask` and `withdraw` need no network, apart from the seventh read
of D3.

### D5. The entries

An entry follows the log's format: a title and an ID (`drawEntryId`), then one JSON object on a single line, whose
`type` names its type and whose other members are that type's fields. Each `<` is stored as `\u003c`. An entry is at
most 2,000 characters as stored, and is never edited.

This design settles the type `merge-word`, for a word and an ending alike:

```json
{"type":"merge-word","entry":"word","clone":"<machine id>","head":"<commit>","branch":"<errand branch>","base":"<base branch>","method":"merge","policy":"sha256:…","terms":"sha256:…","endings":["1a2b3c4d"]}
{"type":"merge-word","entry":"ending","clone":"<machine id>"}
```

- **A word names no pull request,** since one may not exist yet. **An ending names no word,** so it also stops a word
  its writer has not seen, or one not yet written.
- **The title is for a reader and no rule goes by it.** It says which ask the entry came from, or that the word was
  taken back.
- **A list that no longer fits ends the offers.** Where the word would pass the limit, `ask` answers `not-offered`, and
  the merge is asked for.
- **Order means nothing.** Entries written in two clones both survive a sync (`mergeEntryText`), and their order
  afterwards does not say when each was written (`orderEntries`). So a word carries the list of endings it had read, and
  no rule here compares positions or times.

**The parser is one module** for the types both this design and `autonomy-levels` use, and every reader goes through it.
An entry with no such object, with a type it does not know, or with members other than its type's is unknown to this
build, and a merge given ahead halts on it (D7). Writes that only record or only take authority away still go in, so
`ask` and `withdraw` work on such a log.

**No build writes an entry type before the base branch can read it.** The parser and the commands ship in this change
with the step off, and no command writes a log's first entry until the base branch's own copy turns the step on (D4).
That takes a later merge.

**No checkout lays the log out as a file** (`UNLAID_LIST_KINDS`), so a word is not given by editing one.

### D6. When a word stands

A word stands for a merge only while all of these hold:

1. It was written in the clone that runs the merge.
2. Every word and every ending in the log was written in that clone.
3. The log holds no ending that the word does not list.
4. Its head is the head to be merged, on its branch and into its base branch.
5. The log shows no grant.

Any other case takes the path without a word. Three things follow:

- **Each word stands alone.** One given with fixes covers the whole change as those fixes leave it, and rests on no
  earlier word. Any later commit, a fix, a correction or a merge of the base included, leaves a head with no word.
- **The base branch moving does not undo a word,** as it undoes no merge approval today.
- **A merge attempt ends nothing.** The merge command writes no ending. Every run reads the log and checks every
  condition afresh.

No two words stand at once. A standing word lists every ending in the log, and one ask gives one word (D4).

**Whether a log shows a grant** is a check that `autonomy-levels` builds, whichever design lands first: the log's
`change` entries are the sign of one. Until a build has that check, it halts on such an entry as on any it does not
know.

### D7. Merging on a word

**How the session finds the step.** The merge act of `arc review resolve` answers `act-ready / request-approval` today
and prints the merge request (`errandMergeContinuation`). Where the clone's log holds a standing word for that head, it
answers `act-ready / merge-given` instead. Its step is the same request with `kind: "given-ahead"`, with nothing left to
supply and no approval to obtain. It answers the same where the log cannot be read whole here (an open conflict, an
entry this build cannot read or does not know, or a listed ending that is missing) but holds a word for that head that
nothing it can read rules out. The merge command then halts and names the repair, and the word stands. This read is
local, decides nothing, and finds the word again after a session is lost. The session then waits for checks and runs the
step, as it does after an approval.

**The request.** `arc errand merge <slug> -` gains one input kind:

```json
{"schemaVersion":1,"kind":"given-ahead","identity":{…},"approvedTarget":{…},"lane":"reviewed"}
```

It holds no merge method. The command takes that from the word. Nothing in this input says that a word exists, and an
input of this kind can never merge without one. Today's request keeps its shape and its meaning.

**How the pull request is identified does not change** (`checkActPullRequest`, `liveTarget`, `readMerged`). Where that
fails, no request is printed or nothing merges, and the result's next action says what becomes of the word (Results,
below).

**The order in the command:**

1. Look for a landing first, as today (`readMerged`). A merge that already landed is only closed
   (`closeMergedGeneration`).
2. Bring in the Errand's records with a pull, inside the command's live reads (`withLiveReads`), and prove the log was
   read whole.
3. Find the standing word (D6) and complete the request with its method and policy fingerprint.
4. Run today's sequence in its own order, up to the last read before the draft lock is released. It answers as it does
   today, but for the one refusal named under Results.
5. Check the conditions (D8).
6. Write the act entry (D10), made against the version of the log that step 2 read (`observations` on the store's
   batch).
7. Release the draft lock and send the merge, pinned to the head and the method, as today.

Where the host refuses the merge and the base has moved, the command puts the draft lock back and looks once more, as it
does today (`reobserveErrandAfterBaseMove`). It sends nothing more in that run. It answers with what that look finds,
such as a landing or a base to merge in, and otherwise with a retry. The next run starts at step 1, so it checks the
conditions against the new base and writes an act entry of its own. If the log changed between step 2 and the act entry,
the store refuses that entry with `version-conflict`. Nothing merges, and the result says to run the step again. Nothing
compares the log after the act entry, so an ending written while the merge is being sent does not stop it (D11).

**A log is read whole** only where all of these hold:

- this pull reconciled the clone's state with its publisher, or the clone has neither a publisher nor a read source. The
  first means one publisher, a pull outcome of role `state` that is `pulled` or `noop`, no other state reported, and no
  notice about this Errand's records. The second means that no remote has a role but `off`. The answer of `consumePull`
  is not enough, since it says to proceed in other cases too;
- the store holds no open conflict on the log (`conflicts` on the record read);
- every entry can be read (`readEntryList` sets one it cannot read aside as `malformed`) and is known to this build; and
- every ending the word lists is there.

**A clone with a read source takes the ask and never this halt,** alone or beside a publisher. Nothing a read source
holds is merged into the log this clone reads (`pullRemote`), and that arrangement is standing, so there is nothing to
wait for.

**Results.** Two states are added, for a `given-ahead` request alone:

| State and next action                  | When                                                               | What follows                                                                                                                                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `approval-needed` / `request-approval` | no word stands, a condition failed, or the clone has a read source | It names each failed condition or, where no word stands, which of D6's rules failed. A changed method keeps today's `invalidated` state. Its step is `ask --at other`, then the path without a word                   |
| `conditions-unread` / `retry`          | something could not be read, and nothing read with it failed       | It names each unread condition and its repair. The word stands, no ask comes, and its step is this request again                                                                                                      |

- **What the command stops on first is answered first.** A log that was not read whole comes before anything else, since
  without it nobody knows whether a word stands. Where today's sequence stops on a check still running, paths, size and
  overlap are not read, and a later run asks if one of those fails. Where the host allows the merge beside that check,
  the sequence goes on and the conditions are read together. Among the conditions step 5 reads together, a failure
  outranks an unread one, since repairing the read would not save the merge.
- **Only an ending ends the word, and the session writes one before it shows a result that stops for the person**
  (`ask --at other`). That is any result whose next action is `stop` or `request-approval`, whether the merge act, the
  wait for checks (`arc review checks await`) or the merge gave it, except a `stop` whose own step merges the base in. A
  failed check found by the wait is one. A result that waits, retries or completes brings no ask and writes no ending,
  whatever it reports, since the merge reads every condition again.
- **A refusal that is one of D8's failures asks, until the draft lock is lifted.** Where the command answers one of them
  with a retry or a stop, as it may for a failed check, a missing required review or a review that asks for changes, it
  answers this request with `approval-needed` and names the condition. Once the lock is lifted, today's results stand.
  The next run reads every condition again, and asks where one still fails. One failure gets today's retry before then
  too: a merge method the host stops allowing while the command runs (`retryForBranchRules`). The next run reads the
  method first, and asks (`resolveApprovedMethod`).
- **Every other state today's command can answer keeps its meaning.** `review-closure-open`, `awaiting-checks` and
  `host-pending` are halts already: the word stands and no ask comes. A step that repeats the merge repeats the
  `given-ahead` request.
- **Every result that asks for an approval on this path has `ask --at other` as its step,** today's
  `invalidated / request-approval` included. The ending it writes ends the word before the ask is shown. So the merge
  act then answers `request-approval`, and never `merge-given` again for that word.
- **A base to merge in first, or a conflict, takes today's step.** That step carries the completed request
  (`errandBaseReconcileRemedy`), and its input kind can only merge the base into the branch. The commit it makes leaves
  the head with no word.
- **The count of repeated approvals** (`approvalAskedAgain`) is built from the approval's merge method
  (`errandApprovalBinding`), which this request lacks until step 3. A result given before then leaves the count out, as
  the result's schema allows: a landing already made, a log not read whole, no standing word, or a refusal before the
  command starts. From step 3 on, a result counts it as today: by which of the word's head, target, method and policy no
  longer match what the merge read. A `method-disallowed` refusal is counted the same way, where today's count passes
  over it (`methodChanges`).
- **The result is read by its `state`,** never by the exit code, which can be 0 for a stop, as it is today (capture
  `4fe4a65d`).

### D8. The conditions

All are read by the command at the exact head. Each passes only on a result it read.

| Condition   | Passes where                                                                                                     | Unread, so a halt, where                                    |
| ----------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Word        | a word stands (D6)                                                                                               | the log was not read whole                                  |
| Settings    | the step is on, and the terms digest and the base branch the plan fetched are the word's                         | the base branch's copy cannot be read                       |
| Method      | the merge method and the host's policy fingerprint are the word's                                                | the host cannot be read                                     |
| Paths       | no path the change adds, changes or removes matches the list                                                     | —                                                           |
| Size        | the count is known, and at most the limit                                                                        | —                                                           |
| Review      | review is on, holds nothing against the merge, credits a complete pass, and has no accepted stop in place of one | its closure holds something against the merge               |
| Checks      | the base branch requires at least one, all of them passed, and at least one ran and succeeded                    | one is unfinished or unreported, or the host cannot be read |
| Host review | the host's verdict is `clear`                                                                                    | the verdict is `unavailable`                                |
| Overlap     | the read is complete and finds none (D9)                                                                         | its fetch failed                                            |

- **Paths and size share one range,** from the head's merge base with the base commit the plan read, to the head. Size
  is what `resolveChangeStats` counts over it. Paths are what `readChangedPaths` lists, which reads without rename or
  copy detection, so a rename counts at both ends and the unchanged source of a copy does not count. `affectedPaths` in
  `change-facts.ts` is not used, since it also counts that source. Both functions gain an option for
  `--ignore-submodules=none`, which `resolveReviewDifferenceStats` already passes, so that no Git setting hides a
  changed submodule. Only this design's reads use the option, so what the functions' other callers read does not change.
  Every other read of changed paths this design makes passes the flag too, D3's and D9's included. A binary file counts
  as no lines, so the size condition does not bound one. A range with no single merge base fails both.
- **Method is this step's own condition,** read by `resolveMergeMethod`. Today's sequence makes the same comparison and
  answers `merge-method-moved`. It is repeated here so that it holds if that sequence stops making it (§ Cross-cutting
  Considerations, the merge path's other change).
- **Review's rules stay review's.** The answer is the closure today's merge goes by (`readActReviewClosure`). The
  condition reads four facts and restates none of what decides them: `review.standard_sources` is not empty, `blockers`
  is empty, `codeBar` is present, and `acceptedStop` is not of kind `holds`. The first is read on its own because the
  closure raises nothing for a pass still owed when no source is configured (`owedPassBlockers`). The third says that
  review credits a complete pass as covering this head, which need not be the look that read it. The obligation's state
  is no substitute, since it reads settled where review is off (`readErrandRoutedObligation`). Which looks count, what
  settles a response and whether a further pass is owed are decided there.
- **At least one check must have run.** That the base branch requires one is read from its rules
  (`readGhRequiredStatusPolicy`), and the results from the check read the merge already makes. The host counts a skipped
  or neutral check as passed, and so does `checkState`. The check read therefore also reports whether each passing check
  has a result the host calls a success, and the condition needs one. That puts a machine's result where no person is
  looking. A pull request's own runs do not stand in for a required check (`projectPublishedHeadRuns`).
- **The host's review (`readHostReview`) fails on any verdict but `clear`,** a required review still missing included. A
  word never releases the draft lock. A host that asks for its review only when the request leaves draft would otherwise
  be waited on for something nothing has requested.
- **The list is open to one more.** `merge-confirmation` adds a condition when it lands: no confirmation owed. Nothing
  is built for it here.

### D9. The overlap read

The read asks whether another work item in flight changes a path this change also changes. It answers `clean`, with the
number of items it read, `overlap`, with the items and paths, or `incomplete`, with what it could not show. Only `clean`
passes.

- **It covers the work this clone's store holds an active record of** (`deriveStoreInFlight`), apart from this Errand.
  Paused work in active placement is read like any other. Parked work is not in flight and is neither read nor listed. A
  branch that no record names is not read and does not fail the condition, since one kept after its work ended looks the
  same (`addResidue`).
- **It fetches first:** the code remote's branches, after the pull of D7. Then it takes one snapshot of refs, records
  and checkouts, and every path read uses that snapshot.
- **It reads every tip this clone can see for an item:** the local branch, its remote-tracking ref where the two differ,
  and uncommitted changes in a checkout.
- **Every path read is exact:** separated by NUL (`-z`), with both ends of a rename, and with no changed submodule
  hidden (D8).
- **Uncommitted work is read in full:** untracked files are listed whatever `status.showUntrackedFiles` says, and an
  edit that an index mark hides counts as a change, as `checkout-work.ts` already reads both (`STATUS_WITH_UNTRACKED`,
  `readHiddenEdits`).
- **The change's own paths are all read as code targets.** They are tracked files, so none is set aside as state, which
  today can leave nothing to compare and answer with an empty list (`runStoreErrandOverlap`).
- **It is `incomplete` wherever something is missing:** no identity set; a roster entry skipped or indeterminate; any
  note; any warning but that of a branch no record names (`branch-residue`); or a tip that could not be read.

`arc errand check` keeps its output and its lack of a fetch. Both go through the same reader, so a repair to one reaches
the other.

**What it starts from.** The overlap read already covers other owners' work in team mode, separates paths by NUL, refuses
a missing identity and includes the unit a session came from (#1697).

### D10. The record of the merge

Two entries of the log record a merge on a word, with fields both designs share. Whichever of this design and
`autonomy-levels` lands first builds them with the parser.

**The act entry** is written as the merge is admitted, once every condition has passed and before the draft lock is
released:

```json
{"type":"act","kind":"merge","namedBy":"arc review resolve","target":{"repository":"…","pullRequest":1,"base":"…","head":"…","method":"merge"},"word":"1a2b3c4d","evidence":{"settings":"<base commit>","method":"sha256:…","paths":14,"size":212,"review":"<producer id>","checks":1,"hostReview":0,"overlap":6}}
```

- `word` names the entry that released the merge. A merge released by a grant names the grant's generation in its place,
  and never both.
- `evidence` has one member for each condition but the word's, holding one ID or one count. The entry is written only
  when all of them passed, so a member's presence is its verdict. `review` holds the complete pass that review credits
  (`codeBar.completeProducerId`). The counts are of paths read, lines, required checks that succeeded, reviews that
  block, and work items read.
- A repeated call writes its own entry, naming the same target. An act entry ends nothing.

**The close entry** is written once the host has confirmed the landing, for an Errand whose log holds a word or an
ending:

```json
{"type":"close","landed":{"repository":"…","pullRequest":1,"head":"…","mergeCommit":"…"}}
```

The command that closes the Errand (`closeFullProtectionErrand`) writes it in the batch that retires the claim, so
neither is stored without the other, whether that is `arc errand merge` or `arc errand close`. A close that runs again
and finds the entry writes no second one. If the write is refused, the claim is not retired, and each command answers as
it does today for a close that fails. `arc errand merge` reports the landing with the close still to finish
(`merged / retry`). `arc errand close` answers `refused` or `error`, and its result has no place for the other answer
(`ErrandTerminalResultSchema`).

`pullRequest` is the number of the request the close already confirmed: the approved target in `arc errand merge`, or
the pull request the host's answer matched in `arc errand close` (`classifyExactCoordinates`). Neither route passes it
on today (`ConfirmedCloseLanding`, `ChangeRequestLifecycleEvidence`), so both gain it, and nothing looks it up again.

Nothing else is stored. The Errand's own record is unchanged, and older builds read it as before.

### D11. Limits

Each is accepted as it stands.

- **The session relays the answer.** Nothing the CLI reads can show that a person spoke, for this approval or for any
  other today. Between an answer and its word only the session acts, so what it commits there rides under the word, such
  as a fix that differs from the one approved. The loss is a merge of something the person did not see, at a head that
  review counts as covered.
- **An ask the log does not show, or shows unanswered.** If a session asks a question without running `ask`, the word
  stands. So it does where a clone that has not read the log asks something. An ending never says that its ask was
  answered. A word given in one session of a clone therefore stands past a question another session of that clone had
  already asked. The loss is a merge past an answer the person still owed.
- **A stop that left no ending.** The session writes a stop's ending in a step of its own, after the result (D7). If the
  session is lost before that step, or the write is refused, the word stands past the stop. The loss is one ask: a merge
  on that word still needs every condition to pass, the one that failed included.
- **An ending the merge has not read.** An entry written in another copy of the repository reaches this one only through
  a publisher both publish to. One not yet published, one that arrives between the pull and the merge, or one behind a
  publisher switched off or replaced is not seen. Nor is one written in any copy, this one included, in the seconds
  between the act entry and the merge. The loss is one merge the person had just taken back, or one past an ask shown
  elsewhere, and the remedy is a revert.
- **A failure first seen once the draft lock is lifted.** The conditions have all passed by then, and the command
  answers as today, mostly with a retry (D7). If a check that failed in that moment passes again before the next run, no
  ask comes. The loss is that ask: the merge still needs every condition to pass.
- **Which admission landed.** A merge can be admitted twice when the host's answer is lost, and can land with no
  admission when a person makes it on the host. The close is given the same facts either way, so it attributes the
  landing to no act entry.
- **An older build** knows no word and writes no ending, so a word outlasts an ask made there. Do not run an Errand on
  an older build while a word stands.
- **A conversation on the pull request** that the repository does not require resolved is not a condition. The loss is a
  comment merged past unread, and the repository's own rule closes it, except where the merging account may bypass that
  rule. `host-policy-evidence` closes that case, since it sends no merge the host reports as blocked.
- **What the overlap read cannot see:** work another machine has not pushed; work whose branch it pushed before its next
  `arc sync` published the record; and an edit made to another item after it was last read. In each case that item meets
  the change when it next takes in the base. Today's merge ask sees none of them.
- **Where a host requires a review, or a current branch, a word seldom reaches a merge.** A missing review brings the
  ask (D8), and merging the base in leaves a head with no word (D6).
- **A required check that starts only once the request leaves draft** does not report under the draft lock, so the word
  waits on it. The wait ends with the step to take, which is to mark the pull request ready on GitHub (`describeHold`).
  No ending is written for it (D7), so the word stands, and the merge goes ahead once the check has passed. The cost is
  one step by hand.
- **A word does not follow an Errand to another machine,** and an Errand two clones have written to takes the merge ask
  from then on.

### D12. The second way to give a merge ahead

`autonomy-levels` adds a merge given with a queue's approval, under a grant (its D3.11). It uses the same switch, since
its spec takes this step's own. If this design has not landed when that work reaches it, that step is to move here. The
move is made by amending this specification with the step's full rules and success criteria. Until then the step is out
of scope here.

- **Shared:** the log and its parser, the act and close entries, the settings, and every condition about the change and
  the host. That is Settings, Method, Paths, Size, Review, Checks, Host review and Overlap. One function checks them. It
  takes what the person was shown (the terms digest, the base branch, the method and the policy fingerprint) from its
  caller, so it needs no word.
- **This design's alone:** the word's own rules (D6), that the log shows no grant among them.

### D13. Shipped text

Two limits shape this. A file an agent loads may hold 39,000 bytes (`read-budget.json`), and three of the files below
are near it. So the workflow gains no new branch: results name their next step, and text added is paid for in the same
file.

- **`run-errand.md`** gains the rule to run `ask` before every ask about the Errand, those in `code-review.md` included,
  and before it shows a result that stops for the person (D7). It also gains two results: `act-ready / merge-given`,
  which goes past the interlock to the wait for checks, and `approval-needed`. It loses what a printed step or a result
  already says: how to fill in `mergeMethod`, who owns lock recovery, that the merge checks again, and what the base
  commit is not.
- **`code-review.md`** § Following a printed step: a merge printed as `merge-given` needs no ask of its own. Tighter
  wording in that section pays for it.
- **`DEV-RULES.ARC.md`** § Merge authority and § Review-Increment Invariant, as D14 says.
- **With room to spare:** `strategy-integration.md` § What must hold, § Where Integration Stops and § Terminal
  Integration Authority; the integration interlock's paragraph in `strategy-session-operations.md`;
  `strategy-workflow-authoring.md` § Interlock markers; the interlock's line in `AGENT-BRIEF.ARC.md` § Vocabulary; the
  settings in `arc-config.yml`; and `TECHNICAL-OVERVIEW.md` § Self-Hosting Review Gate.

These go with them:

- **The rule to run `ask` applies** where the checkout's `merge.given_ahead` is `true`, or once this Errand has been
  offered the word. A project that leaves the step off runs nothing. The checkout's copy decides only whether the
  session runs the command. What the command may write goes by the base branch's copy (D4).
- **One rule finds the rest.** Every shipped text that says a merge takes its own ask, or that merge authority never
  reaches a moved head, is amended or read against the record, and the build finds them by search. `code-review.md`
  § Findings round stays as it is, since a word covers one head, and so does `DEV-RULES.ARC.md` § Scaled Process,
  Invariant Discipline, since the interlock still holds every merge and only the time of its approval changes.
- **Both copies change together,** the package's source first.
- **The state-storage register** (`cohort-state-storage.md`) gains a row for the `merge-word`, `act` and `close` entries
  of `work-item/autonomy-log`: what an older build does with them, and D11's advice.

### D14. The decision record

One new ADR, numbered when its file is written, comes with this change. It covers both ways to give a merge ahead:

- A merge still takes the person's explicit approval. They may give it ahead, for one Errand or for the queue entries
  marked `determinate`, whose work is settled before it starts, under conditions the CLI checks at the exact head.
- A merge approval is still never inferred. The conditions are the CLI's to check and never the session's to judge.
- Which asks give a word; that a word binds one head in one clone; what ends it; where it lives; the conditions; that
  the base branch's copy holds the settings; the limits of D11; what is not built; and the cost accepted.

**What it amends:**

- `DEV-RULES.ARC.md` § Merge authority, which gains that an Errand's approval may be given ahead on these terms.
- The exact-head sentence of § Review-Increment Invariant, which names that one exception.
- `strategy-integration.md` § Terminal Integration Authority.
- ADR-051, by a dated annotation that points to the new record and names what it replaces for an Errand. A merge
  approval there binds the head, the target, the merge method and the host's merge policy. A word binds the head, the
  target branch, the method and the policy, and names no pull request. A merge given with a queue names no head either.
  ADR-051 still governs the rest, so it is annotated and not superseded, as parts of ADR-029 and ADR-034 were when it
  replaced them.

**No ADR:** the starting size limit, a default a project changes in its settings. Nor the order of switching on
(§ Cross-cutting Considerations), which ends once the step is on. Nor the pattern rule and the request's own kind, which
are plain from the code. Command, setting and state names are tactical.

## Alternatives & Rationale

**One design unit.** The commands, the conditions and the record are one contract, and none is of use without the
others. The size expected is well under what would call for a split.

**What a word covers**

- **An exact head, and not the content it would land.** Carrying a word to a later head by comparing what two heads
  would land was tried in design and dropped. The comparison composes a merge, and a host that lands by rebase can land
  another tree. In a scratch repository a correction added and undone after the approval, with the base adding the same
  file, compared equal, and the rebase then deleted that file. The carry would also have bought nothing: all 37 recorded
  merges that pass the conditions merged at the head their last word names. The cost is an ask after any base merge.
- **The head the answer left, and not the content a gate showed.** Recording what was shown would close the gap between
  an answer and its commit at a gate only. At an ask for fixes nothing exists yet to record.

**What ends it**

- **A list of the endings read, and not a pointer from an ending to its word.** An ending that names its word misses a
  word its writer had not seen, and cannot name one not yet written. Modelled over the store's own merge of entries on
  13 cases, that rule was wrong in 8, a count of endings in 4 and the list in 2. The whole-read rule and the one-clone
  rule close those two.
- **One clone, and not a lease.** A stale clone cannot see the lease it breaks, and the store has nobody to issue one.
  This project's own archived Errands were each written from one clone, so the rule costs it nothing.
- **An ending before every ask, and not only where a word stands.** The second needed another rule for an ask shown
  before a word is written.
- **A word may be given again at a later ask.** Ending it for good at any stop would leave it seldom reaching a merge.
  Of the first looks of archived Errands, 71 of 82 by a local reviewer had findings, against 9 of 119 by a hosted one.

**Where it lives**

- **The log, and not a field on the Errand's record.** A single-writer record settles a competing write by keeping one
  side (`chooseRecord`), which could drop a withdrawal. Older builds would also reject the changed record whole.
- **Not among review's records,** which would put a merge approval among review's evidence.

**How the merge command takes it**

- **An input kind of its own, and not a member added to today's request.** Today's request is itself the evidence of an
  approval. A request that goes by a word must be unable to merge without one, and a separate kind makes that a matter
  of shape.
- **The target from the printed request, and not a lookup by the word's branch.** The merge act already identifies the
  pull request and refuses where it cannot. A second way to do so would be a fourth place that can disagree (project
  inbox `14115948`).
- **A `give` step printed at the ask, and not a list the command rebuilds later.** By then the log may hold an ending
  written after the ask was shown, and the word would wrongly list it. A session that loses the step writes no word,
  which is the safe side.

**The conditions**

- **Review's closure alone, and not a second reading of review's stored outcome.** The outcome's rule asks more of a
  response than any act does, and every attempt to restate review's rules here was wrong in some case. The cost is that
  a merge on a word can land while a hosted look's replies are unrecorded, as a merge can today (project inbox
  `c6f8af86`).
- **A project's settings, off by default, and not a person's own switch.** Giving the word is already the person's
  choice for each Errand. A project has to be able to rule the step out, and one that turns it on has to say what it
  excludes, because paths stopped 24 of the 70 recorded merges.
- **An ask for a missing host review, and not a halt.** Under the draft lock nothing requests the review the halt would
  wait for.

**What it rests on.** The conditions were replayed over the 70 recorded merges, with the path list and the size limit
fixed first. 37 merge with no ask. Paths stop 24 and size 2 more. Of the other seven, one had an answer other than yes
at an earlier ask, one had a correction committed with no ask, and five met an ask that gives no word after their last
one. The replay does not cover the overlap condition, which reads other checkouts as they stand; review's own answer,
since those merges predate the records it needs; or a change that is wrong yet passes its review and checks, which
today's merge ask does not catch either.

## Cross-cutting Considerations

**Authority.** This is a change to who is present when a merge lands, so every doubt resolves toward asking. An unknown
entry, a partial read or a changed setting never merges. The approval is a person's, in the session that asked. A
message from another session gives no word, as it gives no approval today.

**Privacy.** An entry holds a machine ID, which every stored change already names. It holds nothing the person said.

**Cost.**

- With the step off, and no entry in the log, `ask` reads the base branch's local copy of the settings and the log. It
  makes no fetch and no host call, and writes nothing.
- An Errand that uses it has one log: an entry for each ask, and each result that stops for the person, from the first
  offer on; one for each word, and two at its merge.
- At the merge: one pull, one read of the base's settings, one host read of the rules and one of the review verdict, and
  the overlap read with its fetch. The last grows with the work in flight and its checkouts.
- None of this runs at session start, in status or in a projection refresh.
- A log archives with its Errand, so commands that already read the names of finished work read one more for each such
  Errand: a file name and a format entry, about half of the 250 bytes `autonomy-levels` accepts for a granted Errand.
  That grows with a project's history, which `DEV-RULES.PROJECT.md` § Engineering Standards (Cost at scale) rules out,
  so it is an exception to that rule, on the terms that unit's D2.10 has, and the only one. A sync also reads those
  names again for each item closed elsewhere since the last one (`readSyncHistoryQuarters`). It does so today, and the
  log's own name being read with them is accepted too.
- What else a log adds is settled by measuring it, and no list here decides it. As that unit's measurement does, the
  cost test runs each command the rule names over finished Errands that hold a log and over the same ones without, for
  one set and for twice as many. It covers a save that looks another work item up by name, a refresh after one more
  close, a full rebuild, and a sync of two copies that have each closed several Errands. A read that loads more log
  content as finished Errands are added, or whose work grows faster than their number, is named in the test with its
  repair, and the test fails on one it does not name. The step is not switched on while the test names one. Two are
  known today, and neither repair is this design's: an archive quarter's list that is read again for each folder
  (project inbox `3f4ee1e2`), and a check before a write that loads every finished item's records to look one up by name
  (`createRefWriteViews`).

**The merge path's other change.** `host-policy-evidence` changes the same files. Neither design depends on the other,
and whichever lands second is fitted to what it finds:

- It is to stop comparing the host's policy fingerprint on today's path. The Method condition here still compares it.
- It is to have the merge act read checks and the host's verdict before it answers, and to turn some of today's refusals
  into retries that keep the approval. D7's rules for a word hold in either landing order. A `stop` from the merge act
  or the wait brings an ending. A result that waits, retries or completes brings none, even one that reports a missing
  required review. Until the draft lock is lifted, a refusal that is one of D8's failures asks, with the one exception
  D7 names, even where that design answers it with a retry, as it does for a failed check and a missing required review.
  Someone who approves at the merge ask has just seen the pull request. Nobody has looked since a word was given, so a
  word does not wait for those to clear.
- `act-ready / merge-given` then comes only after those reads, and "the path without a word" (D1) is whatever that path
  then is.
- The fields and next action this design adds to the merge act's answer (`errandMergeContinuation`) are additions, so
  neither order needs a rename.

**Testing.** The parser, the standing rule and each condition are unit-tested from recorded facts. The path rule is
tested with a literal `?`, and both path and size reads with a changed submodule under `diff.ignoreSubmodules=all`. The
merge command is driven end to end with the store's real refs and the tests' stand-in for the host. No other tier shows
that a merge was never sent.

**Rollout.**

1. This change lands with the step off. No project's behavior changes.
2. A later change turns it on in this repository, once the tests of Success Criteria 5 to 7 have passed and the cost
   test passes with no read named. Until then the project manager reruns the replay weekly as merges are added, and this
   design builds nothing for that.
3. That change names this repository's list, the one the replay used:
   `[*src/lib/store/*, *hooks*, *lock*, *migrat*, *schema*, *.github/workflows*, *DEV-RULES*, *release/*, *arc-checks*]`.
4. The default, the switch and the starting limit are looked at again with the count of the first 30 merges where a word
   could have been given (capture `41e9d70b`).

## Success Criteria

1. An Errand whose change gate gave the word merges with no further ask when every condition holds. Its log then holds
   the word, one act entry naming it with an ID or count for each condition, and a close entry naming the landing. The
   host is sent the word's head and method, and the test fails if either is dropped.
2. For each of D8's nine conditions, a test makes that one fail with the rest passing. The result's next action is
   `request-approval` and it names the condition, the merge is not sent, and the draft lock is not released. Method is
   tested both ways: a method that changed, and one the host no longer allows. Settings is also tested with
   `branch.base` naming a branch that is not the word's.
3. For each unread case in D7 and D8, the result is a halt that names the repair, the merge is not sent, and no ending
   is written. Once the repair is made, the same request merges where the word still stands (D6) and every condition
   passes. A repair that needs an ask ends the word (D4).
4. A `given-ahead` request with no standing word never sends a merge. The cases cover: no word; a word for another head,
   branch or base; an ending the word does not list, written before the word or after it; a word or ending of another
   clone or of a second identity in the same directory; a listed ending that is missing; a log that shows a grant, once
   a build can tell; and an entry of an unknown type. Where the result is an ask, it names which rule failed. A result
   that stops for the person, from the merge act, the wait for checks or the merge, and is followed by `ask --at other`,
   never leads back to `merge-given`. One that waits, retries or completes writes no ending.
5. Over the 70 recorded merges the built path, size and word conditions give the replay's verdicts: 37 pass, 24 stop on
   a path, 2 on size and 7 on the word. It is a suite test. It reads each change from Git. A committed table lists, for
   each merge, its merge commit; its asks in order, each with its kind, the head its answer left and whether that answer
   gave the word; and the verdict expected, with the condition that stops it. The table holds nothing anyone said.
6. On at least ten Errands reviewed since review began recording launches (#1664), most of them by a local source and at
   least three with findings, the conditions that can be read from records give the same verdicts as an independent
   reading, Review included. The set and both readings are recorded in the design unit's notes. No later fault is found
   among the merges that pass there or in criterion 5.
7. The overlap read is shown on work items built for the test: a clean read, an overlap at a local tip, at a remote tip
   and in uncommitted changes, an untracked file under `status.showUntrackedFiles=no`, an edit an index mark hides, a
   rename, a path Git quotes, another owner's work, and one case for each reason it can be `incomplete`.
8. Each of the three asks offers the word with its text where D3 holds, and gives the reason where it does not. A plain
   yes writes no word. A `give` run twice at one head leaves one word, and one run again at a later head writes nothing.
   Two that overlap, with a commit made between them, leave one word as well. A change gate offers nothing for
   uncommitted work over the limit or in a named path.
9. With the step off, an Errand run from its gate to its merge writes no log, even where `withdraw` is run, and makes no
   fetch and no host call that it does not make today.
10. The cost test that § Cross-cutting Considerations describes passes.
11. Every file an agent loads stays within `read-budget.json` with no limit raised, and a search of the shipped text
    finds no statement that a merge always takes its own ask. The new ADR reads Accepted, and ADR-051 points to it.

## Open Questions

None in the design. Left to the build: the module names, the exact wording of `offerText` and of each repair, and how
the check read carries the success fact of D8.

---
