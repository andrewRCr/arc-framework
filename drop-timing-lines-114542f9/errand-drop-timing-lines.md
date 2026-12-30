## Description

### `[ ]` **Keep ARC's own timing measurements out of ordinary output**

- _Created:_ `2026-12-29`
- _Id:_ `ad5ee809`

- _Kind:_ Fix
- _Area:_ Storage and sync

- _Observation:_ when a checkout's recent refreshes are slow, commands print lines such as `projection: <checkout>:
  fan-out median 924.3 ms exceeds 750 ms.` (`reportProjectionTripwires` in `lib/store/projection/timings.ts`), one for
  each slow checkout. With several checkouts open, one command printed seven. A person can do nothing with them, and
  they bury the command's own result.
- _Approach:_ show them only where someone asks about health, such as `arc health` or the projection status, which
  already formats the same text. If one should still reach a person unasked, say in plain words what is slow and what to
  do. Check ADR-049 for who the notice was meant for before moving it.
- _Captured during:_ a look at how the CLI presents itself, before launch
