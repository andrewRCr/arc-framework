/** session entry takes its store snapshot after synchronization */
import { appendFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { createSessionStatusContext } from "../../src/handlers/status/session-context.js";
import { usesStatusReadSession } from "../../src/handlers/status/read-session.js";
import { createRawGitExec } from "../../src/lib/io-context.js";
import { createProjectIdentityReader } from "../../src/lib/store/project-identity.js";
import { decodeChannel, type DecodeEvent } from "../../src/lib/store/diagnostics.js";
import type { StoreHandle } from "../../src/lib/store/create.js";
import { moveReadStore } from "../helpers/store/move-read-store.js";
import { seed, success, update } from "../helpers/store/suite-tools.js";
import { failOnSessionWrites } from "../helpers/store/read-only-session-handle.js";
import { readGitTrace, readSessionCli, readSessionFixture, tipListings } from "../helpers/store/read-session-cli.js";
import { timeLimit } from "../helpers/time-limit.js";

const readOnlyHandle = failOnSessionWrites();

const binding = vi.hoisted(() => ({
  live: false,
  wrap: undefined as ((handle: StoreHandle) => StoreHandle) | undefined,
  reject: false,
  afterPull: undefined as (() => Promise<void>) | undefined,
}));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStoreHandle: (...args: Parameters<typeof original.createStoreHandle>) => {
    const handle = original.createStoreHandle(...args);
    if (binding.live) return { ...handle, store: original.createStore(...args) };
    return readOnlyHandle(binding.wrap?.(handle) ?? handle);
  } };
});
vi.mock("../../src/lib/store/operational-sync.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/operational-sync.js")>();
  return { ...original, bindStoreSyncPort: (...args: Parameters<typeof original.bindStoreSyncPort>) => {
    const sync = original.bindStoreSyncPort(...args);
    return { ...sync, pull: async (refs: Parameters<typeof sync.pull>[0]) => {
      if (binding.reject) throw new Error("The store transport could not start.");
      const result = await sync.pull(refs);
      await binding.afterPull?.();
      return result;
    } };
  } };
});

const status = ["status", "--session-init", "--json"];
const agenda = ["agenda", "session-init", "--errand", "--json"];
const capture = "# User Inbox\n\n## Errand\n\n### `[ ]` **Arrived from origin**\n\n"
  + "- _Id:_ `0a1b2c3d`\n- _Created:_ `2026-11-01`\n- _Remind:_ `true`\n\nBody\n";

function sessionCaptures(events: Awaited<ReturnType<typeof readGitTrace>>) {
  return tipListings(events).filter(event => event.argv?.includes("--format=%(objectname) %(refname)")
    && !event.argv.includes("--exclude=refs/arc/history/"));
}

async function remoteInboxFixture() {
  const f = await readSessionFixture();
  const ref = f.reference("personal/inbox");
  await seed(f, ref, capture);
  await f.exec("git", ["push", "origin", "refs/arc/*:refs/arc/*"]);
  // leave the origin's inbox ahead of this checkout
  await f.exec("git", ["update-ref", "-d", "refs/arc/user/test-user/personal"]);
  return f;
}

it("opens its first store capture after the pull and reports the incoming inbox", async () => {
  const f = await remoteInboxFixture();
  const traceFile = join(f.root, ".git", "session-start.json");
  let pullEnd: number | undefined;
  binding.afterPull = async () => { pullEnd = (await readGitTrace(traceFile)).length; };
  const output = await readSessionCli(f.root, status, { traceFile }).finally(() => { binding.afterPull = undefined; });
  expect(output.exitCode, output.stderr).toBe(0);
  expect(JSON.parse(output.stdout)).toMatchObject({ user: { ok: true, value: { status: "pulled" } },
    inboxState: { ok: true, value: { routableCount: 1 } } });
  const events = await readGitTrace(traceFile);
  expect(pullEnd).toBeDefined();
  expect(events.slice(0, pullEnd).some(event => event.event === "start" && event.argv?.includes("fetch")
    && event.argv.includes("--stdin"))).toBe(true);
  expect(sessionCaptures(events.slice(pullEnd))).toHaveLength(1);
});

