# Inbound

## Inbound

### `[ ]` **Bind compaction recovery to the live directed-worktree locus**
- _Created:_ `2026-08-20`
- _Id:_ `60704fdf`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-08-20); observed during nested directed-worktree
  recovery on 2026-08-13 and reproduced on 2026-08-20.
- _Concern:_ Codex PreCompact can write its seed and marker under the harness-root checkout while directed commands
  execute in another registered checkout. Recovery then reads the wrong seed; marker clearing can independently
  rebind to invocation cwd and reject the marker-owning root.
- _Fold-in:_ preserve same-checkout behavior and bind seed emission, marker ownership, audit discovery, and clear
  composition to one ephemeral harness-session locus. Cover parent WU plus spawned Errand, expiry, teardown, and a
  clear refusal if an exact binding cannot be established; do not mint a canonical locus store.

- _Folded in:_ the Claude Code side, observed at the housekeep drain (2026-10-09) while planning two concurrent Errand
  sessions. Claude Code's PreCompact and compact `SessionStart` hooks run in `CLAUDE_PROJECT_DIR`, the directory
  the session launched in, and the seed path is that checkout's `.arc/user/<id>/.internal/compaction-seed.json`
  (`resolveCompactionSeedPath`). A session launched in the primary therefore seeds the primary's frame even while
  it works in a spawned Errand worktree; Codex instead resolves the checkout of its latest command
  (`resolveCodexExecutionCheckout`). With a second session executing in the primary, both write one seed file, and
  either session's recovery can rehydrate the other's Errand. Bind the Claude seed to the working checkout too.

- _Recurred (2026-10-20, twice in one session):_ a single Claude session launched in the primary compacted while its
  Errand ran in a spawned worktree, first in Errand `disposition-report-trim`, then in `integration-friction-evidence`.
  Each audit came back `ready` with `recoveryFrame.kind: "none"` for the primary, and `session-recover` § 4 says to
  stop when the summary then claims an open transient. Nothing disagreed: the report's own `derivedLocusState.roster`
  listed the Errand as an open transient in its spawned checkout, but the frame is derived for the seed's checkout
  alone, and § 4 compares the summary against that frame. Recovery resumed each time on a hand reading of the roster,
  the cross-check the audit should make itself.

### `[ ]` **Key the Claude Code compaction seed to its session through `CLAUDE_CODE_SESSION_ID`**

- _Shapes:_ `"Bind compaction recovery to the live directed-worktree locus" — the binding key for its Claude Code fold-in.`
- _Created:_ `2026-10-11`
- _Id:_ `1e04b42f`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: recovery-hardening`), housekeep drain (2026-10-11).

- _Observation:_ Claude Code exports `CLAUDE_CODE_SESSION_ID` into every Bash tool command's environment, and its value
  is the session's transcript ID, which hooks receive as `session_id` (observed 2026-10-09). A directed command that
  enters a checkout — `arc errand open`, `arc start`, a recovery audit — can therefore record which checkout the
  session works in, keyed by session, and PreCompact can resolve that binding from its payload instead of seeding
  `CLAUDE_PROJECT_DIR`. Codex's approach does not transfer: Claude Code resets the shell's working directory to the
  project directory when a command leaves it, so the latest command's directory is not evidence of the working
  checkout.

- _Approach:_ record the binding at the directed-entry verbs, which already know the allocated checkout, and resolve
  it in the Claude PreCompact and compact `SessionStart` consumers; keep the existing refusal when no exact binding
  exists. Subagents share the parent's `session_id`, so a subagent's directed command must not rebind its parent's
  seed.

- _Drain note (2026-10-11):_ partly duplicates that entry; integrate it as that entry's Claude Code binding key
  rather than as a separate concern.

- _Captured during:_ `review-risk-criteria` Errand, 2026-10-09, while planning two concurrent Errand sessions in one
  primary.

### `[ ]` **Reconcile provably self-produced post-seed drift without weakening recovery**
- _Created:_ `2026-08-20`
- _Id:_ `4bcecc0b`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-08-20); captured during a live RED/GREEN marker race.
- _Concern:_ a seed emitted between a test-first RED edit and its GREEN source edit can stop on one added dirty path
  even when the live transcript proves that exact monotonic post-seed mutation and every branch, HEAD, locus,
  load-set, and task-cursor dimension still matches.
- _Fold-in:_ define a narrowly bound reconciled-self-produced result over the exact seed, HEAD, expected/actual path
  sets, and live diff identity. Preserve stops for unknown edits, removed seed paths, reversions, overlapping
  ownership, multiple reasons, or any topology/cursor mismatch; always run the full audit and rehydrate first.
- _Pulled forward:_ the `recovery-additive-drift` Errand (2026-10-14) explains dirty-path drift that only adds
  files, when every seed-dirty file stayed dirty or was committed and the dirty-state probe agrees, and has
  recovery name and read the added files before resuming. It was Owner-directed after a delegated overnight
  `seam-lifecycle` run stopped for six hours on three files its own agents wrote. Added files are therefore no
  longer unknown edits to stop on; removed seed paths, reversions, probe contradictions, and every other
  dimension still stop.

### `[ ]` **Reframe recovery hardening after durable locus retirement**
- _Created:_ `2026-08-10`
- _Id:_ `9abf8863`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: recovery-hardening`), housekeep drain (2026-08-10).
- _Concern:_ the draft assumes a durable live locus can arbitrate seed/marker disagreement. That substrate is gone;
  narrow recovery to safely clearing markers and seeds when their checkout moved or was torn down, grounded in the
  freshly derived checkout frame with no replacement record, lease, liveness gate, or trust bypass.

