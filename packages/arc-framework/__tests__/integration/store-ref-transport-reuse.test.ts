/** Exercise named transport reads through publication and migration with native configuration changes. */
import { afterEach, expect, it, vi } from "vitest";
import { createRefStore, RecordReferenceSchema, runStoreMigrate, type RefStorePorts } from "../../src/lib/store/index.js";
import { refSyncFixture } from "../helpers/store/ref-sync.js";
import { success } from "../helpers/store/suite-tools.js";

type Transport = typeof import("../../src/lib/store/ref/effective-transport.js");
type Migration = typeof import("../../src/lib/store/ref/migrate-remote.js");
type Read = Transport["readRemoteTransports"];
type MoveResult = Awaited<ReturnType<Migration["moveRefRemote"]>>;

const { afterRead, namedReads, retryMove } = vi.hoisted(() => ({
  afterRead: vi.fn<(context: Parameters<Read>[0]) => Promise<void>>(),
  namedReads: vi.fn<(fetch: string[], push: string[]) => void>(),
  retryMove: vi.fn<(result: MoveResult) => boolean>(),
}));

vi.mock("../../src/lib/store/ref/effective-transport.js", async importOriginal => {
  const actual = await importOriginal<Transport>();
  const readRemoteTransports: Read = async (context, name) => {
    const result = await actual.readRemoteTransports(context, name);
    if (afterRead.getMockImplementation()) await afterRead(context);
    // Publication compares the named push target. Probe the named fetch form under that same lock too.
    if (namedReads.getMockImplementation()) {
      namedReads(await actual.readNamedTransport(context, name, "fetch"), await actual.readNamedTransport(context, name, "push"));
    }
    return result;
  };
  return { ...actual, readRemoteTransports };
});

vi.mock("../../src/lib/store/ref/migrate-remote.js", async importOriginal => {
  const actual = await importOriginal<Migration>();
  const moveRefRemote: Migration["moveRefRemote"] = async (...args) => {
    const result = await actual.moveRefRemote(...args);
    return retryMove(result) ? actual.moveRefRemote(...args) : result;
  };
  return { ...actual, moveRefRemote };
});

afterEach(() => {
  afterRead.mockReset();
  namedReads.mockReset();
  retryMove.mockReset();
});

const personal = RecordReferenceSchema.parse({ kind: "personal/document", key: "transport.md",
  owner: { type: "person", name: "andrew" } });
const stateRef = "refs/arc/user/andrew/personal";
const trackingRef = "refs/arc-remotes/origin/user/andrew/personal";
const sameRemote = { status: "refused", refusal: { code: "request-invalid", condition: expect.stringContaining("same state remote") } };
type ReadEvent = { form: "fetch" | "push"; urls: string[] };
type Fixture = Awaited<ReturnType<typeof refSyncFixture>>;

async function pendingPublication() {
  const h = await refSyncFixture();
  success(await h.a.store.write({ action: "put", reference: personal, expected: null, content: "pending state\n",
    provenance: { verb: "edit", lifecycleAction: "save" } }));
  return h;
}

type ReadUrl = () => ReturnType<RefStorePorts["exec"]>;

function observeGit(h: Fixture, readUrl: (run: ReadUrl) => ReturnType<ReadUrl> = run => run()) {
  const reads: ReadEvent[] = [];
  const exec: RefStorePorts["exec"] = async (command, args, options) => {
    if (args[0] !== "remote" || args[1] !== "get-url") return h.a.ports.exec(command, args, options);
    const read: ReadEvent = { form: args.includes("--push") ? "push" : "fetch", urls: [] };
    reads.push(read);
    const result = await readUrl(() => h.a.ports.exec(command, args, options));
    read.urls = result.stdout.split(/\r?\n/u).filter(Boolean);
    return result;
  };
  return { exec, reads };
}

function readsFor(url: string): ReadEvent[] {
  return [{ form: "fetch", urls: [url] }, { form: "push", urls: [url] }];
}

