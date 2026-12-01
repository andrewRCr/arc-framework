# Notes: Cutover Documentation

## Sources for the Errand ADR

- The shipped design is `spec-storage-contract.md` D5, D10, D11, and D13, with its A5 for promotion, as
  `spec-seam-locus.md` § 7.5, § 8, § 8.1, and § 15.1 amend them. D10 says an abandoned Errand joins no archive. The later
  specification and the code place its record at `completed`.
- The code behind the statements: `prepareErrandAdoption` (`lib/inbox/errand-adoption.ts`) for 3; `setErrandQueue` and
  `listErrandQueue` (`lib/inbox/queue.ts`) for 4; `createStorePromotionSteps` (`lib/errand/promote-store.ts`) and
  `settlePromotedOccupancy` (`lib/errand/promote-runtime.ts`) for 5.

## ADR passages left alone

- Clauses that only name a moved artifact: seven in ADR-001 and two in ADR-008. Most of ADR-005, 008, and 009 described
  artifacts retired before the cutover.
- ADR-014, and the clause in ADR-012 that hands contributors' task lists to it, go with `contributor-path`. ADR-020 is
  `scalable-core`'s, and footer format is `ghost-mode`'s.

## The check-doc

- `PROJECT-PRD.md`, `STRATEGY-INDEX.md`, and the three sibling check-docs list the set of four.
- Principles 5–14 cover identity apart from branches, backend-agnostic workflows, concurrency as normal, one knob, no
  axis explosion, no required service, no reachability dependence, owner identity, freshness by record, and Git as the
  engine.
- `external-pm-composition` settles the question Principle 4 holds.

## The doctrine rewrites

- The isolation acceptance test follows `spec-projection-worktrees.md` § 10.5.
- § Auto-Merge Lane leaves no retired-section note, since text that projects install cannot carry one.
- The new strategy is a `strategy-*` file because that is the live convention. Its index row adds to an always-loaded
  file with nothing offsetting it, since the user-notes row stays, narrowed to the notes lock.
- The errata convention and the relocatability rule are in the cutover's specification, `spec-cutover-flip.md` § 8.12,
  and § 8.3 with § 8.16.

## Captures in `USER-INBOX`

- `cutover-tracked-state-removal`: "Record in ADR-021 that the recommended-recipe consequence is retired, with the
  recipe's removal".
- `cutover-notes-removal`: "Retire or rewrite `strategy-user-notes-concurrency.md` once notes sync is gone".
- `history-policy`: "Correct `history-policy`'s statement that the cutover flips the append-only rule", which names the
  four passages of its draft.
- Errand, held: "Retire `strategy-storage-evolution.md` once its last users have landed".
- Errand, held: "Record the storage-seam members' contract changes in the storage cohort's § Shared contracts".

## Grounding basis

- The task list was written against `feat/cutover-flip` at `27a8251579` (read-only from this checkout). It names
  files, headings, symbols, and the specification's sections, and carries no line number or count from that branch.
- Every symbol the specification's § 3 and § 4 cite exists there in the file the specification names. Their behavior
  was not traced again, which task 1.1 does at the landed head.
- The list and the specification were audited before activation against `main` at `62ebc321b8`, the flip's merge, and
  again at `c2d3569eb3`, once both canaries, `projection-team-scale` among them, and the Errand series of the flip
  review's known corrections had landed. Every symbol, test and test name, heading, workflow step, configuration
  comment, and lane link or phrase they cite holds at `c2d3569eb3`, each specification symbol in the file it names, and
  `arc edit` opens an archived file there.
- The series changed `integrate-work-unit.md`, `session-handoff.template.md`, `archive-work-unit.md`, and
  `verify-work-unit.md` outside every passage the list rewrites, and the flip review's other findings in files the list
  edits sit outside those passages too.

## The landed head

