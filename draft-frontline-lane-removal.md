# Draft: frontline-lane-removal

- **Origin:** [internal] — extracted from `local-review-default` on 2026-12-08, by the Owner's decision after three
  design review loops there (3:13 pm CT).
- **Purpose:** Remove the frontline review lane outright, behind a version boundary for stored review state, so that no
  CLI build resumes review state written in another format.
    - **Amended 2026-12-09** (the Owner's decision of 2026-12-08, 3:28 pm CT, relayed by `project-manager.ARC`): the
      boundary is designed for stored state generally, so that `delivery-rebuild-continuity`'s Candidate deletion and
      `review-orchestration-right-sizing`'s shape changes go behind it instead of each designing its own crossing.
    - **Changed 2026-12-10** (the Owner, 8:13 am CT: "I do agree - A; it sounds like the vast bulk of the intent is
      still fulfilled here to me"): remove the frontline review lane, keeping older stored records readable, so that a
      review in progress carries on through the upgrade. Cut: the version boundary, for review state and for stored
      state generally (What the change cut).
- **State:** Draft — amended after its fifth design review and that review's fix check (the Owner, 2026-12-10, 12:15 and
  12:51 pm CT).
- **Created:** 2026-12-08

---

## Grooming Status

- **Readiness:** ready by the author's readiness, proportionality and grounding checks (2026-12-10). The Owner ended the
  design reviews at 12:51 pm CT with the last fixes unreviewed; the spec's own review reads them.
- **Depth and Class:** depth `high`; `Heavy` holds on scale, for the review gate's surface the removal has to navigate.
- **Boundary fit:** stays one work unit. The forecast, about 17,000–20,000 changed lines, is past the project's
  10,000-line mark, so the call is the Owner's: one unit, because most of its lines are whole-file deletions a reviewer
  confirms by listing the files, and the edits around them carry one design (2026-12-09, 9:45 am CT). The extraction of
  `store-format-boundary` (7:56 am CT) lapsed with the boundary.
- **Resolved:**
    - The lane is removed ("frontline removal = decided, not a lean any longer", the Owner, 2026-12-08, 11:15 am CT).
    - Older stored records stay readable; no version boundary and no reset (the Owner, 2026-12-10, 8:13 am CT).
    - The lane field, the removed config keys, the `outcomes` namespace's files and records one person's checkouts share
      (the Owner, 2026-12-09, 7:49 am CT; Details decided).
    - The removal adds nothing that handles leftover frontline work: no live unit has any, and each is checked before
      the merge. The old flag stays in the format and is ignored; a new request says `false`, and a stored one keeps its
      value. A review started where the frontline method was off may have to be finished on the old build (the Owner,
      2026-12-10, 12:15 pm CT: "ok, agreed", changing what was decided at 11:34 am CT).
    - Records that hold work in progress or history stay readable, while what a build can regenerate is still cleared
      (the Owner, 2026-12-10, 10:37 am CT).
- **Open:** none; detail under settled rules is carried to the spec with its reasons.
- **Next:** `create-spec`. `project-manager.ARC` checked what goes to other units and had no objection (2026-12-10).

## Problem

The frontline lane no longer fits as a core-path concept. Without a hosted pass after publication it is one more pass,
at most a slot for another model, and `local-review-default` makes local review the default with hosted review an
opt-in. The lane's removal was planned there as mostly deletion. Four design review looks showed it is not.

**The root problem.** Two facts about stored state, which every look met from a different side:

- **Stored review records are suspended work, not data.** They hold requests replayed as command input
  (`createLineageReviewComposer` copies `responsePolicyRequest` into its settlement action), saved next actions and
  replay tokens, and a requirement identity hashed over routing reasons. A newer CLI has to resume them, not only parse
  them.
- **The store has no version boundary.** Each checkout runs its own CLI build against one shared store, and each
  worktree of a clone shares one Git common directory. Some readers cross owners
  (`createNativeLocalSourceSweepRecords`), and nothing retires a unit's review state.

Any change that takes something away from a stored shape meets both: this unit's deletion,
`review-orchestration-right-sizing`'s record changes (its D1.17), `planning-review-records`' changes, split from it on
2026-12-09, and `delivery-rebuild-continuity`'s removal of the Candidate. The cause holds after the first public release
too, since several builds against one store is any team's normal case.

**What was measured on 2026-12-10,** which the change of purpose rests on:

- **Who holds old records.** Two items in the store's live work refs held code review records, both Errands. Their only
  frontline traces were the `frontlineActive` flag and one `lane-skip` decision. The last frontline outcome ended on
  2026-12-02, and the clone held no delivery plan.
- **What the records hold.** Of 490 stored outcomes, evidence records, decisions and integration boundaries, live and
  archived, every standard-lane record held at most `frontlineActive`. Only the frontline lane's own records held more:
  15 outcomes, 8 evidence records and 19 decisions.

**Success signal in force** (the Owner, 2026-12-10: 8:39, 10:37 and 11:34 am CT, "yes, agreed" each time, and 12:15 pm
CT, "ok, agreed"):

- `arc review frontline` and the frontline settings no longer exist. Shipped content no longer names the lane. Source
  and tests name it only to read older records or to keep new ones readable by older builds.
- A standard review in progress carries on at the cost any newer build has today. If the project had the lane off, the
  review may have to be finished on the old build.
- Every stored review record and in-flight record that a build from before the change reads, the new build reads to the
  same values. A build from before the change reads the standard-lane records the new build writes.
- Before this unit merges, every live unit is checked for frontline findings, responses, saved steps and records made
  with the lane off. Anything found goes to the Owner. Later findings are neither listed nor blocking.

The earlier wordings follow, oldest first, kept as the record of what was agreed. The last change (12:15 pm CT) replaced
the second point of 10:37 am CT and the fourth of 11:34 am CT.

**Success signal.** `arc review frontline` and the frontline settings no longer exist, and source, tests and shipped
content no longer name the lane. A unit that crosses the boundary in the middle of its review reaches
`candidate-publish-ready` again by attesting and reviewing on the new build, with no hand edit of a record.

**Success signal, changed 2026-12-10** (the Owner, 8:13 am CT; this signal agreed 8:39 am CT, "yes, agreed"):

- `arc review frontline` and the frontline settings no longer exist. Shipped content no longer names the lane. Source
  and tests name it only where they read, or close, what older builds stored.
- A standard review in progress when its checkout takes the new build carries on there, with no new attestation, no
  repeated review and no hand edit of a record.
- Every stored review record and in-flight record that a build from before the change reads, the new build reads to the
  same values, apart from the dropped `frontlineActive`. A build from before the change reads the standard-lane records
  the new build writes.
- A unit with unfinished frontline findings stops, naming them, and goes on once the person's decision to close them is
  recorded.

**Success signal, amended 2026-12-10** after the fourth design review (the Owner, 10:37 am CT: "yes, agreed"), replacing
the second and fourth points above:

- A standard review in progress when its checkout takes the new build carries on there, with no new attestation, no
  repeated review and no hand edit of a record, as long as the change under review has not moved. Merging `main` costs
  what it does today.
- A unit with any frontline findings stops, naming them, and goes on once the person's decision to close the lane for it
  is recorded.

**Success signal, amended 2026-12-10** after that review's fix check (the Owner, 11:34 am CT: "yes, agreed"), replacing
the first and third points of 8:39 am CT and the fourth of 10:37 am CT:

- `arc review frontline` and the frontline settings no longer exist. Shipped content no longer names the lane. Source
  and tests name it only to read older records or to keep new ones readable by older builds.
- Every stored review record and in-flight record that a build from before the change reads, the new build reads to the
  same values. A build from before the change reads the standard-lane records the new build writes.
- A unit's review status lists any frontline findings it has on record, and they do not stop it. Every live unit is
  checked for them before this unit merges.

**Success signal for the boundary** (added 2026-12-09 with the wider scope; cut 2026-12-10 with the boundary, kept as
the record of what was agreed):

- On the boundary's build, before any kind is raised, every record in this repository's store reads as it did, the 2026
  Q4 archive's review records among them.
- With a kind raised, its older records read as absent with no diagnostic, and a write at an absent record's key, a
  create-only kind's included, succeeds.
- A boundary build that meets another owner's newer record leaves it out of what it only shows, keeps what it holds (the
  sweep keeps the pin), and names a newer build in its remedy; a build from before the boundary fails closed on it.
