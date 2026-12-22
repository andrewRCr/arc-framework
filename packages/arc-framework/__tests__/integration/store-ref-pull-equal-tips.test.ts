import { readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { HistoryRefSchema } from "../../src/lib/store/refusal.js";
import { createRefStore, RecordReferenceSchema } from "../../src/lib/store/index.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { createRefClock } from "../helpers/store/ref-clock.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { invokeStoreMigrate } from "../helpers/store/migrate-command.js";
import { identity, projectId } from "../helpers/store/remote-move.js";
import { refSyncFixture } from "../helpers/store/ref-sync.js";
import { success } from "../helpers/store/suite-tools.js";

const reference = RecordReferenceSchema.parse({ kind: "personal/document", key: "notes.md", owner: { type: "person", name: "andrew" } });
const personal = "refs/arc/user/andrew/personal";
const provenance = { verb: "edit", lifecycleAction: "save" };

async function caughtUp() {
  const h = await refSyncFixture();
  success(await h.a.store.write({ action: "put", reference, expected: null, content: "Shared notes.\n", provenance }));
  success(await h.a.store.push());
  await h.b.git(["config", "fetch.unpackLimit", "100000"]);
  success(await h.b.store.pull());
  const tip = (await h.b.git(["rev-parse", personal])).stdout.trim();
  expect((await h.remote("git", ["rev-parse", personal])).stdout.trim()).toBe(tip);
  return { ...h, tip };
}

interface GitStart { event: string; sid: string; argv?: string[] }

afterEach(() => vi.unstubAllEnvs());

it("does no per-ref Git work or locking on a caught-up pull", async () => {
  const h = await caughtUp();
  const locks: string[] = [];
  const store = createRefStore({ ...h.b.ports, lock: async (ref, wait) => {
    const release = await h.b.ports.lock(ref, wait);
    locks.push(ref);
    return release;
  } });
  const path = join(h.b.root, "pull-trace.json");
  vi.stubEnv("GIT_TRACE2_EVENT", path);
  const pulled = success(await store.pull());
  vi.unstubAllEnvs();
  const starts = (await readFile(path, "utf8")).trim().split("\n").map(line => JSON.parse(line) as GitStart)
    .filter(({ event }) => event === "start");
  const rootDepth = Math.min(...starts.map(({ sid }) => sid.split("/").length));
  const topLevel = starts.filter(({ sid }) => sid.split("/").length === rootDepth);
  const listings = topLevel.filter(({ argv }) => argv?.includes("for-each-ref") && argv.includes(personal) && argv.at(-1) === personal);
  expect({ gitStarts: topLevel.length, refLocks: locks.filter(ref => ref === personal), perRefListings: listings.length })
    .toMatchObject({ refLocks: [], perRefListings: 0 });
  expect(pulled.pulls).toMatchObject([{ status: "noop", notices: [] }]);
  expect(success(await store.read({ reference })).content).toBe("Shared notes.\n");
});

it.each(["shared", "item"] as const)("recaptures a moved equal tip during the %s merge", async (pass) => {
  const h = await refSyncFixture();
  const { equal, advancing, advance } = pass === "shared" ? await sharedPair(h) : await itemPair(h);
  success(await h.a.store.push());
  success(await h.b.store.pull());
  const tip = (await h.b.git(["rev-parse", equal])).stdout.trim();
  await advance();
  success(await h.a.store.push());

  let moved = false;
  const store = createRefStore({ ...h.b.ports, execInput: async (args, input, options) => {
    const result = await h.b.ports.execInput(args, input, options);
    if (!moved && args.includes("update-ref") && (input.includes(`\nupdate ${advancing} `) || input.includes(`\ncreate ${advancing} `))) {
      await h.b.git(["update-ref", "-d", equal, tip]);
      moved = true;
    }
    return result;
  } });
  expect(success(await store.pull()).pulls).toMatchObject([{ status: "pulled", notices: [] }]);
  expect(moved).toBe(true);
  expect((await h.b.git(["for-each-ref", "--format=%(objectname)", equal])).stdout.trim()).toBe(tip);
  expect((await h.b.git(["rev-parse", advancing])).stdout).toBe((await h.remote("git", ["rev-parse", advancing])).stdout);
});

type Fixture = Awaited<ReturnType<typeof refSyncFixture>>;

async function sharedPair(h: Fixture) {
  const inbox = RecordReferenceSchema.parse({ kind: "project-inbox/inbox", owner: { type: "project", name: "project" } });
  success(await h.a.store.write({ action: "put", reference: inbox, expected: null, content: "# Project Inbox\n\n## Inbox\n", provenance }));
  return { equal: expandStoredPath(inbox).ref, advancing: personal, advance: async () => {
    success(await h.a.store.write({ action: "put", reference, expected: null, content: "New notes.\n", provenance }));
  } };
}

async function itemPair(h: Fixture) {
  const items = [];
  for (const name of ["alpha", "beta"]) {
    const request = RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name } });
    const created = success(await h.a.store.write({ action: "put", reference: request, expected: null,
      content: makeMetaFixture(name), placement: { kind: "active" }, provenance }));
    items.push({ ...created, ref: expandStoredPath(created.reference).ref, name });
  }
  const [first, later] = items.sort((a, b) => a.ref.localeCompare(b.ref));
  if (!first || !later || !later.version) throw new Error("Expected two live items");
  return { equal: first.ref, advancing: later.ref, advance: async () => {
    success(await h.a.store.write({ action: "put", reference: later.reference, expected: later.version!,
      content: `${makeMetaFixture(later.name)}\nA new paragraph.\n`, placement: { kind: "active" }, provenance }));
  } };
}

