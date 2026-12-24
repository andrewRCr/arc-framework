/** `arc inbox project` at the command's boundary: its JSON and the settings it takes */
import { expect, it } from "vitest";
import { handleInbox, type InboxOptions } from "../../../src/handlers/inbox.js";
import { InboxResultSchema, type InboxContext } from "../../../src/lib/inbox/types.js";
import { createInboxHarness, entry } from "../../helpers/inbox-harness.js";
import { parseInboxListing } from "../../helpers/inbox-listing.js";
import { configuredCheckout } from "../../helpers/inbox-settings.js";
import { assertSchemaAccepts } from "../../helpers/schema-assertion.js";

const A = "aaaaaaaa";

async function run(context: InboxContext, options: InboxOptions = {}, config?: string, list = "project") {
  let stdout = "", stderr = "", exit = -1;
  const { root } = await configuredCheckout(config);
  await handleInbox(list, options, undefined, { store: context.store, cwd: root, identity: context.identity, now: context.now,
    output: { stdout: value => { stdout += value; }, stderr: value => { stderr += value; }, exit: code => { exit = code; } } });
  return { stdout, stderr, exit };
}

it.each([["inbox.review_after_days: 31\n", true], ["inbox.review_after_days: 32\n", false], [undefined, false]])("judges what is due by the project's review period, set as %j", async (config, due) => {
  const h = createInboxHarness(); await h.inbox("project", entry(A));
  const { stdout, exit } = await run(h.context, { json: true }, config);
  expect(exit).toBe(0);
  expect(parseInboxListing("project", JSON.parse(stdout))).toMatchObject({ state: "listed", entries: [{ id: A, status: "ready", ageDays: 31, due, opening: "Prose" }] });
});

it("leaves the personal inbox's JSON as it was", async () => {
  const h = createInboxHarness(); await h.inbox("personal", entry(A));
  const result = assertSchemaAccepts(InboxResultSchema, JSON.parse((await run(h.context, { json: true }, undefined, "personal")).stdout));
  expect(result).toMatchObject({ state: "listed", list: "personal" });
  expect(Object.keys(result.state === "refused" ? {} : result.entries[0] ?? {}).sort()).toEqual(["fields", "held", "id", "raw", "section", "sourceVersion", "title", "version"]);
});

it("refuses a target for the project inbox, as before", async () => {
  const h = createInboxHarness(); await h.inbox("project", entry(A));
  const { stdout, exit } = await run(h.context, { json: true, target: "example" });
  expect(exit).toBe(1);
  expect(JSON.parse(stdout)).toMatchObject({ mode: "inbox", list: "project", state: "refused", code: "invalid-input", remedy: { text: "Use arc inbox personal --target <slug>." } });
});
