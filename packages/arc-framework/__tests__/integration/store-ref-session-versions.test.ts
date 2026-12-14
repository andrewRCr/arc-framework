import { describe, expect, it } from "vitest";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { setImmediate } from "node:timers/promises";
import type { GitBatchReadScope } from "../../src/lib/git/batch-reader.js";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { withRefReadSession } from "../../src/lib/store/create.js";
import { decodeChannel, type DecodeEvent } from "../../src/lib/store/diagnostics.js";
import { OwnerIdentitySchema, RecordReferenceSchema } from "../../src/lib/store/identity.js";
import type { RefStorePorts } from "../../src/lib/store/ports.js";
import { makeGitExecInput } from "../helpers/integration.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createRefReadFixture } from "../helpers/store/ref-read.js";
import { plantRef, removeLooseObject, type RefFormat } from "../helpers/store/ref-plant.js";
import { success } from "../helpers/store/suite-tools.js";

const provenance = { verb: "test-read", lifecycleAction: "update" };
const slug = SlugSchema.parse("alpha");
const byName = RecordReferenceSchema.parse({ owner: { type: "work-item", name: slug }, kind: "work-item/meta" });
const content = makeMetaFixture(slug);
const changed = content + "\nUpdated after the first version.\n";
const keeper = "refs/arc/tmp/version";
const workUid = "12345678-1234-4234-8234-123456789abc";
const workRef = `refs/arc/work/${workUid}`;
const personalList = { family: "personal" } as const;

async function readKeeper(f: Awaited<ReturnType<typeof createRefReadFixture>>): Promise<string> {
  return (await f.exec("git", ["for-each-ref", "--format=%(objectname)", keeper])).stdout.trim();
}

async function holdKeeperLock(root: string, format: RefFormat): Promise<string> {
  const lock = join(root, ".git", format === "reftable" ? "reftable/tables.list.lock" : `${keeper}.lock`);
  await mkdir(dirname(lock), { recursive: true });
  await writeFile(lock, "Held by another Git writer\n");
  return lock;
}

function withoutGitLockWait(ports: RefStorePorts): RefStorePorts {
  return { ...ports, execInput: (args, input, options) => ports.execInput(args.map(arg =>
    arg.replace(/^(reftable\.lockTimeout|core\.filesRefLockTimeout)=5000$/u, "$1=0")), input, options) };
}

async function overlapListingAndVersion(ports: RefStorePorts) {
  let keeperStarted!: () => void;
  const started = new Promise<void>(resolve => { keeperStarted = resolve; });
  let resumeKeeper!: () => void;
  const paused = new Promise<void>(resolve => { resumeKeeper = resolve; });
  let pauseNext = true;
  const pausedPorts: RefStorePorts = { ...ports, execInput: async (args, input, options) => {
    if (pauseNext && args.includes("update-ref") && input.includes(`create ${keeper} `)) {
      pauseNext = false;
      keeperStarted();
      await paused;
    }
    return ports.execInput(args, input, options);
  } };
  return withRefReadSession(pausedPorts, async (store) => {
    const listing = store.list(personalList);
    await Promise.race([started, listing.then(() => { throw new Error("Listing returned before attempting to retain"); })]);
    const version = store.version();
    // Let version reach retention while the listing is still paused at the Git boundary.
    await setImmediate();
    resumeKeeper();
    return Promise.all([listing, version]);
  });
}

async function fixture(layout: "default" | "separate") {
  const f = await createRefReadFixture();
  if (layout === "separate") await f.exec("git", ["config", "remote.origin.arc-state", "off"]);
  const gitDir = layout === "separate" ? join(f.root, ".git", "arc", "store") : undefined;
  const gitArgs = gitDir ? [`--git-dir=${gitDir}`] : [];
  const personal = RecordReferenceSchema.parse({ owner: { type: "person", name: "andrew" },
    kind: "personal/document", key: "scratch/notes.md" });
  success(await f.store.write({ action: "put", expected: null, reference: personal, content: "Personal notes\n", provenance }));
  const first = success(await f.store.write({ action: "put", expected: null, reference: byName,
    content, placement: { kind: "active" }, provenance }));
  const from = success(await f.store.version());
  if (!first.version) throw new Error("The seeded record has no version");
  const second = success(await f.store.write({ action: "put", expected: first.version, reference: first.reference,
    content: changed, placement: { kind: "active" }, provenance }));
  const to = success(await f.store.version());
  return { ...f, from, to, second, reference: first.reference, gitDir, gitArgs };
}

