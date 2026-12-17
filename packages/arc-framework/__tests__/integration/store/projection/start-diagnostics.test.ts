import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { subscribe, unsubscribe } from "node:diagnostics_channel";
import { afterEach, expect, it } from "vitest";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { requireProjectionStart } from "../../../helpers/store/cli-run-evidence.js";
import { projectionCommand } from "../../../helpers/store/projection/command.js";
import { createEngineFixture, overrideEngineStore } from "../../../helpers/store/projection/engine-fixture.js";
import { createRefusingStore } from "../../../helpers/store/projection/refusing-store.js";
import { success } from "../../../helpers/store/suite-tools.js";
import type { ProjectionStartEvent } from "../../../../src/lib/store/diagnostics.js";
import type { ProjectionCommandInput } from "../../../../src/lib/store/projection/engine.js";
import { writeProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";

const directories: string[] = [];
afterEach(async () => { await removeGitBackedDirs(directories.splice(0)); });

async function observeStart(input: ProjectionCommandInput) {
  const events: ProjectionStartEvent[] = [];
  const onStart = (event: unknown) => { events.push(event as ProjectionStartEvent); };
  const channel = "arc:store:projection-start";
  subscribe(channel, onStart);
  try {
    const command = await projectionCommand(input, ["status"]);
    return { ...command, events };
  } finally {
    unsubscribe(channel, onStart);
  }
}

function asEvidence(payloads: readonly ProjectionStartEvent[]) {
  return { events: payloads.map(payload => ({ channel: "projection-start" as const, payload })) };
}

it("publishes a ready start with nothing to apply for a caught-up checkout", async () => {
  const h = await createEngineFixture(directories);
  const { events } = await observeStart(h);
  expect(events).toEqual([{ outcome: { kind: "ready", version: h.index.state, discovered: [] }, applied: "none", diagnostics: [], session: null }]);
});

it("publishes an ignore guard refusal and rejects that start as evidence", async () => {
  const h = await createEngineFixture(directories);
  const ignore = join(h.checkout, ".gitignore");
  await writeFile(ignore, "");
  const { events } = await observeStart(h);
  expect.soft(events).toMatchObject([{ outcome: { kind: "ready" }, applied: "none", diagnostics: [
    { path: h.checkout, copy: null, mark: { reason: "Projection ignore guard refused: not-ignored",
      remedy: { text: expect.stringContaining(".arc/user/*/") } } },
  ] }]);
  expect.soft(() => requireProjectionStart(asEvidence(events))).toThrow(/ignore guard refused/u);
  await writeFile(ignore, ".arc/user/*/\n");
  const repaired = await observeStart(h);
  expect(() => requireProjectionStart(asEvidence(repaired.events))).not.toThrow();
});

async function advanceStore(h: Awaited<ReturnType<typeof createEngineFixture>>) {
  success(await h.store.write({ action: "put", reference: h.record.reference, expected: h.record.version,
    content: "new stored content\n", provenance: { verb: "save", lifecycleAction: "save" } }));
  return success(await h.store.version());
}

it("publishes a replay when a checkout catches up through a resolvable window", async () => {
  const h = await createEngineFixture(directories);
  const version = await advanceStore(h);
  const { events } = await observeStart(h);
  expect((await h.disk()).state).toBe(version);
  expect(events).toEqual([{ outcome: { kind: "ready", version, discovered: [] }, applied: "replayed", diagnostics: [], session: null }]);
});

it("publishes a rebuild when a behind checkout cannot resolve its window", async () => {
  const h = await createEngineFixture(directories);
  const version = await advanceStore(h);
  const source = createRefusingStore(h.store);
  source.refuse("changes", { code: "state-unresolvable", class: "recoverable", historyRefs: [],
    condition: "The lower anchor expired.", remedy: { text: "Rebuild from current state." } });
  const { events } = await observeStart({ ...h, store: source.store });
  expect((await h.disk()).state).toBe(version);
  expect(events).toEqual([{ outcome: { kind: "ready", version, discovered: [] }, applied: "rebuilt", diagnostics: [], session: null }]);
});

it("publishes a rebuild when the checkout index is unusable", async () => {
  const h = await createEngineFixture(directories);
  await rm(join(h.location.stateDir, "index"));
  const { events } = await observeStart(h);
  expect((await h.disk()).state).toBe(h.index.state);
  expect(events).toEqual([{ outcome: { kind: "ready", version: h.index.state, discovered: [] }, applied: "rebuilt", diagnostics: [], session: null }]);
});

const windowFault = { code: "namespace-corrupt", class: "terminal", namespace: "refs/arc/project/work-items",
  condition: "The namespace cannot be read.", remedy: { text: "Repair the namespace." } } as const;

it("publishes a ready start with no apply classification when the store refuses a window", async () => {
  const h = await createEngineFixture(directories);
  const version = await advanceStore(h);
  const source = createRefusingStore(h.store);
  source.refuse("changes", windowFault);
  const { events, diagnostics } = await observeStart({ ...h, store: source.store });
  expect((await h.disk()).state).toBe(h.index.state);
  expect(diagnostics).toContain(windowFault.condition);
  expect(events).toEqual([{ outcome: { kind: "ready", version, discovered: [] }, applied: null, session: null,
    diagnostics: [{ path: h.checkout, copy: null, mark: { reason: windowFault.condition, remedy: windowFault.remedy } }] }]);
});

it("publishes a skipped start when the checkout has no valid identity", async () => {
  const h = await createEngineFixture(directories, { kind: "work-item/notes" });
  await h.exec("git", ["config", "arc.identity", "BAD ID"], { cwd: h.checkout });
  const { events } = await observeStart(h);
  expect(events).toMatchObject([{ outcome: { kind: "skipped", skip: { reason: "no-identity" }, pending: [h.path] },
    applied: null, session: null }]);
});

it("publishes a refused start with the store's reason and remedy", async () => {
  const h = await createEngineFixture(directories);
  const source = createRefusingStore(h.store);
  source.refuse("version", windowFault);
  const { events } = await observeStart({ ...h, store: source.store });
  expect(events).toEqual([{ outcome: { kind: "refused", mark: { reason: windowFault.condition, remedy: windowFault.remedy } },
    applied: null, session: null, diagnostics: [{ path: h.checkout, copy: null,
      mark: { reason: windowFault.condition, remedy: windowFault.remedy } }] }]);
});

it("publishes pending work when a checkout at the current version lays its pending entries", async () => {
  const h = await createEngineFixture(directories);
  const index = await h.disk(), entry = index.entries[h.path];
  if (entry?.kind !== "record") throw new Error("Missing the fixture's record entry");
  await writeProjectionIndex(h.location, { ...index, entries: { ...index.entries, [h.path]: { ...entry, pending: true } } });
  const { events } = await observeStart(h);
  expect((await h.disk()).entries[h.path]).toMatchObject({ pending: false });
  expect(events).toEqual([{ outcome: { kind: "ready", version: index.state, discovered: [] }, applied: "pending", diagnostics: [], session: null }]);
});

it("publishes null for an empty unresolved plan at the saved version", async () => {
  const h = await createEngineFixture(directories, { kind: "work-item/notes", placement: { kind: "active" } });
  await observeStart(h);
  const index = await h.disk(), entry = index.entries[h.path], before = await h.file();
  if (entry?.kind !== "record") throw new Error("Missing the fixture's record entry");
  await writeProjectionIndex(h.location, { ...index, entries: { ...index.entries, [h.path]: { ...entry, pending: true } } });
  const source = createRefusingStore(h.store);
  source.refuse("list", windowFault);
  source.refuse("read", windowFault);
  const store = overrideEngineStore(h.store, {
    list: input => input.family === "work-item" && input.owner !== undefined ? source.store.list(input) : h.store.list(input),
    read: input => input.asOf === undefined && input.reference.kind === "work-item/meta" ? source.store.read(input) : h.store.read(input),
  });
  const { events } = await observeStart({ ...h, store });
  expect(await h.file()).toBe(before);
  expect(await h.disk()).toMatchObject({ state: index.state, entries: { [h.path]: { pending: true } } });
  expect(events).toMatchObject([{ outcome: { kind: "ready", version: index.state }, applied: null,
    diagnostics: expect.arrayContaining([{ path: h.checkout, copy: null,
      mark: { reason: windowFault.condition, remedy: windowFault.remedy } }]) }]);
  await observeStart(h);
  expect((await h.disk()).entries[h.path]).toMatchObject({ pending: false });
});

it.each(["caught up", "behind"] as const)("publishes reprojection work for a %s checkout", async (state) => {
  const h = await createEngineFixture(directories, { kind: "work-item/notes", placement: { kind: "active" } });
  await observeStart(h);
  const config = join(h.checkout, ".arc", "system", "arc-config.yml");
  await mkdir(dirname(config), { recursive: true });
  await writeFile(config, "layout.active: flat\n");
  const behind = state === "behind";
  const version = behind ? await advanceStore(h) : h.index.state;
  const { events } = await observeStart(h);
  const destination = h.path.replace("/current/", "/");
  expect(await readFile(join(h.checkout, destination), "utf8")).toContain((await h.stored()).content);
  await expect(readFile(join(h.checkout, h.path))).rejects.toMatchObject({ code: "ENOENT" });
  expect((await h.disk()).state).toBe(version);
  expect.soft(events).toMatchObject([{ outcome: { kind: "ready", version },
    applied: ["reprojected", behind ? "replayed" : "pending"], diagnostics: [] }]);
  expect.soft(() => requireProjectionStart(asEvidence(events), behind)).toThrow(/reprojected/u);
});
