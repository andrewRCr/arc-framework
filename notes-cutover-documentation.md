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

## Inventory at the landed head

- The search covered `c2d3569eb3` in the checkout at `3cdcd1aa30`, which has the same tree.
- The corpus covered tracked `.md`, `.yml`, and `.yaml` documents outside `docs/`. It excluded workflows, methods,
  skills, rules, templates, briefs, and help text, with an exception for files that hold the lane’s links and phrases.
  ADR hits go to the closing read.
- After the rulings, the inventory covers 136 documents, 245 in-scope passages, 977 out-of-scope hits, and 11 pinned
  assertions. The hit total follows each group’s counting convention.

### In scope, by task

- **3.1** · `strategy-work-organization.md`
    - § Work Categories (L42–45) — Work-unit identity derives from its branch prefix.
    - § Work Character (L64–66) — The branch prefix establishes Planning identity.
    - § Work Character (L68–75) — An Errand has no operational record outside its diff.
    - § Worked examples (L170–172) — Generated status files require reconciliation and commits.
    - § Cohorts (L284–287) — Each cohort member has a work branch.
    - § The `cohort-{name}.md` record (L307–309) — A checkout file is the authoritative cohort record.
    - § The `cohort-{name}.md` record (L355–364) — Cohort archival moves tracked files.
    - § Decomposition — three arms by parent position (L392–397) — Decomposition requires regenerating both status
      files.
    - § Active-state decomposition (L419–421) — Early stubs derive startability from base meta.
    - § Errand-character decompositions (L435–440) — Errand-character decomposition requires branches.
    - § Task Lists and Branches (L461–467) — Task lists require work branches.
    - § Task Lists and Branches (L474) — Switching units is inherently a branch switch.
    - § Task Lists and Branches (L476–480) — Tracked meta files govern visibility and lifecycle.
    - § Task Lists and Branches (L482–483) — Finished tasks alone admit archival.
    - § Readiness ladder (L507–517) — Checkout directories define the readiness ladder.
    - § The `(phase, location)` model (L529–541) — An active directory is authoritative for placement.
    - § Stub required fields (L548–554) — Stub creation writes files and regenerates status.
    - § Invariants (L566–571) — Projected filenames establish spec-flow identity.
    - § Scaling axes (L587–589) — PM mode installs the personal inbox and state surfaces.
    - § Branching (L629–631) — Start opens a planning branch.
    - § Planning branches: `plan/<name>` (L642–656) — Planning requires a branch that activation renames.
    - § Single branch per work unit (L660–665) — One branch carries all work-unit records.
    - § Single branch per work unit (L666–668) — Sibling work is invisible without branch integration.
    - § Per-Worktree Isolation (L674–683) — Per-worktree isolation exposes only own branch artifacts.
    - § Concurrency under worktrees (L687–690) — Worktree isolation prevents sibling visibility.
    - § Acceptance test (L694–695) — Isolation expects only current work files.
    - § Main-on-Main Pattern (L701–704) — Spawned worktrees inherit artifacts through branch-backed isolation.
    - § Main-on-Main Pattern (L711–716) — Only teardown releases the checkout claim.
    - § WU Artifact Headers (L728–732) — Work-unit artifacts are tracked branch files.
    - § Archival (L808–810) — Archive moves tracked files onto the PR.
    - § Sweep-as-you-go default (L814–823) — Archive cadence determines which PR carries sweep commits.
    - § Archive directory shape (L838–844) — Directory names allocate archive sequences and archives are editable.
    - § `Class` and async-merge accommodations (L853–860) — Archive timing assumes synchronous merge.
    - § ROADMAP (L866–872) — ROADMAP is an installed, maintained file.
    - § Source of truth (L876–877) — Status discovers work by enumerating checkout paths.
    - § Source of truth (L892–898) — Status identity and provenance come from regenerated files.
    - § Dependency satisfaction by absence (L902–909) — Absent dependencies count as satisfied.
    - § Derived state (L913–922) — Checkout directories determine readiness membership.
    - § Render algorithm (L926–940) — Rendering walks files and resolves dependencies by absence.
    - § Render standard (L949–951) — The render standard assumes a maintained file.
    - § Render standard (L981–985) — Both views use cached file provenance.
    - § Regeneration fire-points (L989–1010) — Ceremonies trigger regeneration of status files.
    - § Regeneration fire-points (L1012–1024) — Manual refresh rewrites a maintained status file.
    - § `STATUS.USER` view (L1028–1034) — User status membership depends on remote branches.
    - § `STATUS.USER` view (L1036–1041) — User status reads and writes a rendered cache.
    - § `STATUS.USER` view (L1047–1051) — A seeded file and cache footer define user status.
    - § `STATUS.USER` view (L1053–1065) — User status refresh depends on a saved render.
    - § `STATUS.USER` view (L1067–1070) — User status assumes implicit remote discovery.
    - § `STATUS.USER` view (L1072–1082) — Manual rendering writes a user-status file.
    - § Mode Summary (L1108–1111) — Branch protection governs operational backlog writes.
    - § Partially Protected (Default) (L1115–1122) — Partial protection uses a planning branch before activation.
    - § Fully Protected (L1129) — Full protection requires PRs for operational writes.
    - § Errand Work Class (L1265–1267) — The work-unit wrapper begins with a branch.
    - § Errand Work Class (L1268–1271) — Code history alone represents full-protection Errands.
    - § Two layers — one character, a mode-scaled mechanism (L1280–1282) — Full-mode Errand placement is branch-based.
    - § Decision matrix (L1294–1296) — Foreign-artifact write-back rides the code PR.
    - § Decision matrix (L1314–1320) — Branch merge guards foreign work-unit edits.
    - § Decision matrix (L1322–1331) — Approved propagation settles with the code merge.
    - § Cheap-branch path (L1340–1343) — Full-protection Errands only have branch lifecycle evidence.
    - § Cheap-branch path (L1345–1347) — Full-protection Errands have no active record.
    - § Entry path (L1364–1368) — Errand entry projects no active description.
    - § Active Work (L1386–1399) — Active work is flat by default.
    - § Active Work (L1400–1404) — Started drafts stay outside the active projection.
    - § Alignment (L1406–1410) — Branch naming determines archive identity and alignment.
