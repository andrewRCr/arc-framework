/** both kinds of split in a real repository, beside a session that changes the project's order meanwhile */
import { expect, it } from "vitest";
import { createRefStore } from "../../src/lib/store/create.js";
import { entryText } from "../helpers/direction-document.js";
import { savedDirection, saveDirection } from "../helpers/direction-states.js";
import { actBefore, identifyProject } from "../helpers/store/direction-acts.js";
import { nameFixture, split, splitFixture } from "../helpers/store/direction-names.js";

const NAMED = entryText("a0000001", "Named", ["first", "origin", "last"]), LATER = entryText("a0000002", "Later", ["origin"]), TIMEOUT_MS = 60_000;

it("puts in each unit that the origin's work went to, an existing one too, and none that the map sends nothing", async () => {
  const h = await splitFixture(async ({ store }) => { await identifyProject(store); await saveDirection(store, () => NAMED); });
  expect(await savedDirection(h.store)).toBe(NAMED.replace("`origin`", "`member-a`, `member-b`, `home`"));
}, TIMEOUT_MS);

it.each([["execute", "`member-a`, `member-b`"], ["extract", "`origin`, `member-a`"]] as const)("decides again over what another session wrote between its look at the document and its write: %s", async (kind, names) => {
  const h = await nameFixture(kind === "extract");
  await identifyProject(h.store);
  await saveDirection(h.store, () => NAMED);
  const raced = actBefore(h.store, (operation, { kinds }) => operation === "batch" && kinds.includes("project-vector/direction"),
    () => saveDirection(createRefStore(h.ports), text => `${text.replace("### Named", "### Named again")}${LATER}`));
  h.ctx.executor.store = raced.store;
  await split(h, kind);
  expect(raced.ran()).toBe(true);
  expect(await savedDirection(h.store)).toBe(`${NAMED.replace("### Named", "### Named again")}${LATER}`.replaceAll("`origin`", names));
}, TIMEOUT_MS);
