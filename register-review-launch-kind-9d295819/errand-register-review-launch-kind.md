## Description

### `[ ]` **Register the review launch record kind in the store before any build writes one**
- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `11c13ddb`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ `review-orchestration-right-sizing` adds one new stored record kind, the launch, which binds a look to its head (its spec, D1.2 and D1.16). A stored path that no registered kind admits keeps an older checkout's projected files at their old state for every unit until its CLI admits the path, so the kind has to be registered in `main` as a change of its own before any build writes a launch. Then a CLI that registers it is always the way back, also if that unit is abandoned. The unit's Phase 2 starts from a `main` that holds this registration (Owner-agreed, 2026-12-11, 12:59 pm CT, at that unit's task-list skeleton).
- _Approach:_ Add one create-only machine kind beside the other `review/*` kinds in `lib/store/registry.ts` (for example `review/launch` at `review/launch-<key>-<uid>.json`, as `review/decision` is registered), with the registry test that covers it. No writer and no content schema: the unit builds both. The name chosen here is the one the unit uses. In the same change, make the refusal for a review record its schema rejects (`decodeStoredReviewRecord` in `lib/store/kinds/review/access-shared.ts`) name updating this checkout's CLI, where a newer ARC may have written the record, beside restoring a valid version, which is all it names today. Test both remedies in the refusal. An older checkout then stops on that unit's new record shapes with a remedy that leads back (its spec, D1.16; the Owner, 2026-12-14, 9:17 am CT, at that unit's task-list grounding audit).
- _Captured during:_ `review-orchestration-right-sizing`'s `generate-tasks`, Pass 1
