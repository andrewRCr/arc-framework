/**
 * A projection write whose folder changes while it waits: a link put there is never followed, a file put there is
 * reported, and a folder that disappears is recreated or left pending.
 */
import { link, mkdir, mkdtemp, readdir, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEngineFixture } from "../../../helpers/store/projection/engine-fixture.js";
import { createHandoffFixture } from "../../../helpers/store/projection/handoff-fixture.js";
import { prepareRemoval, prepareSwap } from "../../../helpers/store/projection/swap-fixture.js";
import { success, update } from "../../../helpers/store/suite-tools.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { endProjection, startProjection } from "../../../../src/lib/store/projection/engine.js";
import { prepareMaterializationFile } from "../../../../src/lib/store/projection/materialization-file.js";
import { projectionArrivalsInstalled } from "../../../../src/lib/store/projection/ownership-handoff.js";
import { installProjectionHandoff } from "../../../../src/lib/store/projection/ownership-install.js";
import { projectionProcessState, type ProjectionRootState } from "../../../../src/lib/store/projection/process-state.js";
import { PROJECTION_INDEX_FILE } from "../../../../src/lib/store/projection/index-file.js";
import type { ProjectionIndex } from "../../../../src/lib/store/projection/index-schema.js";
import type { SwapHooks } from "../../../../src/lib/store/projection/swap.js";
import type { TakeInPort } from "../../../../src/lib/store/projection/take-in-port.js";
import { timeLimit } from "../../../helpers/time-limit.js";

const directories: string[] = [];
afterEach(async () => { await removeGitBackedDirs(directories.splice(0)); });

const OUTSIDE_TEXT = "Someone else's notes.\n";
const FILE_TEXT = "A file where a folder belongs.\n";
const COMMAND_TIMEOUT_MS = timeLimit("derived147790ms");

/** A folder the projection writes in, which a test swaps for something else and puts back. */
async function displaceable(file: string) {
  const folder = dirname(file);
  const outside = await mkdtemp(join(tmpdir(), "arc-write-boundary-"));
  directories.push(outside);
  const displaced = join(outside, "displaced"), target = join(outside, "target");
  await mkdir(target);
  await writeFile(join(target, file.slice(folder.length + 1)), OUTSIDE_TEXT);
  return {
    folder, target,
    link: async () => { await rename(folder, displaced); await symlink(target, folder, "dir"); },
    file: async () => { await rename(folder, displaced); await writeFile(folder, FILE_TEXT); },
    restore: async () => { await rm(folder); await rename(displaced, folder); },
    expectTargetUntouched: async () => {
      expect(await readdir(target)).toEqual([file.slice(folder.length + 1)]);
      expect(await readFile(join(target, file.slice(folder.length + 1)), "utf8")).toBe(OUTSIDE_TEXT);
    },
  };
}

/** Run an action the first time it is called at or after a call. */
function atCall(call: number, action: () => Promise<void>): () => Promise<void> {
  let calls = 0;
  return async () => { calls += 1; if (calls === call) await action(); };
}

describe("a replacement's move", () => {
  it.each(["link", "file"] as const)("leaves the staged version out where a %s took the folder's place, and reports it", async kind => {
    const h = await prepareSwap();
    directories.push(h.seeded.checkout);
    const at = await displaceable(h.file);
    const takeIn = vi.fn<TakeInPort>(async request => ({ answer: "deferred", entry: request.entry }));
    const result = await h.swap({ takeIn, hooks: { afterRecheck: at[kind] } });
    expect(result.blocked.get(h.path)?.text).toContain(kind === "link" ? dirname(h.path) : at.folder);
    expect(result).toMatchObject({ unreplaced: [h.path], copies: [],
      index: { entries: { [h.path]: { base: h.laid.base, written: h.laid.written, pending: true, copies: [] } } } });
    expect(takeIn).not.toHaveBeenCalled();
    await at.expectTargetUntouched();
    if (kind === "file") expect(await readFile(at.folder, "utf8")).toBe(FILE_TEXT);
  });

  it("leaves a removal pending, its entry kept, where a link took the folder's place", async () => {
    const h = await prepareRemoval();
    directories.push(h.seeded.checkout);
    const at = await displaceable(h.file);
    await rm(join(at.target, "cohort-one.md"));
    const result = await h.remove({ hooks: { afterRecheck: at.link } });
    expect(result.blocked.get(h.path)?.text).toContain(dirname(h.path));
    expect(result.index.entries[h.path]).toMatchObject({ base: h.laid.base, pending: true, copies: [] });
    expect(await readdir(at.target)).toEqual([]);
  });
});

