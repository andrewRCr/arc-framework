## Inbound

### `[ ]` **Settle how approvals combine when one Errand takes several approved entries**

- _Shapes:_ `One Errand, several entries`
- _Created:_ `2026-12-24`
- _Id:_ `1a28da93`

- _Observation:_ `autonomy-levels` lets a person approve queue entries ahead, each with its own grant to run without
  stops. A start takes one entry today, so that design gives an Errand opened from several entries no grant and leaves
  the rule to the change that adds such a start. The approvals can differ: one may include the merge and another not,
  the review limits may differ, and a person approved each concern and never the combined one.
- _Approach:_ decide whether the combined Errand gets no grant, only what every approval hands over, or a new
  confirmation that names all the entries. Until it is decided, such an Errand keeps today's stops. Linking an entry
  into an Errand already running under a grant suspends that grant.
