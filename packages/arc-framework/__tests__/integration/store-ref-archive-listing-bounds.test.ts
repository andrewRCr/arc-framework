/** a listing loads from finished items only what it lists, and reports damage only in what it loads */
import { describe, expect, it } from "vitest";
import { ArchiveQuarterSchema, SlugSchema } from "../../src/lib/kernel/index.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { RecordReferenceSchema, recordReferences, type ListInput, type RecordReference, type Store, type StoreRecord } from "../../src/lib/store/index.js";
import { familyOf } from "../../src/lib/store/catalog.js";
import { readProjectionInventory } from "../../src/lib/store/projection/inventory.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { createRefFixture, type RefConformanceFixture } from "../helpers/store/ref-fixture.js";
import { capturedEntries } from "../helpers/store/ref-fixture-plant.js";
import { plantRef, removeLooseObject } from "../helpers/store/ref-plant.js";
import { seed, success, update } from "../helpers/store/suite-tools.js";

const quarter = ArchiveQuarterSchema.parse("2026-q4"), archive = `refs/arc/archive/${quarter}`;
type Fixture = RefConformanceFixture;

const evidenceOf = (owner: RecordReference["owner"]) => RecordReferenceSchema.parse({ owner, kind: "review/evidence", key: "proof" });

/** the stored content of an open conflict over one record */
function conflictOver(record: RecordReference): string {
  const side = (actor: string) => ({ content: `${actor}\n`, label: { actor, time: "2026-12-30T12:00:00.000Z" } });
  return JSON.stringify({ record, base: "", current: side("one"), incoming: side("two"), location: { kind: "hunk", start: 0, end: 0 },
    baseVersion: null, currentLines: 1, incomingLines: 1 });
}

/** finish one item of the kind, with notes, a companion and a review record beside its own record when it is a work item */
async function finish(f: Fixture, kind: "work-item/meta" | "work-item/record" | "cohort/document", name: string): Promise<StoreRecord> {
  const active = await seed(f, f.reference(kind, name));
  const { owner } = active.reference;
  if (kind !== "cohort/document") for (const beside of [{ kind: "work-item/notes" }, { kind: "work-item/companion", key: "large.md" }]) {
    await seed(f, RecordReferenceSchema.parse({ ...beside, owner }), `Prose of ${name}, ${beside.kind}.\n`);
  }
  if (kind !== "cohort/document") await seed(f, evidenceOf(owner), JSON.stringify({ reviewed: name }));
  success(await f.store.write({ ...update(f, active), placement: { kind: "completed", quarter } }));
  return success(await f.store.read({ reference: active.reference }));
}

/** every finished item's files, by the name each has inside its folder */
async function archivedFiles(f: Fixture): Promise<{ oid: string; name: string }[]> {
  return (await capturedEntries(f, archive)).flatMap((entry) => "oid" in entry
    ? [{ oid: entry.oid, name: entry.path.slice(entry.path.indexOf("/") + 1) }] : []);
}

/** put one file in a finished item's folder, or replace the one there, and name the folder; a lost file's content is deleted */
async function plantBeside(f: Fixture, item: StoreRecord, file: { path: string; content: string }, lost: boolean): Promise<string> {
  const entries = await capturedEntries(f, archive), own = `/${expandStoredPath(item.reference).path}`;
  const folder = entries.map(({ path }) => path).find((path) => path.endsWith(own))?.slice(0, 1 - own.length);
  if (!folder) throw new Error("The finished item has no archive folder");
  const scope = f.gitDir ? [`--git-dir=${f.gitDir}`] : [], path = `${folder}${file.path}`;
  const parent = (await f.ports.exec("git", [...scope, "rev-parse", archive])).stdout.trim();
  const { blobs } = await plantRef(f.root, archive, [...entries.filter((entry) => entry.path !== path), { path, content: file.content }],
    { parents: [parent], gitDir: f.gitDir });
  const blob = blobs.get(path);
  if (lost && blob) await removeLooseObject(f.root, blob, f.gitDir);
  return folder;
}

async function loadedBy(f: Fixture, read: ListInput | ((store: Store) => Promise<unknown>)): Promise<string[]> {
  const files = await archivedFiles(f), asked = new Set<string>();
  const store = createRefStore({ ...f.ports, rawExec: async (...args) => {
    if (args[0].includes("--batch") && args[1]?.input) {
      for (const query of new TextDecoder().decode(args[1].input).trim().split("\n")) asked.add(query);
    }
    return f.ports.rawExec(...args);
  } });
  if (typeof read === "function") await read(store); else success(await store.list(read));
  return files.filter(({ oid }) => asked.has(oid)).map(({ name }) => name).sort();
}