### `[ ]` **Harden the seed-to-recovery-marker handoff against silent loss**
- _Created:_ `2026-07-14`
- _Id:_ `f2bcdd36`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-14); captured after automatic Codex
  compaction during `notes-export-replay-ordering` planning.
- _Concern:_ the compaction seed updated immediately before compaction, but the first post-compaction tool
  boundary received no pending recovery envelope and no marker or claim survived. A controlled PreCompact run
  proved the configured marker writer works; the unresolved window is seed emission → marker persistence or an
  immediate cleanup-only `SessionStart(clear)` sweep.
- _Approach:_ make seed success, marker write, claim, and cleanup durably distinguishable; reproduce automatic
  event ordering; prevent a compaction from sweeping its own pending marker; and make seed success without a
  recoverable marker fail visibly or self-heal at the next recovery channel.
- _Disposition:_ keep in this load-bearing recovery WU. The investigation and durable evidence cross the Errand
  floor even though the current FP session would benefit from the result.

### `[ ]` **Close the Codex no-tool post-compaction recovery gap**
- _Created:_ `2026-07-13`
- _Id:_ `074e03e0`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-13); reproduced during
  `reviewed-lane-review-gate` task-generation audit.
- _Concern:_ `PreCompact` wrote the seed and marker, but a tool-free compacted response ran before recovery; only
  the next `UserPromptSubmit` claimed the marker. Require instruction delivery or a self-sufficient block before
  any substantive post-compaction response, within Codex's actual hook primitives, while preserving exactly-once
  claim and fail-closed audit behavior.

### `[ ]` **Reckon with the worktree-local compaction seed (FP 2.6.e)**
- _Created:_ `2026-07-07`
- _Id:_ `fa4a86b2`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: recovery-hardening`), housekeep drain (2026-07-07); captured
  during `finalize-parallelism` Task 2.6.e (worktree-local seed re-bind), 2026-07-05.
- _Concern:_ FP Task 2.6.e re-bound the compaction-recovery seed **worktree-local** (per-session):
  `resolveCompactionSeedPath` now roots at the active checkout (`cwd/.arc/user/{id}/.internal/compaction-seed.json`), no
  longer accepts an identity-global root, and resolves symmetrically on emit (`status --write-compaction-seed`) and
  audit (`recover`). This WU's draft was written before this and shares the same files (`handlers/recover.ts` + the seed
  producers).
- _Implications (prerequisite, not conflict):_
    - The hard forcing-gate is only safe under concurrency _because_ the seed is now per-worktree. Pre-2.6.e, a
      shared identity-global seed let a sibling worktree's compaction clobber this one's, so `recover audit` could
      gate on another worktree's state. Worktree-locality makes the verdict reflect the current worktree's own seed.
    - `arm-on-seed-signal` (the leaning provenance approach) is unaffected — it reads the seed-write's per-invocation
      signal, emitted in the current worktree regardless of path.
    - The open `SessionStart(compact)` seed-consult alternative: if it resolves the seed _by path_ at inject time, it
      must use the worktree-local (`cwd`) path via `resolveCompactionSeedPath`, not a primary/identity-global one.
    - git-call bounding (PR #192 follow-up) still lands in `handlers/recover.ts`; the 2.6.e edit there is small (one
      dropped arg). Base-merge FP first; the substantive change to expect is the seed path relocation +
      `resolveCompactionSeedPath` signature.

### `[ ]` **Distinguish committed task-cursor advancement for fresh verifiers**
- _Created:_ `2026-07-10`
- _Id:_ `4ac959a0`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: recovery-hardening`), housekeep drain
  (2026-07-10); reproduced by the `notes-export-state-coherence` verification pass.
