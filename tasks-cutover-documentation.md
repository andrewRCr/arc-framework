# Task List: Cutover Documentation

- **Design:** `spec-cutover-documentation.md`

---

## **Phase 1:** The landed head, the inventory, and the closing read

_Purpose:_ Settle what the writing rests on before any of it starts: that the prerequisites have landed, that each claim
marked ‡ holds, which passages are false, and which ADR sentences need a record. Each can return to the Owner or the
specification, so each comes before the text it would change.

_Mode:_ `layer` through Phase 2 — closes on a confirmed inventory, the store model's one home, and the Errand decision,
which every later rewrite and amendment points to.

### `[x]` **1.1 The prerequisites and the ‡ claims checked at the landed head — § 9**

- _Goal:_ The build starts only on a head where the cutover and `projection-team-scale` have landed, and every claim the
  specification marks ‡ is confirmed there or corrected by amendment before any text relies on it.

    - `[x]` **1.1.a Confirm the prerequisites**
        - Both shipped; the landed head is `c2d3569eb3`, recorded in `notes-cutover-documentation.md` § The landed head.

    - `[x]` **1.1.b Record which removals have landed**
        - None has landed at this head, so every surface task 1.1.c checks is present (the notes' § The landed head).

    - `[x]` **1.1.c Check each ‡ claim by § 9's list**
        - Every ‡ claim holds at `c2d3569eb3`, and no amendment was needed. Each check, the code or passage read, and
          its result are in the notes' § Claims checked at the landed head. One wording point carries forward: the
          checkout rule task 4.3.c amends binds a unit in active placement, whatever its State.

### `[x]` **1.2 The inventory taken at the landed head — § 1**

- _Goal:_ Every passage in scope that the store makes false is listed with its document, its section, and the task that
  rewrites it, and every other hit has its reason, so the rewrites start from a complete list.

    - `[x]` **1.2.a The term search**
        - § 1's terms searched across 136 documents at `c2d3569eb3`; each hit is in scope or carries the Non-Goal or rule
          that leaves it, and the ADR hits went to task 1.3.

    - `[x]` **1.2.b The concept read**
        - Each in-scope document read in full by § 1's concepts. Both passages known at planning are listed: the
          external tracker under 3.5, and the tracked `meta-*`, `draft-*`, and `spec-*` under 3.6.a.

    - `[x]` **1.2.c Assign each passage and record the inventory**
        - 245 in-scope passages, each with its task, 977 other hits with their reasons, and 11 pinned assertions, in the
          notes' § Inventory at the landed head.

- _Outcome:_ One set of passages no task named, `analysis-cross-cutting-dependencies.md` § 4 to § 6, joins task 3.6 as
  3.6.d; `TECHNICAL-OVERVIEW.md`'s passages outside § Cross-Machine User State join 3.6.b.
  `locus-methodology-contracts.test.ts` forbids the literal `arc locus release` in the concurrent-work and
  work-organization strategies, so 3.1 and 3.3 state a work unit's release without the command, and the assertion stays.

### `[x]` **1.3 The closing read of every ADR — § 4**

- _Goal:_ Every ADR sentence the store makes false is marked by at least one of two independent readers and has a row
  or a stated reason, checked by a third reader, before any amendment is written.

- **Additional Context:** `notes-cutover-documentation.md` § ADR passages left alone.

    - `[x]` **1.3.a Two independent readers mark every ADR**
        - Readers A and B, through the review route, each in a push-disabled clone at `c2d3569eb3`, marked 692 and 795
          sentences across the 41 ADRs and the README. Their brief carried the ADRs, § 1's concepts, § 4's rules, and
          the tree, and nothing else; the notes' § Closing read records them.

    - `[x]` **1.3.b A row or a reason for each mark**
        - Every mark has one disposition in the notes' § Closing read, first drafted as 77 in 29 new rows, 332 under
          the specification's rows, and 1,078 left alone; task 1.3.c's check corrected the set. Four code departures
          from standing decisions take a defect reason, not an amendment, and are captured; three clauses made false by
          ADR-024, 027, or 037 are outside this change. ADR-019's archive timing is amended from what ships (Owner,
          2026-12-01).

    - `[x]` **1.3.c A third reader accounts for every mark**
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

### `[x]` **2.1 `strategy-state-storage.md` written and shipped — § 2**

- _Goal:_ One shipped strategy says what is stored and what stays tracked, where the store lives, how it is projected,
  saved, and synced, and what a conflict or a removal outside ARC does to unsaved work, and a project installed from the
  recipe receives it.
    - _Amended in:_ 3.R3 (A5)

    - `[x]` **2.1.a Write the strategy**
        - `strategy-state-storage.md` covers what the store holds, where it lives, what a checkout projects, saving and
          synchronizing, conflicts, and what cleaning or removing a checkout does to unsaved work, each claim checked
          in source; the archive is laid read-only and opened with `arc edit`, as task 1.1 confirmed.

    - `[x]` **2.1.b Ship it**
        - `framework-sync.test.ts`'s "ships the state storage strategy as a Framework core file" failed on recipe
          membership first; the recipe entry, both index rows, the `.arc/` copy, and the manifest entry followed.
        - The totals, computed from the recipe with `resolveFileList` and `classifyFile` under the manifest's install
          configuration: 104 Framework files and 149 installed, set in § Framework files and § Summary.

### `[x]` **2.2 The Errand ADR written — § 3**

- _Goal:_ One ADR, reading `Proposed`, decides the Errand as a stored work item in six statements, each naming the
  clauses it replaces, and states the four behaviors from the code that does them, as task 1.1 confirmed it.
    - _Amended in:_ 4.R (A3)
    - _Amended in:_ 4.R2 (A6)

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

### `[x]` **3.1 The work-organization strategy describes the store — § 1, § 6**

