/** a decision goes again when only the records around its entries changed, and leaves an entry that itself changed */
import { describe, expect, it } from "vitest";
import { attemptDecision, decisionWentStale, listRecords, recordsKeptChanging, runDecision, type InboxDecision, type ReadRecord } from "../../src/lib/inbox/decision.js";
import { appendEntry, withoutEntry } from "../../src/lib/inbox/entry-text.js";
import { entryQueued, type EntryName, type LeftVerdict } from "../../src/lib/inbox/left-entry.js";
import { rowsInList } from "../../src/lib/inbox/listing.js";
import { resolveEntryList, type ResolvedEntryList } from "../../src/lib/inbox/lists.js";
import { findNamedEntry } from "../../src/lib/inbox/named-entry.js";
import { readQueueState, type QueueState } from "../../src/lib/inbox/queue-storage.js";
import { setErrandQueue } from "../../src/lib/inbox/queue.js";
import { routeEntry } from "../../src/lib/inbox/route.js";
import type { InboxContext, InboxOutcome, InboxRow } from "../../src/lib/inbox/types.js";
import type { Store } from "../../src/lib/store/contract.js";
import { OwnerIdentitySchema, recordReferences, sameReference, type RecordReference } from "../../src/lib/store/identity.js";
import type { Mutation } from "../../src/lib/store/write.js";
import { entry } from "../helpers/inbox-harness.js";
import { createInboxRaceHarness, expectObservationsToRefuse, raceWrites } from "../helpers/inbox-race.js";
import { success, testProvenance } from "../helpers/store/suite-tools.js";

type Harness = Awaited<ReturnType<typeof createInboxRaceHarness>>;
type Named = EntryName & { expectedVersion: string };
interface Lists { source: ResolvedEntryList; destination: ResolvedEntryList; queue: QueueState }

const one = "11111111", two = "22222222", three = "33333333", four = "44444444";
const provenance = { verb: "route", lifecycleAction: "route" };

function outcome<T>(value: InboxOutcome<T>): T {
  if (value.status === "refused") throw new Error(`${value.refusal.code}: ${value.refusal.condition}`);
  return value.result;
}

async function rows(context: InboxContext, list: string): Promise<InboxRow[]> {
  return outcome(rowsInList(outcome(await resolveEntryList(list, context))));
}

const ids = async (context: InboxContext, list: string): Promise<string[]> => (await rows(context, list)).map(({ id }) => id);

async function named(context: InboxContext, list: string, ...wanted: string[]): Promise<Named[]> {
  const listed = await rows(context, list);
  return wanted.map(id => ({ list, id, expectedVersion: listed.find(row => row.id === id)?.version ?? "v1:0000000000000000" }));
}

/** a move of whole entries out of the personal inbox, as small as one that depends on two lists and the queue can be */
function move(entries: readonly Named[], to: string, context: InboxContext,
  changes: Partial<InboxDecision<Named, Lists, InboxRow, string[]>> = {}): InboxDecision<Named, Lists, InboxRow, string[]> {
  return {
    entries, whenLeft: "write-the-rest",
    async read() {
      const source = await resolveEntryList("personal", context), destination = await resolveEntryList(to, context);
      const queue = await readQueueState(context);
      if (source.status === "refused") return source;
      if (destination.status === "refused") return destination;
      if (queue.status === "refused") return queue;
      return { status: "ok", result: { records: { source: source.result, destination: destination.result, queue: queue.result },
        observed: [...listRecords(source.result), ...listRecords(destination.result), queue.result] } };
    },
    judge: (wanted, { source, queue }) => queue.members.some(({ id }) => id === wanted.id) ? entryQueued(wanted) : findNamedEntry(wanted, source, context),
    plan: (passed, { source, destination }) => ({ status: "ok", result: { result: passed.map(({ id }) => id), writes: moved(passed, source, destination) } }),
    ...changes,
  };
}

function moved(passed: readonly InboxRow[], source: ResolvedEntryList, destination: ResolvedEntryList): Mutation[] {
  const section = destination.kind === "project-inbox/inbox" ? "Inbox" : destination.kind === "work-item/inbound" ? "Inbound" : "Description";
  return [
    { action: "put", reference: source.reference, expected: source.saved?.version ?? null,
      content: passed.reduce((content, { id }) => withoutEntry(content, source.kind, id), source.saved?.content ?? "") },
    { action: "put", reference: destination.reference, expected: destination.saved?.version ?? null,
      content: passed.reduce((content, { raw }) => appendEntry(content, section, raw), destination.saved?.content ?? "") },
  ];
}

