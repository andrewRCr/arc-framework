## Description

### `[ ]` **Load only what a saved-state listing or a full rebuild needs from the archive**

- _Created:_ `2026-12-28`
- _Kind:_ `Improve`
- _Area:_ `Storage and sync`
- _Waits on:_ `shared-inbox-model`, which is changing view-state.ts
- _Id:_ `f9354e0e`

A session rebuilding checkout files or refreshing a cohort view after a close can load every finished item's files, even
when those files are irrelevant.

- _Observation:_ two reads load every file of every finished item. Both go through `captureRefViewState`
  (`lib/store/ref/view-state.ts`), which loads every object of the refs it is given before anything is filtered.
    - A full rebuild: `planProjectionRebuild` lists every work item at the saved state, records that no checkout lays as
      a file included.
    - A refresh after a close in a checkout whose view is `cohort` (`arc.inflightView`): it lists the active items at the
      saved state (`readViewInventory`, `lib/store/projection/view-selection.ts`). A refresh whose owner listing came
      back incomplete takes the same route in any view. In a fixture with the cohort view on, one such refresh loaded 6
      files of 2 unrelated finished items and 18 of 6; with the default view it loaded none.
- _Approach:_ load only folder metadata and what the caller lays, compares or filters for. Keep the refusal for a saved
  state whose refs can't be read. Test that the files loaded stay the same as unrelated finished items are added, as
  `store-ref-archive-read-bounds.test.ts` does.
- _Related:_ `725e88ea` is the same cost in a listing of the current state by kind. `autonomy-levels` part 1 archives two
  more records for each Errand and relies on both.
- _Captured during:_ `archive-read-bounds`, whose plan left `view-state.ts` out; the cohort view came from its fix check.