it.each(["ordinary wait", "deadline-limited wait"])("pulls through a held equal-tip lock with the %s", async (wait) => {
  const h = await caughtUp(), clock = createRefClock(new Date(0), 0);
  const held = await h.b.ports.lock(personal);
  let nearDeadline = false;
  const store = createRefStore({ ...h.b.ports, ...clock,
    clock: () => nearDeadline ? new Date(119_999) : clock.clock(),
    rawExec: async (args, options) => {
      const result = await h.b.ports.rawExec(args, options);
      if (wait === "deadline-limited wait" && readsEndpoints(args, options?.input, h.tip)) nearDeadline = true;
      return result;
    },
    lock: (ref, waitMs) => h.b.ports.lock(ref, ref === personal ? 0 : waitMs),
  });
  try {
    expect(await store.pull()).toMatchObject({ status: "ok", result: { pulls: [{ status: "noop", notices: [] }] } });
    expect(nearDeadline).toBe(wait === "deadline-limited wait");
  } finally { await held(); }
});

function readsEndpoints(args: readonly string[], input: Uint8Array | undefined, tip: string): boolean {
  return args.includes("cat-file") && new TextDecoder().decode(input) === `${tip}\n${tip}\n`;
}

it("reports an unavailable endpoint even for equal captured tips", async () => {
  const h = await caughtUp(), object = join(h.b.root, ".git", "objects", h.tip.slice(0, 2), h.tip.slice(2));
  let saved: Buffer | undefined;
  const store = createRefStore({ ...h.b.ports, rawExec: async (args, options) => {
    if (!saved && readsEndpoints(args, options?.input, h.tip)) {
      saved = await readFile(object);
      await unlink(object);
    }
    return h.b.ports.rawExec(args, options);
  } });
  try {
    const pulled = success(await store.pull());
    expect(pulled.pulls.flatMap(({ notices }) => notices)).toContainEqual(expect.objectContaining({
      kind: "namespace-corrupt", ref: personal, remedy: { text: expect.stringContaining("Restore or fetch") },
    }));
    expect(saved).toBeDefined();
  } finally { if (saved) await writeFile(object, saved, { mode: 0o444 }); }
  expect((await h.b.git(["rev-parse", personal])).stdout.trim()).toBe(h.tip);
  expect(success(await h.b.store.pull()).pulls).toMatchObject([{ status: "noop", notices: [] }]);
});

