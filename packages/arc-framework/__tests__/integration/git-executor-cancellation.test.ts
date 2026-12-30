import { removeGitBackedDirs } from "../helpers/temp-repo.js";
import { killOwnedProcesses } from "../helpers/owned-processes.js";
import { execFile } from "node:child_process";
import { access, chmod, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { Socket } from "node:net";
import { tmpdir } from "node:os";
import { basename, delimiter, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

import { afterEach, describe, expect, it, vi } from "vitest";

import { createExecaGitExec, createExecaGitExecInput, createExecaRawGitExec } from "../../src/lib/git/process-executor.js";
import { createSpawnRawGitExec } from "../../src/lib/change-facts.js";
import type { GitExecOptions } from "../../src/lib/git/exec.js";
import { GitBatchReadScope } from "../../src/lib/git/batch-reader.js";
import { timeLimit } from "../helpers/time-limit.js";

const execFileAsync = promisify(execFile);
const exec = createExecaGitExec();
const roots: string[] = [];
/** PIDs the tests started, each with the check its command line must still pass before cleanup kills it. */
const children = new Map<number, (command: string) => boolean>();
/** Owner check for a PID known only from a file the test's own script wrote, in cases that never run on Windows. */
const anyCommand = (): boolean => true;

afterEach(async () => {
  vi.unstubAllEnvs();
  await stopChildren();
  await removeGitBackedDirs(roots.splice(0));
});

function kill(pid: number): void {
  try { process.kill(pid, "SIGKILL"); } catch { /* Already exited. */ }
}

/** Kill the recorded children still running what they ran when recorded, and forget them all. */
async function stopChildren(): Promise<void> {
  const owned = new Map(children);
  children.clear();
  await killOwnedProcesses(owned, processes);
}

let processLister: Promise<string> | undefined;

// Resolved once, so a test that hides `ps` from the code under test can still observe the process table.
function listProcessesCommand(): Promise<string> {
  processLister ??= process.platform === "win32"
    ? Promise.resolve("powershell.exe")
    : execFileAsync("sh", ["-c", "command -v ps"]).then(({ stdout }) => stdout.trim());
  return processLister;
}

async function processes(): Promise<{ pid: number; parent: number; command: string }[]> {
  const lister = await listProcessesCommand();
  const { stdout } = process.platform === "win32"
    ? await execFileAsync(lister, ["-NoProfile", "-NonInteractive", "-Command",
      "Get-CimInstance Win32_Process | ForEach-Object { \"$($_.ProcessId) $($_.ParentProcessId) $($_.CommandLine)\" }"])
    : await execFileAsync(lister, ["-A", "-o", "pid=,ppid=,args="]);
  return stdout.trim().split(/\r?\n/u).flatMap((line) => {
    const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/u.exec(line);
    return match ? [{ pid: Number(match[1]), parent: Number(match[2]), command: match[3] ?? "" }] : [];
  });
}

/** Whether a process's command line runs Git itself, quoted or not, with or without Windows' extension. */
function runsGit(command: string): boolean {
  const executable = command.startsWith("\"") ? command.slice(1, command.indexOf("\"", 1)) : command.split(/\s/u)[0] ?? "";
  return /^git(?:\.exe)?$/iu.test(executable.split(/[\\/]/u).at(-1) ?? "");
}

async function waitForProcess(token: string): Promise<number> {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const child = (await processes()).find((row) => row.command.includes(token) && runsGit(row.command));
    if (child) {
      children.set(child.pid, (command) => command === child.command);
      return child.pid;
    }
    await delay(10);
  }
  throw new Error(`Git process did not become ready: ${token}`);
}

async function repository(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "arc-git-cancel-"));
  roots.push(root);
  await exec("git", ["init", root]);
  await exec("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "--allow-empty", "-m", "seed"], { cwd: root });
  return root;
}

async function canceledWithin(pending: Promise<unknown>, controller: AbortController): Promise<void> {
  const started = performance.now();
  controller.abort();
  const result = await Promise.race([
    pending.then(() => ({ kind: "completed" }), (error: unknown) => error),
    delay(timeLimit("derived1140ms")).then(() => ({ kind: "still-running" })),
  ]);
  expect(result).toMatchObject({ kind: "canceled", isCanceled: true });
  expect(performance.now() - started).toBeLessThan(1_000);
}