it("runs the probes that do not read the store while the pull is still running", async () => {
  const f = await remoteInboxFixture();
  const traceFile = join(f.root, ".git", "held-pull.json");
  let readRemoteDuringPull = false;
  binding.afterPull = async () => {
    readRemoteDuringPull = await vi.waitFor(async () => {
      const started = (await readGitTrace(traceFile)).some(event => event.event === "start" && event.argv?.includes("ls-remote"));
      if (!started) throw new Error("No remote read has started.");
      return true;
    }, { timeout: timeLimit("derived12975ms"), interval: 50 }).catch(() => false);
  };
  const output = await readSessionCli(f.root, status, { traceFile }).finally(() => { binding.afterPull = undefined; });
  expect(output.exitCode, output.stderr).toBe(0);
  expect(JSON.parse(output.stdout)).toMatchObject({ user: { ok: true, value: { status: "pulled" } },
    inboxState: { ok: true, value: { routableCount: 1 } } });
  expect(readRemoteDuringPull).toBe(true);
});

it("reads local state after a rejected pull", async () => {
  const f = await readSessionFixture();
  await seed(f, f.reference("personal/inbox"), capture);
  const traceFile = join(f.root, ".git", "rejected-pull.json");
  binding.reject = true;
  const output = await readSessionCli(f.root, status, { traceFile }).finally(() => { binding.reject = false; });
  expect(output.exitCode, output.stderr).toBe(0);
  expect(JSON.parse(output.stdout)).toMatchObject({
    user: { ok: false, error: { message: "The store transport could not start." } },
    inboxState: { ok: true, value: { routableCount: 1 } },
  });
  expect(tipListings(await readGitTrace(traceFile))).toHaveLength(1);
});

it("opens one capture on demand with remote sync disabled", async () => {
  const f = await remoteInboxFixture();
  await writeFile(join(f.root, ".arc/system/arc-config.yml"), "branch.base: main\nsession.remote_sync: disabled\n");
  const traceFile = join(f.root, ".git", "local-only.json");
  const output = await readSessionCli(f.root, status, { traceFile });
  expect(output.exitCode, output.stderr).toBe(0);
  expect(JSON.parse(output.stdout)).toMatchObject({ user: { ok: true, value: null },
    inboxState: { ok: true, value: { routableCount: 0 } } });
  const events = await readGitTrace(traceFile);
  expect(events.some(event => event.event === "start" && event.argv?.includes("fetch"))).toBe(false);
  expect(tipListings(events)).toHaveLength(1);
});

it("reads the store without pulling when the user identity is absent", async () => {
  const f = await readSessionFixture();
  await seed(f, f.reference("personal/inbox"), capture);
  await f.exec("git", ["config", "--unset", "arc.identity"]);
  await f.exec("git", ["config", "user.name", "+++"]);
  const traceFile = join(f.root, ".git", "no-identity.json");
  const output = await readSessionCli(f.root, status, { traceFile });
  expect(output.exitCode, output.stderr).toBe(0);
  expect(JSON.parse(output.stdout)).toMatchObject({ identity: { identity: null },
    user: { ok: false, error: { kind: "identity-missing" } } });
  const events = await readGitTrace(traceFile);
  expect(events.some(event => event.event === "start" && event.argv?.includes("fetch"))).toBe(false);
  const raw = createRawGitExec(f.root);
  const context = await createSessionStatusContext(f.root, f.exec, raw, raw, undefined,
    usesStatusReadSession(undefined, { sessionInit: true }) ? { readSession: true } : undefined);
  expect(context.identity).toBeNull();
  if (!context.store) throw new Error("The context did not bind its store.");
  const sessions = new Set<string>();
  const observe = (event: unknown) => {
    const { session } = event as DecodeEvent;
    if (session !== null) sessions.add(session);
  };
  decodeChannel.subscribe(observe);
  try {
    expect(await createProjectIdentityReader(context.store)()).toBe(f.projectId);
    expect(sessions.size).toBe(1);
  } finally {
    decodeChannel.unsubscribe(observe);
    await context.closeStore?.();
  }
});


