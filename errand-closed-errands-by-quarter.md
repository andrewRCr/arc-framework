## Description

### `[ ]` **Lay closed Errands in their own folder in each quarter, in close order, below the archived units**
- _Created:_ `2026-12-16`
- _Id:_ `fb97700e`

- _Observation:_ `.arc/completed/2026-q4/` holds 49 archived units as numbered folders (`01_grounded-planning-review`
  to `48_frontline-lane-removal`), then 137 closed Errand records laid flat beside them as
  `errand-<slug>.md` (`lib/layout/projection.ts`, `errand-description`), sorted only by slug, with no order or date. The
  units read as an ordered list and the Errands as an unordered pile underneath, which grows by several a day. The
  Owner (3:25 pm CT 2026-12-16): "you open the backlog/ and it's a nice, ordered list of completed design units...
  then underneath that, a gigantic pile of unordered errand records ... we need a better solution".
- _Approach:_ group closed Errands by kind as `in-flight-by-kind` (#1536) grouped in-flight work. Lay them under
  `.arc/completed/<quarter>/errands/` and name each so it sorts in close order: its close date, if its record holds
  one, or else a close sequence within the quarter, as units get. A folder sorts after the numbered unit folders. Carry
  #1536's edge cases: save an edit laid at the old path before the move, and refuse a file left in the old place,
  as its fixes `0cb66af838` and `e2ab90fd52` do. Update `identification.ts`'s matching. Test a quarter holding units and
  Errands, and an edit open across the move. The laid layout is regenerable, so the stored records are unchanged.
- _Captured during:_ `project-manager.ARC`, the Owner's look at `.arc/completed/` in the explorer, 2026-12-16.
