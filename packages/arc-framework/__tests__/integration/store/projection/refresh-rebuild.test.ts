/** Current-state recovery preserves edits and never fetches history for an expired projection anchor. */
import { join } from "node:path";
import { readFile, rm } from "node:fs/promises";
import { afterEach, expect, it } from "vitest";
import { createEngineFixture, overrideEngineStore } from "../../../helpers/store/projection/engine-fixture.js";
import { createAdoptionFixture } from "../../../helpers/store/projection/adoption-fixture.js";
import { createRefusingStore } from "../../../helpers/store/projection/refusing-store.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { seed, success } from "../../../helpers/store/suite-tools.js";
import { HistoryRefSchema, StoreRefusalSchema } from "../../../../src/lib/store/index.js";
import { startProjection, endProjection } from "../../../../src/lib/store/projection/engine.js";
import { parseStampedFile } from "../../../../src/lib/store/projection/stamp.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import { readProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { projectionProcessState } from "../../../../src/lib/store/projection/process-state.js";
import { registerProjectionHooks } from "../../../../src/lib/store/projection/command-hooks.js";
import { PROJECTION_REPLAY_LIMIT } from "../../../../src/lib/store/projection/refresh.js";
import { Command } from "commander";

const directories: string[] = [];
afterEach(async () => { await removeGitBackedDirs(directories.splice(0)); });

for (const mode of ["write-back", "save"] as const) for (const namedHistory of [false, true]) {
  it(`rebuilds an expired anchor ${namedHistory ? "naming history" : "without history"} in ${mode} mode and keeps an edit`, async () => {
    const other = ".arc/user/andrew/scratch/neighbour.md";
    const h = await createEngineFixture(directories, { extraPaths: [other] });
    await startProjection({ checkout: h.checkout, store: h.store });
    await endProjection({ checkout: h.checkout, store: h.store });
    const neighbour = h.extra[0]?.record;
    if (neighbour === undefined) throw new Error("No fixture neighbour");
    const refreshed = "An unrelated stored change.\n";
    success(await h.store.write({ action: "put", reference: neighbour.reference, content: refreshed, expected: neighbour.version,
      provenance: { verb: "save", lifecycleAction: "save" } }));
    await h.edit("opening\nauthored before rebuild\nclosing\n");
    const source = createRefusingStore(h.store);
    source.refuse("changes", StoreRefusalSchema.parse({ code: "state-unresolvable", class: "recoverable",
      historyRefs: namedHistory ? [HistoryRefSchema.parse("refs/arc/history/work/00000000-0000-4000-8000-000000000001")] : [],
      condition: "The projection's lower state anchor no longer resolves.", remedy: { text: "Rebuild from current state." } }));
    const command = { checkout: h.checkout, store: source.store, mode };
    expect(await startProjection(command)).toMatchObject({ kind: "ready" });
    await endProjection(command);
    expect(parseStampedFile(await readFile(join(h.checkout, other), "utf8")).content).toBe(refreshed);
    expect((await h.stored()).content).toBe("opening\nauthored before rebuild\nclosing\n");
    expect(parseStampedFile(await h.file()).content).toBe("opening\nauthored before rebuild\nclosing\n");
    expect(source.calls("changes")).toBeGreaterThan(0);
    expect(source.calls("pull")).toBe(0);
  });
}

