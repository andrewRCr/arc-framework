/** Revalidation through the command store keeps Git process starts flat as acquired records grow. */
import { expect, it } from "vitest";
import { countLoopStarts, createLoopWorkload, type LoopWorkload, type LoopWorkloadSize } from "../helpers/store/reconcile-loop-workload.js";
import { workUnitMetaPath } from "../../src/lib/store/lifecycle-write.js";
import { createStoreUserReferencePrepareContext } from "../../src/lib/user-reference-reconcile-store.js";
import { buildStoreCurrentWuReconcile } from "../../src/lib/work-unit/store-current-wu-reconcile.js";

async function expectFlatRevalidation(run: (workload: LoopWorkload) => Promise<void>): Promise<void> {
  const measure = async (size: LoopWorkloadSize) => {
    const workload = await createLoopWorkload(size);
    return countLoopStarts(workload.store, "revalidateLifecycleRecords", store => run({ ...workload, store }));
  };
  const small = await measure({ units: 2, words: 5, companions: 1 });
  const large = await measure({ units: 8, words: 20, companions: 4 });
  console.info("Git starts inside record revalidation", {
    small: { starts: small.starts, records: small.items }, large: { starts: large.starts, records: large.items },
  });

  expect(large.items).toBeGreaterThan(small.items);
  expect(small.starts).toBeGreaterThan(0);
  expect(large.starts).toBeGreaterThan(0);
  expect(large.starts).toBeLessThanOrEqual(small.starts);
}

it("keeps Git starts flat in session start's user-reference revalidation", async () => {
  await expectFlatRevalidation(async ({ root: cwd, store, slug: workUnit }) => {
    const result = await createStoreUserReferencePrepareContext({ cwd, store, identity: "andrew", workUnit });
    expect(result).toMatchObject({ status: "ok" });
  });
});

it("keeps Git starts flat when publication applies its current-unit reconcile", async () => {
  await expectFlatRevalidation(async ({ root, store, current, slug }) => {
    const reconcile = buildStoreCurrentWuReconcile(root, store);
    const metaPath = await workUnitMetaPath(root, current);
    const prepared = await reconcile.prepare({ slug, metaPath, reference: current.reference });
    expect(prepared.status).toBe("clean");
    expect((await reconcile.apply(prepared.prepared)).status).toBe("clean");
  });
});
