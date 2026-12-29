# Inbound

## Inbound

### `[ ]` **Assess an explicit agent invocation preset for the CLI output contract**
- _Shapes:_ `` § Concern 2 — the `--json` boolean hides two output conventions: whether the declared output mode ``
- _Created:_ `2026-10-09`
- _Id:_ `d60b9102`

- _Routed from:_ `USER-INBOX § Work Unit`, housekeep drain (2026-10-09).

  carries an agent invocation preset.

- _Observation:_ ARC is primarily agent-operated while human UX/DX remains a requirement. A runtime invocation
  preset could spare callers repeatedly selecting compatible output and interaction options. This is distinct
  from help grouping: an agent can invoke human-facing presentation, and humans can consume structured output.

- _Approach:_ Assess whether an explicit `--agent` preset provides enough benefit over the underlying output and
  interaction controls. Candidate semantics include noninteractive execution, a declared machine-readable output
  format, presentation suitable for captured output, and structured results when further input or authorization
  is required. Specify success and failure behavior together, keep the underlying choices independently usable,
  and preserve the distinction between suppressing prompts and granting approval.

- _Reference:_ CodeRabbit's current `--agent` mode selects NDJSON review output; headless or agent mode returns a
  structured action-required result when confirmation is needed. See its [review
  modes](https://docs.coderabbit.ai/cli#review-modes) and [consent
  behavior](https://docs.coderabbit.ai/cli#usage-based-reviews-and-consent) for the concrete precedent.

- _Scope:_ An open design question for `cli-output-contract`, not a commitment to add a flag. Preserve human UX/DX;
  a runtime preset does not itself require separate agent help, a caller-based command partition, or changes in
  the `cli-help-discovery` work unit.

- _Captured during:_ `cli-help-discovery` draft-design, shared human/agent ergonomics discussion, 2026-10-03.

### `[ ]` **Separate what a command's output says to the Owner from what is record or agent-only**
- _Shapes:_ `§ Concern 2 (the output conventions), and the inbound entry "Assess an explicit agent invocation preset`
- _Created:_ `2026-10-13`
- _Id:_ `c5cc6b5c`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: cli-output-contract`), housekeep drain (2026-10-13).

  for the CLI output contract".

- _Observation:_ literal models (GPT, Grok) relay command results verbatim, pasting dense JSON or check listings into
  the conversation; even in human mode, `arc check increment` lists every not-selected check and then repeats them in
  a summary line. ARC already separates the Owner-facing part in places — `recommendedPromptText`,
  `dispositionReportText`, `locusGuidance` ("render verbatim") — but ad hoc, with no common rule, so each agent must
  judge what to say and literal ones say everything.

- _Approach:_ make audience separation part of the output contract: each result carries one precomposed Owner-facing
  field (empty when there is nothing to say), and labels everything else as agent continuation or record; workflows
  then dispatch "relay the report verbatim; never echo the rest". Keep human-mode output to what needs attention —
  failures and decisions first, clean results collapsed to a count. `autonomy-levels` applies this to its own
  boundary results (§ What a stop hands the Owner); this entry is the general contract.

- _Captured during:_ `autonomy-levels` grooming (2026-10-13), from the Owner's cross-model observation.

- _Drain note:_ this widens § Purpose from machine-readable shape and announced mode to audience;
  `draft-autonomy-levels.md` defers the general output contract here. The `arc check` human-output duplication split
  off as an Errand at the drain.

### `[ ]` **Cut restated procedure from session output; keep state, next step, and recommendations**
- _Shapes:_ `§ Purpose's audience widening from the entry above — what the Owner-facing field carries, and what an`
- _Created:_ `2026-10-20`
- _Id:_ `f178c9c0`

- _Routed from:_ `documentation-surface-routing`'s inbound buffer, re-triaged by Errand `session-output-rehome`
  (2026-10-20); first routed there from `USER-INBOX § Work Unit` at the 2026-10-03 housekeep drain.

  agent may say beside it.

- _Observation:_ ARC workflows and CLI-composed texts have the agent restate policy to the Owner at nearly every
  gate: "approval is not merge authority", "this does not establish convergence", "a disposition approval grants no
  next pass", residual-race disclaimers, "completed responses are not re-approved at this gate". Useful on someone's
  first day, noise ever after. It buries the state and the decision the Owner needs and lengthens every gate. This
  session's integration interlock, review-stop offer, and disposition reports were each mostly restated policy.

- _Principle (Owner, 2026-10-01):_ session output earns its lines by anchoring current state, naming what is next,
  or carrying a decision with the agent's recommendation. Restating ARC policy to the user does none of these.
  Every decision point comes with a recommendation.

- _Approach:_ a pass over the user-facing texts — workflow interlock and offer text (integration interlock,
  Owner-directed review stop, commit gates) and CLI-composed texts (`dispositionReportText`,
  `provisionalPassAssessment`, `recommendedPromptText`) — separating what the agent must do or check (stays in the
  workflow) from what it must say (cut to state, next step, decision, recommendation). The mirror of
  `agent-context-optimization`'s reading test: every line the agent says should change what the Owner knows or
  decides. Decide per item whether a disclosure must reach the Owner or only the agent; some, like checks bound to
  the approved head, may need to stay.

- _Captured during:_ Errand `review-evidence-record`, 2026-10-01.

- _Progress (2026-10-20):_ the `dispositionReportText` slice landed with Errand `disposition-report-trim`. The report
  now carries the lane position and grade counts, exception-only status lines, a Trend only from the second look,
  Decisions for real choices, and one CLI-composed approval question naming what approval releases; the advisory
  disclaimers and provisional and converged markers are gone. Still open: interlock and offer text,
  `recommendedPromptText`, and `provisionalPassAssessment.summaryText`.

- _Candidate (2026-10-20, Errand `integration-friction-evidence`):_ the Errand integration interlock is the next slice
  of the same shape. `run-errand`'s interlock lists everything the agent must state, restated policy included, and
  nearly every fact is deterministic: head, lane, merge method, each lane's review state, required checks, host
  review, and base movement with its overlap. A CLI-composed report could carry only those, conditional blocks
  only when they apply, and one closing question naming what approval releases:

  ```text
  **PR #1069 → main** · eb0dec8 · reviewed lane · merge
  - Review: frontline clean (CodeRabbit) · standard clean (Codex, pass 1 of 2)
  - Checks: ci-ok pending
  - Base: moved to 0bcdbd8 (#1068), no overlapping paths

  Approve: wait for checks → merge eb0dec8?   Redirect: release only
  ```

  Two constraints shape it. `review-request-contracts` defers any surface over `errandMergeRequest` until its
  redundant fields are derived. And the report's facts come from several commands, so one field per result cannot
  carry it: one command has to gather them, as the work-unit integration checkpoint already does. A preview mode of
  `arc errand merge` that derives the whole request would meet both. The Owner-directed review-stop offer is the third
  surface this entry names and could ride with it.

### `[ ]` **Return an argv array beside every command string the CLI hands an agent to run**

- _Hold:_ `true`
- _Created:_ `2026-10-29`
- _Hold rationale:_ `cli-output-contract` is paused in planning until after the cutover, with no session in its
  checkout; its owner takes this at resume, at the ready-making pass.

- `WU_Target: cli-output-contract`

- _Shapes:_ § Direction › Result shape — the one `Remedy` with optional `argv` — and § Audience fields today's "command
  to run" inventory (`remedy.argv`, `retryCommand`, `recommendedCommand`, session-init `actions[].argv`), extended to
  typed continuations.
- _Id:_ `18ba28cd`

- _Observation:_ typed continuations carry bare `arc …` strings, such as `nextAction.command`, pre-publication's opaque
  resume and frontline's `resumeCommand`. That form is right where the CLI is installed globally, but in this
  self-hosting repository each one is rewritten by hand to `npx arc …`, string surgery repeated on every resume of a
  long review. One slip dropped `arc` and ran an unrelated npm package; making npx refuse packages the repository does
  not provide is handled separately. `attestArgv` already returns an argv array.

- _Approach:_ beside each agent-run command string, return an argv array whose first element is `arc`, so an agent
  prefixes its own invocation (`npx --no`) without editing a string, and have workflows run the argv when present.
  Inventory the emitters first; check overlap with `review-request-contracts`, whose review verbs emit several of these
  continuations.

- _Files:_ the review and lifecycle envelope builders under `packages/arc-framework/src/`; the workflows that run
  `nextAction.command`.
- _Captured during:_ `storage-ref-backend` prepublication, 2026-10-29; re-routed from `§ Errand` the same day.

### `[ ]` **Keep a command's typed result when command-entry projection fails**

- _Hold:_ `true`
- _Created:_ `2026-11-10`
- _Hold rationale:_ owner adoption: `cli-output-contract` is started with no session; its owning session settles the
  contract question below.
- _WU_Target:_ `cli-output-contract`

- _Shapes:_ its Concern 1, "machine-mode failures are prose", and that concern's "Where failures go today": the
  `preAction` hook and `cli.ts`'s `parseAsync().catch` boundary, where this failure now escapes. Whether the failure
  joins a command's typed result or is fatal by design is the contract's question. `projection-worktrees`' task list
  also edits `command-hooks.ts`, binding a new worktree's root hook beside `mint`: a neighbor, not the home (PM,
  2026-11-10).