it("shares one Git read per form between readers under the same comparison lock", async () => {
  const h = await pendingPublication();
  const { exec, reads } = observeGit(h);
  namedReads.mockImplementation(() => {});
  let locked = false, changed = false;
  afterRead.mockImplementation(async () => {
    if (!locked || changed) return;
    changed = true;
    await h.a.git(["remote", "set-url", "origin", h.b.root]);
    expect((await h.a.git(["remote", "get-url", "origin"])).stdout.trim()).toBe(h.b.root);
  });
  // Keep the receiver stable when Git is subsequently asked to send state.
  const ports: RefStorePorts = { ...h.a.ports, exec, lock: async (ref, waitMs) => {
    const release = await h.a.ports.lock(ref, waitMs);
    if (ref !== "layout") return release;
    locked = true;
    return async () => {
      locked = false;
      try { await h.a.git(["remote", "set-url", "origin", h.origin]); }
      finally { await release(); }
    };
  } };
  const result = success(await createRefStore(ports).push());
  expect(result.publishes).toContainEqual(expect.objectContaining({ status: "pushed" }));
  expect(changed).toBe(true);
  // one check for a single push address before the lock, then admission and tracking under it
  expect(namedReads.mock.calls).toEqual(Array.from({ length: 3 }, () => [[h.origin], [h.origin]]));
  expect(reads).toEqual([...readsFor(h.origin), ...readsFor(h.origin), ...readsFor(h.origin)]);
});

it("sees replacement URLs under the comparison lock after publication", async () => {
  const h = await pendingPublication();
  const alias = "arc-transport-source:";
  await h.a.git(["remote", "set-url", "origin", alias]);
  await h.a.git(["config", `url.${h.origin}.insteadOf`, alias]);
  const { exec, reads } = observeGit(h);
  let accepted = false;
  namedReads.mockImplementation(() => {});
  const ports: RefStorePorts = { ...h.a.ports, exec: async (...args) => {
    const result = await exec(...args);
    if (args[1].includes("push")) accepted = true;
    return result;
  }, lock: async (ref, waitMs) => {
    if (ref === "layout" && accepted) {
      await h.a.git(["config", "--unset-all", `url.${h.origin}.insteadOf`]);
      await h.a.git(["config", `url.${h.b.root}.insteadOf`, alias]);
    }
    return h.a.ports.lock(ref, waitMs);
  } };
  const result = success(await createRefStore(ports).push());
  expect(result.publishes).toContainEqual(expect.objectContaining({ status: "pushed" }));
  expect((await h.remote("git", ["for-each-ref", "--format=%(objectname)", stateRef])).stdout.trim()).not.toBe("");
  expect((await h.a.git(["for-each-ref", "--format=%(objectname)", trackingRef])).stdout.trim()).toBe("");
  expect(namedReads.mock.calls).toEqual([[[h.origin], [h.origin]], [[h.origin], [h.origin]], [[h.b.root], [h.b.root]]]);
  expect(reads).toEqual([...readsFor(h.origin), ...readsFor(h.origin), ...readsFor(h.b.root)]);
});

it("reads fresh URLs after the operation changes its own configuration", async () => {
  const h = await refSyncFixture();
  const { exec, reads } = observeGit(h);
  afterRead.mockImplementationOnce(async context => {
    await context.exec("git", ["config", "remote.origin.url", h.b.root], { cwd: context.checkoutRoot });
  });
  expect(await runStoreMigrate({ ...h.a.ports, exec }, { to: "origin", trial: true })).toMatchObject(sameRemote);
  expect(reads).toEqual([...readsFor(h.origin), ...readsFor(h.b.root)]);
});

it("reads fresh URLs when another Git process changes them between store calls", async () => {
  const h = await refSyncFixture();
  const { exec, reads } = observeGit(h);
  const ports = { ...h.a.ports, exec };
  expect(await runStoreMigrate(ports, { to: "origin", trial: true })).toMatchObject(sameRemote);
  await h.a.git(["remote", "set-url", "origin", h.b.root]);
  expect(await runStoreMigrate(ports, { to: "origin", trial: true })).toMatchObject(sameRemote);
  expect(reads).toEqual([...readsFor(h.origin), ...readsFor(h.b.root)]);
});

it("retries a failed Git read in the same operation", async () => {
  const h = await refSyncFixture();
  let first = true;
  const { exec, reads } = observeGit(h, async run => {
    if (!first) return run();
    first = false;
    await h.a.git(["remote", "rename", "origin", "missing-origin"]);
    try { return await run(); }
    finally {
      await h.a.git(["remote", "rename", "missing-origin", "origin"]);
      await h.a.git(["remote", "set-url", "origin", h.b.root]);
    }
  });
  retryMove.mockImplementation(result => {
    expect(result).toMatchObject({ status: "refused", refusal: { code: "move-unfinished",
      condition: expect.stringContaining("could not be resolved") } });
    return true;
  });
  expect(await runStoreMigrate({ ...h.a.ports, exec }, { to: "origin", trial: true })).toMatchObject(sameRemote);
  expect(reads).toEqual([{ form: "fetch", urls: [] }, ...readsFor(h.b.root)]);
});
