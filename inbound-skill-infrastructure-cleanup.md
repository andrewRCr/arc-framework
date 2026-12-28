# Inbound

## Inbound

### `[ ]` **Codify the skill-door model**
- _Created:_ `2026-07-03`
- _Id:_ `7f819f62`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: skill-infrastructure-cleanup`), housekeep drain
  (2026-07-03); captured during `adversarial-review` planning.
- _Concern:_ ARC skills are doors. Their bodies legitimately carry exactly the door-work: trigger/awareness, the
  interface contract, and any entry triage/dispatch judgment. Thin dispatchers are correct where triage is
  trivial; `arc-commit` is the non-trivial triage instance, not a universal shape to grow every skill toward.
- _Fold-in:_ define a body-content test ("is this door-work?") in the skill authoring cleanup, then sweep
  existing skills for duplicated procedure or missing triage.

### `[ ]` **Type `--plan` grooming branches so bare-landing resume routes them as grooming, not errands**
- _Created:_ `2026-06-25`
- _Id:_ `e0a74b70`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: TBD` → routed here at drain), housekeep drain
  (2026-06-25); captured during `out-of-wu-entry` planning (2026-06-24). Provisional.
- _Concern:_ a paused `--plan` grooming session keeps its `chore/<slug>` branch open across sessions (the chosen
  "3c" continuity model); intentional resume is via re-invoking `--plan <stub>`. Recovery edge: bare-landing on
  that paused branch via plain `arc-session` (forgot to re-enter via `--plan`) trips `session-init`'s
  errand-resume detection, which misroutes it as an _errand_ — a meta-less `chore/` branch is indistinguishable
  from an errand branch today.
- _Proposed:_ type the grooming branch's record (errand-lattice's record model is shipped — an available
  extension point) so `session-init` resume detection **and** the in-flight surface route/label it as grooming,
  not an errand. Recovery-precision only; `out-of-wu-entry` does **not** depend on it.
- _Home note:_ routed here for the interrupted-session-detection theme (the symptom is session-init
  resume-detection misrouting). `operational-state-docs` (owns the record substrate the fix types) is the
  alternative home.
- _Reframe (2026-07-03 housekeep):_ the branch-containment reap capture adds fresh evidence from hand-rolled
  `--plan` branches: a future mint primitive (for example `arc plan open <slug>`) should mint a typed record and
  accept a target set, so a bare landing routes as grooming and not as an errand. Coordinate the target-set shape
  with `planning-iteration-mechanics`.

### `[ ]` **Rewrite SKILL.md descriptions in directive firing-condition form**
- _Created:_ `2026-07-03`
- _Id:_ `ce0f6210`

- _Routed from:_ `knowledge-architecture` grooming (2026-07-03), external-research finding folded there.
- _Concern:_ ARC skill descriptions are passive/summary-style ("Commit pending changes following ARC
  atomicity discipline…") — the weakest-firing description style measured: ~77–87% activation for passive
  phrasing vs ~100% for directive phrasing ("ALWAYS invoke when {triggers}; do not {default action}
  directly") in a 650-trial practitioner study (blog-grade, directional; cross-validated by
  Cursor-ecosystem experience with description-requested rules silently not firing). Descriptions are the
  sole pre-load trigger signal on description-firing harnesses, so this is a low-cost, evidence-backed
  reliability lever.
- _Fold-in:_ rewrite each `SKILL.md` description to name its triggers and the default behavior to
  suppress; same every-SKILL.md + package-mirror + harness-regen surface as the frontmatter item below.
- _Coordination:_ `knowledge-architecture` owns the cross-family firing-condition _authoring standard_
  (shared with its knowledge-index entries); this WU owns the skill-side rewrite pass. Confirm the seam at
  planning iteration.

### `[ ]` **Refresh or retire the stale `arc-verify` / `verify-integrity` surface**
- _Created:_ `2026-07-03`
- _Id:_ `f7662f7c`

- _Routed from:_ `finalize-parallelism` preflight errand drain (2026-07-03); surfaced when a broad "verify the
  queue is empty" instruction was interpreted as an `arc-verify` health check.
- _Concern:_ `arc-verify` still sends agents to early-development `verify-integrity.sh`. The script has drifted
  against current ARC surfaces: it expects retired workflow filenames, treats bash-invoked `0644` helper scripts
  as broken, warns on Husky-managed hooks despite documented support, and is unclear against the newer
  `arc health` diagnostic path. As a result, `arc-verify` is noisy enough to mislead handoff / setup work.
- _Fold-in:_ when re-evaluating `arc-verify` placement, decide whether to retire the shell verifier in favor of
  `arc health`, keep it as a narrower install-health diagnostic, or replace the skill entry with workflow / CLI
  guidance that reflects the current health surface.

### `[ ]` **Decide whether `/arc-plan` earns a skill, and give `--plan` grooming a checkout beside an occupied primary**

- _Shapes:_ `` that stub's "Codify the skill-door model" and "Make `/arc-plan` self-establish the grooming locus on ad-hoc (cold) entry" decisions. This observation runs against the second entry's direction: it asks whether the door should exist at all, not whether it should carry more judgment. ``
- _Created:_ `2026-10-09`
- _Id:_ `f4ac45f5`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).