describe("Git process cancellation", () => {
  it.each(["stdin", "raw", "native raw"])("ends a %s ref update waiting on another writer's lock", async (variant) => {
    const root = await repository();
    const ref = `refs/heads/${basename(root)}`;
    await mkdir(join(root, ".git", "refs", "heads"), { recursive: true });
    await writeFile(join(root, ".git", `${ref}.lock`), "held");
    const { stdout: oid } = await exec("git", ["rev-parse", "HEAD"], { cwd: root });
    const controller = new AbortController();
    const options = { cwd: root, signal: controller.signal };
    const args = [`--git-dir=${join(root, ".git")}`, "-c", "core.filesRefLockTimeout=30000", "update-ref", "--stdin"];
    const input = `update ${ref} ${oid}\n`;
    const pending = variant === "stdin"
      ? createExecaGitExecInput()(args, input, options)
      : (variant === "raw" ? createExecaRawGitExec() : createSpawnRawGitExec())(args, {
        ...options, input: Buffer.from(input),
      });
    void pending.catch(() => undefined);
    try {
      await waitForProcess(`--git-dir=${join(root, ".git")}`);
      await canceledWithin(pending, controller);
    } finally {
      controller.abort();
      await stopChildren();
      await pending.catch(() => undefined);
    }
  });
});

function invoke(variant: string, args: string[], options: Pick<GitExecOptions, "cwd" | "signal">): Promise<unknown> {
  if (variant === "plain") return exec("git", args, options);
  if (variant === "stdin") return createExecaGitExecInput()(args, "", options);
  return (variant === "raw" ? createExecaRawGitExec() : createSpawnRawGitExec())(args, options);
}

async function rememberTree(pid: number): Promise<number[]> {
  const rows = await processes();
  const tree = [pid];
  for (let index = 0; index < tree.length; index += 1) {
    for (const row of rows.filter((row) => row.parent === tree[index])) tree.push(row.pid);
  }
  for (const child of tree) {
    const recorded = rows.find((row) => row.pid === child)?.command;
    children.set(child, (command) => command === recorded);
  }
  return tree;
}

async function expectEnded(pids: number[]): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const rows = await processes();
    if (!rows.some((row) => pids.includes(row.pid) && !row.command.includes("<defunct>"))) return;
    await delay(5);
  }
  expect((await processes()).filter((row) => pids.includes(row.pid) && !row.command.includes("<defunct>"))).toEqual([]);
}

/** Wait until a child is gone from the process table: its parent reaps it and records its exit in the same step. */
async function expectReaped(pid: number): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (!(await processes()).some((row) => row.pid === pid)) return;
    await delay(5);
  }
  expect((await processes()).filter((row) => row.pid === pid)).toEqual([]);
}

async function unsettledProcessUtility(root: string, inherited: boolean) {
  await listProcessesCommand();
  const directory = join(root, "unsettled-tools"), marker = join(root, "utility-pids"), recovered = join(root, "utility-recovered");
  await mkdir(directory);
  await writeFile(join(directory, "ps"), ["#!/bin/sh", `if [ -f '${recovered}' ]; then exit 0; fi`,
    "trap '' TERM", "sleep 30 &", "holder=$!", `printf '%s %s\\n' "$$" "$holder" >> '${marker}'`,
    inherited ? "exit 0" : 'wait "$holder"', ""].join("\n"));
  await chmod(join(directory, "ps"), 0o755);
  const previous = process.env.PATH ?? "";
  vi.stubEnv("PATH", `${directory}${delimiter}${previous}`);
  const pids = async () => readFile(marker, "utf8").then(value => value.trim().split(/\s+/u).map(Number), () => [] as number[]);
  return { pids, restore: async () => {
    await writeFile(recovered, "ready");
    for (const pid of await pids()) { children.set(pid, anyCommand); kill(pid); }
    vi.stubEnv("PATH", previous);
  } };
}

async function settlesWithUnconfirmedDescendants(pending: Promise<unknown>, controller: AbortController): Promise<void> {
  const started = performance.now();
  controller.abort();
  const outcome = await Promise.race([pending.catch((error: unknown) => error),
    delay(timeLimit("derived2563ms")).then(() => ({ kind: "still-running" }))]);
  expect(outcome).toMatchObject({ kind: "canceled", isCanceled: true, descendantsUnconfirmed: true });
  expect(performance.now() - started).toBeLessThan(2_500);
}

