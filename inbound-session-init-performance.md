# Inbound

## Inbound

### `[ ]` **Folded into `store-cross-call-sharing`'s draft with a command-latency gate**
- _Created:_ `2026-12-08`
- _Id:_ `48147bdd`

- _Decision:_ the Owner, 7:16 am CT 2026-12-08 ("1 2 and 3) yes, agreed"): this unit's direction (one
  invocation-scoped snapshot for session-init) and its inbound entry `83ab318b` fold into `store-cross-call-sharing`'s
  draft, which now owns ARC's command speed against a bar (session-init at most 2 s, other reads at most 1 s, write
  fan-out within 750 ms). That unit's planning pass dispositions this stub; until then it stays planned.

- _Captured during:_ `project-manager.ARC`, 2026-12-08.

