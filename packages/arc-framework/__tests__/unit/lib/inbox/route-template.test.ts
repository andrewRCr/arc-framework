/** Route prints a section's entry template, and refuses a malformed field with the field's grammar. */
import { describe, expect, it } from "vitest";
import { createInboxHarness } from "../../../helpers/inbox-harness.js";
import { listedEntry } from "../../../helpers/inbox-route.js";
import { handleRoute } from "../../../../src/handlers/route.js";
import { listInbox } from "../../../../src/lib/inbox/listing.js";
import { routeEntry } from "../../../../src/lib/inbox/route.js";
import { openingSentence } from "../../../../src/lib/inbox/opening.js";
import { ENTRY_CONFIGS } from "../../../../src/lib/store/kinds/entry-configs.js";
import { ENTRY_FIELD_GRAMMAR } from "../../../../src/lib/store/kinds/entry-fields.js";

const fill = (template: string) => template.replace(/<[^>]*>/gu, (placeholder) => placeholder.includes("slug") ? "TBD" : "Filled");

async function template(h: ReturnType<typeof createInboxHarness>, to: string, section?: string) {
  const result = await routeEntry({ to, ...(section === undefined ? {} : { section }), template: true }, h.context);
  if (result.state !== "template") throw new Error(`Expected a template: ${JSON.stringify(result)}`);
  return result;
}