describe("Git descendant cancellation", () => {
  it.each(["plain", "stdin", "raw", "native raw"])("ends the %s HTTP transport with its hung fetch", async (variant) => {
    const root = await repository();
    const sockets = new Set<Socket>();
    let admitted: (() => void) | undefined;
    const ready = new Promise<void>((resolve) => { admitted = resolve; });
    const server = createServer(() => admitted?.());
    server.on("connection", (socket) => { sockets.add(socket); socket.on("close", () => sockets.delete(socket)); });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing local HTTP address");
    const controller = new AbortController();
    const pending = invoke(variant, [
      `--git-dir=${join(root, ".git")}`, "fetch", `http://127.0.0.1:${address.port}/repo`,
    ], { cwd: root, signal: controller.signal });
    void pending.catch(() => undefined);
    try {
      await ready;
      const pid = await waitForProcess(`--git-dir=${join(root, ".git")}`);
      const tree = await rememberTree(pid);
      expect(tree.length).toBeGreaterThan(1);
      await canceledWithin(pending, controller);
      await expectEnded(tree);
    } finally {
      controller.abort();
      await stopChildren();
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await pending.catch(() => undefined);
    }
  });

  it.skipIf(process.platform !== "linux")("ends a hook's sleeping child when the process table utility fails", async () => {
    const root = await repository();
    const remote = await mkdtemp(join(tmpdir(), "arc-git-cancel-remote-"));
    roots.push(remote);
    await exec("git", ["init", "--bare", remote]);
    const failingTools = join(root, "failing-tools");
    await mkdir(failingTools);
    await writeFile(join(failingTools, "ps"), "#!/bin/sh\nexit 1\n");
    await chmod(join(failingTools, "ps"), 0o755);
    await listProcessesCommand();
    vi.stubEnv("PATH", `${failingTools}${delimiter}${process.env.PATH ?? ""}`);
    const ready = join(root, "hook-ready");
    const hook = join(root, ".git", "hooks", "pre-push");
    await writeFile(hook, `#!/bin/sh\nsleep 30 &\nhelper=$!\nprintf '%s\\n' "$$" "$helper" > '${ready}'\nwait "$helper"\n`);
    await chmod(hook, 0o755);
    const controller = new AbortController();
    const pending = invoke("plain", [
      `--git-dir=${join(root, ".git")}`, "push", remote, "HEAD:refs/heads/test",
    ], { cwd: root, signal: controller.signal });
    void pending.catch(() => undefined);
    try {
      let hookPids: number[] = [];
      for (let attempt = 0; attempt < 300; attempt += 1) {
        hookPids = await readFile(ready, "utf8").then((text) => text.trim().split("\n").map(Number), () => []);
        if (hookPids.length === 2) break;
        await delay(10);
      }
      expect(hookPids).toHaveLength(2);
      for (const pid of hookPids) children.set(pid, anyCommand);
      await canceledWithin(pending, controller);
      await expectEnded(hookPids);
    } finally {
      controller.abort();
      await stopChildren();
      await pending.catch(() => undefined);
    }
  });

  it.skipIf(process.platform === "win32").each(["plain", "stdin", "raw", "native raw"])("ends the %s push hook and its sleeping child", async (variant) => {
    const root = await repository();
    const remote = await mkdtemp(join(tmpdir(), "arc-git-cancel-remote-"));
    roots.push(remote);
    await exec("git", ["init", "--bare", remote]);
    const ready = join(root, "hook-ready");
    const hook = join(root, ".git", "hooks", "pre-push");
    await writeFile(hook, `#!/bin/sh\nsleep 30 &\nhelper=$!\nprintf '%s\\n' "$$" "$helper" > '${ready}'\nwait "$helper"\n`);
    await chmod(hook, 0o755);
    const controller = new AbortController();
    const pending = invoke(variant, [
      `--git-dir=${join(root, ".git")}`, "push", remote, "HEAD:refs/heads/test",
    ], { cwd: root, signal: controller.signal });
    void pending.catch(() => undefined);
    try {
      let hookPids: number[] = [];
      for (let attempt = 0; attempt < 300; attempt += 1) {
        hookPids = await readFile(ready, "utf8").then((text) => text.trim().split("\n").map(Number), () => []);
        if (hookPids.length === 2) break;
        await delay(10);
      }
      expect(hookPids).toHaveLength(2);
      const pid = await waitForProcess(`--git-dir=${join(root, ".git")}`);
      const tree = await rememberTree(pid);
      expect(tree).toEqual(expect.arrayContaining(hookPids));
      await canceledWithin(pending, controller);
      await expectEnded(tree);
    } finally {
      controller.abort();
      await stopChildren();
      await pending.catch(() => undefined);
    }
  });
});

