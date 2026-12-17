/** where an entry's descriptor fields sit: every reader, the writer and identity stamping share one grammar */
import { describe, expect, it } from "vitest";
import { stampEntryIds } from "../../../../../src/lib/store/concurrency/stamp.js";
import { ENTRY_CONFIGS } from "../../../../../src/lib/store/kinds/entry-configs.js";
import { ENTRY_FIELDS, readEntryField, targetsNamedByEntry, writeEntryFields, writeRoutedFrom } from "../../../../../src/lib/store/kinds/entry-fields.js";
import { rejoinEntryList, splitEntryList } from "../../../../../src/lib/store/concurrency/entries.js";
import { mergeEntryText } from "../../../../../src/lib/store/concurrency/entry-merge.js";
import { mergeCrossWuFile } from "../../../../../src/lib/user-sync/merge.js";
import { keyedReference, OwnerIdentitySchema } from "../../../../../src/lib/store/identity.js";
import { parseEntryList } from "../../../../../src/lib/store/kinds/entry-list.js";
import { parsePersonalInboxEntries } from "../../../../../src/lib/store/kinds/personal-inbox.js";
import { managedFlagIsTrue } from "../../../../../src/lib/session-init/managed-field.js";
import { appendEntry, hiddenAppend } from "../../../../../src/lib/inbox/entry-text.js";
import { legacyInboxEntryDigest } from "../../../../../src/lib/store/legacy-inbox-origin.js";
import { hasExecuteBoundDisposition, inboxEntrySourceDigest } from "../../../../../src/lib/user-sync/inbox-writer.js";
import { resolveExecutionStartupOffer } from "../../../../../src/lib/user-sync/execution-offer.js";

const PERSONAL = ENTRY_CONFIGS["personal/inbox"];

function parsed(content: string, kind: Parameters<typeof parseEntryList>[1] = "personal/inbox") {
  const result = parseEntryList(content, kind);
  if (!result.success) throw new Error(result.error);
  return result.data.entries;
}