- **The landed head is `c2d3569eb3`,** `main` after #1416, which this branch holds (merged in at `3cdcd1aa30`, whose
  tree is the same). `arc status` shows `cutover-flip` (merged at `62ebc321b8`, #1410) and `projection-team-scale`
  shipped, so the rollout's order held and § 2's archive text stands.
- **No removal has landed at this head.** `cutover-tracked-state-removal`, `cutover-notes-removal`, and
  `cutover-decompose-removal` are in planning in their checkouts, and `cutover-in-repo-removal` is planned. Every surface
  task 1.1.c checks is present: the notes commands, the merge-gate recipe's README and setup workflow with their links,
  and the branch-kept arm of `arc join`'s message.

## Claims checked at the landed head

- **§ 1, `arc join`.** `buildPostJoinMessage` (`src/commands/join.ts` 264–299) prints two paragraphs. Where
  `stateOffBranch` holds, it says `arc sync` synchronizes personal records through the store and session-init reads a
  work unit's session context from its meta. Otherwise it describes personal context in the identity's folder carried as
  a Git notes ref. With no push remote designated, the store's push returns `no-remote` and publishes nothing
  (`lib/store/ref/push.ts` 108–109). Holds.
- **§ 2, the manifest and the archive.** `.arc/system/.internal/manifest.json` is tracked. Archived files project mode
  `444`; `arc edit <path>` opens one archived file for editing and `arc save` lays it read-only again (its help, and
  `archive-work-unit.md`'s correction step); ADR-035's 2026-11-17 amendment to item 6 records it. Holds.
- **§ 5, the notes refusal.** `refuseWriteIfStoreImported` (`lib/store/store-imported.ts` 102–112) refuses every notes
  operation that passes its guidance key while the ref store is selected (`ARC_IN_REPO_STORE` unset), and any write
  once the store is imported. Its callers: `runUserSave`, `runUserLoad`, and `runUserRenameWorkspace`
  (`commands/user/save-load.ts` 120, 292, 250), `runUserPush`, its forced push included, and `runUserFetch`
  (`commands/user/push-fetch.ts` 70, 157), the pull's handler (`handlers/user.ts` 1043), and `compact`
  (`commands/user/compact.ts` 83). So notes writes, loads, and publication refuse once the store is imported. Holds;
  they also refuse on the ref store before any import, which the note need not say.
- **§ 6, isolation and layout.** "isolates a spawned worktree's current files and exact %s in-flight view"
  (`integration/store/projection/materialization.test.ts` 682) asserts `active/` holds only `current` and `in-flight`,
  `current/` exactly the item's own files plus a copy of each cohort document its path names, and `in-flight/` exactly
  the views the `mine`, `cohort`, or `all` setting and the pins select. `readActiveLayout`
  (`lib/store/checkout-layout.ts` 64–75) reads `layout.active`, `nested` by default; `projectOwnActive`
  (`lib/layout/projection.ts` 47–49) places the own item and its cohort copies (line 89) in `.arc/active` when flat,
  while in-flight views stay under `.arc/active/in-flight/<slug>` (line 44) and cohort documents in their own homes
  (`projectCohort`). Holds.
- **§ 6, text.** The cutover's merge rewrote `strategy-team-coordination.md` § Person-to-Person Task Handoff in both
  copies, which now match. The lane's links stand where § 6 names them: `01_verify-and-configure.md` line 209 for the
  lane and lines 213 and 318 for the lock, all through `[work-org-auto-merge]`; `merge-gate/README.md` line 5;
  `setup-merge-gate.md` lines 14 and 149; and `TECHNICAL-OVERVIEW.md` line 186. The phrases stand in
  `session-handoff.md` (`session-handoff.template.md`) line 555 and `integrate-work-unit.md` line 718.
  `strategy-session-operations.md` holds § Remote access boundary, § USER-INBOX, and § Session State Portability in
  both copies. Holds.
- **§ 3, the six statements.** Paths are under `packages/arc-framework/src/`; a delegated pass located the spans, and
  each was read in source.
    - 1: `work-item/record` (an Errand, `errand-<uid>.json`, never projected) and `work-item/meta` are primary roles of
      the project-scoped `work-item` family keyed `refs/arc/work/<uid>` (`lib/store/registry.ts` 90–99, 165); live
      Errands, work units, and cohorts share one slug namespace (`checkLiveNamespace`,
      `lib/store/ref/namespace-admission.ts` 40–58); the owner is a field of the record, and ref metadata records the
      primary's role and placement. Holds.
    - 2: under full protection the Errand primary stores `open`, `paused`, or `awaiting-merge`, and close and abandon
      both put it at `completed` (`prepareMutation`, `lib/errand/store-runtime.ts` 150–172); only a merged close
      records `landingCommit` (`retirementLinks`, 173–177; `readCloseLandingCommit`,
      `lib/errand/close-store-landing.ts` 10–21); merge status is read from the host's pull request
      (`lib/errand/change-request-lifecycle.ts` 302). Holds.
    - 3: `work-item/description` projects as `errand-<slug>.md`; a full start moves the inbox entry into it
      (`prepareErrandAdoption`, `lib/inbox/errand-adoption.ts` 21–45). Holds.
    - 4: the queue is one document set whole at its observed version and listed by rank, ties by ID
      (`setErrandQueue`, `listErrandQueue`, `lib/inbox/queue.ts`; `lib/inbox/queue-storage.ts` 88); a reference claims
      nothing, and an offer checks the inbox and any holding Errand separately (`lib/inbox/offer.ts` 50–70); both
      protection modes use it. Holds.
    - 5: promotion is one expected-version put that replaces the Errand role with a work-unit meta under the same UID,
      with the cut commit as provenance; the branch and switch follow, then the marker settles
      (`createStorePromotionSteps`, `lib/errand/promote-store.ts` 77–100). Holds.
    - 6: a partial open writes only a `partial-errand` checkout marker on the base, no stored record, description, or
      lifecycle (`openOrdinaryErrand`, `lib/errand/open.ts` 142, 251–289); close removes the entry at the start's
      version, and reports `retained` for one edited since and `absent` for one gone (`removeInboxEntry`,
      `lib/inbox/removal.ts` 14–36; `settleStorePartialCapture`, `handlers/errand-entry-storage.ts`; the report's
      settlement, `handlers/errand.ts` 291–301, 1442); abandon leaves the entry (`handlers/errand.ts` 1610).
      `promoteOrdinaryErrand` refuses outside full protection (`lib/errand/promote.ts` 82–83). Holds.
- **§ 3, the four behaviors.**
    - Starting from an inbox: either mode drops the starter's own queue reference; a full start moves the entry in the
      same batch as the Errand's creation (`lib/errand/store-runtime.ts` 116); a partial start leaves it, and
      `completePartialQueueDrop` (`handlers/errand-entry-storage.ts` 44–49) writes the drop after the open and, refused,
      reports `locus.errand-open.inbox` with the Errand open. Holds.
    - Close and abandon under full protection: both at `completed`; an `awaiting-merge` Errand takes the change-request
      proof with no base comparison, and an `open` one takes the unchanged-base proof when its branch equals the local
      base and the fetched remote base, else a merged change request (`resolveCloseChangeRequest`,
      `lib/errand/close-runtime.ts` 292–339); the archive copies every entry of the item's tree, the description with
      the record (`copyArchiveEntries`, `lib/store/ref/write-archive.ts` 145–166); a store-backed close removes nothing
      from any inbox (`handlers/errand.ts` 1390–1393). Holds.
    - Abandon returns entries to the project inbox or the abandoner's own personal inbox they came from, else the
      abandoner's personal inbox; an entry another open Errand holds stays; a destination ID clash refuses with a
      remedy (`prepareErrandReturn`, `lib/inbox/errand-return.ts` 18–83). Holds.
    - Retrying a promotion: the role write carries the version read; a rerun reads the meta, the Errand, and the cut
      commit from that UID's history, then creates or switches to the branch; it refuses on a branch at another commit,
      a missing created link, or another owner (`recover`, `lib/errand/promote-store.ts` 114–145). Holds.
- **§ 4, the rows' symbols.** Grooming and housekeeping claims live in the person's `claims` family,
  `refs/arc/user/<id>/claims` (`FAMILY_REGISTRY`, `lib/store/registry.ts` 118–119, 172). A write checks each changed
  record's expected version (`readBasis`, `prepareMutation`, `lib/errand/store-runtime.ts`). `workUnitRights`
  (`lib/store/projection/rights.ts` 53–73) lets anyone edit a backlog `Planning` unit's files but its inbound list, and
  otherwise only the owner; the checkout rule binds the meta and task list of a unit in **active placement**, whatever
  its State, so task 4.3.c's amendment says "in active placement", not "an active unit". `mayRemoveEntry`
  (`lib/inbox/admission.ts` 36–41) lets only the owner remove a non-backlog unit's inbound entries. `clashRepair`
  (`lib/store/clash-repair.ts` 37–60) chooses its repair by the holders' types (a cohort renamed, an Errand closed,
  either work unit renamed). A person owner carries no UID (`OwnerIdentitySchema`, `lib/store/identity.ts` 19–22).
  Planning can begin on a branch: `arc start --here` keeps the checkout's HEAD and branch (`occupyStoreGraduation`,
  `lib/work-unit/atomic-graduation.ts` 495–530), a derivation-floor promotion enters `Planning` on its branch
  (`promotionMeta`, `lib/errand/promote-store.ts` 106–112), and `runStoreDeactivate` keeps the branch and its link.
  Holds.