describe.each(["default", "separate"] as const)("session versions (%s)", (layout) => {
  it("acquires a saved manifest once for two listings", async () => {
    const f = await fixture(layout);
    const queried: string[] = [];
    const ports: typeof f.ports = { ...f.ports, rawExec: (args, options) => {
      if (args.includes("cat-file") && args.includes("--batch") && options?.input) {
        queried.push(...new TextDecoder().decode(options.input).trim().split("\n"));
      }
      return f.ports.rawExec(args, options);
    } };
    const input = { family: "work-item", asOf: f.from } as const;
    const original = await f.store.list(input);
    expect(success(original)).toMatchObject({ asOf: f.from, records: [{ content }] });
    await withRefReadSession(ports, async (store) => {
      const before = f.processes();
      expect(await store.list(input)).toEqual(original);
      expect(await store.list(input)).toEqual(original);
      expect(f.processes() - before).toBe(0);
    });
    expect(queried.filter(query => query === f.from)).toHaveLength(1);
  });

  it("lists the saved version after an unrelated manifest directory is lost and the reader reopens", async () => {
    const f = await fixture(layout);
    const directory = (await f.exec("git", [...f.gitArgs, "rev-parse", `${f.from}:user`])).stdout.trim();
    const bytes = (await f.ports.rawExec([...f.gitArgs, "cat-file", "tree", directory])).stdout;
    const input = { family: "work-item", asOf: f.from } as const;
    const original = await f.store.list(input);
    expect(success(original)).toMatchObject({ asOf: f.from, records: [{ content }] });
    let reader: GitBatchReadScope | undefined;
    const ports: typeof f.ports = { ...f.ports, rawExec: (args, options) => {
      reader = options?.batchReader ?? reader;
      return f.ports.rawExec(args, options);
    } };
    await withRefReadSession(ports, async (store) => {
      expect(await store.list(input)).toEqual(original);
      await removeLooseObject(f.root, directory, f.gitDir);
      if (!reader) throw new Error("The listing did not open a reader");
      await reader.reset();
      const before = f.processes();
      expect(await store.list(input)).toEqual(original);
      expect(f.processes() - before).toBe(1);
    });
    const refused = await f.store.list(input);
    expect(refused).toMatchObject({ status: "refused", refusal: { code: "state-unresolvable", stateVersion: f.from } });
    await withRefReadSession(f.ports, async (store) => {
      expect(await store.list(input)).toEqual(refused);
      await f.ports.rawExec([...f.gitArgs, "hash-object", "-t", "tree", "-w", "--stdin"], { input: bytes });
      expect(await store.list(input)).toEqual(original);
    });
  });

  it("uses the opening capture for a point read and listing naming its version", async () => {
    const f = await fixture(layout);
    const read = { reference: f.reference, asOf: f.to };
    const list = { family: "work-item", asOf: f.to } as const;
    const originalRead = await f.store.read(read);
    const originalList = await f.store.list(list);
    expect(success(originalRead).content).toBe(changed);
    expect(success(originalList)).toMatchObject({ asOf: f.to, records: [{ content: changed }] });
    const version = f.second.version;
    if (!version) throw new Error("The updated record has no version");
    await withRefReadSession(f.ports, async (store) => {
      expect(success(await store.version())).toBe(f.to);
      const latest = changed + "\nUpdated after opening.\n";
      success(await f.store.write({ action: "put", expected: version, reference: f.reference,
        content: latest, placement: { kind: "active" }, provenance }));
      expect(success(await f.store.read({ reference: f.reference })).content).toBe(latest);
      await removeLooseObject(f.root, f.to, f.gitDir);
      expect.soft(await store.read(read)).toEqual(originalRead);
      expect(await store.list(list)).toEqual(originalList);
    });
  });

  it("compares the requested interval like the live store with a fresh replay for each call", async () => {
    const f = await fixture(layout);
    const interval = { from: f.from, to: f.to, references: [byName], limit: 1 };
    const expected = await f.store.changes(interval);
    expect(success(expected).map(({ content }) => content)).toEqual([changed]);
    const excluded = { ...interval, references: [] };
    const empty = await f.store.changes(excluded);
    expect(success(empty)).toEqual([]);
    const events: DecodeEvent[] = [];
    const collect = (event: unknown) => events.push(event as DecodeEvent);
    decodeChannel.subscribe(collect);
    try {
      await withRefReadSession(f.ports, async (store) => {
        expect(await store.changes(excluded)).toEqual(empty);
        expect(await store.changes(interval)).toEqual(expected);
        const first = events.splice(0);
        const replays = first.filter(event => "blobId" in event);
        expect(replays.length).toBeGreaterThan(0);
        expect(new Set(replays.map(event => event.session))).toEqual(new Set([null]));
        expect(await store.changes(interval)).toEqual(expected);
        expect(events).toEqual(first);
      });
    } finally {
      decodeChannel.unsubscribe(collect);
    }
  });

  it("reports the live store's refusals for a manifest held only in another repository", async () => {
    const f = await fixture(layout);
    const other = await createRefReadFixture();
    success(await other.store.write({ action: "put", expected: null, reference: byName,
      content: makeMetaFixture(slug) + "\nWritten in another repository.\n", placement: { kind: "active" }, provenance }));
    const asOf = success(await other.store.version());
    const read = { reference: byName, asOf };
    const list = { family: "work-item", asOf } as const;
    const changes = { from: asOf, to: f.to };
    const expected = await Promise.all([f.store.read(read), f.store.list(list), f.store.changes(changes)]);
    for (const result of expected) expect(result).toMatchObject({ status: "refused", refusal: { code: "state-unresolvable", stateVersion: asOf } });
    await withRefReadSession(f.ports, async (store) => {
      expect.soft(await store.read(read)).toEqual(expected[0]);
      expect.soft(await store.list(list)).toEqual(expected[1]);
      expect(await store.changes(changes)).toEqual(expected[2]);
    });
  });
});

