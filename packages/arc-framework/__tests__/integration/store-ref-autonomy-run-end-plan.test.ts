/** the end of a run over what two real clones store of it, and over records that can't be read */
import { describe, expect, it } from "vitest";
import { errandToRaise, type Client, type ErrandToRaise } from "../helpers/store/errand-to-raise.js";
import { put, TWO_CLONES_MS } from "../helpers/store/shared-errand.js";
import { success } from "../helpers/store/suite-tools.js";
import { planRunEnd } from "../../src/lib/autonomy/run-end.js";
import type { Store } from "../../src/lib/store/contract.js";

describe("the end of a run, planned over its two records", () => {
  const plan = (errand: ErrandToRaise, client: Client, store: Pick<Store, "read" | "readMany"> = client.store) => planRunEnd({ store, owner: errand.owner,
    end: { type: "close", end: "abandoned" }, checkoutRoot: client.root, identity: "andrew", verb: "arc errand abandon", ...errand.drawing });

  it("ends each grant that two clones gave, and settles the conflict between them", { timeout: TWO_CLONES_MS }, async () => {
    const errand = await errandToRaise(), { h: { a, b } } = errand;
    await errand.share();
    const { grant: given } = await errand.give(a);
    await errand.sync(a, b);
    for (const [client, id, passCeiling] of [[a, given.id, 4], [b, "bbbbbbbb", 5]] as const) await put(client.store, errand.grant, JSON.stringify({ ...given, id, passCeiling }));
    await errand.sync(a, b);
    expect((await errand.stored(a))[0]?.conflicts).not.toEqual([]);
    // the grant names the other clone, so the conflict alone calls for a write of it here
    const { plan: planned } = await plan(errand, b);
    if (planned === null) throw new Error("Nothing was planned");
    success(await b.store.batch({ provenance: { verb: "test", lifecycleAction: "retire" }, ...planned }));
    const ended = (await errand.entries(b)).flatMap(entry => entry.type === "change" && entry.kind === "ended" ? [entry.grant] : []);
    expect(ended.sort()).toEqual([given.id, "bbbbbbbb"].sort());
    expect((await errand.stored(b))[0]?.conflicts).toEqual([]);
    expect(await errand.standing(b)).toMatchObject({ state: "none", because: "ended" });
  });

  it("is never kept from an end by a fault in the records, which the news names in part", async () => {
    const errand = await errandToRaise(), { h: { a } } = errand;
    const thrown = await plan(errand, a, { read: async () => Promise.reject(new Error(`The disk failed. ${"x".repeat(5_000)}`)) });
    expect(thrown).toMatchObject({ plan: null, owed: null, news: { slug: "tidy-imports", note: expect.stringContaining("so they were left as they are"), concerns: { items: [] } } });
    expect(thrown.news?.note).toContain("The disk failed.");
    expect(thrown.news?.note?.length).toBeLessThan(600);
    const refused = await plan(errand, a, { read: async ({ reference }) => Promise.resolve({ status: "refused", refusal: { code: "record-malformed", class: "recoverable", reference, rule: "test", condition: "Damaged.", remedy: { text: "Repair it." } } }) });
    expect(refused).toMatchObject({ plan: null, owed: null, news: { note: expect.stringContaining("Damaged.") } });
  });
});