describe.each(["default", "separate"] as const)("listing finished items in %s layout", (layout) => {
  it.each([
    ["work-item/meta", /^meta-/u], ["work-item/record", /^errand-/u], ["work-item/notes", /^notes-/u], ["cohort/document", /^cohort-/u],
    ["review/evidence", /^review\/evidence-/u],
  ] as const)("loads only folder metadata and the %s of each", async (kind, listed) => {
    const f = await createRefFixture({}, layout);
    for (const name of ["first", "second"]) {
      await finish(f, "work-item/meta", `${name}-unit`);
      await finish(f, "work-item/record", `${name}-errand`);
      await finish(f, "cohort/document", `${name}-cohort`);
    }
    const names = (await archivedFiles(f)).map(({ name }) => name);
    const expected = names.filter((name) => /^metadata-[0-9a-f-]{36}\.json$/u.test(name) || listed.test(name)).sort();
    expect(names.filter((name) => listed.test(name)).length).toBeGreaterThanOrEqual(2);

    expect(await loadedBy(f, { family: familyOf(kind), kind })).toEqual(expected);
  });

  it.each(["work-item/meta", "work-item/record"] as const)("loads only folder metadata for active items of %s", async (kind) => {
    const f = await createRefFixture({}, layout);
    await finish(f, kind, "finished");
    const active = await seed(f, f.reference(kind, "active"));
    const input: ListInput = { family: "work-item", kind, filter: { locations: ["active"] } };

    expect(await loadedBy(f, input)).toEqual([expect.stringMatching(/^metadata-/u)]);
    expect(success(await f.store.list(input))).toMatchObject({ status: "complete", missed: false, diagnostics: [], records: [active] });
  });

  it("reports a damaged finished record only to a listing that includes it", async () => {
    const f = await createRefFixture({}, layout);
    const finished = await finish(f, "work-item/meta", "finished"), active = await seed(f, f.reference("work-item/meta", "active"));
    await plantBeside(f, finished, { path: expandStoredPath(finished.reference).path, content: "Lost.\n" }, true);
    const list = async (locations?: ("active" | "completed")[]) => success(await f.store.list({ family: "work-item",
      kind: "work-item/meta", ...(locations === undefined ? {} : { filter: { locations } }) }));

    const damaged = { missed: true, diagnostics: [{ kind: "unreadable", condition: "The stored blob is not available locally" }] };
    expect(await list(["active"])).toMatchObject({ status: "complete", missed: false, diagnostics: [], records: [active] });
    expect(await list(["completed"])).toMatchObject({ status: "complete", ...damaged, records: [] });
    expect(await list()).toMatchObject({ status: "complete", ...damaged, records: [active] });
  });

  const unmapped = "review/unmapped-entry";
  it.each([
    { damage: "a path that names no record", path: unmapped, content: "No kind lives here.\n", reported: {
      kind: "malformed", condition: "The stored path does not name an admitted record",
      remedy: (key: string) => `If a newer ARC build wrote ${key}, update this checkout's ARC CLI and retry. `
        + "If the record is damaged, restore a valid version and retry.",
    } },
    { damage: "a missing file at such a path", path: unmapped, content: null, reported: {
      kind: "unreadable", condition: "The stored blob is not available locally",
      remedy: (key: string) => key,
    } },
  ] as const)("reports $damage beside a finished item's listed record", async ({ path, content, reported }) => {
    const f = await createRefFixture({}, layout);
    const healthy = await finish(f, "work-item/meta", "healthy"), damaged = await finish(f, "work-item/meta", "damaged");
    const folder = await plantBeside(f, damaged, { path, content: content ?? "Lost.\n" }, content === null);

    const listed = success(await f.store.list({ family: "work-item", kind: "work-item/meta" }));

    const key = `${archive}:${folder}${path}`;
    expect(listed).toMatchObject({ status: "complete", missed: true, diagnostics: [
      { key, kind: reported.kind, condition: reported.condition, remedy: { text: expect.stringContaining(reported.remedy(key)) } },
    ] });
    if (listed.status !== "complete") throw new Error("The listing is incomplete");
    const names = listed.records.map(({ reference }) => reference.owner.name);
    expect(names.sort()).toEqual([damaged, healthy].map(({ reference }) => reference.owner.name).sort());
  });

  it.each([
    { family: "work-item", kind: "work-item/meta", folder: "conflicts" }, { family: "review", kind: "review/evidence", folder: "review/conflicts" },
  ] as const)("lists a finished item's $kind with the conflicts beside it", async ({ family, kind, folder }) => {
    const f = await createRefFixture({}, layout);
    const item = await finish(f, "work-item/meta", "clashed"), { owner } = item.reference;
    const reference = kind === "work-item/meta" ? item.reference : evidenceOf(owner), path = `${folder}/open.json`;
    const listWith = async (content: string, lost = false) => {
      await plantBeside(f, item, { path, content }, lost);
      return success(await f.store.list({ family, kind }));
    };
    const refused = (condition: string) => ({ status: "complete", missed: true, records: [], diagnostics: [{ kind: "unreadable", condition }] });

    expect(await listWith(conflictOver(reference))).toMatchObject({ status: "complete", missed: false, diagnostics: [],
      records: [{ reference, conflicts: [{ owner, kind: `${family}/conflict-record`, key: "open" }] }] });
    expect(await listWith("broken")).toMatchObject(refused(`The sibling conflict at ${path} cannot be decoded; its target and the record's `
      + "conflict set cannot be established."));
    expect(await listWith("Lost.\n", true)).toMatchObject(refused(`The sibling conflict evidence at ${path} is unavailable; the record's `
      + "conflict set cannot be established."));
  });

  it("leaves a finished item's conflicts unread where it has no record of the listed kind", async () => {
    const f = await createRefFixture({}, layout);
    const item = await finish(f, "work-item/meta", "clashed");
    await plantBeside(f, item, { path: "conflicts/open.json", content: conflictOver(item.reference) }, false);

    expect(await loadedBy(f, { family: "work-item", kind: "work-item/spec" })).toEqual([expect.stringMatching(/^metadata-/u)]);
    expect(await loadedBy(f, { family: "work-item", kind: "work-item/meta" })).toContain("conflicts/open.json");
  });

  it("lists a finished item whose other files are missing", async () => {
    const f = await createRefFixture({}, layout);
    const item = await finish(f, "work-item/meta", "partial");
    await plantBeside(f, item, { path: expandStoredPath(recordReferences["work-item/notes"](item.reference.owner)).path, content: "Lost.\n" }, true);

    expect(success(await f.store.list({ family: "work-item", kind: "work-item/meta" })))
      .toMatchObject({ status: "complete", missed: false, diagnostics: [], records: [item] });
    expect(success(await f.store.list({ family: "work-item", kind: "work-item/notes" })))
      .toMatchObject({ status: "complete", missed: true, diagnostics: [{ kind: "unreadable" }], records: [] });
  });
});

