/** Authentic independently retired generations used to exercise ambiguous former names. */
import type { ReferenceBackend } from "./reference-backend.js";
import { createDecomposeHarness } from "./decompose-harness.js";
import { lifecycleSuccess } from "./lifecycle-harness.js";
import { createMemoryRemote } from "./sync.js";

/** Reconcile another clone's retired generation without acquiring a locally held name. */
export async function importRetiredAlias(store: ReferenceBackend, former: string, current: string): Promise<void> {
  await importFromClone(store, async independent => {
    await independent.seedRetiredWorkUnit(await independent.seedRenamedWorkUnit(former, current));
  });
}

/** bring in records another clone made while neither had seen the other's, so both can hold one name */
export async function importFromClone(store: ReferenceBackend,
  seed: (independent: ReturnType<typeof createDecomposeHarness>) => Promise<unknown>): Promise<void> {
  const independent = createDecomposeHarness();
  await seed(independent);
  const remote = createMemoryRemote();
  store.context.publication.remote = remote;
  lifecycleSuccess(await store.push());
  independent.store.context.publication.remote = remote;
  lifecycleSuccess(await independent.store.push());
  lifecycleSuccess(await store.push());
}
