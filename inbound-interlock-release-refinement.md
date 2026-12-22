# Inbound

## Inbound

### `[ ]` **Carry a recommendation into approval gates, not only advisory forks**
- _WU_Target:_ `TBD`
- _Created:_ `2026-09-16`
- _Id:_ `2888a04b`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-09-16).


- _Home note:_ not `interlock-release-refinement` (that member owns wrapper routing, not prompt content). The
  `approval-flow-refinement` cohort owns the unit of approval; this is the content of the approval prompt, so it is
  either a small Rule Authority follow-on beside "A stop with one answer" or a new cohort member. Resolve at drain.

- _Observation:_ `DEV-RULES.ARC` § Recommend on advisory forks requires a recommended option with a one-line
  rationale on advisory accept/decline forks and explicitly excludes mandatory approval gates. At lifecycle
  approval gates agents therefore render "approve X?" even when the typed result already composed a recommended
  action, or when a short residual judgment would change what is worth approving. The user keeps the final say
  either way; the bare form spends the approval turn without the judgment ARC exists to surface.

- _Approach:_ extend the rule to approval gates in the form "given X, I recommend Y — approve?", with the split
  that keeps routine ops cheap: the verb composes the recommendation wherever the facts are deterministic (the
  session-init envelope's `recommendedAction` / `recommendedPromptText` is the existing pattern), and the agent
  supplies one only for a genuinely open residual. Not a judgment-authority-model change; the invariant holders
  and interlock semantics stay as they are.

- _Coordination:_ `concurrent-integration-characterization` records per stop whether the returned result carried a
  recommendation or a bare fork; that ledger is field evidence for this rule's scope.

- _Field evidence (2026-09-14):_ that ledger closed with six bare stops, and the pattern is inverted from what the
  rule would predict. Four of the six are the same typed result — the checkpoint's `reconcile / reconcile-base`,
  once on the singleton path and three times across the delivery-member cells — and it is what the boundary returns
  _after_ deciding the movement is tolerable. The other two are teardown's authority-ref refusal and public review's
  `base-moved / rerun-checkpoint`, which names an action but carries no argv for it. **The bare stops are the safe
  results**; every refusal at the landing boundary carries a remedy. So the gap is not that hard outcomes go
  unexplained — it is that the outcomes a session can act on are the ones left without a composed next step.

- _Observation (one-answer stops):_ the same family from the other side. Agents routinely stop to ask whether to
  take the only forward path there is ("the next indicated step is this checkpoint — run it?") on non-destructive,
  reversible verbs. `DEV-RULES.ARC` § Rule Authority "A stop with one answer" already says to discharge such a stop
  when the action is reversible in one turn; the stops are the agent under-applying it, plus a handful of
  workflow-mandated asks (session-init's closing "proceed to Next Action?", with `--next` as its opt-out) and three
  session-init channels configured to `prompt` in this project (`session.init_pull.worktree`,
  `session.init_pull.notes`, `session.init_load.notes`). Audit workflow prose for one-answer asks and decide whether
  the rule needs a more prominent home or a harness-facing restatement.

- _Captured during:_ `concurrent-integration-characterization` draft-design session, 2026-09-14.

### `[ ]` **Resolve commit-footer artifacts across lifecycle locations**
- _Created:_ `2026-08-10`
- _Id:_ `ea33a027`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-08-10).
- _Concern:_ park/deactivation commits correctly cite position-independent artifact filenames after moving them out
  of `active/`, but footer validation searches `active/` only and emits `footer.artifact-not-found` routinely.
- _Approach:_ make resolution lifecycle-aware across managed locations, deciding whether completed/backlog matches
  carry distinct verdicts while preserving unambiguous bare-filename references.

### `[ ]` **Cover the routine base-reconcile tail with one approved operation**
- _Created:_ `2026-07-15`
- _Id:_ `53a630db`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-15); captured during the FP wave-3 base
  merge.
- _Concern:_ reconciling a pushed WU with base is deterministic — fetch the base ref, merge, regenerate derived
  artifacts, commit, and push — but currently costs repeated harness prompts and judgment at each leg.
- _Approach:_ add `routine base reconcile` to the known-safe operation classes and evaluate a wrapper-shaped verb
  such as `arc reconcile` or `arc sync --base` that owns the tail under one approval while preserving failure
  stops and append-only history.