const run = (decision: ReturnType<typeof move>, store: Store) => runDecision(decision, { store, provenance: () => provenance });

/** another session's save of one list, over whatever it holds by then */
async function save(store: Store, reference: RecordReference, change: (content: string) => string): Promise<void> {
  const current = await store.read({ reference });
  success(await store.write({ action: "put", reference, expected: current.status === "ok" ? current.result.version : null,
    content: change(current.status === "ok" ? current.result.content : ""), provenance: testProvenance }));
}

async function twoInboxes(...entries: string[]) {
  const h = await createInboxRaceHarness();
  const personal = await h.inbox("personal", entries.join("\n\n")), project = await h.inbox("project", entry(four, "Four"));
  return { h, personal: personal.reference, project: project.reference };
}

function raced(h: Harness, options: Parameters<typeof raceWrites>[1]) {
  const race = raceWrites(h.fixture.store, options);
  return { ...race, context: { ...h.context, store: race.store } };
}

describe("what a decision observes, and when it goes again", () => {
  it("lands a move from lists read again, when another session captures an entry after its check", async () => {
    const { h, personal, project } = await twoInboxes(entry(one, "One"));
    const { store, context, writes } = raced(h, { rival: () => save(h.other, personal, content => appendEntry(content, "Work Unit", entry(two, "Two"))) });
    const settled = outcome(await run(move(await named(h.context, "personal", one), "project", context), store));
    expect(settled).toMatchObject({ left: [], written: { result: [one], batch: { writes: [{ reference: personal }, { reference: project }] } } });
    expect([await ids(h.context, "personal"), await ids(h.context, "project")]).toEqual([[two], [four, one]]);
    expect(writes.map(({ landed, merged }) => ({ landed, merged }))).toEqual([{ landed: false, merged: [] }, { landed: true, merged: [] }]);
    expect(writes[1]?.reads).toEqual(expect.arrayContaining(["personal/inbox", "project-inbox/inbox", "personal/errand-queue"]));
  });

  it("shows the store merging that move over the capture when no observation goes with it", async () => {
    const { h, personal } = await twoInboxes(entry(one, "One"));
    const { store, context, writes } = raced(h, { observations: "removed",
      rival: () => save(h.other, personal, content => appendEntry(content, "Work Unit", entry(two, "Two"))) });
    outcome(await run(move(await named(h.context, "personal", one), "project", context), store));
    expect(writes).toMatchObject([{ landed: true, merged: [personal], observed: expect.arrayContaining([personal]) }]);
  });

  it("says that the records kept changing, and writes nothing, after a third stale write", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h, personal } = await twoInboxes(entry(one, "One"));
      const { store, context, writes } = raced(h, { on: "every", observations,
        rival: attempt => save(h.other, personal, content => appendEntry(content, "Work Unit", entry(`aaaaaaa${attempt}`, `Capture ${attempt}`))) });
      const result = await run(move(await named(h.context, "personal", one), "project", context), store);
      return { writes, assertRefused: async () => {
        expect(result).toMatchObject({ status: "refused", refusal: { code: "version-conflict",
          condition: expect.stringMatching(/kept changing.*Nothing was written/u), remedy: { text: expect.stringContaining("again") },
          provenance: { code: "version-conflict", records: [personal] } } });
        expect(writes.map(({ landed }) => landed)).toEqual([false, false, false]);
        expect([await ids(h.context, "personal"), await ids(h.context, "project")]).toEqual([[one, "aaaaaaa1", "aaaaaaa2", "aaaaaaa3"], [four]]);
      } };
    });
  });

  it("observes a list that does not exist yet as absent, and goes again when another session starts it", async () => {
    const h = await createInboxRaceHarness();
    await h.inbox("personal", entry(one, "One"));
    const unit = await h.workUnit("target"), inbound = recordReferences["work-item/inbound"](unit.reference.owner);
    const { store, context, writes } = raced(h, { rival: () => save(h.other, inbound, () => `## Inbound\n\n${entry(two, "Two")}\n`) });
    const decision = move(await named(h.context, "personal", one), unit.reference.owner.name, context);
    expect(outcome(await attemptDecision(decision)).planned?.observations).toContainEqual({ reference: inbound, expected: null });
    expect(outcome(await run(decision, store))).toMatchObject({ left: [], written: { result: [one] } });
    expect(await ids(h.context, unit.reference.owner.name)).toEqual([two, one]);
    expect(writes).toMatchObject([{ landed: false, merged: [] }, { landed: true, merged: [] }]);
  });

  it("lands over a list whose open conflict is about another entry, and leaves that conflict open", async () => {
    const { h, personal } = await twoInboxes(entry(one, "One"), entry(two, "Two"));
    const before = success(await h.fixture.store.read({ reference: personal }));
    for (const title of ["Two here", "Two there"]) success(await h.other.write({ action: "put", reference: personal, expected: before.version,
      content: before.content.replace("**Two**", `**${title}**`), provenance: testProvenance }));
    const { store, context, writes } = raced(h, { rival: async () => undefined });
    expect(outcome(await run(move(await named(h.context, "personal", one), "project", context), store))).toMatchObject({ left: [], written: { result: [one] } });
    expect(writes).toMatchObject([{ landed: true, merged: [] }]);
    expect(success(await h.fixture.store.read({ reference: personal })).conflicts).toHaveLength(1);
  });

  it("observes a record once when its decision read it twice", async () => {
    const { h, personal } = await twoInboxes(entry(one, "One"));
    const { planned } = outcome(await attemptDecision(move(await named(h.context, "personal", one), "personal", h.context)));
    expect(planned?.observations.filter(({ reference }) => sameReference(reference, personal))).toHaveLength(1);
  });

  it("does not observe the project inbox before its first entry, and goes again when another session creates it first", async () => {
    const h = await createInboxRaceHarness();
    await h.inbox("personal", entry(one, "One"));
    const { store, context, writes } = raced(h, { rival: () => h.inbox("project", entry(two, "Two")) });
    expect(outcome(await run(move(await named(h.context, "personal", one), "project", context), store))).toMatchObject({ left: [], written: { result: [one] } });
    expect(await ids(h.context, "project")).toEqual([two, one]);
    expect(writes).toMatchObject([{ landed: false, merged: [] }, { landed: true, merged: [] }]);
    expect(writes.map(({ observed }) => observed.some(({ kind }) => kind === "project-inbox/inbox"))).toEqual([false, true]);
  });

  it("goes again when a record that only its plan depends on was deleted by another session", async () => {
    const { h, personal } = await twoInboxes(entry(one, "One"), entry(two, "Two"));
    const [captured] = await named(h.context, "personal", two);
    expect(await routeEntry({ entryId: two, from: "personal", expectedVersion: captured?.expectedVersion, to: "project" }, h.context)).toMatchObject({ state: "routed" });
    const listed = success(await h.fixture.store.list({ family: "personal", kind: "personal/routing-receipt" }));
    const receipt = listed.status === "complete" ? listed.records[0] : undefined;
    if (receipt === undefined) throw new Error("Expected the first move's receipt");
    const drop = async (store: Store) => store.write({ action: "remove", reference: receipt.reference, expected: receipt.version, provenance });
    const { store, context, writes } = raced(h, { rival: async () => success(await drop(h.other)) });
    const decision = move(await named(h.context, "personal", one), "project", context, { plan: async (passed, { source, destination }) => {
      const saved = await context.store.read({ reference: receipt.reference });
      const old: ReadRecord[] = saved.status === "ok" ? [{ reference: receipt.reference, saved: saved.result }] : [];
      return { status: "ok", result: { result: passed.map(({ id }) => id), observed: old, writes: [...moved(passed, source, destination),
        ...old.flatMap<Mutation>(({ reference, saved: found }) => found === null ? [] : [{ action: "remove", reference, expected: found.version }])] } };
    } });
    expect(outcome(await run(decision, store))).toMatchObject({ written: { result: [one] } });
    expect(await ids(h.context, "personal")).toEqual([]);
    expect(writes).toMatchObject([{ landed: false }, { landed: true, merged: [] }]);
    expect((await h.fixture.store.read({ reference: personal })).status).toBe("ok");
  });
});

