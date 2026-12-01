# Task List: Cutover Documentation

- **Design:** `spec-cutover-documentation.md`

---

## **Phase 1:** The landed head, the inventory, and the closing read

_Purpose:_ Settle what the writing rests on before any of it starts: that the prerequisites have landed, that each claim
marked ‡ holds, which passages are false, and which ADR sentences need a record. Each can return to the Owner or the
specification, so each comes before the text it would change.

_Mode:_ `layer` through Phase 2 — closes on a confirmed inventory, the store model's one home, and the Errand decision,
which every later rewrite and amendment points to.

### `[ ]` **1.1 The prerequisites and the ‡ claims checked at the landed head — § 9**

- _Goal:_ The build starts only on a head where the cutover and `projection-team-scale` have landed, and every claim the
  specification marks ‡ is confirmed there or corrected by amendment before any text relies on it.

    - `[ ]` **1.1.a Confirm the prerequisites**
        - Both shipped; the landed head is `c2d3569eb3`, recorded in `notes-cutover-documentation.md` § The landed head.

    - `[ ]` **1.1.b Record which removals have landed**
        - None has landed at this head, so every surface task 1.1.c checks is present (the notes' § The landed head).

    - `[ ]` **1.1.c Check each ‡ claim by § 9's list**
        - Every ‡ claim holds at `c2d3569eb3`, and no amendment was needed. Each check, the code or passage read, and
          its result are in the notes' § Claims checked at the landed head. One wording point carries forward: the
          checkout rule task 4.3.c amends binds a unit in active placement, whatever its State.

### `[ ]` **1.2 The inventory taken at the landed head — § 1**

- _Goal:_ Every passage in scope that the store makes false is listed with its document, its section, and the task that
  rewrites it, and every other hit has its reason, so the rewrites start from a complete list.

    - `[ ]` **1.2.a The term search**
        - § 1's terms searched across 136 documents at `c2d3569eb3`; each hit is in scope or carries the Non-Goal or rule
          that leaves it, and the ADR hits went to task 1.3.

    - `[ ]` **1.2.b The concept read**
        - Each in-scope document read in full by § 1's concepts. Both passages known at planning are listed: the
          external tracker under 3.5, and the tracked `meta-*`, `draft-*`, and `spec-*` under 3.6.a.

    - `[ ]` **1.2.c Assign each passage and record the inventory**
        - 245 in-scope passages, each with its task, 977 other hits with their reasons, and 11 pinned assertions, in the
          notes' § Inventory at the landed head.

- _Outcome:_ One set of passages no task named, `analysis-cross-cutting-dependencies.md` § 4 to § 6, joins task 3.6 as
  3.6.d; `TECHNICAL-OVERVIEW.md`'s passages outside § Cross-Machine User State join 3.6.b.
  `locus-methodology-contracts.test.ts` forbids the literal `arc locus release` in the concurrent-work and
  work-organization strategies, so 3.1 and 3.3 state a work unit's release without the command, and the assertion stays.

### `[ ]` **1.3 The closing read of every ADR — § 4**

- _Goal:_ Every ADR sentence the store makes false is marked by at least one of two independent readers and has a row
  or a stated reason, checked by a third reader, before any amendment is written.

- **Additional Context:** `notes-cutover-documentation.md` § ADR passages left alone.

    - `[ ]` **1.3.a Two independent readers mark every ADR**
        - Readers A and B, through the review route, each in a push-disabled clone at `c2d3569eb3`, marked 692 and 795
          sentences across the 41 ADRs and the README. Their brief carried the ADRs, § 1's concepts, § 4's rules, and
          the tree, and nothing else; the notes' § Closing read records them.

    - `[ ]` **1.3.b A row or a reason for each mark**
        - Every mark has one disposition in the notes' § Closing read, first drafted as 77 in 29 new rows, 332 under
          the specification's rows, and 1,078 left alone; task 1.3.c's check corrected the set. Four code departures
          from standing decisions take a defect reason, not an amendment, and are captured; three clauses made false by
          ADR-024, 027, or 037 are outside this change. ADR-019's archive timing is amended from what ships (Owner,
          2026-12-01).

    - `[ ]` **1.3.c A third reader accounts for every mark**
        - Reader C, on gpt-6.2-astra at xhigh effort in its own push-disabled clone, found no mark unaccounted for and
          corrected 69 dispositions in 42 groups, adding five unmarked sentences under existing rows. Each correction was
          checked at its source and applied: 20 new rows, 325 marks under the specification's rows, 1,100 left alone.
          ADR-035's fetch timing (A-035.50, B-035.57) is held in the notes' § For the Owner.

