/** An out-of-date observation refuses a write before preparation reads the saved versions of what the batch writes. */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { TransientIdentityRecordV3Schema } from "../../src/lib/errand/identity-record.js";
import { transitionStoreErrand } from "../../src/lib/errand/store-runtime.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { OwnerIdentitySchema, RecordReferenceSchema, recordReferences } from "../../src/lib/store/identity.js";
import { batchLifecycleWrites, recordPut } from "../../src/lib/store/lifecycle-write.js";
import { observeRecords } from "../../src/lib/store/record-observations.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import type { Mutation } from "../../src/lib/store/write.js";
import { createRefFixture, type RefConformanceFixture } from "../helpers/store/ref-fixture.js";
import { mutationOf, seed, success, testProvenance, update } from "../helpers/store/suite-tools.js";

const quarter = ArchiveQuarterSchema.parse("2026-q4");

/** Open a store on the fixture's state that counts the Git reads it makes, and runs one hook before each lock it takes. */
function countingStore(f: RefConformanceFixture, beforeLock?: (ref: string) => Promise<void>) {
  const reads = { histories: 0, objects: 0 };
  const count = (args: readonly string[], input?: string | Uint8Array): void => {
    if (args.includes("rev-list")) reads.histories += 1;
    if (args.includes("cat-file") && input !== undefined) reads.objects += Buffer.from(input).toString().trimEnd().split("\n").length;
  };
  const store = createRefStore({ ...f.ports,
    exec: (command, args, options) => { count(args); return f.ports.exec(command, args, options); },
    rawExec: (args, options) => { count(args, options?.input); return f.ports.rawExec(args, options); },
    lock: async (ref, wait) => { await beforeLock?.(ref); return f.ports.lock(ref, wait); } });
  return { store, reads };
}

/** Seed a list, change its first line, and return a put of its last line at the version before that change. */
async function olderWrite(f: RefConformanceFixture, suffix = "list"): Promise<{ list: StoreRecord; write: Mutation }> {
  const base = await seed(f, f.reference("personal/document", suffix), "one\ntwo\nthree\nfour\nfive\n");
  success(await f.store.write(update(f, base, "ONE\ntwo\nthree\nfour\nfive\n")));
  return { list: base, write: mutationOf(update(f, base, "one\ntwo\nthree\nfour\nFIVE\n")) };
}

const mergedList = "ONE\ntwo\nthree\nfour\nFIVE\n";

/** End a unit without completing it, which leaves its record in the project registry. */
async function retireUnit(f: RefConformanceFixture, suffix: string, unit?: StoreRecord): Promise<void> {
  const meta = unit ?? await seed(f, f.reference("work-item/meta", suffix));
  const lineage = RecordReferenceSchema.parse({ owner: meta.reference.owner, kind: "lineage/transition" });
  // each unit's record needs its own bytes: equal records are one Git object, whose reads would not grow
  const content = JSON.stringify({ ...JSON.parse(f.content(lineage)) as object, unit: suffix });
  success(await f.store.batch({ writes: [
    { action: "put", reference: lineage, expected: null, content },
    { action: "remove", reference: meta.reference, expected: meta.version },
  ], provenance: { verb: "decompose", lifecycleAction: "terminal" } }));
}

