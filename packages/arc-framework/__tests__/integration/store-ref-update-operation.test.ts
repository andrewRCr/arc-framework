/** native ref transactions share a process through their operation and release it before returning */

import { chmod, mkdir, readFile, readdir, rename, rm, utimes, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { updateRefTransaction, type RefChange, type RefTransactionPorts } from "../../src/lib/git/ref-transaction.js";
import { createReadSourceStore, createRefStore, RecordReferenceSchema, runStoreMigrate, runStoreRemote, withRefReadSession } from "../../src/lib/store/index.js";
import type { RefBackendContext } from "../../src/lib/store/ref/context.js";
import { quoteShellArgument } from "../../src/lib/release/commit-message-retry.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { readGitTrace } from "../helpers/store/read-session-cli.js";
import { createRefReadFixture } from "../helpers/store/ref-read.js";
import { preparedRefSync, refSyncFixture } from "../helpers/store/ref-sync.js";
import { success, testProvenance } from "../helpers/store/suite-tools.js";

type Layout = "default" | "separate";
type TraceEvent = Awaited<ReturnType<typeof readGitTrace>>[number];
const probeRef = "refs/arc/tmp/operation-probe";

afterEach(() => vi.unstubAllEnvs());

function traceAt(root: string) {
  const path = join(root, "ref-transaction-trace.json");
  vi.stubEnv("GIT_TRACE2_EVENT", path);
  return () => readGitTrace(path);
}

function starts(events: readonly TraceEvent[]) {
  return events.filter(({ event, argv }) => event === "start" && argv?.includes("update-ref") && argv.includes("--stdin"));
}

function assertExited(events: readonly TraceEvent[], children = starts(events)) {
  expect(children.length).toBeGreaterThan(0);
  for (const child of children) {
    expect(events.some(({ event, sid }) => event === "exit" && sid === child.sid)).toBe(true);
    const pid = child.sid.match(/-P([0-9a-f]+)$/iu)?.[1];
    if (!pid) throw new Error("Git trace is missing the process ID");
    expect(() => process.kill(Number.parseInt(pid, 16), 0)).toThrow(expect.objectContaining({ code: "ESRCH" }));
  }
}

async function probeRepository(layout: Layout) {
  const f = await createRefReadFixture();
  const commonDir = join(f.root, ".git"), gitDir = layout === "separate" ? join(commonDir, "arc", "store") : commonDir;
  const git = (args: string[]) => f.exec("git", [`--git-dir=${gitDir}`, ...args]);
  if (layout === "separate") {
    await mkdir(dirname(gitDir), { recursive: true });
    await f.exec("git", ["init", "--bare", "--ref-format=reftable", gitDir]);
  }
  const first = (await f.ports.execInput([`--git-dir=${gitDir}`, "hash-object", "-w", "--stdin"], "first")).trim();
  const next = (await f.ports.execInput([`--git-dir=${gitDir}`, "hash-object", "-w", "--stdin"], "next")).trim();
  const ports: RefTransactionPorts = {
    exec: (_command, args) => git(args),
    execInput: (args, input, options) => f.ports.execInput(["--git-dir=" + gitDir, ...args], input, options),
  };
  return { f, git, gitDir, ports, first, next };
}

function writeWithProbe(f: Awaited<ReturnType<typeof createRefReadFixture>>, probe: (context: RefBackendContext) => Promise<void>) {
  const store = createRefStore({ ...f.ports, actor: async function (this: RefBackendContext, identity) {
    await probe(this);
    return f.ports.actor(identity);
  } });
  return store.write({ action: "put", expected: null, content: "Probe.\n", provenance: testProvenance,
    reference: RecordReferenceSchema.parse({ kind: "personal/document", key: "probe.md", owner: { type: "person", name: "andrew" } }) });
}

function transactInProbe(context: RefBackendContext, change: RefChange) {
  const { operationScope, repository, checkoutRoot } = context;
  if (!operationScope || !repository) throw new Error("The write probe has no selected operation repository");
  return updateRefTransaction(context, [change], {
    cwd: checkoutRoot, refUpdateSession: operationScope.refUpdateSession(repository.gitDir ?? repository.commonDir),
  });
}

async function installHook(root: string, name: string, output: string) {
  const directory = join(root, name);
  const hook = join(directory, "reference-transaction");
  await mkdir(directory);
  await writeFile(hook, `#!/bin/sh
if [ "$1" = committed ]; then printf '%s\\n' ${name} >> ${quoteShellArgument(output.replaceAll("\\", "/"))}; fi
`);
  await chmod(hook, 0o755);
  return directory;
}

async function seedWork(store: ReturnType<typeof createRefStore>, name: string) {
  const reference = RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name } });
  return success(await store.write({ action: "put", reference, expected: null,
    content: makeMetaFixture(name), placement: { kind: "active" }, provenance: testProvenance }));
}

