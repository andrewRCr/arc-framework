import { realpathSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { acquireAdvisoryLock, releaseAdvisoryLockConfirmed, withAdvisoryLock } from "../../../../src/lib/advisory-lock.js";
import { nodeWorktreeMarkerIgnoreFs } from "../../../../src/lib/git/worktree-marker.js";
import { endProjection, startProjection } from "../../../../src/lib/store/projection/engine.js";
import { readProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { parseStampedFile } from "../../../../src/lib/store/projection/stamp.js";
import { createEngineFixture } from "../../../helpers/store/projection/engine-fixture.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";

const directories: string[] = [];
afterEach(async () => { await removeGitBackedDirs(directories.splice(0)); });

it("names Git's exclude lock on timeout and lays the projection after the lock is released", async () => {
  const h = await createEngineFixture(directories);
  await rm(join(h.location.stateDir, "index"));
  await rm(join(h.checkout, h.path));
  const lockPath = join(realpathSync.native(h.checkout), ".git", "info", "exclude.arc.lock");
  const held = await acquireAdvisoryLock(lockPath);
  const lock = vi.spyOn(nodeWorktreeMarkerIgnoreFs, "withLock")
    .mockImplementation((path, operation) => withAdvisoryLock(path, operation, { maxWaitMs: 0 }));
  const command = { checkout: h.checkout, store: h.store };
  try {
    const result = await startProjection(command);
    if (result.kind !== "refused") throw new Error(`Expected an exclude lock refusal, received ${result.kind}`);
    expect(result.mark.reason).toMatch(/timed out/i);
    expect(result.mark.reason).toContain(lockPath);
    expect(result.mark.remedy.text).toContain(lockPath);
    expect(result.mark.remedy.text).toMatch(/release it, then run the command again/);
    expect(await readProjectionIndex(h.location, true)).toMatchObject({ kind: "unusable", cause: "missing" });
  } finally {
    lock.mockRestore();
    await releaseAdvisoryLockConfirmed(held);
  }

  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await endProjection(command);
  expect(parseStampedFile(await h.file()).content).toBe(h.record.content);
});
