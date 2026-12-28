/** atomic batches, record-bound freshness, saved states and provenance history. */

import { timeStoreSetup } from "./profile-timing.js";
import { expect } from "vitest";
import { KIND_REGISTRY, RecordReferenceSchema, sameReference, type KindId, type Mutation, type RecordReference, StoreRefusalSchema } from "../../../src/lib/store/index.js";
import type { ConformanceFixture } from "./fixture-contract.js";
import { assertion, everyKind, seed, success, testProvenance, update, mutationOf, type SuiteContext } from "./suite-tools.js";
import { registerObservationAssertions } from "./suite-observations.js";

function mutable(kind: KindId): boolean { return !["create-only", "write-once"].includes(KIND_REGISTRY[kind].writerRule); }

/** Register all-or-nothing batches including removals and shared provenance.
 * @param context - item 4 context.
 */
export function registerBatchAssertions(context: SuiteContext): void {
  registerObservationAssertions(context);
  assertion(context, "personal", "unknown-write-and-batch-input-refusal", async (fixture) => {
    const { first, second, before, extraWrite } = await timeStoreSetup(async () => {
      const first = await seed(fixture, fixture.reference("personal/document"));
      const second = await seed(fixture, fixture.reference("personal/document", "two"));
      const before = await fixture.settle();
      const extraWrite = { ...update(fixture, first), unknownInput: true };
      return { first, second, before, extraWrite };
    });
    expect(await fixture.store.write(extraWrite)).toMatchObject({ status: "refused", refusal: { code: "record-malformed" } });
    expect(await fixture.settle()).toBe(before);
    expect(success(await fixture.store.read({ reference: first.reference }))).toEqual(first);
    const extraMutation = { ...mutationOf(update(fixture, second)), unknownInput: true };
    expect(await fixture.store.batch({ writes: [mutationOf(update(fixture, first)), extraMutation], provenance: testProvenance }))
      .toMatchObject({ status: "refused", refusal: { code: "record-malformed" } });
    expect(await fixture.settle()).toBe(before);
    expect(success(await fixture.store.read({ reference: first.reference }))).toEqual(first);
    expect(success(await fixture.store.read({ reference: second.reference }))).toEqual(second);
    success(await fixture.store.batch({ writes: [mutationOf(update(fixture, first)), mutationOf(update(fixture, second))], provenance: testProvenance }));
    expect(success(await fixture.store.read({ reference: first.reference })).content).toBe(fixture.content(first.reference, "changed"));
    expect(success(await fixture.store.read({ reference: second.reference })).content).toBe(fixture.content(second.reference, "changed"));
  });
  assertion(context, "personal", "derived-status-root-write-and-batch-refusal", async (fixture) => {
    const { existing, derived, before, put } = await timeStoreSetup(async () => {
      const existing = await seed(fixture, fixture.reference("personal/document"));
      const derived = RecordReferenceSchema.parse({ ...existing.reference, key: "STATUS.USER.md" });
      const before = await fixture.settle();
      const put = { action: "put" as const, reference: derived, expected: null, content: "derived status", provenance: testProvenance };
      return { existing, derived, before, put };
    });
    expect(await fixture.store.write(put)).toMatchObject({ status: "refused", refusal: { remedy: { text: expect.any(String) } } });
    expect(await fixture.store.batch({ writes: [mutationOf(update(fixture, existing)), mutationOf(put)], provenance: testProvenance })).toMatchObject({ status: "refused" });
    expect(await fixture.settle()).toBe(before);
    expect(success(await fixture.store.read({ reference: existing.reference }))).toEqual(existing);
    expect(await fixture.store.read({ reference: derived })).toMatchObject({ status: "refused" });
    success(await fixture.store.write(update(fixture, existing)));
  });
  everyKind(context, "batch-stale-all-or-nothing", async (fixture, reference) => {
    const { first, second, third, currentFirst, currentSecond, before } = await timeStoreSetup(async () => {
      const first = await seed(fixture, reference);
      const second = await seed(fixture, fixture.reference(reference.kind, "two"));
      const third = await seed(fixture, fixture.reference(reference.kind, "three"));
      success(await fixture.store.write(update(fixture, first)));
      success(await fixture.store.write(update(fixture, second)));
      const currentFirst = success(await fixture.store.read({ reference: first.reference }));
      const currentSecond = success(await fixture.store.read({ reference: second.reference }));
      const before = success(await fixture.store.version());
      return { first, second, third, currentFirst, currentSecond, before };
    });
    const result = await fixture.store.batch({ writes: [first, second, third].map((record) => mutationOf(update(fixture, record))), provenance: testProvenance });
    expect(result).toMatchObject({ status: "refused", refusal: { code: "version-conflict", records: [first.reference, second.reference] } });
    expect(success(await fixture.store.version())).toBe(before);
    expect(success(await fixture.store.read({ reference: first.reference }))).toEqual(currentFirst);
    expect(success(await fixture.store.read({ reference: second.reference }))).toEqual(currentSecond);
    expect(success(await fixture.store.read({ reference: third.reference }))).toEqual(third);
  }, (kind) => mutable(kind) && KIND_REGISTRY[kind].merge === "single-writer");
  assertion(context, "work-item", "batch-mixed-atomic-write-and-removal", async (fixture) => {
    const { remove, change, writes } = await timeStoreSetup(async () => {
      const remove = await seed(fixture, fixture.reference("work-item/meta"));
      const change = await seed(fixture, fixture.reference("work-item/meta", "two"));
      const writes: Mutation[] = [{ action: "remove", reference: remove.reference, expected: remove.version }, mutationOf(update(fixture, change))];
      return { remove, change, writes };
    });
    const landed = success(await fixture.store.batch({ writes, provenance: testProvenance }));
    expect(landed.writes).toHaveLength(2);
    expect(await fixture.store.read({ reference: remove.reference })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    expect(success(await fixture.store.read({ reference: change.reference })).content).toBe(fixture.content(change.reference, "changed"));
  });
  assertion(context, "work-item", "batch-shared-ID-in-changes-and-history", async (fixture) => {
    const { remove, change, before } = await timeStoreSetup(async () => {
      const remove = await seed(fixture, fixture.reference("work-item/meta"));
      const change = await seed(fixture, fixture.reference("work-item/meta", "two"));
      const before = await fixture.settle();
      return { remove, change, before };
    });
    const landed = success(await fixture.store.batch({ writes: [
      { action: "remove", reference: remove.reference, expected: remove.version }, mutationOf(update(fixture, change)),
    ], provenance: testProvenance }));
    const changes = success(await fixture.store.changes({ from: before, to: await fixture.settle() }));
    expect(changes).toHaveLength(2);
    expect(changes.every((entry) => "batchId" in entry.provenance && entry.provenance.batchId === landed.batchId)).toBe(true);
    for (const record of [remove, change]) {
      const history = success(await fixture.store.history({ reference: record.reference }));
      expect(history[0]?.provenance).toMatchObject({ batchId: landed.batchId });
    }
  });
}

/** Register unrelated writes preserving every bound record check.
 * @param context - item 6 context.
 */
export function registerFreshnessAssertions(context: SuiteContext): void {
  everyKind(context, "unrelated-write-keeps-record-bound", async (fixture, reference) => {
    const record = await timeStoreSetup(() => seed(fixture, reference));
    await seed(fixture, unrelatedReference(context, fixture, reference));
    expect(success(await fixture.store.read({ reference: record.reference })).version).toBe(record.version);
    if (mutable(reference.kind)) success(await fixture.store.write(update(fixture, record)));
  });
  everyKind(context, "unrelated-write-keeps-scoped-changes", async (fixture, reference) => {
    const { record, anchor } = await timeStoreSetup(async () => {
      const record = await seed(fixture, reference);
      const anchor = await fixture.settle();
      return { record, anchor };
    });
    await seed(fixture, unrelatedReference(context, fixture, reference));
    expect(success(await fixture.store.changes({ from: anchor, to: await fixture.settle(), references: [record.reference] }))).toEqual([]);
  });
}

function unrelatedReference(context: SuiteContext, fixture: ConformanceFixture, reference: RecordReference): RecordReference {
  const declarations = context.registration.declarations;
  const kinds = (Object.keys(KIND_REGISTRY) as KindId[]).filter((kind) => {
    const family = KIND_REGISTRY[kind].family;
    return declarations.families.includes(family) && !declarations.familyExclusions[family]?.items?.[context.item];
  });
  const candidates = [reference.kind, ...kinds.filter((kind) => !kind.endsWith("/conflict-record")), ...kinds];
  for (const kind of candidates) {
    const unrelated = fixture.reference(kind, "unrelated");
    if (!sameReference(unrelated, reference)) return unrelated;
  }
  throw new Error("Freshness requires a distinct record in a served, applicable family");
}

/** Register current anchors, historical snapshots, restrictions and exact state advancement.
 * @param context - item 7 context.
 */
export function registerStateAssertions(context: SuiteContext): void {
  assertion(context, "work-item", "malformed-changes-limit-refusal", async (fixture) => {
    const { from, to } = await timeStoreSetup(async () => {
      const from = await fixture.settle();
      await seed(fixture, fixture.reference("work-item/meta"));
      const to = await fixture.settle();
      return { from, to };
    });
    for (const limit of [0, -1, 1.5]) {
      const result = await fixture.store.changes({ from, to, limit });
      expect(result).toMatchObject({ status: "refused", refusal: { code: "record-malformed", rule: "store.changes" } });
      if (result.status === "refused") expect(StoreRefusalSchema.safeParse(result.refusal).success).toBe(true);
    }
    expect(success(await fixture.store.changes({ from, to, limit: 500 }))).toEqual(success(await fixture.store.changes({ from, to })));
  });
  everyKind(context, "saved-state-reads-and-changes", async (fixture, reference) => {
    const { before, record, created } = await timeStoreSetup(async () => {
      const before = await fixture.settle();
      const record = await seed(fixture, reference);
      const created = await fixture.settle();
      expect(created).not.toBe(before);
      return { before, record, created };
    });
    expect(success(await fixture.store.version())).toBe(created);
    expect(success(await fixture.store.read({ reference: record.reference, asOf: created }))).toEqual(record);
    const saved = success(await fixture.store.list({ family: KIND_REGISTRY[reference.kind].family, kind: reference.kind, asOf: created }));
    expect(saved).toMatchObject({ status: "complete", asOf: created });
    const live = success(await fixture.store.list({ family: KIND_REGISTRY[reference.kind].family, kind: reference.kind }));
    if (live.status === "unreadable") throw new Error("Expected readable live listing");
    expect(live.asOf).toBe(fixture.declarations.liveListingStateVersion ? created : undefined);
    expect(await fixture.settle()).toBe(created);
    const changes = success(await fixture.store.changes({ from: before, to: created, references: [record.reference] }));
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ reference: record.reference, version: record.version, content:record.content });
  });
  everyKind(context, "saved-state-changes-write-provenance", async (fixture, reference) => {
    const { before, record } = await timeStoreSetup(async () => {
      const before = await fixture.settle();
      const record = await seed(fixture, reference);
      return { before, record };
    });
    const changes = success(await fixture.store.changes({ from: before, to: await fixture.settle(), references: [record.reference] }));
    expect(changes).toHaveLength(1);
    expect(changes[0]?.provenance).toMatchObject(testProvenance);
  });
  everyKind(context, "earlier-state-keeps-prior-bytes", async (fixture, reference) => {
    const { record, before, after } = await timeStoreSetup(async () => {
      const record = await seed(fixture, reference);
      const before = await fixture.settle();
      success(await fixture.store.write(update(fixture, record)));
      const after = await fixture.settle();
      expect(after).not.toBe(before);
      return { record, before, after };
    });
    expect(success(await fixture.store.read({ reference: record.reference, asOf: before }))).toEqual(record);
    const earlier = success(await fixture.store.list({ family: KIND_REGISTRY[reference.kind].family, kind: reference.kind, asOf: before }));
    if (earlier.status !== "complete") throw new Error("Expected historical complete listing");
    expect(earlier.records).toContainEqual(record);
    expect(success(await fixture.store.changes({ from: before, to: after, references: [record.reference] }))).toHaveLength(1);
  }, mutable);
}

