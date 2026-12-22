## Inbound

### `[ ]` **Keep a trigger for the review by age if the housekeeping offer is trimmed or removed**

- _Shapes:_ `Approach: whether the session-start housekeep offer is kept, trimmed or removed.`
- _Created:_ `2026-12-22`
- _Id:_ `3427626d`

- _Observation:_ `shared-inbox-model` adds a second step to housekeeping that reviews project inbox entries by age, and the session-start housekeeping offer is its only trigger, since nothing in ARC runs by itself. If that offer is removed, entries stop being reviewed unless someone starts housekeeping unprompted, which is how the project inbox went unread before.
- _Approach:_ If the offer goes, or shows less often, supply another trigger for the review in the same change. The project inbox view will show what is due, but it helps only someone who opens it.
- _Captured during:_ `shared-inbox-model` draft-design, 2026-12-22, from the route-out check at its draft's readiness.
