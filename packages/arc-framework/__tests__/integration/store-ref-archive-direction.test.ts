/** landings that meet each other over the project's order, in one repository and from two clones, and a remote that will not take it */
import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readProjectDirection } from "../../src/lib/direction/project-direction.js";
import type { Store } from "../../src/lib/store/contract.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { readLifecycleView } from "../../src/lib/store/lifecycle-view.js";
import { writeLineageRecord } from "../../src/lib/store/kinds/lineage/index.js";
import { runStoreRemote } from "../../src/lib/store/index.js";
import { projectIdentityRecord } from "../../src/lib/store/project-identity.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { runArchive } from "../../src/lib/work-unit/verbs/archive.js";
import { directionReference, entryText } from "../helpers/direction-document.js";
import { savedDirection, saveDirection } from "../helpers/direction-states.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { storeOnlyTransition } from "../helpers/store/fence-repository.js";
import { refSyncFixture } from "../helpers/store/ref-sync.js";
import { success, testProvenance } from "../helpers/store/suite-tools.js";

const ONE = entryText("a0000001", "One", ["one"]), BOTH = entryText("a0000002", "Both", ["one", "two"]), OTHER = entryText("a0000003", "Other", ["later"]);
const HEAD = "# Direction\n\n- _Order confirmed:_ `2026-01-15`\n\n", TIMEOUT_MS = 60_000;

/** two clones of a project in which `one` and `two` are being built, each with the order given */
async function clones(content: string) {
  const h = await refSyncFixture(), identity = projectIdentityRecord(randomUUID());
  success(await h.a.store.write({ action: "put", reference: identity.reference, expected: null, content: identity.content, provenance: testProvenance }));
  for (const name of ["one", "two"]) success(await h.a.store.write({ action: "put", expected: null, placement: { kind: "active" }, provenance: testProvenance,
    reference: recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name })), content: makeMetaFixture(name, { state: "Active", owner: "andrew" }) }));
  await saveDirection(h.a.store, () => content);
  success(await h.a.store.push());
  success(await h.b.store.pull());
  return h;
}
type Side = Awaited<ReturnType<typeof clones>>["a"];
const land = (side: Side, name: string, store: Store = side.store) => runArchive({ executor: storeOnlyTransition(store, side.root), identity: "andrew",
  fs: { readdir: async () => [] }, clock: () => new Date("2026-10-14T12:00:00Z") }, { name, prUrl: "https://github.com/o/r/pull/1" });
const quietly = async (side: Side, name: string, store?: Store): Promise<void> => { expect(await land(side, name, store)).toMatchObject({ status: "archived", warnings: [] }); };
const unit = async (store: Store, name: string): Promise<StoreRecord> => success(await store.read({ reference: recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name })) }));
const retryOf = async (store: Store, name: string): Promise<string> => { const { owner } = (await unit(store, name)).reference; return "uid" in owner ? `arc archive ${String(owner.uid)}` : ""; };
/** the entries that each version of the document lost to a landing, oldest first */
const removals = async (store: Store) => success(await store.history({ reference: directionReference })).reverse()
  .flatMap(({ provenance }) => "removals" in provenance && provenance.removals !== undefined ? [provenance.removals.map(({ id, reason }) => `${id} ${reason}`)] : []);

/** run another act once, right before a given call of the store
 * @param isMoment - whether this is the call, given how many batches have landed and how often the units were listed since
 */
function before(store: Store, isMoment: (operation: string, seen: { landed: number; listed: number; kinds: readonly string[] }) => boolean, act: () => Promise<unknown>): { store: Store; ran: () => boolean } {
  let landed = 0, listed = 0, ran = false;
  return { ran: () => ran, store: new Proxy(store, { get(target, key) {
    const value: unknown = Reflect.get(target, key, target);
    if (typeof value !== "function") return value;
    return async (input: { kind?: string; writes?: { reference: { kind: string } }[] } | undefined): Promise<unknown> => {
      const kinds = input?.writes?.map(({ reference }) => reference.kind) ?? (input?.kind === undefined ? [] : [input.kind]);
      if (!ran && isMoment(String(key), { landed, listed, kinds })) { ran = true; await act(); }
      const result: unknown = await value.call(target, input);
      if (key === "batch") landed += 1;
      if (key === "list" && landed > 0 && kinds.includes("work-item/meta")) listed += 1;
      return result;
    };
  } }) };
}

describe("two units on one entry that land from two sessions", () => {
  it("leave the entry to the second", async () => {
    const h = await clones(HEAD + BOTH + OTHER);
    await quietly(h.a, "one");
    expect(await savedDirection(h.a.store)).toBe(HEAD + BOTH + OTHER);
    await quietly(h.a, "two", createRefStore(h.a.ports));
    expect(await savedDirection(h.a.store)).toBe(HEAD + OTHER);
    expect(await removals(h.a.store)).toEqual([["a0000002 Shipped: one, two"]]);
  }, TIMEOUT_MS);

  it.each([
    ["before the first lists the units", (operation: string, { landed, kinds }: { landed: number; kinds: readonly string[] }) => operation === "list" && landed > 0 && kinds.includes("work-item/meta")],
    ["between the first one's list and its look at the document", (_: string, { listed, kinds }: { listed: number; kinds: readonly string[] }) => listed > 0 && kinds.includes("project-vector/direction")],
    ["between the first one's look at the document and its write", (operation: string, { kinds }: { kinds: readonly string[] }) => operation === "batch" && kinds.includes("project-vector/direction")],
  ] as const)("take it out once when the second lands %s", async (_, isMoment) => {
    const h = await clones(HEAD + ONE + BOTH + OTHER), raced = before(h.a.store, isMoment, () => quietly(h.a, "two", createRefStore(h.a.ports)));
    await quietly(h.a, "one", raced.store);
    expect(raced.ran()).toBe(true);
    expect(await savedDirection(h.a.store)).toBe(HEAD + OTHER);
    expect(await removals(h.a.store)).toEqual([["a0000001 Shipped: one", "a0000002 Shipped: one, two"]]);
  }, TIMEOUT_MS);
});

