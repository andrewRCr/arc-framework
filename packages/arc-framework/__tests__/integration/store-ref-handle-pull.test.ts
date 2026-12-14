import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { readStateHistory } from "../../src/lib/handoff/state-history.js";
import { createStore, createStoreHandle } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-ports.js";
import { decodeChannel, type DecodeEvent } from "../../src/lib/store/diagnostics.js";
import { retryEndedItemHistory } from "../../src/lib/store/history-retry.js";
import { HistoryRefSchema, RecordReferenceSchema } from "../../src/lib/store/index.js";
import { bindStoreSyncPort } from "../../src/lib/store/operational-sync.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { moveReadStore } from "../helpers/store/move-read-store.js";
import { refSyncFixture } from "../helpers/store/ref-sync.js";
import { success } from "../helpers/store/suite-tools.js";

const provenance = { verb: "start", lifecycleAction: "activate" };

function activeItem(name: string, content = makeMetaFixture(name)) {
  return { action: "put", expected: null, content, placement: { kind: "active" }, provenance,
    reference: RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name } }) } as const;
}

async function endedFixture(layout: "default" | "separate" = "default") {
  const h = await refSyncFixture(layout), mutation = activeItem("ended");
  const record = success(await h.a.store.write(mutation));
  const asOf = success(await h.a.store.version());
  const carrier = activeItem("carrier", makeMetaFixture("carrier", { stateAtHandoff: asOf }));
  success(await h.a.store.write(carrier));
  const active = success(await h.a.store.read({ reference: record.reference }));
  success(await h.a.store.write({ ...mutation, reference: record.reference, expected: active.version,
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") },
    provenance: { verb: "archive", lifecycleAction: "archive" } }));
  await h.a.git(["push", h.remoteName, "refs/arc/*:refs/arc/*"]);
  success(await h.b.store.pull());
  const uid = "uid" in record.reference.owner ? record.reference.owner.uid : undefined;
  const history = HistoryRefSchema.parse(`refs/arc/history/work/${uid}`);
  const ports = createDefaultStorePorts({ checkoutRoot: h.b.root, exec: h.b.exec });
  return { ...h, record, history, ports, input: { reference: record.reference, asOf } };
}

beforeEach(() => vi.stubEnv("ARC_IN_REPO_STORE", ""));
afterEach(() => vi.unstubAllEnvs());

it.each(["review", "handoff"] as const)("retries a %s read after acquiring missing history on a new session at the same version", async caller => {
  const f = await endedFixture();
  const handle = createStoreHandle(f.ports);
  const sessions = new Set<DecodeEvent["session"]>();
  const observe = (event: unknown) => {
    const session = (event as DecodeEvent).session;
    if (session !== null) sessions.add(session);
  };
  decodeChannel.subscribe(observe);
  try {
    const version = success(await handle.store.version());
    success(await handle.store.read({ reference: f.record.reference }));
    expect(await handle.store.read(f.input)).toMatchObject({ status: "refused",
      refusal: { code: "state-unresolvable", historyRefs: [f.history] } });
    const record = caller === "review"
      ? success(await retryEndedItemHistory(handle.store, () => {}).read(f.input))
      : await readStateHistory(() => handle.store.read(f.input), handle.wrapSync(bindStoreSyncPort(createStore(f.ports))), () => {});
    expect(record.content).toBe(makeMetaFixture("ended"));
    expect(success(await handle.store.version())).toBe(version);
    expect(sessions.size).toBe(2);
  } finally { decodeChannel.unsubscribe(observe); await handle.close(); }
});

it("continues from the same state on a fresh session after a failed pull", async () => {
  const f = await endedFixture();
  await f.b.git(["remote", "set-url", f.remoteName, `${f.origin}/missing`]);
  const handle = createStoreHandle(f.ports);
  const sessions = new Set<DecodeEvent["session"]>();
  const observe = (event: unknown) => {
    const session = (event as DecodeEvent).session;
    if (session !== null) sessions.add(session);
  };
  decodeChannel.subscribe(observe);
  try {
    const version = success(await handle.store.version());
    const before = success(await handle.store.read({ reference: f.record.reference }));
    expect(success(await handle.store.pull({ history: [f.history] })).pulls).toMatchObject([{ status: "failed" }]);
    expect(success(await handle.store.read({ reference: f.record.reference }))).toEqual(before);
    expect(success(await handle.store.version())).toBe(version);
    expect(sessions.size).toBe(2);
  } finally { decodeChannel.unsubscribe(observe); await handle.close(); }
});

