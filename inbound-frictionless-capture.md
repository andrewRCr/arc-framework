# Inbound

## Inbound

### `[ ]` **Stop building on `user.notes_push`**
- _Created:_ `2026-09-30`
- _Id:_ `4de6ac30`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: frictionless-capture`), housekeep drain (2026-09-30); captured
  during `storage-contract` draft close, 2026-09-30.
- _Observation:_ The plan relies on `user.notes_push`, which `storage-contract` retires (C5): user sync moves onto the
  store's compare-and-swap writes with explicit fetching, and notes retire at the cutover.
- _Approach:_ Re-plan capture sync against the store's firing points (`arc save` and the lifecycle writes, C6).