## **Phase 2:** The store model's home and the Errand decision

_Purpose:_ Write the two documents the rest points to: the strategy the five rewritten strategies defer to for the
model, and the ADR whose number the superseded clauses cite.

_Exit criterion:_ The inventory and the closing read's rows are recorded with nothing waiting on the Owner,
`strategy-state-storage.md` ships in both copies with its recipe entry, index rows, manifest entry, and totals, and the
Errand ADR holds its six statements and four behaviors, each checked at the landed head.

### `[ ]` **2.1 `strategy-state-storage.md` written and shipped — § 2**

- _Goal:_ One shipped strategy says what is stored and what stays tracked, where the store lives, how it is projected,
  saved, and synced, and what a conflict or a removal outside ARC does to unsaved work, and a project installed from the
  recipe receives it.

    - `[ ]` **2.1.a Write the strategy**
        - `strategy-state-storage.md` covers what the store holds, where it lives, what a checkout projects, saving and
          synchronizing, conflicts, and what cleaning or removing a checkout does to unsaved work, each claim checked
          in source; the archive is laid read-only and opened with `arc edit`, as task 1.1 confirmed.

    - `[ ]` **2.1.b Ship it**
        - `framework-sync.test.ts`'s "ships the state storage strategy as a Framework core file" failed on recipe
          membership first; the recipe entry, both index rows, the `.arc/` copy, and the manifest entry followed.
        - The totals, computed from the recipe with `resolveFileList` and `classifyFile` under the manifest's install
          configuration: 104 Framework files and 149 installed, set in § Framework files and § Summary.

### `[ ]` **2.2 The Errand ADR written — § 3**

- _Goal:_ One ADR, reading `Proposed`, decides the Errand as a stored work item in six statements, each naming the
  clauses it replaces, and states the four behaviors from the code that does them, as task 1.1 confirmed it.

- _Outcome:_ ADR-042, "Store the Errand as a Work Item", reads `Proposed` and holds § 3's six statements with what
  each replaces and its protection mode, and the four behaviors with their symbols, each checked at the landed head.
  It also records what the code adds: partial close reports `removed`, `retained`, or `absent` in its JSON result,
  closes an Errand that made no commit, and promotion's receipt still names the originating generation.

## **Phase 3:** The shipped strategies and the rest of the in-scope text

_Purpose:_ Rewrite every in-scope passage the inventory holds outside the ADRs and the project's own strategies, one
document or one cross-file subject at a time, in both copies, with the tests that pin it.

_Mode:_ `replication` through Phase 5 — closes when the inventory, the closing read's rows, and the check-doc's
citations are exhausted at the final head.

_Design decisions:_ The rules every rewrite follows are in `notes-cutover-documentation.md` § Writing the shipped text.

### `[ ]` **3.1 The work-organization strategy describes the store — § 1, § 6**

