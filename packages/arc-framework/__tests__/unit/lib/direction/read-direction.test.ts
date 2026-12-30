/** the one reader of a direction document: what it finds for each way the document can be stored, and that none of them throws */
import { describe, expect, it } from "vitest";
import { readDirection } from "../../../../src/lib/direction/read-direction.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import type { RecordReference } from "../../../../src/lib/store/identity.js";
import { createLifecycleHarness } from "../../../helpers/store/lifecycle-harness.js";
import { directionConflict, directionReference, entryText, fileConflicts, outcomeText } from "../../../helpers/direction-document.js";

const CONTENT = outcomeText("aaaaaaaa", "Ready by spring") + entryText("a0000001", "A shared inbox", ["shared-inbox"]) + entryText("a0000002", "Tidy the help");

async function stored(content = CONTENT, conflicts: readonly ReturnType<typeof directionConflict>[] = []) {
  const h = createLifecycleHarness(), document = await h.seed(directionReference, content);
  await fileConflicts(h.store, ...conflicts);
  return { ...h, document };
}
const read = (store: Pick<Store, "read">) => readDirection(store, { document: "project" });
async function readable(store: Pick<Store, "read">) {
  const found = await read(store);
  if (found.kind !== "readable") throw new Error(`Expected a readable document, not ${JSON.stringify(found)}`);
  return found;
}

describe("a direction document", () => {
  it("is absent when nobody has written one", async () => {
    expect(await read(createLifecycleHarness().store)).toEqual({ kind: "absent" });
  });

  it("is read with its items in order and its version, in one read of the store", async () => {
    const { store, document } = await stored(), asked: unknown[] = [];
    const found = await readable({ read: input => { asked.push(input); return store.read(input); } });
    expect(found.list.entries.map(({ id, title }) => ({ id, title }))).toEqual([{ id: "aaaaaaaa", title: "Ready by spring" }, { id: "a0000001", title: "A shared inbox" }, { id: "a0000002", title: "Tidy the help" }]);
    expect(found).toMatchObject({ version: document.version, conflicts: new Map() });
    expect(found.documentConflicts).toBeUndefined();
    expect(asked).toEqual([{ reference: directionReference }]);
  });

  it("carries each item's open conflicts by its ID, and apart from them those about the whole document", async () => {
    const conflicts = [directionConflict("one", "a0000001"), directionConflict("two", "a0000001"), directionConflict("three", "aaaaaaaa"), directionConflict("four")];
    const found = await readable((await stored(CONTENT, conflicts)).store), keys = (records: readonly RecordReference[] = []) => records.map(({ key }) => key);
    expect([...found.conflicts].map(([id, records]) => [id, keys(records)])).toEqual([["a0000001", ["one", "two"]], ["aaaaaaaa", ["three"]]]);
    expect(keys(found.documentConflicts)).toEqual(["four"]);
  });

  it.each(["refused", "not a conflict", "thrown"])("counts a conflict whose record is %s as one about the whole document", async fault => {
    const conflict = directionConflict("one", "a0000001"), { store } = await stored(CONTENT, [conflict]);
    const found = await readable({ read: async input => {
      const result = await store.read(input);
      if (input.reference.kind === directionReference.kind || result.status === "refused") return result;
      if (fault === "thrown") throw new Error("The object is damaged.");
      return fault === "not a conflict" ? { status: "ok", result: { ...result.result, content: "{" } }
        : { status: "refused", refusal: { code: "namespace-corrupt", class: "terminal", namespace: "project", condition: "It is damaged.", remedy: { text: "Repair it." } } };
    } });
    expect(found.conflicts.size).toBe(0);
    expect(found.documentConflicts).toMatchObject([conflict.reference]);
  });
});

describe("a direction document that cannot be read", () => {
  it("gives the reason and the repair that the store refuses it with", async () => {
    const refused = { condition: "Its objects are missing.", remedy: { text: "Fetch them.", argv: ["git", "fetch"] } };
    expect(await read({ read: async () => ({ status: "refused", refusal: { code: "namespace-corrupt", class: "terminal", namespace: "project", ...refused } }) }))
      .toEqual({ kind: "unreadable", reason: refused.condition, remedy: refused.remedy });
  });

  it("names each item whose text its grammar refuses", async () => {
    const h = await stored(), bad = { ...h.document, content: CONTENT.replace("`shared-inbox`", "shared-inbox") };
    expect(await read({ read: async () => ({ status: "ok", result: bad }) })).toMatchObject({ kind: "unreadable",
      reason: expect.stringMatching(/a0000001.*Work/u), remedy: { text: expect.stringContaining("arc save") } });
  });

  it("says what went wrong when the read itself fails, and what to do", async () => {
    expect(await read({ read: async () => { throw new Error("The disk went away."); } })).toMatchObject({ kind: "unreadable",
      reason: "The disk went away.", remedy: { text: expect.stringMatching(/again/iu) } });
  });
});
