/** where an entry's fields sit: the descriptor list directly under its heading, read the same way by every reader, the
 * writer and identity stamping, and nowhere else */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { stampEntryIds } from "../../../../../src/lib/store/concurrency/stamp.js";
import { ENTRY_CONFIGS } from "../../../../../src/lib/store/kinds/entry-configs.js";
import { readEntryField, targetsNamedByEntry, writeEntryFields, writeRoutedFrom } from "../../../../../src/lib/store/kinds/entry-fields.js";
import { entryStructure, rejoinEntryList, splitEntryList } from "../../../../../src/lib/store/concurrency/entries.js";
import { mergeEntryText } from "../../../../../src/lib/store/concurrency/entry-merge.js";
import { mergeCrossWuFile } from "../../../../../src/lib/user-sync/merge.js";
import { keyedReference, OwnerIdentitySchema } from "../../../../../src/lib/store/identity.js";
import { parseEntryList } from "../../../../../src/lib/store/kinds/entry-list.js";
import { parsePersonalInboxEntries } from "../../../../../src/lib/store/kinds/personal-inbox.js";
import { managedFlagIsTrue } from "../../../../../src/lib/session-init/managed-field.js";
import { appendEntry, entryForDestination, hiddenAppend, withoutEntry } from "../../../../../src/lib/inbox/entry-text.js";
import { legacyInboxEntryDigest } from "../../../../../src/lib/store/legacy-inbox-origin.js";
import { hasExecuteBoundDisposition, inboxEntrySourceDigest } from "../../../../../src/lib/user-sync/inbox-writer.js";
import { resolveExecutionStartupOffer } from "../../../../../src/lib/user-sync/execution-offer.js";
import { listInboxEntriesNamingTarget } from "../../../../../src/lib/user-sync/inbox-target.js";

const PERSONAL = ENTRY_CONFIGS["personal/inbox"];
const MEMORY = ENTRY_CONFIGS["personal/working-memory"];
const NEWLINES = ["\n", "\r\n"];

function parsed(content: string, kind: Parameters<typeof parseEntryList>[1] = "personal/inbox") {
  const result = parseEntryList(content, kind);
  if (!result.success) throw new Error(result.error);
  return result.data.entries;
}

const errand = (raw: string): string => `## Errand\n\n${raw}\n`;