- _Id:_ `c2ceca31`

- _Observation:_ the projection hooks run before every command (`registerProjectionHooks`,
  `lib/store/projection/command-hooks.ts`): `startProjection` and the reporter read the store before the command's
  handler starts. When that read throws (a raw Git failure, for example), the rejection never reaches the handler's own
  error boundary. It surfaces at `cli.ts`'s top-level `parseAsync().catch`, which prints `formatUnexpectedError` to
  stderr and exits 1. A caller using `--json` therefore gets no typed result at all, where before the hook the same
  failure surfaced as the command's typed error (for `arc errand close <uid> --json`, `locus.errand-close.identity-read`
  with the Git message). This applies to every command, not only Errands; `store-ref-errand-uid-cli.test.ts` now passes
  `--skip-projection` to keep testing the Errand's own boundary.

- _Approach:_ open question for the owner: carry a projection-entry failure into each command's typed result envelope
  (or one shared machine-mode failure shape), or treat entry failures as fatal by design and say so. Check coupling with
  the projection work that added the hooks (`projection-write-back`, PR #1305) and with machine-readable failure work.

- _Captured during:_ `cohort-identity-verbs` integration, base merge of `main` at `2538476f80`, 2026-11-10
  (Owner-approved capture).

### `[ ]` **Tighten the text the CLI gives an agent, as well as the text meant for the Owner**
- _Shapes:_ `Result shape, and its inbound entries on restated procedure and Owner-facing output`
- _Created:_ `2026-12-03`
- _Id:_ `57deffe5`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation (Owner, 2026-11-25):_ the text ARC supplies to the agent from the CLI needs a copy pass that trims and
  tightens it; seen in conversation, it often reads as a wall of text. Since literal models relay results verbatim, text
  meant for the agent also reaches the Owner.

- _Approach:_ inventory the CLI-composed texts by length and by how often they reach a conversation, using transcripts
  where possible. Then apply the buffer entry's reading test (does this line change what the reader knows or does?) to
  each, agent-facing ones included: remedies, offers, prompts, report text and refusals. Slices can land as Errands, as
  `disposition-report-trim` did, rather than waiting for the contract. Keep what a recoverable refusal must carry: the
  condition, the remedy and a safe continuation.

- _Sequencing:_ after `cutover-flip` lands, which rewrites many of these texts.

- _Captured during:_ the Owner's discussion with the project manager, 2026-11-25.

### `[ ]` **Emit the JSON envelope for pre-action refusals, such as the tracked-state refusal**
- _Shapes:_ `Direction (settled 2026-10-20): Result shape, and Streams and exit codes`
- _Created:_ `2026-12-03`
- _Id:_ `c75aa4b8`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ a `--json` command refused for tracked state prints no JSON. The refusal is thrown in the pre-action
  hook (`src/lib/store/projection/command-hooks.ts`) and reaches the global handler in `cli.ts`, which prints to
  stderr; exit 1, with the whole remedy on stderr.

- _Approach:_ the envelope for pre-action refusals across every JSON command is this unit's subject.

- _Captured during:_ `cutover-flip`'s review sweep, `2.2__tracked-state-json-refusal` (Owner, disposition set,
  2:17 pm CT 2026-11-25); placed by `project-manager.ARC`.

