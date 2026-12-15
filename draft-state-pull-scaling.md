# Draft: state-pull-scaling

- **Origin:** [internal]: minted at the 2026-12-15 inbox drain from `86d41921`, the pull cost routed out of
  `store-cross-call-sharing` (task 6.3.c).
- **Purpose:** Keep the state pull's share of session start bounded as ended units accumulate, by reading each archive folder
  once per pull and checking ended-unit lifecycle only where something moved.

- **State:** fresh. The captured concern below is its whole content; nothing is derived yet.
- **Class:** `Heavy`: it needs a design for what proves nothing moved and how a standing notice stays visible.

---

## Concerns

### Bound the state pull's lifecycle checks by what moved, not by every ended unit

Captured as `86d41921`.

- _Observation:_ `store-cross-call-sharing` task 6.3.c (2026-12-15, at `17c7da370f`): on a 2,000-unit store whose
  state remote holds the checkout's own refs, so the pull merges nothing, the state pull is 3.4 s of session start on
  the m4 mini's Linux runner and 5.0 s on the desktop's WSL runner; at 200 units it is 470 ms. About 12% is repeated
  reading inside one pull: each archived unit's metadata is parsed four times and each archive folder decoded twice,
  since the pull keeps folder evidence by quarter ref and tip, not by folder. The other 88% is the pull's lifecycle
  checks (ended twice, pending ends, withdrawals, holds, reopens), which on every pull visit every ended unit's archive
  folders and history. In the WSL profile (the 5.0 s run) they add 1.6 s waiting on Git, 0.41 s starting Git
  processes and 0.17 s reading histories. The pull's Git start count barely grows with the store (eight more at 2,000
  units), so a start counter does not show this cost; wall time does. The checks were designed this way in
  `storage-ref-backend` (#1180): another machine's end is read from state on every pull, never from which merge brought
  its record. Evidence: `store-cross-call-sharing`'s notes, sections "Where the pull's work goes" and "Session start's
  pull share" (2026-12-15).
- _Approach:_ read each archive folder and metadata blob once per pull (about 0.4 s on the m4 mini at 2,000 units).
  Then skip or narrow the lifecycle checks when nothing they read has moved. That changes which standing notices a pull
  repeats, so it needs a design: what proves nothing moved, and how a standing problem stays visible. Measure on
  `store-cross-call-sharing`'s timing fixture (a state remote, 200 and 2,000 units), with wall time beside the counts.
- _Candidate home:_ `storage-ref-release-hardening`'s inbound beside `c69769d9`, or a new `state-storage` unit. Not
  `query-cache`, since no index of records reaches the pull (`store-cross-call-sharing` spec § 1.7).
- _Captured during:_ `store-cross-call-sharing` task 6.3.c, 2026-12-15.