/** Register newest-first history with caller and backend provenance fields intact.
 * @param context - item 11 context.
 */
export function registerHistoryAssertions(context: SuiteContext): void {
  everyKind(context, "history-newest-first-versions", async (fixture, reference) => {
    const { first, current } = await timeStoreSetup(async () => {
      const first = await seed(fixture, reference);
      await fixture.settle();
      if (mutable(reference.kind)) success(await fixture.store.write(update(fixture, first)));
      await fixture.settle();
      const current = success(await fixture.store.read({ reference: first.reference }));
      return { first, current };
    });
    const history = success(await fixture.store.history({ reference: first.reference }));
    expect(history.map((entry) => entry.version)).toEqual(mutable(reference.kind) ? [current.version, first.version] : [first.version]);
    expect(history.map((entry) => entry.content)).toEqual(mutable(reference.kind) ? [current.content,first.content] : [first.content]);
    if (mutable(reference.kind)) {
      success(await fixture.store.write({action:"remove",reference:current.reference,expected:current.version,provenance:testProvenance,
        ...(reference.kind.endsWith("/conflict-record") ? {resolves:[current.reference]} : {})}));
      await fixture.settle();
      const removed = success(await fixture.reopen().history({reference:current.reference}));
      expect(removed[0]).toMatchObject({version:null,content:null});
      expect(removed.slice(1)).toEqual(history);
    }
  });
  everyKind(context, "history-caller-and-owner-provenance", async (fixture, reference) => {
    const first = await timeStoreSetup(async () => {
      const first = await seed(fixture, reference);
      await fixture.settle();
      if (mutable(reference.kind)) success(await fixture.store.write({ ...update(fixture, first), provenance: { ...testProvenance, verb: "update", lifecycleAction: "resume" } }));
      await fixture.settle();
      return first;
    });
    const history = success(await fixture.store.history({ reference: first.reference }));
    expect(history.at(-1)?.provenance).toMatchObject({ ...testProvenance, reference: first.reference });
    if (first.reference.owner.type !== "person" && first.reference.owner.uid !== undefined) {
      expect(history.at(-1)?.provenance).toMatchObject({ ownerUid: first.reference.owner.uid });
    }
    if (mutable(reference.kind)) expect(history[0]?.provenance).toMatchObject({ verb: "update", lifecycleAction: "resume", codeHead: testProvenance.codeHead });
  });
}
