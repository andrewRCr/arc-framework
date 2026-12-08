/** Additive decomposition preserves the outcomes of ordered reads after a batch read fails. */
import { expect, it, vi } from "vitest";
import { createDecomposeOriginFixture } from "../../../fixtures/decompose-origin.js";
import { completeCutMapFixture } from "../../../fixtures/decompose-v4.js";
import { runStoreDecomposeAdditive } from "../../../../src/lib/decompose/additive.js";
import { prepareDecomposePreflight } from "../../../../src/lib/decompose/preflight.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import type { StoreRefusal } from "../../../../src/lib/store/refusal.js";

async function fixture() {
  const h = await createDecomposeOriginFixture();
  await h.seedMeta("consumer-a", { dependsOn: ["origin"] });
  await h.seedMeta("consumer-b", { dependsOn: ["origin"] });
  const preflight = await prepareDecomposePreflight(h.ctx, "origin");
  if (preflight.status === "refused") throw new Error(preflight.remedy.text);
  const input = { cutMap: completeCutMapFixture(preflight.result.machine), cutMapPath: "cut.json" };
  const read = vi.spyOn(h.store, "read");
  const batch = vi.spyOn(h.store, "batch");
  const readMany = vi.fn<NonNullable<Store["readMany"]>>();
  const store = Object.assign(h.store, { readMany });
  const ctx = { ...h.ctx, executor: { ...h.ctx.executor, store } };
  return { ctx, input, read, batch, readMany };
}

it("returns the exact retry for an earlier refusal when a later batch item throws", async () => {
  const { ctx, input, read, batch, readMany } = await fixture();
  let refusal: StoreRefusal | undefined;
  readMany.mockImplementation(async ({ references: [first, later] }) => {
    if (first === undefined || later === undefined) throw new Error("Expected two acquired records.");
    refusal = { code: "version-conflict", class: "recoverable", records: [first],
      condition: "The first record changed.", remedy: { text: "Prepare with the current record." } };
    const refused = { status: "refused" as const, refusal };
    read.mockResolvedValueOnce(refused).mockRejectedValueOnce(new Error("The later record failed to read.")).mockResolvedValueOnce(refused);
    await read({ reference: first });
    await read({ reference: later });
    throw new Error("Expected the later read to throw.");
  });

  const result = await runStoreDecomposeAdditive(ctx, "origin", "execute", input);
  expect(readMany).toHaveBeenCalledTimes(1);
  expect(refusal).toBeDefined();
  expect(result).toMatchObject({ status: "refused", reason: "version-conflict", class: "recoverable", locus: "batch",
    message: "The first record changed.", storeRefusal: refusal,
    remedy: { argv: ["arc", "decompose", "origin", "--execute", input.cutMapPath] } });
  expect(batch).not.toHaveBeenCalled();
});

it("applies the additive write when the ordered reads succeed after a batch read throws", async () => {
  const { ctx, input, read, batch, readMany } = await fixture();
  let firstFallbackRead = 0;
  readMany.mockImplementation(async () => {
    firstFallbackRead = read.mock.calls.length;
    throw new Error("Batch read failed.");
  });

  const result = await runStoreDecomposeAdditive(ctx, "origin", "execute", input);
  expect(result).toMatchObject({ status: "ok", result: { members: [{ slug: "member-a" }, { slug: "member-b" }] } });
  expect(readMany).toHaveBeenCalledTimes(1);
  const references = readMany.mock.calls[0]?.[0].references;
  expect(references).toHaveLength(2);
  expect(read.mock.calls.slice(firstFallbackRead)).toEqual(references?.map(reference => [{ reference }]));
  expect(batch).toHaveBeenCalledTimes(1);
});
