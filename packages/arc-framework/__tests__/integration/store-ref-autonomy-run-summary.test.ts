/** the run of the one Errand a checkout holds, in short, read from real clones: what is found, what is left alone and what can't be read */
import { describe, expect, it, vi } from "vitest";
import { answerTo, ENTRIES } from "../fixtures/autonomy-log.js";
import { errandToRaise, hold, type Client } from "../helpers/store/errand-to-raise.js";
import { CLONE_IDS, configure, errandRecord, newerBuild, newerGrant, put } from "../helpers/store/shared-errand.js";
import { success } from "../helpers/store/suite-tools.js";
import { readRunSummary, type RunSummarySource } from "../../src/lib/autonomy/read-run-summary.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../src/lib/kernel/index.js";
import { RecordReferenceSchema, recordReferences, type RecordReference } from "../../src/lib/store/index.js";

const LEVEL = "merge-ready autonomy (next stop: the merge ask)", HELD = `${LEVEL} · commits and pushes held`;
const [STOP, DECISION] = ["11111111", "22222222"] as const;
const summarize = ({ root, exec, store }: Client, changes: Partial<RunSummarySource> = {}) => readRunSummary({ store, checkoutRoot: root, exec, identity: "andrew", ...changes });

function openWorkOf(store: Client["store"]) {
  if (store.openWork === undefined) throw new Error("The store does not implement openWork");
  return store.openWork();
}
/** the store, and the kind of every record asked of it, with the work item where that is another than the Errand with the run */
function watch({ store }: Client) {
  const asked: string[] = [];
  const name = ({ kind, owner }: RecordReference): string => owner.name === "tidy-imports" ? kind : `${kind} of ${owner.name}`;
  const watched: RunSummarySource["store"] = { capabilities: store.capabilities,
    openWork: () => { asked.push("open work"); return openWorkOf(store); },
    read: input => { asked.push(name(input.reference)); return store.read(input); },
    readMany: async input => { asked.push(...input.references.map(name)); return Promise.all(input.references.map(reference => store.read({ reference }))); } };
  return { asked, watched };
}

describe("the run of the Errand in a checkout", () => {
  it("is read with the settings of the clone it is asked in", async () => {
    const { h: { a }, give } = await errandToRaise();
    await give(a);
    expect(await summarize(a)).toMatchObject({ state: "in-force", text: HELD, held: ["commit", "push", "publish"], run: { clone: CLONE_IDS[0], here: true } });
    await a.exec("git", ["config", "arc.commitInterlock", "on-workflow"]);
    await a.exec("git", ["config", "arc.pushInterlock", "on-workflow"]);
    expect(await summarize(a)).toMatchObject({ state: "in-force", text: LEVEL, held: [] });
    await configure(a.root, { "branch.protection": "partial" });
    expect(await summarize(a)).toMatchObject({ state: "suspended", changed: ["protection"] });
  });

  it("is the same in a clone that never saw it written, apart from where it runs", async () => {
    const { h: { a, b }, give, add, sync } = await errandToRaise();
    await give(a);
    await add(a, STOP, ENTRIES.breakOut);
    await add(a, DECISION, ENTRIES.provisional);
    await sync(a, b);
    const [there, here] = [await summarize(b), await summarize(a)];
    expect(there).toMatchObject({ state: "in-force", run: { clone: CLONE_IDS[0], here: false }, owed: { stops: [STOP], decisions: [DECISION] } });
    expect(here?.run).toEqual({ clone: CLONE_IDS[0], here: true });
    expect(there?.text.split("\n").slice(1)).toEqual(here?.text.split("\n").slice(1));
  });

  it("is nothing where no grant stands and nothing is owed, and only the Errand's own records are read to find that out", async () => {
    const { h: { a } } = await errandToRaise(), { asked, watched } = watch(a), exec = vi.fn(a.exec);
    expect(await summarize(a, { store: watched, exec })).toBeNull();
    expect(asked).toEqual(["open work", "work-item/record", "work-item/autonomy-grant", "work-item/autonomy-log"]);
    expect(exec).not.toHaveBeenCalled();
  });

  it("still says what is owed once the run has ended", async () => {
    const { h: { a }, give, end, add } = await errandToRaise();
    await give(a);
    await add(a, STOP, ENTRIES.breakOut);
    await end(a);
    expect(await summarize(a)).toMatchObject({ state: "none", level: "task", owed: { stops: [STOP] } });
    await add(a, DECISION, answerTo(STOP));
    expect(await summarize(a)).toBeNull();
  });

  it("is looked for in no checkout but an open Errand's own", async () => {
    const { h: { a }, give, primary } = await errandToRaise();
    await give(a);
    const { asked, watched } = watch(a), look = () => summarize(a, { store: watched });
    await hold(a.root, { kind: "work-unit", name: "sort-exports", uid: "00000000-0000-4000-8000-000000000009" });
    expect(await look()).toBeNull();
    await hold(a.root, { kind: "groom", slug: SlugSchema.parse("groom-exports"), claimId: "cd".repeat(16) });
    expect(await look()).toBeNull();
    expect(asked).toEqual([]);

    // the claim the checkout holds is not the one the Errand has now
    await hold(a.root, { kind: "errand", slug: SlugSchema.parse("tidy-imports"), claimId: "cd".repeat(16) });
    expect(await look()).toBeNull();
    expect(asked).toEqual(["open work", "work-item/record"]);

    // another clone finished the Errand, and this checkout is still here
    await hold(a.root);
    await put(a.store, primary, errandRecord("Sort the imports."), { kind: "completed", quarter: ArchiveQuarterSchema.parse("2027-q1") });
    expect(await look()).toBeNull();
    expect(asked).toEqual(["open work", "work-item/record", "open work"]);
  });

  it("is another Errand's nowhere, though both are open", async () => {
    const { h: { a }, give } = await errandToRaise();
    await give(a);
    const claimId = "cd".repeat(16), slug = SlugSchema.parse("sort-exports");
    await put(a.store, RecordReferenceSchema.parse({ kind: "work-item/record", owner: { type: "work-item", name: slug } }),
      errandRecord("Sort the exports.", { slug, claimId, branch: "chore/sort-exports" }), { kind: "active" });
    await hold(a.root, { kind: "errand", slug, claimId });
    const { asked, watched } = watch(a);
    expect(await summarize(a, { store: watched })).toBeNull();
    expect(asked).toEqual(["open work", ...["record", "autonomy-grant", "autonomy-log"].map(kind => `work-item/${kind} of sort-exports`)]);
  });

  it("is looked for in no store that keeps its state in the checkout", async () => {
    const { h: { a }, give } = await errandToRaise();
    await give(a);
    const { asked, watched } = watch(a);
    expect(await summarize(a, { store: { ...watched, capabilities: { ...watched.capabilities, stateOffBranch: false } } })).toBeNull();
    expect(asked).toEqual([]);
  });
});