- **3.2**

    `strategy-work-organization.md`

    - § Contents (L32) — Contents links to obsolete default planning doctrine.
    - § Discovered Work During a WU (L1091–1092) — Discovered work is routed through the planning PR lane.
    - § Auto-Merge Lane (L1133–1140) — Default planning changes settle through auto-merge PRs.
    - § Auto-Merge Lane (L1142–1144) — The recipe governs how ordinary planning changes land.
    - § Path classification (L1146–1167) — Projected planning paths determine PR classification.
    - § Path classification (L1169–1176) — Task-list grooming requires lane classification and wrappers.
    - § The housekeep drain (L1178–1201) — Housekeep packages routes in PRs or base commits.
    - § The housekeep drain (L1203–1217) — Planning-path review thresholds and tracked renders backstop edits.
    - § The housekeep drain (L1219–1223) — The PR lane governs foreign edits.
    - § The mechanism (host-agnostic) (L1225–1247) — Host auto-merge gates default planning.
    - § The mechanism (host-agnostic) (L1247–1249) — The planning lane supplies the draft-lock model.
    - § The mechanism (host-agnostic) (L1251–1257) — Solo planning changes land as auto-armed PRs.
    - § Reference definitions (L1442) — The reference supports obsolete default planning doctrine.

    `TECHNICAL-OVERVIEW.md`

    - § 3. Infrastructure (L180, 184–186) — Ordinary planning and grooming use auto-merge PRs.
    - § 3. Infrastructure (L186) — The lane link describes obsolete default planning doctrine.

    `merge-gate/README.md`

    - § Introduction and link definitions (L5, 137) — The doctrine link points to obsolete default planning guidance.

    `01_verify-and-configure.md` (3.2.a)

    - § Fresh install → Optional: Choose Review Sources and Merge Guards (L209) — The lane link points to obsolete
      default planning doctrine.
    - § Fresh install → Optional: Choose Review Sources and Merge Guards (L213) — The draft-lock link points to
      planning-lane doctrine.
    - § Existing install → Optional: Choose Review Sources and Merge Guards (L318) — The draft-lock link points to
      planning-lane doctrine.

    `session-handoff.md`

    - § Same-session finalize pass (L553–555) — Finalization distinguishes manual and auto-merge lanes.

    `setup-merge-gate.md`

    - § Introduction (L14, 158) — The doctrine link points to obsolete default planning guidance.
    - § Other Hosts (L149, 158) — The doctrine link points to obsolete default planning guidance.

    `integrate-work-unit.md`

    - § 11) Post-merge worktree cleanup (L716–718) — Post-merge cleanup assumes the planning auto-merge lane.