- _Goal:_ `strategy-work-organization.md` describes work items whose lifecycle, identity, placement, and archive live in
  the store, with planning needing no branch and activation establishing the work branch, and points to
  `strategy-state-storage.md` for the model.
    - _Amended in:_ 3.R (A1)
    - _Amended in:_ 3.R2 (A2)

    - `[x]` **3.1.a Branches and planning**
        - § Planning and activation (formerly § Planning branches: `plan/<name>`) gives the spawned, `--here`, and
          partial-protection starts and activation's create, take-over, keep-name, adopt, and refusal arms from
          `planActivationBranch` and `activationTarget`; § Task Lists and Branches, § Branching, § Single branch per work
          unit, and § Alignment put artifacts in the store and the branch at activation.

    - `[x]` **3.1.b Per-worktree isolation**
        - § Per-Worktree Isolation states the `active/current/` rule, the acceptance test as `materialization.test.ts`
          holds it, and what `layout.active: flat` moves; § Main-on-Main Pattern ends a work unit's locus at exact
          teardown or when its checkout's occupancy is released, without the command literal.

    - `[x]` **3.1.c Lifecycle, placement, and archival**
        - Lifecycle is a record field and placement its projection; § Archival and § Archive directory shape describe
          the store's archive operation under both cadence arms, the coordinates it assigns, and the read-only archive
          opened with `arc edit`.

    - `[x]` **3.1.d ROADMAP**
        - § ROADMAP and § `STATUS.USER` view describe `arc status --project` and `--user` rendered from the store, with
          the column sets of `project-view.ts` and `render.ts` and the Paused tier; § Dependency satisfaction (formerly
          "by absence") needs verified shipment. Tiers, banding, and the sort key stand; § Regeneration fire-points,
          which `strategy-planning-module.md` cites, keeps its heading.

    - `[x]` **3.1.e The Errand work class**
        - § Errand Work Class and its subsections state the full-protection record, description, close, abandon, and
          promotion retry, and the partial-protection base commit and inbox handling, as spec § 3 decides, citing no
          ADR. The `standalone (...)` footer stays.
        - _Amended in:_ 3.R4 (A9)

    - `[x]` **3.1.f The other sections**
        - § Cohorts, § Work Character, § WU Artifact Headers, § Spec-Flow Invariants, and § Branch Protection Modes
          follow the store; § Work Categories points to `strategy-state-storage.md`. The locus and decomposition assertions
          hold where they were.
        - _Amended in:_ 3.R5 (A12)

### `[x]` **3.2 The auto-merge lane retired and the draft-state lock's model moved — § 6**

- _Goal:_ No in-scope text describes or links to the auto-merge lane, and the draft-state lock's model lives in
  `strategy-integration.md` beside § Terminal Integration Authority, with each link to it resolving whether or not the
  merge-gate recipe remains.
    - _Amended in:_ 3.R (A1)

    - `[x]` **3.2.a Move the lock's model and the links into the lane, in both copies, each where its file remains**
        - `strategy-integration.md` § Draft-State Merge Lock, after § Terminal Integration Authority, states the lock from
          `arc merge lock`'s `resolve`, `hold`, and `release`; `review-gate-workflows.test.ts` reads its two assertions
          there. `01_verify-and-configure.md`'s lock links point to it by `[draft-state-merge-lock]`.
        - The lane's links left with their sentences in `01_verify-and-configure.md`, `merge-gate/README.md`,
          `setup-merge-gate.md`, and `TECHNICAL-OVERVIEW.md`, whose § 3 bullet now says grooming saves to the store and
          keeps the lock sentences `pr-lifecycle.test.ts` pins. The handoff and integration finalize sentences dropped
          the lane and keep what they require.

    - `[x]` **3.2.b Retire the section**
        - § Auto-Merge Lane left with its four subsections and § Contents entry; § Discovered Work During a WU stands
          without its pointer. `auto-merge-lane` remains only in the recipe's own text and dated analysis records, and
          `lint:arc:links` passes.

### `[x]` **3.3 The concurrent-work and integration strategies describe the store — § 1, § 6**

- _Goal:_ `strategy-concurrent-work.md` describes concurrent work over the store, keeping the append-only rule without
  its notes rationale, and `strategy-integration.md`'s hand-back after the merge starts at delivery closeout.
    - _Amended in:_ 3.R (A1)

    - `[x]` **3.3.a The concurrent-work strategy**
        - Worktrees, checkout provisioning, cross-machine resume, async merge (archive before the merge under
          `with-integration`, after landing under `manual`), shared files, the incident playbook, and the philosophy
          checkpoints describe the store; § Append-only until integration keeps its rule and loses the notes rationale.
          Errand branches take `<type>/<slug>-<suffix>` from the record (`errandBranch`), and a work unit's locus ends at
          exact teardown or when its checkout's occupancy is released. It points to `strategy-state-storage.md`.

    - `[x]` **3.3.b The integration strategy's hand-back**
        - § Post-Landing Hand-Back runs `arc delivery closeout`, then `arc teardown` after archival, for either cadence;
          the delivery-window paragraph says a work unit enters the window in `Integrating`, since the default archives
          before the terminal merge.

### `[x]` **3.4 The session-operations strategy describes the store — § 1, § 6**

- _Goal:_ `strategy-session-operations.md` describes session state as the store keeps it, saved and synced by the
  shipped verbs, and keeps § Session State Portability, § Remote access boundary, and § USER-INBOX, which shipped text
  points at.
    - _Amended in:_ 3.R (A1)
    - _Amended in:_ 3.R2 (A2)

    - `[x]` **3.4.a Loading and probes**
        - § Context Loading Model loads the projected meta and the task list by cursor; § Probe pattern names the shipped
          inspection verbs; § Remote access boundary, under its heading, derives candidates from stored records and pulls
          store state at session-init.

    - `[x]` **3.4.b The meta file and the handoff**
        - § Meta-File Creation Contract and § Meta-File Timing treat the meta as a stored record that verbs and
          `arc save` write; `arc handoff write` records the snapshot and `arc sync` publishes it. § Orthogonal Ceremony,
          § Push-Timing Reasoning, § Recovery Procedures, and § Handoff-Interior Toggle Pattern carry the state-first
          sync and no notes push; § Disposition-Approval Release still precedes § Push-Timing Reasoning.

    - `[x]` **3.4.c Personal files**
        - § User Workspace Directory, § Working Memory, and § USER-INBOX describe the projected personal records;
          § SESSION-NOTES, its heading kept for the user template that cites it, describes the meta's
          `## Session Context`, which `arc archive` clears (`archive-store.ts`).
        - § Session State Portability points to `strategy-state-storage.md`; § The git notes mechanism and § SESSION-NOTES
          Load Error Recovery are gone. The pinned assertions hold unchanged.

