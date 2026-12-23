/** a caller's cleanup of a directory a time-limited launch worked in, after the launch reached its limit */
import { expect, it } from "vitest";
import { execaWithTimeLimit } from "../../helpers/execa-with-time-limit.js";
import { execFileWithTimeLimit } from "../../helpers/exec-file-with-time-limit.js";
import { cleanupTempDir } from "../../helpers/integration.js";
import { makeTempRoot, removeGitBackedDir } from "../../helpers/temp-repo.js";
import { TestTimeLimitError } from "../../helpers/test-time-limit-error.js";
import { unscaledTimeLimit } from "../../helpers/time-limit.js";

// eslint-disable-next-line arc/time-limit-class -- each launch must reach this limit, which the case checks a busy cleanup keeps
const limit = unscaledTimeLimit(300);
// the program outlives the limit, so every launch reaches it
const hold = "setTimeout(() => {}, 10_000)";
const launches = [
  ["execFileWithTimeLimit", (cwd: string) => execFileWithTimeLimit(process.execPath, ["-e", hold], { cwd, timeout: limit })],
  ["execaWithTimeLimit", (cwd: string) => execaWithTimeLimit(process.execPath, ["-e", hold], { cwd, timeout: limit })],
] as const;
// Windows refuses to remove a directory the killed tree still works in, which this shows on every platform
const busy = async (): Promise<void> => { throw Object.assign(new Error("in use"), { code: "EBUSY" }); };

it.each(launches)("keeps %s's time limit when the caller's cleanup of the launch's directory is busy", async (_name, launch) => {
  const directory = await makeTempRoot("arc-limited-cleanup-");
  const limited = async (cleanup: (path: string) => Promise<void>) => {
    try { await launch(directory); } finally { await cleanup(directory); }
  };
  try {
    await expect(limited((path) => removeGitBackedDir(path, { attempts: 1, remove: busy })))
      .rejects.toBeInstanceOf(TestTimeLimitError);
    // a raw removal's own failure replaces the limit
    await expect(limited(busy)).rejects.toMatchObject({ code: "EBUSY" });
  } finally {
    await cleanupTempDir(directory);
  }
});
