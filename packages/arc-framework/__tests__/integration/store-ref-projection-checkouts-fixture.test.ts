import { channel } from "node:diagnostics_channel";
import { timeStoreSetup } from "../helpers/store/profile-timing.js";
import { realpath } from "node:fs/promises";
import { isAbsolute, relative, sep } from "node:path";
import { expect, it } from "vitest";
import { readWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { createDefaultRefStorePorts, createRefStore } from "../../src/lib/store/index.js";
import type { PullEvent } from "../../src/lib/store/diagnostics.js";
import { createProjectionEnginePorts } from "../../src/lib/store/projection/engine-ports.js";
import { endProjection, startProjection } from "../../src/lib/store/projection/engine.js";
import { makeGitExec } from "../helpers/integration.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { copyProjectionTimingRepository, createProjectionTimingTemplates, projectionLatencyCounts } from "../helpers/store/ref-projection-timing.js";
import { success } from "../helpers/store/suite-tools.js";
import { removeGitBackedDirs } from "../helpers/temp-repo.js";
import { timeLimit } from "../helpers/time-limit.js";

// a hang guard only: these cases check what the fixture holds, not how fast it builds. each builds both templates
// and copies twenty linked checkouts, which took up to 8 minutes a case on Windows and a minute on macOS.
const FIXTURE_TIMEOUT_MS = process.platform === "win32" ? timeLimit("interim900s") : timeLimit("interim300s");
const reducedCounts = {
  ...projectionLatencyCounts,
  backlog: 6, archived: 2, quarters: 2,
  lifecycle: {
    renamedBacklog: 3,
    small: { abandoned: 1, decomposed: 1 },
    large: { abandoned: 2, decomposed: 2, renamedAbandoned: 1, renamedDecomposed: 1 },
  },
  workload: { slugWords: 32 },
};

const openStore = (checkoutRoot: string) =>
  createRefStore(createDefaultRefStorePorts({ checkoutRoot, backingRepository: async () => null }));

async function gitAt(cwd: string, ...args: string[]): Promise<string> {
  return (await makeGitExec(cwd)("git", args)).stdout.trim();
}

async function withCopies(check: (root: string) => Promise<void>) {
  const fixture = await createProjectionTimingTemplates(reducedCounts);
  const roots: string[] = [];
  try {
    for (const template of [fixture.baseline, fixture.archive]) {
      const checkout = await timeStoreSetup(async () => {
        const root = await copyProjectionTimingRepository(template);
        roots.push(root);
        return realpath(root);
      });
      await check(checkout);
    }
  } finally {
    await removeGitBackedDirs(roots);
    await fixture.cleanup();
  }
}

async function worktreePaths(root: string): Promise<string[]> {
  return (await gitAt(root, "worktree", "list", "--porcelain", "-z")).split("\0")
    .filter(field => field.startsWith("worktree ")).map(field => field.slice("worktree ".length));
}

function expectInside(root: string, path: string) {
  const local = relative(root, path);
  expect(local, path).not.toBe("");
  expect(local, path).not.toBe("..");
  expect(local.startsWith(`..${sep}`) || isAbsolute(local), path).toBe(false);
}

it("copies the primary and twenty claimed, caught-up linked checkouts with local Git links", async () => {
  await withCopies(async root => {
    const paths = await worktreePaths(root);
    expect(paths).toHaveLength(21);
    expect(await realpath(paths[0]!)).toBe(root);
    const store = openStore(root);
    const listing = success(await store.list({ family: "work-item", kind: "work-item/meta" }));
    if (listing.status !== "complete") throw new Error(`Expected complete units, received ${listing.status}`);
    const remaining = new Set(listing.records.filter(record => record.placement?.kind === "active")
      .map(record => record.reference.owner.name));
    for (const checkout of paths.slice(1)) {
      expectInside(root, checkout);
      expectInside(root, await realpath(await gitAt(checkout, "rev-parse", "--absolute-git-dir")));
      expect(await realpath(await gitAt(checkout, "rev-parse", "--path-format=absolute", "--git-common-dir")))
        .toBe(await realpath(await gitAt(root, "rev-parse", "--absolute-git-dir")));
      const claim = await readWorktreeMarker(checkout);
      if (claim.kind !== "present") throw new Error(`Expected a claim at ${checkout}, received ${claim.kind}`);
      const { createdFor } = claim.marker;
      if (createdFor?.kind !== "work-unit") throw new Error(`Expected a work-unit claim at ${checkout}`);
      const name = SlugSchema.parse(createdFor.name);
      const owner = success(await store.lookup({ kind: "slug", slug: name }));
      expect(claim.marker).toMatchObject({ spawnedByArc: true, spawningIdentity: "andrew", createdFor: boundWorkUnitSubject(owner) });
      expect(remaining.delete(name)).toBe(true);
      const input = { checkout, store: openStore(checkout), ports: () => createProjectionEnginePorts(checkout) };
      const started = await startProjection(input);
      await endProjection(input);
      expect(started).toMatchObject({ kind: "ready", applied: "none", version: success(await store.version()) });
    }
    expect(remaining.size).toBe(0);
  });
}, FIXTURE_TIMEOUT_MS);

async function stateRefs(root: string): Promise<string[]> {
  return (await gitAt(root, "for-each-ref", "--format=%(objectname)%09%(refname)", "refs/arc/")).split("\n")
    .filter(row => !row.includes("\trefs/arc/tmp/")).sort();
}

it("pulls identical state from the copy's origin without changing the store", async () => {
  await withCopies(async root => {
    expect(await gitAt(root, "remote")).toBe("origin");
    expect(await gitAt(root, "config", "--get", "remote.origin.arc-state")).toBe("push");
    const before = await stateRefs(root);
    expect(before.length).toBeGreaterThan(1);
    expect((await gitAt(root, "ls-remote", "--refs", "origin", "refs/arc/*")).split("\n").sort()).toEqual(before);
    const origin = await gitAt(root, "remote", "get-url", "origin");
    expectInside(root, await realpath(origin));
    expect(await gitAt(root, "remote", "get-url", "--push", "origin")).toBe(origin);

    const checkout = await currentCheckout(root);
    expect(await gitAt(checkout, "remote", "get-url", "origin")).toBe(origin);
    const store = openStore(checkout);
    const version = success(await store.version());
    const events: PullEvent[] = [];
    const pulls = channel("arc:store:pull");
    const record = (event: unknown) => { events.push(event as PullEvent); };
    pulls.subscribe(record);
    try {
      for (const status of ["pulled", "noop"]) {
        expect(success(await store.pull()).pulls).toEqual([
          expect.objectContaining({ remote: "origin", role: "state", status, notices: [] }),
        ]);
        expect(await stateRefs(root)).toEqual(before);
        expect(success(await store.version())).toEqual(version);
      }
    } finally {
      pulls.unsubscribe(record);
    }
    const advertised = before.map(row => row.split("\t")[1]!);
    const liveRef = (ref: string) => !ref.startsWith("refs/arc/history/");
    expect(events).toHaveLength(2);
    for (const event of events) {
      expect(event).toMatchObject({ remote: "origin", notices: [] });
      expect(event.incomingRefs.filter(liveRef).sort()).toEqual(advertised.filter(liveRef).sort());
      expect(advertised).toEqual(expect.arrayContaining([...event.incomingRefs]));
    }
  });
}, FIXTURE_TIMEOUT_MS);

async function currentCheckout(root: string): Promise<string> {
  const store = openStore(root);
  const current = boundWorkUnitSubject(success(await store.lookup({ kind: "slug", slug: SlugSchema.parse("timing-active-0000") })));
  for (const checkout of (await worktreePaths(root)).slice(1)) {
    const claim = await readWorktreeMarker(checkout);
    if (claim.kind === "present" && claim.marker.createdFor?.kind === "work-unit"
      && claim.marker.createdFor.uid === current.uid) return checkout;
  }
  throw new Error("No linked checkout claims the current unit");
}

it("keeps clean, diverged code branches level with their advertised upstreams", async () => {
  const advertisedHeads: string[] = [];
  await withCopies(async root => {
    const checkout = await currentCheckout(root);
    const branch = "feat/timing-active-0000";
    expect(await gitAt(checkout, "symbolic-ref", "--short", "HEAD")).toBe(branch);
    expect(await gitAt(root, "symbolic-ref", "--short", "HEAD")).toBe("main");
    const [baseOnly, unitOnly] = (await gitAt(checkout, "rev-list", "--left-right", "--count", "origin/main...HEAD"))
      .split(/\s+/u).map(Number);
    expect(baseOnly).toBeGreaterThan(0);
    expect(unitOnly).toBeGreaterThan(0);

    const origin = await gitAt(root, "remote", "get-url", "origin");
    const heads = await gitAt(root, "ls-remote", "--heads", "origin");
    advertisedHeads.push(heads);
    for (const [path, name] of [[root, "main"], [checkout, branch]] as const) {
      expect(await gitAt(path, "status", "--porcelain")).toBe("");
      expect(await gitAt(path, "rev-parse", "--abbrev-ref", "@{upstream}")).toBe(`origin/${name}`);
      const tip = await gitAt(path, "rev-parse", "HEAD");
      expect(await gitAt(path, "rev-parse", "@{upstream}")).toBe(tip);
      expect(heads.split("\n")).toContain(`${tip}\trefs/heads/${name}`);
      expect(await realpath(await gitAt(path, "remote", "get-url", "origin"))).toBe(await realpath(origin));
    }
  });
  expect(advertisedHeads[0]).toBe(advertisedHeads[1]);
}, FIXTURE_TIMEOUT_MS);