describe("a link whose folder disappears", () => {
  const missing = "afterMove", absent = "beforeRebuildLink";
  /** Remove the destination's folder before a link, which then fails as the system reports it. */
  const removingFolder = (times: number) => {
    let removed = 0;
    return async (existing: string, path: string): Promise<void> => {
      if (removed < times) { removed += 1; await rm(dirname(path), { recursive: true }); }
      await link(existing, path);
    };
  };

  it.each([missing, absent] as const)("recreates the folder and installs the staged file (%s)", async hook => {
    const h = await prepareSwap();
    directories.push(h.seeded.checkout);
    if (hook === absent) await rm(h.file);
    const result = await h.swap({ fs: { link: removingFolder(1) } });
    expect(result).toMatchObject({ unreplaced: [], index: { entries: { [h.path]: { base: h.staged.base, pending: false } } } });
    expect(await readFile(h.file, "utf8")).toContain("Body, refreshed.");
  });

  it.each([missing, absent] as const)("leaves the file pending, reported, where the folder keeps disappearing (%s)", async hook => {
    const h = await prepareSwap();
    directories.push(h.seeded.checkout);
    if (hook === absent) await rm(h.file);
    const result = await h.swap({ fs: { link: removingFolder(Number.POSITIVE_INFINITY) } });
    expect(result.blocked.get(h.path)?.text).toContain(dirname(h.file));
    expect(result).toMatchObject({ unreplaced: [h.path], index: { entries: { [h.path]: { base: h.laid.base, pending: true } } } });
    const entry = result.index.entries[h.path];
    // The replaced file stays aside, so nothing it held is lost with its folder.
    expect(entry?.kind === "record" ? entry.copies : []).toHaveLength(hook === absent ? 0 : 1);
  });

  it("still fails where the staged file itself is gone", async () => {
    const h = await prepareSwap();
    directories.push(h.seeded.checkout);
    await rm(h.file);
    await expect(h.swap({ hooks: { beforeRebuildLink: () => rm(join(h.seeded.checkout, h.staged.location)) } }))
      .rejects.toMatchObject({ code: "ENOENT" });
  });
});

