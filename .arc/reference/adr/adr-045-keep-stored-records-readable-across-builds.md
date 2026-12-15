# ADR-045: Keep Stored Records Readable Across Builds

## Status

Accepted (2026-12-15)

Delivered with the removal of the frontline review lane, the rule's first application.

Landing order: the frontline lane's removal (`frontline-lane-removal`) first, then `review-orchestration-right-sizing`,
then `delivery-rebuild-continuity`'s D12.

Two notices go out at merges. At `review-orchestration-right-sizing`'s merge, live sessions are asked to finish or
cancel pending review operations before they merge `main`. At the merge of a change that adds to a claims kind, live
sessions are told to merge `main`, since one person's checkouts read their claims on different builds.

`project-manager.ARC` checks the storage-coupling register's rows for the two conditions under which the rule is looked
at again.

## Context

ARC keeps operational and planning state in a store held in the repository's own refs, which every checkout of a clone
shares, and keeps machine-local state in the Git common directory, which every worktree of a clone shares. Each checkout
runs its own build of the CLI. Builds of different ages therefore read and write the same records: a worktree that has
not merged `main` runs an older build beside one that has.

Some of those records are suspended work rather than data. A stored review record holds requests that are replayed as
command input, saved next actions, replay tokens, and a routing requirement that is compared with fresh routing. An
integration checkpoint saves a settlement plan that a later command reads back and re-digests. A newer build that cannot
parse such a record cannot resume the work it holds, and the work is lost or has to be redone. Other records are
history: archived reviews, metas, drafts, specs, task lists and inboxes are read at saved points in history, which no
rewrite at the tip changes.

The store carries a format number, but nothing reads it to select a parser, and there is no version boundary at which
every checkout moves together. A reset of review state would have to change the store, the Git common directory, saved
checkpoints, pins and every other clone as one act. The project's standing rule for development-only state is to clear
or regenerate it rather than migrate it; that suits state a build can rebuild, but not work in progress or history.

Records are found by path before they are parsed. A path is decoded to a key before anything else is known about a
record (`keyAtPath`), and a listing reports a path that no registered kind admits as malformed (`decodeCapturedEntry`).
An older build's sweep of local review sources releases a pin whose in-flight record it cannot find
(`sweepLocalReviewSources`), which costs another worktree its review.

The frontline review lane, an optional advisory review before publication, is the first feature removed under these
conditions. Its records sit beside the standard lane's in the same kinds, and the standard lane's own requests carry a
frontline flag and can carry frontline routing reasons.

### Alternatives considered

- **A version boundary with a reset of review state.** Almost no live record needs one, and a reset discards reviews
  that can carry on. It would have to change the store, the Git common directory, checkpoints, pins and other clones
  together.
- **Narrowing the schemas outright, landing when no review is in progress.** The readers and writers of these records
  have no closed list. A branch's own review runs the new parsers before it lands, lifecycle commands outside review
  read the same records, and an archived unit with an open pull request still reads its own.
- **Keeping a removed feature's own schemas as the stored readers.** For the frontline lane they pull seven lane
  modules, 943 lines, into the stored kinds, to re-check digests on records that nothing acts on.
- **One schema for stored and live input, tolerant or strict.** Tolerant everywhere, a live request could name a lane
  that does not exist. Strict everywhere, stored evidence and saved checkpoints stop parsing.
- **Dropping the request flag `frontlineActive`, or leaving it out of new records.** Either changes what digests and
  exact comparisons cover, for one build or the other. With the flag left out of a new record, the older build's
  checkpoint reader and its evidence-advance check refused the record; written as `false`, both accepted it.
- **Carrying the routing reason `frontline-inactive` into fresh routing.** That needs a rule for which record holds the
  reason, across reservations, operations and outcomes. Ignoring it only where two routings are compared does not end
  there: the reason is also inside the request an approval is replayed with, and inside the one a hosted request's lock
  is taken on.

## Decision

We will keep reading what older builds wrote to stored machine records that hold work in progress or history. What a
build can regenerate is still cleared and rebuilt.

### The rule

1. **A change keeps reading what older builds wrote.** The kind's own parser accepts the older shape and tells shapes
   apart by content, such as a binding's `kind` or an in-content `schemaVersion`, as `decodeReviewIntegrationBoundary`
   does. The store's format number never selects a parser, and no change raises it under this rule.