### `[x]` **3.5 The planning-module and team-coordination strategies describe the store — § 1, § 6**

- _Goal:_ `strategy-planning-module.md` describes the backlog, the inboxes, and commitment as stored records whose
  placement is projected, needing no external tracker for a live backlog, and `strategy-team-coordination.md` describes
  ownership, session state, and a sibling's planning state as the store holds them; both point to
  `strategy-state-storage.md`.
    - _Amended in:_ 3.R (A1)
    - _Amended in:_ 3.R2 (A2)

    - `[x]` **3.5.a The planning-module strategy**
        - The inboxes, backlog stubs, promotion, and cohort placement are stored records whose directories are projected;
          `arc route`, the drain, and `arc save` are the write paths, and activation removes incorporated entries.
          § When to Use Arc-in-Git sends no team to a tracker for a live backlog: `arc sync` exchanges it apart from any
          branch, and a tracker serves teams that want its assignment, board, or sprint workflow.
        - _Amended in:_ 3.R4 (A9)

    - `[x]` **3.5.b The team-coordination strategy**
        - Ownership is the stored `Owner` field that `arc handover` changes; session context lives in the meta; a
          sibling's plans are read with `arc view … --for <slug>` and refreshed by `arc sync`. § Person-to-Person Task
          Handoff is unchanged, and both strategies keep their docs-site guide links and point to
          `strategy-state-storage.md`.

### `[x]` **3.6 The remaining shipped passages, comments, and project documents — § 1**

- _Goal:_ Every other in-scope passage outside the ADRs and the project's strategies reads true of the store: the
  smaller shipped strategies, `TECHNICAL-OVERVIEW.md`, the root `README.md`, and two configuration comments.

    - `[x]` **3.6.a The smaller shipped strategies**
        - `strategy-configurability-architecture.md`, `strategy-file-classification.md`,
          `strategy-interlock-release-wrappers.md`, `strategy-task-list-formatting.md`, `strategy-work-planning.md`, and
          `strategy-workflow-authoring.md` describe stored task lists, metas, and drafts, detached planning, the store's
          sync, and the wrapper's refusal of every off-branch amend (`handlers/release/commit.ts`); the pinned
          assertions hold unchanged.
        - _Amended in:_ 3.R (A1)
        - _Amended in:_ 3.R3 (A5)
        - _Amended in:_ 3.R5 (A12)
        - _Amended in:_ 3.R6 (A15)

    - `[x]` **3.6.b `TECHNICAL-OVERVIEW.md` and the root `README.md`**
        - § Cross-Machine User State names the identity's ref, its projection, `arc save`, and `arc sync`, with handoff
          in the meta. The README's overview keeps its text but for the notes clause, and its tree shows the projected
          `active/`, `completed/`, and personal records.
        - _Amended in:_ 3.R2 (A2)

    - `[x]` **3.6.c The two configuration comments, in both copies of `arc-config.yml`**
        - `storage.backing_repository` says what the key names, when it is read, and that changing it moves nothing,
          pointing to `strategy-state-storage.md`. `branch.protection` describes code only: state goes to the store in
          either mode. The copies differ only in this project's existing overrides.
        - _Amended in:_ 3.R3 (A5)

    - `[x]` **3.6.d The cross-cutting dependency map**
        - § 4, § 5, and § 6 name the store as authority for session state, placement, and archive settlement, with the
          verbs and workflows that consume it.

### `[x]` **3.7 `arc join`'s message says where personal context lives — § 1**

- _Goal:_ After `arc join` where state is kept off the branch, the message says personal context lives under the
  identity's folder, is stored rather than carried by commits, and is published and fetched by `arc sync` only when a
  state remote is designated, so it holds for a local-only store, and still says that session-init reads a work unit's
  session context from its meta.

- _Outcome:_ For an identity where state is kept off the branch, `buildPostJoinMessage` (`src/commands/join.ts`) says
  personal context lives in `.arc/user/<identity>/`, is stored rather than carried by commits, and that `arc sync`
  publishes and fetches it only when a state remote is designated, as the store's push publishes nothing without one
  (`lib/store/ref/push.ts`). The unit and ref-backed e2e cases assert each; the in-repo paragraph and its cases stay.

### `[x]` **3.R The passages the inventory re-run found — § 1, § 6**

- _Goal:_ The eight rewritten passages the segment's inventory re-run found false read true of the code, and a dated
  citation of the removed lane section names the version that holds it (A1).

    - `[x]` **3.R.a The work-organization strategy**
        - A spawned worktree starts from base or the materialized work unit's or Errand's branch; teardown returns a
          clean checkout on an ARC-created branch to base and leaves a dirty or adopted one for its owner; Ready includes
          unowned work; and an archived Errand's description sits under its quarter without a sequence.

    - `[x]` **3.R.b The concurrent-work strategy**
        - In-place teardown returns a clean primary on an ARC-created branch to base and leaves a dirty primary or an
          adopted branch for its owner.

    - `[x]` **3.R.c The session-operations strategy**
        - `arc archive` runs before the merge under `archive.cadence: with-integration` and after landing under `manual`.

    - `[x]` **3.R.d The planning-module strategy**
        - A spawned start plans detached at base and an in-place start on the checkout's current HEAD; activation
          creates the work branch from a detached or base checkout and adopts any other branch.

    - `[x]` **3.R.e The configurability strategy**
        - The session-entry settings list only the per-developer keys the resolver reads.

    - `[x]` **3.R.f The storage analysis's lane citation**
        - Its citation of § Auto-Merge Lane names the strategy at `c2d3569eb3`, its words unchanged.
        - _Amended in:_ 5.R (A4)

### `[x]` **3.R2 The shipped passages the verification review found — § 1, § 6**

