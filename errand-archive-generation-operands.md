## Description

### `[ ]` **Refuse a prepared archive when its typed former slug changes holders before admission**
- _Created:_ `2026-12-02`
- _Id:_ `88b4e48d`

- _Observation:_ `arc archive <former-slug>` resolves the operand to the work unit's current name before preparation,
  and admission checks only that name. A pull that brings a live holder of the typed slug (such as a cohort) between
  preparation and admission leaves a fresh `arc archive <former-slug>` refusing, yet the prepared batch archives the
  generation the slug named when the command began.

- _Approach:_ carry the typed operand into archive admission (archive params, caller provenance and its commit
  trailer, the write-check writer) and require its lookup to still select the prepared generation in
  `checkMetaArchiveInventory` (`lib/store/kinds/meta/lifecycle-rules.ts`); cover it beside the fence case for a second
  live generation (`integration/store-ref-fence.test.ts`).

- _Captured during:_ `archive-slug-fence`'s review, Astra pass 1 finding F2 (Owner, 1:31 pm CT 2026-12-02, "Fix
  F1+F3, capture F2").
