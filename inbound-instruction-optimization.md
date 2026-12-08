# Inbound

## Inbound

### `[ ]` **Guard the universal loadset as non-negotiable across all `arc-session` invocation framings**
- _Created:_ `2026-07-07`
- _Id:_ `010d8969`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: TBD` — homed here at drain over `composable-workflows`; it is
  session-init instruction hardening, an instruction bar-raise), housekeep drain (2026-07-07); captured during a
  Codex compaction-recovery investigation session, 2026-07-04.
- _Concern:_ session-init already mandates the universal loadset on every arm, yet an ad-hoc free-text problem
  description passed to `/arc-session` — not a canonical `--signal`, not a backlog-WU seed — led the agent to run the
  Step 1 probe and then skip Step 3's universal context-load entirely (AGENT-BRIEFs, DEV-RULES.ARC/PROJECT,
  STRATEGY-INDEX, QUICK-REFERENCE, WORKING-MEMORY), jumping straight into the requested investigation. Not a spec gap
  — an agent-adherence failure: rationalizing past a mandatory load because a compelling, self-contained-feeling task
  was provided. Same rationalization shape #190 hardened against for compaction recovery.
- _Approach:_ add an explicit bar-raise in session-init (Step 3, or a precondition) asserting the universal loadset
  is non-negotiable regardless of invocation framing — canonical signal, positional seed, or ad-hoc free-text — and
  naming the specific rationalization, mirroring the #190 injection language rather than the current
  unconditional-but-easily-short-circuited phrasing. Consider whether other early steps warrant the same treatment.
- _Infra smell:_ touches load-bearing `session-init.md` (and possibly the `arc-session` skill doc) — reviewed lane;
  watch for design hiding (instruction bar-raise vs a structural gate).
- _Companion route (2026-07-21):_ add a checkout-preserving `--context` arm for the common intent “load universal
  ARC context for a specific discussion.” It loads the universal set, skips discovery and every WU artifact, and
  ends at orientation; on a Resume checkout it remains unrelated to the active WU. Keep discovery as the Orient
  default, but make its candidate artifact reads lazy after the probe/status surface. Coordinate the agenda-depth
  half with `composable-workflows` D3 rather than creating a parallel mechanism.

### `[ ]` **arc-modes dissolved → `local-mode`: prune the Lite probe-shape callbacks**
- _Created:_ `2026-07-03`
- _Id:_ `451dd157`

- _Routed from:_ `local-mode` re-scope groom (2026-07-03).
- _Concern:_ this draft's § Forward-Compat Callbacks ("arc-modes Lite/Local probe shape") and the
  § composability notes referencing `plan-arc-modes.md` are half-moot. Lite is dead (ADR-020; ratified at the
  2026-07-03 re-scope — the WU renamed to `local-mode`, Lite content cut): there is no Lite probe shape to
  design for, and the shipped multi-WU probe runs tier-agnostic on the invariant floor. The **surviving**
  composability concern is the storage axis: Local's session-init pre-check (halt on missing `.arc/`, surface
  `arc backing status` degraded state) — see `research-local-mode.md` § Session-init pre-check. At integration:
  drop the Lite arms of the callback, re-point the concern at the storage axis, and update the stale
  `plan-arc-modes.md` filename refs.

### `[x]` **CLI helper for the session-init strategic partial-read of the task list (concretizes Pillar 3 / D3.2)**
- _Created:_ `2026-06-01`
- _Id:_ `cd92e303`

- _Disposition (2026-07-02):_ Integrated into Pillar 3 D3.2, which is now a **reconciliation** — the shipped
  `taskCursor` slot (via `compaction-recovery`) already resolves section + leaf ids, titles, and line hints;
  the embed-vs-subcommand tension below is settled _embed-adjacent_ by the agenda model (the `loadSet`
  read-mode entry, not raw task content in the probe). See revised D3.2.

- _Routed from:_ `USER-INBOX § Backlog` (`WU_Target: instruction-optimization`), work-routing-discipline
  housekeep drain (2026-06-01).
- _Concern:_ session-init item 9 has the agent extract three task-list blocks (header, current-phase preamble,
  current-task section) by hand — one phase grep + offset math + a 4-step graduated lookup + a preamble-boundary
  contract. A purpose-built subcommand could return those blocks off the stable anchors, turning agent judgment
  into deterministic parsing — of-a-piece with the probe-as-pre-resolver philosophy.
- _Tension to reconcile:_ Pillar 3 D3.2 (currentTask slot) frames this as "fold into the probe envelope," but the
  design caution argues for a separate `sessionType`-gated subcommand (e.g. `arc task show --current`) over
  embedding task content in the probe JSON — the probe is already large + runs every session-init, and item 9 is
  skipped for planning sessions. Reconcile embed-vs-subcommand when scoped.
- _Caution:_ a parser couples to the task-list format — code the title-fragment fallback so drift _degrades
  gracefully_; round-trip-test against `template-tasks.md`. Files: new CLI command + extraction lib (+ tests);
  rewire session-init item 9 (Framework, two-copy).

### `[x]` **Add session-init Step 2 entry-dispatch arms to Pillar 4 surface candidates**
- _Created:_ `2026-06-01`
- _Id:_ `311a15d4`

- _Disposition (2026-07-02):_ Superseded with the rest of Pillar 4 — the entry-dispatch arms are now named
  directly in `draft-composable-workflows.md` D2 (extraction shape 1) as first-class fragment candidates,
  which is where the whole session-init decomposition lives. Nothing residual here.

- _Routed from:_ `USER-INBOX § Backlog` (`WU_Target: instruction-optimization`), work-routing-discipline
  housekeep drain (2026-06-01).
- _Concern:_ Pillar 4 (conditional section loading via a probe-rendered `applicableSections` routing card)
  enumerates session-init Steps 1, 5, 6, 7 as candidates but omits **Step 2's entry-dispatch arms** (cold-start /
  materialize / branch-gone recovery / errand cold-entry) — now the densest carry-and-skip cluster, read every
  session regardless of which arm the probe selects. Add them to Pillar 4's candidate list at PRD; the errand
  cold-entry block is a clean self-contained instance (gated on `--errand` + Orient + primary worktree), so it
  extracts cheaply.
- _Note:_ the cross-cohort seam (fragment extraction per `composable-workflows` / P4.2 vs. one-file routing card
  per P4.1) is already captured in both drafts; this is only the missing surface candidate, not the routing
  decision.

### `[ ]` **Reconcile extension audit assumptions without changing probe-slot scope**
- _Shapes:_ `Pillar 1 contract application; § Not Worth Pursuing — Extensions audit returned no findings.`
- _Created:_ `2026-10-15`
- _Id:_ `f365b7ee`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: instruction-optimization`), housekeep drain (2026-10-15).