function pendingPull(layout: Layout) {
  return preparedRefSync("pending ref process " + layout, layout, async h => {
    await seedWork(h.a.store, "alpha");
    success(await h.a.store.push());
    success(await h.b.store.pull());
    const incoming = await seedWork(h.a.store, "incoming");
    success(await h.a.store.push());
    return { incoming: incoming.reference };
  });
}

function runningUpdates(events: readonly TraceEvent[]) {
  return starts(events).filter(start => !events.some(event => event.event === "exit" && event.sid === start.sid));
}

async function configureFetchMaintenance(git: (args: string[]) => Promise<unknown>) {
  const values: [string, string][] = [
    ["maintenance.auto", "true"], ["gc.auto", "1"], ["gc.autoPackLimit", "1"],
    ["maintenance.geometric-repack.auto", "-1"], ["maintenance.geometric-repack.splitFactor", "1000000"],
  ];
  if (process.platform !== "win32") values.push(["gc.autoDetach", "false"], ["maintenance.autoDetach", "false"]);
  for (const [key, value] of values) await git(["config", key, value]);
}

it("reaps the abandoned ref process before a pull restarts after a layout change", async () => {
  const h = await refSyncFixture("default");
  await seedWork(h.a.store, "alpha");
  success(await h.a.store.push());
  success(await h.b.store.pull());
  const incoming = await seedWork(h.b.store, "incoming");
  success(await h.b.store.push());
  const trace = traceAt(h.a.root);
  let fetches = 0;
  let abandoned: TraceEvent[] = [];
  const store = createRefStore({ ...h.a.ports,
    exec: async (command, args, options) => {
      if (args.includes("fetch") && ++fetches === 2) assertExited(await trace(), abandoned);
      return h.a.ports.exec(command, args, options);
    },
    lock: async (name, wait) => {
      if (fetches === 1 && name === "layout" && !abandoned.length) {
        const events = await trace();
        abandoned = runningUpdates(events);
        expect(abandoned).toHaveLength(1);
        expect(await runStoreRemote(h.a.ports, { remote: "origin", role: "read" })).toMatchObject({ status: "ok" });
      }
      return h.a.ports.lock(name, wait);
    },
  });
  expect(success(await store.pull()).pulls).toContainEqual(expect.objectContaining({ remote: "origin", role: "read" }));
  expect(fetches).toBe(2);
  expect(success(await createReadSourceStore(h.a.ports, "origin").read({ reference: incoming.reference })).content)
    .toBe(makeMetaFixture("incoming"));
});