describe("what does not go again", () => {
  it("leaves an entry that another session edits after the check, with the version found", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h, personal } = await twoInboxes(entry(one, "One"));
      const { store, context, writes } = raced(h, { observations, rival: () => save(h.other, personal, content => content.replace("Prose", "Edited")) });
      const settled = outcome(await run(move(await named(h.context, "personal", one), "project", context), store));
      const [edited] = await rows(h.context, "personal");
      return { writes, assertRefused: async () => {
        expect(settled).toMatchObject({ written: null, left: [{ entry: { id: one }, refusal: { code: "changed-entry", foundVersion: edited?.version } }] });
        expect(edited?.raw).toContain("Edited");
        expect(await ids(h.context, "project")).toEqual([four]);
      } };
    });
  });

  it("leaves an entry that another session moves elsewhere after the check, naming its new home", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h } = await twoInboxes(entry(one, "One"));
      const unit = await h.workUnit("target");
      const [wanted] = await named(h.context, "personal", one);
      if (wanted === undefined) throw new Error("Expected the entry");
      const { store, context, writes } = raced(h, { observations, rival: async () => expect(await routeEntry({ entryId: one, from: "personal",
        expectedVersion: wanted.expectedVersion, to: unit.reference.owner.name }, { ...h.context, store: h.other })).toMatchObject({ state: "routed" }) });
      const settled = outcome(await run(move([wanted], "project", context), store));
      return { writes, assertRefused: async () => {
        expect(settled).toMatchObject({ written: null, left: [{ refusal: { code: "entry-gone", condition: expect.stringContaining(unit.reference.owner.name),
          home: { section: "Inbound" } } }] });
        expect(await ids(h.context, "project")).toEqual([four]);
      } };
    });
  });

  it("leaves an entry that another session queues after the check, in a queue that did not exist until then", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h } = await twoInboxes(entry(one, "One"));
      const { store, context, writes } = raced(h, { observations, rival: async () => expect(await setErrandQueue({ schemaVersion: 1, expectedVersion: null,
        members: [{ inbox: "personal", id: one }] }, { ...h.context, store: h.other })).toMatchObject({ state: "set" }) });
      const settled = outcome(await run(move(await named(h.context, "personal", one), "project", context), store));
      return { writes, assertRefused: async () => {
        expect(settled).toMatchObject({ written: null, left: [{ refusal: { code: "entry-queued" } }] });
        expect(await ids(h.context, "personal")).toEqual([one]);
      } };
    });
  });

  it("leaves an entry that comes into conflict after the check, though its list's version stays the same", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h, personal } = await twoInboxes(entry(one, "One"));
      const before = success(await h.fixture.store.read({ reference: personal }));
      const edit = async (prose: string) => success(await h.other.write({ action: "put", reference: personal, expected: before.version,
        content: before.content.replace("Prose", prose), provenance: testProvenance }));
      await edit("Second version");
      const wanted = await named(h.context, "personal", one);
      const { store, context, writes } = raced(h, { observations, rival: () => edit("Third version") });
      const settled = outcome(await run(move(wanted, "project", context), store));
      return { writes, assertRefused: () => {
        expect(settled).toMatchObject({ written: null, left: [{ refusal: { code: "entry-conflicted" } }] });
      } };
    });
  });

  it("returns at once, as it is, a refusal about a record that the decision did not observe", async () => {
    const { h, personal, project } = await twoInboxes(entry(one, "One"));
    const taken = recordReferences["personal/document"](OwnerIdentitySchema.parse({ type: "person", name: "test-user" }), "notes.md");
    const { store, context, writes } = raced(h, { rival: () => save(h.other, taken, () => "theirs\n") });
    const decision = move(await named(h.context, "personal", one), "project", context, { plan: (passed, { source, destination }) => ({ status: "ok",
      result: { result: [], writes: [...moved(passed, source, destination), { action: "put", reference: taken, expected: null, content: "ours\n" }] } }) });
    expect(await run(decision, store)).toMatchObject({ status: "refused", refusal: { code: "version-conflict", provenance: { records: [taken] },
      condition: expect.not.stringContaining("kept changing") } });
    expect(writes).toHaveLength(1);
    expect(success(await h.fixture.store.read({ reference: personal })).content).toContain(one);
    expect(success(await h.fixture.store.read({ reference: project })).content).not.toContain(one);
  });
});