- **3.3**

    `strategy-concurrent-work.md`

    - § Worktrees by default (L47–51) — Planning concurrency requires checked-out branches.
    - § Worktrees by default (L53–58) — Worktree-local notes carry session context.
    - § What each checkout needs its own of (L74–76) — New worktrees receive only tracked files.
    - § Branch and rebase discipline (L186–188) — Cross-machine resume requires early branch publication.
    - § Append-only until integration (L233–236) — Base merges preserve tracked active artifacts.
    - § Append-only until integration (L243–244) — Cross-machine resume always uses fast-forward.
    - § Merge ordering between concurrent work units (L266–268) — Errand branches always use unsuffixed chore names.
    - § Async-merge: working through awaiting-review latency (L315–317) — Handoff relies on the old session-state
      envelope.
    - § Async-merge: working through awaiting-review latency (L318–321) — Archival waits until after merge.
    - § The primary worktree rests on the base (L335–338) — Only teardown releases the checkout claim.
    - § Shared files under concurrency (L455–462) — ROADMAP updates require post-merge regeneration.
    - § Shared files under concurrency (L463–472) — Concurrent entries resolve by newest write.
    - § Shared files under concurrency (L474–478) — Cohort writes rely on behind-base checks.
    - § Foreign-owned work and the all-owner gate (L484–492) — Foreign edits merely trigger coordination.
    - § Parallelism incident playbook (L507–509) — Ceremony commits inflate branch-distance counts.
    - § Parallelism incident playbook (L511–514) — ROADMAP conflict repair requires regeneration and a commit.
    - § Parallelism incident playbook (L515–518) — ROADMAP hook recovery uses a staged render.
    - § Parallelism incident playbook (L520–523) — Divergent personal state requires force-publishing notes.
    - § Parallelism incident playbook (L525–528) — Newer personal entries silently win conflicts.
    - § Parallelism incident playbook (L534–536) — State lag comes from an unfinished paired notes push.
    - § Parallelism incident playbook (L538–541) — Git alone guards against losing checkout state.
    - § Parallelism incident playbook (L544–546) — Teardown reconciles legacy user surfaces.
    - § Parallelism incident playbook (L548–549) — Archive collisions require directory renumbering.
    - § Philosophy checkpoints (L574–576) — Each worktree carries its own session notes.

    `strategy-integration.md`

    - § Post-Landing Hand-Back (L116–123) — Post-landing hand-back starts by retiring the personal workspace.
- **3.4** · `strategy-session-operations.md`
    - § Contents (L23–25) — Handoff status and context land in commit history.
    - § Context Loading Model (L57–60) — T2 loads a tracked pointer and separate session notes.
    - § Probe pattern (L91–95) — The composite probe never mutates state.
    - § Probe pattern (L97–99) — Default session probes reuse legacy notes commands.
    - § Remote access boundary (L127–131) — Discovery primarily acquires candidate Git objects.
    - § Remote access boundary (L133–138) — Errands use transient transport and user probes stay passive.
    - § Handoff envelope fields (L154) — The user slot reports notes sync.
    - § Handoff envelope fields (L157) — The workflow supplies the handoff commit anchor.
    - § Handoff envelope fields (L161–163) — Handoff sync obeys notes-push policy.
    - § Extension contract (L173–174) — Pulling state falls outside the user probe.
    - § Linear Interlock Stack (L422–427) — The sync interlock routes worktree and notes pushes.
    - § Orthogonal Ceremony (L459–463) — Handoff rotates files and performs paired publication.
    - § Configurability Architecture (L474–476) — Handoff and Planning generate ceremony commits.
    - § Contributor Commit Release Boundary (L532–540) — Contributor code commits stage task lists.
    - § Push-Timing Reasoning (L572–575) — Timing depends on a paired worktree and notes push.
    - § Recovery Procedures (L635–640) — Transit recovery follows worktree and notes push exits.
    - § Recovery Procedures (L642–647) — Code status establishes which state operations landed.
    - § Recovery Procedures (L649–663) — Git history and Next Action settle task recovery.
    - § Meta-File Creation Contract (L669–681) — Initial meta is tracked and Planning opens a branch.
    - § Meta-File Creation Contract (L691–693) — Companions derive from the meta file directory.
    - § Meta-File Creation Contract (L695–699) — Phase derives from legacy metadata fallthrough.
    - § Meta-File Creation Contract (L701–704) — Git commit validation admits metadata changes.
    - § Meta-File Creation Contract (L706–708) — Advanced disposition leaves a tracked pointer in place.
    - § Meta-File Timing (L714–722) — Meta updates are bound to ceremony commits.
    - § Meta-File Timing (L724–727) — Handoff publishes a code commit.
    - § Meta-File Timing (L729–738) — Checkbox updates are bundled with code commits.
    - § Meta-File Timing (L740–742) — The rationale assumes task-list bundling.
    - § User Workspace Directory (L748–763) — Work-unit context occupies a personal subdirectory.
    - § User Workspace Directory (L766–769) — Personal records travel with the work branch.
    - § User Workspace Directory (L771–775) — Workspace directories and a status file identify checkout ownership.
    - § SESSION-NOTES (L779–786) — Personal session notes hold handoff context.
    - § SESSION-NOTES (L788–793) — Archival deletes a separate work-unit workspace.
    - § SESSION-NOTES (L795–799) — Handoff context travels through Git notes.
    - § Working Memory (L805–809) — The snapshot is a separate file discarded at integration.
    - § Working Memory (L811–812) — Working Memory lives only in the primary identity directory.
    - § Working Memory (L833) — Session notes are a personal workspace surface.
    - § USER-INBOX (L844–851) — The snapshot and inbox use legacy personal paths.
    - § USER-INBOX (L906–908) — Inbox portability uses Git notes.
    - § Handoff-Interior Toggle Pattern (L918–922) — Notes-push settings govern ordinary handoff.
    - § Handoff-Interior Toggle Pattern (L931–934) — Team handoff prompts for notes-push approval.
    - § Handoff-Interior Toggle Pattern (L936–953) — Handoff sync cascades into a notes-push interlock.
    - § Handoff-Interior Toggle Pattern (L955–962) — A dual-scope notes toggle governs default handoff.
    - § Handoff-Interior Toggle Pattern (L964–968) — The handoff probe reports notes and triggers notes publication.
    - § Handoff-Interior Toggle Pattern (L970–976) — Code push must precede notes push.
    - § Session State Portability (L1054–1057) — Portability depends on worktree-local work-unit files.
    - § The git notes mechanism (L1059–1063) — Git notes are the default portability mechanism.
    - § The git notes mechanism (L1072–1078) — Handoff saves notes and session entry loads them.
    - § The git notes mechanism (L1080–1089) — An interlock toggle releases default notes publication.
    - § Scope (L1093–1095) — Personal files join portable state automatically.
    - § SESSION-NOTES Load Error Recovery (L1105–1116) — Default session recovery diagnoses missing or stale notes.
