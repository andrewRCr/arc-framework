import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { isGitProcessError } from "../../src/lib/git/process-error.js";
import { createExecaGitExecInput } from "../../src/lib/git/process-executor.js";
import { updateRefTransaction, type RefTransactionPorts } from "../../src/lib/git/ref-transaction.js";
import { GitRefUpdateSession } from "../../src/lib/git/ref-update-session.js";
import { makeGitExec, makeGitExecInput } from "../helpers/integration.js";
import { readGitTrace } from "../helpers/store/read-session-cli.js";
import { removeGitBackedDirs } from "../helpers/temp-repo.js";
import { timeLimit } from "../helpers/time-limit.js";

const roots: string[] = [];
const sessions: GitRefUpdateSession[] = [];
afterEach(async () => {
  try {
    await Promise.all(sessions.splice(0).map(session => session.close()));
  } finally {
    await removeGitBackedDirs(roots.splice(0));
  }
});

const ref = "refs/arc/current";

function tracePid(sid: string | undefined): number {
  const hexadecimal = sid?.match(/-P([0-9a-f]+)$/iu)?.[1];
  if (hexadecimal === undefined) throw new Error("Git trace is missing the process ID");
  return Number.parseInt(hexadecimal, 16);
}

function processExists(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
    return false;
  }
}

async function repository(format: string) {
  const cwd = await mkdtemp(join(tmpdir(), "arc-ref-update-session-"));
  roots.push(cwd);
  const exec = makeGitExec(cwd);
  await exec("git", ["init", "--bare", `--ref-format=${format}`]);
  const input = makeGitExecInput(cwd);
  const first = (await input(["hash-object", "-w", "--stdin"], "first")).trim();
  const second = (await input(["hash-object", "-w", "--stdin"], "second")).trim();
  const trace = join(cwd, "trace.jsonl");
  const execInput = createExecaGitExecInput(undefined, undefined, { ...process.env, GIT_TRACE2_EVENT: trace });
  const ports = { exec, execInput };
  const refUpdateSession = new GitRefUpdateSession();
  sessions.push(refUpdateSession);
  const options = { cwd, refUpdateSession };
  const tip = async () => (await exec("git", ["rev-parse", ref])).stdout;
  const starts = async () => (await readGitTrace(trace)).filter(({ event, argv }) =>
    event === "start" && argv?.includes("update-ref"));
  return { ports, options, first, second, tip, starts };
}

