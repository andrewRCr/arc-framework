/** each reason an entry is left names its code, the entry, and something its caller can do that then works */
import { expect, it } from "vitest";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { seed, success, update } from "../../../helpers/store/suite-tools.js";
import { changedEntry, entryGone, entryHeld, entryInFlight, entryMoved, entryQueued, keptGone, type EntryPlace, type LeftVerdict } from "../../../../src/lib/inbox/left-entry.js";
import { listInbox } from "../../../../src/lib/inbox/listing.js";
import { routeEntry } from "../../../../src/lib/inbox/route.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { RemedySchema } from "../../../../src/lib/store/refusal.js";

const named = { list: "personal", id: "12345678" }, version = "v1:0123456789abcdef";
const alpha: EntryPlace = { coordinate: { list: "11111111-2222-4333-8444-555555555555", section: "Inbound" }, label: "alpha", selector: "11111111-2222-4333-8444-555555555555" };
const jane: EntryPlace = { coordinate: { list: "personal", identity: "jane" }, label: "the personal inbox of jane", selector: null };

it.each<[string, LeftVerdict, object]>([
  ["changed-entry", changedEntry(named, version), { foundVersion: version }],
  ["entry-gone", entryGone(named, alpha), { home: alpha.coordinate }],
  ["entry-gone", entryGone(named, jane), { home: jane.coordinate }],
  ["entry-gone", entryGone(named, null), {}],
  ["entry-held", entryHeld(named, { slug: "fix", owner: "jane" }), { errand: "fix" }],
  ["entry-in-flight", entryInFlight(named, "fix"), { errand: "fix" }],
  ["entry-queued", entryQueued(named), {}],
  ["entry-moved", entryMoved({ ...named, version }, alpha, true), { home: alpha.coordinate }],
  ["entry-moved", entryMoved({ ...named, version }, jane, false), { home: jane.coordinate }],
])("gives %s with its reason, a remedy, and only what it found", (code, { refusal }, found) => {
  const { condition, remedy, ...rest } = refusal;
  expect(rest).toEqual({ code, ...found });
  expect(condition).toContain("personal:12345678");
  expect(RemedySchema.parse(remedy)).toEqual(remedy);
});

it("says why the entry that was to stay is gone, and passes on where it went or the Errand that holds it", () => {
  const { refusal: moved } = entryGone(named, alpha), { refusal: held } = entryHeld(named, { slug: "fix", owner: null });
  expect(keptGone(named, moved)).toMatchObject({ refusal: { code: "kept-gone", condition: expect.stringContaining(moved.condition), home: alpha.coordinate } });
  expect(keptGone(named, held)).toMatchObject({ refusal: { code: "kept-gone", errand: "fix" } });
  const together = keptGone(named, null).refusal;
  expect(together).toMatchObject({ code: "kept-gone", condition: expect.stringContaining("same request") });
  expect(together).not.toHaveProperty("home");
});

/** run the `arc route` command that a remedy prints */
async function followRoute(text: string, h: ReturnType<typeof createInboxHarness>) {
  const [, entryId, from, expectedVersion, to] = /`arc route (\S+) --from (\S+) --expected-version (\S+) --to (\S+)`/u.exec(text) ?? [];
  if (to === undefined) throw new Error(`Expected a route to run in: ${text}`);
  return routeEntry({ entryId, from, expectedVersion, to }, h.context);
}

it.each(["a design unit", "an open Errand"] as const)("carries an edit that came back into %s by the command its remedy prints", async where => {
  const h = createInboxHarness(), errand = where === "an open Errand";
  const inbox = await h.inbox("personal"), home = errand ? await h.errand("fix") : await h.workUnit();
  const before = await listInbox({ list: "personal" }, h.context);
  if (before.state === "refused" || before.entries[0] === undefined) throw new Error("Expected the entry");
  expect(await routeEntry({ entryId: named.id, from: "personal", expectedVersion: before.entries[0].version, to: home.reference.owner.name }, h.context)).toMatchObject({ state: "routed" });
  const left = success(await h.context.store.read({ reference: inbox.reference }));
  success(await h.context.store.write(update(h.fixture, left, inbox.content.replace("Prose", "Late edit"))));
  const after = await listInbox({ list: "personal" }, h.context);
  if (after.state === "refused" || after.entries[0]?.survivor === undefined) throw new Error("Expected the entry back");
  const { version: returned, survivor } = after.entries[0], { list: selector } = survivor.home;
  const { refusal } = errand ? entryHeld(named, { slug: home.reference.owner.name, owner: "test-user" }, { version: returned, to: selector })
    : entryMoved({ ...named, version: returned }, { coordinate: survivor.home, label: home.reference.owner.name, selector }, true);
  expect(await followRoute(refusal.remedy.text, h)).toMatchObject({ state: "routed", carried: errand ? "cited" : "replaced" });
  expect(await listInbox({ list: "personal" }, h.context)).toMatchObject({ entries: [] });
  expect(JSON.stringify(await listInbox({ list: selector }, h.context))).toContain("Late edit");
});

it("keeps an edit that came back as a new entry, by the steps of a remedy with no copy to carry it to", async () => {
  const h = createInboxHarness(), unit = await h.workUnit();
  await seed(h.fixture, recordReferences["work-item/inbound"](unit.reference.owner), `## Inbound\n\n${entry(named.id, "Moved on")}\n`);
  const { text } = entryMoved({ ...named, version }, jane, false).refusal.remedy;
  expect(text).toMatch(/without its `_Id:_` line, on standard input to `arc route --to <destination>`/u);
  const added = await routeEntry({ to: unit.reference.owner.name, content: entry(named.id, "Late edit").replace(/- _Id:_ .*\n/u, "") }, h.context);
  expect(added).toMatchObject({ state: "routed" });
  expect(added.state === "routed" ? added.entryId : named.id).not.toBe(named.id);
});