- _Concern:_ a fresh verifier can inherit a seed anchored to the prior implementation task; recovery correctly
  explains the worktree delta as committed progress but still emits an unconditional `task-cursor-mismatch`
  stop after the task list has advanced monotonically.
- _Fold-in:_ settle whether committed-progress explanation covers monotonic cursor advance or the verification
  fire point must emit a fresh verifier-local seed. Preserve fail-closed behavior for uncommitted, reordered, or
  otherwise unexplained drift and add a spawned-verifier regression. Coordinate the handoff contract with
  `execution-delegation-doctrine`.
- _FP boundary:_ Phase 9 should refresh/preflight the worktree-local seed before its adversarial verifier; a
  repeated false stop becomes an FP Phase 7 blocker rather than a deferred surprise.

### `[ ]` **Calibrate recovery-audit stop sensitivity — it gates the forcing function, not just ergonomics**
- _Created:_ `2026-07-26`
- _Id:_ `2be22acd`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-26).

- _Observation:_ field report (2026-07-23, heavy Codex auto-compact use): roughly **one compaction in ten** stops
  on a condition the agent itself identifies as expected and benign — it says so, then dutifully stops. `#192`
  addressed one instance (`dirty-path-drift` suppressed when fully explained by committed progress); the residual
  rate says the job is unfinished. The likely concentration is `task-cursor-mismatch`, which this WU's buffer item
  4 already covers for monotonic advance and which `session-recover.md` § 2 hard-codes as "an unconditional stop."

- _Approach:_ the structural gap is that `RecoveryAuditStopKind` is a flat 14-kind enum
  (`git-status-failed`, `head-lineage-mismatch`, `head-unresolved`, `identity-missing`, `load-set-{unresolved,drift}`,
  `seed-{invalid,missing,unreadable}`, `dirty-path-drift`, `task-cursor-{missing,unresolved,malformed,mismatch}`,
  `planning-workflow-uncertain`) where any non-empty list means `stop`. No severity, no expected tier, no
  proceed-with-awareness — so there is nowhere to put "real, expected, non-blocking," which is exactly what the
  agent articulates before stopping. Cheap first step: record **which reason fires** on the next several stops,
  turning "roughly 1 in 10" into a targetable distribution before designing the tier.

- _Why it is this WU's, and why it sequences early:_ today a false stop is an overridable nuisance. Under this
  WU's forcing function — a PreToolUse hook blocking until a `recovery-complete` token exists — the same rate
  becomes a **one-in-ten hard block on a benign resume**. The draft already anticipates this ("what makes a hard
  gate _tolerable_ — without it the gate would fire on benign post-handoff drift"); the field data says the
  tolerance precondition is not yet met. Calibration is a gate on the spine shipping, not an adjacent nicety.

- _Captured during:_ `recovery-load-scoping` grooming (2026-07-23), while settling the load-set drift comparator
  from source. That WU adds no new drift axis and stays out of calibration.

### `[ ]` **Make compaction recovery survive authorized locus changes and worktree teardown**
- _Created:_ `2026-07-26`
- _Id:_ `5a2b39e4`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-26).

