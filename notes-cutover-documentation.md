# Notes: Cutover Documentation

## Contents

- [Sources for the Errand ADR](#sources-for-the-errand-adr)
- [ADR passages left alone](#adr-passages-left-alone)
- [The check-doc](#the-check-doc)
- [The doctrine rewrites](#the-doctrine-rewrites)
- [Captures in `USER-INBOX`](#captures-in-user-inbox)
- [Grounding basis](#grounding-basis)
- [The landed head](#the-landed-head)
- [Claims checked at the landed head](#claims-checked-at-the-landed-head)
- [Inventory at the landed head](#inventory-at-the-landed-head)
- [Closing read](#closing-read)
- [Build progress](#build-progress)
- [Writing the shipped text](#writing-the-shipped-text)
- [At landing](#at-landing)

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
- **The notes cut's owner (Owner, 1:13 pm CT 2026-12-01):** `cutover-notes-removal` takes the cut of
  `strategy-user-notes-concurrency.md`, which its specification's § Non-Goals and D6 had left to this unit and this
  specification's § 5 to it. The PM routed the decision into that unit's inbound list as `a14a10de`, beside `790237ed`,
  which carries the cut. Its plan took the cut at 1:45 pm CT, in amendment A1 of `spec-cutover-notes-removal.md`
  (store save `f2f90f3985`), so at landing the doctrine row names that unit for it.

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

### At the final head

- **Searched at `7bbf48f627`** by three readers over task 1.2's 170 files (gpt-6.2-sol, xhigh), against the
  inventory above; `main` changed no document after `c2d3569eb3`. They confirmed 226 rewritten passages and explained
  1,192 hits. A fourth found all 56 rows, § 4's table and the closing read's, recorded in their ADRs and true.
- **Nine findings held** and were corrected in task 3.R (A1): teardown's return to base in the work-organization and
  concurrent-work strategies, which holds only for a work branch ARC created; a materialized worktree's start; Ready's
  unowned work; an archived Errand's path; archive timing in the session-operations strategy; the planning module's
  in-place start; a frontline key the session-entry settings never read; and the storage analysis's link to the
  removed lane section, pinned to `c2d3569eb3` and in task 5.R (A4) to the revision its passage was written against.
- **Eleven were explained** by the inventory's reasons: the setup workflow's lane option (two) and the Git-hook
  README's ROADMAP and staging passages (two), still-shipped machinery; `analysis-cross-cutting-dependencies.md` § 5,
  pre-existing drift; the strategy index's project rows (three), the project's own section; § Person-to-Person Task
  Handoff, left as the cutover landed it (spec § 6); and `QUICK-REFERENCE.md`'s `arc sync` and `--own-state` comments
  (two), which match the verbs' help.
- **References and totals.** All 68 `§` references and 22 anchor links from tracked text into the in-scope documents
  resolve, and `lint:arc:links` passes. The recipe gives 104 Framework files and 149 installed, as stated.
- **Closing check.** At `1181dab86e` a reader re-ran both passes over the six corrected documents: seven corrections
  read true. Teardown still overclaimed, and the same sections' spawn and activation sentences fell short; all three
  were stated exactly at `8ad206cecf`, checked against `returnRetiringCheckout`, `activation-branch-plan.ts`, and an
  Errand's materialization from its recorded branch (`lib/errand/open.ts`). Two passages stand as explained: the
  primary's resting state, a rule that predates this branch and that the teardown sentence completes, and the
  configuration paragraph's resolution sentence, true of `lib/config/resolved-settings.ts`. ADR-035's fetch-timing
  paragraph (`2262258cdf`) was checked symbol by symbol in the code.
- **The landing re-run starts from `8ad206cecf`.**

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
- **Rows and reasons (task 1.3.b):** drafted per ADR range through the agent registry and checked here. Clauses made
  false by a later ADR rather than the store, and code that departs from a standing decision, take reasons, not rows.
- **Reader C (task 1.3.c):** gpt-6.2-astra at xhigh effort, in its own push-disabled clone at `c2d3569eb3`, checked
  every mark's accounting and disposition against the four rules: none unaccounted for; 69 dispositions corrected in 42
  groups, and five unmarked sentences added under existing rows. Fetch timing is the Owner's.

### New rows

| ADR     | What changes                                                                                                                                                                                                                                                                                                                                         | Rule | Superseded by         | Marks                                                                          |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | --------------------- | ------------------------------------------------------------------------------ |
| ADR-001 | P6’s traceability principle points to the store for operational state.                                                                                                                                                                                                                                                                               | 2    | —                     | A-001.03, B-001.03                                                             |
| ADR-003 | Part 1's configuration sample's comments that planned work requires branches and that all changes require branches and review: planning starts detached and state writes take no branch or review; code keeps the protection mode's rule.                                                                                                            | 2    | —                     | A-003.01, A-003.03                                                             |
| ADR-005 | Part 1’s task-completion default uses the close verb to write the marker.                                                                                                                                                                                                                                                                            | 2    | —                     | A-005.05, B-005.04, A-005.06, B-005.05                                         |
| ADR-005 | Part 2 names the CLI writes for task closure and handoff context.                                                                                                                                                                                                                                                                                    | 2    | —                     | A-005.09, A-005.10                                                             |
| ADR-008 | Part 2’s branch scope for work-unit PRDs moves to the store.                                                                                                                                                                                                                                                                                         | 1    | ADR-035 items 3 and 4 | A-008.29, B-008.28                                                             |
| ADR-012 | Record the tracked `.arc/user/.npmignore` beside the layout README.                                                                                                                                                                                                                                                                                  | 2    | —                     | B-012.22                                                                       |
| ADR-019 | The drain-time routing clause: `arc route` can place an entry directly, including into a work item's inbound list. The section names were renamed by fate before the store.                                                                                                                                                                          | 2    | —                     | A-019.24, B-019.26                                                             |
| ADR-021 | Resolve full-protection Errands at session start through the store and marker.                                                                                                                                                                                                                                                                       | 2    | —                     | A-021.06, B-021.07                                                             |
| ADR-021 | Update the May 31 launch and capture instructions to the current commands.                                                                                                                                                                                                                                                                           | 2    | —                     | A-021.25, B-021.26                                                             |
| ADR-022 | Decision § 1’s soft-failure boundary for authored artifacts. Task lists now have write-time checks and a CLI close.                                                                                                                                                                                                                                  | 2    | —                     | A-022.08, B-022.12                                                             |
| ADR-022 | Decision § 3’s assignment of values to authors. The record kind checks verb-owned fields and the writer’s authority.                                                                                                                                                                                                                                 | 2    | —                     | A-022.14, B-022.19                                                             |
| ADR-027 | Item 1’s work-unit context mechanism. The meta holds session context, and the task list remains separate.                                                                                                                                                                                                                                            | 2    | —                     | A-027.10, B-027.13                                                             |
| ADR-031 | Item 4's reason that an Errand's merge lane is undetermined at PR-open: state never rides a branch, so the planning classifier finds an Errand's pull request reviewed. Every lock-bearing pull request still opens locked.                                                                                                                          | 2    | —                     | B-031.01                                                                       |
| ADR-035 | Item 2’s backend choices and local layout. Record remote designation, the separate Git directory, and the custom-ref backend; personal state publishes with the rest on `arc sync` when a state push remote is designated.                                                                                                                           | 2    | —                     | A-035.13, A-035.14, B-035.19, B-035.15, B-035.20, A-035.28, B-035.32           |
| ADR-035 | Item 3’s scope. Integration checkpoints are machine-local.                                                                                                                                                                                                                                                                                           | 2    | —                     | A-035.16                                                                       |
| ADR-035 | Item 6’s projection and save coverage. Name command-start pickup, the file view’s scope, the conditions on archive edits, and the accepted window in which a write through an open handle after the last read can be lost (`spec-projection-substrate.md` § 17), and the writer’s refresh of other worktrees, which is advisory and can be deferred. | 2    | —                     | A-035.19, B-035.23, A-035.20, B-035.24, A-035.58, B-035.65, A-035.24, B-035.28 |
| ADR-035 | Item 7’s conflict handling at acceptance and in the Decision. Clarify version refusals, retained conflicts, and a drain’s survivor; 'no write is lost silently' carries item 6's accepted open-handle window.                                                                                                                                        | 2    | —                     | A-035.03, B-035.03, A-035.21, B-035.25, A-035.22, B-035.26, A-035.23, B-035.27 |
| ADR-035 | Item 7’s remaining exact-claim examples. Checkout claims are local; archive collisions can renumber unpublished records.                                                                                                                                                                                                                             | 2    | —                     | A-035.25, B-035.29, A-035.49, B-035.56                                         |
| ADR-035 | The per-surface rank field on each backlog stub: the ref backend defers stub ranks until a consumer needs them (`spec-storage-ref-backend.md` § 3.8); the Errand queue carries fractional ranks (New 4).                                                                                                                                             | 2    | —                     | A-035.26, B-035.30                                                             |
| ADR-035 | Item 4's merge gate that fails while the review copy is present: the cleanup before merge deletes the copy, and the draft-state lock holds the pull request where configured; no check fails while the copy is present (`spec-seam-delivery-review.md` § 12.5, § 13 item 6).                                                                         | 2    | —                     | A-035.53, B-035.60, A-035.54, B-035.61                                         |

- ADR-001, “P6’s traceability principle”. `commands/start-store.ts`, `graduate`, reads the unit’s stored identity and
  places the metadata in planning. `lib/store/registry.ts` (`KIND_MECHANISMS`) assigns the metadata and companions their
  store addresses.
- ADR-003, “Part 1's configuration sample's comments”. `placementOperation` in
  `lib/work-unit/verbs/materialize-store.ts` prepares a detached planning checkout. `routeEntry` in `lib/inbox/route.ts`
  writes captures to the store.
- ADR-005, “Part 1’s task-completion default”. `lib/work-unit/verbs/task-close.ts`, `runTaskClose`, writes the task
  marker and capture links. The completion note remains an authored edit (`spec-cutover-flip.md` § 8.4). After a base
  refresh empties the capture set, `prepareTaskClose` recommends `arc task close <ids> --state-only`. `cli.ts` exposes
  the flag and `handlers/task.ts`, `handleTaskClose`, passes it through. `spec-seam-lifecycle.md` § 9.2 describes a
  plain retry that finds the set empty.
- ADR-005, “Part 2 names the CLI writes”. `lib/store/kinds/task-list/authority-rules.ts`, `checkTaskListClose`, refuses
  a hand tick. `lib/handoff/write.ts`, `runHandoffWrite`, saves handoff context to the current unit’s meta.
- ADR-008, “Part 2’s branch scope”. `lib/work-unit/design-export.ts`, `exportWorkUnitSpec`, reads the stored spec and
  stages the one-way review copy when enabled.
- ADR-012, “Record the tracked `.arc/user/.npmignore`”. `spec-cutover-flip.md` § 1.3 requires the tracked packaging
  exclusion.
- ADR-019, “The drain-time routing clause”. `ENTRY_CONFIGS` in `lib/store/kinds/entry-configs.ts` declares `Errand` and
  `Work Unit`. `routeEntry` in `lib/inbox/route.ts` writes to the chosen list, which can be a work item's inbound list.
- ADR-021, “Resolve full-protection Errands”. `createStoreSessionProbes` in `handlers/status/store-session.ts` supplies
  stored Errands to session-init. The Work Unit wrapper stays optional.
- ADR-021, “Update the May 31 launch and capture instructions”. `runErrandOpenHandler` in `handlers/errand.ts` launches
  through `arc errand open`. Capture uses the `Errand` section. `setErrandQueue` in `lib/inbox/queue.ts` supports queue
  references in both protection modes.
- ADR-022, “Decision § 1’s soft-failure boundary”. `runTaskClose` validates the task inventory.
- ADR-022, “Decision § 3’s assignment of values to authors”. `lib/store/kinds/meta/authority-rules.ts`. This also covers
  the unmarked line 102, “The human or agent owns the instance _value_”, which the store qualifies for verb-owned
  fields.
- ADR-027, “Item 1’s work-unit context mechanism”. `runHandoffWrite`.
- ADR-031, “Item 4's reason that an Errand's merge lane is undetermined at PR-open”. `classifyPlanningPaths` in
  `lib/change-facts.ts`.
- ADR-035, “Item 2’s backend choices and local layout”. `ref/designation.ts`. `handlers/sync-state-leg.ts` skips the
  state push when none is designated.
- ADR-035, “Item 3’s scope”. `integrationCheckpointLocation` and `workItemPath`.
- ADR-035, “Item 6’s projection and save coverage”. `projectionEditResult` and `sendWriteBack` cover projection and
  save. `guardReplacement` in `lib/store/projection/replace-guard.ts` rechecks files, and `deleteAsideCopy` in
  `lib/store/projection/stampless.ts` unlinks the aside copy. `spec-storage-contract.md` D13 specifies a stat recheck.
  `spec-projection-substrate.md` § 17 records the open-handle window. `fan-out-scheduler.ts` defers and can skip the
  fan-out. The merge-base clause stands. Four interrupted replacements of files other than Markdown can merge against
  another base, a known defect `spec-cutover-flip.md` assigns to `projection-base-retention` with no amendment.
- ADR-035, “Item 7’s conflict handling at acceptance and in the Decision”. `prepareCapturedWrites` and
  `mayReplaceEntry`.
- ADR-035, “Item 7’s remaining exact-claim examples”. `mergeArchiveTree` and `readClaimedCurrentWorkUnit`.
- ADR-035, “The per-surface rank field on each backlog stub”. `compareStatusRows` in
  `packages/arc-framework/src/lib/status/render.ts` orders by priority, cohort and name. `importQueue` in
  `lib/store/ref/import/pending-entries.ts` applies fractional ranks to Errand queue entries. `spec-storage-contract.md`
  D6 and D10 specify stub ranks. `spec-storage-ref-backend.md` § 3.8 defers them.
- ADR-035, “Item 4's merge gate that fails while the review copy is present”. `exportWorkUnitSpec` in
  `packages/arc-framework/src/lib/work-unit/design-export.ts` stages the copy. `mergeIntegration` in
  `scripts/integration/merge.ts` releases the configured lock before merging. The shipped CI workflow requires `ci-ok`.
  `spec-storage-contract.md` D18 specifies a failing `merge-ok`. `spec-seam-delivery-review.md` § 12.5 and § 13 item 6
  document the draft lock and candidate-tail deletion, with an early merge able to leave the copy on base.

Code paths beginning with `lib/`, `commands/`, or `handlers/` are relative to `packages/arc-framework/src/`.

### Marks under the specification's rows

- ADR-002, “the 2026-06-29 amendment's "tracked state"” — A-002.02, B-002.02.

  The ref backend projects state (`lib/store/create.ts`, `selectStore`, and `lib/store/projection/excludes.ts`,
  `projectionExcludePatterns`). `handlers/status/session-context.ts`, `readWorkingMemoryFromStore`, reads personal
  memory from the store. The recovery load still includes tracked instruction files.

- ADR-003, “Part 1's configuration sample” — A-003.02.

  The protection labels describe code. `lib/work-unit/verbs/stub.ts`, `runStoreStub`, creates backlog metadata through a
  store transition. `lib/work-unit/verbs/materialize-store.ts`, `placementOperation`, prepares a detached planning
  checkout. `lib/inbox/route.ts`, `routeEntry`, routes captures with store writes.

- ADR-007, “Parts 4–6: notes in workflows, their setup, their degradation” — A-007.47, A-007.48, B-007.55, A-007.49,
  B-007.56, A-007.50, B-007.57, A-007.51, B-007.58, A-007.52, B-007.59, A-007.53, B-007.60, A-007.54, B-007.61,
  A-007.56, B-007.63, A-007.57, B-007.64, B-007.68, A-007.60, B-007.69, A-007.61, B-007.70, A-007.63, B-007.72,
  A-007.64, B-007.74, A-007.65, B-007.75, A-007.66, B-007.76, A-007.67, B-007.77, A-007.68, B-007.78, A-007.69,
  B-007.79, A-007.70, B-007.80, A-007.71, B-007.81, A-007.72, B-007.82, A-007.73, B-007.83, A-007.74, B-007.84,
  A-007.75, B-007.85, A-007.76, B-007.86, A-007.77, B-007.87, A-007.98, B-007.118, A-007.100.

  Includes the April 15 amendment’s personal-session-context clause and its restatement. ADR-035 items 3 and 8 cover
  state storage and note retirement. `commands/agenda/context.ts`, `readHandoffFields`, reads the unit’s stored meta.
  `lib/handoff/write.ts`, `runHandoffWrite`, writes its session context. `lib/store/store-imported.ts`,
  `refuseWriteIfStoreImported`, refuses legacy notes operations on the selected ref backend. `handlers/sync.ts`,
  `finishStoreSync`, uses the store leg for exchange.

- ADR-008, “§ 7d: the standalone handoff commit” — A-008.53, B-008.50, A-008.54, B-008.51, A-008.55, B-008.52, B-008.53.

  The clause and its explanation describe the old conditional commit. `lib/handoff/write.ts`, `runHandoffWrite`, writes
  the unit’s session context and anchors through the store, with `HEAD` read as evidence.

- ADR-009, “Part 3's preservation of ADR-008's conditional handoff commit”: A-009.02, A-009.06, A-009.21, B-009.03,
  B-009.07, B-009.21. The installation sentence applies to ROADMAP and the Part 3 sentence preserves the conditional
  commit. Status now derives from the store and handoff persists the meta.

- ADR-009, “the reason larger teams need an external tracker”: A-009.10, B-009.12. Entry merging handles shared inboxes
  across branches within the design envelope.

- ADR-012, “Part 1's tracked `active/` and freeform personal directory”: A-012.11, A-012.12, A-012.13, A-012.17,
  A-012.22, A-012.36, A-012.37, A-012.38, A-012.39, A-012.40, A-012.41, A-012.42, A-012.62, A-012.63, A-012.64,
  B-012.20, B-012.23, B-012.24, B-012.28, B-012.33, B-012.50, B-012.51, B-012.52, B-012.53, B-012.54, B-012.55,
  B-012.56, B-012.69, B-012.74, B-012.75, B-012.76, B-012.77, B-012.78. Shared backlog and active state move to records.
  Routing can target a work item's inbound list. Personal write-back recognizes prescribed files and eligible `scratch/`
  files. The freeform-content clause is covered here, and the earlier filenames stay as history.

- ADR-012, “Part 2's commit footer as the canonical completion record”: A-012.18, B-012.29. The mark concerns the
  completion record.

- ADR-012, “Part 3's later amendments, which its Status line does not cover”: A-012.65, A-012.66, A-012.67, A-012.69,
  A-012.70, A-012.71, A-012.72, A-012.73, A-012.74, A-012.75, A-012.76, A-012.77, A-012.78, A-012.79, A-012.80,
  A-012.81, A-012.82, B-012.79, B-012.80, B-012.81, B-012.82, B-012.83, B-012.85, B-012.86, B-012.87, B-012.88,
  B-012.89, B-012.90, B-012.91, B-012.92, B-012.93, B-012.94, B-012.95, B-012.96, B-012.97, B-012.98, B-012.99,
  B-012.100, B-012.101, B-012.102, B-012.103, B-012.104. The notes channel is replaced. This row applies to the notes
  portions of the April 25 sentence pairs.

- ADR-012, “Part 1's identity key naming the notes refs”: A-012.14, A-012.15, A-012.58, B-012.25, B-012.26, B-012.70.
  Identity still names the personal workspace. Work-unit handoff writes session context to the meta.

- ADR-016, “status-file updates and the handoff commit”: A-016.08, A-016.09, A-016.13, A-016.14, A-016.19, A-016.20,
  A-016.21, B-016.07, B-016.09, B-016.13, B-016.14, B-016.20, B-016.21, B-016.22. Handoff is a store write.
  `finishStoreSync` publishes state before the branch leg.

- ADR-016, “handoff's list of interior actions”: A-016.07, A-016.15, B-016.06, B-016.15, B-016.16. Handoff retains its
  ceremony. The notes-ref race and its push-timing rationale give way to store concurrency.

- ADR-017, “notes push and its pairing with the branch push”: A-017.01, A-017.05, A-017.06, B-017.01, B-017.07,
  B-017.08. The row expressly covers the notes configuration and paired cells. `finishStoreSync` uses separate state and
  branch outcomes.

- ADR-018, “its example that ceremony commits use raw `git commit`”: A-018.02, B-018.02. The named lifecycle state
  updates write the store.

- ADR-019, “Surface 1: one branch from planning”: A-019.09, A-019.10, A-019.11, A-019.12, A-019.13, A-019.14, A-019.15,
  A-019.16, A-019.17, A-019.19, A-019.20, A-019.23, A-019.25, A-019.27, A-019.28, A-019.29, A-019.30, B-019.11,
  B-019.12, B-019.13, B-019.14, B-019.15, B-019.16, B-019.17, B-019.19, B-019.20, B-019.22, B-019.23, B-019.25,
  B-019.27, B-019.29, B-019.30, B-019.31, B-019.32. Planning is branchless. The former sweep writes the store. Placement
  and UID are authoritative, and named views can project additional metas. Capture edits can persist directly and
  ROADMAP is derived. The `deferred` arm was never a supported value, an earlier discrepancy left alone.

- ADR-019, “the definition of a work unit, with a branch and a pull request”: A-019.22, B-019.24. A planning work unit
  can finish without either.

- ADR-019, “the four-surface capture list”, line 184. The capture model also includes a work item’s inbound list and
  a full-protection Errand’s description.

- ADR-021, “the Decision that an Errand is "fully consumed when its commit lands"”: A-021.04, A-021.05, A-021.07,
  A-021.21, A-021.23, A-021.24, A-021.26, B-021.04, B-021.05, B-021.08, B-021.09, B-021.22, B-021.24, B-021.25,
  B-021.27. Full-protection Errands have a stored record and lifecycle. The queue and origin rules follow New 1–4 and 6.

- ADR-021, “its 1:1 relaxation's statement that ADR-019's "one WU = one branch"”: A-021.08, B-021.10. Pre-activation
  work units can be branchless.

- ADR-021, “the concurrency oracle's in-flight detection from remote refs and pull requests”: A-021.14, A-021.15,
  A-021.16, B-021.13, B-021.14, B-021.16. `deriveStoreInFlight` lists the store.

- ADR-021, “the lighter merge gate, its lane half”: B-021.15. The planning/grooming lane is the covered clause. The
  capture and coordination doctrine stands.

- ADR-022, “`SESSION-NOTES` as a member”: A-022.09, B-022.13, A-022.17, B-022.22, A-022.22, B-022.27. This covers the
  ROADMAP and `STATUS.PROJECT` clause alongside the membership change, while the template clauses stand undelivered.

- ADR-024, “nesting held only in the work unit's `Cohort` path”: A-024.06, B-024.07, A-024.08, B-024.10, B-024.08,
  A-024.09. The store’s membership check is the enforcing guard. Line 83’s “Purpose-only” description still applies to
  authored coordination, and a nested grouping’s stored document must also name its parent.

- ADR-024, “the definition of the work unit as a leaf deliverable”: A-024.05, B-024.06

- ADR-025 and ADR-035, “the Status note and item 9”: A-025.01, B-025.01, A-035.29, B-035.33, A-035.30, B-035.34

  `spec-cutover-flip.md` § 8.16 keeps append-only and defers configurable history policy.

- ADR-026, “items 2, 3, and 4”: A-026.08, B-026.08, A-026.09, B-026.09, A-026.10, B-026.10

- ADR-026, “item 1's examples of mechanics”: A-026.07, B-026.07, A-026.13, B-026.13, A-026.14, B-026.14, A-026.15,
  B-026.15, A-026.16, B-026.17, A-026.17, B-026.18, A-026.18, B-026.19, A-026.19, B-026.20

- ADR-027, “the opening's "tracked by git history"”: A-027.03, B-027.06, A-027.08, B-027.11, A-027.09, B-027.12,
  A-027.11, B-027.14, A-027.12, B-027.15

- ADR-027, “item 3's rejection of a same-slug collision”: A-027.13, B-027.16

- ADR-029, “"grooming lane releases before arming auto-merge"”: A-029.02, B-029.03

- ADR-031, “"lanes that land unreviewed"”: A-031.01, B-031.02

- ADR-033, “the sources a checkout's role derives from”: A-033.05, B-033.07, A-033.06, A-033.08, B-033.09. The
  subject-scoped confirmation fallback still applies when authority cannot be established.

- ADR-033, “promotion's commit before settlement”: A-033.07, B-033.08, A-033.09, B-033.11, A-033.10, B-033.12. The same
  sentence’s grooming and housekeeping claims and its complete-basis transaction fall under “the synced identity ref
  carries none”.

- ADR-033, “"the synced identity ref carries none"”: A-033.11, B-033.13. Line 65’s path locality holds, and shared
  identity now uses project work-item refs for Errands and per-person claims refs for grooming and housekeeping. Line 83
  likewise names the retired identity ref, while `parentCheckoutPath` still comes from the machine-local checkout
  marker.

- ADR-035, “item 7's 2026-09-29 amendment”: A-035.46, B-035.52, A-035.47, B-035.53, A-035.48, B-035.54, B-035.55. The
  projection clause is the captured defect `dfa2f066`.

- ADR-035, “item 10's 2026-09-29 amendment”: A-035.55, B-035.62

### Marks left alone, by reason

- **Names a moved artifact.** ADR-001 (A-001.02, B-001.02, A-001.04, A-001.05, B-001.04) · ADR-008 (A-008.14, B-008.14,
  A-008.38, B-008.36).

  ADR-001 lists its conventions. ADR-008 names ROADMAP in an artifact list and a classification table.

- **Rule 3, context at the time.** ADR-005 (A-005.01, A-005.02, B-005.01) · ADR-007 (A-007.01, B-007.01, A-007.02,
  B-007.02, A-007.03, B-007.03, A-007.04, B-007.04, A-007.05, B-007.05, A-007.06, B-007.06, A-007.07, B-007.07,
  A-007.08, B-007.08, A-007.09, B-007.09, A-007.10, B-007.10, A-007.11, B-007.11, B-007.12, B-007.13, B-007.14,
  B-007.15, B-007.40) · ADR-008 (B-008.01, A-008.01, B-008.02, B-008.03, A-008.02, A-008.03, B-008.04, A-008.04,
  B-008.05, A-008.05, B-008.06, A-008.06, B-008.07, A-008.07, B-008.08, A-008.08, B-008.09, A-008.09, B-008.10,
  A-008.10, B-008.11, B-008.12) · ADR-009 (B-009.01, B-009.02) · ADR-012 (A-012.01, A-012.02, A-012.03, A-012.04,
  A-012.05, A-012.06, A-012.07, A-012.08, A-012.09, A-012.10, B-012.01, B-012.02, B-012.03, B-012.04, B-012.05,
  B-012.06, B-012.07, B-012.08, B-012.09, B-012.10, B-012.11, B-012.12, B-012.13, B-012.14, B-012.15) · ADR-016
  (A-016.01, A-016.02, A-016.03, A-016.04, A-016.05, A-016.06, B-016.01, B-016.02, B-016.03, B-016.04, B-016.05) ·
  ADR-018 (A-018.01, B-018.01) · ADR-019 (A-019.01, A-019.02, A-019.03, A-019.04, A-019.05, A-019.06, B-019.01,
  B-019.02, B-019.03, B-019.04, B-019.05, B-019.06) · ADR-020 (B-020.01) · ADR-021 (A-021.01, A-021.02, B-021.01,
  B-021.02).

  Includes the original research claims and the problems that motivated the decisions.

  ADR-007’s argument concerns preserving the code branch’s history, and Part 2’s Status records its supersession.

- **Rule 3, planning coordination.** ADR-005 (A-005.08, B-005.07, A-005.07, B-005.06) · ADR-007 (A-007.62, B-007.71) ·
  ADR-012 (A-012.51, A-012.52, A-012.53, A-012.54, A-012.55, A-012.56, A-012.57, B-012.65, B-012.66, B-012.67, B-012.68)
  · ADR-019 (A-019.32, B-019.35) · ADR-020 (A-020.12, A-020.13, A-020.14, A-020.15, B-020.16, B-020.17, B-020.18,
  B-020.20).

  The candidate session method inventory and the WU2 implementation assignment record planning at the time.

  ADR-005 illustrates a method override reserved for later work, and ADR-038 kept method overrides.

  ADR-019’s forward-only migration preserved the archive it migrated without retroactive field backfill.

- **Rule 3, consequences as weighed at the time.** ADR-003 (B-003.29, B-003.30, B-003.31, B-003.32, B-003.33, B-003.34)
  · ADR-005 (A-005.16, B-005.13, A-005.17, B-005.12, A-005.18, B-005.14, A-005.19, B-005.15, A-005.20, B-005.16,
  A-005.21, B-005.17, B-005.18, A-005.22, A-005.23) · ADR-007 (B-007.73, B-007.88, A-007.78, B-007.89, B-007.90,
  A-007.79, B-007.91, A-007.80, B-007.92, A-007.81, B-007.93, B-007.94, B-007.95, B-007.96, A-007.82, B-007.97,
  A-007.83, B-007.98, A-007.84, B-007.99, A-007.85, B-007.100, B-007.101, A-007.86, B-007.102, B-007.103, A-007.87,
  B-007.104, A-007.88, B-007.106, B-007.105, A-007.89, B-007.107, A-007.90, B-007.108, A-007.91, B-007.109, A-007.92,
  B-007.110, A-007.93, B-007.111, A-007.94, B-007.112, A-007.95, B-007.113, A-007.96, B-007.114, B-007.115) · ADR-008
  (A-008.56, B-008.54, A-008.57, B-008.55, B-008.56, A-008.58, B-008.58, B-008.57) · ADR-009 (A-009.22, A-009.23,
  A-009.24, A-009.25, B-009.22, B-009.23, B-009.24) · ADR-012 (A-012.43, A-012.44, A-012.45, A-012.46, A-012.47,
  A-012.48, A-012.49, A-012.50, B-012.57, B-012.58, B-012.59, B-012.60, B-012.61, B-012.62, B-012.63, B-012.64) ·
  ADR-016 (A-016.10, A-016.11, A-016.12, A-016.16, A-016.17, A-016.18, B-016.08, B-016.10, B-016.11, B-016.12, B-016.17,
  B-016.18, B-016.19) · ADR-017 (A-017.02, A-017.03, B-017.02, B-017.03) · ADR-019 (A-019.33, A-019.34, A-019.35,
  A-019.36, A-019.37, A-019.38, A-019.39, B-019.36, B-019.37, B-019.38, B-019.39, B-019.40, B-019.41, B-019.42,
  B-019.43, B-019.44) · ADR-020 (A-020.11, B-020.14, B-020.15, B-020.19) · ADR-021 (A-021.17, A-021.18, A-021.19,
  B-021.17, B-021.19, B-021.20, B-021.18).

  Includes the rationale for old notes cleanup and the rebase and notes-sync risks weighed for that design.

  ADR-017's precedent paragraphs describe the original matrix. ADR-021's branch-to-path migration was weighed before the
  store oracle.

- **Rule 3, mechanisms or artifacts retired before the cutover.** ADR-002 (A-002.01, B-002.01) · ADR-003 (A-003.04,
  B-003.01, A-003.05, B-003.02, A-003.06, B-003.03, A-003.07, B-003.04, A-003.08, B-003.05, A-003.09, B-003.06,
  A-003.10, B-003.07, A-003.11, B-003.08, A-003.12, B-003.09, A-003.13, B-003.10, A-003.14, B-003.11, A-003.15,
  B-003.12, A-003.16, B-003.13, B-003.14, A-003.17, B-003.15, A-003.18, A-003.19, A-003.20, B-003.16, A-003.21,
  B-003.17, A-003.22, A-003.23, B-003.18, A-003.24, B-003.19, A-003.25, B-003.20, A-003.26, B-003.21, A-003.27,
  B-003.22, A-003.28, B-003.23, A-003.29, B-003.24, A-003.30, B-003.25, A-003.31, B-003.26, B-003.27, B-003.28) ·
  ADR-004 (A-004.01, A-004.02, B-004.01) · ADR-005 (A-005.03, B-005.02, A-005.04, B-005.03, A-005.11, A-005.12,
  B-005.08, A-005.13, B-005.09, A-005.14, B-005.10, A-005.15, B-005.11) · ADR-006 (A-006.01, B-006.01, A-006.02) ·
  ADR-007 (A-007.12, B-007.16, A-007.13, B-007.17, A-007.14, B-007.18, B-007.19, B-007.20, B-007.21, B-007.22, B-007.23,
  B-007.24, B-007.25, A-007.15, B-007.26, A-007.16, B-007.27, A-007.17, A-007.18, A-007.19, B-007.28, A-007.20,
  B-007.29, B-007.30, A-007.21, B-007.31, A-007.22, B-007.32, A-007.23, B-007.33, A-007.24, A-007.25, A-007.26,
  B-007.34, A-007.27, B-007.35, A-007.28, B-007.37, A-007.29, B-007.42, A-007.30, B-007.43, B-007.44, A-007.31,
  B-007.45, A-007.32, B-007.46, A-007.33, B-007.47, A-007.34, B-007.48, A-007.35, A-007.36, A-007.37, A-007.38,
  A-007.39, B-007.49, B-007.50, A-007.40, B-007.51, A-007.41, A-007.42, A-007.43, A-007.44, B-007.52, A-007.45,
  B-007.53, A-007.46, B-007.54, A-007.55, B-007.62, B-007.65, A-007.58, B-007.66, A-007.59, B-007.67, A-007.97,
  B-007.116, B-007.117, A-007.99, B-007.119) · ADR-008 (A-008.11, B-008.13, A-008.12, A-008.13, A-008.15, B-008.15,
  A-008.16, A-008.17, B-008.16, A-008.18, B-008.17, A-008.19, B-008.18, A-008.20, B-008.19, A-008.21, A-008.22,
  B-008.20, A-008.23, B-008.21, A-008.24, B-008.22, B-008.23, B-008.24, A-008.25, B-008.25, A-008.26, A-008.27,
  A-008.28, B-008.27, A-008.30, B-008.29, A-008.31, B-008.30, A-008.32, B-008.31, A-008.33, B-008.32, A-008.34,
  B-008.33, A-008.35, B-008.34, A-008.36, B-008.35, A-008.37, A-008.39, B-008.37, A-008.40, A-008.41, B-008.38,
  A-008.42, A-008.43, B-008.39, A-008.44, B-008.40, A-008.45, B-008.41, A-008.46, B-008.42, A-008.47, B-008.43,
  A-008.48, B-008.44, B-008.45, A-008.49, B-008.46, A-008.50, B-008.47, B-008.48, A-008.51, B-008.49, A-008.52) ·
  ADR-009 (A-009.01, A-009.03, A-009.04, A-009.05, A-009.07, A-009.08, A-009.09, A-009.11, A-009.12, A-009.13, A-009.14,
  A-009.15, A-009.16, A-009.17, A-009.18, A-009.19, A-009.20, B-009.04, B-009.05, B-009.06, B-009.08, B-009.09,
  B-009.10, B-009.13, B-009.14, B-009.15, B-009.16, B-009.17, B-009.18, B-009.19, B-009.20) · ADR-011 (A-011.01,
  B-011.01) · ADR-012 (A-012.16, A-012.19, A-012.20, A-012.21, A-012.59, A-012.60, A-012.68, B-012.16, B-012.17,
  B-012.18, B-012.19, B-012.21, B-012.27, B-012.30, B-012.31, B-012.32, B-012.71, B-012.72, B-012.84) · ADR-013
  (A-013.01, A-013.02, A-013.03, A-013.04, A-013.05, A-013.06, B-013.01, B-013.02, B-013.03, B-013.04, B-013.05,
  B-013.06) · ADR-015 (B-015.01, B-015.03) · ADR-019 (A-019.26, B-019.28) · ADR-020 (A-020.10, B-020.13) · ADR-021
  (A-021.22).

  ADR-009 Parts 1–3 and ADR-012’s supersession list cover the old PM packaging, personal files, and ADR-007 Parts 1–3.
  ADR-013’s April 20 amendment replaces the aggregate methods and extensions files. ADR-038’s Decision retires the
  extension mechanism. `7bd13de6de` replaced the singleton status file, and ADR-019’s Decision, surface 3, records the
  move from per-unit status to meta.

  The old status, capture and extension mechanisms were retired in `spec-work-organization-reform.md`,
  `spec-work-routing-discipline.md`, and `spec-retire-extension-points.md`. The ADR-021 queue-key rationale concerns the
  old `ERRANDS.md` queue. The `plan-*` name retired before the flip (`spec-work-organization-reform.md` R67). The draft
  still anchors planning and `handlers/plan.ts` reads the stored draft by work-item identity.

- **True at this head.** ADR-006 (A-006.03, B-006.02) · ADR-008 (B-008.26) · ADR-009 (B-009.11) · ADR-011 (B-011.02) ·
  ADR-015 (A-015.01, B-015.02) · ADR-021 (B-021.23) · ADR-022 (A-022.01, B-022.18, B-022.50) · ADR-024 (A-024.07,
  B-024.09) · ADR-025 (A-025.02, B-025.04, A-025.03, B-025.05, B-025.02, B-025.03, B-025.06) · ADR-026 (B-026.16) ·
  ADR-027 (A-027.07, B-027.10) · ADR-032 (A-032.04) · ADR-033 (B-033.01) · ADR-035 (A-035.17).

  The two Scrum mappings can still coexist with ARC’s task record. `lib/work-unit/verbs/task-close.ts`, `readTaskBasis`
  and `runTaskClose`, read and update the unit’s task record regardless of where a team reports status.

  ADR-008’s sequencing is a function of the derived status view.

  ADR-009’s assessment that informal coordination works well with a few writers still holds.

  ADR-011’s session state projects into `.arc/`, where a skill reads it.

  ADR-015’s sentence concerns the responsibility model, which local mode preserves.

  ADR-021 treats an unstarted capture as a queued intention and reserves Errand in execution for work that has
  started.

  ADR-022 still cites ADR-019 for a meta that exists from stub creation through archival.

  ADR-022 still assigns the field set, legal values, defaults and transitions to code.

  ADR-022’s file-as-record rule still applies to the remaining members, including the meta that now carries note text.

  ADR-024’s replay check for an existing block for the same event shipped before the store.

  The pushed-branch discipline is still in DEV-RULES.ARC and `detectPushDestructive` rejects force-with-lease.

  ADR-026’s physical checkout and branch deletion remain post-merge steps.

  ADR-027’s one-sitting sizing rule for Errands stands.

  ADR-032’s contention decision stands, and in-place primary occupancy was available before the store.

  ADR-033 still derives role from the ownership marker, lifecycle, transient identity and Git topology.

  ADR-035 already assigns work-unit research companions to the store as work-unit artifacts.

- **True at this head for Git notes as a Git mechanism.** ADR-007 (B-007.36, B-007.38, B-007.39, B-007.41).

  Ordinary fetch and push omit notes without a notes refspec. `commands/user/push-fetch.ts`, `runUserPush` and
  `runUserFetch`, select notes refs explicitly. `lib/user-sync/notes-ref.ts`, `readNotesRefHistory` and
  `readNoteContentAtAnnotatedCommit`, show that notes have their own ref history and annotate code commits without
  changing the code branch. Distinct object annotations can coexist in the notes tree.

- **Rule 3, alternatives.** ADR-019 (A-019.07, A-019.08, B-019.07, B-019.08, B-019.09, B-019.10) · ADR-021 (A-021.03,
  B-021.03).

- **Rule 3, original pre-CLI ROADMAP rollout.** ADR-019 (A-019.31, B-019.33, B-019.34).

  The hand-maintenance sentence records the rollout. The adjacent ROADMAP mechanism has a row. The PROJECT-STATUS
  replacement sentence describes the earlier retirement.

- **Rule 1, already recorded in ADR-012's Status.** ADR-012 (A-012.23, A-012.24, A-012.25, A-012.26, A-012.27, A-012.28,
  A-012.29, A-012.30, A-012.31, A-012.32, A-012.33, A-012.34, A-012.35, B-012.34, B-012.35, B-012.36, B-012.37,
  B-012.38, B-012.39, B-012.40, B-012.41, B-012.42, B-012.43, B-012.44, B-012.45, B-012.46, B-012.47, B-012.48,
  B-012.49).

  Part 3 already names ADR-035. Item 8 ends Git-notes portability, including the original Part 3 switches and commands.

- **Rule 1, already recorded in ADR-021's 2026-10-09 amendment.** ADR-021 (A-021.11, A-021.12, A-021.13, B-021.11,
  B-021.12).

  It names ADR-037 and retires tracking criterion 3 and the create rule. ADR-037's four questions apply to both creation
  and maintenance.

- **Already corrected before the cutover.** ADR-017 (A-017.04, B-017.04).

  ADR-017's 2026-07-14 amendment permits zero candidates. `lib/release/wu-resolution.ts` (`unresolvedOccupancy`) and
  `handlers/release/commit.ts` distinguish an empty checkout from an ambiguous resolution.

- **Rule 4, waits for removal of the planning merge-gate recipe, install entries, and planning classifier.** ADR-021
  (A-021.20, B-021.21).

  The conditional `merge-ok` recipe is still shipped under `reference/templates/arc/merge-gate/`.

  The draft-lock decision stands.

- **Outside this unit by decision, contributor planning.** ADR-012 (A-012.61, B-012.73) · ADR-014 (A-014.01, A-014.02,
  A-014.03, A-014.04, A-014.05, A-014.06, A-014.07, A-014.08, A-014.09, A-014.10, A-014.11, A-014.12, A-014.13,
  A-014.14, A-014.15, A-014.16, A-014.17, A-014.18, A-014.19, A-014.20, A-014.21, A-014.22, A-014.23, A-014.24,
  A-014.25, A-014.26, A-014.27, A-014.28, A-014.29, A-014.30, A-014.31, A-014.32, A-014.33, B-014.01, B-014.02,
  B-014.03, B-014.04, B-014.05, B-014.06, B-014.07, B-014.08, B-014.09, B-014.10, B-014.11, B-014.12, B-014.13,
  B-014.14, B-014.15, B-014.16, B-014.17, B-014.18, B-014.19, B-014.20, B-014.21, B-014.22, B-014.23, B-014.24,
  B-014.25, B-014.26, B-014.27, B-014.28, B-014.29, B-014.30, B-014.31, B-014.32, B-014.33, B-014.34, B-014.35,
  B-014.36, B-014.37, B-014.38, B-014.39, B-014.40, B-014.41, B-014.42, B-014.43, B-014.44, B-014.45).

  ADR-014 and ADR-012's handoff of contributors' task lists to it are reserved.

- **Outside this unit by decision, ADR-020's decisions.** ADR-020 (A-020.01, A-020.02, A-020.03, A-020.04, A-020.05,
  A-020.06, A-020.07, A-020.08, A-020.09, B-020.02, B-020.03, B-020.04, B-020.05, B-020.06, B-020.07, B-020.08,
  B-020.09, B-020.10, B-020.11, B-020.12).

  ADR-020 remains Proposed.

- **Outside this unit by decision, footer format.** ADR-019 (A-019.21) · ADR-021 (B-021.06).

  A footer's format is distinct from the completion-record clause covered above.

- **True at this head, manual still stops the interlock at the configured step.** ADR-016 (A-016.22, B-016.23).

  `decideWorktree` and `finishStoreSync` in `handlers/sync.ts` keep a manual branch leg idle while the independent state
  leg runs.

- **True at this head, the sync decision still lives in the sync handler.** ADR-017 (B-017.06).

  `handlers/sync.ts` owns `decideMatrix`, `decideWorktree` and `finishStoreSync`. `handlers/sync-audit.ts` writes the
  audit entry.

- **True at this head, with-integration still invokes archive inline.** ADR-019 (B-019.18).

  `integrate-work-unit.md` Step 8 still invokes archive inline. Integration composes the release and completion notes
  before archive is called, a division of work that predates the store.

- **True at this head, named dependencies still feed ROADMAP tier grouping.** ADR-019 (B-019.21).

  `writeMetaDependsOn` in `lib/store/kinds/meta/bullet-writers.ts` preserves the list. `readStoreProjectViewInput` in
  `lib/status/store-project-input.ts` resolves those edges for the tier renderer in `lib/status/project-view.ts`.

- **Rule 3, Context and alternatives weighed at the time.** ADR-022 (A-022.02, B-022.01, A-022.03, B-022.02, A-022.04,
  B-022.06, A-022.05, B-022.08, A-022.06, B-022.09, A-022.07, B-022.10, B-022.03, B-022.04, B-022.05, B-022.07).

- **Already amended on 2026-09-29 by ADR-035 items 3 and 5–8. File-as-record and entry merge replace the rendered
  record, and the amendment redirects the editable-region and interim-storage clauses.** ADR-022 (A-022.10, B-022.14,
  A-022.11, B-022.15, A-022.12, B-022.16, A-022.13, B-022.17, A-022.15, B-022.20, A-022.16, B-022.21, A-022.18,
  B-022.24, A-022.19, B-022.25, A-022.24, B-022.30, B-022.11, B-022.23).

- **The decision stands and has not been delivered; its delivery is planned (`draft-operational-state-docs.md`); no
  amendment.** ADR-022 (A-022.20, A-022.21, B-022.26).

- **Rule 3, extension points retired before the flip under ADR-038.** ADR-022 (A-022.23, B-022.28).

- **Rule 3, planning coordination and historical interim state.** ADR-022 (A-022.25, B-022.31, A-022.36, A-022.37,
  B-022.45, A-022.38, B-022.46, A-022.39, B-022.47, A-022.40, B-022.48, A-022.41, B-022.29, B-022.44, B-022.49).

- **Rule 3, consequences and risks weighed at the time.** ADR-022 (A-022.26, B-022.32, A-022.27, B-022.33, A-022.28,
  B-022.36, A-022.29, B-022.37, A-022.30, B-022.38, A-022.31, B-022.39, A-022.32, A-022.33, B-022.40, A-022.34,
  B-022.42, A-022.35, B-022.43, B-022.34, B-022.35, B-022.41) · ADR-024 (A-024.10, B-024.11, A-024.11, B-024.12,
  A-024.12, B-024.13).

- **Rule 3, Context and consequences weighed at the time.** ADR-023 (A-023.01, B-023.01, A-023.02, A-023.03, A-023.04,
  B-023.02).

- **Rule 3, Context and rejected alternatives.** ADR-024 (A-024.01, B-024.01, A-024.02, B-024.03, A-024.03, B-024.04,
  A-024.04, B-024.05, B-024.02).

- **True at this head as concurrency doctrine. `workUnitRights` still resolves a single owner for a started work unit.
  Shared backlog edit rights do not assign ownership.** ADR-025 (B-025.07, A-025.04, B-025.08).

  Overlapping work still requires coordination with its owner for both files and entries.

- **Rule 3, storage forward-compatibility rationale and risk weighed at the time. `selectStore` now uses the ref backend
  by default, and `exportWorkUnitSpec` can stage a temporary review copy.** ADR-025 (A-025.05, A-025.06, B-025.09,
  B-025.10).

- **Rule 3, Context, rejected alternatives and consequence weighed at the time.** ADR-026 (A-026.01, B-026.01, A-026.02,
  B-026.03, A-026.03, B-026.04, A-026.04, A-026.05, A-026.06, B-026.06, A-026.12, B-026.12, B-026.02, B-026.05,
  A-026.11, B-026.11).

  The sentence records what the parked-state implementation demonstrated before the full backend.

- **Rule 3, Context, alternatives and consequences weighed at the time.** ADR-027 (A-027.01, B-027.03, A-027.02,
  B-027.04, A-027.14, B-027.18, A-027.15, B-027.20, A-027.16, B-027.22, A-027.17, B-027.24, A-027.18, B-027.25,
  B-027.01, B-027.02, B-027.05, B-027.17, B-027.19, B-027.21, B-027.23) · ADR-033 (A-033.01, B-033.03, A-033.02,
  B-033.04, A-033.03, B-033.05, A-033.04, B-033.06, A-033.12, B-033.14, A-033.13, A-033.14, B-033.15, A-033.15,
  B-033.17, B-033.02, B-033.16).

- **Already amended on 2026-10-09. ADR-037’s Decision makes questions 2–4 the derivation floor; question 1 keeps the
  scale axis.** ADR-027 (A-027.04, B-027.07, A-027.05, B-027.08, A-027.06, B-027.09).

- **Rule 3, pre-cutover architecture retired in full by ADR-029, with its implementation planning and consequences as
  weighed at the time.** ADR-028 (A-028.01, B-028.01, A-028.02, B-028.02, A-028.03, B-028.03, A-028.04, B-028.04,
  A-028.05, B-028.09, A-028.06, B-028.10, A-028.07, B-028.11, A-028.08, B-028.14, A-028.09, A-028.10, B-028.16,
  A-028.11, B-028.18, A-028.12, B-028.19, B-028.05, B-028.06, B-028.07, B-028.08, B-028.12, B-028.13, B-028.15,
  B-028.17, B-028.20).

- **Already amended on 2026-08-04. ADR-031 Decision items 1–4 replace the `arc-cleared` mechanism and push re-lock with
  draft state.** ADR-029 (A-029.01, B-029.01, B-029.02).

- **Rule 3, consequence as weighed for `arc-cleared`.** ADR-029 (A-029.03, B-029.04).

- **Rule 3, Context and an extension mechanism retired before the flip under ADR-038.** ADR-030 (A-030.01, B-030.01).

- **Rule 3, risks weighed for the then-current lanes.** ADR-031 (A-031.02, B-031.03, A-031.03, B-031.04).

- **Rule 3, Context and consequences weighed at the time, including the prior liveness and identity machinery.** ADR-032
  (A-032.01, B-032.01, A-032.02, B-032.02, A-032.03, B-032.03, A-032.05, B-032.07, A-032.06, B-032.08, B-032.04,
  B-032.05, B-032.06).

- **Rule 3, acceptance evidence, Context, alternatives and consequences weighed at the time.** ADR-035 (A-035.01,
  B-035.01, A-035.02, B-035.02, A-035.04, B-035.06, A-035.05, B-035.08, A-035.06, B-035.09, A-035.07, B-035.12,
  A-035.08, B-035.13, A-035.15, B-035.21, A-035.33, B-035.38, A-035.34, B-035.39, A-035.35, B-035.41, A-035.36,
  B-035.42, A-035.37, B-035.43, A-035.38, B-035.44, A-035.39, B-035.46, A-035.40, A-035.41, B-035.47, A-035.42,
  B-035.48, A-035.43, B-035.49, A-035.44, B-035.50, A-035.45, B-035.51, A-035.56, B-035.63, B-035.04, B-035.05,
  B-035.07, B-035.10, B-035.11, B-035.37, B-035.40, B-035.45, A-035.32, B-035.36).

- **Rule 4, waits for removal of the in-repo store and capability arms. `selectStore` still exposes `stateOffBranch` and
  `runHandoffWrite` checks it.** ADR-035 (A-035.09, B-035.14).

- **Item 2 was amended on 2026-09-29 and 2026-11-17. `finishStoreSync` now publishes state first and independently.
  `probeStoreUserPull` gates session-start state acquisition on its sync setting.** ADR-035 (A-035.10, B-035.16,
  A-035.11, B-035.17, A-035.12, B-035.18).

- **Already amended: item 4's 2026-09-29 amendment limits the knob to the spec and tracks no integration-time record.**
  ADR-035 (A-035.18, B-035.22).

- **Item 8 was amended on 2026-11-14. The imported notes have an unpublished non-tag backup. State publication uses
  remote designation; the legacy keys await notes-sync removal.** ADR-035 (A-035.27, B-035.31).

- **Already amended: item 10's 2026-09-29 amendment folds branchless planning forward.** ADR-035 (A-035.31, B-035.35).

- **True at this head for the shipped configuration. `lib/config/schema.ts` defaults to `specs` and `exportWorkUnitSpec`
  honors `none`; the ghost profile is deferred in `spec-storage-contract.md` D19.** ADR-035 (A-035.52, B-035.59).

- **Rule 4, waits for Git-notes sync and ref residue removal, including deletion of the locally retained notes ref.**
  ADR-035 (A-035.57, B-035.64).

- **Rule 3, consequence as weighed. The fold-check path is offered and the Owner can decline it.** ADR-036 (A-036.02).

- **Already amended on 2026-10-10 and 2026-10-14. The latter puts qualifying decisions under Notes for Reviewers and
  retains the record test.** ADR-037 (A-037.01, B-037.01, A-037.02, B-037.02).

- **Rule 3, historical inventory of extension events retired before the flip.** ADR-038 (A-038.01, B-038.01, A-038.02,
  B-038.02, A-038.03, B-038.03, A-038.04, B-038.04).

- **Rule 3, Context and dated qualification evidence. `runDeclaredCliRequest` described the old local probe path;
  current `executePreparedCheckPlan` groups demands only on a capable adapter. The shipped example still advertises
  `runGroup: false`.** ADR-039 (A-039.01, B-039.02, A-039.02, B-039.03, B-039.01).

- **Rule 3, cost of the rejected planning-time alternative.** ADR-040 (A-040.01, B-040.01).

- **Made false by a later ADR, not by the store (outside this change).** ADR-001 (A-001.01, B-001.01) · ADR-019
  (A-019.18) · ADR-021 (A-021.09, A-021.10) · ADR-023 (A-023.05).

  ADR-019 defines the work unit as a wrapper whose meta exists from stub creation.

  ADR-019 specified a single name, and ADR-024 later allowed a path of up to two grouping segments.

  ADR-027 item 1 and ADR-037 Decision questions 1–4 replace ADR-021’s increment-count and design tests.

  ADR-037 Decision questions 1–4 replace ADR-023’s review-increment threshold.

- **The decision stands and the code departs from it: a defect, routed as discovered work; no amendment.** ADR-017
  (B-017.05) · ADR-033 (B-033.10) · ADR-036 (A-036.01).

  ADR-017. `storeCellName` in `handlers/sync.ts` emits `state+blocked-*`. `writeSyncAuditEntry` in
  `handlers/sync-audit.ts` matches the unprefixed `REFUSED_SYNC_CELLS` names and audits the blocked branch leg as
  `proceeded` with a null refusal code.

  ADR-033. `acquireDerivedLocusEvidence` in `lib/locus/derived-evidence.ts` supplies the inventory for the per-checkout
  read. `guardDuplicateMarkerClaims` in `lib/locus/derived-reader.ts` can leave an entering or recovering checkout
  unresolved, which `lib/session-init/store-worktree-selection.ts` rejects.
  `spec-session-locus-operability-hardening.md` Success Criterion 1 protects checkout containment.

  ADR-036. `packages/arc-framework/arc/system/methods/source-grounding.md` admits disclosed incidental author-side
  exposure as independent. ADR-036 item 10 and `spec-grounded-planning-review.md` D1 make that exposure disqualifying.

- **Already amended: item 2's 2026-11-17 amendment puts state first.** ADR-035 (A-035.51, B-035.58).

  `finishStoreSync` in `handlers/sync.ts` runs the state leg before the branch leg, as specified for `arc sync` by
  `spec-cutover-flip.md` § 4.1 and the amendment.

### For the Owner

- **Decided (Owner, 10:58 am CT 2026-12-01):** ADR-019's amendment says what ships: integration writes the archive to
  the store before the merge under `archive.cadence: with-integration`, and the archive runs after landing under
  `manual`. The register row's at-or-after-merge fate stays open at the cohort; a later change to it takes another
  amendment. The five code departures are captured in `USER-INBOX § Errand` as defects, with no ADR text written from
  them: the sync audit (`244bbca9`), checkout containment (`e0cafe2a`), the slug clash's path (`dfa2f066`),
  source-grounding independence (`029e4e5a`), and task close's retry (`74f76517`).
- **ADR-019, archive timing.** The marked sentence says, “_Sweep-as-you-go default._ `archive.cadence: with-integration`
  (default — sweep in integration PR); `archive.cadence: deferred` (sweep at next-WU planning batch — pre-WOR pattern);
  `archive.cadence: manual` (explicit invocation).” `runStoreArchive` in
  `packages/arc-framework/src/lib/work-unit/verbs/archive-store.ts` writes `completed` placement. The shipped
  integration workflow's Step 8 calls it before merge under `with-integration`. `readStoredLifecycleSummary` in
  `packages/arc-framework/src/scripts/integration/lifecycle-record.ts` requires `Shipped` and `completed` for that
  cadence at the pre-merge check. `spec-cutover-flip.md` § 17.2 quotes the register's fate as “at or after merge” and
  records that the flip keeps pre-merge archival for `with-integration` and post-merge archival for `manual`. The timing
  decision is separate from the settled move of the archive write out of the PR. The marks for the
  archive-cadence sentence are counted once under ADR-019’s specification row “Surface 1: one branch from planning”.
- **ADR-035, fetch timing (decided, Owner, 12:27 pm CT 2026-12-01: amend to what ships).** A-035.50, B-035.57. The
  marked sentence says, “ARC fetches state explicitly into a remote-tracking namespace — at session start, at every
  firing point, and on `arc sync` — and adds no refspec to the code remote's configuration, so ordinary and editor
  background fetches never pull state or print state-ref updates; a separate Git directory for the store is ARC's own
  and may carry one.” The storage contract and the ref backend’s specification call for a fetch or push at every firing
  point, while the shipped handoff syncs only under its sync interlock and `arc handoff write` runs local maintenance.
  ADR-035's 2026-12-01 amendment now lists where ARC pulls state: session-init under remote sync, every state push (`arc
  sync`'s and the archive's publication), every Errand verb once its subject resolves, `arc init` and `arc join`, a
  status view asked to fetch, and a read missing a history's objects, which the handoff's opening probe and a rename can
  take; a pull merges what the publishing remote returns, a read-only remote's state stays in its tracking refs, and a
  remote's identity check fetches only its registry.

1,487 marks accounted for · 60 in new rows · 325 under the specification’s rows · 1,100 left alone · 2 for the Owner,
both decided.

## Build progress

- **Approved for the build (2026-12-01):** Phases 1–5 under deferred review; the building delegated through the agent
  registry to gpt-6.2-sol (9:41 am CT); an atomic commit per task as the build goes, without holding them (9:41 am CT);
  a push at each phase close (9:56 am CT). The batch was approved at 1:05 pm CT, and its tasks closed with
  `arc task close <ids> --commit <sha>` from the map below, which keeps `22100e17d1` out of any capture.
- **Phase 2 closed (11:20 am CT):** pushed at `ad8292592c`; the portability run for its changed test,
  `framework-sync.test.ts`, is `46701458866`.
- **Phase 3 closed (11:58 am CT):** pushed at `a3ffa1f552`; its portability run, `46708435350`, covers the 95 test
  files the phase changed or that import `join.ts`. Phase 2's run, `46701458866`, passed on Windows and macOS; its full
  run failed only `lint:adr:status` on ADR-042 reading `Proposed`, which task 4.4.b's acceptance clears.
- **Phases 4 and 5 closed:** pushed at `01f9b2c952` and `8ad206cecf`. Neither changed a test, so neither has platform
  evidence.
- **Verification's fixes (A2–A4):** the Owner approved pass 1's dispositions at 1:44 pm CT; 3.R2, 4.R, and 5.R closed
  on their commits, pushed at `f0391f7241`. Phase 3's portability run failed its first Windows shard on both attempts,
  in 14 files no capture names; the Owner chose, at 2:26 pm CT, to test them at `main` first, and the PM pointed to a
  hosted dispatch of the same files there, run `46738030263`.
- **Phase 4's records:** each of tasks 4.1–4.3 also wrote the closing read's added rows for its own ADRs, one dated
  amendment per ADR, so task 4.4.a took only ADR-001 and ADR-005. Twenty-two ADRs changed; only Status lines were
  edited, and everything else was added.
- **Commits by task:**
    - 2.1: `fa8b454105`
    - 2.2: `ad8292592c`
    - 3.1: `2e8fc22a12`
    - 3.2: `ffb50e85a8`
    - 3.3: `af8d2a0d78`
    - 3.4: `1c0984f27c`
    - 3.5: `f71a8baecf`
    - 3.6.a: `26b74bd70d`; 3.6.b: `7920974e20`; 3.6.c: `a9ab38a7df`; 3.6.d: `a3ffa1f552`
    - 3.7: `270f982db3`
    - 3.R: `1181dab86e`, `8ad206cecf`
    - 4.1: `3d55ffa955`; 4.2: `83d33b5d1b`; 4.3: `19822a40c8`, `2262258cdf`; 4.4.a: `eedfb15857`; 4.4.b: `01f9b2c952`
    - 5.1: `6f7f4da5a1`; 5.2: `b540b20f07`; 5.3: `7bbf48f627`; 5.4: no tracked change (§ At landing)
    - 3.R2: `5dc755bb3d`; 4.R: `a220be6fc0`; 5.R.a: `f0391f7241`; 5.R.b and 5.R.c: no tracked change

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
  one each meet the line at their start, whatever the capture's age. A session already running read the record when it
  began, so verification publishes the line with `arc sync`, confirmed as under Publication below, and messages the PM,
  who tells the active members' sessions. The saves run from these markers. The line stays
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
  run `arc save`; then confirm with `arc status --json` that the projection is ready with no file or copy entry for that
  record, since a save can return while an edit stays pending (`saveProjectionChanges`,
  `lib/store/projection/save-changed.ts`), and read the record back to confirm the replacement text stands. A closure
  names this change's merge commit as its witness. A save already read back is not made again, so a resumed session
  continues from the first save that does not read back.
- **Publication:** after the last save reads back, run `arc sync` from the same checkout and confirm that the state push
  reports "State pushed." or "State already current on its remote." (`handlers/sync-state-leg.ts`); either means the
  remote holds the saves, the second after a retry whose earlier push the remote accepted. The pull before the push can
  merge a concurrent edit and still report success (`runStateLeg`; `reconcileSyncRecords`,
  `lib/store/ref/sync-records.ts`), and a competing edit to a single-writer record, such as a task list, is kept as a
  whole-record conflict that the record shows only as a notice (`chooseRecord` in the same file). So then read each
  saved record back again and run `arc status --conflicts --json`: a replacement that no longer reads back, an ARC
  conflict block, or a listed conflict on a saved record stops for the Owner. After a failed or blocked push that can be
  retried, retry `arc sync` alone, never the saves; a refusal that offers reconciliation choices, as diverged remote
  history does (`publishRefAttempt` in `lib/store/ref/push.ts`), stops for the Owner with the saves and the cohort line
  in place. A skipped push means no state remote is designated, and stops for the Owner. Before the cohort line is
  removed, search the synchronized records this checkout projects, live and archived (`.arc/backlog/`, `.arc/active/`,
  `.arc/completed/`), for the check-doc's removed and moved section names and principle numbers, as task 5.4.b did: a
  citation not among the saves takes the same live or historical rule as a further save, and one whose rule is unclear
  stops for the Owner. Once the push confirms, the records read back clean, and the search finds nothing outstanding,
  one more save removes the cohort line, and `arc sync` publishes that removal, confirmed, read back, and checked for
  conflicts the same way. The capture stays until the remote holds the saves.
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

### The saves

Each save waits for this change's merge. An entry quotes each passage as it stood on 2026-12-01 and its replacement,
with `<merge commit>` standing for this change's merge commit. Before editing, match every passage, or confirm that the
replacement already reads back; if a passage, the record's placement, the right to edit it, or the entry's condition
fails, leave that record as it stands and stop for the Owner. A table row is replaced whole, padded to its table's
column widths, and a record with a table is checked with `npm run -s lint:md:file -- --allow-ignored <path>` before
`arc save`. Paths are relative to the checkout making the save and are the same in either checkout unless noted.

#### The cohort records

1. **Record** `cohort-storage-cutover.md`, live at
   `.arc/backlog/planned/state-storage/storage-cutover/cohort-storage-cutover.md` in either checkout, with an
   identical copy at `.arc/active/current/cohort-storage-cutover.md` in a member's checkout; edit the `backlog/` path.
   If the cohort has already archived, open its `.arc/completed/<quarter>/…/cohort-storage-cutover.md` with `arc edit`
   first.

    **Rights:** yes; `readProjectionEditRights` grants a cohort document's edits before it consults `workUnitRights`.

    **Condition:** each passage still matches, and the decisions below hold. A row's alternative is chosen by its
    condition; when neither alternative's condition holds, that row is not saved and the session stops for the Owner.

    - **The append-only transfer** holds when the storage register's condition below holds. If it does not, the
      paragraph's exception and the append-only row are left as they stand.
    - **ADR-021's recipe consequence** is taken by `cutover-tracked-state-removal`'s plan (its spec's D10 and § 2.4, and
      its task 5.2.b, read on 2026-12-01). While that amendment is unmerged, use the outstanding alternative; once it is
      in the merged tree, the fulfilled one. If the plan no longer takes it, stop for the Owner.
    - **The notes strategy's cut** is taken by `cutover-notes-removal`'s plan: amendment A1 of its spec, approved by the
      Owner and saved at 1:45 pm CT on 2026-12-01 (`f2f90f3985`), cuts the strategy and its index entry to the notes
      lock's rules (its D6 and § 2.12). While that cut is unmerged, use the outstanding alternative; once the cut and
      its index change are in the merged tree, the fulfilled one. If the plan no longer takes it, stop for the Owner.

    **Passage**

    ~~~text
    Owner cell stays at this cohort for every split; no deletion member alone owns a whole split row. The register's
    ~~~

    **Replacement**

    ~~~text
    Owner cell stays at this cohort for every split, except the append-only row, which passed to `history-policy` with
    the rule's text at <merge commit>; no deletion member alone owns a whole split row. The register's
    ~~~

    **Passage**

    ~~~text
    _Exposes:_ the strategies and ADRs rewritten to the store model, among them § Per-Worktree Isolation and its acceptance
    test, the errata convention, and the `storage.backing_repository` comment.
    ~~~

    **Replacement**

    ~~~text
    _Exposes:_ the strategies and ADRs rewritten to the store model, among them § Per-Worktree Isolation and its acceptance
    test, and the `storage.backing_repository` comment.
    ~~~

    **Passage**

    ~~~text
    | Append-only rebase invariant and dependent code                              | Retire the SHA-keyed notes justification; keep the invariant until the policy lands.                                                                                                                 | `history-policy` supplies the policy-aware code and lease-guarded rewrite; documentation removes stale notes rationale.                                                                                         |
    ~~~

    **Replacement**

    ~~~text
    | Append-only rebase invariant and dependent code                              | Retire the SHA-keyed notes justification; keep the invariant until the policy lands.                                                                                                                 | Documentation share done (<merge commit>): the rule stands until `history.policy` can be configured; the row passed to `history-policy`.                                                                        |
    ~~~

    **Passage**

    ~~~text
    | Per-worktree active isolation invariant and acceptance test                  | Use projection-worktrees' checkout isolation and landed layout/edit-rights substrate.                                                                                                                | Documentation rewrites the invariant and acceptance test to `active/current/` and `active/in-flight/<slug>/`.                                                                                                   |
    ~~~

    **Replacement**

    ~~~text
    | Per-worktree active isolation invariant and acceptance test                  | Use projection-worktrees' checkout isolation and landed layout/edit-rights substrate.                                                                                                                | Documentation share done (<merge commit>).                                                                                                                                                                      |
    ~~~

    **Passage**

    ~~~text
    | Archive errata convention: Git history as lock                               | Use the store's archived record/history in the archive operation.                                                                                                                                    | Documentation rewrites the errata convention onto archived-meta history.                                                                                                                                        |
    ~~~

    **Replacement**

    ~~~text
    | Archive errata convention: Git history as lock                               | Use the store's archived record/history in the archive operation.                                                                                                                                    | Done in the cutover: its workflow rewrite moved the convention onto archived-meta history.                                                                                                                      |
    ~~~

    **Passage**

    ~~~text
    | Isolation, Errand, concurrency, notes, contributor, footer and join doctrine | Rewrite always-loaded/workflow claims needed for operating on the flipped repository.                                                                                                                | Documentation completes the strategy doctrine and acceptance-test rewrites; footer policy remains with `ghost-mode`.                                                                                            |
    ~~~

    **Replacement, the notes cut outstanding**

    ~~~text
    | Isolation, Errand, concurrency, notes, contributor, footer and join doctrine | Rewrite always-loaded/workflow claims needed for operating on the flipped repository.                                                                                                                | Documentation share done (<merge commit>); notes removal cuts the notes strategy and its index row to the lock's disciplines; footer policy remains with `ghost-mode`.                                          |
    ~~~

    **Replacement, the notes cut fulfilled**

    ~~~text
    | Isolation, Errand, concurrency, notes, contributor, footer and join doctrine | Rewrite always-loaded/workflow claims needed for operating on the flipped repository.                                                                                                                | Documentation share done (<merge commit>); footer policy remains with `ghost-mode`.                                                                                                                             |
    ~~~

    **Passage**

    ~~~text
    | Accepted ADRs asserting the old substrate                                    | Carry the flip's own ADR dispositions when the moved behavior becomes true.                                                                                                                          | Documentation supersedes/amends the listed ADRs; ADR-014 remains coordinated with `contributor-path`.                                                                                                           |
    ~~~

    **Replacement, the recipe amendment outstanding**

    ~~~text
    | Accepted ADRs asserting the old substrate                                    | Carry the flip's own ADR dispositions when the moved behavior becomes true.                                                                                                                          | Documentation share done (<merge commit>); tracked-state removal records ADR-021's recipe consequence; ADR-014 remains coordinated with `contributor-path`.                                                     |
    ~~~

    **Replacement, the recipe amendment fulfilled**

    ~~~text
    | Accepted ADRs asserting the old substrate                                    | Carry the flip's own ADR dispositions when the moved behavior becomes true.                                                                                                                          | Documentation share done (<merge commit>); ADR-014 remains coordinated with `contributor-path`.                                                                                                                 |
    ~~~

2. **Record** `cohort-state-storage.md`, live at `.arc/backlog/planned/state-storage/cohort-state-storage.md` in
   either checkout, with an identical copy at `.arc/active/current/cohort-state-storage.md` in a member's checkout;
   edit the `backlog/` path. If the cohort has already archived, open its
   `.arc/completed/<quarter>/…/cohort-state-storage.md` with `arc edit` first.

    **Rights:** as for the cutover cohort's record.

    **Condition:** each passage still matches; the merged tree holds ADR-042 `Accepted`, ADR-025's and ADR-035's
    append-only amendments, and ADR-037's retirement of criterion 3 (its Decision); and the two alternatives follow the
    cutover cohort's decisions above. **The append-only transfer** holds only while `history-policy` is still at its
    draft and no passage of that draft assigns the rule's change elsewhere. On 2026-12-01 four passages did (capture
    `3eb769a0` names them); if any remains at landing, or the unit has moved past its draft, leave the append-only row
    and the ADR anchor as they stand and stop for the Owner. The errata row closes by the register's own rule, a row
    closing when its fate is realized: the cutover's workflow rewrite realized it.

    **Passage**

    ~~~text
    | The append-only rebase invariant (`DEV-RULES.ARC` § Commit Discipline), justified by SHA-keyed notes, and the code built on it: `arc base merge`, decomposition's base advancement, Candidate applicability evidence, recover's strict-ancestry check, and the advisory pre-push backstop, which also warns on `refs/arc/*` updates                                                                   | `storage-cutover`                                              | Rewritten: defers to `history.policy` once the cutover retires notes (ADR-025 note); `history-policy` makes that code consult the policy, with a lease-guarded rewrite path, and the pre-push hook treat state refs separately                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | open   |
    ~~~

    **Replacement**

    ~~~text
    | The append-only rebase invariant (`DEV-RULES.ARC` § Commit Discipline), justified by SHA-keyed notes, and the code built on it: `arc base merge`, decomposition's base advancement, Candidate applicability evidence, recover's strict-ancestry check, and the advisory pre-push backstop, which also warns on `refs/arc/*` updates                                                                   | `history-policy`                                               | Follow-on: append-only holds until `history.policy` can be configured (ADR-025 and ADR-035 item 9, amended at <merge commit>); `history-policy` takes the rule's text in the rules and strategies beside its code: that code consults the policy, with a lease-guarded rewrite path, and the pre-push hook treats state refs separately                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | closed |
    ~~~

    **Passage**

    ~~~text
    | Archival by `git mv`, the archive index (`completed-index.ts`), and the relocatability rule for movable artifacts                                                                                                                                                                                                                                                                                     | `storage-cutover`                                              | Rewritten: archival becomes a store operation, and each entry's order in its quarter's archive ref replaces the archive index; `storage-cutover`'s documentation pass rewrites the rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | closed |
    ~~~

    **Replacement**

    ~~~text
    | Archival by `git mv`, the archive index (`completed-index.ts`), and the relocatability rule for movable artifacts                                                                                                                                                                                                                                                                                     | `storage-cutover`                                              | Rewritten: archival becomes a store operation, and each entry's order in its quarter's archive ref replaces the archive index; the cutover's workflow rewrite rewrote the rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | closed |
    ~~~

    **Passage**

    ~~~text
    | The per-worktree `active/` isolation invariant and its acceptance test (`strategy-work-organization.md`)                                                                                                                                                                                                                                                                                              | `storage-cutover`                                              | Rewritten: the invariant becomes "`active/current/` holds only this checkout's work item", and other in-flight work units project under `active/in-flight/<slug>/` with lifecycle/owner/kind edit rights: the owner edits prose and Errand descriptions from any checkout, meta/task-list edits stay with the owning checkout, and another person's items stay read-only except routing inserts; `storage-cutover` rewrites the doctrine                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | open   |
    ~~~

    **Replacement**

    ~~~text
    | The per-worktree `active/` isolation invariant and its acceptance test (`strategy-work-organization.md`)                                                                                                                                                                                                                                                                                              | `storage-cutover`                                              | Rewritten: the invariant becomes "`active/current/` holds only this checkout's work item", and other in-flight work units project under `active/in-flight/<slug>/` with lifecycle/owner/kind edit rights: the owner edits prose and Errand descriptions from any checkout, meta/task-list edits stay with the owning checkout, and another person's items stay read-only except routing inserts; rewritten at the documentation pass (<merge commit>)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | closed |
    ~~~

    **Passage**

    ~~~text
    | `archive-work-unit`'s errata convention: "git history is the lock" on a shipped Release Notes Entry                                                                                                                                                                                                                                                                                                   | `storage-cutover`                                              | Rewritten: the documentation pass moves the convention onto the store's history of the archived meta                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | open   |
    ~~~

    **Replacement**

    ~~~text
    | `archive-work-unit`'s errata convention: "git history is the lock" on a shipped Release Notes Entry                                                                                                                                                                                                                                                                                                   | `storage-cutover`                                              | Rewritten: the cutover's workflow rewrite moved the convention onto the store's history of the archived meta; closed at the documentation pass (<merge commit>)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | closed |
    ~~~

    **Passage**

    ~~~text
    | No owner for the doctrine rewrite: per-worktree isolation, `strategy-work-organization.md` § Errand Work Class and its work-unit criteria, append-only and Git-framed concurrency doctrine, notes prose, the contributor tracked-versus-gitignored split, footer vocabulary, and `arc join`'s notes message                                                                                           | `storage-cutover`                                              | Rewritten at the documentation pass: § Errand Work Class, which gives an Errand no lifecycle and keeps it out of `active/`, gives it a lifecycle location where an in-flight Errand's description projects; § Per-Worktree Isolation and its acceptance test become "`active/current/` holds only this checkout's work item"; and criterion 3, where "an owner" makes work a work unit, is reworded to separate work held for a future owner from an Errand's owner field                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | open   |
    ~~~

    **Replacement, the notes cut outstanding**

    ~~~text
    | No owner for the doctrine rewrite: per-worktree isolation, `strategy-work-organization.md` § Errand Work Class and its work-unit criteria, append-only and Git-framed concurrency doctrine, notes prose, the contributor tracked-versus-gitignored split, footer vocabulary, and `arc join`'s notes message                                                                                           | `storage-cutover`                                              | Rewritten at the documentation pass (<merge commit>): § Errand Work Class gives a full-protection Errand a stored lifecycle and a partial-protection Errand its base-branch commit (ADR-042 items 1–3 and 6), and criterion 3 is met by ADR-037; outstanding: cutting `strategy-user-notes-concurrency.md` and its index row to the notes lock's disciplines, with `cutover-notes-removal`, and footer vocabulary, with `ghost-mode`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | open   |
    ~~~

    **Replacement, the notes cut fulfilled**

    ~~~text
    | No owner for the doctrine rewrite: per-worktree isolation, `strategy-work-organization.md` § Errand Work Class and its work-unit criteria, append-only and Git-framed concurrency doctrine, notes prose, the contributor tracked-versus-gitignored split, footer vocabulary, and `arc join`'s notes message                                                                                           | `storage-cutover`                                              | Rewritten at the documentation pass (<merge commit>): § Errand Work Class gives a full-protection Errand a stored lifecycle and a partial-protection Errand its base-branch commit (ADR-042 items 1–3 and 6), and criterion 3 is met by ADR-037; outstanding: footer vocabulary, with `ghost-mode`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | open   |
    ~~~

    **Passage**

    ~~~text
    | Accepted ADRs still asserting the old substrate: ADR-007 Parts 4–6, ADR-012 Parts 1 and 4, ADR-019 Surface 1, and ADR-014; note-level passages in ADR-003, 016, 017, 021, 024, 027, 029, and 031; ADR-027's placement of the Errand record under each person's ref, and three clauses of ADR-021's 2026-05-31 amendment                                                                               | `storage-cutover`                                              | Superseded or amended at the documentation pass; ADR-014 with `contributor-path`; ADR-027's placement and ADR-021's three clauses — keeping the origin entry in the inbox until the Errand completes, since it becomes the Errand's description, "no `errand-*` file", and "no queue", since the Errand queue holds references, never items — are superseded, not amended, each recorded when the move is made true                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | open   |
    ~~~

    **Replacement, the recipe amendment outstanding**

    ~~~text
    | Accepted ADRs still asserting the old substrate: ADR-007 Parts 4–6, ADR-012 Parts 1 and 4, ADR-019 Surface 1, and ADR-014; note-level passages in ADR-003, 016, 017, 021, 024, 027, 029, and 031; ADR-027's placement of the Errand record under each person's ref, and three clauses of ADR-021's 2026-05-31 amendment                                                                               | `storage-cutover`                                              | Superseded or amended at the documentation pass (<merge commit>), with ADR-001, 002, 005, 008, 009, 018, 022, 025, 026, 033, and 035 added; the Errand clauses point at ADR-042 for each protection mode; outstanding: ADR-014 and ADR-012's contributor clause with `contributor-path`, and ADR-021's recipe consequence with `cutover-tracked-state-removal`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | open   |
    ~~~

    **Replacement, the recipe amendment fulfilled**

    ~~~text
    | Accepted ADRs still asserting the old substrate: ADR-007 Parts 4–6, ADR-012 Parts 1 and 4, ADR-019 Surface 1, and ADR-014; note-level passages in ADR-003, 016, 017, 021, 024, 027, 029, and 031; ADR-027's placement of the Errand record under each person's ref, and three clauses of ADR-021's 2026-05-31 amendment                                                                               | `storage-cutover`                                              | Superseded or amended at the documentation pass (<merge commit>), with ADR-001, 002, 005, 008, 009, 018, 022, 025, 026, 033, and 035 added; the Errand clauses point at ADR-042 for each protection mode; outstanding: ADR-014 and ADR-012's contributor clause with `contributor-path`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | open   |
    ~~~

    **Passage**

    ~~~text
    - `adr-025-concurrent-work-by-convention.md` — its append-only invariant gives way to the history policy at cutover.
    ~~~

    **Replacement**

    ~~~text
    - `adr-025-concurrent-work-by-convention.md` — its append-only invariant holds until `history.policy` can be configured
      (ADR-035 item 9).
    ~~~

#### The stored drafts' citations

Each record is a live projection: edit it in place. `workUnitRights` lets this identity edit a backlog record in
Planning, and an inbound record's entries under its owner rule. Condition: the record is still a live projection this
identity may edit. A live draft's citation points at the text's home now: Principle 4 at
`strategy-pm-composition-evolution.md` § Interim Boundaries, the storage model and contract at
`strategy-state-storage.md` or ADR-035, and the sequencing at the storage cohort.

1. **Record** `draft-framework-core-from-package.md` at `.arc/backlog/planned/framework-core-from-package/draft-framework-core-from-package.md`

    **Passage**

    ~~~text
    - `strategy-storage-evolution.md` § Contract Design Touchpoints (Core from the package).
    ~~~

    **Replacement**

    ~~~text
    - `adr-035-keep-operational-state-in-repository-refs.md` Decision items 3 and 6 (tracked machinery, package core, and the projection).
    ~~~

2. **Record** `draft-delivery-observe-attest.md` at `.arc/backlog/planned/delivery-observe-attest/draft-delivery-observe-attest.md`

    **Passage**

    ~~~text
    (`strategy-storage-evolution.md` § Contract Design Touchpoints)
    ~~~

    **Replacement**

    ~~~text
    (`cohort-state-storage.md` § Storage-coupling register, the stacked-delivery terminal-top row, and ADR-035 Decision items 3 and 9)
    ~~~

3. **Record** `draft-projection-narrowed-views.md` at `.arc/backlog/planned/state-storage/storage-projection/projection-narrowed-views/draft-projection-narrowed-views.md`

    **Passage**

    ~~~text
    - **Team size: 1, 10, 50, and 150 developers,** with only larger teams deferred. This challenges ADR-035 item 7 and
      `strategy-storage-evolution.md`, which state an envelope
    ~~~

    **Replacement**

    ~~~text
    - **Team size: 1, 10, 50, and 150 developers,** with only larger teams deferred. This challenges ADR-035 item 7,
      which states an envelope
    ~~~

    **Passage**

    ~~~text
    realigning those documents, and re-examining
    ~~~

    **Replacement**

    ~~~text
    realigning ADR-035, and re-examining
    ~~~

4. **Record** `inbound-arc-coordination-service.md` at `.arc/backlog/provisional/arc-coordination-service/inbound-arc-coordination-service.md`

    The draft cites Principle 10, which keeps its number; the removed scale-envelope citation is in this inbound
    record, capture `35324cf2`.

    **Passage**

    ~~~text
      envelope; `strategy-storage-evolution.md`'s envelope statement and Principle 10 (service-optional).
    ~~~

    **Replacement**

    ~~~text
      envelope and `strategy-storage-evolution.md` Principle 10 (service-optional).
    ~~~

    **Passage**

    ~~~text
    - _Observation:_ ADR-035 item 7 and `strategy-storage-evolution.md` state a design envelope
    ~~~

    **Replacement**

    ~~~text
    - _Observation:_ ADR-035 item 7 states a design envelope
    ~~~

    **Passage**

    ~~~text
    - _Approach:_ realign ADR-035 item 7 and `strategy-storage-evolution.md` with the 1–150 target, by amendment or
    ~~~

    **Replacement**

    ~~~text
    - _Approach:_ realign ADR-035 item 7 with the 1–150 target, by amendment or
    ~~~

5. **Record** `draft-external-coord-probe.md` at `.arc/backlog/planned/external-coord-probe/draft-external-coord-probe.md`

    **Passage**

    ~~~text
    Checked against `strategy-storage-evolution.md`. Coord-probe is already its cited example of a
    forward-compat-clean external integration: **read-side and advisory** (Principle 4 — never takes ownership
    of WU artifacts; the external tool stays an integration surface, ARC's store stays canonical),
    **WU-identity-decoupled** (Principle 5 — the in-git adapter detects by path/content + ownership marker,
    never branch-name → WU), and **axis-disciplined** (Principle 9 — three flat keys under one `coord.*`
    feature namespace, not a new structural mode or storage axis). Any cache stays a local read-side
    convenience, never shared/canonical state, so the version-checked-write discipline (Principle 3) doesn't
    apply.
    ~~~

    **Replacement**

    ~~~text
    Coord-probe is **read-side and advisory** (`strategy-pm-composition-evolution.md` § Interim Boundaries): it takes
    no ownership of WU artifacts, and ARC's store stays canonical. It also meets `strategy-storage-evolution.md`
    Principles 5 and 9: its in-git adapter identifies work by path/content and ownership marker, and its three flat
    `coord.*` keys add no structural mode or storage axis. Its cache is local convenience state, outside the store's
    version-checked writes (`strategy-state-storage.md` § Saving and Synchronizing).
    ~~~

6. **Record** `draft-external-pm-composition.md` at `.arc/backlog/planned/external-pm-composition/draft-external-pm-composition.md`

    **Passage**

    ~~~text
    - The storage-evolution north star keeps ARC's git-backed store canonical and forbids external ownership of WU
      artifacts. The study must clarify whether that means whole-record authority or ARC-only artifact classes; otherwise
      it conflicts with external ownership of portfolio facts.
    ~~~

    **Replacement**

    ~~~text
    - `strategy-pm-composition-evolution.md` § Interim Boundaries keeps ARC's Git-backed store canonical and forbids
      external ownership of WU artifacts. The study must clarify whether that means whole-record authority or ARC-only
      artifact classes, given the proposed external ownership of portfolio facts.
    ~~~

    **Passage**

    ~~~text
    - The storage, procedure, and knowledge evolution checkdocs constrain canonical storage, typed execution, and
      projection/awareness respectively.
    ~~~

    **Replacement**

    ~~~text
    - `strategy-pm-composition-evolution.md` § Interim Boundaries constrains authority over WU artifacts. The procedure
      and knowledge evolution checkdocs constrain typed execution and projection/awareness respectively.
    ~~~

7. **Record** `draft-knowledge-architecture.md` at `.arc/backlog/planned/knowledge-architecture/draft-knowledge-architecture.md`

    **Passage**

    ~~~text
    record/projection, `arc-backend`'s record→markdown materialization model, `strategy-storage-evolution`'s
    tracked-vs-materialized line (the knowledge source need not live in the code repo), and
    ~~~

    **Replacement**

    ~~~text
    record/projection, `arc-backend`'s record→markdown materialization model, ADR-035 Decision items 2 and 3
    (the backing repository and the tracked-versus-stored split), and
    ~~~

8. **Record** `inbound-knowledge-architecture.md` at `.arc/backlog/planned/knowledge-architecture/inbound-knowledge-architecture.md`

    The rename direction is in the inbound record, item `00911bee`. Preserve its family question, quoted below.

    **Passage**

    ~~~text
    - _Fold-in:_ fold into the doc-family classification at grooming. Sequencing note: the pending
      `strategy-storage-evolution.md` → `strategy-storage-forward-compat.md` rename should **wait for this call** —
      renaming to an interim name and then again to the family name pays the ~20-file reference cascade twice;
      rename once when the family shape settles.
    ~~~

    **Replacement**

    ~~~text
    - _Fold-in:_ fold into the doc-family classification at grooming.
    ~~~

    **Family question to preserve**

    ~~~text
    ### `[ ]` **Consider `checkdoc-*` as a named artifact family**
    - _Created:_ `2026-07-18`
    - _Id:_ `00911bee`

    - _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: knowledge-architecture`), housekeep drain (2026-07-18);
      captured at the storage-substrate grooming (2026-07-17).
    - _Concern:_ check-docs currently exist as a convention _inside_ `strategy-*` (four sibling forward-compat
      check-docs in `strategies/project/`, each a blockquote header + self-check trigger list + principles) — it
      works, but the shape is untyped and the "strategy" family name is already slated for redesign by this WU's
      target model (both newer siblings carry the naming note). A named family (`checkdoc-*`, frontmatter `type`)
      would make the shape typed and lintable (`knowledge-lint`: does a WU touching domain X evidence its
      self-check?), give the self-check triggers proper directive-firing-condition authoring, and fit the four-kind
      verdict (check-docs are operational-reference + constraint hybrids with structurally-knowable triggers).
    ~~~

9. **Record** `draft-adopter-content-aware-ci.md` at `.arc/backlog/planned/adopter-content-aware-ci/draft-adopter-content-aware-ci.md`

    **Passage**

    ~~~text
    Open between a shipped/templated feature and adopter-facing guidance only. **Load-bearing framing caveat:** per
    `strategy-storage-evolution` (the arc-backend direction), in-repo tracked markdown won't always be the dominant
    case — design state may materialize from a separate git backing store — but in-repo tracked artifacts will
    always remain an _option_. So any feature/guidance must be **optional / conditional** on the repo actually
    carrying significant tracked-markdown CI cost, never assumed.
    ~~~

    **Replacement**

    ~~~text
    Open between a shipped/templated feature and adopter-facing guidance only. **Load-bearing framing caveat:**
    `strategy-state-storage.md` § What the Store Holds and § Where the Store Lives describe projected planning state,
    including a separate backing repository, alongside tracked project documents and optional design exports. Make
    any feature or guidance optional and conditional on the repository carrying significant tracked-Markdown CI cost.
    ~~~

10. **Record** `draft-delivery-rebuild-continuity.md` at `.arc/active/in-flight/delivery-rebuild-continuity/draft-delivery-rebuild-continuity.md`

    **Passage**

    ~~~text
    (`strategy-storage-evolution` § Holistic Design,
    tracked-tier delivery projection retirement)
    ~~~

    **Replacement**

    ~~~text
    (`cohort-state-storage.md` § Storage-coupling register, the stacked-delivery terminal-top row, and ADR-035 Decision
    items 3 and 9)
    ~~~

11. **Record** `spec-delivery-rebuild-continuity.md` at `.arc/active/in-flight/delivery-rebuild-continuity/spec-delivery-rebuild-continuity.md`

    **Passage**

    ~~~text
    (`strategy-storage-evolution` § Holistic Design,
    tracked-tier delivery projection retirement)
    ~~~

    **Replacement**

    ~~~text
    (`cohort-state-storage.md` § Storage-coupling register, the stacked-delivery terminal-top row, and ADR-035 Decision
    items 3 and 9)
    ~~~

12. **Record** `draft-idiomatic-alignment.md` at `.arc/backlog/planned/idiomatic-alignment/draft-idiomatic-alignment.md`

    **Passage**

    ~~~text
    - **`arc-backend` / `strategy-storage-evolution`** — OKF-as-projection composes with ADR-022 record/projection +
      Architecture B; coordinate the projection-readiness thread (captured in the arc-backend draft).
    ~~~

    **Replacement**

    ~~~text
    - **Storage projection** (`strategy-state-storage.md` § What a Checkout Projects) — OKF-as-projection composes with
      ADR-022 record/projection and Architecture B. Coordinate the projection-readiness thread captured in the
      arc-backend draft.
    ~~~

13. **Record** `draft-operational-state-docs.md` at `.arc/backlog/planned/operational-state-docs/draft-operational-state-docs.md`

    **Passage**

    ~~~text
    - Forward-compat self-check against `strategy-storage-evolution`: the record layer stays storage-agnostic so
      records lift to the backend tier without reshaping.
    ~~~

    **Replacement**

    ~~~text
    - ADR-035 Decision items 1 and 5 ground the storage-agnostic record layer: records lift to the backend tier
      without reshaping.
    ~~~

14. **Record** `draft-parallel-surface-access.md` at `.arc/backlog/provisional/parallel-surface-access/draft-parallel-surface-access.md`

    **Passage**

    ~~~text
      _materialize-on-demand from a backing store — the storage-evolution north star_, and lists `arc-backend` /
      `strategy-storage-evolution` as coordinates.
    ~~~

    **Replacement**

    ~~~text
      _materialize-on-demand from a backing store_ (`strategy-state-storage.md` § What a Checkout Projects),
      and lists `arc-backend` as a coordination point.
    ~~~

15. **Record** `inbound-parallel-surface-access.md` at `.arc/backlog/provisional/parallel-surface-access/inbound-parallel-surface-access.md`

    **Passage**

    ~~~text
    Materialize-on-demand from a backing store (the storage-evolution north star)
    ~~~

    **Replacement**

    ~~~text
    Materialize-on-demand from a backing store (`strategy-state-storage.md` § What a Checkout Projects)
    ~~~

    **Passage**

    ~~~text
    `strategy-storage-evolution` + `arc-backend` (backing store / materialization substrate)
    ~~~

    **Replacement**

    ~~~text
    `strategy-state-storage.md` § What a Checkout Projects and `arc-backend` (backing store / materialization substrate)
    ~~~

16. **Record** `inbound-review-orchestration-right-sizing.md` at `.arc/backlog/planned/review-orchestration-right-sizing/inbound-review-orchestration-right-sizing.md`

    **Passage**

    ~~~text
    Keep the records storage-agnostic per `strategy-storage-evolution.md`; do not widen the managed-document WU into
    ~~~

    **Replacement**

    ~~~text
    Keep the records storage-agnostic per ADR-035 Decision items 1 and 5. Do not widen the managed-document WU into
    ~~~

17. **Record** `inbound-session-init-performance.md` at `.arc/backlog/planned/session-init-performance/inbound-session-init-performance.md`

    **Passage**

    ~~~text
    Do
      not deepen Git notes as durable architecture while `strategy-storage-evolution.md` keeps them transitional.
    ~~~

    **Replacement**

    ~~~text
    ADR-035 Decision item 8 records the retirement of Git notes.
    ~~~

18. **Record** `inbound-wu-lifecycle-state-model.md` at `.arc/backlog/planned/wu-lifecycle-state-model/inbound-wu-lifecycle-state-model.md`

    **Passage**

    ~~~text
    `strategy-storage-evolution` / `arc-backend` (event-log substrate)
    ~~~

    **Replacement**

    ~~~text
    ADR-035 Decision items 1 and 5 / `arc-backend` (record substrate)
    ~~~

    **Passage**

    ~~~text
    (storage-evolution
      forward-compat: consumers resolve stage through the verb, never the artifact's location).
    ~~~

    **Replacement**

    ~~~text
    (ADR-035 Decision item 6: consumers resolve stage through the verb, independent of artifact location).
    ~~~

19. **Record** `draft-shared-inbox-model.md` at `.arc/backlog/planned/shared-inbox-model/draft-shared-inbox-model.md`

    **Passage**

    ~~~text
    ops, append-plus-tombstone, per-entry sweep version-checks recorded there; the model lifts without reshaping.
    ~~~

    **Replacement**

    ~~~text
    ops, append-plus-tombstone, and per-entry sweep version checks. The model lifts without reshaping under
      ADR-035 Decision items 1, 5, and 7.
    ~~~

    **Passage**

    ~~~text
    - **arc-backend / `strategy-storage-evolution`** — self-check run at this grooming (2026-07-02): entry-granular
    ~~~

    **Replacement**

    ~~~text
    - **Storage compatibility** — the grooming self-check (2026-07-02) recorded entry-granular
    ~~~

#### The archived records' citations

Each record is archived: open it first with `arc edit <path>`. `workUnitRights` lets the archived work unit's recorded
owner, `andrew` for each record here, edit a completed record. Condition: `arc edit` opens it. Each replacement links
the citing words, unchanged, to the check-doc as it stood when the citing passage was written (the commit that last
changed it before the passage's own commit), with the anchor of the heading that holds the cited text there, or without
one where the citation names the document's direction as a whole. The second link in entry 22 cites an endpoint whose
session-anchoring clause the check-doc stated only two days after the passage was written; it links the version its
author read. A reference to kept text alone, the Self-Check or Principles 5–14, takes no save, and neither does a
reference that names only the file, as a document consulted or checked against.

1. **Record** `notes-concurrent-work-doctrine.md` at `.arc/completed/2026-q2/19_concurrent-work-doctrine/notes-concurrent-work-doctrine.md`

    **Passage**

    ~~~text
    not "your WU branch is your personal multi-machine state store." Checked against `strategy-storage-evolution`
    ~~~

    **Replacement**

    ~~~text
    not "your WU branch is your personal multi-machine state store." Checked against [`strategy-storage-evolution`](https://github.com/andrewRCr/arc-framework/blob/b3e87f7cb349a99ec55f03c9dafbd3bf3f9e33c2/.arc/reference/strategies/project/strategy-storage-evolution.md#2-records-are-storage-agnostic-markdown-is-a-projection-adr-022)
    ~~~

2. **Record** `spec-concurrent-work-doctrine.md` at `.arc/completed/2026-q2/19_concurrent-work-doctrine/spec-concurrent-work-doctrine.md`

    **Passage**

    ~~~text
      backing store, not the code branch); checked against `strategy-storage-evolution` Principles 2 & 5. Internal to
    ~~~

    **Replacement**

    ~~~text
      backing store, not the code branch); checked against [`strategy-storage-evolution`](https://github.com/andrewRCr/arc-framework/blob/b3e87f7cb349a99ec55f03c9dafbd3bf3f9e33c2/.arc/reference/strategies/project/strategy-storage-evolution.md#2-records-are-storage-agnostic-markdown-is-a-projection-adr-022) Principles 2 & 5. Internal to
    ~~~

3. **Record** `tasks-concurrent-work-doctrine.md` at `.arc/completed/2026-q2/19_concurrent-work-doctrine/tasks-concurrent-work-doctrine.md`

    **Passage**

    ~~~text
              checked against `strategy-storage-evolution` Principles 2 & 5. Internal to the ADR.
    ~~~

    **Replacement**

    ~~~text
              checked against [`strategy-storage-evolution`](https://github.com/andrewRCr/arc-framework/blob/b3e87f7cb349a99ec55f03c9dafbd3bf3f9e33c2/.arc/reference/strategies/project/strategy-storage-evolution.md#2-records-are-storage-agnostic-markdown-is-a-projection-adr-022) Principles 2 & 5. Internal to the ADR.
    ~~~

4. **Record** `tasks-lifecycle-transition-core.md` at `.arc/completed/2026-q2/25_lifecycle-transition-core/tasks-lifecycle-transition-core.md`

    **Passage**

    ~~~text
      `operational-state-docs` § Dependency-edge lifecycle + `strategy-storage-evolution`): the gate is the single
    ~~~

    **Replacement**

    ~~~text
      `operational-state-docs` § Dependency-edge lifecycle + [`strategy-storage-evolution`](https://github.com/andrewRCr/arc-framework/blob/13456a8fd35dab657362a1045469f4b52b81aa66/.arc/reference/strategies/project/strategy-storage-evolution.md#2-records-are-storage-agnostic-markdown-is-a-projection-adr-022)): the gate is the single
    ~~~

5. **Record** `spec-errand-lattice.md` at `.arc/completed/2026-q2/29_errand-lattice/spec-errand-lattice.md`

    **Passage**

    ~~~text
    (`awaiting-merge` / `merged-cleanup` / `materializable`) → live PR read (read-side external state — storage-evolution
    Principle 4, not identity). This **generalizes** the already-notes-synced originating-entry mechanism: every errand
    ~~~

    **Replacement**

    ~~~text
    (`awaiting-merge` / `merged-cleanup` / `materializable`) → live PR read (read-side external state — [storage-evolution
    Principle 4](https://github.com/andrewRCr/arc-framework/blob/13456a8fd35dab657362a1045469f4b52b81aa66/.arc/reference/strategies/project/strategy-storage-evolution.md#4-external-tool-integration-stays-read-side-or-pipeline-only), not identity). This **generalizes** the already-notes-synced originating-entry mechanism: every errand
    ~~~

    **Passage**

    ~~~text
      creation across machines **union-merges** and a same-slug collision **rejects** (storage-evolution Principle 3 —
    ~~~

    **Replacement**

    ~~~text
      creation across machines **union-merges** and a same-slug collision **rejects** ([storage-evolution Principle 3](https://github.com/andrewRCr/arc-framework/blob/13456a8fd35dab657362a1045469f4b52b81aa66/.arc/reference/strategies/project/strategy-storage-evolution.md#3-mutating-state-uses-version-checked-writes) —
    ~~~

    **Passage**

    ~~~text
    - **`strategy-storage-evolution` / `arc-backend`.** The record is designed storage-agnostic (P2): records-only,
    ~~~

    **Replacement**

    ~~~text
    - **[`strategy-storage-evolution`](https://github.com/andrewRCr/arc-framework/blob/13456a8fd35dab657362a1045469f4b52b81aa66/.arc/reference/strategies/project/strategy-storage-evolution.md#forward-compat-principles) / `arc-backend`.** The record is designed storage-agnostic ([P2](https://github.com/andrewRCr/arc-framework/blob/13456a8fd35dab657362a1045469f4b52b81aa66/.arc/reference/strategies/project/strategy-storage-evolution.md#2-records-are-storage-agnostic-markdown-is-a-projection-adr-022)): records-only,
    ~~~

    **Passage**

    ~~~text
      P3 version-checked-write form; merge-status-via-live-PR-read is P4 (read-side external state); retiring
    ~~~

    **Replacement**

    ~~~text
      [P3](https://github.com/andrewRCr/arc-framework/blob/13456a8fd35dab657362a1045469f4b52b81aa66/.arc/reference/strategies/project/strategy-storage-evolution.md#3-mutating-state-uses-version-checked-writes) version-checked-write form; merge-status-via-live-PR-read is [P4](https://github.com/andrewRCr/arc-framework/blob/13456a8fd35dab657362a1045469f4b52b81aa66/.arc/reference/strategies/project/strategy-storage-evolution.md#4-external-tool-integration-stays-read-side-or-pipeline-only) (read-side external state); retiring
    ~~~

6. **Record** `notes-partial-push-marker.md` at `.arc/completed/2026-q2/35_partial-push-marker/notes-partial-push-marker.md`

    **Passage**

    ~~~text
    per `strategy-storage-evolution` (Principles 2, 3, 5):
    ~~~

    **Replacement**

    ~~~text
    per [`strategy-storage-evolution`](https://github.com/andrewRCr/arc-framework/blob/13456a8fd35dab657362a1045469f4b52b81aa66/.arc/reference/strategies/project/strategy-storage-evolution.md#forward-compat-principles) (Principles 2, 3, 5):
    ~~~

7. **Record** `spec-stale-state-detect-and-pull.md` at `.arc/completed/2026-q2/36_stale-state-detect-and-pull/spec-stale-state-detect-and-pull.md`

    **Passage**

    ~~~text
    - **Forward-compat (`arc-backend` / storage-evolution).** The design is read-side and projection-aware:
    ~~~

    **Replacement**

    ~~~text
    - **Forward-compat (`arc-backend` / [storage-evolution](https://github.com/andrewRCr/arc-framework/blob/13456a8fd35dab657362a1045469f4b52b81aa66/.arc/reference/strategies/project/strategy-storage-evolution.md#forward-compat-principles)).** The design is read-side and projection-aware:
    ~~~

8. **Record** `spec-notes-fetch-refspec-hardening.md` at `.arc/completed/2026-q3/03_notes-fetch-refspec-hardening/spec-notes-fetch-refspec-hardening.md`

    **Passage**

    ~~~text
      path aligns with `strategy-storage-evolution` Principle 3 (version-checked writes, never blind-overwrite) — the
    ~~~

    **Replacement**

    ~~~text
      path aligns with [`strategy-storage-evolution`](https://github.com/andrewRCr/arc-framework/blob/eefabd310dc4420950c8d5585f60582102ea2002/.arc/reference/strategies/project/strategy-storage-evolution.md#3-mutating-state-uses-version-checked-writes) Principle 3 (version-checked writes, never blind-overwrite) — the
    ~~~

9. **Record** `spec-user-notes-retention.md` at `.arc/completed/2026-q3/04_user-notes-retention/spec-user-notes-retention.md`

    **Passage**

    ~~~text
    - **Forward-compat (storage evolution).** Version-checked writes are Phase B's spine — the interim work
    ~~~

    **Replacement**

    ~~~text
    - **Forward-compat ([storage evolution](https://github.com/andrewRCr/arc-framework/blob/eefabd310dc4420950c8d5585f60582102ea2002/.arc/reference/strategies/project/strategy-storage-evolution.md#3-mutating-state-uses-version-checked-writes)).** Version-checked writes are Phase B's spine — the interim work
    ~~~

10. **Record** `spec-notes-export-replay-ordering.md` at `.arc/completed/2026-q3/11_notes-export-replay-ordering/spec-notes-export-replay-ordering.md`

    **Passage**

    ~~~text
    The design aligns with `strategy-storage-evolution.md`: it preserves version-checked mutation, adds no storage axis,
    ~~~

    **Replacement**

    ~~~text
    The design aligns with [`strategy-storage-evolution.md`](https://github.com/andrewRCr/arc-framework/blob/eefabd310dc4420950c8d5585f60582102ea2002/.arc/reference/strategies/project/strategy-storage-evolution.md#forward-compat-principles): it preserves version-checked mutation, adds no storage axis,
    ~~~

11. **Record** `notes-worktree-teardown-decoupling.md` at `.arc/completed/2026-q3/14_worktree-teardown-decoupling/notes-worktree-teardown-decoupling.md`

    **Passage**

    ~~~text
      the storage-evolution target: records can later materialize from a separate git backing store without changing how a
    ~~~

    **Replacement**

    ~~~text
      the [storage-evolution](https://github.com/andrewRCr/arc-framework/blob/eefabd310dc4420950c8d5585f60582102ea2002/.arc/reference/strategies/project/strategy-storage-evolution.md#the-storage-model) target: records can later materialize from a separate git backing store without changing how a
    ~~~

12. **Record** `notes-finalize-parallelism.md` at `.arc/completed/2026-q3/18_finalize-parallelism/notes-finalize-parallelism.md`

    **Passage**

    ~~~text
      notes-sync** — git notes are the interim bridge to `arc-backend` (`strategy-storage-evolution`, `draft-arc-backend`,
    ~~~

    **Replacement**

    ~~~text
      notes-sync** — git notes are the interim bridge to `arc-backend` ([`strategy-storage-evolution`](https://github.com/andrewRCr/arc-framework/blob/eefabd310dc4420950c8d5585f60582102ea2002/.arc/reference/strategies/project/strategy-storage-evolution.md#relationship-to-other-documents), `draft-arc-backend`,
    ~~~

13. **Record** `spec-finalize-parallelism.md` at `.arc/completed/2026-q3/18_finalize-parallelism/spec-finalize-parallelism.md`

    **Passage**

    ~~~text
    workaround: it is the near-term instance of the storage abstraction that `strategy-storage-evolution.md` and
    ~~~

    **Replacement**

    ~~~text
    workaround: it is the near-term instance of the storage abstraction that [`strategy-storage-evolution.md`](https://github.com/andrewRCr/arc-framework/blob/eefabd310dc4420950c8d5585f60582102ea2002/.arc/reference/strategies/project/strategy-storage-evolution.md#1-treat-arc-storage-as-an-abstraction) and
    ~~~

14. **Record** `report-coupling-blast-radius-audit.md` at `.arc/completed/2026-q3/20_coupling-blast-radius-audit/report-coupling-blast-radius-audit.md`

    **Passage**

    ~~~text
    | <a id="class-arc-root"></a>`arc-root` | 1 | `abstract` | 388 | 2934 | 200 | 117 | 20 | 5 | 40 | 6 | arc-backend: strategy-storage-evolution.md#Forward-Compat Principles § 1; roster=planned; snapshot=2026-07-18 |
    ~~~

    **Replacement**

    ~~~text
    | <a id="class-arc-root"></a>`arc-root` | 1 | `abstract` | 388 | 2934 | 200 | 117 | 20 | 5 | 40 | 6 | arc-backend: [strategy-storage-evolution.md#Forward-Compat Principles § 1](https://github.com/andrewRCr/arc-framework/blob/f28ffd2fc5052f9a38e3cea46c257847f0e1139f/.arc/reference/strategies/project/strategy-storage-evolution.md#1-treat-arc-storage-as-an-abstraction); roster=planned; snapshot=2026-07-18 |
    ~~~

    **Passage**

    ~~~text
    | <a id="class-tracked-planning-git-operations"></a>`tracked-planning-git-operations` | 32 | `change-with-mover` | 4 | 5 | 0 | 2 | 1 | 0 | 1 | 0 | cli-substrate-adoption: strategy-storage-evolution.md#Forward-Compat Principles § 1; roster=planned; snapshot=2026-07-18 |
    ~~~

    **Replacement**

    ~~~text
    | <a id="class-tracked-planning-git-operations"></a>`tracked-planning-git-operations` | 32 | `change-with-mover` | 4 | 5 | 0 | 2 | 1 | 0 | 1 | 0 | cli-substrate-adoption: [strategy-storage-evolution.md#Forward-Compat Principles § 1](https://github.com/andrewRCr/arc-framework/blob/f28ffd2fc5052f9a38e3cea46c257847f0e1139f/.arc/reference/strategies/project/strategy-storage-evolution.md#1-treat-arc-storage-as-an-abstraction); roster=planned; snapshot=2026-07-18 |
    ~~~

15. **Record** `spec-coupling-blast-radius-audit.md` at `.arc/completed/2026-q3/20_coupling-blast-radius-audit/spec-coupling-blast-radius-audit.md`

    **Passage**

    ~~~text
       forward from the recorded target shapes — the three evolution strategies (`strategy-storage-evolution.md`,
    ~~~

    **Replacement**

    ~~~text
       forward from the recorded target shapes — the three evolution strategies ([`strategy-storage-evolution.md`](https://github.com/andrewRCr/arc-framework/blob/f28ffd2fc5052f9a38e3cea46c257847f0e1139f/.arc/reference/strategies/project/strategy-storage-evolution.md),
    ~~~

16. **Record** `tasks-coupling-blast-radius-audit.md` at `.arc/completed/2026-q3/20_coupling-blast-radius-audit/tasks-coupling-blast-radius-audit.md`

    **Passage**

    ~~~text
    - **Additional Context:** `strategy-storage-evolution.md` §§ The Storage Model and Forward-Compat Principles;
    ~~~

    **Replacement**

    ~~~text
    - **Additional Context:** [`strategy-storage-evolution.md` §§ The Storage Model](https://github.com/andrewRCr/arc-framework/blob/f28ffd2fc5052f9a38e3cea46c257847f0e1139f/.arc/reference/strategies/project/strategy-storage-evolution.md#the-storage-model) and Forward-Compat Principles;
    ~~~

17. **Record** `notes-decomposition-hardening.md` at `.arc/completed/2026-q3/38_decomposition-hardening/notes-decomposition-hardening.md`

    **Passage**

    ~~~text
    - **Storage-evolution** (`strategy-storage-evolution.md`) — resolve inventories against the WU-record _abstraction_
    ~~~

    **Replacement**

    ~~~text
    - **Storage-evolution** ([`strategy-storage-evolution.md`](https://github.com/andrewRCr/arc-framework/blob/6ec81a0c76dcdf9df8af308228841c17e171b681/.arc/reference/strategies/project/strategy-storage-evolution.md#forward-compat-principles)) — resolve inventories against the WU-record _abstraction_
    ~~~

18. **Record** `spec-decomposition-hardening.md` at `.arc/completed/2026-q3/38_decomposition-hardening/spec-decomposition-hardening.md`

    **Passage**

    ~~~text
    This satisfies the storage check-doc directly: the transform resolves against the WU-record abstraction, not a
    ~~~

    **Replacement**

    ~~~text
    This satisfies the [storage check-doc](https://github.com/andrewRCr/arc-framework/blob/6ec81a0c76dcdf9df8af308228841c17e171b681/.arc/reference/strategies/project/strategy-storage-evolution.md#1-treat-arc-storage-as-an-abstraction) directly: the transform resolves against the WU-record abstraction, not a
    ~~~

    **Passage**

    ~~~text
    query (storage check-doc Principle 2); consumers never receive or infer a receipt path. Evidence on an arbitrary
    ~~~

    **Replacement**

    ~~~text
    query ([storage check-doc Principle 2](https://github.com/andrewRCr/arc-framework/blob/6ec81a0c76dcdf9df8af308228841c17e171b681/.arc/reference/strategies/project/strategy-storage-evolution.md#2-records-are-storage-agnostic-markdown-is-a-projection-adr-022)); consumers never receive or infer a receipt path. Evidence on an arbitrary
    ~~~

    **Passage**

    ~~~text
    applied at sync. The same receipt and mapping carry over — no lock-in (storage check-doc Principle 3).
    ~~~

    **Replacement**

    ~~~text
    applied at sync. The same receipt and mapping carry over — no lock-in ([storage check-doc Principle 3](https://github.com/andrewRCr/arc-framework/blob/6ec81a0c76dcdf9df8af308228841c17e171b681/.arc/reference/strategies/project/strategy-storage-evolution.md#3-mutating-state-uses-version-checked-writes)).
    ~~~

19. **Record** `notes-judgment-authority-model.md` at `.arc/completed/2026-q3/40_judgment-authority-model/notes-judgment-authority-model.md`

    **Passage**

    ~~~text
    | `strategy-storage-evolution`            | 1 | 8 | any write to shared or materialized state carries the version it read — no mutation path blind-overwrites (N)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | treat `.arc/` storage as an abstraction (3); records are storage-agnostic (4); external integration stays read-side (4); WU identity stays decoupled from branch identity (4); workflow logic stays mode-agnostic (3); one storage knob (4); avoid axis explosion (3); the store is complete without a service (4)                                                                                    |
    ~~~

    **Replacement**

    ~~~text
    | [`strategy-storage-evolution`](https://github.com/andrewRCr/arc-framework/blob/bc1a14106a1832bb5a4f57734a1831336b3b5404/.arc/reference/strategies/project/strategy-storage-evolution.md#forward-compat-principles)            | 1 | 8 | any write to shared or materialized state carries the version it read — no mutation path blind-overwrites (N)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | treat `.arc/` storage as an abstraction (3); records are storage-agnostic (4); external integration stays read-side (4); WU identity stays decoupled from branch identity (4); workflow logic stays mode-agnostic (3); one storage knob (4); avoid axis explosion (3); the store is complete without a service (4)                                                                                    |
    ~~~

20. **Record** `tasks-delivery-stack-topology.md` at `.arc/completed/2026-q3/55_delivery-stack-topology/tasks-delivery-stack-topology.md`

    **Passage**

    ~~~text
    - **Additional Context:** `strategy-storage-evolution.md` § Treat `.arc/` storage as an abstraction;
    ~~~

    **Replacement**

    ~~~text
    - **Additional Context:** [`strategy-storage-evolution.md` § Treat `.arc/` storage as an abstraction](https://github.com/andrewRCr/arc-framework/blob/bc1a14106a1832bb5a4f57734a1831336b3b5404/.arc/reference/strategies/project/strategy-storage-evolution.md#1-treat-arc-storage-as-an-abstraction);
    ~~~

21. **Record** `tasks-integration-boundary-accuracy.md` at `.arc/completed/2026-q3/56_integration-boundary-accuracy/tasks-integration-boundary-accuracy.md`

    **Passage**

    ~~~text
        - Forward-compat (`strategy-storage-evolution.md` Principles 1–2): the classifier is a pure path function
    ~~~

    **Replacement**

    ~~~text
        - Forward-compat ([`strategy-storage-evolution.md`](https://github.com/andrewRCr/arc-framework/blob/bc1a14106a1832bb5a4f57734a1831336b3b5404/.arc/reference/strategies/project/strategy-storage-evolution.md#forward-compat-principles) Principles 1–2): the classifier is a pure path function
    ~~~

22. **Record** `spec-delivery-native-stack-composition.md` at `.arc/completed/2026-q3/58_delivery-native-stack-composition/spec-delivery-native-stack-composition.md`

    **Passage**

    ~~~text
    - **D8.8 Canonical review-applicability authority — amended 2026-08-23 after the storage-evolution check exposed
    ~~~

    **Replacement**

    ~~~text
    - **D8.8 Canonical review-applicability authority — amended 2026-08-23 after the [storage-evolution check](https://github.com/andrewRCr/arc-framework/blob/3e405898ff5f167bfdead99728fb9faeb4603bf3/.arc/reference/strategies/project/strategy-storage-evolution.md#the-line-tracked-vs-materialized) exposed
    ~~~

    **Passage**

    ~~~text
    durable bakes the tracked-tier shape in. Under the storage-evolution endpoint — operational state materializes
    ~~~

    **Replacement**

    ~~~text
    durable bakes the tracked-tier shape in. Under the [storage-evolution endpoint](https://github.com/andrewRCr/arc-framework/blob/bc1a14106a1832bb5a4f57734a1831336b3b5404/.arc/reference/strategies/project/strategy-storage-evolution.md) — operational state materializes
    ~~~

23. **Record** `notes-evidence-applicability.md` at `.arc/completed/2026-q3/61_evidence-applicability/notes-evidence-applicability.md`

    **Passage**

    ~~~text
      branch should not carry a project-level `ROADMAP` diff at all; `operational-state-docs` and the storage evolution
    ~~~

    **Replacement**

    ~~~text
      branch should not carry a project-level `ROADMAP` diff at all; `operational-state-docs` and the [storage evolution](https://github.com/andrewRCr/arc-framework/blob/3e405898ff5f167bfdead99728fb9faeb4603bf3/.arc/reference/strategies/project/strategy-storage-evolution.md#the-line-tracked-vs-materialized)
    ~~~

    **Passage**

    ~~~text
    state moved, satisfying storage evolution's version-checked-write rule without a new record or lock.
    ~~~

    **Replacement**

    ~~~text
    state moved, satisfying [storage evolution's version-checked-write rule](https://github.com/andrewRCr/arc-framework/blob/3e405898ff5f167bfdead99728fb9faeb4603bf3/.arc/reference/strategies/project/strategy-storage-evolution.md#3-mutating-state-uses-version-checked-writes) without a new record or lock.
    ~~~

24. **Record** `notes-concurrent-integration-characterization.md` at `.arc/completed/2026-q3/62_concurrent-integration-characterization/notes-concurrent-integration-characterization.md`

    **Passage**

    ~~~text
    | Superseded authority never retired               | storage-evolution                                            | record lifecycle, and version-checked writes over records nothing retires                                              |
    ~~~

    **Replacement**

    ~~~text
    | Superseded authority never retired               | [storage-evolution](https://github.com/andrewRCr/arc-framework/blob/3e405898ff5f167bfdead99728fb9faeb4603bf3/.arc/reference/strategies/project/strategy-storage-evolution.md#3-mutating-state-uses-version-checked-writes)                                            | record lifecycle, and version-checked writes over records nothing retires                                              |
    ~~~

25. **Record** `spec-decompose-conservation-coverage.md` at `.arc/completed/2026-q3/66_decompose-conservation-coverage/spec-decompose-conservation-coverage.md`

    **Passage**

    ~~~text
      `strategy-storage-evolution.md`: logical artifact membership and dependency facts are independent of a code
    ~~~

    **Replacement**

    ~~~text
      [`strategy-storage-evolution.md`](https://github.com/andrewRCr/arc-framework/blob/3e405898ff5f167bfdead99728fb9faeb4603bf3/.arc/reference/strategies/project/strategy-storage-evolution.md#forward-compat-principles): logical artifact membership and dependency facts are independent of a code
    ~~~

26. **Record** `notes-review-signal-convergence.md` at `.arc/completed/2026-q3/67_review-signal-convergence/notes-review-signal-convergence.md`

    **Passage**

    ~~~text
    no new technology or backend is introduced. Storage-evolution principles for injectable, version-checked records and
    ~~~

    **Replacement**

    ~~~text
    no new technology or backend is introduced. [Storage-evolution principles](https://github.com/andrewRCr/arc-framework/blob/3e405898ff5f167bfdead99728fb9faeb4603bf3/.arc/reference/strategies/project/strategy-storage-evolution.md#forward-compat-principles) for injectable, version-checked records and
    ~~~

27. **Record** `spec-schema-introspection-layer.md` at `.arc/completed/2026-q4/09_schema-introspection-layer/spec-schema-introspection-layer.md`

    **Passage**

    ~~~text
    - **Storage class:** derived and never stored. Under `strategy-storage-evolution`'s tracked-versus-stored line they sit
    ~~~

    **Replacement**

    ~~~text
    - **Storage class:** derived and never stored. Under [`strategy-storage-evolution`'s tracked-versus-stored line](https://github.com/andrewRCr/arc-framework/blob/5245b71ef31a032e8171fb6fe6c9c53b29501981/.arc/reference/strategies/project/strategy-storage-evolution.md#the-line-tracked-vs-stored) they sit
    ~~~

    **Passage**

    ~~~text
          `strategy-storage-evolution` sets provisioning to write exclude entries once per clone. The entry is the root
    ~~~

    **Replacement**

    ~~~text
          [`strategy-storage-evolution`](https://github.com/andrewRCr/arc-framework/blob/5245b71ef31a032e8171fb6fe6c9c53b29501981/.arc/reference/strategies/project/strategy-storage-evolution.md#the-contract-settled) sets provisioning to write exclude entries once per clone. The entry is the root
    ~~~

28. **Record** `spec-inbound-routing-method.md` at `.arc/completed/2026-q4/10_inbound-routing-method/spec-inbound-routing-method.md`

    **Passage**

    ~~~text
      through Git is the anti-pattern `strategy-storage-evolution.md` Principle 1 names, and a ref-shaped field would change
    ~~~

    **Replacement**

    ~~~text
      through Git is the anti-pattern [`strategy-storage-evolution.md`](https://github.com/andrewRCr/arc-framework/blob/5245b71ef31a032e8171fb6fe6c9c53b29501981/.arc/reference/strategies/project/strategy-storage-evolution.md#1-treat-arc-storage-as-an-abstraction) Principle 1 names, and a ref-shaped field would change
    ~~~

29. **Record** `spec-retire-extension-points.md` at `.arc/completed/2026-q4/13_retire-extension-points/spec-retire-extension-points.md`

    **Passage**

    ~~~text
    Update the project-machinery inventory in `strategy-storage-evolution.md`, the surviving machinery description
    ~~~

    **Replacement**

    ~~~text
    Update the project-machinery inventory in [`strategy-storage-evolution.md`](https://github.com/andrewRCr/arc-framework/blob/5245b71ef31a032e8171fb6fe6c9c53b29501981/.arc/reference/strategies/project/strategy-storage-evolution.md#the-line-tracked-vs-stored), the surviving machinery description
    ~~~

30. **Record** `spec-adr-accept-timing.md` at `.arc/completed/2026-q4/30_adr-accept-timing/spec-adr-accept-timing.md`

    **Passage**

    ~~~text
    - **Storage.** `strategy-storage-evolution.md` § The line keeps ADRs tracked after the cutover as constitutional
    ~~~

    **Replacement**

    ~~~text
    - **Storage.** [`strategy-storage-evolution.md` § The line](https://github.com/andrewRCr/arc-framework/blob/58d4304eec07e054c62366e94e81667f8617502a/.arc/reference/strategies/project/strategy-storage-evolution.md#the-line-tracked-vs-stored) keeps ADRs tracked after the cutover as constitutional
    ~~~

31. **Record** `notes-cli-test-hardening.md` at `.arc/completed/2026-q3/16_cli-test-hardening/notes-cli-test-hardening.md`

    **Passage**

    ~~~text
      bridge posture, `strategy-storage-evolution`) at ~88% less loop cost. No known high-count regression justifies
    ~~~

    **Replacement**

    ~~~text
      bridge posture, [`strategy-storage-evolution`](https://github.com/andrewRCr/arc-framework/blob/eefabd310dc4420950c8d5585f60582102ea2002/.arc/reference/strategies/project/strategy-storage-evolution.md#relationship-to-other-documents)) at ~88% less loop cost. No known high-count regression justifies
    ~~~

32. **Record** `spec-base-drift-guidance.md` at `.arc/completed/2026-q3/19_base-drift-guidance/spec-base-drift-guidance.md`

    **Passage**

    ~~~text
    ### 7. Storage-evolution compatibility boundary
    ~~~

    **Replacement**

    ~~~text
    ### 7. [Storage-evolution](https://github.com/andrewRCr/arc-framework/blob/f28ffd2fc5052f9a38e3cea46c257847f0e1139f/.arc/reference/strategies/project/strategy-storage-evolution.md#the-line-tracked-vs-materialized) compatibility boundary
    ~~~

#### The held captures

`arc view inbox --no-input` shows three of the five captures in the personal inbox. The other two were routed
out of that inbox. Their IDs and homes are in the route history, and their current disposition is below.

1. `858fab9d`

    ~~~text
    ### `[ ]` **Record in ADR-021 that the recommended-recipe consequence is retired, with the recipe's removal**
    ~~~

    Routed to `cutover-tracked-state-removal` (personal-inbox route `f6789072cd`). The inbound file no
    longer carries the entry. The removal’s notes name this ID and the spec and task list take the item.

2. `790237ed`

    ~~~text
    ### `[ ]` **Retire or rewrite `strategy-user-notes-concurrency.md` once notes sync is gone**
    ~~~

    Routed to `cutover-notes-removal` (personal-inbox route `dc69b7a459`). It stands open in
    `inbound-cutover-notes-removal.md`. That unit's plan takes the cut by its spec's amendment A1 (store save
    `f2f90f3985`, 1:45 pm CT 2026-12-01); whether the cut has merged is checked at landing (§ The cohort records).

3. `3eb769a0`

    ~~~text
    ### `[ ]` **Correct `history-policy`'s statement that the cutover flips the append-only rule**
    ~~~

    Open in the personal inbox with `_WU_Target: history-policy` and the four draft passages named.

4. `3e3dced1`

    ~~~text
    ### `[ ]` **Retire `strategy-storage-evolution.md` once its last users have landed**
    ~~~

    Held personal Errand. Its home is the check-doc retirement once `history-policy`, `ghost-mode`, and
    `framework-core-from-package` have each landed or been dropped.

5. `1b1affd1`

    ~~~text
    ### `[ ]` **Record the storage-seam members' contract changes in the storage cohort's § Shared contracts**
    ~~~

    Held personal Errand. Its home is `cohort-state-storage.md` § Shared contracts, including the two
    abandoned-Errand contract changes.