- _Observation (redundant door):_ `.claude/skills/arc-plan/SKILL.md` only says to run `draft-design.md`. Every path
  into that workflow already exists without it: a session in a work-unit worktree loads `draft-design` from the
  meta's `Current Workflow` through session-init, and `arc-session --plan <stub>` covers grooming a backlog stub.
  The skill adds a door to maintain without adding a decision.

- _Observation (no grooming locus):_ with the primary occupied by a work unit, `--plan` grooming has nowhere to write.
  `draft-design`'s grooming-entry skip assumes session-init's signal leaf relocated onto `chore/groom-<slug>` cut
  from base, but no verb allocates that checkout. The `groom` transient kind exists in the schemas
  (`lib/locus/schema/identity.ts`, `lib/errand/identity-record.ts`, `lib/locus/allocator.ts`), and `arc errand open`
  reserves the `groom-*` namespace without opening it. The remaining routes are a hand-cut worktree with full setup,
  or starting the work unit and grooming inside its own planning worktree. The second avoided the problem on
  2026-10-07 for `quality-gate-hooks` and `inbound-routing-method`.

- _Approach:_ decide the door model first: retire `/arc-plan` in favor of session-init's arms, or keep it only if it
  carries entry triage no other door does. Then either give the grooming transient an allocator, or let grooming fall
  back to `arc start` when no free base checkout exists.

- _Storage note:_ branchless grooming arrives with `storage-seam`, and the cohort register already re-scopes this stub
  to it (row "`skill-infrastructure-cleanup` and `planning-iteration-mechanics` assume committable `chore/groom-*`
  branches"). The locus half may dissolve at the flip; the door decision does not.

- _Captured during:_ a read-only `quality-gate-hooks` analysis session, 2026-10-07.

### `[ ]` **Fold `arc-inbox`'s route-now mode and `arc-errand`'s pre-flip route vehicle into the door model**
- _Shapes:_ `its inbound entry "Codify the skill-door model".`
- _Created:_ `2026-10-09`
- _Id:_ `f5f33b43`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).


- _Observation:_ `inbound-routing-method` adds a "route now" mode to `arc-inbox`: when the session holds the
  commitment, step 1 continues into `route-discovered-work` with the fast-path door instead of stopping, and the
  skill's description names the mode so it is reachable (`spec-inbound-routing-method.md` D7). Before the flip, a
  now-route's `hold <other>` into a backlog stub or `new-stub` runs as a route-only Errand through `arc-errand`'s
  route shape — entered only after the gate, writing only into backlog stubs, its Launch classifying the routing
  change rather than the concern it carries. From the flip the routing verb and `arc stub` write directly (D7, D8).

- _Approach:_ take both into the door model; this stub may rename the mode.

- _Captured during:_ `inbound-routing-method` draft close, 2026-10-07.

### `[ ]` **Make `/arc-plan` self-establish the grooming locus on ad-hoc (cold) entry**
- _Created:_ `2026-07-04`
- _Id:_ `ecfa83c1`

- _Routed from:_ live friction during `recovery-hardening` grooming, ad-hoc `/arc-plan` invoked outside
  session-init (2026-07-04).
- _Concern:_ a sharper, concrete instance of § _Guard ARC skills against cold (no-session-init) invocation_
  below — not just missing orientation, but a missing **locus**. `draft-design`'s "Grooming-entry skip" assumes
  you already sit on a committable grooming branch, because `session-init`'s `--plan` signal-leaf relocates to
  `chore/groom-<slug>` cut from base. Invoked cold (`/arc-plan` direct, no session-init) that relocate never ran:
  entry landed on protected `main`; the planning-entry gate correctly redirected (`protected-base`), but the
  redirect→stub route mints the stub **without** relocating onto a grooming branch to draft on. Had to
  hand-stitch the sanctioned path: `arc plan check` → manual `git checkout -b chore/groom-<slug>` →
  `arc stub … --commitment planned --priority` → author the draft. Two further snags: (1) the stub-then-groom
  sequence for a **non-existent** stub is not a gapless single entry — `--plan <stub>` grooms an _existing_ stub,
  so ad-hoc "create and groom a new stub" has no one door; (2) a stale dev build surfaced mid-flow (`dist`
  stale post-merge) and the CLI-driven ceremony silently depends on a fresh build.
