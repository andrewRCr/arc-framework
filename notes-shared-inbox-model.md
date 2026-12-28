# Notes: Shared-Inbox Model

`spec-shared-inbox-model.md` holds every rule and decision, with the alternatives it rejected and the limits it accepts.
These notes hold what it leaves out: why some parts took the shape they did, what was tried and measured, and what the
build needs to know.

## Why the design took this shape

### Parts that were cut back to one rule

Four parts were first written case by case, and each review of them found another missing case. Each now has one rule.

- **Checks between sessions.** Every write names the entries it decides about and checks every record it was decided from
  (D1.1), in place of a list of checks for each command. Two cases still had to be added: a removal names the entry that
  stays, and an entry edited after it moved is refused at the mark.
- **Dates.** Only a person's answer dates an entry. Queuing, short-listing and abandoning each set a date at some point
  in the design, and each date was an edit that could bring a started entry back.
- **Reused IDs.** An added entry always gets a new ID. Refusing an ID that a receipt already named needed exceptions.
- **Entries that an old edit brings back.** Following such an entry to where it is now does not work: with two people, a
  step can sit in the other person's inbox, which the search cannot read. The listing's mark is right for both, so the
  mark decides.

### Options set aside

- **Building in three separate landings.** The safe writes and the meanings of the places change the same commands.
- **Showing how many people have queued an entry.** A queue claims nothing, so a count would suggest a claim.
- **Dropping the notice of an entry that someone else declined.** It matters more now that declining is the default.
- **Moving receipt cleanup to another unit.** This design adds the receipts, so it also bounds them.
- **Taking a finished entry off the queue at close.** A close never writes the queue (D1.3). It reports the entry and
  passes over it.
- **One unit for all of it.** With several named queues and the sharing of a start, the plan came to about eight phases,
  more than one plan holds. Those parts are `errand-queue-lists`.

### Risks accepted beyond the spec's stated limits

- The last nine corrections to the specification and the task list had no independent review. The author reread both
  files whole after them. The serious causes found had fallen from six to four to one over the last three looks.
- When two clones have each started one entry, an abandon leaves it with the other Errand (`prepareReturnEntry`). So a
  removal that names the abandoned copy as the entry that stays still lands.
- A late edit carried after three moves around one Errand changes where an abandon returns the original.
- When two sessions' changes land in one write, a second write path can still read a list's long history once.
- A queue set reads every receipt once for each entry that is missing from its inbox (`findNamedEntry`). The other
  commands share one reading for the whole request.
- A list that passes 80% of its cap only in a pull's merge warns at its next write.

Two success criteria do not name their evidence. Tasks 5.7 and 6.4.b produce it.

## What was tried and measured

All of this was before the build, against the store as it was then.

- **Stale writes,** against the store's in-memory model. With another session writing between the check and the write, a
  queue set dropped a member the other kept, and a moved entry ended up with two homes. Observing the list refused both,
  and refused an unrelated capture too, which is why a command goes again.
- **A stale move with no check** can also land correctly, with both entries whole, because the store merges it. So only
  a race that must refuse has a test that fails without the check.
- **Opposite removals.** Two sessions that each removed the duplicate the other kept left the list empty.
- **A failed start.** When an edit brings the entry back during it, the return refuses, and so does an abandon, for want
  of a branch. Opening the Errand by its name alone succeeds.
- **A second start.** An entry that went through the project inbox into an open Errand could be started again from the
  personal inbox.
- **A comment left open** in one entry's text hid two of three entries from the listing.
- **Clearing `Hold`** left it in place when its bullet was missing or its value was on the next line. None of the 40
  entries held then was written that way.
- **Finding the primary checkout.** Where the Git directory is separate, Git lists that directory in place of the
  checkout.
- **Deleting receipts,** between two synced clones: an ordinary move deleted old receipts, and the deletions merged
  cleanly. The verbs that write a receipt may also remove one (`checkRefWriterRules`).
- **Lookups.** Listing all work took about 2.1 s, against 0.55 s for `arc inbox project`. There were 956 receipts
  after 22 days. Sending each entry through the project inbox adds about two for each entry, roughly 12,000 a year.
- **Reading the pool.** Of 199 held entries, about 17 were written as decisions, and about half of those had one
  defensible answer. Five pairs described one problem twice.
- **Unstarted units.** Of the 668 entries on their lists, 546 had arrived over 30 days earlier, and about 420 sat on
  planned P1 and P2 units, where `projectHorizonAdvisory` says nothing unless the unit is paused or parked.

## For the build

### How the build is reviewed

Review waits until the build is done, except at the stops below, because the tasks before verification follow the
specification closely. Builds are delegated where the work allows, and each one is reviewed, checked and committed by
the session that owns the unit.

