/** Decomposition reads must pass through its invocation-local cache. */
import { expect, it, vi } from "vitest";
import { decomposeReadCache } from "../../../../src/lib/decompose/read-cache.js";
import { createReferenceFixture } from "../../../helpers/store/reference-fixture.js";
import { seed, success } from "../../../helpers/store/suite-tools.js";

it("hides both underlying batch operations and still caches individual reads", async () => {
  const fixture = createReferenceFixture();
  const reference = fixture.reference("personal/document");
  const record = await seed(fixture, reference, "Observed once.\n");
  const readMany = vi.fn(async () => []), lookupSlugs = vi.fn(async () => []);
  const source = Object.assign(fixture.store, { readMany, lookupSlugs });
  const read = vi.spyOn(source, "read");
  const cached = decomposeReadCache(source);
  for (const operation of ["readMany", "lookupSlugs"]) {
    expect(source).toHaveProperty(operation);
    expect(cached).not.toHaveProperty(operation);
    expect(operation in cached).toBe(false);
    expect(Reflect.ownKeys(cached)).not.toContain(operation);
    expect(Object.getOwnPropertyDescriptor(cached, operation)).toBeUndefined();
  }
  const input = { reference: record.reference };
  expect(success(await cached.read(input))).toEqual(record);
  expect(success(await cached.read(input))).toEqual(record);
  expect(readMany).not.toHaveBeenCalled();
  expect(lookupSlugs).not.toHaveBeenCalled();
  expect(read).toHaveBeenCalledExactlyOnceWith(input);
});

it("holds a record's whole history even when the first read could have stopped early", async () => {
  const fixture = createReferenceFixture();
  const record = await seed(fixture, fixture.reference("personal/document"), "Observed once.\n");
  const history = vi.spyOn(fixture.store, "history");
  const cached = decomposeReadCache(fixture.store);
  await cached.history({ reference: record.reference, through: { version: record.version } });
  await cached.history({ reference: record.reference });
  expect(history).toHaveBeenCalledExactlyOnceWith({ reference: record.reference });
});