const isMetadata = (name: string): boolean => /^metadata-[0-9a-f-]{36}\.json$/u.test(name);
const savedAt = async (f: Fixture) => success(await f.store.version());

describe("listing finished items at a saved state", () => {
  it.each([["work-item/meta", /^meta-/u], ["work-item/notes", /^notes-/u], ["cohort/document", /^cohort-/u]] as const)(
    "loads only folder metadata and the %s of each", async (kind, listed) => {
      const f = await createRefFixture({}, "default");
      for (const name of ["first", "second"]) {
        await finish(f, "work-item/meta", `${name}-unit`);
        await finish(f, "cohort/document", `${name}-cohort`);
      }
      const input: ListInput = { family: familyOf(kind), kind, asOf: await savedAt(f) };
      const expected = (await archivedFiles(f)).map(({ name }) => name).filter(name => isMetadata(name) || listed.test(name)).sort();
      expect(expected.filter(name => listed.test(name)).length).toBe(2);

      expect(await loadedBy(f, input)).toEqual(expected);
      expect(success(await f.store.list(input))).toMatchObject({ status: "complete", missed: false, records: [expect.anything(), expect.anything()] });
    });

  it("loads only folder metadata for active items, and reports a damaged finished one only to a listing that includes it", async () => {
    const f = await createRefFixture({}, "separate");
    const finished = await finish(f, "work-item/meta", "finished"), active = await seed(f, f.reference("work-item/meta", "active"));
    await plantBeside(f, finished, { path: expandStoredPath(finished.reference).path, content: "Lost.\n" }, true);
    const asOf = await savedAt(f);
    const input = (locations: ("active" | "completed")[]): ListInput => ({ family: "work-item", kind: "work-item/meta", filter: { locations }, asOf });

    expect(await loadedBy(f, input(["active"]))).toEqual([expect.stringMatching(/^metadata-/u)]);
    expect(success(await f.store.list(input(["active"])))).toMatchObject({ status: "complete", missed: false, diagnostics: [], records: [active] });
    expect(success(await f.store.list(input(["completed"])))).toMatchObject({ status: "complete", missed: true, records: [],
      diagnostics: [{ kind: "unreadable", remedy: { text: expect.stringContaining("retry this saved state") } }] });
  });

  it("refuses a listing of a saved state whose archive can't be read", async () => {
    const f = await createRefFixture({}, "default");
    await finish(f, "work-item/meta", "finished");
    const asOf = await savedAt(f), scope = f.gitDir ? [`--git-dir=${f.gitDir}`] : [];
    await removeLooseObject(f.root, (await f.ports.exec("git", [...scope, "rev-parse", `${archive}^{tree}`])).stdout.trim(), f.gitDir);

    expect(await f.store.list({ family: "work-item", kind: "work-item/meta", asOf })).toMatchObject({ status: "refused",
      refusal: { condition: expect.stringContaining(archive), stateVersion: asOf } });
  });
});