- After the deletion, lifecycle commands on archived units and on a unit that crossed mid-review run without a store
  diagnostic.
- Amended 2026-12-09 after the first design review (the Owner, 8:36 am CT): a raise of any code review kind retires the
  whole review family with it, so a unit that crossed mid-review finds no Candidate and attests a new root; and a
  holding record in an older format still counts as held by the reads that guard its hold, so no pin is released and no
  claim taken while its holder lives.
- Amended again after the second design review (the Owner, 9:45 am CT), replacing the amendment above: no older record
  reads as silently absent. A command that only shows records leaves an older one out and says so; a command that acts
  on a unit's older review state stops with a refusal naming the record and the reset, and after the reset the unit
  attests a new root and runs. No pin is released and no claim taken while a record the build cannot read holds it.

## Design

### What the change cut

Every cut from the purpose and success signal as approved, with what is lost and where it goes:

- **The version boundary and its reset (2026-12-10).** What is lost: A general way to retire an old format of a machine
  record. Where it goes: `project-manager.ARC` checks the need at each drain (When retirement is needed).
- **"Source and tests no longer name the lane" (2026-12-10).** What is lost: A clean source: what keeps old records
  readable stays, estimated under 100 lines. Where it goes: `cutover-in-repo-removal` (inbound `35f3f59c`), with no
  date; it may stay for good.
- **The boundary on state kept on the branch (2026-12-09, 8:36 am CT).** What is lost: Nothing further: it went with the
  boundary. Where it goes: `cutover-in-repo-removal` removes that arm.
- **"No repeated review" when the change under review has moved (2026-12-10, 10:37 am CT).** In this repository a
  checkout takes the new build by merging `main`, which moves the change, as any merge of `main` does today. Two parts:
    - **A finished review.** What is lost: It can need a repeat after the merge. Where it goes:
      `review-orchestration-right-sizing`, whose spec carries a concluded read across a merge of `main` that leaves the
      change as it was read (its D1.3 and D1.4). It lands after this unit, so it does not help at this unit's own
      landing.
    - **A review still running when the change moves.** What is lost: One repeated review, since the read's target is
      stale (`local-attest-command.ts` confirms the exact target). Where it goes: Nowhere; it is an accepted limit, and
      right-sizing's D1.4 keeps it. At this unit's merge `project-manager.ARC` asks live sessions to finish or cancel a
      running review before they merge `main`.
- **The stop on unfinished frontline findings (2026-12-10, 11:34 am CT).** What is lost: Frontline findings that appear
  on a unit after the check before this unit's merge do not block that unit's merge. Where it goes: Nowhere, and it does
  not come back. Why: no live unit has any, and a stop that holds needs a check on at least four merge paths and a
  permanent command (Turned down).