it("lets the later to publish take the entry out when two units on it land from two clones", async () => {
  const h = await clones(HEAD + BOTH + OTHER), raced = before(h.b.store, operation => operation === "push", () => quietly(h.a, "one"));
  await quietly(h.b, "two", raced.store);
  expect(raced.ran()).toBe(true);
  expect(await savedDirection(h.a.store)).toBe(HEAD + BOTH + OTHER);
  success(await h.a.store.pull());
  for (const { store } of [h.a, h.b]) {
    expect(await savedDirection(store)).toBe(HEAD + OTHER);
    expect(await removals(store)).toEqual([["a0000002 Shipped: one, two"]]);
  }
}, TIMEOUT_MS);

describe("a remote that refuses the document's ref alone", () => {
  async function refusing(content: string) {
    const h = await clones(content), hook = join(h.origin, "hooks", "update");
    const refuse = (): Promise<void> => writeFile(hook, `#!/bin/sh\ncase "$1" in refs/arc/project/direction) echo "No order here." >&2; exit 1;; esac\n`, { mode: 0o755 });
    return { ...h, refuse, accept: () => rm(hook), sent: async () => { success(await h.b.store.pull()); return savedDirection(h.b.store); } };
  }

  it("leaves a landing stored when the order was waiting to be sent, and the archive finishes it later", async () => {
    const h = await refusing(HEAD + ONE + OTHER);
    await h.refuse();
    await saveDirection(h.a.store, content => content.replace("### Other", "### Another"));
    expect(await land(h.a, "one")).toMatchObject({ status: "rejected", persisted: true, remedy: { argv: (await retryOf(h.a.store, "one")).split(" ") } });
    expect((await unit(h.a.store, "one")).placement?.kind).toBe("completed");
    expect(await savedDirection(h.a.store)).toContain("### One");
    await h.accept();
    await quietly(h.a, "one");
    expect(await h.sent()).toBe(HEAD + OTHER.replace("Other", "Another"));
  }, TIMEOUT_MS);

  it("is a warning when only what the landing took out was refused, and the archive sends it later", async () => {
    const h = await refusing(HEAD + ONE + OTHER);
    await h.refuse();
    const landed = await land(h.a, "one");
    expect(landed).toMatchObject({ status: "archived", warnings: [expect.stringMatching(/^The project's direction document was updated, but the change is not published yet\. [^\n]+$/u)] });
    expect(landed.status === "archived" ? landed.warnings[0] : "").toContain(`\`${await retryOf(h.a.store, "one")}\``);
    expect(await h.sent()).toBe(HEAD + ONE + OTHER);
    expect((await unit(h.b.store, "one")).placement?.kind).toBe("completed");
    await h.accept();
    await quietly(h.a, "one");
    expect(await h.sent()).toBe(HEAD + OTHER);
  }, TIMEOUT_MS);
});

describe("what a landing leaves", () => {
  it("is an order without the entry, although a sync later withdraws the landing", async () => {
    const h = await clones(HEAD + ONE + OTHER), designate = async (role: "push" | "off"): Promise<void> => { expect(await runStoreRemote(h.b.ports, { remote: "origin", role })).toMatchObject({ status: "ok" }); };
    await designate("off");
    await quietly(h.b, "one");
    const { reference, version } = await unit(h.a.store, "one"), { owner } = reference, uid = "uid" in owner ? owner.uid : undefined;
    success(await h.a.store.batch({ provenance: { verb: "abandon", lifecycleAction: "abandon" }, writes: [
      { action: "put", reference: recordReferences["lineage/transition"](owner), expected: null, content: writeLineageRecord({ schemaVersion: 2, origin: { name: owner.name, uid }, kind: "abandon", successors: [], incoming: [] }) },
      { action: "remove", reference, expected: version }] }));
    success(await h.a.store.push());
    await designate("push");
    const pulled = success(await h.b.store.pull());
    expect(pulled.pulls.flatMap(({ notices }) => notices)).toContainEqual(expect.objectContaining({ kind: "end-withdrawn" }));
    expect(await h.b.store.read({ reference })).toMatchObject({ status: "refused" });
    expect(await savedDirection(h.b.store)).toBe(HEAD + OTHER);
  }, TIMEOUT_MS);

  it("is an entry that a merge brings back flagged as all shipped, in an order that reads unconfirmed", async () => {
    const h = await clones(HEAD + ONE + OTHER);
    await saveDirection(h.a.store, content => content.replace("- _Work:_ `one`", "- _Work:_ `one`\n- _Why here:_ Said while it landed."));
    await quietly(h.b, "one");
    success(await h.a.store.pull());
    const view = success(await readLifecycleView(h.a.root, h.a.store));
    const shown = await readProjectDirection({ store: h.a.store, units: { standing: view.standing, facts: [] }, now: new Date("2026-10-14T12:00:00Z") });
    expect(await savedDirection(h.a.store)).toContain("Order confirmed:_ `unconfirmed`");
    if (shown.kind !== "readable") throw new Error(JSON.stringify(shown));
    expect(shown.groups.flatMap(({ entries }) => entries).find(({ id }) => id === "a0000001")).toMatchObject({ flags: [{ code: "all-shipped" }] });
    // the next landing takes it out by itself
    await quietly(h.a, "two");
    expect(await savedDirection(h.a.store)).not.toContain("a0000001");
  }, TIMEOUT_MS);
});
