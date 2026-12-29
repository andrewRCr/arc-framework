## Inbound

### `[ ]` **Settle what the overlap read must establish before a merge given ahead rests on it**

- _Shapes:_ `` `draft-errand-merge-release.md` § The merge given ahead, the conditions ``
- _Created:_ `2026-12-23`
- _Id:_ `b3c7b3a7`

- _Observation:_ The merge given ahead passes only on an overlap read that is complete and clean, and nothing yet says
  what makes the read complete. `autonomy-levels`' draft review found ways today's read reports no overlap without
  having looked. An inventory it could not read comes back as a warning beside empty lists (`deriveStoreInFlight`). It
  takes branch tips from local and tracking refs, which can be stale (`readLocalInFlightRefSnapshot`). Its two probes
  can read different tips, so a commit between them shows in neither (`committedMatches`, `uncommittedMatches`). And an
  Errand repairs three defects (project inbox `eaf24b5e`): other owners' work dropped in team mode (`keepOwner`), paths
  Git quotes never matching (`readUncommittedPaths`), and a missing identity read as no overlap (`handleErrandCheck`).
  The read is advisory at the change gate today, so none of this has decided anything; as a merge condition each one
  lets a merge land over work the person never saw.
- _Approach:_ Settle in this unit's spec what the condition requires. The rule: it passes only on positive evidence, for
  every other in-flight work item, at every tip this clone can see for it, from a path read that loses nothing, all
  taken on one observation; anything the read cannot show fails the condition and brings today's merge ask. The ways
  today's read falls short are instances of that rule and not its definition: a warning or an unreadable inventory; a
  local head that differs from its tracking ref, where the read takes only the local one
  (`projectInFlightToOverlapRoster`); how fresh the refs are, and whether the check fetches; the two probes reading
  different tips, which the read can see, so it reads again, and a tip that keeps moving fails the condition (it takes a
  commit landing on another work item's branch inside the read's seconds, and costs one more read); and the three
  defects `eaf24b5e` repairs, which the first step waits for, or which this unit's spec takes if they have not landed.
  Movement after the last observation is a limit a re-read shares, so state it with its loss, how often and its route to
  closing. `autonomy-levels`' part 1 uses the same read for its break-out on a matched path, and takes this work itself
  if this unit has not landed when part 1 is built.
- _Captured during:_ `autonomy-levels` draft-design, at its readiness review

### `[ ]` **Settle what ends a merge given ahead when an older ARC build asks the person something**

- _Shapes:_ `The merge given ahead`
- _Created:_ `2026-12-24`
- _Id:_ `aa5a554c`

- _Observation:_ any later ask in the run is meant to end the word given at the change gate, unless the person repeats
  it there. An older build in the same checkout shows its usual asks and does not know the word, so it leaves the word
  on the Errand's record. Once a newer build is back, the merge command finds the word still standing. `autonomy-levels`
  met the same gap for a merge given with a queue's approval, by an independent review of its specification.
- _Approach:_ state it as a limit and build no check for it. An older build's stop leaves nothing a newer build can
  read, and a review or publication by the newer build at the same head does not show that no stop was made.
  `autonomy-levels` states the same limit for its own step: do not run the Errand on an older build while a merge given
  ahead stands.
- _Related:_ `spec-autonomy-levels.md`, D3.11 and § Rollout and compatibility.

### `[ ]` **Settle what a merge given ahead does while an ask waits for its reply**

- _Shapes:_ `The merge given ahead, at the change gate`
- _Created:_ `2026-12-28`
- _Id:_ `c7e99aaa`

- _Observation:_ any later ask is meant to end the word unless the person repeats it there, but nothing is written when
  the ask is made. If the session stops before the reply, the merge command finds the word still standing. The clearest
  case is a review run that was never recorded: its findings go to the person in a report of their own, with no response
  command (`code-review`, on a run that was not recorded), while a clean replacement review settles the head. Graded
  major in the review of `autonomy-levels`' amended spec.
- _Approach:_ settle in this unit's spec what is written before an ask is shown, or which asks the merge command can see
  for itself. Tying a repeated word to the look is too coarse, since one look's proposal can be replaced by another
  (`requireCurrentReviewAsk`). `autonomy-levels` cut repeating for its own step: any stop ends the merge for good, so
  nothing has to match an answer to its ask. Weigh the same rule here first.
- _Captured during:_ the review of `autonomy-levels`' amended spec.
