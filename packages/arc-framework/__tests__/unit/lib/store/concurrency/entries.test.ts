/** Lossless splitting, parser correspondence, and managed identity stamping. */
import { describe, expect, it } from "vitest";
import { parseCrossWuEntries } from "../../../../../src/lib/user-sync/parser.js";
import { readEntryField } from "../../../../../src/lib/store/kinds/entry-fields.js";
import { stampEntryIds } from "../../../../../src/lib/store/concurrency/stamp.js";
import { mergeEntryText } from "../../../../../src/lib/store/concurrency/entry-merge.js";
import { keyedReference, OwnerIdentitySchema } from "../../../../../src/lib/store/identity.js";
import { splitEntryList, rejoinEntryList, type EntryListConfig } from "../../../../../src/lib/store/concurrency/entries.js";
import { entrySection } from "../../../../../src/lib/store/concurrency/entry-sections.js";
import { restoreWriteBackIds } from "../../../../../src/lib/store/projection/write-back-ids.js";

const heading: EntryListConfig = {shape:"heading",sections:["Errand","Work Unit"]};
const field: EntryListConfig = {shape:"field-header",sections:["Memories"]};
const headingText = '# Opening\r\n\r\n## Errand\r\n\r\n<!--\r\n### **hidden**\r\n-->\r\n\r\n### [ ] **First**\r\n\r\n- _Created:_ `2026-10-01`\r\n- _Id:_ `11111111`\r\n\r\nbody\r\n\r\n## Work Unit\r\n\r\n### **Second**\r\n\r\n- _Description:_ other\r\n\r\n---\r\nfooter';
const fieldText = '# Opening\n\n## Memories\n\n<!--\n**Hidden:**\n_Remove when:_ ignored\n-->\n\n**First:**\n_Remove when:_ condition\n\nbody\n\n**Second:**\n_Remove when:_ other\n\n---\nfooter\n';

