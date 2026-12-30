/** The projection lock over real lockfiles in a worktree's Git directory. */
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NATIVE_LEASE_PROCESS } from "../../../../src/lib/lease-process.js";
import { acquireAdvisoryLock, releaseAdvisoryLockConfirmed, type AdvisoryLockHandle } from "../../../../src/lib/advisory-lock.js";
import { ADVISORY_LEASE_DURATION_MS, ADVISORY_LEASE_RENEW_INTERVAL_MS } from "../../../../src/lib/renewable-lease.js";
import type { ProjectionLocation } from "../../../../src/lib/store/projection/location.js";
import {
  describeProjectionLockHolder, PROJECTION_LOCK_FILE, SIBLING_LOCK_WAIT_MS, withProjectionLock,
} from "../../../../src/lib/store/projection/lock.js";
import { timeLimit } from "../../../helpers/time-limit.js";

let gitDir: string;
let location: ProjectionLocation;
beforeEach(async () => {
  gitDir = await mkdtemp(join(tmpdir(), "arc-projection-lock-"));
  location = { gitDir, commonDir: gitDir, primary: true, stateDir: join(gitDir, "arc-projection") };
});
afterEach(async () => { await rm(gitDir, { recursive: true, force: true }); });

async function exists(path: string): Promise<boolean> { return access(path).then(() => true, () => false); }

/** A lockfile reader that removes the worktree's Git directory just after its first read once armed. */
function removingAfterFirstRead(armed: () => boolean = () => true): (path: string) => Promise<string> {
  let removed = false;
  return async (path) => {
    const text = await readFile(path, "utf8");
    if (armed() && !removed) {
      removed = true;
      await rm(gitDir, { recursive: true, force: true });
    }
    return text;
  };
}

/** Hold the lock until the returned release is called, resolving once it is taken. */
async function hold(): Promise<{ release: () => void; done: Promise<unknown> }> {
  let release = (): void => undefined;
  let taken = (): void => undefined;
  const isTaken = new Promise<void>((resolve) => { taken = resolve; });
  const done = withProjectionLock(location, async () => {
    taken();
    await new Promise<void>((resolve) => { release = resolve; });
  });
  await isTaken;
  return { release, done };
}