- _Observation:_ The audit excludes extension compression because the files are uniform inactive contracts. Retirement
  removes those files, and the applied workflow declaration family loses extensions.

- _Approach:_ Refresh the corpus boundary and contract assumptions at planning. Preserve Pillar 3’s additional probe
  slots: “probe-envelope extensions” there names envelope expansion, not lifecycle extensions.

- _Captured during:_ `retire-extension-points` draft close, 2026-10-13.

### `[ ]` **Move always-loaded rules that restate a check into that check's output (guidance audit)**
- _Created:_ `2026-12-08`
- _Id:_ `cad37fe0`

- _Observation:_ Classed line by line at `3803f2b580`, the always-loaded rules hold 12.0 KB that restates what a check,
  lint rule, hook or command already does, and 1.6 KB of lookups a command could make itself. They load at every
  session start and again after every compaction (2,554 reads of the set in 56 sessions).
  - `DEV-RULES.PROJECT`, 8.4 KB: what each check certifies (§ Quality Gates), the size baseline's four behaviors,
    § Test execution, the TypeScript rules that lint and the compiler enforce, Markdown quality, and § Package-Project
    Sync, which ends "Pre-commit hooks catch the two mechanical failures of that rule".
  - `DEV-RULES.ARC`, 2.4 KB: task-list accuracy and meta persistence (L197–208), which `arc task close` and `arc save`
    own, and § `.arc/` artifact references, which ends "A save refuses a record write that adds a link breaking these
    rules".
  - `DEV-RULES.ARC` § Commit control L159–178, 1.6 KB: the completion prompt's prefix read from a setting, and the
    release-wrapper routing looked up by class tag.
  - `AGENT-BRIEF.ARC` § Key Documents and § Directory Structure, 1.2 KB: session start already resolves these paths.
  - `process-task-loop` L300–326, 2.2 KB: the pre-report checklist and the prompt's prefix and target. 262 turns in 27
    sessions ended "Commit and proceed …?"; the prefix comes from a setting and the target from the task cursor.
  - `process-task-loop` § Incidental Work Management, 1.4 KB, repeats `DEV-RULES.ARC` § Discovered Work Routing.

- _Approach:_ say each trap where it trips: the explanation belongs in the check's failure text. The release command
  chooses wrapper or raw itself, and the quality request prints the closing prompt. Cut the rest to what a refusal
  cannot say.

- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), an investigation that changes no file.

### `[ ]` **A rule states when it applies and what fails without it (guidance audit)**
- _Created:_ `2026-12-08`
- _Id:_ `27677640`

- _Observation:_ To judge which rules could be cut, the guidance audit had to rebuild each rule's purpose from Git
  history. For 8 of the 38 judgment rules in `DEV-RULES.ARC` and `DEV-RULES.PROJECT`, the commit that introduced
  the rule records no reason either. The audit did not count how many rules state a reason in their own text.
  Anthropic's audit guide for instruction files (shipped with its 2026-12-08 post "Unhobbling agent harnesses")
  treats the reason as the part to keep: "for the rules you keep, say when they apply and why", a rule nobody can
  justify is suspect, bullet lists separate rules from their reasons, and an incident number or a history note is
  not a reason. It also warns that a pass which shortens by size removes the most valuable words first.
  This pulls against the size work: a reason costs bytes in files that load at every start and compaction, and the
  read-budget check (commit `978eb9c0cc`) now limits them.
- _Approach:_ not a sweep. When a rule is edited, or reviewed as a cut candidate, it gains one clause saying when
  it applies and what goes wrong without it, written as the present concern and not as history. A rule for which no
  one can supply that clause goes to the Owner as a keep or cut decision. Pay for the added bytes from procedure
  and duplicates, which the audit found to be the larger share, and not by trimming reasons.
- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), at the Owner's direction.