describe("laying every file from a saved state", () => {
  const unlaid = [{ kind: "work-item/autonomy-log", content: "# Autonomy Log\n\n## Log\n" }, { kind: "work-item/autonomy-grant", content: "{}" }] as const;

  it("loads no finished record that a checkout never lays, and still reads one on request", async () => {
    const f = await createRefFixture({}, "default");
    const active = await seed(f, f.reference("work-item/meta", "design")), { owner } = active.reference;
    const [log] = await Promise.all(unlaid.map(async ({ kind, content }) => seed(f, RecordReferenceSchema.parse({ owner, kind }), content)));
    await seed(f, evidenceOf(owner), JSON.stringify({ reviewed: "design" }));
    await seed(f, recordReferences["work-item/notes"](owner), "Notes.\n");
    success(await f.store.write({ ...update(f, active), placement: { kind: "completed", quarter } }));
    const version = await savedAt(f), names = (await archivedFiles(f)).map(({ name }) => name);
    expect(names).toEqual(expect.arrayContaining([expect.stringMatching(/^autonomy-log-/u), expect.stringMatching(/^autonomy-grant-/u),
      expect.stringMatching(/^review\/evidence-/u)]));

    const inventory = (store: Store) => readProjectionInventory(store, SlugSchema.parse("andrew"), version);
    expect(await loadedBy(f, inventory)).toEqual(names.filter(name => isMetadata(name) || /^(?:meta|notes)-/u.test(name)).sort());

    const laid = await inventory(f.store);
    expect(laid.diagnostics).toEqual([]);
    expect(laid.records.map(({ reference }) => reference.kind).sort()).toEqual(["work-item/meta", "work-item/notes"]);
    if (!log) throw new Error("The log was not stored");
    expect(success(await laid.source.read({ reference: log.reference }))).toMatchObject({ content: log.content });
    expect(success(await laid.source.list({ family: "work-item", kind: "work-item/autonomy-log" }))).toMatchObject({ status: "complete",
      records: [{ reference: log.reference }] });
    expect(success(await laid.source.list({ family: "work-item" }))).toMatchObject({ status: "complete",
      records: expect.arrayContaining([expect.objectContaining({ reference: log.reference })]) });
  });

  it("loads no finished cohort where only live ones are laid, and still reads one on request", async () => {
    const f = await createRefFixture({}, "default");
    const live = await seed(f, f.reference("cohort/document", "live")), finished = await finish(f, "cohort/document", "finished");
    const version = await savedAt(f);
    const inventory = (store: Store) => readProjectionInventory(store, SlugSchema.parse("andrew"), version, { includeCompleted: false });

    expect(await loadedBy(f, inventory)).toEqual([expect.stringMatching(/^metadata-/u)]);
    const laid = await inventory(f.store);
    expect(laid.diagnostics).toEqual([]);
    expect(laid.records.map(({ reference }) => reference)).toEqual([live.reference]);
    expect(success(await laid.source.read({ reference: finished.reference }))).toMatchObject({ reference: finished.reference });
    const listed = success(await laid.source.list({ family: "cohort" }));
    expect(listed.status === "complete" && listed.records.map(({ reference }) => reference.owner.name).sort())
      .toEqual([finished, live].map(({ reference }) => reference.owner.name));
  });

  it("answers a request for a finished item it left out from its own saved state", async () => {
    const f = await createRefFixture({}, "default");
    const { owner } = (await finish(f, "work-item/meta", "finished")).reference, reference = recordReferences["work-item/notes"](owner);
    const before = success(await f.store.read({ reference }));
    const laid = await readProjectionInventory(f.store, SlugSchema.parse("andrew"), await savedAt(f), { includeCompleted: false });
    success(await f.store.write({ ...update(f, before), content: "Edited since.\n" }));

    expect(success(await laid.source.read({ reference }))).toMatchObject({ content: before.content });
    expect(success(await laid.source.list({ family: "work-item", kind: "work-item/notes" }))).toMatchObject({ records: [{ content: before.content }] });
  });
});

describe("listing several kinds at a saved state", () => {
  it("says that none exist as a listing of one kind does", async () => {
    const f = await createRefFixture({}, "default");
    await seed(f, f.reference("work-item/meta", "design"));
    const asOf = await savedAt(f);

    for (const asked of [{ kind: "work-item/spec" }, { kinds: ["work-item/spec", "work-item/notes"] }] as const) {
      expect(success(await f.store.list({ family: "work-item", ...asked, asOf }))).toMatchObject({ status: "absent" });
    }
  });
});
