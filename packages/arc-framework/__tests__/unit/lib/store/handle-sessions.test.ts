/** a command's store handle goes on after a pull only when the capture taken after it shows the ended session's state */
import { expect, it } from "vitest";
import type { StoreHandle } from "../../../../src/lib/store/create.js";
import { createCommandStore, type CommandReadSession } from "../../../../src/lib/store/handle-sessions.js";
import type { Store } from "../../../../src/lib/store/index.js";
import { consumePull, pullHistoryForRetry } from "../../../../src/lib/store/pull-consumption.js";
import type { StoreMovedRefusal } from "../../../../src/lib/store/refusal.js";
import { StoreRefusalError } from "../../../../src/lib/store/refusal-error.js";
import type { PullNotice } from "../../../../src/lib/store/sync.js";
import { makeGitProcessError } from "../../../helpers/git-exec-fake.js";
import { createLifecycleHarness, lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";

const tipListing = makeGitProcessError({ command: "git", args: ["for-each-ref", "refs/arc/"], exitCode: 128,
  stderr: "fatal: unable to read refs" });
const moved: StoreMovedRefusal = { code: "store-moved", class: "recoverable", store: "/repository/.git",
  condition: "The store state moved while the command was running.", remedy: { text: "Run the command again." } };

/** a session over the live store with controlled outcomes at the capture boundary */
async function commandStore(options: { recapture: "fails" | "matches" | "moves"; pull?: Store["pull"];
  maintain?: Store["maintain"]; history?: Store["history"]; close?: () => Promise<void>; checkLocation?: () => Promise<void> }) {
  const h = createLifecycleHarness();
  const meta = await h.seedMeta("current");
  const live: Store = { capabilities: h.store.capabilities, read: input => h.store.read(input),
    write: input => h.store.write(input), list: input => h.store.list(input), batch: input => h.store.batch(input),
    version: () => h.store.version(), history: options.history ?? (input => h.store.history(input)), changes: input => h.store.changes(input),
    lookup: input => h.store.lookup(input), push: input => h.store.push(input), maintain: options.maintain ?? (() => h.store.maintain()),
    pull: options.pull ?? (input => h.store.pull(input)) };
  const openSession = async (prior?: CommandReadSession): Promise<CommandReadSession> => {
    if (prior && options.recapture === "fails") throw tipListing;
    if (prior && options.recapture === "moves") throw new StoreRefusalError(moved, true);
    return { store: live, close: options.close ?? (async () => {}),
      checkLocation: options.checkLocation ?? (async () => {}), wrapExec: exec => exec, location: { commonDir: "/repository/.git", gitDir: null }, tipsWithHistory: new Map() };
  };
  const handle = createCommandStore(live, openSession);
  const rewrite = { action: "put" as const, reference: meta.reference, expected: meta.version, content: `${meta.content}\nEdited.\n`,
    placement: { kind: "active" as const }, provenance: { verb: "edit", lifecycleAction: "edit" } };
  return { handle, live, meta, rewrite };
}

it("stops the command when the capture after a pull fails, refusing later changes and failing the close", async () => {
  const f = await commandStore({ recapture: "fails" });
  lifecycleSuccess(await f.handle.store.read({ reference: f.meta.reference }));
  await expect(f.handle.store.pull()).rejects.toBe(tipListing);
  await expect(f.handle.store.write(f.rewrite)).rejects.toBe(tipListing);
  await expect(f.handle.store.pull()).rejects.toBe(tipListing);
  await expect(f.handle.close()).rejects.toBe(tipListing);
  expect(lifecycleSuccess(await f.live.read({ reference: f.meta.reference })).content).toBe(f.meta.content);
});

it("goes on after a failed pull whose capture shows the ended session's state", async () => {
  const failure = new Error("The state remote is unreachable");
  const f = await commandStore({ recapture: "matches", pull: async () => { throw failure; } });
  lifecycleSuccess(await f.handle.store.read({ reference: f.meta.reference }));
  await expect(f.handle.store.pull()).rejects.toBe(failure);
  expect(lifecycleSuccess(await f.handle.store.read({ reference: f.meta.reference })).content).toBe(f.meta.content);
  lifecycleSuccess(await f.handle.store.write(f.rewrite));
  await expect(f.handle.close()).resolves.toBeUndefined();
});

const trackedRef = "refs/remotes/origin/arc/project/registry";
const notice: PullNotice = { kind: "tracking-update-failed", ref: trackedRef,
  condition: `Could not update ${trackedRef}.`, remedy: { text: "Pull again." } };
const appliedPull: Store["pull"] = async () => ({ status: "ok", result: { states: [],
  pulls: [{ status: "pulled", role: "state", remote: "origin", families: ["project-registry"], notices: [notice] }] } });
const renderedNotice = `${notice.condition} ${notice.remedy.text}`;

it("keeps the notice of a pull before the first read", async () => {
  const { handle } = await commandStore({ recapture: "matches", pull: appliedPull });
  await expect(handle.sync.pull()).resolves.toMatchObject({ status: "pulled" });
  await expect(handle.close()).resolves.toBeUndefined();
  expect(handle.unwrittenPulls().flatMap(pull => consumePull(pull).notices)).toEqual([renderedNotice]);
});

it("keeps the notice of a sync pull when recapture finds a move", async () => {
  const { handle, meta } = await commandStore({ recapture: "moves", pull: appliedPull });
  lifecycleSuccess(await handle.store.read({ reference: meta.reference }));
  await expect(handle.sync.pull()).rejects.toBeInstanceOf(StoreRefusalError);
  await expect(handle.close()).resolves.toEqual(moved);
  expect(handle.unwrittenPulls().flatMap(pull => consumePull(pull).notices)).toEqual([renderedNotice]);
});

it("keeps the notice of a pull when recapture fails without a move", async () => {
  const { handle, meta } = await commandStore({ recapture: "fails", pull: appliedPull });
  lifecycleSuccess(await handle.store.read({ reference: meta.reference }));
  await expect(handle.sync.pull()).rejects.toBe(tipListing);
  await expect(handle.close()).rejects.toBe(tipListing);
  expect(handle.unwrittenPulls().flatMap(pull => consumePull(pull).notices)).toEqual([renderedNotice]);
});

it("keeps the notice of a store pull returned as a move refusal", async () => {
  const { handle, meta } = await commandStore({ recapture: "moves", pull: appliedPull });
  lifecycleSuccess(await handle.store.read({ reference: meta.reference }));
  await expect(handle.store.pull()).resolves.toEqual({ status: "refused", refusal: moved });
  await expect(handle.close()).resolves.toEqual(moved);
  expect(handle.unwrittenPulls().flatMap(pull => consumePull(pull).notices)).toEqual([renderedNotice]);
});

it("leaves out the notice already written by a history retry on the handle's store", async () => {
  const { handle, meta } = await commandStore({ recapture: "matches", pull: appliedPull });
  lifecycleSuccess(await handle.store.read({ reference: meta.reference }));
  const written: string[] = [];
  await expect(pullHistoryForRetry(handle.store, [], line => written.push(line))).resolves.toBe(true);
  await expect(handle.close()).resolves.toBeUndefined();
  const unwritten = handle.unwrittenPulls().flatMap(pull => consumePull(pull).notices);
  expect([...written, ...unwritten]).toEqual([renderedNotice]);
});

const maintainingChanges = {
  "store maintenance": (handle: StoreHandle) => handle.store.maintain(),
  "sync maintenance": (handle: StoreHandle) => handle.sync.maintain(),
  "store pull": (handle: StoreHandle) => handle.store.pull(),
  "sync pull": (handle: StoreHandle) => handle.sync.pull(),
};
const maintainingNames = Object.keys(maintainingChanges) as (keyof typeof maintainingChanges)[];

function gate() {
  let open!: () => void;
  const opened = new Promise<void>(resolve => { open = resolve; });
  return { open, opened };
}

/** a handle whose history read stays in flight until it is released, recording when its reader closes and live work starts */
async function storeWithHeldRead(result?: Awaited<ReturnType<Store["history"]>>) {
  const events: string[] = [];
  const started = gate(), release = gate();
  const f = await commandStore({
    recapture: "matches",
    history: async () => { started.open(); await release.opened; return result ?? { status: "ok", result: [] }; },
    close: async () => { events.push("reader closed"); },
    checkLocation: async () => { events.push("location checked"); },
    maintain: async () => { events.push("operation"); return { status: "ok", result: { measurements: null } }; },
    pull: async input => { events.push("operation"); return appliedPull(input); },
  });
  const reading = f.handle.store.history({ reference: f.meta.reference });
  await started.opened;
  return { ...f, events, reading, release: release.open };
}

const settleQueue = () => new Promise(resolve => setTimeout(resolve, 5));

it.each(maintainingNames)("closes the ended session's reader, then checks the location, before %s starts", async name => {
  const { handle, events, reading, release } = await storeWithHeldRead();
  const change = maintainingChanges[name](handle);
  await settleQueue();
  expect(events).toEqual([]);
  release();
  await Promise.all([reading, change]);
  expect(events).toEqual(["reader closed", "location checked", "operation"]);
  await expect(handle.close()).resolves.toBeUndefined();
});

it.each(["write", "batch"] as const)("finishes a %s while a read of the ended session is in flight", async name => {
  const { handle, events, reading, release, rewrite } = await storeWithHeldRead();
  const { provenance, ...mutation } = rewrite;
  if (name === "write") lifecycleSuccess(await handle.store.write(rewrite));
  else lifecycleSuccess(await handle.store.batch({ writes: [mutation], provenance }));
  expect(events).toEqual(["location checked"]);
  release();
  await reading;
  await expect(handle.close()).resolves.toBeUndefined();
});

it.each(maintainingNames)("waits for the reader an earlier write left open before %s starts", async name => {
  const { handle, events, reading, release, rewrite } = await storeWithHeldRead();
  lifecycleSuccess(await handle.store.write(rewrite));
  events.length = 0;
  const change = maintainingChanges[name](handle);
  await settleQueue();
  expect(events).toEqual([]);
  release();
  await Promise.all([reading, change]);
  expect(events).toEqual(["reader closed", "operation"]);
  await expect(handle.close()).resolves.toBeUndefined();
});

it.each(maintainingNames)("keeps %s from starting when a read it waits for finds the store moved", async name => {
  const { handle, events, reading, release } = await storeWithHeldRead({ status: "refused", refusal: moved });
  const change = maintainingChanges[name](handle).then(result => result, (error: unknown) => error);
  await settleQueue();
  release();
  await expect(reading).resolves.toEqual({ status: "refused", refusal: moved });
  const result = await change;
  if (name.startsWith("store")) expect(result).toEqual({ status: "refused", refusal: moved });
  else expect(result).toBeInstanceOf(StoreRefusalError);
  expect(events).not.toContain("operation");
  await expect(handle.close()).resolves.toEqual(moved);
});

it("starts a pull without waiting for the session a later change ends", async () => {
  const { handle, meta, rewrite } = await commandStore({ recapture: "matches", pull: appliedPull });
  lifecycleSuccess(await handle.store.read({ reference: meta.reference }));
  const [pulled, written] = await Promise.all([handle.store.pull(), handle.store.write(rewrite)]);
  lifecycleSuccess(pulled);
  lifecycleSuccess(written);
  await expect(handle.close()).resolves.toBeUndefined();
});
