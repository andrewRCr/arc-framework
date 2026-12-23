/** deny and restore read access to fixture paths on every platform */
import { execFile } from "node:child_process";
import { access, chmod, open, readdir, stat } from "node:fs/promises";
import { promisify } from "node:util";
import { TestRunner, type RunnerTask } from "vitest";

const execute = promisify(execFile);
/** the well-known security identifier for Everyone */
const EVERYONE = "*S-1-1-0";
/** how Vitest's own test or hook time limit begins its message: it records the limit as a plain error */
const VITEST_TIME_LIMIT = /^(?:Test|Hook) timed out in \d+ms\./u;
const READS_PAST_DENIAL = "this process reads past a Windows read denial: its backup privilege is enabled, as Git Bash does for an administrator";

/**
 * deny reads of a file, or listing and reads beneath a directory, until the returned function restores them
 *
 * on Windows a process with the backup privilege enabled reads past the denial, so the test that asked for it is
 * skipped there, naming why, with the access restored. it is skipped only while it is still running and nothing in its
 * file has ended at a time limit: a test cut at its limit can ask for a denial later, from its abandoned continuation,
 * while another runs, and that call cannot tell the test it came from. otherwise the denial throws the same reason.
 * @param path - the file or directory to deny
 * @returns a function that restores the access the denial took
 */
export async function denyRead(path: string): Promise<() => Promise<void>> {
  // read the case now: one cut at its limit during the awaits below has ended, and another may be running by then
  const test = TestRunner.getCurrentTest();
  const restore = await placeReadDenial(path);
  if (process.platform === "win32" && await readable(path)) {
    await restore();
    if (test !== undefined && TestRunner.getCurrentTest() === test && test.result?.state === "run"
      && !endedAtTimeLimit(test.file)) {
      test.context.skip(READS_PAST_DENIAL);
    }
    throw new Error(READS_PAST_DENIAL);
  }
  return restore;
}

/** whether a task, or one beneath it, failed at Vitest's own test or hook time limit or a helper's, whatever failed before it */
function endedAtTimeLimit(task: RunnerTask): boolean {
  const errors = task.result?.state === "fail" ? task.result.errors ?? [] : [];
  if (errors.some(error => error.name === "TestTimeLimitError" || VITEST_TIME_LIMIT.test(error.message ?? ""))) return true;
  return "tasks" in task && task.tasks.some(endedAtTimeLimit);
}

/**
 * place a read denial without confirming that it holds for this process
 *
 * on Windows, where a mode does not deny reads, a deny entry in the path's access-control list does. it denies reading
 * only, so a denied file can still be deleted; a directory's entry is inherited by everything beneath it. a path
 * removed since its denial needs no restoring.
 * @param path - the file or directory to deny
 * @returns a function that restores the access the denial took
 */
export async function placeReadDenial(path: string): Promise<() => Promise<void>> {
  const status = await stat(path);
  if (process.platform !== "win32") {
    await chmod(path, 0);
    return async () => { if (await exists(path)) await chmod(path, status.mode & 0o7777); };
  }
  await execute("icacls", [path, "/deny", `${EVERYONE}:${status.isDirectory() ? "(OI)(CI)(RD)" : "(RD)"}`]);
  return async () => { if (await exists(path)) await execute("icacls", [path, "/remove:d", EVERYONE]); };
}

/** whether this process can list a directory or open a file for reading */
async function readable(path: string): Promise<boolean> {
  try {
    if ((await stat(path)).isDirectory()) await readdir(path);
    else await (await open(path, "r")).close();
    return true;
  } catch (error) {
    if (["EPERM", "EACCES"].includes((error as NodeJS.ErrnoException).code ?? "")) return false;
    throw error;
  }
}

async function exists(path: string): Promise<boolean> {
  try { await access(path); return true; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return false; throw error; }
}