- **Leftover frontline work counted as done, and frontline findings listed in review status (2026-12-10, 12:15 pm CT).**
  Both were decided at 11:34 am CT. What is lost: A finding that appears after that check is not shown either, and a
  unit with leftover frontline work may have to finish on the old build. Where it goes: Nowhere, and it does not come
  back. Why: no live unit has any such work.
- **Carrying on a review started where the frontline method was off (2026-12-10, 12:15 pm CT).** That is the shipped
  default. What is lost: Such a review may have to be finished on the old build. Where it goes: Nowhere, and it does not
  come back. Why: no review record a checkout still uses was made that way.

- **Repair of a frontline producer's competing approved roots on the new build (2026-12-10, 3:04 pm CT).** What is lost:
  `arc store repair-review-roots` refuses a frontline producer on the new build. Where it goes: the older version does
  the repair.
- **What the new build promises about a frontline producer's selection (2026-12-11, 10:21 am CT).** This takes back the
  return the cut above stated, that a selector the older version wrote still binds on the new build. What is lost: the
  new build reads such a selector as stored and grants nothing from it, and a frontline producer with competing
  approved roots and no selector stops its unit with the shared error below. Where it goes: Nowhere; the unit is
  finished on the older build.
- **Handling for each place where surviving code meets leftover frontline work (2026-12-11, 10:21 am CT).** What is
  lost: a message and a test for each command. One shared error stops each, naming the older version. Where it goes:
  Nowhere.
- **The way back for a review started where the frontline method was off (2026-12-11, 10:21 am CT).** What is lost: a
  refusal that names the older version. Such a review meets today's mismatch refusals and is finished on the older
  version. Where it goes: Nowhere.
- **Rewriting saved frontline steps in status output (2026-12-11, 10:21 am CT).** What is lost: a status read of a saved
  frontline step shows it as stored, or fails where the result is validated. Where it goes: Nowhere; the check before
  the merge decodes replay tokens and saved actions and takes anything found to the Owner.
- **Reading store refs held only at `origin` (2026-12-11, 10:21 am CT).** What is lost: the check before the merge
  names refs `origin` holds and this clone does not, without reading them. Where it goes: Nowhere.

