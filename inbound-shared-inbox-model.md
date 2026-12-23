# Inbound

## Inbound

### `[ ]` **Drop a queued entry the closing Errand finished instead of reporting it held**

- _Created:_ `2026-12-23`
- _Id:_ `3b52f9e5`
- _Routed from:_ personal (andrew) § Errand

- _Observation:_ `arc errand close` reports its next queue offer from a view where the closing Errand is still open. A
  queued entry that Errand holds in its description (folded in by `arc errand link` or `arc route`) comes back in
  `leftOut` as "Open Errand <slug> holds this entry; resume it in its checkout", though the close just finished the
  Errand and archived the entry with it. The advice points to a resume that cannot happen, and the finished entry
  stays at the head of the queue until someone repairs it with `arc errand queue set`. Seen at the
  `slug-reuse-admission` close on 2026-12-14 (`personal:14ea0441`), and again at the `rename-move-settlement` close
  on 2026-12-16 (`personal:fbf4bdf4`).

- _Approach:_ at close, drop every queue member the closing generation holds, in the close's own batch, and report it
  as finished with that Errand; compute the next offer from the state after the retirement. Starting points:
  `inspectMember` in `src/lib/inbox/offer.ts` and the close handler's `resolveQueueExecutionOffer` call in
  `src/handlers/errand.ts`.

- _Priority:_ Owner, 2026-12-14: prioritize it, though probably not above existing priorities.

- _Captured during:_ the `slug-reuse-admission` Errand's close.