- _Goal:_ `strategy-work-organization.md` describes work items whose lifecycle, identity, placement, and archive live in
  the store, with planning needing no branch and activation establishing the work branch, and points to
  `strategy-state-storage.md` for the model.

    - `[ ]` **3.1.a Branches and planning**
        - § Planning and activation (formerly § Planning branches: `plan/<name>`) gives the spawned, `--here`, and
          partial-protection starts and activation's create, take-over, keep-name, adopt, and refusal arms from
          `planActivationBranch` and `activationTarget`; § Task Lists and Branches, § Branching, § Single branch per work
          unit, and § Alignment put artifacts in the store and the branch at activation.

    - `[ ]` **3.1.b Per-worktree isolation**
        - § Per-Worktree Isolation states the `active/current/` rule, the acceptance test as `materialization.test.ts`
          holds it, and what `layout.active: flat` moves; § Main-on-Main Pattern ends a work unit's locus at exact
          teardown or when its checkout's occupancy is released, without the command literal.

    - `[ ]` **3.1.c Lifecycle, placement, and archival**
        - Lifecycle is a record field and placement its projection; § Archival and § Archive directory shape describe
          the store's archive operation under both cadence arms, the coordinates it assigns, and the read-only archive
          opened with `arc edit`.

    - `[ ]` **3.1.d ROADMAP**
        - § ROADMAP and § `STATUS.USER` view describe `arc status --project` and `--user` rendered from the store, with
          the column sets of `project-view.ts` and `render.ts` and the Paused tier; § Dependency satisfaction (formerly
          "by absence") needs verified shipment. Tiers, banding, and the sort key stand; § Regeneration fire-points,
          which `strategy-planning-module.md` cites, keeps its heading.

    - `[ ]` **3.1.e The Errand work class**
        - § Errand Work Class and its subsections state the full-protection record, description, close, abandon, and
          promotion retry, and the partial-protection base commit and inbox handling, as spec § 3 decides, citing no
          ADR. The `standalone (...)` footer stays.

    - `[ ]` **3.1.f The other sections**
        - § Cohorts, § Work Character, § WU Artifact Headers, § Spec-Flow Invariants, and § Branch Protection Modes
          follow the store; § Work Categories points to `strategy-state-storage.md`. The locus and decomposition assertions
          hold where they were.

### `[ ]` **3.2 The auto-merge lane retired and the draft-state lock's model moved — § 6**

- _Goal:_ No in-scope text describes or links to the auto-merge lane, and the draft-state lock's model lives in
  `strategy-integration.md` beside § Terminal Integration Authority, with each link to it resolving whether or not the
  merge-gate recipe remains.

    - `[ ]` **3.2.a Move the lock's model and the links into the lane, in both copies, each where its file remains**
        - `strategy-integration.md` § Draft-State Merge Lock, after § Terminal Integration Authority, states the lock from
          `arc merge lock`'s `resolve`, `hold`, and `release`; `review-gate-workflows.test.ts` reads its two assertions
          there. `01_verify-and-configure.md`'s lock links point to it by `[draft-state-merge-lock]`.
        - The lane's links left with their sentences in `01_verify-and-configure.md`, `merge-gate/README.md`,
          `setup-merge-gate.md`, and `TECHNICAL-OVERVIEW.md`, whose § 3 bullet now says grooming saves to the store and
          keeps the lock sentences `pr-lifecycle.test.ts` pins. The handoff and integration finalize sentences dropped
          the lane and keep what they require.

    - `[ ]` **3.2.b Retire the section**
        - § Auto-Merge Lane left with its four subsections and § Contents entry; § Discovered Work During a WU stands
          without its pointer. `auto-merge-lane` remains only in the recipe's own text and dated analysis records, and
          `lint:arc:links` passes.

### `[ ]` **3.3 The concurrent-work and integration strategies describe the store — § 1, § 6**

