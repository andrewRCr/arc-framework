## Description

### `[ ]` **Bind every destination specification into decomposition's terminal approval**

- _Created:_ `2026-12-22`
- _Id:_ `05c9d5c1`

- _Kind:_ Fix
- _Area:_ Design-unit lifecycle
- _In the personal inbox since:_ `2026-12-02`

- _Observation:_ A decomposition's terminal approval (`applyAuthority`) observes each member's primary record and the
  artifacts its allocations target, and nothing else of a destination. An edit to an untargeted companion
  specification after the preview, such as the PRD half of a paired spec when only its RFC takes an allocation, keeps
  the same authority, and the original authority still applies, so another checkout can change an acceptance
  criterion while approval is pending.

- _Approach:_ Bind every specification record of each destination into terminal revalidation, and cover an edit to
  the untargeted half of a pair.

- _Files:_ `packages/arc-framework/src/lib/decompose/acquire-terminal.ts` (terminal inputs),
  `packages/arc-framework/src/lib/decompose/conservation.ts` (allocation records).

- _Captured during:_ the decomposition-corrections Errand's local review (finding F1, deferred by the Owner on
  2026-12-01 as a gap that predates that change).
