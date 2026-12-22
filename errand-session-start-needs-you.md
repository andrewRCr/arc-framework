## Description

### `[ ]` **Stop session start repeating ended units' scratch folders, and stop advising a removal no verb can make**

- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `212efa8e`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ `arc user reconcile-references` reports each ended unit's scratch folder at every session start
  ("Work unit '<name>' has ended. Remove scratch folder <path> once nothing in it is wanted.",
  `lib/user-reference-scratch.ts`). It listed two on 2026-12-01; a `store-cross-call-sharing` session start listed
  nine on 2026-12-11. The folders are saved in the personal store ref (639 files under `scratch/work-unit/` that day),
  no verb removes a stored scratch folder, and a stored file cannot be removed (`293f4526`, `500576ea`), so a folder
  deleted on disk is likely laid again from the store (unverified) and the list only grows.
  `store-cross-call-sharing`'s Task 4.1 limits the report to the primary checkout; the primary still repeats it at
  every session start.
- _Approach:_ run after `store-cross-call-sharing` lands, since it changes the same session-start slot and its schema.
  First check whether a folder deleted on disk returns at the next refresh. Then list ended units' scratch folders in
  housekeeping and `arc status` instead of at every session start, and stop telling the person to remove a folder
  until a removal path exists. Whether ARC gets a verb that removes stored scratch is `500576ea`'s decision.
- _Related:_ the scratch-folder part of `f3c07f1d` (`cli-output-contract`'s inbound), which this takes over; its
  change-feed part stays there.
- _Owner:_ 2026-12-11, 8:06 am CT, "ok, agreed", to moving it out of `cli-output-contract` into an Errand that runs
  right after `store-cross-call-sharing` lands, ranked high.
- _Captured during:_ `project-manager.ARC`, the Owner's question about a `store-cross-call-sharing` session start's nine
  advisories, 2026-12-11.
