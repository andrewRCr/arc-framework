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

### `[ ]` **Decide whether the carry covers a merge approval given ahead for one Errand**

- _Shapes:_ `Open question 3, what autonomy-levels needs from the carry`
- _Created:_ `2026-12-30`
- _Id:_ `b2a53297`

- _Observation:_ `errand-merge-release` now binds a word given ahead for one Errand to its exact head, as a merge
  approval is bound today (ADR-051), so any merge of the base into the Errand's branch leaves the head with no word and
  the merge ask comes back. Entry `ed1fd147` says the opposite of that word, that it "is bound to no head, so a clean
  base merge costs it nothing", and applies the carry only to an approval given at a merge ask. That still holds for a
  word given with a queue's approval, which names no head. A word given at a change gate, a findings ask or the author
  check's ask is now a merge approval at an exact head, and this unit's proof of an identical tree applies to it as to
  any other.
- _Approach:_ decide whether the carry covers such a word. If it does, the word is an entry in the work item's autonomy
  log that names its head, so the carry needs a rule for which head a carried word then covers and how the log shows it.
  Until then `errand-merge-release` states the loss as a limit: where a host requires a current branch, a word seldom
  reaches a merge.
- _Captured during:_ `errand-merge-release` draft-design.
