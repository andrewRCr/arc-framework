/** Advisory fan-out refuses unavailable destinations and leaves each command's recovery path intact. */
import { PROJECTION_INDEX_FORMAT } from "../../../../src/lib/store/projection/index-schema.js";
import { readProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createFanOutFixture } from "../../../helpers/store/projection/fan-out-fixture.js";
import { overrideEngineStore } from "../../../helpers/store/projection/engine-fixture.js";
import { createRefusingStore } from "../../../helpers/store/projection/refusing-store.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { success } from "../../../helpers/store/suite-tools.js";
import { beginProjectionCommand, projectionProcessState } from "../../../../src/lib/store/projection/process-state.js";
import { withProjectionLock } from "../../../../src/lib/store/projection/lock.js";
import { startProjection, endProjection } from "../../../../src/lib/store/projection/engine.js";
import { createProjectionEnginePorts } from "../../../../src/lib/store/projection/engine-ports.js";
import { resolveWorktreeMarkerPath } from "../../../../src/lib/git/worktree-marker.js";
import { StoreRefusalSchema } from "../../../../src/lib/store/refusal.js";
import type { ChangesInput } from "../../../../src/lib/store/contract.js";
import { PROJECTION_REPLAY_LIMIT } from "../../../../src/lib/store/projection/refresh.js";

const directories: string[] = [];
beforeEach(() => { beginProjectionCommand(); });
afterEach(async () => { beginProjectionCommand(); await removeGitBackedDirs(directories.splice(0)); });

async function write(h: Awaited<ReturnType<typeof createFanOutFixture>>, content: string) {
  const current = await h.h.stored();
  return h.store.write({ action: "put", reference: current.reference, expected: current.version, content,
    provenance: { verb: "save", lifecycleAction: "save" } });
}

it("skips a sibling held past the wait bound without failing the write, then catches up at its next command", async () => {
  const h = await createFanOutFixture(directories), before = await h.file();
  expect(await withProjectionLock(h.sibling.location, async () => {
    expect(await write(h, "Stored while another lease holds the sibling.\n")).toMatchObject({ status: "ok" });
    expect(await h.file()).toBe(before);
  })).toMatchObject({ status: "done" });
  expect(await h.h.file()).toContain("Stored while another lease holds the sibling.");
  expect(projectionProcessState().diagnostics).toEqual([expect.objectContaining({ path: h.sibling.checkout,
    mark: expect.objectContaining({ reason: expect.stringContaining("held") }) })]);
  await endProjection(h.input);
  expect(await startProjection({ store: h.h.store, checkout: h.sibling.checkout, location: h.sibling.location })).toMatchObject({ kind: "ready" });
  expect(await h.file()).toContain("Stored while another lease holds the sibling.");
});

it("reports an unreadable marker and continues the write, then refreshes after the marker is repaired", async () => {
  const h = await createFanOutFixture(directories), marker = resolveWorktreeMarkerPath(h.sibling.checkout), before = await h.file();
  await mkdir(dirname(marker), { recursive: true });
  await writeFile(marker, "{");
  expect(await write(h, "Stored despite an unreadable sibling marker.\n")).toMatchObject({ status: "ok" });
  expect(await h.file()).toBe(before);
  expect(await h.h.file()).toContain("Stored despite an unreadable sibling marker.");
  expect(projectionProcessState().diagnostics).toEqual([expect.objectContaining({ path: h.sibling.checkout,
    mark: expect.objectContaining({ reason: expect.stringContaining("marker") }) })]);
  await endProjection(h.input);
  await rm(marker);
  expect(await startProjection({ store: h.h.store, checkout: h.sibling.checkout, location: h.sibling.location })).toMatchObject({ kind: "ready" });
  expect(await h.file()).toContain("Stored despite an unreadable sibling marker.");
});

it("skips an older index format and leaves its next command to rebuild it", async () => {
  const h = await createFanOutFixture(directories), path = join(h.sibling.location.stateDir, "index"), before = await h.file();
  const header = JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
  await writeFile(path, JSON.stringify({ ...header, format: 2 }));
  expect(await write(h, "Stored after the sibling's format expired.\n")).toMatchObject({ status: "ok" });
  expect(await h.file()).toBe(before);
  expect(JSON.parse(await readFile(path, "utf8"))).toMatchObject({ format: 2 });
  await endProjection(h.input);
  expect(await startProjection({ store: h.h.store, checkout: h.sibling.checkout, location: h.sibling.location,
    ports: () => createProjectionEnginePorts(h.sibling.checkout) })).toMatchObject({ kind: "ready" });
  expect(await h.file()).toContain("Stored after the sibling's format expired.");
  expect(JSON.parse(await readFile(path, "utf8"))).toMatchObject({ format: PROJECTION_INDEX_FORMAT });
});

const unreplayable = {
  "an unresolvable anchor": { applies: () => true, ownLaidInPlace: false, refusal: { code: "state-unresolvable", class: "recoverable", historyRefs: [],
    condition: "The saved source anchor no longer resolves.", remedy: { text: "Rebuild from current state." } } },
  "a window too long to replay": { applies: (input: ChangesInput) => input.limit === PROJECTION_REPLAY_LIMIT, ownLaidInPlace: true, refusal: {
    code: "window-too-long", class: "recoverable", commits: 501, limit: 500,
    condition: "The compared state is 501 commits behind.", remedy: { text: "Lay current state instead." } } },
} as const;