describe.each(["files", "reftable"])("Git ref update session (%s)", (format) => {
  it("commits each transaction before returning and shares one process", async () => {
    const { ports, options, first, second, tip, starts } = await repository(format);
    await expect(updateRefTransaction(ports, [{ ref, next: first, expected: null }], options))
      .resolves.toEqual({ status: "committed" });
    expect(await tip()).toBe(first);
    await expect(updateRefTransaction(ports, [{ ref, next: second, expected: first }], options))
      .resolves.toEqual({ status: "committed" });
    expect(await tip()).toBe(second);
    expect(await starts()).toHaveLength(1);
  });

  it("lets another Git process write the same ref between transactions", async () => {
    const { ports, options, first, second, tip } = await repository(format);
    const lockWait = ["-c", "core.filesRefLockTimeout=10", "-c", "reftable.lockTimeout=10"];
    await updateRefTransaction(ports, [{ ref, next: first, expected: null }], options);
    await ports.exec("git", [...lockWait, "update-ref", ref, second, first]);
    expect(await tip()).toBe(second);
  });

  it("commits against an external write and pack through the same process", async () => {
    const { ports, options, first, second, tip, starts } = await repository(format);
    await updateRefTransaction(ports, [{ ref, next: first, expected: null }], options);
    await ports.exec("git", ["update-ref", ref, second, first]);
    await ports.exec("git", ["pack-refs", "--all"]);
    await expect(updateRefTransaction(ports, [{ ref, next: first, expected: second }], options))
      .resolves.toEqual({ status: "committed" });
    expect(await tip()).toBe(first);
    expect(await starts()).toHaveLength(1);
  });

  it("reports a lost race, preserves the committed ref, and opens a new process", async () => {
    const { ports, options, first, second, tip, starts } = await repository(format);
    const additional = "refs/arc/additional";
    await updateRefTransaction(ports, [{ ref, next: first, expected: null }], options);
    await expect(updateRefTransaction(ports, [
      { ref: additional, next: second, expected: null },
      { ref, next: second, expected: second },
    ], options)).resolves.toEqual({ status: "lost-race", refs: [{ ref, expected: second, actual: first }] });
    expect(await tip()).toBe(first);
    expect((await ports.exec("git", ["for-each-ref", additional])).stdout).toBe("");
    expect(await starts()).toHaveLength(1);
    await expect(updateRefTransaction(ports, [{ ref, next: second, expected: first }], options))
      .resolves.toEqual({ status: "committed" });
    expect(await tip()).toBe(second);
    expect(await starts()).toHaveLength(2);
  });

  it("returns the native refusal when the expected ref still matches", async () => {
    const { ports, options, first, second, tip, starts } = await repository(format);
    const controls = { cwd: options.cwd, lockWaitMs: 10 };
    const retained = { ...options, ...controls };
    await updateRefTransaction(ports, [{ ref, next: first, expected: null }], retained);
    const lock = join(options.cwd, format === "reftable" ? "reftable/tables.list.lock" : `${ref}.lock`);
    await writeFile(lock, "held");
    const changes = [{ ref, next: second, expected: first }];
    const [original] = await Promise.allSettled([
      updateRefTransaction({ ...ports, execInput: makeGitExecInput(options.cwd) }, changes, controls),
    ]);
    if (original.status !== "rejected" || !isGitProcessError(original.reason)) {
      throw new Error("Expected one-shot Git to refuse the locked ref", { cause: original });
    }
    const { kind, exitCode, args, message, stdout, stderr } = original.reason;
    expect({ kind, exitCode, stderr }).toEqual({ kind: "nonzero-exit", exitCode: 128, stderr: expect.stringMatching(/cannot lock/u) });

    await expect(updateRefTransaction(ports, changes, retained)).rejects.toMatchObject({ kind, exitCode, args, message, stdout, stderr });
    expect(await tip()).toBe(first);
    expect(await starts()).toHaveLength(1);
    await rm(lock);
    await expect(updateRefTransaction(ports, changes, retained)).resolves.toEqual({ status: "committed" });
    expect(await starts()).toHaveLength(2);
  });

  it("reports the exit of a process that dies between transactions", async () => {
    const { ports, options, first, second, tip, starts } = await repository(format);
    await updateRefTransaction(ports, [{ ref, next: first, expected: null }], options);
    const pid = tracePid((await starts())[0]?.sid);
    process.kill(pid, "SIGTERM");
    await expect.poll(() => processExists(pid), { timeout: timeLimit("derived1140ms") }).toBe(false);

    const exit = process.platform === "win32" ? { exitCode: 1 } : { signal: "SIGTERM" };
    const changes = [{ ref, next: second, expected: first }];
    await expect(updateRefTransaction(ports, changes, options))
      .rejects.toMatchObject({ kind: "nonzero-exit", ...exit });
    expect(await tip()).toBe(first);
    expect(await starts()).toHaveLength(1);
    await expect(updateRefTransaction(ports, changes, options)).resolves.toEqual({ status: "committed" });
    expect(await tip()).toBe(second);
    expect(await starts()).toHaveLength(2);
  });

  it("lets a port wrapper stop a caller before or after a commit using its command text", async () => {
    const { ports, options, first, second, tip, starts } = await repository(format);
    const create = [{ ref, expected: null, next: first }];
    const update = [{ ref, expected: first, next: second }];
    const before = new Error("interrupted before commit");
    const after = new Error("interrupted after commit");
    let allowCreate = false;
    const wrapped: RefTransactionPorts = {
      ...ports,
      execInput: async (args, input, execution) => {
        if (input === `start\ncreate ${ref} ${first}\nprepare\ncommit\n` && !allowCreate) throw before;
        const response = await ports.execInput(args, input, execution);
        if (input === `start\nupdate ${ref} ${second} ${first}\nprepare\ncommit\n`) throw after;
        return response;
      },
    };

    await expect(updateRefTransaction(wrapped, create, options)).rejects.toBe(before);
    expect((await ports.exec("git", ["for-each-ref", ref])).stdout).toBe("");
    allowCreate = true;
    await expect(updateRefTransaction(wrapped, create, options)).resolves.toEqual({ status: "committed" });
    await expect(updateRefTransaction(wrapped, update, options)).rejects.toBe(after);
    expect(await tip()).toBe(second);
    expect(await starts()).toHaveLength(1);
  });

  it("refuses a transaction canceled while the session replaces its process", async () => {
    const { ports, options, first, second, tip, starts } = await repository(format);
    await updateRefTransaction(ports, [{ ref, next: first, expected: null }], options);
    const controller = new AbortController();
    const { signal } = controller;
    // the abort lands after the transaction's first check, before the process with other settings replaces the open one
    Object.defineProperty(signal, "aborted", { configurable: true, get() {
      Reflect.deleteProperty(signal, "aborted");
      controller.abort();
      return false;
    } });
    await expect(updateRefTransaction(ports, [{ ref, next: second, expected: first }], { ...options, lockWaitMs: 10, signal }))
      .rejects.toMatchObject({ kind: "canceled" });
    expect(await tip()).toBe(first);
    expect(await starts()).toHaveLength(1);
  });

  it("drains an admitted transaction and reaps Git before close returns", async () => {
    const { ports, options, first, second, tip, starts } = await repository(format);
    await updateRefTransaction(ports, [{ ref, next: first, expected: null }], options);
    const pid = tracePid((await starts())[0]?.sid);
    expect(processExists(pid)).toBe(true);

    const pending = updateRefTransaction(ports, [{ ref, next: second, expected: first }], options);
    await options.refUpdateSession.close();
    expect(processExists(pid)).toBe(false);
    await expect(pending).resolves.toEqual({ status: "committed" });
    expect(await tip()).toBe(second);
    await expect(updateRefTransaction(ports, [{ ref, next: first, expected: second }], options))
      .rejects.toMatchObject({ kind: "unexpected", cause: { message: "The Git ref update session is closed" } });
    expect(await tip()).toBe(second);
  });
});
