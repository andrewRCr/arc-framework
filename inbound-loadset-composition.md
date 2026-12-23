# Inbound

## Inbound

### `[x]` **Document-tier placement thresholds for always-loaded surfaces**
- _Created:_ `2026-06-06`
- _Id:_ `0607e3ba`

- _Disposition (2026-07-02):_ Integrated into Layer 1 — the placement thresholds land in
  `strategy-session-operations.md` together with the demotion rule **and** instruction-optimization's
  tier-aware dedup principle as one coherent section (the three are the same principle family; the
  cross-surface-matrix contingency still routes to `documentation-surface-routing` if it outgrows
  load-set membership).

- _Routed from:_ `USER-INBOX § Backlog`, housekeep drain (2026-06-06); captured during
  `class-model-foundation` task generation.
- _Concern:_ codify the placement thresholds that keep always-loaded surfaces tight: `DEV-RULES` carries only
  minimum viable operational non-negotiables, on-demand strategies carry the what/how deep dive, and the docs site
  carries deep why/rationale. The rule should also name the heuristic that an operation may need to be performed
  correctly without always loading every explanation of what the thing is or why it exists.
- _Coordination:_ if this becomes a cross-surface routing matrix rather than a load-set membership rule, coordinate
  with `documentation-surface-routing`; the immediate drift surfaced in always-loaded `DEV-RULES` content.

### `[x]` **Cohort coordination doc: does it earn always-loaded (full) status at session-init?**
- _Created:_ `2026-06-28`
- _Id:_ `1846a79d`

- _Disposition (2026-07-02):_ Integrated into the Layer 2 audit scope. With the `loadSet` manifest
  shipped, the re-tier is a one-policy-point edit (projection + `session-init.md` item 11 together, per
  the parity coordination below) — decide it by the recognition-reliability rule during the audit, not
  as a standalone question.

- _Routed from:_ `compaction-recovery` generate-tasks grounding audit (2026-06-28); surfaced while building the
  load-set projection.
- _Concern:_ `session-init.md` Step 3 item 11 reads the active WU's `cohort-*.md` **in full** every init when a
  backing doc exists (gated on `cohortDocPath`) — heavier than the on-demand treatment every other sometimes-relevant
  coordination surface gets (strategies, domain rules, methods). The probe already emits `cohortDocPath` as
  awareness, so the full read is the demotable part. Apply the recognition-reliability rule: is the cross-member
  sequencing the doc carries a **constraint the agent can't afford to miss** (→ earns T1/full), or
  explicit-trigger / awareness-demotable? Genuinely open — a sufficiently **operationally lean** coordination doc may
  _earn_ the full load; the point is to decide it by the rule, not by accretion.
- _Coordination:_ `compaction-recovery`'s load-set projection faithfully mirrors current item-11 policy (cohort doc
  as a `full` member when present), so recovery and init stay parity-identical; when this WU re-tiers the cohort
  doc it updates `session-init.md` item 11 **and** the projection entry together (one policy, two consumers). Same
  `session-init.md` Step 3 + `strategy-session-operations.md` § Context Loading Model surface as the entries above.

### `[ ]` **Process-task-loop's four config-coupled seams (input to the loop-canon content split)**
- _Created:_ `2026-07-03`
- _Id:_ `3034f8ef`

- _Routed from:_ `local-mode` re-scope groom (2026-07-03); source analysis in `draft-arc-modes.md` prior to that
  re-scope (git history) § Lite Process-Task-Loop.
- _Concern:_ the dissolved Lite analysis validated exactly four places where the task loop couples to the
  WU-lifecycle / Planning-Module surface: (1) branch ↔ task-list coupling at loop entry, (2) the verification
  pointer, (3) the `## Next Step` → integrate-work-unit handoff, and (4) Incidental Work Management — whose
  "for later" capture arm still lacks a module-off specification (scalable-core owns the _drain_ conditional,
  not this in-loop capture arm). These are **config-static** seams, a different cut from the state-dependent
  sub-protocols the Loop Canon already lists (crash recovery, deferred review, gate failure, completion notes) —
  useful when deciding core-vs-fragment-vs-install-render per `composable-workflows`' binding-time rule. The
  line-number anchors in the source are stale; the seam identities are the payload.

### `[ ]` **A demotion trigger must name the residual question, not the domain**
- _Created:_ `2026-07-26`
- _Id:_ `f3a77122`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-26).