- _Goal:_ `strategy-concurrent-work.md` describes concurrent work over the store, keeping the append-only rule without
  its notes rationale, and `strategy-integration.md`'s hand-back after the merge starts at delivery closeout.

    - `[ ]` **3.3.a The concurrent-work strategy**
        - Worktrees, checkout provisioning, cross-machine resume, async merge (archive before the merge under
          `with-integration`, after landing under `manual`), shared files, the incident playbook, and the philosophy
          checkpoints describe the store; § Append-only until integration keeps its rule and loses the notes rationale.
          Errand branches take `<type>/<slug>-<suffix>` from the record (`errandBranch`), and a work unit's locus ends at
          exact teardown or when its checkout's occupancy is released. It points to `strategy-state-storage.md`.

    - `[ ]` **3.3.b The integration strategy's hand-back**
        - § Post-Landing Hand-Back runs `arc delivery closeout`, then `arc teardown` after archival, for either cadence;
          the delivery-window paragraph says a work unit enters the window in `Integrating`, since the default archives
          before the terminal merge.

### `[ ]` **3.4 The session-operations strategy describes the store — § 1, § 6**

- _Goal:_ `strategy-session-operations.md` describes session state as the store keeps it, saved and synced by the
  shipped verbs, and keeps § Session State Portability, § Remote access boundary, and § USER-INBOX, which shipped text
  points at.

    - `[ ]` **3.4.a Loading and probes**
        - § Context Loading Model loads the projected meta and the task list by cursor; § Probe pattern names the shipped
          inspection verbs; § Remote access boundary, under its heading, derives candidates from stored records and pulls
          store state at session-init.

    - `[ ]` **3.4.b The meta file and the handoff**
        - § Meta-File Creation Contract and § Meta-File Timing treat the meta as a stored record that verbs and
          `arc save` write; `arc handoff write` records the snapshot and `arc sync` publishes it. § Orthogonal Ceremony,
          § Push-Timing Reasoning, § Recovery Procedures, and § Handoff-Interior Toggle Pattern carry the state-first
          sync and no notes push; § Disposition-Approval Release still precedes § Push-Timing Reasoning.

    - `[ ]` **3.4.c Personal files**
        - § User Workspace Directory, § Working Memory, and § USER-INBOX describe the projected personal records;
          § SESSION-NOTES, its heading kept for the user template that cites it, describes the meta's
          `## Session Context`, which `arc archive` clears (`archive-store.ts`).
        - § Session State Portability points to `strategy-state-storage.md`; § The git notes mechanism and § SESSION-NOTES
          Load Error Recovery are gone. The pinned assertions hold unchanged.

### `[ ]` **3.5 The planning-module and team-coordination strategies describe the store — § 1, § 6**

- _Goal:_ `strategy-planning-module.md` describes the backlog, the inboxes, and commitment as stored records whose
  placement is projected, needing no external tracker for a live backlog, and `strategy-team-coordination.md` describes
  ownership, session state, and a sibling's planning state as the store holds them; both point to
  `strategy-state-storage.md`.

    - `[ ]` **3.5.a The planning-module strategy**
        - The inboxes, backlog stubs, promotion, and cohort placement are stored records whose directories are projected;
          `arc route`, the drain, and `arc save` are the write paths, and activation removes incorporated entries.
          § When to Use Arc-in-Git sends no team to a tracker for a live backlog: `arc sync` exchanges it apart from any
          branch, and a tracker serves teams that want its assignment, board, or sprint workflow.

    - `[ ]` **3.5.b The team-coordination strategy**
        - Ownership is the stored `Owner` field that `arc handover` changes; session context lives in the meta; a
          sibling's plans are read with `arc view … --for <slug>` and refreshed by `arc sync`. § Person-to-Person Task
          Handoff is unchanged, and both strategies keep their docs-site guide links and point to
          `strategy-state-storage.md`.

### `[ ]` **3.6 The remaining shipped passages, comments, and project documents — § 1**