- _Observation:_ A post-compaction recovery boundary arrived after the originating work unit had merged and its
  worktree had become a teardown husk. Three authorities disagreed: the pending marker path named the old
  `review-gate-right-sizing` husk, the recovery seed expected an still earlier
  `fix/document-coupling-audit-command` branch and dirty path, and the live session was the
  `chore/activate-arc-clearance` Errand in the primary worktree. The audit correctly stopped on branch and dirty
  path drift, but after an explicit decision to trust the live locus, the mandated clear command still derived
  its hook root from the current checkout and rejected the old marker path as invalid. Clearing succeeded only
  by invoking the helper from the marker-owning husk.

- _Approach:_ Define recovery authority when a session legitimately moves loci or its originating worktree is
  torn down. Provide a sanctioned rebind or acknowledgement path after an explicit live-locus decision, and make
  marker clearing validate repository/worktree identity without requiring execution from an obsolete husk.
  Exercise the three-way seed/marker/live-locus mismatch across merge, teardown, and Errand continuation while
  preserving fail-closed behavior for unexplained drift.

- _Files:_ compaction seed and Codex recovery-marker ownership, `session-recover.md`, marker-clear validation, and
  transition-focused recovery tests.

- _Captured during:_ post-merge `arc-cleared` activation after `review-gate-right-sizing` teardown (2026-07-25).