describe("the descriptor list under the heading", () => {
  it("reads each field ARC writes from the list directly under the heading", () => {
    const raw = "### **A**\n- _Created:_ `2026-12-16`\n- _Remind:_ `true`\n- _Hold:_ `true`\n- _WU_Target:_ `unit (planned)`\n- _Shapes:_ the first part\n  and the rest\n- _Id:_ `12345678`\n\nBody.";
    expect(entryStructure(raw).problem).toBeUndefined();
    expect(["Created", "Remind", "Hold", "WU_Target", "Shapes", "Id"].map((field) => readEntryField(raw, field)))
      .toEqual(["2026-12-16", "true", "true", "unit (planned)", "the first part and the rest", "12345678"]);
    expect(parsed(errand(raw))).toMatchObject([{ id: "12345678", fields: { Created: "2026-12-16", Remind: "true", Hold: "true" } }]);
  });

  it.each(["- `WU_Target: unit`", "- `WU_Target: unit (planned)`", "- `WU_Target: unit` (provisional)"])("reads the older backticked target spelling %s", (line) => {
    const raw = `### **A**\n${line}\n- _Id:_ \`12345678\``;
    expect(entryStructure(raw).problem).toBeUndefined();
    expect(targetsNamedByEntry(raw)).toEqual(["unit"]);
  });

  it("reads a wrapped Shapes value whole and keeps its lines through a rewrite", () => {
    const raw = "### **A**\n- _Shapes:_ the first part\n  and the rest\n- _Id:_ `12345678`\n\nProse";
    expect(readEntryField(raw, "Shapes")).toBe("the first part and the rest");
    const rewritten = writeEntryFields(raw, { Created: "2026-12-16" });
    expect(rewritten).toBe("### **A**\n- _Shapes:_ the first part\n  and the rest\n- _Created:_ `2026-12-16`\n- _Id:_ `12345678`\n\nProse");
  });

  it("leaves a prose disposition as prose", () => {
    const raw = "### **A**\n- _Id:_ `12345678`\n\n- _Disposition:_ keep it in this unit. The reason\n  wraps here.";
    expect(readEntryField(raw, "Disposition")).toBeUndefined();
    expect(writeEntryFields(raw, { Created: "2026-12-16" })).toContain("- _Disposition:_ keep it in this unit. The reason\n  wraps here.");
  });

  it("reads no field from prose, a fence or a comment in the body, and finds the entry well formed", () => {
    const raw = ["### **A** <!-- _Hold:_ `true` -->", "- _Id:_ `12345678`", "", "Prose naming the `_Hold:_` field mid-sentence.", "",
      "```markdown", "- _Hold:_ `true`", "- _Id:_ `aaaaaaaa`", "```", "", "<!--", "- _Remind:_ `true`", "-->", "", "~~~", "_Id:_ `bbbbbbbb`", "~~~", "",
      "More prose."].join("\n");
    expect(entryStructure(raw).problem).toBeUndefined();
    expect(parsed(errand(raw))).toMatchObject([{ id: "12345678", fields: { Id: "12345678" } }]);
    expect(["Hold", "Remind"].map((field) => readEntryField(raw, field))).toEqual([undefined, undefined]);
    expect(writeEntryFields(raw, { Created: "2026-12-17" })).toBe(raw.replace("- _Id:_ `12345678`", "- _Created:_ `2026-12-17`\n- _Id:_ `12345678`"));
  });

  it("reads a memory's identity from the line after its removal trigger, and none from its title or a comment in its body", () => {
    const memory = "## Memories\n\n**A memory whose title cites\n_Id:_ `aaaaaaaa`\nin its title:**\n_Remove when: done._\n_Id:_ `12345678`\n\nBody.\n\n<!--\n_Id:_ `cccccccc`\n-->\n\nMore.\n";
    expect(parsed(memory, "personal/working-memory").map((entry) => entry.id)).toEqual(["12345678"]);
  });
});