- **3.5**

    `strategy-planning-module.md`

    - § Strategy: Planning Module · `arc-in-git` (L10–12) — Personal inbox installation depends on PM mode.
    - § What It Installs (L36–39) — The project inbox is tracked and ROADMAP is installed.
    - § What It Installs (L44–46) — Status walks meta files and waits for regeneration.
    - § What It Installs (L48–49) — Personal capture belongs exclusively to the planning module.
    - § Inbox Family (L58–60) — Personal inbox edits resolve to the primary checkout.
    - § `backlog/ATOMIC-INBOX.md` — project-shared atomic capture (L69–74) — Deletion commits record inbox absorption.
    - § Write-discipline summary (L89–92) — Routing discipline eliminates concurrent shared-file conflicts.
    - § Shared-Inbox Write Discipline (L125–131) — The drain is the only shared inbox write path.
    - § Shared-Inbox Write Discipline (L138–140) — Git history records inbox absorption.
    - § Shared-Inbox Write Discipline (L142–145) — Housekeep controls when inbox routing becomes visible.
    - § State-Dir Promotion (L166–169) — Promotion and status updates share a commit.
    - § State-Dir Promotion (L171–174) — Directory location determines commitment.
    - § Cohort Wrapper Subdirs (L192–193) — Active work stays flat.
    - § Cohort Wrapper Subdirs (L199–200) — ROADMAP discovers cohort members by walking meta files.
    - § When to Use Arc-in-Git (L206–208) — A shared Git repository eliminates state sync.
    - § When to Use Arc-in-Git (L212–221) — Branch lifetimes govern backlog freshness and contention.
    - § When to Use Arc-in-Git (L223–228) — Backlog edits converge at branch merge.
    - § When to Use Arc-in-Git (L230–234) — A live backlog requires an external tracker.
    - § Relationship to Core ARC (L242–243) — ROADMAP and the project inbox require module installation.
    - § Relationship to Core ARC (L244–246) — Personal inbox installation and flat active layout are assumed.
    - § Related Documentation (L258) — The linked ROADMAP procedure regenerates files.

    `strategy-team-coordination.md`

    - § Strategy: Team Coordination (L11–16) — Status relies on tracked active meta and work branches.
    - § Workflow Adaptations (L50–53) — Handoff uses notes, ATOMIC-INBOX is personal, branches are universal.
    - § Workflow Adaptations (L58–63) — Branch tracking governs meta and inbox conflicts.
    - § Ownership (L69–72) — Ownership is bound to a fixed active meta path.
    - § Interlock-Release Coordination (L155–159) — Task checkboxes await code commits and handoff writes notes.
    - § Session State Merge Behavior (L194–196) — Personal state has no merge conflicts by design.
    - § Concurrent Sessions (L200–205) — Concurrent metas merge to base as branch files.
    - § Cross-WU Planning Dependencies (L209–213) — Sibling planning artifacts live on their work branches.
    - § Cross-WU Planning Dependencies (L220–221) — Sibling plans are read from branch files.
    - § Cross-WU Planning Dependencies (L227–228) — ARC has no way to sync sibling planning state.
    - § ARC as Execution Layer (L251) — The execution layer keeps handoff context in session notes.