- _Goal:_ Six shipped passages the work unit's verification review found false, or pointing at a heading that does not
  exist, read true (A2).

    - `[x]` **3.R2.a The session-operations strategy**
        - A retained inbox entry stays in its owner's inbox, which anyone who can read the state remote can read once
          `arc sync` publishes it; the handoff path follows the checkout's marker and the work unit's stored record.

    - `[x]` **3.R2.b The team-coordination strategy**
        - The task list's first open task is the work unit's next task, and session entry derives the cursor from it.

    - `[x]` **3.R2.c The work-organization strategy**
        - An open Errand closes on unchanged-base proof, and a paused one resumes before it closes.

    - `[x]` **3.R2.d The root README and the configuration comment**
        - The README names work-unit records and the status view as core in every mode, and the `pm.mode` comment in
          both copies of `arc-config.yml` points at § Structural vs. runtime settings.

### `[x]` **3.R3 The shipped passages the second verification pass found — § 1, § 2, § 6**

- _Goal:_ Five shipped passages the second verification pass found false of the store read true (A5).

    - `[x]` **3.R3.a The work-planning strategy**
        - A layered spec keeps its PRD half in the work unit's `spec-{name}.md`, which spec finalization reads, and its
          RFC half in `spec-{name}-rfc.md`; a draft is named `draft-{name}.md`.
        - _Amended in:_ 3.R4 (A9)

    - `[x]` **3.R3.b The state-storage strategy**
        - The store holds Errands under full protection; under partial protection an Errand keeps a checkout marker.

    - `[x]` **3.R3.c The configuration comments**
        - In both copies of `arc-config.yml`, `branch.base` names adoption of an existing branch, and `team.mode`'s
          values make no sync claim.
        - _Amended in:_ 3.R4 (A9)

### `[x]` **3.R4 The shipped passages the first fix check found — § 1, § 2, § 6**

- _Goal:_ The work-planning strategy names the paired spec as the layout and the workflows do, the work-organization and
  planning-module strategies say when an item has an owner and what an Errand's start leaves, and the base-branch
  comment covers Errand promotion (A9).

    - `[x]` **3.R4.a The work-planning strategy**
        - The layered-spec bullet names `spec-{name}-prd.md` and `spec-{name}-rfc.md` again, in both copies, as at
          `f0391f7241`; spec finalization's missing paired-spec arm is captured as `29b60419`.

    - `[x]` **3.R4.b The work-organization and planning-module strategies**
        - The work-organization strategy gives an item an owner once assigned and keeps an entry edited during an
          Errand's start in its inbox, and the planning-module strategy says the same of the start, in both copies.
        - _Amended in:_ 3.R5 (A12)
        - _Amended in:_ 3.R7 (A18)

    - `[x]` **3.R4.c The base-branch comment**
        - Both copies of `arc-config.yml` say that promoting an Errand branches from the Errand's tip.

### `[x]` **3.R5 The shipped passages the second fix check found — § 1, § 2**

- _Goal:_ The work-organization and work-planning strategies describe spec finalization for a single spec, and the
  work-organization strategy says that a queue reference re-ranked during an Errand's start stays queued (A12).

    - `[x]` **3.R5.a Spec finalization**
        - In both copies, work-organization § `Design` field value semantics scopes finalization to a single spec and
          names a layered design's `spec-{name}-prd.md` and `spec-{name}-rfc.md` pair, and work-planning's two
          finalization sentences name a single spec.

    - `[x]` **3.R5.b The Errand queue**
        - In both copies, work-organization § Entry path says that, in either mode, a reference re-ranked while a start
          runs stays queued.
        - _Amended in:_ 3.R6 (A15)

### `[x]` **3.R6 The shipped passages the third fix check found — § 1, § 2**

- _Goal:_ The work-planning strategy scopes draft cleanup to a single spec, and the work-organization strategy says that
  a queue reference re-ranked after an Errand's start reads the queue stays queued (A15).

    - `[x]` **3.R6.a Draft cleanup**
        - In both copies, work-planning § Zombie drafts uses the design transition that removes the draft for a single
          spec only.

    - `[x]` **3.R6.b The Errand queue**
        - In both copies, work-organization § Entry path keeps a reference re-ranked after a start reads the queue.

### `[x]` **3.R7 The edited inbox entry in the shipped strategies — § 1, § 2**

- _Goal:_ The work-organization and planning-module strategies say that an inbox entry stays in its inbox only when
  edited after an Errand's start reads it (A18).

    - `[x]` **3.R7.a The edited entry**
        - In both copies, work-organization § Entry path and the planning-module strategy keep an entry edited after the
          start reads it.

- _Outcome:_ The Goal's "only" holds for the full-protection move: a partial start never moves the entry, which stays
  in its inbox until close (`prepareErrandAdoption`). Both passages state the exception inside their full-protection
  sentence or paragraph.

## **Phase 4:** The ADR records

_Purpose:_ Give every row of the specification's table, and every row the closing read added, its record, then accept
the Errand ADR the superseded clauses cite.

_Design decisions:_ Each record follows § 4's four rules, its words written from the landed code: a superseded clause
gets a Status line naming it and its superseding record, as ADR-012's does, and a dated amendment saying what to read
instead; a false mechanism under a standing decision gets a dated amendment; the original text stays as written. The
table settles which record replaces which clause; the notes' § Closing read adds rows to it.

### `[x]` **4.1 The session, user-state, configuration, and interlock records — § 4**

- _Goal:_ ADR-002, 003, 007, 008, 009, 012, 016, 017, and 018 each say which of their clauses the store replaced and
  what decides in their place.

    - `[x]` **4.1.a ADR-002 and ADR-003**
        - Rule 2 amendments: recovery reads projected and stored records; ADR-003's sample comments describe code, with
          planning detached and captures written to the store in either mode.

    - `[x]` **4.1.b ADR-007, ADR-008, and ADR-009**
        - Status lines name ADR-035 for the notes workflow, the standalone handoff commit, Part 2's spec branch scope,
          and `ROADMAP.md` as a file; ADR-009's amendment puts larger-team scale on the store's entry merge.

    - `[x]` **4.1.c ADR-012**
        - Status names ADR-035 for Parts 1, 2, and 4 and the later notes amendments, the worktree channel standing, and
          ADR-042 for Part 2's Errand completion record; the identity key, session context in the meta, and the tracked
          `.arc/user/.npmignore` are amended.

    - `[x]` **4.1.d ADR-016, ADR-017, and ADR-018**
        - ADR-016's Status names ADR-035 for the handoff commit, paired pushes, and the notes-push cascade; ADR-017 and
          ADR-018 are amended to the store's separate sync outcomes and lifecycle writes, the sync audit's defect left
          out.