it("reports a timeout when the deadline expires at an equal tip's turn", async () => {
  const h = await caughtUp(), clock = createRefClock(new Date(0), 0);
  let armed = true, expired = false;
  const store = createRefStore({ ...h.b.ports, ...clock,
    clock: () => expired ? new Date(120_000) : clock.clock(),
    rawExec: async (args, options) => {
      const result = await h.b.ports.rawExec(args, options);
      if (armed && readsEndpoints(args, options?.input, h.tip)) { armed = false; expired = true; }
      return result;
    },
  });
  expect(success(await store.pull()).pulls).toMatchObject([{ status: "failed", failure: {
    code: "unreachable", cause: "timeout", condition: expect.stringContaining(`deadline expired while waiting for ${personal}`),
    remedy: { text: expect.stringContaining("Retry the pull") },
  } }]);
  expect((await h.b.git(["rev-parse", personal])).stdout.trim()).toBe(h.tip);
  expired = false;
  expect(success(await store.pull()).pulls).toMatchObject([{ status: "noop", notices: [] }]);
});

it("takes the lock when the local tip is ahead of the incoming tip", async () => {
  const h = await caughtUp();
  const base = success(await h.b.store.read({ reference }));
  success(await h.b.store.write({ action: "put", reference, expected: base.version, content: "Local notes.\n", provenance }));
  const tip = (await h.b.git(["rev-parse", personal])).stdout;
  const held = await h.b.ports.lock(personal);
  const store = createRefStore({ ...h.b.ports, lock: (ref, wait) => h.b.ports.lock(ref, ref === personal ? 0 : wait) });
  try {
    expect(await store.pull()).toMatchObject({ status: "refused", refusal: { code: "lock-held" } });
  } finally { await held(); }
  expect(success(await store.pull()).pulls).toMatchObject([{ status: "noop", notices: [] }]);
  expect((await h.b.git(["rev-parse", personal])).stdout).toBe(tip);
});

const quarter = ArchiveQuarterSchema.parse("2026-q4"), archive = `refs/arc/archive/${quarter}`;

async function completedItem(h: Fixture) {
  const name = "closed-item";
  const created = success(await h.a.store.write({ action: "put", expected: null,
    reference: RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name } }),
    content: makeMetaFixture(name), placement: { kind: "completed", quarter }, provenance: { verb: "archive", lifecycleAction: "archive" } }));
  const live = expandStoredPath(created.reference).ref;
  const history = HistoryRefSchema.parse(live.replace("refs/arc/", "refs/arc/history/"));
  return { name, created, live, history };
}

async function reopeningWithRetainedHistory(h: Fixture) {
  const { live, history, created, name } = await completedItem(h);
  success(await h.a.store.push());
  success(await h.b.store.pull({ history: [history] }));
  const historyTip = (await h.b.git(["rev-parse", history])).stdout.trim();
  expect((await h.remote("git", ["rev-parse", history])).stdout.trim()).toBe(historyTip);
  success(await h.a.store.write({ action: "put", reference: created.reference, expected: created.version!,
    content: makeMetaFixture(name), placement: { kind: "active" }, provenance: { verb: "reopen", lifecycleAction: "reopen" } }));
  // the publisher advances the live ref and quarter while the receiver still advertises the old retained history
  await h.a.git(["push", "--atomic", h.remoteName, live, archive]);
  return { ...h, live, history };
}

it("accepts a route deleting its equal-tip history source without retrying the pull", async () => {
  const h = await reopeningWithRetainedHistory(await refSyncFixture());
  const { store, fetches } = countFetches(h);
  expect(success(await store.pull({ history: [h.history] })).pulls).toMatchObject([{ status: "pulled", notices: [] }]);
  expect(fetches()).toBe(1);
  expect((await h.b.git(["for-each-ref", "--format=%(refname)", h.history])).stdout).toBe("");
  expect((await h.b.git(["rev-parse", h.live])).stdout).toBe((await h.remote("git", ["rev-parse", h.live])).stdout);
});