/** A neighbour stored after the last projection and an edit made since, with the window's lower anchor. */
async function behindWithEdit() {
  const other = ".arc/user/andrew/scratch/neighbour.md";
  const h = await createEngineFixture(directories, { extraPaths: [other] });
  await startProjection({ checkout: h.checkout, store: h.store });
  await endProjection({ checkout: h.checkout, store: h.store });
  const anchor = (await h.disk()).state;
  const neighbour = h.extra[0]?.record;
  if (anchor === null || neighbour === undefined) throw new Error("No fixture anchor or neighbour");
  const refreshed = "An unrelated stored change.\n";
  success(await h.store.write({ action: "put", reference: neighbour.reference, content: refreshed, expected: neighbour.version,
    provenance: { verb: "save", lifecycleAction: "save" } }));
  await h.edit("opening\nauthored before rebuild\nclosing\n");
  const froms: string[] = [], refusals = { count: 0 };
  const recording = (refuse: boolean) => overrideEngineStore(h.store, { changes: input => {
    froms.push(input.from);
    if (refuse && input.from === anchor && input.limit === PROJECTION_REPLAY_LIMIT) refusals.count++;
    return refuse && input.from === anchor && input.limit === PROJECTION_REPLAY_LIMIT ? Promise.resolve({ status: "refused" as const, refusal: StoreRefusalSchema.parse({
      code: "window-too-long", class: "recoverable", commits: 501, limit: 500,
      condition: "The compared state is 501 commits behind.", remedy: { text: "Lay current state instead." } }) })
      : h.store.changes(input);
  } });
  return { h, other, refreshed, anchor, froms, refusals, recording };
}

/** The neighbour's change is laid, the edit is kept and stored, and the index reaches the store's current state. */
async function expectCaughtUp(state: Awaited<ReturnType<typeof behindWithEdit>>) {
  const { h, other, refreshed } = state;
  expect(parseStampedFile(await readFile(join(h.checkout, other), "utf8")).content).toBe(refreshed);
  expect((await h.stored()).content).toBe("opening\nauthored before rebuild\nclosing\n");
  expect(parseStampedFile(await h.file()).content).toBe("opening\nauthored before rebuild\nclosing\n");
  expect((await h.disk()).state).toBe(success(await h.store.version()));
}

for (const mode of ["write-back", "save"] as const) {
  it(`rebuilds on request in ${mode} mode without reading the saved window, keeps an edit, and advances its state`, async () => {
    const state = await behindWithEdit();
    const command = { checkout: state.h.checkout, store: state.recording(false), mode, rebuildProjection: true };
    expect(await startProjection(command)).toMatchObject({ kind: "ready" });
    // the rebuild itself lays the edit it just saved, without waiting for the command's end to repair the file
    expect(parseStampedFile(await state.h.file()).content).toBe("opening\nauthored before rebuild\nclosing\n");
    await endProjection(command);
    expect(state.froms).not.toContain(state.anchor);
    await expectCaughtUp(state);
  });

  it(`lays current state for a window too long to replay in ${mode} mode, keeps an edit, and reports nothing`, async () => {
    const state = await behindWithEdit();
    const command = { checkout: state.h.checkout, store: state.recording(true), mode };
    expect(await startProjection(command)).toMatchObject({ kind: "ready" });
    expect(projectionProcessState().diagnostics).toEqual([]);
    await endProjection(command);
    expect(state.refusals.count).toBe(1);
    expect(state.froms.filter(from => from === state.anchor)).toHaveLength(1);
    await expectCaughtUp(state);
  });
}

it("carries --rebuild-projection through the command hooks to the start", async () => {
  const state = await behindWithEdit();
  const program = new Command("arc").exitOverride().option("--skip-projection").option("--rebuild-projection");
  program.command("probe").action(() => undefined);
  registerProjectionHooks(program, { input: () => ({ store: state.recording(false), checkout: state.h.checkout }), writeError: () => undefined });
  await program.parseAsync(["--rebuild-projection", "probe"], { from: "user" });
  expect(state.froms).not.toContain(state.anchor);
  await expectCaughtUp(state);
});