2. **What a change cannot keep reading becomes a new kind.** The old kind stays registered, so its stored paths stay
   admitted and no listing reports them as malformed (`decodeCapturedEntry`). Nothing resumes work from its records;
   they are still read as history and still count. The new kind's path pattern and every existing pattern match none of
   each other's paths, because a path is decoded to a key before anything else is known about a record (`keyAtPath`).
   The change that adds the kind decides how its identities relate to the old ones.
3. **An in-flight record that a pin depends on never moves, changes its name or becomes a new kind.** An older build's
   sweep releases a pin whose in-flight record it cannot find (`sweepLocalReviewSources`), which would cost another
   worktree its review. Cleanup never reads "cannot read" as "missing" (`parseCleanupRecord`).
4. **Claims only gain, and authored records stay readable.** Claims hold by presence. Metas, drafts, specs, task lists
   and inboxes are read at saved points in history, which a rewrite at the tip does not change.
5. **A strong default, not an invariant.** The code's owner may let a change drop an old reader, or move an in-flight
   record that no pin depends on, when the change names who still holds such records and what they lose.

### Additions and older builds

Additions may land. An older build that meets a newer record stops where it parses it, as it does today, until its
checkout merges `main`. One lookup has no such guard and finds no match instead: an exact claim lookup (`storedClaimId`)
reads a newer claim it cannot parse as not its own. What a stop costs an older build is stated and owned by each change
that adds a shape or kind, in this rule's row in the storage-coupling register, the project's list of mechanisms coupled
to how state is stored. The first change that adds a kind brings, before its first write, a way back for a checkout
whose projection an abandoned writer has frozen. Nothing waits for a version boundary.

A change to a stored format says so at its opening and adds a row to the storage-coupling register for each shape it
keeps or kind it replaces.

### When the rule is looked at again

The rule is reconsidered when a change can neither keep reading a shape nor use a new kind, or when the kept readers
pass about 500 lines.

### First application: the frontline lane's records

Removing the frontline lane writes no shape or kind an older build cannot read. It applies the rule in four ways.

- **Tolerant stored readers, strict live input.** The schemas that stored records and live commands share keep accepting
  the lane's shapes; where a command reads its input, it uses a narrower form that admits the standard lane only. A
  tolerant frontline shape keeps its fields and values. The checks that need the lane's own modules go, and every other
  check the older reader made stays. Shapes that exist only for the lane are gathered in one module beside the review
  kinds, which imports no other review module. A tolerant shape never counts as standard-lane evidence: an outcome still
  requires exactly one source binding, and the lane `frontline`, the `frontline` binding and the source kind `frontline`
  occur together or not at all. Stored frontline outcomes never block a new standard one while they read and hold no
  unresolved conflict, and nothing on the new build acts on a frontline record.
- **The request flag `frontlineActive`.** It stays in the stored and the live request schema, optional and `false` by
  default, and no decision reads it. A newly composed request says `false`, a stored request keeps its value through
  every update, and the two replay comparisons of a stored request with a submitted one leave it out. Both builds then
  read and advance each other's evidence, and a saved checkpoint keeps its digest.
- **The routing reason `frontline-inactive`.** It and the lane's other routing reasons stay readable and are no longer
  produced. A review bound to one no longer matches fresh routing and meets the existing mismatch refusals, with their
  existing remedies; it is finished on the version that started it.
- **Saved continuations.** A replay token decodes as stored; resuming from it drops its frontline part and keeps the
  rest. A stored boundary's saved action that names the lane's command or a frontline response source is read as stored
  and not rewritten, while the live results that carry boundary content admit the standard lane only.

## Consequences

### Positive

- Work in progress survives an upgrade at the cost any newer build has today, without a reset of review state or a
  coordinated move of every checkout and clone.
- History stays readable at every saved point.
- Additions need no version boundary; each states its own cost to older builds where the register collects it.
- Tolerance is confined to records already in the store, the Git common directory or a saved checkpoint, while live
  input gets narrower.

### Negative

- Source does not become free of a removed feature: the kept readers stay until a change removes them under rule 5, and
  may stay for good.
- There is no general way to retire an old format of a machine record.
- An older build that meets a newer record stops until its checkout merges `main`, and one exact claim lookup reads a
  newer claim as not its own.
- A review bound to routing the new build no longer produces, such as one started where the frontline method was off,
  meets the mismatch refusals and is finished on the older version, or takes one wider pass.

### Risks

- Kept readers accumulate. The 500-line review condition and the register's rows bound that by judgment, not by a check.
- Tolerant readers are a trust surface: a loosely read record must never satisfy a live obligation. For the frontline
  lane, the source-binding rule and the rule that nothing acts on a frontline record hold that boundary; each later
  application states its own.