async function lateHistory(h: Fixture, advance: boolean) {
  const name = "late-item";
  const item = success(await h.a.store.write({ action: "put", expected: null,
    reference: RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name } }),
    content: makeMetaFixture(name), placement: { kind: "active" }, provenance: { verb: "start", lifecycleAction: "start" } }));
  const live = expandStoredPath(item.reference).ref;
  const history = HistoryRefSchema.parse(live.replace("refs/arc/", "refs/arc/history/"));
  success(await h.a.store.push()); success(await h.b.store.pull());
  if (advance) success(await h.a.store.write({ action: "put", reference: item.reference, expected: item.version!,
    content: `${makeMetaFixture(name)}\nAn update from another clone.\n`, placement: { kind: "active" }, provenance }));
  // a late history arrives separately while the state remote still holds the earlier live tip
  await h.a.git(["push", h.remoteName, `${live}:${history}`]);
  return { live, history };
}

it("accepts a routed write to a ref also offered at its equal tip without retrying the pull", async () => {
  const h = await refSyncFixture(), { live, history } = await lateHistory(h, true);
  const { store, fetches } = countFetches(h);
  expect(success(await store.pull({ history: [history] })).pulls).toMatchObject([{ status: "pulled", notices: [] }]);
  expect(fetches()).toBe(1);
  expect((await h.b.git(["rev-parse", live])).stdout).toBe((await h.remote("git", ["rev-parse", history])).stdout);
  expect((await h.b.git(["for-each-ref", "--format=%(refname)", history])).stdout).toBe("");
});

it("takes the lock for a routed ref even when its endpoint tips match", async () => {
  const h = await refSyncFixture(), { live, history } = await lateHistory(h, false);
  const release = await h.b.ports.lock(live);
  const store = createRefStore({ ...h.b.ports, lock: (ref, wait) => h.b.ports.lock(ref, ref === live ? 0 : wait) });
  try {
    expect(await store.pull({ history: [history] })).toMatchObject({ status: "refused", refusal: { code: "lock-held" } });
  } finally { await release(); }
  expect(success(await store.pull({ history: [history] })).pulls).toMatchObject([{ notices: [] }]);
  expect((await h.b.git(["for-each-ref", "--format=%(refname)", history])).stdout).toBe("");
});

async function editedCompletedHistory(h: Fixture) {
  const { history, created, name } = await completedItem(h);
  success(await h.a.store.push());
  success(await h.b.store.pull({ history: [history] }));
  const captured = (await h.b.git(["rev-parse", archive])).stdout.trim();
  expect((await h.remote("git", ["rev-parse", archive])).stdout.trim()).toBe(captured);
  const content = `${makeMetaFixture(name)}\nAn edit to the completed item.\n`;
  success(await h.a.store.write({ action: "put", reference: created.reference, expected: created.version!,
    content, placement: { kind: "completed", quarter }, provenance }));
  await h.a.git(["push", h.remoteName, history]);
  return { history, reference: created.reference, captured, content };
}

it("checks an equal-tip quarter before a history merge rebuilds it", async () => {
  const h = await refSyncFixture(), { history, reference, captured, content } = await editedCompletedHistory(h);
  const { store, fetches } = countFetches(h);
  expect(success(await store.pull({ history: [history] })).pulls).toMatchObject([{ status: "pulled", notices: [] }]);
  expect(fetches()).toBe(1);
  expect((await h.b.git(["rev-parse", `${archive}^`])).stdout.trim()).toBe(captured);
  expect(success(await store.read({ reference })).content).toBe(content);
});