describe("laying a file", () => {
  const PATH = ".arc/user/test-user/scratch/bound/deeper/shared.txt";

  async function fixture() {
    const h = await createHandoffFixture("txt");
    directories.push(h.checkout);
    const file = join(h.checkout, PATH);
    await mkdir(dirname(dirname(file)), { recursive: true });
    const at = await displaceable(dirname(file));
    await rm(at.target, { recursive: true });
    await mkdir(at.target);
    return { ...h, file, at };
  }

  it("creates no folder through a link put in the path while the lay waited", async () => {
    const h = await fixture();
    const context = { ...h.context, checkpoint: atCall(1, h.at.link) };
    const root = { ...h.root, store: h.store, context, takeIn: vi.fn() } as unknown as ProjectionRootState;
    const result = await prepareMaterializationFile({ root, index: { ...h.index, entries: {} }, path: PATH, record: h.record,
      renderer: h.context.renderer, rebuilding: false, reference: null, blocked: false });
    expect(await readdir(h.at.target)).toEqual([]);
    expect(result).toMatchObject({ unresolved: true, index: { entries: { [PATH]: { pending: true } } } });
    expect(result.file).toBeUndefined();
    expect(h.reports).toContainEqual(expect.objectContaining({ path: PATH,
      mark: expect.objectContaining({ remedy: { text: expect.stringContaining("symbolic link .arc/user/test-user/scratch/bound") } }) }));
  });

  it("takes in nothing through a link put in the path while the file was staged", async () => {
    const h = await fixture();
    await mkdir(dirname(h.file));
    await mkdir(join(h.at.target, "deeper"));
    await writeFile(join(h.at.target, "deeper/shared.txt"), OUTSIDE_TEXT);
    const takeIn = vi.fn<TakeInPort>(async request => ({ answer: "deferred", entry: request.entry }));
    const context = { ...h.context, checkpoint: atCall(3, h.at.link) };
    const root = { ...h.root, store: h.store, context, takeIn } as unknown as ProjectionRootState;
    const result = await prepareMaterializationFile({ root, index: { ...h.index, entries: {} }, path: PATH, record: h.record,
      renderer: h.context.renderer, rebuilding: false, reference: null, blocked: false });
    expect(takeIn).not.toHaveBeenCalled();
    expect(result.file).toBeUndefined();
    expect(result.index.entries[PATH]).toMatchObject({ pending: true, refused: { reason: "not-a-file" } });
    expect(await readFile(join(h.at.target, "deeper/shared.txt"), "utf8")).toBe(OUTSIDE_TEXT);
  });
});

describe("installing an arrival at a reused path", () => {
  const PATH = ".arc/user/test-user/scratch/bound/deeper/shared.txt";

  async function fixture() {
    const h = await createHandoffFixture("txt");
    directories.push(h.checkout);
    const file = join(h.checkout, PATH);
    await mkdir(dirname(dirname(file)), { recursive: true });
    const index: ProjectionIndex = { ...h.index, entries: { [PATH]: { ...h.entry, stat: null, pending: true } } };
    const install = (checkpoint: () => Promise<void>, from = index) => installProjectionHandoff({
      root: { ...h.root, context: { ...h.context, checkpoint } }, index: from, path: PATH, record: h.record, arriving: h.arrival,
      renderer: h.context.renderer });
    return { ...h, file, install, arrivals: new Map([[PATH, h.arrival.reference]]) };
  }

  it("creates no folder through a link put in the path while the arrival waited, and installs it once the link goes", async () => {
    const h = await fixture();
    const at = await displaceable(dirname(h.file));
    await rm(at.target, { recursive: true });
    await mkdir(at.target);
    const held = await h.install(atCall(1, at.link));
    expect(await readdir(at.target)).toEqual([]);
    expect(held.entries[PATH]).toMatchObject({ reference: h.entry.reference, pending: true });
    expect(h.reports).toContainEqual(expect.objectContaining({ path: PATH,
      mark: expect.objectContaining({ remedy: { text: expect.stringContaining("symbolic link .arc/user/test-user/scratch/bound") } }) }));
    await at.restore();
    const installed = await h.install(async () => undefined, held);
    expect(installed.entries[PATH]).toMatchObject({ handoff: { reference: h.arrival.reference } });
    expect(await readFile(h.file, "utf8")).toBe(h.record.content);
  });

  it("keeps the leaving record retryable, reported, where the folder keeps disappearing", async () => {
    const h = await fixture();
    let staged = false;
    const context = { ...h.context, hooks: { beforeRebuildLink: async () => { staged = true; } },
      checkpoint: async () => { if (staged) await rm(dirname(h.file), { recursive: true, force: true }); } };
    const held = await installProjectionHandoff({ root: { ...h.root, context },
      index: { ...h.index, entries: { [PATH]: { ...h.entry, stat: null, pending: true } } }, path: PATH, record: h.record,
      arriving: h.arrival, renderer: h.context.renderer });
    const entry = held.entries[PATH];
    expect(entry).toMatchObject({ reference: h.entry.reference, pending: true });
    expect(entry?.kind === "record" ? entry.handoff : null).toBeUndefined();
    expect(projectionArrivalsInstalled(held, h.arrivals)).toBe(false);
    expect(h.reports).toContainEqual(expect.objectContaining({ path: PATH,
      mark: expect.objectContaining({ remedy: { text: expect.stringContaining(dirname(h.file)) } }) }));
    await h.install(async () => undefined, held);
    expect(await readFile(h.file, "utf8")).toBe(h.record.content);
  });
});

