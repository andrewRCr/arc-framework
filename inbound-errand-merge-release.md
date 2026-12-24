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
- _Approach:_ `autonomy-levels` adds a condition: its log must hold an act on the exact head, so a head an older build
  produced brings the merge ask. An Errand with no grant has no log, so this step needs evidence of its own, such as the
  head that the newer build itself reviewed or published. An older build that asks and moves no head leaves no trace,
  which can stay a stated limit.
- _Related:_ `spec-autonomy-levels.md`, D3.11 and § Rollout and compatibility.