describe.each(["files", "reftable"] as const)("session version retention (%s)", (format) => {
  it("leaves the keeper empty when opening a session", async () => {
    const f = await createRefReadFixture(format);
    await withRefReadSession(f.ports, async () => {
      expect(await readKeeper(f)).toBe("");
    });
    expect(await readKeeper(f)).toBe("");
  });

  it.each(["listing", "version"] as const)("retains the opening tips once with %s first", async (first) => {
    const f = await createRefReadFixture(format);
    const captured = await plantRef(f.root, workRef, []);
    await withRefReadSession(f.ports, async (store) => {
      const newer = await plantRef(f.root, workRef, [], { parents: [captured.tip] });
      const result = first === "listing" ? success(await store.list(personalList)) : success(await store.version());
      const token = typeof result === "string" ? result : result.status === "absent" ? result.asOf : undefined;
      if (!token) throw new Error("The first call returned no version");
      expect(await readKeeper(f)).toBe(token);
      expect((await f.exec("git", ["rev-parse", `${token}:work/${workUid}`])).stdout).toBe(captured.tip);

      const before = f.processes();
      expect(success(await store.list(personalList))).toEqual({ status: "absent", asOf: token });
      expect(success(await store.version())).toBe(token);
      expect(f.processes() - before).toBe(0);

      const live = success(await f.store.version());
      expect(live).not.toBe(token);
      expect(await readKeeper(f)).toBe(live);
      expect((await f.exec("git", ["rev-parse", `${live}:work/${workUid}`])).stdout).toBe(newer.tip);
    });
  });

  it("retains nothing when name admission refuses a listing", async () => {
    const f = await createRefReadFixture(format);
    await plantRef(f.root, workRef, [{ path: `metadata-${workUid}.json`, content: "{" }, { path: "extra-alpha.md", content: "Kept" }]);
    await withRefReadSession(f.ports, async (store) => {
      const listing = await store.list({ family: "work-item", owner: byName.owner });
      expect(listing).toMatchObject({ status: "refused", refusal: { code: "namespace-corrupt", namespace: workRef } });
      expect(await readKeeper(f)).toBe("");
    });
  });

  it("leaves the keeper alone when listing a saved version", async () => {
    const f = await createRefReadFixture(format);
    const saved = success(await f.store.version());
    success(await f.store.write({ action: "put", expected: null, reference: byName,
      content, placement: { kind: "active" }, provenance }));
    const input = { family: "work-item", asOf: saved } as const;
    const original = await f.store.list(input);
    expect(success(original)).toMatchObject({ asOf: saved });
    await withRefReadSession(f.ports, async (store) => {
      expect(await store.list(input)).toEqual(original);
      expect(await readKeeper(f)).toBe(saved);
    });
  });

  it.each(["listing", "version"] as const)("retries a %s after a held keeper lock is released", async (call) => {
    const f = await createRefReadFixture(format);
    const lock = await holdKeeperLock(f.root, format);
    await withRefReadSession(withoutGitLockWait(f.ports), async (store) => {
      const invoke = () => call === "listing" ? store.list(personalList) : store.version();
      expect(await invoke()).toMatchObject({ status: "refused", refusal: { code: "lock-held", class: "recoverable", lock } });
      expect(await readKeeper(f)).toBe("");
      await rm(lock);

      const retry = await invoke();
      expect(retry.status).toBe("ok");
      const retained = await readKeeper(f);
      expect(retained).toMatch(/^[0-9a-f]{40}$/u);
      expect(retry).toEqual(call === "listing" ? { status: "ok", result: { status: "absent", asOf: retained } }
        : { status: "ok", result: retained });
    });
  });

  it("checks the keeper before refusing a foreign project owner", async () => {
    const f = await createRefReadFixture(format);
    const identity = RecordReferenceSchema.parse({ kind: "project-registry/identity", owner: { type: "project", name: "project" } });
    success(await f.store.write({ action: "put", expected: null, reference: identity, provenance,
      content: JSON.stringify({ projectId: "abcdefab-cdef-4abc-8def-abcdefabcdef" }) }));
    const owner = OwnerIdentitySchema.parse({ type: "project", name: "project", uid: "00000000-0000-4000-8000-000000000099" });
    const input = { family: "project-registry", owner } as const;
    const lock = await holdKeeperLock(f.root, format);
    await withRefReadSession(withoutGitLockWait(f.ports), async (store) => {
      expect(await store.list(input)).toMatchObject({ status: "refused", refusal: { code: "lock-held", lock } });
      await rm(lock);
      expect(await store.list(input)).toMatchObject({ status: "refused", refusal: { code: "identity-mismatch" } });
      expect(await readKeeper(f)).toMatch(/^[0-9a-f]{40}$/u);
    });
  });

  it("shares successful retention between an overlapping listing and version", async () => {
    const f = await createRefReadFixture(format);
    const [listing, version] = await overlapListingAndVersion(f.ports);
    const token = success(version);
    expect(success(listing)).toEqual({ status: "absent", asOf: token });
    expect(await readKeeper(f)).toBe(token);
    expect(f.rawCalls.filter(([command]) => command === "mktree")).toHaveLength(1);
  });

  it("lets an overlapping version retry when the listing hits a keeper lock", async () => {
    const f = await createRefReadFixture(format);
    const lock = await holdKeeperLock(f.root, format);
    const ports = withoutGitLockWait({ ...f.ports, fs: { ...f.ports.fs, lstat: async (path) => {
      const stat = await f.ports.fs.lstat(path);
      // Release the hold once the failing transaction observes the native lock.
      if (path === lock) await rm(lock);
      return stat;
    } } });

    const [listing, version] = await overlapListingAndVersion(ports);
    expect(listing).toMatchObject({ status: "refused", refusal: { code: "lock-held", class: "recoverable", lock } });
    const token = success(version);
    expect(await readKeeper(f)).toBe(token);
    expect(f.rawCalls.filter(([command]) => command === "mktree")).toHaveLength(2);
  });

  it("returns the captured version after another checkout wins the keeper", async () => {
    const f = await createRefReadFixture(format);
    const captured = await plantRef(f.root, workRef, []);
    const newer = await plantRef(f.root, "refs/test/newer", [], { parents: [captured.tip] });
    const winner = await plantRef(f.root, "refs/test/winner", [{ path: `work/${workUid}`, oid: newer.tip, mode: "160000" }]);
    const other = join(f.root, "other-checkout");
    await f.exec("git", ["worktree", "add", "--detach", other, "HEAD"]);
    const compete = makeGitExecInput(other);
    let competing = true;
    const ports: RefStorePorts = { ...f.ports, execInput: async (args, input, options) => {
      if (competing && args.includes("update-ref") && input.includes(`create ${keeper} `)) {
        competing = false;
        await compete(["update-ref", "--stdin"], ["start", `update ${workRef} ${newer.tip} ${captured.tip}`,
          `create ${keeper} ${winner.tree}`, "prepare", "commit", ""].join("\n"));
      }
      return f.ports.execInput(args, input, options);
    } };
    await withRefReadSession(ports, async (store) => {
      const token = success(await store.version());
      expect((await f.exec("git", ["rev-parse", `${token}:work/${workUid}`])).stdout).toBe(captured.tip);
      expect(await readKeeper(f)).toBe(winner.tree);

      const before = f.processes();
      expect(success(await store.list(personalList))).toEqual({ status: "absent", asOf: token });
      expect(success(await store.version())).toBe(token);
      expect(f.processes() - before).toBe(0);
    });
  });
});