### `[x]` **4.2 The work-unit, Errand, and lifecycle records — § 4**

- _Goal:_ ADR-019, 021, 022, 024, 026, and 027 each say which of their clauses the store or the Errand ADR replaced and
  what decides in their place.
    - _Amended in:_ 4.R (A3)

    - `[x]` **4.2.a ADR-019**
        - Status names ADR-035 for Surfaces 1–3, the definition's branch and pull request, capture tracking, and the
          ROADMAP file; the amendment adds the inbound list and Errand description to the capture surfaces, direct
          routing, and archive timing as it ships: before the merge under `with-integration`, after landing under
          `manual`.

    - `[x]` **4.2.b ADR-021**
        - Status names ADR-042 for Errand tracking and lifecycle and ADR-035 for the 1:1 branch requirement and the
          concurrency oracle; the lane half, session start, and launch and capture are amended. The recipe consequence
          is left for the recipe's removal, which has not landed.
        - _Amended in:_ 4.R2 (A6)

    - `[x]` **4.2.c ADR-022 and ADR-024**
        - ADR-022's § 1, § 3, and member list are amended, § 6 left undelivered; ADR-024's Status names ADR-035 for the
          leaf's branch and pull request, and its nesting is amended to the stored parent and membership checks.
        - _Amended in:_ 4.R2 (A6)

    - `[x]` **4.2.d ADR-026 and ADR-027**
        - ADR-026's Status names ADR-035 for items 2–4; ADR-027's names ADR-042 for Errand tracking, context, and
          lifecycle and ADR-035 for the same-slug rule, its repair by holder type recorded and the projection defect
          left out.

### `[x]` **4.3 The concurrency, review, locus, and storage records — § 4**

- _Goal:_ ADR-025, 029, 031, 033, and 035 say what the store and the history policy decide now, and ADR-035 carries its
  own amendments to items 7, 9, and 10.

    - `[x]` **4.3.a ADR-025, ADR-029, and ADR-031**
        - Append-only holds until `history.policy` can be configured; the grooming auto-merge path is retired, and
          ADR-031 keeps every lock-bearing pull request opening locked while an Errand's lane is reviewed.

    - `[x]` **4.3.b ADR-033**
        - Status names ADR-035 for role sources and ADR-042 for Errand identity and promotion; the identity ref's
          shared carriers and per-record version checks are amended, the containment defect left out.

    - `[x]` **4.3.c ADR-035 items 7 and 10**
        - One dated amendment covers items 2, 3, 4, 6, 7, 9, and 10, including the seven rows the closing read added.
          The fetch timing follows the Owner's decision, amended to where ARC fetches; the slug clash's projection path
          and base retention stay defects.
        - _Amended in:_ 4.R (A3)

### `[x]` **4.4 The closing read's other rows recorded and the Errand ADR accepted — § 3, § 4**

- _Goal:_ Every row of the closing read has its record, and the Errand ADR reads `Accepted`, every Status line that
  cites it naming its number.

    - `[x]` **4.4.a The rows outside the table**
        - ADR-001's P6 and ADR-005's Parts 1 and 2 are amended to the close verb's store write, the task list's
          write-time check, and the handoff verb; the rows on other ADRs went with tasks 4.1–4.3.

    - `[x]` **4.4.b Accept the Errand ADR**
        - ADR-042 reads `Accepted (2026-12-01)`. Its number is free on `main`, and no source it cites has changed since
          its statements were checked; ADR-012, 021, 027, and 033 name it in their Status lines.

### `[x]` **4.R The ADR records the verification review found — § 3, § 4**

- _Goal:_ ADR-035's fetch timing, ADR-042's close eligibility, and ADR-019's planning start and activation read true
  of the code (A3).

    - `[x]` **4.R.a ADR-035's fetch timing**
        - The 2026-12-01 amendment lists every point where ARC pulls state, and that a pull fetches every state family
          the clone may read.
        - _Amended in:_ 4.R2 (A6)

    - `[x]` **4.R.b ADR-042's close**
        - Unchanged-base proof applies to an open Errand, and a paused Errand resumes before it closes.

    - `[x]` **4.R.c ADR-019's planning start**
        - The 2026-12-01 amendment adds the in-place start on the checkout's current HEAD and activation's adoption of a
          branch other than base.

### `[x]` **4.R2 The ADR records the second verification pass found — § 3, § 4**

- _Goal:_ ADR-035's fetch points, ADR-042's and ADR-021's inbox start and assignment, and ADR-022's citation of a
  removed rule read true (A6).

    - `[x]` **4.R2.a ADR-035's fetch points**
        - The amendment names the history retry in the handoff probe and rename, the local resolution of an Errand's
          UID before its verb pulls, and the narrower fetches of a read-only remote and a remote's identity check.
        - _Amended in:_ 4.R3 (A10)

    - `[x]` **4.R2.b ADR-042 and ADR-021**
        - An inbox start's concurrently edited entry or re-ranked reference survives, with the repair ARC names, and an
          item has an owner once assigned.
        - _Amended in:_ 4.R3 (A10)

    - `[x]` **4.R2.c ADR-022**
        - Its 2026-12-01 amendment points Decision 8's storage-agnostic rule to the check-doc's Principle 1 as cited.
        - _Amended in:_ 4.R3 (A10)

### `[x]` **4.R3 The ADR records the first fix check found — § 3, § 4**

- _Goal:_ ADR-035's fetch paragraph claims only the pulls that hold, ADR-042 and ADR-021 tie the abandon collision to
  an edited entry, ADR-022 names the principles its decision drew on, and the notes' records agree (A10).

    - `[x]` **4.R3.a ADR-035's fetch points**
        - The amendment keeps the pull points that hold, the full-protection Errand runtime pulling before it reads its
          basis; the identity-check, read-only-remote, and Errand-handoff claims are gone, and the notes' entry follows.
        - _Amended in:_ 4.R4 (A13)
        - _Amended in:_ 4.R5 (A16)

    - `[x]` **4.R3.b ADR-042 and ADR-021**
        - Both tie the abandon collision to an entry edited during the start, with no re-ranked reference, and the
          notes' record of an inbox start names the surviving edit.
        - _Amended in:_ 4.R4 (A13)
        - _Amended in:_ 4.R5 (A16)
        - _Amended in:_ 4.R6 (A18)

    - `[x]` **4.R3.c ADR-022**
        - The amendment cites the file at `67904787ca`, whose Principle 1 kept Git-tracked assumptions out of workflow
          logic, and the later Principle 2 at `c2d3569eb3`, which states the rule for records.

