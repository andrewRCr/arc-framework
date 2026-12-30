/** Native artifact exclusion between owning checkout actions. */
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it, vi } from "vitest";
import { readSettledLockHolder } from "../helpers/read-lock-holder.js";
import {
  BUILD_ARTIFACT_LOCK_NAME, TEST_CONTROLLER_TOKEN_ENV, withBuildArtifactOwnership, withTestArtifactOwnership,
} from "../../src/lib/build-ownership.js";
import {
  acquireAdvisoryLock, classifyAdvisoryLockRead, releaseAdvisoryLockConfirmed, renewAdvisoryLock,
} from "../../src/lib/advisory-lock.js";
import { atomicCreateFile } from "../../src/lib/fs.js";
import { ADVISORY_LEASE_DURATION_MS } from "../../src/lib/renewable-lease.js";
import { shouldSkipDevBuildStaleness } from "../../src/lib/dev-check.js";
import { scriptGitExec } from "../helpers/git-exec-fake.js";
import { withLocalHeavyTestAdmission } from "../../src/lib/local-test-admission.js";
import { timeLimit } from "../helpers/time-limit.js";

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve = (): void => undefined;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

function admissionGit(root: string) {
  return scriptGitExec([
    { match: ["rev-parse", "--show-toplevel"], responses: [{ stdout: `${root}\n`, stderr: "" }] },
    { match: ["rev-parse", "--git-common-dir"], responses: [{ stdout: `${join(root, ".git")}\n`, stderr: "" }] },
    { match: ["branch", "--show-current"], responses: [{ stdout: "feat/fixture\n", stderr: "" }] },
  ]).exec;
}

it("exports the held controller token to its action", async () => {
  const packageRoot = await mkdtemp(join(tmpdir(), "arc-inherited-artifacts-"));
  const prior = process.env[TEST_CONTROLLER_TOKEN_ENV];
  try {
    Reflect.deleteProperty(process.env, TEST_CONTROLLER_TOKEN_ENV);
    const result = await withTestArtifactOwnership({ packageRoot, cwd: packageRoot, env: { CI: "true" }, tier: "integration" },
      async (lease) => {
        const read = classifyAdvisoryLockRead({ text: JSON.stringify(await readSettledLockHolder(join(packageRoot, BUILD_ARTIFACT_LOCK_NAME))) });
        return { leaseTokenMatches: typeof read !== "string" && lease.token === read.token,
          managed: shouldSkipDevBuildStaleness(process.env[TEST_CONTROLLER_TOKEN_ENV], read, Date.now()) };
      });
    expect(result).toEqual({ result: { leaseTokenMatches: true, managed: true } });
  } finally {
    if (prior === undefined) Reflect.deleteProperty(process.env, TEST_CONTROLLER_TOKEN_ENV);
    else process.env[TEST_CONTROLLER_TOKEN_ENV] = prior;
    await rm(packageRoot, { recursive: true, force: true });
  }
});

it.each([
  { prior: undefined, throws: false },
  { prior: "outer-controller", throws: false },
  { prior: undefined, throws: true },
  { prior: "outer-controller", throws: true },
])("restores inherited environment $prior after throws=$throws", async ({ prior, throws }) => {
  const packageRoot = await mkdtemp(join(tmpdir(), "arc-restored-artifacts-"));
  const original = process.env[TEST_CONTROLLER_TOKEN_ENV];
  try {
    if (prior === undefined) Reflect.deleteProperty(process.env, TEST_CONTROLLER_TOKEN_ENV);
    else process.env[TEST_CONTROLLER_TOKEN_ENV] = prior;
    const execution = withTestArtifactOwnership({ packageRoot, cwd: packageRoot, env: { CI: "true" }, tier: "integration" },
      async () => {
        if (throws) throw new Error("action failed");
        return "completed";
      });
    if (throws) await expect(execution).rejects.toThrow("action failed");
    else await expect(execution).resolves.toEqual({ result: "completed" });
    expect(process.env[TEST_CONTROLLER_TOKEN_ENV]).toBe(prior);
  } finally {
    if (original === undefined) Reflect.deleteProperty(process.env, TEST_CONTROLLER_TOKEN_ENV);
    else process.env[TEST_CONTROLLER_TOKEN_ENV] = original;
    await rm(packageRoot, { recursive: true, force: true });
  }
});