- **3.6.a**

    `strategy-configurability-architecture.md`

    - § Core commitment conventions (L95) — Task-list checkboxes live in tracked Markdown.
    - § Operational discipline conventions (L111) — Two personal files carry session state.
    - § Settings with behavioral implications (L322–325) — Sync publishes state through a notes-push interlock.
    - § Handoff-interior toggles (L336–342) — Notes-push settings govern ordinary handoff publication.
    - § Structural vs. runtime settings (L348–353) — PM mode installs ROADMAP and backlog files.

    `strategy-file-classification.md`

    - § ALL-CAPS vs. lowercase (L69–74) — ROADMAP is an installed project hub.
    - § Prefix patterns (L98–100) — The slug is the durable work-unit identity.
    - § Template placeholders (L161–163) — Personal session setup relies on legacy workspace creation.
    - § Directory naming (L187–195) — Active files use a flat layout by default.
    - § Directory naming (L191–195) — Planning creates a planning branch.

    `strategy-interlock-release-wrappers.md`

    - § Value Layers (L56–62) — The commit wrapper permits unpublished amendments.

    `strategy-task-list-formatting.md`

    - § Blank-Line Discipline (L330–334) — Meta, drafts, and canonical specs are tracked artifacts.

    `strategy-work-planning.md`

    - § Layer (L7–10) — PM mode determines backlog layout and lifecycle transitions.
    - § Draft Documents › Convention (L174–181) — Draft placement depends on creating a planning branch.
    - § Draft Documents › Convention (L183–190) — Planning branch integration retires drafts.
    - § Spec Conventions (L260–268) — Activation only flips state and renames the branch.
    - § Spec Conventions (L272–274) — A spec maps to a branch during Planning.
    - § Spec Conventions (L283–287) — Replacing a draft requires Git deletion.
    - § Anti-Patterns (L326–328) — Draft cleanup waits for planning branch integration.

    `strategy-workflow-authoring.md`

    - § Routing class tags (L176–181) — Handoff and archive require ceremony commits.
    - § Routing class tags (L194–206) — Handoff commits stored state to the code branch.
- **3.6.b**

    `TECHNICAL-OVERVIEW.md`

    - § Deployable Template System (L38–39) — All deployed work surfaces are committed.
    - § Deployable Template System (L54) — Active work surfaces are flat by default.
    - § Deployable Template System (L55–56) — ROADMAP is a deployed file.
    - § CLI Package (L74–75) — The user command transports default personal state.
    - § Customization Surfaces (L97–98) — Notes-push settings govern default state publication.
    - § Cross-Machine User State (L112–117) — Portable records attach to code commits through notes.

    `README.md`

    - § Overview (L42) — Git notes provide default session portability.
    - § Overview directory tree (L61) — Personal state in the tree travels through Git notes.
- **3.6.c** · `arc-config.yml`
    - § Branch Model (L22–25) — Branch protection governs atomic capture and backlog writes.
    - § Storage (L64) — An empty pointer leaves same-repository state and migration unexplained.
- **3.6.d**. The cross-cutting dependency map.

    `analysis-cross-cutting-dependencies.md`

    - § 4. Session State Model (L104–118, 120, 125–126) — Separate session notes and status files carry handoff state.
    - § 4. Session State Model (L119) — Task progress is staged with code commits.
    - § 4. Session State Model (L122) — Git notes provide cross-machine portability.
    - § 5. PM Mode Conditionals → Workflows with conditional logic (L145) — Backlog graduation moves branch files.
    - § 5. PM Mode Conditionals → arc-in-git exclusive artifacts (L161) — ROADMAP is an installed PM-mode artifact.
    - § 6. Branch Protection Mode (L181–184) — Full protection requires a planning branch.
    - § 6. Branch Protection Mode (L185–191) — Archive settlement requires batch branches and PRs.
- **5.1** · `strategy-storage-evolution.md`
    - § Opening check-doc statement (L3–12) — Tracked files and notes remain the default.
    - § Purpose / Why project-internal (L16–28) — The design baseline still anticipates the storage cutover.
    - § Self-Check: run this before building (L49–51) — The self-check treats the ref store as future work.
    - § One contract, pluggable backends (L64–68) — The default ref backend remains to be built.
    - § The projection (L104–110) — The archive projection is freely editable.
    - § Forward-Compat Principles › 2. Records are storage-agnostic (L144–150) — Import preserves all record formats
      unchanged.
    - § The Contract, Settled › Sync and push (L289–291) — State publication uses the code push’s atomic transaction.
    - § Sequencing (L325–331) — The serialized cutover remains future work.
    - § Relationship to Other Documents (L341–342) — The initial adapter remains the operative contract implementation.
