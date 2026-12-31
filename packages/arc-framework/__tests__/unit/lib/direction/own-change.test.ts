/** ARC changes a direction document by itself with one function: it decides from the document as it stands, writes once, and says in one line what it could not do */
import { describe, expect, it, vi } from "vitest";
import { changeDirection, type RequestedChange, type OwnChange } from "../../../../src/lib/direction/own-change.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import type { ParsedListEntry } from "../../../../src/lib/store/kinds/entry-list.js";
import type { BatchInput } from "../../../../src/lib/store/write.js";
import { DIRECTION, directionNow, directionText, idOf, itemText, orderIn, seedDirection } from "../../../helpers/direction-commands.js";
import { directionConflict, fileConflicts } from "../../../helpers/direction-document.js";
import { recordedRemovals } from "../../../helpers/entry-removal.js";
import { FILLING_LINE, padded } from "../../../helpers/filling-lists.js";
import { createInboxHarness } from "../../../helpers/inbox-harness.js";

const REPAIR = "arc direction tidy", LINE = /^The project's direction document was not updated\. [^\n]+$/u;
const removing = (...names: string[]): RequestedChange => ({ kind: "remove", entries: names.map(name => ({ id: idOf(name), reason: `Shipped: ${name}` })) });
const naming = (names: Record<string, readonly string[]>): RequestedChange => ({ kind: "work", names: new Map(Object.entries(names).map(([name, units]) => [idOf(name), units])) });

async function direction(content?: string) {
  const h = createInboxHarness(), batches: BatchInput[] = [];
  const document = content === undefined ? undefined : await seedDirection(h, content);
  const batch = h.context.store.batch.bind(h.context.store);
  h.context.store.batch = input => { batches.push(input); return batch(input); };
  const run = (change: RequestedChange | null, given: Partial<OwnChange<string>> = {}, store: Store = h.context.store) =>
    changeDirection({ document: DIRECTION, decide: () => ({ result: "decided", change }), repair: REPAIR, verb: "archive", ...given }, { ...h.context, store });
  /** leave a conflict open, on one item or on the whole document */
  const dispute = async (name?: string): Promise<void> => {
    const { reference, content: text } = directionConflict("one", name === undefined ? undefined : idOf(name));
    await fileConflicts(h.context.store, { reference, content: JSON.stringify({ ...JSON.parse(text) as object, record: document?.reference }) });
  };
  return { h, batches, run, dispute, now: () => directionNow(h), order: async () => orderIn(await directionNow(h)) };
}
/** a store in which one operation goes wrong in the way given */
const broken = (store: Store, change: Partial<Record<"list" | "read" | "batch", unknown>>): Store => Object.assign(Object.create(store) as Store, change);
const refusal = { status: "refused", refusal: { code: "namespace-corrupt", class: "terminal", namespace: "project", condition: "It is damaged.", remedy: { text: "Repair it." } } };

describe("what is changed", () => {
  it("is every entry that the decision takes out, in one write that records each as done with its reason", async () => {
    const text = directionText("a 1 2 | last 3"), d = await direction(text);
    expect(await d.run(removing("1", "3"))).toEqual({ status: "settled", result: "decided", changed: [idOf("1"), idOf("3")], left: [], notUpdated: null, warnings: [] });
    expect(await d.now()).toBe(text.replace(`${itemText("1")}\n\n`, "").replace(`\n\n${itemText("3")}`, ""));
    expect(d.batches).toMatchObject([{ writes: [{ action: "put" }], provenance: { verb: "archive", lifecycleAction: "remove", removals: [
      { id: idOf("1"), title: "Entry 1", kind: "done", reason: "Shipped: 1", removedBy: "test-user" }, { id: idOf("3"), reason: "Shipped: 3" }] } }]);
    expect(await recordedRemovals(d.h.context, idOf("1"))).toMatchObject([{ kind: "done", reason: "Shipped: 1", from: { list: DIRECTION } }]);
  });

  it("is the names on an entry's Work, and every other byte stays", async () => {
    const text = directionText("a 1 2").replace("- _Why here:_ Reason 1", "- _Work:_ `old`, `other`\n- _Why here:_ Reason 1"), d = await direction(text);
    expect(await d.run(naming({ "1": ["new", "other"], "2": ["added"] }))).toMatchObject({ status: "settled", changed: [idOf("1"), idOf("2")], left: [], notUpdated: null });
    expect(await d.now()).toBe(text.replace("`old`, `other`", "`new`, `other`").replace(`- _Id:_ \`${idOf("2")}\``, `- _Work:_ \`added\`\n- _Id:_ \`${idOf("2")}\``));
    expect(d.batches).toMatchObject([{ provenance: { verb: "archive", lifecycleAction: "edit" } }]);
    expect(d.batches[0]?.provenance).not.toHaveProperty("removals");
  });

  it("is decided from every item as the document holds it", async () => {
    const d = await direction(directionText("top 1 | a 2 | last 3")), decide = vi.fn((items: readonly ParsedListEntry[]) => ({ result: String(items.length), change: null }));
    expect(await d.run(null, { decide })).toEqual({ status: "settled", result: "4", changed: [], left: [], notUpdated: null, warnings: [] });
    expect(decide.mock.calls[0]?.[0].map(({ id, item }) => [id, item?.role])).toEqual([[idOf("1"), "entry"], [idOf("a"), "outcome"], [idOf("2"), "entry"], [idOf("3"), "entry"]]);
    expect(d.batches).toEqual([]);
  });

  it.each([["nobody has written one", undefined], ["it holds no item", "# Direction\n"]])("is nothing when %s, which needs no line", async (_, content) => {
    const d = await direction(content);
    expect(await d.run(null)).toMatchObject({ status: "settled", changed: [], notUpdated: null });
  });

  it("is nothing when an entry's Work reads so already", async () => {
    const d = await direction(directionText("a 1").replace("- _Why here:_ Reason 1", "- _Work:_ `same`"));
    expect(await d.run(naming({ "1": ["same"] }))).toMatchObject({ status: "settled", changed: [], left: [], notUpdated: null });
    expect(d.batches).toEqual([]);
  });

  it("brings the warning that the document is filling up", async () => {
    const d = await direction(padded(directionText("a 1 2").replace("Text of 1.", "Prose"), FILLING_LINE + 500));
    expect(await d.run(removing("2"))).toMatchObject({ status: "settled", changed: [idOf("2")], warnings: [{ code: "list-filling" }] });
  });
});

