# Inbound

## Inbound

### `[ ]` **Amend the spec's restatements of `errand-merge-release`'s first step to follow its settled draft**

- _Shapes:_ `` `spec-autonomy-levels.md`: § Prerequisites, D2.4, D2.5, D2.7, D2.8, D3.11, D3.12 ``
- _Created:_ `2026-12-30`
- _Id:_ `575956ef`

- _Observation:_ `draft-errand-merge-release.md` is approved as ready. It settles the first step's asks, conditions and
  record, which this spec restates, and its rule is that every passage here restating them, the log's entries included,
  follows the draft. Known today: (1) § Prerequisites, D2.7 and D3.11 say the merge is given ahead at the change gate; a
  word is given at three asks, a change gate, a findings ask and the author check's ask, and may be given again. (2) §
  Prerequisites lists the conditions; the draft's table replaces the list. New there: a word for this head and this
  clone, not ended; the step on, with the path and size settings as the last word names them and read from the base
  branch's copy, where the list says as first shown (A8); every required check passed and at least one run and
  succeeded; the host's review verdict clear, where the list says no review the host requires missing; no grant shown in
  the log. A conflict with the base is what today's merge refuses and no added condition. (3) D2.8's confirmation shows
  the merge method; the host's merge policy joins it, since both steps compare it with what the person was shown. (4)
  D2.5: a word and its ending take one entry type of their own, written with no grant, so `change` entries stay the sign
  of a grant, and the act entry names the word where there is no grant and holds the evidence for each condition (D2.4).
  (5) D2.5 and D3.11 say the close entry names the merge's record; the draft has it name the landing, since a retried
  merge or one made on the host leaves no one admission to name (D3.12). (6) Whichever unit lands first builds the act
  and close entries, their parser and the halt on an entry a build does not know; this unit builds the check that a log
  shows a grant, in either order. (7) The chosen complete pass stored inside the ceiling (§ Prerequisites; A15, A16) is
  built as #1687, and that unit's switch-on waits on it too.
- _Approach:_ One amendment to the spec, finding each restatement by search and checking it against the draft's § The
  merge given ahead.
- _Captured during:_ `errand-merge-release`'s draft approval

### `[ ]` **Settle how an autonomy-log entry states its type, with `errand-merge-release`**

- _Shapes:_ `` `spec-autonomy-levels.md`: D2.5 ``
- _Created:_ `2026-12-30`
- _Id:_ `c8581de2`

- _Observation:_ `errand-merge-release` adds one entry type to the autonomy log, for a word and its ending, and each
  unit's build must read the other's entries: the merge command halts on an entry whose type or fields its build does
  not know. The log's kind manages no fields today, so its parser checks an entry's ID alone (`parseEntryList`). How an
  entry states its type belongs to D2.5, and that unit's draft leaves it to be settled here before its own spec is
  reviewed.
- _Captured during:_ `errand-merge-release`'s draft approval

### `[ ]` **Decide whether a merge given with a queue's approval takes the first step's project switch**

- _Shapes:_ `` `spec-autonomy-levels.md`: D3.11; § Rollout and compatibility ``
- _Created:_ `2026-12-30`
- _Id:_ `b7dbb7a1`

- _Observation:_ `errand-merge-release`'s first step is on only where a project sets a switch and names a path list in
  its tracked settings, read from the base branch's copy. Its draft has the second step (D3.11) read that same path
  list, and leaves to this unit whether the second step also requires the switch. A grant holds the second step (D2.3),
  yet `autonomy.ceiling` allows grants by default (§ Rollout and compatibility), so a project that named its paths and
  left the switch off could otherwise take a merge given with a queue.
- _Captured during:_ `errand-merge-release`'s draft approval
