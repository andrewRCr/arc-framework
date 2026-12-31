/** Secondary store batches yield the command's readers and invalidate its configuration evidence. */
import { expect, it, vi } from "vitest";
import { createReferenceFixture } from "../helpers/store/reference-fixture.js";
import { seed } from "../helpers/store/suite-tools.js";
import { removalRecord, removeEntries, seedList } from "../helpers/store/removal-writes.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import type { Store } from "../../src/lib/store/contract.js";
import { runStoreRemote } from "../../src/lib/store/create.js";
import { createDefaultRefStorePorts } from "../../src/lib/store/default-ports.js";
import type { RefOperationScope } from "../../src/lib/store/ref/operation-scope.js";

type Commands = typeof import("../../src/lib/store/ref/commands.js");
const runRemote = vi.hoisted(() => vi.fn<Commands["runRefRemote"]>());
vi.mock("../../src/lib/store/ref/commands.js", async importOriginal => ({
  ...await importOriginal<Commands>(), runRefRemote: runRemote,
}));

async function withCommandScope(check: (scope: RefOperationScope, store: Store) => Promise<void>): Promise<void> {
  const exec = vi.fn(async () => { throw new Error("Unexpected Git call"); });
  const ports = createDefaultRefStorePorts({ checkoutRoot: "/unused", exec, backingRepository: async () => null });
  const result = { status: "ok", result: { layout: "default", remotes: [] } } as const;
  runRemote.mockImplementationOnce(async ({ operationScope }, store) => {
    if (!operationScope) throw new Error("The command did not receive its operation scope");
    await check(operationScope, store);
    return { status: "ok", result: { layout: "default", remotes: [] } };
  });
  expect(await runStoreRemote(ports)).toEqual(result);
  expect(exec).not.toHaveBeenCalled();
}

const operations = [["readMany", "lookupSlugs"], ["lookupSlugs", "readMany"]] as const;

for (const [operation, absent] of operations) {
  it.each(["ok", "refused", "throw"] as const)(`resets before ${operation} and refreshes after %s`, async outcome => withCommandScope(async scope => {
    const fixture = createReferenceFixture();
    const reference = fixture.reference("work-item/meta");
    const slug = SlugSchema.parse(reference.owner.name);
    if (outcome === "ok") await seed(fixture, reference, fixture.content(reference));
    const reads = [await fixture.store.read({ reference })];
    const matches = [await fixture.store.lookup({ kind: "slug", slug })];
    const failure = new Error("The secondary store failed.");
    const events: string[] = [];
    const reset = vi.spyOn(scope.batchReader, "reset").mockImplementation(async () => {
      await Promise.resolve();
      events.push("reset");
    });
    const key = {};
    const readConfig = vi.fn<() => Promise<number>>().mockResolvedValueOnce(1).mockResolvedValue(2);
    const config = () => scope.remember(key, "config", readConfig);
    expect(await config()).toBe(1);
    async function run(this: Store): Promise<void> {
      expect(this).toBe(source);
      events.push("batch");
      expect(await config()).toBe(1);
      if (outcome === "throw") throw failure;
    }
    const readMany = vi.fn<NonNullable<Store["readMany"]>>(async function (this: Store) {
      await run.call(this);
      return reads;
    });
    const lookupSlugs = vi.fn<NonNullable<Store["lookupSlugs"]>>(async function (this: Store) {
      await run.call(this);
      return matches;
    });
    const source = Object.assign(fixture.store, operation === "readMany" ? { readMany } : { lookupSlugs });
    const wrapped = scope.wrapStore(source);
    expect(wrapped).not.toHaveProperty(absent);

    const result = operation === "readMany"
      ? wrapped.readMany?.({ references: [reference] })
      : wrapped.lookupSlugs?.({ slugs: [slug] });
    expect(result).toBeInstanceOf(Promise);
    if (outcome === "throw") await expect(result).rejects.toBe(failure);
    else {
      expect(await result).toBe(operation === "readMany" ? reads : matches);
      expect(await result).toMatchObject([{ status: outcome }]);
    }
    if (operation === "readMany") expect(readMany).toHaveBeenCalledExactlyOnceWith({ references: [reference] });
    else expect(lookupSlugs).toHaveBeenCalledExactlyOnceWith({ slugs: [slug] });
    expect(events).toEqual(["reset", "batch"]);
    expect(reset).toHaveBeenCalledTimes(1);
    expect(await config()).toBe(2);
  }));
}

