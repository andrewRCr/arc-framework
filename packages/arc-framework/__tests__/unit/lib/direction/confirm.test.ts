/** a person confirms the order that they were shown: the day is written for that document alone, and nothing else changes */
import { describe, expect, it } from "vitest";
import { confirmDirection, ConfirmResultSchema } from "../../../../src/lib/direction/confirm.js";
import { localCalendarDate } from "../../../../src/lib/local-calendar-date.js";
import type { BatchInput } from "../../../../src/lib/store/write.js";
import { BOTH_DOCUMENTS, CONFIRMED, DIRECTION, directionNow, directionText, seedDirection } from "../../../helpers/direction-commands.js";
import { FILLING_LINE, padded } from "../../../helpers/filling-lists.js";
import { createInboxHarness } from "../../../helpers/inbox-harness.js";
import { assertSchemaAccepts } from "../../../helpers/schema-assertion.js";

const ORDER = "a 1 2 | b 3 | last 4";

async function orderNamed(list: (typeof BOTH_DOCUMENTS)[number][0], content?: string) {
  const h = createInboxHarness(), batches: BatchInput[] = [], document = content === undefined ? undefined : await seedDirection(h, content, list);
  const batch = h.context.store.batch.bind(h.context.store);
  h.context.store.batch = input => { batches.push(input); return batch(input); };
  const confirm = async (expectedVersion = document?.version ?? "v1:0000000000000000", context = h.context) =>
    assertSchemaAccepts(ConfirmResultSchema, await confirmDirection({ document: list === DIRECTION ? "project" : "personal", expectedVersion }, context));
  return { h, batches, document, confirm, now: () => directionNow(h, list), today: localCalendarDate(h.context.now()) };
}

describe.each(BOTH_DOCUMENTS)("a confirmation of %s at the version that was read", list => {
  const direction = (content?: string) => orderNamed(list, content);
  it("writes the day on the local calendar and changes no other byte", async () => {
    const text = directionText(ORDER), d = await direction(text), result = await d.confirm();
    expect(result).toEqual({ schemaVersion: 1, mode: "direction-confirm", state: "confirmed", date: d.today, version: expect.stringMatching(/\S/u) });
    expect(await d.now()).toBe(text.replace(CONFIRMED, `- _Order confirmed:_ \`${d.today}\``));
    expect(d.batches).toMatchObject([{ writes: [{ action: "put" }], provenance: { verb: "direction-confirm", lifecycleAction: "confirm" } }]);
    expect(d.batches[0]?.provenance).not.toHaveProperty("removals");
  });

  it("answers the question that a merge raised, and dates an order that never was", async () => {
    const merged = await direction(directionText(ORDER).replace("`2026-01-15`", "`unconfirmed`")), undated = await direction(directionText(ORDER).replace(`\n\n${CONFIRMED}`, ""));
    for (const d of [merged, undated]) {
      expect(await d.confirm()).toMatchObject({ state: "confirmed" });
      expect(await d.now()).toBe(directionText(ORDER).replace(CONFIRMED, `- _Order confirmed:_ \`${d.today}\``));
    }
  });

  it("returns the version that the next confirmation takes, which writes nothing on the same day", async () => {
    const d = await direction(directionText(ORDER)), first = await d.confirm();
    if (first.state === "refused") throw new Error(first.reason);
    expect(await d.confirm(first.version)).toEqual(first);
    expect(d.batches).toHaveLength(1);
  });

  it("says when the document is filling up", async () => {
    const d = await direction(padded(directionText(ORDER).replace("Text of 4.", "Prose"), FILLING_LINE + 1)), result = await d.confirm();
    expect(result).toMatchObject({ state: "confirmed", warnings: [{ code: "list-filling" }] });
  });
});

describe.each(BOTH_DOCUMENTS)("a confirmation of %s that is refused", (list, shows) => {
  const direction = (content?: string) => orderNamed(list, content);
  it("is one for a version that is not the document's now, and it says to read the order again", async () => {
    const text = directionText(ORDER), d = await direction(text), result = await d.confirm("v1:0000000000000000");
    expect(result).toMatchObject({ mode: "direction-confirm", state: "refused", code: "changed-document", reason: expect.stringContaining("changed"), remedy: { text: expect.stringMatching(new RegExp(`^Read the order again with \`${shows}\``, "u")) } });
    // naming the version would invite a confirmation of an order that nobody read
    expect(JSON.stringify(result)).not.toContain(d.document?.version);
    expect([await d.now(), d.batches]).toEqual([text, []]);
  });

  it.each([["nobody has written", undefined], ["holds no item", "# Direction\n\n## No outcome\n"]])("is one of an order that %s, and it says how to add an item", async (_, content) => {
    const d = await direction(content);
    expect(await d.confirm()).toMatchObject({ state: "refused", code: "not-found", remedy: { text: expect.stringContaining(`\`arc route --to ${list}\``) } });
    expect(d.batches).toEqual([]);
  });

  it("is one of a document that cannot be read, and it gives the repair", async () => {
    const d = await direction(directionText(ORDER).replace("- _Why here:_ Reason 2", "- _Work:_ no-backticks"));
    expect(await d.confirm()).toMatchObject({ state: "refused", code: "record-malformed", reason: expect.stringContaining("22222222"), remedy: { text: expect.stringContaining("arc save") } });
    expect(d.batches).toEqual([]);
  });

  it("is one by nobody that ARC knows", async () => {
    const d = await direction(directionText(ORDER));
    expect(await d.confirm(undefined, { ...d.h.context, identity: "" })).toMatchObject({ state: "refused", code: "identity-missing", remedy: { text: expect.any(String) } });
    expect(d.batches).toEqual([]);
  });

  it("is one that the store refuses, with the store's own reason and repair", async () => {
    const d = await direction(directionText(ORDER));
    const store = Object.assign(Object.create(d.h.context.store) as typeof d.h.context.store, { batch: async () => ({ status: "refused", refusal: { code: "namespace-corrupt", class: "terminal", namespace: "project", condition: "It is damaged.", remedy: { text: "Repair it." } } }) });
    expect(await d.confirm(undefined, { ...d.h.context, store })).toMatchObject({ state: "refused", code: "namespace-corrupt", reason: "It is damaged.", remedy: { text: "Repair it." } });
  });
});

it("changes no order but the one that it is for", async () => {
  const { h, confirm } = await orderNamed("personal-direction", directionText(ORDER)), shared = (await seedDirection(h, directionText(ORDER))).content;
  expect(await confirm()).toMatchObject({ state: "confirmed" });
  expect([await directionNow(h), await directionNow(h, "personal-direction")]).toEqual([shared, shared.replace("`2026-01-15`", `\`${localCalendarDate(h.context.now())}\``)]);
});
