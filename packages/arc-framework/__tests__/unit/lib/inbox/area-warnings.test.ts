/** a write that names an area the project does not list lands, and warns with the list */
import { expect, it } from "vitest";
import { editEntries } from "../../../../src/lib/inbox/edit.js";
import { routeEntries, routeEntry } from "../../../../src/lib/inbox/route.js";
import { splitEntry } from "../../../../src/lib/inbox/split.js";
import type { InboxContext } from "../../../../src/lib/inbox/types.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { configuredCheckout } from "../../../helpers/inbox-settings.js";
import { editOf } from "../../../helpers/entry-in-place.js";
import { listed, listedEntry, moveOf, moveRequest } from "../../../helpers/inbox-route.js";

const A = "aaaaaaaa", B = "bbbbbbbb";
const LISTED = "inbox.areas: [Tests and CI, Review]\n";
const NEW = "### `[ ]` **New**\n\nProse.\n", withArea = (area: string, title = "New", between = " "): string => `### \`[ ]\` **${title}**\n\n- _Area:_${between}\`${area}\`\n\nProse.\n`;

async function project(config?: string): Promise<InboxContext> {
  const h = createInboxHarness();
  await h.inbox("personal", `${entry(A)}\n\n${entry(B, "Other")}`); await h.inbox("project", entry("cccccccc", "Shared"));
  return { ...h.context, checkout: await configuredCheckout(config) };
}
const warned = (...areas: string[]) => [{ code: "area-not-listed", reason: `${areas.join(" and ")} ${areas.length === 1 ? "is" : "are"} not on the project's list of areas, and the write landed. `
  + "inbox.areas in arc-config.yml lists: Tests and CI, Review." }];

it.each<{ write: string; run: (context: InboxContext, area: string) => Promise<unknown> }>([
  { write: "an insertion's option", run: (context, area) => routeEntry({ to: "project", content: NEW, options: { area } }, context) },
  { write: "an insertion's own text", run: (context, area) => routeEntry({ to: "project", content: withArea(area) }, context) },
  { write: "an insertion that wraps it onto the next line", run: (context, area) => routeEntry({ to: "project", content: withArea(area, "New", "\n  ") }, context) },
  { write: "a move", run: async (context, area) => routeEntry(await moveRequest(context, "personal", A, "project", { options: { area } }), context) },
  { write: "a move in a set", run: async (context, area) => routeEntries([await moveOf(context, "personal", A, "project", { options: { area } }), await moveOf(context, "personal", B, "project")], context) },
  { write: "an edit", run: async (context, area) => editEntries([await editOf(context, "project", "cccccccc", { area })], context) },
  { write: "a split", run: async (context, area) => splitEntry({ list: "project", id: "cccccccc", expectedVersion: (await listedEntry(context, "project", "cccccccc")).version,
    parts: `${withArea(area, "One")}\n${withArea("Review", "Two")}` }, context) },
  { write: "a split whose parts wrap theirs", run: async (context, area) => splitEntry({ list: "project", id: "cccccccc", expectedVersion: (await listedEntry(context, "project", "cccccccc")).version,
    parts: `${withArea("Review", "One", "\n  ")}\n${withArea(area, "Two", "\n  ")}` }, context) },
])("warns with the list for $write, once it landed", async ({ run }) => {
  const context = await project(LISTED);
  expect(await run(context, "Storage")).toMatchObject({ warnings: warned("Storage") });
  expect((await listed(context, "project")).map(({ fields }) => fields.Area)).toContain("Storage");
  expect(await run(await project(LISTED), "Tests and CI")).not.toHaveProperty("warnings");
});

it("names each unlisted area once for a set, and none of an entry that was left", async () => {
  const context = await project(LISTED), edits = [await editOf(context, "personal", A, { area: "Storage" }), await editOf(context, "project", "cccccccc", { area: "storage" }),
    { ...await editOf(context, "personal", B, { area: "Docs" }), expectedVersion: `v1:${"0".repeat(16)}` }];
  expect(await editEntries(edits, context)).toMatchObject({ entries: [{ outcome: "edited" }, { outcome: "edited" }, { outcome: "left" }], warnings: warned("Storage", "storage") });
});

it.each([["no configuration", undefined], ["no value", "inbox.areas:\n"], ["an empty list", "inbox.areas: []\n"]])("warns of nothing with %s", async (_case, config) => {
  expect(await routeEntry({ to: "project", content: withArea("Storage") }, await project(config))).not.toHaveProperty("warnings");
});

it("says how to write a list that cannot be read, and only when the write names an area", async () => {
  const context = await project("inbox.areas: Tests and CI, Review\n");
  expect(await routeEntry({ to: "project", content: withArea("Storage") }, context)).toMatchObject({ state: "routed", warnings: [{ code: "areas-unreadable",
    reason: expect.stringMatching(/'Tests and CI, Review'.*Write it as names in brackets with a comma between them.*\[Tests and CI, Review\], or \[\] for none\./u) }] });
  expect(await routeEntry({ to: "project", content: NEW }, context)).not.toHaveProperty("warnings");
});