- _Goal:_ Every other in-scope passage outside the ADRs and the project's strategies reads true of the store: the
  smaller shipped strategies, `TECHNICAL-OVERVIEW.md`, the root `README.md`, and two configuration comments.

    - `[ ]` **3.6.a The smaller shipped strategies**
        - `strategy-configurability-architecture.md`, `strategy-file-classification.md`,
          `strategy-interlock-release-wrappers.md`, `strategy-task-list-formatting.md`, `strategy-work-planning.md`, and
          `strategy-workflow-authoring.md` describe stored task lists, metas, and drafts, detached planning, the store's
          sync, and the wrapper's refusal of every off-branch amend (`handlers/release/commit.ts`); the pinned
          assertions hold unchanged.

    - `[ ]` **3.6.b `TECHNICAL-OVERVIEW.md` and the root `README.md`**
        - § Cross-Machine User State names the identity's ref, its projection, `arc save`, and `arc sync`, with handoff
          in the meta. The README's overview keeps its text but for the notes clause, and its tree shows the projected
          `active/`, `completed/`, and personal records.

    - `[ ]` **3.6.c The two configuration comments, in both copies of `arc-config.yml`**
        - `storage.backing_repository` says what the key names, when it is read, and that changing it moves nothing,
          pointing to `strategy-state-storage.md`. `branch.protection` describes code only: state goes to the store in
          either mode. The copies differ only in this project's existing overrides.

    - `[ ]` **3.6.d The cross-cutting dependency map**
        - § 4, § 5, and § 6 name the store as authority for session state, placement, and archive settlement, with the
          verbs and workflows that consume it.

### `[ ]` **3.7 `arc join`'s message says where personal context lives — § 1**

- _Goal:_ After `arc join` where state is kept off the branch, the message says personal context lives under the
  identity's folder, is stored rather than carried by commits, and is published and fetched by `arc sync` only when a
  state remote is designated, so it holds for a local-only store, and still says that session-init reads a work unit's
  session context from its meta.

- _Outcome:_ For an identity where state is kept off the branch, `buildPostJoinMessage` (`src/commands/join.ts`) says
  personal context lives in `.arc/user/<identity>/`, is stored rather than carried by commits, and that `arc sync`
  publishes and fetches it only when a state remote is designated, as the store's push publishes nothing without one
  (`lib/store/ref/push.ts`). The unit and ref-backed e2e cases assert each; the in-repo paragraph and its cases stay.

## **Phase 4:** The ADR records

_Purpose:_ Give every row of the specification's table, and every row the closing read added, its record, then accept
the Errand ADR the superseded clauses cite.

_Design decisions:_ Each record follows § 4's four rules, its words written from the landed code: a superseded clause
gets a Status line naming it and its superseding record, as ADR-012's does, and a dated amendment saying what to read
instead; a false mechanism under a standing decision gets a dated amendment; the original text stays as written. The
table settles which record replaces which clause; the notes' § Closing read adds rows to it.

### `[ ]` **4.1 The session, user-state, configuration, and interlock records — § 4**

- _Goal:_ ADR-002, 003, 007, 008, 009, 012, 016, 017, and 018 each say which of their clauses the store replaced and
  what decides in their place.

    - `[ ]` **4.1.a ADR-002 and ADR-003**
        - Rule 2 amendments: recovery reads projected and stored records; ADR-003's sample comments describe code, with
          planning detached and captures written to the store in either mode.

    - `[ ]` **4.1.b ADR-007, ADR-008, and ADR-009**
        - Status lines name ADR-035 for the notes workflow, the standalone handoff commit, Part 2's spec branch scope,
          and `ROADMAP.md` as a file; ADR-009's amendment puts larger-team scale on the store's entry merge.

    - `[ ]` **4.1.c ADR-012**
        - Status names ADR-035 for Parts 1, 2, and 4 and the later notes amendments, the worktree channel standing, and
          ADR-042 for Part 2's Errand completion record; the identity key, session context in the meta, and the tracked
          `.arc/user/.npmignore` are amended.

    - `[ ]` **4.1.d ADR-016, ADR-017, and ADR-018**
        - ADR-016's Status names ADR-035 for the handoff commit, paired pushes, and the notes-push cascade; ADR-017 and
          ADR-018 are amended to the store's separate sync outcomes and lifecycle writes, the sync audit's defect left
          out.

### `[ ]` **4.2 The work-unit, Errand, and lifecycle records — § 4**