### `[ ]` **Address the person by name in what ARC shows them, and keep "the Owner" as the role term in the method**
- _Shapes:_ `Audience fields today (inventory 2026-10-20)`
- _Created:_ `2026-12-03`
- _Id:_ `a859a0d2`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ ARC's shipped text says "the Owner" about 90 times under `arc/system`, and `init-work-unit.md` fills a
  unit's Owner from `arc.identity`. The term is right where it names the role whose word counts as approval, but in
  prompts, approval asks and reports addressed to the person it reads as impersonal. The Owner (2026-11-30, 7:37 pm
  CT): "my name is Andrew … if it is related to arc-framework (which has an owner convention), it might matter there in
  a product sense - using the user's name would probably 'feel' better".

- _Approach:_ keep "the Owner" as the role term in workflows, methods and rules; address the person by a display name
  in prompts, approval asks and reports (from `git config user.name` or a setting, falling back to "you"). Decide which
  surfaces are addressed to the person and which describe the role, and where the display name comes from.

- _Sequencing:_ non-urgent (Owner, 7:40 pm). The host is trialling the convention outside ARC first (its sessions
  address the Owner by name; rules and notes keep "the Owner"); wait for `project-manager.AO`'s report on how it goes,
  which informs the product decision. `naming-conventions` may take the vocabulary half if its plan reaches it.