- **§ 4, ADR-035.** It carries the cutover's amendments to item 8 (2026-11-14) and item 2 (2026-11-17).
- **No claim failed,** so no amendment was needed before the text.

## Build progress

- **Approved for the build (2026-12-01):** Phases 1–5 under deferred review; the building delegated through the agent
  registry to gpt-6.2-sol (9:41 am CT); an atomic commit per task as the build goes, without holding them (9:41 am CT);
  a push at each phase close (9:56 am CT). Tasks stay open until the batch is approved, then close with
  `arc task close <ids> --commit <sha>` from the map below, which keeps `22100e17d1` out of any capture.
- **Commits by task:** none yet.

## Writing the shipped text

- Edit the package copy first, then the `.arc/` copy. `STRATEGY-INDEX.md` and `arc-config.yml` are Configurable: change
  both by targeted edits, and confirm afterwards that their `diff` shows only this project's overrides.
- Shipped text states what is. No "cutover", work-unit names, transitional framing, or note of what a section used to
  say, and no reference to this unit's planning artifacts.
- Shipped text cites nothing a project does not receive: no ADR, no project strategy, no backlog or archived record
  (`DEV-RULES.PROJECT.md` § Referencing across the boundary). Where an ADR decides a rule, the shipped text states the
  rule.