### `[ ]` **Model intentional unmerged-index state as a resumable recovery frame**
- _Created:_ `2026-09-07`
- _Id:_ `e1d63a62`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: recovery-hardening`), housekeep drain (2026-09-07);
  captured during `delivery-native-stack-composition` dogfooding.
- _Concern:_ a typed diagnostic can distinguish intentional merge composition from generic dirtiness now, but
  safe resumption needs durable evidence for the exact merge/index operation and its allowed continuation.
- _Fold-in:_ define the narrow resumable frame and fail closed for unrelated or ambiguous unmerged entries; do not
  weaken ordinary dirty-path or conflict detection.

### `[ ]` **Preserve Owner-directed continuation after a failed recovery audit**
- _Created:_ `2026-09-12`
- _Id:_ `6f487f6d`

- _Routed from:_ live `test-suite-right-sizing` recovery friction, 2026-09-12.
- _Concern:_ a forcing gate that treats every audit stop as a prohibition on all further action would let ARC
  override an explicit project or work-unit Owner decision, including a bounded repair or fresh-session re-entry.
  The audit's failed verdict must remain true, but it is not authority over the Owner's next action.
- _Fold-in:_ define an explicit, auditable Owner-acknowledgement path issued after the structured stop is disclosed,
  for a named continuation under higher-priority harness constraints. Keep a stopped audit, an authorized
  continuation, and a ready/recovered context distinct; never clear the pending marker or claim a ready audit
  merely because the Owner chose to proceed.

### `[ ]` **Stop coercing a failed worktreeIdentity probe to primary**
- _Created:_ `2026-09-19`
- _Id:_ `cc6156a5`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-09-19).

- _Observation:_ two layers both impersonate primary on failure. `resolveWorktreeIdentity` itself returns
  `{ kind: "primary" }` when git-dir reads fail, with the comment "the safe default is surface nothing rather
  than a misleading worktree line" (`worktree-identity.ts`). `runSessionInitStatus` then coerces a thrown
  identity probe the same way (`111d3a434f`, 2026-05-25). "Surface nothing" meant "don't invent a linked path";
  the effect is fail-open: roster, sweep, and other primary-gated surfaces still run. This errand had to require
  a successful primary probe before inbox/reminder/compaction/nudge. Frontline on the fix head then found the
  schema still treats the coerced `{ kind: "primary" }` as a resolved primary, so those slots would be required
  on the envelope even when runtime omitted them.

- _Approach:_ decide whether unresolved identity should stay unresolved (omit primary-only surfaces) instead
  of impersonating primary. If the coerce stays, document why fail-open-to-primary is the intended degrade,
  and make the envelope presence contract match — do not require inbox/errandSweep from a fallback identity.

- _Files:_ `packages/arc-framework/src/lib/git/worktree-identity.ts`,
  `packages/arc-framework/src/commands/status/run.ts`, `packages/arc-framework/src/commands/status/schema.ts`.

- _Captured during:_ `localize-session-init-attention` frontline review, 2026-09-17.

### `[ ]` **Re-assert post-compaction recovery on Claude Code until it is discharged**
- _WU_Target:_ `recovery-hardening`
- _Created:_ `2026-09-19`
- _Id:_ `242e3c13`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-19).


- _Observation:_ this WU's stated purpose — recovery is sound machinery wrapped in advisory-only enforcement that
  Claude routinely rationalizes past — now has a measured instance. Across one Claude Code session the PreCompact
  and SessionStart hooks fired on 6 of 6 compactions with no mechanical failure, and the recovery audit ran after
  only 4. Both misses share one signature: the compaction landed mid-task with the next action already determined
  (subagent results arriving; a typecheck-fix loop in progress), and the pending work carried straight through the
  injection. The four that complied all landed at turn boundaries with nothing already queued.

- _Observation:_ one miss caused a rules violation with an exact chain. `DEV-RULES.PROJECT` loaded at 20:51:32Z as
  the prior recovery's load set; the 22:19:05Z compaction dropped it and its recovery was skipped; a
  backward-compatibility migration reader that `DEV-RULES.PROJECT` § Engineering Standards explicitly forbids was
  authored at 22:24:02Z, five minutes later; a hosted review finding then pushed toward extending it rather than
  questioning it; the rule was reloaded only when the Owner challenged it, and the reader was reverted. Advisory
  enforcement did not fail loudly — it failed silently and stayed failed for two hours.

- _Observation:_ the mechanism is a channel asymmetry, and it is deliberate. Codex wires four channels — PreCompact,
  SessionStart, PostToolUse, UserPromptSubmit — so a pending marker is re-asserted at every tool boundary and every
  prompt until explicitly cleared; skipping recovery there is not sustainable. Claude Code wires only PreCompact and
  SessionStart, and `pre-compact-seed.mjs` suppresses marker writing for `claude-code` on the reasoning that it
  would write markers nothing consumes. The injection is therefore one-shot: when it loses to task momentum nothing
  re-asserts it and no residue is left behind. This is why the same repository appears to recover reliably under one
  harness and unreliably under another when both hooks are firing identically.

- _Approach:_ give Claude Code the forcing function Codex already has, rather than a second enforcement model. Both
  consumer scripts are already harness-agnostic and emit the `additionalContext` shape Claude Code accepts, so the
  work is wiring the two re-assertion channels, lifting the harness suppression once consumers exist, adding the
  cleanup arm, and generalizing the `codex-` naming on the marker module and in `session-recover.md`'s
  marker-channel prose. Preserve exactly-once claim semantics and fail-closed audit behavior.

- _Boundary:_ distinct from the existing entry closing the Codex no-tool gap, which hardens delivery inside Codex's
  primitives; this one is the absence of that channel entirely under a second harness. Does not introduce a
  liveness gate, durable locus record, or trust bypass.

- _Captured during:_ the `noop-json-flag-retirement` errand, PR #652, 2026-09-18.

### `[ ]` **Gate post-compaction recovery on the primary session only, in both harnesses**

- _Shapes:_ `§ Design 1. Forcing function — a PreToolUse recovery gate (core); the buffer entry "Re-assert post-compaction recovery on Claude Code until it is discharged"; and the open Codex question in § Unknowns and Assumptions, which this answers.`
- _Created:_ `2026-10-09`
- _Id:_ `4ddfe751`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).

- _Observation:_ hooks run inside subagents in both supported harnesses, and the hook stdin carries the parent's
  `session_id` there. Only `agent_id` and `agent_type` mark a subagent; a primary session's payload has neither.
  Claude Code documents this for tool events, and its `SessionStart` does not fire for subagents. Codex's hooks
  source carries the same optional subagent context, and third-party probes on 0.147.0 and 0.160.0 confirm it. A
  `PreToolUse` recovery gate or Claude re-assertion keyed only on `session_id` would therefore block or re-instruct
  every delegated subagent of a compacted session.

- _Observation:_ the draft's open research question is answered: Codex exposes a blocking `PreToolUse`, denying
  through `permissionDecision: "deny"` or exit code 2, so the universal gate needs no other Codex primitive.

- _Approach:_ reuse the subagent predicate the hook guard Errand introduces (`agent_id` present → subagent) in the
  gate and any re-assertion channel, so enforcement binds only the session that compacted. Re-verify the field on
  the harness versions the gate targets.

- _Captured during:_ the subagent recovery research for the post-compaction injection Errand, 2026-10-08 (Codex
  0.160.1, Claude Code 2.1.294 installed).

### `[ ]` **Consider extracting the session-to-checkout binding from recovery hardening as its own concern**

- _Shapes:_ `` the inbound entries "Bind compaction recovery to the live directed-worktree locus" and "Key the Claude Code compaction seed to its session through `CLAUDE_CODE_SESSION_ID`" — the binding and its key — and the work unit's scope boundary. ``
- _Created:_ `2026-10-15`
- _Id:_ `0178024b`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: recovery-hardening`), housekeep drain (2026-10-15).