function countFetches(h: Fixture) {
  let fetches = 0;
  const store = createRefStore({ ...h.b.ports, exec: (command, args, options) => {
    if (args.includes("fetch")) fetches++;
    return h.b.ports.exec(command, args, options);
  } });
  return { store, fetches: () => fetches };
}


const copyRoot = "refs/arc/tmp/migrate/remote/copy/";
const registry = "refs/arc/project/registry";
const physicalCopyRef = (ref: string) => copyRoot + ref.slice("refs/arc/".length);

describe("remote re-copy", () => {
  it.each(["steady", "raced"] as const)("preserves the complete isolated ref set on a %s copy", async (scenario) => {
    const h = await refSyncFixture(), receiver = await copyReceiver(h);
    const { equal, advancing, advance } = await sharedPair(h);
    const claims = RecordReferenceSchema.parse({ kind: "claims/groom", key: "copy", owner: { type: "person", name: "andrew" } });
    success(await h.a.store.write({ action: "put", reference: claims, expected: null, content: "{}", provenance }));
    await h.a.git(["push", "destination", registry, equal, expandStoredPath(claims).ref]);
    const destination = await stateRefs(receiver);
    await advance();
    await h.a.git(["push", h.remoteName, registry, equal, advancing]);
    const incoming = await stateRefs(args => h.remote("git", args)), ordinary = await stateRefs(h.a.git);
    const tip = destination.get(equal);
    if (!tip) throw new Error("Expected a shared copy ref");
    expect(incoming.get(equal)).toBe(tip);

    const ref = physicalCopyRef(equal), changing = physicalCopyRef(advancing);
    let listings = 0, moved = false;
    await expect(invokeStoreMigrate(["--to", "destination"], { ...h.a.ports, migrateStep: pauseAfterCopy,
      exec: (command, args, options) => {
        if (args.includes("for-each-ref") && args.includes(ref)) listings++;
        return h.a.ports.exec(command, args, options);
      },
      execInput: async (args, input, options) => {
        const result = await h.a.ports.execInput(args, input, options);
        if (scenario === "raced" && !moved && args.includes("update-ref") && input.includes(`\ncreate ${changing} `)) {
          await h.a.git(["update-ref", "-d", ref, tip]);
          moved = true;
        }
        return result;
      },
    })).rejects.toThrow("Paused after remote copy");
    expect(moved).toBe(scenario === "raced");
    await expectCopy(receiver, new Map([...destination, ...incoming]));
    expect(await stateRefs(h.a.git)).toEqual(ordinary);
    if (scenario === "steady") expect(listings).toBe(0);
  });

  it("keeps a route's deletion of an equal-tip history without retrying the copy", async () => {
    const fixture = await refSyncFixture(), receiver = await copyReceiver(fixture);
    const h = await reopeningWithRetainedHistory(fixture);
    const held = await stateRefs(h.b.git);
    await h.b.git(["push", join(h.a.root, "destination.git"), ...held.keys()]);
    const incoming = await stateRefs(args => h.remote("git", args));
    expect(held.get(h.history)).toBeDefined();
    expect(incoming.get(h.history)).toBe(held.get(h.history));
    await copyWithoutRestart(h);
    const expected = new Map([...held, ...incoming]); expected.delete(h.history);
    await expectCopy(receiver, expected);
  });

  it("keeps the routed write to an equal-tip destination", async () => {
    const h = await refSyncFixture(), receiver = await copyReceiver(h);
    const { live, history } = await lateHistory(h, true);
    const held = await stateRefs(h.b.git);
    await h.b.git(["push", join(h.a.root, "destination.git"), ...held.keys()]);
    const incoming = await stateRefs(args => h.remote("git", args));
    const routed = incoming.get(history);
    if (!routed) throw new Error("Expected the incoming history tip");
    expect(held.get(live)).toBeDefined();
    expect(incoming.get(live)).toBe(held.get(live));
    expect(routed).not.toBe(held.get(live));

    await copyWithoutRestart(h);
    const expected = new Map([...held, ...incoming]);
    expected.set(live, routed);
    expected.delete(history);
    await expectCopy(receiver, expected);
  });

  it("keeps the quarter rebuilt after skipping its equal tip", async () => {
    const h = await refSyncFixture(), receiver = await copyReceiver(h);
    const { history, reference, captured, content } = await editedCompletedHistory(h);
    const held = await stateRefs(h.b.git);
    await h.b.git(["push", join(h.a.root, "destination.git"), ...held.keys()]);
    const incoming = await stateRefs(args => h.remote("git", args));
    expect(incoming.get(archive)).toBe(captured);
    expect(held.get(history)).toBeDefined();
    expect(incoming.get(history)).toBeDefined();
    expect(incoming.get(history)).not.toBe(held.get(history));

    await copyWithoutRestart(h);
    expect((await receiver(["rev-parse", `${archive}^`])).stdout.trim()).toBe(captured);
    expect((await receiver(["rev-parse", `${history}^`])).stdout.trim()).toBe(incoming.get(history));
    const { path } = expandStoredPath(reference);
    const archived = (await receiver(["ls-tree", "-r", "--name-only", archive])).stdout.split("\n")
      .find(entry => entry.endsWith(`/${path}`));
    if (!archived) throw new Error("Expected the rebuilt archive record");
    const blob = (await receiver(["rev-parse", `${archive}:${archived}`])).stdout.trim();
    expect((await receiver(["rev-parse", `${history}:${path}`])).stdout.trim()).toBe(blob);
    expect((await receiver(["show", blob])).stdout).toBe(content.trimEnd());
    const expected = new Map([...held, ...incoming]);
    for (const ref of [archive, history]) expected.set(ref, (await receiver(["rev-parse", ref])).stdout.trim());
    await expectCopy(receiver, expected);
  });
});

