/** A new generation takes a name only completed work items hold, while none of them has open conflicts. */
import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { canonicalize } from "../../src/lib/kernel/canonical/canonical-json.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { ConflictRecordSchema, OwnerIdentitySchema, RecordReferenceSchema, recordReferences, type StoreRecord } from "../../src/lib/store/index.js";
import { checkFormerSlug } from "../../src/lib/store/kinds/work-item/former-slug.js";
import { observeGeneration } from "../../src/lib/store/slug-history.js";
import type { Mutation } from "../../src/lib/store/write.js";
import { createRefFixture, type RefConformanceFixture } from "../helpers/store/ref-fixture.js";
import { seed, success, testProvenance } from "../helpers/store/suite-tools.js";

const completed = { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } as const;
const generation = () => recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: "shared", uid: randomUUID() }));

async function addConflict(f: RefConformanceFixture, record: StoreRecord) {
  const reference = RecordReferenceSchema.parse({ owner: record.reference.owner, kind: "work-item/conflict-record", key: "external-conflict" });
  const value = { reference: record.reference, content: record.content, version: record.version, formatVersion: record.formatVersion,
    ...(record.placement ? { placement: record.placement } : {}) };
  const label = { actor: "external-writer", time: "2026-01-01T00:00:00.000Z" };
  const content = canonicalize(ConflictRecordSchema.parse({ record: record.reference, location: { kind: "record" }, base: value,
    current: { value, label }, incoming: { value: null, label } }));
  success(await f.store.write({ action: "put", reference, expected: null, content, provenance: testProvenance }));
  return success(await f.store.read({ reference }));
}

it("refuses a new generation while an unobserved completed one has open conflicts, and admits it once they are resolved", async () => {
  const f = await createRefFixture({ "work-item/record": { check: checkFormerSlug } });
  const observed = await seed(f, generation(), undefined, completed);
  const held = await seed(f, generation(), undefined, completed);
  const conflict = await addConflict(f, held);
  expect(success(await f.store.read({ reference: held.reference })).conflicts).toHaveLength(1);
  const next = generation();
  const create: Mutation = { action: "put", reference: next, expected: null, content: f.content(next), placement: { kind: "active" } };
  const batch = () => f.store.batch({ writes: [create], provenance: testProvenance, observations: [observeGeneration(observed)] });
  const refused = await batch();
  expect(refused.status).toBe("refused");
  expect(JSON.stringify(refused)).toContain("work-item.former-slug");
  expect(JSON.stringify(refused)).toContain(held.reference.owner.type === "work-item" ? held.reference.owner.uid : "uid");
  expect(await f.store.read({ reference: next })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
  success(await f.store.write({ action: "remove", reference: conflict.reference, expected: conflict.version, resolves: [conflict.reference],
    provenance: testProvenance }));
  success(await batch());
  expect(success(await f.store.read({ reference: next })).placement).toEqual({ kind: "active" });
});
