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
- _Approach:_ Settle in this unit's spec what the condition requires: every owner's in-flight work listed; a warning or
  an unreadable inventory failing the condition, never passing it; how fresh the refs it reads must be, and whether the
  check fetches; and both probes reading one tip. Movement after the last observation is a limit a re-read shares, so
  state it with its loss, how often and its route to closing. `autonomy-levels`' part 1 uses the same read for its
  break-out on a matched path, and takes this work itself if this unit has not landed when part 1 is built.
- _Captured during:_ `autonomy-levels` draft-design, at its readiness review