it("acquires CPU admission before checkout artifacts and releases both after the action", async () => {
  const packageRoot = await mkdtemp(join(tmpdir(), "arc-ordered-ownership-"));
  const input = { packageRoot, cwd: packageRoot, env: {}, tier: "integration" as const };
  const cpuPath = join(packageRoot, ".git/arc/test-suite/.local-heavy-tests.lock");
  const artifactPath = join(packageRoot, BUILD_ARTIFACT_LOCK_NAME);
  let release: (() => void) | undefined;
  let ready: (() => void) | undefined;
  let waiting = false;
  const entered = new Promise<void>((resolve) => { ready = resolve; });
  const first = withLocalHeavyTestAdmission(input, async () => {
    ready?.();
    await new Promise<void>((resolve) => { release = resolve; });
  }, { git: admissionGit(packageRoot) });
  await entered;
  const second = withTestArtifactOwnership(input, async () => {
    const cpu: unknown = await readSettledLockHolder(cpuPath);
    const artifacts: unknown = await readSettledLockHolder(artifactPath);
    expect(cpu).toMatchObject({ pid: process.pid });
    expect(artifacts).toMatchObject({ pid: process.pid });
    return "executed under both owners";
  }, { admission: { git: admissionGit(packageRoot), writeLine: () => { waiting = true; } } });
  try {
    await vi.waitFor(() => expect(waiting).toBe(true), { timeout: timeLimit("derived1140ms") });
    await expect(readFile(artifactPath, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    release?.();
    await first;
    expect((await second).result).toBe("executed under both owners");
    await expect(readFile(cpuPath, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    await expect(readFile(artifactPath, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  } finally {
    release?.();
    await Promise.allSettled([first, second]);
    await rm(packageRoot, { recursive: true, force: true });
  }
});

it("waits for a delayed predecessor heartbeat during a later artifact confirmation", async () => {
  const packageRoot = await mkdtemp(join(tmpdir(), "arc-artifact-heartbeat-"));
  const lockPath = join(packageRoot, BUILD_ARTIFACT_LOCK_NAME);
  const delayed = deferred();
  const acquireMaintenance = deferred();
  const holdingMaintenance = deferred();
  const releaseMaintenance = deferred();
  let maintenanceHeld = false;
  const predecessor = await acquireAdvisoryLock(lockPath, { leaseDurationMs: ADVISORY_LEASE_DURATION_MS });
  const heartbeat = renewAdvisoryLock(predecessor, ADVISORY_LEASE_DURATION_MS, {
    exclusiveCreate: async (path, content) => {
      delayed.resolve();
      await acquireMaintenance.promise;
      await atomicCreateFile(path, content);
      maintenanceHeld = true;
      holdingMaintenance.resolve();
      await releaseMaintenance.promise;
    },
  });
  const heartbeatEndedEarly = heartbeat.then(() => { throw new Error("Predecessor heartbeat finished early"); });
  try {
    await Promise.race([delayed.promise, heartbeatEndedEarly]);
    await releaseAdvisoryLockConfirmed(predecessor);

    await withBuildArtifactOwnership({ packageRoot, operation: "publish build" }, async (lease) => {
      await lease.confirmOwnership();
      acquireMaintenance.resolve();
      await Promise.race([holdingMaintenance.promise, heartbeatEndedEarly]);
      try {
        expect(await readSettledLockHolder(lockPath)).toMatchObject({ token: lease.token });
        expect(await readSettledLockHolder(lockPath + ".break")).toMatchObject({ token: predecessor.token + ":break" });
        await expect(lease.confirmOwnership()).resolves.toBeUndefined();
        await expect(heartbeat).resolves.toBe("ownership-lost");
        expect(await readSettledLockHolder(lockPath)).toMatchObject({ token: lease.token });
      } finally {
        releaseMaintenance.resolve();
      }
    }, {
      scheduleEvery: () => () => undefined,
      renewLock: async (handle, duration) => {
        try { return await renewAdvisoryLock(handle, duration); }
        finally {
          if (maintenanceHeld) releaseMaintenance.resolve();
        }
      },
    });
  } finally {
    acquireMaintenance.resolve();
    releaseMaintenance.resolve();
    await Promise.allSettled([heartbeat]);
    await rm(packageRoot, { recursive: true, force: true });
  }
});

it("refuses artifact confirmation when the ownership record is unreadable", async () => {
  const packageRoot = await mkdtemp(join(tmpdir(), "arc-artifact-unreadable-"));
  let unreadable = true;
  try {
    await withBuildArtifactOwnership({ packageRoot, operation: "publish build" }, async (lease) => {
      await expect(lease.confirmOwnership()).rejects.toThrow("Checkout artifact lock ownership cannot be confirmed");
      await expect(lease.confirmOwnership()).resolves.toBeUndefined();
    }, {
      scheduleEvery: () => () => undefined,
      renewLock: async (handle, duration) => await renewAdvisoryLock(handle, duration, {
        readFile: async (path) => {
          if (unreadable && path === handle.path) {
            unreadable = false;
            throw Object.assign(new Error("Unusable ownership record"), { code: "EACCES" });
          }
          return await readFile(path, "utf8");
        },
      }),
    });
  } finally {
    await rm(packageRoot, { recursive: true, force: true });
  }
});

it("queues a same-checkout builder until the consuming action releases", async () => {
  const packageRoot = await mkdtemp(join(tmpdir(), "arc-artifact-owner-"));
  let release: (() => void) | undefined;
  let ready: (() => void) | undefined;
  const entered = new Promise<void>((resolve) => { ready = resolve; });
  const first = withBuildArtifactOwnership({ packageRoot, operation: "integration closing" }, async () => {
    ready?.();
    await new Promise<void>((resolve) => { release = resolve; });
  });
  await entered;
  const diagnostics: string[] = [];
  const second = withBuildArtifactOwnership({ packageRoot, operation: "manual fast build" }, async () => "built",
    { writeLine: (line) => diagnostics.push(line) });
  try {
    const state = await Promise.race([second.then(() => "built"),
      new Promise<string>((resolve) => setTimeout(() => resolve("queued"), 50))]);
    expect(state).toBe("queued");
    await vi.waitFor(() => expect(diagnostics.join("\n")).toContain("integration closing"), { timeout: timeLimit("derived1140ms") });
    expect(diagnostics.join("\n")).toContain("interrupt this command to cancel");
    release?.();
    await first;
    await expect(second).resolves.toBe("built");
  } finally {
    release?.();
    await Promise.allSettled([first, second]);
    await rm(packageRoot, { recursive: true, force: true });
  }
});

for (const env of [{ CI: "true" }, { ARC_TEST_ALLOW_CONCURRENCY: "1" }]) {
  it(`retains artifact exclusion when CPU admission is bypassed by ${Object.keys(env)[0]}`, async () => {
    const packageRoot = await mkdtemp(join(tmpdir(), "arc-bypass-artifacts-"));
    let release: (() => void) | undefined;
    let ready: (() => void) | undefined;
    const entered = new Promise<void>((resolve) => { ready = resolve; });
    const first = withBuildArtifactOwnership({ packageRoot, operation: "manual build" }, async () => {
      ready?.();
      await new Promise<void>((resolve) => { release = resolve; });
    });
    await entered;
    const second = withTestArtifactOwnership({ packageRoot, cwd: packageRoot, env, tier: "integration" },
      async () => "passed", { artifacts: { writeLine: () => {} } });
    try {
      const state = await Promise.race([second.then(() => "executed"),
        new Promise<string>((resolve) => setTimeout(() => resolve("queued"), 50))]);
      expect(state).toBe("queued");
      release?.();
      await first;
      await expect(second).resolves.toEqual({ result: "passed" });
    } finally {
      release?.();
      await Promise.allSettled([first, second]);
      await rm(packageRoot, { recursive: true, force: true });
    }
  });
}

it("allows another checkout to progress while the first retains ownership", async () => {
  const root = await mkdtemp(join(tmpdir(), "arc-independent-artifacts-"));
  const firstRoot = join(root, "first");
  const secondRoot = join(root, "second");
  await Promise.all([mkdir(firstRoot), mkdir(secondRoot)]);
  let release: (() => void) | undefined;
  let ready: (() => void) | undefined;
  let secondComplete = false;
  const entered = new Promise<void>((resolve) => { ready = resolve; });
  const first = withBuildArtifactOwnership({ packageRoot: firstRoot, operation: "test closing" }, async () => {
    ready?.();
    await new Promise<void>((resolve) => { release = resolve; });
  });
  await entered;
  const second = withBuildArtifactOwnership({ packageRoot: secondRoot, operation: "full build" }, async () => {
    secondComplete = true;
  });
  try { await vi.waitFor(() => expect(secondComplete).toBe(true), { timeout: timeLimit("derived1140ms") }); }
  finally {
    release?.();
    await Promise.allSettled([first, second]);
    await rm(root, { recursive: true, force: true });
  }
});

it("refuses publication after native ownership replacement and allows repaired acquisition", async () => {
  const packageRoot = await mkdtemp(join(tmpdir(), "arc-lost-artifact-owner-"));
  const lockPath = join(packageRoot, BUILD_ARTIFACT_LOCK_NAME);
  let published = false;
  let stopped = false;
  try {
    await expect(withBuildArtifactOwnership({ packageRoot, operation: "compiler" }, async (lease) => {
      await writeFile(lockPath, JSON.stringify({ pid: process.pid, acquiredAt: Date.now(), token: "replacement" }));
      await lease.confirmOwnership();
      published = true;
    }, { terminateProcess: () => { stopped = true; }, writeLine: () => {} })).rejects.toThrow(/ownership/iu);
    expect(published).toBe(false);
    expect(stopped).toBe(true);
    await rm(lockPath);
    await expect(withBuildArtifactOwnership({ packageRoot, operation: "repaired build" }, async (lease) => {
      await lease.confirmOwnership();
      return "qualified";
    })).resolves.toBe("qualified");
  } finally { await rm(packageRoot, { recursive: true, force: true }); }
});