- **5.3.a**. The head note covers both passages. The body waits for notes removal.

    `strategy-user-notes-concurrency.md`

    - § Opening concurrency contract (L3–8) — Default probes share a Git notes ref.
    - § Shared State (L10–21) — The notes ref is canonical for personal state.
- **5.3.b** · `strategy-review-projection.md`
    - § The Chunk File (L19–23) — Review chunks belong in a legacy work-unit workspace.
    - § What a Projection Guarantees (L63–65) — In-flight discovery filters branches by projection prefix.

### Out of scope, by reason

- Current at this head. Provisioning, projection and ownership rules, commitment and lifecycle terms, configuration, and
  design guidance still apply in `strategy-concurrent-work.md` (L66, 68, 79), `strategy-planning-module.md` (L36, 135,
  180, 206), `strategy-session-operations.md` (L41, 361, 533–535, 537–540, 768, 845, 1055),
  `strategy-team-coordination.md` (L21–22, 63, 250–251, 269), `strategy-work-organization.md`, `STRATEGY-INDEX.md` (L33,
  37, 91), `strategy-adr-methodology.md` (L42, 165, 167), `strategy-configurability-architecture.md` (L188, 221,
  289–297, 362), `strategy-file-classification.md` (L39, 56–58, 187–190), `strategy-quality-gates.md` (L102–105,
  112–115, 125–129), `strategy-task-list-formatting.md` (L62, 91, 318, 495, 521–522), `strategy-work-planning.md` (L42,
  165, 233), `strategy-workflow-authoring.md` (L111, 224–226), `strategy-knowledge-evolution.md` (L123–126, 147–149),
  `strategy-package-project-sync.md` (L7–9, 45–50, 64, 157–165, 167, 234–243), `strategy-pm-composition-evolution.md`,
  `strategy-procedure-evolution.md` (L111–117), `strategy-storage-evolution.md`, `.arc/README.md` (L17, 19–20, 22–24,
  36), `.arc/reference/QUICK-REFERENCE.md` (L18, 255, 312, 499), `.arc/reference/TECHNICAL-OVERVIEW.md` (L122),
  `.arc/system/arc-config.yml` (L350, 363–365), `01_verify-and-configure.md` (L40, 64, 248), `.arc/user/README.md` (L12,
  28, 42, 75), `packages/arc-framework/audits/coupling-blast-radius/README.md` (L1),
  `packages/arc-framework/src/lib/store/README.md` (L27), `packages/arc-framework/src/lib/store/kinds/review/README.md`
  (L47), `packages/arc-framework/src/lib/store/projection/README.md` (L148, 216–217, 413).
- Still-shipped machinery. Notes transport, tracked-state hooks and their ROADMAP conflict remedy, the in-repo
  compatibility backend, and related tooling stay with their removal work. The merge-gate recipe and classifier still
  ship, including the setup bullets and recipe link. These exclusions cover `strategy-session-operations.md`
  (L1067–1071, 1097–1103, 1111–1116, 1135), `strategy-team-coordination.md` (L232–235), `strategy-work-organization.md`
  (L415, 423, 427, 429–430, 1229–1232, 1235–1237), `strategy-configurability-architecture.md` (L148, 221, 227, 244,
  251), `strategy-review-projection.md`, `strategy-storage-evolution.md` (L98–100, 117, 120–124, 183–185, 197–201),
  `strategy-testing-methodology.md` (L69), `strategy-user-notes-concurrency.md`,
  `.arc/reference/templates/arc/merge-gate/README.md` (L3, 8, 14, 56, 93, 115, 124, 131–132),
  `.arc/system/.internal/githooks/README.md` (L86–89, 91, 101, 124–125, 129, 151), `.arc/system/arc-config.yml`,
  `01_verify-and-configure.md` (L207–208, 316, 339), `setup-merge-gate.md`, `.github/workflows/arc-lane-attestation.yml`
  (L91, 97, 99), `.github/workflows/ci.yml` (L78, 88, 293, 296, 439, 442), `packages/arc-framework/README.md` (L140,
  144, 152), `packages/arc-framework/src/lib/store/in-repo/README.md` (L8, 11, 16–17, 19–20, 28, 30, 32),
  `packages/arc-framework/src/lib/store/ref/import/README.md` (L1),
  `packages/arc-framework/src/scripts/cutover-window/README.md` (L36, 65, 77, 99, 103).
  The `strategy-user-notes-concurrency.md` body and its `STRATEGY-INDEX.md` row (L75–77) wait for notes removal under
  spec § 5.