describe("an entry holding a field line ARC does not write is malformed and takes no write", () => {
  const shapes: readonly (readonly [string, string, RegExp])[] = [
    ["a target in the bare spelling", "- WU_Target: unit", /'- WU_Target: unit' is not a WU_Target field ARC writes/u],
    ["a target with a bare value", "- _WU_Target:_ unit", /is not a WU_Target field ARC writes/u],
    ["a commitment hint after the backticks", "- _WU_Target:_ `unit` (planned)", /is not a WU_Target field ARC writes/u],
    ["a commitment hint on its own line", "- _WU_Target:_ `unit`\n  (planned)", /is not a WU_Target field ARC writes/u],
    ["prose after a value", "- _WU_Target:_ `unit` is an example.", /is not a WU_Target field ARC writes/u],
    ["a comment after a value", "- _Id:_ `11111111`\n- _Hold:_ `true` <!-- Keep with entry -->\n- _Remind:_ `true`", /is not a Hold field ARC writes/u],
    ["a comment left open after a value", "- _Hold:_ `true` <!-- unfinished", /is not a Hold field ARC writes/u],
    ["a value on the next line", "- _Id:_\n  `12345678`", /is not a Id field ARC writes/u],
    ["a value flush left under an empty label", "- _Id:_\n- _Hold:_ `true`\n`22222222`\n- _Id:_ `11111111`", /is not a Id field ARC writes/u],
    ["a sentence running on from the identity", "- _Id:_ `12345678`\nis a cited example.", /is not a Id field ARC writes/u],
    ["text indented under the identity", "- _Id:_ `c2ed5f9f`\n\n  the rest of a cut value`\n\n- _Decision:_ prose", /is not a Id field ARC writes/u],
    ["a repeated field", "- _WU_Target:_ `one`\n- _WU_Target:_ `two`", /the managed field WU_Target appears more than once/u],
    ["a field line in a paragraph", "See the entry\n_Id:_ `aaaaaaaa`\nfor the example.\n\n- _Id:_ `12345678`", /'_Id:_ `aaaaaaaa`' names the managed field Id outside the descriptor list/u],
    ["an unbulleted field", "_Shapes:_ the fanned pull\n\n- _Id:_ `12345678`", /'_Shapes:_ the fanned pull' names the managed field Shapes outside the descriptor list/u],
    ["a field after the body", "- _Id:_ `12345678`\n\nBody\n\n- _Hold:_ `true`", /'- _Hold:_ `true`' names the managed field Hold outside the descriptor list/u],
    ["a field nested under an item", "- _Shapes:_ Section 2\n  - _Hold:_ `true`", /names the managed field Hold outside the descriptor list/u],
    ["an item indented from column 0", " - _Hold:_ `true`", /is not a Hold field ARC writes/u],
    ["a field under a heading inside an item", "- Example\n  #### Subheading\n  - _Id:_ `aaaaaaaa`\n- _Id:_ `12345678`", /names the managed field Id outside the descriptor list/u],
    ["comments above the list", "<!-- note --> <!-- example\n- _Id:_ `aaaaaaaa`\n- _Hold:_ `true`\n-->\n- _Id:_ `11111111`", /outside the descriptor list/u],
    ["a list after a fence", "```\n<!-- not a comment\n```\n\n- _Hold:_ `true`", /names the managed field Hold outside the descriptor list/u],
    ["text indented below the heading with no list above it", "\tvalue <!-- note\n-->\n\nBody.", /starts the entry's text indented/u],
  ];

  it.each(NEWLINES.flatMap((newline) => shapes.map(([name, lines, problem]) => ({ name, lines, problem, newline }))))(
    "names $name with $newline endings, refuses every write, and stamps nothing", ({ lines, problem, newline }) => {
      const raw = `### **A**\n${lines}`.replaceAll("\n", newline);
      const content = `## Errand${newline}${newline}${raw}${newline}`;
      expect(entryStructure(raw).problem).toMatch(problem);
      expect(parseEntryList(content, "personal/inbox").success).toBe(false);
      expect(() => writeEntryFields(raw, { Created: "2026-12-17" })).toThrow(/The entry is malformed, so no field is written/u);
      expect(() => writeRoutedFrom(raw, "project")).toThrow(/The entry is malformed, so no field is written/u);
      expect(stampEntryIds(content, PERSONAL, () => 0.5)).toBe(content);
    });

  it("reads a comment opened on the heading line as heading text, so a field it would hide is read and runs on", () => {
    const raw = "### **A** <!-- example\n- _Hold:_ `true`\n-->\n- _Id:_ `12345678`";
    expect(entryStructure(raw).problem).toMatch(/'- _Hold:_ `true`' is not a Hold field ARC writes/u);
    expect(() => writeEntryFields(raw, { Created: "2026-12-17" })).toThrow(/The entry is malformed/u);
  });

  const memories: readonly (readonly [string, string, RegExp])[] = [
    ["a comment line in the header", "_Remove when: done._\n<!-- note -->\n_Id:_ `11111111`\n\nNotes", /'<!-- note -->' is not a header line ARC writes/u],
    ["a comment opened on the trigger line", "_Remove when: done._ <!-- note\n-->\n_Id:_ `11111111`\n\nNotes", /'-->' is not a header line ARC writes/u],
    ["a bulleted identity", "_Remove when: done._\n- _Id:_ `11111111`\n\nNotes", /'- _Id:_ `11111111`' is not a header line ARC writes/u],
    ["another header line", "_Remove when: done._\n_Extra:_ prose\n\nNotes", /'_Extra:_ prose' is not a header line ARC writes/u],
    ["an identity line in the body", "_Remove when: done._\n_Id:_ `11111111`\n\nNotes\n_Id:_ `22222222`", /'_Id:_ `22222222`' is an identity line in the memory's body/u],
  ];

  it.each(NEWLINES.flatMap((newline) => memories.map(([name, lines, problem]) => ({ name, lines, problem, newline }))))(
    "names a memory holding $name with $newline endings, and stamps nothing", ({ lines, problem, newline }) => {
      const raw = `**Reminder:**\n${lines}`.replaceAll("\n", newline);
      const content = `## Memories${newline}${newline}${raw}${newline}`;
      expect(entryStructure(raw, "field-header").problem).toMatch(problem);
      expect(parseEntryList(content, "personal/working-memory").success).toBe(false);
      expect(stampEntryIds(content, MEMORY, () => 0.5)).toBe(content);
    });
});

describe("writing fields", () => {
  it("puts a new field after the last field ARC writes and before a kept identity, and a new identity last", () => {
    expect(writeEntryFields("### **A**\n- _Hold:_ `true`\n- _Id:_ `12345678`\n- _Why:_ prose\n\nBody", { Created: "2026-12-17" }))
      .toBe("### **A**\n- _Hold:_ `true`\n- _Created:_ `2026-12-17`\n- _Id:_ `12345678`\n- _Why:_ prose\n\nBody");
    expect(writeEntryFields("### **A**\n- _Hold:_ `true`\n- _Why:_ prose\n\nBody", { Id: "12345678", Created: "2026-12-17" }))
      .toBe("### **A**\n- _Hold:_ `true`\n- _Created:_ `2026-12-17`\n- _Id:_ `12345678`\n- _Why:_ prose\n\nBody");
  });

  it("puts a new field at the end of a list that holds no field ARC writes", () => {
    expect(writeEntryFields("### **A**\n- _Why:_ prose\n  continued\n\nBody", { Created: "2026-12-17" }))
      .toBe("### **A**\n- _Why:_ prose\n  continued\n- _Created:_ `2026-12-17`\n\nBody");
  });

  it("opens a list under the heading, apart from the text below it", () => {
    expect(writeEntryFields("### **A**\nBody starts here.", { Created: "2026-12-17" })).toBe("### **A**\n- _Created:_ `2026-12-17`\n\nBody starts here.");
    expect(writeEntryFields("### **A**\n\nBody", { Created: "2026-12-17" })).toBe("### **A**\n- _Created:_ `2026-12-17`\n\nBody");
  });

  it("removes a wrapped Shapes field whole when it is cleared", () => {
    expect(writeEntryFields("### **A**\n- _Shapes:_ the first part\n  and the rest\n- _Id:_ `12345678`\n\nProse", { Shapes: undefined }))
      .toBe("### **A**\n- _Id:_ `12345678`\n\nProse");
  });

  it("reads a sentence that runs on from a Shapes item as part of its value, so it leaves with the field", () => {
    const raw = "### **A**\n- _Id:_ `12345678`\n- _Shapes:_ Section 2\nKeep this sentence.";
    expect(readEntryField(raw, "Shapes")).toBe("Section 2 Keep this sentence.");
    expect(writeEntryFields(raw, { Shapes: undefined })).toBe("### **A**\n- _Id:_ `12345678`");
  });

  it("keeps each kept line's own line ending, and gives an inserted line the entry's", () => {
    expect(writeEntryFields("### **A**\r\n- _Hold:_ `true`\n- _Id:_ `12345678`\r\n\nBody\r\n", { Created: "2026-12-17" }))
      .toBe("### **A**\r\n- _Hold:_ `true`\n- _Created:_ `2026-12-17`\r\n- _Id:_ `12345678`\r\n\nBody\r\n");
  });

  it("removes a routing origin with its detail lines, so the identity above it stays readable", () => {
    const raw = "### **Cap**\n- _Id:_ `12345678`\n- _Routed from:_ personal\n  Details of routing.\n\nBody";
    const routed = writeRoutedFrom(raw, "project");
    expect(readEntryField(routed, "Id")).toBe("12345678");
    expect(routed).toBe("### **Cap**\n- _Id:_ `12345678`\n- _Routed from:_ project\n\nBody");
  });

  it("clears a field beside a fence holding a comment opener, which hides nothing", () => {
    const fence = "```\n<!-- not a comment\n```";
    const rewritten = writeEntryFields(`### **A**\n- _Id:_ \`12345678\`\n- _Hold:_ \`true\`\n\n${fence}\n\nProse`, { Hold: undefined });
    expect(rewritten).toBe(`### **A**\n- _Id:_ \`12345678\`\n\n${fence}\n\nProse`);
  });
});

describe("stamping", () => {
  it("stamps one identity after the last field ARC writes, and none into an entry that holds one", () => {
    const stamped = stampEntryIds(errand("### **A**\n- _Created:_ `2026-12-16`\n- _Hold:_ `true`\n- _Why:_ prose\n\nBody"), PERSONAL, () => 0.5);
    expect(stamped).toContain("- _Hold:_ `true`\n- _Id:_ `80000000`\n- _Why:_ prose");
    expect(stampEntryIds(stamped, PERSONAL, () => { throw new Error("must not draw"); })).toBe(stamped);
  });

  it("stamps a readable identity beside a fence holding a comment opener", () => {
    const fence = "```\n<!-- not a comment\n```";
    const stamped = stampEntryIds(errand(`### **A**\n- _Hold:_ \`true\`\n\n${fence}\n\nBody`), PERSONAL, () => 0.5);
    expect(parsed(stamped)).toMatchObject([{ id: "80000000", fields: { Hold: "true" } }]);
    expect(stamped).toContain(fence);
  });

  it.each(["Body starts here.", " Example indented by one space."])("stamps an identity in a new list above %j, read in the entry's fields", (body) => {
    const stamped = stampEntryIds(errand(`### **Cap**\n${body}`), PERSONAL, () => 0.5);
    expect(parsed(stamped)).toMatchObject([{ id: "80000000", fields: { Id: "80000000" } }]);
    expect(stamped).toContain(`- _Id:_ \`80000000\`\n\n${body}`);
  });

  it.each(NEWLINES.flatMap((newline) => [" Explanation <!-- note\n-->\n\nBody.", "Explanation.\n\nBody."].map((body) => ({ newline, body }))))(
    "keeps a legacy capture's digest through its first stamping: $body", ({ newline, body }) => {
      const plain = `## Work Unit\n\n### **Cap**\n${body}\n`.replaceAll("\n", newline);
      const original = inboxEntrySourceDigest(plain, "Cap");
      const stamped = stampEntryIds(plain, PERSONAL, () => 0.5);
      expect(stamped).not.toBe(plain);
      expect(legacyInboxEntryDigest(stamped, "Cap", original)).toBe(original);
    });

  it("stamps a memory's identity directly after its removal trigger", () => {
    expect(stampEntryIds("## Memories\n\n**A:**\n_Remove when: this wraps\nonto the next line._\n\nBody\n", MEMORY, () => 0.5))
      .toContain("onto the next line._\n_Id:_ `80000000`\n\nBody");
  });
});

describe("every reader takes the store's reading", () => {
  it.each(NEWLINES)("gives the store, session start and the capture gate one reading of a fence whose closing line carries a comment, with %j endings", (newline) => {
    for (const after of ["", "\n\nMore.\n"]) {
      const content = `## Errand\n### **Cap**\n- _Id:_ \`11111111\`\n~~~\n- _Hold:_ \`true\`\n- _WU_Target:_ \`unit\`\n~~~ <!-- note -->${after}`.replaceAll("\n", newline);
      const [stored] = parsed(content);
      expect(stored).toMatchObject({ id: "11111111" });
      expect([stored?.fields.Hold, stored?.fields.WU_Target]).toEqual([undefined, undefined]);
      const [entry] = parsePersonalInboxEntries(content);
      if (entry?.ok !== true) throw new Error("the entry did not parse");
      expect(managedFlagIsTrue(entry.entry.raw, "Hold")).toBe(false);
      expect(listInboxEntriesNamingTarget(content, "unit")).toEqual({ entries: [], diagnostics: [] });
    }
  });

  it("gives session start the store's reading of a bullet after a comment's end", () => {
    const content = "## Errand\n\n### `[ ]` **A**\n- _Id:_ `12345678`\n<!-- note\n-->- _Hold:_ `true`\n";
    expect(parsed(content)[0]?.fields.Hold).toBeUndefined();
    const [entry] = parsePersonalInboxEntries(content);
    if (entry?.ok !== true) throw new Error("the entry did not parse");
    expect(managedFlagIsTrue(entry.entry.raw, "Hold")).toBe(false);
  });

  it("counts no execute-bound disposition whose item a comment closer runs on from, as the store reads it", () => {
    const content = "## Errand\n\n### **Cap** <!-- example\n\n- _Disposition:_ `execute-bound`\n-->\n\nBody\n";
    const [entry] = parsePersonalInboxEntries(content);
    if (entry?.ok !== true) throw new Error("the entry did not parse");
    expect(readEntryField(entry.entry.raw, "Disposition")).toBeUndefined();
    expect(hasExecuteBoundDisposition(entry.entry.raw)).toBe(false);
  });
});

describe("fenced examples in an entry", () => {
  const fence = "```markdown\n- _Hold:_ `true`\n- _Id:_ `aaaaaaaa`\n```";

  it("reads no field from a fence and keeps the fence whole through a rewrite", () => {
    const raw = `### **A**\n- _Id:_ \`12345678\`\n\nExample:\n\n${fence}\n`;
    expect(readEntryField(raw, "Hold")).toBeUndefined();
    expect(readEntryField(raw, "Id")).toBe("12345678");
    expect(writeEntryFields(raw, { Created: "2026-12-16" })).toContain(fence);
    const unstamped = `## Errand\n\n### **A**\n\nExample:\n\n${fence}\n`;
    expect(parsed(unstamped).map((entry) => entry.id)).toEqual([undefined]);
  });

  it("reads a fence with no closing line as ordinary text", () => {
    const content = "## Errand\n\n### **A**\n- _Id:_ `12345678`\n\n```\nnot closed\n\n### **B**\n- _Id:_ `87654321`\n";
    expect(parsed(content).map((entry) => entry.id)).toEqual(["12345678", "87654321"]);
  });

  it("keeps the entry whole up to a comment after a fence that holds a comment opener", () => {
    const content = "## Errand\n\n### **A**\n- _Id:_ `12345678`\n\n```\n- _Hold:_ `true`\n<!--\n```\n\n<!-- footer -->\n";
    const [entry] = parsed(content);
    expect(entry?.fields.Hold).toBeUndefined();
    expect(entry?.bytes).toContain("<!--\n```");
  });
});

describe("appending and legacy digests", () => {
  it.each([["~~~", "~~~"], ["<!--", "-->"]])("counts an edited example inside %s holding field lines in a legacy digest", (open, close) => {
    const plain = `## Work Unit\n\n### **Cap**\n\n${open}\n- _Hold:_ \`true\`\n- _Created:_ \`2026-12-01\`\n${close}\n\nBody.\n`;
    const original = inboxEntrySourceDigest(plain, "Cap");
    const stamped = plain.replace("### **Cap**\n", "### **Cap**\n- _Id:_ `80000000`\n");
    expect(legacyInboxEntryDigest(stamped, "Cap", original)).toBe(original);
    expect(legacyInboxEntryDigest(stamped.replace("2026-12-01", "2026-12-02"), "Cap", original)).not.toBe(original);
  });

  it("keeps a legacy capture whose identity line carries an added note", () => {
    const original = inboxEntrySourceDigest("## Errand\n\n### **Cap**\n\nBody.\n", "Cap");
    expect(legacyInboxEntryDigest("## Errand\n\n### **Cap**\n- _Id:_ `80000000`\n\nBody.\n", "Cap", original)).toBe(original);
    expect(legacyInboxEntryDigest("## Errand\n\n### **Cap**\n- _Id:_ `80000000` <!-- added note -->\n\nBody.\n", "Cap", original)).not.toBe(original);
  });

  it("refuses to append an entry after an unfinished comment", () => {
    expect(appendEntry("## Inbound\n\n### **A**\n- _Id:_ `11111111`\n\n<!-- unfinished\n", "Inbound", "### **B**\n- _Id:_ `22222222`")).toBeUndefined();
  });

  it("refuses to append an entry that ends in an unfinished comment, naming both places it may be left open", () => {
    const content = "## Errand\n\n### **A**\n- _Id:_ `11111111`\n\n## Work Unit\n\n### **W**\n- _Id:_ `33333333`\n";
    expect(appendEntry(content, "Errand", "### **B**\n- _Id:_ `22222222`\n\n<!-- unclosed")).toBeUndefined();
    const refusal = hiddenAppend("22222222", "the inbox");
    expect(refusal.condition).toContain("a comment left open in the entry or in the inbox");
    expect(refusal.remedy).toContain("entry 22222222 or in the inbox");
  });

  it.each([["~~~", "~~~"], ["<!--", "-->"]])("offers an execute-bound entry whose example of a retired field sits inside %s", (open, close) => {
    const content = `## Errand\n\n### **Run it**\n\n- _Disposition:_ \`execute-bound\`\n\nBody.\n\n${open}\n## Work Unit\n- _Dispatch:_ \`old\`\n${close}\n`;
    expect(resolveExecutionStartupOffer({ content, parentCheckoutPath: null }).kind).toBe("resolved");
  });
});

describe("a fence hides fields only inside the entry that holds it", () => {
  const ids = (content: string): (string | undefined)[] => parsed(content).map((entry) => entry.id);

  it("reads the next entry after an entry replaced with a fence it leaves open", () => {
    const content = "## Errand\n\n### **A**\n- _Id:_ `11111111`\n\n### **B**\n- _Id:_ `22222222`\n\n~~~\n";
    const split = splitEntryList(content, PERSONAL);
    const replaced = rejoinEntryList({ parts: split.parts.map((part) => part.kind === "entry" && part.id === "11111111"
      ? { ...part, bytes: "### **A**\n- _Id:_ `11111111`\n\n~~~example" } : part) });
    expect(ids(replaced)).toEqual(["11111111", "22222222"]);
  });

  it("reads both entries after a merge joins one side's open fence to the other side's example", () => {
    const base = "## Errand\n\n### **A**\n- _Id:_ `11111111`\n\nOne.\n\n### **B**\n- _Id:_ `22222222`\n\nTwo.\n";
    const record = keyedReference(OwnerIdentitySchema.parse({ type: "person", name: "owner" }), "personal/document", "list.md");
    const merged = mergeEntryText({ base, baseVersion: null, current: base.replace("One.\n", "One.\n\n~~~\n"),
      incoming: base.replace("Two.\n", "Two.\n\n~~~\nexample\n~~~\n"), record,
      currentLabel: { actor: "current", time: "2026-12-17T00:00:00Z" }, incomingLabel: { actor: "incoming", time: "2026-12-17T01:00:00Z" } }, PERSONAL);
    expect(merged.conflicts).toEqual([]);
    expect(ids(merged.content)).toEqual(["11111111", "22222222"]);
  });

  it("reads both entries after a linked-worktree merge places one after another's fenced example", () => {
    const one = "## Errand\n\n### **One**\n- _Id:_ `11111111`\n\n```\n## Work Unit\n```\n";
    const two = "## Errand\n\n### **Two**\n- _Id:_ `22222222`\n";
    expect(ids(mergeCrossWuFile("USER-INBOX.md", [{ content: one }, { content: two }]).content)).toEqual(["11111111", "22222222"]);
  });
});

describe("the grammar's invariants over generated entries", () => {
  // lines an edited entry may hold, ARC's own and hand-written, so shapes combine in ways no fixed case lists
  const LINES = ["- _Id:_ `11111111`", "- _Id:_ `22222222`", "- _Id:_", "`33333333`", "  `44444444`", "- _Hold:_ `true`", "- _Hold:_", "  `true`",
    "- _Remind:_ `true`", "- _Created:_ `2026-01-01`", "- _WU_Target:_ `unit`", "  (planned)", "- WU_Target: other", "- _Shapes:_ first part",
    "  second part", "<!-- c -->", "<!-- open", "-->", "<!-- a --> <!-- b", "- _Hold:_ `true` <!-- note -->", "- _Hold:_ `true` <!-- open",
    "~~~", "```", "~~~ <!-- c -->", "", "", "Prose line.", " indented prose", "  - _Hold:_ `true`", "- _Routed from:_ personal", "  detail",
    "- _Observation:_ text", "-->- _Hold:_ `true`", "_Id:_ `55555555`"];
  const bodies = fc.array(fc.constantFrom(...LINES), { minLength: 1, maxLength: 6 });
  const KEPT = ["Id", "Hold", "Remind", "WU_Target", "Shapes", "Created"];
  const RUNS = { numRuns: 400 };
  const entryOf = (lines: readonly string[]) => {
    const content = errand(`### **Cap**\n${lines.join("\n")}`);
    const result = parseEntryList(content, "personal/inbox");
    return { content, entry: result.success ? result.data.entries[0] : undefined, malformed: !result.success };
  };
  const fieldsOf = (raw: string, kind: Parameters<typeof parseEntryList>[1] = "personal/inbox", section = "Errand") =>
    parsed(`## ${section}\n\n${raw}\n`, kind)[0]?.fields ?? {};
  const kept = (fields: Readonly<Record<string, string>>, leaving: string) => KEPT.filter((field) => field !== leaving).map((field) => fields[field]);

  it("refuses every write to a malformed entry and stamps nothing into it", () => {
    fc.assert(fc.property(bodies, (lines) => {
      const { content, malformed } = entryOf(lines);
      if (!malformed) return;
      const part = splitEntryList(content, PERSONAL).parts.find((candidate) => candidate.kind === "entry");
      if (part?.kind !== "entry") return;
      expect(() => writeEntryFields(part.bytes, { Created: "2026-12-17" })).toThrow(/The entry is malformed/u);
      expect(stampEntryIds(content, PERSONAL, () => 0.5)).toBe(content);
    }), RUNS);
  });

  it("writes and clears a field and keeps every other field's reading", () => {
    fc.assert(fc.property(bodies, (lines) => {
      const { entry } = entryOf(lines);
      if (entry === undefined) return;
      expect(kept(fieldsOf(writeEntryFields(entry.bytes, { Created: "2026-12-17" })), "Created")).toEqual(kept(entry.fields, "Created"));
      expect(kept(fieldsOf(writeEntryFields(entry.bytes, { Hold: undefined })), "Hold")).toEqual(kept(entry.fields, "Hold"));
    }), RUNS);
  });

  it("stamps no identity over one the store reads, and a new one reads in the entry's fields", () => {
    fc.assert(fc.property(bodies, (lines) => {
      const { content, entry } = entryOf(lines);
      if (entry === undefined) return;
      const stamped = stampEntryIds(content, PERSONAL, () => 0.5);
      if (entry.id !== undefined) expect(stamped).toBe(content);
      else expect(parsed(stamped)[0]).toMatchObject({ id: "80000000", fields: { Id: "80000000" } });
    }), RUNS);
  });

  it("moves an entry with its identity, and removing it afterwards leaves none of its bytes behind", () => {
    fc.assert(fc.property(bodies, (lines) => {
      const { entry } = entryOf(lines);
      if (entry?.id === undefined) return;
      expect(fieldsOf(entryForDestination(entry.bytes, "work-item/inbound", "2026-12-17", null), "work-item/inbound", "Inbound").Id).toBe(entry.id);
      const destination = "## Inbox\n\n### **Next**\n- _Id:_ `99999999`\n";
      const content = appendEntry(destination, "Inbox", entryForDestination(entry.bytes, "project-inbox/inbox", "2026-12-17", null));
      // a move refuses an entry whose comment left open would hide what follows it
      if (content === undefined) return;
      expect(parsed(content, "project-inbox/inbox").map((row) => row.id)).toEqual(["99999999", entry.id]);
      const left = withoutEntry(content, "project-inbox/inbox", entry.id);
      expect(left).not.toMatch(/Cap|<!--|-->/u);
      expect(parsed(left, "project-inbox/inbox").map((row) => row.id)).toEqual(["99999999"]);
    }), RUNS);
  });

  it("gives session start and the capture gate the store's reading", () => {
    fc.assert(fc.property(bodies, (lines) => {
      const { content, entry } = entryOf(lines);
      if (entry === undefined) return;
      const [session] = parsePersonalInboxEntries(content);
      expect(session?.ok).toBe(true);
      if (session?.ok !== true) return;
      expect(managedFlagIsTrue(session.entry.raw, "Hold")).toBe(entry.fields.Hold === "true");
      const gate = listInboxEntriesNamingTarget(content, "unit");
      expect(gate.entries.length > 0).toBe(entry.fields.WU_Target === "unit");
    }), RUNS);
  });

  it("keeps an unstamped capture's legacy digest through its first stamping", () => {
    fc.assert(fc.property(bodies, (lines) => {
      const { content, entry } = entryOf(lines);
      if (entry === undefined || entry.id !== undefined) return;
      const original = inboxEntrySourceDigest(content, "Cap");
      expect(legacyInboxEntryDigest(stampEntryIds(content, PERSONAL, () => 0.5), "Cap", original)).toBe(original);
    }), RUNS);
  });
});