- _Goal:_ ADR-019, 021, 022, 024, 026, and 027 each say which of their clauses the store or the Errand ADR replaced and
  what decides in their place.

    - `[ ]` **4.2.a ADR-019**
        - Status names ADR-035 for Surfaces 1–3, the definition's branch and pull request, capture tracking, and the
          ROADMAP file; the amendment adds the inbound list and Errand description to the capture surfaces, direct
          routing, and archive timing as it ships: before the merge under `with-integration`, after landing under
          `manual`.

    - `[ ]` **4.2.b ADR-021**
        - Status names ADR-042 for Errand tracking and lifecycle and ADR-035 for the 1:1 branch requirement and the
          concurrency oracle; the lane half, session start, and launch and capture are amended. The recipe consequence
          is left for the recipe's removal, which has not landed.

    - `[ ]` **4.2.c ADR-022 and ADR-024**
        - ADR-022's § 1, § 3, and member list are amended, § 6 left undelivered; ADR-024's Status names ADR-035 for the
          leaf's branch and pull request, and its nesting is amended to the stored parent and membership checks.

    - `[ ]` **4.2.d ADR-026 and ADR-027**
        - ADR-026's Status names ADR-035 for items 2–4; ADR-027's names ADR-042 for Errand tracking, context, and
          lifecycle and ADR-035 for the same-slug rule, its repair by holder type recorded and the projection defect
          left out.

### `[ ]` **4.3 The concurrency, review, locus, and storage records — § 4**

- _Goal:_ ADR-025, 029, 031, 033, and 035 say what the store and the history policy decide now, and ADR-035 carries its
  own amendments to items 7, 9, and 10.

    - `[ ]` **4.3.a ADR-025, ADR-029, and ADR-031**
        - Append-only holds until `history.policy` can be configured; the grooming auto-merge path is retired, and
          ADR-031 keeps every lock-bearing pull request opening locked while an Errand's lane is reviewed.

    - `[ ]` **4.3.b ADR-033**
        - Status names ADR-035 for role sources and ADR-042 for Errand identity and promotion; the identity ref's
          shared carriers and per-record version checks are amended, the containment defect left out.

    - `[ ]` **4.3.c ADR-035 items 7 and 10**
        - One dated amendment covers items 2, 3, 4, 6, 7, 9, and 10, including the seven rows the closing read added.
          The fetch-timing sentence waits on the Owner, and the slug clash's projection path and base retention stay
          defects.

### `[ ]` **4.4 The closing read's other rows recorded and the Errand ADR accepted — § 3, § 4**

- _Goal:_ Every row of the closing read has its record, and the Errand ADR reads `Accepted`, every Status line that
  cites it naming its number.

    - `[ ]` **4.4.a The rows outside the table**
        - ADR-001's P6 and ADR-005's Parts 1 and 2 are amended to the close verb's store write, the task list's
          write-time check, and the handoff verb; the rows on other ADRs went with tasks 4.1–4.3.

    - `[ ]` **4.4.b Accept the Errand ADR**
        - ADR-042 reads `Accepted (2026-12-01)`. Its number is free on `main`, and no source it cites has changed since
          its statements were checked; ADR-012, 021, 027, and 033 name it in their Status lines.

## **Phase 5:** The project's own strategies, the citations, and the saves at landing

_Purpose:_ Cut the storage check-doc to what still points forward, re-point what cited the rest, prepare the saves the
store takes at landing, and prove that nothing in scope is left.

_Exit criterion:_ At the final head, both parts of the inventory leave no unexplained hit, every row of the closing read
has its record or its reason, no tracked citation names check-doc text that was removed or moved, every heading shipped
text points at exists, and both totals match the recipe.

### `[ ]` **5.1 The storage check-doc cut and Principle 4 moved — § 7**