### `[x]` **4.R4 The ADR records the second fix check found — § 3, § 4**

- _Goal:_ ADR-021 and the notes' record of an inbox start say that a re-ranked queue reference stays queued, and the
  notes' fetch entry names the pull on Errand open and promotion (A13).

    - `[x]` **4.R4.a The queue reference**
        - ADR-021's amendment says that, in either mode, a reference re-ranked while a start runs stays queued, and the
          notes' record of an inbox start says the same, citing the entry merge.
        - _Amended in:_ 4.R5 (A16)

    - `[x]` **4.R4.b The notes' fetch entry**
        - The entry names opening an Errand from an inbox entry and promoting one among the pull points.
        - _Amended in:_ 4.R5 (A16)

### `[x]` **4.R5 The ADR records the third fix check found — § 3, § 4**

- _Goal:_ ADR-021, ADR-042 and the notes' record of an inbox start say that, in either mode, a queue reference
  re-ranked after the start reads the queue stays queued, and ADR-035 and the notes' fetch entry name the pull on every
  Errand open and link (A16).

    - `[x]` **4.R5.a The queue reference**
        - ADR-021's amendment, ADR-042 § Operational behavior, and the notes' record of an inbox start keep a reference
          re-ranked after the start reads the queue, in either mode, citing the entry merge.

    - `[x]` **4.R5.b The pull on Errand open and link**
        - ADR-035's amendment and the notes' fetch entry say that opening or linking an Errand pulls, citing
          `prepareHandlerErrandAdoption`.

### `[x]` **4.R6 The edited inbox entry in the ADR records — § 3, § 4**

- _Goal:_ ADR-021, ADR-042 and the notes' record of an inbox start say that an inbox entry stays in its inbox only when
  edited after the start reads it (A18).

    - `[x]` **4.R6.a The edited entry**
        - ADR-021's amendment, ADR-042's third decision, and the notes' record of an inbox start keep an entry edited
          after the start reads it.

- _Outcome:_ The Goal's "only" holds for the full-protection move: a partial start never moves the entry, which stays
  in its inbox until close (`prepareErrandAdoption`). Each record states the exception inside its full-protection
  passage.

## **Phase 5:** The project's own strategies, the citations, and the saves at landing

_Purpose:_ Cut the storage check-doc to what still points forward, re-point what cited the rest, prepare the saves the
store takes at landing, and prove that nothing in scope is left.

_Exit criterion:_ At the final head, both parts of the inventory leave no unexplained hit, every row of the closing read
has its record or its reason, no tracked citation names check-doc text that was removed or moved, every heading shipped
text points at exists, and both totals match the recipe.

### `[x]` **5.1 The storage check-doc cut and Principle 4 moved — § 7**

- _Goal:_ `strategy-storage-evolution.md` keeps only what still points forward, the Self-Check and Principles 5–14
  reworded to what the store is, under their numbers, and Principle 4 holds in `strategy-pm-composition-evolution.md`
  § Interim Boundaries.

    - `[x]` **5.1.a Cut and reword the check-doc**
        - The Self-Check and Principles 5–14 keep their headings and numbers and say what the store holds now and what
          each still guards; the rest, the rename notice, and the old Relationship entries are gone. The header, scope,
          and `STRATEGY-INDEX.md` row name the three pieces of open work it retires on.

    - `[x]` **5.1.b Move Principle 4**
        - One bullet in § Interim Boundaries keeps integration read-side or in the PM pipeline and the store's authority
          over every work-unit artifact, and takes in the bullet on provider data it covered.

### `[x]` **5.2 The tracked citations of removed and moved text re-pointed — § 7**

- _Goal:_ No tracked document cites check-doc text that task 5.1 removed or moved.
    - _Amended in:_ 5.R (A4)
    - _Amended in:_ 5.R3 (A8)

- _Outcome:_ The other check-docs and `PROJECT-PRD.md` cite `strategy-state-storage.md` for the storage model and the
  check-doc for what it keeps; the PM-composition check-doc's citations went with task 5.1.b's commit. ADR-020, ADR-025,
  ADR-035, two analyses, two research documents, and the coupling-audit manifest name the file at `c2d3569eb3`, their
  words unchanged. Citations of § Holistic Design predate that version and stand; stored records' citations go to 5.4.

### `[x]` **5.3 The notes strategy's head note and the other project strategies — § 1, § 5**

- _Goal:_ While notes sync still ships, the notes-concurrency strategy opens by saying what refuses once the store is
  imported and that the lock's disciplines still hold, and every other project strategy the inventory lists reads true.

    - `[x]` **5.3.a The head note**
        - The notes removal is in planning, so `strategy-user-notes-concurrency.md` opens with the note: notes writes,
          loads, and publication, a forced push among them, refuse once the store is imported, and the lock's disciplines
          still hold.

    - `[x]` **5.3.b The other project strategies**
        - `strategy-review-projection.md` keeps the chunk file in the work unit's scratch folder and says in-flight
          discovery reads work units from the store; its index row and the other project strategies read true.

### `[x]` **5.4 The saves at landing prepared — § 5, § 6, § 7, § 8**

- _Goal:_ Every store save this change makes after it merges is written out in the notes with its record, its passage,
  its replacement text, how the record is opened, and the condition it waits on, so the saves after the merge need no
  judgment.
    - _Amended in:_ 5.R (A4)
    - _Amended in:_ 5.R2 (A7)

- **Additional Context:** `notes-cutover-documentation.md` § At landing.

