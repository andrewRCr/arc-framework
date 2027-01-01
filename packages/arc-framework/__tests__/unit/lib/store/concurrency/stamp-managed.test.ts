import { describe, expect, it } from "vitest";
import { stampEntryIds } from "../../../../../src/lib/store/concurrency/stamp.js";

import { ENTRY_CONFIGS, type EntryListKind } from "../../../../../src/lib/store/kinds/entry-configs.js";
import { parseEntryList } from "../../../../../src/lib/store/kinds/entry-list.js";
import { restoreEntryIds } from "../../../../../src/lib/store/projection/taken-in.js";

const wrapped: { kind: EntryListKind; heading: string; field: string; first: string; rest: string; value: string }[] = [
  { kind: "project-vector/direction", heading: "### Entry", field: "Work", first: "", rest: "`unit-one`, `unit-two`", value: "`unit-one`, `unit-two`" },
  { kind: "user-vector/direction", heading: "### Entry", field: "Why here", first: "This is", rest: "important.", value: "This is important." },
  { kind: "personal/inbox", heading: "## Work Unit\n\n### **Entry**", field: "Shapes", first: "This shapes", rest: "the build.", value: "This shapes the build." },
];

it.each(wrapped.flatMap(row => [" ", "\t"].map(indent => ({ ...row, indent }))))(
  "preserves $field wrapped with $indent when stamping or restoring an ID", ({ kind, heading, field, first, rest, value, indent }) => {
    const config = ENTRY_CONFIGS[kind];
    const content = [heading, "", "- _" + field + ":_ " + first, indent + rest, ""].join("\n");
    const base = content + "- _Id:_ `00000000`\n";
    const stamped = stampEntryIds(content, config, () => 0);
    const restored = restoreEntryIds(content, base, config);
    const read = (text: string) => {
      const parsed = parseEntryList(text, kind);
      if (!parsed.success) throw new Error(parsed.error);
      return parsed.data.entries[0];
    };
    expect(read(content)?.fields[field]).toBe(value);
    expect(read(stamped)).toMatchObject({ id: "00000000", fields: { [field]: value } });
    expect(read(restored)).toMatchObject({ id: "00000000", fields: { [field]: value } });
  },
);

describe("kind-managed ID placement", () => {
  it.each(["\n", "\r\n"].flatMap(newline => ['- `WU_Target: some-unit`', '- WU_Target: some-unit (planned)']
    .map(target => ({ newline, target }))))("stamps after the admitted legacy target $target with $newline endings", ({ newline, target }) => {
    const config = { shape: "heading" as const, sections: ["Work Unit"], managedFields: ["Created", "WU_Target"] };
    const content = ["## Work Unit", "", "### **Concern**", '- _Created:_ `2026-01-01`', target, "", "Unowned prose"].join(newline);
    const stamped = stampEntryIds(content, config, () => 0);
    expect(stamped).toContain(`${target}${newline}- _Id:_ \`00000000\`${newline}${newline}Unowned prose`);
    expect(stampEntryIds(stamped, config, () => 0)).toBe(stamped);
  });
  it("keeps the ID with WU_Target rather than a prose descriptor", () => {
    const config = { shape: "heading" as const, sections: ["Inbox"], managedFields: ["Created", "WU_Target"] };
    const text = '## Inbox\n\n### **Title**\n- _Created:_ `2026-01-01`\n- _WU_Target:_ `some-unit`\n\n- _Decision:_ `token` explains something\n';
    expect(stampEntryIds(text, config, () => 0)).toContain('- _WU_Target:_ `some-unit`\n- _Id:_ `00000000`\n\n- _Decision:_');
  });
  it("keeps a wrapped trigger whole", () => {
    const text = '## Memories\n\n**Title:**\n_Remove when: this wraps\nonto the next line._\n\nBody\n';
    expect(stampEntryIds(text, { shape: "field-header", sections: ["Memories"] }, () => 0))
      .toContain('onto the next line._\n_Id:_ `00000000`');
  });
});

it("places an identity below a canonical execute disposition and leaves its mark readable", async () => {
  const { hasExecuteBoundDisposition } = await import("../../../../../src/lib/user-sync/inbox-writer.js");
  const raw = '### **Title**\n\n- _Disposition:_ `execute-bound`\n\n- _Why:_ prose';
  const stamped = stampEntryIds(`## Inbox\n${raw}\n`, { shape: "heading", sections: ["Inbox"], managedFields: [] }, () => 0);
  expect(stamped).toContain('- _Disposition:_ `execute-bound`\n- _Id:_ `00000000`');
  expect(hasExecuteBoundDisposition(stamped.slice(stamped.indexOf("###")))).toBe(true);
});

it("ignores prose descriptors when a kind declares no managed fields", () => {
  const stamped = stampEntryIds('## Inbox\n### **Title**\n\n- _Why:_ `token` prose\n', { shape: "heading", sections: ["Inbox"], managedFields: [] }, () => 0);
  expect(stamped).toContain('### **Title**\n- _Id:_ `00000000`\n\n- _Why:_');
});