- _Captured during:_ the Owner's question to `project-manager.AO`, 2026-11-30 7:37–7:40 pm CT; placed by
  `project-manager.ARC`.

### `[ ]` **Scope session start's report to what this session must act on**
- _Shapes:_ `Audience fields today (inventory 2026-10-20)`
- _Created:_ `2026-12-03`
- _Id:_ `f3c07f1d`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ A fresh `naming-conventions` session start (2026-12-01) showed, beside its real state:
  - "State changes since handoff …": every store write since the unit's last handoff, by any session; here CNR's notes,
    spec and inbound write-backs and a new Errand's record, none of them this unit's (`commands/agenda/context.ts`).
    With several sessions running, the list is mostly other units' activity.
  - Two user-reference advisories to remove the scratch folders of ended units (`cutover-flip`, 71 files;
    `projection-team-scale`, 54), repeated at every session start in every checkout until someone removes them.
  - A detached-HEAD warning that contradicts detached planning (its own Errand capture).
  The Owner (2:28 pm CT): "this is a lot of noise, and I'm not quite sure what/why it's all here … from a product
  perspective, it's not great UX".

- _Approach:_ session start shows what this session must act on, and points to a command for the rest. Scope the change
  feed to this work item's records and the shared records that bear on it (the personal inbox, working memory), with a
  count and a command for the rest. Surface ended units' scratch once, or in housekeeping and `arc status`, not at every
  session start; consider removing an empty one by itself. Say in one line why each remaining item is shown.

- _Candidate home:_ `cli-output-contract` (the general command-output contract, in planning) or
  `orientation-surface-compression`; the drain decides.

- _Captured during:_ the Owner's question to `project-manager.ARC`, 2026-12-01 2:28 pm CT.

- _Owner:_ 2026-12-01 2:29 pm CT: "these reconcile notices should not be present in an unrelated design unit's
  orientation".

### `[ ]` **Sessions read 4% of command output as written: what the output contract could change (guidance audit)**
- _Created:_ `2026-12-08`
- _Id:_ `8b566a3b`