- _Observation:_ The binding those entries design — a directed-entry verb records which checkout a harness session
  works in, keyed by session — now has three consumers, and only one is recovery. `session-retitle`'s label reporter
  and `agent-session-bridge`'s addressing both join harness sessions to ARC locus, and both break where a session's
  cwd is not its working checkout. A personal Herdr label spike (2026-10-14) showed it: the `primary` Claude pane and
  the `errands` Codex pane were both running Errands in spawned worktrees, yet both resolve to `free-primary` by cwd,
  so neither can be labelled or addressed by its Errand. The key joins directly: Herdr's `agent_session` value is the
  harness session ID — this session's equals its `CLAUDE_CODE_SESSION_ID`, and a Codex pane reports its session UUID
  once Herdr's integration has seen the session — so a session-keyed binding needs no cwd matching at all.

- _Observation (a second ask on the same record):_ ARC has no "stage begun" signal. The meta is written only at
  ceremonies, so a stage stays unmarked from its `set-stage --advance` until its next ceremony; the spike labelled the
  `seam-lifecycle` session `implementation✓` while it was running verification. A binding that also records
  the stage a session entered at (session-init, or the directed-entry verbs) would give machine-local evidence that
  the stage has begun without breaking meta-file timing.

- _Approach:_ decide at this work unit's next planning iteration whether the binding stays a recovery mechanism or
  becomes its own provisional stub that recovery, `session-retitle`, and `agent-session-bridge` consume. Either way
  it must stay advisory and machine-local, under `.arc/user/<id>/.internal/` per the storage contract, with no
  liveness judgment: the adapter (Herdr, or a harness's own session list) says which sessions are live, the binding
  says where each works — so a stale binding for a dead session is never read. Its write sites (`arc start`,
  `arc errand open`, recovery audit) touch the lifecycle write path, so the steering map keeps it clear of the seam.

- _Captured during:_ read-only exploration session on cross-harness agent messaging, including the Herdr label spike
  (`herdr-arc-labels.mjs`, kept outside the repository), 2026-10-14.

### `[ ]` **Add the `EnterWorktree` case to the Claude Code compaction-seed binding**

- _Shapes:_ `` "Bind compaction recovery to the live directed-worktree locus", its Claude Code fold-in, and the entry "Key the Claude Code compaction seed to its session through `CLAUDE_CODE_SESSION_ID`". ``
- _Created:_ `2026-10-24`
- _Id:_ `3b4c5bc2`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24).

- _Observation:_ a Claude Code session started in an installed project's primary ran `arc start <name> --new`, moved
  into the spawned worktree with `EnterWorktree` as `init-work-unit` directs, and compacted during planning. The
  PreCompact hook seeded `CLAUDE_PROJECT_DIR || process.cwd()` (`pre-compact-seed.mjs`), which stayed the launch
  checkout: the seed landed in the primary with the primary's frame (`main`, no work unit). The audit, run from the
  worktree, stopped `seed-missing`. Unlike the recorded Errand recurrences, which came back `ready` on the primary's
  frame, this variant stops, so it is the safer failure; but every session that follows the workflow's relocation
  default loses verified recovery at its first compaction. After `EnterWorktree` Claude Code also keys the session's
  transcript under the worktree's project directory, a candidate signal for the binding beside `CLAUDE_CODE_SESSION_ID`.

- _Approach:_ cover the relocated session in the binding's tests: start in the primary, relocate into a spawned
  work-unit worktree, compact, and require the seed and the audit to name the worktree.