describe.each(["default", "separate"] as const)("operation's ref process (%s)", (layout) => {
  it("commits multiple ref transactions of one pull through one process", async () => {
    const h = await refSyncFixture(layout);
    const references = ["alpha", "beta"].map(name =>
      RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name } }));
    for (const [index, reference] of references.entries()) {
      success(await h.a.store.write({ action: "put", reference, expected: null,
        content: makeMetaFixture(index === 0 ? "alpha" : "beta"), placement: { kind: "active" }, provenance: testProvenance }));
    }
    success(await h.a.store.push());
    const trace = traceAt(h.b.root);
    const transactions: string[] = [];
    const store = createRefStore({ ...h.b.ports, execInput: async (args, input, options) => {
      if (args.includes("update-ref")) transactions.push(input);
      return h.b.ports.execInput(args, input, options);
    } });
    expect(success(await store.pull()).pulls).toEqual(expect.arrayContaining([expect.objectContaining({ status: "pulled" })]));
    for (const reference of references) expect(success(await store.read({ reference })).reference.kind).toBe("work-item/meta");
    expect(transactions.length).toBeGreaterThan(1);
    const events = await trace();
    expect(starts(events)).toHaveLength(1);
    assertExited(events);
  });

  it("shares build transactions in each repository and reaps both processes before the layout switch", async () => {
    const h = await refSyncFixture(layout);
    const record = await seedWork(h.a.store, "alpha");
    await seedWork(h.a.store, "beta");
    success(await h.a.store.version());
    const checkoutTip = (await h.a.exec("git", ["rev-parse", "HEAD"])).stdout.trim();
    await h.a.exec("git", ["update-ref", "refs/arc/tmp/migrate/layout/leftover", checkoutTip]);
    await h.a.exec("git", ["config", "remote.origin.arc-state", layout === "default" ? "off" : "push"]);
    if (layout === "separate") await h.a.git(["config", "remote.backing.arc-state", "off"]);

    const build = join(h.a.root, ".git", "arc", "store-migrate-build");
    const trace = traceAt(h.a.root);
    let codeStarts: number | undefined, buildStarts: number | undefined, buildTransactions = 0;
    const result = await runStoreMigrate({ ...h.a.ports,
      exec: async (command, args, options) => {
        if (args.includes("init") && args.includes(build)) {
          codeStarts = starts(await trace()).length;
        }
        return h.a.ports.exec(command, args, options);
      },
      execInput: async (args, input, options) => {
        if (args.includes("update-ref") && args.includes(`--git-dir=${build}`)) buildTransactions++;
        return h.a.ports.execInput(args, input, options);
      },
      fs: { ...h.a.ports.fs, rename: async (from, to) => {
        const events = await trace();
        expect(buildTransactions).toBeGreaterThan(1);
        buildStarts = starts(events).filter(({ argv }) => argv?.includes(`--git-dir=${build}`)).length;
        assertExited(events);
        return h.a.ports.fs.rename(from, to);
      } },
    });
    expect(result.status).toBe("ok");
    // one process logs state moves, and one moves the rest
    expect({ codeStarts, buildStarts }).toEqual({ codeStarts: 1, buildStarts: 2 });
    expect(success(await h.a.store.read({ reference: record.reference })).content).toBe(makeMetaFixture("alpha"));
  });

  it("writes the version keeper and releases Git while the read session reads on", async () => {
    const { f } = await probeRepository(layout);
    const reference = RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "alpha" } });
    const record = success(await f.store.write({ action: "put", reference, expected: null,
      content: makeMetaFixture("alpha"), placement: { kind: "active" }, provenance: testProvenance }));
    const trace = traceAt(f.root);
    await withRefReadSession(f.ports, async (store) => {
      const version = success(await store.version());
      assertExited(await trace());
      expect(success(await store.read({ reference: record.reference })).content).toBe(makeMetaFixture("alpha"));
      expect(success(await store.version())).toBe(version);
      expect(starts(await trace())).toHaveLength(1);
    });
  });

  it("starts and reaps a separate process for each transaction outside a scope", async () => {
    const { f, git, ports, first, next } = await probeRepository(layout);
    const trace = traceAt(f.root), options = { cwd: f.root };
    expect(await updateRefTransaction(ports, [{ ref: probeRef, next: first, expected: null }], options))
      .toEqual({ status: "committed" });
    assertExited(await trace());
    expect(await updateRefTransaction(ports, [{ ref: probeRef, next, expected: first }], options))
      .toEqual({ status: "committed" });
    expect((await git(["rev-parse", probeRef])).stdout.trim()).toBe(next);
    const events = await trace();
    expect(starts(events)).toHaveLength(2);
    assertExited(events);
  });

  it("reports the path and age of a native lock from a retained transaction and retries after repair", async () => {
    const h = await pendingPull(layout);
    const owner = h.incoming.owner;
    if (!("uid" in owner)) throw new Error("The incoming item has no UID");
    const ref = "refs/arc/work/" + owner.uid, gitDir = h.b.gitDir ?? join(h.b.root, ".git");
    const lock = join(gitDir, layout === "separate" ? "reftable/tables.list.lock" : ref + ".lock");
    const heldAt = new Date("2026-01-01T00:00:00Z"), now = new Date(heldAt.getTime() + 125_000);
    const trace = traceAt(h.b.root);
    let running: TraceEvent[] = [];
    const store = createRefStore({ ...h.b.ports, clock: () => now, execInput: async (args, input, options) => {
      if (!running.length && args.includes("update-ref") && input.includes("create " + ref + " ")) {
        running = runningUpdates(await trace());
        expect(running).toHaveLength(1);
        await mkdir(dirname(lock), { recursive: true });
        await writeFile(lock, "held");
        await utimes(lock, heldAt, heldAt);
      }
      const bounded = args.map(arg => arg.replace(/^(reftable\.lockTimeout|core\.filesRefLockTimeout)=5000$/u, "$1=20"));
      return h.b.ports.execInput(bounded, input, options);
    } });
    try {
      expect(await store.pull()).toMatchObject({ status: "refused", refusal: { code: "lock-held", lock,
        condition: "The Git ref lock " + lock + " is 125000ms old." } });
      expect((await h.b.git(["for-each-ref", ref])).stdout).toBe("");
      expect(await readFile(lock, "utf8")).toBe("held");
      assertExited(await trace(), running);
    } finally { await rm(lock, { force: true }); }
    success(await store.pull());
    expect(success(await store.read({ reference: h.incoming })).content).toBe(makeMetaFixture("incoming"));
  });

  it("keeps its process while a copy recaptures a ref that changed", async () => {
    const h = await refSyncFixture(layout);
    const record = await seedWork(h.a.store, "alpha");
    success(await h.a.store.write({ action: "put", expected: null, content: "Copy first.\n", provenance: testProvenance,
      reference: RecordReferenceSchema.parse({ kind: "personal/document", key: "first.md", owner: { type: "person", name: "andrew" } }) }));
    success(await h.a.store.version());
    await h.a.exec("git", ["config", "remote.origin.arc-state", layout === "default" ? "off" : "push"]);
    if (layout === "separate") await h.a.git(["config", "remote.backing.arc-state", "off"]);
    const owner = record.reference.owner;
    if (!("uid" in owner)) throw new Error("The copied work item is missing its UID");
    const ref = "refs/arc/work/" + owner.uid, tip = (await h.a.git(["rev-parse", ref])).stdout.trim();
    const targetDir = "--git-dir=" + join(h.a.root, ".git", "arc", "store-migrate-build");
    const trace = traceAt(h.a.root);
    let captures = 0;
    const result = await runStoreMigrate({ ...h.a.ports, exec: async (command, args, options) => {
      const listing = await h.a.ports.exec(command, args, options);
      if (args.includes(targetDir) && args.includes("for-each-ref") && args.includes("refs/arc/") && ++captures === 2) {
        expect(runningUpdates(await trace()).some(({ argv }) => argv?.includes(targetDir))).toBe(true);
        await h.a.exec("git", [targetDir, "update-ref", ref, tip]);
      }
      return listing;
    } });
    expect(result.status).toBe("ok");
    expect(captures).toBeGreaterThanOrEqual(6);
    const targets = starts(await trace()).flatMap(({ argv }) => argv?.includes(targetDir) ? [argv.includes("--create-reflog")] : []);
    expect(targets.sort()).toEqual([false, true]);
    expect((await h.a.git(["rev-parse", ref])).stdout.trim()).toBe(tip);
  });

  it.each(["repack", "gc", "fetch"] as const)("keeps transacting while %s replaces packed objects", async (maintenance) => {
    const { f, gitDir, git, first, next } = await probeRepository(layout);
    const packDir = join(gitDir, "objects", "pack");
    const packs = async () => (await readdir(packDir)).filter(name => name.endsWith(".pack"));
    await git(["update-ref", "refs/arc/tmp/pack-first", first]);
    await git(["repack", "-ad"]);
    await git(["update-ref", "refs/arc/tmp/pack-next", next]);
    await git(["repack", "-d"]);
    if (maintenance === "fetch") await configureFetchMaintenance(git);
    const before = await packs();
    expect(before).toHaveLength(2);
    const trace = traceAt(f.root);
    success(await writeWithProbe(f, async (bound) => {
      const options = { cwd: f.root };
      expect(await transactInProbe(bound, { ref: probeRef, next: first, expected: null }))
        .toEqual({ status: "committed" });
      if (maintenance === "fetch") {
        await bound.exec("git", ["fetch", "--no-tags", "--", gitDir, "refs/arc/tmp/pack-first"], options);
      } else {
        await bound.exec("git", maintenance === "repack" ? ["repack", "-ad"] : ["gc"], options);
      }
      const after = await packs();
      expect(after.length).toBeGreaterThan(0);
      for (const replaced of before) expect(after).not.toContain(replaced);
      expect(await transactInProbe(bound, { ref: probeRef, next, expected: first }))
        .toEqual({ status: "committed" });
      expect((await git(["rev-parse", probeRef])).stdout.trim()).toBe(next);
    }));
    // the probe's process outlives the maintenance, and the write logs its own move through another
    expect(starts(await trace()).map(({ argv }) => argv?.includes("--create-reflog"))).toEqual([false, true]);
    assertExited(await trace());
  });

  it("uses the new hook after changing its own hook path", async () => {
    const { f, git, first, next } = await probeRepository(layout);
    const output = join(f.root, "hook-messages");
    const oldHook = await installHook(f.root, "old-hook", output), newHook = await installHook(f.root, "new-hook", output);
    await git(["config", "core.hooksPath", oldHook]);
    success(await writeWithProbe(f, async (bound) => {
      const options = { cwd: f.root };
      expect(await transactInProbe(bound, { ref: probeRef, next: first, expected: null }))
        .toEqual({ status: "committed" });
      await bound.exec("git", ["config", "core.hooksPath", newHook], options);
      expect(await transactInProbe(bound, { ref: probeRef, next, expected: first }))
        .toEqual({ status: "committed" });
    }));
    expect((await readFile(output, "utf8")).trim().split(/\r?\n/u)).toEqual(["old-hook", "new-hook", "new-hook"]);
  });

  it("uses the new hook after a nested store call changes the hook path", async () => {
    const { f, git, first, next } = await probeRepository(layout);
    const output = join(f.root, "nested-hook-messages");
    const oldHook = await installHook(f.root, "old-hook", output), newHook = await installHook(f.root, "new-hook", output);
    await git(["config", "core.hooksPath", oldHook]);
    const nested = createRefStore({ ...f.ports, execInput: async (args, input, options) => {
      if (args.includes("update-ref")) await git(["config", "core.hooksPath", newHook]);
      return f.ports.execInput(args, input, options);
    } });
    success(await writeWithProbe(f, async (bound) => {
      expect(await transactInProbe(bound, { ref: probeRef, next: first, expected: null }))
        .toEqual({ status: "committed" });
      if (!bound.operationScope) throw new Error("The nested call has no operation scope");
      success(await bound.operationScope.wrapStore(nested).version());
      expect(await transactInProbe(bound, { ref: probeRef, next, expected: first }))
        .toEqual({ status: "committed" });
    }));
    expect((await readFile(output, "utf8")).trim().split(/\r?\n/u)).toEqual(["old-hook", "new-hook", "new-hook", "new-hook"]);
  });

  it.each(["success", "refusal", "error", "interrupt"] as const)("waits for Git before settling on %s", async (outcome) => {
    const h = await pendingPull(layout);
    const trace = traceAt(h.b.root);
    const stopped = new Error("Stopped during publication");
    const controller = new AbortController();
    let running: TraceEvent[] = [];
    const store = createRefStore({ ...h.b.ports,
      lock: async (name, wait) => {
        if (name === "layout" && !running.length) {
          running = runningUpdates(await trace());
          expect(running).toHaveLength(1);
          if (outcome === "error") throw stopped;
          if (outcome === "interrupt") controller.abort();
          if (outcome === "refusal") {
            const held = await h.b.ports.lock(name);
            try { return await h.b.ports.lock(name, 0); }
            finally { await held(); }
          }
        }
        return h.b.ports.lock(name, wait);
      },
      execInput: (args, input, options) => h.b.ports.execInput(args, input,
        controller.signal.aborted && args.includes("update-ref") ? { ...options, signal: controller.signal } : options),
    });
    const pending = store.pull();
    if (outcome === "error") await expect(pending).rejects.toBe(stopped);
    else if (outcome === "interrupt") await expect(pending).rejects.toMatchObject({ kind: "canceled" });
    else if (outcome === "refusal") await expect(pending).resolves.toMatchObject({ status: "refused", refusal: { code: "lock-held" } });
    else await expect(pending).resolves.toMatchObject({ status: "ok" });
    assertExited(await trace(), running);
    assertExited(await trace());
    const aside = join(h.b.root, "released-git-dir");
    await rename(h.b.gitDir ?? join(h.b.root, ".git"), aside);
    await h.b.ports.fs.removeDirectory(aside);
  });
});