describe("comparing observations before preparing the write", () => {
  it("refuses an out-of-date observation without reading a saved version of the list the batch writes", async () => {
    const f = await createRefFixture();
    const { list, write } = await olderWrite(f);
    const evidence = await seed(f, f.reference("work-item/meta"));
    success(await f.store.write(update(f, evidence)));
    const { store, reads } = countingStore(f);
    expect(await store.batch({ writes: [write], provenance: testProvenance, observations: observeRecords([evidence]) }))
      .toMatchObject({ status: "refused", refusal: { code: "version-conflict", records: [evidence.reference] } });
    expect(reads.histories).toBe(0);
    const current = success(await f.store.read({ reference: evidence.reference }));
    success(await store.batch({ writes: [write], provenance: testProvenance, observations: observeRecords([current]) }));
    expect(reads.histories).toBeGreaterThan(0);
    expect(success(await f.store.read({ reference: list.reference })).content).toBe(mergedList);
  });

  it("refuses the same way when the batch writes the observed record at its older version", async () => {
    const f = await createRefFixture();
    const { list, write } = await olderWrite(f);
    const { store, reads } = countingStore(f);
    expect(await store.batch({ writes: [write], provenance: testProvenance, observations: observeRecords([list]) }))
      .toMatchObject({ status: "refused", refusal: { code: "version-conflict", records: [list.reference] } });
    expect(reads.histories).toBe(0);
  });

  it("refuses a list observed as absent that another session has since created", async () => {
    const f = await createRefFixture();
    const { write } = await olderWrite(f);
    const { owner } = (await seed(f, f.reference("project-registry/identity"))).reference;
    const absent = RecordReferenceSchema.parse({ owner, kind: "project-inbox/inbox" });
    const { store, reads } = countingStore(f);
    await seed(f, absent);
    expect(await store.batch({ writes: [write], provenance: testProvenance, observations: [{ reference: absent, expected: null }] }))
      .toMatchObject({ status: "refused", refusal: { code: "version-conflict", records: [absent] } });
    expect(reads.histories).toBe(0);
  });

  it("refuses a record whose open conflicts changed at an unchanged version", async () => {
    const f = await createRefFixture();
    const { write } = await olderWrite(f);
    const base = await seed(f, f.reference("personal/document", "disputed"), "base\n");
    success(await f.store.write(update(f, base, "current\n")));
    const settled = success(await f.store.read({ reference: base.reference }));
    success(await f.store.write(update(f, base, "incoming\n")));
    expect(success(await f.store.read({ reference: base.reference })).version).toBe(settled.version);
    const { store, reads } = countingStore(f);
    expect(await store.batch({ writes: [write], provenance: testProvenance, observations: observeRecords([settled]) }))
      .toMatchObject({ status: "refused", refusal: { code: "version-conflict", records: [settled.reference] } });
    expect(reads.histories).toBe(0);
  });

  it("catches a change that lands after the first comparison, without preparing the write again", async () => {
    const f = await createRefFixture();
    const { list, write } = await olderWrite(f);
    const before = success(await f.store.read({ reference: list.reference }));
    const evidence = await seed(f, f.reference("work-item/meta"));
    let prepared: number | undefined;
    const { store, reads } = countingStore(f, async ref => {
      if (ref !== "layout" || prepared !== undefined) return;
      prepared = reads.histories;
      success(await f.store.write(update(f, evidence)));
    });
    expect(await store.batch({ writes: [write], provenance: testProvenance, observations: observeRecords([evidence]) }))
      .toMatchObject({ status: "refused", refusal: { code: "version-conflict", records: [evidence.reference] } });
    expect(prepared).toBeGreaterThan(0);
    expect(reads.histories).toBe(prepared);
    expect(success(await f.store.read({ reference: list.reference }))).toEqual(before);
  });

  it("refuses without reading saved versions when a written unit ends between resolution and its lock", async () => {
    const f = await createRefFixture();
    const { write } = await olderWrite(f);
    const unit = await seed(f, f.reference("work-item/meta"));
    const companion = RecordReferenceSchema.parse({ owner: unit.reference.owner, kind: "work-item/companion", key: "research" });
    let ended = false;
    const { store, reads } = countingStore(f, async () => {
      if (ended) return;
      ended = true;
      success(await f.store.write({ ...update(f, unit), placement: { kind: "completed", quarter } }));
      reads.histories = 0;
    });
    expect(await store.batch({ writes: [write, { action: "put", reference: companion, expected: null, content: "notes\n" }],
      provenance: testProvenance, observations: observeRecords([unit]) }))
      .toMatchObject({ status: "refused", refusal: { code: "version-conflict", records: [unit.reference] } });
    expect(ended).toBe(true);
    expect(reads.histories).toBe(0);
  });

  it("still says a written unit is gone when it was discarded between resolution and its lock", async () => {
    const f = await createRefFixture();
    const unit = await seed(f, f.reference("work-item/meta"));
    const companion = RecordReferenceSchema.parse({ owner: unit.reference.owner, kind: "work-item/companion", key: "research" });
    let gone = false;
    const { store } = countingStore(f, async () => {
      if (gone) return;
      gone = true;
      await retireUnit(f, "one", unit);
    });
    expect(await store.batch({ writes: [{ action: "put", reference: companion, expected: null, content: "notes\n" }],
      provenance: testProvenance, observations: observeRecords([unit]) }))
      .toMatchObject({ status: "refused", refusal: { code: "not-found", reference: companion } });
    expect(gone).toBe(true);
  });

  it.each(["project-inbox/inbox", "project-registry/identity", "project-registry/counter"] as const)(
    "compares %s with the same number of objects after many more units retire", async kind => {
      const f = await createRefFixture();
      const identity = await seed(f, f.reference("project-registry/identity"));
      const record = kind === "project-registry/identity" ? identity : await seed(f, f.reference(kind));
      const target = await seed(f, f.reference("personal/document"), "original\n");
      const write = mutationOf(update(f, target, "accepted\n"));
      const compare = async (): Promise<number> => {
        const { store, reads } = countingStore(f);
        expect(await store.batch({ writes: [write], provenance: testProvenance, observations: [{ reference: record.reference, expected: null }] }))
          .toMatchObject({ status: "refused", refusal: { code: "version-conflict", records: [record.reference] } });
        return reads.objects;
      };
      await retireUnit(f, "first");
      const few = await compare();
      expect(few).toBeGreaterThan(0);
      for (const suffix of ["second", "third", "fourth", "fifth", "sixth"]) await retireUnit(f, suffix);
      expect(await compare()).toBe(few);
      success(await f.store.batch({ writes: [write], provenance: testProvenance, observations: observeRecords([record]) }));
    });

  it("merges an older write that carries no observation", async () => {
    const f = await createRefFixture();
    const { list, write } = await olderWrite(f);
    const { store, reads } = countingStore(f);
    success(await store.batch({ writes: [write], provenance: testProvenance }));
    expect(reads.histories).toBeGreaterThan(0);
    expect(success(await f.store.read({ reference: list.reference })).content).toBe(mergedList);
  });
});