- _Captured during:_ the CineXplorer install rehearsal (`2026-10-23T083226`), `score-badge-low-votes` generate-tasks
  entry.

### `[ ]` **Evidence: compaction after an approved task close stops recovery on `task-cursor-mismatch`**
- _Shapes:_ `its inbound entries on committed task-cursor advancement and recovery-audit stop sensitivity`
- _Created:_ `2026-12-03`
- _Id:_ `41b625b4`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ in-session variant, not a fresh verifier. In `cutover-flip` the compaction seed was written at
  10:01 pm CT on 2026-11-16 with Task 2.1 open; the Owner-approved 2.1 close committed at 10:32 pm CT (`9d7f885774`)
  before the compaction. `arc recover audit` stopped on `task-cursor-mismatch` (2.1 to 2.2) while everything else
  matched: same checkout and branch, `HEAD` advanced on the same lineage, load set unchanged, no dirty files. An Owner
  acknowledgement resolved it.

- _Captured during:_ `cutover-flip` recovery before Task 2.2.

### `[ ]` **Tell the reader when a recovery ran on an old or rebuilt seed**

- _Created:_ `2026-12-23`
- _Id:_ `ebf85fbc`

- _Observation, the page leaves two things out:_ when the seed's store version can't be resolved, the recovery audit
  rebuilds its baseline, so part of the drift check compares the present with itself (`resolveRecoveryStateBasis`).
  Only `--json` says so. The page never says how old the seed is either.

- _Observation, a failed seed write is silent on Claude Code:_ if both writes fail, nothing records it and the audit
  reads the last seed, however old (`pre-compact-seed.mjs`, `session-start-compact.mjs`). It then passes on a weaker
  check, or stops on drift that isn't real. Commit 84395edabc records seeds 13 to 49 minutes old stopping a recovery.
  The comment in `pre-compact-seed.mjs` that recovery will surface seed failures is untrue there.

- _Observation, Codex's `hooks.json`:_ the PostToolUse and UserPromptSubmit entries lack the `|| exit 0` the other two
  have, and nothing in the CLI checks that the hooks fire once wired.

- _Approach:_ print the seed's age and a rebuilt baseline on the page, and leave a mark when a write fails, so the
  audit can say the seed predates this compaction. Settle it with `1e04b42f` and `f2bcdd36`, which change the same
  files.

- _Captured during:_ a read-through of session start and recovery on 2026-12-23. Read in the code, not reproduced.

### `[ ]` **Evidence: a gate on file edits alone would miss most skipped recoveries on Claude Code**

- _Shapes:_ `§ Alternatives, gate breadth, and the entry "Re-assert post-compaction recovery on Claude Code until it is discharged"`
- _Created:_ `2026-12-26`
- _Id:_ `afa6b70f`

- _Observation, how often:_ read from this project's Claude Code transcripts, two counts made separately agree. From
  mid-November to 2026-12-13 the audit was skipped after 3 of 333 compactions, and from 2026-12-14 to 2026-12-26 after 8
  of about 375. A skip means the audit never ran, or ran only after 40 or more tool calls. The rise could be chance
  (Fisher's exact test, p = 0.23). The injected text was present every time, so delivery works and the text is ignored.

- _Observation, what a skip looks like:_ in all 8 the first or second tool call was a shell command. Only 3 of the 8
  ever used an edit or write tool, at calls 6, 11 and 26. So a gate on those tools, which the draft leans toward, would
  have caught 3 of 8, and only after work had started. One that lets file reads and searches through and holds every
  other tool until the audit has run would have caught all 8 at the first or second call.

- _Observation, what that gate would cost:_ of the 368 recoveries that ran, 325 made the audit their first tool call and
  26 made some call other than a read or search before it. Those 26 would each have been turned back once.

- _Observation, a lead on the cause:_ all 8 followed a compaction whose summary the harness wrote ahead of time (8 of
  264, against 0 of 111 for the rest; p = 0.11).

- _Approach:_ hold the call only until the audit has run, whatever it reports, so a stop that turns out harmless never
  blocks work. That separates this gate from calibrating the audit's stops. Don't take a session's own account as
  evidence of a skip: one reported three skips where its transcript shows none.
