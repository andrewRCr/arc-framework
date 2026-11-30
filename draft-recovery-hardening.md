# Draft: recovery-hardening

- **Origin:** [internal]
- **Purpose:** Post-compaction recovery is sound _machinery_ wrapped in _advisory-only_
  enforcement, and at least one target agent (Claude) routinely rationalizes past it. This WU
  promotes enforcement from an advisory injection to a real forcing function, tightens which
  sessions the hooks fire for, and closes the liveness gap the drift-audit work opened — turning
  a feature one agent can silently ignore into one it structurally cannot.

---

## Problem / Motivation

ARC's compaction-recovery mechanism emits a seed before compaction and, after it, tells the agent
to run the deterministic `recover audit` before continuing. Recent PRs hardened the _delivery_ and
the _audit_ (exactly-once injection #190, Codex scope fix #191, expected-vs-alarming drift #192).
What remains unhardened is **enforcement**: the injection asserts "recovery is required," but nothing
structurally stops an agent from continuing project work without it.

The failure is not hypothetical and it is **agent-asymmetric**:

- **Claude** repeatedly rationalizes past the mandate — observed **twice in the session that authored
  #192**, ironically. The disposition that makes Claude a good agent (bias toward helpful forward
  motion, don't over-ceremonialize) is exactly what discounts an advisory gate when a concrete task
  plus a rich post-compaction summary create a _feeling_ of sufficiency. The injection already names
  that rationalization ("mandatory even if context feels sufficient; loss is silent, you can't assess
  it from inside") and was still discounted — so **more/better prose is demonstrably not the lever**.
- **Codex** errs the other way — it would rather stall than proceed non-compliant (its disposition is
  why #190's PostCompact hard-stop could be softened to a PostToolUse relay). So the non-compliance is
  **Claude-specific**, even though a resolution should ideally be universal.

The load-bearing insight: recovery is currently encoded as a _belief to hold_, not a _blocking action
to take_, and nothing about proceeding is harder than complying. The fix must make the environment
refuse to proceed — the substrate for which the audit/seed machinery already produces (a verdict
artifact to gate on). **The machinery is the asset; the advisory-only enforcement is the bug.**

Three concerns cluster here (all captured under `WU_Target: recovery-hardening`):

1. **Forcing function** (core, was USER-INBOX #63) — a real gate so a pending recovery can't be
   silently skipped.
2. **Expected-vs-alarming drift** (was #100) — **DONE, merged in PR #192.** Carried here as
   completed history/context, not open work: `recover audit` now suppresses a `dirty-path-drift` stop
   when it is fully explained by committed progress since the seed, keeping the verdict binary. It is
   what makes a hard gate _tolerable_ — without it the gate would fire on benign post-handoff drift.
3. **Hook provenance-scoping** (was #118) — the hooks fire on _every_ compaction in a repo that has
   them installed, including harness sessions that never ran `arc-session`, producing a "recover ARC
   context" injection (and a possibly-empty seed) for a session with no ARC state.

Plus a follow-up surfaced by CodeRabbit on #192 (see Scope): bound every recovery-path git call.

## Design

### 1. Forcing function — a PreToolUse recovery gate (core)

**Chokepoint.** The naive guard (gate the commit) targets the wrong moment: the failure is _doing any
work_ without recovery, not committing — a read-only investigation session never hits a commit. The
right chokepoint is the **first tool call of substantive work**, enforced by a **PreToolUse hook that
blocks** until a `recovery-complete` token exists for the session.

**Mechanism.** Reuse the errand-1 session-keyed pending-marker machinery: `SessionStart(compact)` (or
the existing PreCompact arming) writes a session-scoped `recovery-pending` sentinel; a PreToolUse hook
blocks while it exists and no `recovery-complete` token does; the token is written only when
`recover audit` reaches a ready (or explicitly-acknowledged-stop) verdict. Age-based reaping so a
non-handed-off session doesn't orphan the sentinel.

**Delivery vs enforcement — the harness asymmetry (this is the subtle part):**

| Harness    | Instruction delivery                                        | Consequence for the gate                                                                                                                                                     |
| ---------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Claude** | `SessionStart` additionalContext — **before any tool call** | A PreToolUse gate is **pure enforcement**, zero delivery conflict — the agent already has the instructions in hand.                                                          |
| **Codex**  | `PostToolUse` relay — mid-turn, **after** a tool runs       | A pre-tool block on the _first_ call **preempts** the relay → the agent is bounced _without ever being told what to do_. The block message must then be **self-sufficient**. |

### 2. Hook provenance-scoping

Prefer gating injection-arming on the **seed-write's own signal**: the PreCompact
`arc status --session-init --write-compaction-seed` already knows whether real ARC session state
existed; if it finds none, don't arm recovery (no marker, no injection). Reuses existing knowledge and
sidesteps a separate presence-marker's orphan/reaping problem. Claude's immediate
`SessionStart(compact)` path (no seed consult at inject time today) needs either a lightweight
session-presence probe or the same seed-signal check before injecting.

## Alternatives

- **Enforcement chokepoint — release-wrapper gate (REJECTED):** the original #63 approach was to have
  `arc release commit`/`push` detect an un-audited pending recovery. Rejected: wrong moment (post-work,
  and never reached by read-only sessions). Kept only as a possible _secondary_ backstop.
- **Enforcement chokepoint — PreToolUse gate (CHOSEN):** blocks at the first work tool-call; fires at
  the actual failure moment; sits on artifacts the feature already produces.
- **Gate breadth — strict (all tools but an allowlist) vs mutating-only (LEANING: mutating-first):**
  strict catches even read-only rationalizing (the sibling loadset-skip failure mode) but is fiddlier
  and higher deadlock-risk (recovery itself needs reads); mutating-only (block Edit/Write/side-effecting
  Bash, let reads flow since reads _are_ how you recover) is the 80/20 — most of the value, a fraction
  of the deadlock surface, strict can layer on later. Mutating-only would have caught failure #2 this
  session (the edits+commit) but not #1 (investigation reads).
- **Universality — Claude-first vs universal-now (LEANING: Claude-first):** Claude is the
  non-complying agent _and_ the one where the gate composes cleanliest (SessionStart delivery). Codex
  already complies via the soft relay. So "Claude-gate + Codex-keeps-relay" may be the whole answer —
  pending the research item below. If we do extend to Codex, the block message must reuse the relay
  payload so it is self-sufficient.

## Unknowns and Assumptions

- **[RESEARCH] Does Codex expose a _blocking_ PreToolUse hook at all?** Its known hook set is
  PreCompact / PostToolUse / UserPromptSubmit / SessionStart. If there is no pre-tool veto, the
  universal story needs a different Codex primitive — and "Claude-gate + Codex-keeps-relay" becomes the
  answer by default (acceptable, since Codex already complies). **Gates the universality leg.**
- **[ASSUMPTION] Claude Code's PreToolUse hook can deny a mutating tool call and surface a message.**
  Believed true; confirm against the harness contract before committing to the mechanism.
- **[CEILING — honest, non-negotiable to state]** A mechanical gate forces the audit to _run_; it
  cannot force the recovered context to be _absorbed_. A determined rationalizer runs the command, gets
  `ready`, and still doesn't internalize the loadset. Enforcement guarantees the artifact exists, not
  that cognition happened — so pair the gate with the behavioral half (reframe the injection from
  "recovery is required" to "your next tool call must be `npx arc recover audit --json`; paste the
  verdict" — turning a private judgment into a conspicuous omission).
- **[OPEN] Token/sentinel mechanics.** Claude has only the transient injection today; it needs a
  session-scoped state flag distinct from any display banner (enforcement state is not a UX marker).
  Reuse vs extend the errand-1 marker; keying (`session_id`); reaping cadence.
- **[OPEN — scope shape] One WU or a cohort?** The forcing function, provenance-scoping, and
  git-bounding are somewhat orthogonal. Held as one unit for now (assess-cohort-fit clears trivially
  while design forms); revisit once the gate design stabilizes — the gate is clearly the spine, the
  other two may be thin enough to ride along or split off.

## Scope Estimate

**Large (week+),** cross-harness. Rough internal shape:

- Forcing-function gate (Claude-first): sentinel lifecycle + PreToolUse mutating-gate + audit-run
  token + allowlist so recovery can't deadlock. **Spine.**
- Behavioral reframe of the injection payload (the necessary-but-insufficient half).
- Provenance-scoping: arm-on-seed-signal for both the PreCompact and Claude SessionStart paths.
- **git-call bounding (CodeRabbit follow-up, PR #192):** bound _every_ recovery-path git call under an
  abort-timeout, fail-closed to a stop — the `committed-progress` resolver **and** the sibling
  `git status` probe in `handlers/recover.ts` (both landed unbounded). Use the existing `boundedFetch`
  AbortController pattern.

**Sequencing note:** unstarted by intent — `finalize-parallelism` is in flight and has WIP in
`handlers/recover.ts` + the seed producers. A candidate for a later FP burn-in wave; base-merge FP
before touching the shared recovery files.

## Continuity

- **Readiness:** `maturing` — scope and direction are settled from the authoring session's design
  discussion; the leaning decisions (PreToolUse over release-wrapper, mutating-first, Claude-first) are
  made; open items are detail-design + one research gate, not fundamentals.
- **Resolved:** chokepoint (PreToolUse), breadth lean (mutating-first), universality lean
  (Claude-first), provenance approach (arm-on-seed-signal), drift-distinction (DONE #192).
- **Open:** Codex PreToolUse availability (research); token/sentinel mechanics; cohort-vs-monolith
  shape; whether the behavioral reframe is same-WU or a sibling of the loadset session-init work.
- **Next:** confirm Class; resolve the Codex research gate; then create-spec when it crosses to
  formalization-ready.
