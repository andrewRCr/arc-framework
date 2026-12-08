/** Artifact alias resolution through the command store keeps Git starts flat as candidates grow. */
import { expect, it } from "vitest";
import { countLoopStarts, createLoopWorkload, type LoopWorkload, type LoopWorkloadSize } from "../helpers/store/reconcile-loop-workload.js";
import { runCurrentWuReconcileSessionProbe } from "../../src/lib/session-init/current-wu-reconcile.js";
import { workUnitMetaPath } from "../../src/lib/store/lifecycle-write.js";
import { buildStoreCurrentWuReconcile } from "../../src/lib/work-unit/store-current-wu-reconcile.js";

async function expectFlatAliasStarts(path: string, run: (workload: LoopWorkload) => Promise<void>): Promise<void> {
  const measure = async (size: LoopWorkloadSize) => {
    const workload = await createLoopWorkload(size);
    return countLoopStarts(workload.store, "artifactAliasTransitions", store => run({ ...workload, store }));
  };
  const small = await measure({ units: 2, words: 5, companions: 1 });
  const large = await measure({ units: 8, words: 20, companions: 4 });
  console.info(`Git starts inside artifact alias resolution for ${path}`, {
    small: { starts: small.starts, candidates: small.items }, large: { starts: large.starts, candidates: large.items },
  });

  expect(large.items).toBeGreaterThan(small.items);
  expect(small.starts).toBeGreaterThan(0);
  expect(large.starts).toBeGreaterThan(0);
  expect(large.starts).toBeLessThanOrEqual(small.starts);
}

it("keeps Git starts flat for artifact aliases in session start's current-unit probe", async () => {
  await expectFlatAliasStarts("session start", async ({ root, store, current, slug }) => {
    const metaPath = await workUnitMetaPath(root, current);
    const result = await runCurrentWuReconcileSessionProbe({ store }, { slug, metaPath, checkoutPath: root });
    expect(result.status).toBe("clean");
  });
});

it("keeps Git starts flat for artifact aliases when publication prepares its current-unit reconcile", async () => {
  await expectFlatAliasStarts("publication prepare", async ({ root, store, current, slug }) => {
    const metaPath = await workUnitMetaPath(root, current);
    const op = { slug, metaPath, apply: true };
    const result = await buildStoreCurrentWuReconcile(root, store).prepare(op);
    expect(result.status).toBe("clean");
  });
});
