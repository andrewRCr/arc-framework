/** Seed a temporary repository's ref store in process, as the starting state a test that spawns the CLI reads. */
import { randomUUID } from "node:crypto";

import type { Store } from "../../../src/lib/store/contract.js";
import { createRefStore } from "../../../src/lib/store/create.js";
import { createDefaultRefStorePorts } from "../../../src/lib/store/default-ports.js";
import type { RecordReference } from "../../../src/lib/store/identity.js";
import { projectIdentityRecord } from "../../../src/lib/store/project-identity.js";
import type { StoreRecord } from "../../../src/lib/store/read.js";
import type { StoreRefusal } from "../../../src/lib/store/refusal.js";
import { findTrackedStateRefusal } from "../../../src/lib/store/selection.js";
import type { Slug } from "../../../src/lib/kernel/index.js";
import type { BatchInput, WriteResult } from "../../../src/lib/store/write.js";

type Put = Extract<BatchInput["writes"][number], { action: "put" }>;

/** One record to write: its reference, content, and, for a primary record, its placement and links. A record already
 * present, such as one `arc init` wrote, is replaced at the version the test read; any other is created. */
export type SeedRecord = Omit<Put, "action" | "expected"> & { readonly expected?: Put["expected"] };

/** A seeded record's reference, its owner's minted UID included, and the version it landed at. */
export interface SeededRecord { readonly reference: RecordReference; readonly version: NonNullable<WriteResult["version"]> }

const provenance = { verb: "fixture", lifecycleAction: "seed" } as const;
function refused(refusal: StoreRefusal, action = "seed"): Error {
  const remedy = refusal.code === "tracked-state" ? `\n${refusal.remedy.text}` : "";
  return new Error(`The store refused the ${action}: ${refusal.code}: ${refusal.condition}${remedy}`);
}

async function openFixtureStore(root: string, identity: Slug, action: "seed" | "read" | "removal"): Promise<Store> {
  const ports = createDefaultRefStorePorts({ checkoutRoot: root, backingRepository: async () => null });
  const tracked = await findTrackedStateRefusal(ports.exec);
  if (tracked !== null) throw refused(tracked, action);
  return createRefStore({ ...ports, identity: async () => identity });
}

/**
 * Write records in a repository's ref store, in one batch through the ref backend's ports, where the store a command
 * composes there reads them: under the repository's common Git directory, written as the given identity. A repository
 * whose `HEAD` tracks ARC state is refused before any write, as that composed store refuses every operation there.
 * @param root - The temporary repository's checkout.
 * @param identity - The ARC identity the writes run as.
 * @param records - The records to write, each absent unless it names the version it replaces.
 * @param verb - The verb the write runs under, for a kind that only some verbs may write.
 * @returns Each record's reference and version, in the order given.
 */
export async function seedStore(root: string, identity: Slug, records: readonly SeedRecord[], verb: string = provenance.verb): Promise<SeededRecord[]> {
  const store = await openFixtureStore(root, identity, "seed");
  const result = await store.batch({ provenance: { ...provenance, verb }, writes: records.map((record) => ({ ...record, action: "put", expected: record.expected ?? null })) });
  if (result.status !== "ok") throw refused(result.refusal);
  return result.result.writes.map(({ reference, version }) => {
    if (version === undefined) throw new Error("A seeded record landed with no version.");
    return { reference, version };
  });
}

/**
 * Read one record a repository's ref store holds, as the store a command composes there reads it, so a test can check
 * what a spawned verb wrote or replace the record at the version it read.
 * @param root - The temporary repository's checkout.
 * @param identity - The ARC identity the read runs as.
 * @param reference - The record to read.
 * @returns The record, refusing when the store holds none.
 */
export async function readStoreRecord(root: string, identity: Slug, reference: RecordReference): Promise<StoreRecord> {
  return readRecord(await openFixtureStore(root, identity, "read"), reference);
}

async function readRecord(store: Store, reference: RecordReference): Promise<StoreRecord> {
  const read = await store.read({ reference });
  if (read.status === "refused") throw refused(read.refusal, "read");
  return read.result;
}

/**
 * Remove one record from a repository's ref store at the version it holds, as a store verb retires one, so a test can
 * reach a state that record's absence decides.
 * @param root - The temporary repository's checkout.
 * @param identity - The ARC identity the write runs as.
 * @param reference - The record to remove.
 */
export async function removeStoreRecord(root: string, identity: Slug, reference: RecordReference): Promise<void> {
  const store = await openFixtureStore(root, identity, "removal");
  const held = await readRecord(store, reference);
  const result = await store.batch({ provenance,
    writes: [{ action: "remove", reference: held.reference, expected: held.version }] });
  if (result.status !== "ok") throw refused(result.refusal, "removal");
}

/**
 * Hold a project identity in a repository's ref store, as `arc init` records one, for a test whose repository never
 * initialized ARC but runs a verb that keys its records by the project.
 * @param root - The temporary repository's checkout.
 * @param identity - The ARC identity the write runs as.
 * @returns The project's ID.
 */
export async function seedProjectIdentity(root: string, identity: Slug): Promise<string> {
  const id = randomUUID();
  await seedStore(root, identity, [projectIdentityRecord(id)]);
  return id;
}
