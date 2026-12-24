## Inbound

### `[ ]` **Settle what authority a forward amendment has at `hands-off` and `design-delegated`**

- _Shapes:_ `` `draft-merge-ready-and-design-delegation.md` § What this unit delivers ``
- _Created:_ `2026-12-23`
- _Id:_ `c970aa62`

- _Observation:_ The autonomy-levels model says that at `design-delegated` the agent makes design calls inside the unit,
  bounded by the approved spec, and that at `hands-off` it may also amend its own unapproved spec forward, logged
  (`spec-autonomy-levels.md`, D1.2; `draft-merge-ready-and-design-delegation.md`, § Design calls). Two rules the model
  keeps say otherwise as written: `amend-design` reserves its spec-depth and design arms to the person's authorization
  (§ Authority by arm), and `DEV-RULES.ARC` § Rule Authority keeps pre-commitment text out of the agent's hands. The
  model names neither as changed, so two builders would differ on whether such an amendment needs the person.
- _Approach:_ Settle in this unit's spec which amendments an agent may make at each of the two levels, what record each
  leaves and where the person sees it, and which rule text changes with it. Nothing offers either level until this unit
  is built.
- _Captured during:_ `autonomy-levels` draft-design, at its readiness review