- _Note:_ Every save waits for this change's merge: a register row closes only on the merge it attests.

    - `[x]` **5.4.a The cohort records**
        - Two saves, one per cohort record, each row padded to its table. ADR-021's recipe consequence is taken by the
          tracked-state removal's plan; the notes strategy's cut is not yet taken by the notes removal's, whose spec
          leaves it here; `history-policy`'s draft still assigns the change in four passages. Each is a stated condition.
        - _Amended in:_ 5.R2 (A7)

    - `[x]` **5.4.b The stored records' citations**
        - Nineteen live drafts and inbound records re-point to the text's home, the rename direction leaving
          `inbound-knowledge-architecture.md` with its family question; 32 archived records pin their citations to
          `c2d3569eb3`. References naming only the file take no save.
        - _Amended in:_ 5.R3 (A8)

    - `[x]` **5.4.c How each record is opened**
        - Each entry gives the checkout-relative path, the same in both checkouts, and `arc edit` for archived records;
          every record is projected and editable by this identity.

    - `[x]` **5.4.d The held captures**
        - All five stand: three in `USER-INBOX`, and the recipe and notes-strategy captures routed to their removal units.

### `[x]` **5.R The citations and the landing saves the verification review found — § 7, § 8**

- _Goal:_ Each historical citation of the check-doc's removed or moved text links to a revision that holds the cited
  text, and the landing saves check their records after publication, reach running sessions, name the footer share,
  and witness each closure (A4).

    - `[x]` **5.R.a The tracked historical citations**
        - The ADR, research, and analysis citations and the coupling manifest's evidence labels link the revision that
          holds the cited text, their citing words unchanged, and the analysis's unlinked Principle 4 citation gains
          that link.
        - _Amended in:_ 5.R3 (A8)

    - `[x]` **5.R.b The archived records' citations at landing**
        - Each entry in the notes' § The archived records' citations links the revision that holds its cited text.
        - _Amended in:_ 5.R2 (A7)
        - _Amended in:_ 5.R3 (A8)

    - `[x]` **5.R.c The landing procedure and the cohort records**
        - After publication, each saved record is read back again and checked for conflicts; the cohort line is
          published and the PM told; the doctrine row names footer vocabulary outstanding with `ghost-mode`; and the
          errata closure names the merge commit.
        - _Amended in:_ 5.R2 (A7)

- _Outcome:_ Each pin is the check-doc as it stood at the citing passage's own commit, and every pinned anchor resolves
  there; 27 of the 59 citations moved off `c2d3569eb3`, and entry 22's second link takes the version its author read
  (the notes' § The archived records' citations).

### `[x]` **5.R2 The landing saves the second verification pass found — § 7, § 8**

- _Goal:_ The landing saves find every stored citation, prove each save and the publication, stop on a terminal push
  refusal, and record the notes cut's owner and save 22's pin consistently (A7).

    - `[x]` **5.R2.a The landing procedure**
        - Before the cohort line is removed, the synced store's live records are searched for the check-doc's removed
          and moved names; each save is confirmed stored and each published record free of listed conflicts; a
          terminal push refusal stops for the Owner.
        - _Amended in:_ 5.R4 (A11)

    - `[x]` **5.R2.b The landing records**
        - The held capture `790237ed` records the notes cut's owner; save 22's re-pin is moot, since A8 drops the
          archived records' saves.

### `[x]` **5.R3 Historical citations as plain commit references, archived records as written — § 7, § 8**

- _Goal:_ Each tracked historical citation of the check-doc's removed or moved text names, in plain text, the file at a
  commit that holds the cited version; archived records keep their citations as written; and the check-doc names the
  commit that holds what it cut (A8).

    - `[x]` **5.R3.a The tracked historical citations**
        - The ADR, analysis, and research citations and the coupling manifest name the file at its commit in text, with
          no hosted link; an Accepted ADR's words stay, and its dated amendment names the commit.

    - `[x]` **5.R3.b The check-doc's pointer**
        - `strategy-storage-evolution.md` says which commit holds the sections and principles it cut.

    - `[x]` **5.R3.c The archived records' saves**
        - The notes' § At landing no longer saves archived records' citations, and its procedure and conditions agree.

### `[x]` **5.R4 The landing procedure the first fix check found — § 7, § 8**

- _Goal:_ The landing search covers every live record, and each conflict check requires a complete listing (A11).

    - `[x]` **5.R4.a The landing procedure**
        - Before the search, `arc status --project --json` shows no active unit outside this identity, or the search runs
          under the `all` view; each conflict check also requires an empty `warnings` list. A citation saved after the
          search can still merge with the final sync, a residual accepted with the dispositions.
        - _Amended in:_ 5.R5 (A14)

### `[x]` **5.R5 The landing search the second fix check found — § 7, § 8**

- _Goal:_ The landing search follows a re-projection under a view that shows every live work unit, and stops for the
  Owner when the view or the status listing cannot show that (A14).

    - `[x]` **5.R5.a The landing search**
        - The search runs after the ARC commands that re-project the checkout, with no view switch; it requires an
          effective view of unset, `mine`, or `all`, and a project status with no `warnings` and only this identity's
          units, and another identity's Errands stay an accepted residual.
        - _Amended in:_ 5.R6 (A17)

### `[x]` **5.R6 The landing search the third fix check found — § 7, § 8**

- _Goal:_ The landing search requires that the status run before it reports no skipped projection (A17).

    - `[x]` **5.R6.a The landing search**
        - A third condition requires that the error output of the status run names no projection skipped or refused for
          this checkout; a skip is retried once its lock's holder has ended, and a second skip stops for the Owner.
        - _Amended in:_ 5.R7 (A19)

### `[x]` **5.R7 The landing search the fourth fix check found — § 7, § 8**

- _Goal:_ The landing search requires that the status run before it carries no projection diagnostic for this
  checkout or a path in it (A19).

    - `[x]` **5.R7.a The landing search**
        - The third condition requires that the status run's error output carry no projection diagnostic for this
          checkout or a path in it; a run skipped for a held lock is retried once its holder has ended, and a second
          skip or any other diagnostic stops for the Owner.
        - _Amended in:_ 5.R8 (A20)

### `[x]` **5.R8 The landing search the fifth fix check found — § 7, § 8**