- _Goal:_ `strategy-storage-evolution.md` keeps only what still points forward, the Self-Check and Principles 5–14
  reworded to what the store is, under their numbers, and Principle 4 holds in `strategy-pm-composition-evolution.md`
  § Interim Boundaries.

    - `[ ]` **5.1.a Cut and reword the check-doc**
        - Out: "The Storage Model", "The Contract, Settled", "Sequencing", and Principles 1–3 and 15. Kept, reworded
          from what the cutover must undo to what the store is: the Self-Check and Principles 5–14, numbers unchanged.
        - Its rename notice goes; the file is not renamed. Its header, scope, and § Relationship to Other Documents
          match what remains, and its `STRATEGY-INDEX.md` row matches the cut.

    - `[ ]` **5.1.b Move Principle 4**
        - External tools own no work-unit artifact: into `strategy-pm-composition-evolution.md` § Interim Boundaries,
          until external PM composition settles the question.

### `[ ]` **5.2 The tracked citations of removed and moved text re-pointed — § 7**

- _Goal:_ No tracked document cites check-doc text that task 5.1 removed or moved.

    - Search the repository for the check-doc's name and its removed sections and principles. Known: the procedure,
      knowledge, and PM-composition check-docs, ADR-020 and ADR-025, and `research-local-mode.md`.
    - An Accepted ADR's citation follows § 4's rules; a historical citation names the file at a commit that holds the
      cited version, the citing words unchanged. The stored records' citations, archived records' among them, are
      prepared in task 5.4.

### `[ ]` **5.3 The notes strategy's head note and the other project strategies — § 1, § 5**

- _Goal:_ While notes sync still ships, the notes-concurrency strategy opens by saying what refuses once the store is
  imported and that the lock's disciplines still hold, and every other project strategy the inventory lists reads true.

    - `[ ]` **5.3.a The head note**
        - At the head of `strategy-user-notes-concurrency.md`: notes writes, loads, and publication, a forced push among
          them, refuse once the store is imported, and the lock's disciplines still hold, as task 1.1 confirmed.
        - Where the notes removal has landed first, check whether it cut the file, with its index row, to the lock's
          disciplines. If it did, add no note and record that it did. If it did not, stop for the Owner, as spec § 5
          says of an item no removal has taken, and add no note in its place.

    - `[ ]` **5.3.b The other project strategies**
        - Each passage the inventory lists in `strategy-testing-methodology.md`, `strategy-procedure-evolution.md`,
          `strategy-knowledge-evolution.md`, `strategy-package-project-sync.md`, or another project strategy, and its
          `STRATEGY-INDEX.md` row where the row describes the old substrate.

### `[ ]` **5.4 The saves at landing prepared — § 5, § 6, § 7, § 8**

- _Goal:_ Every store save this change makes after it merges is written out in the notes with its record, its passage,
  its replacement text, how the record is opened, and the condition it waits on, so the saves after the merge need no
  judgment.

- **Additional Context:** `notes-cutover-documentation.md` § At landing.

- _Note:_ Every save waits for this change's merge: a register row closes only on the merge it attests.

    - `[ ]` **5.4.a The cohort records**
        - `cohort-storage-cutover.md` and the storage cohort's register in `cohort-state-storage.md`: each edit § 8
          lists, against the records as they stand now.
        - § 5's two items: name the removal's unit as owner only where its plan has taken the item, and only while that
          share is outstanding. An item not taken by landing comes back to the Owner then.
        - The append-only row passes to `history-policy` once any passage of its draft that assigns the change
          elsewhere is corrected. Record whether the draft is corrected now; if it is not corrected by the merge, or
          that unit has moved past its draft, the transfer comes to the Owner then, and the row stays as it is.

    - `[ ]` **5.4.b The stored records' citations**
        - Each stored draft that cites removed or moved check-doc text: `framework-core-from-package`,
          `delivery-observe-attest`, `projection-narrowed-views`, `arc-coordination-service`, `external-coord-probe`,
          `external-pm-composition`, and any other the search of the store finds; and `knowledge-architecture`'s
          direction to rename the check-doc, its question about the document family kept.
        - Each archived record the same search finds, such as a completed specification, task list, or notes file,
          that cites removed or moved text: its citation names the file at a commit that holds the cited version, the
          citing words unchanged, as § 7 says of a historical citation.

    - `[ ]` **5.4.c How each record is opened**
        - For each record above, record where it is projected, from the integrating checkout and from the primary
          checkout, and whether it is archived, so the save opens it with `arc edit` first, and that this identity may
          edit it (`workUnitRights`).

    - `[ ]` **5.4.d The held captures**
        - The captures and held Errands in the notes' § Captures in `USER-INBOX` still stand and name their homes.

