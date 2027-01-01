# ADR-055: Let an Errand's Merge Be Approved Ahead

## Status

Accepted (2027-01-01)

Delivered with the change that completes `errand-merge-release`.

## Context

An Errand is a small change outside a design unit. Where the base branch takes changes only through pull requests, an
Errand stops for a person at least twice: before its first commit, and before its merge. The merge could only be
approved last, once review and checks had finished. An Errand that needed nothing more from anyone still waited for
someone to come back to it.

In this project's record the second answer changed nothing. All 72 recorded merge asks, over 70 pull requests, were
answered yes. No CI run on the base branch failed after those merges.

The merge still has to be a person's own decision. Only its time can move. When it moves, nobody is looking as the merge
goes out, so what a person would glance at has to be read by the CLI, at the commit that lands. The session that did the
work cannot be the judge of it.

ADR-054 says what a merge approval covers and when it ends. It assumes that the approver has just seen the pull request.
An approval given earlier needs its own terms.

### Alternatives considered

- **Let an agent or an autonomy setting supply the approval.** The merge would then have no person's decision behind it.
- **Carry the approval to a later commit whose content compares equal.** Comparing means composing a merge, and a host
  that lands by rebase can land another tree. In a trial a file that compared equal was deleted by the rebase. The carry
  would also have gained nothing: every recorded merge that meets the conditions landed at the commit its approval named.
- **Keep the approval on the Errand's own record.** When two copies of the repository change that record, the store keeps
  one side, which could drop a withdrawal. Older builds would reject the changed record whole.
- **Have each question point at the approval it ends.** It misses an approval its writer has not seen, and cannot name one
  not yet written. An approval that lists the questions it came after has neither gap.
- **Give each person a switch.** Approving ahead is already a choice made for each Errand. The project has to be able to
  rule it out and to say which paths it never covers.

## Decision

A merge still takes a person's explicit approval, and that approval is still never inferred. The person may give it
ahead, in two cases: for one Errand, at a question they are already answering, or together with their approval of a
queue, for the entries whose work was settled before it started. In both, the CLI checks the same conditions at the exact
head, and no condition is the session's to judge.

1. **Three questions can give it for an Errand:** the one before the first commit, the one about a review's findings, and
   the one about the author's own check. Each offers it as an answer of its own. A plain yes to the question never gives
   it.
2. **It covers one head.** It is given once the answer has been carried out, and binds the commit that leaves, the
   Errand's branch, the base branch, the merge method, the host's merge policy and the project's terms for such merges.
   It names no pull request, since one may not exist yet. Any later commit, a merge of the base included, leaves a head
   that has no approval. One given with a queue names no head, since none exists yet.
3. **It counts in one clone, until the person is asked anything else.** Each later question, and each result that stops
   for the person, is stored before it is shown and ends every approval that does not list it. Taking the approval back
   is stored the same way. An approval from another clone, or beside another clone's entries, does not count.
4. **It is an entry in the Errand's log in ARC's store.** The same log records each merge admitted on it, with an ID or
   a count for every condition, and the landing. Entries are added and never edited.
5. **Every condition passes only on a result the CLI read.**
    - The project's settings allow it and are those the person was shown.
    - The method and the host's merge policy are those the person was shown.
    - No changed path is on the project's excluded list, and the change is within its size limit.
    - ARC's review credits a complete pass and holds nothing against the merge. A person's decision to stop review
      without one does not count.
    - The base branch requires at least one check, all of them passed, and at least one ran and succeeded.
    - The host's review rule is met.
    - No other work in flight that this clone can see changes the same files.
6. **A condition that fails brings the ordinary merge question, and one that cannot be read brings a halt.** The halt
   keeps the approval and names the repair. An entry this build does not know, or a log it cannot read whole, is a halt
   too. A project can hold its pull requests as drafts, which the host won't merge. ARC lifts that hold only once every
   condition has passed and the admission is stored.
7. **The base branch's copy of the settings decides.** Whoever may merge there chooses whether the project uses this,
   which paths it excludes and how large such a change may be. No change can loosen them for its own merge. It ships off,
   and stays off until the project names its excluded paths.

ADR-054 still governs every other merge, and everything here that it covers and this record does not change. The
difference is deliberate: a policy that changed but still allows the method, a failed check and a missing required review
leave an ordinary approval in force, because its approver had just looked. Nobody has looked since an approval given
ahead, so each of them brings the question again.

## Consequences

### Positive

- An Errand that needs nothing more from anyone can land without waiting for someone to return. Of the 70 recorded
  merges, 37 meet the path, size and approval conditions and would have taken no second question.
- A person who is asked again is told which condition failed.
- The log shows what each such merge went by.
- A project that leaves it off sees no change.

### Negative

- A merge can land while nobody is looking, on an approval given before the final change existed. An answer to a review's
  findings covers fixes the person saw proposed and not made.
- Merging the base into the branch ends the approval, so an Errand that has to take in its base is asked about again. A
  host that requires a current branch or a review will seldom let one through.
- Each Errand that uses it leaves one more file name and format entry for commands that already list finished work. That
  grows with the project's history. It is the one exception accepted to the rule against such growth, and any further
  growth has to be repaired before the setting is turned on.
- It is not built for design units, for a base branch that requires no check, or for a clone that reads ARC's state from
  anywhere but its own publisher.

### Risks

- **The session relays the answer.** Nothing the CLI reads can show that a person spoke, as with every approval today.
  What the session commits between the answer and its record rides under it.
- **A question the log does not hold ends nothing.** A session can fail to store one, or another clone can ask without
  publishing it. The loss is a merge past an answer still owed.
- **A withdrawal can arrive too late.** One made elsewhere and not yet published, or made in the seconds while the merge
  is being sent, is not seen. The remedy is a revert.
- **An older build** neither records questions nor knows the approval, so an Errand should not run on one while an
  approval given ahead stands.
- **Work that another machine has not pushed** cannot be compared. It meets the change when it next takes in the base, as
  it does after any merge.
- **A change that is wrong but passes its review and checks** lands. The question at the merge did not catch these either.
