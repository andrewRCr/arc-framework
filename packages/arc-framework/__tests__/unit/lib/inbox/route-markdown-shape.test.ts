/** lists that routing writes keep the blank lines Markdown lint requires around headings and lists */
import { describe, expect, it } from "vitest";
import { lint } from "markdownlint/promise";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { listInbox } from "../../../../src/lib/inbox/listing.js";
import { routeEntry } from "../../../../src/lib/inbox/route.js";
import { appendEntry, withoutEntry } from "../../../../src/lib/inbox/entry-text.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { writeEntryFields } from "../../../../src/lib/store/kinds/entry-fields.js";
import { success } from "../../../helpers/store/suite-tools.js";

// the rules that judge where blank lines fall; an entry's own prose is its author's to keep in shape
const BLANK_LINE_RULES = { default: false, MD012: true, MD022: true, MD031: true, MD032: true, MD047: true };

async function blankLineFindings(content: string): Promise<string[]> {
  const results = await lint({ strings: { list: content }, config: BLANK_LINE_RULES });
  return (results.list ?? []).map(finding => `${finding.lineNumber} ${finding.ruleNames.join("/")}`);
}

const capture = [
  "### `[ ]` **Inserted concern**",
  "",
  "- _Shapes:_ `the section it shapes`",
  "",
  "- _Observation:_ what surfaced.",
  "",
  "- _Captured during:_ the work in hand.",
].join("\n");

describe("route's Markdown shape", () => {
  it("inserts entries into an empty inbound list and after another entry, keeping every blank-line rule", async () => {
    const h = createInboxHarness();
    const target = await h.workUnit();
    const unit = target.reference.owner.name;
    for (const content of [capture, capture.replace("Inserted concern", "Second concern")]) {
      expect(await routeEntry({ to: unit, content }, h.context)).toMatchObject({ state: "routed" });
    }
    const saved = success(await h.context.store.read({ reference: recordReferences["work-item/inbound"](target.reference.owner) }));
    expect(saved.content).toMatch(/^### `\[ \]` \*\*Inserted concern\*\*\n\n- _Shapes:_/mu);
    expect(await blankLineFindings(saved.content)).toEqual([]);
  });

  it("moves a capture whose dropped target sat between prose bullets without leaving a doubled blank line", async () => {
    const h = createInboxHarness();
    const prose = "- _Observation:_ what surfaced.\n\n- _WU_Target:_ `target`\n\n- _Approach:_ the likely fix.";
    await h.inbox("personal", entry("12345678", "Concern", prose));
    const target = await h.workUnit();
    const listed = await listInbox({ list: "personal" }, h.context);
    if (listed.state !== "listed" || listed.entries[0] === undefined) throw new Error("Fixture needs one capture");
    expect(await routeEntry({ entryId: "12345678", from: "personal", expectedVersion: listed.entries[0].version, to: target.reference.owner.name }, h.context))
      .toMatchObject({ state: "routed" });
    const moved = await listInbox({ list: target.reference.owner.name }, h.context);
    expect(moved).toMatchObject({ entries: [{ id: "12345678", raw: expect.stringContaining("- _Observation:_ what surfaced.\n\n- _Approach:_ the likely fix.") }] });
    const saved = success(await h.context.store.read({ reference: recordReferences["work-item/inbound"](target.reference.owner) }));
    expect(await blankLineFindings(saved.content)).toEqual([]);
    const source = success(await h.context.store.read({ reference: h.fixture.reference("personal/inbox") }));
    expect(await blankLineFindings(source.content)).toEqual([]);
  });

  it("joins an appended entry to a list that already ends in blank lines with exactly one", async () => {
    expect(await blankLineFindings(appendEntry("## Inbound\n\n### **Held**\n\nProse\n\n\n", "Inbound", "### **Added**\n\nMore prose"))).toEqual([]);
    expect(appendEntry("## Inbound\n\n### **Held**\n\nProse\n\n\n", "Inbound", "### **Added**\n\nMore prose"))
      .toBe("## Inbound\n\n### **Held**\n\nProse\n\n### **Added**\n\nMore prose\n");
  });

  it("leaves one closing newline when the last entry is removed", async () => {
    const list = "## Inbound\n\n### **First**\n\n- _Id:_ `11111111`\n\nProse\n\n### **Last**\n\n- _Id:_ `22222222`\n\nProse\n";
    expect(withoutEntry(list, "work-item/inbound", "22222222")).toBe("## Inbound\n\n### **First**\n\n- _Id:_ `11111111`\n\nProse\n");
    expect(withoutEntry(list, "work-item/inbound", "11111111")).toBe("## Inbound\n\n### **Last**\n\n- _Id:_ `22222222`\n\nProse\n");
    expect(await blankLineFindings(withoutEntry(withoutEntry(list, "work-item/inbound", "22222222"), "work-item/inbound", "11111111"))).toEqual([]);
    expect(withoutEntry(list.replaceAll("\n", "\r\n"), "work-item/inbound", "22222222"))
      .toBe("## Inbound\r\n\r\n### **First**\r\n\r\n- _Id:_ `11111111`\r\n\r\nProse\r\n");
  });

  it("separates a disposition written alone from the heading and the prose by one blank line each", async () => {
    const written = writeEntryFields("### **Concern**\n\nProse", { Disposition: "execute-bound" });
    expect(written).toBe("### **Concern**\n\n- _Disposition:_ `execute-bound`\n\nProse");
    expect(await blankLineFindings(`## Errand\n\n${written}\n`)).toEqual([]);
  });
});
