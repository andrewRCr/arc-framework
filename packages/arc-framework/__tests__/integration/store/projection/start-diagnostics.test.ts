import { rm } from "node:fs/promises";
import { join } from "node:path";
import { subscribe, unsubscribe } from "node:diagnostics_channel";
import { afterEach, expect, it } from "vitest";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { projectionCommand } from "../../../helpers/store/projection/command.js";
import { createEngineFixture } from "../../../helpers/store/projection/engine-fixture.js";
import { createRefusingStore } from "../../../helpers/store/projection/refusing-store.js";
import { success } from "../../../helpers/store/suite-tools.js";
import type { ProjectionCommandInput } from "../../../../src/lib/store/projection/engine.js";
import { writeProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";

const directories: string[] = [];
afterEach(async () => { await removeGitBackedDirs(directories.splice(0)); });

async function observeStart(input: ProjectionCommandInput) {
  const events: unknown[] = [];
  const onStart = (event: unknown) => { events.push(event); };
  const channel = "arc:store:projection-start";
  subscribe(channel, onStart);
  try {
    const command = await projectionCommand(input, ["status"]);
    return { ...command, events };
  } finally {
    unsubscribe(channel, onStart);
  }
}

it("publishes a ready start with nothing to apply for a caught-up checkout", async () => {
  const h = await createEngineFixture(directories);
  const { events } = await observeStart(h);
  expect(events).toEqual([{ outcome: { kind: "ready", version: h.index.state, discovered: [] }, applied: "none", session: null }]);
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
  expect(events).toEqual([{ outcome: { kind: "ready", version, discovered: [] }, applied: "replayed", session: null }]);
});

it("publishes a rebuild when a behind checkout cannot resolve its window", async () => {
  const h = await createEngineFixture(directories);
  const version = await advanceStore(h);
  const source = createRefusingStore(h.store);
  source.refuse("changes", { code: "state-unresolvable", class: "recoverable", historyRefs: [],
    condition: "The lower anchor expired.", remedy: { text: "Rebuild from current state." } });
  const { events } = await observeStart({ ...h, store: source.store });
  expect((await h.disk()).state).toBe(version);
  expect(events).toEqual([{ outcome: { kind: "ready", version, discovered: [] }, applied: "rebuilt", session: null }]);
});

it("publishes a rebuild when the checkout index is unusable", async () => {
  const h = await createEngineFixture(directories);
  await rm(join(h.location.stateDir, "index"));
  const { events } = await observeStart(h);
  expect((await h.disk()).state).toBe(h.index.state);
  expect(events).toEqual([{ outcome: { kind: "ready", version: h.index.state, discovered: [] }, applied: "rebuilt", session: null }]);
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
  expect(events).toEqual([{ outcome: { kind: "ready", version, discovered: [] }, applied: null, session: null }]);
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
    applied: null, session: null }]);
});

it("publishes pending work when a checkout at the current version lays its pending entries", async () => {
  const h = await createEngineFixture(directories);
  const index = await h.disk(), entry = index.entries[h.path];
  if (entry?.kind !== "record") throw new Error("Missing the fixture's record entry");
  await writeProjectionIndex(h.location, { ...index, entries: { ...index.entries, [h.path]: { ...entry, pending: true } } });
  const { events } = await observeStart(h);
  expect((await h.disk()).entries[h.path]).toMatchObject({ pending: false });
  expect(events).toEqual([{ outcome: { kind: "ready", version: index.state, discovered: [] }, applied: "pending", session: null }]);
});
