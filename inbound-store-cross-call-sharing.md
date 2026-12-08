# Inbound

## Inbound

### `[ ]` **Generalize lean compaction-seed projection over one session snapshot**
- _Created:_ `2026-12-08`
- _Id:_ `83ab318b`
- _Routed from:_ 566b5913-25ba-4464-8bdd-8b0458a70820 § Inbound

  captured during `delivery-native-stack-composition` dogfooding.
- _Concern:_ batching per-path Candidate reads is an immediate Errand, but the durable performance boundary is a
  lean compaction projection derived from the same invocation-scoped repository snapshot as session init.
- _Fold-in:_ bound whole-request Git work, share already-established projections, and preserve typed failures. ADR-035
  Decision item 8 records the retirement of Git notes.