for (const [kind, { applies, ownLaidInPlace, refusal }] of Object.entries(unreplayable)) it(`skips a sibling's ${kind} without a report, ${ownLaidInPlace ? "lays the writer's own in place" : "leaves the writer's own"}, then rebuilds at the next command`, async () => {
  let source: ReturnType<typeof createRefusingStore> | undefined, active = false;
  const h = await createFanOutFixture(directories, { store: store => {
    source = createRefusingStore(overrideEngineStore(store, { changes: input => active && applies(input)
      ? Promise.resolve({ status: "refused" as const, refusal: StoreRefusalSchema.parse(refusal) }) : store.changes(input) }));
    return source.store;
  } });
  if (source === undefined) throw new Error("Missing controlled source");
  active = true;
  const before = await h.file(), lists = source.calls("list");
  expect(await write(h, "Stored beyond an expired anchor.\n")).toMatchObject({ status: "ok" });
  expect(await h.file()).toBe(before);
  expect(source.calls("list") > lists).toBe(ownLaidInPlace);
  expect(projectionProcessState().diagnostics.some(({ path }) => path === h.sibling.checkout)).toBe(false);
  expect((await h.h.file()).includes("Stored beyond an expired anchor.")).toBe(ownLaidInPlace);
  await endProjection(h.input);
  const sibling = { store: source.store, checkout: h.sibling.checkout, location: h.sibling.location,
    ports: () => createProjectionEnginePorts(h.sibling.checkout) };
  expect(await startProjection(sibling)).toMatchObject({ kind: "ready" });
  await endProjection(sibling);
  expect(await h.file()).toContain("Stored beyond an expired anchor.");
  expect(await readProjectionIndex(h.sibling.location, true)).toMatchObject({ kind: "index",
    index: { state: success(await h.store.version()) } });
  expect(await startProjection({ ...h.input, store: source.store })).toMatchObject({ kind: "ready" });
  expect(await h.h.file()).toContain("Stored beyond an expired anchor.");
  expect(source.calls("list")).toBeGreaterThan(lists);
  expect(success(await h.store.version())).toBe(success(await h.h.store.version()));
});

it("reports a sibling whose changes read the store refuses for a fault, skips it, and catches it up after repair", async () => {
  let source: ReturnType<typeof createRefusingStore> | undefined;
  const h = await createFanOutFixture(directories, { store: store => { source = createRefusingStore(store); return source.store; } });
  if (source === undefined) throw new Error("Missing controlled source");
  source.refuse("changes", StoreRefusalSchema.parse({ code: "namespace-corrupt", class: "terminal", namespace: "refs/arc/project/work-items",
    condition: "The change history is damaged.", remedy: { text: "Repair the change history and retry." } }));
  const before = await h.file();
  expect(await write(h, "Stored over a damaged change history.\n")).toMatchObject({ status: "ok" });
  expect(await h.file()).toBe(before);
  expect(projectionProcessState().diagnostics).toContainEqual(expect.objectContaining({ path: h.sibling.checkout,
    mark: expect.objectContaining({ reason: expect.stringContaining("The change history is damaged.") }) }));
  await endProjection(h.input);
  source.refuse("changes", null);
  expect(await startProjection({ store: h.h.store, checkout: h.sibling.checkout, location: h.sibling.location })).toMatchObject({ kind: "ready" });
  expect(await h.file()).toContain("Stored over a damaged change history.");
});

it("reports a store version refusal with the store's own remedy, then refreshes the sibling at its next command", async () => {
  let refuse = false;
  const refusal = StoreRefusalSchema.parse({ code: "state-unresolvable", class: "recoverable", historyRefs: [],
    condition: "The store's version cannot be read here.", remedy: { text: "Restore the store's history, then retry." } });
  const h = await createFanOutFixture(directories, { store: store => overrideEngineStore(store, {
    version: () => refuse ? Promise.resolve({ status: "refused", refusal }) : store.version() }) });
  const before = await h.file();
  refuse = true;
  expect(await write(h, "Stored while the version read refuses.\n")).toMatchObject({ status: "ok" });
  refuse = false;
  expect(await h.file()).toBe(before);
  expect(projectionProcessState().diagnostics).toContainEqual({ path: h.h.checkout, copy: null,
    mark: { reason: "Fan-out failed: The store's version cannot be read here.", remedy: refusal.remedy } });
  await endProjection(h.input);
  expect(await startProjection({ store: h.h.store, checkout: h.sibling.checkout, location: h.sibling.location })).toMatchObject({ kind: "ready" });
  expect(await h.file()).toContain("Stored while the version read refuses.");
});

it("reports a failed worktree roster with a remedy naming it, then refreshes the sibling at its next command", async () => {
  let failRoster = false;
  const h = await createFanOutFixture(directories, { ports: ports => ({ ...ports, exec: (command, args, options) =>
    failRoster && args.includes("worktree") && args.includes("list") ? Promise.reject(new Error("worktree list failed")) : ports.exec(command, args, options) }) });
  const before = await h.file();
  failRoster = true;
  expect(await write(h, "Stored while the roster cannot be read.\n")).toMatchObject({ status: "ok" });
  failRoster = false;
  expect(await h.file()).toBe(before);
  expect(projectionProcessState().diagnostics).toContainEqual({ path: h.h.checkout, copy: null, mark: {
    reason: "Fan-out failed: worktree list failed", remedy: { text: expect.stringContaining(`git worktree list runs in ${h.h.checkout}`) } } });
  await endProjection(h.input);
  expect(await startProjection({ store: h.h.store, checkout: h.sibling.checkout, location: h.sibling.location })).toMatchObject({ kind: "ready" });
  expect(await h.file()).toContain("Stored while the roster cannot be read.");
});