describe("route entry templates", () => {
  it.each([
    { section: "Errand", own: [{ field: "Remind", use: "optional" }] },
    { section: "Work Unit", own: [{ field: "WU_Target", use: "required" }, { field: "Shapes", use: "optional" }] },
  ])("prints the personal $section template, which routes once filled", async ({ section, own }) => {
    const h = createInboxHarness(); await h.inbox("personal", "");
    const printed = await template(h, "personal", section);

    expect(printed).toMatchObject({ destination: { list: "personal", section } });
    expect(printed.template).toMatch(/^### `\[ \]` \*\*<[^>]+>\*\*\n\n- _Observation:_ /u);
    expect(printed.fields).toEqual([
      { field: "Id", use: "stamped", grammar: ENTRY_FIELD_GRAMMAR.Id },
      { field: "Created", use: "stamped", grammar: ENTRY_FIELD_GRAMMAR.Created },
      ...own.map(({ field, use }) => ({ field, use, grammar: ENTRY_FIELD_GRAMMAR[field as keyof typeof ENTRY_FIELD_GRAMMAR] })),
    ]);
    expect(await listInbox({ list: "personal" }, h.context)).toMatchObject({ entries: [] });

    expect(await routeEntry({ to: "personal", section, content: fill(printed.template) }, h.context)).toMatchObject({ state: "routed" });
    const listed = await listInbox({ list: "personal" }, h.context);
    expect(listed).toMatchObject({ entries: [{ title: "Filled", section, fields: section === "Work Unit" ? expect.objectContaining({ WU_Target: "TBD" }) : expect.anything() }] });
  });

  it("prints an inbound list's template, which routes once filled", async () => {
    const h = createInboxHarness(); const target = await h.workUnit();
    const printed = await template(h, target.reference.owner.name);

    expect(printed).toMatchObject({ destination: { section: "Inbound" } });
    expect(printed.fields.map(({ field, use }) => ({ field, use }))).toEqual([
      { field: "Id", use: "stamped" }, { field: "Created", use: "stamped" }, { field: "Captured by", use: "stamped" }, { field: "Shapes", use: "optional" },
    ]);
    expect(await routeEntry({ to: target.reference.owner.name, content: fill(printed.template) }, h.context)).toMatchObject({ state: "routed" });
  });

  it("prints the project inbox's template, which reads back with its sentence, kind, area and wait once filled", async () => {
    const h = createInboxHarness(); await h.inbox("project", "");
    const printed = await template(h, "project"), sentence = "Saves of `arc-config.yml` fail for anyone on Windows.";
    expect(printed.fields.map(({ field, use }) => ({ field, use }))).toEqual([{ field: "Id", use: "stamped" }, { field: "Created", use: "stamped" }, { field: "Captured by", use: "stamped" },
      { field: "Waits on", use: "optional" }, { field: "Kind", use: "optional" }, { field: "Area", use: "optional" }]);

    const values = [["short imperative title", "Save on Windows"], ["what it waits for", "`other-unit`, and then the release"], ["Fix, Improve", "Fix"], ["the part of", "Storage and sync"], ["one sentence", sentence]] as const;
    const content = printed.template.replace(/<([^>]*)>/gu, (_placeholder, asks: string) => values.find(([start]) => asks.startsWith(start))?.[1] ?? "Filled");
    expect(await routeEntry({ to: "project", content }, h.context)).toMatchObject({ state: "routed" });
    const listed = await listInbox({ list: "project" }, h.context);
    if (listed.state !== "listed" || listed.entries[0] === undefined) throw new Error("Expected the added entry");
    const [row] = listed.entries;
    expect(row).toMatchObject({ title: "Save on Windows", fields: { Kind: "Fix", Area: "Storage and sync", "Waits on": "`other-unit`, and then the release" } });
    expect(openingSentence(row.raw)).toBe(sentence);
    expect(row.raw).toContain("- _Observation:_ Filled");
  });

  it("offers in every list's template only fields that list keeps, writes no other, and names each field that a new entry is stamped with", async () => {
    const h = createInboxHarness(); await h.inbox("personal", ""); await h.inbox("project", "");
    const unit = (await h.workUnit()).reference.owner.name, errand = (await h.errand()).reference.owner.name;
    for (const { to, section, kind } of [{ to: "personal", section: "Errand", kind: "personal/inbox" }, { to: "personal", section: "Work Unit", kind: "personal/inbox" },
      { to: "project", section: undefined, kind: "project-inbox/inbox" }, { to: unit, section: undefined, kind: "work-item/inbound" }, { to: errand, section: undefined, kind: "work-item/description" }] as const) {
      const printed = await template(h, to, section), kept: readonly string[] = ["Id", ...ENTRY_CONFIGS[kind].managedFields];
      expect(printed.fields.map(({ field }) => field).filter(field => !kept.includes(field)), kind).toEqual([]);
      const written = [...printed.template.matchAll(/^- _([^:]+):_/gmu)].flatMap(([, field]) => field !== undefined && field in ENTRY_FIELD_GRAMMAR ? [field] : []);
      expect(written.filter(field => !kept.includes(field)), kind).toEqual([]);
      const added = await routeEntry({ to, ...(section === undefined ? {} : { section }), content: "### **Bare**\n\nProse\n" }, h.context);
      const { fields } = await listedEntry(h.context, to, added.state === "routed" ? added.entryId : "");
      expect(printed.fields.flatMap(({ field, use }) => use === "stamped" ? [field] : []).sort(), kind).toEqual(Object.keys(fields).sort());
    }
  });

  it("refuses an unfilled Work Unit target with its grammar and the template command; the corrected entry routes", async () => {
    const h = createInboxHarness(); await h.inbox("personal", "");
    const printed = await template(h, "personal", "Work Unit");

    const refused = await routeEntry({ to: "personal", section: "Work Unit", content: printed.template }, h.context);
    expect(refused).toMatchObject({ state: "refused", code: "invalid-input", reason: expect.stringContaining(`WU_Target takes ${ENTRY_FIELD_GRAMMAR.WU_Target}`),
      remedy: { text: expect.stringContaining("arc route --template --to personal --section \"Work Unit\"") } });
    expect(await routeEntry({ to: "personal", section: "Work Unit", content: fill(printed.template) }, h.context)).toMatchObject({ state: "routed" });
  });

  it.each([
    { field: "Remind", value: "yes" },
    { field: "Hold", value: "false" },
    { field: "WU_Target", value: "Not A Slug" },
    { field: "Created", value: "2026-12-8" },
    { field: "Id", value: "XYZ" },
  ] as const)("refuses a malformed $field with that field's grammar", async ({ field, value }) => {
    const h = createInboxHarness(); await h.inbox("personal", "");
    const content = `### **Concern**\n\n- _${field}:_ \`${value}\`\n\nProse`;
    expect(await routeEntry({ to: "personal", section: "Work Unit", content }, h.context)).toMatchObject({ state: "refused", code: "invalid-input",
      reason: `Invalid ${field} entry value: ${value} — ${field} takes ${ENTRY_FIELD_GRAMMAR[field]}.` });
  });

  it("tells the author of a malformed Hold to leave the field out, and never to set it", async () => {
    const h = createInboxHarness(); await h.inbox("personal", "");
    const refused = await routeEntry({ to: "personal", section: "Errand", content: "### **Concern**\n\n- _Hold:_ `false`\n\nProse" }, h.context);
    expect(refused).toMatchObject({ state: "refused", reason: "Invalid Hold entry value: false \u2014 Hold takes no value, because it is retired: leave the field out." });
  });

  it("refuses a personal heading without a bold title, naming the heading's shape", async () => {
    const h = createInboxHarness(); await h.inbox("personal", "");
    expect(await routeEntry({ to: "personal", section: "Errand", content: "### Plain title\n\nProse" }, h.context))
      .toMatchObject({ state: "refused", code: "invalid-input", reason: expect.stringContaining("### `[ ]` **<title>**") });
  });

  it.each([
    { name: "entry bytes", input: { content: "### **Concern**\n\nProse" } },
    { name: "a source", input: { entryId: "12345678", from: "project", expectedVersion: "v1:0000000000000000" } },
  ])("refuses a template request carrying $name", async ({ input }) => {
    const h = createInboxHarness(); await h.inbox("personal", "");
    expect(await routeEntry({ to: "personal", section: "Errand", template: true, ...input }, h.context)).toMatchObject({ state: "refused", code: "invalid-input" });
  });

  it("prints the template from the command without reading standard input", async () => {
    const h = createInboxHarness(); await h.inbox("personal", "");
    let stdout = "", exit = -1;
    await handleRoute(undefined, { to: "personal", section: "Errand", template: true }, undefined, {
      store: h.context.store, identity: "test-user", cwd: "/repo", now: h.context.now,
      readStdin: async () => { throw new Error("A template request reads no standard input"); },
      output: { stdout: (text) => { stdout += text; }, stderr: () => undefined, exit: (code) => { exit = code; } },
    });

    expect(exit).toBe(0);
    expect(JSON.parse(stdout)).toMatchObject({ mode: "route", state: "template", destination: { list: "personal", section: "Errand" } });
  });
});