describe("a request that names several entries", () => {
  it("writes those that pass together, and names each that fails with its own reason", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h, personal } = await twoInboxes(entry(one, "One"), entry(two, "Two"), entry(three, "Three"));
      const { store, context, writes } = raced(h, { observations, rival: () => save(h.other, personal, content => content.replace(entry(two, "Two"), entry(two, "Two edited"))) });
      const settled = outcome(await run(move(await named(h.context, "personal", one, two, three, "99999999"), "project", context), store));
      return { writes, assertRefused: async () => {
        expect(settled).toMatchObject({ written: { result: [one, three] }, left: [
          { entry: { id: two }, refusal: { code: "changed-entry" } }, { entry: { id: "99999999" }, refusal: { code: "entry-gone" } }] });
        expect(writes.map(({ landed }) => landed)).toEqual([false, true]);
        expect([await ids(h.context, "personal"), await ids(h.context, "project")]).toEqual([[two], [four, one, three]]);
      } };
    });
  });

  it("writes nothing, and still names every entry that fails, when the command allows no part of it alone", async () => {
    const { h } = await twoInboxes(entry(one, "One"), entry(two, "Two"));
    const { store, context, writes } = raced(h, { rival: async () => undefined });
    const wanted = (await named(h.context, "personal", one, two, "99999999")).map(value => value.id === two ? { ...value, expectedVersion: "v1:0000000000000000" } : value);
    expect(outcome(await run(move(wanted, "project", context, { whenLeft: "write-nothing" }), store))).toMatchObject({ written: null,
      left: [{ entry: { id: two }, refusal: { code: "changed-entry" } }, { entry: { id: "99999999" }, refusal: { code: "entry-gone" } }] });
    expect(writes).toEqual([]);
  });

  it.each(["write-the-rest", "write-nothing"] as const)("lets the plan leave an entry that passed, with %s", async whenLeft => {
    const { h } = await twoInboxes(entry(one, "One"), entry(two, "Two"));
    const wanted = await named(h.context, "personal", one, two), refusal: LeftVerdict["refusal"] = { code: "invalid-text", condition: "Two does not read back.", remedy: { text: "Correct it." } };
    const decision = move(wanted, "project", h.context, { whenLeft, plan: (passed, { source, destination }) => {
      const fit = passed.filter(({ id }) => id !== two);
      return { status: "ok", result: { result: fit.map(({ id }) => id), writes: moved(fit, source, destination), left: wanted.filter(({ id }) => id === two).map(value => ({ entry: value, refusal })) } };
    } });
    const rest = whenLeft === "write-the-rest";
    expect(outcome(await run(decision, h.fixture.store))).toMatchObject({ left: [{ entry: { id: two }, refusal }], written: rest ? { result: [one] } : null });
    expect(await ids(h.context, "personal")).toEqual(rest ? [two] : [one, two]);
  });
});