- Footer policy applies to `strategy-planning-module.md` (L84), `strategy-session-operations.md` (L589),
  `strategy-work-organization.md` (L1271, 1281, 1286, 1346, 1368, 1439–1440), `strategy-configurability-architecture.md`
  (L108, 155, 186, 358, 429, 446), `strategy-file-classification.md` (L120), `strategy-workflow-authoring.md` (L204),
  `strategy-package-project-sync.md` (L182–183), `.arc/system/.internal/githooks/README.md` (L64–65).
- History policy and its safeguards apply to `strategy-concurrent-work.md`, `strategy-integration.md` (L78, 97),
  `strategy-adr-methodology.md` (L302–305), `strategy-configurability-architecture.md` (L284, 286),
  `strategy-interlock-release-wrappers.md` (L57–60), `strategy-storage-evolution.md` (L205, 218–225, 310–319, 353–354),
  `.arc/system/.internal/githooks/README.md` (L64–65).
- Relocatability and reference hygiene apply to `strategy-work-organization.md` (L358–362),
  `strategy-task-list-formatting.md` (L365–368, 484–485).
- ROADMAP and STATUS.USER remain views. Their names and view semantics still apply in `strategy-concurrent-work.md`
  (L37, 436, 441, 449), `strategy-planning-module.md` (L153–154, 157–158), `strategy-work-organization.md`,
  `strategy-knowledge-evolution.md` (L88–90), `strategy-pm-composition-evolution.md`, `strategy-storage-evolution.md`
  (L85–90, 92–96, 328), `.arc/system/arc-config.yml` (L253), `README.md` (L91).
- Ordinary code commits, checks, branch publication, and verified code delivery remain in `strategy-integration.md`
  (L78, 97), `strategy-team-coordination.md` (L144, 163–164, 166–171), `strategy-work-organization.md`,
  `strategy-adr-methodology.md` (L325), `strategy-configurability-architecture.md`,
  `strategy-interlock-release-wrappers.md`, `strategy-quality-gates.md` (L8–9, 22), `strategy-workflow-authoring.md`,
  `strategy-package-project-sync.md` (L73–75, 96–107, 130–132), `strategy-self-hosting-delivery-recovery.md` (L48,
  55–58, 69–76, 96–101), `strategy-testing-methodology.md` (L80, 201–202), `.arc/reference/PROJECT-PRD.md` (L60, 172),
  `.arc/reference/QUICK-REFERENCE.md` (L346–348, 459), `.arc/reference/TECHNICAL-OVERVIEW.md` (L122),
  `.arc/system/.internal/githooks/README.md` (L181–182), `session-handoff.md`, `integrate-work-unit.md` (L66, 305, 367,
  424, 426, 621).
- Pre-existing drift covers `strategy-session-operations.md` (L302), `strategy-file-classification.md` (L135–136),
  `strategy-work-planning.md` (L45–47), `strategy-testing-methodology.md` (L87), `.arc/README.md` (L17, 19–20, 22–24,
  36), `analysis-cross-cutting-dependencies.md` (L110, 123, 142, 146, 161–162, 164–166),
  `.arc/system/.internal/githooks/README.md` (L73, 76, 102), `README.md` (L53).
- Dated analysis, research, and acceptance records preserve their original findings in `strategy-storage-evolution.md`
  (L258–259), `analysis-arc-clearance-activation.md` (L35, 42), `analysis-beta-readiness-audit.md`,
  `analysis-cli-architecture-solid-dry-audit.md`, `analysis-conditional-content-architecture.md`,
  `analysis-load-set-scoping.md` (L50, 202), `analysis-modes-contributor-lifecycle-stress-test.md`,
  `analysis-modes-solo-dev-blind-spot-audit.md`, `analysis-stacked-delivery-build-vs-compose.md`,
  `analysis-storage-concurrency-spike.md`, `analysis-storage-editor-ergonomics-spike.md`,
  `analysis-storage-substrate-direction.md`, `analysis-test-suite-cost-baseline.md` (L93, 636, 679, 791, 874, 880, 968,
  991), `analysis-workflow-clarity-audit.md`, `research-agent-landscape.md` (L145, 272, 629),
  `research-attention-single-tasking.md` (L626), `research-concurrent-work-mechanism-layer.md` (L34, 247),
  `research-dev-methodology-integration-mapping.md` (L71, 96, 187, 232, 659, 910, 920), `research-dev-methodology.md`
  (L473, 1068), `research-doc-surface-routing.md` (L4, 16, 52, 67, 107, 116, 147), `research-local-check-cadence.md`
  (L45, 60, 155), `research-local-mode.md` (L38–39, 40, 222, 231, 253, 426), `research-planning-lifecycle.md` (L122,
  143), `research-pr-sizing-and-wu-boundary-estimation.md` (L293), `research-project-vision-document-genre.md` (L547,
  786), `research-session-lifecycle.md`, `research-storage-hard-problems.md` (L73, 109, 110, 111, 123, 136, 221),
  `research-storage-landscape-2026-07.md` (L15, 39, 41, 76, 80, 117, 144, 162, 183),
  `research-worktree-tool-convergence.md` (L723, 819, 1115, 1141, 1263), `.github/workflows/arc-lane-attestation.yml`
  (L4), `packages/arc-framework/audits/coupling-blast-radius/README.md` (L1).
