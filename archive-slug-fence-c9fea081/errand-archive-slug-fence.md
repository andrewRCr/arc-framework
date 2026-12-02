## Description

### `[ ]` **Refuse archive's prepared batch when a second live UID has taken the slug since its preparation**
- _Created:_ `2026-11-27`
- _Id:_ `2786add0`

- _Observation:_ with two stores that each minted the same slug, a pull between archive's preparation and its
  admission leaves a fresh lookup `ambiguous-match`, yet the prepared batch archives the first UID, and archive has no
  inverse.

- _Approach:_ at admission, check that the slug still selects the prepared UID (`checkMetaArchiveInventory`,
  `lib/store/kinds/meta/lifecycle-rules.ts`), and add the case to the fence harness
  (`integration/store-ref-fence.test.ts`). _Shapes:_ whether archive needs a slug fence or the inventory check
  covers it.

- _Scope:_ after the window, after both canaries and the rename-history Errand (Owner, 12:42 pm CT 2026-11-27).

- _Captured during:_ `cutover-flip`'s verification, Task 7.1 (Owner, 10:54 am CT 2026-11-27, "Yes, agreed": capture,
  no change before the window; finding D4); placed by `project-manager.ARC`.
