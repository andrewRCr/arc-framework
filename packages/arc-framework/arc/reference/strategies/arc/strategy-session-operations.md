# Strategy: Session Operations

> **Evidence base and rationale:** [Sessions & Context](https://andrewrcr.github.io/arc-framework/reference/sessions/)
> on the docs site covers degradation evidence, duration guidance, instruction density concepts,
> tier rationale, monitoring responsibilities, and auto-compaction reasoning.

Operational specification for context loading and session-operational flow in ARC. Covers the
tiered context model and loading mechanisms (context); the interlock model, meta-file timing,
and handoff-interior toggle pattern (flow); plus context monitoring and session state portability
(operational rhythm). For session lifecycle workflows, see [session-init][session-init],
[session-handoff][session-handoff], and [session-loop][session-loop].

---

## Contents

- [Context Loading Model](#context-loading-model) — three-tier classification
- [Classification Criteria](#classification-criteria) — which tier for new content
- [Loading Mechanisms](#loading-mechanisms) — how each tier enters agent context
- [Method Loading](#method-loading) — on-demand procedural content
- [Interlock Model](#interlock-model) — interlock stack, ceremony, configurability, approval signals
- [Failure-Mode Recovery](#failure-mode-recovery) — taxonomy and recovery paths for interlock cascades
- [Meta-File Timing](#meta-file-timing) — when workflows write the stored meta and task list
- [User Workspace Directory](#user-workspace-directory) — projections of personal records
- [SESSION-NOTES](#session-notes) — the design unit's session context, kept in its meta
- [Working Memory](#working-memory) — persistent context across design units with eviction triggers
- [Handoff-Interior Toggle Pattern](#handoff-interior-toggle-pattern) — sync and branch-push release
- [Context Monitoring](#context-monitoring) — shared responsibility model
- [Auto-Compaction](#auto-compaction) — operational guidance
- [Session State Portability](#session-state-portability) — cross-machine and team scenarios

---

## Context Loading Model

ARC organizes agent context into three tiers based on when the content becomes relevant:

| Tier | Name           | When Loaded                       | Content Type                                              |
| ---- | -------------- | --------------------------------- | --------------------------------------------------------- |
| T1   | Constitutional | Session initialization            | Principles, identity, constraints, navigation             |
| T2   | State          | Session initialization            | Work status, session context, task overview               |
| T3   | Procedural     | On-demand at declared fire-points | Method defaults/overrides, strategies, detailed workflows |

**T1 — Constitutional.** Content that governs all agent behavior regardless of the session's
work. Always loaded at session start.

- AGENT-BRIEF.ARC.md (ARC framework orientation)
- AGENT-BRIEF.PROJECT.md (project identity and collaboration context)
- DEV-RULES — ARC and Project (quality standards, methodology rules)
- STRATEGY-INDEX (navigation to framework and project guidance)
- QUICK-REFERENCE, Environment & Path Context (targeted section read)
- AGENT-BRIEF.CONTRIBUTOR.md when the resolved role is contributor

The session probe reads project settings from `arc-config.yml` for agenda compilation.

**T2 — State.** Content that orients the agent about where work stands and what comes next. Session-init selects the
load set for the entering checkout and its resolved work.

- The design unit's projected meta, including lifecycle fields, artifact pointers, Next Action, and Session Context.
- The task-list overview and current task section when the agenda selects task work with a resolved cursor
  (strategic partial read).
- The identity's working memory and the applicable cohort document when included in the load set.

**T3 — Procedural.** Step-by-step guidance for specific activities that may or may not happen in
a given session. Loaded on-demand when the agent enters the relevant workflow phase.

- arc-methods defaults and overrides (decision trees, format specs, classification rubrics)
- Strategy documents (domain-specific patterns and guidance)
- Workflow documents (prepare-commits, verify-design-unit, integrate-design-unit)

### State-Conditional Promotion

Some T3 content becomes near-certain to be needed based on session state available at init time.
Content meeting these criteria promotes from T3 to the session-init load set:

| Content               | State Signal                                                       | Promotes When                                          |
| --------------------- | ------------------------------------------------------------------ | ------------------------------------------------------ |
| process-task-loop     | `sessionType: execution` or `integration`, with a found cursor     | Executable task work is active                         |
| verify-design-unit    | `execution` with `no-open-task`, or a singleton's `prepublication` | Verification, its reads or the publication ask remains |
| prepare-design-unit   | `prepublication` with a private delivery plan                      | Private Candidate preparation is active                |
| integrate-design-unit | `integration` with `no-open-task`                                  | Public integration is active                           |

A **singleton** is a design unit with no private delivery plan. Its first workflow, `verify-design-unit`, runs from
verification until publication is claimed, and `integrate-design-unit` runs from there to teardown. The step comes from
`integrationBoundary.locus` in `arc status {name} --json`:

| Locus                 | Resumes at                                                                         |
| --------------------- | ---------------------------------------------------------------------------------- |
| none yet              | Verification, reached from its open task in the task loop                          |
| `review-pending`      | The reads in `verify-design-unit`                                                  |
| `publication-ready`   | The publication ask in `verify-design-unit`                                        |
| `publication-claimed` | `integrate-design-unit`: the push and pull request, then its first unfinished step |

An implementation task opened while a singleton is still `Active` returns the session to the task loop until it closes.

Planning and prepublication may retain a task-list pointer without loading execution context. The resolved session
type and canonical task cursor select the lifecycle workflow. Task detail loads for a resolved open-task cursor
when the agenda selects the task loop. Execution closeout loads `verify-design-unit` without a strategic task-list
slice.

### Probe pattern

The CLI acquires ARC state through a composite probe shared by inspection and compiled session entry.
`arc status --session-init --json` exposes the envelope. `arc agenda session-init --json` compiles it into steps.
The [session-init workflow][session-init] follows those steps, including any offered or automatic branch or base
actions, and uses the emitted load set and workflow selection.

The envelope carries identity, configuration, checkout and design-unit resolution, and store pull results when
applicable. Independent slots run concurrently where their inputs permit. A typed `Probe<T>` reports each probe's
value or failure. A dependent slot may also report that its prerequisite is unavailable.

Use `arc status --project` for project status and readiness, `arc active in-flight --json` for in-flight discovery,
and `arc config status --json` for settings. `arc view meta` displays the selected design unit's meta. Commands that
run projection work can accept pending edits and refresh projected files at startup, including inspection verbs.

#### Remote access boundary

The session-init probe has a passive code-repository contract. One request reads the advertised `refs/heads/*`
generation, inspects every distinct advertised commit in one local-only object batch, and shares that immutable
evidence plus one history-completeness reading across remote-aware slots. It does not fetch code objects, create or
update code refs, prune, run maintenance, or fall back to remote-tracking refs. In a linked worktree, those writes
would target the common Git directory shared by every worktree; passive orientation needs no permission to make
them.

The public evidence arms have exact operational meanings:

- `exact` — the advertised OID is locally present and every required local object or graph prerequisite is
  complete. Only exact facts may authorize a graph relation or cleanup; every surfaced materialization candidate
  is likewise proven from an exact present object even when the enclosing candidate set remains pending.
- `pending-fetch` — the remote advertised an OID that is not locally present. The result carries only candidates
  already proven from present objects plus its structured explicit-refresh remedy; it never substitutes a stale
  tracking-ref relation.
- `unreachable` — the advertised-head read failed with a bounded failure class. Local orientation and slots that
  need no remote evidence continue; dependent actions remain unavailable.
- `not-applicable` — remote sync is disabled, no remote exists, or that result does not require remote evidence.
- Shallow history — even when both compared tips exist locally, a graph-dependent slot cannot claim an exact
  relation until full ancestry is available. Independent snapshot-only facts remain valid.
- Partial-clone descendants — a locally present advertised commit does not prove its tree or blobs are present.
  Status-side reads disable lazy object fetching; a missing descendant becomes that slot's local probe error and
  causes no pack, object, ref, or maintenance write.

In-flight discovery derives design-unit and Errand candidates from stored records and checkout evidence.
`arc active in-flight --json` exposes that view. When an operation requires code objects, its explicit acquisition
path owns the fetch. `arc base sync --json`, `arc materialize`, and `arc sync` perform the code operations their
results describe. After an acquisition succeeds, a fresh passive probe can use the locally available evidence.

The passive guarantee applies to code-head inspection. When `session.remote_sync` is enabled, the session-init
`user` slot can pull from configured store sources during composition. The pull can update state refs and refresh
projections before orientation. Errand discovery reads active work-item records from the store. Code-head relations
still require the code evidence above. The handoff probe inspects the branch passively, and the handoff workflow
invokes `arc sync` according to its sync interlock.

The same machinery underlies the session-handoff probe (`arc status --session-handoff --json`); see
§ Handoff-Interior Toggle Pattern for the handoff envelope's role in workflow consumption.

#### Handoff envelope fields

The `arc status --session-handoff --json` envelope provides the handoff subject, checkout evidence, and paths used
by the [session-handoff workflow][session-handoff]. Typed slots report their errors individually. Shared
session-entry slot shapes are available through `arc schema get session-init-envelope`.

| Field                           | Contents                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------ |
| `identity`                      | Resolved identity and role. Handoff requires an identity.                      |
| `derivedLocusState`             | The entering checkout's derived context, which selects the handoff subject.    |
| `locusGuidance`                 | Checkout guidance and sibling diagnostics from the derived context.            |
| `handoffLocus`                  | Dispatch plan for the selected subject.                                        |
| `branch`, `dirty`, `worktree`   | Branch name, dirty state, and branch sync state with worktree identity.        |
| `user`                          | With a resolved identity, the store-backed handoff probe returns `null`.       |
| `syncInterlock`                 | Resolved mode and source. The mode controls automatic sync at handoff.         |
| `active`                        | Active design-unit resolution from the derived checkout context.               |
| `head`                          | HEAD short hash. `arc handoff write` resolves the full commit ID for the meta. |
| `pushability`, `releaseRouting` | Branch push pre-checks and resolved wrapper routes with their rationale.       |
| `restateCandidates`             | Commits, closed tasks, and note changes for the handoff's restatement filter.  |
| `pathSet`                       | Resolved paths, including the working-memory file and its checkout.            |
| `recommendedSummaryLine`        | Reconcile or unpushed-work guidance. Sync's own also names where state went.   |

The workflow uses `syncInterlock` to decide whether to invoke `arc sync`. The sync command owns the store
exchange, branch policy, and each leg's result.

#### Extension contract

Register each new probe with the applicable modes and carry any session-entry behavior through the agenda compiler.

- A typed `Probe<T>` carries `value` on success or an error payload on failure. Keep failures local to the slot
  and its dependents.
- Keep code-head inspection passive. The session-init store pull has its own policy and reports through the
  `user` slot. Actions such as a branch pull or base sync belong in the agenda or the consuming workflow.
- Start independent slots concurrently and share invocation-scoped inputs. Dependent slots wait for the data
  they use.
- Keep the workflow spine on the declared step vocabulary. The compiler consumes the session-init composition,
  and workflows such as handoff consume their own envelopes directly.

---

## Classification Criteria

When adding new content to ARC — strategy docs, method overrides, workflow guidance — classify it by asking:

**T1 — Constitutional?**

- Would violating this without knowing it cause incorrect behavior across _any_ session activity?
- Is this a constraint, principle, or navigation index that applies regardless of task type?
- Would deferring this create a risk of the agent acting contrary to project standards?

**T2 — State?**

- Does the agent need this to orient itself — to know where work stands and what comes next?
- Is this anchored to the current moment (branch, task, blockers) rather than general guidance?

**T3 — Procedural?**

- Is this guidance for a specific activity that may or may not happen this session?
- Does it have a natural trigger point — a workflow step, a task marker, a domain entry?
- Could an agent work correctly without this until reaching the relevant activity?

**When uncertain, prefer T1.** The cost of loading unnecessary constitutional content is wasted
tokens; the cost of missing it is incorrect behavior.

---

## Loading Mechanisms

Each tier has established mechanisms for how content enters agent context:

### Session initialization (T1 + T2)

The [session-init workflow][session-init] executes a compiled agenda. Its `read` steps carry each path, read mode,
group, and any task cursor; `read-load-set` executes them in manifest order, grouping independent reads together.
The compiler selects universal and state-specific context for the entering row, so each session loads only its
required context before reaching the emitted question or gate.

### Workflow-embedded directives (T3)

Workflow and method bodies mark the exact step where the executing session needs a declared method.
The consumer's frontmatter declaration makes that fire-point resolvable; it does not preload the content.

A fire-point may be a callout, a signature block, or an invocation-marking in-step method
link. A link used only to navigate to related material is not a fire-point. This mechanism is deterministic (the
consumer marks the invocation), automatic (the agent follows the body step by step), and scoped (only the content
needed at the reached fire-point loads).

### Strategy-index triggers (T3)

DEV-RULES instructs agents to check the [Strategy Index][strategy-index] before working in
codified domains. The index serves as a T1 navigation layer (always loaded) that points to T3
strategy content (loaded on-demand). Each entry includes "Consult when:" triggers so agents can
determine relevance without loading the full document.

### User-invocable skills (T3)

Skills (arc-session, arc-commit, arc-handoff) are user-initiated triggers that load thin guidance
layers and reference T3 workflows. These cover session lifecycle events where the user explicitly
initiates the activity.

---

## Method Loading

**Declaration mechanism.** Each workflow or method declares only the methods its own body may fire. Workflow
declarations root a deduplicated transitive method graph, so a workflow never repeats its methods' dependencies. See
[Workflow Authoring Strategy][workflow-authoring] for the schema. The frontmatter's `arc.methods` array is the
declaration contract; the direct body fire-point triggers the load. An in-step Markdown link is a trigger only when that
step uses it to invoke the named method; purely navigational links are not fire-points.

### Per-file Frontmatter Schema

Methods live as per-file entries under `system/methods/`, each with a fixed YAML frontmatter block. The framework-repo
CI audit reads the directory plus workflow and method frontmatter to enforce corpus-wide reachability and
dependency-graph integrity. Method frontmatter is not consumed at init; method bodies load at their direct
consumer's fire-point.

**Method schema** (`system/methods/<name>.md`):

```yaml
---
name: <method-name>
description: <one-line operational purpose>
arc:                              # optional; omit when the method fires no methods
  methods:
    - <method-name>
related:
  - <related-method-name>
override-active: false
override-mode: extend  # optional; replace | extend, absent ⇒ replace
---
```

**Field semantics:**

- `name` — method name; must match the file basename (e.g., `issue-triage.md` registers
  `issue-triage`)
- `description` — one-line operational purpose. What it does, not where it fires
- `arc.methods` — methods this method's default or override body may fire. Declare the union across both bodies;
  the actual dependency loads only when execution reaches its fire-point. Callers do not redeclare these entries
- `related` — array of coupled method names within the same kind. Overriding one should prompt
  review of the others. Omit when empty
- `override-active` — `true` when the file's override body is populated; `false` when the
  default is in effect. Consumed by the framework-repo CI audit, docs generation, and authoring tooling —
  not by session-init. Method bodies load only when their direct workflow or method consumer reaches the
  corresponding fire-point, so init-time override-presence surfacing serves no agent decision
- `override-mode` (optional) — override disposition, `replace` or `extend`. Absent ⇒ `replace`
  (the override supersedes the default); `extend` applies the default first, then the override on top. Carry it
  only on a method whose override is additive — absent-means-replace leaves every other method unchanged

**Why no `workflow` field:** Workflow frontmatter roots the method graph; method
frontmatter adds only its direct method dependencies. The reverse index (method→workflows) is centralized in this
strategy's "Method classification by trigger" table, which stays readable when methods fire from multiple
workflows. A per-file `workflow` field would duplicate that info, would be lossy when methods fan out (e.g.,
`session-state` fires at both session-init and session-handoff), and has no mechanical consumer — so it's omitted.

### Per-file Body Conventions

Beyond the frontmatter schema, per-file method documents follow a fixed body shape so reader
orientation stays consistent across files.

**H1:** `# Method: <name>` — makes the kind visible at the top of the file.

**Preamble — blockquoted bullet list** immediately under the H1. Each field is a distinct bullet so prettier
and similar reflow tools don't merge them into one paragraph (the adjacent-bold-metadata gotcha codified in
commit `0870274`):

```markdown
> - **Workflow:** <primary caller link(s)>
> - **When:** <trigger condition>
>
> - **Contract:** <invariant; load-bearing>
> - **Related:** <sibling link> — <one-clause rationale; when applicable>
```

The blockquote signals "this is preamble / framing" — subordinate to the structural content sections that
follow. A blank `>` line separates the trigger context (Workflow + When) from the contract content
(Contract + optional Related), for readability when Contract runs long. Multi-line field values use 2-space
continuation indent after the `>` so the wrapped text aligns with the character after the bullet marker.

**Structural sections — the content the system reads:**

- `## <name>.override` + `## <name>.default` (the override content and the default spec)

**Ref-defs:** Collected after a trailing `---` separator per [DEV-RULES.PROJECT][dev-rules-project]. Link
targets resolve via paths relative to the file's directory (`system/methods/`).

### Session-Init Consumption

**Methods — at their reached fire-points.** Method bodies (`.override` + `.default`) load when the workflow or method
body reaches their invocation. Workflow declarations root the transitive graph; methods carry their own dependencies.
Session-init fires methods through its read rule and `fragment` steps. It does not scan `override-active`; the
agent-side compliance rule ([DEV-RULES.ARC][dev-rules-arc] § Method loading) and direct fire-points govern consumption.

### Method Classification by Trigger

| Method                        | Trigger Workflow                                                   | Session Applicability                                         |
| ----------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------- |
| issue-triage                  | process-task-loop                                                  | Universal — every task execution session                      |
| test-sequencing               | process-task-loop                                                  | Conditional — tasks with test-first marker                    |
| commit-format                 | prepare-commits                                                    | User-triggered commit events                                  |
| commit-footer                 | prepare-commits                                                    | User-triggered commit events                                  |
| code-review-author            | code-review                                                        | Aggregate author check before verification or pre-publication |
| code-review-standard          | code-review                                                        | Local or hosted exact-change-set standard                     |
| implementation-audit          | verify / prepare / integrate                                       | Prepublication and hosted review rubric                       |
| review-triage                 | verify / prepare / integrate                                       | Prepublication and integration findings                       |
| assess-evidence-applicability | private delivery plan route                                        | Conditional — a stack member's moved target                   |
| classify-review-risk          | process-task-loop / verify / prepare / errand                      | Every review routing-fact composition                         |
| discover-next-work            | session-init                                                       | Conditional — Orient discovery                                |
| assess-parallel-fit           | in-flight-scope-check / activate / run-errand / discover-next-work | Conditional — candidate overlap and multi-candidate selection |
| assess-start-readiness        | session-init                                                       | Conditional — resolved Start readiness and launch             |
| read-load-set                 | session-init / session-recover                                     | Context-read steps and verified recovery load sets            |
| session-state                 | session-init / session-handoff                                     | Interpret session state at entry and handoff                  |

### Review enforcement boundary

Agent-side review methods are best-effort ergonomics. Method activation and workflow declarations
can require an agent to run an activity, and standard review can produce evidence eligible for a review
obligation, but none of those agent-layer controls prevents a direct host-UI merge. Host-side merge controls are
distinct from agent-layer discipline: a required status check is fail-closed repo configuration; draft-state lock
(`merge.lock: draft`) is a per-PR structural hold whose installation is procedural. Never infer merge safety from
agent-layer discipline alone. Projects that rely only on agent workflows must describe review as procedural
discipline, not a merge guarantee.

---

## Interlock Model

These sections define ARC's session-operational flow — the interlock model, meta-file timing, and
handoff-interior toggle pattern. For at-session rule statements that constrain agent behavior in this
domain, see [DEV-RULES.ARC][dev-rules-arc] § Review-Increment Invariant, § Commit Discipline, and
§ Session Management.

### Vocabulary

An **interlock** is an active control mechanism that holds session-operational progress until released
by an approval signal — semantics drawn from safety-engineering and control-systems usage. ARC names
five: `task-interlock`, `commit-interlock`, `sync-interlock`, `push-interlock`, `integration-interlock`.

**Verb pairing.** Interlocks `release` (approval lifts the hold), `engage` (the default state — held
until released), and `hold` (a quality-gate failure or other condition reasserts the engaged state
regardless of approval).

### Linear Interlock Stack

The five interlocks attach to the operational junctions a unit of work passes through:

| Interlock               | Configurability |
| ----------------------- | --------------- |
| `task-interlock`        | Invariant       |
| `commit-interlock`      | Configurable    |
| `sync-interlock`        | Configurable    |
| `push-interlock`        | Configurable    |
| `integration-interlock` | Invariant       |

All five interlocks are engaged by default. The configurable three release under explicit
`arc.commitInterlock`, `arc.syncInterlock`, and `arc.pushInterlock` settings; see
§ Configurability Architecture for the enums and § Handoff-Interior Toggle Pattern for how the
sync and push interlocks chain.

**Task-interlock.** Every review increment receives explicit human approval. Deferred review is a
bounded user-scoped convenience, not an autonomy mode.

**Commit-interlock.** Under `arc.commitInterlock: manual` (the default), the user explicitly
invokes commit. `on-task-approval` releases the interlock on task approval; `on-workflow` extends
release to workflow-ceremony commits as well.

**Push-interlock.** Under `arc.pushInterlock: manual` (the default), the user explicitly
invokes push. `on-sync` releases the interlock when an `arc sync` event fires — sync invocations
include handoff-driven sync (via `arc.syncInterlock: on-handoff`) and explicit mid-session
`arc sync` calls. `on-workflow` adds release on workflow-driven push events. Per-commit push
release is not offered.

**Sync-interlock.** Under `arc.syncInterlock: on-handoff` (the default) or `on-workflow`, handoff invokes
`arc sync`. Under `manual`, the handoff summary reports that sync was skipped and gives the next command.
Sync exchanges stored state first, then handles the branch independently under the push interlock.
See § Handoff-Interior Toggle Pattern.

**Release-wrapper layer.** When invoked, `arc release commit` and `arc release push` provide a
CLI-boundary mechanical authorization layer over the interlock model — the wrapper validates that
configured permission overlaps the wrapper's scope, refuses with a stable exit code when not, and
writes a per-invocation audit entry. Wrapper-internal behavior runs unconditionally on invocation;
`arc.releaseOptedIn` (paired with the harness allowlist) changes harness-prompt behavior at the
calling layer, not the wrapper itself. Whether the wrapper is invoked at a given fire-site is
resolved per route class (`wrapper` vs `raw`) by the releaseRouting layer from `arc.releaseOptedIn`,
`arc.commitInterlock`, `arc.pushInterlock`, and the workflow's class-tag declaration; off-workflow
commits use raw `git` regardless of opt-in. The interlock model itself is unchanged; the wrapper
adds mechanical CLI-boundary enforcement of the same authorization rule. See
[Configurability Architecture Strategy][config-arch] § Session interlocks for the orthogonality
between interlock state (WHEN), wrapper routing (whether to engage the wrapper at a fire-site),
and wrapper-internal authorization (HOW the wrapper validates when engaged).

Resolved wrapper routes are configuration state. Session-init orientation surfaces actionable changes for the
entering checkout and leaves steady configuration in the probe.

**Integration-interlock.** Merge to integration / main requires explicit human approval. Agents must not
infer merge approval from task approval, review completion, passing checks, or general "proceed" language.
On an Errand a person may give it ahead, in words, at an ask that offers it. For ARC, integration means
merge-to-base; downstream production deployment is outside ARC's scope.

**Enforcement failures hold regardless of mode.** Approval releases the work, not the quality gate. Failed
enforcement engages the interlock until the failure is resolved; feedback failures remain part of the report.

### Orthogonal Ceremony

The user invokes handoff independently of the interlock stack. The workflow checks and saves the state it authored,
captures context in the held design unit's meta, and invokes sync when the sync interlock releases it. See
[Session Handoff][session-handoff] for the ceremony and § Handoff-Interior Toggle Pattern for its configuration.

### Configurability Architecture

The configurable interlocks use independent config axes.

**Enum values:**

- `arc.commitInterlock: manual` (default) — commit-interlock engaged by default; user explicitly
  invokes commit.
- `arc.commitInterlock: on-task-approval` — commit-interlock releases on task approval.
- `arc.commitInterlock: on-workflow` — extends `on-task-approval` to commit sites declared by workflows. The
  handoff write and Planning state changes use the store. See § Linear Interlock Stack for wrapper routing.
- `arc.pushInterlock: manual` (default) — push-interlock engaged by default; user explicitly
  invokes push.
- `arc.pushInterlock: on-sync` — push-interlock releases when an `arc sync` event fires
  (per-commit release is not offered).
- `arc.pushInterlock: on-workflow` — adds release on workflow-driven push events.
- `arc.syncInterlock: on-handoff` (default) — handoff invokes `arc sync` as part of the
  handoff ceremony.
- `arc.syncInterlock: manual` — handoff reports that sync was skipped. Invoke `arc sync` explicitly.
- `arc.syncInterlock: on-workflow` — permits workflow-driven sync, including automatic sync at handoff.

### Approval-Signal Architecture

Approval signals release the configurable interlocks. The signal is anchored by an agent-emitted
structured prompt — not parsed from arbitrary user prose.

**Per-interlock prompt variants:**

- `task-interlock` (`arc.commitInterlock: manual`): `Proceed to Task X.Y?`
- `task-interlock` + `commit-interlock` bundled (`on-task-approval`): `Commit and proceed to Task
  X.Y?`
- Boundary-aware variants: `Proceed to Phase N+1, Task N+1.1?` at phase boundaries; `Proceed to
  handoff?` at the end of the design unit.
- `push-interlock` mid-session: requires explicit natural-language invocation ("push this", "push to
  origin"). No structured prompt — push is intent-scoped, not boundary-anchored.

**Affirmative grammar.** First-word affirmatives (`y` / `yes` / `yeah`) release the prompted interlock.
Anything else falls to manual handling. Redirect grammar composes naturally — `y, also <X>` and
`y; <redirect>` both release the interlock and queue the redirect.

The structured prompt scopes affirmation to a specific boundary; no global parser surface is needed for
affirmative tokens in arbitrary user prose. Session-init's orientation summary uses the same shape
(`Awaiting direction — proceed to Next Action?`) — the mental model stays consistent across ARC's
session lifecycle.

### Commit-Interlock Release

`arc.commitInterlock: on-workflow` does everything `on-task-approval` does, and also releases the commits a workflow
declares. Under either, the approval signal that advances the task also releases the commit-interlock. First-word
affirmatives (`y` / `yes` / `yeah`) release the interlock; redirect grammar is preserved (`y, also <X>` /
`y; <redirect>`) and queues the redirect after the commit path completes.

The released commit path follows [arc-commit § Step 2-6][arc-commit-skill]: assess atomicity,
load commit-format methods, stage the single logical change, verify staged diff, and commit with
the required context footer. If the Step 2 complexity criteria identify multiple concerns,
accumulated multi-session work, or ambiguous interleaving, stop at manual-with-prompt instead of
silently invoking prepare-commits. That avoids converting a task-approval signal into a broader
cascade the user did not explicitly sanction.

The `arc-commit` skill remains directly invokable under all interlock settings. It is still the
ad-hoc commit path for non-task work and the recovery path when commit-on-task-approval falls back
to manual-with-prompt.

### Contributor Commit Release Boundary

Contributor-role commit-on-task-approval stages the approved code or documentation change. Project design-unit
records stay under maintainer control, and personal captures and scratch documents are saved in the store.
A contributor without a held design unit uses the `between-work-units` handoff path. The applicable handoff path
follows the checkout's marker and the design unit's stored record. See the [Contributor Brief][contributor-brief].

### Deferred-Review × Commit-Interlock Release

Deferred review safe-accumulates by default under `arc.commitInterlock ∈ {on-task-approval,
on-workflow}`. Within a deferred range, per-task completion still updates the task list and runs
quality gates, but it does not release the commit-interlock after each task. Deferred review
exists because the user is unavailable for per-task approval; committing each task without that
approval would turn the deferral into an unreviewed commit cascade and violate the interlock
model.

Per-task commit release within a deferred range requires explicit opt-in at deferral time, using
language such as "work through 5.2-5.4 with commit on each task approval while I'm away." The
opt-in is scoped to the named deferred range only. Ambiguous phrasing falls back to safe-accumulate.

When safe-accumulated work returns for review, report the completed range as a coherent batch and
surface the accumulated diff for approval. The user then chooses the commit boundary: one batch
commit, multiple atomic commits, or iteration before committing.

### Disposition-Approval Release

A review-fix round has one structured gate: the complete-set approval of its finding dispositions. Under
`arc.commitInterlock ∈ {on-task-approval, on-workflow}` that approval releases the commit-interlock for the approved
fixes. A `manual` setting keeps its own stop. The rest of the release depends on the vehicle:

- **A design unit with no private delivery plan, or an Errand.** Before publication, the approval does not release a
  push: the approved fix is committed and read, and its push waits for its release at publication. Once the pull request
  is open, `arc.pushInterlock: on-workflow` releases the fix's push and the approved hosted settlement with the
  approval. The prompt also names what follows the fixes, since the same ask carries it: the read each one gets, the
  next look, and any choice at the ceiling.
- **A stack member.** Under `arc.pushInterlock: on-workflow` the approval also releases the push and the approved hosted
  settlement. The approval prompt names what it releases and never the next pass — for example
  `Approve: 3 fixes → focused verification → commit → push → settle 2 threads?`.

The round reports its result as information rather than as a new gate, and returns to the approver on the conditions in
[DEV-RULES.ARC][dev-rules-arc] § Review-Increment Invariant. Merge stays behind the integration-interlock.

### Push-Timing Reasoning

Before either sync leg, `arc sync` inspects the branch for worktree evidence. After that preflight succeeds, it
pulls and attempts publication of store state, then runs the branch leg. A blocked or failed state publication
can still be followed by a branch push. Report the store pull, store push, and branch outcomes from the sync result.

The branch push releases on a sync event under `arc.pushInterlock: on-sync` or `on-workflow`. Per-commit push
release is unavailable. Store publication follows the configured remote roles and the store's write checks.

### Cascade Reversibility & Rollback

When a single approval triggers multiple operations (commit-on-task-approval; push-on-sync), the cascade
must be reversible. ARC v1 ships protocol-level support — a DEV-RULES rule (see
[DEV-RULES.ARC][dev-rules-arc] § Commit Discipline, _cascade-undo_) requiring agents to present an
undo plan and await explicit confirmation before destructive cascade reversals (resetting commits,
retracting pushes).

**Scope.** Session-local. Manual confirmation. No dedicated skill or log-file infrastructure in v1.
Agent context plus conventional-commit footers cover cascade identification — promotion to a skill
is a candidate future design unit if dogfooding shows demand.

---

## Failure-Mode Recovery

Configurable interlock release creates cascades that can fail after the user has already approved
the boundary. Classify failures by the state they leave behind before choosing a recovery path:

| Mode | Category  | Trigger                                                        | Recovery path                                                             |
| ---- | --------- | -------------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1    | Bad state | Pre-commit hook fails during commit-on-task-approval           | Fix obvious issues; otherwise fall back to manual-with-prompt             |
| 2    | Bad state | Push or merge quality gate fails after an auto-released commit | Apply cascade-undo rule before destructive rollback                       |
| 3    | Transit   | Network failure during sync                                    | Preserve local state, report affected legs, retry when reachable          |
| 4    | Transit   | Some commit or sync operations complete                        | Inspect Git and store outcomes, preserve landed work, resume what remains |
| 5    | Process   | Agent/session crash mid-cascade                                | Run crash-recovery scan; prompt continue or rollback                      |

**Bad-state failures** mean ARC produced or nearly produced local history that may be wrong.
The correct response is repair when obvious, or explicit user choice before rollback/destructive
recovery. The [cascade-undo rule][dev-rules-arc] applies here.

**Transit failures** mean the local state is valid but transport did not complete. Do not roll
back correct local work just because the remote update failed. Surface the state and retry when
the remote path is available.

**Process failures** mean the agent stopped before the workflow could finish or report. Detect
what landed, compare it to the active workflow pointer, and ask whether to continue the cascade
or roll it back.

### Recovery Procedures

**Mode 1 — pre-commit hook fail during commit-on-task-approval.** Detection: `git commit` exits
non-zero while releasing the commit-interlock from process-task-loop approval. If the failure is
obvious and in-scope (formatting, lint, type error), fix and retry the same commit. If the cause
is non-obvious, staged content spans multiple concerns, or the hook failure implies a design
choice, stop and report that commit-on-task-approval fell back to manual-with-prompt. Ask whether
to investigate, revise staging, or defer the commit.

**Mode 2 — quality gate fails after an auto-released commit.** Detection: the push or merge quality gate fails
after a commit produced by commit-on-task-approval. Do not continue to the next task. If the fix is
obvious and local, apply a follow-up fix commit under the same task context. If reverting the
auto-released commit is the proposed remedy, present a cascade-undo plan first: identify commits to
reset or revert, whether anything was pushed, and the exact recovery command shape. Await explicit
confirmation before destructive rollback.

**Mode 3 — network failure during sync.** Preserve local commits, saved records, and pending edits. Inspect
`arc sync --json` for the failing operation and its remedy. A failed initial branch fetch can stop both legs
before they run. When the legs ran, report `state.pull`, `state.push`, and `worktree` independently. Retry sync after
resolving the reported condition. Reconcile a diverged branch, follow the store's conflict remedy, or settle a pending
publisher designation with `arc store remote`, according to the failure.

**Mode 4 — partial commit or sync cascade.** Use Git status, history, and remote evidence for the code operations.
Use the sync result for publication and `arc status` for local store and projection state. Preserve completed
operations, report what remains, and resume the unfinished operation under the approved scope. Follow the cascade-undo
rule if the user chooses rollback.

**Mode 5 — agent crash mid-cascade.** Compare the meta's Next Action and the session-init freshness report with the
store-backed task cursor, projection diagnostics, staged changes, and code history. Git establishes which commits
landed. The task record establishes which tasks closed. A landed commit with an open task calls for recovery of
the approved task close. Follow **Crash Recovery** in [Process Task Loop][process-task-loop] to reconcile pending
edits, task captures, and commit evidence. Surface any mismatch and confirm the recovery direction when needed.

---

## Meta-File Creation Contract

Each design unit has one authoritative meta record keyed to its work-item identity. The checkout projects it as
`meta-<slug>.md` according to the unit's placement and the checkout's view. Use `arc view meta --path` to find its
projected path.

- `arc stub` creates the meta for a backlog item. `arc start` either places the existing record in active Planning
  or creates one for a fresh unit. A spawned Planning checkout starts detached at the base tip. In-place Planning
  keeps the current HEAD. See [Init Design Unit][activate-plan].
- `arc activate` transitions the same record from Planning to Active and links the work branch. See
  [Activate Design Unit][activate-design-unit].

The meta uses one managed field model across phases. The projection renders its core fields in a table and other
fields as bullets. Many unset fields render as `[none]`. Fields such as Candidate, Promotion Receipt, and the
handoff anchors are omitted when absent.

Task List and Design carry artifact filenames. Design can name a pair. ARC resolves companions through the
design unit's stored records and their projection paths. Use `arc view tasks` or `arc view design` to select them.

Session-init derives the phase and workflow from typed lifecycle and delivery facts, the task cursor, and, for
Planning, Current Workflow. The stored Session Type can override discretionary planning or execution intent.
Typed prepublication and integration phases keep their authority.

Lifecycle verbs write managed state. For permitted Markdown edits, `arc save` checks the record version, edit
rights, and record rules. `arc archive` saves the completed placement and the unit's records, including its meta.
Under the default `archive.cadence: with-integration`, integration runs it once the merge is confirmed; under `manual`,
it runs on its own invocation after landing. See [Integrate Design Unit][integrate-plan].

---

## Meta-File Timing

Edit the meta's Markdown at the handoff, lifecycle, or planning-stage ceremony that owns the edit. Its verb or
`arc save` persists the write. At handoff, `arc handoff write` updates Session Context and Next Action, records the
Session Type when supplied, and anchors the snapshot to the store version and Git HEAD it observed. Omitting
Session Type clears the override. `arc sync` publishes saved state. See [DEV-RULES.ARC][dev-rules-arc] § Commit
Discipline.

Task closure has its own store write. A code increment links the relevant commits through `arc task close`, either
following a raw commit or through `arc release commit --close` on an applicable wrapper route. Approved state-only
completions use `arc task close <ids> --state-only`. Save pending task-list edits and follow the
[Prepare Commits][prepare-commits] boundary for staging.

The close verb maintains capture links in the stored meta, tying completion to code history. Session-init uses the
current task cursor for execution and the handoff snapshot for context needed at resume.

---

## User Workspace Directory

The store projects an identity's personal records under `.arc/user/<identity>/` in eligible checkouts.
`INBOX.USER.md` and `WORKING-MEMORY.md` are identity-scoped records. Freeform personal documents can live under
`scratch/` and be saved with `arc save`. Use the paths resolved for the checkout, such as the handoff probe's
working-memory path, because eligible worktrees can project the same record.

Personal records follow the identity across work items through the store. The design-unit meta follows the work
item's placement. Use `arc locus` for the checkout's claim and `arc status` for projection health. See
[State Storage][state-storage] for edit rights, projection, and publication.

---

## SESSION-NOTES

The design unit's meta carries a `## Session Context` section for working context the next session needs, including
decisions, unresolved blockers, and the results of approaches already tried. The section sits with the design unit's
Next Action and the State at Handoff and Commit at Handoff anchors.

`arc handoff write` replaces the section in the held design unit's record. Session-init reads it with the meta and
uses it alongside the task cursor and live checkout evidence. At archival, `arc archive` clears Session Context,
both handoff anchors, and Session Type from the meta. See [Session Handoff][session-handoff] for the writing guide
and § Session State Portability for how the record travels.

---

## Working Memory

`WORKING-MEMORY.md` carries constraints, tradeoffs, and things to watch that matter across design units. Each entry
has an explicit removal trigger. ARC projects the identity's record at `.arc/user/<identity>/WORKING-MEMORY.md`.
Use the working-memory path selected by the session agenda or handoff probe.

**Per-entry shape.** Each entry carries an explicit removal trigger inline:

```markdown
**Short header naming the constraint or tradeoff:**
*Remove when: [explicit trigger condition].*

Body — context, scope, what to watch for or work around.
```

Triggers are concrete observable events (a downstream design unit integrates, a tool lands, a known
workaround becomes obsolete). Vague triggers (`once we figure out X`) defeat the
eviction-on-trigger discipline and let entries accumulate indefinitely.

Propose additions when they arise, at the latest at the next report boundary, and add them on approval. The agenda
loads working memory when available. At handoff, review each entry and remove those whose triggers have fired or
whose information is carried in project state. The remaining entries persist in the identity's record.

- **Session Context** gives the next session a snapshot of the design unit in its meta.
- **INBOX.USER** captures deferred work and drains during housekeep between design units.
- **WORKING-MEMORY** keeps context across design units until its removal trigger is met.

The eviction-trigger convention is what makes WORKING-MEMORY work as persistent context without
accumulating into noise — the trigger is the commitment that keeps the file actionable.

---

## INBOX.USER

`INBOX.USER.md` is the projection of the developer's personal inbox record at `.arc/user/<identity>/INBOX.USER.md`.
Capture Errand-class items in `## Errand` and spec-worthy concerns in `## Work Unit`. Accept captures at any time
and drain them in the housekeep flow between design units.

**The places.** Where an entry is says what has been decided about it:

| Place                | Meaning                                              | Leaves by                                            |
| -------------------- | ---------------------------------------------------- | ---------------------------------------------------- |
| Personal inbox       | Not decided yet                                      | Triage, or starting an Errand from it                |
| Project inbox        | Worth doing; ready, or waiting on something it names | Starting an Errand, joining a design unit, declining |
| Errand queue         | Chosen to run next, by one person                    | Starting the Errand, or taking it off                |
| Errand               | Started; the only claim on the entry                 | Closing or abandoning                                |
| A design unit's list | Part of that unit's design or work                   | Its owner folding, routing or declining it           |

- **Triage** gives each entry of a personal inbox its place. One that its person cannot decide yet stays, with no flag,
  and comes up at the next triage. **Review** asks about a project inbox entry that nobody has answered about for
  `inbox.review_after_days`. Housekeeping does both.
- **The project inbox takes only work that can run as an Errand.** An entry that needs a written design goes to the
  design unit it shapes, or becomes a new one.
- **An entry is ready** when it waits for nothing, or when everything its `_Waits on:_` line names in backticks is over.
  One whose kind is `Decide` needs a decision first and is never ready.
- **The queue claims nothing.** Another person can start an entry that is in your queue.
- **An entry keeps its ID in every place,** so cite it by its ID and not by the inbox it is in.
- **Before someone leaves a project,** they run housekeeping. Only they can triage their personal inbox.

**Labels.** An entry on its way to the project inbox gets a `_Kind:_` (`Fix`, `Improve`, `Find out` or `Decide`), an
`_Area:_` from the project's `inbox.areas`, a `_Waits on:_` line only while it waits, and an opening sentence: one that
says what goes wrong and for whom, as the first paragraph after the fields. Commands write `_Captured by:_`, and
`_Reviewed:_` when a person has answered about the entry. `arc route --to project --template` prints the form.

- **In a wait, put backticks only around what ARC can check:** a date, an entry's ID, or the name of a design unit, a
  cohort or an Errand. A name in backticks that matches nothing open counts as over, so `` `approval` `` would make the
  entry ready. In plain words it makes the entry one to look at.
- **An area that is not on the project's list** is accepted with a warning. With no list, nothing warns.
- **A kind that is not one of the four** is accepted without a warning. Only `Decide`, spelled exactly so, keeps an
  entry from being ready.

**Section structure.**

- **`## Errand`** — errand-class entries (H3 + checkbox + bold title + italic-descriptor sub-bullets). No `WU_Target`.
  May carry an optional `_Remind:_` descriptor (see **Reminder flag** below).
- **`## Work Unit`** — spec-worthy entries that need draft-doc / PRD treatment before scheduling. Each
  carries a top-level ``- _WU_Target:_ `<value>` `` bullet (`<slug>`, `<slug> (planned|provisional)`, or `TBD`)
  naming a candidate for the drain's routing gate to check; an unindented target line that is not a list item names
  nothing. Existence alone does not establish a home; the concern must shape a decision in that design unit's actual
  design.

**Reminder flag.** A `## Errand` entry may carry an optional `_Remind:_` descriptor — a low-friction
"don't let me forget" switch set at capture time, named for its effect rather than an urgency reading.
When set, session-init surfaces the capture as an advisory orientation line after a delay. It renders as
an italic descriptor bullet like the entry's others, but a _parsed_ field marks itself by
backtick-delimiting its value: the `_Remind:_` key stays bare-italic and its value (`true`) is a code
span — the backticks signalling data the sweep reads, not prose. It is boolean (default `false`) and
renders only when `true`; the parser reads its absence as `false` — the same render rule `WU_Target`
follows, where a managed field appears only at its non-default value. Flagged entries carry a
tool-stamped `_Created:_` date descriptor (value backtick-delimited) as the aging anchor;
`inbox.remind_after_days` (default 1) sets the delay before the first nudge (never the same day), and the nudge is
rate-limited to once per calendar day until a housekeep drain clears the entry. The reminder is
personal-`INBOX.USER`-only — the shared `INBOX.PROJECT` permits the same field grammar but is never nudged (it has no
singular owner). How `arc-inbox` constructs the field and stamps the date lives with that skill; this surface documents
the grammar and the behavior.

**Lifecycle.** Writes accepted any time (the live-capture role). The drain fires at the housekeep flow between design
units, _not_ at the integration ceremony, and is complete when every entry has been asked about or placed, not when the
file is empty. Where decided work goes depends on the PM mode:

- **`pm.mode: arc-in-git` or `none`** — an Errand-shaped entry worth doing goes to the project inbox. A concern that
  needs a design unit goes to an existing one's list or a new stub; `WU_Target` is a candidate, and there is no shared
  design-unit inbox. A session that has already decided with its person may add an entry to the project inbox directly.
  See `strategy-planning-module.md` § Inbox Family for the entry's shape and the write rules.
- **`pm.mode: external`** — decided work goes to the external tracker, by the project's integration model. See
  `03_configure-external-integration.md` § Step 2: Set Up Capture Routing. After a change to this mode, entries already
  in the project inbox stay usable until they are started, moved or declined, and nothing new joins them, except that an
  abandoned Errand returns its entry to where it came from. Project entries already queued stay queued, and only
  personal ones join.

**Scope across work items.** The personal inbox persists across work items and branches until drained. `arc save`
persists projection edits, and `arc sync` exchanges saved state for the current identity once this clone has an answer
about publishing it. See § Session State Portability.

---

## Handoff-Interior Toggle Pattern

The sync interlock controls when the handoff workflow invokes `arc sync`. The push interlock controls release of
the branch push within sync. Both are per-developer Git config keys, as are `arc.commitInterlock` and
`arc.releaseOptedIn`. See the [Configurability Architecture Strategy][config-arch] § Session interlocks.

- `arc.syncInterlock: on-handoff` or `on-workflow` invokes sync from handoff. `manual` leaves sync for an explicit
  invocation.
- When sync runs, `arc.pushInterlock: on-sync` or `on-workflow` permits the branch leg to push when branch evidence
  and gates allow it. `manual` leaves branch push for an explicit invocation.
- An explicit `arc sync` supplies the sync event mid-session. The same branch policy applies. The store exchange
  follows the state remote roles whether or not the branch push is released.

The handoff workflow reads `syncInterlock` and the current checkout evidence from
`arc status --session-handoff --json`. It reports the outcomes supplied by sync. Within sync, the state leg runs
before the branch leg. See § Push-Timing Reasoning for that boundary and § Session State Portability for store
settings and publication.

---

## Context Monitoring

Context monitoring is a shared responsibility between user and agent.

**The user is the primary monitor.** Users have persistent visibility into context usage through
platform-provided indicators — status bars, on-demand commands, threshold warnings. The user
decides whether context pressure has arrived at a natural boundary or between boundaries. At a
natural boundary, hand off, clear the harness conversation if needed, and re-enter through
session-init for a clean episodic baseline. Between natural boundaries, recover when available;
otherwise hand off and re-init.

**What counts as a natural boundary.** Two kinds recur, and both read off work state rather than a
context estimate:

- **Mode transitions** — design to implementation, investigation to fix, planning to execution.
  Analysis context carried forward crowds the window without serving the new work.
- **Structural boundaries** — phase or work item completion, clean commit points. A fresh session
  starts with focused context even when the current session has headroom.

**The agent is the secondary safety net.** Harness-level files (e.g., `CLAUDE.md`, `AGENTS.md`)
may define threshold-based check-in behavior — "at ~150k tokens, stop and ask." This catches
cases where the user isn't monitoring, but it's imprecise: agents assess their own token usage
approximately, and the check-in interrupts workflow. When the fallback fires, use the same fork:
handoff at a natural boundary; otherwise recover when available, or hand off and re-init when not.

**Monitoring thresholds:**

- General development: monitor from ~70% utilization, look for a boundary by ~75-80%
- Complex reasoning: consider the boundary-vs-pressure fork earlier, around ~60-70%
- Light tasks: can tolerate up to ~85%
- Large windows (500K+): same proportional thresholds apply

---

## Auto-Compaction

ARC treats compaction as a recoverable discontinuity, not a black box to disable. A harness
compaction rewrites the conversation history; ARC recovery rehydrates the procedural/semantic
context from live project state and the latest compaction seed, then verifies the recovered ARC
state. The compacted harness summary may preserve the conversational work leaf for the agent to
resume from, but ARC recovery does not standardize, inspect, or trust that summary as recovery
state.

Two reset paths matter:

- **`clear`** is an intentional harness reset. Use it after handoff at a natural boundary when
  the next session benefits from a clean episodic baseline, then re-enter through session-init.
- **`compact`** (manual or automatic) is a within-session discontinuity. Recover with
  `session-recover` or the `arc-recover` fallback, then continue inside the same ARC session.

For supported harnesses, install the opt-in compaction-recovery hook recipe during [initial setup][setup-workflow]. The
hooks write a machine-local seed before compaction and inject the recovery requirement after a `compact` event —
immediately on Claude Code, and at the first tool-or-prompt boundary after compaction on Codex, where a session-scoped
pending marker carries the requirement until recovery clears it. On Claude Code the post-compaction hook first writes
the seed again: compaction can begin well before the `compact` event, and the resumed context includes the work done in
between, so the baseline should too. It also holds the session's tools, all but file reads and searches, until the
session sends the recovery audit, whatever the audit then reports. The hold never reaches a subagent, and it ends by
itself after five refused calls. On Codex the tool and user-prompt channels share an atomic per-marker claim, so
each pending marker's requirement is injected exactly once — no duplicate fires across parallel tool calls or the two
channels — and the injection brackets the recovery window with `PENDING`/`COMPLETE` banners. `clear` remains
deliberately unhooked for recovery; Codex may run a cleanup-only clear hook to remove a stale pending marker. If hooks
are not installed, run the manual fallback when compaction erases ARC operating context.

Recovery restores ARC's operating context. It does not reload on-demand context that was pulled
mid-task before compaction. The recovery load set is ARC-owned context only; repository-root harness
instruction files such as `AGENTS.md` and `CLAUDE.md` remain the harness baseline, not ARC recovery
entries. ARC recovery does not add sibling harness instruction files to that load set; projects that
want shared guidance should make each harness file reference the shared source explicitly. Reload
on-demand material through its normal trigger when resumed work needs it again. Understand your
platform's compaction behavior — when it triggers, what it preserves, how it signals — so the
boundary-vs-pressure fork stays deliberate.

---

## Session State Portability

ARC keeps session state under `refs/arc/*` in the store. Eligible checkouts project the records into ignored,
untracked files under `.arc/`. The design unit's handoff lives in its meta. `arc save` persists pending projection
edits, and `arc sync` exchanges saved state before the branch leg. At session entry, ARC can pull state according
to the remote-sync setting and refresh the projected records. See [State Storage][state-storage] for remote roles,
merge rules, write checks, and conflict remedies.

### Scope

Store exchange includes project records and the current identity's personal records and claims. Design-unit records
include the meta, task list, specs, notes, and inbound list. `arc status --project` renders project status from the
store. Personal records include the inbox, working memory, and saved scratch documents. Each checkout projects
the records it is eligible to see. The identity's own records and claims publish once this clone has an answer for the
state remote's address, as [State Storage][state-storage] describes. A handoff's sync can't ask, so its summary names
the records it left out and the command that answers.

The release-wrapper setup marker and audit log under `.arc/user/<identity>/.internal/` are machine-local.
Follow the per-machine setup in the [Interlock Release Wrappers Strategy][interlock-release-wrappers].

---

[session-loop]: ../../../system/workflows/arc/session-lifecycle/session-loop.md
[session-init]: ../../../system/workflows/arc/session-lifecycle/session-init.md
[session-handoff]: ../../../system/workflows/arc/session-lifecycle/session-handoff.md
[setup-workflow]: ../../../system/workflows/arc/initial-setup/01_verify-and-configure.md
[activate-plan]: ../../../system/workflows/arc/design-unit-lifecycle/planning/init-design-unit.md
[activate-design-unit]: ../../../system/workflows/arc/design-unit-lifecycle/activate-design-unit.md
[integrate-plan]: ../../../system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md
[strategy-index]: ../STRATEGY-INDEX.md
[workflow-authoring]: strategy-workflow-authoring.md
[config-arch]: strategy-configurability-architecture.md
[interlock-release-wrappers]: strategy-interlock-release-wrappers.md
[dev-rules-arc]: ../../../system/rules/DEV-RULES.ARC.md
[dev-rules-project]: ../../../system/rules/DEV-RULES.PROJECT.md
[prepare-commits]: ../../../system/workflows/arc/supplemental/prepare-commits.md
[arc-commit-skill]: ../../../system/.internal/skills/arc-commit/SKILL.md
[contributor-brief]: ../../agent-briefs/AGENT-BRIEF.CONTRIBUTOR.md
[process-task-loop]: ../../../system/workflows/arc/process-task-loop.md
[state-storage]: strategy-state-storage.md