Every cut from the stop on unfinished frontline findings on rests on nobody installing ARC before this unit lands, and
the five of 2026-12-11 also on there being no other clone (the Owner, 8:52 am CT: "there are no other clones of this
repo, no other installations at all"). `project-manager.ARC` watches both, and returns these cuts to the Owner if either
changes. After the landing, only an old build can still make a frontline finding, such as a
restored checkout, and only another clone can sync one late.

### Stored records stay readable

Decided by the Owner, 2026-12-10, 8:13 am CT. The rule covers this unit's deletion and every later change to a stored
machine record that holds work in progress or history. What a build can regenerate is still cleared and rebuilt, as
`DEV-RULES.PROJECT` § Engineering Standards says of development state (the Owner, 10:37 am CT). This work adds a
sentence there that draws that line.

1. **A change keeps reading what older builds wrote.** The kind's own parser accepts the older shape and tells shapes
   apart by content, such as a binding's `kind` or an in-content `schemaVersion`, as `decodeReviewIntegrationBoundary`
   does today. The store's format number (`formats`, stamped by `applyMutation`) never selects a parser, so a reused or
   mispaired number cannot cause a misreading, and no unit raises it under this rule.
2. **What a change cannot keep reading becomes a new kind.** The old kind stays registered, so its stored paths stay
   admitted and no listing reports them as malformed (`decodeCapturedEntry`). Nothing resumes work from its records;
   they are still read as history and still count. How a new kind's own identities relate to them, such as the number of
   its first record, is decided by the unit that adds the kind. The new kind's stored paths are ones that no existing
   kind's pattern matches, and no new pattern matches an existing path, because the stored path is decoded to a key
   before anything else is known about a record (`keyAtPath`).
3. **An in-flight record that a pin depends on never moves, changes its name or becomes a new kind.** An older build's
   sweep releases a pin whose in-flight record it cannot find, as an orphan (`sweepLocalReviewSources`), which would
   cost another worktree its review in progress. Cleanup never reads "cannot read" as "missing": a pinned record the
   sweep cannot parse stops it before it releases anything, as today (`parseCleanupRecord`). Other in-flight records
   stay where they are by default, under rule 5.
4. **Claims only gain, and authored records stay readable.** Claims hold by presence and exclude by member
   (`groomClaimTransform`). Metas, drafts, specs, task lists and inboxes are read at saved points in history
   (`restate-store.ts`, `task-list-evidence.ts`), which a rewrite at the tip does not change, so every format an
   authored kind has used stays readable.
5. **A strong default, not an invariant.** The override is the code owner's: a change may drop an old reader, or move an
   in-flight record that no pin depends on, when it names who still holds such records and what they lose.

**When retirement is needed.** `project-manager.ARC` checks at each drain, from the rows that each change keeping an old
shape or replacing a kind adds to the `state-storage` register. It returns to the Owner when a change can neither keep
reading the old shape nor use a new kind, or when the kept readers pass about 500 lines.

**An older build that meets a newer record** stops, as it does today. This unit writes no shape or kind that an older
build cannot read. What that stop costs belongs to the changes that do, and is stated in this rule's row in the
`state-storage` register. The first unit to add a kind brings the way back for a checkout whose projection an abandoned
writer has frozen, before its first write. `planning-review-records` and `chunk-scope-binding`, which plan new kinds,
each have this as an inbound entry. One limit stays here, for records a person's checkouts share:

- **Stated limit: a newer claim.** Claim discovery counts a claim it cannot parse as missed, and the locus checks refuse
  an incomplete inventory, but an exact claim lookup reads the claim without that guard (`storedClaimId` in
  `lookup-claims.ts`) and can find no match. Loss: an older checkout can read a newer claim as not its own. Frequency:
  only one person's checkouts on different builds, once a claims kind gains a shape; none does today. Route to closing:
  `stub-mint-to-launch`, the first unit to add to a claims kind, decides how that lookup treats a claim it cannot parse.

### What the removal keeps reading

The standard lane's records keep their exact form. The frontline lane's records stay readable, and nothing acts on them.

- **The standard lane's records keep their exact form.**
    - **The flag `frontlineActive` stays in a policy request's schema as it is:** optional on input and `false` by
      default. A newly composed request says `false`. A stored request keeps its value, also when its record is updated.
      Most updates are refused if the value changes (`isReviewEvidenceAdvance`); the one that is not, where `arc review
      respond` completes a pending policy projection, keeps the stored value too. No decision reads the flag. So both
      builds read and advance each other's `review/evidence`, and a saved checkpoint's settlement plan keeps its digest
      (`digestComposition`). Two places compare a stored request with a fresh one, the ordinary and the successor replay
      in `respond-command.ts`; they leave the flag out, since a stored request can say `true`.
    - **The routing reason `frontline-inactive` stays readable, and new routing no longer produces it.** A review
      started where the frontline method was off carries it, so it no longer matches a fresh routing, and the commands
      that compare the two refuse as they do today: `arc review pre-publication` on a finished review and `arc review
      local prepare` for an extra pass (`ReviewProducerPolicyMismatchError`), `arc review local prepare` on a unit with
      a reserved review (`assertReservedLocalObligation`), and a replayed `arc review respond`.
    - **What those refusals say.** Where the stored side has that reason, the remedy is to finish the review on the ARC
      version that started it and then go on with the new one. For a work unit, that is until `arc review
      pre-publication`, rerun there with the judgments it was first given, reports `candidate-publish-ready`; a
      Candidate already there needs no rerun. An Errand has no such step: its response is finished there, up to its
      settled review. Today's remedy at pre-publication (`routingMismatchCorrection`) says to prepare a fresh review,
      which prepare answers with `review-complete`; the other refusals name no way out. The work adds no check that
      looks for the reason.
    - **Stated limit: a hosted request retried with that reason gone.** Loss: an Errand's retried request takes another
      lock (`hosted-request-owner-index.ts`), does not find its admission, and can answer `ambiguous-delivery` without
      naming the old version. Frequency: only a project with the method off that upgrades between an Errand's hosted
      request and its result; none exists. Route to closing: retry it on the version that sent it.
    - **Stated limit: an older checkout that continues a review the new build started.** Loss: it reads the records but
      can refuse to go on until it merges `main`. Where its own request says `true` for the flag, `arc review respond`
      asks for the exact policy request; where its frontline method is off, its routing adds `frontline-inactive` to a
      reservation made without it. Frequency: rare, since a unit has one checkout; it takes a second clone, or a return
      to an older build, in the middle of a review. Route to closing: merging `main` there.
- **The frontline lane's records stay readable, as history.**
    - **They read to the values the old build gives.** That covers an outcome's `frontline` binding, with the trimming
      of a failure's `detail` (`policy/frontline-outcome.ts`), an in-flight attempt's binding, a disposition set's
      `frontlineBinding`, the `lane-skip` choice, the in-flight `frontline-run` state and the lane value `frontline`. It
      also covers a frontline step in a saved checkpoint (`ReviewResponseSettlementSourceSchema`):
      `readIntegrationCheckpointComposition` parses the whole plan before ARC asks the host whether the merge happened.
      `arc store repair-review-roots` keeps working on them.
    - **Nothing starts or resumes a frontline review or waits for one,** and the removal adds no code that looks for
      frontline work.
    - **Stated limit: a live unit with leftover frontline work.** The new build does not carry it. Where a command would
      have to act on a frontline response, it stops, before the unit's checkpoint or at it, and the refusals that fire
      there say to finish the unit on the version that has the lane. A finding that nothing refers to is neither shown
      nor blocking. Loss: that unit finishes on the old build, or merges with the finding unseen. Frequency: no live
      unit has any, and the check below looks again. Route to closing: the old build; in this repository, not merging
      `main` into that unit until it is done.
- **The check before the merge.** When this unit's merge is close, its session reads every live unit's stored records,
  this clone's in-flight records and the saved checkpoints for frontline findings, frontline responses, saved frontline
  steps and the reason `frontline-inactive`, and takes any to the Owner. On 2026-12-10 there were none. A search of all
  480 store refs and of this clone's in-flight records found the two common routing reasons in 424 stored and 1,861
  in-flight records. It found `frontline-inactive` in no stored code review record and in one in-flight file, retired in
  September. The 15 frontline runs still marked pending were on changes already in `main` or shipped, and the two of ten
  saved checkpoints with a frontline step belong to `cutover-documentation`, which has shipped. One open Errand holds
  evidence records with the flag `true` and a `lane-skip` decision, which need nothing. The check does not see another
  clone's in-flight or unsynced records; the Owner's desktop and laptop hold no clone (the Owner, 12:15 pm CT).
- **Saved continuations.** An integration boundary can hold a replay token with a frontline part
  (`pre-publication-replay.ts`). The reader drops that part and keeps the standard one. Where a saved action names a
  removed command, the remedy is to run `arc review pre-publication` again, which derives the action afresh.
- **The in-repo arm** (`ARC_IN_REPO_STORE`, which no production path sets) keeps its review operations in the Git common
  directory. Its readers of the same shapes get the same treatment where they share the schema, and nothing more.

**Evidence**

- **Reading.** A throwaway prototype on `b4ba075a72`, with the frontline bindings' schemas, the flag and the
  `coderabbit-cli` source entry gone, read 490 of 490 stored records and 232 of 232 in-flight records to the same values
  as the build before it, apart from the flag it dropped. All 166 stored policy requests parsed as command input. The
  build before it read all 448 standard-lane records as the prototype parsed them.
- **The flag.** On `d7ba1f2d66`, with the flag left out of a new record, today's checkpoint reader and
  `isReviewEvidenceAdvance` refused it; with the flag written as `false`, both accepted it. An ordinary update that
  changes a stored `true` to `false` is refused.
- **The way back.** On `d7ba1f2d66`, with the real CLI in a project as `arc init` makes it, its frontline method off.
  Fresh routing that left the reason out stood for the new build. A local review that the old build had started crossed
  while pending, when finished, with an approved extra pass, and on a unit with a reserved hosted review. Each time the
  new build refused at one of the commands above, the old build finished the review and reran pre-publication, and the
  new build published. Finishing the review on the old build without rerunning pre-publication there was not enough.
- **Not shown:** a hosted review or an Errand taken back to the old build, the refusals on leftover frontline work, a
  whole review run across the real removal, and tokens saved inside integration boundaries, which were not decoded.

### How carrying on is proven

Reading the records is not the whole claim, so the work delivers tests that run a whole review across the upgrade. Each
starts a standard review on the shapes an earlier build wrote, stored requests with the flag `true` among them, and
then, with the change unmoved, responds, attests where the vehicle does, and reaches its end state on the new build:

- a local review of a work unit, at `candidate-publish-ready`;
- a hosted review of a work unit, which starts only after publication, at the checkpoint that discharges the same
  request, with its host faked as the suite does today;
- an Errand's local and hosted review, settled.

Four more cases:

- A review started where the frontline method was off is refused with the remedy above, at each command that compares
  routings, for a work unit and for an Errand. With the records as the old build leaves them at
  `candidate-publish-ready`, the new build publishes.
- A unit with leftover frontline work is refused with the remedy that names the version with the lane: one whose
  Candidate names a frontline response, and one with an approved frontline fix nobody made.
- A checkpoint from before the upgrade that holds a frontline step, and whose merge the host had already completed,
  records its landing link.
- Stored records and live input apart. Stored readers accept every older frontline shape. Live commands refuse the lane
  value `frontline`, the `coderabbit-cli` source and the frontline half of a request, and accept the ignored flag.

**What carrying on comes to**

- **In this repository** the new build comes with a merge of `main`, so a review can need a repeat as it can today,
  while its passes, responses and attestation stay.
- **In an installed project that turned the frontline method on,** a newer CLI does not move the change, and a review in
  progress carries on. Where the version number changed, a prepared local review takes one more `arc review local
  prepare`, which rebinds it to the new version, before its finished result is attested; the review is not repeated
  (`local-prepare-member.test.ts` covers it today). Any version change does this today, and the refusal does not say so;
  the capture `c1d31655` (personal, an Errand) is for that.
- **In an installed project on the shipped default,** the method off, the review may have to be finished on the old
  build.

### The earlier breaks, answered

An approach close to this one, leaving the stored schemas as they were, failed `local-review-default`'s design reviews
on 2026-12-08. It promised that frontline work in progress would carry on. This one does not. Each break about stored
records:

- **A standard review can carry `frontline-inactive`, or not.** Not carried: the Owner cut it. The refusal names the way
  back, which was run.
- **Ignoring an outstanding frontline finding bypasses the Owner.** Not stopped and not listed: the Owner cut both. Live
  units are checked before the merge.
- **An approved frontline fix is still required at merge.** Not carried: the unit is refused, before its checkpoint or
  at it, and finishes on the old build. No live unit has one.
- **A saved continuation can name a removed command.** Covered: the frontline part is dropped, or pre-publication runs
  again.
- **Settlement replays the stored request as strict input.** Covered: the request's schema keeps the flag.
- **A version 1 boundary embeds the public resolve result.** Covered: its reader keeps the embedded result's old values;
  all 56 read the same.
- **Removing the source registration changes what the schema accepts.** Covered: the records read the same with the
  entry gone.
- **An archived unit with an open pull request needs its old records.** Covered: they stay readable.
- **A replayed hosted request reads an archived owner's evidence.** Covered: it stays readable.
- **Old and new builds meet before landing, and across clones.** Covered: each reads the other's standard-lane records.
  An older checkout that continues a review the new build started can stop until it merges `main` (a stated limit).
- **An ended, still pinned operation must parse.** Covered: in-flight records stay in place and readable.
- **The in-repo arm keeps ended frontline operations.** Not covered beyond shared schemas: no production path selects
  that arm.

### What goes

- The `arc review frontline resolve` and `arc review frontline run` verbs; the frontline half of `--lanes` and of every
  request, result and record the new build writes, apart from the flag in a policy request; the `coderabbit-cli` source,
  the only one `REVIEW_SOURCE_CAPABILITIES` declares for the lane, with `providers/coderabbit/executable.ts` and
  `process.ts`; the settings `review.frontline_sources` and `review.frontline_max_passes` and the git config key
  `arc.frontlineSources`; the frontline use of the advisory `unrecordedLaneAdvisory`, which also reports missing
  standard-lane progress and stays for it; the frontline outcome store; the `code-review-frontline` method and the
  lane's passages in the 18 other shipped content files (Size); and `AGENT-BRIEF.ARC`'s review-authority sentence's
  mention of `code-review-frontline`, an edit the rule files' owner clears. The standard lane's hosted sources
  `coderabbit-pr` and `codex-pr` stay.
- **What a surviving file uses from a lane-named file moves.** Surviving files import 63 exports from 27 lane-named
  modules; each goes with the lane or moves under another name, and the spec classifies all 63. Known to move:
  `parseReviewSourceIds`, which parses the standard list too; `readNativeApprovedFixPassJudgment`, which reads
  conditional pass authority for the standard lane; and the response binding, which carries a delivery plan's root
  Candidate head beside the selected member. If `review-evaluator-launch` reuses the frontline process runner, that code
  moves out of the lane-named files under a neutral name, and the classification counts the move.
- **A delivery plan's review target.** `selectDeliveryReviewMember` keeps the plan's last member whenever no frontline
  pass is owed; the removal keeps that result.
- **Nothing takes the lane's place** (the Owner, 2026-12-08: a second reviewer is "a no-go with a trigger"). Loss: no
  second model reviews one change. It is reconsidered when a project asks for one, the trigger `local-review-default`'s
  spec records.
- **Frontline defects that go moot with the lane:** `70ed5312` and `0811a49e`, both folded in
  `review-orchestration-right-sizing`'s draft; `review-source-authority`'s `c7d9455d` and `26b6845e`.

### What it means for the units that waited on the boundary

From their planning documents. `review-orchestration-right-sizing`'s and `delivery-rebuild-continuity`'s sessions were
not running on 2026-12-10 and have not confirmed their rows; `project-manager.ARC` routed each its part on 2026-12-10:
`32ad6597`, corrected by `b4362619`, to right-sizing; `d5a1e19f`, corrected by `a194a0f5`, to
`delivery-rebuild-continuity`; and `29865b12`, with this unit's `e5511629` beside it, to `planning-review-records`.
`chunk-scope-binding` has `de9de66c`.

- **`review-orchestration-right-sizing`.** A stack member's older records stay readable, as its D1.17 needs. It skips
  approved records written with no Errand by content, and shows that a unit in the middle of its review can redo it with
  the old records in place.
- **`planning-review-records`.** Its changed key makes a new kind, on distinct paths; older passes stay readable as
  history, and how its own numbering treats them is its decision.
- **`delivery-rebuild-continuity`.** The Candidate kind stays registered, and nothing resumes work from it; the
  `candidate-member` binding and the delivery arm's `candidateId` stay readable.
- **`review-evaluator-isolation`.** It adds an optional member to the local review receipt; it neither waits nor takes a
  turn. Its branch writes that receipt before it lands, so its limit on older builds is wider than it states; its
  inbound entry `5700445b` asks it to settle that.
- **`chunk-scope-binding`.** Its receipt member and finding fields are additions, and its series is a new kind, so the
  register's limits apply to it. It neither waits nor takes a turn.
- **`stub-mint-to-launch`.** Its `claims/groom` purpose is an addition; it decides how the exact lookup treats a claim
  it cannot parse.

### Turned down, with what showed it

- **A version boundary with a reset of a unit's review state** (this draft until 2026-12-10). Almost no live record
  needs it, it would reset reviews that can carry on, and right-sizing needs some older records readable anyway. The
  reset also had to change the store, the Git common directory, checkpoints, pins and other clones as one act. Its
  earlier forms went first: older records read as absent, whole-family retirement, holding fields read across formats,
  newer records recognized per ref, a store-wide epoch, a per-format directory, and a stored format identity.
- **Narrowing the schemas under a landing rule,** then under a quiet cutover with no review in progress. The readers and
  writers of these records have no closed list: the removal branch's own review runs the new parsers before it lands;
  lifecycle commands outside `arc review` read and write the same records; an archived unit with an open pull request
  still reads its own.
- **Carrying frontline work in progress through the upgrade.** It needs the lane's response, retry and settlement code
  kept, for work no live unit has.
- **A stop on frontline findings until a person closes them** (this draft until its fourth review's fix check, in two
  forms). Judging which findings were unfinished needed the lane's approval and performance code. Stopping on any, and
  closing the lane with a `lane-skip` decision, still let findings through: no merge command looks, so a stop that holds
  needs a check on the work unit's merge, the Errand's and delivery's two landings; a decision named by its outcomes'
  keys could cover a result nobody saw; and one withdrawn could not be made again. All of it for records that do not
  exist.
- **Dropping the old flag, or leaving it out of new records** (this draft until that fix check). Either changes what
  digests and exact comparisons cover, for one build or the other.
- **Carrying the old reason** (this draft until its fifth review, in two forms). Carrying it into fresh routing needs a
  rule for which record holds it, across reservations, operations and outcomes, at three places. Ignoring it where two
  routings are compared does not end there: the reason is also inside the request an approval is replayed with, and
  inside the one a hosted request's lock is taken on. All of it for a reason that no review record in use holds.
- **Accepting a repeated review for records with that reason.** There is no repeat to accept: the unit is refused until
  the old build finishes the review.
- **Leftover frontline work counted as done, and findings listed in review status** (this draft until its fifth review).
  It needs an exception in the checkpoint's composer, in inherited progress, in the choice of a pending fix and in saved
  steps, and review status has no lookup for a unit that is not published. All of it for work no live unit has.
- **An inert lane** (remove what starts frontline work, keep every continuation, delete later): it keeps most of the
  code this unit exists to remove.

### Details decided

The Owner, 2026-12-09, 7:49 am CT ("agreed as recommended - yes. we want to keek lane for potential expansion later,
anyway"):

- **The lane field stays,** with `standard` the one value written, kept for a later lane. The word reaches 196 source
  files (1,458 uses, `arc review lane read` and `--lanes` among them), and `review-orchestration-right-sizing`'s spec,
  which redesigns these requests and verbs next, uses it 36 times.
- **Configs that still name the removed keys** keep today's handling: `validateConfigFile` warns on an unknown key and
  `readConfigSettings` ignores it, which is enough under the pre-release posture.
- **The `outcomes` namespace's files stay in place.** No build after the removal reads them, an older build mid-way
  through a frontline review still can, and they are small machine-local files; deleting them would need a rule for when
  no build uses them, a mechanism for no stated failure.
- **Records one person's checkouts share are a stated limit,** with no more mechanism. Claims and personal records
  belong to a person, and each of that person's checkouts reads them on its own build. An older checkout stops on a
  newer personal record, and on a newer claim apart from the exact lookup above, until it merges a base that reads it.
  Where an unlanded branch holds that person's newer claim, the way out is releasing it from the writer's checkout. An
  addition to a claims kind takes a rollout step: at its merge `project-manager.ARC` tells live sessions to merge
  `main`.

### ADR dispositions

- **Stored records stay readable** (rules 1–5 and their limits): **a new ADR** this work delivers. It fixes a data-model
  contract for stored machine records that hold work in progress or history, was weighed against a version boundary with
  a reset, and later format changes will ask why it is shaped so (criteria 1, 2 and 4).
- **The frontline lane's removal**: **a new ADR** this work delivers (inbound `d8f2bc80`). No ADR records the lane;
  `local-review-default`'s ADR records only the local default. Removing a review lane changes the review model's
  structure, was weighed against an inert lane, and is the decision a later second reviewer would revisit (criteria 1, 2
  and 5).
- **The lane field kept with one written value**, and **leftover frontline work checked for before the merge and not
  handled after it**: covered by the removal's ADR.
- **The kept flag, the reason no longer produced and its way back, saved continuations and checkpoints**: covered by the
  stored-records ADR, as its first application.
- **One unit past the size mark**: `none`; it meets none of the five criteria, being a planning decision recorded here.
- **Configs naming the removed keys keep today's warning**: `none`, temporary under the pre-release posture.
- **The `outcomes` namespace's files stay**: `none`, a tactical choice.

### Inbound dispositions

| Entry      | Outcome                       | Where folded                         |
| ---------- | ----------------------------- | ------------------------------------ |
| `d8f2bc80` | `fold frontline-lane-removal` | ADR dispositions, the lane's removal |

Own-work coverage: the draft records the lane's removal as a new ADR this work delivers (the Owner, 2026-12-09, 7:56 am
CT).

### Carried to the spec

Each is detail under a settled rule, where two engineers would build the same thing once the trace is done.

- **The 63 moved exports' classification** (What goes), with `review-evaluator-launch`'s reuse of the process runner and
  `naming-conventions`' rename sweep re-read by whichever lands second.
- **The complete list of refusals that take the old version's remedy,** confirmed by search at the spec against those
  named above, with the remedy's words.
- **The kept readers' place and line count,** gathered in one module where the schemas allow.
- **The fixtures that stand for the stored corpus in tests:** one per shape found in the store, shared by the reader
  tests and the whole-review tests, and two valid shapes the store does not hold: an integration boundary with a policy,
  and a replay token that names both lanes.

## Traced

Read at source on 2026-12-08 in `local-review-default`'s planning, at `a6cb1bece0`; on 2026-12-09 at `6ba21605e7`; the
records and the kept readers on 2026-12-10 at `b4ba075a72`.

- **What stored records embed.** `ReviewEvidenceObjectSchema` stores the response's whole policy request under
  `ReviewPolicyCommandRequestSchema`, a strict object whose keys include `lane` and `frontlineActive`. The outcome
  schema embeds `FrontlineOutcomeBindingSchema`, and the operation state embeds `PortableFrontlineAdmissionSchema` and
  `BoundFrontlineResponseBindingSchema`. Following schema imports from the stored review kinds and the in-flight record
  reaches seven lane-named modules, 943 lines; the frontline resolve request's module is an eighth.
- **Who reads them.** `readReviewReadinessBinding` lists every outcome, evidence record and decision of one owner, and
  `deriveReviewReadinessBinding` parses them before it filters. `checkReviewIntegrationBoundary` lists the same three
  again when a unit is published. `checkReviewOutcome` lists and parses an owner's outcomes on each write of one.
  `prepareLocalReview` runs a source sweep in which `createNativeLocalSourceSweepRecords` reads the in-flight record of
  every pinned local review, whoever owns it, and that owner's outcome by a point read, whose failure stops the cleanup.
  No code deletes an in-flight record; ending that is `review-orchestration-right-sizing`'s (its D1.19).
- **Keys.** An outcome's key is its attempt ID, or its hosted admission ID rewritten as one path segment
  (`reviewOutcomeKey`). A decision's key is a digest of its subject, lane, choice, decider and basis, with a separate
  formula for an approved fix (`reviewDecisionKey`). `nextPassNumber` takes one above the highest listed planning pass.
- **The routing reason is not constant.** `bindReviewMethodActivity` reads the `code-review-frontline` method's `active`
  flag, and `applyAssuranceAndActivity` adds `frontline-inactive` only when that flag is off. The packaged method ships
  off; this repository's copy is on, with `review.frontline_sources: []`. No stored review record here carries the
  reason, and no in-flight record outside one retired in September does.
- **What a merge checks.** `evaluateStoredErrandReadiness` checks an Errand's identity and branch,
  `evaluateStoredWorkUnitReadiness` a unit's lifecycle records; neither reads review findings (at `d7ba1f2d66`).

## Size

Measured at `a6cb1bece0`.

| Surface                                           | Files | Lines                |
| ------------------------------------------------- | ----- | -------------------- |
| Source files named for the lane                   | 37    | 4,539                |
| Test files named for the lane                     | 43    | 8,607                |
| Other source files that name the lane             | 117   | 1,062 matching lines |
| Other test, fixture and helper files that name it | 188   | 1,770 matching lines |
| Shipped methods, workflows, strategies and config | 19    | not sized            |

- The first two rows plus the two provider files (249 lines) are about 13,400 gross lines. Matching lines under-count an
  edit, so the total is unknown above that floor, and what surviving files use moves and is not deleted.
- By kind of change: about 12,000–13,000 lines removed, almost all whole lane-named files, and an estimated 4,000–7,000
  lines changed around them, together about 17,000–20,000. Checked again at the spec, once the 63 moved exports are
  counted.
- 36 of the 117 shared source files import a lane-named module, and 16 name the lane more than 15 times
  (`handlers/review.ts` 158, `review-command-envelope.ts` 62, `pre-publication-request.ts` 60).
- What keeps old records readable is estimated under 100 lines: the readers, the two comparisons that leave the flag
  out, and the remedy's text.

## Evidence

- Four design review reports on `local-review-default`'s draft (three complete passes and one fix check), kept by
  content hash with that unit's notes: `dd16e02f…`, `be945f70…`, `39c606b9…`, `f4f5dca7…`.
- Five design review passes on this draft, and two fix checks, each kept with its dispositions as a planning pass of
  this unit.
- The record measurements, the prototype, the trial of the flag and the run of the way back, all of 2026-12-10, kept
  outside the repository; their numbers are above.

## Scope

- The frontline lane's code, tests, settings, methods and workflow text (What goes), with what surviving files use from
  it moved.
- The tests that run a whole review across the upgrade (How carrying on is proven).
- What keeps older review and in-flight records readable, the remedy that names the old version, and the check before
  the merge.
- The two ADRs: stored records stay readable, and the lane's removal; and the sentence in `DEV-RULES.PROJECT` that says
  which development state stays readable.

## Non-goals

- A version boundary, a reset of review state or any other general way to retire a stored format (What the change cut).
- Carrying frontline work in progress through the upgrade, handling or listing what is left of it, and stopping a unit
  on frontline findings (Turned down).
- Carrying on a review started where the frontline method was off (What the change cut).
- The shipped default and the off value (`local-review-default`).
- A second reviewer on one change: the Owner's decided loss, with `local-review-default`'s trigger (What goes).
- Configuration files' own migrations (`config-migration-registry`).
- The pages under `docs/`: `docs-content-sweep` holds the configuration page's frontline settings (its inbound
  `8f18c0f4`) and corrects them when it starts.
