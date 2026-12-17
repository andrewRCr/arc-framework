/** listing keeps a list's readable entries and names a malformed one, while every capture gate and every write refuses until it is corrected */
import { describe, expect, it, vi } from "vitest";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { listInbox } from "../../../../src/lib/inbox/listing.js";
import { routeEntry } from "../../../../src/lib/inbox/route.js";
import { handleInbox } from "../../../../src/handlers/inbox.js";
import { MALFORMED_ENTRY_REMEDY } from "../../../../src/lib/store/kinds/entry-list.js";

const broken = (id: string, extra = ""): string => `### **Broken**\n- _Created:_ \`2026-01-01\`\n- _Id:_ \`${id}\`\n- _Hold:_ \`maybe\`${extra}\n\nProse`;
const target = (slug: string): string => `\n- _WU_Target:_ \`${slug}\``;
const unbulleted = (slug: string): string => `\n\n_WU_Target:_ \`${slug}\``;
// a capture's target sits in its descriptor list, above the prose
const targeted = (text: string, slug: string): string => text.replace("\n\nProse", `${target(slug)}\n\nProse`);
const plain = `### Plain title\n- _Created:_ \`2026-01-01\`\n- _Id:_ \`22222222\`${target("beta")}\n\nProse`;

describe("a personal inbox holding one malformed entry", () => {
  it("lists every other entry and names the malformed one", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", `${entry("11111111", "First")}\n\n${broken("22222222")}`);
    expect(await listInbox({ list: "personal" }, h.context)).toMatchObject({ state: "listed", entries: [{ id: "11111111" }],
      malformed: [{ id: "22222222", section: "Work Unit", title: "Broken", reason: expect.stringMatching(/^Invalid Hold entry value: maybe/u) }] });
  });

  it("prints the readable entries and warns with the named entry and its repair", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", `${entry("11111111", "First")}\n\n${broken("22222222")}`);
    let stdout = "", stderr = "", exit = -1;
    await handleInbox("personal", {}, undefined, { store: h.context.store, identity: "test-user", cwd: "/repo", now: h.context.now,
      output: { stdout: (text) => { stdout += text; }, stderr: (text) => { stderr += text; }, exit: (code) => { exit = code; } } });
    expect(stdout).toContain("11111111");
    expect(stderr).toContain("Warning [record-malformed]: Entry 22222222 (Work Unit): Invalid Hold entry value: maybe");
    expect(stderr).toContain(MALFORMED_ENTRY_REMEDY);
    expect(exit).toBe(0);
  });

  it.each([
    { name: "names the gate's unit", malformed: broken("22222222", target("alpha")) },
    { name: "names another unit", malformed: broken("22222222", target("beta")) },
    { name: "is a capture whose target is unreadable", malformed: broken("22222222") },
    { name: "sits outside the capture section", malformed: `## Errand\n\n${broken("22222222")}` },
    { name: "has a target still to be decided", malformed: broken("22222222", "\n- _WU_Target:_ `TBD`") },
    { name: "lacks a bold title and names another unit", malformed: plain },
    { name: "names another unit only on an unbulleted line", malformed: broken("22222222", unbulleted("beta")) },
    { name: "mentions the gate's unit in underscore emphasis", malformed: broken("22222222", `${target("beta")}\n\nAfter _alpha_ lands.`) },
  ])("refuses every unit's capture gate while an entry is set aside, when it $name", async ({ malformed }) => {
    const h = createInboxHarness();
    await h.inbox("personal", `${targeted(entry("11111111", "First"), "gamma")}\n\n${malformed}`);
    expect(await listInbox({ list: "personal", target: "alpha" }, h.context)).toMatchObject({ state: "refused", code: "record-malformed",
      reason: expect.stringContaining("Entry 22222222"), remedy: { text: MALFORMED_ENTRY_REMEDY } });
  });

  it("names each set-aside entry in a refused capture gate", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", `${targeted(entry("11111111", "First"), "gamma")}\n\n${broken("22222222", target("beta"))}\n\n${broken("33333333", target("beta"))}`);
    const listed = await listInbox({ list: "personal", target: "alpha" }, h.context);
    expect(listed).toMatchObject({ state: "refused", reason: expect.stringContaining("Entry 22222222 (Work Unit): Invalid Hold entry value: maybe") });
    expect(listed).toMatchObject({ reason: expect.stringContaining("Entry 33333333 (Work Unit): Invalid Hold entry value: maybe") });
  });

  it("names the set-aside entries in a refused capture gate before reading routing receipts", async () => {
    const unreadableReceipts = (h: ReturnType<typeof createInboxHarness>) => {
      const list = h.context.store.list.bind(h.context.store);
      vi.spyOn(h.context.store, "list").mockImplementation(async (query) => query.kind === "personal/routing-receipt"
        ? { status: "ok", result: { status: "unreadable", condition: "Routing receipts could not be read.", remedy: { text: "Repair the receipts." } } } as never
        : list(query));
    };
    const withSetAside = createInboxHarness();
    await withSetAside.inbox("personal", `${targeted(entry("11111111", "First"), "alpha")}\n\n${broken("22222222", target("beta"))}`);
    unreadableReceipts(withSetAside);
    expect(await listInbox({ list: "personal", target: "alpha" }, withSetAside.context)).toMatchObject({ state: "refused", code: "record-malformed",
      reason: expect.stringContaining("Entry 22222222"), remedy: { text: MALFORMED_ENTRY_REMEDY } });
    const repaired = createInboxHarness();
    await repaired.inbox("personal", `${targeted(entry("11111111", "First"), "alpha")}`);
    unreadableReceipts(repaired);
    expect(await listInbox({ list: "personal", target: "alpha" }, repaired.context)).toMatchObject({ state: "refused", code: "observation-incomplete" });
  });

  it("counts a set-aside inbound entry as pending, so the list never reads as empty", async () => {
    const h = createInboxHarness();
    const unit = await h.workUnit("target", "test-user", "active", "### **Broken**\n- _Created:_ `2026-12-8`\n- _Id:_ `22222222`\n\nProse");
    expect(await listInbox({ list: unit.reference.owner.name }, h.context)).toMatchObject({ state: "listed", entries: [],
      pending: { count: 1 }, malformed: [{ id: "22222222", reason: expect.stringMatching(/^Invalid Created entry value/u) }] });
  });

  it("ages a set-aside inbound entry by its creation date when that still reads", async () => {
    const h = createInboxHarness();
    const unit = await h.workUnit("target", "test-user", "active", "### **Readable**\n- _Created:_ `2026-12-08`\n- _Id:_ `11111111`\n\nProse\n\n"
      + "### **Broken**\n- _Created:_ `2026-09-01`\n- _Id:_ `22222222`\n- _Cites:_ `nothex`\n\nProse");
    expect(await listInbox({ list: unit.reference.owner.name }, h.context)).toMatchObject({ state: "listed", entries: [{ id: "11111111" }],
      pending: { count: 2, oldestDate: "2026-09-01" }, malformed: [{ id: "22222222" }] });
  });

  it("prints a backlog list holding only set-aside entries as pending, not as empty", async () => {
    const h = createInboxHarness();
    const unit = await h.workUnit("target", "test-user", "backlog", "### **Broken**\n- _Created:_ `2026-12-8`\n- _Id:_ `22222222`\n\nProse");
    let stdout = "", stderr = "";
    await handleInbox(unit.reference.owner.name, {}, undefined, { store: h.context.store, identity: "test-user", cwd: "/repo", now: h.context.now,
      output: { stdout: (text) => { stdout += text; }, stderr: (text) => { stderr += text; }, exit: () => undefined } });
    expect(stdout).not.toContain("No inbox entries.");
    expect(stdout).toContain("1 inbound entries");
    expect(stderr).toContain("Warning [record-malformed]: Entry 22222222 (Inbound): Invalid Created entry value");
  });

  it("moves an entry holding a fenced example after one whose fence is left open in the destination, and both read", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", entry("11111111", "First", "Example:\n\n~~~\nexample\n~~~"));
    const destination = await h.workUnit("target", "test-user", "active", `${entry("22222222", "Held")}\n\n~~~`);
    const listed = await listInbox({ list: "personal" }, h.context);
    if (listed.state === "refused" || listed.entries[0] === undefined) throw new Error("expected the readable entry");
    expect(await routeEntry({ entryId: "11111111", from: "personal", expectedVersion: listed.entries[0].version,
      to: destination.reference.owner.name }, h.context)).toMatchObject({ state: "routed" });
    const home = await listInbox({ list: destination.reference.owner.name }, h.context);
    if (home.state === "refused") throw new Error("expected the destination to list");
    expect(home.entries.map((row) => row.id)).toEqual(["22222222", "11111111"]);
  });

  it("refuses a move whose entry a comment left open in the destination would hide, and writes nothing", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", entry("11111111", "First"));
    const destination = await h.workUnit("target", "test-user", "active", `${entry("22222222", "Held")}\n\n<!-- unfinished`);
    const listed = await listInbox({ list: "personal" }, h.context);
    if (listed.state === "refused" || listed.entries[0] === undefined) throw new Error("expected the readable entry");
    const before = await h.context.store.version();
    expect(await routeEntry({ entryId: "11111111", from: "personal", expectedVersion: listed.entries[0].version,
      to: destination.reference.owner.name }, h.context)).toMatchObject({ state: "refused",
      reason: expect.stringContaining("Entry 11111111 would not read as written"), remedy: { text: expect.stringContaining("Close the comment left open") } });
    expect(await h.context.store.version()).toEqual(before);
  });

  it("refuses a write to the list, naming the malformed entry, and writes nothing", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", `${entry("11111111", "First")}\n\n${broken("22222222")}`);
    const destination = await h.workUnit();
    const listed = await listInbox({ list: "personal" }, h.context);
    if (listed.state === "refused" || listed.entries[0] === undefined) throw new Error("expected the readable entry");
    const before = await h.context.store.version();
    expect(await routeEntry({ entryId: "11111111", from: "personal", expectedVersion: listed.entries[0].version,
      to: destination.reference.owner.name }, h.context)).toMatchObject({ state: "refused",
      reason: expect.stringContaining("Entry 22222222 (Work Unit): Invalid Hold entry value: maybe"), remedy: { text: MALFORMED_ENTRY_REMEDY } });
    expect(await h.context.store.version()).toEqual(before);
  });
});
