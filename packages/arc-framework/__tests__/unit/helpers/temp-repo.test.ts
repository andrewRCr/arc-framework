/**
 * Tests for the retry-safe git-backed removal primitive.
 *
 * The common-case and missing-path behaviors run against real filesystem
 * teardown; the transient-race and budget-exhaustion branches inject a fake
 * removal so the retry logic is exercised deterministically without depending
 * on a live git-gc race.
 */

import { describe, it, expect, vi } from "vitest";
import { rmSync } from "node:fs";
import { mkdtemp, mkdir, writeFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createRemovalSweep, removeGitBackedDir, removeGitBackedDirs } from "../../helpers/temp-repo.js";
import { unscaledTimeLimit } from "../../helpers/time-limit.js";

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** A removal stub that raises the given errno on its first `count` calls, then resolves. */
function failingRemove(code: string, failFirst: number): () => Promise<void> {
  let calls = 0;
  return async () => {
    calls += 1;
    if (calls <= failFirst) {
      const err = new Error(code) as NodeJS.ErrnoException;
      err.code = code;
      throw err;
    }
  };
}

const noSleep = async (): Promise<void> => {};

describe("removeGitBackedDir", () => {
  it("removes a populated directory tree in the common case", async () => {
    const dir = await mkdtemp(join(tmpdir(), "arc-rm-common-"));
    await mkdir(join(dir, "nested", "deep"), { recursive: true });
    await writeFile(join(dir, "nested", "deep", "file.txt"), "content");

    await removeGitBackedDir(dir);

    expect(await pathExists(dir)).toBe(false);
  });

  it("retries and succeeds when the first removal raises ENOTEMPTY, then the path clears", async () => {
    const remove = failingRemove("ENOTEMPTY", 1);

    // Without retry, the first-attempt ENOTEMPTY would reject; recovering to a
    // clean resolve is the observable behavior.
    await expect(
      removeGitBackedDir("/does/not/matter", { remove, sleep: noSleep }),
    ).resolves.toBeUndefined();
  });

  it("gives up after the bounded attempt budget and throws naming the path and last errno", async () => {
    const remove = vi.fn(failingRemove("EBUSY", Infinity));

    const error = await removeGitBackedDir("/tmp/arc-stuck-path", {
      remove,
      attempts: 3,
      sleep: noSleep,
    }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("/tmp/arc-stuck-path");
    expect((error as Error).message).toContain("EBUSY");
    expect(remove).toHaveBeenCalledTimes(3);
  });

  it("hands a path its attempts could not remove to the sweep instead of throwing", async () => {
    const defer = vi.fn();

    await expect(removeGitBackedDir("/tmp/arc-held-path", { remove: failingRemove("EBUSY", Infinity), defer, attempts: 3, sleep: noSleep }))
      .resolves.toBeUndefined();

    expect(defer).toHaveBeenCalledExactlyOnceWith("/tmp/arc-held-path");
  });

  it("retries EPERM, which Windows also raises for a path still in use", async () => {
    await expect(removeGitBackedDir("/tmp/arc-in-use", { remove: failingRemove("EPERM", 1), sleep: noSleep }))
      .resolves.toBeUndefined();
  });

  it("resolves cleanly when the path is missing (force semantics)", async () => {
    const missing = join(tmpdir(), "arc-rm-missing-does-not-exist-xyz");

    await expect(removeGitBackedDir(missing)).resolves.toBeUndefined();
  });

  it("propagates a non-transient errno immediately without retrying", async () => {
    const remove = vi.fn(failingRemove("EACCES", Infinity));

    const error = await removeGitBackedDir("/tmp/arc-denied", {
      remove,
      attempts: 5,
      sleep: noSleep,
    }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect((error as NodeJS.ErrnoException).code).toBe("EACCES");
    expect(remove).toHaveBeenCalledTimes(1);
  });
});

describe("createRemovalSweep", () => {
  it("waits for each deferred path to be released and removes it", async () => {
    const held = new Map([["/tmp/arc-first", 2], ["/tmp/arc-second", 0]]);
    const removed: string[] = [];
    const sweep = createRemovalSweep({ sleep: noSleep, remove: async (path) => {
      const left = held.get(path) ?? 0;
      held.set(path, left - 1);
      if (left > 0) throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
      removed.push(path);
    } });
    sweep.defer("/tmp/arc-first");
    sweep.defer("/tmp/arc-second");

    await sweep.finish();

    expect(removed).toEqual(["/tmp/arc-second", "/tmp/arc-first"]);
  });

  it("fails naming each path still held when its time runs out", async () => {
    let now = 0;
    const sweep = createRemovalSweep({ remove: failingRemove("EBUSY", Infinity),
      // eslint-disable-next-line arc/time-limit-class -- the fake clock runs the sweep's budget out at this value
      budgetMs: unscaledTimeLimit(1_000), now: () => now, sleep: async (ms) => { now += ms; } });
    sweep.defer("/tmp/arc-first");
    sweep.defer("/tmp/arc-second");

    const error = await sweep.finish().catch((candidate: unknown) => candidate);

    expect(error).toBeInstanceOf(AggregateError);
    expect((error as AggregateError).errors.map((each: Error) => each.message)).toEqual([
      expect.stringMatching(/\/tmp\/arc-first.*EBUSY/u), expect.stringMatching(/\/tmp\/arc-second.*EBUSY/u),
    ]);
  });

  it("reports a failure waiting cannot cure without holding up the other paths", async () => {
    const removed: string[] = [];
    const sweep = createRemovalSweep({ sleep: noSleep, remove: async (path) => {
      if (path === "/tmp/arc-denied") throw Object.assign(new Error("denied"), { code: "EACCES" });
      removed.push(path);
    } });
    sweep.defer("/tmp/arc-denied");
    sweep.defer("/tmp/arc-freed");

    await expect(sweep.finish()).rejects.toMatchObject({ code: "EACCES" });
    expect(removed).toEqual(["/tmp/arc-freed"]);
  });

  // Windows refuses to remove a process's working directory, so a worker's cannot disappear there
  it.skipIf(process.platform === "win32")("removes its other paths and reports the failures it collected when it finishes from a deleted working directory", async () => {
    const removed: string[] = [];
    const sweep = createRemovalSweep({ sleep: noSleep, remove: async (path) => {
      if (path === "/tmp/arc-denied") throw Object.assign(new Error("denied"), { code: "EACCES" });
      removed.push(path);
    } });
    sweep.defer("/tmp/arc-denied");
    sweep.defer("/tmp/arc-freed");
    const started = process.cwd(), deleted = await mkdtemp(join(tmpdir(), "arc-sweep-cwd-"));
    process.chdir(deleted);
    // Node answers from the working directory it last read until the next change, so it goes before anything reads it
    rmSync(deleted, { recursive: true });

    try {
      await expect(sweep.finish()).rejects.toMatchObject({ code: "EACCES" });
    } finally { process.chdir(started); }
    expect(removed).toEqual(["/tmp/arc-freed"]);
  });
});

describe("removeGitBackedDirs", () => {
  it("attempts every removal before propagating a teardown failure", async () => {
    const removed = new Set<string>();
    const remove = async (path: string): Promise<void> => {
      if (path === "/tmp/stuck") throw new Error("stuck teardown diagnostic");
      removed.add(path);
    };

    const error = await removeGitBackedDirs(
      ["/tmp/first", "/tmp/stuck", "/tmp/last"],
      remove,
    ).catch((candidate: unknown) => candidate);

    expect(removed).toEqual(new Set(["/tmp/first", "/tmp/last"]));
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("stuck teardown diagnostic");
  });

  it("throws one failure as it is and two or more as an AggregateError holding each in order", async () => {
    const remove = async (path: string): Promise<void> => {
      if (path !== "/tmp/kept") throw new Error(`Failed to remove '${path}'`);
    };

    const one = await removeGitBackedDirs(["/tmp/kept", "/tmp/first"], remove).catch((candidate: unknown) => candidate);
    const two = await removeGitBackedDirs(["/tmp/first", "/tmp/kept", "/tmp/arc-prepared-copy-1"], remove)
      .catch((candidate: unknown) => candidate);

    expect(one).not.toBeInstanceOf(AggregateError);
    expect(one).toMatchObject({ message: "Failed to remove '/tmp/first'" });
    expect(two).toBeInstanceOf(AggregateError);
    expect((two as AggregateError).errors.map((error: Error) => error.message))
      .toEqual(["Failed to remove '/tmp/first'", "Failed to remove '/tmp/arc-prepared-copy-1'"]);
  });
});