const stateMoved = { code: "store-moved", class: "recoverable",
  condition: expect.stringMatching(/state moved/iu), remedy: { text: expect.stringMatching(/run the command again/iu) } };

it("refuses a history pull that also brings new state, then reads both on a rerun", async () => {
  const f = await endedFixture();
  const added = success(await f.a.store.write(activeItem("new-state")));
  success(await f.a.store.push());
  const handle = createStoreHandle(f.ports);
  try {
    expect(await handle.store.read(f.input)).toMatchObject({ status: "refused",
      refusal: { code: "state-unresolvable", historyRefs: [f.history] } });
    const retry = retryEndedItemHistory(handle.store, () => {});
    expect.soft(await retry.read(f.input)).toMatchObject({ status: "refused", refusal: stateMoved });
    expect(success(await f.b.store.read(f.input)).content).toBe(makeMetaFixture("ended"));
    expect(success(await f.b.store.read({ reference: added.reference })).content).toBe(makeMetaFixture("new-state"));
  } finally { await handle.close(); }
  const rerun = createStoreHandle(f.ports);
  try {
    expect(success(await rerun.store.read(f.input)).content).toBe(makeMetaFixture("ended"));
    expect(success(await rerun.store.read({ reference: added.reference })).content).toBe(makeMetaFixture("new-state"));
  } finally { await rerun.close(); }
});

it("refuses a changed history ref even though the version held by the session stays the same", async () => {
  const f = await endedFixture();
  success(await f.b.store.pull({ history: [f.history] }));
  const prior = (await f.b.git(["rev-parse", f.history])).stdout;
  const { stdout: tree } = await f.a.git(["rev-parse", `${f.history}^{tree}`]);
  const { stdout: advanced } = await f.a.git(["-c", "user.name=History Writer", "-c", "user.email=history@example.test",
    "commit-tree", tree, "-p", prior, "-m", "Advance retained history"]);
  await f.a.git(["update-ref", f.history, advanced, prior]);
  await f.a.git(["push", f.remoteName, `${f.history}:${f.history}`]);

  const handle = createStoreHandle(f.ports);
  const version = success(await handle.store.version());
  try {
    expect.soft(await handle.store.pull({ history: [f.history] })).toMatchObject({ status: "refused", refusal: stateMoved });
    expect((await f.b.git(["rev-parse", f.history])).stdout).toBe(advanced);
    expect(success(await f.b.store.version())).toBe(version);
  } finally { await handle.close(); }
  const rerun = createStoreHandle(f.ports);
  try {
    expect(success(await rerun.store.version())).toBe(version);
    expect(success(await rerun.store.read(f.input)).content).toBe(makeMetaFixture("ended"));
  } finally { await rerun.close(); }
});

it.each(["default", "separate"] as const)("refuses a move from %s while a history pull is running, then reads without a pull", async layout => {
  const f = await endedFixture(layout);
  const handle = createStoreHandle(f.ports);
  const live = bindStoreSyncPort(createStore(f.ports));
  const sync = handle.wrapSync({ ...live, pull: async refs => {
    const result = await live.pull(refs);
    expect(result.status).toBe("pulled");
    await moveReadStore(f.b.root, f.b.exec, layout);
    return result;
  } });
  try {
    const version = success(await handle.store.version());
    await expect.soft(readStateHistory(() => handle.store.read(f.input), sync, () => {})).rejects.toMatchObject({
      name: "StateHistoryRefusal",
      refusal: { ...stateMoved, condition: expect.stringMatching(/location moved/iu) },
    });
    const rerun = createStoreHandle(f.ports);
    try {
      expect(success(await rerun.store.version())).toBe(version);
      expect(success(await rerun.store.read(f.input)).content).toBe(makeMetaFixture("ended"));
    } finally { await rerun.close(); }
  } finally { await handle.close(); }
});

it("continues from the same state after the sync port's pull rejects", async () => {
  const f = await endedFixture();
  const handle = createStoreHandle(f.ports);
  const failure = new Error("The sync port could not start the pull");
  const sync = handle.wrapSync({ ...bindStoreSyncPort(createStore(f.ports)), pull: async () => { throw failure; } });
  try {
    const version = success(await handle.store.version());
    const before = success(await handle.store.read({ reference: f.record.reference }));
    const pulling = sync.pull([f.history]);
    const reading = handle.store.read({ reference: f.record.reference });
    await expect(pulling).rejects.toBe(failure);
    expect(success(await reading)).toEqual(before);
    expect(success(await handle.store.version())).toBe(version);
  } finally { await handle.close(); }
});