it("reads no more records one at a time when a rebuild lays more files", async () => {
  const pointReads = async (neighbours: number) => {
    const extraPaths = Array.from({ length: neighbours }, (_, i) => `.arc/user/andrew/scratch/neighbour-${i}.md`);
    const h = await createEngineFixture(directories, { extraPaths });
    await startProjection({ checkout: h.checkout, store: h.store });
    await endProjection({ checkout: h.checkout, store: h.store });
    for (const { record } of h.extra) success(await h.store.write({ action: "put", reference: record.reference, content: "Changed elsewhere.\n",
      expected: record.version, provenance: { verb: "save", lifecycleAction: "save" } }));
    const counted = createRefusingStore(h.store);
    const command = { checkout: h.checkout, store: counted.store, rebuildProjection: true };
    expect(await startProjection(command)).toMatchObject({ kind: "ready" });
    await endProjection(command);
    for (const path of extraPaths) expect(parseStampedFile(await readFile(join(h.checkout, path), "utf8")).content).toBe("Changed elsewhere.\n");
    expect((await h.disk()).state).toBe(success(await h.store.version()));
    return counted.calls("read");
  };
  expect(await pointReads(6)).toBe(await pointReads(1));
});

async function endedQuarter() {
  const h = await createAdoptionFixture({ placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2025-q1") } });
  directories.push(h.f.root);
  const notes = await seed(h.f, recordReferences["work-item/notes"](h.primary.reference.owner), "An older note.\n");
  await rm(join(h.projected.location.stateDir, "index"));
  await startProjection({ checkout: h.f.root, store: h.f.store });
  await endProjection({ checkout: h.f.root, store: h.f.store });
  const lazy = await readProjectionIndex(h.projected.location, true, { groups: "walked" });
  if (lazy.kind !== "index") throw new Error("Missing projection index");
  expect(Object.keys(lazy.index.entries).some(path => path.startsWith(".arc/completed/"))).toBe(false);
  for (const record of [notes, h.primary]) success(await h.f.store.write({ action: "remove", reference: record.reference,
    expected: record.version, provenance: { verb: "fixture", lifecycleAction: "remove" } }));
  const refusing = createRefusingStore(h.f.store);
  refusing.refuse("changes", StoreRefusalSchema.parse({ code: "state-unresolvable", class: "recoverable", historyRefs: [],
    condition: "The lower anchor expired.", remedy: { text: "Rebuild from current state." } }));
  const paths = [`${h.folder}/meta-alpha.md`, `${h.folder}/notes-alpha.md`];
  const bytes = await Promise.all(paths.map(path => readFile(join(h.f.root, path), "utf8")));
  return { ...h, refusing, paths, bytes };
}

it("loads a settled cold quarter and removes its files when the complete current inventory is absent", async () => {
  const h = await endedQuarter();
  const command = { checkout: h.f.root, store: h.refusing.store };
  await startProjection(command);
  await endProjection(command);
  for (const path of h.paths) await expect(readFile(join(h.f.root, path), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  const disk = await readProjectionIndex(h.projected.location, true, { groups: "all" });
  if (disk.kind !== "index") throw new Error("Missing projection index");
  for (const path of h.paths) expect(disk.index.entries[path]).toBeUndefined();
  expect(disk.index.state).toBe(success(await h.f.store.version()));
});

it("removes an owner's old files when its re-lay listing answers absent", async () => {
  const h = await endedQuarter();
  const command = { checkout: h.f.root, store: h.f.store };
  await startProjection(command);
  await endProjection(command);
  for (const path of h.paths) await expect(readFile(join(h.f.root, path), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
});

for (const status of ["missed", "unreadable"] as const) {
  it(`keeps an absent quarter under a ${status} listing, then removes it after inventory repair`, async () => {
    const h = await endedQuarter();
    let repaired = false;
    const store = overrideEngineStore(h.refusing.store, { list: async input => {
      if (repaired || input.family !== "work-item") return h.f.store.list(input);
      return { status: "ok", result: status === "missed"
        ? { status: "complete", records: [], diagnostics: [], missed: true }
        : { status: "unreadable", condition: "The work-item inventory cannot be read.", remedy: { text: "Repair the inventory." } } };
    } });
    const command = { checkout: h.f.root, store };
    await startProjection(command);
    await endProjection(command);
    expect(await Promise.all(h.paths.map(path => readFile(join(h.f.root, path), "utf8")))).toEqual(h.bytes);
    repaired = true;
    await startProjection(command);
    await endProjection(command);
    for (const path of h.paths) await expect(readFile(join(h.f.root, path), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  });
}
