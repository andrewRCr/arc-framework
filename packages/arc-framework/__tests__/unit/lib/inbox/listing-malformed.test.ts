/** Listing keeps a list's readable entries and names a malformed one; a gate and a write refuse only where it matters. */
import { describe, expect, it } from "vitest";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { listInbox } from "../../../../src/lib/inbox/listing.js";
import { routeEntry } from "../../../../src/lib/inbox/route.js";
import { handleInbox } from "../../../../src/handlers/inbox.js";
import { MALFORMED_ENTRY_REMEDY } from "../../../../src/lib/store/kinds/entry-list.js";

const broken = (id: string, extra = ""): string => `### **Broken**\n- _Created:_ \`2026-01-01\`\n- _Id:_ \`${id}\`\n- _Hold:_ \`maybe\`${extra}\n\nProse`;
const target = (slug: string): string => `\n- _WU_Target:_ \`${slug}\``;
const unbulleted = (slug: string): string => `\n_WU_Target:_ \`${slug}\``;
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
    { name: "names the gate's unit", malformed: broken("22222222", target("alpha")), gate: "alpha", refused: true },
    { name: "names another unit", malformed: broken("22222222", target("beta")), gate: "alpha", refused: false },
    { name: "is a capture whose target is unreadable", malformed: broken("22222222"), gate: "alpha", refused: true },
    { name: "sits outside the capture section", malformed: `## Errand\n\n${broken("22222222")}`, gate: "alpha", refused: false },
    { name: "has a target still to be decided", malformed: broken("22222222", "\n- _WU_Target:_ `TBD`"), gate: "alpha", refused: false },
    { name: "lacks a bold title and names another unit", malformed: `### Plain title\n- _Created:_ \`2026-01-01\`\n- _Id:_ \`22222222\`${target("beta")}\n\nProse`, gate: "alpha", refused: false },
    { name: "lacks a bold title outside the capture section", malformed: "## Errand\n\n### Plain title\n- _Created:_ `2026-01-01`\n- _Id:_ `22222222`\n\nProse", gate: "alpha", refused: false },
    { name: "lacks a bold title, after a copy of itself in a comment", malformed: `<!-- ${plain} -->\n\n${plain}`, gate: "alpha", refused: false },
    { name: "names the gate's unit on an unbulleted line", malformed: broken("22222222", unbulleted("alpha")), gate: "alpha", refused: true },
    { name: "names the gate's unit on an unbulleted line beside another target", malformed: broken("22222222", `${target("beta")}${unbulleted("alpha")}`), gate: "alpha", refused: true },
    { name: "names the gate's unit outside the capture section", malformed: `## Errand\n\n${broken("22222222", unbulleted("alpha"))}`, gate: "alpha", refused: true },
  ])("decides a unit's capture gate only when it $name", async ({ malformed, gate, refused }) => {
    const h = createInboxHarness();
    await h.inbox("personal", `${entry("11111111", "First")}${target("gamma")}\n\n${malformed}`);
    const listed = await listInbox({ list: "personal", target: gate }, h.context);
    if (refused) expect(listed).toMatchObject({ state: "refused", code: "record-malformed", reason: expect.stringContaining("Entry 22222222"),
      remedy: { text: MALFORMED_ENTRY_REMEDY } });
    else expect(listed).toMatchObject({ state: "clear", malformed: [{ id: "22222222" }] });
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
