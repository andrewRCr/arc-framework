/** a direction document is written only when it reads back as its draft has it, whatever made the two differ */
import { expect, it, vi } from "vitest";
import { finishDraft, openDraft, putAt, rewriteItem, takeOut, type DirectionDraft } from "../../../../src/lib/inbox/direction-draft.js";
import { resolveDirection, type ResolvedDirection } from "../../../../src/lib/inbox/lists.js";
import { LAST, OUTCOMES, TOP } from "../../../../src/lib/store/concurrency/outcome-document.js";
import { OwnerIdentitySchema, recordReferences } from "../../../../src/lib/store/identity.js";
import { entryText, outcomeText } from "../../../helpers/direction-document.js";
import { DIRECTION, directionText, idOf, itemText, orderIn, seedDirection } from "../../../helpers/direction-commands.js";
import { createInboxHarness } from "../../../helpers/inbox-harness.js";

async function draftOf(order: string): Promise<DirectionDraft> {
  const h = createInboxHarness();
  await seedDirection(h, directionText(order));
  const list = await resolveDirection(DIRECTION, h.context);
  if (list.status === "refused") throw new Error(list.refusal.condition);
  return openDraft(list.result);
}

it("builds each group once as the document grows", async () => {
  const counts: { items: number; visits: number }[] = [];
  for (const size of [16, 32]) {
    const h = createInboxHarness(), ids = Array.from({ length: size }, (_, index) => (index + 1).toString(16).padStart(8, "0"));
    const entries = ids.map(id => entryText(id, "Work"));
    const goal = outcomeText("aaaaaaaa", "Goal");
    await seedDirection(h, (entries[0] ?? "") + goal + entries.slice(1, -1).join("") + "## No outcome\n\n" + entries.at(-1));
    const list = await resolveDirection(DIRECTION, h.context);
    if (list.status === "refused") throw new Error(list.refusal.condition);
    const filter = Array.prototype.filter;
    let visits = 0;
    const spy = vi.spyOn(Array.prototype, "filter").mockImplementation(function (this: unknown[], predicate, receiver) {
      if (this.length === size + 1 && this.every(item => item !== null && typeof item === "object" && "group" in item && "bytes" in item)) visits += this.length;
      return filter.call(this, predicate, receiver);
    });
    let draft: DirectionDraft;
    try { draft = openDraft(list.result); } finally { spy.mockRestore(); }
    expect([...draft.order]).toEqual([[TOP, ids.slice(0, 1)], [OUTCOMES, ["aaaaaaaa"]], [LAST, ids.slice(-1)], ["aaaaaaaa", ids.slice(1, -1)]]);
    counts.push({ items: size + 1, visits });
  }
  for (const { items, visits } of counts) expect(visits).toBeLessThanOrEqual(2 * items);
});

it("writes a draft that reads back, over the version read", async () => {
  const draft = await draftOf("a 1 | b 2"), moved = putAt(draft, idOf("1"), { group: idOf("b"), before: idOf("2") }), written = finishDraft(moved, idOf("1"));
  expect(written).toMatchObject({ status: "ok", result: { action: "put", expected: draft.list.saved?.version } });
  if (written.status === "ok" && written.result.action === "put") expect(orderIn(written.result.content)).toBe("a | b 1 2");
});

it("starts a person's own document with a title and a note of its own, which says who can read it", () => {
  const kind = "user-vector/direction", reference = recordReferences[kind](OwnerIdentitySchema.parse({ type: "person", name: "test-user" }));
  const list: ResolvedDirection = { selector: "personal-direction", kind, reference, saved: null, primary: null, owner: null, state: null, inbox: null };
  const written = finishDraft(putAt(openDraft(list), idOf("1"), { group: LAST, before: null }, itemText("1")), idOf("1"));
  expect(written).toMatchObject({ status: "ok", result: { action: "put", reference, expected: null } });
  if (written.status !== "ok" || written.result.action !== "put") return;
  expect(written.result.content).toBe("# Direction: my order\n\n_Once ARC publishes this, anyone who can read the place it publishes to can read it, earlier versions included._\n\n"
    + `## No outcome\n\n${itemText("1")}\n`);
});

it.each<{ name: string; change: (draft: DirectionDraft) => DirectionDraft }>([
  { name: "two items in each other's place", change: draft => rewriteItem(rewriteItem(draft, idOf("1"), itemText("2")), idOf("2"), itemText("1")) },
  { name: "an entry that reads as an outcome", change: draft => rewriteItem(draft, idOf("2"), itemText("2").replace("### ", "## ")) },
  { name: "an item that holds another", change: draft => rewriteItem(draft, idOf("1"), `${itemText("1")}\n\n${itemText("3")}`) },
  { name: "an item that ends in a blank line of its own", change: draft => rewriteItem(draft, idOf("1"), `${itemText("1")}\n\n`) },
  { name: "an outcome taken out from above entries that were given no other place", change: draft => takeOut(draft, idOf("a")) },
])("refuses $name", async ({ change }) => {
  expect(finishDraft(change(await draftOf("a 1 2 | last 4")), idOf("1"))).toMatchObject({ status: "refused", refusal: { code: "invalid-text" } });
});