- Name verbs as the shipped workflows and help text name them at the landed head.
- Keep every heading that shipped text points at, by link or by `§` reference, its hooks and skills included.
- An assertion that pins rewritten text moves with that text and is not dropped.

## At landing

- **When:** after this change merges, in `integrate-work-unit.md` Step 11 before `arc teardown`, from the checkout that
  integrated it, or from the primary checkout once that one is torn down. Under `archive.cadence: with-integration` the
  archive runs before the merge and the merge approval can be redirected, so none of the saves below is made before the
  merge, and an integration left unmerged makes none. Integration follows this section from its start: the stop
  before any member's archive, the re-run before the merge approval, and the saves after the merge.
- **Who carries it:** verification records the landing criterion's `[~]` deferral and leaves two markers, each
  pointing to this section:
    - a `## Errand` capture in the Owner's personal inbox, written through `arc-inbox` with its reminder set: "Make the
      post-merge saves of `cutover-documentation`";
    - one line saved to the Coordination section of `cohort-storage-cutover.md`: "`cutover-documentation`'s saves after
      its merge, made before its teardown, are pending (its notes' § At landing). The cohort does not close until they
      read back and publish; while this line stands, every member's integration stops for the Owner before
      `arc archive`."

  Session-init reads that cohort record for every active member (`resolveActiveCohortDocPath`,
  `lib/session-init/cohort-doc.ts`), this unit's own resumes included, so a sibling's integration and a resume of this
  one each meet the line at their start, whatever the capture's age. The saves run from these markers. The line stays
  until the saves' publication confirms, and the capture until the remote holds the saves (Publication, below).
  Integration's merged-PR tail reads neither marker, so a session that enters it directly, as a same-session finalize
  pass does, can tear its checkout down first; the saves then run from the primary checkout.
- **Before any member's archive:** while the cohort line stands, every member's integration stops for the Owner before
  `arc archive`, this unit's own included. The stop covers every member, not only the one whose archive would close
  `storage-cutover`: `runStoreArchive` reads the lifecycle inventory inside the call, so two members that each see the
  other open can archive in turn, and the second closes the cohort (`prepareObservedCohorts`,
  `lib/work-unit/verbs/archive-store.ts`; `archive-work-unit.md` Step 3) while rows its closeout criteria require stay
  open until the saves after the merge. The cohort's archive-timing row reads "Decision required", and its fate is the
  Owner's to settle for the cohort. If the Owner has the closing archive run first, the closeout's Follow-up names this
  section, and the saves open the closed record with `arc edit`.
- **Before the merge approval:** re-run both parts of the inventory over every in-scope document that differs between
  the commit task 5.5 recorded and the tree that merges, the head composed with the base the integration checkpoint
  observed, and recompute both totals on that tree. A hit holds the merge approval until it is corrected on this branch
  or carries a scope reason. On the same tree, run task 4.2.b's and task 5.3.a's ownership checks again for each of the
  tracked-state and notes removals that tree holds, with the outcome each task names; a head note already added comes
  off this branch when the notes removal cut the file.
- **Each save:** open the record as task 5.4 recorded, with `arc edit <path>` first for an archived one; make the edit;
  run `arc save`; then read the record back and confirm the replacement text stands. A closure names this change's
  merge commit as its witness. A save already read back is not made again, so a resumed session continues from the
  first save that does not read back.
- **Publication:** after the last save reads back, run `arc sync` from the same checkout and confirm that the state
  push reports "State pushed." or "State already current on its remote." (`handlers/sync-state-leg.ts`); either means
  the remote holds the saves, the second after a retry whose earlier push the remote accepted. After a failed or blocked
  push, retry `arc sync` alone, never the saves. A skipped push means no state remote is designated, and stops for the
  Owner. Once the push confirms, one more save removes the cohort line, and `arc sync` publishes that removal, confirmed
  the same way. The capture stays until the remote holds the saves.
- **Conditions:** a save whose condition fails is not made, and the session stops for the Owner. An item § 5 names
  that its unit's plan has not taken comes back to the Owner, and so does the append-only transfer while
  `history-policy`'s draft still assigns the change elsewhere or that unit has moved past its draft; the row stays as
  it is.
- **If the saves are not made:** the rows stay open, and the cutover cohort's closeout criteria require every row it
  owns closed. The landing criterion stays `[~]`, verification's record of that deferral names this section, the
  capture stays in the Owner's inbox, and the cohort line stands.
- **What:** the saves task 5.4 writes out below, in this order: the cutover cohort's record, the storage cohort's
  register, the stored drafts' citations, the archived records' citations. Each has its record, passage, and
  replacement text, how it is opened, and the condition it waits on.