describe("the projection lock", () => {
  it.each(["EACCES", "EPERM", "EROFS"])("propagates %s from process scope resolution before creating the lock", async code => {
    const error = Object.assign(new Error("Cannot resolve process scope"), { code });
    const operation = vi.fn(async () => "ran");
    const resolveProcessScope = vi.fn(async () => "available-scope").mockRejectedValueOnce(error);

    await expect(withProjectionLock(location, operation, {}, { resolveProcessScope })).rejects.toBe(error);
    expect(operation).not.toHaveBeenCalled();
    expect(await exists(join(location.stateDir, PROJECTION_LOCK_FILE))).toBe(false);
    await expect(withProjectionLock(location, operation, {}, { resolveProcessScope }))
      .resolves.toEqual({ status: "done", value: "ran" });
  });

  it("avoids lockfile reads until a step reaches its renewal window, then renews on disk", async () => {
    let now = Date.now(), observing = false, reads = 0;
    const lockPath = join(location.stateDir, PROJECTION_LOCK_FILE);
    expect(await withProjectionLock(location, async session => {
      const initial = JSON.parse(await readFile(lockPath, "utf8")) as { leaseUntil: number };
      observing = true;
      await session.step();
      now = initial.leaseUntil - ADVISORY_LEASE_RENEW_INTERVAL_MS - 1;
      await session.step();
      expect(reads).toBe(0);
      now++;
      await session.step();
      observing = false;
      expect(reads).toBeGreaterThan(0);
      expect(JSON.parse(await readFile(lockPath, "utf8"))).toMatchObject({ leaseUntil: now + ADVISORY_LEASE_DURATION_MS });
      return "renewed";
    }, {}, { now: () => now, scheduleEvery: () => () => undefined,
      readFile: async path => { if (observing) reads++; return readFile(path, "utf8"); } }))
      .toEqual({ status: "done", value: "renewed" });
  });

  it("stops the old owner after cross-scope takeover before any heartbeat is delivered, and permits retry", async () => {
    let now = 0;
    let replacement: AdvisoryLockHandle | undefined;
    let mutated = false;
    const result = await withProjectionLock(location, async (session) => {
      now = ADVISORY_LEASE_DURATION_MS + 1;
      replacement = await acquireAdvisoryLock(join(location.stateDir, PROJECTION_LOCK_FILE), {
        pid: process.pid, processInstance: "replacement", processScope: "replacement-scope", now: () => now,
        leaseDurationMs: ADVISORY_LEASE_DURATION_MS, maxWaitMs: 200,
      });
      await session.step();
      mutated = true;
    }, {}, { now: () => now, resolveProcessScope: async () => "original-scope", scheduleEvery: () => () => undefined });
    expect(mutated).toBe(false);
    expect(result).toMatchObject({ status: "lost", report: expect.stringContaining("ownership") });
    if (replacement === undefined) throw new Error("replacement never acquired the lock");
    await releaseAdvisoryLockConfirmed(replacement);
    expect(await withProjectionLock(location, async (session) => { await session.step(); return "retried"; }))
      .toEqual({ status: "done", value: "retried" });
  });

  it("reports failed step confirmation without mutating and permits a repaired retry", async () => {
    let armed = false;
    let now = Date.now();
    let mutated = false;
    const result = await withProjectionLock(location, async (session) => {
      armed = true;
      now += ADVISORY_LEASE_DURATION_MS - ADVISORY_LEASE_RENEW_INTERVAL_MS;
      try {
        await session.step();
        mutated = true;
      } finally {
        armed = false;
      }
    }, {}, {
      now: () => now,
      scheduleEvery: () => () => undefined,
      readFile: async (path) => {
        if (armed) throw Object.assign(new Error("temporary read failure"), { code: "EACCES" });
        return readFile(path, "utf8");
      },
    });
    expect(mutated).toBe(false);
    expect(result).toMatchObject({ status: "lost", report: expect.stringContaining("confirm") });
    armed = false;
    expect(await withProjectionLock(location, async (session) => { await session.step(); return "retried"; }))
      .toEqual({ status: "done", value: "retried" });
  });

  it("skips a sibling held past the bounded wait, and takes one released within it", async () => {
    const holder = await hold();
    expect((await withProjectionLock(location, async () => "skipped", { maxWaitMs: SIBLING_LOCK_WAIT_MS })).status)
      .toBe("held");
    const waiting = withProjectionLock(location, async () => "taken", { maxWaitMs: SIBLING_LOCK_WAIT_MS });
    setTimeout(holder.release, 20);
    expect(await waiting).toEqual({ status: "done", value: "taken" });
    await holder.done;
    expect(await exists(join(location.stateDir, PROJECTION_LOCK_FILE))).toBe(false);
  });

  it("skips a worktree whose Git directory is gone before the attempt, creating nothing", async () => {
    await rm(gitDir, { recursive: true, force: true });
    expect(await withProjectionLock(location, async () => "ran")).toEqual({ status: "gone" });
    expect(await exists(gitDir)).toBe(false);
  });

  it("skips a worktree whose Git directory is removed while the writer waits, creating nothing", async () => {
    const holder = await hold();
    expect(await withProjectionLock(location, async () => "ran", {}, { readFile: removingAfterFirstRead() }))
      .toEqual({ status: "gone" });
    holder.release();
    await holder.done;
    expect(await exists(gitDir)).toBe(false);
  });

  it.each([
    ["the holder", undefined, expect.objectContaining({ pid: process.pid, processInstance: NATIVE_LEASE_PROCESS.processInstance })],
    ["an unreadable holder", async (): Promise<string> => { throw Object.assign(new Error("denied"), { code: "EACCES" }); },
      "unreadable"],
  ] as const)("reports %s it last saw when its own wait times out", async (_case, readHolder, holder) => {
    const held = await hold();
    // The clock stands still until the waiter has read the holder once, then passes the deadline, so the wait times
    // out on that one sighting however long the machine takes to reach it.
    let seen = false;
    const read: (path: string) => Promise<string> = readHolder ?? (async (path) => await readFile(path, "utf8"));
    const overrides = {
      readFile: async (path: string): Promise<string> => { try { return await read(path); } finally { seen = true; } },
      now: () => (seen ? 1_000 : 0),
    };
    expect(await withProjectionLock(location, async () => "ran", { maxWaitMs: 50 }, overrides))
      .toEqual({ status: "held", holder });
    held.release();
    await held.done;
  });

  it("names the holder when creating its own lock file uses up the wait", async () => {
    const held = await hold();
    // the clock passes the deadline while the waiter's first create runs, so the wait ends before it reads any holder
    let readings = 0;
    const slowCreate = { now: () => (++readings > 3 ? 1_000 : 0) };
    const waited = await withProjectionLock(location, async () => "ran", { maxWaitMs: 50 }, slowCreate);
    expect(waited).toEqual({ status: "held", holder: expect.objectContaining({ pid: process.pid }) });
    readings = 0;
    const absent = async (): Promise<string> => { throw Object.assign(new Error("gone"), { code: "ENOENT" }); };
    expect(await withProjectionLock(location, async () => "ran", { maxWaitMs: 50 }, { ...slowCreate, readFile: absent }))
      .toEqual({ status: "held", holder: null });
    held.release();
    await held.done;
  });

  it.each([
    ["before it read any holder", [0, 0, 0, 0, 24, 25]],
    ["after it read one", [0, 0, 0, 0, 1, 1, 1, 11, 11, 24, 25]],
  ] as const)("names the holder when the deadline passes just before a read, %s", async (_case, clock) => {
    const held = await hold();
    let reading = 0;
    const now = (): number => clock[Math.min(reading++, clock.length - 1)] ?? 0;
    expect(await withProjectionLock(location, async () => "ran", { maxWaitMs: 25 }, { now }))
      .toEqual({ status: "held", holder: expect.objectContaining({ pid: process.pid }) });
    held.release();
    await held.done;
  });

  it.each([null, "unreadable"] as const)("says a command holds the lock when the holder read is %s", (holder) => {
    expect(describeProjectionLockHolder(holder)).toBe("Another command holds the projection lock.");
    expect(describeProjectionLockHolder({ pid: 7, acquiredAt: 1 })).toBe('Projection lock held by {"pid":7,"acquiredAt":1}.');
  });

  it("ends the operation at its next step, reported, when a renewal finds the Git directory removed", async () => {
    let tick = (): void => undefined;
    let armed = false;
    const terminated: string[] = [];
    const result = await withProjectionLock(location, async (session) => {
      armed = true;
      // The first renewal reads the holder, then finds the folder gone; the second, queued behind it, finds no holder.
      tick();
      tick();
      await vi.waitFor(async () => { await expect(session.step()).rejects.toThrow(); }, { timeout: timeLimit("derived1140ms") });
      await session.step();
      return "finished";
    }, {}, {
      readFile: removingAfterFirstRead(() => armed),
      scheduleEvery: (callback) => { tick = callback; return () => undefined; },
      terminateProcess: () => { terminated.push("terminated"); },
    });
    expect(result).toEqual({ status: "lost", report: expect.stringContaining("ownership") });
    expect(terminated).toEqual([]);
    expect(await exists(gitDir)).toBe(false);
  });

  it("keeps the operation's result when a release finds the Git directory removed after reading the holder", async () => {
    let armed = false;
    const result = await withProjectionLock(location, async () => { armed = true; return "kept"; }, {},
      { readFile: removingAfterFirstRead(() => armed) });
    expect(result).toEqual({ status: "done", value: "kept" });
    expect(await exists(gitDir)).toBe(false);
  });
});