describe("Git cancellation after direct-child exit", () => {
  it.skipIf(process.platform === "win32").each(["plain", "stdin", "raw", "native raw"])("ends a canceled %s call while an orphan still holds its output pipes", async variant => {
    const root = await repository();
    const ready = join(root, "pipe-holder-ready"), release = join(root, "release-git");
    await writeFile(join(root, "pipe-holder.cjs"), [
      'const { spawn } = require("node:child_process");',
      'const { writeFileSync, existsSync } = require("node:fs");',
      'const holder = spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { detached: true, stdio: "inherit" });',
      `writeFileSync(${JSON.stringify(ready)}, String(holder.pid));`,
      'holder.unref();',
      `setInterval(() => { if (existsSync(${JSON.stringify(release)})) process.exit(0); }, 5);`,
    ].join("\n"));
    const controller = new AbortController(), marker = `--git-dir=${join(root, ".git")}`;
    const pending = invoke(variant, [marker, "-c", "alias.pipe-hold=!node ./pipe-holder.cjs", "pipe-hold"], { cwd: root, signal: controller.signal });
    void pending.catch(() => undefined);
    try {
      const direct = await waitForProcess(marker);
      let holder = 0;
      for (let attempt = 0; attempt < 300; attempt++) {
        holder = await readFile(ready, "utf8").then(Number, () => 0);
        if (holder > 0) break;
        await delay(10);
      }
      expect(holder).toBeGreaterThan(0);
      children.set(holder, anyCommand);
      await writeFile(release, "exit");
      await expectEnded([direct]);
      const alive = async () => (await processes()).some(({ pid, command }) => pid === holder && !command.includes("<defunct>"));
      expect(await alive()).toBe(true);
      let settled = false;
      void pending.then(() => { settled = true; }, () => { settled = true; });
      await delay(25);
      expect(settled).toBe(false);
      await canceledWithin(pending, controller);
      expect(await alive()).toBe(true);
    } finally {
      controller.abort();
      await stopChildren();
      await pending.catch(() => undefined);
    }
  }, timeLimit("derived29193ms"));
});