### `[ ]` **Fold in the dotfiles safety-gate audit**
- _Created:_ `2026-07-03`
- _Id:_ `4a976e1f`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: interlock-release-refinement`), housekeep drain
  (2026-07-03); captured during the dotfiles-ai safety-gate audit.
- _Concern:_ the external safety-gate audit sharpened IRR on four fronts: branch-delete is a high-frequency
  prompt source but only force-delete shapes still need wrapper coverage; approval provenance cannot be enforced
  by harness prefix rules and likely needs an interlock-release token; Codex now hard-denies destructive git
  hidden inside shell wrappers, so workflows should emit direct commands; `gh api` mutations remain outside
  Codex prompt coverage and should be owned by merge-ceremony wrappers where relevant.
- _Fold-in:_ re-scope branch-delete wrapper work to force-delete-only, evaluate a nonce/token provenance
  handshake, add a direct-commands-only note for interlock-adjacent workflow prose, and carry the `gh api` gap
  into merge-ceremony coverage.

### `[ ]` **Teach `arc release` to accept no-active-WU ceremony commits/pushes (archival + errands)**
- _Created:_ `2026-06-01`
- _Id:_ `300b67e5`

- _Routed from:_ `USER-INBOX § Atomic`, work-routing-discipline housekeep drain (2026-06-01); errand instance
  added at the follow-up housekeep drain (2026-06-01).
- _Concern:_ the archive ceremony's `workflowCommit` + final `workflowPush` route to the wrapper per release
  routing, but the archival commit is the one that sweeps `meta-*` out of `active/`, so by commit/push time the
  wrapper's active-WU precondition cannot resolve and it refuses (code 10) — forcing a raw-`git` fallback for a
  routine ceremony. **Same root in errand shape:** `run-errand` tags its commit `taskCommit` (→ wrapper per
  release routing), but an errand has no active WU at all, so `arc release commit` refuses with the same
  `no-active-wu` code 10 — hit 4× draining errands this session. **Third instance — decomposition** (routed from
  `USER-INBOX § Backlog`, 2026-06-14): a `decompose-work-unit` ceremony that retires the only active WU leaves
  `active/` empty at commit time, so the wrapper has nothing to validate and refuses (hit live on the
  `lifecycle-state-machine` decomposition). Add decomposition to the enumerated no-active-WU ceremony list.
  All are legitimate no-active-WU ceremony contexts the precondition wrongly rejects.
- _Resolution (decided at drain — wrapper-teaching):_ teach the wrapper to recognize valid no-active-WU contexts
  — the archival commit moving `active/ → completed/`, AND the errand's `chore/<slug>` + `standalone` footer —
  and accept them; validate the alternate provenance instead of an active WU rather than refusing. The doc-only
  alternative (codifying these fire-sites as raw-routed) was set aside in favor of wrapper support. CLI change to
  the release wrapper's precondition check.
- _Extracted as a standalone work unit (2026-06-17):_ this whole entry — the wrapper-precondition fix accepting
  no-active-WU ceremony commits/pushes (archival, errand, decomposition, standalone) — is **carved out of this WU
  and built as its own Light WU**, ahead of the cohort, to stop recurring friction (it bit the 2026-06-17 housekeep
  drain itself; hit 4× draining errands earlier). Sized as a WU, not an errand: grounding in the code surfaced a
  live design call — **acceptance strictness**, blanket-accept-on-zero-candidates vs. positively-validate-ceremony-
  provenance (the commit leg can read the `Context: standalone (…)` / archival footer, but the push leg has no
  message and must key off branch shape) — plus a two-handler + resolver + test-matrix surface over the granularity
  line. The fix must also **keep refusing the multi-candidate ambiguity** case (today both collapse to code 10).
  The archival-ceremony tooling below stays here and builds on the shipped wrapper change.
- _Coordination:_ dedups with the archival-ceremony-tooling concern now folded in directly below (its remaining
  facets), routed here when `BACKLOG-INBOX` was retired (2026-06-01).

### `[ ]` **Archival ceremony: `archive-work-unit` finalize step + `completed/`-aware footer hook**
- _Created:_ `2026-06-01`
- _Id:_ `f9419077`

- _Routed from:_ `BACKLOG-INBOX` (archival-ceremony-tooling), work-routing-discipline retirement pass
  (2026-06-01). The capture's wrapper facet is the entry above; this carries the remainder.
- _Concern:_ hit live during an integration, two residual facets. (1) **`archive-work-unit` finalize step** —
  `archive-work-unit.md` says "State flip is the only transition archive owns," yet `template-meta.md` mandates a
  PR URL + Completed post-integration block (and stale forward-fields like `Next Action` want clearing); no
  workflow steps through it, so it was done by hand. Add an explicit "append PR URL + Completed, reconcile
  forward-fields" step to the archive/integrate workflow per `template-meta.md`. (2) **`completed/`-aware footer
  hook** — the `commit-msg` footer check warned the `Context:` footer file wasn't in `.arc/active/` because the
  sweep had already moved it to `completed/`; make the check `completed/`-aware for `(archival)` footers. The
  concrete hook fix is already captured as the subdir-loop migration entry in `ATOMIC-INBOX` — so the net-new
  work here is the workflow finalize step; the hook facet is cross-referenced, not duplicated.
- _Dogfood note (2026-06-17, `release-ceremony-commits`):_ the missing finalize step is more deterministic than
  workflow prose alone. `arc archive` already owns the final archive meta mutation (state flip, branch clear,
  soft-field reset, relocation), so it should likely accept the remaining final-form facts as inputs — e.g.
  `--pr-url <url>` and `--completed <YYYY-MM-DD>` (defaulting to today but overrideable for resume/backfill) — and
  write the PR URL / Completed block plus final soft-field reconciliation itself. Keep the command
  platform-light and explicit first; GitHub inference can layer on later from the integration wrapper.
- _Scope:_ Quick-tier — a workflow step plus a hook tweak that rides the wrapper-archival work above.

### `[ ]` **Scale interlock intensity by work character, decision density, and explicit trust grants**
- _Created:_ `2026-07-03`
- _Id:_ `3a397e71`

- _Routed from:_ pre-`finalize-parallelism` errand drain (2026-07-03), after several tiny routing / grooming /
  markdown errands made the flat ceremony cost visible.
- _Concern:_ ARC already separates **review lane** from work wrapper — code and constitutional surfaces stay
  reviewed-lane, while low-risk planning grooming may auto-merge. The interlock model has not made the analogous
  separation: trivial errands and tiny markdown/routing changes still pay roughly the same approval cadence as
  code or design-authority work. That is a trust/autonomy mismatch, not just prompt-count friction: the operator
  may want eyes on some reviewed-lane changes while also granting the agent autonomy for known-safe errand classes
  ("lint green → commit, PR, and auto-merge this grooming cleanup; stop for code, design authority, conflicts, or
  uncertainty").
- _Fold-in:_ design a unified **interlock-intensity / trust-grant model** for release-wrapper routing. Inputs to
  price: work character (`Errand` vs WU), artifact/lane risk (code, design-authority, constitutional docs, movable
  planning artifacts), decision density / ambiguity, ownership context (self-review vs team/foreign-owner), and an
  explicit approval-provenance source with declared scope. The floor remains EDD's principle: no judgment without
  a gate, and no gate without a decision. Outputs may include configurable autonomy for commit and push fires, but
  must preserve lane requirements and no self-escalation beyond the human's declared grant. Integration settlement,
  merge authorization, merge execution, and teardown remain outside this wrapper-routing WU.
- _Composition:_ coordinates with `unit-scoped-review` for the WU-scale commit/push application and
  `execution-delegation-doctrine` for the constitutional anchor. `finalize-parallelism` burn-in should feed concrete
  evidence of which wrapper stops are decision-bearing versus routine confirmation under real batches.

### `[ ]` **Audit interlock-marker convention adoption across remaining workflows**
- _Created:_ `2026-06-02`
- _Id:_ `f8d88b26`

- _Routed from:_ `ATOMIC-INBOX`, shared-inbox sweep (2026-06-02). Filed here for concern-adjacency with the
  _Class-tag fire-site admonition sweep across remaining workflows_ item (§ Watch / Provisional, below) — the
  commit-fire-visibility lobe is the same sweep with a different target list.
- _Concern:_ `strategy-workflow-authoring.md` § Interlock markers codifies the workflow-interlock convention
  (advance-signal forms — quoted-verb / named-target with direction / approval split; trigger-driven embedded
  placement; standalone-step prohibition; gate-vs-fire separation), applied to `integrate-work-unit.md` and
  `1_create-prd.md` as reference implementations. Other workflows have embedded interlocks but their
  advance-signal _language_ predates the convention — likely bare "await direction" rather than the quoted-verb
  / named-target forms.
- _Proposed:_ audit + tighten interlock callouts in `2_generate-tasks.md`, `integrate-external-content.md`,
  `3_process-task-loop.md`, and any workflows authored since — verify embedded placement, retune advance-signal
  language (~1-2 lines each). Folds its commit-fire-visibility lobe into the class-tag-sweep item's target list
  (which already names `session-handoff.md`, `prepare-commits.md`, the `arc-commit` skill).
- _Boundary note:_ the advance-signal-_language_ facet is workflow-authoring convention adoption (vs. IRR's
  release-routing core); it neighbors the `2_generate-tasks` interlock-language items in `task-list-conventions`
  (§ Scope item 3 + the per-phase-cascade buffer entry there) — reconcile the `2_generate-tasks` overlap at
  iteration so the two WUs don't both edit the same callouts.
- _Scope:_ Quick-tier (touches `.arc/system/workflows/`); package-source-primary with `.arc/` mirror sync.

### `[ ]` **`execution-delegation-doctrine` grounding: decision-bearing gates, scoped provenance, wrapper coverage**
- _Created:_ `2026-07-02`
- _Id:_ `53761bc9`

- _Routed from:_ `--plan` grooming session (2026-07-02) that minted `execution-delegation-doctrine`
  (standalone planned stub).
- _Principle anchor:_ the interlock-stacking audit item below gains constitutional grounding — the doctrine's
  "no gate without a decision" half (a stop must carry a decision; confirmation-only stops are the collapse
  candidates). Currently argued from friction + parallelism; anchor it in the principle at iteration.
- _Provenance source type:_ the approval-provenance state gains a source shape — a delegation/batch authorization
  is provenance with declared scope (composes with `unit-scoped-review`'s batch authorization already noted in
  the cohort doc; no structural change to this WU's routing core).
- _Coverage boundary:_ delegated commit and push fires must flow through narrowly allowlistable, validated, audited
  envelopes so a run does not stall on permission prompts already covered by the declared grant. Merge and branch
  teardown stay with their lifecycle owners rather than expanding release wrappers into general integration verbs.

### `[ ]` **Settle whether the complex-commit path is workflow-emitted or off-workflow**
- _Created:_ `2026-07-30`
- _Id:_ `b9b19a51`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-07-30); captured during
  `judgment-authority-model` Task 4.3.
- _Concern:_ `prepare-commits.md` is the only committing workflow with no release-routing class tag, so it
  defaults to raw Git even when wrappers are enabled. It is skill-owned and workflow-shaped, leaving two
  defensible but mechanically different readings of the off-workflow exemption.
- _Fold-in:_ settle the classification for skill-owned workflow bodies, then either add the appropriate class
  tag and approval callout or state the raw-routing exemption at the commit step. The always-loaded review
  invariant already supplies the gate; this concern is routing authority, not a missing approval rule.

### `[ ]` **Decide whether the release wrappers still earn their place once harnesses stop prompting per call**

- _Shapes:_ `` the Problem, and § In-Flight's wrapper-routing extension, whose premise this questions: whether `arc release commit` / `arc release push`, their setup workflow, and class-tag routing remain, shrink to a thin guard, or are removed before the first public release. ``
- _Created:_ `2026-10-24`
- _Id:_ `b1e202b0`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-24).

- _Observation:_ the wrappers carry two value layers (`strategy-interlock-release-wrappers.md` § Trust Model). The
  conditional one — skipping the harness's per-call prompt after ARC's approval gate — does nothing under Claude Code's
  auto mode, which is becoming the default, or under bypass mode. Most of the mechanism serves that layer: the setup
  workflow and per-harness permission translation, the per-machine opt-in flag and markers, `releaseRouting` in the
  session-init envelope, and class-tag routing across about 26 shipped workflow files and 16 source files. The
  unconditional layer (interlock-scope validation, destructive-flag refusal, an audit entry) is small, and binds only
  when the agent chooses the wrapper; raw `git` skips it, where a harness deny rule or a git hook would not.

- _Evidence:_ the CineXplorer install rehearsal (`2026-10-23T083226`): `/arc-setup`'s wrapper step could not observe a
  prompt either way, because the user-level allow `Bash(arc:*)` already covers the wrappers and `defaultMode: auto`
  prompts for neither path. `setup-release-wrapper.md` § Mode detection knows only `bypassPermissions` and reads any
  other value, `auto` included, as default-prompt; that misreading is a gap whatever this decides. Run through Claude
  Code's `!` prefix, `arc release setup install` had no terminal to confirm in and stopped with "missing required input:
  --yes, --workflow-verified", saying neither what the flags attest nor that a plain terminal would ask; the session
  explained both and left them to the user.

- _Approach:_ establish who still gets a per-call prompt — Codex CLI at its default approval policy (push likely still
  prompts behind gated network), and teams whose managed settings disable auto mode; whether anything reads the audit
  log; and which refusals a hook or harness deny rule would enforce better. Then choose between removal (workflows
  commit with `git` after the approval gate), a thin guard verb with no setup, opt-in, or routing, or keeping the
  wrappers only for prompting harnesses. Removal is cheapest before the first public release, while unpublished
  contracts may change in place.

- _Related:_ `composable-workflows` holds a routed concern to load the wrapper mechanics only when `arc.releaseOptedIn`
  is set, which this would moot or reshape; `graduation-cleanup`'s state-flip commit fires through the `workflowCommit`
  class tag.

- _Captured during:_ the CineXplorer install rehearsal's `/arc-setup`, 2026-10-23.

### `[ ]` **Add a planned-fix check failure that ended a whole deferred range to the one-answer-stops audit**

- _Shapes:_ `` "Carry a recommendation into approval gates, not only advisory forks", its one-answer-stops observation (that entry's home is the `approval-flow-refinement` cohort's to settle). The in-scope fix rule landed in #1231; what remains is holding one item and continuing the deferred range. ``
- _Created:_ `2026-11-10`
- _Id:_ `9a54f1da`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-11-10).

- _Observation:_ a workflow-mandated one-answer ask that cost an overnight range. `storage-ref-hardening`'s Codex
  implementer stopped at Task 3.4 (2026-11-01) on a feedback failure whose fix Task 3.9.a already specifies, with
  edits uncommitted and the same pull-forward already made once at Task 3.3.b; implementation waited about 6 hours.
  The Owner reports it has recurred. In the same window `projection-substrate`'s Opus implementer held one item for
  the Owner and kept implementing, which the text does not describe either: it says a failure ends the deferred scope.

- _Approach:_ an **in-scope fix** rule (a known-cause fix that plainly serves the goal of a task inside the current
  approval, within the recorded design, is made, noted on its task, rerun and reported) runs now as Errand #1231 (Owner
  2026-11-01), widened from a planned-task carve-out after the implementer stopped again on a fix spec § 1.6 required
  but no task named. Left for the audit: whether a deferred range should hold the one failing item and continue
  independent tasks rather than end, which needs what commits while an item is held (safe-accumulate or opted-in
  per-task commits) and how tasks that depend on it are ordered; and whether the Backstop's check-integrity limb should
  say that fixing and rerunning lies outside it.

- _Captured during:_ `project-manager.ARC`, `storage-ref-hardening`'s overnight stop, 2026-11-01.

### `[ ]` **Let one "yes" accept every recommendation an approval question names**

- _Shapes:_ `` "Carry a recommendation into approval gates, not only advisory forks" (part 1 duplicates it in substance; that entry's home is the `approval-flow-refinement` cohort's to settle). ``
- _Created:_ `2026-11-10`
- _Id:_ `18b2d70b`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-11-10).

- _Observation:_ ARC requires a recommendation on every advisory fork (`DEV-RULES.ARC` § Recommend on advisory forks)
  and review decision, but nothing asks for a closing question that one "yes" can answer. Codex asks for each decision
  separately, and review reports never offer the next look: `disposition-report` § Closing question says "Never name
  the next pass", chosen in `cd6ee84b6c` (2026-10-20) because the command cannot see the agent's recommendation
  (free-text `successorRecommendation`) and a yes would authorize the pass. The Owner wants that authorization, and
  `review-triage` already lets one reply grant the set and the next activity.

- _Approach:_ (1) Extend § Recommend on advisory forks: end with one question whose "yes" accepts every
  recommendation, naming each thing it approves; § A stop with one answer and the merge invariant keep their own
  stops. (2) Give the report input a structured recommended look (one that `nextLooks` admits, or stop) and have
  `response-report.ts`'s closer name it as its own clause, such as `… → push, then fix check round 2?`; update
  `disposition-report` § Closing question and its examples. Ask separately for an over-ceiling pass (its consequence
  comes first), a finding with an open question, and a pass an Owner-set stop rules out. Fix-check approval has no
  record today, so this is wording plus one input field.

- _Files:_ `DEV-RULES.ARC.md` and `disposition-report.md` (both trees),
  `packages/arc-framework/src/scripts/review-gate/runtime/response-report.ts`, its report-input schema and tests.

- _Captured during:_ `project-manager.ARC`, 2026-11-10 (Owner-approved; kept in ARC rather than a host rule).