describe("a command that meets a late obstruction", () => {
  const PATH = ".arc/user/andrew/scratch/bound/notes.md";

  async function fixture() {
    const h = await createEngineFixture(directories, { path: PATH });
    const run = async (hooks: SwapHooks = {}) => {
      const command = { store: h.store, checkout: h.checkout, ports: () => ({ ...h.ports(), hooks }) };
      expect(await startProjection(command)).toMatchObject({ kind: "ready" });
      const reports = projectionProcessState().diagnostics.filter(each => each.path === PATH);
      await endProjection(command);
      return reports;
    };
    return { ...h, run, at: await displaceable(join(h.checkout, PATH)) };
  }
  type Fixture = Awaited<ReturnType<typeof fixture>>;

  async function expectSettled(h: Fixture, text: string) {
    await h.at.restore();
    await h.run();
    expect(await h.file()).toContain(text);
    expect(await h.disk()).toMatchObject({ state: success(await h.store.version()), entries: { [PATH]: { pending: false } } });
  }

  it.each(["link", "file"] as const)("holds a refresh's old version when a %s stops the replacement's move, then lays the new one", async kind => {
    const h = await fixture();
    await h.run();
    const anchor = (await h.disk()).state;
    success(await h.store.write(update(h, await h.stored(), "The stored change.\n")));
    const reports = await h.run({ afterRecheck: h.at[kind] });
    expect(reports).toEqual([expect.objectContaining({ copy: null, mark: expect.objectContaining({
      remedy: { text: expect.stringContaining(kind === "link" ? dirname(PATH) : h.at.folder) } }) })]);
    expect(await h.disk()).toMatchObject({ state: anchor, entries: { [PATH]: { pending: true } } });
    await h.at.expectTargetUntouched();
    await expectSettled(h, "The stored change.");
  }, COMMAND_TIMEOUT_MS);

  it("reports a file that stops a first lay's link, holds its state, then lays the file", async () => {
    const h = await fixture();
    await rm(join(h.checkout, PATH));
    await rm(join(h.location.stateDir, PROJECTION_INDEX_FILE), { force: true });
    const reports = await h.run({ beforeRebuildLink: h.at.file });
    expect(reports).toEqual([expect.objectContaining({ copy: null, mark: expect.objectContaining({
      remedy: { text: expect.stringContaining(h.at.folder) } }) })]);
    expect(await h.disk()).toMatchObject({ state: null, entries: { [PATH]: { pending: true } } });
    await expectSettled(h, "base");
  }, COMMAND_TIMEOUT_MS);

  it("reports a link that stops a removal's move, then finishes the removal", async () => {
    const h = await fixture();
    await h.run();
    const current = await h.stored();
    success(await h.store.write({ action: "remove", reference: current.reference, expected: current.version,
      provenance: { verb: "fixture", lifecycleAction: "remove" } }));
    const reports = await h.run({ afterRecheck: h.at.link });
    expect(reports).toEqual([expect.objectContaining({ mark: expect.objectContaining({
      remedy: { text: expect.stringContaining(dirname(PATH)) } }) })]);
    expect((await h.disk()).entries[PATH]).toMatchObject({ kind: "record", pending: true });
    await h.at.expectTargetUntouched();
    await h.at.restore();
    await h.run();
    expect((await h.disk()).entries[PATH]).toBeUndefined();
    await expect(readFile(join(h.checkout, PATH))).rejects.toMatchObject({ code: "ENOENT" });
  }, COMMAND_TIMEOUT_MS);
});