- _Goal:_ The landing search requires of the last `arc sync` before it what A19 requires of the status run (A20).

    - `[x]` **5.R8.a The landing search**
        - The third condition covers the last `arc sync` run's error output as well as the status run's, since that
          sync's restoration, not the re-projection each command ends with, lays again a record file missing from the
          checkout; a sync skipped for a held lock is repeated with its checks, then the status run, once the holder has
          ended.

### `[x]` **5.5 The inventory, the rows, and the citations exhausted** — validate exit criterion at segment scope

- _Goal:_ At the final head, both parts of the inventory, every closing-read row, every check-doc citation, the headings
  shipped text points at, and both totals hold, against the head verification attests.
    - _Amended in:_ 3.R2 (A2)
    - _Amended in:_ 4.R (A3)
    - _Amended in:_ 5.R (A4)
    - _Amended in:_ 3.R3 (A5)
    - _Amended in:_ 4.R2 (A6)
    - _Amended in:_ 5.R2 (A7)
    - _Amended in:_ 5.R3 (A8)
    - _Amended in:_ 3.R4 (A9)
    - _Amended in:_ 4.R3 (A10)
    - _Amended in:_ 5.R4 (A11)
    - _Amended in:_ 3.R5 (A12)
    - _Amended in:_ 4.R4 (A13)
    - _Amended in:_ 5.R5 (A14)
    - _Amended in:_ 3.R6 (A15)
    - _Amended in:_ 4.R5 (A16)
    - _Amended in:_ 5.R6 (A17)
    - _Amended in:_ 3.R7 (A18)
    - _Amended in:_ 4.R6 (A18)
    - _Amended in:_ 5.R7 (A19)
    - _Amended in:_ 5.R8 (A20)

- _Outcome:_ Both parts of the inventory, run by three readers at `7bbf48f627`, left nine findings that held, corrected
  in task 3.R (A1) and re-checked at `8ad206cecf`, and eleven explained by the recorded reasons. All 56 ADR rows hold
  their records, every `§` reference and anchor into the in-scope documents resolves, and the recipe gives 104
  Framework files and 149 installed. The landing re-run starts from `8ad206cecf` (the notes' § At the final head).

## **Phase 6:** Verification

### `[x]` **6.1 Complete verification** — load and follow `verify-work-unit.md`

- _Quality gates:_ the forced merge gate passed at `c94f52cf1d`, 21 checks with the five CI-only checks not selected.
  CI run `46948732051`, dispatched at that head with the Windows and macOS pair and no diagnostic input, passed on its
  second attempt; the first failed only two `candidate-lineage-settlement.e2e.test.ts` cases at their 30 s limit, rerun
  once under the Owner's time-limit rule (captures `89628c1a` and `6bd28353`). Every Windows and macOS shard passed.
- _Success criteria:_ 13 criteria: 11 met, one with a Deviation note, and 2 superseded, the first landing criterion by
  A8 and the live one deferred to the saves at landing. The walk, the A21 and A22 deltas, and the independent review's
  record are in `notes-cutover-documentation.md` § Verification at the final head.
- _Independent review:_ two passes, the cap, then six fix-check rounds after pass 2, which the Owner stopped after round
  6 with its major accepted as a residual (A22); amendments A2–A22 are revalidated here.

---

## Success Criteria

_Note:_ The last criterion before the quality gates can be seen only once the saves at landing run, after this change
merges. Verification marks it `[~]`, deferred by this recorded decision to the saves `notes-cutover-documentation.md`
§ At landing lists, and leaves the inbox capture and the cohort line that section names. Integration follows that
section from its start. The criterion stays `[~]` in the archived list; the saved records, each closure naming the
merge commit, and their publication are its evidence.

- `[x]` Neither part of the inventory, the term search or the concept read, leaves an unexplained hit at the final head.

- `[x]` No shipped strategy tells a reader to commit state, read it through Git, push notes, or hand-render a status
  file.

- `[x]` `strategy-work-organization.md`, `strategy-concurrent-work.md`, `strategy-session-operations.md`,
  `strategy-planning-module.md`, and `strategy-team-coordination.md` each point to `strategy-state-storage.md`, and a
  project installed from the recipe receives it.

- `[x]` The Errand ADR reads `Accepted` with its six statements and four behaviors, each checked at the landed head.

  **Deviation (spec § 3's departures):** ADR-042 records three departures from spec § 3, each true of the code: an
  Errand has an owner once one is assigned; under full protection an entry edited after the start reads it keeps its
  edited version in its inbox, and a partial start never moves the entry (A18, A21); and a queue reference re-ranked
  after the start reads the queue stays queued (A15, A16).

- `[x]` Every sentence the closing read marks has a row or a stated reason in the notes, and every row carries its
  record in its ADR.

- `[x]` No heading the shipped text points at is missing, no in-scope text links to § Auto-Merge Lane, no workflow
  phrase § 6 names still names the lane, the lock's links resolve, and the notes-concurrency strategy opens with § 5's
  note while notes sync still ships.

- `[x]` `arc join`'s message and both configuration comments read as § 1 says, and the tests that pin the rewritten
  text pass on it.

- `[x]` `strategy-storage-evolution.md` holds the Self-Check and Principles 5–14 under their numbers, Principle 4 holds
  in `strategy-pm-composition-evolution.md`, and no tracked citation names text that was removed or moved.

- `[x]` The Framework total and the installed-files total match the recipe at the final head.

- `[~]` At landing, the isolation row and the append-only row of the storage-coupling register are closed, the second
  by its transfer to `history-policy`, the doctrine and ADR rows name only what is outstanding, every stored record's
  citation of removed or moved check-doc text is re-pointed, and the saves are published to the state remote.

  **Superseded (A8):** The next criterion replaces this one. Archived records keep their citations as written, so only
  live stored records' citations are re-pointed.

- `[~]` At landing, the isolation row and the append-only row of the storage-coupling register are closed, the second
  by its transfer to `history-policy`, the doctrine and ADR rows name only what is outstanding, every live stored
  record's citation of removed or moved check-doc text is re-pointed, and the saves are published to the state remote.

  **Superseded (deferred to landing):** Deferred by the note above to the saves `notes-cutover-documentation.md`
  § At landing lists, which run after this change merges; this criterion stays `[~]` in the archived list.

- `[x]` All quality gates pass (tests, linting, type checking)

- `[x]` Ready for integration
