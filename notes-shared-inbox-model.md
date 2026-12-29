# Notes: Shared-Inbox Model

`spec-shared-inbox-model.md` holds every rule and decision, with the alternatives it rejected and the limits it accepts.
These notes hold what it leaves out: why some parts took the shape they did, what was tried and measured, how the
result behaves at its edges, and what other work it touches.

- [Why the design took this shape](#why-the-design-took-this-shape)
    - [Parts that were cut back to one rule](#parts-that-were-cut-back-to-one-rule)
    - [Options set aside](#options-set-aside)
    - [Choices made in the build](#choices-made-in-the-build)
- [Known limits](#known-limits)
- [What was tried and measured](#what-was-tried-and-measured)
    - [Before the build](#before-the-build)
    - [After the build](#after-the-build)
- [How the store behaves](#how-the-store-behaves)
- [Outside practice](#outside-practice)
- [Other units it touches](#other-units-it-touches)

## Why the design took this shape

### Parts that were cut back to one rule

Four parts were first written case by case, and each review of them found another missing case. Each now has one rule.

- **Checks between sessions.** Every write names the entries it decides about and checks every record it was decided
  from (D1.1), in place of a list of checks for each command. Two cases still had to be added: a removal names the entry
  that stays, and an entry edited after it moved is refused at the mark.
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

### Choices made in the build

- **A late edit that only adds text is carried without asking.** One that changes or drops text goes in the ask.
- **A fold always goes in the ask,** even when its unit is clear, because it changes that unit's design.
- **Reviews and moves write what a person decided at once.** An answer about an entry that stays is an edit with
  `--decided`, so a decision is recorded even when nothing else about the entry changes.
- **`run-errand.md` states each rule once.** The new steps took it past the size one read can hold, so repeated text
  went.

## Known limits

These go beyond the limits the specification states.

- When two clones have each started one entry, an abandon leaves it with the other Errand (`prepareReturnEntry`). So a
  removal that names the abandoned copy as the entry that stays still lands.
- A late edit carried after three moves around one Errand changes where an abandon returns the original.
- When two sessions' changes land in one write, a second write path can still read a list's long history once.
- A queue set reads every receipt once for each entry that is missing from its inbox (`findNamedEntry`). The other
  commands share one reading for the whole request.
- A list that passes 80% of its cap only in a pull's merge warns at its next write.
- A partial Errand's close removes the entry before it frees the checkout. When the second step fails, a retry reports
  the entry as absent.
- An older build resets `Created` when it moves an entry. It keeps the other new fields as ordinary lines.

## What was tried and measured

### Before the build

All of this was against the store as it was then.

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

### After the build

- **This repository's pool.** `arc inbox project` takes about 0.9 s with 178 entries, 45 of them with a wait.
- **Growth.** The view, an offer, a move and the triage read each do the same work in a project with more finished
  units. The first finished unit adds one directory read, once.
- **The build before this one,** against lists this one wrote, lists, moves and starts entries. When it carries a late
  edit, it copies the new fields and keeps the destination's `Created`.
- **Review dates in this repository.** Of its 178 entries, 161 come due for review in March 2027, because many share the
  day they were last held.

## How the store behaves

- Four store wrappers do not pass on `openWork`: `history-retry.ts`, the projection's preparation views,
  `removal-persist.ts` and `derived-locus-state-probe.ts`. A rule that runs behind one adds it there.
- A write that leaves a conflict makes two commits with the same `removals` and batch ID. A search counts one batch
  once.
- The removal record's schema does not require `kept` for a `duplicate`. The command refuses that. A kind or a field
  added to the record later is not readable by this build.

## Outside practice

One search, not verified independently. No evidence was found for an ideal pool size, short-list length or review
period.

- [Linear][linear-triage] captures into a shared triage state, then accepts, declines, merges or snoozes.
- [VS Code][vscode-triage] keeps candidates apart from the accepted backlog, and expires those without support.
- [Shape Up][shape-up] lets unchosen work lapse. [GTD][gtd-review] reviews it periodically.
- A [study of four Eclipse systems][eclipse-bugs] found that 10 to 17% of the bugs eventually fixed took over six
  months.
- [Zulip][zulip-claims] treats a claim as inactive after two weeks without a pull request update.

## Other units it touches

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

---

[linear-triage]: https://linear.app/docs/triage
[vscode-triage]: https://github.com/microsoft/vscode/wiki/Automated-Issue-Triaging
[shape-up]: https://basecamp.com/shapeup/2.1-chapter-07
[gtd-review]: https://gettingthingsdone.com/wp-content/uploads/2014/10/Weekly_review.pdf
[eclipse-bugs]: https://users.ece.utexas.edu/~perry/work/papers/1402-RS-wcre.pdf
[zulip-claims]: https://github.com/zulip/zulip/blob/main/CONTRIBUTING.md