- Check and agent rules retain their existing behavior in `.arc/system/arc-checks.yml`, `CLAUDE.md` (L3).
- Template exclusions cover the package scaffold of `.arc/reference/QUICK-REFERENCE.md` (L143, 194, 228–230, 341, 381),
  `packages/arc-framework/templates/user/SESSION-NOTES.md` (L1, 4, 17, 21, 29).
- Storage check-doc and family renaming are deferred for `STRATEGY-INDEX.md` (L78–81), `strategy-storage-evolution.md`
  (L13–14), `.arc/reference/PROJECT-PRD.md` (L175–176).
- ADR decisions go to the closing read, including ADR-020 as referenced in `strategy-storage-evolution.md` (L355–359).

### Tests that pin the text

- `evidence-applicability-doctrine.test.ts` preserves the shared branch content rule for Errands in
  `strategy-concurrent-work.md` § Merge ordering between concurrent work units (L266).
- `locus-methodology-contracts.test.ts` forbids retired locus mutation and liveness instructions throughout
  `strategy-concurrent-work.md` and `strategy-work-organization.md`, including § The primary worktree rests on the base
  (L335–338) and § Main-on-Main Pattern (L711–716).
- `review-fix-release.test.ts` uses the Push-Timing Reasoning heading in `strategy-session-operations.md` (L570)
  to delimit § Disposition-Approval Release.
- `decompose-doctrine-contract.test.ts` matches the surviving-origin continuation sentence in
  `strategy-work-organization.md` § Active-state decomposition (L419), through the shared assertion in the baseline and
  both negative cases.
- `review-gate-workflows.test.ts` matches the draft lock and the statement against inferring merge safety from
  agent-layer discipline in `strategy-work-organization.md` § The mechanism (host-agnostic) (L1246–1249).
- `framework-sync.test.ts` requires copy parity for `strategy-configurability-architecture.md` §§ Core commitment
  conventions, Operational discipline conventions, Settings with behavioral implications, Handoff-interior toggles, and
  Structural vs. runtime settings. The same equality covers `strategy-file-classification.md` §§ ALL-CAPS vs. lowercase,
  Prefix patterns, Template placeholders, and Directory naming, and `strategy-interlock-release-wrappers.md` § Value
  Layers. It also covers `strategy-task-list-formatting.md` § Blank-Line Discipline, `strategy-work-planning.md` §§
  Layer, Draft Documents › Convention, Spec Conventions, and Anti-Patterns, and `strategy-workflow-authoring.md` §
  Routing class tags.
- `generate-tasks-delivery-authoring-contract.test.ts` requires the two copies of `strategy-task-list-formatting.md` to
  match, including the metadata paragraph in § Blank-Line Discipline (L330–334).

`locus-methodology-contracts.test.ts` forbids the literal `arc locus release` in both strategies to guard Errand exits.
Both rewrites describe work-unit checkout release without the command literal. The assertion stays.

## Closing read

- **Readers (task 1.3.a):** two independent passes on gpt-6.2-astra at xhigh effort, through the review route, each in
  its own push-disabled clone at `c2d3569eb3` with the shipped specifications copied in. The brief carried the ADRs,
  § 1's concepts, § 4's four rules, and the landed tree; not the table, the planning-time verdicts, or the author's view.
  Their marks and reports are kept in this unit's `runs/` folder in the agents repository.
- **Reader A:** 692 marks: rule 1, 71; rule 2, 181; rule 3, 431; rule 4, 9. No marks in ADR-010, 034, 041, or the
  README.
- **Reader B:** 795 marks: rule 1, 47; rule 2, 235; rule 3, 500; rule 4, 13. No marks in ADR-010, 034, 036, 041, or
  the README.
- Both report where a shipped specification and the code differ; § For the Owner takes those § 3 does not state.

## Build progress

- **Approved for the build (2026-12-01):** Phases 1–5 under deferred review; the building delegated through the agent
  registry to gpt-6.2-sol (9:41 am CT); an atomic commit per task as the build goes, without holding them (9:41 am CT);
  a push at each phase close (9:56 am CT). Tasks stay open until the batch is approved, then close with
  `arc task close <ids> --commit <sha>` from the map below, which keeps `22100e17d1` out of any capture.
- **Commits by task:**
    - 2.1: `fa8b454105`
    - 3.1: `2e8fc22a12`
    - 3.2: `ffb50e85a8`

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
