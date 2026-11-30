# Inbound

## Inbound

### `[ ]` **Re-scope conversation retitling after extension retirement**
- _Shapes:_ `§ Proposed shape; two-fire-point extension design.`
- _Created:_ `2026-10-15`
- _Id:_ `6ffc86c2`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: session-retitle`), housekeep drain (2026-10-15).


- _Observation:_ The proposed opt-in extension depends on post-context-load, a new post-set-stage marker,
  point-scanner validation, and active/.actions storage; retirement removes that substrate.

- _Approach:_ Keep the retitling need, but settle its execution route against supported CLI events or harness
  capabilities before planning implementation. Do not restore extension files or workflow markers.

- _Captured during:_ `retire-extension-points` draft close, 2026-10-13.

### `[ ]` **Report stage labels to the multiplexer as display metadata instead of renaming sessions**
- _Shapes:_ `§ Proposed shape — the fire points, the title mechanism, and the default title.`
- _Created:_ `2026-10-15`
- _Id:_ `bc9207de`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: session-retitle`), housekeep drain (2026-10-15).


- _Observation:_ The draft's mechanism no longer exists: `retire-extension-points` shipped and removed the extension
  mechanism its two fire points hang on. Renaming has also gained a cost — a harness session's name is now its
  cross-session messaging address (Claude `SendMessage` by name; `codex queue --thread <name>`), so retitling per
  stage moves the address mid-flight. Herdr decouples the two: `herdr pane report-metadata --source arc` sets
  display-only title, state labels, and up to 16 `$name` tokens (TTL at most 24 h), and its sidebar rows render custom
  tokens (`[ui.sidebar.agents] rows`, workspace tokens for space rows; see `herdr --default-config`). The label then
  derives from ARC while the session name stays a stable address.

- _Label semantics (Owner, 2026-10-14):_ `<stage>.<short>` — stage first for sidebar scanning, the short name for use
  outside the sidebar, in conversation and messages. Stage means current or just finished, never next: while the
  session works, show the current stage; while it idles and the next stage has no progress, show the previous stage
  done (`generate-tasks✓.SL` for a WU whose tasks were just finalized, where the derived frame reads
  `process-task-loop`). Combining the multiplexer's idle / working status with the frame's stage and progress yields
  this; neither source does alone. `status-hud`'s per-worktree card wants the same rule.

- _Vocabulary:_ the Owner's practical lifecycle — draft-design, create-spec, generate-tasks, implementation,
  verification, integration (with substages: prepublication, code review, …) — until `wu-lifecycle-state-model`
  supplies the projected vocabulary; verification needs its own projection there (paired capture).

- _Short names:_ hand-maintained today and collision-prone — on 2026-10-14 `seam-locus` and `seam-lifecycle` both read
  `.SL` after an update dropped the `SLC` disambiguation. Consume `naming-conventions`' short-name field (its inbound
  entry: minted at `arc stub` with a collision guard); a personal map serves until it lands.

- _Approach:_ a per-turn harness hook (Claude `Stop`, the Codex equivalent) or a Herdr plugin runs the read-only join
  (`npx arc locus --json` × `herdr agent list`) and reports tokens. Matching by cwd is exact for one session per
  worktree; a session on the primary running an Errand elsewhere needs `recovery-hardening`'s session-to-checkout
  binding. Shares that join with the `agent-session-bridge` capture; the two may merge at grooming.

- _Captured during:_ read-only exploration session on cross-harness agent messaging, 2026-10-14.