async function cleanSessionFixture() {
  const f = await readSessionFixture();
  await appendFile(join(f.root, ".git", "info", "exclude"), "\n.arc-fixture/\n");
  return f;
}

it.each([status, agenda].map(args => ({ args })))("prints the live snapshot for $args despite a later inbox edit", async ({ args }) => {
  const f = await cleanSessionFixture();
  const inbox = await seed(f, f.reference("personal/inbox"), capture);
  // settle any tracking state before comparing the two runs
  await readSessionCli(f.root, status);
  binding.live = true;
  const live = await readSessionCli(f.root, args).finally(() => { binding.live = false; });
  expect(live.exitCode, live.stderr).toBe(0);
  expect(JSON.parse(live.stdout).mode).toBe(args[0] === "status" ? "session-init" : "agenda");
  expect(live.stdout).toContain(args[0] === "status" ? '"routableCount":1' : "Arrived from origin");

  binding.wrap = handle => {
    const editInbox = async () => {
      const version = await handle.store.version();
      success(await f.store.write(update(f, inbox, "# User Inbox\n")));
      return version;
    };
    let edited: ReturnType<typeof editInbox> | undefined;
    return { ...handle, store: { ...handle.store, version: () => edited ??= editInbox() } };
  };
  const snapshot = await readSessionCli(f.root, args).finally(() => { binding.wrap = undefined; });
  expect(success(await f.store.read({ reference: inbox.reference })).content).toBe("# User Inbox\n");
  expect(snapshot).toEqual(live);
});

it("lists the store tips once after pulling for both the agenda's probes and its inbox compile", async () => {
  const f = await remoteInboxFixture();
  await appendFile(join(f.root, ".git", "info", "exclude"), "\n.arc-fixture/\n");
  const traceFile = join(f.root, ".git", "agenda.json");
  let pullEnd: number | undefined;
  binding.afterPull = async () => { pullEnd = (await readGitTrace(traceFile)).length; };
  const output = await readSessionCli(f.root, agenda, { traceFile }).finally(() => { binding.afterPull = undefined; });
  expect(output.exitCode, output.stderr).toBe(0);
  expect(output.stdout).toContain("Arrived from origin");
  expect(pullEnd).toBeDefined();
  expect(tipListings((await readGitTrace(traceFile)).slice(pullEnd))).toHaveLength(1);
});

it.each([status, agenda].map(args => ({ args })))("refuses $args when a probe consumes a move and the layout returns", async ({ args }) => {
  const f = await cleanSessionFixture();
  const reference = f.reference("project-registry/identity");
  let detected: string | undefined;
  binding.wrap = handle => {
    const moveOnFirstVersion = async () => {
      success(await handle.store.read({ reference }));
      const directory = await moveReadStore(f.root, f.exec, "default");
      try {
        const result = await handle.store.version();
        if (result.status === "refused") detected = result.refusal.code;
        return result;
      } finally {
        await rename(directory, `${directory}-returned`);
      }
    };
    let first: ReturnType<typeof moveOnFirstVersion> | undefined;
    return { ...handle, store: { ...handle.store, version: () => first ??= moveOnFirstVersion() } };
  };
  const output = await readSessionCli(f.root, args).finally(() => { binding.wrap = undefined; });
  expect.soft(detected).toBe("store-moved");
  expect.soft(output.exitCode).toBe(1);
  const condition = expect.stringMatching(/location moved/iu);
  expect(JSON.parse(output.stdout)).toEqual(args[0] === "status" ? { status: "refused", refusal: {
    code: "store-moved", class: "recoverable", condition, store: expect.any(String), remedy: { text: "Run the command again." },
  } } : { code: "store-moved", flags: [], row: null, remedy: expect.stringMatching(/location moved.*Run the command again/iu) });
  const rerun = await readSessionCli(f.root, args);
  expect(rerun.exitCode, rerun.stderr).toBe(0);
});