it("resets before the read of open work and refreshes after it", async () => withCommandScope(async scope => {
  const fixture = createReferenceFixture();
  const { reference } = await seed(fixture, fixture.reference("work-item/meta"));
  const reset = vi.spyOn(scope.batchReader, "reset");
  const readConfig = vi.fn<() => Promise<number>>().mockResolvedValueOnce(1).mockResolvedValue(2);
  const key = {}, config = () => scope.remember(key, "config", readConfig);
  expect(await config()).toBe(1);
  expect(await scope.wrapStore(fixture.store).openWork?.()).toMatchObject({ status: "ok", result: { items: [{ reference }], unread: [] } });
  expect(reset).toHaveBeenCalledTimes(1);
  expect(await config()).toBe(2);
}));

it("resets before the search for removals and refreshes after it", async () => withCommandScope(async scope => {
  const fixture = createReferenceFixture(), list = await seedList(fixture, "project-inbox/inbox", ["12345678"]);
  const removal = removalRecord(list.reference, "12345678");
  await removeEntries(fixture, list, [removal]);
  const reset = vi.spyOn(scope.batchReader, "reset");
  const readConfig = vi.fn<() => Promise<number>>().mockResolvedValueOnce(1).mockResolvedValue(2);
  const key = {}, config = () => scope.remember(key, "config", readConfig);
  expect(await config()).toBe(1);
  expect(await scope.wrapStore(fixture.store).pastRemovals?.({ lists: "all", ids: ["12345678"] })).toMatchObject({ status: "ok", result: { removals: [{ removal }] } });
  expect(reset).toHaveBeenCalledTimes(1);
  expect(await config()).toBe(2);
}));

it("resets before the search for a past version and refreshes after it", async () => withCommandScope(async scope => {
  const fixture = createReferenceFixture(), { reference, content } = await seedList(fixture, "project-inbox/inbox", ["12345678"]);
  const reset = vi.spyOn(scope.batchReader, "reset");
  const readConfig = vi.fn<() => Promise<number>>().mockResolvedValueOnce(1).mockResolvedValue(2);
  const key = {}, config = () => scope.remember(key, "config", readConfig);
  expect(await config()).toBe(1);
  expect(await scope.wrapStore(fixture.store).pastVersion?.({ reference, savedBy: new Date() })).toMatchObject({ status: "ok", result: { state: "saved", version: { content } } });
  expect(reset).toHaveBeenCalledTimes(1);
  expect(await config()).toBe(2);
}));

it("answers empty batches without yielding readers, calling the store, or refreshing configuration", async () => withCommandScope(async (scope, commandStore) => {
  const reset = vi.spyOn(scope.batchReader, "reset");
  const readMany = vi.fn(async () => []), lookupSlugs = vi.fn(async () => []);
  const source = Object.assign(createReferenceFixture().store, { readMany, lookupSlugs });
  const store = scope.wrapStore(source);
  const key = {};
  const readConfig = vi.fn(async () => "cached");
  await scope.remember(key, "config", readConfig);
  expect(await commandStore.readMany?.({ references: [] })).toEqual([]);
  expect(await commandStore.lookupSlugs?.({ slugs: [] })).toEqual([]);
  expect(await store.readMany?.({ references: [] })).toEqual([]);
  expect(await store.lookupSlugs?.({ slugs: [] })).toEqual([]);
  await scope.remember(key, "config", readConfig);
  expect(readConfig).toHaveBeenCalledTimes(1);
  expect(reset).not.toHaveBeenCalled();
  expect(readMany).not.toHaveBeenCalled();
  expect(lookupSlugs).not.toHaveBeenCalled();
}));
