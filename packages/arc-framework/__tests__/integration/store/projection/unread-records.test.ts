/** a record this build cannot read names updating ARC first, and the other files still reach current state in a rebuild */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { createAdoptionFixture, createErrandAdoptionFixture } from "../../../helpers/store/projection/adoption-fixture.js";
import { takeProjectionIndexViolations } from "../../../helpers/store/projection/index-schema-guard.js";
import { capturedEntries } from "../../../helpers/store/ref-fixture-plant.js";
import { plantRef } from "../../../helpers/store/ref-plant.js";
import { seed, success } from "../../../helpers/store/suite-tools.js";
import { endProjection, startProjection } from "../../../../src/lib/store/projection/engine.js";
import { readProjectionIndex, writeProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { projectionProcessState } from "../../../../src/lib/store/projection/process-state.js";
import { parseStampedFile } from "../../../../src/lib/store/projection/stamp.js";
import { recordReferences, type RecordReference } from "../../../../src/lib/store/identity.js";
import { expandStoredPath } from "../../../../src/lib/store/stored-path.js";

const later = "review/later-kind-1.json";
const update = (record: string) => `If a newer ARC build wrote ${record}, update this checkout's ARC CLI and retry. If the record is damaged, `;
const remedy = (record: string) => ({ text: `${update(record)}repair the current record and use a saved state from after the repair; a repair cannot change an earlier one.` });
type Fixture = Awaited<ReturnType<typeof createAdoptionFixture>>["f"];

/** commit one stored file on the owner's ref, or take it away */
async function store(f: Fixture, reference: RecordReference, path: string, content: string | null): Promise<void> {
  const { ref } = expandStoredPath(reference, { registry: f.ports.registry });
  const parent = (await f.ports.rawExec(["rev-parse", ref], { objectAccess: "local-only" })).stdout;
  const entries = (await capturedEntries(f, ref)).filter(entry => entry.path !== path);
  await plantRef(f.root, ref, content === null ? entries : [...entries, { path, content }], { parents: [Buffer.from(parent).toString("utf8").trim()] });
}

async function run(h: { f: Fixture }, rebuildProjection?: true) {
  const command = { checkout: h.f.root, store: h.f.store, ...(rebuildProjection ? { rebuildProjection } : {}) };
  await startProjection(command);
  const marks = projectionProcessState().diagnostics.map(({ mark }) => mark);
  await endProjection(command);
  return marks;
}

async function laidNotes() {
  const h = await createAdoptionFixture();
  const notes = await seed(h.f, recordReferences["work-item/notes"](h.primary.reference.owner), "First.\n");
  await run(h);
  const change = async (content: string) => { success(await h.f.store.write({ action: "put", reference: notes.reference, content,
    expected: success(await h.f.store.read({ reference: notes.reference })).version, provenance: { verb: "save", lifecycleAction: "save" } })); };
  return { ...h, notes, change,
    file: async () => parseStampedFile(await readFile(join(h.f.root, h.folder, "notes-alpha.md"), "utf8")).content,
    state: async () => { const disk = await readProjectionIndex(h.projected.location, true); return disk.kind === "index" ? disk.index.state : null; } };
}

it("stops a replay at a saved path no kind admits and names updating ARC, then catches up once the path is gone", async () => {
  const h = await laidNotes(), before = await h.state();
  await h.change("Second.\n");
  await store(h.f, h.primary.reference, later, "{}");
  expect(await run(h)).toEqual([expect.objectContaining({ reason: `The saved path ${later} does not decode as an admitted record.`, remedy: remedy("this record") })]);
  expect(await h.file()).toBe("First.\n");
  expect(await h.state()).toBe(before);
  await store(h.f, h.primary.reference, later, null);
  expect(await run(h, true)).toEqual([]);
  expect(await h.file()).toBe("Second.\n");
  expect(await h.state()).toBe(success(await h.f.store.version()));
});

it.each(["path", "format"] as const)("lays the other files in a rebuild that meets an unknown %s, and names updating ARC", async unread => {
  const h = await laidNotes(), before = await h.state();
  await h.change("Second.\n");
  const spec = await seed(h.f, recordReferences["work-item/spec"](h.primary.reference.owner), "# Spec\n");
  const path = unread === "path" ? later : expandStoredPath(spec.reference, { registry: h.f.ports.registry }).path;
  if (unread === "path") await store(h.f, h.primary.reference, later, "{}");
  else await h.f.plant(spec.reference, "unknown-format-version");
  const marks = await run(h, true);
  expect(marks).toContainEqual(expect.objectContaining({ remedy: remedy(path) }));
  expect(new Set(marks.map(mark => mark.remedy.text))).toEqual(new Set([remedy(path).text]));
  expect(await h.file()).toBe("Second.\n");
  expect(await h.state()).toBe(before);
});

it.each(["without", "with"] as const)("leaves a file of a kind this build lacks, changed %s its stamp, alone, saves the other files, and clears once the file is as it was", async stamp => {
  const h = await laidNotes(), notes = join(h.folder, "notes-alpha.md").replaceAll("\\", "/"), later = notes.replace("notes-", "later-");
  const read = (path: string) => readFile(join(h.f.root, path), "utf8"), write = (path: string, text: string) => writeFile(join(h.f.root, path), text);
  const disk = await readProjectionIndex(h.projected.location, true, { groups: "all" });
  const entry = disk.kind === "index" ? disk.index.entries[notes] : undefined, laid = await read(notes);
  if (disk.kind !== "index" || entry?.kind !== "record") throw new Error("Expected the laid notes");
  await write(later, laid);
  // the newer build's own kind can't be written through this build's types
  const newer = { ...entry, reference: { ...entry.reference, kind: "work-item/later" as "work-item/notes" } };
  await writeProjectionIndex(h.projected.location, { ...disk.index, entries: { ...disk.index.entries, [later]: newer } });
  expect(await run(h)).toEqual([]);
  const changed = stamp === "with" ? laid.replace("First.", "Changed.") : "Changed.\n";
  await write(later, changed);
  await write(notes, laid.replace("First.", "Edited."));
  for (const rebuild of [undefined, true] as const) {
    expect(await run(h, rebuild)).toEqual([{ reason: "store.kind: This build has no work-item/later record kind.",
      remedy: { text: `${update("this record")}restore a valid version and retry.` } }]);
    expect(await read(later)).toBe(changed);
  }
  expect(success(await h.f.store.read({ reference: h.notes.reference })).content).toBe("Edited.\n");
  await write(later, laid);
  expect(await run(h)).toEqual([]);
  // every index above holds an entry this build's schema refuses, which is the case under test
  expect(takeProjectionIndexViolations().length).toBeGreaterThan(0);
});

it("names updating ARC for an active Errand's record in a shape this build does not know", async () => {
  const h = await createErrandAdoptionFixture();
  const { path } = expandStoredPath(h.primary.reference, { registry: h.f.ports.registry });
  await store(h.f, h.primary.reference, path, JSON.stringify({ ...JSON.parse(h.primary.content) as object, laterField: 1 }));
  expect(await run(h, true)).toContainEqual(expect.objectContaining({ reason: "Active work-item identity alpha is malformed.",
    remedy: { text: `${update("this record")}restore a valid version and retry.` } }));
});