it("plans for a request that names no entry, and finishes without a write when there is nothing to write", async () => {
  const { h, personal } = await twoInboxes(entry(one, "One"));
  const { store, context, writes } = raced(h, { rival: async () => undefined });
  const decision = move([], "project", context, { plan: () => ({ status: "ok", result: { result: ["settled"], writes: [] } }) });
  expect(outcome(await run(decision, store))).toEqual({ left: [], written: { result: ["settled"], batch: null } });
  expect(writes).toEqual([]);
  expect(success(await h.fixture.store.read({ reference: personal })).content).toContain(one);
});

it("gives a caller with its own transaction one attempt to add to its batch, and says when to take another", async () => {
  const { h, personal } = await twoInboxes(entry(one, "One"));
  const errand = OwnerIdentitySchema.parse({ type: "work-item", name: "fix-one", uid: "abcdef01-2345-4678-9abc-def012345678" });
  const description = recordReferences["work-item/description"](errand);
  const { store, context, writes } = raced(h, { rival: () => save(h.other, personal, content => appendEntry(content, "Work Unit", entry(two, "Two"))) });
  const decision = move(await named(h.context, "personal", one), "project", context, { whenLeft: "write-nothing", async read() {
    const source = outcome(await resolveEntryList("personal", context)), queue = outcome(await readQueueState(context));
    const saved = await context.store.read({ reference: description });
    const destination: ResolvedEntryList = { selector: "fix-one", reference: description, kind: "work-item/description", saved: saved.status === "ok" ? saved.result : null,
      primary: null, owner: "test-user", state: "open", inbox: null };
    return { status: "ok", result: { records: { source, destination, queue }, observed: [source, destination, queue] } };
  } });
  const model = await h.errand("model");
  const record: Mutation = { action: "put", reference: recordReferences["work-item/record"](errand), expected: null, placement: { kind: "active" },
    content: model.content.replaceAll(model.reference.owner.name, "fix-one") };
  const refusals: string[] = [];
  for (let opened = false; !opened;) {
    const { planned } = outcome(await attemptDecision(decision));
    if (planned === null) throw new Error("Expected the entry to pass");
    const batch = { writes: [record, ...planned.writes], observations: [...planned.observations], provenance };
    const written = await store.batch(batch);
    if (written.status === "ok") { opened = true; continue; }
    expect(decisionWentStale(written.refusal, batch)).toBe(true);
    refusals.push(recordsKeptChanging(written.refusal).refusal.code);
  }
  expect(refusals).toHaveLength(1);
  expect(writes).toMatchObject([{ landed: false }, { landed: true, merged: [] }]);
  expect([await ids(h.context, "personal"), await ids(h.context, "fix-one")]).toEqual([[two], [one]]);
});
