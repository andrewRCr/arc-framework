/** Artifact alias resolution through the command store keeps Git starts flat as candidates grow. */
import { expect, it } from "vitest";
import { composeLoopPublication, composeLoopSession, countLoopStarts, createLoopWorkload, openCommandStore,
  type LoopWorkload, type LoopWorkloadSize } from "../helpers/store/reconcile-loop-workload.js";

async function measureAliasStarts(path: string, command: "session" | "publication", run: (workload: LoopWorkload) => Promise<void>, hideBatchMethods = false) {
  const measure = async (size: LoopWorkloadSize) => {
    const workload = await createLoopWorkload(size);
    return countLoopStarts(await openCommandStore(workload, command), "artifactAliasTransitions", store => run({ ...workload, store }), hideBatchMethods);
  };
  const small = await measure({ units: 2, words: 5, companions: 1 });
  const large = await measure({ units: 8, words: 20, companions: 4 });
  console.info(`Git starts inside artifact alias resolution for ${path}`, {
    small: { starts: small.starts, candidates: small.items }, large: { starts: large.starts, candidates: large.items },
  });

  expect(large.items).toBeGreaterThan(small.items);
  expect(small.starts).toBeGreaterThan(0);
  expect(large.starts).toBeGreaterThan(0);
  return { small, large };
}

it("keeps Git starts flat for artifact aliases in session start's current-unit probe", async () => {
  const { small, large } = await measureAliasStarts("session start", "session", async workload => {
    const result = await composeLoopSession(workload);
    expect(result.currentWuReconcile, JSON.stringify(result.active)).toMatchObject({ ok: true, value: { status: "clean" } });
  });
  expect(large.starts).toBeLessThanOrEqual(small.starts);
});

async function preparePublication(workload: LoopWorkload): Promise<void> {
  const { reconcile, op: { slug, metaPath } } = await composeLoopPublication(workload);
  expect((await reconcile.prepare({ slug, metaPath })).status).toBe("clean");
}

it("keeps Git starts flat for artifact aliases when publication prepares its current-unit reconcile", async () => {
  const { small, large } = await measureAliasStarts("publication prepare", "publication", preparePublication);
  expect(large.starts).toBeLessThanOrEqual(small.starts);
});

it("starts more Git processes for more artifact aliases without batched lookup", async () => {
  const { small, large } = await measureAliasStarts("publication prepare without batching", "publication", preparePublication, true);
  expect(large.starts).toBeGreaterThan(small.starts);
});