describe("Git cancellation utility settlement", () => {
  it.skipIf(process.platform === "win32").each(["plain", "stdin", "raw", "native raw"])(
    "settles %s after its direct child exits without running the process utility and permits a repaired operation", async (variant) => {
    const root = await repository(), ready = join(root, "orphan-ready"), release = join(root, "release-direct");
    await writeFile(join(root, "hold-pipes.cjs"), [
      'const { spawn } = require("node:child_process");', 'const { writeFileSync, existsSync } = require("node:fs");',
      'const holder = spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { detached: true, stdio: "inherit" });',
      `writeFileSync(${JSON.stringify(ready)}, String(holder.pid));`, "holder.unref();",
      `setInterval(() => { if (existsSync(${JSON.stringify(release)})) process.exit(0); }, 5);`,
    ].join("\n"));
    const utility = await unsettledProcessUtility(root, false), controller = new AbortController();
    const marker = `--git-dir=${join(root, ".git")}`;
    const pending = invoke(variant, [marker, "-c", "alias.hold-pipes=!node ./hold-pipes.cjs", "hold-pipes"], { cwd: root, signal: controller.signal });
    void pending.catch(() => undefined);
    try {
      const direct = await waitForProcess(marker);
      let holder = 0;
      for (let attempt = 0; attempt < 300; attempt += 1) {
        holder = await readFile(ready, "utf8").then(Number, () => 0);
        if (holder > 0) break;
        await delay(10);
      }
      expect(holder).toBeGreaterThan(0);
      children.set(holder, anyCommand);
      await writeFile(release, "exit");
      await expectReaped(direct);
      await settlesWithUnconfirmedDescendants(pending, controller);
      expect(await utility.pids()).toEqual([]);
      await utility.restore();
      await invoke(variant, ["update-ref", "refs/heads/repaired-utility", "HEAD"], { cwd: root });
      expect((await exec("git", ["rev-parse", "refs/heads/repaired-utility"], { cwd: root })).stdout)
        .toBe((await exec("git", ["rev-parse", "HEAD"], { cwd: root })).stdout);
    } finally {
      controller.abort();
      await utility.restore();
      await stopChildren();
      await pending.catch(() => undefined);
    }
  }, timeLimit("derived29193ms"));

  it.skipIf(process.platform === "win32").each([false, true])("reopens the same batch scope after utility pipes inherited=%s", async inherited => {
    const root = await repository(), utility = await unsettledProcessUtility(root, inherited);
    const raw = createExecaRawGitExec(root), scope = new GitBatchReadScope(), controller = new AbortController();
    const pending = raw(["cat-file", "--batch"], { input: Buffer.from("HEAD\n"), objectAccess: "local-only", batchReader: scope, signal: controller.signal });
    void pending.catch(() => undefined);
    try {
      await Promise.resolve();
      controller.abort();
      const outcome = await Promise.race([pending.catch((error: unknown) => error),
        delay(timeLimit("derived2563ms")).then(() => ({ kind: "still-running" }))]);
      expect(outcome).toMatchObject({ kind: "canceled", isCanceled: true });
      const pids = await utility.pids();
      expect(pids.length).toBeGreaterThanOrEqual(2);
      await expectEnded(pids.filter((_pid, index) => index % 2 === 0));
      await utility.restore();
      expect(new TextDecoder().decode((await raw(["cat-file", "--batch"], {
        input: Buffer.from("HEAD\n"), objectAccess: "local-only", batchReader: scope,
      })).stdout)).toContain(" commit ");
    } finally {
      controller.abort();
      await utility.restore();
      await pending.catch(() => undefined);
      await scope.close();
    }
  }, timeLimit("derived29193ms"));
});


describe("Git cancellation admission and spawn policy", () => {
  it.each(["plain", "stdin", "raw", "native raw"])("refuses a pre-aborted %s invocation before its side effect", async (variant) => {
    const root = await repository();
    const sentinel = join(root, "should-not-exist");
    const controller = new AbortController();
    controller.abort(new Error("custom cancellation reason"));
    await expect(invoke(variant, ["-c", `alias.sentinel=!echo touched > '${sentinel}'`, "sentinel"], {
      cwd: root, signal: controller.signal,
    })).rejects.toMatchObject({ kind: "canceled", isCanceled: true });
    await expect(access(sentinel)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it.skipIf(process.platform === "win32").each(["plain", "stdin", "raw", "native raw"].flatMap((variant) => [
    { variant, withSignal: false }, { variant, withSignal: true },
  ]))("keeps the caller's process group for $variant with signal=$withSignal", async ({ variant, withSignal }) => {
    const root = await repository();
    const observed = join(root, "hook-process-group");
    const hook = join(root, ".git", "hooks", "reference-transaction");
    await writeFile(hook, `#!/bin/sh\nif [ "$1" = prepared ]; then ps -o pgid= -p $$ > '${observed}'; fi\n`);
    await chmod(hook, 0o755);
    const { stdout: parentGroup } = await execFileAsync("ps", ["-o", "pgid=", "-p", String(process.pid)]);
    const controller = new AbortController();
    await invoke(variant, ["update-ref", "refs/heads/normal-completion", "HEAD"], {
      cwd: root, ...(withSignal ? { signal: controller.signal } : {}),
    });
    expect((await readFile(observed, "utf8")).trim()).toBe(parentGroup.trim());
    const { stdout: ref } = await exec("git", ["rev-parse", "refs/heads/normal-completion"], { cwd: root });
    const { stdout: head } = await exec("git", ["rev-parse", "HEAD"], { cwd: root });
    expect(ref).toBe(head);
  });
});