- **Covers:** Phases 1 to 6. Each task is committed and closed by itself once its checks pass. It ends before Phase 7.
- **Stops that stay:**
    - Tasks that edit workflow, strategy or rule text wait until `review-orchestration-right-sizing` lands, because its
      last phase rewrites the same files. Then merge `main`, and take 4.5, 4.6, 5.3 to 5.7 and Phase 6. The Errand code
      does not wait: this branch holds that unit's pushed branch, so 3.2 to 3.5, 3.7, 4.4.b, 4.4.c and the rest of 5.2.b
      build on it. This unit cannot land before that one.
    - 5.6.a: raising a row of today's commands in `store-cli-counts.e2e.test.ts`.
    - 6.4.b: the Owner reads the drafted opening sentences before they are saved.
    - 6.4.c: deleting working-memory entry `a84df9d5`, and queuing the two entries that wait for a date.
    - the protocol's own stops: an unsettled design question, or a failed check with no in-scope fix.

### What later tasks need

- **5.2.b** is built but for the Errand commands. Each writes an inbox and drops the write's result: a start (task 3.2),
  an abandon (3.4.b) and a partial close (3.4.c). Each calls `fillingListWarnings` (`lib/store/filling-lists.ts`) with
  that result.
- **3.4.b's tests** also take the two cases of inbound entry `d12a933d`, where another clone's change arrives through the
  abandon's own pull: an entry that the plan never saw is returned, and an edited one comes back with its new text.
  Remove the entry when 3.4.b closes.
- **5.4.b:** `draft-design.md`'s readiness pass removes an inbound entry only after its edits are confirmed stored, and
  only while the entry's ID and version still match (#1607). A contract test holds both. `arc entry remove` has to keep
  them, and the test changes with it.
- **`routing-workflow-contract.test.ts`** runs commands as well as reading shipped text. Change each case with the task
  that changes the command it runs or the text it reads.

### How the store behaves

- Four store wrappers do not pass on `openWork`: `history-retry.ts`, the projection's preparation views,
  `removal-persist.ts` and `derived-locus-state-probe.ts`. A rule that runs behind one adds it there.
- A write that leaves a conflict makes two commits with the same `removals` and batch ID. A search counts one batch once.
- The removal record's schema does not require `kept` for a `duplicate`. The command refuses that. A kind or a field
  added to the record later is not readable by this build.

## Other units it touches

- **`review-orchestration-right-sizing`** changes the Errand open, close and abandon code that D1.4 also changes. This
  branch holds its pushed branch, so a later fix there to that code can mean changes here. Merging `main` once it lands
  brings in the rest.
- **`autonomy-levels`** agreed the stops in D2.8. State each by its condition, and keep the kind as a label, since the
  two units' terms are still being reconciled. The kinds are those in `spec-review-orchestration-right-sizing.md` §
  Ground rules. No level reaches housekeeping and none is planned. The records need no room for one: a sweep's
  transient identity is enough for a later grant to bind to.
- **`errand-queue-lists`** follows. A start already fetches in both modes, so that unit adds the publish, how a start
  shows under partial protection, and the warning for an entry with two homes.
- **`stalled-work-handover`** will let someone take over an Errand whose owner is away.
- **`operational-state-docs`** owns the entry format that this adds fields to.
- **`nudge-offer-evaluation`** owns the rule for unprompted offers. Reviews rely on the session-start offer, so
  removing it needs a replacement. Entry `3427626d` on that unit's list says so.
- **`cutover-in-repo-removal`** takes the two older paths this leaves alone: matching an entry by title, and removal by
  title where state is kept in checkout files. Entry `74520261` on its list covers the first.
- **`query-cache`** owns a field index, **`external-pm-composition`** decides about tracker adapters, and
  **`errand-launchpads`** provides checkouts for sessions side by side.

## For ADR-053

- ADR-016 and ADR-018 govern when commits and pushes follow an approval. The change to `drain-inbox.md` § 3 touches
  neither.
- An earlier design kept "hold" as a near-term commitment, with a nudge after two triages. In use the flag came to mean
  everything else, so it is retired.
- External practice, from one search that was not verified independently:
    - [Linear][linear-triage] captures into a shared triage state, then accepts, declines, merges or snoozes.
    - [VS Code][vscode-triage] keeps candidates apart from the accepted backlog, and expires those without support.
    - [Shape Up][shape-up] lets unchosen work lapse. [GTD][gtd-review] reviews it periodically.
    - A [study of four Eclipse systems][eclipse-bugs] found that 10 to 17% of the bugs eventually fixed took over six
      months.
    - [Zulip][zulip-claims] treats a claim as inactive after two weeks without a pull request update.
    - No evidence was found for an ideal pool size, short-list length or review period.

## For the guidance

- Cite an entry by its ID, not by the inbox it sits in, so that a move does not break the reference.
- Someone leaving a project for good runs housekeeping first, because nobody else sees their personal inbox.

---

[linear-triage]: https://linear.app/docs/triage
[vscode-triage]: https://github.com/microsoft/vscode/wiki/Automated-Issue-Triaging
[shape-up]: https://basecamp.com/shapeup/2.1-chapter-07
[gtd-review]: https://gettingthingsdone.com/wp-content/uploads/2014/10/Weekly_review.pdf
[eclipse-bugs]: https://users.ece.utexas.edu/~perry/work/papers/1402-RS-wcre.pdf
[zulip-claims]: https://github.com/zulip/zulip/blob/main/CONTRIBUTING.md
