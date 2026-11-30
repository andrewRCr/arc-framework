# Inbound

## Inbound

### `[ ]` **Drop the planning-only footer and the hand-rendered ROADMAP from cold-start init**
- _Created:_ `2026-09-30`
- _Id:_ `3841d73d`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: cold-start-init-polish`), housekeep drain (2026-09-30); captured
  during `storage-contract` draft close, 2026-09-30.
- _Observation:_ The plan assumes a planning-only commit footer and a hand-rendered ROADMAP. `storage-contract` takes
  every footer kind but an opt-in task trailer out of code commits (C8; `ghost-mode` owns the policy), and ROADMAP
  stops being a stored file — its rendering reads the store.
- _Approach:_ Re-scope init polish against the post-cutover commit policy and derived views.
