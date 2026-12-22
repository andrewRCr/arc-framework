## Description

### `[ ]` **Check editor-document provisioning when the store's `arc start` spawns a linked checkout**

- _Hold:_ `true`
- _Created:_ `2026-12-15`
- _Id:_ `80e90150`

- _Hold rationale:_ deferred at the 2026-12-15 drain (Owner, 7:49 am CT): a homeless atomic waiting for a queue;
  `project-manager.ARC` ranks the held pool (Owner, 2026-12-02).

- _Observation:_ No installed-CLI test checks that `arc start` on the ref store provisions editor documents (the
  generated directory and its clone-local exclude entry) in a spawned linked checkout.
  `e2e/store-lifecycle-start.e2e.test.ts` checks them only for an in-place start (`--here`); its spawned cases check the
  marker, checkout and branch. `integration/schema-command/work-unit-provisioning.test.ts` covers the shared
  reconciler's provisioning directly, but not its wiring from `start-store.ts`. The one installed-CLI check of a linked
  start's provisioning runs under the in-repo store, in `e2e/lifecycle-exit.e2e.test.ts`'s decomposition fixture case,
  which `cutover-decompose-removal` deletes.

- _Approach:_ Reset and assert the provisioning (`resetEditorDocumentsProvisioning`, `assertEditorDocumentsProvisioned`
  in `e2e/editor-document-helpers.ts`) around the spawned-mode start in `e2e/store-lifecycle-start.e2e.test.ts`.

- _Captured during:_ `cutover-decompose-removal` task generation, the task-list review's third pass (Owner-approved,
  2026-12-07).