describe("the lines that hold an entry's fields", () => {
  it("reads no identity from a whole line inside a paragraph or a wrapped memory title", () => {
    const paragraph = "### **Current**\n\nSee the entry\n_Id:_ `aaaaaaaa`\nfor the example.\n";
    expect(parsed(`## Errand\n\n${paragraph}\n- _Id:_ \`12345678\`\n`).map(entry => entry.id)).toEqual(["12345678"]);
    expect(parsed(`## Errand\n\n${paragraph}`).map(entry => entry.id)).toEqual([undefined]);
    const memory = "## Memories\n\n**A memory whose title cites\n_Id:_ `aaaaaaaa`\nin its title:**\n_Remove when: done._\n_Id:_ `12345678`\n\nBody.\n";
    expect(parsed(memory, "personal/working-memory").map(entry => entry.id)).toEqual(["12345678"]);
  });

  it("reads a field group with each value flush left on the next line and stamps no second identity", () => {
    const content = "## Errand\n\n### **A**\n\n- _Id:_\n`12345678`\n- _Hold:_\n`true`\n";
    expect(parsed(content)).toMatchObject([{ id: "12345678", fields: { Hold: "true" } }]);
    expect(stampEntryIds(content, PERSONAL, () => 0.5)).toBe(content);
  });

  it("reads an item indented from column 0 as no field, and stamps a readable identity", () => {
    const content = "## Errand\n\n### **A**\n\n - _Id:_ `12345678`\n - _Hold:_ `true`\n";
    expect(parsed(content).map((entry) => [entry.id, entry.fields.Hold])).toEqual([[undefined, undefined]]);
    expect(parsed(stampEntryIds(content, PERSONAL, () => 0.5)).map((entry) => entry.id)).toEqual(["80000000"]);
  });

  it("removes a wrapped field whole when it is cleared", () => {
    const raw = "### **A**\n- _Id:_ `12345678`\n- _Hold:_\n  `true`\n\nProse";
    const rewritten = writeEntryFields(raw, { Hold: undefined });
    expect(readEntryField(rewritten, "Hold")).toBeUndefined();
    expect(rewritten).toBe("### **A**\n- _Id:_ `12345678`\n\nProse");
  });

  it("stamps a new identity after a field whose value sits on a tab-indented line", () => {
    const content = "## Errand\n\n### **A**\n\n- _Hold:_\n\t`true`\n\nBody\n";
    const stamped = stampEntryIds(content, PERSONAL, () => 0.5);
    expect(stamped).toContain("- _Hold:_\n\t`true`\n- _Id:_ `80000000`\n");
    expect(parsed(stamped)).toMatchObject([{ id: "80000000", fields: { Hold: "true" } }]);
  });

  it("gives session start's readers the store's reading of a bullet after a comment's end", () => {
    const content = "## Errand\n\n### `[ ]` **A**\n- _Id:_ `12345678`\n<!-- note\n-->- _Hold:_ `true`\n";
    expect(parsed(content)[0]?.fields.Hold).toBeUndefined();
    const [entry] = parsePersonalInboxEntries(content);
    if (entry?.ok !== true) throw new Error("the entry did not parse");
    expect(managedFlagIsTrue(entry.entry.raw, "Hold")).toBe(false);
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
});

describe("fenced examples in an entry", () => {
  const fence = "```markdown\n- _Hold:_ `true`\n- _Id:_ `aaaaaaaa`\n```";

  it("reads no field from a fence and keeps the fence whole through a rewrite", () => {
    const raw = `### **A**\n- _Id:_ \`12345678\`\n\nExample:\n\n${fence}\n`;
    expect(readEntryField(raw, "Hold")).toBeUndefined();
    expect(readEntryField(raw, "Id")).toBe("12345678");
    expect(writeEntryFields(raw, { Created: "2026-12-16" })).toContain(fence);
    const unstamped = `## Errand\n\n### **A**\n\nExample:\n\n${fence}\n`;
    expect(parsed(unstamped).map(entry => entry.id)).toEqual([undefined]);
  });

  it("reads a fence with no closing line as ordinary text", () => {
    const content = "## Errand\n\n### **A**\n- _Id:_ `12345678`\n\n```\nnot closed\n\n### **B**\n- _Id:_ `87654321`\n";
    expect(parsed(content).map(entry => entry.id)).toEqual(["12345678", "87654321"]);
  });
});

describe("one mask for every reader and writer", () => {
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

  it("counts no execute-bound disposition inside a comment that opens on the entry's heading", () => {
    const content = "## Errand\n\n### **Cap** <!-- example\n\n- _Disposition:_ `execute-bound`\n-->\n\nBody\n";
    const [entry] = parsePersonalInboxEntries(content);
    if (entry?.ok !== true) throw new Error("the entry did not parse");
    expect(hasExecuteBoundDisposition(entry.entry.raw)).toBe(false);
  });

  describe("a comment opener inside a fence", () => {
    const fence = "```\n<!-- not a comment\n```";

    it("leaves an identity stamped after the fence readable", () => {
      const content = `## Errand\n\n### **A**\n\n${fence}\n\n- _Hold:_ \`true\`\n\nBody\n`;
      const stamped = stampEntryIds(content, PERSONAL, () => 0.5);
      expect(parsed(stamped)).toMatchObject([{ id: "80000000", fields: { Hold: "true" } }]);
      expect(stamped).toContain(fence);
    });

    it("lets a field after the fence be cleared", () => {
      const raw = `### **A**\n- _Id:_ \`12345678\`\n\n${fence}\n\n- _Hold:_ \`true\`\n\nProse`;
      const rewritten = writeEntryFields(raw, { Hold: undefined });
      expect(readEntryField(rewritten, "Hold")).toBeUndefined();
      expect(rewritten.match(/_Id:_/gu)).toHaveLength(1);
      expect(rewritten).toContain(fence);
    });

    it("keeps the entry whole up to a comment after the fence", () => {
      const content = "## Errand\n\n### **A**\n- _Id:_ `12345678`\n\n```\n- _Hold:_ `true`\n<!--\n```\n\n<!-- footer -->\n";
      const [entry] = parsed(content);
      expect(entry?.fields.Hold).toBeUndefined();
      expect(entry?.bytes).toContain("<!--\n```");
    });
  });
});

describe("rewriting leaves content it does not own inert", () => {
  it.each([" ", "  ", "   "])("reads an identity indented by %j as no field, before and after a rewrite", (indent) => {
    const raw = `### **A**\n${indent}- _Id:_ \`12345678\`\n\nProse`;
    const rewritten = writeEntryFields(raw, { Created: "2026-12-16" });
    expect([readEntryField(raw, "Id"), readEntryField(rewritten, "Id")]).toEqual([undefined, undefined]);
    expect(rewritten).toContain(`${indent}- _Id:_ \`12345678\``);
  });

  it.each([{ Created: "2026-12-16" }, { Shapes: "Section 3" }])("leaves a field's nested items inert when writing %j", (changes) => {
    const raw = "### **A**\n- _Id:_ `12345678`\n\nProse.\n\n- _Shapes:_ Section 2\n  - _Hold:_ `true`";
    const rewritten = writeEntryFields(raw, changes);
    expect(readEntryField(rewritten, "Hold")).toBeUndefined();
    expect(rewritten).toContain("  - _Hold:_ `true`");
  });

  it("leaves a cleared field's nested items inert", () => {
    const raw = "### **A**\n- _Id:_ `12345678`\n\nProse.\n\n- _Hold:_ `true`\n  - _Remind:_ `true`";
    const rewritten = writeEntryFields(raw, { Hold: undefined });
    expect(readEntryField(rewritten, "Hold")).toBeUndefined();
    expect(readEntryField(rewritten, "Remind")).toBeUndefined();
    expect(rewritten).toContain("  - _Remind:_ `true`");
  });

  it("leaves nested items inert when every field is cleared, and a later write adopts none of them", () => {
    const raw = "### **A**\n- _Id:_ `12345678`\n- _Hold:_ `true`\n  - _Remind:_ `true`\n\nProse";
    const cleared = writeEntryFields(raw, Object.fromEntries(ENTRY_FIELDS.map((field) => [field, undefined])));
    expect(["Id", "Hold", "Remind"].map((field) => readEntryField(cleared, field))).toEqual([undefined, undefined, undefined]);
    const restored = writeEntryFields(cleared, { Id: "12345678" });
    expect(readEntryField(restored, "Remind")).toBeUndefined();
    expect(restored).toContain("  - _Remind:_ `true`");
  });

  it("keeps a sentence after a Shapes field through a survivor's clear and rewrite", () => {
    const raw = "### **A**\n- _Id:_ `12345678`\n- _Shapes:_ Section 2\nKeep this sentence.";
    const prose = writeRoutedFrom(writeEntryFields(raw, Object.fromEntries(ENTRY_FIELDS.map((field) => [field, undefined]))));
    const replaced = writeEntryFields(prose, { Id: "12345678", Shapes: "Destination shapes" });
    expect(replaced).toContain("Keep this sentence.");
    expect(readEntryField(replaced, "Shapes")).toBe("Destination shapes");
  });

  it("leaves a nested Hold inert when a comment crosses its parent's value", () => {
    const raw = "### **A**\n- _Id:_ `12345678`\n\nProse.\n\n- _Created:_ `2026-12-01` <!-- note\n  -->\n  - _Hold:_ `true`";
    const rewritten = writeEntryFields(raw, { Created: "2026-12-02" });
    expect(readEntryField(rewritten, "Hold")).toBeUndefined();
    expect(rewritten).toContain("  - _Hold:_ `true`");
  });

  it.each(["  ", "\t"])("leaves a cleared field's children inert below an identity whose marker gap is %j", (gap) => {
    const raw = `### **A**\n-${gap}_Id:_ \`12345678\`\n\nBody\n\n- _Shapes:_ Section 2\n  - _Hold:_ \`true\``;
    expect(readEntryField(writeEntryFields(raw, { Shapes: undefined }), "Hold")).toBeUndefined();
  });

  it("writes the routed origin directly after the identity line", () => {
    const raw = "### **A**\n- _Id:_ `c2ed5f9f`\n\n  the rest of a cut value`\n\n- _Decision:_ prose";
    const routed = writeRoutedFrom(raw, "personal");
    expect(routed).toContain("- _Id:_ `c2ed5f9f`\n- _Routed from:_ personal\n\n  the rest of a cut value`");
    expect(readEntryField(routed, "Id")).toBe("c2ed5f9f");
  });

  it("keeps the indented text stored under an identity readable", () => {
    const raw = "### **A**\n- _Created:_ `2026-12-08`\n- _Id:_ `c2ed5f9f`\n\n  the rest of a cut value`\n\n- _Decision:_ prose";
    const rewritten = writeEntryFields(raw, { Hold: "true" });
    expect(readEntryField(rewritten, "Id")).toBe("c2ed5f9f");
    expect(rewritten).toContain("  the rest of a cut value`");
  });
});

describe("stamping leaves a new identity readable", () => {
  it.each([" ", "\t"])("places it after a line indented by %j below the heading", (lead) => {
    const content = `## Errand\n\n### **Title**\n${lead}Example.\n`;
    const stamped = stampEntryIds(content, PERSONAL, () => 0.5);
    expect(parsed(stamped).map(entry => entry.id)).toEqual(["80000000"]);
    expect(stampEntryIds(stamped, PERSONAL, () => { throw new Error("must not draw"); })).toBe(stamped);
  });

  it("keeps an identity readable beside a comment left open", () => {
    const nested = stampEntryIds("## Errand\n\n### **A**\n- _Hold:_ `true`\n  - child <!-- unfinished\n", PERSONAL, () => 0.5);
    expect(parsed(nested).map((entry) => entry.id)).toEqual(["80000000"]);
    const trailing = stampEntryIds("## Errand\n\n### **A**\n- _Hold:_ `true` <!-- unfinished", PERSONAL, () => 0.5);
    expect(parsed(trailing).map((entry) => entry.id)).toEqual(["80000000"]);
    const moved = writeEntryFields("### **A**\n- _Id:_ `12345678`\n- _Hold:_ `true`\n  - child <!-- unfinished", { Created: "2026-12-16" });
    expect(readEntryField(moved, "Id")).toBe("12345678");
  });

  it.each(["_Extra:_ `token`", "_Shapes:_ prose"])("places a memory's identity after its removal trigger, past an unmanaged %s", (extra) => {
    const stamped = stampEntryIds(`## Memories\n\n**A:**\n_Remove when: done._\n${extra}\n\nBody\n`, ENTRY_CONFIGS["personal/working-memory"], () => 0.5);
    expect(stamped).toContain(`_Remove when: done._\n_Id:_ \`80000000\`\n${extra}`);
  });

  it("places it after the last field holding a value, not after field-shaped prose or an unmanaged memory line", () => {
    const content = "## Errand\n\n### **A**\n- _Created:_ `2026-12-16`\n- _Hold:_ `true` is an example.\n  - why\n\nBody\n";
    expect(stampEntryIds(content, PERSONAL, () => 0.5)).toContain("- _Created:_ `2026-12-16`\n- _Id:_ `80000000`\n- _Hold:_");
    const memory = "## Memories\n\n**A:**\n_Remove when: done._\n_Extra:_ prose\n\nBody\n";
    expect(stampEntryIds(memory, ENTRY_CONFIGS["personal/working-memory"], () => 0.5)).toContain("_Remove when: done._\n_Id:_ `80000000`\n_Extra:_");
  });
});

describe("reading the list's structure", () => {
  it("keeps the list open across a heading inside an item", () => {
    const content = "## Errand\n\n### **A**\n- Example\n  #### Subheading\n  - _Id:_ `aaaaaaaa`\n- _Id:_ `12345678`\n";
    expect(parsed(content).map(entry => entry.id)).toEqual(["12345678"]);
  });

  it.each(["- _WU_Target:_ `unit` (planned)", "- `WU_Target: unit` (provisional)"])("reads a commitment hint after a backticked target: %s", (line) => {
    expect(readEntryField(`### **A**\n${line}\n`, "WU_Target")).toBe("unit");
  });

  it.each(["- ", " - "])("reads a backticked target that prose follows as prose, with the marker %j", (marker) => {
    expect(readEntryField(`### **A**\n${marker}_WU_Target:_ \`unit\` is an example.\n`, "WU_Target")).toBeUndefined();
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

describe("one reading of a field for the entry, its fields and every writer", () => {
  it("reads an identity that an unindented sentence follows the same way for the entry and its fields", () => {
    const content = "## Errand\n\n### **Cap**\n- _Id:_ `12345678`\nis a cited example.\n- _Id:_ `87654321`\n";
    expect(parsed(content)).toMatchObject([{ id: "12345678", fields: { Id: "12345678" } }]);
  });

  it("reads an identity stamped directly above a paragraph in the entry's fields", () => {
    const stamped = stampEntryIds("## Errand\n\n### **Cap**\nBody starts here.\n", PERSONAL, () => 0.5);
    expect(parsed(stamped)).toMatchObject([{ id: "80000000", fields: { Id: "80000000" } }]);
  });

  it("leaves a field that ends in an unfinished comment in place when writing another, so the identity stays readable", () => {
    const raw = "### **Cap**\n- _Id:_ `12345678`\n\nBody\n\n- _Hold:_ `true` <!-- unfinished";
    const rewritten = writeEntryFields(raw, { Created: "2026-12-16" });
    expect(readEntryField(rewritten, "Id")).toBe("12345678");
    expect(rewritten).toContain("Body\n\n- _Hold:_ `true` <!-- unfinished");
  });

  it("keeps every target when writing another field", () => {
    const raw = "### **A**\n- _WU_Target:_ `one`\n- _WU_Target:_\n  `two`\n- _Id:_ `12345678`";
    expect(targetsNamedByEntry(writeEntryFields(raw, { Created: "2026-12-16" }))).toEqual(["one", "two"]);
  });

  it("removes a routing origin with its detail lines, so the identity above it stays readable", () => {
    const raw = "### **Cap**\n- _Id:_ `12345678`\n- _Routed from:_ personal\n  Details of routing.\n\nBody";
    const routed = writeRoutedFrom(raw, "project");
    expect(readEntryField(routed, "Id")).toBe("12345678");
    expect(routed).toBe("### **Cap**\n- _Id:_ `12345678`\n- _Routed from:_ project\n\nBody");
  });

  it("gives session start's readers the store's reading of a field after a fence whose closing line carries a comment", () => {
    const content = "## Errand\n\n### **Cap**\n- _Id:_ `12345678`\n\n~~~\n- _Hold:_ `true`\n\n~~~ <!-- note -->\n\nMore.\n";
    const store = parsed(content)[0]?.fields.Hold === "true";
    const [entry] = parsePersonalInboxEntries(content);
    if (entry?.ok !== true) throw new Error("the entry did not parse");
    expect(managedFlagIsTrue(entry.entry.raw, "Hold")).toBe(store);
  });
});
