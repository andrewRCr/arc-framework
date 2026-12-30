/** Survivor carries preserve other writers, use citing entries where replacement is forbidden, and stay atomic. */
import { describe, expect, it } from "vitest";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { carryRequest, listed, moveRequest, saveLateEdit, saveList } from "../../../helpers/inbox-route.js";
import { inPrimaryCheckout } from "../../../helpers/inbox-triage.js";
import { partialErrandMarker } from "../../../helpers/primary-checkout-markers.js";
import { success } from "../../../helpers/store/suite-tools.js";
import { listInbox } from "../../../../src/lib/inbox/listing.js";
import { routeEntry } from "../../../../src/lib/inbox/route.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import { maskComments } from "../../../../src/lib/store/concurrency/entries.js";

async function racedSurvivor(owner = "test-user") {
  const h = createInboxHarness(), saved = await h.inbox("personal"), target = await h.workUnit("target", owner);
  const original = await listInbox({ list: "personal" }, h.context);
  if (original.state === "refused" || original.entries[0] === undefined) throw new Error("Source required");
  const row = original.entries[0];
  expect((await routeEntry({ entryId: row.id, from: "personal", expectedVersion: row.version, to: target.reference.owner.name }, h.context)).state).toBe("routed");
  success(await h.context.store.write({ action: "put", reference: saved.reference, expected: saved.version, content: saved.content.replace("Prose", "New survivor prose"), provenance: { verb: "edit", lifecycleAction: "edit" } }));
  const survivor = await listInbox({ list: "personal" }, h.context);
  if (survivor.state === "refused" || survivor.entries[0] === undefined) throw new Error("Survivor required");
  return { h, target, row: survivor.entries[0], input: await carryRequest(h.context, { entryId: row.id, from: "personal", expectedVersion: survivor.entries[0].version, to: target.reference.owner.name }) };
}
describe("survivor carry boundaries", () => {
  it.each(["\n", "\r\n"].flatMap(newline => ["held-example", "held-wrapped-origin", "source-heading"].map(mode => ({ newline, mode }))))(
    "keeps genuine visible provenance across a $mode with $newline endings", async ({ newline, mode }) => {
      const { h, target, input } = await racedSurvivor();
      const stamped = "personal (test-user) \u00a7 Work Unit";
      const origin = mode === "held-wrapped-origin" ? `${stamped}, housekeep drain` : stamped;
      const ref = recordReferences["work-item/inbound"](target.reference.owner);
      const held = success(await h.context.store.read({ reference: ref }));
      const example = "<!--\n- _Routed from:_ imaginary origin\n-->";
      success(await h.context.store.write({ action: "put", reference: ref, expected: held.version,
        content: held.content.replace("### **Concern**", mode === "held-example" ? `### **Concern** ${example}` : "### **Concern**")
          .replace(stamped, mode === "held-wrapped-origin" ? `${stamped},\n  housekeep drain` : stamped).replaceAll("\n", newline),
        provenance: { verb: "edit", lifecycleAction: "edit" } }));
      const sourceRef = h.fixture.reference("personal/inbox"), saved = success(await h.context.store.read({ reference: sourceRef }));
      const headingComment = "<!--\n- _Id:_ `deadbeef`\n-->";
      success(await h.context.store.write({ action: "put", reference: sourceRef, expected: saved.version,
        content: saved.content.replace("### **Concern**", mode === "source-heading" ? `### **Concern** ${headingComment}` : "### **Concern**").replaceAll("\n", newline),
        provenance: { verb: "edit", lifecycleAction: "edit" } }));
      const current = await listInbox({ list: "personal" }, h.context);
      if (current.state === "refused" || current.entries[0] === undefined) throw new Error("Expected survivor");
      expect(await routeEntry(await carryRequest(h.context, { ...input, entryId: "12345678", expectedVersion: current.entries[0].version }), h.context)).toMatchObject({ state: "routed", carried: "replaced" });
      const home = await listInbox({ list: target.reference.owner.name }, h.context);
      if (home.state === "refused" || home.entries[0] === undefined) throw new Error("Expected survivor home");
      const visible = maskComments(home.entries[0].raw);
      expect(visible).toContain(`- _Routed from:_ ${origin}`);
      expect(visible).not.toContain("imaginary origin");
      expect(home.entries[0].raw).toContain("New survivor prose");
      if (mode === "source-heading") expect(home.entries[0].raw).toContain(headingComment.replaceAll("\n", newline));
    });
  it("refuses a survivor carry into a different section and continues in its held section", async () => {
    const h = createInboxHarness(), saved = await h.inbox("project"); await h.inbox("personal", "");
    const initial = await listInbox({ list: "project" }, h.context);
    if (initial.state === "refused" || initial.entries[0] === undefined) throw new Error("Expected source");
    expect(await routeEntry({ entryId: "12345678", from: "project", expectedVersion: initial.entries[0].version,
      to: "personal", section: "Errand" }, h.context)).toMatchObject({ state: "routed" });
    success(await h.context.store.write({ action: "put", reference: saved.reference, expected: saved.version,
      content: saved.content.replace("Prose", "Survivor prose"), provenance: { verb: "edit", lifecycleAction: "edit" } }));
    const survivor = await listInbox({ list: "project" }, h.context);
    if (survivor.state === "refused" || survivor.entries[0] === undefined) throw new Error("Expected survivor");
    const input = await carryRequest(h.context, { entryId: "12345678", from: "project", expectedVersion: survivor.entries[0].version, to: "personal" });
    const before = success(await h.context.store.version());
    expect(await routeEntry({ ...input, section: "Work Unit" }, h.context)).toMatchObject({ state: "refused",
      reason: expect.stringContaining("Errand"), remedy: { text: expect.stringContaining("Errand") } });
    expect(success(await h.context.store.version())).toBe(before);
    expect(await routeEntry({ ...input, section: "Errand" }, h.context)).toMatchObject({ state: "routed", carried: "replaced", destination: { section: "Errand" } });
    expect(await listInbox({ list: "personal" }, h.context)).toMatchObject({ entries: [{ id: "12345678", section: "Errand", raw: expect.stringContaining("Survivor prose") }] });
    expect(await listInbox({ list: "project" }, h.context)).toMatchObject({ entries: [] });
  });
  it.each([
    { heading: "Updated concern", title: "Updated concern" },
    { heading: "Updated **bold** concern", title: "Updated **bold** concern" },
    { heading: "Updated concern <!--\nHeading note.\n-->", title: "Updated concern" },
  ])("normalizes a survivor's edited $heading when replacing its held personal capture", async ({ heading, title }) => {
    const h = createInboxHarness();
    const saved = await h.inbox("project", entry() + "\n- _Hold:_ `true`\n<!-- Keep this comment. -->\nActual prose");
    await h.inbox("personal", "");
    const listed = await listInbox({ list: "project" }, h.context);
    if (listed.state === "refused" || !listed.entries[0]) throw new Error("No capture");
    const route = { entryId: "12345678", from: "project", expectedVersion: listed.entries[0].version, to: "personal", section: "Errand" };
    expect(await routeEntry(route, h.context)).toMatchObject({ state: "routed" });
    success(await h.context.store.write({ action: "put", reference: saved.reference, expected: saved.version,
      content: saved.content.replace("### **Concern**", `### [x] ${heading}`).replace("Actual prose", "Surviving prose"), provenance: { verb: "edit", lifecycleAction: "edit" } }));
    const survivor = await listInbox({ list: "project" }, h.context);
    if (survivor.state === "refused" || !survivor.entries[0]) throw new Error("No survivor");
    h.context.now = () => new Date("2026-02-02T12:00:00Z");
    expect(await routeEntry(await carryRequest(h.context, { ...route, expectedVersion: survivor.entries[0].version }), h.context)).toMatchObject({ state: "routed", carried: "replaced" });
    expect(await listInbox({ list: "project" }, h.context)).toMatchObject({ entries: [] });
    const home = await listInbox({ list: "personal" }, h.context);
    expect(home).toMatchObject({ entries: [{ id: "12345678", title, held: true, fields: { Created: "2026-01-01" }, raw: expect.stringContaining(`### [x] **${title}**`) }] });
    if (home.state !== "refused") { expect(home.entries[0]?.raw).toContain("<!-- Keep this comment. -->"); expect(home.entries[0]?.raw).toContain("Surviving prose"); }
  });
  it("leaves a copy whose open comment hides other entries, and replaces it once that comment is closed", async () => {
    const { h, target, input } = await racedSurvivor(), reference = recordReferences["work-item/inbound"](target.reference.owner), hidden = entry("87654321", "Hidden");
    const before = await saveList(h.context.store, reference, content => `${content.trimEnd()} <!-- never closed\n\n${hidden}\n`);
    expect(await routeEntry(await carryRequest(h.context, { ...input, entryId: "12345678" }), h.context)).toMatchObject({ state: "refused", code: "invalid-text",
      reason: expect.stringContaining(`${input.to}:12345678 opens a comment and never closes it`) });
    expect(success(await h.context.store.read({ reference })).content).toBe(before.content);
    expect(await listed(h.context, "personal")).toMatchObject([{ raw: expect.stringContaining("New survivor prose") }]);
    await saveList(h.context.store, reference, content => content.replace("never closed", "now closed -->"));
    expect(await routeEntry(await carryRequest(h.context, { ...input, entryId: "12345678" }), h.context)).toMatchObject({ state: "routed", carried: "replaced" });
    expect(await listed(h.context, input.to)).toMatchObject([{ id: "12345678", raw: expect.stringContaining("New survivor prose") }, { id: "87654321", raw: hidden }]);
  });
  it("leaves a copy that a partial Errand works on, with that Errand's name, until the Errand is gone", async () => {
    const h = createInboxHarness(), saved = await h.inbox("personal"); await h.inbox("project", "");
    expect(await routeEntry(await moveRequest(h.context, "personal", "12345678", "project"), h.context)).toMatchObject({ state: "routed" });
    await saveLateEdit(h.context.store, saved, content => content.replace("Prose", "Late edit"));
    const [copy] = await listed(h.context, "project"), carry = await carryRequest(h.context, { ...await moveRequest(h.context, "personal", "12345678", "project"), entryId: "12345678" });
    const before = [await listed(h.context, "personal"), await listed(h.context, "project")];
    const working = await inPrimaryCheckout(h.context, partialErrandMarker("small-fix", { originEntry: "project:12345678", originEntryVersion: copy?.version ?? "" }));
    expect(await routeEntry(carry, working)).toMatchObject({ state: "refused", code: "entry-in-flight", errand: "small-fix", reason: expect.stringContaining("project:12345678") });
    expect([await listed(h.context, "personal"), await listed(h.context, "project")]).toEqual(before);
    expect(await routeEntry(carry, await inPrimaryCheckout(h.context))).toMatchObject({ state: "routed", carried: "replaced" });
  });
  it("inserts a citing entry into another person's started work unit", async () => {
    const { h, target, input, row } = await racedSurvivor("someone-else");
    expect(await routeEntry(input, h.context)).toMatchObject({ state: "routed", carried: "cited" });
    const home = await listInbox({ list: target.reference.owner.name }, h.context);
    expect(home).toMatchObject({ entries: [expect.objectContaining({ id: row.id }), expect.objectContaining({ fields: expect.objectContaining({ Cites: row.id }), raw: expect.stringContaining("New survivor prose") })] });
    expect(await listInbox({ list: "personal" }, h.context)).toMatchObject({ entries: [] });
  });
  it("refuses to replace a copy that its owner edits after the check, with the version found", async () => {
    const { h, target, input } = await racedSurvivor();
    const ref = recordReferences["work-item/inbound"](target.reference.owner);
    const saved = success(await h.context.store.read({ reference: ref }));
    const racingStore = Object.create(h.context.store) as typeof h.context.store;
    racingStore.batch = async (batch) => {
      success(await h.context.store.write({ action: "put", reference: ref, expected: saved.version, content: saved.content.replace("Prose", "Owner edit"), provenance: { verb: "edit", lifecycleAction: "edit" } }));
      return h.context.store.batch(batch);
    };
    const refused = await routeEntry(input, { ...h.context, store: racingStore });
    const copy = await listInbox({ list: target.reference.owner.name }, h.context);
    expect(copy).toMatchObject({ entries: [{ raw: expect.stringContaining("Owner edit") }] });
    expect(refused).toMatchObject({ state: "refused", code: "changed-entry", foundVersion: copy.state === "refused" ? "" : copy.entries[0]?.version });
    expect(await listInbox({ list: "personal" }, h.context)).toMatchObject({ entries: [{ raw: expect.stringContaining("New survivor prose") }] });
    expect(success(await h.context.store.read({ reference: ref })).conflicts).toEqual([]);
  });
  it("a failed atomic batch leaves the survivor, and a successful retry leaves only its carry", async () => {
    const { h, input } = await racedSurvivor();
    const failingStore = Object.create(h.context.store) as typeof h.context.store;
    failingStore.batch = async () => { throw new Error("Simulated crash before commit"); };
    await expect(routeEntry(input, { ...h.context, store: failingStore })).rejects.toThrow("Simulated crash");
    expect(await listInbox({ list: "personal" }, h.context)).toMatchObject({ entries: [expect.anything()] });
    expect((await routeEntry(input, h.context)).state).toBe("routed");
    expect(await listInbox({ list: "personal" }, h.context)).toMatchObject({ entries: [] });
  });
  it("lists a survivor as ordinary work once its home completes", async () => {
    const { h, target } = await racedSurvivor();
    success(await h.context.store.write({ action: "put", reference: target.reference, content: target.content.replace("`Active`", "`Shipped`"), expected: success(await h.context.store.read({ reference: target.reference })).version, placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") }, provenance: { verb: "archive", lifecycleAction: "archive" } }));
    const listing = await listInbox({ list: "personal" }, h.context);
    if (listing.state === "refused") throw new Error(listing.reason);
    expect(listing.entries[0]?.survivor).toBeUndefined();
  });
});
