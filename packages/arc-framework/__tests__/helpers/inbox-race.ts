/** two sessions interleaved at the store's write boundary, over a real ref store with every production grammar */
import { expect } from "vitest";
import { createKindRegistry } from "../../src/lib/store/registry.js";
import { PRODUCTION_REGISTRATIONS } from "../../src/lib/store/kinds/registrations.js";
import type { Store } from "../../src/lib/store/contract.js";
import type { RecordReference } from "../../src/lib/store/identity.js";
import type { StoreResult } from "../../src/lib/store/refusal.js";
import type { BatchInput, Mutation } from "../../src/lib/store/write.js";
import { bindInboxHarness } from "./inbox-harness.js";
import { createCountingStore } from "./store/counting-store.js";
import { createRefFixture } from "./store/ref-fixture.js";
import { seed } from "./store/suite-tools.js";

/** the inbox harness over its own temporary repository, with a second session's store on the same one */
export async function createInboxRaceHarness() {
  const harness = bindInboxHarness(await createRefFixture(createKindRegistry(PRODUCTION_REGISTRATIONS)));
  // every initialized project has this record, and without it a project record has no generation to observe
  await seed(harness.fixture, harness.fixture.reference("project-registry/identity"));
  return { ...harness, other: harness.fixture.reopen() };
}

/** whether a batch reaches the store with the observations its command sent, or without them */
export type ObservationMode = "kept" | "removed";

/** what one write of the raced command did */
export interface RacedWrite {
  /** the kinds, or families, the command read since its write before this one */
  reads: readonly string[];
  /** the records the command asked the store to compare, whether or not they were taken out */
  observed: readonly RecordReference[];
  landed: boolean;
  /** records the store wrote by merging an older version, rather than over the version the command had read */
  merged: readonly RecordReference[];
}

/** let another session write between each check and write of a command
 * @param store - the command's store
 * @param options - the other session's write, given the attempt's number from 1; whether it runs before the first write
 *   only or before every one; and whether observations reach the store
 * @returns the store to run the command on, and a growing account of each write it made
 */
export function raceWrites(store: Store, options: { rival: (attempt: number) => Promise<unknown>; on?: "first" | "every";
  observations?: ObservationMode }): { store: Store; writes: readonly RacedWrite[] } {
  const reading = createCountingStore(store), writes: RacedWrite[] = [];
  let attempts = 0;
  async function raced<T>(mutations: readonly Mutation[], observed: readonly RecordReference[],
    write: () => Promise<StoreResult<T>>): Promise<StoreResult<T>> {
    const reads = reading.observations().flatMap(({ operation, input }): string[] => operation === "read" ? [input.reference.kind]
      : operation === "list" ? [...input.kinds ?? [input.kind ?? input.family]] : []);
    attempts += 1;
    if (attempts === 1 || options.on === "every") await options.rival(attempts);
    const older: RecordReference[] = [];
    for (const { reference, expected } of mutations) {
      const current = await store.read({ reference });
      if (current.status === "ok" && current.result.version !== expected) older.push(reference);
    }
    const result = await write();
    writes.push({ reads, observed, landed: result.status === "ok", merged: result.status === "ok" ? older : [] });
    reading.reset();
    return result;
  }
  const batch: Store["batch"] = ({ observations, ...input }: BatchInput) => raced(input.writes,
    (observations ?? []).map(({ reference }) => reference), () => store.batch({ ...input,
      ...(observations === undefined || options.observations === "removed" ? {} : { observations }) }));
  const write: Store["write"] = input => raced([input], [], () => store.write(input));
  return { writes, store: new Proxy(reading.store, { get(target, key) {
    if (key === "batch") return batch;
    if (key === "write") return write;
    return Reflect.get(target, key, target) as unknown;
  } }) };
}

/** prove that a refusal rests on the observations: with them it holds and nothing is merged, and without them the same
 * race lands the write and the refusal's own assertions fail
 * @param scenario - runs the race once in a repository of its own, returning its writes and the refusal's assertions
 */
export async function expectObservationsToRefuse(scenario: (observations: ObservationMode) => Promise<{
  writes: readonly RacedWrite[]; assertRefused: () => void | Promise<void>;
}>): Promise<void> {
  const kept = await scenario("kept");
  await kept.assertRefused();
  expect(kept.writes[0]?.landed).toBe(false);
  expect(kept.writes.flatMap(({ merged }) => merged)).toEqual([]);
  const removed = await scenario("removed");
  expect(removed.writes[0]?.landed).toBe(true);
  await expect((async () => removed.assertRefused())()).rejects.toMatchObject({ name: "AssertionError" });
}
