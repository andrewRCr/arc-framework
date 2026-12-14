/** Revalidation through the command store keeps Git process starts flat as acquired records grow. */
import { expect, it } from "vitest";
import { composeLoopPublication, composeLoopSession, countLoopStarts, createLoopWorkload, openCommandStore,
  type LoopWorkload, type LoopWorkloadSize } from "../helpers/store/reconcile-loop-workload.js";

async function measureRevalidation(path: string, command: "session" | "publication", run: (workload: LoopWorkload) => Promise<void>, hideBatchMethods = false) {
  const measure = async (size: LoopWorkloadSize) => {
    const workload = await createLoopWorkload(size);
    return countLoopStarts(await openCommandStore(workload, command), "revalidateLifecycleRecords", store => run({ ...workload, store }), hideBatchMethods);
  };
  const small = await measure({ units: 2, words: 5, companions: 1 });
  const large = await measure({ units: 8, words: 20, companions: 4 });
  console.info(`Git starts inside record revalidation for ${path}`, {
    small: { starts: small.starts, records: small.items }, large: { starts: large.starts, records: large.items },
  });

  expect(large.items).toBeGreaterThan(small.items);
  expect(small.starts).toBeGreaterThan(0);
  expect(large.starts).toBeGreaterThan(0);
  return { small, large };
}

it("does not re-read acquired user-reference records during session start", async () => {
  const workload = await createLoopWorkload({ units: 2, words: 5, companions: 1 });
  const measured = await countLoopStarts(await openCommandStore(workload, "session"), "revalidateLifecycleRecords",
    store => composeLoopSession({ ...workload, store }));
  expect(measured.result.userReferenceReconcile, JSON.stringify(measured.result.active))
    .toMatchObject({ ok: true, value: { authority: { status: "ready" } } });
  expect({ calls: measured.calls, records: measured.items, starts: measured.starts }).toEqual({ calls: 0, records: 0, starts: 0 });
});

async function applyPublication(workload: LoopWorkload): Promise<void> {
  const { reconcile, op } = await composeLoopPublication(workload);
  const prepared = await reconcile.prepare(op);
  expect(prepared.status).toBe("clean");
  expect((await reconcile.apply(prepared.prepared)).status).toBe("clean");
}

it("keeps Git starts flat when publication applies its current-unit reconcile", async () => {
  const { small, large } = await measureRevalidation("publication apply", "publication", applyPublication);
  expect(large.starts).toBeLessThanOrEqual(small.starts);
});

it("starts more Git processes for more revalidation records without batched reads", async () => {
  const { small, large } = await measureRevalidation("publication apply without batching", "publication", applyPublication, true);
  expect(large.starts).toBeGreaterThan(small.starts);
});