### `[ ]` **5.5 The inventory, the rows, and the citations exhausted** — validate exit criterion at segment scope

- _Goal:_ At the final head, both parts of the inventory, every closing-read row, every check-doc citation, the headings
  shipped text points at, and both totals hold, against the head verification attests.

    - Re-run the term search and the concept read over the scope at this head, including documents other branches
      changed since task 1.2, and record the commit searched in the notes under § Inventory at the landed head.
    - Confirm each closing-read row has its record or its reason, and search for links and `§` references into the
      in-scope documents from shipped text, its hooks and skills included, each resolving. Run `lint:arc:links`.
    - Recompute both totals from the recipe at this head, and run `arc check segment`.
    - Before the merge approval, the re-run in `notes-cutover-documentation.md` § At landing starts from that recorded
      commit, covers what differs between it and the tree that merges, and runs task 4.2.b's and task 5.3.a's
      ownership checks again there.

## **Phase 6:** Verification

### `[ ]` **6.1 Complete verification** — load and follow `verify-work-unit.md`

---

## Success Criteria

_Note:_ The last criterion before the quality gates can be seen only once the saves at landing run, after this change
merges. Verification marks it `[~]`, deferred by this recorded decision to the saves `notes-cutover-documentation.md`
§ At landing lists, and leaves the inbox capture and the cohort line that section names. Integration follows that
section from its start. The criterion stays `[~]` in the archived list; the saved records, each closure naming the
merge commit, and their publication are its evidence.

- `[ ]` Neither part of the inventory, the term search or the concept read, leaves an unexplained hit at the final head.

- `[ ]` No shipped strategy tells a reader to commit state, read it through Git, push notes, or hand-render a status
  file.

- `[ ]` `strategy-work-organization.md`, `strategy-concurrent-work.md`, `strategy-session-operations.md`,
  `strategy-planning-module.md`, and `strategy-team-coordination.md` each point to `strategy-state-storage.md`, and a
  project installed from the recipe receives it.

- `[ ]` The Errand ADR reads `Accepted` with its six statements and four behaviors, each checked at the landed head.

- `[ ]` Every sentence the closing read marks has a row or a stated reason in the notes, and every row carries its
  record in its ADR.

- `[ ]` No heading the shipped text points at is missing, no in-scope text links to § Auto-Merge Lane, no workflow
  phrase § 6 names still names the lane, the lock's links resolve, and the notes-concurrency strategy opens with § 5's
  note while notes sync still ships.

- `[ ]` `arc join`'s message and both configuration comments read as § 1 says, and the tests that pin the rewritten
  text pass on it.

- `[ ]` `strategy-storage-evolution.md` holds the Self-Check and Principles 5–14 under their numbers, Principle 4 holds
  in `strategy-pm-composition-evolution.md`, and no tracked citation names text that was removed or moved.

- `[ ]` The Framework total and the installed-files total match the recipe at the final head.

- `[ ]` At landing, the isolation row and the append-only row of the storage-coupling register are closed, the second
  by its transfer to `history-policy`, the doctrine and ADR rows name only what is outstanding, every stored record's
  citation of removed or moved check-doc text is re-pointed, and the saves are published to the state remote.

- `[ ]` All quality gates pass (tests, linting, type checking)

- `[ ]` Ready for integration
