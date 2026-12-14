import { expect, it, onTestFinished } from "vitest";
import type { Store } from "../../src/lib/store/contract.js";
import { createRefStore, withRefReadSession } from "../../src/lib/store/create.js";
import { contentParseChannel, type ContentParseEvent } from "../../src/lib/store/diagnostics.js";
import { RecordReferenceSchema } from "../../src/lib/store/identity.js";
import { writeLineageRecord } from "../../src/lib/store/kinds/lineage/index.js";
import { PRODUCTION_REGISTRATIONS } from "../../src/lib/store/kinds/registrations.js";
import { createKindRegistry } from "../../src/lib/store/registry.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import {
  createStoreReconcilePrepareContext, queryRetiredOriginDisposition, storeLineageEnumeration,
} from "../../src/lib/work-unit/store-reconcile-context.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createRefReadFixture } from "../helpers/store/ref-read.js";
import { success } from "../helpers/store/suite-tools.js";

function observeLineageBodies(store: Store, onRead: () => void): Store {
  return { ...store, list: async input => {
    const listing = await store.list(input);
    if (input.family !== "lineage" || listing.status !== "ok" || listing.result.status !== "complete") return listing;
    const records = listing.result.records.map(record => ({ ...record, get content() {
      onRead();
      return record.content;
    } }));
    return { status: "ok", result: { ...listing.result, records } };
  } };
}

async function seedMeta(store: Store, name: string) {
  return success(await store.write({ action: "put", expected: null,
    reference: RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name } }),
    provenance: { verb: "test", lifecycleAction: "create" }, placement: { kind: "active" }, content: makeMetaFixture(name) }));
}

async function retireOrigin(store: Store, name: string) {
  const retired = await seedMeta(store, name);
  const owner = retired.reference.owner;
  if (owner.type !== "work-item" || !owner.uid) throw new Error("Missing work item fixture UID");
  if (!retired.version) throw new Error("Missing work item fixture version");
  const reference = RecordReferenceSchema.parse({ owner, kind: "lineage/transition" });
  const origin = { name: owner.name, uid: owner.uid };
  const content = writeLineageRecord({ schemaVersion: 2, origin, kind: "abandon", successors: [], incoming: [] });
  success(await store.batch({ provenance: { verb: "abandon", lifecycleAction: "abandon" }, writes: [
    { action: "remove", reference: retired.reference, expected: retired.version }, { action: "put", reference, expected: null, content },
  ] }));
  return { reference, origin };
}

it("reconciles with one parse per listed transition and no second content read", async () => {
  const f = await createRefReadFixture();
  const written = await seedMeta(f.store, "current");
  const blobIds: string[] = [];
  for (const name of ["left", "right"]) {
    const { reference } = await retireOrigin(f.store, name);
    const { ref, path } = expandStoredPath(reference);
    blobIds.push((await f.exec("git", ["rev-parse", `${ref}:${path}`])).stdout.trim());
  }
  const events: ContentParseEvent[] = [];
  const collect = (event: unknown) => { events.push(event as ContentParseEvent); };
  contentParseChannel.subscribe(collect);
  onTestFinished(() => { contentParseChannel.unsubscribe(collect); });
  let bodyReads = 0;
  await withRefReadSession(f.ports, async store => {
    const prepared = success(await createStoreReconcilePrepareContext(f.root,
      observeLineageBodies(store, () => { bodyReads++; }), "current", written.reference));
    expect(await prepared.context.enumerateTransitionRecords?.()).toMatchObject({ status: "valid", groups: [
      { origin: "left", records: [{ kind: "abandon" }] }, { origin: "right", records: [{ kind: "abandon" }] },
    ] });
  });
  const parses = events.filter(event => "kind" in event && event.kind === "lineage/transition");
  expect(parses.map(({ blobId }) => blobId).sort()).toEqual(blobIds.sort());
  expect(bodyReads).toBe(0);
});

it("reports corrupt lineage when a listing or exact UID read lacks parsed fields", async () => {
  const f = await createRefReadFixture();
  const { origin, reference } = await retireOrigin(f.store, "origin");
  const { reference: dependent } = await seedMeta(f.store, "dependent");
  const registry = createKindRegistry(PRODUCTION_REGISTRATIONS);
  const store = createRefStore({ ...f.ports, registry: {
    ...registry, "lineage/transition": { ...registry["lineage/transition"], parser: null },
  } });
  expect(success(await store.read({ reference })).fields).toBeUndefined();
  expect.soft(success(await storeLineageEnumeration(store)).enumeration).toEqual({ status: "namespace-corrupt", filename: "origin.json" });
  const inventory = { enumeration: { status: "valid" as const, groups: [] }, aliases: new Map<string, readonly string[]>() };
  expect(success(await queryRetiredOriginDisposition(store, dependent.owner, inventory,
    { origin: origin.name, reference: origin, dependentSlug: dependent.owner.name }))).toEqual({ status: "namespace-corrupt" });
});