- _Observation:_ In 56 Claude Code transcripts of this repository's checkouts (10-20 to 12-08), sessions ran `arc`
  23,674 times from the shell. 4% of those runs sent their output to the session as written; 64% piped it through
  another program (`grep` 5,409 times, Python 3,025, `tail` 2,755, `head` 2,298, `sed` 830, `node` 599, `jq` 258), 31%
  redirected it to a file, and 1% captured it in a variable. The repository builds the CLI, so the counts include
  development probes. A pipe to `tail` still shows most of a short result, so "piped" means reshaped, not unread.
  - The one command read as written is `arc agenda session-init`: 49 of 63 runs. Its result is a list of steps.
  - `arc review status` returns `nextAction` as a bare name such as `review-hosted-request`, with a payload; only the
    workflow says which command takes it, so sessions write one script to pull the payload out and another to feed it
    on. Results that name a runnable continuation are the checkpoint's and the merge's remedies,
    `arc delivery entry inspect`, `arc attest`, `arc publish` and refusals.
  - Two session commands return a roster of every registered checkout. One whole `arc recover audit --json` result is
    33.8 KB: 31.3 KB lists all 15 checkouts, each with its own load set, and the verdict, load set and recovery frame
    are 2.5 KB. `arc status --session-handoff --json` is 29.8 KB, 29.7 KB of it the roster; the field that selects the
    handoff path is 130 bytes. Both are over the size the harness shows whole, so a session that runs the command as
    the workflow writes it gets a 2 KB preview that ends inside the roster, before the verdict.
  - 2,875 commands strip lines beginning `projection:` from the output.
  - The workflow prose that maps an action name to its command is 22.3 KB in the review workflows, and `run-errand`
    § Ship carries a further 26.6 KB of the same kind.

- _Approach:_ print a short reading first (the state, what to do next, the exact command, any approval text) and keep
  the JSON behind a flag; have every result carry its continuation as a command line with its input; return the
  entering checkout's row and give the roster on request; summarize evidence lists; keep progress lines such as
  `projection:` out of the streams a session reads.

- _Captured during:_ the guidance audit (`audit.ARC`, 2026-12-08), an investigation that changes no file. Its review
  slice went to `review-orchestration-right-sizing` as entry `d5bc5ad7`.

### `[ ]` **Leave ended units' scratch advisories out of `f3c07f1d`: an Errand takes them**
- _Shapes:_ `` the session-start report (`f3c07f1d`) ``
- _Created:_ `2026-12-11`
- _Id:_ `abc5a1e3`

- _Observation:_ `f3c07f1d`'s scratch-folder part (the user-reference advisories to remove ended units' scratch folders,
  repeated at every session start) now runs as personal Errand `212efa8e`, right after `store-cross-call-sharing`
  lands, whose Task 4.1 already limits that report to the primary checkout (Owner, 2026-12-11, 8:06 am CT, "ok,
  agreed"). `f3c07f1d` keeps its change-feed part; its detached-HEAD warning has its own Errand capture.
- _Approach:_ fold this into `f3c07f1d` at the planning pass: plan only the change feed and the one-line reason per
  remaining item.
- _Captured during:_ `project-manager.ARC`, placing `212efa8e`, 2026-12-11.

### `[ ]` **Decide the exit code of a command that stopped without doing what it was asked**

- _Created:_ `2026-12-29`
- _Id:_ `4fe4a65d`

- _Observation:_ two review and merge commands exit 0 when they stopped. `arc errand merge` does so for
  `review-closure-open` and other results where nothing merged (`errandMergeExitCode` in `handlers/errand-merge.ts`
  returns 1 only for `operation-failed`, and 64 for `refused`). `arc review pre-publication` does so at
  `candidate-review-pending` when the review inside it is blocked, unavailable or waiting for approval. The newer route
  for a unit landed as one change exits 1 on a refusal, so the two differ. A caller that reads only the exit code takes
  the stop for success.

- _Approach:_ set one rule for "stopped, nothing done" across commands, and apply it to these two.

- _Captured during:_ a recheck of earlier review findings after #1664.