- Removing the in-repo arm, and later the kept readers (`cutover-in-repo-removal`).

## Coordination

- `review-orchestration-right-sizing` lands after this unit, and its `Depends On` names it: its model assumes one lane.
- At this unit's merge, `project-manager.ARC` asks live sessions to finish or cancel a running review before they merge
  `main`; this unit's session says when the merge is close, and runs the check before the merge then.
  `project-manager.ARC` has the four older checkouts that still configure `coderabbit-cli` merge `main` when they
  resume, before any code review.
- `review-source-authority` builds after this unit: its three design sections are written against the frontline lane.
  Its inbound entry `f4cb47e7` names what goes: D2.1, D2.2, and the entries that go moot with the lane (`c7d9455d`,
  `26b6845e`, `61ca6487`) or keep only a part.
- `review-activity-contracts` and `review-request-contracts` also build on the lane, in the two audit keys and in D4.4
  and D4.5, and in entries they hold. Their inbound entries `3729600e` and `7c4cb291` say what goes moot and what
  stands. Neither has an order with this unit.
- `planning-review-records` and `delivery-rebuild-continuity`'s D12 no longer wait on this unit for a boundary;
  `project-manager.ARC` settles their order.
- `store-cross-call-sharing` and `primary.ARC` agreed to a change of `decodeRecord` on 2026-12-09; this unit no longer
  makes one, and both were told on 2026-12-10.
- `review-evaluator-launch` may reuse the frontline process runner (What goes); whichever lands second re-reads the
  other.
- `review-guidance-cut` also changes `code-review-frontline` and `code-review-standard`; whichever lands second re-reads
  its list against the other's change.
- `naming-conventions`' rename sweep and the 63 moved exports: whichever lands second re-reads the other. Its session,
  which owns the rule files until that sweep lands, clears this unit's edits of `AGENT-BRIEF.ARC` and
  `DEV-RULES.PROJECT`.
- The read-budget check (`lint:arc:read-budget`): a passage moved into a capped workflow or method file must not grow
  it.
- `local-review-default` and this unit both change `arc-config.yml` and the setup workflow's review-sources text;
  whichever lands second re-reads the other's change. Its ADR records the local default; the lane's removal is recorded
  with this unit's own work. No order is set between the two; its inbound entry `20954b7d` says which of its spec and
  task passages change if this unit lands first.

---