describe("what can't be read", () => {
  it("is named, and releases nothing", async () => {
    const { h: { a }, grant, owner, give, add } = await errandToRaise();
    await give(a);
    await add(a, STOP, ENTRIES.breakOut);
    const before = success(await a.store.read({ reference: grant })).content;
    await put(newerBuild(a), grant, newerGrant(3));
    expect(await summarize(a)).toMatchObject({ state: "unreadable", level: null, text: expect.stringContaining("update this checkout's ARC CLI"), owed: { stops: [STOP] } });

    // another item is unreadable, which is then no reason to doubt this one
    await put(a.store, grant, before);
    const refusal = { code: "record-malformed", class: "recoverable", reference: grant, rule: "test.damaged", condition: "The log is damaged.", remedy: { text: "Repair the log." } } as const;
    const unread = [{ family: "work-item", uid: "00000000-0000-4000-8000-000000000009", refusal }] as const, { asked, watched } = watch(a);
    const beside = (named: boolean): RunSummarySource["store"] => ({ ...watched, openWork: async () => {
      const open = success(await openWorkOf(a.store));
      return { status: "ok", result: { items: named ? open.items : [], unread } };
    } });
    expect(await summarize(a, { store: beside(true) })).toMatchObject({ state: "in-force", owed: { stops: [STOP] } });
    asked.length = 0;
    expect(await summarize(a, { store: beside(false) })).toMatchObject({ state: "unreadable", owed: null });
    expect(asked).toEqual([]);

    const damaged: RunSummarySource["store"] = { capabilities: a.store.capabilities, openWork: () => openWorkOf(a.store), read: async input =>
      input.reference.kind === recordReferences["work-item/autonomy-log"](owner).kind ? { status: "refused", refusal } : a.store.read(input) };
    expect(await summarize(a, { store: damaged })).toMatchObject({ state: "unreadable", level: null, owed: null, text: expect.stringContaining("`The log is damaged.` Repair the log.") });
  });

  it("fails nobody's command, whatever goes wrong", async () => {
    const { h: { a }, give } = await errandToRaise();
    await give(a);
    const exec: RunSummarySource["exec"] = async () => { throw new Error("git: cannot start\nprocess"); };
    expect(await summarize(a, { exec })).toMatchObject({ state: "unreadable", text: expect.stringContaining("`git: cannot start process` Put that right") });
  });
});
