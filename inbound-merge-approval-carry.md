## Inbound

### `[ ]` **Carry a person's confirmation with the merge approval, and leave a merge approval given ahead alone**

- _Shapes:_ `Open question 3, what autonomy-levels needs from the carry`
- _Created:_ `2026-12-23`
- _Id:_ `ed1fd147`

- _Observation:_ `autonomy-levels` adds two things at the merge. A person's confirmation before merge binds the exact
  head and follows the merge approval, so a clean base merge asks for both again. And a merge approval may be given
  ahead, for one Errand at its change gate or for a `determinate` list at a queue's approval, with the CLI checking its
  conditions at the exact head; that approval is bound to no head, so a clean base merge costs it nothing. No level or
  grant supplies merge authority, and a carry extends an approval a person gave without making one, so the two models do
  not conflict.
- _Approach:_ decide the merge approval and the confirmation together, on the one proof of an identical tree. Apply the
  carry only to an approval given at a merge ask, the ask a failed condition falls back to included. The decision record
  for the merge given ahead amends the same sentences, `DEV-RULES.ARC` § Merge authority and the exact-head sentence of
  § Review-Increment Invariant, and is built once `review-orchestration-right-sizing` lands; whichever change lands
  later carries the earlier one over. Until the carry lands, a confirmation is asked again after a clean base merge,
  which ended 11 of 172 landings since 2026-12-01.
- _Captured during:_ `autonomy-levels` draft-design.