describe("callers that already observe records", () => {
  it.each(["put", "remove"] as const)("names the changed record for a lifecycle %s prepared from it", async action => {
    const f = await createRefFixture();
    const unit = await seed(f, f.reference("work-item/meta"));
    const draft = await seed(f, RecordReferenceSchema.parse({ owner: unit.reference.owner, kind: "work-item/draft" }));
    success(await f.store.write(update(f, draft)));
    const write: Mutation = action === "put" ? recordPut(draft, { content: `${draft.content}last\n` })
      : { action, reference: draft.reference, expected: draft.version };
    const refused = await batchLifecycleWrites(f.store, [write], testProvenance, observeRecords([unit, draft]));
    expect(refused).toMatchObject({ status: "refused", refusal: { code: "version-conflict", class: "recoverable", records: [draft.reference] } });
    expect(refused.status === "refused" && "cause" in refused.refusal).toBe(false);
  });

  it("tells a new Errand that its slug's history changed", async () => {
    const f = await createRefFixture();
    const reference = recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: "fix-it", uid: randomUUID() }));
    const ended = await seed(f, reference, undefined, { kind: "completed", quarter });
    const record = TransientIdentityRecordV3Schema.parse({ version: 3, kind: "errand", purpose: "errand", slug: "fix-it", claimId: "a".repeat(32),
      intent: "Fix it", branch: "chore/fix-it", createdAt: "2026-10-14T00:00:00Z", updatedAt: "2026-10-14T00:00:00Z", origin: "description",
      originEntry: null, state: "open", savedHead: null, changeRequest: null });
    if (record.kind !== "errand" || record.purpose !== "errand") throw new Error("Expected an ordinary Errand");
    const store = { ...f.store, batch: async (input: Parameters<typeof f.store.batch>[0]) => {
      success(await f.store.write(update(f, ended)));
      return f.store.batch(input);
    } };
    const open = (selected: typeof f.store) => transitionStoreErrand({ store: selected, identity: "test-user", projectId: async () => "project-id",
      sync: { pull: async () => ({ status: "skipped" }) } as never }, { kind: "create", record });
    expect(await open(store)).toEqual({ kind: "refused", reason: "Identity 'fix-it' changed before the requested transition" });
    expect(await open(f.store)).toMatchObject({ kind: "applied" });
  });
});