async function copyWithoutRestart(h: Fixture): Promise<void> {
  const ordinary = await stateRefs(h.a.git);
  let captures = 0;
  await expect(invokeStoreMigrate(["--to", "destination"], { ...h.a.ports, migrateStep: pauseAfterCopy, exec: (command, args, options) => {
    if (args.includes("for-each-ref") && args.at(-1) === copyRoot) captures++;
    return h.a.ports.exec(command, args, options);
  } })).rejects.toThrow("Paused after remote copy");
  expect(await stateRefs(h.a.git)).toEqual(ordinary);
  // a retry would add merge captures beyond the six used to clear, merge and retain the copy
  expect(captures).toBe(6);
}

async function copyReceiver(h: Fixture): Promise<Fixture["a"]["git"]> {
  const destination = join(h.a.root, "destination.git");
  await h.a.git(["init", "--bare", destination]);
  await h.a.git(["remote", "add", "destination", destination]);
  await h.a.git(["config", "remote.destination.arc-state", "off"]);
  success(await h.a.store.write({ action: "put", reference: identity, expected: null, content: JSON.stringify({ projectId }), provenance }));
  return args => h.a.git([`--git-dir=${destination}`, ...args]);
}

async function pauseAfterCopy(step: string): Promise<void> {
  if (step === "remote.copied") throw new Error("Paused after remote copy");
}

async function expectCopy(git: Fixture["a"]["git"], expected: Map<string, string>): Promise<void> {
  const copied = await stateRefs(git);
  const parent = (await git(["rev-parse", `${registry}^`])).stdout.trim();
  expect(parent).toBe(expected.get(registry));
  copied.set(registry, parent);
  expect(copied).toEqual(expected);
}

async function stateRefs(git: Fixture["a"]["git"]): Promise<Map<string, string>> {
  const { stdout } = await git(["for-each-ref", "--format=%(refname) %(objectname)", "refs/arc/"]);
  return new Map(stdout.trim().split("\n").filter(Boolean).flatMap(line => {
    const [ref, tip] = line.split(" ");
    return ref && tip && !ref.startsWith("refs/arc/tmp/") ? [[ref, tip]] : [];
  }));
}