describe("an entry that cannot be changed by itself", () => {
  it("is left while the others are changed, with one line that says why and how to finish", async () => {
    const d = await direction(directionText("a 1 2")), result = await d.run(naming({ a: ["added"], "2": ["added"] }));
    expect(result).toMatchObject({ status: "settled", changed: [idOf("2")], left: [{ id: idOf("a"), reason: expect.stringContaining("has no use for Work"), remedy: { text: expect.stringContaining("--work") } }] });
    expect(result.notUpdated).toMatch(/^The project's direction document was not updated in full\. [^\n]*Work[^\n]* Then run `arc direction tidy`\.$/u);
    expect((await d.now()).match(/_Work:_ `added`/gu)).toHaveLength(1);
  });

  it("keeps the whole document as it is when it opens a comment that nothing closes, because items can hide below that", async () => {
    const text = directionText("a 1 2 | last 3").replace("Text of 3.", "Text of 3. <!-- open"), d = await direction(text), result = await d.run(removing("3", "1"));
    expect(result).toMatchObject({ status: "not-updated", code: "record-malformed", reason: expect.stringContaining(`Entry ${idOf("3")}`) });
    expect(result.notUpdated).toMatch(LINE);
    expect(await d.now()).toBe(text);
    expect(d.batches).toEqual([]);
  });

  it("is one that the document no longer holds, which takes no line", async () => {
    const d = await direction(directionText("a 1"));
    expect(await d.run(removing("9"))).toMatchObject({ status: "settled", changed: [], left: [], notUpdated: null });
    expect(d.batches).toEqual([]);
  });
});

describe("a document that is not updated", () => {
  it.each([["one entry", "1"], ["the whole document", undefined]])("is one with an unsettled conflict on %s, and the line names how to settle it", async (_, name) => {
    const text = directionText("a 1 2"), d = await direction(text), decide = vi.fn(() => ({ result: "decided", change: removing("2") }));
    await d.dispute(name);
    const result = await d.run(null, { decide });
    expect(result).toMatchObject({ status: "not-updated", code: "record-conflicted", reason: expect.stringContaining("conflict"), remedy: { text: expect.stringContaining("arc status --conflicts project-vector/project/project/one") } });
    expect(result.notUpdated).toMatch(LINE);
    expect(result.notUpdated).toMatch(/arc status --conflicts project-vector\/project\/project\/one.*`arc direction`.*Then run `arc direction tidy`\.$/u);
    expect([await d.now(), d.batches, decide.mock.calls]).toEqual([text, [], []]);
  });

  it("is one that cannot be read, and the line names its repair and what to run then", async () => {
    const d = await direction(directionText("a 1 2").replace("- _Why here:_ Reason 2", "- _Work:_ no-backticks")), result = await d.run(removing("1"));
    expect(result).toMatchObject({ status: "not-updated", code: "record-malformed", reason: expect.stringContaining(idOf("2")) });
    expect(result.notUpdated).toMatch(LINE);
    expect(result.notUpdated).toMatch(/arc save.* Then run `arc direction tidy`\.$/u);
    expect(d.batches).toEqual([]);
  });

  it.each(["list", "read", "batch"] as const)("is one whose store refuses its %s, and nothing is thrown", async step => {
    const d = await direction(directionText("a 1 2"));
    if (step === "read") await d.dispute();
    const result = await d.run(removing("1"), {}, broken(d.h.context.store, { [step]: async () => refusal }));
    expect(result.status).toBe("not-updated");
    expect(result.notUpdated).toMatch(LINE);
    if (step !== "read") expect(result.notUpdated).toBe("The project's direction document was not updated. It is damaged. Repair it. Then run `arc direction tidy`.");
  });

  it.each(["list", "batch"] as const)("is one whose store fails in its %s, and nothing is thrown", async step => {
    const d = await direction(directionText("a 1 2")), result = await d.run(removing("1"), {}, broken(d.h.context.store, { [step]: () => Promise.reject(new Error("git ended with 128\nfatal: bad object")) }));
    expect(result).toMatchObject({ status: "not-updated", reason: expect.stringContaining("bad object") });
    expect(result.notUpdated).toMatch(LINE);
    expect(result.notUpdated).toContain("Run `arc direction tidy`.");
    expect(await d.order()).toBe("a 1 2");
  });
});