- _Observation:_ where a lean operational surface already covers the common case, pointing at the deeper surface
  with a domain-scoped trigger fires on the 95% the method already served. Measured instance (2026-07-24):
  execution sessions load `strategy-quality-gates` (966 words) and `strategy-testing-methodology` (1,230) on top
  of the `quality-gate-commands` / `testing-standards` / `test-first` methods that answer the operational
  question — **~2,200 words (~3k tokens) per task loop, recurring every session**. Comparable to the entire yield
  of `recovery-load-scoping`'s disposition axis, and it fires more often. It is instructed behavior, not agent
  drift: `process-task-loop` fired a `Tier boundaries` pointer inside the per-task completion step, and
  `STRATEGY-INDEX` triggered on "writing tests, choosing test tier" — the methods' own territory.

- _Approach:_ the two named instances are corrected by the `strategy-trigger-overfire` errand (PR #342), which
  rescopes each trigger to the residual question. The **general rule** is this WU's: it owns the demotion rule
  ("demote only to an explicit trigger, never implicit awareness") and the adherence bands the diagnosis rests
  on, so the trigger-scoping requirement belongs alongside them rather than as errand-local prose.

- _Why it constrains the sibling:_ this is a counterexample bounding `recovery-load-scoping`'s `aware`-demotion
  precondition. `STRATEGY-INDEX` would **pass** a trigger-existence check — `DEV-RULES.ARC` § Consult strategy
  guidance is always loaded and imperatively says to check it — yet demoting it converts a load into a _search_
  (20–40% band) while leaving the over-firing intact. So existence is CLI-checkable; correct scoping is an
  authoring judgment no check can make. That WU records the partial precondition and defers the rule here.

- _Captured during:_ `recovery-load-scoping` grooming (2026-07-24), from a field observation during the
  procedural-substrate forward-compat read.

### `[ ]` **Read `analysis-load-set-scoping` before deciding demotions — one is mutually exclusive with yours**
- _Created:_ `2026-07-26`
- _Id:_ `180e4753`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-26).

- _Observation:_ A retired planning investigation (`recovery-load-scoping`, 2026-07-24) audited every universal
  load-set entry for position-conditional demotability and left the evidence in
  `.arc/reference/supplemental/analysis/analysis-load-set-scoping.md`. Four items bear on LC, the first two
  materially:

    1. **A hard mutual exclusion.** LC proposes demoting `QUICK-REFERENCE`'s environment residual on redundancy
       with `AGENT-BRIEF.PROJECT`. The reverse demotion rests on the same redundancy in the other direction, and
       `DEV-RULES.PROJECT` § Quality Gates carries the gate commands but **not** the repo-root rule or the
       hybrid-layout note. Both must not land. Whichever is second re-derives its basis against what actually
       remains loaded, or drops the demotion. Separately: `AGENT-BRIEF.PROJECT`'s "Development Environment:
       Cross-platform (Windows/WSL/Linux/Mac)" line appears **nowhere else** in the loaded set, and is
       operational at execution in a CLI that branches on `posix`/`win32`.
    2. **A coordination note in `draft-loadset-composition.md` is factually wrong** — the claim that
       "`compaction-recovery`'s load-set projection faithfully mirrors current item-11 policy … so recovery and
       init stay parity-identical … one policy, two consumers." Three verified differences: init does not consume
       the manifest programmatically (Step 3 is a hand-written enumeration; `session-recover` loops
       `loadSet.value.entries`); init already carries its own read policy in prose (its errand-resume arm loads
       universal context only); and a transient position is CLI-representable in the recover envelope but not
       the init one. A demotion decided once does **not** apply identically to both.
    3. **The measured audit result:** four of the five universal entries do not vary by lifecycle position —
       `AGENT-BRIEF.ARC` (no trigger, 52% constraint), `QUICK-REFERENCE` § Env, the cohort doc (constraint), and
       `AGENT-BRIEF.PROJECT` (contested per item 1). The fifth, `STRATEGY-INDEX`, is safely demotable but of
       **unmeasured** value: its trigger reads "Before _implementing_ work in codified domains," and execution is
       exactly that condition, so the read may relocate rather than disappear. Measuring it needs the
       judgment-layer adherence instrument `workflow-eval-harness` owns.
    4. **A two-clause demotion precondition, with a defect stated and unresolved.** Reachability **or**
       never-needed (redundancy, strong / irrelevance, weak). Irrelevance was drafted as requiring two
       independent signals, the second being "the entry's trigger condition excludes the position" — which is
       unproducible for a trigger-less entry, i.e. exactly the orientation content clause (b) exists to serve.
       Adopting the precondition means settling whether absence-of-trigger satisfies that signal vacuously.

    Also relevant: the unsafe-vs-pointless distinction (a demotion can be safe yet worthless when the trigger
    over-fires), with commit `63d31c796` as the worked fix — scope the trigger to the **residual** question, not
    the domain.

- _Captured during:_ `recovery-load-scoping` retirement (2026-07-24). The analysis doc is the record-of-record;
  this capture is the pointer.

