# Inbound

## Inbound

### `[ ]` **Decide whether `arc status --session-handoff` joins the latency bar and its check**
- _Shapes:_ `§ The bar and § 1.4, Commands measured`
- _Created:_ `2026-12-10`
- _Id:_ `d33a2488`

- _Observation:_ the bar names session start, `arc status`, `arc status --project`, `arc locus` and `arc inbox`, and not
  the handoff probe, which every session runs at its end. On 2026-12-10 it took over nine minutes in one checkout: its
  change scan read the whole store since the last handoff (21.5 s at `b4ba075a72`, 0.28 s when scoped to the records it
  uses). Personal § Errand `7d3f18f4` fixes that scan. Nothing would catch the next such regression.
- _Approach:_ the check's fixture already holds a handoff baseline 250 store writes behind, so adding this command to
  § 1.4's list, with its own bound, may be all it takes. Leaving it out is also an answer, with the reason stated. The
  scan's fix stays with the Errand.
- _Captured during:_ `naming-conventions`' handoff, traced by the project manager at the Owner's request

