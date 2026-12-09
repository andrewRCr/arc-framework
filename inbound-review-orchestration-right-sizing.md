# Inbound

## Inbound

### `[ ]` **Render a look's findings by their stable identity, and qualify a reference to an earlier look by that look**
- _Shapes:_ `D2.5 — One ask per look: how the ask labels findings and refers to earlier looks`
- _Created:_ `2026-12-09`
- _Id:_ `86f00399`

- _Observation:_ `storage-ref-backend`'s disposition reports numbered findings `F1`…`Fn` per look by position
  (`reportEntries` in `disposition-report.ts`). A trend rationale citing pass-1 findings by their labels rendered beside
  that look's own F2 and F8 (caught before approval); and with a carried-forward finding put first, report numbers
  differed from the aggregate's from F8 on, while commit footers cited report numbers. Split from
  `chunk-scope-binding`'s inbound `104d9860` at its owner's pass: the identity half, one finding identity qualified by
  the look, minted at the series-bound attest and kept unchanged through the disposition set and the commit body, is
  folded there.
- _Approach:_ render each finding in the ask by that identity, or by a label the result maps back to it, and qualify
  any reference to an earlier look's finding by that look.
- _Captured during:_ `chunk-scope-binding`'s draft design, 2026-12-09; route agreed with `create-spec.RORS` at 7:29 am
  CT and by the Owner at 7:36 am CT.