- _Additional evidence:_ the always-loaded audit, a `reviewer` pass for `project-manager.ARC` (2026-11-12,
  Owner-approved; routed from `USER-INBOX § Work Unit`, housekeep drain, 2026-11-16), measured item 1's shared lines at
  about 55 words (the hybrid layout, commands from the repository root, the quality tools), and found fresh reviewers
  read the brief but not `QUICK-REFERENCE`, so the brief is the side with a second readership.

### `[ ]` **Retire the vestigial `session-state` method**
- _Created:_ `2026-07-30`
- _Id:_ `84d66bba`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: loadset-composition`), housekeep drain
  (2026-07-30); captured during `judgment-authority-model` Phase 2.
- _Concern:_ the method's three bullets duplicate always-loaded session-state rules, while its apparent override
  seam is nonfunctional: session-init hard-codes its load set and the method default contains no document set.
  Core session state is no longer a swappable mechanism; only specific elements are configurable.
- _Fold-in:_ decide whether any genuine configurable residue survives and what it configures, then remove the
  method from both copies, the install recipe and manifest, classification configuration, both lifecycle
  workflows, and the session-init template. Keep this with the load-set owner rather than treating deletion as
  a standalone cleanup.

### `[ ]` **Record in `loadset-composition`'s draft that its always-loaded trims for session-init moved to `session-init-agenda`**

- _Shapes:_ `` § Working Framing's decision rule, and the layers its meta records as independent of `composable-workflows` (the decision rule and the manifest audit). ``
- _Created:_ `2026-10-31`
- _Id:_ `d824916a`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-31).

- _Observation:_ the Owner carved the session-init overhaul as `session-init-agenda` (2026-10-31, in draft-design):
  `composable-workflows`' D3 applied to session-init, with this draft's always-loaded trims (Gate B,
  `RELEASE-GATES.md`, 2026-10-30). This draft still owns those trims, so two drafts claim the same decisions.

- _Approach:_ record which trims and layers `session-init-agenda` takes, likely the always-loaded set's reductions and
  whatever of the decision rule and manifest audit its design applies; keep the loop canon and the rest here, after the
  deadline. Read `session-init-agenda`'s specification for what it took.

- _Captured during:_ PM sequencing of the session-init start, 2026-10-31.

### `[ ]` **Cut the always-loaded set by what loads again at the point of use (guidance audit)**
- _Created:_ `2026-12-08`
- _Id:_ `977bccc5`

- _Observation:_ The six files a session reads at start total 97,098 bytes at `3803f2b580`, and they load again after
  every compaction: 2,554 reads and 43.3 MB across 56 sessions with 542 compactions, so a byte cut saves about six in
  the median session. Classed line by line, 48% of the set is judgment, 19% is procedure a command could own, 12%
  restates what a check or command already does, 7% is approval rules, 5% a check could enforce, 5% duplicates text
  that loads at use.
  - **Duplicates of text loaded at use, 4.4 KB:** `DEV-RULES.ARC`'s routing table and "Holding ≠ execution" (2.3 KB)
    repeat `route-discovered-work`, opened in 27 sessions, and the `arc-inbox` skill, run in 38; § Commit and PR
    surface language (0.9 KB) repeats `pull-request-format`; `AGENT-BRIEF.ARC`'s Default, Invariant and Dischargeable
    entries (1.2 KB) repeat § Rule Authority.
  - **Situational text, 3.4 KB:** `DEV-RULES.PROJECT` § Audience Boundaries applies only when a shipped document is
    edited and was named in 2 of 56 sessions.
  - **Working memory, 10.6 of 15.6 KB:** ten entries are hand procedures standing in for a command or method that does
    not exist yet, eight of them for review. Each names the unit that retires it; until then it loads at every start
    and compaction.
  - **Skills injected again after compaction:** 519 injections, 12.5 KB on average, 6.5 MB in all, mostly ARC's own
    skill bodies (`arc-inbox` 6.2 KB).

- _Approach:_ keep the trigger in the always-loaded file and the detail in the method; load § Audience Boundaries when
  a shipped file is edited; shorten skill bodies, since the harness brings them back whole. § Platform feedback at
  phase close (4.1 KB) is already covered by the capture `7a8c7956`. Rules never named in assistant text in 56
  sessions (design before implementation, anti-rider, verify before assuming, write for the reader, collaborative
  voice, friction capture; 4.3 KB) are candidates to test, not cuts: a rule can shape work without being named.

- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), an investigation that changes no file.

### `[ ]` **Consider carrying the constraints in the harness's instruction file (guidance audit)**
- _Created:_ `2026-12-08`
- _Id:_ `c5161800`

- _Observation:_ A harness re-injects its instruction file after every compaction without a read or a recovery step.
  In 56 Claude Code transcripts the instruction files arrived 619 times with no tool call, while the six
  start-of-session files took 2,554 `Read` calls (43.3 MB) and `session-recover.md` was read 508 times to direct
  them. `judgment-authority-model` already set the target that the always-loaded set shrinks to constraints only,
  because constraints cannot go on demand.
- _Approach:_ a design option, not a measured result: once the always-loaded rules are constraints only, deliver them
  through the instruction file the harness already loads (`CLAUDE.md` imports another file with `@path`; this
  repository's is one such import), so recovery restores them for free and reads only state. Open points to settle
  first:
  - size: `DEV-RULES.ARC` is 36 KB today, and Codex is believed to cap its project instruction file near 32 KB
    (not checked for this audit);
  - Codex reads `AGENTS.md` files and has no import, so the installer or a generated file would have to carry the
    text;
  - whether text in the instruction block costs less per turn than the same text read into the conversation was
    not measured.
- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), at the Owner's direction. Entry `977bccc5` in
  this list carries the load measurements.

### `[ ]` **Take the always-loaded cuts as a first slice before the public beta, decided by eval results**

- _Shapes:_ `§ Proposed Shape (three layers)`
- _Created:_ `2026-12-22`
- _Id:_ `fa5e7f8a`

- _Observation:_ this unit was placed after the public beta, paired with `composable-workflows`. `workflow-eval-harness`
  will be able to compare full and trimmed versions of the shipped text, so the cuts no longer rest on judgment alone.
  An early measurement, one or two trials, put session start in a fresh project at about 45,000 tokens: about 33,000 in
  every session, and about 12,000 for the task workflow when a task is next.

- _Approach:_ a first slice, directly after `workflow-eval-harness`'s first slice, cuts the shipped always-loaded text
  or moves it to load on demand where the evals show no loss.
    - **Evidence:** a passage no scenario covers counts as untested and stays. A comparison that finds no difference
      supports a cut only for what its scenarios exercise.
    - **The load-on-demand version is this unit's to write and test,** since choosing each trigger is this draft's
      decision rule. `workflow-eval-harness` tests full against trimmed text and supplies the way to run any version.
    - **Stays for later, with `composable-workflows`:** splitting the task workflow into a core and triggered parts
      (§ The Loop Canon).
    - **Order:** design can start once the first trimmed-text results are in. It lands after
      `review-orchestration-right-sizing`, whose Task 7.4 edits `DEV-RULES.ARC`. `autonomy-levels` changes the same
      file's stop rules, so settle which goes first at its draft.
    - **Re-read first:** `session-init-agenda` shipped after most of this draft was written and took some of its trims
      (`d824916a`).

- _Correction to `977bccc5`:_ a later check of the same audit put the duplicates that can be cut from the always-loaded
  set at about 1.3 KB, not 4.4 KB.

- _Captured during:_ planning the evals' follow-on work.

### `[ ]` **Decide where a rule loads by who can detect its situation, and check each move by a removal comparison**

- _Shapes:_ `` `§ Working Framing`, the demotion decision rule ``
- _Created:_ `2026-12-23`
- _Id:_ `99b485b7`

- _Observation:_ the decision rule keeps every constraint always loaded because a trigger the agent must recognize is
  not reliable enough. A rule's situation can also be detected by the CLI, which needs no recognition.
  `workflow-eval-harness` measured one planted situation (a handoff naming a commit the branch lacks) in fresh
  sessions. With the full text, 0 of 10 opening reports left the disagreement out. With `session-init`'s § State
  authority and mismatches and `process-task-loop`'s § Crash Recovery removed, 9 of 10 did. With them removed and a
  one-line CLI note added, 2 of 10 did. With the text moved behind a pointer line into a workflow file, 0 of 8 did,
  and all eight opened the moved file. On cost: across six long stretches of real work, reading ARC's text and the
  unit's records is 4.0% of list-price cost, and in short two-task trials the session start and the context it leaves
  are about half of ARC's extra cost over a plain agent.
- _Approach:_ sort each always-loaded section by who detects its situation.
    - **The CLI can detect it:** the CLI states the rule at that moment, and the always-loaded text shrinks to a line.
      The one-line note recovered most of the loss, not all of it, so the note has to say what to do.
    - **The workflow determines it:** the workflow declares the rules it needs, as it declares its methods, and the
      CLI adds them to the read list. `arc recover audit` already prints a read list that depends on the stage.
    - **Neither, because it can arise anywhere:** it stays always loaded.
    - **Check each move** by a removal comparison on a planted situation. A failure without the text is decisive. A
      clean result is not: no failures in ten sessions still allows a true rate near one in four, so a cut keeps a
      named tripwire and is restored on the first recurrence.
- _Captured during:_ `workflow-eval-harness` draft-design, on how to audit the always-loaded rules
