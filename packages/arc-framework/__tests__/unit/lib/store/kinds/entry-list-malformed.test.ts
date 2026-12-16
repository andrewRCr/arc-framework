/** A refused entry is named and set aside: the rest of its list stays readable, while whole-list defects still refuse. */
import { describe, expect, it } from "vitest";
import { parseEntryList, readEntryList, writeEntryList } from "../../../../../src/lib/store/kinds/entry-list.js";

const good = (id: string, title: string): string => `### \`[ ]\` **${title}**\n- _Created:_ \`2026-01-01\`\n- _Id:_ \`${id}\`\n\nProse.`;
const broken = (id: string): string => `### \`[ ]\` **Broken**\n- _Created:_ \`2026-01-01\`\n- _Id:_ \`${id}\`\n- _Hold:_ \`maybe\`\n\nProse.`;
const inbox = `## Errand\n\n${good("11111111", "First")}\n\n${broken("22222222")}\n\n## Work Unit\n\n${good("33333333", "Third")}\n`;
const badHeader = "## Memories\n\n**A title that never closes**\n_Remove when: done._\n_Id:_ `12345678`\n\nBody.\n";

describe("an entry list with one malformed entry", () => {
  it("names the refused entry and carries every other entry beside the refusal, with the document intact", () => {
    const parsed = parseEntryList(inbox, "personal/inbox");
    if (parsed.success || parsed.readable === undefined) throw new Error("expected a refusal that keeps the rest readable");
    expect(parsed.error).toMatch(/^Entry 22222222 \(Errand\): Invalid Hold entry value: maybe/u);
    expect(parsed.readable.entries.map((entry) => entry.id)).toEqual(["11111111", "33333333"]);
    expect(parsed.readable.malformed).toEqual([{ section: "Errand", id: "22222222", title: "Broken",
      reason: expect.stringMatching(/^Invalid Hold entry value: maybe/u), bytes: expect.stringContaining("_Hold:_ `maybe`") }]);
    expect(writeEntryList(parsed.readable)).toBe(inbox);
    expect(readEntryList(inbox, "personal/inbox")).toEqual({ success: true, data: parsed.readable });
  });

  it("names an entry by its title when its identity is the unreadable field", () => {
    const content = `## Errand\n\n${good("11111111", "First")}\n\n### \`[ ]\` **No identity**\n- _Id:_ \`not-hex\`\n\nProse.\n`;
    const parsed = parseEntryList(content, "personal/inbox");
    expect(parsed).toMatchObject({ success: false, error: expect.stringMatching(/^Entry "No identity" \(Errand\): Invalid Id entry value: not-hex/u) });
  });

  it.each([
    { name: "a readable entry", content: `## Errand\n\n${good("11111111", "First")}\n\n${broken("11111111")}\n` },
    { name: "another set-aside entry", content: `## Errand\n\n${broken("11111111")}\n\n${broken("11111111")}\n` },
  ])("refuses the whole list when a set-aside entry repeats the identity of $name", ({ content }) => {
    const parsed = parseEntryList(content, "personal/inbox");
    expect(parsed).toMatchObject({ success: false, error: expect.stringContaining("Duplicate entry identity 11111111.") });
    expect(parsed.success ? undefined : parsed.readable).toBeUndefined();
  });

  it("still refuses a defect of the whole document, with nothing readable beside it", () => {
    const parsed = parseEntryList(badHeader, "personal/working-memory");
    expect(parsed).toMatchObject({ success: false });
    expect(parsed.success ? undefined : parsed.readable).toBeUndefined();
    expect(readEntryList(badHeader, "personal/working-memory")).toMatchObject({ success: false });
  });

  it("reads a list with no malformed entry as before, with nothing set aside", () => {
    const clean = `## Errand\n\n${good("11111111", "First")}\n`;
    expect(parseEntryList(clean, "personal/inbox")).toMatchObject({ success: true });
    expect(readEntryList(clean, "personal/inbox")).toMatchObject({ success: true, data: { malformed: [] } });
  });
});
