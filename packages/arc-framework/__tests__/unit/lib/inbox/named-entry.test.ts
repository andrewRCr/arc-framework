/** a named entry is found as its decider saw it, or left with a reason that says where it is now */
import { describe, expect, it } from "vitest";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { success, testProvenance, update } from "../../../helpers/store/suite-tools.js";
import { prepareErrandAdoption } from "../../../../src/lib/inbox/errand-adoption.js";
import { withoutEntry } from "../../../../src/lib/inbox/entry-text.js";
import { listInbox } from "../../../../src/lib/inbox/listing.js";
import { resolveEntryList } from "../../../../src/lib/inbox/lists.js";
import { findNamedEntry } from "../../../../src/lib/inbox/named-entry.js";
import { routeEntry } from "../../../../src/lib/inbox/route.js";
import type { InboxContext } from "../../../../src/lib/inbox/types.js";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import type { StoreRecord } from "../../../../src/lib/store/read.js";

const id = "12345678";
type Harness = ReturnType<typeof createInboxHarness>;

async function versionIn(list: string, context: InboxContext): Promise<string> {
  const listed = await listInbox({ list }, context);
  const row = listed.state === "refused" ? undefined : listed.entries.find(value => value.id === id);
  if (row === undefined) throw new Error(`Expected the entry in ${list}`);
  return row.version;
}

async function route(from: string, to: string, context: InboxContext, section?: string): Promise<void> {
  expect(await routeEntry({ entryId: id, from, to, expectedVersion: await versionIn(from, context), ...(section === undefined ? {} : { section }) }, context))
    .toMatchObject({ state: "routed" });
}

async function find(list: string, expectedVersion: string, context: InboxContext) {
  const resolved = await resolveEntryList(list, context);
  if (resolved.status === "refused") throw new Error(resolved.refusal.condition);
  return findNamedEntry({ list, id, expectedVersion }, resolved.result, context);
}

const uidOf = ({ reference: { owner } }: StoreRecord): string => owner.type === "work-item" ? owner.uid ?? "" : "";