- _Design fork (needs thought):_ the general cold-invocation entry below leans **advisory / warn** ("run
  `arc-session` first"). This instance argues a stronger shape for grooming — the `arc-plan` skill **door** should
  carry entry-triage/dispatch judgment and **self-establish** the locus (relocate to grooming branch +
  stub-if-missing), mirroring session-init's `--plan` relocate, rather than only warning. That is skill-door-model
  work (kin to § _Codify the skill-door model_). The underlying **mechanic** (protected-base → auto-cut/offer the
  grooming branch) is kin to `cold-start-init-polish` facet 2 (`arc start --here` protected-base auto-cut) and may
  live there, while the "which door owns ad-hoc grooming entry" decision lives here. `planning-iteration-mechanics`
  is adjacent (planning pipeline) but owns iteration _content_, not entry _establishment_.
- _Captured during:_ `recovery-hardening` grooming via ad-hoc `/arc-plan`, 2026-07-04.

### `[ ]` **Stop asking which AI tools a project uses at install**

- _Shapes:_ `` what `arc init` and `arc join` ask, and where they write skills (with entries `56e9cbba` and `f0708746`) ``
- _Created:_ `2026-12-28`
- _Id:_ `6d882044`

- _Observation:_ `arc init` and `arc join` ask a person to pick from 13 tools, only to decide where skill copies go.
  Ten of the 13 share `.agents/skills/`, and Claude Code documents only `.claude/skills/`, so the answer rarely changes
  more than those two folders. The stored answer also causes faults: an update writes skills for the manifest's tools
  instead of the clone's, `--tools` is ignored with `arc init --reconfigure`, and no command changes the manifest's
  tools (project inbox `ddafba2c`, its Tools note).
- _Approach:_ drop the question and write both folders for everyone, with `--tools` as the override. Establish first:
  whether Augment and Antigravity now read `.agents/skills/` reliably (ADR-011 says neither did in March 2026); whether
  a tool that reads both folders lists each skill twice; what replaces the existing-folder detection and Codex's
  `agents/openai.yaml`; and how an installed project moves over without leaving old copies. Amend ADR-011. First-class
  support for further tools stays with `agent-platform-support`.
- _Captured during:_ planning what a first-time user sees before launch

### `[ ]` **Decide which skills earn a place, and keep only those**

- _Shapes:_ `` the skill inventory (beside the draft's section on `arc-setup` and `arc-verify`, and entry `f4ac45f5` on `arc-plan`) ``
- _Created:_ `2026-12-28`
- _Id:_ `c4a22cb2`

- _Observation:_ fourteen skills ship. Several repeat what a workflow already runs: `generate-tasks` runs the
  `task-audit` method on each phase, and `planning-review` runs `design-audit` at draft readiness and spec
  finalization. `arc-task-review` differs: its questions (where the work departed from the task, which reading of an
  unclear task was chosen, what was noticed and left) are in no workflow, and the task loop's completion report asks
  only for a summary of changes. In about five weeks of this project's Claude Code sessions, `arc-verify`, `arc-setup`,
  `arc-task-review`, `arc-design-audit` and `arc-recover` never ran, and `arc-plan` ran twice.
- _Approach:_ fewer is better: a skill stays only if a person or an agent has a use for it that no workflow covers.
  For each of the fourteen, choose keep, keep for the person only (`disable-model-invocation: true` takes the
  description out of the agent's context in Claude Code), fold into a workflow, or remove. If `arc-task-review` goes,
  first move the questions worth keeping into the completion report. A setup or recovery skill can be rare and still
  needed, so low use alone doesn't decide it. Settle any rename here, before people outside the project learn the names.
- _Captured during:_ planning what a first-time user sees before launch

### `[ ]` **Audit and tighten the text of every skill that stays**

- _Shapes:_ `` the text of each `SKILL.md` and the skills README (with entries `ce0f6210`, `7f819f62` and `c38da38f`) ``
- _Created:_ `2026-12-28`
- _Id:_ `f499e72b`

- _Observation:_ the descriptions were written at different times and differ in length and form, from 63 to 354
  characters. A harness loads each one into every session unless the skill is for the person only, and a person reads
  them in the skill menu. Some bodies repeat procedure that a method or workflow owns.
- _Approach:_ one pass over descriptions, bodies and the README, after the inventory is settled so no removed skill is
  polished. Each description says when to use the skill, plainly enough for someone new to ARC. Each body keeps the
  entry judgment and points to the rest. Finish before `docs-content-sweep` rewrites the skills reference page.
- _Captured during:_ planning what a first-time user sees before launch

### `[ ]` **Reframe the init-recipe `tools` prompt as harness/tooling, not agent selection**

- _Created:_ `2026-12-28`
- _Id:_ `56e9cbba`
- _Routed from:_ 915e35c9-6c19-4cb0-a86c-dfc763931774 § Inbound

- _Concern:_ `init-recipe.json` lists ~14 tool options (amp, cline, codex, cursor, gemini, copilot, kimi,
  opencode, warp, windsurf, antigravity, augment, claude). Now that per-agent file scaffolding
  (`{AGENT}.ARC.md`) is retired, this prompt no longer drives file generation — its remaining role is signaling
  where/how to generate `arc-*` skill files for the user's harness (via `detectExistingSkillDirs`). The "tools"
  framing reads as agent-selection, but the substantive use is harness-tooling.
- _Proposed:_ rephrase the prompt label/help to surface harness-choice semantics ("Which AI harness/tooling do
  you use?"); audit the list (drop dead entries, add missing); keep universal-skill-dir detection aligned;
  verify docs cross-references to "tools" still read coherently.
- _Architectural angle:_ weigh an agent-driven self-scaffold path (precedent: the `add-agent.md` workflow
  handles post-init tool addition) over CLI-prompt-driven recording, with the recipe options demoted to a
  "supported examples" set rather than the menu. The list/language refresh is needed either way; the
  architectural choice is the deferred decision. Composes with this WU's `arc init --tools {pi,opencode}`
  recognition scope.
- _Scope:_ small for the rename; medium if the self-scaffold path is taken.

### `[ ]` **Gate `arc-recover` skill installation per-harness / opt-in**

- _Created:_ `2026-12-28`
- _Id:_ `f0708746`
- _Routed from:_ 915e35c9-6c19-4cb0-a86c-dfc763931774 § Inbound

- _Concern:_ `compaction-recovery` ships an `arc-recover` skill (the manual recovery fallback). Installed
  unconditionally, it lands in every harness's skill registry — including CC/Codex users who recover via the hook
  path and never invoke it manually. Unwanted registry clutter for the majority hook-path case.
- _Proposed:_ gate `arc-recover` generation on harness / opt-in at `arc init` / `arc join` — the per-harness
  skill-generation surface this WU owns (`detectExistingSkillDirs` + the tools/harness prompt reframe above).
  Compose with that reframe rather than treating it separately. `compaction-recovery`'s MVP ships it by default;
  this WU decides the gate.
- _Home note:_ routed here (owns per-harness skill generation + init/join harness selection).
  `skill-infrastructure-cleanup` (skill-inventory placement) is the adjacent home.
- _Scope:_ small (one generation gate, composes with the prompt reframe).

### `[ ]` **Move format and procedure out of the six other ARC skills over 2 KB**

- _Created:_ `2026-12-28`
- _Id:_ `c38da38f`
- _Routed from:_ project § Inbox

- _Kind:_ Improve
- _Area:_ Guidance and skills
- _In the personal inbox since:_ `2026-12-15`

- _Observation:_ A harness re-injects a skill's whole body each time it runs and after each later compaction.
  `arc-inbox` shrank from 6,197 to 4,593 bytes once `arc route` took over the entry's shape and field grammar, in the
  `route-entry-grammar` Errand. Six skills remain over 2 KB: `arc-task-review` (4,086), `arc-design-audit` (2,897),
  `arc-amend-design` (2,881), `arc-task-audit` (2,476), `arc-commit` (2,289) and `arc-errand` (2,178).
- _Approach:_ for each skill, keep what is judgment; move what is format or procedure to the command or the method the
  skill already names.
- _Captured during:_ the `route-entry-grammar` Errand (from entry `060380b8`, the second half of its approach),
  2026-12-08, Owner-approved. Entry `977bccc5` in `loadset-composition`'s inbound list carries the re-injection
  measurement.