describe("entry splitting", () => {
  for (const shape of ["heading", "field-header"] as const) for (const newline of ["\n", "\r\n"]) {
    it.each(["example", "😀🧭🚀"])(`retains offsets around opaque ${shape} comments with ${JSON.stringify(newline)}: %s`, (comment) => {
      const config: EntryListConfig = { shape, sections: ["One", "Two"] };
      const header = shape === "heading" ? "### **Entry**" : "**Memory:**";
      const descriptor = shape === "heading" ? "- _Description:_ real" : "_Remove when:_ real";
      const entry = `${header}${newline}${descriptor}${newline}${newline}body`;
      const opening = `<!-- ${comment}${newline}## Hidden${newline}-->${newline}${newline}`;
      const content = `${opening}## One${newline}${newline}${entry}${newline}${newline}## Two${newline}`;
      const split = splitEntryList(content, config);
      expect(rejoinEntryList(split)).toBe(content);
      expect(split.parts.filter((part) => part.kind === "entry")).toMatchObject([{ section: "One", bytes: entry }]);
      const section = entrySection(content, "One");
      expect(section).toBeDefined();
      expect(content.slice(section!.start)).toMatch(/^## One/u);
      const stamped = stampEntryIds(content, config, () => 0.5);
      expect(stamped).toContain(opening);
      expect(splitEntryList(stamped, config).parts.filter((part) => part.kind === "entry"))
        .toMatchObject([{ section: "One", id: "80000000" }]);
      const record = keyedReference(OwnerIdentitySchema.parse({ type: "person", name: "owner" }), "personal/document", "list.md");
      expect(mergeEntryText({ base: stamped, current: stamped, incoming: stamped, record,
        baseVersion: null,
        currentLabel: { actor: "current", time: "2026-10-01T00:00:00Z" },
        incomingLabel: { actor: "incoming", time: "2026-10-01T01:00:00Z" } }, config))
        .toEqual({ content: stamped, conflicts: [] });
    });
  }

  it.each([[heading,headingText,"user-inbox"],[field,fieldText,"working-memory"]] as const)(
    "retains every byte and detects the same entries as the established parser for %j", (config,text,parserShape) => {
      const split = splitEntryList(text,config);
      expect(rejoinEntryList(split)).toBe(text);
      const entries = split.parts.filter((part) => part.kind === "entry");
      const parsed = parseCrossWuEntries(text,parserShape);
      expect(entries).toHaveLength(parsed.length);
      expect(entries.map((entry) => entry.section)).toEqual(parsed.flatMap((outcome) => outcome.ok ? [outcome.entry.section] : []));
      expect(entries.map((entry) => entry.bytes.replaceAll("\r\n","\n"))).toEqual(parsed.flatMap((outcome) => outcome.ok ? [outcome.entry.raw.replaceAll("\r\n","\n").trimEnd()] : []));
      expect(split.parts.some((part) => part.kind === "outside" && part.bytes.includes("hidden"))).toBe(config.shape === "heading");
    });
});


describe("managed ID stamping", () => {
  it.each([
    [heading,'## Errand\n\n### **Entry**\n\n- _Created:_ `2026-10-01`\n\n<!-- example\n- _Description:_ example field\n-->\n\nactual body\n'],
    [field,'## Memories\n\n<!-- example\n_Remove when:_ example\n-->\n\n**Memory:**\n_Remove when:_ real\n\nbody\n'],
    [heading,'## Errand\n\n### **Entry**\n- _Description:_ real <!-- example\n- _Description:_ hidden\n-->\n\nbody\n'],
  ] as const)("stamps a usable identity outside comment examples for %j", (config,input) => {
    for (const newline of ["\n","\r\n"]) {
      const content = input.replaceAll("\n",newline);
      const stamped = stampEntryIds(content,config,()=>0.5);
      const entries = splitEntryList(stamped,config).parts.filter((part)=>part.kind === "entry");
      expect(entries).toHaveLength(1);
      expect(entries[0]?.id).toBe("80000000");
      expect(stampEntryIds(stamped,config,()=>{throw new Error("must not draw");})).toBe(stamped);
      expect(stamped.match(/<!--[\s\S]*?-->/u)?.[0]).toBe(content.match(/<!--[\s\S]*?-->/u)?.[0]);
      const record = keyedReference(OwnerIdentitySchema.parse({type:"person",name:"owner"}),"personal/document","list.md");
      expect(mergeEntryText({base:stamped,current:stamped,incoming:stamped,record,baseVersion: null,currentLabel:{actor:"current",time:"2026-10-01T00:00:00Z"},incomingLabel:{actor:"incoming",time:"2026-10-01T01:00:00Z"}},config)).toEqual({content:stamped,conflicts:[]});
    }
  });

  it.each([[heading,headingText],[field,fieldText]] as const)("adds only missing ID lines in managed-field positions for %j", (config,text) => {
    const stamped = stampEntryIds(text,config, (() => {let draw=0.5; return () => {const next=draw;draw+=0.25;return next;};})());
    const entries = splitEntryList(stamped,config).parts.filter((part) => part.kind === "entry");
    expect(entries.every((entry) => /^[0-9a-f]{8}$/.test(entry.id ?? ""))).toBe(true);
    expect(entries.every((entry) => readEntryField(entry.bytes,"Id",config.shape) === entry.id)).toBe(true);
    const added = config.shape === "heading" ? '- _Id:_ `80000000`\r\n' : '_Id:_ `80000000`\n';
    expect(stamped.replaceAll(added, "").replaceAll("_Id:_ `c0000000`\n", "")).toBe(text);
    if (config.shape === "heading") {
      expect(stamped).toContain('- _Description:_ other\r\n- _Id:_ `80000000`');
      expect(entries[0]!.id).toBe("11111111");
    } else {
      expect(stamped).toContain('_Remove when:_ condition\n_Id:_ `80000000`');
    }
  });
});


it("redraws an ID collision against every existing identity in the file", () => {
  const text = '## Errand\n\n### **New**\n\nbody\n\n### **Existing**\n\n- _Id:_ `80000000`\n';
  const draws = [0.5,0.25];
  const stamped = stampEntryIds(text,heading,()=>draws.shift() ?? 0);
  const entries = splitEntryList(stamped,heading).parts.filter((part) => part.kind === "entry");
  expect(entries.map((entry) => entry.id)).toEqual(["40000000","80000000"]);
});


it("never rewrites an existing ID or consumes randomness for it", () => {
  const text = '## Errand\n\n### **Existing**\n\n- _Id:_ `1234abcd`\n';
  expect(stampEntryIds(text,heading,()=>{throw new Error("must not draw");})).toBe(text);
});

it("refuses a broken random source rather than hanging or emitting an invalid ID", () => {
  const text = '## Errand\n\n### **New**\n\n### **Existing**\n- _Id:_ `00000000`\n';
  expect(()=>stampEntryIds(text,heading,()=>0)).toThrow("distinct");
  expect(()=>stampEntryIds(text,heading,()=>Number.NaN)).toThrow("Random draw");
  expect(()=>stampEntryIds(text,heading,()=>1)).toThrow("Random draw");
});

it("adds an ID without normalizing mixed line endings or descriptor continuations", () => {
  const text = '## Errand\r\n\r\n### **Entry**\r\n\n- _Description:_ first\n  continued\r\n\nbody\n';
  const stamped = stampEntryIds(text,heading,()=>0.5);
  expect(stamped).toContain('  continued\r\n- _Id:_ `80000000`\r\n\nbody');
  expect(stamped.replace('- _Id:_ `80000000`\r\n', '')).toBe(text);
});

it("leaves a memory whose header holds a comment unstamped, since it is malformed", () => {
  for (const newline of ["\n","\r\n"]) {
    const content = "## Memories\n\n**Memory:**\n_Remove when:_ real <!-- example\n_Remove when:_ hidden\n-->\n\nbody\n".replaceAll("\n",newline);
    expect(stampEntryIds(content,field,()=>0.5)).toBe(content);
  }
});

describe("an identity cited in prose", () => {
  const cite = "- _Why:_ follows the entry _Id:_ `aaaaaaaa` named in this sentence";

  it("is not read as the entry's own identity in either list shape", () => {
    const listed = (content: string, config: EntryListConfig) => splitEntryList(content, config).parts.flatMap((part) => part.kind === "entry" ? [part.id] : []);
    expect(listed(`## Errand\n\n### **Entry**\n${cite}\n- _Id:_ \`12345678\`\n`, heading)).toEqual(["12345678"]);
    expect(listed("## Memories\n\n**Memory:**\n_Remove when:_ real\nIt follows _Id:_ `aaaaaaaa` in prose.\n_Id:_ `12345678`\n", field)).toEqual(["12345678"]);
  });

  it.each(["See the entry whose\n_Id:_ `aaaaaaaa` is cited here.", "- _Observation:_ The older entry with\n  _Id:_ `aaaaaaaa`\n  describes the error."])("makes a duplicate malformed when a line of its prose starts with the field, so its identity stays as written: %j", (citation) => {
    const reference = keyedReference(OwnerIdentitySchema.parse({ type: "person", name: "owner" }), "personal/document", "list.md");
    const content = `## Errand\n\n### **First**\n- _Id:_ \`12345678\`\n\n### **Copy**\n${citation}\n- _Id:_ \`12345678\`\n`;
    expect(restoreWriteBackIds({ reference, base: "", content, grammar: heading }).content).toBe(content);
  });

  it.each([cite])("is left in place when a duplicate's own identity is replaced: %j", (citation) => {
    const reference = keyedReference(OwnerIdentitySchema.parse({ type: "person", name: "owner" }), "personal/document", "list.md");
    const content = `## Errand\n\n### **First**\n- _Id:_ \`12345678\`\n\n### **Copy**\n${citation}\n- _Id:_ \`12345678\`\n`;
    const restored = restoreWriteBackIds({ reference, base: "", content, grammar: heading }).content;
    const bullets = [...restored.matchAll(/^- _Id:_ `([0-9a-f]{8})`$/gmu)].map((match) => match[1]);
    expect(bullets).toHaveLength(2);
    expect(bullets[0]).toBe("12345678");
    expect(bullets[1]).not.toBe("12345678");
    expect(restored).toContain(citation);
  });
});