/** list a place as a refusal's remedy says to, and expect the entry there */
async function followListing(remedy: string, context: InboxContext): Promise<void> {
  const selector = /`arc inbox ([^`<]+)`/u.exec(remedy)?.[1];
  if (selector === undefined) throw new Error(`Expected a listing to run in: ${remedy}`);
  expect(await listInbox({ list: selector }, context)).toMatchObject({ state: "listed", entries: expect.arrayContaining([expect.objectContaining({ id })]) });
}

async function startErrand(h: Harness): Promise<StoreRecord> {
  const errand = await h.errand("fix");
  const adoption = await prepareErrandAdoption({ slug: errand.reference.owner.name, from: `personal:${id}` }, h.context);
  if (adoption.status === "refused") throw new Error(adoption.refusal.condition);
  success(await h.context.store.batch({ writes: adoption.result.writes, provenance: { verb: "errand-open", lifecycleAction: "update" } }));
  return errand;
}

it("gives the entry's row at the version its decider saw, and otherwise the version it has now", async () => {
  const h = createInboxHarness(), saved = await h.inbox("personal", [entry("87654321", "Another"), entry()].join("\n\n"));
  const seen = await versionIn("personal", h.context);
  expect(await find("personal", seen, h.context)).toMatchObject({ status: "ok", result: { id, title: "Concern", version: seen } });
  success(await h.context.store.write(update(h.fixture, saved, saved.content.replaceAll("Prose", "Edited"))));
  const found = await find("personal", seen, h.context);
  expect(found).toMatchObject({ status: "refused", refusal: { code: "changed-entry", foundVersion: await versionIn("personal", h.context) } });
  if (found.status === "ok") throw new Error("Expected a refusal");
  await followListing(found.refusal.remedy.text, h.context);
  expect(await find("personal", found.refusal.foundVersion ?? "", h.context)).toMatchObject({ status: "ok" });
});

it("leaves an entry with an open conflict, whichever version is named", async () => {
  const h = createInboxHarness(), saved = await h.inbox("personal"), seen = await versionIn("personal", h.context);
  for (const prose of ["First", "Second"]) success(await h.context.store.write(update(h.fixture, saved, saved.content.replace("Prose", prose))));
  for (const version of [seen, await versionIn("personal", h.context)]) {
    expect(await find("personal", version, h.context)).toMatchObject({ status: "refused", refusal: { code: "entry-conflicted" } });
  }
});

describe("an entry that has left the list", () => {
  it("is named in the design unit's list that its receipt records, by the unit's present name", async () => {
    const h = createInboxHarness(); await h.inbox("personal");
    const unit = await h.workUnit(), seen = await versionIn("personal", h.context);
    await route("personal", unit.reference.owner.name, h.context);
    const found = await find("personal", seen, h.context);
    expect(found).toMatchObject({ status: "refused", refusal: { code: "entry-gone", home: { list: uidOf(unit), section: "Inbound" },
      condition: expect.stringContaining(`moved to ${unit.reference.owner.name}`) } });
    if (found.status === "refused") await followListing(found.refusal.remedy.text, h.context);
  });

  it("is named in either inbox, but another person's is theirs to list", async () => {
    const h = createInboxHarness(); await h.inbox("personal");
    const seen = await versionIn("personal", h.context), jane = { ...h.context, identity: "jane" };
    await route("personal", "project", h.context);
    const moved = await find("personal", seen, h.context);
    expect(moved).toMatchObject({ refusal: { code: "entry-gone", home: { list: "project" }, condition: expect.stringContaining("the project inbox") } });
    if (moved.status === "refused") await followListing(moved.refusal.remedy.text, h.context);
    const inProject = await versionIn("project", h.context);
    h.fixture.identity("jane");
    await route("project", "personal", jane, "Errand");
    h.fixture.identity("test-user");
    expect(await find("project", inProject, h.context)).toMatchObject({ refusal: { code: "entry-gone", home: { list: "personal", identity: "jane" },
      condition: expect.stringContaining("the personal inbox of jane"), remedy: { text: expect.stringMatching(/ask jane/u) } } });
  });

  it.each(["deleted by hand", "deleted after a move brought it here", "moved between two units' lists"])("has no known home when it was %s", async how => {
    const h = createInboxHarness(), saved = await h.inbox("personal");
    let list = "personal", record = saved;
    if (how !== "deleted by hand") {
      const unit = await h.workUnit();
      list = unit.reference.owner.name;
      await route("personal", list, h.context);
      const resolved = await resolveEntryList(list, h.context);
      if (resolved.status === "refused" || resolved.result.saved === null) throw new Error("Expected the unit's list");
      record = resolved.result.saved;
    }
    const seen = await versionIn(list, h.context);
    if (how === "moved between two units' lists") await route(list, (await h.workUnit("other")).reference.owner.name, h.context);
    else success(await h.context.store.write(update(h.fixture, record, withoutEntry(record.content, list === "personal" ? "personal/inbox" : "work-item/inbound", id))));
    const found = await find(list, seen, h.context);
    expect(found).toMatchObject({ refusal: { code: "entry-gone", condition: expect.stringContaining("not known") } });
    expect(found.status === "refused" && "home" in found.refusal).toBe(false);
  });

  it("is held while the Errand it started is open, and gone with it once that has ended", async () => {
    const h = createInboxHarness(); await h.inbox("personal");
    const seen = await versionIn("personal", h.context), errand = await startErrand(h);
    expect(await find("personal", seen, h.context)).toMatchObject({ refusal: { code: "entry-held", errand: errand.reference.owner.name,
      condition: expect.stringContaining("owned by test-user") } });
    const open = success(await h.context.store.read({ reference: errand.reference }));
    success(await h.context.store.write({ ...update(h.fixture, open, open.content), placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") } }));
    const ended = await find("personal", seen, h.context);
    expect(ended).toMatchObject({ refusal: { code: "entry-gone", home: { list: uidOf(errand) }, remedy: { text: expect.stringContaining("has ended") } } });
    // the place it names still lists the entry, which finished with its Errand
    expect(await listInbox({ list: uidOf(errand) }, h.context)).toMatchObject({ entries: [expect.objectContaining({ id })] });
  });

  it("is still named in a unit that has since been retired", async () => {
    const h = createInboxHarness(); await h.inbox("personal");
    const unit = await h.workUnit(), seen = await versionIn("personal", h.context);
    await route("personal", unit.reference.owner.name, h.context);
    const primary = success(await h.context.store.read({ reference: unit.reference }));
    success(await h.context.store.write({ action: "remove", reference: primary.reference, expected: primary.version, provenance: testProvenance }));
    expect(await find("personal", seen, h.context)).toMatchObject({ refusal: { code: "entry-gone", home: { list: uidOf(unit) } } });
  });
});
